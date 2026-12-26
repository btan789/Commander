import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

// The page's modules expect a window; the logic under test doesn't use it.
globalThis.window = {}; globalThis.location = { hash: '#demo' };
const { clear, plan, detail, forecast, dayStart, dateKey, dayTitle, wet } = await import('../src/renderer/systems/day.js');
const { shape } = createRequire(import.meta.url)('../src/main/sources/weather.js');

const at = (d, h, m = 0) => new Date(2026, 5, d, h, m).getTime();
const ev = (id, start, end, more) => ({ id, title: id, start, end, allDay: false, location: '', people: [], ...more });
const ids = (rows) => rows.map((r) => r.e.id);
const chance = (o) => Array.from({ length: 24 }, (_, i) => o[i] ?? 0);

test('day: a day’s events in order, all-day ones first', () => {
  const list = [ev('late', at(3, 16), at(3, 17)), ev('early', at(3, 9), at(3, 10)), ev('holiday', at(3, 0), at(4, 0) - 1000, { allDay: true }), ev('other', at(4, 9), at(4, 10))];
  const rows = plan(list, at(3, 0), at(3, 9, 30));
  assert.deepEqual(ids(rows), ['holiday', 'early', 'late']);
  assert.deepEqual(rows.map((r) => r.live), [false, true, false]);
  assert.equal(rows[1].when[0], 'Now');
  assert.deepEqual(plan(list, at(3, 0), at(3, 12)).map((r) => r.past), [false, true, false]);
  assert.deepEqual(plan(null, at(3, 0)), []);
});

test('day: something over several days shows on each, and midnight belongs to one', () => {
  const trip = ev('trip', at(3, 20), at(5, 8)), midnight = ev('midnight', at(4, 0), at(4, 0)), until = ev('until', at(3, 22), at(4, 0));
  const on = (d) => plan([trip, midnight, until], at(d, 0), at(1, 0));
  assert.deepEqual(ids(on(2)), []);
  assert.deepEqual(ids(on(3)), ['trip', 'until']);
  assert.deepEqual(ids(on(4)), ['trip', 'midnight']);
  assert.deepEqual(ids(on(5)), ['trip']);
  assert.equal(on(3)[0].when[1], 'to Fri');
  assert.deepEqual(on(4)[0].when, ['All day']);
  assert.equal(on(5)[0].when[0], 'Ends');
});

test('day: something past midnight says when it ends, and is only live today', () => {
  const night = [ev('night', at(3, 22), at(4, 2))];
  const on = (d, now) => plan(night, at(d, 0), now)[0];
  assert.match(on(3, at(3, 12)).when[1], /^to 2:00/);
  assert.deepEqual([on(3, at(3, 23)).live, on(4, at(3, 23)).live], [true, false]);
  assert.equal(on(4, at(3, 23)).when[0], 'Ends');
  assert.deepEqual([on(3, at(4, 1)).live, on(4, at(4, 1)).live], [false, true]);
});

test('day: now keeps clear of what is around it, and in order', () => {
  assert.equal(clear(0.5, []), 0.5);
  assert.equal(clear(0.5, [0.2, 0.8]), 0.5);
  assert.equal(clear(0.5, [0.51]), 0.51 - 0.02);
  assert.equal(clear(0.5, [0.49]), 0.49 + 0.02);
  const between = clear(0.5, [0.49, 0.52]); // no room for both: halfway
  assert.ok(between > 0.49 && between < 0.52);
});

test('day: where and who, in a few words', () => {
  const who = (...names) => names.map((name) => ({ name, address: 'x@x.org' }));
  assert.equal(detail({ location: 'Room 4', people: who('Ada', 'Grace') }), 'Room 4, with Ada and Grace');
  assert.equal(detail({ location: 'The Wall\nSödermalm', people: [] }), 'The Wall, Södermalm');
  assert.equal(detail({ location: 'https://zoom.us/j/1', people: who('', 'Ada', 'Grace') }), 'With x@x.org, Ada and Grace');
  assert.equal(detail({ location: '', people: who('A', 'B', 'C', 'D', 'E') }), 'With A, B and 3 others');
  assert.equal(detail({}), '');
});

