import { h, fill, shorter } from './util.js';
import { state, watch, changed, call, act, onEvent, isDemo } from './state.js';
import { createSky, still } from './sky.js';
import { geometry, spot, swing, offset, clampTo, indexAt, wraps } from './orbit.js';
import { createNotch } from './notch.js';
import { createCommand } from './command.js';
import { createHome } from './home.js';
import { createControls } from './controls.js';
import { createMessages } from './systems/messages.js';
import { createDay } from './systems/day.js';
import { createResearch } from './systems/research.js';
import { createApps } from './systems/apps.js';
import { createMac } from './systems/mac.js';
import { createAi } from './systems/ai.js';

const $ = (id) => document.getElementById(id);
const sky = createSky($('sky'));
const homeEl = $('home'), innerEl = $('inner'), overlay = $('overlay');
let g = geometry(innerWidth, innerHeight);

/* ---------- the systems, clockwise from the top ---------- */

const systems = [createMessages({ go }), createDay({ go }), createResearch({ go }), createApps({ go }), createMac({ go, animate }), createAi({ go, animate, refresh: refreshInner })];
/* ---------- motion ---------- */

let here = null; // the open system, or null at home
let room = null; // the last one opened: what's inside stays drawn while it closes
let turn = 0; // how far the galaxy has been turned, in places
let pos = 0; // which item is at the top of the open area
let p = 0; // 0 home, 1 inside
let q = 0; // 0 loop, 1 page
let reveal = still.matches ? 1 : 0;
let parted = 0; // 1 while the controls are open
let asking = 0; // 1 while the middle has opened up to show what a search found
let hot = null;
let list = [];
let landed = null; // key resting at the top
let scene = { clusters: [], links: [] };
let door = { x: 0, y: 0 }; // where the open area sits at home, from the middle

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
// Areas: the one under the pointer, or under the keyboard.
let warmed = null;
function point(el) {
  const key = el?.closest?.('[data-heat]')?.dataset.heat || null;
  if (key === warmed) return;
  warm(warmed, false);
  warm(key, true);
  warmed = key;
}
addEventListener('pointerover', (e) => point(e.target));
document.documentElement.addEventListener('pointerleave', () => point(null));
addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) point(e.target); });
// An area with a ring of its own wants to know what's pointed at on it, but not what turns past a resting pointer.
addEventListener('pointermove', (e) => { if (!grip) here?.point?.(e, g); });
document.documentElement.addEventListener('pointerleave', () => here?.point?.(null, g));

