// Pages on the left, your thinking on the right, kept together per topic.
import { h, fill, ago } from './util.js';
import { state, saveTopics, flushTopics, toast } from './state.js';
import { toUrl, ASSISTANTS } from './services.js';
import { page } from './web.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const tidy = (s) => s.replace(/ [-|–] (Google Search|Google|Bing|DuckDuckGo.*)$/, '').slice(0, 80);

export function createResearch() {
  let topic = null;
  let tab = 0;
  let side = 'notes';
  let picking = false;
  const frames = new WeakMap(); // tab record -> element
  let helper = null;

  const bar = h('div', { class: 'topicbar' });
  const strip = h('div', { class: 'tabs', role: 'tablist' });
  const address = h('input', { type: 'text', class: 'address', 'aria-label': 'Address or search', placeholder: 'Search or enter an address', spellcheck: 'false',
    onkeydown: (e) => { if (e.key === 'Enter' && address.value.trim()) go(address.value.trim()); }, onfocus: () => address.select() });
  const pages = h('div', { class: 'pages' });
  const notes = h('textarea', { class: 'notes', 'aria-label': 'Notes', placeholder: 'Notes for this topic. They save as you type.', oninput: () => { if (!topic) make('Untitled topic'); topic.notes = notes.value; topic.updated = Date.now(); saveTopics(); } });
  const helperHost = h('div', { class: 'helper' });
  const sideTabs = h('div', { class: 'filters' });
  const picker = h('div', { class: 'picker' });
  const nav = (label, name, fn) => h('button', { class: 'plain', title: name, 'aria-label': name, onclick: () => { const f = frame(); try { fn(f); } catch { /* page still loading */ } } }, label);
  const el = h('section', { class: 'research' }, bar, picker,
    h('div', { class: 'browser' }, strip,
      h('div', { class: 'addressrow' }, nav('Back', 'Previous page', (f) => f?.goBack?.()), nav('Reload', 'Reload page', (f) => f?.reload?.()), address, h('button', { class: 'plain', title: 'Save the selected text, or a link to this page, to your notes', onclick: clip }, 'Save to notes')), pages),
    h('div', { class: 'think' }, sideTabs, notes, helperHost));

  const frame = () => topic?.tabs[tab] && frames.get(topic.tabs[tab]);

  function make(title) {
    topic = { id: `t-${uid()}`, title, notes: '', tabs: [], updated: Date.now() };
    state.topics = [topic, ...state.topics];
    tab = 0;
    notes.value = '';
    pages.replaceChildren();
    return topic;
  }

  function choose(t) {
    if (topic === t) return;
    topic = t;
    tab = 0;
    picking = false;
    pages.replaceChildren(); // closing a topic's pages frees their memory; the addresses stay
    for (const x of t.tabs) frames.delete(x);
    notes.value = t.notes;
  }

  function addTab(url, title) {
    if (!topic) make(title);
    topic.tabs.push({ url, title });
    tab = topic.tabs.length - 1;
    topic.updated = Date.now();
    saveTopics();
  }

  function go(text) {
    const url = toUrl(text, state.settings.searchEngine);
    const cur = topic?.tabs[tab];
    if (!cur) return addTab(url, tidy(text));
    cur.url = url;
    cur.title = tidy(text);
    const old = frames.get(cur);
    frames.delete(cur);
    old?.remove();
    topic.updated = Date.now();
    saveTopics();
  }

  function closeTab(i) {
    const [gone] = topic.tabs.splice(i, 1);
    frames.get(gone)?.remove();
    if (tab >= i && tab > 0) tab--;
    saveTopics();
  }

  async function clip() {
    const cur = topic?.tabs[tab];
    if (!cur) return;
    let text = '';
    try { text = (await frame().executeJavaScript('String(getSelection())')).trim(); } catch { /* nothing selected or page not ready */ }
    notes.value = `${notes.value.trimEnd()}${notes.value.trim() ? '\n\n' : ''}${text ? `“${text}”\n` : ''}${cur.title}\n${cur.url}\n`;
    topic.notes = notes.value;
    topic.updated = Date.now();
    side = 'notes';
    saveTopics();
    notes.scrollTop = notes.scrollHeight;
    toast(text ? 'Quote saved to notes' : 'Page saved to notes');
  }

  let confirming = false;
  function render() {
    if (topic && !state.topics.includes(topic)) topic = null;
    const title = h('input', { type: 'text', class: 'topic', 'data-key': 'topic', 'aria-label': 'Topic name', value: topic?.title || '', placeholder: 'New topic', onchange: (e) => { const v = e.target.value.trim(); if (!v) return render(); topic ? (topic.title = v) : make(v); saveTopics(); } });
    if (document.activeElement?.dataset.key !== 'topic') fill(bar, title,
      h('button', { class: 'plain', 'aria-expanded': String(picking), onclick: () => { picking = !picking; render(); } }, `All topics (${state.topics.length})`),
      h('button', { class: 'plain', onclick: () => { picking = false; make('Untitled topic'); saveTopics(); address.focus(); } }, 'New topic'),
      topic && h('button', { class: 'plain', onblur: () => { confirming = false; }, onclick: () => {
        if (!confirming) { confirming = true; render(); bar.lastChild.focus(); return; }
        confirming = false; state.topics = state.topics.filter((t) => t !== topic); topic = null; notes.value = ''; pages.replaceChildren(); saveTopics();
      } }, confirming ? 'Delete topic and notes' : 'Delete'));
    fill(picker, picking && (state.topics.length ? [...state.topics].sort((a, b) => b.updated - a.updated).map((t) => h('button', { class: 'row', 'aria-current': t === topic ? 'true' : null, onclick: () => { choose(t); render(); } },
      h('span', { class: 'line' }, h('b', {}, t.title), h('time', {}, ago(t.updated))), h('span', { class: 'sub' }, t.notes.trim().split('\n')[0] || `${t.tabs.length} ${t.tabs.length === 1 ? 'page' : 'pages'}`))) : h('p', { class: 'empty' }, 'No topics yet. Search for something to start one.')));
    picker.hidden = !picking;

    const cur = topic?.tabs[tab];
    fill(strip, (topic?.tabs || []).map((t, i) => h('span', { class: `tab${i === tab ? ' on' : ''}` },
      h('button', { role: 'tab', 'data-key': `tab-${i}`, 'aria-selected': String(i === tab), onclick: () => { tab = i; render(); } }, t.title || t.url),
      h('button', { class: 'x', 'aria-label': `Close ${t.title}`, onclick: () => closeTab(i) }, '×'))),
      topic && h('button', { class: 'plain', onclick: newTab }, 'New tab'));

    if (cur && el.isConnected && !frames.has(cur)) {
      const f = page({
        url: cur.url, partition: 'persist:research',
        ontitle: (t) => { cur.title = tidy(t); saveTopics(); },
        onurl: (u) => { if (cur.url !== u) { cur.url = u; saveTopics(); } },
      });
      f.addEventListener('broken', () => toast('That page didn’t load. Check the address or your connection.'));
      frames.set(cur, f);
      pages.append(f);
    }
    for (const f of pages.children) f.classList.toggle('on', !!cur && f === frames.get(cur));
    pages.classList.toggle('blank', !cur);
    if (document.activeElement !== address) address.value = cur?.url || '';

    const asst = ASSISTANTS[state.settings.assistant] || ASSISTANTS.claude;
    const opt = (id, name) => h('button', { 'data-key': `s-${id}`, 'aria-pressed': String(side === id), onclick: () => { side = id; render(); } }, name);
    fill(sideTabs, opt('notes', 'Notes'), opt('ask', `Ask ${asst.name}`));
    notes.hidden = side !== 'notes';
    helperHost.hidden = side !== 'ask';
    if (side === 'ask' && helper?.url !== asst.url) {
      helper = { url: asst.url };
      const f = page({ url: asst.url, partition: 'persist:assistant' });
      f.classList.add('on');
      helperHost.replaceChildren(f);
    }
  }

  function newTab() {
    address.value = '';
    if (topic?.tabs[tab]) { tab = topic.tabs.length; render(); }
    address.value = '';
    address.focus();
  }

  return {
    el, title: 'Research', render, newTab,
    closeCurrent: () => { if (topic?.tabs[tab]) closeTab(tab); },
    openTab: (url) => { addTab(url, new URL(url).hostname); render(); },
    enter: (arg, { fresh } = {}) => {
      if (arg?.query) {
        const url = toUrl(arg.query, state.settings.searchEngine);
        if (fresh || !topic) make(tidy(arg.query));
        addTab(url, tidy(arg.query));
      } else if (typeof arg === 'string') {
        const t = state.topics.find((x) => x.id === arg);
        if (t) choose(t);
      } else if (!topic && state.topics.length) choose([...state.topics].sort((a, b) => b.updated - a.updated)[0]);
      render();
      if (!topic?.tabs.length) address.focus();
    },
  };
}
