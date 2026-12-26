import { h, fill, ago, time, dayName } from '../util.js';
import { state, call, act, inbox, changed, related, toast } from '../state.js';
import { SERVICES, unreadFromTitle } from '../services.js';
import { page } from '../web.js';
import { relatedRow } from '../shared.js';

export function createMessages({ go }) {
  const frames = new Map();
  const loaded = new Map(); // message id -> { ts, text | thread | error }
  let showing = null;
  let drawn = '';
  const el = h('article', { class: 'reader' });

  // Services stay loaded in the background so their unread counts keep up.
  function sync(host) {
    for (const s of SERVICES) {
      const on = state.settings.services?.includes(s.id);
      if (on && !frames.has(s.id)) {
        const f = page({
          url: s.url, name: s.name, partition: `persist:svc-${s.id}`,
          ontitle: (t) => {
            const count = unreadFromTitle(t), was = state.serviceUnread[s.id]?.count || 0;
            if (count === was) return;
            state.serviceUnread[s.id] = { count, ts: count > was ? Date.now() : state.serviceUnread[s.id]?.ts || Date.now() };
            changed();
          },
        });
        frames.set(s.id, f);
        host.append(f);
      } else if (!on && frames.has(s.id)) {
        frames.get(s.id).remove(); frames.delete(s.id); delete state.serviceUnread[s.id];
      }
    }
  }

  function items() {
    const mail = inbox().filter((m) => m.kind !== 'service').map((m) => ({
      key: m.id, title: m.from, note: m.subject || m.text, bright: m.unread, m,
    }));
    const svc = SERVICES.filter((s) => frames.has(s.id)).map((s) => {
      const n = state.serviceUnread[s.id]?.count || 0;
      return { key: `svc:${s.id}`, title: s.name, note: n ? `${n} unread` : 'Open', bright: n > 0, shape: 'page', frame: frames.get(s.id) };
    });
    return [...mail, ...svc];
  }

  async function load(m) {
    let next;
    try { next = m.kind === 'mail' ? { text: await call('readMail', m.ref) } : { thread: await call('readThread', m.ref) }; }
    catch (err) { next = { error: err.message }; }
    loaded.set(m.id, { ts: m.ts, ...next });
    if (showing === m.id) draw(m, true);
  }

  // Called when an item comes to rest at the top.
  let dwell;
  function open(it) {
    clearTimeout(dwell);
    if (!it?.m) { showing = null; return; }
    showing = it.m.id;
    const have = loaded.get(showing);
    if (!have || have.ts !== it.m.ts || have.error) load(it.m);
    // Turning past an email doesn't mark it read; staying on it does.
    if (it.m.kind === 'mail' && it.m.unread) dwell = setTimeout(() => call('markRead', it.m.ref).catch(() => {}), 2000);
  }

  function centre(it) {
    if (!it) {
      const on = state.settings.mail || state.settings.messages || state.settings.services?.length;
      const err = state.errors.mail || state.errors.messages;
      fill(el, h('div', { class: 'blank' }, h('h2', {}, on ? (err ? 'Can’t read messages yet' : 'All quiet') : 'No accounts yet'), h('p', {}, on ? err?.message || 'New messages will appear on the orbit.' : 'Connect email, Messages or a chat service.'), (!on || err) && h('button', { class: 'main', onclick: () => go('mac', !state.errors.mail && state.errors.messages ? 'messages' : 'mail') }, 'Connect accounts')));
      drawn = '';
      return el;
    }
    if (it.m) draw(it.m);
    return el;
  }

  function draw(m, end) {
    const body = loaded.get(m.id);
    const rel = related(m.id);
    // Leave a half-written reply alone unless what's on screen really changed.
    const sig = JSON.stringify([m.id, m.from, body, rel]);
    if (sig === drawn) return;
    drawn = sig;
    const old = el.querySelector('textarea');
    const draft = old?.dataset.for === m.id ? old.value : '';
    fill(el,
      h('header', {}, h('h2', {}, m.subject || m.from), h('p', {}, m.subject ? `${m.from}, ${ago(m.ts) === 'now' ? 'just now' : `${ago(m.ts)}${/\d (min|hr)/.test(ago(m.ts)) ? ' ago' : ''}`}` : null), relatedRow(rel, go)),
      !body ? h('p', { class: 'empty' }, 'Opening…')
        : body.error ? h('p', { class: 'empty' }, body.error)
        : body.thread ? h('div', { class: 'thread' }, body.thread.map((t, i) => {
            const prev = body.thread[i - 1];
            return [(!prev || t.ts - prev.ts > 3600000) && h('time', {}, `${dayName(t.ts)}, ${time(t.ts)}`), h('p', { class: t.mine ? 'mine' : '' }, t.text)];
          }))
        : h('div', { class: 'letter' }, body.text || 'This email has no text. Open it in Mail to see it.'),
      h('footer', {}, m.kind === 'mail' ? h('button', { class: 'main', onclick: () => act('replyMail', m.ref) }, 'Reply in Mail') : body?.thread && composer(m, draft)));
    if (end) { const log = el.querySelector('.thread'); if (log) log.scrollTop = log.scrollHeight; }
  }

  function composer(m, draft) {
    const box = h('textarea', { rows: '1', 'data-for': m.id, 'data-key': 'reply', placeholder: `Message ${m.from}`, 'aria-label': `Message ${m.from}`,
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendIt(); } } });
    box.value = draft;
    const btn = h('button', { class: 'main', onclick: sendIt }, 'Send');
    async function sendIt() {
      const text = box.value.trim();
      if (!text || btn.disabled) return;
      btn.disabled = true;
      try { await call('sendMessage', m.guid, text); box.value = ''; await load(m); el.querySelector('textarea')?.focus(); }
      catch (err) { toast(`Not sent. ${err.message}`); }
      btn.disabled = false;
    }
    return [box, btn];
  }

  return {
    id: 'messages', title: 'Messages', items, centre, open, sync,
    glance() {
      const all = inbox(), unread = all.filter((m) => m.unread), count = (m) => state.serviceUnread[m.service]?.count || 1, n = unread.reduce((sum, m) => sum + count(m), 0), on = state.settings.mail || state.settings.messages || state.settings.services?.length;
      const stuck = (state.errors.mail || state.errors.messages) && !all.length;
      const star = (m, i) => ({ key: m.id, label: `${m.from}: ${m.subject || m.text}`, v: m.unread ? (i ? Math.max(0.24, 0.66 - i * 0.03) : 0.95) : 0.3,
        ...(m.unread && i < (unread.length > 4 ? 3 : 4) && { text: count(m) > 1 ? `${count(m)} in ${m.from}` : m.from, more: i === 0 && m.kind !== 'service' && (m.subject || m.text) }) });
      return {
        weight: !on ? 0.1 : unread.length ? (Date.now() - unread[0].ts < 3600000 ? 0.8 : 0.65) : 0.25,
        line: !on ? 'Connect your accounts' : unread.length ? `${n} unread` : stuck ? 'Needs permission' : all.length ? 'All caught up' : '',
        stars: (unread.length ? unread.slice(0, 40) : all.slice(0, 1)).map(star), // what's been read makes no claim on anyone
      };
    },
  };
}
