// The spiral galaxy behind everything. It is worked out pixel by pixel once, in short pieces so the
// app never waits for it, and after that it is only ever moved.
const TAU = Math.PI * 2;
function rand(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const breathe = () => new Promise((done) => setTimeout(done));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------- noise ---------- */

const N = 256, M = N - 1;
const grid = new Float32Array(N * N);
{ const r = rand(90210); for (let i = 0; i < grid.length; i++) grid[i] = r(); }

function noise(x, y) {
  const xf = Math.floor(x), yf = Math.floor(y);
  let u = x - xf, v = y - yf;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const x0 = xf & M, x1 = (xf + 1) & M, y0 = (yf & M) * N, y1 = ((yf + 1) & M) * N;
  const a = grid[y0 + x0], b = grid[y1 + x0];
  const p = a + (grid[y0 + x1] - a) * u, q = b + (grid[y1 + x1] - b) * u;
  return p + (q - p) * v;
}
function fbm(x, y, oct) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); t += a; a *= 0.52; const nx = x * 1.62 - y * 1.21 + 17.3; y = x * 1.21 + y * 1.62 + 9.1; x = nx; }
  return s / t;
}
// Ridges: bright creases where the noise crosses its middle. They read as threads of dust.
function ridge(x, y, oct) {
  let s = 0, a = 0.5, t = 0;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(2 * noise(x, y) - 1); s += a * n * n; t += a; a *= 0.55; const nx = x * 1.62 - y * 1.21 + 5.7; y = x * 1.21 + y * 1.62 + 31.4; x = nx; }
  return s / t;
}

/* ---------- the galaxy ---------- */

// Measured in screen heights, centred on the core, so it is drawn once and fits any window.
const WIDE = 2.1, TALL = 1.12, TEX = 1240;
const TILT = 0.56, LEAN = -0.3, WIND = 3.1;
let galaxy;
export const loadGalaxy = () => (galaxy ||= drawGalaxy());

