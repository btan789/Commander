import { h, fill } from '../util.js';
import { state, call, act, saveSettings, toast } from '../state.js';
import { disc } from '../shared.js';
import { GROUPS, groupApps, groupOf, move, sizes, whoIs } from './app-groups.js';

const HOLD = 500; // ms of pressing that asks for more
const ROOM = 28; // icons there is room for along the arm at home
const FEW = 7; // open apps there is room for beside a group's name
const count = (g) => (g.open ? `${g.open} open` : `${g.apps.length} ${g.apps.length === 1 ? 'app' : 'apps'}`);

export function createApps({ go }) {
  const el = h('article', { class: 'reader appset' });
  // Held-down Enter must not press what comes next, such as Open on a card.
  el.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter') e.preventDefault(); });
  const shelf = h('ul', { class: 'shelf scroll', onpointerleave: redraw });
  const gap = h('li', { class: 'apps-gap', role: 'presentation' }); // open ones above it, the rest below
  const tiles = new Map(); // path -> { el, button, app, face }
  const faces = new Map(); // group -> { el, sig }
  const opening = new Set(); // paths asked for, not open yet
  let now = null; // the open group
  let about = null; // path of the app being moved or quit
  let quitting = null; // { path, slow }
  let drawn = '', scrolled = 0, order = [], large = new Set(), inside = false;
  let press; // timer for a long press

  /* ---------- the ring ---------- */

  // A group is a name, and what's open in it: the same grey icons as on home, and as quick to switch to.
  // Pointed at, it shows a few of the rest too.
  // The second click of two may land here as the ring turns under it, and opens nothing.
  const mini = (a) => h('span', { onclick: (e) => { e.stopPropagation(); if (e.detail < 2) launch(a); } }, disc(a), h('em', {}, a.name));
  function face(g) {
    const on = g.apps.slice(0, g.open), shown = on.length > FEW ? on.slice(0, FEW - 1) : on, more = on.length - shown.length;
    const rest = g.apps.slice(g.open, g.open + Math.max(0, 5 - g.open));
    const f = faces.get(g.id) || { el: h('span', { 'aria-hidden': 'true' }) }, sig = JSON.stringify([more, [...shown, ...rest].map((a) => [a.path, a.name, !!a.icon, a.pid])]);
    if (f.sig !== sig) {
      f.sig = sig;
      f.el.className = `apps-few${on.length ? ' some' : ''}`;
      fill(f.el, shown.map(mini), more > 0 && `${more} more`, rest.length > 0 && h('span', { class: 'apps-shut' }, rest.map(mini)));
      faces.set(g.id, f);
    }
    return f.el;
  }

  const items = () => groupApps(state.installed, state.running, state.settings.appGroups).map((g) => ({
    key: `apps:${g.id}`, title: g.name, note: count(g), bright: g.open > 0, glow: 0.35 + Math.min(1, g.open * 0.4), face: face(g), g,
  }));

  /* ---------- opening and quitting ---------- */

  async function launch(app) {
    const { path } = app;
    if (opening.has(path)) return; // a double click opens once
    if (!app.pid) {
      opening.add(path);
      redraw();
      setTimeout(() => call('refresh', 'running').catch(() => {}), 1500);
      setTimeout(() => { if (opening.delete(path)) redraw(); }, 10000);
    }
    try { await call('openApp', path); } catch (err) { opening.delete(path); redraw(); toast(err.message); }
  }

  async function quit(app) {
    const mine = quitting = { path: app.path };
    redraw();
    try { await call('quitApp', app.pid); } catch (err) { if (quitting === mine) quitting = null; redraw(); return toast(err.message); }
    // An app with unsaved work stays open to ask about it.
    setTimeout(() => { if (quitting === mine) { mine.slow = true; redraw(); } }, 5000);
  }

  async function put(app, group) {
    if (groupOf(app, state.settings.appGroups) === group) return;
    const next = move(state.settings.appGroups, app, group);
    about = null;
    await saveSettings({ appGroups: next });
    if (state.settings.appGroups?.[whoIs(app)] === next[whoIs(app)]) toast(`${app.name} is now in ${GROUPS.find((g) => g.id === group).name}`);
    if (!el.contains(document.activeElement)) shelf.querySelector('button')?.focus({ preventScroll: true });
  }

  /* ---------- the middle ---------- */

  function tile(app) {
    let t = tiles.get(app.path);
    if (!t) {
      let from;
      const letGo = () => clearTimeout(press);
      t = {};
      t.button = h('button', { class: 'app', 'data-key': `open:${app.path}`,
        onclick: () => launch(t.app),
        oncontextmenu: (e) => { e.preventDefault(); more(t.app); },
        onpointerdown: (e) => { letGo(); from = e; if (!e.button) press = setTimeout(() => more(t.app), HOLD); },
        onpointermove: (e) => { if (from && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 8) letGo(); },
        onpointerup: letGo, onpointerleave: letGo, onpointercancel: letGo,
      });
      t.more = h('button', { class: 'more', 'data-key': `more:${app.path}`, onclick: () => more(t.app) });
      t.el = h('li', {}, t.button, t.more);
      tiles.set(app.path, t);
    }
    if (t.app?.name !== app.name || t.app?.icon !== app.icon) {
      t.button.replaceChildren(disc(app), h('span', { class: 'called' }, app.name));
      t.button.title = app.name;
    }
    t.app = app;
    t.el.className = `${large.has(app.path) ? 'large ' : ''}${app.pid ? 'open' : opening.has(app.path) ? 'opening' : ''}`;
    t.button.setAttribute('aria-label', app.pid ? `${app.name}, open` : app.name);
    t.more.setAttribute('aria-label', app.pid ? `More for ${app.name}: move, show in Finder or quit` : `More for ${app.name}: move or show in Finder`);
    t.more.title = 'More';
    return t.el;
  }

  function more(app) {
    clearTimeout(press); // the tile leaves the page, so it won't hear the release
    about = app.path;
    redraw();
    el.querySelector('.main')?.focus({ preventScroll: true });
  }
  function less() {
    const path = about;
    about = null;
    redraw();
    shelf.querySelector(`[data-key="${CSS.escape(`open:${path}`)}"]`)?.focus({ preventScroll: true });
  }
  // The first Escape puts the app back on its shelf; the next one goes home.
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !about || document.querySelector('#overlay.on')) return;
    e.stopPropagation();
    less();
  }, true);

  function redraw() { if (now) draw(now); }

  function centre(it) {
    if (!it) {
      now = about = null;
      const err = state.errors.installed || state.errors.running, waiting = !err && !state.installed;
      const sig = JSON.stringify([err?.message, waiting]);
      if (sig !== drawn) fill(el, h('div', { class: 'blank' }, h('h2', {}, waiting ? 'Finding your apps…' : err ? 'Can’t list your apps yet' : 'No apps found'), !waiting && h('p', {}, err?.message || 'Apps you install will appear here.'),
        err && h('button', { class: 'main', 'data-key': 'again', onclick: () => { act('refresh', 'installed'); act('refresh', 'running'); } }, 'Try again')));
      drawn = sig;
      return el;
    }
    if (it.key !== now?.key) about = null;
    now = it;
    draw(it);
    return el;
  }

  function draw({ key, g }) {
    const app = g.apps.find((a) => a.path === about);
    if (!app) about = null;
    for (const a of g.apps) if (a.pid) opening.delete(a.path);
    if (quitting && !g.apps.some((a) => a.path === quitting.path && a.pid)) quitting = null;
    // Nothing moves under the pointer, or a click could open the wrong app.
    const still = key === shelf.dataset.of && shelf.matches(':hover'), was = still ? order : [];
    const place = (a) => (was.indexOf(a.path) + 1 || was.length + 1);
    const apps = [...g.apps].sort((a, b) => place(a) - place(b));
    const waiting = !state.installed && !state.errors.installed, short = !state.installed && !!state.errors.installed;
    const sig = JSON.stringify([key, about, quitting, waiting, short, apps.map((a) => [a.path, a.name, !!a.icon, a.pid, opening.has(a.path)])]);
    if (sig === drawn) return;
    drawn = sig;
    if (shelf.isConnected) scrolled = shelf.scrollTop;
    if (shelf.dataset.of !== key) scrolled = 0;
    if (app) {
      const held = el.contains(document.activeElement);
      fill(el, card(app, g));
      if (held && !el.contains(document.activeElement)) el.querySelector('.main').focus({ preventScroll: true });
      return;
    }
    shelf.dataset.of = key;
    order = apps.map((a) => a.path);
    // What's open is large and comes first, and nothing closed is ever as large, whichever group it's in.
    if (!still) large = new Set(apps.filter((a) => a.pid).map((a) => a.path));
    const top = apps.filter((a) => large.has(a.path)).length, rest = apps.length - top;
    const { closed: [s, room], open: [big, wide] } = sizes(rest, top);
    for (const [k, v] of Object.entries({ '--rest': s, '--room': room, '--large': big, '--wide': wide })) shelf.style.setProperty(k, v);
    const list = apps.map(tile);
    if (top && rest) list.splice(top, 0, gap);
    for (const path of tiles.keys()) if (!g.apps.some((a) => a.path === path)) tiles.delete(path);
    // Tiles are kept, so what's on the shelf only moves when something really changed.
    if (list.length !== shelf.children.length || list.some((t, i) => shelf.children[i] !== t)) fill(shelf, list);
    if (shelf.parentNode !== el || el.childElementCount !== 2) fill(el, h('header', {}), shelf);
    const say = short ? 'Only open apps are shown for now' : [g.open && count(g), waiting && 'finding the rest…'].filter(Boolean).join(', ');
    el.firstChild.replaceChildren(h('h2', {}, g.name), h('p', {}, say));
    shelf.scrollTop = scrolled;
  }

  // One app: open it, quit it, find it, or say where it belongs.
  function card(app, g) {
    const busy = quitting?.path === app.path && quitting;
    const does = (key, text, onclick, extra) => h('button', { class: 'apps-word', 'data-key': key, onclick, ...extra }, text);
    return h('div', { class: `card${busy?.slow || app.name.length > 22 ? ' tight' : ''}` },
      disc(app), h('h2', {}, app.name),
      busy?.slow && h('p', { role: 'status' }, 'Still open. It may be asking you to save your work.'),
      h('div', { class: 'does' },
        h('button', { class: 'main', 'data-key': 'go', onclick: () => launch(app) }, app.pid ? 'Switch to it' : opening.has(app.path) ? 'Opening…' : 'Open'),
        // The Mac starts Finder again as soon as it quits.
        app.pid && app.id !== 'com.apple.finder' && does('quit', busy && !busy.slow ? 'Quitting…' : 'Quit', () => { if (!busy || busy.slow) quit(app); }, { 'aria-disabled': busy && !busy.slow && 'true' }),
        does('show', 'Show in Finder', () => act('showApp', app.path))),
      h('p', { id: 'keep-in' }, 'Keep it in'),
      h('div', { class: 'choose', role: 'group', 'aria-labelledby': 'keep-in' }, GROUPS.map((x) => does(`in:${x.id}`, x.name, () => (x.id === g.id ? less() : put(app, x.id)), { 'aria-pressed': String(x.id === g.id) }))),
      h('button', { class: 'plain', 'data-key': 'back', onclick: less }, `Back to ${g.name}`));
  }

  return {
    id: 'apps', title: 'Apps', items, centre,
    open(it) {
      if (!it) now = about = null;
      // Apps may have come or gone since the last look. The list is large, so it waits until the way in has finished.
      else if (!inside) setTimeout(() => call('refresh', 'installed').catch(() => {}), 1000);
      inside = !!it;
    },
    glance() {
      const on = state.running || [], few = on.length > ROOM ? on.slice(0, ROOM - 1) : on;
      return { weight: 0.3, line: on.length ? `${on.length} open` : state.running ? 'None open' : state.errors.running ? 'Can’t list them yet' : '',
        // Each one open is an icon on the arm: home.js knows how to string them along it.
        ...(on.length ? { apps: true, stars: [...few.map((a) => ({ key: `app:${a.path}`, label: a.name, app: a, v: 0.42, run: () => act('openApp', a.path) })),
          ...(few.length < on.length ? [{ key: 'apps', label: '', app: { name: `${on.length - few.length} more`, mark: `+${on.length - few.length}` }, v: 0.42, run: () => go('apps') }] : [])] } : { stars: [{ key: 'apps', label: '', v: 0.3 }] }) };
    },
  };
}
