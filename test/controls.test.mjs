import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';

// The page's modules look for a window when they load, and mac.js for Electron; the logic under test needs neither.
globalThis.window = {};
globalThis.location = { hash: '#demo' };
const { latest, span, batteryLine, wifiLine, bluetoothLine, lengthTo, reach } = await import('../src/renderer/controls.js');
const { state } = await import('../src/renderer/state.js');
const { createMac, size, HOTKEYS } = await import('../src/renderer/systems/mac.js');

const require = createRequire(import.meta.url);
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'commander-controls-'));
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'electron' ? { app: { getPath: () => home }, nativeImage: {} } : load.call(this, name, ...rest); };
const mac = require('../src/main/sources/mac.js');
Module._load = load;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('a fast drag sends one change at a time and ends on the last', async () => {
  const sent = [], done = [];
  const go = latest(async (v) => { sent.push(v); await wait(15); return `ok ${v}`; }, (...a) => done.push(a));
  for (let v = 1; v <= 50; v++) go(v);
  await wait(60);
  assert.deepEqual(sent, [1, 50]);
  assert.deepEqual(done, [[50, null, 'ok 50']]);
});

test('a change that fails is reported once, unless a later one worked', async () => {
  const done = [];
  const go = latest(async (v) => { await wait(5); if (v < 0) throw new Error('no'); }, (v, err) => done.push([v, err?.message]));
  go(-1); go(2);
  await wait(30);
  go(-3);
  await wait(20);
  assert.deepEqual(done, [[2, undefined], [-3, 'no']]);
});

test('the arc is lit for exactly as much of its length as the volume', () => {
  for (const [share, x] of [[0, 0], [0.5, 0.5], [1, 1]]) { assert.ok(Math.abs(reach(share) - x) < 1e-6); assert.ok(Math.abs(lengthTo(x) - share) < 1e-6); }
  for (let v = 0; v <= 100; v++) assert.equal(Math.round(100 * lengthTo(reach(v / 100))), v); // pointing at the star changes nothing
  assert.ok(reach(0.2) < 0.2 && reach(0.8) > 0.8, 'it is steeper towards its feet');
});

test('what the glance says', () => {
  assert.equal(span(47), '47 min');
  assert.equal(span(250), '4 hr 10 min');
  assert.equal(span(120), '2 hr');
  assert.equal(batteryLine({ percent: 82, charging: false, left: 250, doing: 'draining' }), '4 hr 10 min left');
  assert.equal(batteryLine({ percent: 82, charging: false, left: null, doing: 'draining' }), '');
  assert.equal(batteryLine({ percent: 64, charging: true, left: 47, doing: 'charging' }), 'full in 47 min');
  assert.equal(batteryLine({ percent: 100, charging: true, left: null, doing: 'full' }), 'charged');
  assert.equal(batteryLine({ percent: 80, charging: true, left: null, doing: 'held' }), 'plugged in');
  assert.equal(batteryLine(null), '');
  assert.equal(wifiLine({ wifi: false, network: { up: true, name: 'Old' } }), 'Off');
  assert.equal(wifiLine({ wifi: true, network: { up: true, name: null } }), 'Connected');
  assert.equal(wifiLine({ wifi: true, network: { up: false, name: null } }), 'Not connected');
  assert.equal(bluetoothLine(undefined), 'Checking');
  assert.equal(bluetoothLine({ on: true, connected: [] }), 'On');
  assert.equal(bluetoothLine({ on: true, connected: [{ name: 'AirPods' }] }), 'AirPods');
  assert.equal(bluetoothLine({ on: true, connected: [{}, {}, {}] }), '3 connected');
});