const fold = (t) => Math.min(1, Math.max(0, t));
// Whether anything travels, or only brightens where it is.
const stir = () => { const n = [...running.keys()], moving = lean !== 0 || n.some((k) => k !== 'pulse' && k !== 'pod' && k !== 'lines' && !k.startsWith('heat ')); return { moving, warming: !moving && n.length > 0 }; };
function draw() {
  const turned = turn + lean, still_ = 1 - fold(Math.abs(turn) * 5), n = list.length; // type at home gives way as soon as it turns
  const homeA = fold(1 - p * 2.6), innerA = fold((p - 0.3) / 0.4); // one hands over to the other: there is always something to read
  const placed = list.map((it, i) => ({ ...it, off: offset(i, pos + (here ? lean : 0), n), glow: it.glow ?? (it.bright ? 1.1 : 0.4) })).filter((it) => Math.abs(it.off) < 5);
  const angle = swing(home.stops(), here ? turn : turned), names = homeA && turn !== 0 ? home.names(g, angle) : [];
  if (p) placeItems(placed, n);
  const { pod, u } = g, near = (by, hold) => ({ x: pod.cx - pod.w / 2 - by * u, y: pod.cy - pod.h / 2 - (by / 9) * u, w: pod.w + 2 * by * u, h: pod.h + by * u, hold });
  // The middle is always true black: more of it while a search or an area is open.
  const tall = 110 + 150 * asking, wide = 160 + 85 * asking, middle = { x: g.cx - wide * g.u, y: g.cy - tall * g.u, w: 2 * wide * g.u, h: (tall + 110) * g.u, hold: homeA };
  if (p > 0.5) Object.assign(middle, { x: g.cx - 205 * g.u, y: g.loop.cy - 180 * g.u, w: 410 * g.u, h: 370 * g.u, hold: innerA });
  const told = { x: g.cx - 150 * g.u, y: g.cy + 118 * g.u, w: 300 * g.u, h: 30 * g.u, hold: home.labels.get(hot) ? homeA : 0 };
  // The dust thins out round the controls as they unfold, more the nearer it is, so nothing is cut out of it.
  const boxes = [near(0, 1), ...[75, 105, 135].map((by) => near(by, 0.5 * parted)), middle, told, ...(sample ? [sample] : []), ...names.map((b) => ({ ...b, hold: homeA * (1 - still_) })),
    ...(p < 1 ? home.boxes().map((b) => ({ ...b, hold: homeA * still_ * (1 - asking) })) : []), ...(p ? innerBoxes(placed, n).map((b) => ({ ...b, hold: b.hold * innerA })) : [])];
  const ring = p ? room?.ring?.(g) : null; // some areas have a second ring, round what is read
  if (ring) boxes.push(...ring.boxes.map((b) => ({ ...b, hold: innerA })));
  sky.draw({ ...stir(), ring, home: scene, items: placed, n, dpr, p, q, pos: pos + (here ? lean : 0), turn: angle, leaving: turned, asking, reveal, door, boxes, heat, hot, lit, pulse });

  homeEl.style.opacity = homeA;
  const z = 1 + p * 2;
  homeEl.style.transform = p ? `translate(${-door.x * p * z}px, ${-door.y * p * z}px) scale(${z})` : '';
  home.bodies.style.opacity = still_ * (1 - asking);
  home.coming.style.opacity = (1 - still_) * fold(1 - p * 8);
  innerEl.style.opacity = innerA;
  around.style.opacity = fold((p - 0.82) / 0.15); // names wait until their stars have come to them
  // What's read gives way as the ring turns from it, and what's next comes with its star.
  const top = list.findIndex((it) => it.key === landed), read = top < 0 ? 1 : 1 - fold(Math.abs(offset(top, pos, n)) * 2.2);
  centre.style.opacity = read;
  pages.style.opacity = bar.style.opacity = read * fold(q * 2 - 1);
  over.style.opacity = 1 - fold((1 - read) * 5); // the hours belong to a day at rest
  innerEl.style.transform = p < 1 ? `scale(${0.94 + 0.06 * innerA})` : '';
}

/* ---------- home ---------- */

const hoverable = (key) => ({ onpointerenter: () => hover(key), onpointerleave: () => hover(null), onfocus: () => hover(key), onblur: () => hover(null) });
const home = createHome({ el: homeEl, systems, go, hoverable, createCommand: (o) => createCommand({ ...o, run: (what) => controls.run(what) }), onQuery });
const { ask } = home;
let found = []; // what a search has found, by key: those stars stay lit

function onQuery(query, keys) {
  found = query ? keys : [];
  if (query && turn) unturn(); // typing is not turning
  light();
  if (!!query !== homeEl.classList.contains('asking')) {
    homeEl.classList.toggle('asking', !!query);
    animate('asking', asking, query ? 1 : 0, 340, (v) => { asking = v; });
  } else if (!running.size) draw();
}

let pulse = null;
function hover(key) {
  // Whole areas are warmed by point(), which also covers what's written beside them.
  if (!hot?.startsWith('sys:')) warm(hot, false);
  if (!key?.startsWith('sys:')) warm(key, true);
  hot = key;
  light();
  home.told.textContent = home.labels.get(hot) || '';
  if (!running.size) draw();
}
// What the thing under the pointer is joined to lights up with it.
let lit = new Set(), tracing = null, traced = null;
function light() {
  lit = new Set([...found, ...(hot ? [hot] : [])]);
  tracing = null;
  for (const l of state.links) if (l.a === hot || l.b === hot) { lit.add(l.a).add(l.b); tracing = hot; }
  if (hot && hot === scene.next) lit.add('now'); // how long until it belongs to it
  home.bodies.classList.toggle('tracing', !!tracing);
  for (const el of home.bodies.querySelectorAll('[data-key]')) el.classList.toggle('lit', lit.has(el.dataset.key));
  if (tracing === traced) return;
  traced = tracing;
  warm('lines', !!tracing);
  running.delete('pulse'); pulse = null;
  if (tracing && !still.matches) animate('pulse', 0, 1, 900, (v) => { pulse = v; }, () => { pulse = null; }, (k) => k);
}

