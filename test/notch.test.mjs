import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotch } from '../src/renderer/notch.js';

// Fingers push for a moment, then the trackpad glides to a stop.
function flick(peak, glide, dir = 1, rise = 5) {
  const out = [];
  for (let i = 1; i <= rise; i++) out.push((dir * peak * i) / rise);
  for (let v = peak; v > 0.5; v *= glide) out.push(dir * Math.max(1, Math.round(v)));
  return out;
}
function play(notch, deltas, t0 = 0, every = 16) {
  let steps = 0, t = t0;
  for (const d of deltas) { steps += notch.feed(d, t); t += every; }
  return [steps, t];
}

test('one flick is one place, gentle or hard', () => {
  for (const peak of [14, 30, 80, 200, 400]) for (const glide of [0.9, 0.93, 0.95, 0.965, 0.975]) for (const rise of [2, 5, 9]) for (const every of [8, 11, 16]) for (const dir of [1, -1]) {
    assert.equal(play(createNotch(), flick(peak, glide, dir, rise), 0, every)[0], dir, `peak ${peak}, glide ${glide}, rise ${rise}, every ${every} ms`);
  }
});

test('resting fingers do nothing', () => {
  assert.equal(play(createNotch(), [1, 2, 1, 3, 2, 1, 1])[0], 0);
  const n = createNotch();
  let t = 0;
  for (let i = 0; i < 20; i++) { assert.equal(n.feed(10, t), 0); t += 400; }
});

test('separate flicks count separately, even over the last one’s glide', () => {
  const n = createNotch();
  const [a, t] = play(n, flick(60, 0.94));
  assert.equal(a + play(n, flick(60, 0.94), t + 200)[0], 2);
  const m = createNotch();
  const [b, t2] = play(m, flick(80, 0.93).slice(0, 26)); // still gliding when the next one lands
  assert.equal(b + play(m, flick(80, 0.93), t2)[0], 2);
});

test('changing direction answers at once', () => {
  const n = createNotch();
  const [a, t] = play(n, flick(80, 0.95).slice(0, 12));
  assert.equal(a, 1);
  assert.equal(play(n, flick(80, 0.95, -1), t)[0], -1);
});

test('each click of a mouse wheel is one place', () => {
  assert.equal(play(createNotch(), [120, 120, 120], 0, 90)[0], 3);
  assert.equal(play(createNotch(), [100, 100], 0, 400)[0], 2);
});

test('a long steady scroll keeps going, slowly', () => {
  const steps = play(createNotch(), Array(120).fill(12).map((v, i) => v + (i % 3)))[0];
  assert.ok(steps >= 3 && steps <= 6, String(steps));
});
