import { h, fill, time, until, weatherLine } from './util.js';
import { state, watch, changed, call, act, onEvent, eventsOn, isDemo } from './state.js';
import { createSky, dayAngle, minuteOf, still, SWELL } from './sky.js';
import { geometry, homeSpot, spot, offset, clampTo, indexAt, wraps } from './orbit.js';
import { createNotch } from './notch.js';
import { createCommand } from './command.js';
import { createControls } from './controls.js';
import { createMessages } from './systems/messages.js';
import { createDay } from './systems/day.js';
import { createResearch } from './systems/research.js';
import { createApps } from './systems/apps.js';
import { createMac } from './systems/mac.js';
import { createAi } from './systems/ai.js';
import { disc } from './shared.js';

const $ = (id) => document.getElementById(id);
const sky = createSky($('sky'));
const homeEl = $('home'), innerEl = $('inner'), overlay = $('overlay');
let g = geometry(innerWidth, innerHeight);

/* ---------- the systems, clockwise from the top ---------- */

const systems = [createMessages({ go }), createDay({ go }), createResearch({ go }), createApps({ go }), createMac({ go }), createAi({ go })];
const slotOf = (s) => systems.indexOf(s) + 1; // slot 0, the top, is home itself

/* ---------- motion ---------- */

let here = null; // the open system, or null at home
let turn = 0; // how far the home orbit has been turned
let pos = 0; // which item is at the top of the open orbit
let p = 0; // 0 home, 1 inside
let q = 0; // 0 ring, 1 page
let reveal = 0;
let hot = null;
let list = [];
let landed = null; // key resting at the top
let scene = { systems: [], events: [], links: [], weather: null };
let door = { x: 0, y: 0 }; // where the open system sits on the home orbit

const running = new Map();
let frameId = 0;
// Named animations; frames only run while something is moving.
const settle = (k) => 1 - (1 - k) ** 3;
const swell = (k) => 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2; // a little past, then back
function animate(name, from, to, ms, set, done, ease = settle) {
  if (still.matches || document.hidden || ms === 0) { running.delete(name); set(to); draw(); done?.(); return; }
  running.set(name, { from, to, ms, set, done, ease, t0: performance.now() });
  if (!frameId) frameId = requestAnimationFrame(frame);
}
function frame(t) {
  frameId = 0;
  for (const [name, a] of [...running]) {
    const k = Math.min(1, Math.max(0, (t - a.t0) / a.ms));
    a.set(k === 1 ? a.to : a.from + (a.to - a.from) * a.ease(k));
    if (k === 1) { running.delete(name); a.done?.(); }
  }
  draw();
  if (running.size && !frameId) frameId = requestAnimationFrame(frame);
}

// How warm each thing is: 1 while it's pointed at, cooling to 0 afterwards.
const heats = new Map();
const heat = (key) => heats.get(key) || 0;
function warm(key, on) {
  if (!key) return;
  animate(`heat ${key}`, heat(key), on ? 1 : 0, on ? 320 : 260, (v) => { if (v) heats.set(key, v); else heats.delete(key); }, null, on ? swell : settle);
}
// Bodies: the one under the pointer, or under the keyboard.
let hand = null, warmed = null;
function point(el) {
  const key = el?.closest?.('[data-heat]')?.dataset.heat || null;
  if (key === warmed) return;
  warm(warmed, false);
  warm(key, true);
  warmed = key;
}
addEventListener('pointerover', (e) => point(e.target));
document.documentElement.addEventListener('pointerleave', () => point(null));
addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) { hand = null; point(e.target); } });
addEventListener('pointermove', (e) => {
  hand = { x: e.clientX, y: e.clientY };
  if (warmed && !still.matches && !frameId) frameId = requestAnimationFrame(frame);
});

