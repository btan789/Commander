// Home: six areas gathered along the arms, and the time in the dark middle.
// What needs the person now is set large; a quiet area is one small line beside its star.
import { h, fill, weatherLine } from './util.js';
import { state } from './state.js';
import { disc } from './shared.js';
import { TOP, along, onArm, project, shore, strand } from './orbit.js';

const LEAD = 0.6, NEWS = 0.45; // how much something must matter to be set large, and to be written out at all
const SIDES = { messages: 1, day: 1, research: 1, apps: -1, mac: -1, ai: -1 };
const REST = { messages: -214, day: -26, research: 214, ai: -196, mac: -62, apps: 36 }; // how high each name stands, in u from the middle: always the same, whatever is under it

// The thing that matters most is set as large as its room allows, without breaking a word: how large, in u, and over
// how many lines. Two lines rather than three, and a person's name stays whole for as long as it can.
const FIT = [[46, 2], [42, 2], [38, 2], [35, 2], [35, 3], [30, 4], [26, 4], [22, 4], [19, 4], [17, 5]], NAME = [[45, 1], [40, 1], [35, 1], [30, 1], ...FIT.slice(6)];
const TALL = 160; // the most room it can take, in u
const TAU = Math.PI * 2;

const wander = (i) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1; // the same irregular place every time

// What pointing at a star says under the search: only what isn't already written beside it.
export const unsaid = (s, written) => (!written ? s.label : !s.more && s.label.startsWith(`${s.text}: `) ? s.label.slice(s.text.length + 2) : '');

