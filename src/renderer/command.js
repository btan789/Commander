// One box that does everything: apps, people, files, sums, settings, the web.
import { h, fuzzy, calc, shortDay, time } from './util.js';
import { state, act, call, inbox, toast } from './state.js';
import { toUrl } from './services.js';

// also: other words someone might use for it.
const called = (q, { title, also = '' }) => Math.max(fuzzy(q, title), ...also.split(' ').map((w) => w && fuzzy(q, w) - 2));

// run: does one of the things the controls below the middle do.
export function createCommand({ go, run, onQuery = () => {}, onDone = () => {} }) {
  let results = [];
  let at = 0;
  let files = [];
  let ticket = 0;
  const id = `r${Math.random().toString(36).slice(2, 7)}`;

  const input = h('input', {
    type: 'text', class: 'ask', placeholder: 'Search or open anything', 'aria-label': 'Search or open anything',
    role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id, autocomplete: 'off', spellcheck: 'false',
    oninput: update, onkeydown: keys,
  });
  const list = h('ul', { class: 'results', id, role: 'listbox', hidden: true });

  const actions = () => [
    { title: 'Messages', run: () => go('messages') },
    { title: 'Day and calendar', run: () => go('day') },
    { title: 'Research', run: () => go('research') },
    { title: 'AI usage', run: () => go('ai') },
    { title: 'Settings', run: () => go('mac') },
    { title: 'All apps', run: () => go('apps') },
    { title: 'Sound, Wi-Fi and screen', also: 'volume wifi music controls battery brightness', run: () => run('open') },
    { title: state.system?.volume?.muted ? 'Unmute' : 'Mute', also: 'volume sound silence', run: () => run('mute') },
    { title: `Turn Wi-Fi ${state.system?.wifi ? 'off' : 'on'}`, also: 'wifi wi-fi network internet', run: () => run('wifi') },
    { title: `Turn Bluetooth ${state.system?.bluetooth?.on ? 'off' : 'on'}`, run: () => run('bluetooth') },
    { title: 'Do Not Disturb', also: 'focus notifications', run: () => run('focus') },
    { title: state.system?.dark ? 'Use light mode' : 'Use dark mode', also: 'dark light appearance', run: () => run('dark') },
    { title: 'Brighter', also: 'brightness screen', run: () => run('brighter') },
    { title: 'Dimmer', also: 'brightness screen', run: () => run('dimmer') },
    { title: 'Turn screen off', run: () => act('screenOff') },
    { title: 'Sleep', run: () => run('sleep') },
    { title: 'Lock', run: () => run('lock') },
    { title: 'Restart', also: 'reboot', run: () => run('restart') },
    { title: 'Shut down', also: 'shutdown power', run: () => run('shutDown') },
    { title: 'Quit Commander', run: () => act('quit') },
    ...(state.running || []).map((a) => ({ title: `Quit ${a.name}`, run: () => act('quitApp', a.pid) })),
  ].map((a) => ({ ...a, kind: 'Action' }));

  function find(q) {
    const out = [];
    const add = (score, r) => score > 0 && out.push({ score, ...r });
    const open = new Set((state.running || []).map((a) => a.path));
    const apps = new Map([...(state.running || []), ...(state.installed || [])].map((a) => [a.path, a]));
    for (const a of apps.values()) add(fuzzy(q, a.name) && fuzzy(q, a.name) + (open.has(a.path) ? 8 : 4), { title: a.name, kind: open.has(a.path) ? 'Open app' : 'App', icon: a.icon, run: () => act('openApp', a.path) });
    for (const a of actions()) add(called(q, a), a);
    for (const m of inbox()) add(Math.max(fuzzy(q, m.from), fuzzy(q, m.subject || m.text) - 8), { key: m.id, title: m.from, note: m.subject || m.text, kind: m.kind === 'mail' ? 'Email' : 'Message', run: () => go('messages', m.id) });
    for (const e of state.calendar || []) add(fuzzy(q, e.title) - 2, { key: e.id, title: e.title, note: e.allDay ? shortDay(e.start) : `${shortDay(e.start)}, ${time(e.start)}`, kind: 'Event', run: () => go('day', e.id) });
    for (const t of state.topics) add(fuzzy(q, t.title) - 1, { key: t.id, title: t.title, kind: 'Research', run: () => go('research', t.id) });
    for (const f of files) add(45, { title: f.name, note: f.folder, kind: 'File', run: () => act('openFile', f.path) });
    out.sort((a, b) => b.score - a.score);
    const top = out.slice(0, 6);

    const url = toUrl(q, state.settings.searchEngine);
    const isUrl = !/[?&]q=/.test(url) || /^https?:/i.test(q);
    const web = { title: isUrl ? q : `Search the web for “${q}”`, kind: isUrl ? 'Open page' : 'Web', run: () => go('research', { query: q }) };
    // Go straight to the web unless something here is clearly what was meant.
    if (isUrl || !top.length || top[0].score < 60) top.unshift(web);
    else top.push(web);

    const sum = calc(q);
    if (sum !== null) top.unshift({ title: sum.toLocaleString(undefined, { maximumFractionDigits: 10 }), kind: 'Copy answer', run: () => navigator.clipboard.writeText(String(sum)).then(() => toast('Copied')) });
    return top;
  }

  function update() {
    const q = input.value.trim();
    at = 0;
    files = [];
    const mine = ++ticket;
    show(q);
    if (q.length >= 3) setTimeout(async () => {
      if (mine !== ticket) return;
      const found = await call('findFiles', q).catch(() => []);
      if (mine === ticket && found.length) { files = found; show(q); }
    }, 180);
  }

  function show(q) {
    results = q ? find(q) : [];
    onQuery(q, results.map((r) => r.key).filter(Boolean)); // home lights the stars behind what was found
    at = Math.min(at, Math.max(0, results.length - 1));
    list.hidden = !results.length;
    input.setAttribute('aria-expanded', String(!!results.length));
    list.replaceChildren(...results.map((r, i) => h('li', {
      id: `${id}-${i}`, role: 'option', 'aria-selected': String(i === at),
      onpointermove: () => { if (at !== i) { at = i; mark(); } },
      onclick: () => choose(i),
    }, r.icon ? h('img', { src: r.icon, alt: '' }) : null, h('span', { class: 'what' }, h('b', {}, r.title), r.note ? h('small', {}, r.note) : null), h('span', { class: 'kind' }, r.kind))));
    mark();
  }

  function mark() {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
    results.length ? input.setAttribute('aria-activedescendant', `${id}-${at}`) : input.removeAttribute('aria-activedescendant');
  }

  function choose(i) {
    const r = results[i];
    if (!r) return;
    clear();
    onDone();
    r.run();
  }

  function keys(e) {
    if (e.isComposing) return;
    // Tab goes through what was found too: what's behind it can't be seen.
    const by = { ArrowDown: 1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
    if (by) {
      if (!results.length) return;
      e.preventDefault();
      at = (at + by + results.length) % results.length;
      mark();
    } else if (e.key === 'Enter') { e.preventDefault(); choose(at); }
    else if (e.key === 'Escape' && input.value) { e.stopPropagation(); clear(); }
  }

  function clear() {
    ticket++;
    input.value = '';
    files = [];
    show('');
  }

  return { input, list, clear };
}
