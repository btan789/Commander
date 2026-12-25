import { h, time, dayName } from './util.js';

export function relatedRow(list, go) {
  if (!list.length) return null;
  return h('p', { class: 'related' }, 'Connected to ', list.slice(0, 2).map((r, i) => [i ? ' and ' : '', h('button', { onclick: () => go(r.view, r.key) }, r.start ? `${r.title}, ${dayName(r.start).replace(/^To/, 'to')} at ${time(r.start)}` : r.note && r.view === 'messages' ? `${r.note}: ${r.title}` : r.title)]));
}

export const disc = (a) => (a.icon ? h('img', { class: 'icon', src: a.icon, alt: '', draggable: 'false' }) : h('span', { class: 'icon disc', 'aria-hidden': 'true' }, a.name[0]));

// New things shine white; they fade to grey over about a week.
export const brightness = (ts, now = Date.now()) => Math.round(255 - 145 * Math.min(1, Math.log1p(Math.max(0, now - ts) / 3600000) / Math.log1p(168)));