export function createHome({ el, systems, go, hoverable, onQuery, createCommand }) {
  const clock = h('div', { class: 'clock' }), date = h('div', { class: 'date' }), air = h('p', { class: 'air' }), told = h('p', { class: 'next' });
  const ask = createCommand({ go, onQuery });
  const core = h('div', { class: 'core' }, date, clock, air, h('div', { class: 'askbox' }, ask.input, ask.list), told);
  const bodies = h('div', { class: 'bodies' });
  const coming = h('div', { class: 'coming', 'aria-hidden': 'true' }, systems.map((s) => h('p', {}, s.title))); // what each part of the galaxy is, while it turns
  el.append(core, bodies, coming);

  const labels = new Map();
  let shown = [];

  function make(sys, gl, level) {
    const lead = gl.stars.find((s) => s.text && !s.now), apps = gl.apps ? gl.stars : [], parts = level === 'quiet' ? [] : gl.stars.filter((s) => s.text);
    // A quiet area is one line and one star: pointing at either is pointing at both.
    const only = !parts.length && !gl.apps && gl.stars[0];
    const press = (s) => ({ 'data-key': s.key, 'aria-label': s.label, onclick: s.run || (() => go(sys.id, s.item || s.key)), ...hoverable(s.key) });
    const rows = parts.map((s) => ({ s, el: h('button', { class: `row${s === lead ? ` ${level}` : ''}`, ...press(s) }, h('b', {}, s.text), s.more && h('small', {}, s.more)) }));
    rows.unshift({ el: h('button', { class: 'name', 'data-key': only?.key || `sys:${sys.id}`, 'aria-label': `${sys.title}. ${gl.line}`, onclick: () => go(sys.id), ...hoverable(only?.key || `sys:${sys.id}`) }, h('b', {}, sys.title), ' ', gl.line) });
    // Unread messages and later events beyond the ones written out: stars that can still be pointed at.
    const loose = gl.stars.filter((s) => !parts.includes(s) && !apps.includes(s)).map((s) => ({ s, el: h('button', { class: 'point', tabindex: '-1', ...press(s), ...(s === only && { onclick: () => go(sys.id) }) }) }));
    // Open apps are stars with a face, and say their name when pointed at.
    const icons = apps.map((s) => ({ s, el: h('button', { class: 'home-app', ...press(s) }, disc(s.app), h('span', {}, s.app.name)) }));
    for (const s of gl.stars) labels.set(s.key, s === only || gl.apps ? '' : unsaid(s, parts.includes(s)));
    labels.set(`sys:${sys.id}`, '');
    const side = SIDES[sys.id];
    return { id: sys.id, sys, side, level, gl, rows, loose, icons, el: h('div', { class: `system ${side > 0 ? 'right' : 'left'} ${level}`, 'data-heat': `sys:${sys.id}` }, rows.map((r) => r.el), [...loose, ...icons].map((l) => l.el)) };
  }

  const half = (r) => parseFloat(getComputedStyle(r.el.firstElementChild || r.el).lineHeight) / 2;
  // The largest size whose longest word still fits, in as few lines as asked.
  function fit(b, width, u, sizes) {
    const kept = `${width.toFixed(1)} ${u}`;
    if (b.dataset.fit === kept) return false;
    b.dataset.fit = kept;
    b.style.overflowWrap = 'normal';
    for (const [size, lines] of sizes) {
      b.style.fontSize = `${size * u}px`;
      b.classList.toggle('long', size < 35);
      if (b.scrollWidth <= width + 1 && b.scrollHeight <= Math.min(TALL, lines * size * 1.1 + 6) * u) return true;
    }
    b.style.overflowWrap = ''; // one enormous word has to break somewhere
    return true;
  }

  // Each row starts at the edge of the arm, so the arm is the margin the type is set to.
  function layout(g) {
    const { u, cx, cy } = g, gap = 19 * u, rim = 56 * u;
    for (const side of [1, -1]) {
      const column = shown.filter((c) => c.side === side).sort((a, b) => REST[a.id] - REST[b.id]);
      for (let pass = 0; pass < 3; pass++) {
        for (const c of column) c.y = REST[c.id] * u - (c.rows[0].line || 0) + (c.tall ||= 0) / 2;
        // Keep to the window, and out of each other's way.
        const space = 34 * u, top = -cy + 34 * u, end = cy - 66 * u;
        const settle = (list, dir, wall) => { let edge = wall; for (const c of list) { const half = c.tall / 2; c.y = dir > 0 ? Math.max(c.y, edge + half) : Math.min(c.y, edge - half); edge = c.y + dir * (half + space); } };
        settle(column, 1, top); settle([...column].reverse(), -1, end); settle(column, 1, top);
        for (const c of column) {
          let y = c.y - c.tall / 2;
          c.tall = 0;
          for (const r of c.rows) {
            const line = r.line ||= half(r);
            r.y = y + line;
            // All of it clears the arm, down to its last line.
            const foot = r.y + Math.max(0, (r.tall || 0) - 2.2 * line), [x, low] = [r.y, foot].map((v) => side * shore(g, v, side));
            r.x = side * (Math.max(x, low) + gap);
            r.star = low > x + gap ? (r.y + foot) / 2 : r.y;
            const width = g.W / 2 - rim - Math.abs(r.x);
            r.el.style.maxWidth = `${width}px`;
            if (r.el.classList.contains('lead') && fit(r.el.firstChild, width, u, c.id === 'messages' ? NAME : FIT)) { r.line = half(r); r.y = y + r.line; } // its star sits level with its first line
            r.tall = r.el.offsetHeight;
            const after = r.el.classList.contains('lead') && r !== c.rows.at(-1) ? 9 * u : 0; // what follows is something else
            y += r.tall + after; c.tall += r.tall + after;
          }
        }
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
      const { size, places } = strand(g, name.y + 38 * u, side, c.icons.length);
      places.forEach((o, i) => {
        for (const [k, v] of Object.entries({ translate: `${cx + o.left}px ${cy + o.top}px`, '--s': `${size}px`, '--nx': o.nx, '--ny': o.ny })) c.icons[i].el.style.setProperty(k, v);
        at.push(o.x);
      });
      const from = Math.min(...at, along(g, name.y, side)), to = Math.max(...at, from);
      const put = (l, o) => { const { x, y } = project(g, o.phi, o.rho); l.el.style.translate = `${cx + x}px ${cy + y}px`; return { ...l.s, ...o, loose: l !== main }; };
      c.stars = main ? [put(main, onArm(from, side))] : c.rows.filter((r) => r.s).map((r, i) => ({ ...r.s, ...onArm(at[i], side) }));
      // Beside the one thing that leads, no other star is as bright.
      if (c.level !== 'lead') c.stars = c.stars.map((s) => ({ ...s, v: Math.min(s.v, 0.6) }));
      places.forEach(({ phi, rho }, i) => c.stars.push({ ...c.icons[i].s, phi, rho }));
      // The rest have sunk into the dust inside the arm: a few around the middle of it, many in a trail behind.
      const loose = c.loose.filter((l) => l !== main), n = loose.length, step = Math.min(0.075, 1.75 / Math.max(1, n));
      loose.forEach((l, i) => c.stars.push(put(l, onArm(n > 4 ? from - 0.1 - i * step : from + (i % 2 ? 1 : -1) * (0.07 + 0.045 * i), side, 0.045 + wander(i) * 0.075))));
      // Its own dust is as long as what's written, and as bright as it matters.
      Object.assign(c, { x: (from + to) / 2, half: (to - from) / 2 + 0.24, glow: 0.16 + 1.5 * c.gl.weight ** 1.6 }, onArm((from + to) / 2, side));
    }
  }

  // While it turns, each area's name goes round beside it, outside the arm, and the one at the top is the largest.
  function names(g, turn) {
    return shown.map((c, i) => {
      const { u } = g, el = coming.children[i], o = project(g, c.phi + turn, c.rho), long = Math.hypot(o.x, o.y), [nx, ny] = [o.x / long, o.y / long];
      const off = Math.abs(((((c.phi + turn - TOP) % TAU) + TAU + Math.PI) % TAU) - Math.PI), near = Math.max(0, 1 - off * 1.6), size = 1 + 0.6 * near;
      const [w, tall] = (el.size ||= {})[u] ||= [el.offsetWidth / 2, el.offsetHeight / 2], out = 20 * u + size * Math.hypot(nx * w, ny * tall);
      const keep = (v, most) => Math.max(-most, Math.min(most, v)), x = keep(o.x + nx * out, g.cx - size * w - 20 * u), y = keep(o.y + ny * out, g.cy - size * tall - 20 * u);
      el.style.transform = `translate(${g.cx + x - w}px, ${g.cy + y - tall}px) scale(${size})`;
      el.style.opacity = 0.62 + 0.38 * near;
      return { x: g.cx + x - size * w, y: g.cy + y - size * tall, w: 2 * size * w, h: 2 * size * tall };
    });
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
    ask, bodies, labels, build, tick, coming, names, told,
    // The type the dust must keep clear of.
    boxes: () => shown.flatMap((c) => [...c.rows.map((r) => ({ x: r.left, y: r.top, w: r.w, h: r.tall })), ...c.icons.filter((i) => i.el.matches(':hover, :focus-visible')).map((i) => { const { x, y, width: w, height: h } = i.el.lastChild.getBoundingClientRect(); return { x, y, w, h }; })]),
    stops: () => shown.map((c) => c.phi),
    door: (g, c, turn) => project(g, c.phi + turn, c.rho),
    find: (id) => shown.find((c) => c.id === id),
  };
}
