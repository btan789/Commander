import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

globalThis.window = {}; globalThis.location = { hash: '#demo' };
const { shares, limit, limitName, createAi } = await import('../src/renderer/systems/ai.js');
const { split, beside, percent } = await import('../src/renderer/systems/ring.js');
const { loopAt, reach, ringAt, ringNear, wraps } = await import('../src/renderer/orbit.js');
const { state } = await import('../src/renderer/state.js');
const { getAi, projectRoot, projectName } = createRequire(import.meta.url)('../src/main/sources/ai.js');

const now = new Date().setHours(15, 0, 0, 0);
const ago = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return d.getTime(); };
const write = (home, file, rows) => { const p = path.join(home, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, rows.map((r) => JSON.stringify(r)).join('\n')); };
const reply = (id, model, tokens, ts, cwd) => ({ type: 'assistant', cwd, timestamp: new Date(ts).toISOString(), message: { id, model, usage: { input_tokens: 0, output_tokens: tokens, cache_read_input_tokens: 9999 } } });
const count = (input, ts) => ({ type: 'event_msg', timestamp: new Date(ts).toISOString(), payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, output_tokens: 0 } } } });

test('ai: each day by tool and project', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'commander-ai-'));
  write(home, '.claude/projects/-Users-ada-Code-rocket/1.jsonl', [
    { type: 'summary' },
    reply('a', 'claude-opus-9-1', 100, now - 1000, '/Users/ada/Code/rocket/src'), // began in a subfolder
    reply('b', 'claude-haiku-4-5', 40, now - 900, '/Users/ada/Code/other'),
    reply('c', 'claude-opus-9-1', 7, ago(3), '/Users/ada/Code/rocket'),
    reply('old', 'claude-opus-9-1', 5000, ago(20), '/Users/ada/Code/rocket'),
  ]);
  // A resumed session repeats what came before it.
  write(home, '.claude/projects/-Users-ada-Code-rocket/2.jsonl', [reply('a', 'claude-opus-9-1', 100, now - 1000, '/Users/ada/Code/rocket')]);
  const codex = [{ type: 'session_meta', payload: { cwd: '/Users/ada/Code/garden' } }, { type: 'turn_context', payload: { model: 'gpt-x', cwd: '/Users/ada/Code/garden' } }, count(200, now - 500), count(260, now - 400)];
  write(home, '.codex/sessions/2026/r.jsonl', codex);
  write(home, '.codex/archived_sessions/r.jsonl', codex); // the same chat, seen in both places
  const r = await getAi({ home, now });
  assert.equal(r.detail.length, r.days.length);
  assert.deepEqual(r.detail.at(-1), {
    tools: [{ tool: 'Codex', tokens: 260 }, { tool: 'Claude Code', tokens: 140 }],
    projects: [{ name: 'garden', tokens: 260 }, { name: 'rocket', tokens: 140 }],
  });
  assert.equal(r.days.at(-1).tokens, 400);
  assert.deepEqual(r.detail.at(-4), { tools: [{ tool: 'Claude Code', tokens: 7 }], projects: [{ name: 'rocket', tokens: 7 }] });
  assert.deepEqual(r.detail.at(-2), { tools: [], projects: [] });
  r.days.forEach((d, i) => assert.equal(r.detail[i].tools.reduce((n, t) => n + t.tokens, 0), d.tokens));
  // Asking again reads nothing new and counts nothing twice.
  assert.deepEqual(await getAi({ home, now }), r);
});

test('ai: a folder’s own name, and nothing else of its path', () => {
  assert.equal(projectRoot('-Users-ada-my-app', '/Users/ada/my.app/src/deep'), '/Users/ada/my.app');
  assert.equal(projectRoot('-somewhere-else', '/Users/ada/app'), '/Users/ada/app');
  assert.equal(projectName('/Users/ada/Code/rocket', '/Users/ada'), 'rocket');
  assert.equal(projectName('/Users/ada/rocket/.claude/worktrees/wf_1', '/Users/ada'), 'rocket');
  assert.equal(projectName('/Users/ada', '/Users/ada'), 'Home folder');
  assert.equal(projectName('/', '/Users/ada'), null);
  assert.equal(projectName(null, '/Users/ada'), null);
});

test('ai: a limit says when it resets', () => {
  assert.match(limit({ percent: 33.6, resets: now + 3600000 }, now), /^34% used, resets 4:00/);
  assert.equal(limit({ percent: 5, resets: ago(-1) }, now), '5% used, resets tomorrow');
  assert.equal(limit({ percent: 5, resets: null }, now), '5% used');
  assert.equal(limitName({ label: 'Codex, 7 days' }), 'Codex 7-day limit');
  assert.equal(limitName({ label: 'Codex, 5 hours' }), 'Codex 5-hour limit');
});

