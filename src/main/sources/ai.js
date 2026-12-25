// AI usage from the logs Claude Code and Codex already keep on this Mac. Nothing is sent anywhere.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const DAY = 86400000;
const DAYS = 14;

function walk(dir, since, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, since, out);
    else if (e.name.endsWith('.jsonl')) {
      try {
        const st = fs.statSync(p);
        if (st.mtimeMs >= since) out.push({ p, stamp: `${st.mtimeMs}:${st.size}` });
      } catch { /* removed while reading */ }
    }
  }
  return out;
}

async function* lines(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    try { yield JSON.parse(line); } catch { /* half-written last line */ }
  }
}

// Claude Code writes several lines per reply as it streams; the last one has the final count.
async function readClaude(file) {
  const seen = new Map();
  for await (const row of lines(file)) {
    const u = row.message?.usage;
    if (row.type !== 'assistant' || !u || row.message.model === '<synthetic>') continue;
    seen.set(row.message.id || row.uuid, {
      id: row.message.id || row.uuid,
      ts: Date.parse(row.timestamp),
      tool: 'Claude Code',
      model: row.message.model || 'Claude',
      tokens: (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0),
      cached: u.cache_read_input_tokens || 0,
    });
  }
  return { uses: [...seen.values()] };
}

// Codex logs a running total, so usage is the difference between readings.
async function readCodex(file) {
  const uses = [];
  let model = 'Codex';
  let prev = { t: 0, c: 0 };
  let limits = null;
  for await (const row of lines(file)) {
    const p = row.payload || {};
    if (row.type === 'turn_context' && p.model) model = p.model;
    if (p.type !== 'token_count') continue;
    const ts = Date.parse(row.timestamp);
    if (p.rate_limits) limits = { ts, ...p.rate_limits };
    const total = p.info?.total_token_usage;
    if (!total) continue;
    const c = total.cached_input_tokens || 0;
    const t = (total.input_tokens || 0) + (total.output_tokens || 0) - c;
    if (t < prev.t) prev = { t: 0, c: 0 };
    if (t > prev.t) uses.push({ id: `${file}:${uses.length}`, ts, tool: 'Codex', model, tokens: t - prev.t, cached: Math.max(0, c - prev.c) });
    prev = { t, c };
  }
  return { uses, limits };
}

const cache = new Map();

async function getAi({ home = os.homedir(), now = Date.now() } = {}) {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const first = new Date(midnight);
  first.setDate(first.getDate() - (DAYS - 1));
  const since = first.getTime();

  const sources = [
    [path.join(home, '.claude/projects'), readClaude],
    [path.join(home, '.config/claude/projects'), readClaude],
    [path.join(home, '.codex/sessions'), readCodex],
  ];
  const byId = new Map(); // resumed sessions copy earlier replies into a new file
  let limits = null;
  const live = new Set();
  for (const [dir, read] of sources) {
    for (const f of walk(dir, since)) {
      live.add(f.p);
      let hit = cache.get(f.p);
      if (hit?.stamp !== f.stamp) cache.set(f.p, (hit = { stamp: f.stamp, ...(await read(f.p)) }));
      for (const u of hit.uses) if (u.ts >= since) byId.set(u.id, u);
      if (hit.limits && (!limits || hit.limits.ts > limits.ts)) limits = hit.limits;
    }
  }
  for (const k of cache.keys()) if (!live.has(k)) cache.delete(k);

  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(first);
    d.setDate(d.getDate() + i);
    return { ts: d.getTime(), tokens: 0 };
  });
  const models = new Map();
  let today = 0, cachedToday = 0, last5h = 0;
  for (const u of byId.values()) {
    const day = days.findLast((d) => d.ts <= u.ts);
    if (day) day.tokens += u.tokens;
    if (u.ts >= now - 5 * 3600000) last5h += u.tokens;
    if (u.ts >= midnight) {
      today += u.tokens;
      cachedToday += u.cached;
      const m = models.get(u.model) || { model: u.model, tool: u.tool, tokens: 0 };
      m.tokens += u.tokens;
      models.set(u.model, m);
    }
  }
  const windows = [limits?.primary, limits?.secondary]
    .filter((w) => w && Number.isFinite(w.used_percent) && (!w.resets_at || w.resets_at * 1000 > now))
    .map((w) => ({
      label: w.window_minutes >= 1440 ? `Codex, ${Math.round(w.window_minutes / 1440)} days` : `Codex, ${Math.round(w.window_minutes / 60)} hours`,
      percent: w.used_percent,
      resets: w.resets_at ? w.resets_at * 1000 : null,
    }));
  return { found: byId.size > 0, today, cachedToday, last5h, days, models: [...models.values()].sort((a, b) => b.tokens - a.tokens), windows };
}

module.exports = { getAi, DAY };
