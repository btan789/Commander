// AI usage: the last 14 days circle the middle, today first and then back in time.
import { h, fill, time, compact, modelName } from '../util.js';
import { state } from '../state.js';
import { dateKey, dayStart, dayTitle, dayHeading } from './day.js';

const SHADES = ['#fff', '#9a9a9a', '#5f5f5f', '#454545', '#363636'];

/* ---------- words ---------- */

export const percent = (n) => (n > 0 && n < 0.01 ? '<1%' : n < 1 && n > 0.99 ? '>99%' : `${Math.round(n * 100)}%`);

// How a day compares with the average of all 14. Says nothing until there are a few days to go on.
export function compare(tokens, days, today = false) {
  if (!tokens || days.filter((d) => d.tokens).length < 3) return '';
  const avg = days.reduce((n, d) => n + d.tokens, 0) / days.length, r = tokens / avg, by = `daily average of ${compact(Math.round(avg))}`;
  if (r >= 2) return `${r >= 10 ? Math.round(r) : Number(r.toFixed(1))} times the ${by}`;
  if (r > 1.05) return `${Math.round((r - 1) * 100)}% above the ${by}`;
  if (r < 0.95) return `${Math.round((1 - r) * 100)}% below the ${by}${today ? ' so far' : ''}`;
  return `About the ${by}`;
}

// The models to draw. Past the last shade, the small ones are counted together.
export function split(models, most = SHADES.length) {
  const all = models.reduce((n, m) => n + m.tokens, 0) || 1;
  const shown = models.length > most ? [...models.slice(0, most - 1), { model: 'Others', tokens: models.slice(most - 1).reduce((n, m) => n + m.tokens, 0) }] : models;
  return shown.map((m, i) => ({ ...m, share: m.tokens / all, shade: SHADES[i] }));
}

export function limit(w, now = Date.now()) {
  const used = `${Math.round(w.percent)}% used`;
  if (!w.resets) return used;
  return `${used}, resets ${dateKey(w.resets) === dateKey(now) ? time(w.resets) : dayTitle(w.resets, now).replace(/^To/, 'to')}`;
}

/* ---------- the system ---------- */

