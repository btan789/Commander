// The dust: about a hundred thousand stars, each with a place on the galaxy and a place on the loop an area
// opens into. They are scattered once; after that the graphics chip moves them, and nothing is drawn
// unless something moves.
import { ARM, armRho, loopAt, places, ringAt, spot, swept } from './orbit.js';

const TAU = Math.PI * 2;
const ACROSS = 48; // how finely the loop is described to the chip
export const BOXES = 28; // pieces of type the dust can keep clear of at once

/* ---------- scattering ---------- */

function rand(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
const r = rand(90210);
const bell = () => (r() + r() + r() + r() - 2) * 0.86; // near enough to a normal spread

const N = 128, grid = Float32Array.from({ length: N * N }, r);
function noise(x, y) {
  const xf = Math.floor(x), yf = Math.floor(y), M = N - 1;
  let u = x - xf, v = y - yf;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const x0 = xf & M, x1 = (xf + 1) & M, y0 = (yf & M) * N, y1 = ((yf + 1) & M) * N;
  const p = grid[y0 + x0] + (grid[y0 + x1] - grid[y0 + x0]) * u, q = grid[y1 + x0] + (grid[y1 + x1] - grid[y1 + x0]) * u;
  return p + (q - p) * v;
}
const cloud = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1 + 4) * 0.3 + noise(x * 4.3 + 31, y * 4.3 + 17) * 0.15;

function scatter() {
  const out = [];
  // phi, rho, area (-1 none, -2 far sky, or along the arm and in from its edge), depth, place on the loop, distance from it (or, past 40, from the middle), size, light
  const add = (phi, rho, area, size, light) => {
    // On the loop each keeps roughly the angle it had, so the galaxy unwinds into it instead of scattering.
    // Near the middle it joins a hard bright front with a trail behind, as in the arms; the rest carries on
    // round once more, far enough out to pass behind nothing that's written.
    const far = r() < (rho > 0.5 ? 0.8 : 0.22);
    let t, d;
    for (let i = 1; i < 12; i++) {
      t = (phi / TAU + bell() * 0.03 * i + 9) % 1;
      d = far ? 620 - 30 * Math.cos(t * TAU) + bell() * 34 : r() < 0.3 ? -Math.abs(bell()) * 4 : Math.abs(bell()) ** 1.5 * 22;
      if (r() < (((cloud(20 + 6 * Math.cos(t * TAU), 20 + 6 * Math.sin(t * TAU) + d * 0.07) - 0.28) * 3) ** 2 + 0.06)) break;
    }
    out.push(phi, rho, area, r(), t, d, size, light);
  };
  const size = () => 0.95 + r() ** 14 * 1.9;
  // The arms: a hard bright edge on the outside, where the type is, trailing away behind it, broken into clouds.
  const edge = (wide) => (r() < 0.32 ? Math.abs(bell()) * wide * 0.16 : -(Math.abs(bell()) ** 1.35) * wide);
  for (let i = 0; i < 260000 && out.length < 58000 * 8; i++) {
    const arm = r() < 0.5 ? 0 : 1, x = -0.5 + 5.9 * r() ** 0.92, d = edge(0.075 + 0.045 * x), rho = armRho(x) + d;
    if (rho < 0.012) continue;
    const c = cloud(x * 5 + arm * 40, d * 26 + x * 1.5 + arm * 9);
    if (r() > ((c - 0.3) * 3.4) ** 2 + 0.05) continue;
    add(ARM.from + x + arm * Math.PI, rho, -1, size(), (0.1 + 0.62 * r() ** 2.8) * Math.min(1, 0.25 + 0.6 * Math.max(0, x)) * (d > 0 ? 1.2 : Math.max(0.3, 1 + d * 2.2)));
  }
  // The light around the dark middle, and the thin disc everything else floats in.
  for (let i = 0; i < 15000; i++) add(r() * TAU, 0.004 + 0.034 * -Math.log(1 - r() * 0.98), -1, 0.95, 0.1 + 0.55 * r() ** 2.4);
  for (let i = 0; i < 16000; i++) { const rho = 0.02 + 1.5 * r() ** 1.2, phi = r() * TAU; if (cloud(phi * 3, rho * 9) > 0.44) add(phi, rho, -1, size(), 0.07 + 0.3 * r() ** 3); }
  // Each area gathers its own.
  for (let area = 0; area < 6; area++) for (let i = 0; i < 3400; i++) add(bell() * 0.62, edge(0.12), area, size(), 0.12 + 0.75 * r() ** 2.6);
  // The glow of all the stars too faint to see one by one.
  for (let i = 0; i < 460; i++) { const arm = r() < 0.5 ? 0 : 1, x = -0.3 + 5.4 * r() ** 0.8, rho = armRho(x) - 0.03 - Math.abs(bell()) * (0.02 + 0.03 * x); if (cloud(x * 5 + arm * 40, rho * 6) > 0.4) add(ARM.from + x + arm * Math.PI, rho, -1, 60 + r() * 70, 0.016 + 0.016 * r()); }
  // The far sky.
  for (let i = 0; i < 700; i++) add(r() * 2 - 1, r() * 2 - 1, -2, 0.9 + r() ** 6 * 1.1, 0.1 + 0.6 * r() ** 3);
  // Shuffled, so that any part of the list is a thinner picture of the whole.
  const n = out.length / 8, all = new Float32Array(out), one = new Float32Array(8);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); one.set(all.subarray(i * 8, i * 8 + 8)); all.copyWithin(i * 8, j * 8, j * 8 + 8); all.set(one, j * 8); }
  return all;
}