function draw() {
  for (const s of scene.systems) {
    Object.assign(s, homeSpot(g, slotOf(s.sys) - turn - lean));
    s.r *= 1 + SWELL * heat(`sys:${s.sys.id}`);
    s.el.style.translate = `${s.x}px ${s.y}px`;
    s.el.style.scale = s.r / g.home.B;
    // Moons and the ends of lines stay on the side that faces the middle.
    const a = Math.atan2(g.home.cy - s.y, g.home.cx - s.x), n = s.shown;
    s.moons.forEach((m) => {
      const at = a + ((m.place ?? (n - 1) / 2) - (n - 1) / 2) * Math.min(0.24, 1.3 / n);
      m.dx = Math.cos(at) * s.r; m.dy = Math.sin(at) * s.r;
      if (m.dot) m.dot.style.translate = `${Math.cos(at) * g.home.B}px ${Math.sin(at) * g.home.B}px`;
    });
  }
  const z = 1 + p * 2.4;
  const cam = { x: g.W / 2 + (door.x - g.W / 2) * p, y: g.H / 2 + (door.y - g.H / 2) * p, z };
  const near = { x: g.W / 2 + (door.x - cam.x) * z, y: g.H / 2 + (door.y - cam.y) * z };
  const iz = 0.16 + 0.84 * p;
  const n = list.length;
  const placed = list.map((it, i) => ({ ...it, off: offset(i, pos + lean, n) })).filter((it) => Math.abs(it.off) < 5);
  const homeA = Math.max(0, 1 - p * 1.8), innerA = Math.max(0, (p - 0.25) / 0.75);
  sky.draw({ home: { scene: { ...scene, hot: joint(hot), lit, heat, hand, pulse }, cam, alpha: homeA, reveal }, inner: { scene: { items: placed, n, q, heat, hand }, x: near.x, y: near.y, z: iz, alpha: innerA } });

  homeEl.style.opacity = homeA;
  homeEl.style.transform = `translate(${g.W / 2}px, ${g.H / 2}px) scale(${z}) translate(${-cam.x}px, ${-cam.y}px)`;
  innerEl.style.opacity = innerA;
  innerEl.style.transform = `translate(${near.x}px, ${near.y}px) scale(${iz}) translate(${-g.W / 2}px, ${-g.H / 2}px)`;
  if (p) placeItems(placed, n);
}

/* ---------- home ---------- */

const clock = h('div', { class: 'clock' }), date = h('div', { class: 'date' }), air = h('p', { class: 'air' }), next = h('p', { class: 'next' });
const ask = createCommand({ go, onQuery: (v) => homeEl.classList.toggle('asking', !!v) });
const core = h('div', { class: 'core' }, date, clock, air, h('div', { class: 'askbox' }, ask.input, ask.list), next);
const bodies = h('div', { class: 'bodies' });
homeEl.append(core, bodies);

const labels = new Map();
let pulse = null;
function hover(key) {
  // Whole bodies are warmed by point(), which also covers what's written inside them.
  if (!hot?.startsWith('sys:')) warm(joint(hot), false);
  if (!key?.startsWith('sys:')) warm(joint(key), true);
  hot = key;
  light();
  nextLine();
  if (!running.size) draw();
}
// Day's rows and the blocks on the ring are the same events, so they light the same lines.
const joint = (key) => key?.replace(/^day:/, '');
// What the thing under the pointer is joined to lights up with it.
let lit = new Set(), tracing = null, traced = null;
function light() {
  const key = joint(hot);
  lit = new Set(key ? [hot, key] : []);
  tracing = null;
  for (const l of state.links) if (l.a === key || l.b === key) { lit.add(l.a).add(l.b); tracing = key; }
  for (const el of bodies.querySelectorAll('.row')) el.classList.toggle('lit', lit.has(joint(el.dataset.key)));
  if (tracing === traced) return;
  traced = tracing;
  warm('lines', !!tracing);
  running.delete('pulse'); pulse = null;
  if (tracing && !still.matches) animate('pulse', 0, 1, 900, (v) => { pulse = v; }, () => { pulse = null; }, (k) => k);
}
const hoverable = (key) => ({ onpointerenter: () => hover(key), onpointerleave: () => hover(null), onfocus: () => hover(key), onblur: () => hover(null) });

function nextLine() {
  const now = Date.now(), today = eventsOn().filter((e) => !e.allDay);
  const live = today.find((e) => e.start <= now && e.end > now), soonest = today.find((e) => e.start > now);
  next.textContent = labels.get(hot)
    || (soonest && (!live || soonest.start - now < 1800000) ? `${soonest.title} ${until(soonest.start)}` : live ? `${live.title}, until ${time(live.end)}` : state.calendar ? 'Nothing else today' : '');
}
function tick() {
  const d = new Date();
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[ap]\.?m\.?$/i, '');
  clock.textContent = t;
  homeBtn.textContent = t;
  date.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  air.textContent = weatherLine(state.weather);
  nextLine();
}

