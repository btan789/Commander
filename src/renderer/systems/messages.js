// Messages: every conversation on one loop, what's unread first, and the open one set as type.
// Theirs stands solid on the left, yours light on the right, and the newest is the largest thing there.
import { h, fill, time, dayName, compact } from '../util.js';
import { state, watch, call, act, inbox, changed, related, toast } from '../state.js';
import { SERVICES, unreadFromTitle } from '../services.js';
import { page } from '../web.js';
import { links } from '../shared.js';

const REST = 'rest'; // the last place, for whatever the loop has no room for

/* ---------- words ---------- */

export const count = (m) => state.serviceUnread[m.service]?.count || 1;
// The same person can write in two places. Then, and only then, it says which.
export const by = (m, all) => (m.kind !== 'service' && all.some((x) => x.from === m.from && x.kind !== m.kind) ? (m.kind === 'mail' ? 'by email' : 'by text') : '');
const stamp = (ts) => `${dayName(ts) === 'Today' ? '' : `${dayName(ts)}, `}${time(ts)}`;
const short = (ts) => (dayName(ts) === 'Today' ? time(ts) : dayName(ts) === 'Yesterday' ? 'Yesterday' : new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' }));

// How large something can be set: a few words fill the middle, a long message or an address is there to be read.
export const size = (text) => (/https?:/.test(text) ? 's' : text.length <= 44 ? 'xl' : text.length <= 110 ? 'l' : text.length <= 260 ? 'm' : 's');

const cut = (s, n = 32) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);

// Plain text from an email, as paragraphs: lines cut to a fixed width are joined again, and what is
// quoted, or comes after the signature, steps back.
export function paragraphs(text) {
  let after = false;
  return text.replace(/\r\n?/g, '\n').replace(/^(.{60,80})\n(?=[^\s>*•\-–\d])/gm, '$1 ').split(/\n\s*\n/).map((s) => s.replace(/^\n+|\s+$/g, '')).filter(Boolean).map((s) => {
    after ||= /^(On [^\n]{4,160}\n?[^\n]{0,80}wrote:|-- ?(\n|$)|-{3,} ?(Original|Forwarded))/.test(s);
    return { text: s.replace(/^-- ?\n|^> ?/gm, ''), aside: after || s.startsWith('>') };
  });
}

// Addresses can be followed.
const rich = (text) => text.split(/(https?:\/\/[^\s<>"“”]*[^\s<>"“”.,;:!?)\]])/).map((s, i) => {
  if (i % 2 === 0) return s;
  const name = s.replace(/^https?:\/\/(www\.)?|\/$/g, '');
  return h('button', { class: 'msg-url', title: s, onclick: () => act('openUrl', s) }, name.length > 42 ? `${name.slice(0, 40)}…` : name);
});

/* ---------- what has to outlast the screen ---------- */

function kept(name) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(name)) || {}; } catch { /* nothing kept yet */ }
  return {
    get: (k) => all[k],
    set(k, v) { if (v) all[k] = v; else delete all[k]; try { localStorage.setItem(name, JSON.stringify(all)); } catch { /* it still lasts until Commander quits */ } },
  };
}

/* ---------- the loop ---------- */

// Which entries get a place: everything if it fits, or eight and one more for the rest. Unread first, newest
// first, then what has been read, then services with nothing new. A half-written reply always keeps its place.
// first: one that must have a place too.
export function deal(all, first, room = 9) {
  const busy = all.filter((e) => e.bright || e.m), idle = all.filter((e) => !busy.includes(e));
  const order = [...busy.filter((e) => e.bright), ...busy.filter((e) => !e.bright)], keys = [...order, ...idle].map((e) => e.key);
  if (keys.length <= room) return keys;
  const few = [...order.filter((e) => e.draft && !e.bright).slice(0, 2), ...idle.slice(0, 4)], most = room - 1 - few.length, near = order.filter((e) => !few.includes(e)).slice(0, most).map((e) => e.key);
  if (first && first !== REST && keys.includes(first) && !near.includes(first) && !few.some((e) => e.key === first)) near.unshift(first), near.splice(most);
  return [...near, ...few.map((e) => e.key), REST];
}

