// An embedded page, or a stand-in where pages can't be embedded (the browser preview).
import { h } from './util.js';
import { canEmbed } from './state.js';

export function page({ url, name = url, partition, ontitle, onurl }) {
  if (!canEmbed) return h('div', { class: 'web stand-in' }, h('p', {}, name), h('small', {}, 'Live web pages open here in the Mac app.'));
  const el = document.createElement('webview');
  el.className = 'web';
  el.setAttribute('partition', partition);
  el.setAttribute('allowpopups', '');
  el.setAttribute('src', url);
  if (ontitle) el.addEventListener('page-title-updated', (e) => ontitle(e.title));
  if (onurl) for (const ev of ['did-navigate', 'did-navigate-in-page']) el.addEventListener(ev, (e) => { if (e.isMainFrame !== false) onurl(e.url); });
  el.addEventListener('did-fail-load', (e) => {
    if (e.isMainFrame && e.errorCode !== -3) el.dispatchEvent(new CustomEvent('broken', { detail: e.validatedURL }));
  });
  return el;
}
