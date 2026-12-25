// Everything on the canvas: the galaxy, the 24-hour ring, the systems around it, and the ring you open.
import { spot } from './orbit.js';

const TAU = Math.PI * 2;
export const still = matchMedia('(prefers-reduced-motion: reduce)');
const RUBY = '#ff2f70';
const grey = (v, a = 1) => `rgb(${v} ${v} ${v} / ${a})`;
const mix = (a, b, t) => a + (b - a) * t;

// Noon at the top, midnight at the bottom, so the sun climbs on the left and sets on the right.
export const dayAngle = (min) => (min / 1440) * TAU + Math.PI / 2;
export const minuteOf = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };

export function createSky(canvas) {
  const ctx = canvas.getContext('2d');
  let g, dust, dpr;

  function rand(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

  function drawDust() {
    const { W, H } = g;
    dust = document.createElement('canvas');
    dust.width = W * dpr; dust.height = H * dpr;
    const d = dust.getContext('2d');
    d.scale(dpr, dpr);
    const { cx, cy } = g.home;
    const S = H * 0.4;
    const r = rand(20813);
    const arm = (rad, k) => k * Math.PI + Math.log(rad / S + 0.6) * 2.7;
    const at = (a, rad) => { const x = Math.cos(a) * rad, y = Math.sin(a) * rad * 0.62; return [cx + x * 0.96 - y * 0.28, cy + x * 0.28 + y * 0.96]; };
    for (let i = 0; i < 70; i++) {
      const t = (i >> 1) / 35, rad = S * (0.75 + t * 2.1), s = S * (0.34 + t * 0.3);
      const [x, y] = at(arm(rad, i % 2), rad);
      const f = d.createRadialGradient(x, y, 0, x, y, s);
      f.addColorStop(0, grey(255, 0.028 * (1 - t * 0.6)));
      f.addColorStop(1, grey(255, 0));
      d.fillStyle = f;
      d.fillRect(x - s, y - s, s * 2, s * 2);
    }
    for (let i = 0; i < 9500; i++) {
      const t = r() ** 0.8, rad = S * (0.55 + t * 2.6);
      const [x, y] = at(arm(rad, i % 2) + (r() + r() + r() - 1.5) * (0.3 + t * 0.22), rad);
      d.fillStyle = grey(140 + Math.floor(r() * 115), 0.06 + r() ** 2.4 * 0.5 * (1.15 - t * 0.6));
      d.beginPath(); d.arc(x, y, 0.4 + r() ** 5 * 1.3, 0, TAU); d.fill();
    }
    for (let i = 0; i < 420; i++) {
      d.fillStyle = grey(255, 0.08 + r() ** 3 * 0.5);
      d.beginPath(); d.arc(r() * W, r() * H, 0.35 + r() ** 6 * 1.1, 0, TAU); d.fill();
    }
  }

  function glow(x, y, r, rgb, a) {
    const f = ctx.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, `rgb(${rgb} / ${a})`);
    f.addColorStop(0.35, `rgb(${rgb} / ${a * 0.25})`);
    f.addColorStop(1, `rgb(${rgb} / 0)`);
    ctx.fillStyle = f;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  function dot(x, y, r, v, bright) {
    glow(x, y, r * (bright ? 4.6 : 3), `${v} ${v} ${v}`, bright ? 0.75 : 0.32);
    ctx.fillStyle = grey(v);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  function arc(cx, cy, R, a0, a1, w, style, cap = 'butt') {
    ctx.lineCap = cap; ctx.lineWidth = w; ctx.strokeStyle = style;
    ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
  }

  function dayRing(s) {
    const { cx, cy, R } = g.home;
    const w = s.weather;
    const rise = w ? w.sunrise : 360, set = w ? w.sunset : 1080;
    arc(cx, cy, R, dayAngle(rise), dayAngle(set), 10, '#474747');
    arc(cx, cy, R, dayAngle(set), dayAngle(rise + 1440), 10, '#1e1e1e');
    if (w) for (const x of w.hours) {
      if (x.rain < 20) continue;
      const len = 3 + (x.rain / 100) * 13;
      ctx.strokeStyle = grey(200, 0.25 + (x.rain / 100) * 0.55); ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const a = dayAngle(x.hour * 60 + 10 + k * 20), c = Math.cos(a), n = Math.sin(a);
        ctx.beginPath(); ctx.moveTo(cx + c * (R + 10), cy + n * (R + 10)); ctx.lineTo(cx + c * (R + 10 + len), cy + n * (R + 10 + len)); ctx.stroke();
      }
    }
    const now = Date.now();
    for (const e of s.events) {
      const a0 = dayAngle(minuteOf(e.start)) + 0.022;
      const a1 = Math.max(a0 + 0.01, dayAngle(minuteOf(e.start) + (e.end - e.start) / 60000) - 0.022);
      arc(cx, cy, R, a0, a1, e.key === s.hot ? 13 : 8, e.end < now ? '#868686' : '#fff', 'round');
    }
    const a = dayAngle(minuteOf(now)), x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    glow(x, y, 32, '224 17 95', 0.95);
    ctx.fillStyle = RUBY;
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fill();
  }

  // Lines curl around the ring like spiral arms, so they never cross the middle.
  function link(p, q, amount) {
    const { cx, cy, rx, ry, R } = g.home;
    const polar = (o) => [Math.atan2((o.y - cy) / ry, (o.x - cx) / rx), Math.hypot((o.x - cx) / rx, (o.y - cy) / ry)];
    const [a0, r0] = polar(p), [a1, r1] = polar(q);
    const da = ((a1 - a0 + Math.PI * 3) % TAU) - Math.PI;
    const both = Math.min(r0, r1) > (R / ry) * 1.12;
    ctx.beginPath();
    for (let i = 0; i <= 48 * amount; i++) {
      const t = i / 48;
      let r = both ? mix(r0, r1, t) - Math.sin(t * Math.PI) * (Math.min(r0, r1) - (R / ry) * 1.18) * Math.min(1, Math.abs(da)) : mix(r0, r1, t);
      const a = a0 + da * t * t * (3 - 2 * t);
      const x = Math.cos(a) * r * rx, y = Math.sin(a) * r * ry;
      const d = Math.hypot(x, y), k = both && d < R * 1.1 ? (R * 1.1) / d : 1;
      i ? ctx.lineTo(cx + x * k, cy + y * k) : ctx.moveTo(cx + x * k, cy + y * k);
    }
    ctx.stroke();
  }

  function drawHome(s, reveal) {
    const { cx, cy, rx, ry, moon } = g.home;
    ctx.strokeStyle = grey(255, 0.17); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); ctx.stroke();
    const at = new Map(s.events.map((e) => [e.key, e]));
    for (const c of s.systems) for (const m of c.moons) at.set(m.key, { x: c.x + m.dx, y: c.y + m.dy });
    const near = new Set();
    for (const l of s.links) if (l.a === s.hot || l.b === s.hot) near.add(l.a).add(l.b);
    for (const l of s.links) {
      const p = at.get(l.a), q = at.get(l.b);
      if (!p || !q) continue;
      const on = l.a === s.hot || l.b === s.hot;
      ctx.lineCap = 'round'; ctx.lineWidth = on ? 2 : 1.1;
      ctx.strokeStyle = grey(255, on ? 0.95 : near.size ? 0.08 : 0.3);
      link(p, q, reveal);
    }
    dayRing(s);
    for (const c of s.systems) {
      // The orbit runs behind each system, not through it.
      ctx.fillStyle = 'rgb(0 0 0 / .72)';
      ctx.beginPath(); ctx.arc(c.x, c.y, moon + 3, 0, TAU); ctx.fill();
      ctx.strokeStyle = grey(255, c.hot ? 0.5 : 0.2); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(c.x, c.y, moon, 0, TAU); ctx.stroke();
      dot(c.x, c.y, c.hot ? 13 : 11, 255, true);
      for (const m of c.moons) if (!m.icon) dot(c.x + m.dx, c.y + m.dy, m.r, near.has(m.key) || m.key === s.hot ? 255 : m.v, m.bright || near.has(m.key));
    }
  }

  function drawInner(s) {
    const q = s.q;
    const A = g.ring, B = g.page;
    const cx = g.cx, cy = mix(A.cy, B.cy, q), hw = mix(A.hw, B.hw, q), hh = mix(A.hh, B.hh, q);
    // The orbit itself.
    ctx.strokeStyle = grey(255, 0.17 * (1 - q)); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(A.cx, A.cy, A.rx, A.ry, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgb(0 0 0 / .78)';
    ctx.strokeStyle = '#5a5a5a'; ctx.lineWidth = mix(8, 1.5, q);
    ctx.beginPath(); ctx.roundRect(cx - hw, cy - hh, hw * 2, hh * 2, mix(Math.min(hw, hh), 20, q)); ctx.fill(); ctx.stroke();
    for (const it of s.items) {
      const p = spot(g, it.off, s.n, q);
      if (p.alpha <= 0) continue;
      ctx.globalAlpha = s.alpha * p.alpha;
      const top = Math.max(0, 1 - Math.abs(it.off) * 2);
      dot(p.x, p.y, it.r + top * 2, it.v, it.bright);
      if (top > 0) { glow(p.x, p.y, 34, '224 17 95', 0.9 * top); ctx.fillStyle = `rgb(255 47 112 / ${top})`; ctx.beginPath(); ctx.arc(p.x, p.y, it.r + 2, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = s.alpha;
  }

  return {
    size(geo) {
      g = geo; dpr = devicePixelRatio || 1;
      canvas.width = g.W * dpr; canvas.height = g.H * dpr;
      drawDust();
    },
    // f: { home: {scene, cam, alpha, reveal}, inner: {scene, x, y, z, alpha} }
    draw(f) {
      const { W, H } = g;
      const view = (x, y, z) => ctx.setTransform(z * dpr, 0, 0, z * dpr, (W / 2 - x * z) * dpr, (H / 2 - y * z) * dpr);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const { cam } = f.home;
      // The far galaxy moves less than what's in front of it.
      view(W / 2 + (cam.x - W / 2) * 0.3, H / 2 + (cam.y - H / 2) * 0.3, 1 + (cam.z - 1) * 0.12);
      ctx.globalAlpha = f.inner.alpha ? mix(1, 0.55, f.inner.alpha) : 1;
      ctx.drawImage(dust, 0, 0, W, H);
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
