const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const Module = require('node:module');

// mac.js asks Electron for icons; the parsers under test don't.
const load = Module._load;
Module._load = (id, ...rest) => (id === 'electron' ? { app: {}, nativeImage: {} } : load(id, ...rest));

const { parseList, parseSender } = require('../src/main/sources/mail');
const { getMessages, readThread, decodeBody, phoneKey } = require('../src/main/sources/messages');
const { joinLink } = require('../src/main/sources/calendar');
const { shape } = require('../src/main/sources/weather');
const { getAi } = require('../src/main/sources/ai');
const { parseBattery, parseWifiDevice } = require('../src/main/sources/mac');
const { JsonFile } = require('../src/main/store');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'commander-'));

function typedstream(text) {
  const body = Buffer.from(text);
  const len = body.length < 0x81 ? Buffer.from([body.length]) : Buffer.from([0x81, body.length & 255, body.length >> 8]);
  return Buffer.concat([Buffer.from('\x04\x0bstreamtyped'), Buffer.from('NSString'), Buffer.from([1, 0x94, 0x84, 1, 0x2b]), len, body, Buffer.from('\x86NSDictionary')]).toString('hex');
}

test('mail: senders and list rows', () => {
  assert.deepEqual(parseSender('"Ada Lovelace" <Ada@X.org>'), { from: 'Ada Lovelace', address: 'ada@x.org' });
  assert.deepEqual(parseSender('bare@x.org'), { from: 'bare@x.org', address: 'bare@x.org' });
  const [a, b, ...rest] = parseList('7\u001fAda <a@x.org>\u001fHi, there\u001f60\u001ffalse\u001e8\u001fb@x.org\u001f\u001f5\u001ftrue\u001e\n', 1e6);
  assert.equal(rest.length, 0);
  assert.equal(a.ts, 940000);
  assert.equal(a.unread, true);
  assert.equal(b.subject, 'No subject');
  assert.equal(b.unread, false);
});

test('messages: text hidden in typedstream blobs', () => {
  assert.equal(decodeBody(typedstream('see you at 6 🚀')), 'see you at 6 🚀');
  assert.equal(decodeBody(typedstream('x'.repeat(300))).length, 300);
  assert.equal(decodeBody(''), '');
  assert.equal(phoneKey('+46 70-123 45 67'), phoneKey('0701234567'));
});

test('messages: reads a database shaped like the Mac’s', { skip: !fs.existsSync('/usr/bin/sqlite3') }, async () => {
  const db = path.join(tmp(), 'chat.db');
  const date = (BigInt(Date.now()) - 978307200000n) * 1000000n;
  execFileSync('/usr/bin/sqlite3', [db, `
    CREATE TABLE chat(guid, display_name, chat_identifier, style);
    CREATE TABLE handle(id);
    CREATE TABLE message(text, attributedBody, is_from_me, is_read, item_type, associated_message_type, date, handle_id);
    CREATE TABLE chat_message_join(chat_id, message_id);
    INSERT INTO chat VALUES('any;-;+1555','', '+1555', 45);
    INSERT INTO handle VALUES('+1555');
    INSERT INTO message VALUES('first', NULL, 1, 1, 0, 0, ${date - 1000000000n}, 0), (NULL, X'${typedstream('second')}', 0, 0, 0, 0, ${date}, 1);
    INSERT INTO chat_message_join VALUES(1,1),(1,2);`]);
  const [chat] = await getMessages(db);
  assert.equal(chat.text, 'second');
  assert.equal(chat.unread, true);
  assert.ok(Math.abs(chat.ts - Date.now()) < 60000);
  assert.deepEqual((await readThread(1, db)).map((m) => [m.text, m.mine]), [['first', true], ['second', false]]);
});

