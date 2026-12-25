// Where things sit. Offset 0 is the top of the orbit; positive offsets run clockwise.
const mix = (a, b, t) => a + (b - a) * t;
export const SLOTS = 9;

// Big round bodies pulled in close to a big ring. u is one design pixel: the layout is drawn
// at 1280 by 720 and grows with the window.
function pack({ W, H, u, R, B, gap, spread }) {
  const cx = W / 2, cy = H / 2, room = H / 2 - 14 * u, near = R + gap;
  // The first and last on each side reach the edge of the window exactly.
  const corner = Math.acos((room - B) / (near + B));
  return { cx, cy, R, B, near, room, corner, spread };
}

// A body resting against the ring at angle a, as big as the window allows there.
function rest(o, a) {
  const c = Math.abs(Math.cos(a));
  const r = Math.min(o.B, (o.room - o.near * c) / (1 + c));
  const mid = Math.min(1, Math.max(0, (Math.abs(Math.sin(a)) - Math.sin(o.corner)) / (o.full - Math.sin(o.corner))));
  const d = o.near + r + o.spread * mid * mid * (3 - 2 * mid);
  return { x: o.cx + Math.sin(a) * d, y: o.cy - Math.cos(a) * d, r };
}

// Read a list of stops at a fractional place.
const along = (stops, k) => { const i = Math.min(stops.length - 2, Math.floor(k)); const [a, b] = [stops[i], stops[i + 1]]; return mix(a[1], b[1], (k - a[0]) / (b[0] - a[0])); };

export function geometry(W, H) {
  const cx = W / 2;
  const u = Math.min(H / 720, W / 1180);
  const home = pack({ W, H, u, R: 210 * u, B: 125 * u, gap: 34 * u, spread: 76 * u });
  home.full = 1;
  // The line drawn through the bodies' centres.
  home.rx = home.near + home.B + home.spread; home.ry = (home.near + home.room) / 2;
  const ring = pack({ W, H, u, R: 250 * u, B: 96 * u, gap: 14 * u, spread: 52 * u });
  ring.second = Math.PI * 0.419;
  ring.full = Math.sin(ring.second);
  const page = { cx, cy: H * 0.452, hw: W * 0.31, hh: H * 0.36 };
  return {
    W, H, cx, u,
    // Home: the day in the middle, three systems tucked against each side of it.
    home: { ...home, band: 22 * u },
    // Open: a ring you read inside, or a page when round won't do.
    ring: { ...ring, hw: ring.R, hh: ring.R },
    // The controls: always here, whatever is open.
    pod: { cx, cy: H - 32 * u, w: 296 * u, h: 40 * u },
    page: { ...page, B: Math.min(H * 0.114, (cx - page.hw) / 2 - 10 * u), step: H * 0.243 },
  };
}

// The top is kept clear for whatever is being turned to; the rest pack in at the sides.
export const homeSpot = (g, slot) => {
  const k = ((((slot + 3.5) % 7) + 7) % 7) - 3.5, c = g.home.corner;
  return rest(g.home, Math.sign(k) * along([[0, 0], [1, c], [2, Math.PI / 2], [3, Math.PI - c], [3.5, Math.PI]], Math.abs(k)));
};

// How far round a side something is, where 4.5 is the very bottom. Nothing comes to rest there, because
// that's where the controls are: with an even number, the left side holds one more than the right.
const round = (off, count) => {
  const side = off < 0 ? Math.floor(count / 2) : Math.ceil(count / 2) - 1;
  return Math.min(4.5, (Math.abs(off) / (side + 0.5)) * 4.5);
};

function ringSpot(g, off, count) {
  const { corner: c, second: s } = g.ring;
  const k = round(off, count);
  return rest(g.ring, Math.sign(off) * along([[0, 0], [1, c], [2, s], [3, Math.PI - s], [4, Math.PI - c], [4.5, Math.PI]], k));
}

function pageSpot(g, off) {
  const { cx, cy, hw, hh, B, step } = g.page;
  const s = Math.sign(off), k = Math.abs(off);
  const side = (hw + g.cx) / 2, first = g.H / 2 - step * 1.5;
  if (k < 1) {
    // Along the top edge, then down past the corner.
    const across = Math.min(1, k * 2), down = Math.max(0, k * 2 - 1);
    return { x: cx + s * across * side, y: mix(cy - hh - 26, first, down), r: mix(B * 0.3, B, down) };
  }
  return { x: cx + s * side, y: first + (k - 1) * step, r: B };
}

// q: 0 is the ring, 1 is the page. n is how many items there are in all.
export function spot(g, off, n, q) {
  const count = Math.min(SLOTS, Math.max(n, 3));
  const a = ringSpot(g, off, count);
  const b = pageSpot(g, off);
  const limit = n > SLOTS ? SLOTS / 2 : count / 2 + 0.01;
  // What goes round the bottom dips out of sight behind the controls.
  const fade = n > SLOTS ? Math.min(1, Math.max(0, (limit - Math.abs(off)) * 2)) : Math.min(1, (4.5 - round(off, count)) * 2.2);
  return { x: mix(a.x, b.x, q), y: mix(a.y, b.y, q), r: mix(a.r, b.r, q), alpha: Math.min(fade, mix(1, Math.min(1, Math.max(0, 4.5 - Math.abs(off)) * 2), q)) };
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
