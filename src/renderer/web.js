// An embedded page, or a stand-in where pages can't be embedded (the browser preview).
import { h } from './util.js';
import { canEmbed } from './state.js';
import { samplePages } from './demo.js';

export function page({ url, name = url, partition, ontitle, onurl, onload, onfail }) {
  if (!canEmbed) return standIn(url, name);
  const el = document.createElement('webview');
  el.className = 'web';
  el.setAttribute('partition', partition);
  el.setAttribute('allowpopups', '');
  el.setAttribute('src', url);
  if (ontitle) el.addEventListener('page-title-updated', (e) => ontitle(e.title));
  if (onurl) for (const ev of ['did-navigate', 'did-navigate-in-page']) el.addEventListener(ev, (e) => { if (e.isMainFrame !== false) onurl(e.url); });
  if (onload) for (const [ev, now] of [['did-start-loading', 'busy'], ['dom-ready', 'ready'], ['did-stop-loading', 'done']]) el.addEventListener(ev, () => onload(now));
  if (onfail) {
    // -3 is a page that gave way to another one, which is not a failure.
    el.addEventListener('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3) onfail(e.errorCode, e.validatedURL); });
    el.addEventListener('render-process-gone', () => onfail('gone', url));
  }
  return el;
}

function standIn(url, name) {
  let site = '';
  try { site = new URL(url).hostname.replace(/^www\./, ''); } catch { /* only for show */ }
  return h('div', { class: 'web stand-in' }, h('article', { class: 'scroll' }, h('small', {}, site), h('h2', {}, name), (samplePages[url] || []).map((t) => h('p', {}, t)), h('p', { class: 'only' }, 'Live web pages open here in the Mac app.')));
}

// The text someone has selected in a page. A page that is stuck must not hold things up.
export async function selected(el) {
  if (!canEmbed) { const s = getSelection(); return el.contains(s.anchorNode) ? String(s).trim() : ''; }
  const slow = new Promise((r) => { setTimeout(r, 1500); });
  try { const s = await Promise.race([el.executeJavaScript('String(getSelection())'), slow]); return typeof s === 'string' ? s.trim() : ''; } catch { return ''; }
}

// A page with its own quiet way of saying that it's opening, or that it couldn't.
// The page is never moved once it's in place, because that would load it again.
export function sheet({ url, name, partition, why, ontitle, onurl, onstate = () => {}, onclose }) {
  const site = h('p', { class: 'opening' }, 'Opening…');
  const says = h('p'), title = h('h2');
  const s = { url, broken: false, back: false };
  const behind = h('button', { class: 'plain', onclick: () => s.go(-1) }, 'Go back');
  const failed = h('div', { class: 'failed', role: 'alert', hidden: true }, title, says,
    h('div', { class: 'choices' }, h('button', { class: 'main', onclick: () => s.reload() }, 'Try again'), behind, onclose && h('button', { class: 'plain', onclick: onclose }, 'Close page')));
  const can = (fn) => { try { return s.view[fn](); } catch { return false; } }; // before a page is ready it can't be asked anything
  const tell = () => { s.back = !!can('canGoBack'); onstate(); };
  s.view = page({
    url, name, partition, ontitle,
    onurl: (u) => { if (!/^https?:/i.test(u)) return; s.url = u; mend(); tell(); onurl?.(u); },
    onload: (now) => {
      s.el.classList.toggle('busy', now !== 'done' && !s.broken);
      if (now !== 'busy') s.el.classList.add('ready');
      tell();
    },
    onfail: (code, u) => {
      if (u) s.url = u;
      s.broken = true;
      title.textContent = code === 'gone' ? 'This page stopped' : 'This page didn’t open';
      says.textContent = why(code, s.url);
      s.el.classList.remove('busy');
      s.el.classList.add('broken');
      failed.hidden = false;
      tell();
      behind.hidden = !s.back;
    },
  });
  s.view.classList.add('on');
  const mend = () => { s.broken = false; failed.hidden = true; s.el.classList.remove('broken'); };
  s.el = h('div', { class: 'web sheet' }, site, s.view, h('i', { class: 'progress', 'aria-hidden': 'true' }), failed);
  if (s.view.classList.contains('stand-in')) s.el.classList.add('ready'); else s.el.classList.add('busy');
  s.go = (way) => { if (can(way < 0 ? 'canGoBack' : 'canGoForward')) { mend(); can(way < 0 ? 'goBack' : 'goForward'); } };
  s.reload = () => {
    if (!s.broken) { can('reload'); return; }
    mend();
    s.el.classList.add('busy');
    try { s.view.loadURL(s.url).catch(() => {}); } catch { /* it will say so again */ }
  };
  return s;
}