/* ---------- drawing ---------- */

const VERT = `#version 300 es
in vec4 a; in vec4 b;
uniform vec2 half_; uniform float dpr, u, turn, wide, fly, zoom, open_, page, pos, count, hush;
uniform vec4 disc; uniform vec2 door; uniform vec4 area[6]; uniform vec4 path[${ACROSS + 1}]; uniform float knot[11]; uniform float along[${ACROSS + 1}];
uniform vec4 box[${BOXES}]; uniform float hold[${BOXES}]; uniform int held;
out float light; out float soft;
void main() {
  float depth = a.w, k = 1.;
  vec2 p;
  light = b.w;
  if (a.z < -1.5) { p = a.xy * half_ * (1. + (zoom - 1.) * .12 * depth); }
  else {
    // Each star settles in its own time; e is how far it has got. Only the places it needs are worked out.
    float e = smoothstep(0., 1., clamp(open_ * 1.45 - depth * .45, 0., 1.));
    vec2 d = vec2(0.), q = vec2(0.);
    light *= mix(1. - .85 * smoothstep(.42, .85, a.y), 1., e); // at home the arms fade out once there is nothing more on them
    if (a.z > -.5) light *= area[int(a.z)].z;
    if (e < 1.) {
      float phi = a.x, rho = a.y;
      if (a.z > -.5) { vec4 c = area[int(a.z)]; float x = c.x + a.x * c.y, o = max(0., x - ${ARM.x1.toFixed(3)}); phi = c.w + x; rho = ${ARM.a.toFixed(3)} + ${ARM.b.toFixed(3)} * x + ${ARM.c.toFixed(3)} * o * o + a.y; }
      phi += turn;
      d = vec2(sin(phi), -cos(phi) * disc.y) * exp(rho + wide) * disc.x;
      d = vec2(d.x * disc.z - d.y * disc.w, d.x * disc.w + d.y * disc.z);
      // Flying in: near stars rush past and look bigger as they go, far ones hardly move.
      if (zoom > 1.) { float z = pow(zoom, .75 + .5 * depth); d = (d - door * fly) * z; k = 1. + (z - 1.) * .4 * (1. - e); }
    }
    if (e > 0.) {
      float half_way = floor(count * .5) + .5, off = mod(b.x * count - pos + half_way, count) - half_way; // with an even number, one more is on the left
      float s = clamp((off + half_way) / count * ${ACROSS}., 0., ${ACROSS}. - .001);
      vec4 l = mix(path[int(s)], path[int(s) + 1], fract(s));
      q = b.y < 40. ? l.xy + normalize(l.zw + 1e-5) * b.y * u : normalize(l.xy + 1e-5) * b.y * u;
      light *= mix(1., smoothstep(0., 6., length(l.zw)), e); // at the very bottom the loop can stand still, and would draw a line
      // Around each thing on the loop its dust gathers; between them it thins out.
      float near = floor(off + pos + .5), away = off + pos - near;
      float gather = exp(-away * away * 11.) * knot[int(clamp(near - floor(pos + .5) + 5., 0., 10.))];
      light *= mix(1., b.y < 40. ? mix(.14 * hush + 1.15 * gather, mix(along[int(s)], along[int(s) + 1], fract(s)), page) : mix(.85, .3, page), e);
      if (b.z > 30.) light *= 1. - .6 * e;
    }
    p = mix(d, q, e);
  }
  // Dust thins to black wherever type sits.
  for (int i = 0; i < held; i++) {
    vec2 g = abs(p - box[i].xy) - box[i].zw;
    light *= mix(1., smoothstep(0., 20., length(max(g, 0.)) / u), hold[i]);
  }
  float s = b.z * dpr * max(1., u) * k; soft = step(30., b.z);
  gl_PointSize = s;
  gl_Position = light < .004 ? vec4(2., 2., 2., 1.) : vec4(p / half_ * vec2(1., -1.), 0., 1.);
}`;
const FRAG = `#version 300 es
precision mediump float;
in float light; in float soft; uniform float bright; out vec4 c;
void main() { vec2 d = gl_PointCoord - .5; c = vec4(vec3(light * bright * mix(smoothstep(.56, .3, length(d)), pow(max(0., 1. - 2. * length(d)), 2.), soft)), 1.); }`;

