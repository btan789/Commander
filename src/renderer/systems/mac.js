// Settings: what Commander is connected to, and how it behaves. On the ring what is connected is a
// star with dust round it and what is off is dark; in the middle one sentence says whether it works, with the switch for it.
// The controls for sound, Wi-Fi, screen and power live below the middle, in controls.js.
import { h, fill, sky } from '../util.js';
import { state, call, act, changed, saveSettings } from '../state.js';
import { SERVICES, ENGINES, ASSISTANTS } from '../services.js';
import { createRing, percent } from './ring.js';

export const HOTKEYS = { 'Alt+Space': 'Option Space', 'Control+Space': 'Control Space', 'Command+Shift+Space': 'Shift Command Space', 'Control+Alt+Space': 'Control Option Space', 'F13': 'F13' };

// Things that are either connected or not, each read from an app on this Mac.
const SOURCES = {
  mail: { title: 'Email', what: 'every account in your Mail app', first: 'macOS will ask if Commander may use Mail. Choose Allow.', opens: 'messages', count: () => tally((state.mail || []).filter((m) => m.unread).length, state.mail?.length, 'emails') },
  messages: { title: 'Texts', many: true, app: 'Messages', what: 'your iMessage and SMS conversations', first: 'It needs Full Disk Access. The next step shows you where.', opens: 'messages', count: () => tally((state.messages || []).filter((m) => m.unread).length, state.messages?.length, 'conversations') },
  calendar: { title: 'Calendar', what: 'every calendar in your Calendar app', first: 'macOS will ask if Commander may see your calendar. Choose full access.', opens: 'day', count: () => { const n = state.calendar?.length; return n ? `${n} ${n === 1 ? 'event' : 'events'} coming up` : 'Nothing coming up'; } },
};
const tally = (unread, all, things) => (unread ? `${unread} unread` : all ? 'All caught up' : `No ${things} yet`);
const is = (s) => `${s.title} ${s.many ? 'are' : 'is'}`;
const NAMES = { mail: 'Email', messages: 'Texts', services: 'Chat apps', calendar: 'Calendar', place: 'Weather' }; // in the order a new Mac is set up

// What to do about each kind of refusal, in the order you'd do it.
const STEPS = {
  'automation': (app) => ['Press Open System Settings.', `Find Commander in the list and turn on ${app} under it.`, 'Come back here and try again.'],
  'full-disk': () => ['Press Open System Settings.', 'Turn on Commander in the list. If it isn’t there, press + and pick it from Applications.', 'If macOS offers to quit and reopen Commander, let it.'],
  'calendar': () => ['Press Open System Settings.', 'Find Commander in the list and choose full access.', 'Come back here and try again.'],
};

export const size = (bytes) => {
  const gb = bytes / 1e9;
  return gb >= 1000 ? { n: (gb / 1000).toFixed(1).replace(/\.0$/, ''), unit: 'TB' } : { n: String(gb < 10 ? Math.round(gb * 10) / 10 : Math.round(gb)), unit: 'GB' };
};
const words = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

