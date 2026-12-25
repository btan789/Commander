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

test('bodies fit the window and never touch each other or the middle', () => {
  const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
  const inWindow = (g, b) => Math.min(b.x, b.y, g.W - b.x, g.H - b.y) - b.r;
  for (const [w, h] of [[1280, 720], [1280, 800], [1440, 900], [1512, 982], [1920, 1080], [2560, 1440], [3440, 1440]]) {
    const g = geometry(w, h);
    const ring = { x: g.cx, y: g.home.cy, r: g.home.R + g.home.band / 2 }, open = { x: g.cx, y: g.ring.cy, r: g.ring.R };
    const check = (list, middle, name) => list.forEach((a, i) => {
      assert.ok(inWindow(g, a) > 4, `${name} ${w}x${h} body ${i} leaves the window`);
      if (middle) assert.ok(apart(a, middle) > 8, `${name} ${w}x${h} body ${i} touches the middle`);
      list.slice(i + 1).forEach((b, j) => assert.ok(apart(a, b) > 6, `${name} ${w}x${h} bodies ${i} and ${i + 1 + j} touch`));
    });
    check([1, 2, 3, 4, 5, 6].map((k) => homeSpot(g, k)), ring, 'home');
    for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) check(Array.from({ length: n }, (_, i) => spot(g, offset(i, 0, n), n, 0)), open, `ring of ${n}`);
    const page = Array.from({ length: 9 }, (_, i) => spot(g, offset(i, 0, 9), 9, 1)).slice(1);
    check(page, null, 'page');
    for (const b of page) assert.ok(Math.abs(b.x - g.cx) - b.r > g.page.hw + 4, `page ${w}x${h}`);
  }
});

test('nothing comes to rest on the controls', () => {
  for (const [w, h] of [[1280, 720], [1280, 800], [1440, 900], [1512, 982], [1920, 1080], [2560, 1440], [3440, 1440]]) {
    const g = geometry(w, h), { pod } = g;
    const clear = (b) => Math.hypot(Math.max(0, Math.abs(b.x - pod.cx) - pod.w / 2), Math.max(0, Math.abs(b.y - pod.cy) - pod.h / 2)) - b.r;
    for (let slot = 1; slot <= 6; slot++) assert.ok(clear(homeSpot(g, slot)) > 4, `home ${w}x${h} ${slot}`);
    for (const q of [0, 1]) for (let n = 1; n <= 14; n++) for (let at = 0; at < n; at++) for (let i = 0; i < n; i++) {
      const b = spot(g, offset(i, at, n), n, q);
      if (b.alpha > 0) assert.ok(clear(b) > 4, `${q ? 'page' : 'ring'} ${w}x${h}: ${i} of ${n} with ${at} open`);
    }
    assert.ok(pod.cy - pod.h / 2 - Math.max(g.page.cy + g.page.hh, g.ring.cy + g.ring.R) > 40 * g.u, `room above the controls ${w}x${h}`);
  }
});
