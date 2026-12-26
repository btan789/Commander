// Home: six areas gathered along the arms, and the time in the dark middle.
// What needs the person now is set large; a quiet area is one small line beside its star.
import { h, fill, weatherLine } from './util.js';
import { state } from './state.js';
import { along, onArm, project, shore } from './orbit.js';

const LEAD = 0.6, NEWS = 0.45; // how much something must matter to be set large, and to be written out at all
const SIDES = { messages: 1, day: 1, research: 1, apps: -1, mac: -1, ai: -1 };
const REST = { messages: -132, day: 62, research: 214, ai: -196, mac: -62, apps: 120 }; // where each would like to be, in u from the middle

const wander = (i) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1; // the same irregular place every time

export function createHome({ el, systems, go, hoverable, onQuery, createCommand }) {
  const clock = h('div', { class: 'clock' }), date = h('div', { class: 'date' }), air = h('p', { class: 'air' }), told = h('p', { class: 'next' });
  const ask = createCommand({ go, onQuery });
  const core = h('div', { class: 'core' }, date, clock, air, h('div', { class: 'askbox' }, ask.input, ask.list), told);
  const bodies = h('div', { class: 'bodies' });
  const coming = h('p', { class: 'coming', 'aria-hidden': 'true' }); // the area a turn is bringing to the top
  el.append(core, bodies, coming);

  const labels = new Map();
  let shown = [];

  function make(sys, gl, level) {
    const lead = gl.stars.find((s) => s.text && !s.now), parts = level === 'quiet' && !gl.list ? [] : gl.stars.filter((s) => s.text);
    // A quiet area is one line and one star: pointing at either is pointing at both.
    const only = !parts.length && gl.stars[0];
    const press = (s) => ({ 'data-key': s.key, 'aria-label': s.label, onclick: s.run || (() => go(sys.id, s.item || s.key)), ...hoverable(s.key) });
    const rows = parts.map((s) => ({ s, el: h('button', { class: `row${s === lead ? ` ${level}` : ''}${s === lead && s.text.length > 30 ? ' long' : ''}`, ...press(s) }, h('b', {}, s.icon && h('img', { src: s.icon, alt: '' }), s.text), s.more && h('small', {}, s.more)) }));
    rows.unshift({ el: h('button', { class: 'name', 'data-key': only?.key || `sys:${sys.id}`, 'aria-label': `${sys.title}. ${gl.line}`, onclick: () => go(sys.id), ...hoverable(only?.key || `sys:${sys.id}`) }, h('b', {}, sys.title), ' ', gl.line) });
    // Unread messages and later events beyond the ones written out: stars that can still be pointed at.
    const loose = gl.stars.filter((s) => !parts.includes(s)).map((s) => ({ s, el: h('button', { class: 'point', tabindex: '-1', ...press(s), ...(s === only && { onclick: () => go(sys.id) }) }) }));
    for (const s of gl.stars) labels.set(s.key, s === only || s.label === s.text ? '' : s.label);
    labels.set(`sys:${sys.id}`, '');
    const side = SIDES[sys.id];
    return { id: sys.id, sys, side, level, gl, rows, loose, el: h('div', { class: `system ${side > 0 ? 'right' : 'left'} ${level}`, 'data-heat': `sys:${sys.id}` }, rows.map((r) => r.el), loose.map((l) => l.el)) };
  }

  // Each row starts at the edge of the arm, so the arm is the margin the type is set to.
  function layout(g) {
    const { u, cx, cy } = g, gap = 19 * u, rim = 20 * u;
    for (const side of [1, -1]) {
      const column = shown.filter((c) => c.side === side).sort((a, b) => REST[a.id] - REST[b.id]);
      for (const c of column) c.y = REST[c.id] * u;
      for (let pass = 0; pass < 3; pass++) {
        for (const c of column) {
          let y = c.y - (c.tall || 0) / 2;
          c.tall = 0;
          for (const r of c.rows) {
            const line = r.line ||= parseFloat(getComputedStyle(r.el.firstElementChild || r.el).lineHeight) / 2;
            r.y = y + line;
            // All of it clears the arm, down to its last line.
            const foot = r.y + Math.max(0, (r.tall || 0) - 2.2 * line), [x, low] = [r.y, foot].map((v) => side * shore(g, v, side));
            r.x = side * (Math.max(x, low) + gap);
            r.star = low > x + gap ? (r.y + foot) / 2 : r.y;
            r.el.style.maxWidth = `${g.W / 2 - rim - Math.abs(r.x)}px`;
            r.tall = r.el.offsetHeight;
            y += r.tall; c.tall += r.tall;
          }
        }
        // Keep to the window, and out of each other's way.
        const space = 34 * u, top = -cy + 34 * u, end = cy - 66 * u;
        const settle = (list, dir, wall) => { let edge = wall; for (const c of list) { const half = c.tall / 2; c.y = dir > 0 ? Math.max(c.y, edge + half) : Math.min(c.y, edge - half); edge = c.y + dir * (half + space); } };
        settle(column, 1, top); settle([...column].reverse(), -1, end); settle(column, 1, top);
      }
    }
    for (const c of shown) {
      const { side, rows: [title, below] } = c;
      if (below) title.x = side * Math.max(side * title.x, side * below.x); // a name stands straight above what it names
      for (const r of c.rows) {
        r.w = r.el.offsetWidth;
        r.left = cx + r.x - (side < 0 ? r.w : 0);
        r.top = cy + r.y - r.line;
        r.el.style.translate = `${r.left}px ${r.top}px`;
      }
      // What's written has its star on the edge of the arm. A quiet line has the only one.
      const name = c.rows[0], main = c.rows.length === 1 && c.loose[0];
      const at = c.rows.filter((r) => r.s || main).map((r) => along(g, r.star, side));
      const from = Math.min(...at, along(g, name.y, side)), to = Math.max(...at, from);
      const put = (l, o) => { const { x, y } = project(g, o.phi, o.rho); l.el.style.translate = `${cx + x}px ${cy + y}px`; return { ...l.s, ...o, loose: l !== main }; };
      c.stars = main ? [put(main, onArm(from, side))] : c.rows.filter((r) => r.s).map((r, i) => ({ ...r.s, ...onArm(at[i], side) }));
      // The rest have sunk into the dust inside the arm: a few around the middle of it, many in a trail behind.
      const loose = c.loose.filter((l) => l !== main), n = loose.length, step = Math.min(0.075, 1.75 / Math.max(1, n));
      loose.forEach((l, i) => c.stars.push(put(l, onArm(n > 4 ? from - 0.1 - i * step : from + (i % 2 ? 1 : -1) * (0.07 + 0.045 * i), side, 0.045 + wander(i) * 0.075))));
      // Its own dust is as long as what's written, and as bright as it matters.
      Object.assign(c, { x: (from + to) / 2, half: (to - from) / 2 + 0.24, glow: 0.16 + 1.5 * c.gl.weight ** 1.6 }, onArm((from + to) / 2, side));
    }
  }

  function tick() {
    const d = new Date();
    const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[ap]\.?m\.?$/i, '');
    if (clock.textContent !== t) clock.textContent = t;
    date.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    air.textContent = weatherLine(state.weather);
    return t;
  }

  function build(g) {
    el.style.setProperty('--u', `${g.u}px`);
    Object.assign(core.style, { left: `${g.cx}px`, top: `${g.cy}px` });
    labels.clear();
    const all = systems.map((sys) => ({ sys, gl: sys.glance() }));
    const most = Math.max(...all.map(({ gl }) => gl.weight));
    // Only one thing is ever the largest.
    const first = most >= LEAD && all.find(({ gl }) => gl.weight === most);
    shown = all.map((a) => make(a.sys, a.gl, a === first ? 'lead' : a.gl.weight >= NEWS ? 'news' : 'quiet'));
    fill(bodies, shown.map((c) => c.el));
    layout(g);
    tick();
    return { clusters: shown, links: state.links, next: all.find(({ gl }) => gl.next)?.gl.next };
  }

  return {
    ask, bodies, labels, build, tick, coming, told,
    // The type the dust must keep clear of.
    boxes: () => shown.flatMap((c) => c.rows.map((r) => ({ x: r.left, y: r.top, w: r.w, h: r.tall }))),
    stops: () => shown.map((c) => c.phi),
    door: (g, c, turn) => project(g, c.phi + turn, c.rho),
    find: (id) => shown.find((c) => c.id === id),
  };
}
