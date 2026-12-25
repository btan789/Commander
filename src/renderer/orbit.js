// Where things sit. Offset 0 is the top of the orbit; positive offsets run clockwise.
const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
export const SLOTS = 9;

export function geometry(W, H) {
  const cx = W / 2;
  return {
    W, H, cx,
    // Home: a small ring with six systems around it.
    home: { cx, cy: H * 0.475, R: Math.min(H * 0.232, W * 0.15), rx: Math.min(W * 0.355, H * 0.66), ry: H * 0.362, moon: Math.min(58, H * 0.062) },
    // Open: a large ring you read inside, or a page when round won't do.
    ring: { cx, cy: H * 0.5, hw: Math.min(H * 0.355, W * 0.25), hh: Math.min(H * 0.355, W * 0.25), rx: Math.min(W * 0.385, H * 0.62), ry: H * 0.425 },
    page: { cx, cy: H * 0.478, hw: W * 0.31, hh: H * 0.385 },
  };
}

export const homeSpot = (g, slot) => {
  const a = (slot / 7) * TAU;
  return { x: g.home.cx + Math.sin(a) * g.home.rx, y: g.home.cy - Math.cos(a) * g.home.ry };
};

function ringSpot(g, off, count) {
  const a = (off / count) * TAU;
  return { x: g.ring.cx + Math.sin(a) * g.ring.rx, y: g.ring.cy - Math.cos(a) * g.ring.ry };
}

function pageSpot(g, off) {
  const { cx, cy, hw, hh } = g.page;
  const s = Math.sign(off), k = Math.abs(off);
  const side = hw + 34, top = -hh - 26, first = -hh * 0.8;
  if (k < 1) {
    // Along the top edge, then down past the corner.
    const across = Math.min(1, k * 2), down = Math.max(0, k * 2 - 1);
    return { x: cx + s * across * side, y: cy + mix(top, first, down) };
  }
  const t = (k - 1) / 3;
  return { x: cx + s * (side + Math.sin(Math.min(1, t) * Math.PI) * 14), y: cy + first + t * hh * 1.6 };
}

// q: 0 is the ring, 1 is the page. n is how many items there are in all.
export function spot(g, off, n, q) {
  const count = Math.min(SLOTS, Math.max(n, 3));
  const a = ringSpot(g, off, count);
  const b = pageSpot(g, off);
  const limit = n > SLOTS ? SLOTS / 2 : count / 2 + 0.01;
  const fade = n > SLOTS ? Math.min(1, Math.max(0, (limit - Math.abs(off)) * 2)) : 1;
  return { x: mix(a.x, b.x, q), y: mix(a.y, b.y, q), alpha: Math.min(fade, mix(1, Math.min(1, Math.max(0, 4.5 - Math.abs(off)) * 2), q)) };
}

// A short list goes all the way round and wraps. A long one has two ends.
export const wraps = (n) => n <= SLOTS && n > 1;
export function offset(i, pos, n) {
  let d = i - pos;
  if (wraps(n)) d = ((((d + n / 2) % n) + n) % n) - n / 2;
  return d;
}
export const clampTo = (pos, n) => (wraps(n) ? pos : Math.max(0, Math.min(n - 1, pos)));
export const indexAt = (pos, n) => (n ? ((Math.round(pos) % n) + n) % n : -1);
