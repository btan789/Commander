// AI usage: a day's total is the point in the middle. The last 7 days circle it, today at the top and then
// back in time, and inside them the day's projects make a ring of their own, each as long as its share.
import { h, fill, time, compact } from '../util.js';
import { state } from '../state.js';
import { dateKey, dayTitle, dayHeading } from './day.js';
import { createRing, percent } from './ring.js';

const DAYS = 7;
const NEAR = 50, CLOSE = 85; // how full a limit is before it's worth a line, and before it's the thing to read

/* ---------- words ---------- */

export const limitName = (w) => w.label.replace(/, (\d+) (hour|day)s?$/, ' $1-$2 limit');
export function limit(w, now = Date.now()) {
  const used = `${Math.round(w.percent)}% used`;
  if (!w.resets) return used;
  return `${used}, resets ${dateKey(w.resets) === dateKey(now) ? time(w.resets) : dayTitle(w.resets, now).replace(/^To/, 'to')}`;
}
const fullest = (windows) => (windows || []).filter((w) => w.percent >= NEAR).sort((a, b) => b.percent - a.percent)[0];

// What a day went to, largest first. The small ones are counted together, with whatever no project was known for.
export function shares(total, projects, most = 6, least = 0.04) {
  const known = projects.reduce((n, p) => n + p.tokens, 0), all = Math.max(total, known) || 1, extra = all - known;
  let show = projects.filter((p, i) => i < most && p.tokens / all >= least);
  if (projects.length - show.length === 1 && !extra) show = projects;
  const rest = projects.length - show.length, left = all - show.reduce((n, p) => n + p.tokens, 0);
  const out = show.map((p) => ({ key: p.name, name: p.name, tokens: p.tokens, share: p.tokens / all }));
  if (left > 0 && total) out.push({ key: ':rest', name: !rest ? 'No project' : extra ? 'Others' : `${rest} others`, tokens: left, share: left / all, rest: true });
  return out;
}

/* ---------- the system ---------- */

