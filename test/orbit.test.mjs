import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, project, onArm, along, shore, swing, armRho, ARM, TOP, spot, strand, offset, clampTo, indexAt, wraps, swept } from '../src/renderer/orbit.js';

const TAU = Math.PI * 2;
const SCREENS = [[1280, 720], [1280, 800], [1440, 900], [1512, 982], [1920, 1080], [2560, 1440], [3440, 1440]];
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('what is open sits directly above the middle', () => {
  const g = geometry(1440, 900);
  for (const q of [0, 1]) { const s = spot(g, 0, 9, q); assert.ok(Math.abs(s.x - 720) < 0.01 && s.y < 120); }
});

test('short lists wrap, long ones have ends', () => {
  assert.equal(offset(8, 0, 9), -1);
  assert.equal(offset(39, 0, 40), 39);
  assert.equal(clampTo(-2, 40), 0);
  assert.equal(clampTo(-2, 9), -2);
  assert.equal(indexAt(-1, 9), 8);
  assert.equal(indexAt(0, 0), -1);
  assert.ok(wraps(9) && !wraps(10) && !wraps(1));
});

test('what is written has its star on the edge of the arm, at the same height', () => {
  const g = geometry(1440, 900);
  for (const side of [1, -1]) for (const y of [-190, -60, 40, 200]) {
    const { phi, rho } = onArm(along(g, y * g.u, side), side), o = project(g, phi, rho);
    near(o.y, y * g.u, 0.5); near(o.x, shore(g, y * g.u, side));
  }
});

test('the open day has more of the arm than any other', () => {
  const g = geometry(1440, 900), across = (off) => Math.abs(spot(g, off + 0.5, 7, 0).x - spot(g, off - 0.5, 7, 0).x);
  assert.ok(across(0) > g.loop.rx * 1.2);
  let last = spot(g, 0, 7, 0).x;
  for (let off = 0.05; off <= 1; off += 0.05) { const { x } = spot(g, off, 7, 0); assert.ok(x > last && x - last < 60 * g.u, 'and nothing jumps as it unrolls'); last = x; }
});

test('an hour is as long in the morning as in the afternoon, however many days there are', () => {
  const g = geometry(1440, 900), long = (a, b, n) => { let sum = 0, p = spot(g, a, n, 0); for (let i = 1; i <= 40; i++) { const o = spot(g, a + ((b - a) * i) / 40, n, 0); sum += Math.hypot(o.x - p.x, o.y - p.y); p = o; } return sum; };
  for (const n of [3, 4, 7, 8, 9]) for (const from of [-0.5, -0.3, -0.05, 0.2]) near(long(from, from + 0.1, n) / long(0.3, 0.4, n), 1, 0.02);
  near(long(-0.4, -0.1, 8) / long(-0.4, -0.2, 8), 1.5, 0.01);
});

test('the arms stay clear of the time and the search box', () => {
  for (const [w, h] of SCREENS) {
    const g = geometry(w, h);
    for (let a = 0; a < TAU; a += 0.05) {
      const o = project(g, a, 0); // the edge of the dark middle
      assert.ok(Math.abs(o.x) > 165 * g.u || Math.abs(o.y) > 112 * g.u, `${w}x${h} at ${a.toFixed(2)}`);
    }
    for (let x = 0; x < 5; x += 0.1) assert.ok(armRho(x) > 0);
  }
});

test('type at home starts on the arm, with room for it on every screen', () => {
  for (const [w, h] of SCREENS) {
    const g = geometry(w, h);
    for (let y = -240; y <= 260; y += 20) {
      const right = shore(g, y * g.u, 1), left = shore(g, y * g.u, -1);
      near(left, -shore(g, -y * g.u, 1)); // the left arm is the right one turned half way round
      assert.ok(right > 0 && left < 0);
      for (const x of [right, -left]) assert.ok(g.W / 2 - 37 * g.u - x > 200 * g.u, `${w}x${h} at ${y}: ${Math.round((g.W / 2 - x) / g.u)}u`);
    }
  }
});

test('each flick brings one area straight above the middle, and seven come back round', () => {
  const stops = [0.8, 1.6, 2.4, 3.9, 4.7, 5.5];
  near(swing(stops, 0), 0);
  stops.forEach((phi, i) => near(Math.sin((phi + swing(stops, i + 1) - TOP) / 2), 0));
  near(swing(stops, 7), -TAU);
  near(swing(stops, -1) - swing(stops, 6), TAU);
  for (let t = -7; t < 14; t += 0.1) assert.ok(swing(stops, t + 0.1) < swing(stops, t), 'it only ever turns one way');
  // Straight above, wherever on the arm the area is.
  const g = geometry(1440, 900), o = project(g, TOP, armRho(1));
  assert.ok(Math.abs(o.x) < 30 * g.u && o.y < 0);
  assert.ok(ARM.from < 0);
});