test('mac: what the battery is doing', () => {
  const line = (rest) => mac.parsePower(`Now drawing from 'AC Power'\n -InternalBattery-0 (id=4653155)\t${rest} present: true`);
  assert.deepEqual(line('82%; discharging; 4:10 remaining'), { left: 250, doing: 'draining' });
  assert.deepEqual(line('82%; discharging; (no estimate)'), { left: null, doing: 'draining' });
  assert.deepEqual(line('95%; charging; 0:31 remaining'), { left: 31, doing: 'charging' });
  assert.deepEqual(line('99%; finishing charge; 0:05 remaining'), { left: 5, doing: 'charging' });
  assert.deepEqual(line('100%; charged; 0:00 remaining'), { left: null, doing: 'full' });
  assert.deepEqual(line('80%; AC attached; not charging'), { left: null, doing: 'held' });
});

test('mac: the network, with its name or without', () => {
  const summary = (name, up = 'TRUE') => `<dictionary> {\n  BSSID : <redacted>\n  IPv4 : <array> {\n    0 : <dictionary> {\n      ConfigMethod : DHCP\n    }\n  }\n  InterfaceType : WiFi\n  LinkStatusActive : ${up}\n  SSID : ${name}\n  Security : WPA2_PSK\n}\n`;
  assert.deepEqual(mac.parseNetwork(summary('Café 5 GHz')), { up: true, name: 'Café 5 GHz' });
  assert.deepEqual(mac.parseNetwork(summary('<redacted>')), { up: true, name: null });
  assert.deepEqual(mac.parseNetwork('<dictionary> {\n  LinkStatusActive : FALSE\n}\n'), { up: false, name: null });
  assert.deepEqual(mac.parseNetwork(''), { up: false, name: null });
});

test('mac: Bluetooth and what is connected', () => {
  const report = (state, connected) => JSON.stringify({ SPBluetoothDataType: [{ controller_properties: { controller_address: 'AA:BB', controller_state: state }, device_connected: connected, device_not_connected: [{ Old: {} }] }] });
  assert.deepEqual(mac.parseBluetooth(report('attrib_on', [{ 'Magic Keyboard': { device_minorType: 'Keyboard', device_batteryLevelMain: '85%' } }, { 'Someone’s AirPods': {} }])),
    { on: true, connected: [{ name: 'Magic Keyboard', kind: 'Keyboard' }, { name: 'Someone’s AirPods', kind: '' }] });
  assert.deepEqual(mac.parseBluetooth(report('attrib_off')), { on: false, connected: [] });
  assert.equal(mac.parseBluetooth('{"SPBluetoothDataType":[]}'), null);
});

test('mac: volume, focus and the song', () => {
  assert.deepEqual(mac.parseVolume('40,false\n'), { level: 40, muted: false });
  assert.equal(mac.parseVolume('missing value,missing value\n'), null);
  assert.equal(mac.parseFocus('{"data":[{"storeAssertionRecords":[{"assertionDetails":{}}]}]}'), true);
  assert.equal(mac.parseFocus('{"data":[{"storeInvalidationRecords":[{}]}]}'), false);
  assert.deepEqual(mac.parsePlaying('playing\x1fOne, two\x1fA & B\n'), { playing: true, title: 'One, two', artist: 'A & B' });
  assert.deepEqual(mac.parsePlaying('paused\x1f\x1f\n'), { playing: false, title: '', artist: '' });
});

test('mac: asking a player never opens it, and only known players and actions get through', async () => {
  const script = mac.player('com.apple.Music', 'playpause');
  assert.ok(script.indexOf('is not running then return') < script.indexOf('tell application'));
  await assert.rejects(mac.controls.music('Finder', 'look'), /can’t do that/);
  await assert.rejects(mac.controls.music('Music', 'quit'), /can’t do that/);
  await assert.rejects(mac.controls.music('constructor'), /can’t do that/);
});

test('mac: nothing that cannot be read is made up', { skip: process.platform === 'darwin' }, async () => {
  const s = await mac.systemStatus();
  for (const k of ['battery', 'volume', 'wifi', 'focus', 'music']) assert.equal(s[k], null, k);
});

