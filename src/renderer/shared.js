import { h, time, dayName } from './util.js';

export function relatedRow(list, nav) {
  if (!list.length) return null;
  return h('p', { class: 'related' }, 'Connected to ', list.slice(0, 4).map((r, i) => [i ? ', ' : '', h('button', { onclick: () => nav(r.view, r.key) }, r.start ? `${r.title}, ${dayName(r.start).replace(/^To/, 'to')} at ${time(r.start)}` : r.note && r.view === 'messages' ? `${r.note}: ${r.title}` : r.title)]));
}

export const disc = (a) => (a.icon ? h('img', { class: 'icon', src: a.icon, alt: '', draggable: 'false' }) : h('span', { class: 'icon disc', 'aria-hidden': 'true' }, a.name[0]));
