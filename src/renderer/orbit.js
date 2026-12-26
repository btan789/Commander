// Where things sit. One place decides it for the dust, the stars and the type beside them.
// At home everything is measured on the tilted disc of the galaxy: phi is the angle round it, clockwise
// from the top, and rho how far out, as a logarithm, where 0 is the edge of the dark middle.
// u is one design pixel: the layout is drawn at 1280 by 720 and grows with the window.
const mix = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
export const SLOTS = 9;
const TILT = 0.74, LEAN = -0.22; // how the disc of the galaxy is held

export function geometry(W, H) {
  const u = Math.min(H / 720, W / 1180), cx = W / 2, cy = H / 2;
  const page = { cy: H * 0.447, hw: W * 0.3, hh: H * 0.35 };
  return {
    W, H, u, cx, cy,
    home: { R: 238 * u, tilt: TILT, lean: LEAN },
    // Open: one loop of an arm around whatever is being read, or one sweep of it over a page.
    loop: { cy: cy - 12 * u, rx: 334 * u, ry: 268 * u, round: 0.88 },
    page: { ...page, sweep: sweep(W, H, u, page), room: W / 2 - page.hw - 76 * u },
    // The controls: always here, whatever is open.
    pod: { cx, cy: H - 32 * u, w: 250 * u, h: 36 * u },
  };
}

/* ---------- over a page ---------- */

// The arm comes in over the top, runs down past the side and lets go through the corner of the window. This is
// the right half, measured from the middle of the page, as points the same distance apart.
const HALF = 64;
function sweep(W, H, u, { cy, hw, hh }) {
  const a = hw + 40 * u, low = hh * 0.2, b = hh + 34 * u + low, line = [];
  let n = 6; // as round as it can be and still clear the corner
  while (((hw + 11 * u) / a) ** n + ((hh + low + 11 * u) / b) ** n > 1) n += 0.5;
  for (let i = 0; i <= 200; i++) { const t = (i / 200) * (Math.PI / 2); line.push([a * Math.sin(t) ** (2 / n), low - b * Math.cos(t) ** (2 / n)]); }
  for (let i = 1; i <= 200; i++) { const v = i / 200; line.push([a + v ** 2.4 * (W / 2 + 70 * u - a), low + v * (H - cy + 40 * u - low)]); }
  const far = [0];
  line.forEach((p, i) => { if (i) far.push(far[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])); });
  let k = 0;
  return Array.from({ length: HALF + 1 }, (_, i) => {
    const d = (far.at(-1) * i) / HALF;
    while (k < line.length - 2 && far[k + 1] < d) k++;
    const f = (d - far[k]) / (far[k + 1] - far[k]);
    return { x: mix(line[k][0], line[k + 1][0], f), y: mix(line[k][1], line[k + 1][1], f) };
  });
}
// t: 0 is the top, 1 the end on the right and -1 the end on the left.
export function swept({ cx, page }, t) {
  const at = Math.min(1, Math.abs(t)) * HALF, i = Math.min(HALF - 1, Math.floor(at)), [p, q] = [page.sweep[i], page.sweep[i + 1]];
  return { x: cx + (Math.sign(t) || 1) * mix(p.x, q.x, at - i), y: page.cy + mix(p.y, q.y, at - i) };
}
// How far along the side of the page something at that height is.
function level({ page: { sweep: s } }, y) { const i = Math.max(1, s.findIndex((p) => p.y >= y)); return (i - 1 + (y - s[i - 1].y) / (s[i].y - s[i - 1].y)) / HALF; }

/* ---------- the disc ---------- */

// Two arms, half a turn apart. They keep close to the middle for half a turn, then let go and open out.
// x is how far along an arm something is. This is its outer edge, which is hard; the dust trails off inside it.
export const ARM = { from: -0.35, a: 0.13, b: 0.095, c: 0.12, x1: 2.8 };
export const armRho = (x) => ARM.a + ARM.b * x + ARM.c * Math.max(0, x - ARM.x1) ** 2;
export const armTurn = (side) => (side > 0 ? 0 : Math.PI); // the arm down the right starts at the top, the other opposite
export const onArm = (x, side, inside = 0) => ({ phi: ARM.from + x + armTurn(side), rho: armRho(x) - inside });