test('nothing around an open area covers what is read in it', () => {
  for (const [w, h] of SCREENS) {
    const g = geometry(w, h);
    for (let k = -4; k <= 4; k += 0.25) {
      const r = spot(g, k, 30, 0), p = spot(g, k, 30, 1);
      if (r.alpha) assert.ok(Math.abs(r.x - g.cx) > 222 * g.u || Math.abs(r.y - g.loop.cy) > 214 * g.u, `loop ${w}x${h} ${k}`);
      assert.ok(Math.abs(p.x - g.cx) > g.page.hw + 8 || Math.abs(p.y - g.page.cy) > g.page.hh + 8, `page ${w}x${h} ${k}`);
    }
  }
});

test('stars around an open area stay in the window, apart, and off the controls and the way home', () => {
  for (const [w, h] of SCREENS) {
    const g = geometry(w, h), { pod, u } = g;
    for (const q of [0, 1]) for (let n = 2; n <= 14; n++) for (let at = 0; at < n; at++) {
      const all = Array.from({ length: n }, (_, i) => spot(g, offset(i, at, n), n, q)).filter((s) => s.alpha > 0.05);
      all.forEach((a, i) => {
        const name = `${q ? 'page' : 'loop'} ${w}x${h}: ${i} of ${n} with ${at} open`;
        assert.ok(Math.min(a.x, a.y, g.W - a.x, g.H - a.y) > 16 * u, `${name} leaves the window`);
        assert.ok(Math.abs(a.x - pod.cx) > pod.w / 2 || pod.cy - pod.h / 2 - a.y > 16 * u, `${name} is on the controls`);
        if (!q) assert.ok(Math.abs(a.x - g.cx) > 134 * u || a.y < g.loop.cy, `${name} is on the way home`); // its words reach 110 out, and a star is not one of them
        all.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 60 * u, `${name} touches another`));
      });
    }
  }
});

test('open apps sit apart along the arm, big enough to hit, off the search and the controls, however many there are', () => {
  for (const [W, H] of [[1280, 720], [1440, 900], [1920, 1080]]) {
    const g = geometry(W, H), { u } = g;
    for (const y of [40, 100]) for (const n of [0, 1, 6, 14, 24, 28]) {
      const { size, places } = strand(g, y * u, -1, n);
      assert.equal(places.length, n);
      assert.ok(!n || size / u >= (n > 16 ? 23 : 31), `${n} at ${W}: ${size / u}`);
      places.forEach((a, i) => {
        assert.ok(Math.abs(Math.hypot(a.nx, a.ny) - 1) < 1e-6 && a.nx * a.left + a.ny * a.top > 0, 'its name goes outwards');
        assert.ok(a.top + size / 2 + 30 * u < g.pod.cy - g.pod.h / 2 - g.cy, `${n} at ${W}: over the controls`);
        assert.ok(a.top - size / 2 > 100 * u || Math.abs(a.left) > 190 * u, `${n} at ${W}: over the search`);
        for (const b of places.slice(i + 1)) assert.ok(Math.hypot(a.left - b.left, a.top - b.top) > size + 2.9 * u, `${n} at ${W}: touching`);
      });
    }
  }
});

test('around a page the ring is closed, clears its corners and what is under it, and ends at the way home', () => {
  for (const [w, h] of SCREENS) {
    const g = geometry(w, h), { page, u } = g, name = `${w}x${h}`;
    let last = swept(g, 0);
    near(last.x, g.cx);
    for (let t = 0.01; t <= 1.001; t += 0.01) {
      const p = swept(g, t), step = Math.hypot(p.x - last.x, p.y - last.y), other = swept(g, -t);
      assert.ok(step > 4 * u && step < 24 * u, `${name}: it jumps ${step} at ${t}`);
      const r = 22 * u, clear = Math.hypot(Math.max(0, p.x - g.cx - page.hw + r), Math.max(0, Math.abs(p.y - page.cy) - page.hh + r)) - r; // a page's corners are round
      assert.ok(clear > 8 * u, `${name}: it is ${clear / u}u from the page at ${t}`);
      assert.ok(p.x > g.cx + 290 * u || Math.abs(p.y - page.bar) > 26 * u, `${name}: it touches what is under the page at ${t}`);
      near(other.x - g.cx, g.cx - p.x); near(other.y, p.y);
      last = p;
    }
    near(last.x, g.cx, 0.1); assert.ok(Math.abs(last.y - g.loop.cy - g.loop.ry) < 3 * u, `${name}: the way home is somewhere else beside a page`);
    assert.ok(page.bar - 18 * u > page.cy + page.hh && page.room > 140 * u, `${name}: too little room`);
  }
});

test('beside a page things keep to its height and slide without jumping', () => {
  for (const n of [3, 4, 5, 9]) for (const s of [1, -1]) {
    const g = geometry(1280, 720), many = s < 0 ? Math.floor(n / 2) : Math.ceil(n / 2) - 1;
    for (let i = 1; i <= many; i++) { const { y, alpha } = spot(g, s * i, n, 1); assert.ok(alpha === 1 && y > g.page.cy - g.page.hh && y + 84 * g.u < g.page.ring.cy + g.page.ring.ry, 'with room for its name above the foot of the ring'); }
    let last = spot(g, 0, n, 1);
    for (let o = 0.02; o <= many + 0.5; o += 0.02) { const p = spot(g, s * o, n, 1); assert.ok(Math.hypot(p.x - last.x, p.y - last.y) < 20); last = p; }
  }
});
