// Turns scrolling into notches: one flick, one place, however hard the flick.
// A trackpad keeps sending movement for up to a second after your fingers lift. That glide only ever
// fades, so after a notch we wait for a pause, a change of direction, or a fresh push once it has faded.
const PUSH = 44; // scroll needed before the dial gives way
const HOLD = 220; // ms of steady scrolling, with no fade, for each further notch

export function createNotch() {
  let sum = 0, last = -1e9, dir = 0, latched = false, held = 0, trail = [], even = true, before = 0, peak = 0, faded = false, lastStep = -1e9;

  function feed(d, t) {
    if (!d) return 0;
    const sign = Math.sign(d), size = Math.abs(d), gap = t - last;
    if (gap > 400 || sign !== dir) { sum = 0; latched = false; trail = []; held = t; dir = sign; even = true; }
    // After a shorter gap this may still be the old glide, held up by a busy Mac: judge it afresh.
    else if (gap > 140) { trail = []; held = t; sum = 0; }
    if (gap <= 400 && size !== before) even = false;
    last = t;
    before = size;
    if (latched) {
      const avg = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      const mean = avg(trail.slice(-4));
      peak = Math.max(peak, size);
      if (size < peak * 0.6) faded = true;
      // A mouse wheel sends equal, large steps: each click is its own notch.
      const click = even && size >= 100 && t - lastStep > 60;
      const push = trail.length > 0 && size > 10 && faded && size > mean * 1.7;
      // Fingers still moving hold their speed; a glide loses some with every event.
      const steady = size >= 4 && trail.length === 16 && avg(trail.slice(-4)) >= avg(trail.slice(-8, -4)) * 0.93;
      if (!steady) held = t;
      const hold = t - held >= HOLD;
      if (click || push || hold) { latched = false; sum = click || hold ? PUSH : 0; held = t; trail = []; }
    }
    trail.push(size);
    if (trail.length > 16) trail.shift();
    if (latched) return 0;
    sum += size;
    if (sum < PUSH) return 0;
    latched = true; lastStep = t; sum = 0; peak = size; faded = false;
    return sign;
  }
  return {
    feed,
    // How far the dial has been leaned on without giving way, from -1 to 1.
    get lean() { return latched ? 0 : dir * Math.min(1, sum / PUSH); },
  };
}
