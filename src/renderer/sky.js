// The galaxy, and everything on the canvas in front of it: the 24-hour ring, the bodies around it, and the one you open.
import { loadGalaxy, drawBackdrop } from './galaxy.js';
import { spot } from './orbit.js';

const TAU = Math.PI * 2;
export const still = matchMedia('(prefers-reduced-motion: reduce)');
const RUBY = '#ff2f70';
const grey = (v, a = 1) => `rgb(${v} ${v} ${v} / ${a})`;
const mix = (a, b, t) => a + (b - a) * t;

// Noon at the top, midnight at the bottom, so the sun climbs on the left and sets on the right.
export const dayAngle = (min) => (min / 1440) * TAU + Math.PI / 2;
export const minuteOf = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };

export const SWELL = 0.035; // how much something grows when it's pointed at
const BLEED = 24; // drawn past each edge, for when the view leans over

export function createSky(canvas) {
  const ctx = canvas.getContext('2d');
  let g, dpr, back, place = '';

  // The galaxy is a layer of its own, so turning the orbit never has to paint it again.
  async function hang() {
    const mine = g;
    const galaxy = await loadGalaxy();
    if (mine !== g) return; // the window changed size meanwhile
    const next = drawBackdrop(galaxy, g, dpr, BLEED);
    next.className = back ? 'galaxy' : 'galaxy first';
    Object.assign(next.style, { width: `${g.W + BLEED * 2}px`, height: `${g.H + BLEED * 2}px`, transform: `translate(${-BLEED}px, ${-BLEED}px)` });
    if (back) back.replaceWith(next); else canvas.before(next);
    back = next;
    place = '';
    if (last) moveBack(last);
  }
  let last = null;
  function moveBack(f) {
    last = f;
    if (!back) return;
    const { cam } = f.home, { W, H } = g;
    // The far galaxy moves less than what's in front of it, and steps back while you read.
    const k = 1 + (cam.z - 1) * 0.12, shift = (size, at) => size / 2 - (size / 2 + (at - size / 2) * 0.3 + BLEED) * k;
    const to = `translate(${shift(W, cam.x)}px, ${shift(H, cam.y)}px) scale(${k})`;
    if (to === place) return;
    place = to;
    back.style.transform = to;
    back.style.opacity = mix(0.85, 0.4, f.inner.alpha);
  }

  function glow(x, y, r, rgb, a) {
    const f = ctx.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgb(${rgb} / ${a})`);
    f.addColorStop(0.35, `rgb(${rgb} / ${a * 0.25})`);
    f.addColorStop(1, `rgb(${rgb} / 0)`);
    ctx.fillStyle = f;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  // A solid round body, lit along the edge that faces the light.
  const LOOKS = {
    rest: [20, 0.6, 0.24, 1], read: [18, 0.4, 0.24, 1], fresh: [42, 1, 0.9, 2.5],
  };
  // Pointed at (heat 1), it glows, and its light turns towards the pointer.
  function body(x, y, r, look, lx, ly, heat = 0, hand = null) {
    const warm = Math.min(1, heat), L = LOOKS[look];
    const lit = mix(L[1], 1, warm), edge = mix(L[2], 0.85, warm), w = mix(L[3], Math.max(2, L[3]), warm) * g.u;
    const fill = grey(Math.round(L[0] + 14 * warm));
    let a = Math.atan2(ly - y, lx - x);
    if (warm && hand) {
      const far = Math.min(1, Math.hypot(hand.x - x, hand.y - y) / (r * 0.35));
      a += ((((Math.atan2(hand.y - y, hand.x - x) - a + Math.PI) % TAU) + TAU) % TAU - Math.PI) * warm * far;
    }
    if (warm) {
      const halo = ctx.createRadialGradient(x, y, r, x, y, r * 1.24);
      halo.addColorStop(0, grey(255, 0.34 * warm)); halo.addColorStop(0.3, grey(255, 0.1 * warm)); halo.addColorStop(1, grey(255, 0));
      disc(x, y, r * 1.24, halo);
    }
    const k = r * 0.16, ox = x - Math.cos(a) * k, oy = y - Math.sin(a) * k;
    disc(x, y, r, fill);
    // Only the crescent is painted with light: the body, less the same circle pushed away from the light.
    const f = ctx.createRadialGradient(ox, oy, r, ox, oy, r * 1.16);
    f.addColorStop(0, grey(255, 0));
    f.addColorStop(0.55, grey(255, lit * 0.24));
    f.addColorStop(1, grey(255, lit));
    ctx.fillStyle = f;
    ctx.beginPath(); ctx.arc(x, y, r, a - 1.55, a + 1.55); ctx.arc(ox, oy, r, a + 1.4, a - 1.4, true); ctx.fill();
    ctx.strokeStyle = grey(255, edge); ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(x, y, r - w / 2, 0, TAU); ctx.stroke();
  }
  function disc(x, y, r, style) { ctx.fillStyle = style; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  function arc(cx, cy, R, a0, a1, w, style, cap = 'butt') {
    ctx.lineCap = cap; ctx.lineWidth = w; ctx.strokeStyle = style;
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
  }

  function dayRing(s) {
    const { cx, cy, R, band } = g.home, u = g.u;
    const w = s.weather;
    const rise = w ? w.sunrise : 360, set = w ? w.sunset : 1080;
    disc(cx, cy, R, '#000');
    arc(cx, cy, R, 0, TAU, band, '#1c1c1c');
    arc(cx, cy, R, dayAngle(rise), dayAngle(set), band, '#4a4a4a');
    // Rain falls inwards from the hours it's due.
    if (w) for (const x of w.hours) {
      if (x.rain < 20) continue;
      const from = R - band / 2 - 5 * u, len = (3 + (x.rain / 100) * 11) * u;
      ctx.strokeStyle = grey(200, 0.3 + (x.rain / 100) * 0.55); ctx.lineWidth = 2 * u; ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const a = dayAngle(x.hour * 60 + 10 + k * 20), c = Math.cos(a), n = Math.sin(a);
        ctx.beginPath(); ctx.moveTo(cx + c * from, cy + n * from); ctx.lineTo(cx + c * (from - len), cy + n * (from - len)); ctx.stroke();
      }
    }
    const now = Date.now(), gap = (3 * u) / R;
    for (const e of s.events) {
      const a0 = dayAngle(minuteOf(e.start)), a1 = Math.max(a0 + 0.05, dayAngle(minuteOf(e.start) + (e.end - e.start) / 60000));
      arc(cx, cy, R, a0 - gap, a1 + gap, band + 1, '#000');
      arc(cx, cy, R, a0, a1, band + 9 * u * s.heat(e.key), e.end < now ? '#8a8a8a' : '#fff');
    }
    const a = dayAngle(minuteOf(now)), x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    glow(x, y, 46 * u, '224 17 95', 0.7);
    disc(x, y, band * 0.5 + 6 * u, '#000');
    disc(x, y, band * 0.5 + 2 * u, RUBY);
  }

  // Lines fall in towards the ring, run round it and swing out again, so they never cross a body or the middle.
  function link(p, q, amount, pulse) {
    const { cx, cy, R, band } = g.home;
    const polar = (o) => [Math.atan2(o.y - cy, o.x - cx), Math.hypot(o.x - cx, o.y - cy)];
    const [a0, r0] = polar(p), [a1, r1] = polar(q);
    const da = ((a1 - a0 + Math.PI * 3) % TAU) - Math.PI;
    // The further it goes, the wider it swings, so lines nest instead of tangling.
    const low = R + band / 2 + (6 + Math.min(14, Math.abs(da) * 9)) * g.u;
    // Near things are joined almost directly; far ones fall in and travel round.
    const N = 60, bend = 1 + Math.min(2.4, Math.abs(da) * 5);
    const place = (t) => {
      const r = low + (r0 - low) * (1 - t) ** bend + (r1 - low) * t ** bend;
      const a = a0 + da * mix(t, t * t * (3 - 2 * t), 0.4);
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    };
    ctx.beginPath();
    for (let i = 0; i <= N * amount; i++) ctx.lineTo(...place(i / N));
    ctx.stroke();
    // A spark runs from what you point at to what it's joined to.
    if (pulse == null) return;
    for (let i = 0; i < 9; i++) {
      const t = pulse * 1.3 - i * 0.03;
      if (t > 0 && t < 1) disc(...place(t), (5.5 - i * 0.5) * g.u, grey(255, 1 - i / 9));
    }
  }

  function drawHome(s, reveal) {
    const { cx, cy, R, band } = g.home, u = g.u;
    // The orbit the bodies ride on.
    ctx.strokeStyle = grey(255, 0.2); ctx.lineWidth = 1.5 * u;
    ctx.beginPath(); ctx.ellipse(cx, cy, g.home.rx, g.home.ry, 0, 0, TAU); ctx.stroke();
    const at = new Map();
    // A line meets an event at the outside of the ring.
    for (const e of s.events) { const k = (R + band / 2) / R; at.set(e.key, { x: cx + (e.x - cx) * k, y: cy + (e.y - cy) * k }); }
    for (const c of s.systems) for (const m of c.moons) at.set(m.key, { x: c.x + m.dx, y: c.y + m.dy });
    for (const c of s.systems) body(c.x, c.y, c.r, 'rest', cx, cy, s.heat(`sys:${c.sys.id}`), s.hand);
    dayRing(s);
    s.links.forEach((l) => {
      const p = at.get(l.a), q = at.get(l.b);
      if (!p || !q) return;
      const warm = Math.min(1, Math.max(s.heat(l.a), s.heat(l.b)));
      ctx.lineCap = 'round'; ctx.lineWidth = mix(1.6, 3, warm) * u;
      ctx.strokeStyle = grey(255, mix(mix(0.5, 0.14, s.heat('lines')), 1, warm));
      if (l.b === s.hot) link(q, p, reveal, s.pulse); else link(p, q, reveal, l.a === s.hot ? s.pulse : null);
    });
    // Moons are what didn't fit inside, and where the lines land.
    for (const c of s.systems) for (const m of c.moons) {
      if (m.place == null) continue;
      const on = s.lit.has(m.key), x = c.x + m.dx, y = c.y + m.dy, k = (c.r / g.home.B) * u, r = (m.bright ? 5.5 : 4.5) * k;
      disc(x, y, r + 3 * k, '#000');
      disc(x, y, r + 2.5 * k * s.heat(m.key) + (on ? k : 0), grey(on ? 255 : m.v));
    }
  }

  function drawInner(s) {
    const q = s.q, u = g.u;
    const A = g.ring, B = g.page;
    const cx = g.cx, cy = mix(A.cy, B.cy, q), hw = mix(A.hw, B.hw, q), hh = mix(A.hh, B.hh, q);
    ctx.fillStyle = '#0c0c0c';
    ctx.strokeStyle = q > 0.5 ? '#5a5a5a' : '#fff'; ctx.lineWidth = mix(5 * u, 1.5, q);
    ctx.beginPath(); ctx.roundRect(cx - hw, cy - hh, hw * 2, hh * 2, mix(Math.min(hw, hh), 20, q)); ctx.fill(); ctx.stroke();
    for (const it of s.items) {
      const p = spot(g, it.off, s.n, q);
      if (p.alpha <= 0) continue;
      ctx.globalAlpha = s.alpha * p.alpha;
      const top = Math.max(0, 1 - Math.abs(it.off) * 2);
      // The one that's open sits at the top in ruby, small enough to leave the reading alone.
      const warm = s.heat(`star:${it.key}`) * (1 - top), r = mix(p.r, 13 * u, top) * (1 + SWELL * warm);
      if (top < 1) body(p.x, p.y, r, it.bright ? 'fresh' : 'read', cx, cy, warm, s.hand);
      if (top > 0) { glow(p.x, p.y, 40 * u, '224 17 95', 0.7 * top); disc(p.x, p.y, r, `rgb(255 47 112 / ${top})`); }
    }
    ctx.globalAlpha = s.alpha;
  }

  return {
    size(geo) {
      g = geo; dpr = devicePixelRatio || 1;
      canvas.width = g.W * dpr; canvas.height = g.H * dpr;
      hang();
    },
    // f: { home: {scene, cam, alpha, reveal}, inner: {scene, x, y, z, alpha} }
    draw(f) {
      const { W, H } = g;
      const view = (x, y, z) => ctx.setTransform(z * dpr, 0, 0, z * dpr, (W / 2 - x * z) * dpr, (H / 2 - y * z) * dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const { cam } = f.home;
      moveBack(f);
      if (f.home.alpha > 0.01) { view(cam.x, cam.y, cam.z); ctx.globalAlpha = f.home.alpha; drawHome(f.home.scene, f.home.reveal); }
      if (f.inner.alpha > 0.01) {
        const { x, y, z } = f.inner;
        ctx.setTransform(z * dpr, 0, 0, z * dpr, (x - W / 2 * z) * dpr, (y - H / 2 * z) * dpr);
        ctx.globalAlpha = f.inner.alpha;
        drawInner({ ...f.inner.scene, alpha: f.inner.alpha });
      }
      ctx.globalAlpha = 1;
    },
  };
}
