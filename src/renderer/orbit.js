// Where things sit. One place decides it for the dust, the stars and the type beside them.
// At home everything is measured on the tilted disc of the galaxy: phi is the angle round it, clockwise
// from the top, and rho how far out, as a logarithm, where 0 is the edge of the dark middle.
// u is one design pixel: the layout is drawn at 1280 by 720 and grows with the window.
const mix = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
export const SLOTS = 9;
const TILT = 0.74, LEAN = -0.22; // how the disc of the galaxy is held
const LOOP_SIZE = { rx: 334, ry: 268, round: 0.88 };

export function geometry(W, H) {
  const u = Math.min(H / 720, W / 1180), cx = W / 2, cy = H / 2;
  const top = 34 * u, foot = cy + 254 * u; // the way home is at the foot of the ring, whatever is inside it
  return {
    W, H, u, cx, cy,
    home: { R: 238 * u, tilt: TILT, lean: LEAN },
    // Open: one loop of an arm around whatever is being read, drawn out wider where that is a page.
    loop: { cy: cy - 12 * u, rx: LOOP_SIZE.rx * u, ry: LOOP_SIZE.ry * u, round: LOOP_SIZE.round },
    page: wider(Math.min(W * 0.3, W / 2 - 256 * u), top, foot, u, W),
    // The controls: always here, whatever is open.
    pod: { cx, cy: H - 32 * u, w: 250 * u, h: 36 * u },
  };
}

/* ---------- around a page ---------- */

// The same closed ring, only as square as it must be for a page and the line under it to stand inside. This is
// its right half, from the top round to the foot, as points the same distance apart.
const HALF = 64;
function wider(hw, top, foot, u, W) {
  const ring = { cy: (top + foot) / 2, rx: hw + 66 * u, ry: (foot - top) / 2 }, page = { top: top + 34 * u, foot: foot - 74 * u };
  let n = 2.4;
  while (((hw + 11 * u) / ring.rx) ** n + ((ring.cy - page.top) / ring.ry) ** n > 1) n += 0.1;
  const line = Array.from({ length: 401 }, (_, i) => { const a = (i / 400) * Math.PI, c = Math.cos(a); return [ring.rx * Math.sin(a) ** (2 / n) || 0, -ring.ry * Math.sign(c) * Math.abs(c) ** (2 / n)]; });
  const far = [0];
  line.forEach((p, i) => { if (i) far.push(far[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])); });
  let k = 0;
  ring.line = Array.from({ length: HALF + 1 }, (_, i) => {
    const d = (far.at(-1) * i) / HALF;
    while (k < line.length - 2 && far[k + 1] < d) k++;
    const f = (d - far[k]) / (far[k + 1] - far[k]);
    return { x: mix(line[k][0], line[k + 1][0], f), y: mix(line[k][1], line[k + 1][1], f) };
  });
  return { hw, cy: (page.top + page.foot) / 2, hh: (page.foot - page.top) / 2, bar: foot - 43 * u, ring, room: W / 2 - ring.rx - 30 * u };
}
// t: 0 is the top, 1 the foot reached down the right and -1 the foot reached down the left.
export function swept({ cx, page: { ring } }, t) {
  const at = Math.min(1, Math.abs(t)) * HALF, i = Math.min(HALF - 1, Math.floor(at)), [p, q] = [ring.line[i], ring.line[i + 1]];
  return { x: cx + (Math.sign(t) || 1) * mix(p.x, q.x, at - i), y: ring.cy + mix(p.y, q.y, at - i) };
}
// How far round something at that height is, measured from the middle of the ring.
function level({ page: { ring: { line: s } } }, y) { const i = Math.max(1, s.findIndex((p) => p.y >= y)); return (i - 1 + (y - s[i - 1].y) / (s[i].y - s[i - 1].y)) / HALF; }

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

