// The week: seven days circle the middle, and the one at the top shows everything on it.
import { h, fill, time, dayName } from '../util.js';
import { state, act, changed, eventsOn, related } from '../state.js';

const bare = (ts) => time(ts).replace(/\s?[ap]\.?m\.?$/i, '');

/* ---------- days ---------- */

// Midnight n days on. A day is not always 24 hours long, so this steps the date instead.
export const dayStart = (ts, n = 0) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
export const dateKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const weekday = (ts, how = 'long') => new Date(ts).toLocaleDateString([], { weekday: how });
const date = (ts) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
const NAMED = /^(Today|Tomorrow|Yesterday)$/;
// Today, Tomorrow, then the weekday, then a date once weekdays would repeat.
export const dayTitle = (ts, now = Date.now()) => {
  const name = dayName(ts, now);
  if (NAMED.test(name)) return name;
  return ts < dayStart(now, 7) && ts >= dayStart(now, -6) ? weekday(ts) : date(ts);
};
export const dayHeading = (ts, now = Date.now()) => {
  const name = dayName(ts, now);
  return `${NAMED.test(name) ? name : weekday(ts)}, ${date(ts)}`;
};

/* ---------- what's on a day ---------- */

// Events in order, all-day ones first, each with the two short lines that say when it is.
export function plan(events, ts, now = Date.now()) {
  const from = dayStart(ts), to = dayStart(ts, 1);
  return (events || []).filter((e) => e.start < to && (e.end > from || e.start >= from)).map((e) => {
    const whole = e.allDay || (e.start <= from && e.end >= to);
    const past = e.end <= now, live = !whole && now >= from && now < to && e.start <= now && !past;
    let when;
    if (whole) when = ['All day'];
    else if (e.start < from) when = [live ? 'Now' : 'Ends', live ? `to ${time(e.end)}` : time(e.end)];
    else when = [live ? 'Now' : time(e.start), e.end === e.start ? '' : `to ${e.end - Math.max(e.start, from) >= 86400000 ? weekday(e.end, 'short') : time(e.end)}`];
    return { e, whole, past, live, when };
  }).sort((a, b) => b.whole - a.whole || a.e.start - b.e.start || a.e.end - b.e.end);
}

export function detail(e) {
  const place = (e.location || '').split(/\s*\n\s*/).filter((l) => l && !/^https?:/i.test(l)).join(', ');
  const names = (e.people || []).map((p) => p.name || p.address).filter(Boolean);
  const who = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : names.join(', ').replace(/, ([^,]*)$/, ' and $1');
  if (!who) return place;
  return place ? `${place}, with ${who}` : `With ${who}`;
}

// On a 24-hour clock a bare "15" could be anything, so it becomes "15:00".
const hour = (n) => (n % 24 ? new Date(2000, 0, 1, n).toLocaleTimeString([], { hour: 'numeric' }).replace(/^\d+$/, '$&:00') : 'midnight');
// "3 to 8 PM" when both share the PM, "10 AM to 2 PM" when they don't.
function span(a, b) {
  const [x, y] = [hour(a), hour(b)], half = / ?[AP]M$/i.exec(x)?.[0];
  return `${half && y.endsWith(half) ? x.slice(0, -half.length) : x} to ${y}`;
}
// High and low, then how likely rain is and when. from: the hour it is now, so today only looks ahead.
export function forecast(w, from = 0) {
  const { chance } = w;
  let peak = from;
  for (let i = from; i < chance.length; i++) if (chance[i] > chance[peak]) peak = i;
  const most = chance[peak] || 0, temps = `High ${w.high}°, low ${w.low}°`;
  const wet = (w.code >= 71 && w.code <= 77) || w.code === 85 || w.code === 86 ? 'snow' : 'rain';
  if (most < 20) return [temps, `${wet === 'snow' ? 'Snow' : 'Rain'} unlikely`];
  // The stretch around the wettest hour that is nearly as likely.
  let a = peak, b = peak;
  while (a > from && chance[a - 1] >= most * 0.6) a--;
  while (chance[b + 1] >= most * 0.6) b++;
  const when = from && a === from && b > a ? `until ${hour(b + 1)}` : b - a >= 11 ? 'most of the day' : b - a < 2 ? `around ${hour(peak)}` : span(a, b + 1);
  return [temps, `${most}% chance of ${wet} ${when}`];
}

