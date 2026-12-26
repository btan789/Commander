import { demoBridge } from './demo.js';
import { connect } from './links.js';
import { h } from './util.js';
import { SERVICES } from './services.js';

const bridge = !window.commander || location.hash === '#demo' ? demoBridge() : window.commander;
export const isDemo = !!bridge.demo;
export const canEmbed = !!window.commander;
export const onEvent = bridge.on;

export const state = {
  settings: {}, topics: [], errors: {}, isMac: true,
  weather: null, ai: null, mail: null, messages: null, calendar: null, running: null, installed: null, system: null,
  serviceUnread: bridge.demo ? { slack: { count: 2, ts: Date.now() - 720000 } } : {},
  links: [],
};

const watchers = [];
export const watch = (fn) => watchers.push(fn);
let queued = false;
export function changed() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    state.links = connect(items());
    for (const fn of watchers) fn();
  });
}

export async function call(name, ...args) {
  const res = await bridge.call(name, ...args);
  if (res.error) throw Object.assign(new Error(res.error), { code: res.code });
  return res.value;
}

// Run something the person asked for, and say so if it fails.
export const act = (name, ...args) => call(name, ...args).catch((err) => toast(err.message));

let toastTimer;
// undo: [word, what it does], for something that can be taken back.
export function toast(message, undo) {
  const el = document.getElementById('toast');
  el.replaceChildren(h('p', {}, message, undo && h('button', { onclick: () => { el.replaceChildren(); undo[1](); } }, undo[0])));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.replaceChildren(), 5000);
}

export async function saveSettings(patch) {
  try {
    state.settings = { ...(await call('settings', patch)) };
    for (const k of Object.keys(patch)) if (patch[k] === false) { state[k] = null; delete state.errors[k]; }
  } catch (err) { toast(err.message); }
  changed();
}

let topicTimer;
export function saveTopics() {
  clearTimeout(topicTimer);
  topicTimer = setTimeout(flushTopics, 400);
  changed();
}
export const flushTopics = () => { clearTimeout(topicTimer); return act('topics', state.topics); };

/* ---------- derived ---------- */

export function inbox() {
  const services = SERVICES.filter((s) => state.serviceUnread[s.id]?.count).map((s) => ({
    id: `svc:${s.id}`, kind: 'service', service: s.id, from: s.name, address: '', subject: '',
    text: `${state.serviceUnread[s.id].count} unread`, ts: state.serviceUnread[s.id].ts, unread: true,
  }));
  return [...(state.mail || []), ...(state.messages || []), ...services].sort((a, b) => b.ts - a.ts);
}

export const eventsOn = (ts = Date.now()) => {
  const start = new Date(ts).setHours(0, 0, 0, 0);
  const end = new Date(ts).setHours(24, 0, 0, 0);
  return (state.calendar || []).filter((e) => e.start < end && e.end > start);
};

function items() {
  return [
    ...inbox().map((m) => ({ key: m.id, group: 'messages', people: [{ name: m.from, address: m.address }], text: `${m.subject} ${m.kind === 'imessage' ? m.text : ''}` })),
    ...(state.calendar || []).filter((e) => e.end > new Date().setHours(0, 0, 0, 0)).map((e) => ({ key: e.id, group: 'day', people: e.people, text: e.title })),
    ...state.topics.map((t) => ({ key: t.id, group: 'research', people: [], text: t.title })),
  ];
}

export function related(key) {
  const all = new Map([
    ...inbox().map((m) => [m.id, { key: m.id, view: 'messages', title: m.subject || m.text, note: m.from }]),
    ...(state.calendar || []).map((e) => [e.id, { key: e.id, view: 'day', title: e.title, start: e.start }]),
    ...state.topics.map((t) => [t.id, { key: t.id, view: 'research', title: t.title, note: 'Research' }]),
  ]);
  return state.links.filter((l) => l.a === key || l.b === key).map((l) => all.get(l.a === key ? l.b : l.a)).filter(Boolean);
}