async function drawGalaxy() {
  const w = TEX, h = Math.round((TEX * TALL) / WIDE);
  const pic = canvasOf(w, h), c = pic.getContext('2d');
  const img = c.createImageData(w, h), px = img.data, light = new Float32Array(w * h);
  const cl = Math.cos(LEAN), sl = Math.sin(LEAN), r0 = rand(7);
  let t0 = performance.now();
  for (let j = 0; j < h; j++) {
    if (performance.now() - t0 > 7) { await breathe(); t0 = performance.now(); }
    const Y = (j / h - 0.5) * TALL;
    for (let i = 0; i < w; i++) {
      const X = (i / w - 0.5) * WIDE;
      const x = X * cl + Y * sl, flat = -X * sl + Y * cl, y = flat / TILT;
      const r = Math.hypot(x, y) + 1e-4;
      const o = (j * w + i) * 4;
      px[o + 3] = 255;
      if (r > 1.42) continue;
      // Unwind the disc: noise sampled in these coordinates is dragged out along the arms.
      const soft = fbm(x * 2.6 + 40, y * 2.6 + 12, 3) - 0.5;
      const edge = 1 - smooth(0.55, 1.25, r + soft * 0.4);
      if (!edge) { px[o] = px[o + 1] = px[o + 2] = r0() * 1.6 - 0.8; continue; }
      const ph = Math.atan2(y, x) - WIND * Math.log(r) + soft * 1.1;
      const u = r * Math.cos(ph), v = r * Math.sin(ph);
      const arm = Math.exp((Math.cos(2 * ph) - 1) * 1.5);
      const spur = Math.exp((Math.cos(4 * ph + 1.1) - 1) * 2.2);
      // Threads pulled along the arms, broken up by clumps that aren't.
      const pulled = fbm(u * 9 + 3, v * 9 + 60, 3);
      const clump = fbm(x * 15 + pulled * 2.2 + 8, y * 15 + 44, 5);
      const cloud = smooth(0.24, 0.8, pulled * 0.45 + clump * 0.55);
      const dense = smooth(0.45, 0.65, clump), knots = dense && dense * smooth(0.62, 0.86, fbm(x * 46 + 90, y * 46 + 21, 2));
      const thread = ridge(u * 5 + clump * 0.5 + 70, v * 5 + clump * 0.5 + 33, 4);
      const lane = Math.exp((Math.cos(2 * (ph - 0.5 - (clump - 0.5) * 0.35)) - 1) * 5);
      // The near side of a tilted disc hangs its dust in front of the core.
      const near = 1 + 0.5 * clamp(flat * 3, -1, 1);
      const inDisc = smooth(0.08, 0.3, r);
      const tau = near * inDisc * (lane * (0.25 + 2.3 * clump * smooth(0.3, 0.6, clump)) + 1.7 * smooth(0.36, 0.86, thread) * (0.35 + 0.65 * arm + 0.3 * spur) * (1 - 0.75 * smooth(0.45, 0.95, r)));
      const disc = Math.exp(-r / 0.33) * edge;
      const core = 1.7 * Math.exp(-Math.hypot(x, flat * 1.3) / 0.115);
      const stars = disc * (0.16 + spur * 0.34 * cloud + arm * (0.26 + 1.5 * cloud + 2.4 * knots));
      const L = core * Math.exp(-tau * 0.6) + stars * 1.55 * Math.exp(-tau);
      light[j * w + i] = L;
      // The mottle is all the stars too faint to see one by one.
      const val = 255 * Math.pow(1 - Math.exp(-L * 1.55), 1.12) * (0.93 + 0.14 * r0()) + r0() * 1.6 - 0.8;
      px[o] = px[o + 1] = px[o + 2] = val;
    }
  }
  c.putImageData(img, 0, 0);
  const at = (X, Y) => { const i = Math.round((X / WIDE + 0.5) * w), j = Math.round((Y / TALL + 0.5) * h); return i < 0 || j < 0 || i >= w || j >= h ? 0 : light[j * w + i]; };
  return { pic, at };
}

// bleed: how much is drawn past each edge, for when the view leans over.
export function drawBackdrop({ pic, at }, g, dpr, bleed) {
  const { W, H } = g, { cx, cy } = g.home;
  const out = canvasOf((W + bleed * 2) * dpr, (H + bleed * 2) * dpr), d = out.getContext('2d');
  d.scale(dpr, dpr);
  d.translate(bleed, bleed);
  d.fillStyle = '#000'; d.fillRect(-bleed, -bleed, W + bleed * 2, H + bleed * 2);
  d.imageSmoothingQuality = 'high';
  d.drawImage(pic, cx - (WIDE / 2) * H, cy - (TALL / 2) * H, WIDE * H, TALL * H);
  const r = rand(4021);
  const speck = (x, y, s, v, a) => { d.fillStyle = `rgb(${v} ${v} ${v} / ${a})`; d.beginPath(); d.arc(x, y, s, 0, TAU); d.fill(); };
  // Stars resolved in the arms: more where the galaxy is bright.
  for (let i = 0, n = 0; i < 200000 && n < 15000; i++) {
    const X = (r() - 0.5) * 2, Y = (r() - 0.5) * TALL, L = at(X, Y);
    if (r() > L * 2) continue;
    n++;
    const s = 0.7 + r() ** 8 * 1.5;
    d.fillStyle = `rgb(255 255 255 / ${(0.08 + r() ** 2.2 * 0.8).toFixed(2)})`;
    if (s > 1.3) speck(cx + X * H, cy + Y * H, s / 2, 255, 0.85); else d.fillRect(cx + X * H, cy + Y * H, s, s);
  }
  // The field in front of and behind it.
  for (let i = 0; i < 900 * (W / H) / 1.6; i++) speck(r() * W, r() * H, 0.3 + r() ** 9 * 1.2, 255, 0.1 + r() ** 3 * 0.65);
  return out;
}
