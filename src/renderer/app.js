import { h, fill, time, until, compact, modelName, weatherLine, heat, ago, fuzzy } from './util.js';
import { state, watch, changed, call, act, onEvent, inbox, eventsOn, isDemo } from './state.js';
import { createSky, dayAngle } from './sky.js';
import { createCommand } from './command.js';
import { createComms } from './comms.js';
import { createDay } from './day.js';
import { createAi } from './ai.js';
import { createResearch } from './research.js';
import { createSetup } from './setup.js';
import { disc } from './shared.js';

const chart = document.getElementById('chart');
const viewsEl = document.getElementById('views');
const overlay = document.getElementById('overlay');
const sky = createSky(document.getElementById('sky'), chart);

/* ---------- moving around ---------- */

let where = 'home';
const views = { messages: createComms(nav), day: createDay(nav), research: createResearch(), ai: createAi(), settings: createSetup(nav) };
const ORDER = ['home', 'messages', 'day', 'research', 'ai'];

const tabs = h('nav', { class: 'top', 'aria-label': 'Views' });
const stage = h('div', { class: 'stage' }, Object.entries(views).map(([k, v]) => { v.el.classList.add('view'); v.el.dataset.view = k; return v.el; }));
viewsEl.append(tabs, stage);

function nav(to, arg) {
  closeOverlay();
  if (to === 'apps') return openApps();
  const from = where;
  where = to;
  const home = to === 'home';
  document.body.dataset.at = to;
  viewsEl.inert = home;
  chart.inert = !home;
  if (from === 'home' && !home) sky.fly(anchor(to));
  else if (home && from !== 'home') sky.fly(null);
  for (const [k, v] of Object.entries(views)) { v.el.classList.toggle('on', k === to); v.el.inert = k !== to; }
  drawTabs();
  if (home) { ask.input.focus(); drawHome(); }
  else {
    views[to].render();
    views[to].enter?.(arg, { fresh: from === 'home' });
    if (!viewsEl.contains(document.activeElement)) tabs.querySelector('[aria-current]')?.focus();
  }
}

function drawTabs() {
  const label = { home: 'Home' };
  const count = inbox().filter((m) => m.unread).length;
  fill(tabs, ORDER.map((k, i) => h('button', { 'data-key': `n-${k}`, 'aria-current': where === k ? 'page' : null, title: `Command ${i + 1}`, onclick: () => nav(k) }, label[k] || views[k].title, k === 'messages' && count ? h('em', {}, String(count)) : null)),
    h('span', { class: 'gap' }),
    h('button', { 'data-key': 'n-search', title: 'Command K', onclick: openSearch }, 'Search'),
    statusButton());
}

function anchor(to) {
  const { cx, cy, R2 } = sky.geo;
  return { messages: { x: cx - R2, y: cy }, day: { x: cx, y: cy }, ai: { x: cx + R2 * 0.95, y: cy - R2 * 0.35 }, research: { x: cx + R2 * 0.95, y: cy + R2 * 0.35 }, settings: { x: cx, y: cy - R2 } }[to];
}

/* ---------- home: one orbit ---------- */

const clock = h('div', { class: 'clock' });
const date = h('div', { class: 'date' });
const air = h('button', { class: 'line', onclick: () => nav(state.settings.place ? 'day' : 'settings') });
const next = h('button', { class: 'line next', onclick: () => nav('day') });
const ask = createCommand({ nav, onQuery: (q) => { document.body.classList.toggle('asking', !!q); sky.quiet(q ? 0.7 : 0); } });
const core = h('div', { class: 'core' }, date, clock, air, h('div', { class: 'askbox' }, ask.input, ask.list), next);
const bodies = h('div', { class: 'bodies' });
chart.append(core, bodies);

let hovered = null;
function hover(key) {
  hovered = key;
  sky.highlight(key);
  const near = new Set(key ? [key] : []);
  for (const l of state.links) { if (l.a === key) near.add(l.b); if (l.b === key) near.add(l.a); }
  document.body.classList.toggle('tracing', near.size > 1);
  for (const el of bodies.querySelectorAll('[data-star]')) el.classList.toggle('near', near.has(el.dataset.star));
  nextLine();
}
const hoverable = (key) => ({ onpointerenter: () => hover(key), onpointerleave: () => hover(null), onfocus: () => hover(key), onblur: () => hover(null) });