test('disk sizes as macOS counts them', () => {
  assert.deepEqual(size(312.4e9), { n: '312', unit: 'GB' });
  assert.deepEqual(size(8.24e9), { n: '8.2', unit: 'GB' });
  assert.deepEqual(size(1.996e12), { n: '2', unit: 'TB' });
});

test('settings: a clear first step, then one quiet line, then what is stuck', () => {
  globalThis.document = { createElement: () => ({ style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, append() {} }) };
  const settings = createMac({ go() {} });
  state.settings = { services: [], searchEngine: 'google', assistant: 'claude', hotkey: 'Alt+Space' };
  assert.equal(settings.glance().stars.find((s) => s.text).item, 'mail'); // the only thing written out, and it matters most
  assert.equal(settings.glance().weight, 1);
  assert.equal(settings.items()[0].key, 'mail');
  assert.ok(settings.items().length <= 9);
  state.settings = { ...state.settings, mail: true, calendar: true, services: ['slack'] };
  state.system = { storage: { total: 500e9, free: 120e9 } };
  assert.equal(settings.glance().stars.length, 1); // one line, one star
  assert.equal(settings.glance().line, '2 not connected');
  assert.equal(settings.find(), 'messages'); // the name leads to what its line speaks of
  assert.ok(settings.glance().weight < 0.45 && !settings.glance().stars.some((s) => s.text)); // nothing to do, so one quiet line
  state.errors = { calendar: { code: 'calendar', message: 'x' } };
  assert.deepEqual(settings.glance().stars.filter((s) => s.text).map((s) => s.text), ['Calendar needs permission']);
  assert.ok(settings.glance().weight >= 0.6);
  assert.equal(settings.items().find((i) => i.key === 'calendar').note, 'Needs permission');
  assert.equal(settings.find(), 'calendar'); // so that is where Settings starts, unless something else was asked for
  assert.equal(settings.find('place'), 'place');
  // What's connected stands in its own dust, what's off or refused is dark, and only what is stuck is set large.
  const at = Object.fromEntries(settings.items().map((i) => [i.key, i]));
  assert.deepEqual(['mail', 'messages', 'place'].map((k) => [at[k].stars[0].v > 0.5, at[k].glow > 0]), [[true, true], [false, false], [false, false]]);
  assert.equal(at.calendar.glow, 0);
  // Everything that's stuck is named, not only the first.
  state.settings = { ...state.settings, messages: true };
  state.errors = { mail: { code: 'automation' }, messages: { code: 'full-disk' } };
  assert.equal(settings.glance().stars[0].text, 'Email and texts need permission');
  state.settings = { ...state.settings, messages: false };
  state.errors = { calendar: { code: 'calendar', message: 'x' } };
  assert.deepEqual(settings.items().filter((i) => i.loud).map((i) => i.key), ['calendar']);
  assert.ok(HOTKEYS['Alt+Space']);
});

test('settings: a panel names its own problem, whichever panel was open before', () => {
  const node = () => ({ kids: [], style: { setProperty() {} }, addEventListener() {}, setAttribute() {}, contains: () => false,
    append(...k) { this.kids.push(...k); }, replaceChildren(...k) { this.kids = k; }, get text() { return this.kids.map((k) => k.text ?? String(k)).join(' '); } });
  globalThis.document = { createElement: node, body: node(), activeElement: null };
  const settings = createMac({ go() {} });
  state.settings = { ...state.settings, mail: true, messages: true };
  state.errors = { mail: { code: 'automation', message: 'x' }, messages: { code: 'full-disk', message: 'x' } };
  for (const [key, title] of [['mail', 'Email needs'], ['messages', 'Texts need'], ['mail', 'Email needs']]) {
    const it = settings.items().find((i) => i.key === key);
    // app.js asks for the middle first, then says it has opened.
    const el = settings.centre(it);
    settings.open(it);
    assert.match(el.kids[0].text, new RegExp(`^${title} permission`));
  }
});
