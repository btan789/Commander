// One page in the middle, with the topic's other pages, its notes and an assistant around it.
import { h, fill, ago } from '../util.js';
import { state, saveTopics, flushTopics, changed, onEvent, toast } from '../state.js';
import { ASSISTANTS } from '../services.js';
import { brightness } from '../shared.js';
import { sheet, selected } from '../web.js';
import { address, addNote, brief, clipping, host, isWeb, latestTopic, linkAt, nameFor, neighbour, newest, passing, searched, split, tidy, whyNot } from './topics.js';

const LIVE = 5; // pages kept running at once; the rest load again when they're turned to
const still = matchMedia('(prefers-reduced-motion: reduce)');
const uid = () => Math.random().toString(36).slice(2, 10);
const since = (ts) => ago(ts).replace(/(min|hr)$/, '$1 ago');
const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

export function createResearch({ go }) {
  let topic = null; // the open one; a new one isn't kept until something is in it
  let top = null; // the item that's open in the middle
  let active = false;
  let pagesHost = null;
  let clock = 0;
  const keys = new WeakMap(), seen = new WeakMap(), sheets = new Map(); // by page
  const fresh = new WeakSet(); // pages that opened behind this one and haven't been looked at
  const unnamed = new WeakSet(); // topics still waiting for a proper name
  const rest = new WeakMap(); // topic -> where it was left
  const followed = new WeakSet(); // topics where a link led somewhere, even if it was only a look
  const closing = new Set();
  let helper = null;
  let saved = 0;

  const keyOf = (tab) => { if (!keys.has(tab)) keys.set(tab, `page:${uid()}`); return keys.get(tab); };
  const ask = () => ASSISTANTS[state.settings.assistant] || ASSISTANTS.claude;
  const keep = () => { if (!topic) return; topic.updated = Date.now(); if (!state.topics.includes(topic)) state.topics = [topic, ...state.topics]; saveTopics(); flushTopics(); };

  /* ---------- the orbit ---------- */

  const seenAt = (t) => seen.get(t);
  function items() {
    if (!topic) return [];
    const { id, tabs, notes } = topic, { near, far } = split(tabs, seenAt);
    const name = ask().name, about = helper && tidy(helper.title);
    return [
      ...near.map((tab) => {
        const s = sheets.get(tab), q = searched(tab.url), title = tab.title || nameFor(tab.url), site = q ? `${q.name} search` : host(tab.url);
        return { key: keyOf(tab), title, note: s?.broken ? 'Didn’t open' : site === title ? '' : site, bright: fresh.has(tab), shape: 'page', frame: s?.el, tab };
      }),
      !tabs.length && { key: `new:${id}`, title: 'Search', note: 'Find a page to start' },
      far.length > 0 && { key: `more:${id}`, title: `${far.length} more`, note: far.at(-1).title || nameFor(far.at(-1).url), far },
      { key: `notes:${id}`, title: 'Notes', note: brief(newest(notes)) || 'Nothing saved yet', bright: saved > 0, shape: 'page', frame: pad.el, pad: true },
      { key: `ask:${id}`, title: `Ask ${name}`, note: about && about !== name ? brief(about) : '', shape: 'page', frame: helper?.el, ask: true },
      { key: `topics:${id}`, title: 'Topics', note: brief(topic.title), topics: true },
    ].filter(Boolean);
  }

  function sync(to) {
    if (!pagesHost) { pagesHost = to; to.append(pad.el); }
    if (helper && helper.home !== ask().url) { helper.el.remove(); helper = null; if (top?.ask) openHelper(); }
    for (const tab of [...sheets.keys()]) if (!state.topics.some((t) => t.tabs.includes(tab))) drop(tab);
  }

  function drop(tab) { sheets.get(tab)?.el.remove(); sheets.delete(tab); }
  function load(tab) {
    if (sheets.has(tab)) return;
    const owner = topic;
    const s = sheet({
      url: tab.url, name: tab.title || nameFor(tab.url), partition: 'persist:research', why: whyNot,
      ontitle: (t) => {
        const title = tidy(t);
        if (!title || isWeb(title) || title === tab.title) return;
        tab.title = title;
        if (unnamed.has(owner) && owner.tabs[0] === tab && !searched(tab.url)) { owner.title = title; unnamed.delete(owner); }
        saveTopics();
      },
      onurl: (u) => {
        if (tab.url === u) return;
        const moved = host(u) !== host(tab.url);
        tab.url = u;
        if (moved) { tab.title = nameFor(u); followed.add(owner); } // until the new page says what it's called
        owner.updated = Date.now();
        saveTopics();
      },
      onstate: () => { if (top?.tab === tab) dress(); if (s.broken !== s.told) { s.told = s.broken; changed(); } },
      onclose: () => close(tab),
    });
    sheets.set(tab, s);
    pagesHost.append(s.el);
    // Free the pages that were looked at longest ago; their addresses stay.
    const old = [...sheets.keys()].filter((t) => t !== tab).sort((a, b) => (seenAt(a) || 0) - (seenAt(b) || 0));
    while (sheets.size > LIVE) drop(old.shift());
  }
  function openHelper() {
    const { name, url } = ask();
    const h1 = sheet({ url, name, partition: 'persist:assistant', why: whyNot, ontitle: (t) => { h1.title = t; changed(); }, onstate: () => { if (top?.ask) dress(); } });
    helper = Object.assign(h1, { home: url, title: '' }); // its own address moves on with every chat
    pagesHost.append(h1.el);
  }

  // Called when an item comes to rest at the top.
  function open(it) {
    active = it !== null;
    if (!active) { pad.late(); settle(); stopNote(); if (!state.topics.includes(topic)) topic = null; top = null; return; }
    if (!it) { if (top !== undefined) { top = undefined; start.field.focus({ preventScroll: true }); } return; }
    if (it.key !== top?.key) asking = naming = null;
    top = it;
    if (it.shape) rest.set(topic, it.key);
    if (it.tab) { seen.set(it.tab, ++clock); fresh.delete(it.tab); load(it.tab); }
    if (it.ask && !helper) openHelper();
    if (it.pad) pad.show();
    // A page that has turned away must not keep the keyboard.
    const held = document.activeElement;
    if (held?.tagName === 'WEBVIEW' && held !== current()?.view) held.blur();
    if (!it.shape && !it.topics && !it.far) start.field.focus({ preventScroll: true });
    settle();
    dress();
    changed();
  }

  // A closed page leaves once the orbit has turned away from it.
  function settle() {
    if (!closing.size) return;
    for (const t of state.topics) t.tabs = t.tabs.filter((x) => !closing.has(x));
    for (const tab of closing) drop(tab);
    closing.clear();
    keep();
  }
  function close(tab) {
    if (!topic?.tabs.includes(tab) || closing.has(tab)) return;
    closing.add(tab);
    const next = top?.tab === tab && neighbour(topic.tabs.filter((t) => t === tab || !closing.has(t)), tab);
    if (next) go('research', keyOf(next)); else { settle(); if (!topic.tabs.length) go('research', `new:${topic.id}`); }
  }

  /* ---------- topics and pages ---------- */

  const blank = () => ({ id: `t-${uid()}`, title: 'New topic', notes: '', tabs: [], updated: Date.now() });
  function begin() { pad.late(); topic = blank(); unnamed.add(topic); return topic; }
  function choose(t) { if (topic !== t) { pad.late(); settle(); topic = t; } }

  function christen(tab) { if (unnamed.has(topic)) { topic.title = tab.title; if (searched(tab.url)) unnamed.delete(topic); } }
  // A new page goes beside the one you're on, so the two can be compared a single turn apart.
  function add(url, beside = top?.tab) {
    const same = topic.tabs.find((t) => t.url === url && !closing.has(t));
    if (same) return same;
    const tab = { url, title: nameFor(url) };
    const at = topic.tabs.indexOf(beside);
    topic.tabs.splice(at < 0 ? topic.tabs.length : at + 1, 0, tab);
    christen(tab);
    keep();
    return tab;
  }
  function visit(text) {
    if (!text.trim()) return;
    if (!topic) begin();
    const url = address(text, state.settings.searchEngine), cur = top?.tab;
    // An address that never opened is put right in place.
    if (cur && sheets.get(cur)?.broken) { drop(cur); Object.assign(cur, { url, title: nameFor(url) }); christen(cur); load(cur); keep(); return; }
    const tab = add(url);
    seen.set(tab, ++clock);
    go('research', keyOf(tab));
  }

  // From home every search is a new question, so it starts its own topic. Inside a topic it belongs there.
  function enter({ query }) {
    if (!active || !topic) {
      const last = latestTopic(state.topics);
      if (passing(last) && !followed.has(last)) state.topics = state.topics.filter((t) => t !== last);
      top = null;
      begin();
    }
    const tab = add(address(query, state.settings.searchEngine));
    seen.set(tab, ++clock);
    return keyOf(tab);
  }

  // Which item to open: a topic's id opens that topic, nothing at all carries on where it was left.
  function find(key) {
    const other = state.topics.find((t) => t.id === key);
    if (other) { choose(other); other.updated = Date.now(); saveTopics(); }
    else if (!topic) topic = latestTopic(state.topics);
    if (key && !other) return key;
    return topic && items().some((x) => x.key === rest.get(topic)) ? rest.get(topic) : items()[0]?.key;
  }

  onEvent('open-tab', ({ url, background, from }) => {
    if (!isWeb(url)) return;
    const asker = [...sheets].find(([, s]) => { try { return s.view.getWebContentsId() === from; } catch { return false; } })?.[0];
    // A page that isn't in the middle can ask for a window by itself, so it never turns the orbit.
    const turns = active && !background && (!asker || asker === top?.tab), open = topic, away = asker && !open?.tabs.includes(asker);
    if (away) topic = state.topics.find((t) => t.tabs.includes(asker)); // it belongs to the page's own topic
    if (!topic) topic = latestTopic(state.topics) || begin();
    const known = topic.tabs.some((t) => t.url === url), tab = add(url, asker);
    if (away && active) topic = open;
    if (turns) { seen.set(tab, ++clock); go('research', keyOf(tab)); return; }
    if (known) return;
    fresh.add(tab);
    seen.set(tab, ++clock);
    if (top?.tab) seen.set(top.tab, ++clock); // what's being read stays put
    changed();
    if (!active) toast(`A new page is waiting in Research: ${host(url)}`);
  });

  /* ---------- saving to the notes ---------- */

  let calm;
  function note(text, from) {
    if (!topic) return;
    topic.notes = addNote(topic.notes, text);
    pad.fill();
    saved++;
    keep();
    clearTimeout(calm);
    calm = setTimeout(() => { saved = 0; changed(); }, 2600);
    spark(from);
  }
  async function clip() {
    const s = top?.tab ? sheets.get(top.tab) : top?.ask ? helper : null;
    if (saving.disabled) return;
    const about = { url: s.url, title: top.tab ? top.tab.title : `${ask().name}${helper.title && tidy(helper.title) !== ask().name ? `, ${tidy(helper.title)}` : ''}` }, mine = topic;
    saving.disabled = true;
    const words = await selected(s.view);
    saving.disabled = false;
    if (mine !== topic) return;
    note(clipping(about, words), saving);
    say(words ? 'Quote saved to notes' : 'Link saved to notes');
  }
  let hush;
  const told = h('span', { class: 'told-aloud', role: 'status' });
  function say(words) {
    saving.textContent = 'Saved'; told.textContent = words;
    saving.classList.add('told');
    clearTimeout(hush);
    hush = setTimeout(() => { saving.textContent = 'Save'; told.textContent = ''; saving.classList.remove('told'); }, 1700);
  }
  // A spark carries it from the button to the Notes body.
  function spark(from) {
    const body = document.querySelector('#inner .star[data-key^="notes:"]');
    if (!body || !from || still.matches) return;
    const a = from.getBoundingClientRect(), b = body.getBoundingClientRect();
    const x = a.x + a.width / 2, y = a.y + a.height / 2, dx = b.x + b.width / 2 - x, dy = b.y + b.height / 2 - y;
    const dot = h('i', { class: 'spark', style: { left: `${x}px`, top: `${y}px` } });
    document.body.append(dot);
    dot.animate([{ transform: 'translate(0, 0) scale(.6)', opacity: 0 }, { transform: `translate(${dx * 0.3}px, ${dy * 0.1 - 20}px) scale(1.2)`, opacity: 1, offset: 0.3 }, { transform: `translate(${dx}px, ${dy}px) scale(.5)`, opacity: 0.2 }], { duration: 620, easing: 'cubic-bezier(.4, 0, .3, 1)' }).onfinish = () => dot.remove();
  }

  /* ---------- the notes, full size ---------- */

  const pad = (() => {
    let timer;
    const name = h('input', { type: 'text', class: 'called', 'aria-label': 'Topic name', spellcheck: 'false', maxlength: '80',
      onkeydown: (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); area.focus(); } else if (e.key === 'Escape') { e.stopPropagation(); name.value = topic.title; name.blur(); } },
      onchange: () => rename(topic, name.value) });
    const area = h('textarea', { 'aria-label': 'Notes', placeholder: 'Write here. It saves as you type.',
      oninput: () => { if (!topic) return; topic.notes = area.value; clearTimeout(timer); timer = setTimeout(save, 300); link(); }, onkeyup: link, onclick: link });
    const jump = h('button', { class: 'jump', hidden: true, onclick: () => visit(jump.dataset.url) });
    const el = h('div', { class: 'web pad' }, name, area, jump);
    function save() { clearTimeout(timer); timer = 0; keep(); }
    function link() {
      const url = area.selectionStart === area.selectionEnd && document.activeElement === area && linkAt(area.value, area.selectionStart);
      jump.hidden = !url;
      if (url) { jump.dataset.url = url; jump.textContent = `Open ${host(url)}`; }
    }
    return {
      el, area,
      fill() { if (!topic) return; if (area.value !== topic.notes) area.value = topic.notes; if (document.activeElement !== name) name.value = topic.title; },
      show() { this.fill(); jump.hidden = true; if (document.activeElement !== area) { area.setSelectionRange(area.value.length, area.value.length); area.scrollTop = area.scrollHeight; } },
      late() { if (timer) save(); },
    };
  })();
  function rename(t, value) {
    const v = tidy(value);
    if (v && t && v !== t.title) { t.title = v; unnamed.delete(t); if (state.topics.includes(t)) { saveTopics(); flushTopics(); } else keep(); }
    pad.fill();
    changed();
  }
  // Nothing typed is lost if Commander quits or the Mac goes to sleep.
  addEventListener('pagehide', () => { pad.late(); if (topic) flushTopics(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pad.late(); });

  /* ---------- under the page ---------- */

  const act = (name, title, fn, cls = 'plain') => h('button', { class: cls, title, 'aria-label': title.replace(/ \(.*/, ''), onclick: fn, onmousedown: (e) => e.preventDefault() }, name);
  const current = () => (top?.tab ? sheets.get(top.tab) : top?.ask ? helper : null);
  const back = act('', 'Back (⌘[)', () => current()?.go(-1), 'glyph back');
  const reload = act('', 'Load again (⌘R)', () => current()?.reload(), 'glyph reload');
  const field = h('input', { type: 'text', 'data-key': 'search', 'aria-label': 'Search or open a page', placeholder: 'Search', autocomplete: 'off', spellcheck: 'false',
    onkeydown: (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { const v = field.value; field.value = ''; field.blur(); visit(v); }
      else if (e.key === 'Escape') { e.stopPropagation(); field.value = ''; field.blur(); }
    },
    onfocus: () => { field.placeholder = 'Search or address'; }, onblur: () => { field.placeholder = 'Search'; } });
  // Pressing the address puts it in the box, to read in full, copy or change.
  const site = h('button', { class: 'site', onclick: () => { field.focus(); field.value = current()?.url || ''; field.select(); } });
  const saving = act('Save', 'Save what you’ve selected, or a link to this page, to the notes (⌘S)', clip, 'main');
  const jot = act('Note', 'Write a quick note (⌘N)', () => startNote());
  const shut = act('Close', 'Close this page (⌘W)', () => close(top.tab));
  const quick = h('textarea', { rows: '1', 'aria-label': 'Quick note', placeholder: 'Write a note, then press Return',
    onkeydown: (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); addQuick(); }
      else if (e.key === 'Escape') { e.stopPropagation(); stopNote(); }
    } });
  const adding = act('Add', 'Add to the notes', () => addQuick(), 'main');
  const el = h('div', { class: 'seek' }, told,
    h('div', { class: 'seeking' }, back, reload, h('div', { class: 'box' }, field, site), saving, jot, shut),
    h('div', { class: 'jotting' }, quick, adding, act('Not now', 'Put the note away and keep what’s written', () => stopNote())));
  function startNote() { if (!top?.tab && !top?.ask) return; el.classList.add('noting'); quick.focus(); }
  function stopNote() { if (!el.classList.contains('noting')) return; el.classList.remove('noting'); quick.blur(); }
  function addQuick() {
    const text = quick.value.trim();
    quick.value = '';
    if (text) note(text, adding);
    stopNote();
    if (text) say('Note saved');
  }
  let hint;
  function dress() {
    const s = current();
    if (top?.pad) stopNote();
    el.classList.toggle('alone', !s);
    back.disabled = !s?.back;
    shut.hidden = !top?.tab;
    saving.disabled = !s || s.broken;
    if (!hint) site.textContent = s ? host(s.url) : '';
    site.title = s?.url || '';
  }
  function hintAt(words) {
    clearTimeout(hint);
    site.textContent = words;
    hint = setTimeout(() => { hint = 0; dress(); }, 1100);
  }

  /* ---------- round middles ---------- */

  const start = (() => {
    const title = h('h2'), says = h('p');
    const box = h('input', { type: 'text', class: 'ask', 'aria-label': 'Search or open a page', placeholder: 'Search or enter an address', autocomplete: 'off', spellcheck: 'false',
      onkeydown: (e) => { if (e.isComposing) return; if (e.key === 'Enter') run(); else if (e.key === 'Escape' && box.value) { e.stopPropagation(); box.value = ''; } } });
    const run = () => { const v = box.value; if (!v.trim()) return box.focus(); box.value = ''; box.blur(); visit(v); };
    const el = h('div', { class: 'blank start' }, title, box, h('button', { class: 'main', onclick: run }, 'Search'), says);
    return { el, field: box, set() { title.textContent = topic && !unnamed.has(topic) ? topic.title : 'What are you looking into?'; says.textContent = topic && !unnamed.has(topic) ? 'This topic has no pages yet.' : 'Its pages and your notes stay together.'; } };
  })();

  // Rows in the middle: choosing one opens it, and what else can be done appears with the pointer or the keyboard.
  const row = (key, title, sub, run, extra, now) => h('li', { class: now ? 'now' : '' },
    h('button', { class: 'open', 'data-key': key, onclick: run }, h('b', {}, title), h('small', {}, sub)),
    h('span', { class: 'also' }, extra.map(([name, fn, k]) => h('button', { class: 'plain', 'data-key': `${k}:${key}`, 'aria-label': `${name} ${title}`, onclick: fn }, name))));
  const topicview = h('div', { class: 'topicview' });
  let asking = null, naming = null, shelved = '';
  function draw(it) {
    const list = it.far ? it.far : [...(state.topics.includes(topic) ? [] : [topic]), ...[...state.topics].sort((a, b) => (b === topic) - (a === topic) || b.updated - a.updated)];
    const sig = JSON.stringify([it.key, asking?.id, naming?.id, list.map((x) => (it.far ? [x.url, x.title] : [x.id, x.title, x.tabs.length, x.notes.length > 0, ago(x.updated)]))]);
    if (sig === shelved || (naming && topicview.querySelector('input:focus'))) return;
    shelved = sig;
    if (asking) {
      const has = [asking.tabs.length && count(asking.tabs.length, 'page'), asking.notes.trim() && 'notes'].filter(Boolean).join(' and ');
      fill(topicview, h('div', { class: 'blank sure', role: 'alertdialog', 'aria-label': `Delete ${asking.title}` }, h('h2', {}, `Delete “${asking.title}”?`), h('p', {}, has ? `Its ${has} will be gone for good.` : 'Nothing has been saved in it.'),
        h('div', { class: 'choices' }, h('button', { class: 'main', onclick: () => remove(asking) }, 'Delete'), h('button', { class: 'plain', 'data-key': 'keep', onclick: () => { asking = null; draw(it); topicview.querySelector('.open')?.focus(); } }, 'Keep it'))));
      topicview.querySelector('[data-key=keep]').focus();
      return;
    }
    const at = topicview.querySelector('ul')?.scrollTop || 0;
    fill(topicview, h('h2', {}, it.far ? 'More pages' : 'Topics'),
      h('ul', { class: 'scroll' }, list.map((x) => {
        if (it.far) return row(keyOf(x), x.title || nameFor(x.url), host(x.url), () => { seen.set(x, ++clock); go('research', keyOf(x)); }, [['Close', () => close(x), 'shut']]);
        const now = x === topic;
        if (x === naming) return h('li', { class: 'now' }, h('input', { type: 'text', class: 'called', value: x.title, maxlength: '80', 'data-key': `name:${x.id}`, 'aria-label': 'Topic name', spellcheck: 'false',
          // Return must not also press the row that gets the keyboard next.
          onkeydown: (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } else if (e.key === 'Escape') { e.stopPropagation(); e.target.value = x.title; e.target.blur(); } },
          onblur: (e) => { if (naming !== x) return; naming = null; rename(x, e.target.value); draw(it); topicview.querySelector('.open')?.focus({ preventScroll: true }); } }));
        const what = [count(x.tabs.length, 'page'), now ? 'open now' : since(x.updated)].join(', ');
        return row(x.id, x.title, what, () => go('research', now ? undefined : x.id), state.topics.includes(x) ? [
          ['Rename', () => { naming = x; draw(it); const box = topicview.querySelector('input'); box?.focus(); box?.select(); }, 'rename'],
          ['Delete', () => { asking = x; draw(it); }, 'delete']] : [], now);
      })),
      !it.far && h('button', { class: 'main', 'data-key': 'fresh', onclick: () => { settle(); begin(); go('research', `new:${topic.id}`); } }, 'New topic'));
    topicview.querySelector('ul').scrollTop = at;
  }
  topicview.addEventListener('keydown', (e) => { if (e.key === 'Escape' && asking) { e.stopPropagation(); topicview.querySelector('[data-key=keep]').click(); } });
  function remove(t) {
    asking = null;
    state.topics = state.topics.filter((x) => x !== t);
    saveTopics(); flushTopics();
    if (t !== topic && state.topics.length) return;
    topic = latestTopic(state.topics);
    top = null;
    if (topic) go('research', `topics:${topic.id}`);
  }

  const under = h('div'); // a page covers the middle
  function centre(it) {
    if (it?.shape) return under;
    if (it?.topics || it?.far) { draw(it); return topicview; }
    start.set();
    return start.el;
  }

  /* ---------- keys ---------- */

  // The same few keys work whether the page or Commander has the keyboard; main.js passes them on from the page.
  function press(k) {
    const s = current();
    if (k === 'l' || k === 't') { if (top?.shape) { stopNote(); field.focus(); if (k === 'l' && s) { field.value = s.url; field.select(); } } else start.field.focus(); }
    else if (k === 'w') { if (top?.tab) close(top.tab); }
    else if (k === 'r') s?.reload();
    else if (k === '[' || k === ']') s?.go(k === '[' ? -1 : 1);
    else if (k === 's') { if (s) clip(); }
    else if (k === 'n') startNote();
    else return false;
    return true;
  }
  const mine = () => active && !document.getElementById('overlay').className;
  onEvent('key', (k) => { if (!mine()) return; if (k === 'escape?') { if (current()) hintAt('Escape again for home'); } else press(k); });
  addEventListener('keydown', (e) => {
    if (!mine() || e.altKey) return;
    if (state.isMac ? e.metaKey : e.ctrlKey) { if (!e.shiftKey && press(e.key.toLowerCase())) e.preventDefault(); return; }
    // Typing goes somewhere useful without clicking first, as it does at home.
    if (e.metaKey || e.ctrlKey || e.key.length !== 1 || e.key === ' ' || /^(INPUT|TEXTAREA|WEBVIEW)$/.test(document.activeElement?.tagName)) return;
    if (top?.pad) pad.area.focus(); else if (top?.shape) field.focus(); else if (!top?.topics && !top?.far) start.field.focus();
  });

  return {
    id: 'research', title: 'Research', items, centre, open, sync, enter, find, bar: () => el,
    glance: () => {
      const t = [...state.topics].sort((a, b) => b.updated - a.updated);
      return { note: t.length ? `${t.length} ${t.length === 1 ? 'topic' : 'topics'}` : 'Search the web to start', moons: t.slice(0, 7).map((x, i) => ({ key: x.id, row: i < 2 && { text: x.title, lead: i === 0, wrap: i === 0 }, label: x.title, r: 4, v: brightness(x.updated) })) };
    },
  };
}