function tick() { where.textContent = home.tick(); }
function buildHome() {
  scene = home.build(g);
  if (hot && !home.labels.has(hot)) hot = null;
  light();
  tick();
}

/* ---------- inside an area ---------- */

const homeBtn = h('button', { class: 'clockhome', onclick: () => go('home') }, 'Home');
const place = h('div', { class: 'where place' }), where = h('div', { class: 'where' }); // which area this is, and the time
const centre = h('div', { class: 'centre' });
const pages = h('div', { class: 'pages' });
const around = h('div', { class: 'around' }), over = h('div', { class: 'over' });
const bar = h('div', { class: 'bar' }); // under a page: whatever the open system puts there
innerEl.append(centre, place, where, bar, homeBtn, around, over, pages); // pages last, so Tab reaches everything else before going into one
const controls = createControls({ opened: (on) => animate('pod', parted, on ? 1 : 0, on ? 360 : 260, (v) => { parted = v; }) });
$('controls').append(controls.el);

const stars = new Map();
// Beside the upper half of the loop type stands on its star, and beside the lower half it hangs from it, so
// it always leads away from the arm.
// A little further from the middle where what's beside it has a length.
const lift = (s, tall, it) => fold((g.loop.cy - s.y) / (g.loop.ry * 0.5)) * (1 - q) * Math.max(0, tall - 27 * g.u) - (it.spans || it.stars?.some((x) => !x.quiet) ? 8 * g.u * ((s.y - g.loop.cy) / g.loop.ry) : 0);
// Beside the way home it stands a little further out, clear of the stars that come round there.
const away = (s) => s.side * 13 * g.u * (1 - q) * fold(((s.y - g.loop.cy) / g.loop.ry) * 3 - 2);
// What has no room for all of a note stops at a whole word, and says so. How large it came out is kept until its words or its room change.
function measure(el, note) {
  const at = el.lastChild;
  at.textContent = note;
  while (at.scrollHeight > at.clientHeight * 1.2 && at.textContent.includes(' ')) at.textContent = shorter(at.textContent);
  el.ariaLabel = at.textContent === note ? null : `${el.firstChild.textContent}, ${note}`;
  el.size = [el.offsetWidth, el.offsetHeight];
}
let roomy = 0; // the width there is for a name
function placeItems(placed, n) {
  const seen = new Set(), wide = q > 0.5 ? g.page.room : g.W / 2 - g.loop.rx - 30 * g.u;
  if (wide !== roomy) { roomy = wide; innerEl.style.setProperty('--w', `${wide}px`); for (const el of stars.values()) el.size = null; }
  for (const it of placed) {
    seen.add(it.key);
    let el = stars.get(it.key);
    if (!el) {
      el = h('button', { class: 'star', 'data-key': it.key, 'data-heat': `star:${it.key}`, onclick: () => spinTo(it.key) }, h('b'), h('small'));
      stars.set(it.key, el);
      around.append(el);
    }
    const name = it.title + (it.aside ? ` ${it.aside}` : '');
    if (el.firstChild.textContent !== name) { el.firstChild.replaceChildren(it.title, ...(it.aside ? [' ', h('i', {}, it.aside)] : [])); el.size = null; }
    el.ariaDescription = it.say || null; // what only its brightness shows
    // An item can put a small element of its own between its title and note.
    const face = el.childElementCount > 2 ? el.children[1] : null;
    if (face !== (it.face || null)) { face?.remove(); if (it.face) el.firstChild.after(it.face); el.size = null; }
    if (!el.size || el.note !== it.note) { el.note = it.note; measure(el, it.note || ''); }
    const s = spot(g, it.off, n, q), top = fold(Math.abs(it.off) * 2 - 0.4); // the one at the top is open in the middle, so its label steps aside
    el.className = `star${it.bright ? ' bright' : ''}${it.loud ? ' loud' : ''}${s.side < 0 ? ' left' : ''}`;
    el.style.translate = `${s.x + away(s)}px ${s.y - lift(s, el.size[1], it)}px`;
    el.style.opacity = s.alpha * top;
    el.style.visibility = top ? '' : 'hidden';
  }
  for (const [k, el] of stars) if (!seen.has(k)) { el.remove(); stars.delete(k); }
}
// The type inside an area, for the dust to keep clear of.
const wayBox = { x: 0, y: 0, w: 0, h: 0, hold: 1 };
function innerBoxes(placed, n) {
  const { u } = g;
  return [wayBox, ...placed.map((it) => {
    const el = stars.get(it.key), s = spot(g, it.off, n, q);
    const [w, tall] = el.size;
    return { x: away(s) + (s.side > 0 ? s.x + 22 * u : s.x - w), y: s.y - 9 * u - lift(s, tall, it), w: w - 22 * u, h: tall - 6 * u, hold: s.alpha * fold(Math.abs(it.off) * 2 - 0.4) };
  }), ...dots.map((d) => d.box).filter(Boolean)];
}

