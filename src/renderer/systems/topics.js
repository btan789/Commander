// What a research topic is made of, without any of the screen: { id, title, notes, tabs: [{ url, title }], updated }.
import { ENGINES, toUrl } from '../services.js';

export const isWeb = (url) => /^https?:\/\//i.test(url || '');
export const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const tidy = (s) => (s || '').replace(/\s+/g, ' ').replace(/ (?:[-|–] (?:Google Search|Google|Search|Bing|Kagi Search|Perplexity)|at DuckDuckGo)$/, '').trim().slice(0, 80);

// Cut at a word, for the inside of a circle.
export const brief = (s, n = 46) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);

// What was searched for, when an address is a page of results.
export function searched(url) {
  try {
    const u = new URL(url);
    for (const { name, url: base } of Object.values(ENGINES)) {
      const b = new URL(base);
      if (u.hostname === b.hostname && u.pathname === b.pathname && u.searchParams.get('q')) return { text: u.searchParams.get('q'), name };
    }
  } catch { /* not an address */ }
  return null;
}
// What to call a page before it has told us its title.
export const nameFor = (url) => tidy(searched(url)?.text) || host(url) || url;

export const latestTopic = (list) => [...list].sort((a, b) => b.updated - a.updated)[0] || null;

// A single search that was never followed up: no notes, no other page, still on its results, never renamed.
export function passing(t) {
  if (!t || t.notes.trim() || t.tabs.length !== 1) return false;
  const s = searched(t.tabs[0].url);
  return !!s && tidy(s.text) === t.title;
}

/* ---------- notes ---------- */

export const addNote = (notes, text) => `${notes.trimEnd()}${notes.trim() ? '\n\n' : ''}${text.trim()}\n`;
export function clipping({ url, title }, selected) {
  const words = (selected || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n').slice(0, 20000);
  return `${words ? `“${words}”\n` : ''}${title || host(url)}\n${url}`;
}
// Whether a link to the page is in the notes already.
export const linked = (notes, url) => notes.split('\n').some((l) => l.trim() === url);
// The newest thing in the notes, short enough for a circle.
export function newest(notes) {
  const block = notes.trim().split(/\n\s*\n/).at(-1).split('\n').map((l) => l.trim()).filter(Boolean);
  const plain = block.filter((l) => !isWeb(l));
  return ((plain.length < block.length ? plain[0] : plain.at(-1)) || block[0] || '').slice(0, 140);
}
// What each line of the notes is, so something saved from a page reads as one: the words quoted, then the page
// they came from, then its address. Everything else is just written.
export function noteLines(lines) {
  const out = lines.map(() => ({ kind: '' }));
  for (let from = 0; from < lines.length; from++) {
    if (!lines[from].trim()) continue;
    let to = from;
    while (to + 1 < lines.length && lines[to + 1].trim()) to++;
    const url = lines[to].trim();
    if (/^https?:\/\/\S+$/i.test(url)) {
      out[to] = { kind: 'address', url };
      if (to > from) out[to - 1] = { kind: 'source', url };
      if (/^“/.test(lines[from]) && to - from > 1) { for (let i = from; i < to - 1; i++) out[i] = { kind: 'quote', url }; out[to - 1].tied = true; }
    }
    from = to;
  }
  return out;
}
// The address on the line the caret is on.
export function linkAt(text, caret) {
  const from = text.lastIndexOf('\n', caret - 1) + 1, end = text.indexOf('\n', caret);
  let url = text.slice(from, end < 0 ? undefined : end).match(/https?:\/\/[^\s<>"“”]+/i)?.[0];
  // What ends a sentence isn't part of it, but a bracket the address opened itself is.
  while (url && (/[.,;:!?]$/.test(url) || (url.endsWith(')') && url.split(')').length > url.split('(').length))) url = url.slice(0, -1);
  return url || null;
}

/* ---------- pages ---------- */

// Notes, Ask and Topics always stay on the orbit, so only so many pages fit beside them.
// The rest wait behind one "more" circle, least recently opened first.
export const ROOM = 6;
export function split(tabs, seen, room = ROOM) {
  if (tabs.length <= room) return { near: tabs, far: [] };
  const rank = new Map(tabs.map((t, i) => [t, [seen(t) || 0, i]]));
  const keep = new Set([...tabs].sort((a, b) => rank.get(b)[0] - rank.get(a)[0] || rank.get(b)[1] - rank.get(a)[1]).slice(0, room - 1));
  return { near: tabs.filter((t) => keep.has(t)), far: tabs.filter((t) => !keep.has(t)) };
}
// Where the orbit turns when a page closes: the page after it, or the one before.
export const neighbour = (tabs, tab) => { const i = tabs.indexOf(tab); return tabs[i + 1] || tabs[i - 1] || null; };

export const address = (text, engine) => toUrl(text, engine);

// Chromium's reasons, in plain words.
export function whyNot(code, url) {
  const site = host(url) || 'This site';
  if (code === -106) return 'Your Mac is offline.';
  if (code === -105 || code === -137) return `There is no site at ${site}. Check the address.`;
  if (code === -7 || code === -118) return `${site} took too long to answer.`;
  if (code === -102 || code === -324) return `${site} is not answering.`;
  if (code <= -200 && code > -300) return `The connection to ${site} is not private, so it was not opened.`;
  if (code === 'gone') return 'Something on it went wrong.';
  return `${site} could not be reached. Check your connection.`;
}