/* ---------- the rings that are measured: one inside the loop, and the loop itself ---------- */

// Its dust is even all the way round, so that the length of a part can be read, with a hard outer edge
// and a trail towards the middle. Only which of it is lit changes, as its parts change.
const ROUND = 96, PARTS = 20, NAMES = 10;
const RING_VERT = `#version 300 es
in vec4 a; in vec2 b;
uniform vec2 half_, mid; uniform float dpr, u, grow, spin, thread, slope, deep; uniform vec4 path[${ROUND + 1}]; uniform vec3 part[${PARTS}]; uniform int parts; uniform vec4 name[${NAMES}]; uniform int names;
out float light;
void main() {
  float t = fract(a.x + spin), s = t * ${ROUND}., lit = thread * step(b.y, .22) * .5;
  // A part may run past the top. Its trail thins out at both ends, so each is a crescent.
  for (int i = 0; i < parts; i++) {
    float d = fract(t - part[i].x), all = part[i].y - part[i].x, in_ = all > .999 ? .5 : min(d, all - d);
    lit = mix(lit, part[i].z, smoothstep(-.0008, .0008, in_) * smoothstep(-3., 3., in_ * (1. - in_ / all) * slope + a.y * deep + 3.));
  }
  vec4 l = mix(path[int(s)], path[int(s) + 1], fract(s));
  // What is faint is also thinner: it has lost its trail and most of its dust.
  light = b.x * lit * step(b.y, .12 + lit * 1.1) * mix(1., smoothstep(-24., -2., a.y), 1. - min(1., lit));
  vec2 p = mid + (l.xy + normalize(l.zw) * a.y * (a.y < 0. ? deep : 1.)) * u * grow;
  // A trail gives way to a name that reaches into it.
  for (int i = 0; i < names; i++) { vec2 q = abs(p - name[i].xy) - name[i].zw; light *= smoothstep(3., 14., length(max(q, 0.)) / u); }
  gl_PointSize = a.z * dpr * max(1., u);
  gl_Position = light < .004 ? vec4(2., 2., 2., 1.) : vec4(p / half_ * vec2(1., -1.), 0., 1.);
}`;
const RING_FRAG = `#version 300 es
precision mediump float;
in float light; out vec4 c;
void main() { c = vec4(vec3(light * smoothstep(.56, .3, length(gl_PointCoord - .5))), 1.); }`;

