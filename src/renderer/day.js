import { h, fill, time, dayName, weatherLine } from './util.js';
import { state, act, related, changed } from './state.js';
import { relatedRow } from './shared.js';

export function createDay(nav) {
  const agenda = h('div', { class: 'agenda' });
  const air = h('aside', { class: 'air' });
  const el = h('section', { class: 'day' }, agenda, air);
  let focus = null;

  function event(e) {
    const past = e.end < Date.now();
    return h('li', { class: past ? 'past' : e.start <= Date.now() ? 'live' : '', id: `ev-${e.id}`, tabIndex: -1 },
      h('time', {}, e.allDay ? 'All day' : time(e.start), !e.allDay && h('small', {}, time(e.end))),
      h('div', {},
        h('h3', {}, e.title || 'Untitled'),
        (e.location && !/^https?:/.test(e.location)) || e.people.length ? h('p', {}, [e.location && !/^https?:/.test(e.location) ? e.location : '', e.people.length ? `with ${e.people.slice(0, 4).map((p) => p.name).join(', ')}${e.people.length > 4 ? ` and ${e.people.length - 4} more` : ''}` : ''].filter(Boolean).join(', ')) : null,
        relatedRow(related(e.id), nav)),
      e.join && !past ? h('button', { class: 'main', onclick: () => act('openUrl', e.join) }, 'Join') : null);
  }

  function render() {
    const err = state.errors.calendar;
    const days = new Map();
    for (const e of state.calendar || []) {
      const k = new Date(Math.max(e.start, new Date().setHours(0, 0, 0, 0))).setHours(0, 0, 0, 0);
      days.set(k, [...(days.get(k) || []), e]);
    }
    const today = new Date().setHours(0, 0, 0, 0);
    if (state.calendar && !days.has(today)) days.set(today, []);
    fill(agenda,
      err && h('div', { class: 'note' }, h('p', {}, err.message), h('button', { class: 'plain', onclick: () => nav('settings') }, 'Open settings')),
      !state.settings.calendar && h('div', { class: 'note' }, h('p', {}, 'Connect your calendar to see your day on the ring and here.'), h('button', { class: 'main', onclick: () => nav('settings') }, 'Connect calendar')),
      state.settings.calendar && !state.calendar && !err && h('p', { class: 'empty' }, 'Reading your calendar…'),
      [...days].sort((a, b) => a[0] - b[0]).map(([k, list]) => [h('h2', {}, dayName(k)), list.length ? h('ol', {}, list.map(event)) : h('p', { class: 'empty' }, 'Nothing scheduled.')]));

    const w = state.weather;
    const hr = new Date().getHours();
    fill(air,
      state.errors.weather && !w && h('p', { class: 'empty' }, state.errors.weather.message),
      !state.settings.place && h('div', { class: 'note' }, h('p', {}, 'Tell Commander where you are to see the weather.'), h('button', { class: 'main', onclick: () => nav('settings') }, 'Set your place')),
      w && [
        h('h2', {}, state.settings.place.name),
        h('p', {}, `${weatherLine(w)}. High ${w.high}°, low ${w.low}°.`),
        h('ul', {}, w.hours.filter((x) => x.hour >= hr).slice(0, 14).map((x) => h('li', {},
          h('span', {}, x.hour === hr ? 'Now' : new Date(2000, 0, 1, x.hour).toLocaleTimeString([], { hour: 'numeric' })),
          h('i', { style: { '--rain': `${x.rain}%` } }),
          h('span', {}, x.rain >= 20 ? `${x.rain}% rain` : ''),
          h('b', {}, `${x.temp}°`)))),
      ]);
    if (focus) { const t = document.getElementById(`ev-${focus}`); if (t) { t.scrollIntoView({ block: 'center' }); t.focus(); focus = null; } }
  }
  return { el, title: 'Day', render, enter: (id) => { focus = id || null; changed(); } };
}