function buildHome() {
  const { cx, cy, R } = g.home;
  homeEl.style.setProperty('--u', `${g.u}px`);
  Object.assign(core.style, { left: `${cx}px`, top: `${cy}px`, width: `${R * 1.62}px` });
  labels.clear();
  const events = eventsOn().filter((e) => !e.allDay).map((e) => {
    const start = Math.max(e.start, new Date().setHours(0, 0, 0, 0)), end = Math.min(e.end, new Date().setHours(24, 0, 0, 0));
    const a = dayAngle(minuteOf((start + end) / 2));
    labels.set(e.id, `${e.title}, ${time(e.start)} to ${time(e.end)}`);
    return { key: e.id, start, end, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R };
  });
  const built = systems.map((sys) => {
    const gl = sys.glance();
    const hotKey = `sys:${sys.id}`;
    const moons = gl.moons.map((m) => {
      labels.set(m.key, m.label);
      const on = { 'data-key': m.key, 'aria-label': m.label, onclick: m.run || (() => go(sys.id, m.item || m.key)), ...hoverable(m.key) };
      const { row } = m;
      if (m.icon) m.el = h('button', { class: 'tile', ...on }, disc(m.icon));
      else if (m.share) m.el = h('button', { class: 'share', style: { '--s': m.share, '--c': m.shade }, ...on });
      else if (row) m.el = h('button', { class: `row${row.lead ? ' lead' : ''}${row.wrap ? ' wrap' : ''}${row.half ? ' half' : ''}`, ...on }, row.big && h('span', { class: 'figure' }, row.big), h('b', {}, row.text), row.more && h('small', {}, row.more));
      else m.dot = h('button', { class: 'moon', ...on });
      return m;
    });
    const inside = moons.filter((m) => m.el).map((m) => m.el);
    const kind = moons[0]?.icon ? ' tiles' : moons[0]?.share ? ' shares' : '';
    const el = h('div', { class: 'system', 'data-heat': hotKey },
      h('button', { class: 'name', 'data-key': hotKey, 'aria-label': `${sys.title}. ${gl.note || ''}`, onclick: () => go(sys.id), ...hoverable(hotKey) }),
      h('div', { class: `inside${gl.alert ? ' alert' : ''}` },
        h('b', { class: 'title' }, sys.title),
        gl.big && h('span', { class: 'figure' }, gl.big), gl.under && h('span', { class: 'under' }, gl.under),
        inside.length > 0 && h('div', { class: `rows${kind}` }, inside),
        gl.note && h('span', { class: 'note' }, gl.note)),
      moons.filter((m) => m.dot).map((m) => m.dot));
    return { sys, el, moons };
  });
  fill(bodies, events.map((e) => h('button', { class: 'event', 'data-key': e.key, 'aria-label': labels.get(e.key), style: { left: `${e.x}px`, top: `${e.y}px` }, onclick: () => go('day', e.key), ...hoverable(e.key) })), built.map((b) => b.el));
  scene = { systems: built, events, links: state.links, weather: state.weather };
  arrange();
  if (hot && !labels.has(hot) && !hot.startsWith('sys:')) hot = null;
  light();
  tick();
}

