// Settings: what Commander is connected to, and how it behaves. One round panel each.
// The controls for sound, Wi-Fi, screen and power live below the middle, in controls.js.
import { h, fill, sky } from '../util.js';
import { state, call, act, changed, saveSettings } from '../state.js';
import { SERVICES, ENGINES, ASSISTANTS } from '../services.js';

export const HOTKEYS = { 'Alt+Space': 'Option Space', 'Control+Space': 'Control Space', 'Command+Shift+Space': 'Shift Command Space', 'Control+Alt+Space': 'Control Option Space', 'F13': 'F13' };

// Things that are either connected or not, each read from an app on this Mac.
const SOURCES = {
  mail: { title: 'Email', what: 'Your inbox from the Mail app, with every account you have there. Gmail and Outlook work too.', first: 'macOS will ask if Commander may control Mail. Choose Allow.', count: () => tally((state.mail || []).filter((m) => m.unread).length, state.mail?.length, 'emails') },
  messages: { title: 'Messages', what: 'Your iMessage and SMS conversations, to read and to answer.', first: 'This one needs Full Disk Access. The next step shows you where.', count: () => tally((state.messages || []).filter((m) => m.unread).length, state.messages?.length, 'conversations') },
  calendar: { title: 'Calendar', what: 'Your week from the Calendar app, with every calendar you have there.', first: 'macOS will ask if Commander may see your calendar. Choose full access.', count: () => { const n = state.calendar?.length; return n ? `${n} ${n === 1 ? 'event' : 'events'} coming up` : 'Nothing coming up'; } },
};
const tally = (unread, all, things) => (unread ? `${unread} unread` : all ? 'All caught up' : `No ${things} yet`);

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

