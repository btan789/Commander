// Home: six areas gathered along the arms, and the time in the dark middle.
// What needs the person now is set large; a quiet area is one small line beside its stars.
import { h, fill, weatherLine } from './util.js';
import { state } from './state.js';
import { ARM, armRho, project, shore, unproject } from './orbit.js';

const TAU = Math.PI * 2;

const LEAD = 0.6, NEWS = 0.45; // how much something must matter to be set large, and to be written out at all
const SIDES = { messages: 1, day: 1, research: 1, apps: -1, mac: -1, ai: -1 };
const REST = { messages: -212, day: 8, research: 206, ai: -200, mac: 4, apps: 196 }; // where each would like to be, in u from the middle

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
    const lead = gl.stars.find((s) => s.text && !s.now);
    const parts = level === 'quiet' && !gl.words ? [] : gl.stars.filter((s) => s.text);
    const press = (s) => ({ 'data-key': s.key, 'aria-label': s.label, onclick: s.run || (() => go(sys.id, s.item || s.key)), ...hoverable(s.key) });
    const rows = gl.words ? [{ el: h('div', { class: 'words' }, parts.map((s) => h('button', press(s), s.icon && h('img', { src: s.icon, alt: '' }), s.text))) }]
      : parts.map((s) => ({ s, el: h('button', { class: `row${s === lead ? ` ${level}` : ''}${s.now ? ' now' : ''}${s === lead && s.text.length > 30 ? ' long' : ''}`, ...press(s) }, h('b', {}, s.text), s.more && h('small', {}, s.more)) }));
    rows.push({ el: h('button', { class: 'name', 'data-key': `sys:${sys.id}`, 'aria-label': `${sys.title}. ${gl.line}`, onclick: () => go(sys.id), ...hoverable(`sys:${sys.id}`) }, h('b', {}, sys.title), ' ', gl.line) });
    // Stars nobody has written beside can still be pointed at.
    const loose = gl.stars.filter((s) => gl.words || !parts.includes(s)).map((s) => ({ s, el: h('button', { class: 'point', tabindex: '-1', ...press(s) }) }));
    for (const s of gl.stars) labels.set(s.key, s.label);
    labels.set(`sys:${sys.id}`, '');
    const side = SIDES[sys.id];
    return { id: sys.id, sys, side, level, gl, rows, loose, el: h('div', { class: `system ${side > 0 ? 'right' : 'left'} ${level}`, 'data-heat': `sys:${sys.id}` }, rows.map((r) => r.el), loose.map((l) => l.el)) };
  }

  // Each row starts at the edge of the arm, so the arm is the margin the type is set to.
  function layout(g) {
    const { u, cx, cy } = g, gap = 17 * u, rim = 20 * u;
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
            r.x = shore(g, r.y, side) + side * gap;
            r.el.style.maxWidth = `${g.W / 2 - rim - Math.abs(r.x)}px`;
            r.tall = r.el.offsetHeight;
            y += r.tall; c.tall += r.tall;
          }
        }
        // Keep to the window, and out of each other's way.
        const space = 20 * u, top = -cy + 26 * u, end = cy - 60 * u;
        const settle = (list, dir, wall) => { let edge = wall; for (const c of list) { const half = c.tall / 2; c.y = dir > 0 ? Math.max(c.y, edge + half) : Math.min(c.y, edge - half); edge = c.y + dir * (half + space); } };
        settle(column, 1, top); settle([...column].reverse(), -1, end); settle(column, 1, top);
      }
    }
    for (const c of shown) {
      const { side } = c;
      for (const r of c.rows) {
        r.w = r.el.offsetWidth;
        r.left = cx + r.x - (side < 0 ? r.w : 0);
        r.top = cy + r.y - r.line;
        r.el.style.translate = `${r.left}px ${r.top}px`;
      }
      const place = (s, x, y) => ({ ...s, ...unproject(g, x, y) });
      const stars = c.rows.filter((r) => r.s).map((r) => place(r.s, r.x - side * gap, r.y));
      // A quiet line has the brightest of its stars beside it.
      const name = c.rows.at(-1), main = !stars.length && !c.gl.words && [...c.loose].sort((a, b) => b.s.v - a.s.v)[0];
      if (main) { stars.push(place(main.s, name.x - side * gap, name.y)); main.el.style.translate = `${cx + name.x - side * gap}px ${cy + name.y}px`; }
      // The rest lie along the arm itself, just inside the type, close together but never on top of one another.
      const mid = unproject(g, shore(g, c.y, side), c.y), loose = c.loose.filter((l) => l !== main), n = loose.length, arm = side > 0 ? 0 : Math.PI;
      const inArm = (phi) => armRho((((phi - ARM.from - arm) % TAU) + TAU) % TAU), step = Math.min(0.062, 1.7 / Math.max(1, n));
      loose.forEach(({ s, el: hit }, i) => {
        const phi = mid.phi + (c.gl.words ? i - n - 0.4 : n > 9 ? 3 - i : i - (n - 1) / 2) * step, rho = inArm(phi) - (main ? 0.06 : 0.02) - wander(i) * 0.085, o = project(g, phi, rho);
        stars.push({ ...s, phi, rho });
        hit.style.translate = `${cx + o.x}px ${cy + o.y}px`;
      });
      c.stars = stars;
      // Its dust runs the length of what's written, from the first star to the last and a little past.
      const written = c.rows.filter((r) => r.s), glow = 0.4 + 1.1 * c.gl.weight;
      if (!written.length) { const phi = mid.phi - (c.gl.words ? 0.2 : 0); Object.assign(c, { phi, rho: inArm(phi), span: [0.42, ARM.b * 0.42], glow }); continue; }
      const end = (y) => unproject(g, shore(g, y, side) - side * gap, y), a = end(written[0].y - 30 * u), b = end(written.at(-1).y + 30 * u);
      const turn = Math.atan2(Math.sin(b.phi - a.phi), Math.cos(b.phi - a.phi));
      Object.assign(c, { phi: a.phi + turn / 2, rho: (a.rho + b.rho) / 2, span: [turn, b.rho - a.rho], glow });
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
    return { clusters: shown, links: state.links };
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
