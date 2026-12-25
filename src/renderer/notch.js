// Turns scrolling into notches: one flick, one place, however hard the flick.
// A trackpad keeps sending movement for up to a second after your fingers lift. That glide only ever
// fades, so after a notch we wait for a pause, a change of direction, or a fresh push.
const PUSH = 44; // scroll needed before the dial gives way
const HOLD = 420; // ms of steady scrolling, with no fade, for each further notch

export function createNotch() {
  let sum = 0, last = -1e9, dir = 0, latched = false, since = 0, held = 0, trail = [], even = true, lastStep = -1e9;

  function feed(d, t) {
    if (!d) return 0;
    const sign = Math.sign(d), size = Math.abs(d), gap = t - last;
    if (gap > 140 || sign !== dir) { sum = 0; latched = false; trail = []; held = t; dir = sign; even = true; }
    if (trail.length && size !== trail.at(-1)) even = false;
    last = t;
    if (latched) {
      const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      const mean = avg(trail.slice(-8));
      // A mouse wheel sends equal, large steps: each click is its own notch.
      const click = even && size >= 100 && t - lastStep > 60;
      const push = t - since > 160 && size > 10 && size > mean * 1.7;
      const older = trail.slice(-16, -8), newer = trail.slice(-8);
      const steady = size >= 4 && (older.length < 8 || avg(newer) >= avg(older) * 0.9);
      if (!steady) held = t;
      const hold = t - Math.max(held, since) >= HOLD;
      if (click || push || hold) { latched = false; sum = click || hold ? PUSH : 0; held = t; trail = []; }
    }
    trail.push(size);
    if (trail.length > 16) trail.shift();
    if (latched) return 0;
    sum += size;
    if (sum < PUSH) return 0;
    latched = true; since = lastStep = t; sum = 0;
    return sign;
  }
  return {
    feed,
    // How far the dial has been leaned on without giving way, from -1 to 1.
    get lean() { return latched ? 0 : dir * Math.min(1, sum / PUSH); },
  };
}