function ringDust() {
  const out = [];
  for (let i = 0; i < 180000 && out.length < 38000 * 6; i++) {
    const t = r(), rim = r() < 0.34, d = rim ? bell() * (r() < 0.2 ? 3.4 : 1.5) : -(Math.abs(bell()) ** 1.3) * 22;
    const c = cloud(60 + 9 * Math.cos(t * TAU), 60 + 9 * Math.sin(t * TAU) + d * 0.1);
    if (r() > Math.min(1, ((c - 0.25) * 3.1) ** 2) + (rim ? 0.3 : 0.04)) continue;
    out.push(t, d, 0.95 + r() ** 11 * 1.9, 0, 0.12 + 0.75 * r() ** (rim ? 1.7 : 2.6), r());
  }
  return new Float32Array(out);
}

function program(gl, vert, frag) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog); gl.useProgram(prog);
  const known = new Map();
  return { prog, at: (n) => { if (!known.has(n)) known.set(n, gl.getUniformLocation(prog, n)); return known.get(n); } };
}

let ringStars = null;
// along: where t is on it. full: how much of the dust it takes. slope: how fast a part's trail
// deepens from its ends. deep: how far in it goes.
function createRingDust(gl, along, { full, slope, deep }) {
  const stars = (ringStars ||= ringDust()), { prog, at } = program(gl, RING_VERT, RING_FRAG), vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
  [['a', 4, 0], ['b', 2, 16]].forEach(([n, size, from]) => { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, from); });
  gl.uniform4fv(at('path'), Array.from({ length: ROUND + 1 }, (_, i) => { const { x, y, nx, ny } = along(i / ROUND); return [x, y, nx, ny]; }).flat());
  gl.bindVertexArray(null);
  const parts = new Float32Array(PARTS * 3), names = new Float32Array(NAMES * 4);
  // ring: { arcs: [{ from, to, light }], names: [{ x, y, w, h }], thread, grow, a, spin }
  return (g, ring, dpr, share) => {
    gl.useProgram(prog); gl.bindVertexArray(vao);
    const lit = ring.a * share ** -0.45;
    gl.uniform2f(at('half_'), g.W / 2, g.H / 2); gl.uniform2f(at('mid'), 0, g.loop.cy - g.cy);
    for (const [n, v] of Object.entries({ dpr, u: g.u, grow: ring.grow, spin: ring.spin, slope, deep, thread: 0.42 * ring.thread * lit })) gl.uniform1f(at(n), v);
    ring.arcs.forEach((x, i) => parts.set([x.from, x.to, x.light * lit], i * 3));
    gl.uniform3fv(at('part'), parts); gl.uniform1i(at('parts'), ring.arcs.length);
    const clear = (ring.names || []).slice(0, NAMES);
    clear.forEach((b, i) => names.set([b.x + b.w / 2 - g.cx, b.y + b.h / 2 - g.cy, b.w / 2, b.h / 2], i * 4));
    gl.uniform4fv(at('name'), names); gl.uniform1i(at('names'), clear.length);
    gl.drawArrays(gl.POINTS, 0, Math.round((stars.length / 6) * full * share));
    gl.bindVertexArray(null);
  };
}