test('calendar: finds the join link wherever it is', () => {
  assert.equal(joinLink({ url: '', location: '', notes: 'Join: https://us02web.zoom.us/j/123?pwd=a>' }), 'https://us02web.zoom.us/j/123?pwd=a');
  assert.equal(joinLink({ url: '', location: 'https://meet.google.com/abc-defg-hij', notes: '' }), 'https://meet.google.com/abc-defg-hij');
  assert.equal(joinLink({ url: 'https://example.com', location: 'Room 4', notes: '' }), '');
});

test('weather: shapes a reply', () => {
  const w = shape({ current: { temperature_2m: 13.6, weather_code: 3 }, daily: { temperature_2m_max: [17.2], temperature_2m_min: [8], sunrise: ['2026-01-01T06:12'], sunset: ['2026-01-01T19:18'] }, hourly: { time: ['2026-01-01T00:00'], temperature_2m: [9.4], precipitation_probability: [null], weather_code: [1] } });
  assert.equal(w.now, 14);
  assert.equal(w.sunrise, 372);
  assert.equal(w.hours[0].rain, 0);
});

test('ai: counts each reply once, and Codex by difference', async () => {
  const home = tmp();
  const now = new Date().setHours(15, 0, 0, 0);
  const iso = (ms) => new Date(ms).toISOString();
  const reply = (id, out, ts) => JSON.stringify({ type: 'assistant', timestamp: iso(ts), message: { id, model: 'claude-opus-9-1', usage: { input_tokens: 10, output_tokens: out, cache_creation_input_tokens: 100, cache_read_input_tokens: 5000 } } });
  const a = path.join(home, '.claude/projects/p');
  fs.mkdirSync(a, { recursive: true });
  // Streamed twice in one file, copied into a second, plus a reply from yesterday.
  fs.writeFileSync(path.join(a, '1.jsonl'), [reply('m1', 1, now - 1000), reply('m1', 50, now - 1000), reply('m0', 5, now - 26 * 3600000), '{"half'].join('\n'));
  fs.writeFileSync(path.join(a, '2.jsonl'), reply('m1', 50, now - 1000));
  const c = path.join(home, '.codex/sessions/2026');
  fs.mkdirSync(c, { recursive: true });
  const count = (input, cached, output) => JSON.stringify({ timestamp: iso(now - 500), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output } }, rate_limits: { primary: { used_percent: 12, window_minutes: 300, resets_at: now / 1000 + 60 } } } });
  fs.writeFileSync(path.join(c, 'r.jsonl'), [JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-x' } }), count(100, 40, 10), count(100, 40, 10), count(300, 140, 30)].join('\n'));
  const r = await getAi({ home, now });
  assert.deepEqual(r.models.map((m) => [m.model, m.tokens]), [['gpt-x', 190], ['claude-opus-9-1', 160]]);
  assert.equal(r.today, 350);
  assert.equal(r.cachedToday, 5140);
  assert.equal(r.days.at(-2).tokens, 115);
  assert.equal(r.windows[0].label, 'Codex, 5 hours');
});

test('mac: battery and Wi-Fi output', () => {
  assert.deepEqual(parseBattery("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t82%; discharging; 4:10 remaining"), { percent: 82, charging: false });
  assert.equal(parseBattery(' -InternalBattery-0\t100%; charged; 0:00').charging, true);
  assert.equal(parseBattery("Now drawing from 'AC Power'"), null);
  assert.equal(parseWifiDevice('Hardware Port: Ethernet\nDevice: en0\n\nHardware Port: Wi-Fi\nDevice: en1\n'), 'en1');
});

test('store: keeps an unreadable file instead of losing it', () => {
  const f = path.join(tmp(), 's.json');
  fs.writeFileSync(f, '{broken');
  const s = new JsonFile(f, { a: 1 });
  assert.deepEqual(s.value, { a: 1 });
  s.set({ a: 2 });
  assert.equal(fs.readFileSync(`${f}.unreadable`, 'utf8'), '{broken');
  assert.deepEqual(new JsonFile(f, {}).value, { a: 2 });
});