export function createMessages({ go }) {
  const frames = new Map();
  const loaded = new Map(); // message id -> { ts, text | thread | error }
  const drafts = kept('drafts'), seen = kept('seen');

  const head = h('header'), log = h('div', { class: 'msg-log scroll', role: 'region' }), foot = h('footer'), after = h('p', { class: 'msg-after' }), under = h('div', { class: 'msg-under' });
  const el = h('article', { class: 'reader msg' }, head, log, foot, after);
  // Each part is only redrawn when what it says has changed.
  const part = (box) => { let was; return (sig, make) => { const s = JSON.stringify(sig); if (s === was) return false; was = s; fill(box, make()); return true; }; };
  const setHead = part(head), setLog = part(log), setAfter = part(after), setUnder = part(under);

  // Services stay loaded in the background so their unread counts keep up.
  function sync(host) {
    for (const s of SERVICES) {
      const on = state.settings.services?.includes(s.id);
      if (on && !frames.has(s.id)) {
        const f = page({
          url: s.url, name: s.name, partition: `persist:svc-${s.id}`,
          ontitle: (t) => {
            const n = unreadFromTitle(t), was = state.serviceUnread[s.id]?.count || 0;
            if (n === was) return;
            state.serviceUnread[s.id] = { count: n, ts: n > was ? Date.now() : state.serviceUnread[s.id]?.ts || Date.now() };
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

  // A conversation read here counts as read everywhere here, though Messages itself can't be told.
  watch(() => { for (const m of state.messages || []) if (seen.get(m.id) >= m.ts) m.unread = false; });

  /* ---------- around ---------- */

  let all = []; // everything there is, unread and newest first
  let ring = null; // who has a place, settled when someone comes in, so nothing moves as things are read
  let dealt = 0, want = null, open_ = null;

  function entries() {
    const mail = inbox(), svc = SERVICES.filter((s) => frames.has(s.id));
    const list = mail.filter((m) => m.kind !== 'service' || frames.has(m.service)).map((m, i) => {
      if (m.kind === 'service') return { key: m.id, title: m.from, note: m.text, bright: true, ts: m.ts, n: count(m), shape: 'page', frame: frames.get(m.service) };
      const draft = drafts.get(m.id)?.trim();
      return { key: m.id, title: cut(m.from), name: m.from, aside: by(m, mail), note: draft ? `Draft: ${draft}` : m.subject || m.text, draft: !!draft, bright: m.unread, ts: m.ts, n: 1, m };
    });
    const news = list.filter((e) => e.bright);
    news.forEach((e, i) => { e.glow = Math.max(0.8, 1.5 - i * 0.12); });
    for (const e of list) if (!e.bright) e.glow = 0.22;
    return [...news, ...list.filter((e) => !e.bright),
      ...svc.filter((s) => !state.serviceUnread[s.id]?.count).map((s) => ({ key: `svc:${s.id}`, title: s.name, note: 'Nothing new', bright: false, glow: 0.22, n: 0, shape: 'page', frame: frames.get(s.id) }))];
  }

  function items() {
    all = entries();
    const known = new Map(all.map((e) => [e.key, e]));
    if (!ring) { ring = deal(all, want); dealt = Date.now(); } else {
      // What arrives while someone is here comes next, after the one that's open. It never moves that one.
      const more = ring.includes(REST), late = all.filter((e) => !ring.includes(e.key) && (!more || (e.bright && e.ts > dealt)));
      ring = ring.filter((k) => known.has(k));
      ring.splice(ring.indexOf(open_) + 1, 0, ...late.map((e) => e.key));
      const full = more || ring.length > 9, spare = (k) => k !== open_;
      while (full && ring.length > 8) ring.splice(Math.max(ring.findLastIndex((k) => spare(k) && !known.get(k).bright), 0) || ring.findLastIndex(spare), 1);
      if (full) ring.push(REST);
    }
    const left = all.filter((e) => !ring.includes(e.key)), n = tally(left);
    known.set(REST, { key: REST, title: 'Everything else', note: n ? `${compact(n)} unread` : `${left.length} conversations`, bright: n > 0, glow: n ? 0.8 : 0.22, left });
    return ring.map((k) => known.get(k));
  }
  const tally = (list) => list.reduce((n, e) => n + (e.bright ? e.n : 0), 0);

  function find(id) {
    want = id;
    if (ring && !ring.includes(id)) ring = null;
    return id;
  }

  // The unread one to go to from here: the next one round, then whatever is waiting past the end.
  function next(it, make) {
    const from = ring.indexOf(it.key), place = (e) => { const i = ring.indexOf(e.key); return i < 0 ? 99 : (i - from + ring.length) % ring.length; };
    const news = all.filter((e) => e.bright && e.key !== it.key && (it.key !== REST || ring.includes(e.key))).sort((a, b) => place(a) - place(b)), to = news[0], n = tally(news);
    make([to?.key, to?.title, n], () => to && h('button', { 'data-key': 'next', onclick: () => go('messages', to.key) }, `${compact(n)} more unread, ${news.length > 1 ? 'next is' : 'from'} `, h('b', {}, to.title)));
    return !!to;
  }

  // Someone going from one to the next by keyboard keeps hold of it, beside a page and back again.
  const follow = (from, to) => { if (from.contains(document.activeElement)) queueMicrotask(() => to.firstChild?.focus()); };

  /* ---------- reading ---------- */

  async function load(m) {
    let got;
    const was = loaded.get(m.id);
    loaded.set(m.id, { ...was, ts: m.ts });
    try { got = m.kind === 'mail' ? { text: await call('readMail', m.ref) } : { thread: await call('readThread', m.ref) }; }
    catch (err) { got = { error: err.message }; }
    loaded.set(m.id, { ...(got.error && was), ts: m.ts, ...got }); // what was already here stays
    if (open_ === m.id) draw(m);
  }

  // Turning past something doesn't make it read; staying on it does.
  let dwell, waiting = '';
  function stay(m) {
    const what = m?.unread ? `${m.id} ${m.kind === 'mail' ? '' : m.ts}` : '';
    if (what === waiting) return;
    clearTimeout(dwell);
    waiting = what;
    if (what) dwell = setTimeout(() => {
      waiting = '';
      if (document.hidden) return;
      if (m.kind === 'mail') { call('markRead', m.ref).catch(() => {}); return; }
      seen.set(m.id, m.ts); changed();
    }, 2000);
  }

  // Called when an item comes to rest at the top.
  function open(it) {
    open_ = it?.key || null;
    if (!it) { ring = null; want = null; stay(null); return; } // the next visit starts from what's newest then
    if (loaded.get(open_)?.error) load(it.m);
    stay(it.m);
  }

  function centre(it) {
    if (it?.shape === 'page') return el;
    el.classList.toggle('msg-none', !it);
    if (!it) { setLog(['none', state.settings, state.errors, !!state.mail, !!state.messages], none); return el; }
    if (it.m) draw(it.m); else drawRest(it);
    next(it, setAfter);
    follow(under, after);
    if (open_ === it.key) stay(it.m);
    return el;
  }

  function none() {
    const { settings, errors } = state, on = settings.mail || settings.messages || settings.services?.length, bad = ['mail', 'messages'].find((k) => settings[k] && errors[k]);
    if (!bad && ((settings.mail && !state.mail) || (settings.messages && !state.messages))) return h('div', { class: 'blank' }, h('p', {}, 'Opening your messages…'));
    return h('div', { class: 'blank' }, h('h2', { class: on && !bad && 'msg-quiet' }, !on ? 'No accounts yet' : bad ? `Can’t read your ${bad === 'mail' ? 'email' : 'messages'} yet` : 'All quiet'),
      h('p', {}, !on ? 'Connect email, Messages or a chat service.' : bad ? errors[bad].message : 'Nobody is waiting for you.'),
      (!on || bad) && h('button', { class: 'main', 'data-key': 'set', onclick: () => go('mac', bad || 'mail') }, on ? 'Open settings' : 'Connect accounts'));
  }

  let shown = null;
  function draw(m) {
    let body = loaded.get(m.id);
    if (!body || (m.kind !== 'mail' && body.ts !== m.ts)) { load(m); body = loaded.get(m.id); }
    const rel = links(related(m.id), go), fresh = shown !== m.id;
    shown = m.id;
    setHead([m.id, m.from, rel.map((b) => b.textContent)], () => [h('h2', {}, m.from), rel.length > 0 && h('p', { class: 'msg-links related' }, rel)]);
    const end = log.scrollHeight - log.scrollTop - log.clientHeight < 8;
    if (setLog([m.id, m.subject, m.from, body], () => (m.kind === 'mail' ? letter(m, body) : talk(m, body)))) {
      log.setAttribute('aria-label', m.kind === 'mail' ? `Email from ${m.from}` : `Conversation with ${m.from}`);
      // A conversation starts at its newest message, a letter at its first word. Someone reading further up is left there.
      queueMicrotask(() => {
        if (m.kind === 'mail') { if (fresh) log.scrollTop = 0; return; }
        const last = log.querySelector('.msg-new');
        if (fresh || end) log.scrollTop = last && last.offsetHeight > log.clientHeight ? last.offsetTop - 20 : log.scrollHeight;
      });
    }
    answer(m);
  }

  function letter(m, body) {
    return [h('p', { class: 'msg-from' }, `${stamp(m.ts)}${m.address && m.address !== m.from ? `, from ${m.address}` : ''}`), h('h3', { class: `msg-${size(m.subject)}` }, m.subject),
      body.error ? h('p', { class: 'msg-from' }, body.error) : body.text == null ? h('p', { class: 'msg-from' }, 'Opening…')
        : body.text.trim() ? paragraphs(body.text).map((p) => h('p', { class: p.aside ? 'msg-aside' : 'msg-para' }, rich(p.text)))
        : h('p', { class: 'msg-from' }, 'This email has no text. Open it in Mail to see it.')];
  }

  function talk(m, body) {
    // Until the rest arrives, the last thing said is already here, where it will stay.
    const mine = m.text.startsWith('You: '), thread = body.thread?.length ? body.thread : [{ mine, text: mine ? m.text.slice(5) : m.text, from: m.from, ts: m.ts }];
    const last = thread.length - 1, several = new Set(thread.filter((t) => !t.mine).map((t) => t.from)).size > 1;
    return [thread.map((t, i) => {
      const prev = thread[i - 1], side = t.mine ? ' msg-mine' : '', turn = !prev || prev.mine !== t.mine || prev.from !== t.from;
      return [
        thread[last].ts - t.ts > 3600000 && (!prev || t.ts - prev.ts > 3600000) && h('time', { class: `msg-time${side}` }, stamp(t.ts)),
        h('p', { class: `msg-line${side}${turn ? ' msg-turn' : ''} ${i === last ? `msg-new msg-${size(t.text)}` : `msg-far${Math.min(3, last - i)}`}` },
          h('span', { class: several && !t.mine && turn ? 'msg-who' : 'msg-unseen' }, t.mine ? 'You: ' : several && turn ? t.from : `${t.from || m.from}: `), rich(t.text)),
      ];
    }), h('time', { class: `msg-time msg-last${thread[last].mine ? ' msg-mine' : ''}` }, stamp(thread[last].ts)), body.error && h('p', { class: 'msg-from' }, body.error)];
  }

  function drawRest(it) {
    setHead([REST, it.note], () => [h('h2', {}, it.title), h('p', {}, it.note)]);
    if (setLog([REST, it.left.map((e) => [e.key, e.title, e.aside, e.note, e.bright])], () => h('ul', {}, it.left.map((e) => h('li', {}, h('button', { class: `msg-row${e.bright ? ' msg-news' : ''}`, 'data-key': e.key, onclick: () => go('messages', e.key) },
      h('b', {}, h('span', {}, e.name || e.title), e.aside && h('i', {}, e.aside)), e.ts && h('time', {}, short(e.ts)), h('small', {}, e.note))))))) { log.setAttribute('aria-label', it.title); if (shown !== REST) queueMicrotask(() => { log.scrollTop = 0; }); }
    shown = REST;
    foot.replaceChildren(); writing = null;
  }

  /* ---------- answering ---------- */

  let writing = null; // { id, box }
  function answer(m) {
    if (writing?.id === m.id) return;
    if (m.kind === 'mail') { writing = { id: m.id }; foot.replaceChildren(h('button', { class: 'main', onclick: () => act('replyMail', m.ref) }, 'Reply in Mail')); return; }
    const box = h('textarea', { rows: '1', placeholder: `Message ${m.from}`, 'aria-label': `Message ${m.from}`,
      oninput: () => { drafts.set(m.id, box.value); btn.disabled = !box.value.trim(); },
      onblur: () => changed(), // the loop says who is still waiting for the end of it
      onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } } });
    box.value = drafts.get(m.id) || '';
    const btn = h('button', { class: 'main', disabled: !box.value.trim(), onclick: send }, 'Send');
    let busy = false;
    async function send() {
      const text = box.value.trim();
      if (!text || busy) return;
      busy = btn.disabled = true;
      try {
        await call('sendMessage', m.guid, text);
        // Anything typed while it was on its way stays.
        box.value = box.value.trim() === text ? '' : box.value;
        drafts.set(m.id, box.value);
        const now = (state.messages || []).find((x) => x.id === m.id), body = loaded.get(m.id);
        if (body?.thread && now && body.ts === now.ts && body.thread.at(-1)?.text !== text) { loaded.set(m.id, { ...body, thread: [...body.thread, { mine: true, text, from: '', ts: Date.now() }] }); if (open_ === m.id) draw(now); }
      } catch (err) { toast(`Not sent. ${err.message}`); }
      busy = false;
      btn.disabled = !box.value.trim();
      if (box.isConnected) box.focus();
    }
    writing = { id: m.id, box };
    foot.replaceChildren(box, btn);
  }
  // Typing goes straight into the reply.
  addEventListener('keydown', (e) => {
    if (writing?.box?.isConnected && document.activeElement === document.body && e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey) writing.box.focus();
  });

  return {
    id: 'messages', title: 'Messages', items, centre, open, sync, find,
    bar(it) { if (!next(it, setUnder)) return null; follow(after, under); return under; },
    glance() {
      const list = inbox(), unread = list.filter((m) => m.unread), n = unread.reduce((sum, m) => sum + count(m), 0), on = state.settings.mail || state.settings.messages || state.settings.services?.length;
      const stuck = (state.errors.mail || state.errors.messages) && !list.length;
      const star = (m, i) => ({ key: m.id, label: `${m.from}: ${m.subject || m.text}`, v: m.unread ? (i ? Math.max(0.24, 0.66 - i * 0.03) : 0.95) : 0.3,
        ...(m.unread && i < (unread.length > 4 ? 3 : 4) && { text: count(m) > 1 ? `${count(m)} in ${m.from}` : `${m.from} ${by(m, unread)}`.trim(), more: i === 0 && m.kind !== 'service' && (m.subject || m.text) }) });
      return {
        weight: !on ? 0.1 : unread.length ? (Date.now() - unread[0].ts < 3600000 ? 0.8 : 0.65) : 0.25,
        line: !on ? 'Connect your accounts' : unread.length ? `${n} unread` : stuck ? 'Needs permission' : list.length ? 'All caught up' : '',
        stars: (unread.length ? unread.slice(0, 40) : list.slice(0, 1)).map(star), // what's been read makes no claim on anyone
      };
    },
  };
}