// Each moon sits on the side its lines leave from, so lines from one body don't cross each other.
function arrange() {
  const { cx, cy } = g.home, way = new Map(), joined = new Set();
  const angle = (o) => Math.atan2(o.y - cy, o.x - cx);
  for (const e of scene.events) way.set(e.key, angle(e));
  for (const s of scene.systems) for (const m of s.moons) way.set(m.key, angle(homeSpot(g, slotOf(s.sys))));
  for (const l of state.links) if (way.has(l.a) && way.has(l.b)) joined.add(l.a).add(l.b);
  for (const s of scene.systems) {
    const from = angle(homeSpot(g, slotOf(s.sys)));
    const pull = (m) => state.links.filter((l) => l.a === m.key || l.b === m.key)
      .map((l) => way.get(l.a === m.key ? l.b : l.a)).filter((a) => a != null)
      .map((a) => ((a - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
      .reduce((far, d) => (Math.abs(d) > Math.abs(far) ? d : far), 0);
    // What's already written inside needs no dot, unless a line lands on it.
    const shown = s.moons.filter((m) => m.dot || joined.has(m.key));
    s.shown = shown.length;
    shown.map((m) => [m, pull(m)]).sort((x, y) => y[1] - x[1]).forEach(([m], i) => { m.place = i; });
  }
}

/* ---------- inside a system ---------- */

const homeBtn = h('button', { class: 'clockhome', 'aria-label': 'Back to home', title: 'Back to home', onclick: () => go('home') });
const where = h('div', { class: 'where' });
const centre = h('div', { class: 'centre' });
const pages = h('div', { class: 'pages' });
const around = h('div', { class: 'around' });
const bar = h('div', { class: 'bar' }); // under a page: whatever the open system puts there
innerEl.append(centre, where, bar, homeBtn, around, pages); // pages last, so Tab reaches everything else before going into one
const controls = createControls({ go });
$('controls').append(controls.el);

const stars = new Map();
function placeItems(placed, n) {
  const seen = new Set();
  for (const it of placed) {
    seen.add(it.key);
    let el = stars.get(it.key);
    if (!el) {
      el = h('button', { class: 'star', 'data-key': it.key, 'data-heat': `star:${it.key}`, onclick: () => spinTo(it.key) }, h('b'), h('small'));
      stars.set(it.key, el);
      around.append(el);
    }
    const s = spot(g, it.off, n, q);
    el.className = `star${it.bright ? ' bright' : ''}${s.r < 70 * g.u ? ' tiny' : ''}`;
    el.style.translate = `${s.x}px ${s.y}px`;
    el.style.scale = 1 + SWELL * heat(`star:${it.key}`);
    // The one at the top is open in the middle, so its label steps aside.
    el.style.opacity = s.alpha * Math.min(1, Math.max(0, Math.abs(it.off) * 2 - 0.4));
    el.style.setProperty('--r', `${s.r}px`);
    if (el.firstChild.textContent !== it.title) el.firstChild.textContent = it.title;
    if (el.lastChild.textContent !== (it.note || '')) el.lastChild.textContent = it.note || '';
    // An item can put a small element of its own between its title and note.
    const face = el.childElementCount > 2 ? el.children[1] : null;
    if (face !== (it.face || null)) { face?.remove(); if (it.face) el.firstChild.after(it.face); }
  }
  for (const [k, el] of stars) if (!seen.has(k)) { el.remove(); stars.delete(k); }
}

function refreshInner() {
  for (const s of systems) s.sync?.(pages);
  if (!here) return;
  const key = landed;
  list = here.items();
  if (key) {
    const i = list.findIndex((x) => x.key === key);
    if (i >= 0 && !running.has('spin')) pos = i;
  }
  pos = clampTo(pos, list.length);
  where.textContent = here.title;
  if (!running.has('spin')) land(); // a turn under way lands by itself
}

// Whatever has come to rest at the top opens in the middle.
function land() {
  if (!here) return;
  const it = list[indexAt(pos, list.length)];
  const fresh = it?.key !== landed;
  landed = it?.key || null;
  const isPage = it?.shape === 'page';
  if ((isPage ? 1 : 0) !== (running.get('shape')?.to ?? q)) animate('shape', q, isPage ? 1 : 0, 420, (v) => { q = v; });
  innerEl.classList.toggle('paged', isPage);
  const content = here.centre(it);
  if (centre.firstChild !== content) centre.replaceChildren(content);
  const under = isPage ? here.bar?.(it) : null;
  if (bar.firstChild !== (under || null)) bar.replaceChildren(...(under ? [under] : []));
  for (const f of pages.children) f.classList.toggle('on', f === it?.frame);
  if (fresh) here.open(it);
  shape();
  if (!running.size) draw();
}
function shape() {
  const { cx, ring, page, pod, u } = g;
  innerEl.style.setProperty('--u', `${u}px`);
  const w = ring.hw * 1.44, t = ring.hh * 0.74;
  Object.assign(centre.style, { left: `${cx - w / 2}px`, top: `${ring.cy - t}px`, width: `${w}px`, height: `${t * 2}px` });
  Object.assign(pages.style, { left: `${cx - page.hw}px`, top: `${page.cy - page.hh}px`, width: `${page.hw * 2}px`, height: `${page.hh * 2}px` });
  // Under a page, the name, the system's own bar and the clock share one line above the controls.
  const paged = innerEl.classList.contains('paged'), wide = bar.firstChild ? page.hw * 1.44 : 0;
  const line = (page.cy + page.hh + pod.cy - pod.h / 2) / 2;
  Object.assign(where.style, { left: `${paged ? cx - wide / 2 - 14 * u : cx}px`, top: `${paged ? line : ring.cy - ring.hh + 26 * u}px` });
  Object.assign(homeBtn.style, { left: `${paged ? cx + wide / 2 : cx}px`, top: `${paged ? line : ring.cy + ring.hh - 62 * u}px` });
  Object.assign(bar.style, { left: `${cx - wide / 2}px`, top: `${line}px`, width: `${wide}px` });
}

function spinTo(key) {
  const i = list.findIndex((x) => x.key === key);
  if (i < 0) return;
  const target = pos + offset(i, pos, list.length);
  animate('spin', pos, target, 420, (v) => { pos = v; }, () => land());
}

function go(id, key) {
  closeOverlay();
  clearTimeout(opening);
  if (id === 'home') {
    if (!here) return;
    here.open(null);
    here = null; landed = null;
    document.body.dataset.at = 'home';
    homeEl.inert = false; innerEl.inert = true;
    animate('turn', turn, 0, 560, (v) => { turn = v; });
    animate('fly', p, 0, 560, (v) => { p = v; }, () => { if (!here) { list = []; centre.replaceChildren(); placeItems([], 0); } });
    ask.input.focus();
    return;
  }
  const sys = systems.find((s) => s.id === id);
  if (!sys) return;
  // Something to start on, such as a search, rather than something already on the orbit.
  if (key && typeof key === 'object') key = sys.enter?.(key);
  // Some things live inside a place on the orbit, as an event does in a day.
  else if (sys.find) key = sys.find(key);
  const from = here;
  if (from !== sys) { from?.open(null); landed = null; }
  here = sys;
  document.body.dataset.at = id;
  list = sys.items();
  const i = key ? list.findIndex((x) => x.key === key) : -1;
  const at = list.findIndex((x) => x.key === landed);
  if (from === sys && i >= 0 && at >= 0) { if (!running.has('spin')) pos = at; return spinTo(key); }
  running.delete('spin');
  pos = Math.max(0, i);
  door = homeSpot(g, slotOf(sys) - turn);
  homeEl.inert = true; innerEl.inert = false;
  if (document.activeElement && homeEl.contains(document.activeElement)) document.activeElement.blur();
  refreshInner();
  animate('fly', from ? 0.3 : p, 1, 640, (v) => { p = v; });
}

/* ---------- turning the orbit: a dial with notches ---------- */

const notch = createNotch();
const NOTCH = 240; // ms for one place
const DWELL = 260; // ms at rest before a system opens
let lock = 0, easeBack = 0;
let lean = 0;

function step(d) {
  leanTo(0);
  if (here) {
    const n = list.length;
    if (!n) return;
    const to = clampTo(Math.round(running.get('spin')?.to ?? pos) + d, n);
    animate('spin', pos, to, NOTCH, (v) => { pos = v; }, () => { if (wraps(n)) pos = indexAt(pos, n); land(); });
  } else {
    clearTimeout(opening);
    const to = Math.round(running.get('turn')?.to ?? turn) + d;
    animate('turn', turn, to, NOTCH, (v) => { turn = v; }, () => { opening = setTimeout(openTop, DWELL); });
  }
}
let opening = 0;
function openTop() {
  const slot = ((Math.round(turn) % 7) + 7) % 7;
  turn = slot > 3 ? slot - 7 : slot;
  if (!here && slot) { lock = performance.now() + 640; go(systems[slot - 1].id); }
}

// Leaning on the dial moves it a little; it springs back if you don't push through.
function leanTo(v) {
  clearTimeout(easeBack);
  running.delete('lean');
  lean = v;
  if (v) easeBack = setTimeout(() => animate('lean', lean, 0, 160, (x) => { lean = x; }), 120);
  if (!frameId) frameId = requestAnimationFrame(frame);
}

addEventListener('wheel', (e) => {
  if (e.ctrlKey || overlay.className || e.target.closest?.('#controls')) return;
  // Inside the middle, scrolling reads; anywhere else, it turns.
  const box = here && e.target.closest?.('.letter, .thread, textarea, .scroll');
  if (box && box.scrollHeight > box.clientHeight + 1) return;
  if (e.target.closest?.('.results')) return;
  e.preventDefault();
  const d = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode ? 40 : 1);
  const s = notch.feed(d, e.timeStamp);
  // The flick that opened a system must not also turn the orbit inside it.
  if (performance.now() < lock) return;
  if (s) step(s); else leanTo(notch.lean * 0.12);
}, { passive: false });

// Dragging the sky turns it too, for a mouse or a touchscreen: one place for each stretch of drag.
const DRAG = 90;
let grip = null;
addEventListener('pointerdown', (e) => {
  if (e.button || overlay.className || e.target.closest?.('.centre, .pages, .core, .bar, #controls')) return;
  grip = { x: e.clientX, y: e.clientY, sum: 0, moved: false };
});
addEventListener('pointermove', (e) => {
  if (!grip) return;
  const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
  if (!grip.moved && Math.hypot(dx, dy) < 8) return;
  grip.moved = true;
  document.body.classList.add('turning');
  // The orbit follows the hand around the middle.
  const rx = e.clientX - g.cx, ry = e.clientY - g.H / 2, r = Math.hypot(rx, ry) || 1;
  grip.sum -= (dy * rx - dx * ry) / r;
  Object.assign(grip, { x: e.clientX, y: e.clientY });
  if (Math.abs(grip.sum) >= DRAG) { step(Math.sign(grip.sum)); grip.sum = 0; } else leanTo((grip.sum / DRAG) * 0.2);
});
const release = () => {
  if (!grip) return;
  const { moved } = grip;
  grip = null;
  document.body.classList.remove('turning');
  if (!moved) return;
  const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
  addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', swallow, { capture: true }), 50);
};
addEventListener('pointerup', release);
addEventListener('pointercancel', release);

/* ---------- search from anywhere, keys, data ---------- */

let back = null;
function openSearch() {
  if (!here) { ask.input.focus(); return; }
  const c = createCommand({ go, onDone: closeOverlay });
  back = document.activeElement;
  overlay.className = 'on';
  overlay.replaceChildren(h('div', { class: 'scrim', onclick: closeOverlay }), h('div', { class: 'askbox', role: 'dialog', 'aria-label': 'Search' }, c.input, c.list));
  innerEl.inert = true;
  c.input.focus();
}
function closeOverlay() {
  if (!overlay.className) return;
  overlay.className = '';
  overlay.replaceChildren();
  innerEl.inert = !here;
  if (back?.isConnected) back.focus();
}

addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openSearch(); }
  if (e.key === 'Escape') {
    if (overlay.className) closeOverlay(); else if (here) go('home'); else if (!isDemo) act('hide');
    return;
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement.value !== '';
  if (!typing && !overlay.className && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
  else if (!here && !overlay.className && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== ' ') ask.input.focus();
});

onEvent('data', ({ key: k, value, error }) => {
  const sig = JSON.stringify(error || value);
  if (state[`_${k}`] === sig) return;
  state[`_${k}`] = sig;
  if (error) state.errors[k] = error; // keep the last good data on screen
  else { delete state.errors[k]; state[k] = value; }
  changed();
});
onEvent('shown', () => { tick(); if (!here) ask.input.focus(); });
onEvent('key', (k) => { if (k === 'k') openSearch(); else if (k === 'escape') go('home'); });

function redraw() { buildHome(); refreshInner(); controls.render(); if (!running.size) draw(); }
watch(redraw);
let sizing;
addEventListener('resize', () => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(() => { g = geometry(innerWidth, innerHeight); sky.size(g); placeControls(); if (here) door = homeSpot(g, slotOf(here) - turn); redraw(); shape(); }); });
setInterval(() => { if (!document.hidden) { tick(); if (!here && !running.size) redraw(); } }, 20000);

function placeControls() {
  const { pod, u } = g, el = $('controls');
  el.style.setProperty('--u', `${u}px`);
  Object.assign(el.style, { left: `${pod.cx}px`, top: `${pod.cy + pod.h / 2}px` });
}

const boot = await call('boot');
Object.assign(state, { settings: boot.settings, topics: boot.topics, isMac: boot.isMac });
await document.fonts.load('13px "Mona Sans"').catch(() => {});
sky.size(g);
placeControls();
innerEl.inert = true;
await call('loaded');
changed();
ask.input.focus();
animate('reveal', 0, 1, 1100, (v) => { reveal = v; });
if (isDemo) document.body.append(h('p', { class: 'sample' }, 'Sample data'));
document.body.dataset.at = 'home';
document.body.classList.add('ready');
