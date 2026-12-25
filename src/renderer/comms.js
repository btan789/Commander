import { h, fill, ago, time, dayName } from './util.js';
import { state, call, act, inbox, changed, related, toast } from './state.js';
import { SERVICES, unreadFromTitle } from './services.js';
import { page } from './web.js';
import { relatedRow } from './shared.js';

export function createComms(nav) {
  let filter = 'all';
  let open = null; // message id
  let body = null; // { id, text } | { id, thread } | { id, error }
  const frames = new Map();

  const tabs = h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' });
  const list = h('div', { class: 'list' });
  const reader = h('article', { class: 'reader' });
  const host = h('div', { class: 'svc-host' });
  const el = h('section', { class: 'comms' }, h('div', { class: 'side' }, tabs, list), reader, host);

  function syncServices() {
    for (const s of SERVICES) {
      const on = state.settings.services?.includes(s.id);
      if (on && !frames.has(s.id)) {
        const f = page({
          url: s.url, partition: `persist:svc-${s.id}`,
          ontitle: (t) => {
            const count = unreadFromTitle(t);
            const was = state.serviceUnread[s.id]?.count || 0;
            if (count === was) return;
            state.serviceUnread[s.id] = { count, ts: count > was ? Date.now() : state.serviceUnread[s.id]?.ts || Date.now() };
            changed();
          },
        });
        frames.set(s.id, f);
        host.append(f);
      } else if (!on && frames.has(s.id)) {
        frames.get(s.id).remove();
        frames.delete(s.id);
        delete state.serviceUnread[s.id];
        if (filter === s.id) filter = 'all';
      }
    }
  }

  async function select(id) {
    if (id.startsWith('svc:')) { filter = id.slice(4); render(); return; }
    if (SERVICES.some((s) => s.id === filter)) filter = 'all';
    open = id;
    body = null;
    render();
    await load(id);
  }

  async function load(id) {
    const m = inbox().find((x) => x.id === id);
    if (!m) return;
    let next;
    try {
      next = m.kind === 'mail' ? { id, text: await call('readMail', m.ref) } : { id, ts: m.ts, thread: await call('readThread', m.ref) };
    } catch (err) { next = { id, error: err.message }; }
    if (open !== id) return;
    body = next;
    render();
    const log = reader.querySelector('.thread');
    if (log) log.scrollTop = log.scrollHeight;
  }

  function render() {
    syncServices();
    const all = inbox();
    const svc = SERVICES.filter((s) => frames.has(s.id));
    const option = (id, name, count) => h('button', { 'data-key': `f-${id}`, 'aria-pressed': String(filter === id), onclick: () => { filter = id; render(); } }, name, count ? h('em', {}, String(count)) : null);
    const unread = (k) => all.filter((m) => m.unread && (!k || m.kind === k)).length;
    fill(tabs,
      option('all', 'All', unread()),
      state.settings.mail && option('mail', 'Email', unread('mail')),
      state.settings.messages && option('imessage', 'Messages', unread('imessage')),
      svc.map((s) => option(s.id, s.name, state.serviceUnread[s.id]?.count)));

    const showing = frames.get(filter);
    host.classList.toggle('on', !!showing);
    for (const f of frames.values()) f.classList.toggle('on', f === showing);

    const rows = all.filter((m) => filter === 'all' || showing || m.kind === filter);
    const problems = ['mail', 'messages'].map((k) => state.errors[k]).filter(Boolean);
    const waiting = ['mail', 'messages'].some((k) => state.settings[k] && !state[k] && !state.errors[k]);
    fill(list,
      problems.map((p) => h('div', { class: 'note' }, h('p', {}, p.message), h('button', { class: 'plain', onclick: () => nav('settings') }, 'Open settings'))),
      rows.map((m) => h('button', { class: `row${m.unread ? ' unread' : ''}`, 'data-key': m.id, 'aria-current': m.id === open ? 'true' : null, onclick: () => select(m.id) },
        h('span', { class: 'line' }, h('b', {}, m.from), h('time', {}, ago(m.ts))),
        h('span', { class: 'sub' }, m.subject || m.text))),
      !rows.length && !problems.length && h('div', { class: 'note' },
        h('p', {}, waiting ? 'Collecting your messages…' : state.settings.mail || state.settings.messages || svc.length ? 'Nothing here. You’re all caught up.' : 'Connect email, Messages or a chat service to see them together here.'),
        !waiting && !state.settings.mail && !state.settings.messages && !svc.length && h('button', { class: 'main', onclick: () => nav('settings') }, 'Connect accounts')));

    drawReader(all.find((m) => m.id === open));
    const m = all.find((x) => x.id === open);
    if (m && body?.thread && m.ts > body.ts) { body.ts = m.ts; load(open); }
  }

  let drawn = '';
  function drawReader(m) {
    // Leave a half-written reply alone unless what's on screen really changed.
    const rel = m ? related(m.id) : [];
    const sig = JSON.stringify([m?.id, body, rel, m?.from]);
    if (sig === drawn) return;
    drawn = sig;
    if (!m) { fill(reader, h('p', { class: 'empty' }, inbox().length ? 'Pick a conversation to read it.' : '')); return; }
    const draft = reader.querySelector('textarea')?.dataset.for === m.id ? reader.querySelector('textarea').value : '';
    const content = !body ? h('p', { class: 'empty' }, 'Opening…')
      : body.error ? h('p', { class: 'empty' }, body.error)
      : body.thread ? h('div', { class: 'thread' }, body.thread.map((t, i) => {
          const prev = body.thread[i - 1];
          const gap = !prev || t.ts - prev.ts > 3600000;
          return [gap && h('time', {}, `${dayName(t.ts)}, ${time(t.ts)}`), h('p', { class: t.mine ? 'mine' : '' }, t.text)];
        }))
      : h('div', { class: 'letter' }, body.text || 'This email has no text. Open it in Mail to see it.');
    fill(reader,
      h('header', {}, h('h2', {}, m.subject || m.from), m.subject && h('p', {}, `${m.from}, ${dayName(m.ts)} at ${time(m.ts)}`), relatedRow(rel, nav)),
      content,
      m.kind === 'mail' ? h('footer', {}, h('button', { class: 'main', onclick: () => act('replyMail', m.ref) }, 'Reply in Mail'))
        : body?.thread && composer(m, draft));
  }

  function composer(m, draft) {
    const box = h('textarea', { rows: '1', 'data-for': m.id, 'data-key': 'reply', placeholder: `Message ${m.from}`, 'aria-label': `Message ${m.from}`,
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendIt(); } } });
    box.value = draft;
    const btn = h('button', { class: 'main', onclick: () => sendIt() }, 'Send');
    async function sendIt() {
      const text = box.value.trim();
      if (!text || btn.disabled) return;
      btn.disabled = true;
      try {
        await call('sendMessage', m.guid, text);
        box.value = '';
        await load(m.id);
        reader.querySelector('textarea')?.focus();
      } catch (err) { toast(`Not sent. ${err.message}`); }
      btn.disabled = false;
    }
    return h('footer', {}, box, btn);
  }

  return { el, title: 'Messages', render, enter: (id) => { if (id) select(id); else if (!open && filter === 'all') { const first = inbox().find((m) => m.kind !== 'service'); if (first && !first.unread) select(first.id); } } };
}
