// A ring round what is read in the middle, inside the loop: one whole, split into parts, each as long as
// its share. It re-forms when the whole changes, and names each part beside it.
import { h } from '../util.js';
import { RING_LONG, ringAt, ringNear } from '../orbit.js';

const MOST = 10; // parts the dust can be told about at once
const mix = (a, b, t) => a + (b - a) * t;

// Never quite all or nothing, unless it is.
export const percent = (n) => (n > 0 && n < 0.01 ? '<1%' : n < 1 && n > 0.99 ? '>99%' : `${Math.round(n * 100)}%`);

// Where each part begins and ends, from the top and clockwise.
export function split(parts) {
  let at = 0;
  return parts.slice(0, MOST).map((p) => ({ ...p, from: at, to: (at += p.share) }));
}

// Each name stands outside its own part, clear of the ring and of the other names. sizes: half the width and height of each.
export function beside(arcs, sizes, gap = 15) {
  const spots = arcs.map((a) => ({ t: (a.from + a.to) / 2 }));
  const put = (s, i) => {
    // The side or the corner nearest its star is what stands straight out from it.
    const o = ringAt(s.t), [w, tall] = sizes[i], lean = (v) => Math.max(-1, Math.min(1, v * 1.5));
    return Object.assign(s, { x: o.x + o.nx * gap + lean(o.nx) * w, y: o.y + o.ny * gap + lean(o.ny) * tall, side: Math.abs(o.nx) < 0.42 ? 0 : Math.sign(o.nx) });
  };
  spots.forEach(put);
  for (let pass = 0; pass < 160; pass++) {
    let met = false;
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i], b = spots[j];
      if (Math.abs(a.x - b.x) >= sizes[i][0] + sizes[j][0] + 10 || Math.abs(a.y - b.y) >= sizes[i][1] + sizes[j][1] + 5) continue;
      met = true;
      const lead = ((b.t - a.t + 1.5) % 1) - 0.5 >= 0 ? 1 : -1;
      a.t -= lead * 0.003; b.t += lead * 0.003; put(a, i); put(b, j);
    }
    if (!met) break;
  }
  return spots;
}

export function createRing({ animate, el }) {
  const mine = `ring ${el.className}`;
  let now = [], was = [], k = 1; // the parts as they are asked for, as they were, and how far between
  let glow = 0, before = 0, dirty = false, laid = null;
  const names = new Map(), warmth = new Map();
  let hot = null;

  // Parts keep their identity by key, so one that shrinks or moves can be followed.
  function arcs() {
    if (k === 1) return now;
    const old = new Map(was.map((a) => [a.key, a])), next = new Map(now.map((a) => [a.key, a]));
    const both = [...now.map((a) => [old.get(a.key), a]), ...was.filter((a) => !next.has(a.key)).map((a) => [a, null])];
    return both.map(([a, b]) => {
      const mid = (x) => (x.from + x.to) / 2, p = a || { ...b, from: mid(b), to: mid(b), light: 0 }, q = b || { ...a, from: mid(a), to: mid(a), light: 0 };
      return { ...(b || a), from: mix(p.from, q.from, k), to: mix(p.to, q.to, k), light: mix(p.light, q.light, k) };
    }).slice(0, MOST);
  }

  // parts: [{ key, share, light, name, note, label, star }], largest first. No parts leaves an unlit thread, and null no ring.
  function set(parts) {
    const next = split(parts || []), to = parts ? 1 : 0;
    if (JSON.stringify(next) === JSON.stringify(now) && glow === to) return;
    was = arcs(); before = strength(); now = next; glow = to; dirty = true;
    const held = document.activeElement, keep = new Set(now.map((a) => a.key));
    for (const [key, x] of names) if (!keep.has(key)) { if (key === hot) point(null); x.remove(); names.delete(key); }
    let last = el.firstChild;
    for (const a of now) {
      if (!a.name) continue;
      let x = names.get(a.key);
      if (!x) {
        x = h(a.label ? 'button' : 'p', { class: 'ring-part', 'data-part': a.key, ...(a.label && { onfocus: () => point(a.key), onblur: () => point(null) }) }, h('b'), h('small'));
        names.set(a.key, x);
      }
      x.children[0].textContent = a.name.replace(/[._/]/g, '$&\u200b'); // a long one breaks between its words
      x.children[1].textContent = a.note || '';
      if (a.name.length > 24) x.title = a.name; // it may not all fit
      if (a.label) x.setAttribute('aria-label', a.label);
      if (last.nextSibling !== x) last.after(x);
      last = x;
    }
    if (held !== document.activeElement && el.contains(held)) held.focus({ preventScroll: true }); // one that moved keeps the keyboard
    animate(mine, 0, 1, 460, (v) => { k = v; });
  }
  const strength = () => mix(before, glow, k);

  let onPoint = () => {};
  function point(key) {
    if (key === hot) return;
    for (const [x, to] of [[hot, 0], [key, 1]]) if (x) animate(`heat ${mine} ${x}`, warmth.get(x) || 0, to, 240, (v) => { if (v) warmth.set(x, v); else warmth.delete(x); });
    hot = key;
    el.classList.toggle('ring-picking', !!key);
    for (const [x, n] of names) n.classList.toggle('lit', x === key);
    onPoint(key);
  }
  // Which part a point of the window is on.
  function under(g, x, y) {
    const o = ringNear((x - g.cx) / g.u, (y - g.loop.cy) / g.u);
    return o.out > 14 || o.out < -26 ? null : now.find((a) => a.label && o.t >= a.from && o.t < a.to)?.key;
  }

  function lay(g) {
    const u = g.u, on = now.filter((a) => names.has(a.key));
    if (!el.offsetWidth) return;
    const sizes = on.map((a) => { const x = names.get(a.key); return [x.offsetWidth / 2 / u, x.offsetHeight / 2 / u]; });
    laid = beside(on, sizes).map((s, i) => {
      const x = names.get(on[i].key), [w, tall] = sizes[i];
      x.style.translate = `${(s.x - w) * u + el.offsetWidth / 2}px ${(s.y - tall) * u + g.loop.cy - el.parentElement.offsetTop}px`;
      x.style.textAlign = ['right', 'center', 'left'][s.side + 1];
      return { x: g.cx + (s.x - w) * u, y: g.loop.cy + (s.y - tall) * u, w: 2 * w * u, h: 2 * tall * u, hold: 1 };
    });
    dirty = false;
    requestAnimationFrame(() => { for (const a of on) names.get(a.key)?.classList.add('placed'); });
  }

  let seen = null;
  return {
    set, point, under,
    onPoint(fn) { onPoint = fn; },
    // What to draw now: the dust, the stars on it, and the type to keep clear of.
    draw(g) {
      if (!strength()) return null;
      if (dirty || seen !== g) { lay(g); seen = g; }
      const cut = now.length > 1 ? 5 / RING_LONG : 0, any = warmth.size ? Math.max(...warmth.values()) : 0;
      const all = arcs().map((a) => { const w = warmth.get(a.key) || 0; return { ...a, warm: w, from: a.from + cut, to: a.to - cut, light: a.light * strength() * mix(1, 0.25, any * (1 - w)) * (1 + 0.5 * w) }; });
      return { arcs: all, thread: all.length ? 0 : strength(), stars: all.filter((a) => a.star).map((a) => ({ t: (a.from + a.to) / 2, v: a.star + 0.3 * a.warm, a: strength() * Math.min(1, a.light * 1.6) })), boxes: laid || [] };
    },
  };
}