export function createAi({ animate, refresh }) {
  const el = h('article', { class: 'usage' }), text = h('div', { class: 'usage-day' });
  el.append(text);
  const ring = createRing({ animate, el });
  let open = null, looking = null, drawn = ''; // the day at the top, and one being pointed at instead
  let picked = null, lift = 0; // a project being pointed at, and how far the days have changed to show only it

  const week = () => (state.ai?.found ? state.ai.days.map((d, i) => ({ ...d, key: `use:${dateKey(d.ts)}`, projects: state.ai.detail?.[i]?.projects || [], tools: state.ai.detail?.[i]?.tools || [] })).slice(-DAYS).reverse() : []);
  const on = (day, name) => day.projects.find((p) => p.name === name)?.tokens || 0;

  function items() {
    const days = week(), most = Math.max(1, ...days.map((d) => d.tokens)), best = Math.max(1, ...days.map((d) => on(d, picked)));
    return days.map((d) => {
      // Its star and its dust are as bright as the day was heavy, or as heavy as it was on what's pointed at.
      const full = d.tokens / most, part = on(d, picked) / best, now = () => full + (part - full) * lift, n = picked ? on(d, picked) : d.tokens;
      return {
        key: d.key, title: dayTitle(d.ts), note: n ? compact(n) : picked ? 'None' : 'Not used', bright: n > 0,
        get glow() { return 0.03 + 2 * now(); },
        stars: [{ key: d.key, at: 0.5, quiet: true, whole: true, get v() { return now() ? 0.16 + 0.56 * now() : 0; } }],
      };
    });
  }

  function centre(it) {
    open = it?.key || null;
    draw();
    return el;
  }
  function draw() {
    const days = week(), day = days.find((d) => d.key === looking) || days.find((d) => d.key === open), today = day && day === days[0];
    const { found, windows } = state.ai || {}, tight = today && fullest(windows);
    const sig = JSON.stringify(day ? [day, dayHeading(day.ts), tight] : [found, state.errors.ai]);
    if (sig === drawn) return;
    drawn = sig;
    text.classList.toggle('bare', !day?.tokens && !(tight?.percent >= CLOSE));
    fill(text, day ? told(day, today, tight) : blank());
    const worked = (name) => days.filter((d) => on(d, name)).length;
    ring.set((day?.tokens ? shares(day.tokens, day.projects) : []).map((p) => ({
      key: p.key, share: p.share, light: 1, name: p.name, note: compact(p.tokens),
      ...(!p.rest && { star: 0.34 + 0.3 * p.share, label: `${p.name}, ${compact(p.tokens)}, ${percent(p.share)} of the day. Used on ${worked(p.name)} of the last ${days.length} days` }),
    })));
  }

  function blank() {
    const [title, words] = state.ai ? ['Nothing used yet', 'When Claude Code or Codex runs on this Mac, each day shows here.']
      : state.errors.ai ? ['Can’t count yet', state.errors.ai.message] : ['Counting', 'Reading what Claude Code and Codex have kept on this Mac.'];
    return [h('h2', {}, title), h('p', {}, words)];
  }
  function told(day, today, tight) {
    const { tools } = day, close = tight?.percent >= CLOSE, used = compact(day.tokens);
    // A limit about to be reached takes the place of the total: it's what decides what can be done next.
    const lead = close ? h('p', { class: 'usage-total' }, `${Math.round(tight.percent)}%`) : day.tokens ? h('p', { class: 'usage-total' }, used) : h('p', { class: 'usage-none' }, today ? 'Nothing yet' : 'Nothing used');
    return [
      h('h2', {}, dayHeading(day.ts)), lead,
      close && h('p', { class: 'usage-close' }, h('span', {}, `of the ${limitName(tight)}`), ' ', h('span', {}, limit(tight).replace(/^\d+% /, ''))),
      close ? h('p', { class: 'usage-limit' }, day.tokens ? `${used} tokens today` : 'Nothing used today')
        : day.tokens > 0 && h('p', {}, tools.length > 1 ? `tokens, ${compact(tools[1].tokens)} of them in ${tools[1].tool}` : ['tokens', tools[0] && ` in ${tools[0].tool}`]),
      tight && !close && h('p', { class: 'usage-limit' }, h('span', {}, limitName(tight)), ' ', h('span', {}, limit(tight))),
    ];
  }

  /* ---------- pointing ---------- */

  ring.onPoint((key) => {
    if (key) { picked = key; refresh(); }
    animate('heat picked', lift, key ? 1 : 0, 260, (v) => { lift = v; }, () => { if (!key) { picked = null; refresh(); } });
  });
  // Pointing at a day shows it inside, after a moment, so that crossing one on the way elsewhere changes nothing.
  // Only a pointer that moves counts: days that turn past a resting one are not being pointed at.
  let wait = 0, next = null;
  function look(key) {
    if (key === next) return;
    next = key;
    clearTimeout(wait);
    wait = setTimeout(() => { looking = key; if (open) draw(); }, key ? 90 : 160);
  }
  return {
    id: 'ai', title: 'AI usage', items, centre,
    ring: (g) => ring.draw(g),
    point(e, g) {
      const day = e?.target.closest?.('.star')?.dataset.key || null, part = e?.target.closest?.('.ring-part')?.dataset.part;
      look(day);
      ring.point(day ? null : part || (e && ring.under(g, e.clientX, e.clientY)) || null);
    },
    open(it) {
      next = looking = null; clearTimeout(wait);
      if (it) return draw();
      drawn = ''; ring.point(null);
    },
    glance() {
      const a = state.ai, item = `use:${dateKey(Date.now())}`, today = a?.days?.at(-1)?.tokens;
      const tight = [fullest(a?.windows)].find((w) => w?.percent >= CLOSE); // a limit about to be reached is news
      return { weight: tight ? 0.75 : 0.25, line: today ? `${compact(today)} tokens today` : a ? 'Nothing used today' : '',
        stars: tight ? [{ key: 'ai:limit', item, label: `${limitName(tight)} ${limit(tight)}`, text: `${limitName(tight)} ${Math.round(tight.percent)}% used`, more: limit(tight).replace(/^.*, r/, 'R').replace(/^\d.*/, ''), v: 0.9 }] : [{ key: item, label: '', v: today ? 0.5 : 0.3 }] };
    },
  };
}
