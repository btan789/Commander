import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

globalThis.window = {}; globalThis.location = { hash: '#demo' };
const { compare, split, limit, percent } = await import('../src/renderer/systems/ai.js');
const { getAi, projectRoot, projectName } = createRequire(import.meta.url)('../src/main/sources/ai.js');

const now = new Date().setHours(15, 0, 0, 0);
const ago = (n) => { const d = new Date(now); d.setDate(d.getDate() - n); return d.getTime(); };
const write = (home, file, rows) => { const p = path.join(home, file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, rows.map((r) => JSON.stringify(r)).join('\n')); };
const reply = (id, model, tokens, ts, cwd) => ({ type: 'assistant', cwd, timestamp: new Date(ts).toISOString(), message: { id, model, usage: { input_tokens: 0, output_tokens: tokens, cache_read_input_tokens: 9999 } } });
const count = (input, ts) => ({ type: 'event_msg', timestamp: new Date(ts).toISOString(), payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, output_tokens: 0 } } } });

test('ai: each day by tool, model and project', async () => {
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
    models: [{ model: 'gpt-x', tool: 'Codex', tokens: 260 }, { model: 'claude-opus-9-1', tool: 'Claude Code', tokens: 100 }, { model: 'claude-haiku-4-5', tool: 'Claude Code', tokens: 40 }],
    projects: [{ name: 'garden', tokens: 260 }, { name: 'rocket', tokens: 140 }],
  });
  assert.equal(r.today, 400);
  assert.deepEqual(r.detail.at(-4), { tools: [{ tool: 'Claude Code', tokens: 7 }], models: [{ model: 'claude-opus-9-1', tool: 'Claude Code', tokens: 7 }], projects: [{ name: 'rocket', tokens: 7 }] });
  assert.deepEqual(r.detail.at(-2), { tools: [], models: [], projects: [] });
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

test('ai: plain words about a day', () => {
  const days = [100, 0, 200, 300].map((tokens) => ({ tokens })); // 150 on average
  assert.equal(compare(300, days), '2 times the daily average of 150');
  assert.equal(compare(200, days), '33% above the daily average of 150');
  assert.equal(compare(150, days), 'About the daily average of 150');
  assert.equal(compare(75, days, true), '50% below the daily average of 150 so far');
  assert.equal(compare(0, days), '');
  assert.equal(compare(5, [{ tokens: 5 }, { tokens: 0 }]), '');
  assert.deepEqual([percent(0.004), percent(0.5), percent(0.997), percent(1)], ['<1%', '50%', '>99%', '100%']);
});

test('ai: small models are counted together, limits say when they reset', () => {
  const m = [50, 20, 10, 8, 7, 5].map((tokens, i) => ({ model: `m${i}`, tool: 'Codex', tokens }));
  const s = split(m);
  assert.deepEqual(s.map((x) => x.model), ['m0', 'm1', 'm2', 'm3', 'Others']);
  assert.equal(s.at(-1).share, 0.12);
  assert.equal(split(m.slice(0, 5)).at(-1).model, 'm4');
  assert.deepEqual(split([]), []);
  assert.match(limit({ percent: 33.6, resets: now + 3600000 }, now), /^34% used, resets 4:00/);
  assert.equal(limit({ percent: 5, resets: ago(-1) }, now), '5% used, resets tomorrow');
  assert.equal(limit({ percent: 5, resets: null }, now), '5% used');
});
