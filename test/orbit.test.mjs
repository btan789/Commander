import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, spot, homeSpot, offset, clampTo, indexAt } from '../src/renderer/orbit.js';

test('the top of the orbit is directly above the middle', () => {
  const g = geometry(1440, 900);
  for (const q of [0, 1]) { const s = spot(g, 0, 9, q); assert.ok(Math.abs(s.x - 720) < 0.01 && s.y < 100); }
  assert.ok(homeSpot(g, 0).y < g.home.cy - g.home.R);
});

test('short lists wrap, long ones have ends', () => {
  assert.equal(offset(8, 0, 9), -1);
  assert.equal(offset(39, 0, 40), 39);
  assert.equal(clampTo(-2, 40), 0);
  assert.equal(clampTo(-2, 9), -2);
  assert.equal(indexAt(-1, 9), 8);
  assert.equal(indexAt(0, 0), -1);
});

test('nothing on the orbit covers the middle, on any common screen', () => {
  for (const [w, h] of [[1280, 720], [1440, 900], [1512, 982], [1920, 1080], [2560, 1440]]) {
    const g = geometry(w, h);
    for (let k = -4; k <= 4; k += 0.25) {
      const r = spot(g, k, 30, 0), p = spot(g, k, 30, 1);
      assert.ok(Math.hypot(r.x - g.cx, r.y - g.ring.cy) > g.ring.hw + 12, `ring ${w} ${k}`);
      assert.ok(Math.abs(p.x - g.cx) > g.page.hw + 8 || Math.abs(p.y - g.page.cy) > g.page.hh + 8, `page ${w} ${k}`);
    }
  }
});