function nextLine() {
  const now = Date.now();
  const list = eventsOn().filter((e) => !e.allDay);
  const shown = list.find((e) => e.id === hovered);
  const live = list.find((e) => e.start <= now && e.end > now);
  const soon = list.find((e) => e.start > now);
  next.textContent = shown ? `${shown.title}, ${time(shown.start)} to ${time(shown.end)}`
    : soon && (!live || soon.start - now < 30 * 60000) ? `${soon.title} ${until(soon.start)}`
    : live ? `${live.title}, until ${time(live.end)}`
    : state.calendar ? 'Nothing else today'
    : state.settings.calendar ? (state.errors.calendar ? 'Calendar needs permission' : '') : 'Connect your calendar';
}

function tickClock() {
  const d = new Date();
  clock.textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[ap]\.?m\.?$/i, '');
  date.textContent = d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  air.textContent = state.weather ? weatherLine(state.weather) : state.settings.place ? '' : 'Set your place for weather';
  nextLine();
}

function drawHome() {
  if (!sky.geo) return;
  const { W, cx, cy, R, R2 } = sky.geo;
  core.style.left = `${cx}px`; core.style.top = `${cy}px`; core.style.width = `${R * 1.62}px`;
  tickClock();
  const stars = [];
  const out = [];
  const pitch = Math.min(60, (R2 * 1.52) / 8);
  const now = Date.now();

  const place = (side, slot, slots, { key, title, note, color, r = 4, bright, head, alert, onclick, link = true }) => {
    const y = cy + (slot - (slots - 1) / 2) * pitch;
    const x = cx + side * Math.sqrt(Math.max(0, R2 ** 2 - (y - cy) ** 2));
    if (!head) stars.push({ key, x, y, r, color, bright });
    const room = (side < 0 ? x : W - x) - 56;
    out.push(h('button', {
      class: `body ${side < 0 ? 'left' : 'right'}${head ? ' head' : ''}${bright ? ' bright' : ''}${alert ? ' alert' : ''}`, 'data-key': key, 'data-star': head ? null : key,
      style: { left: `${x}px`, top: `${y}px`, 'max-width': `${Math.min(340, room)}px` }, onclick, ...(link && !head ? hoverable(key) : {}),
    }, h('b', {}, title), note ? h('small', {}, note) : null));
  };

  // Left: people. Unread first, then most recent.
  const all = inbox();
  const unread = all.filter((m) => m.unread);
  const connected = state.settings.mail || state.settings.messages || state.settings.services?.length;
  const blocked = ['mail', 'messages'].some((k) => state.errors[k]);
  const people = [...unread, ...all.filter((m) => !m.unread)].slice(0, 7);
  const rows = Math.max(3, people.length + 1);
  place(-1, 0, rows, { head: true, alert: unread.length > 0, key: 'h-messages', title: 'Messages', onclick: () => nav(connected ? 'messages' : 'settings'),
    note: !connected ? 'Connect your accounts' : blocked && !all.length ? 'Needs permission' : unread.length ? `${unread.length} unread` : state.mail || state.messages ? 'All caught up' : '' });
  people.forEach((m, i) => place(-1, i + 1, rows, { key: m.id, title: m.from, note: m.subject || m.text, bright: m.unread, r: m.unread ? 5.5 : 3.5, color: heat((now - m.ts) / 3600000), onclick: () => nav('messages', m.id) }));

  // Right: AI above, research below.
  const models = (state.ai?.models || []).slice(0, 3);
  const topics = [...state.topics].sort((a, b) => b.updated - a.updated).slice(0, 7 - Math.max(1, models.length));
  const rowsR = Math.max(6, models.length + topics.length + 2.5);
  const top = Math.max(1, ...models.map((m) => m.tokens));
  place(1, 0, rowsR, { head: true, key: 'h-ai', title: 'AI usage', note: state.ai ? (state.ai.today ? `${compact(state.ai.today)} tokens today` : 'Nothing used today') : '', onclick: () => nav('ai') });
  models.forEach((m, i) => place(1, i + 1, rowsR, { key: `ai:${m.model}`, title: modelName(m.model), note: compact(m.tokens), r: 3.5 + 8 * Math.sqrt(m.tokens / top), color: 'rgb(225 225 225)', onclick: () => nav('ai'), link: false }));
  const base = models.length + 1.5;
  place(1, base, rowsR, { head: true, key: 'h-research', title: 'Research', note: topics.length ? '' : 'Search the web to start', onclick: () => nav('research') });
  topics.forEach((t, i) => place(1, base + 1 + i, rowsR, { key: t.id, title: t.title, note: ago(t.updated, now) === 'now' ? 'Just now' : ago(t.updated, now), r: 4, color: heat((now - t.updated) / 3600000), onclick: () => nav('research', t.id) }));

  // The ring: today's events.
  const events = eventsOn().filter((e) => !e.allDay).map((e) => {
    const s = Math.max(e.start, new Date().setHours(0, 0, 0, 0)), end = Math.min(e.end, new Date().setHours(24, 0, 0, 0));
    const mid = new Date((s + end) / 2);
    const a = dayAngle(mid.getHours() * 60 + mid.getMinutes());
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    out.push(h('button', { class: 'event', 'data-key': e.id, 'aria-label': `${e.title}, ${time(e.start)}`, style: { left: `${x}px`, top: `${y}px` }, onclick: () => nav('day', e.id), ...hoverable(e.id) }));
    return { key: e.id, start: s, end, x, y };
  });

  // Below: open apps, on the same orbit.
  const running = state.running || [];
  const step = 58 / R2;
  const max = R2 < 340 ? 6 : 8;
  const dock = running.slice(0, max);
  const n = dock.length + 1;
  [...dock, null].forEach((a, i) => {
    const ang = Math.PI / 2 - (i - (n - 1) / 2) * step;
    const pos = { left: `${cx + Math.cos(ang) * R2}px`, top: `${cy + Math.sin(ang) * R2}px` };
    out.push(a
      ? h('button', { class: 'app', 'data-key': `app-${a.path}`, 'aria-label': `Go to ${a.name}`, style: pos, onclick: () => act('openApp', a.path) }, disc(a), h('span', {}, a.name))
      : h('button', { class: 'app all', 'data-key': 'app-all', 'aria-label': 'All apps', style: pos, onclick: openApps }, h('span', { class: 'icon grid', 'aria-hidden': 'true' }, Array.from({ length: 9 }, () => h('i'))), h('span', {}, 'All apps')));
  });

  fill(bodies, h('div', { class: 'corner' }, statusButton()), out);
  const keys = new Set([...stars, ...events].map((s) => s.key));
  sky.set({ stars, events, links: state.links.filter((l) => keys.has(l.a) && keys.has(l.b)), weather: state.weather });
  if (hovered) hover(keys.has(hovered) ? hovered : null);
}

