import { h, time, dayName } from './util.js';

// Short enough to sit beside a title: a time today, a weekday this week, then a date.
const when = (ts) => {
  const day = dayName(ts);
  if (day === 'Today') return time(ts);
  if (/^To|^Yes/.test(day)) return day.toLowerCase();
  return new Date(ts).toLocaleDateString([], Math.abs(ts - Date.now()) < 6 * 86400000 ? { weekday: 'long' } : { day: 'numeric', month: 'long' });
};

// What to call something when pointing at it from somewhere else. The same words everywhere.
export const linkName = (r) => (r.view === 'messages' ? `${r.key.startsWith('mail:') ? 'Email' : 'Message'} from ${r.note}` : r.view === 'day' ? `${r.title || 'No title'}, ${when(r.start)}` : `Research: ${r.title}`);
// One for each person or subject, closest first.
export const distinct = (list) => list.filter((r, i) => i === list.findIndex((x) => x.view === r.view && (r.view === 'messages' ? x.note === r.note : x.title === r.title)));
export const links = (list, go, most = 2) => distinct(list).slice(0, most).map((r) => h('button', { 'data-key': `to ${r.key}`, onclick: () => go(r.view, r.key) }, linkName(r)));

export const disc = (a) => (a.icon ? h('img', { class: 'icon', src: a.icon, alt: '', draggable: 'false' }) : h('span', { class: 'icon disc', 'aria-hidden': 'true' }, a.mark || a.name[0]));