export function createMac({ go, animate }) {
  const el = h('article', { class: 'settings' }), text = h('div', { class: 'settings-text' });
  el.append(text);
  const ring = createRing({ animate, el });
  let shown = null, drawn = '', lost = null;
  let trying = null, refused = null; // the source being tried again, and one that was refused again
  let step = null; // inside Commander: 'hide' asks first, 'keys' picks a shortcut
  let working = false, wrong = null;
  let places = null, looking = false, missed = '';
  let fresh = false; // nothing was connected when Settings was opened, so each step leads to the next

  const services = () => SERVICES.filter((s) => state.settings.services?.includes(s.id));
  const permission = (key) => state.settings[key] && state.errors[key]?.code in STEPS;
  const connected = (key) => (key === 'services' ? services().length > 0 : !!state.settings[key]);
  const none = () => !['mail', 'messages', 'calendar', 'services'].some(connected);

  /* ---------- the orbit ---------- */

  function items() {
    const s = state.settings, disk = state.system?.storage, svc = services();
    // What is connected stands in its own dust, and what is off is dark. The biggest star is what needs something.
    const lit = (key, on, v, more) => ({ key, bright: on || v > 0.5, glow: on ? 1.1 : 0, stars: [{ key, at: 0.5, quiet: true, whole: true, v }], ...more });
    const source = (key) => { const stuck = permission(key), bad = state.errors[key]; return lit(key, !!s[key] && !bad, !s[key] ? 0 : stuck ? 0.9 : bad ? 0.28 : 0.63, { title: SOURCES[key].title, loud: !!stuck, note: !s[key] ? 'Off' : stuck ? 'Needs permission' : bad ? 'Not answering' : 'On' }); };
    return [
      source('mail'), source('messages'),
      lit('services', svc.length > 0, svc.length ? 0.63 : 0, { title: NAMES.services, note: !svc.length ? 'None' : svc.length > 2 ? `${svc.length} on` : words(svc.map((x) => x.name)) }),
      source('calendar'),
      lit('place', !!s.place && !state.errors.weather, !s.place ? 0 : state.errors.weather ? 0.28 : 0.63, { title: 'Weather', note: s.place?.name || 'No city' }),
      lit('search', false, 0.28, { title: 'Searching', note: `${ENGINES[s.searchEngine]?.name || 'Google'} and ${ASSISTANTS[s.assistant]?.name || 'Claude'}` }),
      lit('storage', false, 0.28, { title: 'Storage', note: disk ? `${size(disk.free).n} ${size(disk.free).unit} free` : '' }),
      lit('commander', false, 0.28, { title: 'Commander', note: s.takeover ? 'Dock hidden' : 'Dock showing' }),
    ];
  }

  function open(it) {
    if (it?.key === shown) return;
    if (!it) { fresh = false; ring.set(null); drawn = ''; }
    lost = null;
    shown = it?.key || null;
    step = null; wrong = null; places = null; missed = ''; city.value = '';
    if (shown) draw();
  }
  function centre(it) {
    if (it) draw(it.key);
    return el;
  }

  /* ---------- drawing, only when something in the open panel changed ---------- */

  function draw(key = shown) {
    if (!key) return;
    const [sig, make] = SOURCES[key] ? source(key) : { services: chats, place, search, storage, commander }[key]();
    const now = JSON.stringify([key, sig]);
    if (now === drawn) return;
    drawn = now;
    fresh ||= none();
    ring.set(key === 'storage' ? disk() : null);
    // A button that's busy, or gone after it was pressed, can't hold the keyboard: come back to it, or to its panel.
    const had = el.contains(document.activeElement) ? document.activeElement.dataset.key : document.activeElement === document.body && lost;
    fill(text, make(), fresh && next(key));
    lost = null;
    if (!had || el.contains(document.activeElement)) return;
    const again = el.querySelector(`[data-key="${CSS.escape(had)}"]`);
    if (again?.disabled) lost = had; else (again || el.querySelector('button:not(:disabled), input'))?.focus({ preventScroll: true });
  }
  const main = (label, run, busy) => h('button', { class: 'main', 'data-key': 'main', disabled: !!busy, onclick: run }, label);
  const link = (label, run, key = label) => h('button', { class: 'link', 'data-key': key, onclick: run }, label);
  // It stays where it is until what it asked for is so.
  const toggle = (label, on, turn, key = 'switch') => h('input', { type: 'checkbox', role: 'switch', 'data-key': key, 'aria-label': label, checked: !!on, disabled: working, onchange: (e) => { e.target.checked = !!on; turn(!on); } });
  const row = (label, on, turn, key) => h('li', {}, h('label', {}, h('span', {}, label), toggle(label, on, turn, key)));
  const choices = (label, options, at, pick, how = '') => h('div', { class: `choices ${how}`, role: 'group', 'aria-label': label },
    Object.entries(options).map(([v, name]) => h('button', { 'data-key': `pick-${v}`, 'aria-pressed': String(at === v), onclick: () => pick(v) }, name)));
  // On a new Mac each thing leads to the next one still off, and the last one home.
  function next(key) {
    const order = Object.keys(NAMES), at = order.indexOf(key);
    if (at < 0 || permission(key) || places) return null;
    const to = [...order.slice(at + 1), ...order.slice(0, at)].find((k) => !connected(k)), done = connected(key);
    return h('p', { class: 'next-step' }, h('button', { class: done ? 'main' : 'link', 'data-key': 'next', onclick: () => go(...(to ? ['mac', to] : ['home'])) }, to ? `Next, ${NAMES[to]}` : 'All set'));
  }

  function help(key, code, app, again, stop) {
    return [h('h2', { class: 'big' }, SOURCES[key]?.many ? `${SOURCES[key].title} need permission` : `${SOURCES[key]?.title || 'Hiding the Dock'} needs permission`),
      h('ol', {}, STEPS[code](app).map((t) => h('li', {}, t))),
      main('Open System Settings', () => act('openPane', code)),
      h('p', { class: 'fine' }, refused === key && 'Still not allowed. ', h('button', { class: 'link', 'data-key': 'again', disabled: !!trying || working, onclick: again }, trying || working ? 'Trying' : 'Try again'), ' or ', stop)];
  }

  function source(key) {
    const s = SOURCES[key], on = state.settings[key], err = on ? state.errors[key] : null, loading = on && !err && !state[key];
    const line = on && !err && !loading ? s.count() : '';
    const turn = (v) => { refused = null; saveSettings({ [key]: v }); };
    async function again() {
      trying = key; refused = null; draw();
      try { await call('refresh', key); } catch { /* the reading says what's wrong */ }
      trying = null;
      if (state.errors[key]) refused = key;
      draw();
    }
    return [[on, err, loading, line, trying, refused, fresh, none()], () => {
      const stop = link('turn it off', () => turn(false), 'stop'), flip = toggle(s.title, on, turn);
      if (!on) return [h('h2', { class: none() && 'big' }, none() ? `Connect your ${s.title.toLowerCase()}` : `${is(s)} off`), h('p', {}, `Turn ${s.many ? 'them' : 'it'} on to see ${s.what} here.`), flip, h('p', { class: 'fine' }, s.first)];
      if (err && err.code in STEPS) return help(key, err.code, key === 'mail' ? 'Mail' : s.app || s.title, again, stop);
      if (err) return [h('h2', { class: 'big' }, `${is(s)}n’t answering`), h('p', {}, err.message), h('p', {}, h('button', { class: 'main', 'data-key': 'again', disabled: !!trying, onclick: again }, trying ? 'Trying' : 'Try again')), h('p', { class: 'fine' }, 'Or ', stop, '.')];
      return [h('h2', { class: 'big' }, `${is(s)} on`), h('p', {}, loading ? 'Connecting' : `Reading ${s.what}. ${line}.`), flip,
        !loading && !fresh && h('p', {}, link(s.opens === 'day' ? 'Open your day' : 'Open Messages', () => go(s.opens), 'open'))];
    }];
  }

  function chats() {
    const on = services(), ids = on.map((s) => s.id);
    const flip = (id) => saveSettings({ services: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
    return [[ids, fresh], () => [
      h('h2', { class: on.length > 0 && 'big' }, on.length ? `${on.length > 2 ? `${on.length} chat apps` : words(on.map((s) => s.name))} ${on.length > 1 ? 'are' : 'is'} on` : 'No chat apps yet'),
      h('p', {}, on.length ? 'Sign in to each once, in Messages.' : 'Turn on the ones you use. They open in Messages.'),
      h('ul', { class: 'rows' }, SERVICES.map((s) => row(s.name, ids.includes(s.id), () => flip(s.id), `svc-${s.id}`)))]];
  }

  const city = h('input', { type: 'text', 'data-key': 'city', 'aria-label': 'City', autocomplete: 'off', spellcheck: 'false', maxlength: '80', onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); find(); } } });
  async function find() {
    const q = city.value.trim();
    if (!q || looking) return;
    looking = true; missed = ''; draw();
    try { places = await call('findPlace', q); if (!places.length) { places = null; missed = 'No city by that name. Try a bigger one nearby.'; } } catch (err) { places = null; missed = err.message; }
    looking = false;
    if (shown === 'place') draw();
  }
  function place() {
    const s = state.settings, w = state.weather, err = state.errors.weather;
    return [[s.place, s.units, w?.now, w?.code, err, places, looking, missed, fresh], () => {
      city.placeholder = s.place ? 'Another city' : 'Your city';
      return [
        h('h2', { class: 'big' }, s.place?.name || 'Where are you?'),
        !places && h('p', {}, !s.place ? 'For the weather on home and on each day.' : err ? err.message : w ? `${w.now}° and ${sky(w.code)}` : 'Checking the weather'),
        h('div', { class: 'find' }, city, h('button', { class: s.place ? 'link' : 'main', 'data-key': 'find', disabled: looking, onclick: find }, looking ? 'Looking' : 'Find')),
        missed && h('p', { class: 'fine', role: 'status' }, missed),
        places ? h('ul', { class: 'found scroll' }, places.map((p, i) => h('li', {}, h('button', { 'data-key': `place-${i}`, onclick: () => { places = null; city.value = ''; saveSettings({ place: p }); draw(); } }, h('b', {}, p.name), h('small', {}, p.region)))))
          : s.place && choices('Temperature', { celsius: 'Celsius', fahrenheit: 'Fahrenheit' }, s.units, (units) => saveSettings({ units }), 'across'),
      ];
    }];
  }

  function search() {
    const s = state.settings, names = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.name]));
    return [[s.searchEngine, s.assistant], () => [h('h2', { class: 'big' }, `Search with ${(ENGINES[s.searchEngine] || ENGINES.google).name}, ask ${(ASSISTANTS[s.assistant] || ASSISTANTS.claude).name}`),
      h('div', { class: 'pair' }, choices('Search the web with', names(ENGINES), s.searchEngine, (searchEngine) => saveSettings({ searchEngine })),
        choices('Ask questions to', names(ASSISTANTS), s.assistant, (assistant) => saveSettings({ assistant })))]];
  }

  // The disk is the ring: what's used is thick with dust, and what's free is nearly empty.
  function disk() {
    const d = state.system?.storage;
    if (!d) return [];
    const used = 1 - d.free / d.total;
    return [{ key: 'used', share: used, light: 1, name: percent(used), note: 'used' }, { key: 'free', share: 1 - used, light: 0.13 }];
  }
  function storage() {
    const d = state.system?.storage, f = d && size(d.free), t = d && size(d.total);
    return [[f, t], () => [
      d ? [h('h2', { class: 'quiet' }, 'Storage'), h('p', { class: 'huge' }, f.n, h('span', {}, f.unit)), h('p', {}, `free of ${t.n} ${t.unit}`)]
        : [h('h2', {}, 'Storage'), h('p', {}, state.errors.system ? state.errors.system.message : 'Looking at your disk')],
      h('p', {}, link('See what’s using it', () => act('openPane', 'storage'), 'see'))]];
  }

  // Hiding the Dock can be refused, so this keeps the reason instead of passing it by.
  async function dock(on) {
    working = true; wrong = null; draw();
    try { state.settings = { ...(await call('settings', { takeover: on })) }; step = null; }
    catch (err) { wrong = err.code in STEPS ? { code: err.code } : { message: err.message }; if (wrong.code) step = on ? 'hide' : null; }
    working = false;
    changed(); draw();
  }
  function commander() {
    const s = state.settings, key = HOTKEYS[s.hotkey] || s.hotkey;
    return [[s.takeover, s.openAtLogin, s.hotkey, step, working, wrong], () => {
      if (wrong?.code) return help('commander', wrong.code, 'System Events', () => dock(!s.takeover), link('leave it as it is', () => { wrong = null; step = null; draw(); }, 'stop'));
      const problem = wrong && h('p', { class: 'fine', role: 'status' }, wrong.message);
      if (step === 'hide') return [h('h2', { class: 'big' }, 'Hide the Dock and menu bar?'), h('p', {}, `They go from every app, not just here. ${key} brings you back to Commander, and quitting it brings them back.`), problem,
        main(working ? 'Hiding' : 'Hide them', () => dock(true), working), h('p', {}, link('Not now', () => { step = null; wrong = null; draw(); }, 'no'))];
      if (step === 'keys') return [h('h2', { class: 'big' }, `${key} opens Commander`), h('p', {}, 'It works in any app, and hides it again.'),
        choices('Shortcut', HOTKEYS, s.hotkey, (hotkey) => saveSettings({ hotkey })), h('p', {}, link('Done', () => { step = null; draw(); }))];
      return [h('h2', { class: 'big' }, `${key} opens Commander`),
        h('p', {}, 'From any app. ', link('Change it', () => { step = 'keys'; draw(); }, 'keys')),
        h('ul', { class: 'rows' },
          // Showing them again needs no question; hiding them does.
          row('Hide the Dock and menu bar', s.takeover, () => { if (s.takeover) return dock(false); step = 'hide'; draw(); }, 'takeover'),
          row('Open at login', s.openAtLogin, (openAtLogin) => saveSettings({ openAtLogin }), 'login')),
        problem, h('p', {}, link('Quit Commander', () => act('quit')))];
    }];
  }

  /* ---------- its stars at home ---------- */

  function glance() {
    // What isn't on, so pressing the name leads to it.
    const off = Object.keys(NAMES).filter((k) => !connected(k) || state.errors[k]), line = !off.length ? 'All connected' : off.length > 1 ? `${off.length} not connected` : `${NAMES[off[0]]} not connected`;
    const star = (item, label, text, more) => [{ key: `set:${item}`, item, label, text, more, v: 1 }];
    if (none()) return { weight: 1, line, stars: star('mail', 'Connect your email', 'Connect your email', 'Then chats and calendar') };
    const stuck = Object.keys(SOURCES).filter(permission), title = words(stuck.map((k, i) => (i ? SOURCES[k].title.toLowerCase() : SOURCES[k].title)));
    if (stuck.length) return { weight: 0.9, line: '', stars: star(stuck[0], ...Array(2).fill(`${title} ${stuck.length > 1 || SOURCES[stuck[0]].many ? 'need' : 'needs'} permission`), 'See how to allow it') };
    return { weight: 0.15, line, stars: [{ key: 'mac', v: 0.3 }] };
  }

  // Opened with nothing in mind, it starts at what is stuck, or else at what isn't on.
  const start = (key) => key || Object.keys(SOURCES).find(permission) || Object.keys(NAMES).find((k) => !connected(k));
  return { id: 'mac', title: 'Settings', items, centre, open, glance, find: start, ring: (g) => ring.draw(g) };
}