test('day: weather in one line', () => {
  const w = { high: 17, low: 8, code: 61 };
  const rain = (o, from) => forecast({ ...w, chance: chance(o) }, from)[1];
  assert.equal(forecast({ ...w, chance: chance({}) })[0], '8° to 17°');
  assert.equal(rain({ 4: 15 }), 'dry');
  assert.equal(rain({ 4: 15 }, 6), 'dry from here');
  assert.equal(forecast({ ...w, code: 0, chance: chance({}) })[1], 'clear');
  assert.equal(rain({ 15: 60, 16: 80, 17: 70, 18: 20 }), 'rain likely 3 to 6 PM');
  assert.equal(rain({ 10: 50, 11: 50, 12: 50, 13: 40 }), 'rain likely 10 AM to 2 PM');
  assert.equal(rain({ 17: 40 }), '40% chance of rain around 5 PM');
  assert.equal(rain({ 21: 60, 22: 60, 23: 60 }), 'rain likely 9 PM to midnight');
  // Later today, this morning's rain is no longer news.
  assert.equal(rain({ 8: 90, 9: 90, 20: 30 }, 14), '30% chance of rain around 8 PM');
  assert.equal(rain({ 13: 80, 14: 80, 15: 80 }, 14), 'rain likely until 4 PM');
  assert.equal(rain(Array(24).fill(70), 12), 'rain likely until midnight');
  assert.match(forecast({ ...w, code: 73, chance: chance(Array(24).fill(70)) })[1], /^snow likely most of the day$/);
});

test('day: steps by date, through both clock changes', () => {
  const run = (from) => execFileSync(process.execPath, ['--input-type=module', '-e', `
    globalThis.window = {}; globalThis.location = { hash: '#demo' };
    const { dayStart, dateKey, dayTitle } = await import(${JSON.stringify(new URL('../src/renderer/systems/day.js', import.meta.url).href)});
    const now = new Date(${from}).getTime();
    console.log(JSON.stringify(Array.from({ length: 7 }, (_, i) => { const t = dayStart(now, i); return [dateKey(t), new Date(t).getHours(), dayTitle(t, now)]; })));`], { env: { ...process.env, TZ: 'Europe/Stockholm' } });
  for (const [from, days] of [['2026, 9, 23, 23, 30', [23, 24, 25, 26, 27, 28, 29]], ['2026, 2, 27, 0, 30', [27, 28, 29, 30, 31, 1, 2]]]) {
    const got = JSON.parse(run(from));
    assert.deepEqual(got.map(([k]) => Number(k.slice(-2))), days);
    assert.ok(got.every(([, h]) => h === 0));
    assert.equal(got[1][2], 'Tomorrow');
    assert.equal(new Set(got.map((g) => g[2])).size, 7);
  }
  assert.equal(dateKey(dayStart(at(30, 12), 1)), '2026-07-01');
  assert.match(dayTitle(at(20, 0), at(3, 12)), /20/);
});

test('weather: seven days, with today’s hours unchanged', () => {
  const dates = ['2026-06-03', '2026-06-04', '2026-06-05'];
  const time = dates.flatMap((d) => Array.from({ length: 24 }, (_, i) => `${d}T${String(i).padStart(2, '0')}:00`));
  const w = shape({
    current: { temperature_2m: 13.6, weather_code: 3 },
    hourly: { time, temperature_2m: time.map((_, i) => i / 2), precipitation_probability: time.map((_, i) => (i === 40 ? 85 : null)), weather_code: time.map(() => 1) },
    daily: { time: dates, temperature_2m_max: [17.2, 12.6, null], temperature_2m_min: [8, 4.4, null], weather_code: [2, 61, null], sunrise: ['2026-06-03T04:12'], sunset: ['2026-06-03T21:18'] },
  });
  assert.equal(w.hours.length, 24);
  assert.deepEqual(w.hours[23], { hour: 23, temp: 12, rain: 0, code: 1 });
  assert.deepEqual([w.high, w.low], [17, 8]);
  assert.deepEqual(w.week.map((d) => [d.date, d.high, d.low, d.code]), [['2026-06-03', 17, 8, 2], ['2026-06-04', 13, 4, 61]]); // a day with no forecast is left out
  assert.equal(w.week[1].chance[16], 85);
  assert.equal(w.week[0].chance.length, 24);
});