/* ---------- the system ---------- */

export function createDay({ go }) {
  const head = h('header'), list = h('ul', { class: 'agenda scroll' });
  const el = h('article', { class: 'reader dayview' }, head, list);
  let showing = null; // the day in the middle
  let loaded = false;
  let drawnHead = '', drawnList = '';
  let mark = null; // the event someone came here for

  const week = () => Array.from({ length: 7 }, (_, i) => dayStart(Date.now(), i));
  const weatherOn = (key) => (state.settings.place ? state.weather?.week?.find((d) => d.date === key) : undefined);

  function items() {
    return week().map((ts) => {
      const key = dateKey(ts), n = plan(state.calendar, ts).length, w = weatherOn(key);
      const on = state.calendar && (n ? `${n} event${n > 1 ? 's' : ''}` : 'Nothing on');
      return { key, title: dayTitle(ts), note: [on, w && `${w.high}°`].filter(Boolean).join(', '), bright: n > 0, ts };
    });
  }

  // An event lives inside a day: which one, and remember to point it out.
  function locate(id) {
    const e = state.calendar?.find((x) => x.id === id);
    const day = e && week().find((ts) => plan([e], ts).length);
    if (!day) return id;
    mark = { id, day: dateKey(day), until: Date.now() + 3200 };
    return mark.day;
  }

  function weatherRow(it) {
    if (!state.settings.place) return h('p', { class: 'related' }, 'The weather needs a city. ', state.settings.calendar && h('button', { 'data-key': 'city', onclick: () => go('mac') }, 'Choose one'));
    const w = weatherOn(it.key);
    if (w) return h('p', {}, forecast(w, it.key === dateKey(Date.now()) ? new Date().getHours() : 0).map((t) => [h('span', {}, `${t}.`), ' ']));
    return h('p', {}, state.weather ? 'No forecast for this day' : state.errors.weather?.message || 'Checking the weather…');
  }

  function blank(title, text, button) {
    return h('li', { class: 'none' }, h('b', {}, title), text && h('p', {}, text), button);
  }
  function rows(it) {
    const { settings, calendar, errors } = state;
    if (!calendar) {
      if (!settings.calendar) return blank('No calendar yet', 'Connect it to see what’s on each day.', h('button', { class: 'main', 'data-key': 'set', onclick: () => go('mac') }, settings.place ? 'Connect calendar' : 'Open settings'));
      if (errors.calendar) return blank('Can’t read your calendar', errors.calendar.message, errors.calendar.code === 'calendar' && h('button', { class: 'main', 'data-key': 'set', onclick: () => act('openPane', 'calendar') }, 'Open System Settings'));
      return h('li', { class: 'none' }, h('p', {}, 'Opening your calendar…'));
    }
    const day = plan(calendar, it.ts);
    if (!day.length) {
      const next = calendar.filter((e) => e.start >= dayStart(it.ts, 1)).sort((a, b) => a.start - b.start)[0];
      return blank('Nothing on', next && h('span', { class: 'related' }, 'Next is ', h('button', { 'data-key': 'next', onclick: () => go('day', next.id) }, `${next.title}, ${dayTitle(next.start).replace(/^To/, 'to')}`)));
    }
    // Only the meeting to join now or next is the main button.
    const now = Date.now(), first = it.key === dateKey(now) && day.find((r) => r.e.join && !r.past);
    return day.map((r) => {
      const { e, past, live } = r, more = detail(e);
      const rel = past ? [] : related(e.id).slice(0, 2);
      return h('li', { class: `ev${past ? ' past' : ''}${live ? ' live' : ''}${mark?.id === e.id && mark.until > now ? ' found' : ''}`, 'data-id': e.id },
        h('span', { class: 'when' }, h('b', {}, r.when[0]), r.when[1] && h('small', {}, r.when[1]),
          e.join && !past && h('button', { class: r === first ? 'main' : 'join', 'data-key': `join ${e.id}`, 'aria-label': `Join ${e.title}`, onclick: () => act('openUrl', e.join) }, 'Join')),
        h('span', { class: 'about' }, h('b', { title: e.title?.length > 60 && e.title }, e.title || 'No title'), more && h('small', {}, more),
          rel.length > 0 && h('small', { class: 'related' }, 'Connected to', rel.map((x, i) => h('button', { 'data-key': `${e.id} ${i}`, onclick: () => go(x.view, x.key) }, x.view === 'messages' ? `${x.note}: ${x.title}` : x.title)))));
    });
  }

  function centre(it) {
    const day = plan(state.calendar, it.ts), { settings, errors } = state;
    const top = JSON.stringify([it.key, dayHeading(it.ts), weatherOn(it.key), settings.place, settings.calendar, errors.weather, !!state.weather, new Date().getHours()]);
    if (top !== drawnHead) { drawnHead = top; fill(head, h('h2', {}, dayHeading(it.ts)), weatherRow(it)); }
    const found = mark?.day === it.key ? mark : null;
    const sig = JSON.stringify([it.key, dayTitle(it.ts), day, day.map((r) => related(r.e.id)), !!state.calendar, settings.calendar, settings.place, errors.calendar, found, !day.length && state.calendar]);
    if (sig === drawnList) return el;
    drawnList = sig;
    const fresh = showing?.key !== it.key || !loaded; // or the calendar has only just arrived
    showing = it; loaded = !!state.calendar;
    fill(list, rows(it));
    if (found) bring(found); else if (fresh) bring(null, day);
    return el;
  }

  // Start at the event that was asked for, or at what's on now.
  function bring(found, day) {
    requestAnimationFrame(() => {
      const now = day?.find((r) => !r.whole && !r.past);
      const id = found?.id ?? (day?.some((r) => r.past) ? now?.e.id : null);
      const row = [...list.children].find((r) => r.dataset.id === id);
      list.scrollTop = !row ? 0 : found ? row.offsetTop - (list.clientHeight - row.offsetHeight) / 2 : row.offsetTop - list.clientHeight * 0.03;
    });
    if (found) setTimeout(() => { if (mark === found) { mark = null; if (showing) centre(showing); } }, found.until - Date.now());
  }

  // Time passes with nothing new arriving: events start and end, and midnight moves the week along.
  let today = dateKey(Date.now());
  setInterval(() => {
    if (today !== dateKey(Date.now())) { today = dateKey(Date.now()); changed(); } else if (showing && el.isConnected) centre(showing);
  }, 20000);

  return {
    id: 'day', title: 'Day', items, centre, locate,
    open(it) { if (!it) { showing = null; drawnList = ''; } },
    glance: () => {
      const now = Date.now(), list = eventsOn().filter((e) => !e.allDay && e.end > now);
      const next = list.find((e) => e.start > now), lead = next || list[0];
      if (!lead) {
        // Nothing left today: the first thing after it is what's worth knowing.
        const later = (state.calendar || []).filter((e) => !e.allDay && e.start > now).sort((a, b) => a.start - b.start)[0];
        if (later) return { note: 'Nothing left today', moons: [{ key: `day:${later.id}`, item: later.id, row: { text: later.title, more: `${dayName(later.start)}, ${time(later.start)}`, lead: true, wrap: true }, label: `${later.title}, ${time(later.start)}`, r: 4, v: 230 }] };
      }
      const second = list[list.indexOf(lead) + 1];
      const rows = new Map([[lead, { big: next ? bare(next.start) : 'Now', text: lead?.title, lead: true, wrap: true }], [second, { text: second && `${bare(second.start)} ${second.title}` }]]);
      return { note: next ? `${list.length} left today` : lead ? 'Nothing after it' : state.calendar ? 'Nothing left today' : state.settings.calendar ? '' : 'Connect your calendar', moons: list.slice(0, 7).map((e) => ({ key: `day:${e.id}`, item: e.id, row: rows.get(e), label: `${e.title}, ${time(e.start)}`, r: 4, v: 230 })).sort((x, y) => !!y.row?.lead - !!x.row?.lead) };
    },
  };
}
