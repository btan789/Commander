// Everything that can be pointed at is a star, drawn here in front of the dust, with the lanes between them.
import { createGalaxy } from './galaxy.js';
import { ARM, armTurn, project, reach, ringAt, spot } from './orbit.js';

const TAU = Math.PI * 2;
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const RUBY = [224, 17, 95];
const WHITE = [255, 255, 255];
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);

export function createSky(canvas) {
  const ctx = canvas.getContext('2d');
  const dustCanvas = Object.assign(document.createElement('canvas'), { className: 'galaxy' });
  canvas.before(dustCanvas);
  const dust = createGalaxy(dustCanvas);
  let g;

  // A star: a hard bright point, and a little of its light around it. Bigger and whiter means it matters more now.
  function star(x, y, v, a, rgb = WHITE) {
    if (a < 0.02) return;
    const u = g.u, r = (1.2 + 5.2 * Math.max(0, v) ** 1.5) * u, c = rgb.join(' '), lit = (rgb === WHITE ? 0.42 + 0.58 * clamp(v * 1.6) : 1) * a;
    // Each sits on a little black of its own, so it is never lost in white dust; ruby would turn pink over it.
    ctx.fillStyle = `rgb(0 0 0 / ${a * (rgb === RUBY ? 1 : 0.7)})`; ctx.beginPath(); ctx.arc(x, y, r + (rgb === RUBY ? r : 2.6 * u), 0, TAU); ctx.fill();
    const reach = r * (rgb === WHITE ? 3.4 : 4.6), halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, reach);
    halo.addColorStop(0, `rgb(${c} / ${0.34 * lit})`); halo.addColorStop(0.4, `rgb(${c} / ${0.09 * lit})`); halo.addColorStop(1, `rgb(${c} / 0)`);
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, reach, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgb(${c} / ${lit})`; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  // A lane of light runs from one star to another inside the arm, further in the further it goes. Left alone it
  // leaves the first as a thread and fades on its way to the second.
  function lane(place, p, q, warm, a, pulse) {
    const turn = ((q.phi - p.phi + Math.PI * 3) % TAU) - Math.PI, bow = Math.min(0.2, 0.05 + Math.abs(turn) * 0.09), N = 60;
    const at = (t) => place(p.phi + turn * t, Math.max(0.03, mix(p.rho, q.rho, t) - bow * Math.sin(Math.PI * t)));
    ctx.beginPath();
    for (let i = 0; i <= N; i++) { const o = at(i / N); ctx.lineTo(o.x, o.y); }
    const near = at(0), far = at(1), fade = ctx.createLinearGradient(near.x, near.y, far.x, far.y);
    fade.addColorStop(0, `rgb(255 255 255 / ${mix(0.8, 0.95, warm) * a})`); fade.addColorStop(1, `rgb(255 255 255 / ${mix(0.22, 0.95, warm) * a})`);
    ctx.lineWidth = mix(1, 1.8, warm) * g.u; ctx.strokeStyle = fade;
    ctx.stroke();
    // A spark runs from what you point at to what it's joined to.
    if (pulse == null) return;
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 24; i++) { const t = pulse * 1.25 - i * 0.01; if (t > 0 && t < 1) { const o = at(t); ctx.beginPath(); ctx.arc(o.x, o.y, (3.4 - i * 0.12) * g.u, 0, TAU); ctx.fill(); } }
  }

  // f: what the galaxy is doing. See draw() in app.js.
  function draw(f) {
    const { home, p } = f, zoom = 1 + 2.6 * smooth(p), go = smooth(p);
    const wide = f.asking * 0.42 - (1 - f.reveal) * 0.45, turn = f.turn - (1 - f.reveal) * 0.5;
    const place = (phi, rho) => { const o = project(g, phi + turn, rho + wide); return { x: g.cx + (o.x - f.door.x * go) * zoom, y: g.cy + (o.y - f.door.y * go) * zoom }; };

    const areas = new Float32Array(24), knots = new Float32Array(11);
    home.clusters.forEach((c, i) => { areas.set([c.x, c.half, c.glow * (1 + 0.8 * f.heat(`sys:${c.id}`)), ARM.from + armTurn(c.side)], i * 4); });
    if (!f.items.length) knots.fill(0.8); // an area with nothing in it yet is still a place
    const mid = Math.floor(f.pos + 0.5);
    for (const it of f.items) { const k = Math.round(it.off + f.pos) - mid + 5; if (k >= 0 && k < 11) knots[k] = it.glow * (1 + 0.7 * f.heat(`star:${it.key}`)); }
    const ring = { a: clamp((p - 0.35) / 0.65), grow: mix(0.55, 1, go), spin: f.pos / Math.max(1, f.n) };
    dust.draw({ g, moving: f.moving, warming: f.warming, p: go, turn, wide, zoom, door: f.door, pos: f.pos, n: Math.max(1, f.n), q: f.q, knots, stars: f.q ? f.items.map((it) => { const o = spot(g, it.off, f.n, 1); return { x: o.x, y: o.y, glow: o.alpha * it.glow * (1 + 0.7 * f.heat(`star:${it.key}`)) }; }) : [], areas, boxes: f.boxes, bright: f.reveal * mix(1, 0.5, f.asking), ring: f.ring && { ...f.ring, ...ring }, loop: f.items.some((it) => it.spans) && { arcs: spans(f), names: f.ring?.boxes, thread: 0, ...ring } });

    ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    ctx.clearRect(0, 0, g.W, g.H);
    const from = new Map(), leave = clamp(1 - p * 2.2) * f.reveal;
    for (const c of home.clusters) for (const s of c.stars) from.set(s.key, { ...s, area: c.id });
    if (leave > 0.02) {
      ctx.lineCap = 'round';
      const calm = (1 - clamp(Math.abs(f.leaving) * 3)) * mix(1, 0.15, f.asking);
      for (const l of home.links) {
        const a = from.get(l.a), b = from.get(l.b);
        if (!a || !b) continue;
        const warm = clamp(Math.max(f.heat(l.a), f.heat(l.b), f.asking && f.lit.has(l.a) && f.lit.has(l.b) ? 0.7 : 0));
        const hush = mix(1, 0.35, f.heat('lines'));
        // Left alone, only what comes next shows what it's joined to.
        const rest = (l.a === home.next || l.b === home.next) && !a.loose && !b.loose ? calm * hush : 0;
        if (!warm && !rest) continue;
        const back = l.b === f.hot || (l.a !== f.hot && l.b === home.next);
        lane(place, back ? b : a, back ? a : b, warm, leave * mix(rest, 1, warm), l.a === f.hot || l.b === f.hot ? f.pulse : null);
      }
    }
    // What has a length is a trail along the arm, from when it starts to when it ends; a day or more is a thin one.
    if (p) for (const it of f.items) for (const s of it.stars || []) {
      if (s.till == null) continue;
      const hot = f.heat(`star:${s.key}`), a = spot(g, it.off + (s.at + s.till) / 2 - 0.5, f.n, f.q).alpha * clamp((p - 0.3) / 0.7);
      if (a < 0.02) continue;
      ctx.beginPath();
      for (let i = 0, on; i <= 24; i++) {
        const { x, y } = spot(g, it.off + mix(s.at, s.till, i / 24) - 0.5, f.n, f.q), under = f.boxes.some((b) => b.hold > 0.5 && x > b.x - 8 * g.u && x < b.x + b.w + 8 * g.u && y > b.y && y < b.y + b.h);
        if (!under) ctx[on ? 'lineTo' : 'moveTo'](x, y); // it passes behind type
        on = !under;
      }
      ctx.lineCap = 'butt';
      for (const [w, c] of [[s.thin ? 4 : 8, `0 0 0 / ${a * 0.7}`], [(s.thin ? 1.2 : 2.6) + 1.6 * hot, `255 255 255 / ${a * Math.min(1, (s.thin ? 0.25 : 0.42) + 0.55 * s.v + 0.4 * hot)}`]]) { ctx.lineWidth = w * g.u; ctx.strokeStyle = `rgb(${c})`; ctx.stroke(); }
    }
    // A ruby thread from now to what's next: inside a day, as long as the time there is left.
    const now = from.get('now'), next = now && from.get(now.to);
    const day = p ? f.items.find((it) => it.stars?.some((s) => s.now)) : null, at = (key) => day?.stars.find((s) => s.key === key)?.at;
    const a0 = at('now'), a1 = day && at(day.stars.find((s) => s.now).to), there = a0 != null && a1 != null;
    const faint = there ? spot(g, day.off, f.n, f.q).alpha * (next ? 1 : clamp((p - 0.3) / 0.7)) : leave;
    if ((next || there) && faint > 0.02) {
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const h = next && place(mix(now.phi, next.phi, i / 16), mix(now.rho, next.rho, i / 16)), o = there ? spot(g, day.off + mix(a0, a1, i / 16) - 0.5, f.n, f.q) : h;
        ctx.lineTo(h ? mix(h.x, o.x, there ? go : 0) : o.x, h ? mix(h.y, o.y, there ? go : 0) : o.y);
      }
      ctx.lineCap = 'butt';
      for (const [w, c] of [[8, '0 0 0'], [2.6, RUBY.join(' ')]]) { ctx.lineWidth = w * g.u; ctx.strokeStyle = `rgb(${c} / ${faint})`; ctx.stroke(); }
    }
    // Stars the open area also shows travel to their new places; the rest fly past.
    const seen = new Set(), come = clamp((p - 0.3) / 0.7);
    if (p) for (const it of f.items) {
      for (const s of it.stars || [{ key: it.key, at: 0.5, v: it.v ?? (it.bright ? 0.72 : 0.22) }]) {
        if (s.carried) continue;
        const o = spot(g, it.off + (s.at - 0.5), f.n, f.q), was = from.get(s.key), hot = f.heat(`star:${s.key}`);
        let { x, y } = o, a = o.alpha * come;
        if (was) { const h = place(was.phi, was.rho); x = mix(h.x, x, go); y = mix(h.y, y, go); a = o.alpha; seen.add(s.key); }
        // The one that's open stands at the top, brighter than the rest.
        const open = it.stars ? 0 : clamp(1 - Math.abs(it.off) * 2) * go;
        star(x, y, Math.max(mix(s.v, 1, open), 0) + 0.35 * hot, a * mix(1, 0.55, it.stars && !s.now && !s.whole ? clamp(Math.abs(it.off)) : 0), s.now ? RUBY : WHITE);
      }
    }
    if (leave > 0.02) for (const [key, s] of from) {
      if (seen.has(key)) continue;
      const o = place(s.phi, s.rho), hot = Math.max(f.heat(key), 0.45 * f.heat(`sys:${s.area}`)), found = f.lit.has(key);
      const a = f.asking ? mix(1, found || s.now ? 1 : 0.25, f.asking) : 1;
      star(o.x, o.y, s.v + 0.4 * hot + (found ? 0.12 : 0), a * leave, s.now ? RUBY : WHITE);
    }
  }

  // Things on the loop that have a length. spans: [[how long, how bright]], each over the one before it.
  function spans(f) {
    return f.items.flatMap((it) => (it.spans || []).filter(([long]) => long > 0).map(([long, light]) => {
      const [from, to] = reach(it.off, f.n, long);
      return { from, to, light: light * (1 + 0.6 * f.heat(`star:${it.key}`)) * spot(g, it.off, f.n, 0).alpha };
    }));
  }

  // The stars on the ring inside the loop.
  function ringStars({ ring, p }) {
    const come = clamp((p - 0.35) / 0.65), grow = mix(0.55, 1, smooth(p)) * g.u;
    for (const s of ring.stars) { const o = ringAt(s.t); star(g.cx + o.x * grow, g.loop.cy + o.y * grow, s.v, s.a * come); }
  }

  return {
    draw(f) { draw(f); if (f.ring) ringStars(f); },
    size(geo, dpr) { g = geo; canvas.width = g.W * dpr; canvas.height = g.H * dpr; dust.size(g, dpr); },
  };
}