export function createAi() {
  const el = h('article', { class: 'reader usage scroll' });
  let drawn = '', showing = null;

  function items() {
    const a = state.ai;
    if (!a?.found) return [];
    return a.days.map((d, i) => ({ key: `use:${dateKey(d.ts)}`, title: dayTitle(d.ts), note: d.tokens ? `${compact(d.tokens)} tokens` : 'Not used', bright: d.tokens > 0, day: d, more: a.detail?.[i] })).reverse();
  }

  function centre(it) {
    const now = Date.now(), today = it && it.day.ts === dayStart(now);
    const { found, days, last5h, windows } = state.ai || {};
    const sig = JSON.stringify(it ? [it.key, it.day, dayHeading(it.day.ts), it.more, days, today && [last5h, windows]] : [found, state.errors.ai]);
    if (sig === drawn) return el;
    drawn = sig;
    const fresh = showing !== it?.key;
    showing = it?.key;
    fill(el, it ? draw(it, today) : blank());
    if (fresh) el.scrollTop = 0;
    return el;
  }

  function blank() {
    const [title, text] = state.ai ? ['Nothing used yet', 'Commander counts from the records Claude Code and Codex keep on this Mac. There are none from the last 14 days.']
      : state.errors.ai ? ['Can’t count yet', state.errors.ai.message] : ['Counting…', 'Reading the records on this Mac.'];
    return h('div', { class: 'blank' }, h('h2', {}, title), h('p', {}, text));
  }

  // Pointing at a model, or at its part of the bar, picks out both.
  const pick = (m) => ({ 'data-model': m.model, onpointerenter: () => light(m.model), onpointerleave: () => light(null) });
  function light(model) {
    el.classList.toggle('picking', model != null);
    for (const x of el.querySelectorAll('[data-model]')) x.classList.toggle('lit', x.dataset.model === model);
  }

  function draw({ day, more }, today) {
    const { days, last5h, windows } = state.ai;
    const models = split(more?.models || []), tools = more?.tools || [], projects = more?.projects || [];
    const spent = projects.slice(0, 3), others = projects.length - spent.length;
    const versus = compare(day.tokens, days, today);
    el.classList.remove('picking');
    return [
      h('header', {}, h('h2', {}, dayHeading(day.ts))),
      day.tokens ? h('div', { class: 'total' }, h('b', { class: 'figure' }, compact(day.tokens)), h('p', {}, 'tokens, not counting re-read cache'), versus && h('p', {}, versus), today && last5h > 0 && h('p', {}, h('b', {}, compact(last5h)), ' in the last 5 hours'))
        : h('div', { class: 'total none' }, h('b', { class: 'unused' }, today ? 'Nothing used yet' : 'Nothing used'), h('p', {}, today ? 'Claude Code and Codex haven’t run today.' : 'Claude Code and Codex didn’t run.')),
      models.length > 0 && h('div', { class: 'split', 'aria-hidden': 'true' }, models.map((m) => h('span', { style: { '--s': m.share, '--c': m.shade }, ...pick(m) }))),
      tools.length > 0 && h('div', { class: 'tools' }, tools.map((t) => h('section', {}, h('h3', {}, t.tool, ' ', h('b', {}, compact(t.tokens))),
        h('ul', {}, models.filter((m) => m.tool === t.tool).map((m) => h('li', pick(m), h('i', { style: { '--c': m.shade } }), h('span', {}, modelName(m.model)), ' ', h('b', {}, percent(m.share)))))))),
      models.at(-1)?.model === 'Others' && h('p', { class: 'others', ...pick(models.at(-1)) }, h('i', { style: { '--c': models.at(-1).shade } }), 'Other models ', h('b', {}, percent(models.at(-1).share))),
      today && windows.length > 0 && h('div', { class: 'limits' }, windows.map((w) => h('section', {}, h('h3', {}, w.label.replace(/, (\d+) (hour|day)s?$/, ' $1-$2 limit')), h('i', { style: { '--s': Math.min(100, w.percent) / 100 } }), h('small', {}, limit(w))))),
      projects.length > 0 && h('p', { class: 'projects' }, 'Spent on ', spent.map((x, i) => [h('span', {}, h('span', {}, x.name), ' ', h('b', {}, compact(x.tokens))), i < spent.length - 2 || (others && i < spent.length - 1) ? ', ' : i < spent.length - 1 || others ? ' and ' : '']), others > 0 && `${others} more`),
    ];
  }

  return {
    id: 'ai', title: 'AI usage', items, centre,
    open(it) { if (!it) { drawn = ''; showing = null; } },
    glance() {
      const a = state.ai, models = (a?.models || []).slice(0, 5), all = models.reduce((n, m) => n + m.tokens, 0) || 1;
      const tight = (a?.windows || []).filter((w) => w.percent >= 85).sort((x, y) => y.percent - x.percent)[0]; // a limit about to be reached is news
      return { weight: tight ? 0.75 : 0.25, line: a?.today ? `${compact(a.today)} tokens today` : a ? 'Nothing used today' : '',
        stars: [tight && { key: 'ai:limit', item: `use:${dateKey(Date.now())}`, label: `${tight.label}, ${limit(tight)}`, text: `${Math.round(tight.percent)}% of ${tight.label}`, more: limit(tight).replace(/^.*, /, ''), v: 0.9 },
          ...models.map((m) => ({ key: `ai:${m.model}`, item: `use:${dateKey(Date.now())}`, label: `${modelName(m.model)}, ${compact(m.tokens)} tokens`, v: 0.12 + 0.6 * (m.tokens / all) }))].filter(Boolean) };
    },
  };
}
