// Where things sit. One place decides it for the dust, the stars and the type beside them.
// At home everything is measured on the tilted disc of the galaxy: phi is the angle round it, clockwise
// from the top, and rho how far out, as a logarithm, where 0 is the edge of the dark middle.
// u is one design pixel: the layout is drawn at 1280 by 720 and grows with the window.
const mix = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
export const SLOTS = 9;

export function geometry(W, H) {
  const u = Math.min(H / 720, W / 1180), cx = W / 2, cy = H / 2;
  return {
    W, H, u, cx, cy,
    home: { R: 256 * u, tilt: 0.655, lean: -0.2 },
    // Open: one loop of an arm around whatever is being read, or two banks beside a page.
    loop: { cy: cy - 12 * u, rx: 334 * u, ry: 268 * u, round: 0.88 },
    page: { cy: H * 0.452, hw: W * 0.31, hh: H * 0.36, step: H * 0.205 },
    // The controls: always here, whatever is open.
    pod: { cx, cy: H - 32 * u, w: 250 * u, h: 36 * u },
  };
}

/* ---------- the disc ---------- */

// Two arms, half a turn apart. They hug the middle for half a turn, then let go and open out.
export const ARM = { from: -0.35, a: 0.03, b: 0.125, c: 0.12, x1: 2.9 };
export const armRho = (x) => ARM.a + ARM.b * x + ARM.c * Math.max(0, x - ARM.x1) ** 2;

// From the disc to the window, measured from the middle, and back.
export function project({ home: { R, tilt, lean } }, phi, rho) {
  const r = Math.exp(rho) * R, X = Math.sin(phi) * r, Y = -Math.cos(phi) * r * tilt;
  return { x: X * Math.cos(lean) - Y * Math.sin(lean), y: X * Math.sin(lean) + Y * Math.cos(lean) };
}
export function unproject({ home: { R, tilt, lean } }, x, y) {
  const X = x * Math.cos(lean) + y * Math.sin(lean), Y = (y * Math.cos(lean) - x * Math.sin(lean)) / tilt;
  return { phi: Math.atan2(X, -Y), rho: Math.log(Math.hypot(X, Y) / R) };
}

// Type starts where the arm is: how far out that is at height y, on the right (1) or the left (-1).
// The left side is the right one turned half way round, as the arms are.
export function shore(g, y, side) {
  let a = 1.1, b = 3.3; // the stretch of an arm that runs down one side
  const at = (x) => project(g, ARM.from + x, armRho(x));
  const v = y * side;
  if (v <= at(a).y) return at(a).x * side;
  if (v >= at(b).y) return at(b).x * side;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (at(m).y < v) a = m; else b = m; }
  return at(a).x * side;
}

// How far the galaxy has turned. stops: the angle of each area, in order; each full turn passes 7 places,
// the first of which is home itself.
export const TOP = 0.129; // the angle that lands straight above the middle
export function swing(stops, turn) {
  const all = [0, ...stops.map((p) => (((p - TOP) % TAU) + TAU) % TAU), TAU];
  const lap = Math.floor(turn / 7), t = turn - lap * 7, i = Math.min(6, Math.floor(t));
  return -(lap * TAU + mix(all[i], all[i + 1], t - i));
}

/* ---------- inside an area ---------- */

// How far round a side something is, where 4.5 is the very bottom. Nothing comes to rest there, because
// that's where the way home is: with an even number, the left side holds one more than the right.
const round = (off, count) => {
  const side = off < 0 ? Math.floor(count / 2) : Math.ceil(count / 2) - 1;
  return Math.min(4.5, (Math.abs(off) / (side + 0.5)) * 4.5);
};
export const places = (n) => Math.min(SLOTS, Math.max(n, 3));

// Offset 0 is the top; positive offsets run clockwise. q: 0 is the loop, 1 is beside a page.
export function spot(g, off, n, q) {
  const count = places(n), k = round(off, count), s = Math.sign(off) || 1;
  const { loop, page, cx } = g, a = (k / 4.5) * Math.PI;
  const bend = (v, r) => r * Math.sign(v) * Math.abs(v) ** loop.round;
  const ring = { x: cx + s * bend(Math.sin(a), loop.rx), y: loop.cy - bend(Math.cos(a), loop.ry) };
  // Along the top of the page, then down past the corner.
  const o = Math.abs(off), edge = page.hw + 26 * g.u, top = page.cy - page.hh - 24 * g.u, first = page.cy - page.step * 1.5;
  const bank = { x: cx + s * edge * Math.min(1, o * 1.6), y: o < 1 ? mix(top, first, Math.max(0, (o - 0.4) / 0.6)) : first + (o - 1) * page.step };
  // What goes round the bottom dips out of sight.
  const limit = n > SLOTS ? SLOTS / 2 : 9;
  const fade = Math.min(1, (4.5 - k) * 2.2, Math.max(0, (limit - o) * 2));
  return { x: mix(ring.x, bank.x, q), y: mix(ring.y, bank.y, q), alpha: mix(fade, Math.min(1, Math.max(0, 4.5 - o) * 3), q), side: s };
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