export function createMac({ go }) {
  const el = h('article', { class: 'settings' });
  let shown = null, drawn = '', lost = null;
  let trying = null, refused = null; // the source being tried again, and one that was refused again
  let step = null; // inside Commander: 'hide' asks first, 'keys' picks a shortcut
  let working = false, wrong = null;
  let places = null, looking = false, missed = '';

  const services = () => SERVICES.filter((s) => state.settings.services?.includes(s.id));
  const permission = (key) => state.settings[key] && state.errors[key]?.code in STEPS;

  /* ---------- the orbit ---------- */

  function items() {
    const s = state.settings, disk = state.system?.storage, svc = services();
    const source = (key) => ({ key, title: SOURCES[key].title, note: !s[key] ? 'Not connected' : permission(key) ? 'Needs permission' : state.errors[key] ? 'Not answering' : 'On', bright: !!s[key] && !state.errors[key] });
    return [
      source('mail'), source('messages'),
      { key: 'services', title: 'Chats', note: !svc.length ? 'None yet' : svc.length > 2 ? `${svc.length} on` : words(svc.map((x) => x.name)), bright: svc.length > 0 },
      source('calendar'),
      { key: 'place', title: 'Weather', note: s.place?.name || 'No city yet', bright: !!s.place },
      { key: 'search', title: 'Searching', note: `${ENGINES[s.searchEngine]?.name || 'Google'} and ${ASSISTANTS[s.assistant]?.name || 'Claude'}` },
      { key: 'storage', title: 'Storage', note: disk ? `${size(disk.free).n} ${size(disk.free).unit} free` : '' },
      { key: 'commander', title: 'Commander', note: s.takeover ? 'Dock hidden' : 'Dock showing' },
    ];
  }

  function open(it) {
    if (it?.key === shown) return;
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
    // A button that's busy, or gone after it was pressed, can't hold the keyboard: come back to it, or to its panel.
    const had = el.contains(document.activeElement) ? document.activeElement.dataset.key : document.activeElement === document.body && lost;
    fill(el, make());
    lost = null;
    if (!had || el.contains(document.activeElement)) return;
    const again = el.querySelector(`[data-key="${CSS.escape(had)}"]`);
    if (again?.disabled) lost = had; else (again || el.querySelector('button:not(:disabled), input'))?.focus({ preventScroll: true });
  }
  const main = (label, run, busy) => h('button', { class: 'main', 'data-key': 'main', disabled: !!busy, onclick: run }, label);
  const quiet = (label, run, key = label) => h('button', { class: 'pill', 'data-key': key, onclick: run }, label);
  const chips = (label, options, at, pick) => h('div', { class: 'chips', role: 'group', 'aria-label': label },
    Object.entries(options).map(([v, name]) => h('button', { class: 'chip', 'data-key': `chip-${v}`, 'aria-pressed': String(at === v), onclick: () => pick(v) }, name)));

  function help(key, code, app, again, stop) {
    return [h('h2', {}, `${SOURCES[key]?.title || 'Hiding the Dock'} needs permission`),
      h('ol', {}, STEPS[code](app).map((t) => h('li', {}, t))),
      h('div', { class: 'two' }, h('button', { class: 'pill', 'data-key': 'again', disabled: !!trying || working, onclick: again }, trying || working ? 'Trying…' : 'Try again'), main('Open System Settings', () => act('openPane', code))),
      h('p', { class: 'fine' }, refused === key ? 'Still not allowed. ' : '', stop)];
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
    const stop = h('button', { class: 'link', 'data-key': 'stop', onclick: () => turn(false) }, 'Turn it off instead');
    return [[on, err, loading, line, trying, refused], () => {
      if (!on) return [h('h2', {}, s.title), h('p', {}, s.what), main(`Connect ${s.title === 'Email' ? 'email' : s.title}`, () => turn(true)), h('p', { class: 'fine' }, s.first)];
      if (err && err.code in STEPS) return help(key, err.code, key === 'mail' ? 'Mail' : s.title, again, stop);
      if (err) return [h('h2', {}, `${s.title} isn’t answering`), h('p', {}, err.message), h('div', { class: 'two' }, h('button', { class: 'pill', 'data-key': 'again', disabled: !!trying, onclick: again }, trying ? 'Trying…' : 'Try again')), h('p', { class: 'fine' }, stop)];
      return [h('h2', {}, s.title), h('p', { class: 'big' }, loading ? 'Connecting…' : line), h('p', {}, s.what),
        h('div', { class: 'two' }, quiet('Turn off', () => turn(false)), !loading && quiet('Open', () => go(key === 'calendar' ? 'day' : 'messages')))];
    }];
  }

  function chats() {
    const on = services();
    const flip = (id) => saveSettings({ services: on.some((s) => s.id === id) ? on.map((s) => s.id).filter((x) => x !== id) : [...on.map((s) => s.id), id] });
    return [on.map((s) => s.id), () => [
      h('h2', {}, 'Chats'), h('p', {}, 'Choose the ones you use. Each opens in Messages.'),
      h('div', { class: 'discs' }, SERVICES.map((s) => h('button', { class: 'round', 'data-key': `svc-${s.id}`, 'aria-pressed': String(on.some((x) => x.id === s.id)), onclick: () => flip(s.id) }, s.name))),
      h('p', { class: 'fine' }, on.length ? ['Sign in once: ', on.map((s, i) => [i ? ', ' : '', h('button', { class: 'link', 'data-key': `go-${s.id}`, onclick: () => go('messages', `svc:${s.id}`) }, s.name)])] : 'You sign in on the service’s own page, once.')]];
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
    return [[s.place, s.units, w?.now, w?.code, err, places, looking, missed], () => {
      city.placeholder = s.place ? 'Another city' : 'Your city';
      return [
        h('h2', {}, s.place?.name || 'Where are you?'),
        !places && h('p', {}, !s.place ? 'For the weather, and to show daylight on the ring.' : err ? err.message : w ? `${w.now}° and ${sky(w.code)}` : 'Checking the weather…'),
        h('div', { class: 'find' }, city, h('button', { class: s.place ? 'pill' : 'main', 'data-key': 'find', disabled: looking, onclick: find }, looking ? 'Looking…' : 'Find')),
        missed && h('p', { class: 'fine', role: 'status' }, missed),
        places ? h('ul', { class: 'found scroll' }, places.map((p, i) => h('li', {}, h('button', { 'data-key': `place-${i}`, onclick: () => { places = null; city.value = ''; saveSettings({ place: p }); draw(); } }, h('b', {}, p.name), h('small', {}, p.region)))))
          : chips('Temperature', { celsius: 'Celsius', fahrenheit: 'Fahrenheit' }, s.units, (units) => saveSettings({ units })),
      ];
    }];
  }

  function search() {
    const s = state.settings, names = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.name]));
    return [[s.searchEngine, s.assistant], () => [h('h2', {}, 'Searching'),
      h('h3', {}, 'Search the web with'), chips('Search the web with', names(ENGINES), s.searchEngine, (searchEngine) => saveSettings({ searchEngine })),
      h('h3', {}, 'Ask questions to'), chips('Ask questions to', names(ASSISTANTS), s.assistant, (assistant) => saveSettings({ assistant }))]];
  }

  function storage() {
    const d = state.system?.storage;
    const f = d && size(d.free), t = d && size(d.total), used = d ? 1 - d.free / d.total : 0;
    return [[f, t, Math.round(used * 100)], () => [h('h2', {}, 'Storage'),
      d ? [h('p', { class: 'huge' }, f.n, h('span', {}, f.unit)), h('p', {}, `free of ${t.n} ${t.unit} on this Mac`), h('div', { class: 'gauge', style: { '--v': used }, role: 'img', 'aria-label': `${Math.round(used * 100)}% used` })]
        : h('p', {}, state.errors.system ? state.errors.system.message : 'Looking at your disk…'),
      quiet('See what’s using space', () => act('openPane', 'storage'))]];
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
    const body = (id, title, note, on, press) => h('button', { class: 'round', 'data-key': id, 'aria-pressed': on == null ? null : String(!!on), disabled: working, onclick: press }, h('b', {}, title), h('small', {}, note));
    return [[s.takeover, s.openAtLogin, s.hotkey, step, working, wrong], () => {
      if (wrong?.code) return help('commander', wrong.code, 'System Events', () => dock(!s.takeover), h('button', { class: 'link', 'data-key': 'stop', onclick: () => { wrong = null; step = null; draw(); } }, 'Leave it as it is'));
      if (step === 'hide') return [h('h2', {}, 'Hide the Dock and menu bar?'), h('p', {}, `They disappear in every app, not just here. Press ${key} to come back to Commander.`), h('p', {}, 'Quitting Commander puts them back.'),
        wrong && h('p', { class: 'fine', role: 'status' }, wrong.message),
        h('div', { class: 'two' }, quiet('Not now', () => { step = null; wrong = null; draw(); }, 'no'), main(working ? 'Hiding…' : 'Hide them', () => dock(true), working))];
      if (step === 'keys') return [h('h2', {}, 'Shortcut key'), h('p', {}, 'Press it in any app to show or hide Commander.'),
        chips('Shortcut key', HOTKEYS, s.hotkey, (hotkey) => saveSettings({ hotkey })), quiet('Done', () => { step = null; draw(); })];
      return [h('h2', {}, 'Commander'),
        h('p', {}, s.takeover ? 'The Dock and menu bar are hidden until you quit.' : 'Press one to change it.'),
        h('div', { class: 'trio' },
          // Showing them again needs no question; hiding them does.
          body('takeover', 'Dock and menu bar', working ? 'Wait…' : s.takeover ? 'Hidden' : 'Showing', s.takeover, () => { if (s.takeover) return dock(false); step = 'hide'; draw(); }),
          body('login', 'Open at login', s.openAtLogin ? 'On' : 'Off', s.openAtLogin, () => saveSettings({ openAtLogin: !s.openAtLogin })),
          body('keys', 'Shortcut key', key, null, () => { step = 'keys'; draw(); })),
        wrong && h('p', { class: 'fine', role: 'status' }, wrong.message),
        quiet('Quit Commander', () => act('quit'))];
    }];
  }

  /* ---------- its body at home ---------- */

  function glance() {
    const s = state.settings, disk = state.system?.storage;
    const on = [...Object.keys(SOURCES).filter((k) => s[k]).map((k) => [k, SOURCES[k].title]), services().length && ['services', 'Chats']].filter(Boolean);
    const stuck = Object.keys(SOURCES).find(permission);
    if (!on.length) return { note: 'Start here', alert: true, moons: [{ key: 'set:mail', item: 'mail', row: { text: 'Connect your email', lead: true, wrap: true, more: 'then chats and calendar' }, label: 'Connect your email', r: 4, v: 190 }] };
    const free = disk && size(disk.free);
    return { big: free?.n, under: free && `${free.unit} free`, note: stuck ? 'Needs permission' : 'connected', alert: !!stuck,
      moons: (stuck ? on.filter(([k]) => k === stuck) : on).map(([k, title]) => ({ key: `set:${k}`, item: k, row: { text: title, half: !stuck, lead: !!stuck }, label: `${title}, ${k === stuck ? 'needs permission' : 'connected'}`, r: 4, v: 190 })) };
  }

  return { id: 'mac', title: 'Settings', items, centre, open, glance };
}
