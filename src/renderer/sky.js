// Everything on the canvas: the galaxy, the 24-hour ring, stars, and the lines between them.
const TAU = Math.PI * 2;
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Noon at the top, midnight at the bottom, so the sun climbs on the left and sets on the right.
export const dayAngle = (min) => (min / 1440) * TAU + Math.PI / 2;

const minuteOf = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };

export function createSky(canvas, chart) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, geo = null, dust = null;
  let scene = { stars: [], events: [], links: [], weather: null };
  let hot = null; // key under the pointer or focus
  let quiet = 0; // 1 while searching or a view is open
  const cam = { x: 0, y: 0, z: 1 };
  let reveal = still.matches ? 1 : 0;
  let anim = null;

  function rand(seed) {
    return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  }

  function drawDust() {
    dust = document.createElement('canvas');
    dust.width = W * dpr; dust.height = H * dpr;
    const d = dust.getContext('2d');
    d.scale(dpr, dpr);
    const { cx, cy, R2 } = geo;
    const ground = d.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.62);
    ground.addColorStop(0, '#101010');
    ground.addColorStop(0.42, '#070707');
    ground.addColorStop(1, '#000');
    d.fillStyle = ground;
    d.fillRect(0, 0, W, H);
    const r = rand(20813);
    const tilt = 0.62;
    const colours = ['255 255 255', '235 235 235', '205 205 205', '170 170 170', '140 140 140'];
    // Soft light along the arms, then the stars themselves.
    for (let i = 0; i < 70; i++) {
      const t = (i >> 1) / 35, rad = R2 * (0.75 + t * 2.1);
      const a = (i % 2) * Math.PI + Math.log(rad / R2 + 0.6) * 2.7;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad * tilt, s = R2 * (0.34 + t * 0.3);
      const px = cx + x * 0.96 - y * 0.28, py = cy + x * 0.28 + y * 0.96;
      const g = d.createRadialGradient(px, py, 0, px, py, s);
      g.addColorStop(0, `rgb(255 255 255 / ${0.03 * (1 - t * 0.6)})`);
      g.addColorStop(1, 'rgb(255 255 255 / 0)');
      d.fillStyle = g;
      d.fillRect(px - s, py - s, s * 2, s * 2);
    }
    // Two spiral arms, seen at an angle, wound around the ring.
    for (let i = 0; i < 9500; i++) {
      const arm = i % 2;
      const t = r() ** 0.8;
      const rad = R2 * (0.55 + t * 2.6);
      const spread = (r() + r() + r() - 1.5) * (0.3 + t * 0.22);
      const a = arm * Math.PI + Math.log(rad / R2 + 0.6) * 2.7 + spread;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad * tilt;
      const px = cx + x * 0.96 - y * 0.28, py = cy + x * 0.28 + y * 0.96;
      d.fillStyle = `rgb(${colours[Math.min(4, Math.floor(r() * 3 + (1 - t) * 2))]} / ${0.08 + r() ** 2.4 * 0.62 * (1.15 - t * 0.6)})`;
      const s = 0.4 + r() ** 5 * 1.3;
      d.beginPath(); d.arc(px, py, s, 0, TAU); d.fill();
    }
    for (let i = 0; i < 420; i++) {
      d.fillStyle = `rgb(${colours[Math.floor(r() * 5)]} / ${0.08 + r() ** 3 * 0.5})`;
      d.beginPath(); d.arc(r() * W, r() * H, 0.35 + r() ** 6 * 1.1, 0, TAU); d.fill();
    }
  }

  function ring() {
    const { cx, cy, R } = geo;
    const w = scene.weather;
    const rise = w ? w.sunrise : 360, set = w ? w.sunset : 1080;
    ctx.lineCap = 'butt';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#4a4a4a';
    ctx.beginPath(); ctx.arc(cx, cy, R, dayAngle(rise), dayAngle(set)); ctx.stroke();
    ctx.strokeStyle = '#202020';
    ctx.beginPath(); ctx.arc(cx, cy, R, dayAngle(set), dayAngle(rise + 1440)); ctx.stroke();

    // Chance of rain, as rays outside the ring.
    if (w) for (const x of w.hours) {
      if (x.rain < 20) continue;
      const len = 4 + (x.rain / 100) * 16;
      ctx.strokeStyle = `rgb(200 200 200 / ${0.25 + (x.rain / 100) * 0.6})`;
      ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const a = dayAngle(x.hour * 60 + 10 + k * 20);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (R + 11), cy + Math.sin(a) * (R + 11));
        ctx.lineTo(cx + Math.cos(a) * (R + 11 + len), cy + Math.sin(a) * (R + 11 + len));
        ctx.stroke();
      }
    }

    const now = Date.now();
    ctx.lineCap = 'round';
    for (const e of scene.events) {
      const a0 = dayAngle(minuteOf(e.start)) + 0.022;
      const a1 = Math.max(a0 + 0.01, dayAngle(minuteOf(e.start) + (e.end - e.start) / 60000) - 0.022);
      const on = hot === e.key;
      ctx.lineWidth = on ? 14 : 10;
      ctx.strokeStyle = e.end < now ? '#8a8a8a' : on ? '#ffffff' : '#e8e8e8';
      ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
    }

    ctx.fillStyle = '#949494';
    ctx.font = '13px "Mona Sans"';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const hr of [0, 6, 12, 18]) {
      const a = dayAngle(hr * 60);
      const label = hr === 0 ? 'Midnight' : hr === 12 ? 'Noon' : new Date(2000, 0, 1, hr).toLocaleTimeString([], { hour: 'numeric' });
      const off = hr % 12 ? 30 : 22;
      ctx.fillText(label, cx + Math.cos(a) * (R - off), cy + Math.sin(a) * (R - off));
    }

    // The sun: where you are in the day.
    const a = dayAngle(minuteOf(now));
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    glow(x, y, 34, '224 17 95', 0.95);
    ctx.fillStyle = '#ff2f70';
    ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
  }

  function glow(x, y, r, rgb, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgb(${rgb} / ${a})`);
    g.addColorStop(0.35, `rgb(${rgb} / ${a * 0.25})`);
    g.addColorStop(1, `rgb(${rgb} / 0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  // Lines curl around the ring like spiral arms, so they never cross the search in the middle.
  function link(p, q, amount) {
    const { cx, cy, R, R2 } = geo;
    const polar = (o) => [Math.atan2(o.y - cy, o.x - cx), Math.hypot(o.x - cx, o.y - cy)];
    const [a0, r0] = polar(p), [a1, r1] = polar(q);
    let da = ((a1 - a0 + Math.PI * 3) % TAU) - Math.PI;
    const both = Math.min(r0, r1) > R * 1.1;
    ctx.beginPath();
    const n = 48;
    for (let i = 0; i <= n * amount; i++) {
      const t = i / n;
      const ease = t * t * (3 - 2 * t);
      let r = r0 + (r1 - r0) * t;
      if (both) r -= Math.sin(t * Math.PI) * (Math.min(r0, r1) - R * 1.17) * Math.min(1, Math.abs(da));
      else r = r0 + (r1 - r0) * Math.min(1, t * 1.02) ** 0.8;
      const a = a0 + da * ease;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }

  function draw() {
    if (!geo) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const { cx, cy, R2 } = geo;
    // The far galaxy moves less than the stars in front of it.
    const far = 1 + (cam.z - 1) * 0.35;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(far, 0, 0, far, (W / 2 - (W / 2 + cam.x * 0.35) * far) * dpr, (H / 2 - (H / 2 + cam.y * 0.35) * far) * dpr);
    ctx.drawImage(dust, 0, 0);

    const z = cam.z * dpr;
    ctx.setTransform(z, 0, 0, z, (W / 2) * dpr - (W / 2 + cam.x) * z, (H / 2) * dpr - (H / 2 + cam.y) * z);
    const k = 1 - quiet;
    ctx.globalAlpha = 0.25 + 0.75 * k;

    ctx.strokeStyle = 'rgb(255 255 255 / .2)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R2, 0, TAU); ctx.stroke();

    const at = new Map([...scene.stars, ...scene.events].map((s) => [s.key, s]));
    const near = new Set();
    for (const l of scene.links) if (l.a === hot || l.b === hot) near.add(l.a).add(l.b);
    for (const l of scene.links) {
      const p = at.get(l.a), q = at.get(l.b);
      if (!p || !q) continue;
      const on = l.a === hot || l.b === hot;
      ctx.lineCap = 'round';
      ctx.lineWidth = on ? 2 : 1.25;
      ctx.strokeStyle = on ? 'rgb(255 255 255 / .95)' : `rgb(255 255 255 / ${hot ? 0.1 : 0.36})`;
      link(p, q, reveal);
    }

    ring();

    for (const s of scene.stars) {
      const rgb = s.color.slice(4, -1);
      const on = s.key === hot || near.has(s.key);
      glow(s.x, s.y, s.r * (on ? 6.5 : s.bright ? 5 : 3.2), rgb, s.bright || on ? 0.85 : 0.4);
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;

    chart.style.transform = `translate(${W / 2}px, ${H / 2}px) scale(${cam.z}) translate(${-W / 2 - cam.x}px, ${-H / 2 - cam.y}px)`;
  }

  // One animation at a time; the screen is otherwise still, which keeps the battery cost near zero.
  function animate(ms, step) {
    if (anim) cancelAnimationFrame(anim.id);
    if (still.matches || document.hidden) { step(1); draw(); anim = null; return; }
    const t0 = performance.now();
    const me = (anim = {});
    const frame = (t) => {
      if (anim !== me) return;
      const p = Math.min(1, Math.max(0, (t - t0) / ms));
      step(1 - (1 - p) ** 3);
      draw();
      if (p < 1) me.id = requestAnimationFrame(frame);
      else anim = null;
    };
    me.id = requestAnimationFrame(frame);
  }

  const measure = () => {
    W = innerWidth; H = innerHeight; dpr = devicePixelRatio || 1;
    canvas.width = W * dpr; canvas.height = H * dpr;
    const R = Math.min(H * 0.262, W * 0.168);
    geo = { W, H, cx: W / 2, cy: H * 0.475, R, R2: R * 1.56 };
    drawDust();
    return geo;
  };

  return {
    measure,
    draw,
    get geo() { return geo; },
    set(next) { scene = next; if (!anim) draw(); },
    highlight(key) { if (hot !== key) { hot = key; if (!anim) draw(); } },
    quiet(v) { quiet = v; if (!anim) draw(); },
    open() { animate(1100, (e) => { reveal = e; }); },
    fly(to) {
      reveal = 1;
      const from = { ...cam };
      const q0 = quiet;
      const goal = to ? { x: to.x - W / 2, y: to.y - H / 2, z: 2.6 } : { x: 0, y: 0, z: 1 };
      animate(520, (e) => {
        for (const k of ['x', 'y', 'z']) cam[k] = from[k] + (goal[k] - from[k]) * e;
        quiet = q0 + ((to ? 0.6 : 0) - q0) * e;
      });
    },
  };
}
