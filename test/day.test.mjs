import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

// The page's modules expect a window; the logic under test doesn't use it.
globalThis.window = {}; globalThis.location = { hash: '#demo' };
const { plan, detail, forecast, dayStart, dateKey, dayTitle } = await import('../src/renderer/systems/day.js');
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
  assert.equal(forecast({ ...w, chance: chance({}) })[0], 'High 17°, low 8°');
  assert.equal(rain({ 4: 15 }), 'Rain unlikely');
  assert.equal(rain({ 15: 60, 16: 80, 17: 70, 18: 20 }), '80% chance of rain 3 to 6 PM');
  assert.equal(rain({ 10: 50, 11: 50, 12: 50, 13: 40 }), '50% chance of rain 10 AM to 2 PM');
  assert.equal(rain({ 17: 40 }), '40% chance of rain around 5 PM');
  assert.equal(rain({ 21: 60, 22: 60, 23: 60 }), '60% chance of rain 9 PM to midnight');
  // Later today, this morning's rain is no longer news.
  assert.equal(rain({ 8: 90, 9: 90, 20: 30 }, 14), '30% chance of rain around 8 PM');
  assert.equal(rain({ 13: 80, 14: 80, 15: 80 }, 14), '80% chance of rain until 4 PM');
  assert.equal(rain(Array(24).fill(70), 12), '70% chance of rain until midnight');
  assert.match(forecast({ ...w, code: 73, chance: chance(Array(24).fill(70)) })[1], /^70% chance of snow most of the day$/);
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