test('ai: a day’s projects always add up to the day', () => {
  const p = (...n) => n.map((tokens, i) => ({ name: `p${i}`, tokens }));
  const whole = (parts) => assert.ok(Math.abs(parts.reduce((n, x) => n + x.share, 0) - 1) < 1e-9);
  assert.deepEqual(shares(100, p(60, 40)).map((x) => [x.name, x.share]), [['p0', 0.6], ['p1', 0.4]]);
  assert.deepEqual(shares(100, p(99, 1)).map((x) => x.name), ['p0', 'p1']); // one small one is still named
  const many = shares(210, p(...Array.from({ length: 20 }, (_, i) => 20 - i)));
  assert.deepEqual(many.map((x) => x.name), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', '14 others']);
  whole(many);
  assert.equal(many.reduce((n, x) => n + x.tokens, 0), 210);
  assert.deepEqual(shares(100, p(70)).map((x) => [x.name, x.tokens]), [['p0', 70], ['No project', 30]]);
  assert.deepEqual(shares(0, []), []);
  assert.deepEqual([percent(0.004), percent(0.5), percent(0.997), percent(1)], ['<1%', '50%', '>99%', '100%']);
});

test('ai: on the ring, a share is a length, and no two names meet', () => {
  const long = (a, b) => { let n = 0; for (let i = 0; i < 400; i++) { const p = ringAt(a + ((b - a) * i) / 400), q = ringAt(a + ((b - a) * (i + 1)) / 400); n += Math.hypot(p.x - q.x, p.y - q.y); } return n; };
  const all = long(0, 1);
  for (const [a, b] of [[0, 0.25], [0.1, 0.2], [0.45, 0.8]]) assert.ok(Math.abs(long(a, b) / all - (b - a)) < 0.002);
  assert.ok(Math.abs(ringAt(0).x) < 0.01 && ringAt(0).y < 0 && ringAt(0.25).x > 0, 'from the top, clockwise');
  assert.ok(Math.abs(ringNear(ringAt(0.4).x, ringAt(0.4).y).t - 0.4) < 0.01);
  for (const parts of [[1], [0.5, 0.5], [0.3, 0.2, 0.15, 0.1, 0.09, 0.08, 0.08], [0.76, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04], Array(7).fill(1 / 7)]) {
    const sizes = parts.map(() => [57, 28]), at = beside(split(parts.map((share) => ({ share }))), sizes);
    at.forEach((a, i) => {
      assert.ok(Math.abs(a.x) + 57 < 330 && Math.abs(a.y) + 28 < 262, 'inside the loop');
      for (let t = 0; t < 1; t += 0.005) { const o = ringAt(t); assert.ok(Math.abs(o.x - a.x) > 57 + 5 || Math.abs(o.y - a.y) > 28 + 5, 'clear of the ring'); }
      at.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= 114 || Math.abs(a.y - b.y) >= 56, `${parts}: two names meet`));
    });
  }
});

test('on the loop, the same amount is the same length wherever it has turned to, and at rest no two meet', () => {
  const long = (a, b) => { let n = 0; for (let i = 0; i < 200; i++) { const p = loopAt(a + ((b - a) * i) / 200), q = loopAt(a + ((b - a) * (i + 1)) / 200); n += Math.hypot(p.x - q.x, p.y - q.y); } return n; };
  const whole = long(...reach(0, 7, 1));
  for (const [n, most] of [[7, 1], [8, 0.78]]) {
    assert.ok(wraps(n));
    for (let turned = 0; turned < 1; turned += 0.1) {
      const all = Array.from({ length: n }, (_, i) => i - Math.floor((n - 1) / 2) + turned).filter((off) => Math.abs(off) <= (n - 1) / 2).map((off) => reach(off, n, most));
      for (const [a, b] of all) assert.ok(Math.abs(long(a, b) / whole - most) < 0.005);
      if (turned) continue;
      const unrolled = all.map(([a, b]) => { const m = (((a + b) / 2 + 1.5) % 1) - 0.5; return [m - (b - a) / 2, m + (b - a) / 2]; }).sort((a, b) => a[0] - b[0]);
      unrolled.slice(1).forEach((x, i) => assert.ok(x[0] > unrolled[i][1], `two of ${n} meet`));
    }
  }
});

test('ai: seven days, today first and yesterday to the left of it, each as long as it was heavy', () => {
  globalThis.document = { createElement: () => ({ style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, append() {} }) };
  const ai = createAi({ animate() {}, refresh() {} }), days = [0, 5, 10, 0, 20, 40, 10].map((tokens, i) => ({ ts: ago(6 - i), tokens }));
  state.ai = { found: true, days, detail: [], windows: [] };
  const list = ai.items();
  assert.equal(list.length, 7);
  assert.deepEqual([list[0].title, list.at(-1).title], ['Today', 'Yesterday']);
  assert.deepEqual(list.map((d) => d.note), ['10', 'Not used', '5', '10', 'Not used', '20', '40']);
  assert.deepEqual(list.map((d) => d.spans[0][0]), [0.25, 0, 0.125, 0.25, 0, 0.5, 1]);
  assert.deepEqual(list.map((d) => d.stars[0].v > 0), [true, false, true, true, false, true, true]);
  assert.equal(ai.glance().line, '10 tokens today');
  state.ai = { ...state.ai, windows: [{ label: 'Codex, 7 days', percent: 92, resets: null }] };
  assert.equal(ai.glance().stars[0].text, 'Codex 7-day limit 92% used');
  state.ai = { found: false, days: days.map((d) => ({ ...d, tokens: 0 })), detail: [], windows: [] };
  assert.deepEqual(ai.items(), []);
});