// The stars of the open one, where it has several: each can be pointed at, and says when it is.
let dots = [], dotted = '';
function placeDots(it) {
  const mine = (it?.stars || []).filter((s) => !s.quiet), sig = JSON.stringify([it?.key, mine, g.W, g.H]);
  if (sig === dotted) return;
  dotted = sig;
  let edge = -1e9;
  dots = mine.map((s) => {
    const o = spot(g, s.at - 0.5, list.length, running.get('shape')?.to ?? q), clear = o.x - edge > 46 * g.u;
    const el = h('button', { class: 'dot', tabindex: '-1', 'data-heat': `star:${s.key}`, 'aria-label': s.label, onclick: () => here && go(here.id, s.key) }, clear && s.when && h('small', {}, s.when));
    if (clear && s.when) edge = o.x;
    el.style.translate = `${o.x}px ${o.y}px`;
    return { el, box: clear && s.when ? { x: o.x - 18 * g.u, y: o.y - 34 * g.u, w: 36 * g.u, h: 16 * g.u, hold: 1 } : null };
  });
  over.replaceChildren(...dots.map((d) => d.el));
}

function refreshInner() {
  for (const s of systems) s.sync?.(pages);
  if (!here) return;
  const key = landed;
  list = here.items();
  const spin = running.get('spin'), i = list.findIndex((x) => x.key === (spin ? bound : key));
  if (i >= 0 && spin) { const by = i - spin.to; pos += by; spin.from += by; spin.to += by; } else if (i >= 0) pos = i;
  pos = clampTo(pos, list.length);
  innerEl.setAttribute('aria-label', here.title); place.textContent = here.title;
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
  placeDots(it);
  if (!running.size) draw();
}
function shape() {
  const { cx, loop, page, u } = g;
  innerEl.style.setProperty('--u', `${u}px`);
  Object.assign(centre.style, { left: `${cx - 220 * u}px`, top: `${loop.cy - 214 * u}px`, width: `${440 * u}px`, height: `${424 * u}px` });
  Object.assign(pages.style, { left: `${cx - page.hw}px`, top: `${page.cy - page.hh}px`, width: `${page.hw * 2}px`, height: `${page.hh * 2 + (bar.firstChild ? 0 : 38 * u)}px` }); // nothing under it, so it has that room too
  // Which area this is, the time and the way home are always at the foot of the ring, and the way home never moves; a
  // page's own bar is above them, inside it.
  const from = -26 * u - place.offsetWidth, across = 38 * u + homeBtn.offsetWidth - from, line = loop.cy + loop.ry - 2 * u, wide = 580 * u;
  for (const [el, x] of [[place, -26], [where, 30], [homeBtn, 38]]) Object.assign(el.style, { left: `${cx + x * u}px`, top: `${line}px` });
  Object.assign(bar.style, { left: `${cx - wide / 2}px`, top: `${page.bar}px`, width: `${wide}px` });
  Object.assign(wayBox, { x: cx + from, y: line - 16 * u, w: across, h: 32 * u });
}

let bound = null; // key the ring is turning to
function spin(to, ms) {
  const n = list.length;
  bound = list[indexAt(to, n)]?.key;
  // What's in the middle changes over halfway there.
  animate('spin', pos, to, ms, (v) => { const near = Math.abs(running.get('spin')?.to - v) < 0.5; pos = v; if (near && landed !== bound) land(); }, () => { if (wraps(list.length)) pos = indexAt(pos, list.length); land(); });
}
function spinTo(key) {
  const i = list.findIndex((x) => x.key === key);
  if (i >= 0) spin(pos + offset(i, pos, list.length), 420);
}

