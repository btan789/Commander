import { h, time, dayName } from './util.js';

// Short enough to sit beside a title: a time today, a weekday this week, then a date.
const when = (ts) => {
  const day = dayName(ts);
  if (day === 'Today') return time(ts);
  if (/^To|^Yes/.test(day)) return day.toLowerCase();
  return new Date(ts).toLocaleDateString([], Math.abs(ts - Date.now()) < 6 * 86400000 ? { weekday: 'long' } : { day: 'numeric', month: 'long' });
};

export function relatedRow(list, go) {
  if (!list.length) return null;
  return h('p', { class: 'related' }, 'Connected to ', list.slice(0, 2).map((r, i) => [i ? ' and ' : '', h('button', { onclick: () => go(r.view, r.key) }, r.start ? `${r.title}, ${when(r.start)}` : r.note && r.view === 'messages' ? `${r.note}: ${r.title}` : r.title)]));
}

// A system that isn't built yet.
export const soon = (id, title, glance) => ({ id, title, glance, items: () => [], centre: () => h('div', { class: 'blank soon' }, h('h2', {}, title), h('p', {}, 'This one is next.')), open() {} });

export const disc = (a) => (a.icon ? h('img', { class: 'icon', src: a.icon, alt: '', draggable: 'false' }) : h('span', { class: 'icon disc', 'aria-hidden': 'true' }, a.name[0]));

// New things shine white; they fade to grey over about a week.
export const brightness = (ts, now = Date.now()) => Math.round(255 - 145 * Math.min(1, Math.log1p(Math.max(0, now - ts) / 3600000) / Math.log1p(168)));
