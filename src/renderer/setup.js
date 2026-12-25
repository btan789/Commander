import { h, fill } from './util.js';
import { state, saveSettings, act, call, toast } from './state.js';
import { SERVICES, ENGINES, ASSISTANTS } from './services.js';

const HOTKEYS = { 'Alt+Space': 'Option Space', 'Control+Space': 'Control Space', 'Command+Shift+Space': 'Shift Command Space', 'Control+Alt+Space': 'Control Option Space', 'F13': 'F13' };

export function createSetup(nav) {
  const el = h('section', { class: 'setup' });
  let places = [];
  let looking = false;
  let query = '';

  const toggle = (key, title, note, on, change) => {
    const err = state.errors[key];
    return h('div', { class: 'opt' },
      h('label', {}, h('input', { type: 'checkbox', role: 'switch', 'data-key': `o-${key}`, checked: on, onchange: (e) => change(e.target.checked) }), h('span', {}, h('b', {}, title), h('small', {}, note))),
      on && err && h('div', { class: 'note' }, h('p', {}, err.message),
        ['automation', 'full-disk', 'calendar'].includes(err.code) && h('button', { class: 'main', onclick: () => act('openPane', err.code) }, 'Open System Settings'),
        h('button', { class: 'plain', onclick: () => act('refresh', key) }, 'Try again')));
  };
  const flag = (key, title, note) => toggle(key, title, note, state.settings[key], (v) => saveSettings({ [key]: v }));
  const choice = (key, label, options) => h('label', { class: 'pick' }, h('span', {}, label), h('select', { 'data-key': `c-${key}`, onchange: (e) => saveSettings({ [key]: e.target.value }) }, Object.entries(options).map(([v, o]) => h('option', { value: v, selected: state.settings[key] === v }, o.name || o))));

  async function look() {
    if (!query.trim()) return;
    looking = true; render();
    try { places = await call('findPlace', query.trim()); if (!places.length) toast('No place by that name. Try the nearest city.'); } catch (err) { toast(err.message); }
    looking = false; render();
  }

  function render() {
    const s = state.settings;
    const first = !s.setupDone;
    fill(el,
      h('header', {}, h('h2', {}, first ? 'Set up Commander' : 'Settings'), h('p', {}, first ? 'Turn on what you want in view. Everything is read on this Mac and stays on it.' : 'Everything is read on this Mac and stays on it.')),
      h('div', { class: 'cols' },
        h('div', {},
          h('h3', {}, 'Messages'),
          flag('mail', 'Email', 'Every account in Apple Mail, including Gmail and Outlook.'),
          flag('messages', 'Messages', 'iMessage and SMS. Needs Full Disk Access.'),
          h('h3', {}, 'Chat services'),
          h('p', { class: 'hint' }, 'Each opens inside Messages. Sign in once.'),
          h('div', { class: 'chips' }, SERVICES.map((v) => h('button', { 'data-key': `v-${v.id}`, 'aria-pressed': String(s.services.includes(v.id)), onclick: () => saveSettings({ services: s.services.includes(v.id) ? s.services.filter((x) => x !== v.id) : [...s.services, v.id] }) }, v.name)))),
        h('div', {},
          h('h3', {}, 'Day'),
          flag('calendar', 'Calendar', 'Every calendar in the Calendar app.'),
          h('div', { class: 'place' }, h('label', { for: 'place' }, h('b', {}, 'Weather'), h('small', {}, s.place ? `Showing ${s.place.name}${s.place.region ? `, ${s.place.region}` : ''}.` : 'Your nearest city.')),
            h('div', { class: 'inline' }, h('input', { id: 'place', type: 'text', 'data-key': 'place', value: query, placeholder: s.place ? 'Change city' : 'City', oninput: (e) => { query = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') look(); } }), h('button', { class: 'plain', disabled: looking, onclick: look }, looking ? 'Looking…' : 'Find')),
            places.length > 0 && h('div', { class: 'found' }, places.map((p) => h('button', { class: 'row', onclick: () => { places = []; query = ''; saveSettings({ place: p }); } }, h('b', {}, p.name), h('span', { class: 'sub' }, p.region))))),
          choice('units', 'Temperature', { celsius: 'Celsius', fahrenheit: 'Fahrenheit' }),
          h('h3', {}, 'Research'),
          choice('searchEngine', 'Search with', ENGINES),
          choice('assistant', 'Ask', ASSISTANTS)),
        h('div', {},
          h('h3', {}, 'This Mac'),
          flag('takeover', 'Hide the Dock and menu bar', 'In every app, not just here. They come back when you quit Commander.'),
          flag('openAtLogin', 'Open at login', 'Start here when your Mac starts.'),
          choice('hotkey', 'Show and hide Commander', HOTKEYS))),
      first && h('button', { class: 'main big', onclick: async () => { await saveSettings({ setupDone: true }); nav('home'); } }, 'Start'));
  }
  return { el, title: 'Settings', render };
}