let trail = []; // where links from one area to another have led from, so Escape goes back along them
const back = () => { const from = trail.pop(); if (from) go(from.id, from.key, true); else go('home'); };

function leave(to, ms) {
  const { id } = here;
  here.open(null);
  here = null; landed = null; trail = [];
  document.body.dataset.at = 'home';
  homeEl.inert = false; innerEl.inert = true;
  running.delete('spin');
  turn = to;
  buildHome();
  door = home.door(g, home.find(id), swing(home.stops(), to));
  animate('fly', p, 0, ms, (v) => { p = v; }, () => { if (!here) { list = []; centre.replaceChildren(); placeItems([], 0); placeDots(null); } });
}
function go(id, key, returning) {
  closeOverlay();
  controls.show(false);
  stop();
  if (id === 'home') {
    if (!here) return;
    leave(0, 620);
    ask.input.focus();
    return;
  }
  const sys = systems.find((s) => s.id === id);
  if (!sys) return;
  if (here && here !== sys && !returning) trail.push({ id: here.id, key: landed });
  ask.clear(); // a search left half way doesn't stand in for home later
  // Something to start on, such as a search, rather than something already on the orbit.
  if (key && typeof key === 'object') key = sys.enter?.(key);
  // Some things live inside a place on the orbit, as an event does in a day.
  else if (sys.find) key = sys.find(key);
  const from = here;
  if (from !== sys) { from?.open(null); landed = null; }
  here = room = sys;
  document.body.dataset.at = id;
  list = sys.items();
  const i = key ? list.findIndex((x) => x.key === key) : -1;
  const at = list.findIndex((x) => x.key === landed);
  if (from === sys && i >= 0 && at >= 0) { if (!running.has('spin')) pos = at; return spinTo(key); }
  running.delete('spin'); pos = Math.max(0, i);
  door = home.door(g, home.find(id), swing(home.stops(), turn));
  homeEl.inert = true; innerEl.inert = false;
  if (document.activeElement && homeEl.contains(document.activeElement)) document.activeElement.blur();
  refreshInner();
  animate('fly', from ? 0.4 : p, 1, 720, (v) => { p = v; });
}

/* ---------- turning the galaxy: a dial with notches ---------- */

const notch = createNotch();
const NOTCH = 240; // ms for one place
const DWELL = 260; // ms at rest before a system opens
const CARRY = 800; // ms after one has opened by itself in which a flick still means the next place, not the next thing in it
let carry = 0, easeBack = 0;
let lean = 0;
let sample = null; // where it says this is sample data
let coming = null; // the area at the top while turning

function step(d) {
  leanTo(0);
  controls.show(false);
  if (here && performance.now() < carry) leave(systems.indexOf(here) + 1, 200);
  if (here) {
    const n = list.length;
    if (n) spin(clampTo(Math.round(running.get('spin')?.to ?? pos) + d, n), NOTCH);
  } else {
    stop();
    const to = Math.round(running.get('turn')?.to ?? turn) + d;
    arrive(to);
    animate('turn', turn, to, NOTCH, (v) => { turn = v; }, () => { opening = setTimeout(openTop, DWELL); });
  }
}
const slotOf = (t) => ((Math.round(t) % 7) + 7) % 7;
// The area a turn brings to the top brightens as it comes.
function arrive(to) {
  const key = slotOf(to) ? `sys:${systems[slotOf(to) - 1].id}` : null;
  if (key === coming) return;
  warm(coming, false); warm(key, true);
  coming = key;
}
let opening = 0;
const stop = () => { clearTimeout(opening); opening = 0; arrive(0); };
function openTop() {
  const slot = slotOf(turn);
  turn = slot;
  if (!here && slot) { go(systems[slot - 1].id); carry = performance.now() + CARRY; }
}
// Lets go of a turn before it opens anything.
function unturn() {
  stop();
  animate('turn', turn, Math.round(turn / 7) * 7, NOTCH, (v) => { turn = v; }, () => { turn = 0; });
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
  if (e.ctrlKey || overlay.className) return;
  // Up and down reads what runs on in the middle, and sets the volume on the controls. Everything else turns.
  if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
    const box = e.target.closest?.('textarea, .scroll, .results');
    if (box && box.scrollHeight > box.clientHeight + 1) return;
    if (e.target.closest?.('#controls')) { e.preventDefault(); controls.nudge(e.deltaY * (e.deltaMode ? 40 : 1)); return; }
  }
  e.preventDefault();
  const d = (Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode ? 40 : 1);
  const s = notch.feed(d, e.timeStamp);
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