// Things in a row along the edge of an arm, from height y down and round its end: closer together the more there are, and
// past what one line can hold, a second runs inside the first. nx, ny: the way out of the arm from each.
export function strand(g, y, side, n) {
  const { u } = g, on = (x, inside) => { const o = onArm(x, side, inside), p = project(g, o.phi, o.rho); return { ...o, x, left: p.x, top: p.y }; };
  const gap = (a, b) => Math.hypot(a.left - b.left, a.top - b.top), walk = [{ ...on(along(g, y, side)), s: 0 }];
  while (walk.at(-1).x > -0.2) { const last = walk.at(-1), next = on(last.x - 0.01); walk.push({ ...next, s: last.s + gap(last, next) }); }
  const long = walk.at(-1).s, two = (n - 1) * 36 * u > long, each = two ? Math.ceil(n / 2) : n;
  const pitch = Math.min(Math.max(38, 54 - each * 1.3) * u, long / Math.max(1, each - (two ? 0.5 : 1)));
  const places = Array.from({ length: n }, (_, i) => {
    const inner = i >= each, s = (inner ? i - each + 0.5 : i) * pitch, at = walk.find((w) => w.s >= s) || walk.at(-1), { x } = at;
    const o = on(x, 0.03 + (inner ? (0.9 * pitch) / Math.hypot(at.left, at.top) : 0)), a = on(x - 0.01), b = on(x + 0.01), d = gap(a, b) * Math.sign((b.top - a.top) * o.left - (b.left - a.left) * o.top);
    return { ...o, nx: (b.top - a.top) / d, ny: (a.left - b.left) / d };
  });
  // As large as leaves the closest two a little apart.
  const near = Math.min(...places.flatMap((a, i) => places.slice(i + 1).map((b) => gap(a, b))));
  return { size: Math.min(36 * u, near - 3 * u), places };
}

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
  // Around a page they are spread down the straight of each side, however many there are.
  const o = Math.abs(off), many = side(off, count), down = (v) => level(g, page.ring.ry * (-0.86 + (1.5 * (v - 0.5)) / many));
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

/* ---------- rings that are measured ---------- */

// Measured by its length: t runs clockwise from the top, and equal steps of it are equally long, so a
// stretch of the ring can stand for an amount of something. In u, from the middle of the loop.
const FINE = 720;
function measured({ rx, ry, round }) {
  const around = [], bend = (v, r) => r * Math.sign(v) * Math.abs(v) ** round;
  for (let i = 0, last = null, sum = 0; i <= FINE; i++) {
    const a = (i / FINE) * TAU, o = { x: bend(Math.sin(a), rx), y: -bend(Math.cos(a), ry) };
    if (last) sum += Math.hypot(o.x - last.x, o.y - last.y);
    around.push({ ...o, at: sum }); last = o;
  }
  const long = around[FINE].at, whole = (t) => ((t % 1) + 1) % 1;
  return {
    long,
    // Where t is, with the way out from there.
    at(t) {
      const want = whole(t) * long;
      let i = 0, j = FINE;
      while (j - i > 1) { const m = (i + j) >> 1; if (around[m].at <= want) i = m; else j = m; }
      const p = around[i], q = around[j], k = (want - p.at) / (q.at - p.at), far = q.at - p.at;
      return { x: mix(p.x, q.x, k), y: mix(p.y, q.y, k), nx: (q.y - p.y) / far, ny: (p.x - q.x) / far };
    },
    // The t at an angle, as a share of a full turn.
    t(turn) { const k = whole(turn) * FINE, i = Math.floor(k); return mix(around[i].at, around[i + 1].at, k - i) / long; },
  };
}

// One inside the loop, round what is read in the middle.
const RING = measured({ rx: 185, ry: 145, round: 0.94 });
export const RING_LONG = RING.long, ringAt = RING.at;
// The nearest t to a point, and how far outside the ring the point is.
export function ringNear(x, y) {
  let best = null;
  for (let i = 0; i < 180; i++) { const o = ringAt(i / 180), far = Math.hypot(x - o.x, y - o.y); if (!best || far < best.far) best = { t: i / 180, far, out: (x - o.x) * o.nx + (y - o.y) * o.ny }; }
  return best;
}

// And the loop itself, where things on it have a length: each rises from its own star, up either side, and
// is centred on the star at the top. long: 1 is the most there is room for, the same for all of them.
const LOOP = measured(LOOP_SIZE);
export const loopAt = LOOP.at;
const MOST = 206;
export function reach(off, n, long) {
  const at = LOOP.t((Math.sign(off) * round(off, places(n))) / 9), l = (long * MOST) / LOOP.long, up = Math.max(-1, Math.min(1, off));
  return [at - l * (0.5 + 0.5 * up), at + l * (0.5 - 0.5 * up)];
}