/* ---------- overlays: search, apps, controls ---------- */

let closeTo = null;
function openOverlay(kind, el) {
  closeTo = document.activeElement;
  overlay.className = `on ${kind}`;
  overlay.replaceChildren(h('div', { class: 'scrim', onclick: closeOverlay }), el);
  chart.inert = true; viewsEl.inert = true;
}
function closeOverlay() {
  if (!overlay.className) return;
  overlay.className = '';
  overlay.replaceChildren();
  chart.inert = where !== 'home'; viewsEl.inert = where === 'home';
  closeTo?.isConnected && closeTo.focus();
  closeTo = null;
}

function openSearch() {
  if (where === 'home') { closeOverlay(); ask.input.focus(); return; }
  const c = createCommand({ nav, onDone: closeOverlay });
  openOverlay('search', h('div', { class: 'askbox', role: 'dialog', 'aria-label': 'Search' }, c.input, c.list));
  c.input.focus();
}

function openApps() {
  const grid = h('div', { class: 'grid' });
  const box = h('input', { type: 'text', class: 'ask', placeholder: 'Find an app', 'aria-label': 'Find an app', oninput: draw, onkeydown: (e) => { if (e.key === 'Enter') grid.querySelector('.launch')?.click(); } });
  function draw() {
    const q = box.value.trim();
    const running = new Map((state.running || []).map((a) => [a.path, a]));
    const list = [...new Map([...running, ...(state.installed || []).map((a) => [a.path, a])]).values()]
      .map((a) => ({ ...a, score: q ? fuzzy(q, a.name) : 1 })).filter((a) => a.score)
      .sort((a, b) => b.score - a.score || running.has(b.path) - running.has(a.path) || a.name.localeCompare(b.name));
    fill(grid, list.map((a) => h('div', { class: running.has(a.path) ? 'open' : '' },
      h('button', { class: 'launch', 'data-key': `l-${a.path}`, onclick: () => { closeOverlay(); act('openApp', a.path); } }, disc(a), h('span', {}, a.name)),
      running.has(a.path) && h('button', { class: 'quit', 'aria-label': `Quit ${a.name}`, onclick: () => act('quitApp', running.get(a.path).pid) }, 'Quit'))),
    !list.length && h('p', { class: 'empty' }, q ? 'No app by that name.' : state.installed ? 'No apps found.' : 'Looking for your apps…'));
  }
  refreshOverlay = () => overlay.classList.contains('apps') && draw();
  openOverlay('apps', h('div', { class: 'launcher', role: 'dialog', 'aria-label': 'All apps' }, box, grid));
  draw();
  box.focus();
}

