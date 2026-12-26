// The week: one long arm wound once round the middle, and the day at the top open to read. Turning right goes on to
// tomorrow, turning left goes back to yesterday, as in AI usage.
import { h, fill, time, until, dayName, sky } from '../util.js';
import { state, act, changed, eventsOn, related } from '../state.js';
import { distinct, linkName, links } from '../shared.js';

const bare = (ts) => time(ts).replace(/\s?[ap]\.?m\.?$/i, '');

/* ---------- days ---------- */

// Midnight n days on. A day is not always 24 hours long, so this steps the date instead.
export const dayStart = (ts, n = 0) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
export const dateKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const weekday = (ts, how = 'long') => new Date(ts).toLocaleDateString([], { weekday: how });
const date = (ts) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
const NAMED = /^(Today|Tomorrow|Yesterday)$/;
const SOON = 3 * 3600000; // what starts this soon after midnight still belongs to tonight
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

// How far along its day a time is, from 0 to 1. Nights pass quickly: that's where one day fades into the next.
export const along = (at, from) => {
  const hr = (at - from) / 3600000;
  return hr < 7 ? 0.03 + (hr / 7) * 0.1 : hr < 22 ? 0.13 + ((hr - 7) / 15) * 0.74 : Math.min(0.97, 0.87 + (hr - 22) * 0.05);
};

// Now never sits on top of what's about to start, or has just, and never trades places with it.
export function clear(at, others, room = 0.02) {
  const low = Math.max(...others.filter((x) => x <= at)) + room, high = Math.min(...others.filter((x) => x > at)) - room;
  return low > high ? (low + high) / 2 : Math.min(high, Math.max(low, at));
}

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
const snowy = (code) => (code >= 71 && code <= 77) || code === 85 || code === 86;
const LIKELY = 50;
export const wet = (w) => (Math.max(...w.chance) < LIKELY ? '' : snowy(w.code) ? 'snow' : 'rain');
// How warm it gets, then what falls and when, in the same words as home. from: the hour it is now, so today only looks ahead.
export function forecast(w, from = 0) {
  const { chance } = w;
  let peak = from;
  for (let i = from; i < chance.length; i++) if (chance[i] > chance[peak]) peak = i;
  const most = chance[peak] || 0, temps = `${w.low}° to ${w.high}°`, what = snowy(w.code) ? 'snow' : 'rain';
  if (most < 20) return [temps, w.code < 50 ? sky(w.code) : from ? 'dry from here' : 'dry'];
  // The stretch around the wettest hour that is nearly as likely.
  let a = peak, b = peak;
  while (a > from && chance[a - 1] >= most * 0.6) a--;
  while (chance[b + 1] >= most * 0.6) b++;
  const when = from && a === from && b > a ? `until ${hour(b + 1)}` : b - a >= 11 ? 'most of the day' : b - a < 2 ? `around ${hour(peak)}` : span(a, b + 1);
  return [temps, `${most >= LIKELY ? `${what} likely` : `${most}% chance of ${what}`} ${when}`];
}

// How long until it starts, or ends if it's on. Home says the same.
const wait = (r, now = Date.now()) => { const t = until(r.live ? r.e.end : r.e.start, now); return r.live ? `Ends ${t}` : t === 'now' ? 'Starting now' : t.replace(/^i/, 'I'); };

/* ---------- the system ---------- */