let before = null; // what had the keyboard
function openSearch() {
  if (!here) { ask.input.focus(); return; }
  const c = createCommand({ go, run: controls.run, onDone: closeOverlay });
  before = document.activeElement;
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
  if (before?.isConnected) before.focus();
}

addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openSearch(); }
  if (e.key === 'Escape') {
    if (overlay.className) closeOverlay(); else if (here) back(); else if (turn) unturn(); else if (!isDemo) act('hide');
    return;
  }
  const at = document.activeElement, field = at?.matches(FIELD), typing = field && at.value; // a switch has the keyboard, but nothing is written in it
  if (here && !field && !overlay.className && scrolls(e.key, at)) e.preventDefault();
  else if (!typing && !overlay.className && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
  // Typing searches, wherever it isn't already going into something.
  else if (!overlay.className && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== ' ' && (!here || !field)) openSearch();
});
const FIELD = 'textarea, select, [contenteditable], webview, iframe, input:not([type=checkbox], [type=range])';
// What runs on in the middle is read with the keys that read a page, without going into it first.
function scrolls(key, at) {
  const box = [...innerEl.querySelectorAll('.centre .scroll, .pages > .on .scroll')].find((x) => x.scrollHeight > x.clientHeight + 1 && x.checkVisibility({ visibilityProperty: true }));
  const page = box && box.clientHeight * 0.85, by = box && { ArrowDown: 60, ArrowUp: -60, PageDown: page, PageUp: -page, End: 1e6, Home: -1e6, ' ': at?.matches('button, input') ? 0 : page }[key];
  if (by) box.scrollBy({ top: by, behavior: still.matches ? 'auto' : 'smooth' });
  return !!by;
}

onEvent('data', ({ key: k, value, error }) => {
  const sig = JSON.stringify(error || value);
  if (state[`_${k}`] === sig) return;
  state[`_${k}`] = sig;
  if (error) state.errors[k] = error; // keep the last good data on screen
  else { delete state.errors[k]; state[k] = value; }
  changed();
});
onEvent('shown', () => { tick(); if (!here) { ask.clear(); ask.input.focus(); } });
onEvent('key', (k) => { if (k === 'k') openSearch(); else if (k === 'escape') back(); });

// Home keeps what it said while an area is open, and says what's new when it is next seen.
function redraw() { if (here) tick(); else buildHome(); refreshInner(); controls.render(); if (!running.size) draw(); }
watch(redraw);
let sizing;
addEventListener('resize', () => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(() => { g = geometry(innerWidth, innerHeight); size(); if (here) buildHome(); redraw(); if (here) { door = home.door(g, home.find(here.id), swing(home.stops(), turn)); shape(); } draw(); }); });
setInterval(() => { if (!document.hidden) { tick(); if (!here && !running.size) redraw(); } }, 20000);

let dpr = 1;
function size() {
  dpr = devicePixelRatio || 1; sky.size(g, dpr);
  for (const x of [$('controls'), overlay]) x.style.setProperty('--u', `${g.u}px`);
  const b = document.querySelector('.sample')?.getBoundingClientRect();
  if (b) sample = { x: b.x, y: b.y, w: b.width, h: b.height, hold: 1 };
}

const boot = await call('boot');
Object.assign(state, { settings: boot.settings, topics: boot.topics, isMac: boot.isMac });
await document.fonts.load('13px "Mona Sans"').catch(() => {});
size();
innerEl.inert = true;
await call('loaded');
changed();
ask.input.focus();
animate('reveal', reveal, 1, 1300, (v) => { reveal = v; });
if (isDemo) { document.body.append(h('p', { class: 'sample' }, 'Sample data')); size(); }
document.body.dataset.at = 'home';
document.body.classList.add('ready');