function statusButton() {
  const s = state.system;
  const bits = !s ? ['Controls'] : [s.battery && `Battery ${s.battery.percent}%`, s.wifi === false && 'Wi-Fi off', s.volume && (s.volume.muted || !s.volume.level ? 'Muted' : `Volume ${s.volume.level}%`)].filter(Boolean);
  return h('button', { class: 'status', 'data-key': 'status', 'aria-haspopup': 'dialog', onclick: openControls }, (bits.length ? bits : ['Controls']).map((b) => h('span', {}, b)));
}

function openControls() {
  const panel = h('div', { class: 'controls', role: 'dialog', 'aria-label': 'Controls' });
  let dragging = false;
  function draw() {
    if (dragging) return;
    const s = state.system || {};
    const set = (name, v) => act(name, v).then(() => act('refresh', 'system'));
    const sw = (label, on, name) => h('label', {}, h('span', {}, label), h('input', { type: 'checkbox', role: 'switch', 'data-key': `s-${name}`, checked: on, onchange: (e) => set(name, e.target.checked) }));
    fill(panel,
      s.volume && h('label', {}, h('span', {}, 'Volume'), h('input', { type: 'range', min: '0', max: '100', 'data-key': 'vol', value: String(s.volume.muted ? 0 : s.volume.level), onpointerdown: () => { dragging = true; }, onchange: (e) => { dragging = false; set('setVolume', e.target.value); } })),
      s.wifi != null && sw('Wi-Fi', s.wifi, 'setWifi'),
      sw('Dark mode', !!s.dark, 'setDark'),
      s.battery && h('p', {}, `Battery ${s.battery.percent}%${s.battery.charging ? ', charging' : ''}`),
      h('hr'),
      h('button', { onclick: () => nav('settings') }, 'Settings'),
      h('button', { onclick: () => { closeOverlay(); act('screenOff'); } }, 'Turn screen off'),
      h('button', { onclick: () => { closeOverlay(); act('sleep'); } }, 'Sleep'),
      h('button', { onclick: () => act('quit') }, 'Quit Commander'));
  }
  refreshOverlay = () => overlay.classList.contains('panel') && draw();
  openOverlay('panel', panel);
  draw();
  panel.querySelector('input, button')?.focus();
}
let refreshOverlay = () => {};

/* ---------- keys and events ---------- */

function key(k) {
  if (k === 'k') openSearch();
  else if (/^[1-5]$/.test(k)) nav(ORDER[k - 1]);
  else if (k === ',') nav('settings');
  else if (where === 'research' && k === 't') views.research.newTab();
  else if (where === 'research' && k === 'w') views.research.closeCurrent();
  else return false;
  return true;
}
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && key(e.key.toLowerCase())) { e.preventDefault(); return; }
  if (e.key === 'Escape') {
    if (overlay.className) closeOverlay();
    else if (where !== 'home') nav('home');
    else if (!isDemo) act('hide');
  } else if (where === 'home' && !overlay.className && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && e.key !== ' ' && document.activeElement !== ask.input) ask.input.focus();
});

onEvent('data', ({ key: k, value, error }) => {
  const sig = JSON.stringify(error || value);
  if (state[`_${k}`] === sig) return;
  state[`_${k}`] = sig;
  if (error) state.errors[k] = error; // keep the last good data on screen
  else { delete state.errors[k]; state[k] = value; }
  changed();
});
onEvent('shown', () => { if (where === 'home') { tickClock(); ask.input.focus(); } });
onEvent('open-tab', (url) => { if (where !== 'research') nav('research'); views.research.openTab(url); });
onEvent('key', key);

watch(() => {
  drawTabs();
  if (where === 'home') drawHome();
  views.messages.render(); // keeps chat services loaded, so unread counts stay live
  if (where !== 'home' && where !== 'messages') views[where].render();
  refreshOverlay();
});

let sizing;
addEventListener('resize', () => { cancelAnimationFrame(sizing); sizing = requestAnimationFrame(() => { sky.measure(); if (where !== 'home') sky.fly(anchor(where)); drawHome(); }); });
setInterval(() => { if (!document.hidden) { drawTabs(); if (where === 'home') drawHome(); else if (where === 'day') views.day.render(); } }, 20000);

const boot = await call('boot');
Object.assign(state, { settings: boot.settings, topics: boot.topics, isMac: boot.isMac });
await document.fonts.load('13px "Mona Sans"').catch(() => {});
sky.measure();
changed();
await call('loaded');
nav(state.settings.setupDone ? 'home' : 'settings');
if (where === 'home') { drawHome(); sky.open(); }
document.body.classList.add('ready');