export function createDay({ go }) {
  const head = h('header'), list = h('ul', { class: 'agenda scroll' });
  const el = h('article', { class: 'reader dayview' }, head, list);
  let showing = null; // the day in the middle
  let loaded = false;
  let drawnHead = '', drawnList = '';
  let mark = null; // the event someone came here for

  // Today, the six days after it, and yesterday, which comes round to stand on the other side of today.
  const week = () => [0, 1, 2, 3, 4, 5, 6, -1].map((n) => dayStart(Date.now(), n));
  const tonight = () => (state.calendar || []).filter((e) => !e.allDay && e.start >= dayStart(Date.now(), 1) && e.start - Date.now() < SOON);
  const weatherOn = (key) => (state.settings.place ? state.weather?.week?.find((d) => d.date === key) : undefined);

  function items() {
    return week().map((ts) => {
      const key = dateKey(ts), on = plan(state.calendar, ts), w = weatherOn(key), today = key === dateKey(Date.now());
      // What's over is over: today is what's left of it, as at home.
      const left = on.filter((r) => !r.past || ts < dayStart(Date.now())), first = (leading(on, today) || left[0])?.e.title || 'No title';
      const names = !state.calendar ? '' : today && !left.length && tonight()[0] ? tonight()[0].title || 'No title' : left.length > 2 ? `${first} and ${left.length - 1} more` : left.length ? left.map((r) => r.e.title || 'No title').join(', ') : on.length ? 'The rest is free' : 'Free';
      // Each day is a stretch of the arm, midnight to midnight. What's on it is a star at the hour it starts,
      // and a trail as long as it lasts. What runs past midnight carries on into the next day, and what lasts all day has no hour.
      const stars = on.filter((r) => !r.whole).map(({ e, past }) => {
        const carried = e.start < ts, end = dayStart(ts, 1);
        return { key: e.id, label: `${e.title}, ${time(e.start)}`, at: carried ? 0 : along(e.start, ts), till: e.end >= end ? 1 : along(e.end, ts), carried, quiet: carried, when: bare(e.start), v: past ? 0.3 : today ? 0.8 : 0.42 };
      });
      const hours = on.reduce((n, { e, whole }) => n + (whole ? 5 : (Math.min(e.end, dayStart(ts, 1)) - Math.max(e.start, ts)) / 3600000), 0);
      if (today) {
        const at = clear(along(Date.now(), ts), stars.filter((s) => !s.carried).map((s) => s.at));
        const next = on.find((r) => r.live) || on.find((r) => !r.past && !r.whole);
        stars.push({ key: 'now', now: true, to: next?.e.id, at, v: 0.7, quiet: true });
      }
      return { key, title: dayTitle(ts), aside: w ? `${w.high}°${wet(w) && `, ${wet(w)}`}` : '', note: names, bright: left.length > 0 && ts >= dayStart(Date.now()), glow: 0.3 + Math.min(1, hours / 5), stars, ts }; // the more of a day is taken, the brighter it is
    });
  }

  // An event lives inside a day: which one, and remember to point it out.
  function find(id) {
    const e = state.calendar?.find((x) => x.id === id);
    const day = e && week().find((ts) => plan([e], ts).length);
    if (!day) return id;
    mark = { id, day: dateKey(day), until: Date.now() + 3200 };
    return mark.day;
  }

  function weatherRow(it) {
    if (!state.settings.place) return h('p', { class: 'related' }, 'The weather needs a city. ', state.settings.calendar && h('button', { 'data-key': 'city', onclick: () => go('mac', 'place') }, 'Choose one'));
    if (it.ts < dayStart(Date.now())) return null;
    const w = weatherOn(it.key);
    if (w) { const [temps, rest] = forecast(w, it.key === dateKey(Date.now()) ? new Date().getHours() : 0); return h('p', {}, h('b', {}, temps), `, ${rest}`); }
    return h('p', {}, state.weather ? 'No forecast for this day' : state.errors.weather?.message || 'Checking the weather…');
  }

  function blank(title, text, button) {
    return h('li', { class: 'none' }, h('b', {}, title), text && h('p', {}, text), button);
  }
  // Someone coming who has also written is a way to what they wrote.
  const reach = (text, who) => who.reduce((parts, r) => parts.flatMap((s) => {
    const i = typeof s === 'string' ? s.indexOf(r.note) : -1;
    return i < 0 ? [s] : [s.slice(0, i), h('button', { class: 'person', 'data-key': `to ${r.key}`, 'aria-label': linkName(r), onclick: () => go(r.view, r.key) }, r.note), s.slice(i + r.note.length)];
  }), [text]);
  // What's over, then what lasts all day, then the rest: so what still counts is together.
  const unfold = (day) => [...day.filter((r) => r.past), ...day.filter((r) => !r.past)];
  function rows(it) {
    const { settings, calendar, errors } = state;
    if (!calendar) {
      if (!settings.calendar) return blank('No calendar yet', 'Connect it to see what’s on each day.', h('button', { class: 'main', 'data-key': 'set', onclick: () => go('mac', 'calendar') }, 'Connect calendar'));
      if (errors.calendar) return blank('Can’t read your calendar', errors.calendar.message, errors.calendar.code === 'calendar' ? h('button', { class: 'main', 'data-key': 'set', onclick: () => act('openPane', 'calendar') }, 'Open System Settings') : h('button', { class: 'main', 'data-key': 'set', onclick: () => act('refresh', 'calendar') }, 'Try again'));
      return h('li', { class: 'none' }, h('p', {}, 'Opening your calendar…'));
    }
    const now = Date.now(), today = it.key === dateKey(now), day = [...plan(calendar, it.ts), ...(today ? plan(tonight(), dayStart(now, 1)).map((r) => ({ ...r, when: [r.when[0], 'tomorrow'] })) : [])];
    const lead = leading(day, today), done = today && !lead && day.some((r) => !r.whole);
    // Nothing left is a gift, and is set like the time is: light and wide.
    const free = (text) => {
      const next = calendar.filter((e) => e.start >= dayStart(it.ts, 1)).sort((a, b) => a.start - b.start)[0];
      return h('li', { class: 'none free' }, h('b', {}, text), next && h('button', { 'data-key': 'next', onclick: () => go('day', next.id) }, 'Next is ', h('b', {}, next.title || 'No title'), `, ${dayTitle(next.start).replace(/^To/, 'to')}${next.allDay ? '' : ` at ${time(next.start)}`}`));
    };
    if (!day.length) return free('A free day');
    const full = day.filter((r) => !r.past).length > 4; // a full day is a list of times: only what's next says what it's joined to
    // The way in is only bright when it's time to go.
    const due = (r) => today && !r.past && r.e.start - now < 600000;
    return [unfold(day).map((r) => {
      const { e, past, live } = r, more = detail(e), rel = past || (full && r !== lead) ? [] : distinct(related(e.id));
      const [who, rest] = [rel.filter((x) => x.view === 'messages' && more.includes(x.note)), rel.filter((x) => !(x.view === 'messages' && more.includes(x.note)))];
      return h('li', { class: `ev${past ? ' past' : ''}${full ? ' brief' : ''}${live ? ' live' : ''}${r === lead ? ` lead${e.title?.length > 30 ? ' long' : ''}` : ''}${r !== lead && mark?.id === e.id && mark.until > now ? ' found' : ''}`, 'data-id': e.id, 'data-heat': `star:${e.id}` },
        h('span', { class: 'when' }, h('b', {}, r.when[0]), r.when[1] && h('small', {}, r.when[1])),
        h('span', { class: 'about' }, r === lead && today && !r.whole && h('span', { class: 'wait' }, wait(r)), h('b', { title: e.title?.length > 60 && e.title }, e.title || 'No title'), more && h('small', {}, reach(more, who)),
          rest.length > 0 && h('small', { class: 'related' }, links(rest, go)),
          e.join && !past && h('button', { class: due(r) ? 'main' : 'join', 'data-key': `join ${e.id}`, 'aria-label': `Join ${e.title}`, onclick: () => act('openUrl', e.join) }, 'Join')));
    }), done && free('The rest is free')];
  }
  // The one to read first: what's on now or next today, and what another day starts with.
  const leading = (day, today) => (today && day.find((r) => r.live)) || day.find((r) => !r.past && !r.whole) || (day.every((r) => r.whole) && day.find((r) => !r.past));

  function centre(it) {
    const day = plan(state.calendar, it.ts), { settings, errors } = state;
    const top = JSON.stringify([it.key, dayHeading(it.ts), weatherOn(it.key), settings.place, settings.calendar, errors.weather, !!state.weather, new Date().getHours()]);
    if (top !== drawnHead) { drawnHead = top; fill(head, h('h2', {}, dayHeading(it.ts)), weatherRow(it)); }
    const found = mark?.day === it.key ? mark : null;
    const today = it.key === dateKey(Date.now()), lead = today && leading(day, today);
    const sig = JSON.stringify([it.key, dayTitle(it.ts), day, lead ? wait(lead) : today && tonight().map((e) => until(e.start)), day.map((r) => related(r.e.id)), state.calendar, settings.calendar, settings.place, errors.calendar, found]);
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
      const left = day?.find((r) => !r.past);
      const id = found?.id ?? (day?.some((r) => r.past) ? left?.e.id : null);
      const row = [...list.children].find((r) => r.dataset.id === id) || (day?.length && !left && list.querySelector('.free'));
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
    id: 'day', title: 'Day', items, centre, find,
    open(it) { if (!it) { showing = null; drawnList = ''; } },
    // What's over is over: at home a star is something still to come.
    glance() {
      const now = Date.now(), whole = eventsOn().find((e) => e.allDay), left = eventsOn().filter((e) => !e.allDay && e.end > now), live = left.find((e) => e.start <= now), first = live || left[0] || tonight()[0];
      if (!first) {
        if (whole) return { weight: 0.15, line: `${whole.title || 'No title'}, all day`, stars: [{ key: whole.id, label: '', v: 0.45 }] };
        const later = (state.calendar || []).filter((e) => !e.allDay && e.start > now).sort((a, b) => a.start - b.start)[0];
        if (later) return { weight: 0.45, line: dayName(later.start), next: later.id, stars: [{ key: later.id, label: `${later.title || 'No title'}, ${time(later.start)} to ${time(later.end)}`, text: `${time(later.start)} ${later.title || 'No title'}`, v: 0.45 }] };
        return { weight: 0.15, line: state.calendar ? 'Nothing coming up' : !state.settings.calendar ? 'Not connected' : state.errors.calendar ? 'Can’t read your calendar' : '', stars: [{ key: 'day', label: '', v: 0.3 }] };
      }
      const place = (first.location || '').split(/\s*\n\s*/).find((l) => l && !/^https?:/i.test(l)), soon = first.start - now;
      const star = (e, i) => {
        const title = e.title || 'No title', s = { key: e.id, label: `${title}, ${time(e.start)} to ${time(e.end)}`, v: 0.5 };
        if (e === first) return { ...s, v: 1, text: title, more: [live ? `Until ${time(e.end)}` : time(e.start), place].filter(Boolean).join(', ') };
        return i < 2 ? { ...s, text: e.start <= now ? title : `${time(e.start)} ${title}` } : s;
      };
      // The one ruby star: where the day has got to, before what's next or partway through what's on.
      const here = { key: 'now', now: true, to: first.id, label: `It’s ${time(now)}`, text: wait({ e: first, live }, now), v: 0.8, item: first.id }, rest = left.filter((e) => e !== first);
      return {
        weight: soon < 5400000 ? 1 : soon < 4 * 3600000 ? 0.7 : 0.5, next: first.id,
        line: left.length ? `${left.length} left today` : 'Tomorrow',
        stars: [!live && here, star(first), live && here, ...rest.map(star)].filter(Boolean),
      };
    },
  };
}