test('home: what is counted is what there is a star for, and only what is still to come', async () => {
  const { state } = await import('../src/renderer/state.js'), { createDay } = await import('../src/renderer/systems/day.js'), { createMessages } = await import('../src/renderer/systems/messages.js');
  globalThis.document = { createElement: () => ({ style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, append() {} }) };
  const tick = globalThis.setInterval;
  globalThis.setInterval = globalThis.addEventListener = () => {};
  const day = createDay({ go() {} }), messages = createMessages({ go() {} });
  globalThis.setInterval = tick;
  const noon = new Date().setHours(12, 0, 0, 0), hour = 3600000, real = Date.now;
  Date.now = () => noon;
  try {
    const list = [ev('over', noon - 3 * hour, noon - 2 * hour), ev('on', noon - hour, noon + hour), ev('next', noon + 2 * hour, noon + 3 * hour), ev('last', noon + 5 * hour, noon + 6 * hour)];
    state.calendar = list;
    let g = day.glance();
    assert.equal(g.line, '3 left today');
    assert.deepEqual(g.stars.map((s) => s.key), ['on', 'now', 'next', 'last']); // partway through what's on
    assert.equal(g.stars[1].text, 'Ends in 1 hr');
    // On the week, today is what's left of it too.
    assert.equal(day.items()[0].note, 'on and 2 more');
    // Yesterday stands on the other side of today.
    assert.deepEqual([day.items().length, day.items().at(-1).title], [8, 'Yesterday']);
    // A trail is as long as its event, and across midnight it carries on. What lasts all day has no hour, so no star.
    const start = dayStart(noon), night = dayStart(noon, 1) - hour;
    state.calendar = [ev('two', start + 9 * hour, start + 11 * hour), ev('four', start + 13 * hour, start + 17 * hour), ev('night', night, night + 3 * hour), ev('all', dayStart(noon, 2), dayStart(noon, 3), { allDay: true })];
    const [one, two, three] = day.items().map((it) => it.stars.filter((s) => !s.now)), long = (s) => s.till - s.at;
    assert.ok(Math.abs(long(one[1]) - 2 * long(one[0])) < 1e-9);
    assert.deepEqual([one[2].till, two[0].at, two[0].carried, two.length], [1, 0, true, 1]);
    assert.deepEqual([three.length, day.items()[2].note], [0, 'all']);
    // A day with only something all day long says so.
    state.calendar = [ev('trip', start, dayStart(noon, 1), { allDay: true })];
    assert.equal(day.glance().line, 'trip, all day');
    // With nothing left today, home says when the next thing is on one line and what it is on another.
    state.calendar = [ev('call', dayStart(noon, 1) + 10 * hour, dayStart(noon, 1) + 11 * hour)];
    g = day.glance();
    assert.deepEqual([g.line, g.next, g.stars.length], ['Tomorrow', 'call', 1]);
    assert.match(g.stars[0].text, /^10:00.* call$/);
    // Just before midnight, what starts just after it still counts as soon.
    const late = night + 50 * 60000;
    state.calendar = [ev('call', late + 20 * 60000, late + 50 * 60000)];
    Date.now = () => late;
    g = day.glance();
    assert.deepEqual([g.next, g.stars[0].text], ['call', 'In 20 min']);
    assert.equal(day.items()[0].note, 'call');
    Date.now = () => noon;
    state.calendar = list.filter((e) => e.id !== 'on');
    g = day.glance();
    assert.deepEqual(g.stars.map((s) => s.key), ['now', 'next', 'last']);
    assert.deepEqual([g.next, g.stars[0].to, g.stars[0].text], ['next', 'next', 'In 2 hr']);
    // Four senders fit; of more, three are named and the rest keep a star each.
    const mail = (n) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, kind: 'mail', from: `P${i}`, subject: 's', text: '', ts: noon - i, unread: true }));
    state.settings = { mail: true }; state.serviceUnread = { slack: { count: 2, ts: noon - 1.5 } };
    state.mail = [...mail(3), { ...mail(1)[0], id: 'read', unread: false }];
    g = messages.glance();
    assert.equal(g.line, '5 unread');
    assert.deepEqual(g.stars.map((s) => s.text), ['P0', 'P1', '2 in Slack', 'P2']);
    state.mail = mail(20);
    g = messages.glance();
    assert.equal(g.line, '22 unread');
    assert.deepEqual([g.stars.length, g.stars.filter((s) => s.text).length], [21, 3]);
    // What can't be read is said at home and has a place on the loop.
    state.mail = null; state.settings = { mail: true, messages: true };
    state.errors = { mail: { code: 'automation', message: 'x' }, messages: { code: 'full-disk', message: 'x' } };
    assert.match(messages.glance().line, /can’t read email or texts$/i);
    assert.deepEqual(messages.items().map((i) => i.key).filter((k) => /^bad/.test(k)), ['bad:mail', 'bad:messages']);
  } finally { Date.now = real; state.serviceUnread = {}; state.errors = {}; }
});