// From the disc to the window, measured from the middle.
export function project({ home: { R, tilt, lean } }, phi, rho) {
  const r = Math.exp(rho) * R, X = Math.sin(phi) * r, Y = -Math.cos(phi) * r * tilt;
  return { x: X * Math.cos(lean) - Y * Math.sin(lean), y: X * Math.sin(lean) + Y * Math.cos(lean) };
}

// Type starts where the arm is. along: how far along its arm height y is, on the right (1) or the left (-1).
export function along(g, y, side) {
  let a = 0.9, b = 3.5; // the stretch of an arm that runs down one side
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2, { phi, rho } = onArm(m, 1); if (project(g, phi, rho).y < y * side) a = m; else b = m; }
  return a;
}
export function shore(g, y, side) { const { phi, rho } = onArm(along(g, y, side), side); return project(g, phi, rho).x; }

// How far the galaxy has turned. stops: the angle of each area, in order; each full turn passes 7 places,
// the first of which is home itself.
export const TOP = Math.atan(-TILT * Math.tan(LEAN)); // the angle that lands straight above the middle
export function swing(stops, turn) {
  const all = [0, ...stops.map((p) => (((p - TOP) % TAU) + TAU) % TAU), TAU];
  const lap = Math.floor(turn / 7), t = turn - lap * 7, i = Math.min(6, Math.floor(t));
  return -(lap * TAU + mix(all[i], all[i + 1], t - i));
}

/* ---------- inside an area ---------- */

// How far round a side something is, where 4.5 is the very bottom. Nothing comes to rest there, because
// that's where the way home is: with an even number, the left side holds one more than the right.
const OPEN = 1.7;
const side = (off, count) => (off < 0 ? Math.floor(count / 2) : Math.ceil(count / 2) - 1); // how many are on it
const round = (off, count) => {
  const half = side(off, count) + 0.5, o = Math.abs(off);
  // What's open is given more of the arm than its neighbours: a day unrolls as it comes to the top.
  const wide = o < 0.5 ? o * OPEN : 0.5 * OPEN + ((o - 0.5) * (half - 0.5 * OPEN)) / (half - 0.5);
  return Math.min(4.5, (wide / half) * 4.5);
};
export const places = (n) => Math.min(SLOTS, Math.max(n, 3));

// Offset 0 is the top; positive offsets run clockwise. q: 0 is the loop, 1 is beside a page.
export function spot(g, off, n, q) {
  const count = places(n), k = round(off, count), s = Math.sign(off) || 1;
  const { loop, page, cx } = g, a = (k / 4.5) * Math.PI;
  const bend = (v, r) => r * Math.sign(v) * Math.abs(v) ** loop.round;
  const ring = { x: cx + s * bend(Math.sin(a), loop.rx), y: loop.cy - bend(Math.cos(a), loop.ry) };
  // Over a page they are spread down the whole of each side, however many there are.
  const o = Math.abs(off), many = side(off, count), down = (v) => level(g, page.hh * (-0.98 + (1.64 * (v - 0.5)) / many));
  const bank = swept(g, s * (o < 1 ? o * down(1) : down(Math.min(o, many + 0.5))));
  // What goes round the bottom dips out of sight.
  const limit = n > SLOTS ? SLOTS / 2 : 9;
  const fade = Math.min(1, (4.5 - k) * 2.2, Math.max(0, (limit - o) * 2));
  return { x: mix(ring.x, bank.x, q), y: mix(ring.y, bank.y, q), alpha: mix(fade, Math.min(1, Math.max(0, many + 0.5 - o) * 3), q), side: s };
}

// A short list goes all the way round and wraps. A long one has two ends.
export const wraps = (n) => n <= SLOTS && n > 1;
export function offset(i, pos, n) {
  let d = i - pos;
  const half = Math.floor(n / 2) + 0.5;
  if (wraps(n)) d = ((((d + half) % n) + n) % n) - half;
  return d;
}
export const clampTo = (pos, n) => (wraps(n) ? pos : Math.max(0, Math.min(n - 1, pos)));
export const indexAt = (pos, n) => (n ? ((Math.round(pos) % n) + n) % n : -1);
