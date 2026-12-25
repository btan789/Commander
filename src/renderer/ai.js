import { h, fill, compact, modelName, until } from './util.js';
import { state } from './state.js';

export function createAi() {
  const el = h('section', { class: 'ai' });
  function render() {
    const a = state.ai;
    if (!a) { fill(el, h('p', { class: 'empty' }, state.errors.ai?.message || 'Counting…')); return; }
    if (!a.found) { fill(el, h('div', { class: 'note' }, h('p', {}, 'No AI usage in the last 14 days. Commander reads the logs that Claude Code and Codex keep on this Mac, so usage appears here after you use either one.'))); return; }
    const max = Math.max(1, ...a.days.map((d) => d.tokens));
    const top = Math.max(1, ...a.models.map((m) => m.tokens));
    const peak = a.days.reduce((x, d) => (d.tokens > x.tokens ? d : x));
    const date = (ts) => new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
    fill(el,
      h('div', { class: 'total' },
        h('h2', {}, `${compact(a.today)} tokens today`),
        h('p', {}, `${compact(a.last5h)} in the last 5 hours. Another ${compact(a.cachedToday)} were re-read from cache.`)),
      h('ul', { class: 'planets' }, a.models.map((m) => h('li', {},
        h('span', { class: 'orb' }, h('i', { style: { '--d': `${Math.round(18 + 78 * Math.sqrt(m.tokens / top))}px` } })),
        h('b', {}, modelName(m.model)), h('span', {}, compact(m.tokens)), h('small', {}, m.tool)))),
      !a.models.length && h('p', { class: 'empty' }, 'Nothing used yet today.'),
      a.windows.length > 0 && h('div', { class: 'limits' }, a.windows.map((w) => h('div', {},
        h('span', {}, w.label), h('meter', { min: 0, max: 100, value: w.percent, 'aria-label': w.label }), h('span', {}, `${Math.round(w.percent)}% used${w.resets ? `, resets ${until(w.resets)}` : ''}`)))),
      h('figure', {},
        h('figcaption', {}, 'Last 14 days'),
        h('ol', { class: 'bars' }, a.days.map((d, i) => h('li', { tabIndex: 0, class: `${d === peak ? 'peak' : ''}${i === a.days.length - 1 ? ' now' : ''}`, 'aria-label': `${date(d.ts)}: ${compact(d.tokens)} tokens` },
          h('span', { class: 'val' }, compact(d.tokens)),
          h('i', { style: { '--h': `${(d.tokens / max) * 100}%` } }),
          h('small', {}, i === a.days.length - 1 ? 'Today' : String(new Date(d.ts).getDate())))))));
  }
  return { el, title: 'AI usage', render };
}