export function createGalaxy(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return { size() {}, draw() {} }; // everything can still be read and used on plain black
  const stars = scatter();
  let at, prog, ringDraw, loopDraw, dpr = 1, last;
  // A Mac that can't keep up draws fewer stars while they move, a little brighter, and
  // all of them once they have been still for a moment, so that never gets in the way of the next flick.
  let share = 1, slow = 0, resting = 0, before = 0; // before: when the last star moved, or 0 at rest

  function load() {
    ringDraw = loopDraw = null;
    ({ prog, at } = program(gl, VERT, FRAG));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
    ['a', 'b'].forEach((n, i) => { const l = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, i * 16); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  }
  load();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { load(); if (last) draw(last, true); });

  const path = new Float32Array((ACROSS + 1) * 4), boxes = new Float32Array(BOXES * 4), holds = new Float32Array(BOXES);
  function draw(f, all = share === 1) {
    last = f;
    clearTimeout(resting);
    if (!f.moving && !all) {
      // Pointing at something is no reason to thin the galaxy: the picture stays as it is until that has settled.
      resting = setTimeout(() => draw(f, true), f.warming || !before ? 40 : 400);
      if (f.warming || !before) return;
    }
    const now = performance.now(), took = now - before;
    slow = before && took > 19 ? slow + 1 : 0;
    if (slow > 2) { share = Math.max(0.25, share * Math.max(0.3, Math.min(0.7, 16 / took))); slow = 0; }
    before = f.moving ? now : 0;
    const part = all ? 1 : share;
    const { g } = f, { R, tilt, lean } = g.home, count = places(f.n);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const set = (n, ...v) => gl[`uniform${v.length}f`](at(n), ...v);
    set('half_', g.W / 2, g.H / 2); set('dpr', dpr); set('u', g.u); set('disc', R, tilt, Math.cos(lean), Math.sin(lean));
    set('turn', f.turn); set('wide', f.wide); set('fly', f.p); set('zoom', f.zoom); set('open_', f.p); set('door', f.door.x, f.door.y);
    set('page', f.q); set('pos', f.pos); set('count', count); set('bright', f.bright * part ** -0.45);
    set('hush', f.loop ? 0.75 : 1); // under what's measured, the loop is only a path
    gl.uniform4fv(at('area'), f.areas);
    if (f.p) {
      const p = Array.from({ length: ACROSS + 1 }, (_, i) => spot(g, (i / ACROSS) * count - Math.floor(count / 2) - 0.5, f.n > 9 ? 9 : f.n, 0));
      if (f.q) {
        const lit = p.map((o, i) => {
          const w = swept(g, (i / ACROSS) * 2 - 1);
          o.x += (w.x - o.x) * f.q; o.y += (w.y - o.y) * f.q;
          return f.stars.reduce((sum, s) => sum + s.glow * Math.exp(-(((w.x - s.x) ** 2 + (w.y - s.y) ** 2) / (62 * g.u) ** 2)), 0.8);
        });
        gl.uniform1fv(at('along'), lit);
      }
      for (let i = 0; i <= ACROSS; i++) {
        const m = p[(i + ACROSS - 1) % ACROSS], o = p[(i + 1) % ACROSS];
        path.set([p[i].x - g.cx, p[i].y - g.cy, o.y - m.y, m.x - o.x], i * 4);
      }
      gl.uniform4fv(at('path'), path);
      gl.uniform1fv(at('knot'), f.knots);
    }
    const held = f.boxes.filter((b) => b.hold > 0.01).slice(0, BOXES);
    held.forEach((b, i) => { boxes.set([b.x + b.w / 2 - g.cx, b.y + b.h / 2 - g.cy, b.w / 2, b.h / 2], i * 4); holds[i] = b.hold; });
    gl.uniform4fv(at('box'), boxes); gl.uniform1fv(at('hold'), holds); gl.uniform1i(at('held'), held.length);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, Math.round((stars.length / 8) * part));
    if (f.loop) (loopDraw ||= createRingDust(gl, loopAt, { full: 1, slope: 1300, deep: 1.25 }))(g, f.loop, dpr, part);
    if (f.ring) (ringDraw ||= createRingDust(gl, ringAt, { full: 0.53, slope: 1100, deep: 1 }))(g, f.ring, dpr, part);
    if (f.loop || f.ring) gl.useProgram(prog);
  }
  return { draw: (f) => draw(f), size(g, d) { dpr = d; canvas.width = g.W * d; canvas.height = g.H * d; } };
}
