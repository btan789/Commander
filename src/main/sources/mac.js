// Apps, files and system controls: what the Dock, Launchpad, Spotlight and Control Centre did.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, nativeImage } = require('electron');
const { run, applescript, jxa, explain, SourceError } = require('../exec');
const { JsonFile } = require('../store');

const APP_DIRS = ['/Applications', '/System/Applications', '/System/Applications/Utilities', '/Applications/Utilities', path.join(os.homedir(), 'Applications')];

const icons = new Map();
async function icon(appPath) {
  if (!icons.has(appPath)) {
    let img = null;
    try { img = await nativeImage.createThumbnailFromPath(appPath, { width: 128, height: 128 }); } catch { /* fall back */ }
    if (!img || img.isEmpty()) try { img = await app.getFileIcon(appPath, { size: 'normal' }); } catch { /* letter disc */ }
    icons.set(appPath, img && !img.isEmpty() ? img.toDataURL() : '');
  }
  return icons.get(appPath);
}

// Apps in a folder, and in the folders inside it, where Adobe and others keep theirs.
function findApps(dirs) {
  const found = new Map();
  const look = (dir, inside) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.name.startsWith('.') || /^uninstall /i.test(e.name)) continue;
      if (!e.name.endsWith('.app')) { if (!inside && e.isDirectory()) look(p, true); }
      else if (!inside || !found.has(e.name)) found.set(e.name, p);
    }
  };
  for (const dir of dirs) look(dir, false);
  return found;
}

// All the Info.plist files in one go: they come in two formats, and the Mac reads both.
const ABOUT = `
ObjC.import('Foundation');
function run(argv) {
  return JSON.stringify(argv.map((p) => {
    const d = $.NSDictionary.dictionaryWithContentsOfFile(p + '/Contents/Info.plist');
    const read = (k) => { try { return ObjC.unwrap(d.objectForKey(k)); } catch (e) { return null; } };
    return [read('CFBundleIdentifier'), read('LSApplicationCategoryType')];
  }));
}`;
const parseAbout = (row) => {
  const [id, category] = (Array.isArray(row) ? row : []).map((v) => (typeof v === 'string' ? v.trim() : ''));
  return { id: id || '', category: /^public\.app-category\.[\w-]+$/.test(category) ? category : '' };
};

const about = new Map(); // app path -> { at, id, category }, read again only when the app changes
async function details(paths, read = (list) => jxa(ABOUT, list)) {
  const at = await Promise.all(paths.map((p) => fs.promises.stat(path.join(p, 'Contents/Info.plist')).then((s) => s.mtimeMs, () => 0)));
  const stale = paths.map((p, i) => [p, at[i]]).filter(([p, t]) => about.get(p)?.at !== t);
  if (stale.length) {
    // If this fails the apps are still listed, just not sorted, and it's tried again next time.
    const rows = await read(stale.map(([p]) => p)).catch(() => []);
    stale.forEach(([p, t], i) => { if (rows[i]) about.set(p, { at: t, ...parseAbout(rows[i]) }); });
  }
  return paths.map((p) => { const { id = '', category = '' } = about.get(p) || {}; return { id, category }; });
}

// Safari is listed in one place and runs from another, so apps are matched by where they really are.
const real = (p) => fs.promises.realpath(p).catch(() => p);
let listed = new Map(); // real path -> the path it's listed under

async function installedApps() {
  const found = findApps(APP_DIRS);
  found.set('Finder.app', '/System/Library/CoreServices/Finder.app');
  found.delete('Commander.app');
  const paths = [...found.values()];
  listed = new Map(await Promise.all(paths.map(async (p) => [await real(p), p])));
  const more = await details(paths);
  const list = await Promise.all([...found].map(async ([n, p], i) => ({ name: n.slice(0, -4), path: p, ...more[i], icon: await icon(p) })));
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

const RUNNING = `
ObjC.import('AppKit');
function run() {
  const list = $.NSWorkspace.sharedWorkspace.runningApplications, out = [];
  for (let i = 0; i < Number(list.count); i++) {
    const a = list.objectAtIndex(i);
    if (Number(a.activationPolicy) !== 0) continue;
    try { out.push({ pid: Number(a.processIdentifier), name: ObjC.unwrap(a.localizedName), path: ObjC.unwrap(a.bundleURL.path) }); } catch (e) {}
  }
  return JSON.stringify(out);
}`;

async function runningApps() {
  const list = (await jxa(RUNNING)).filter((a) => a.path && a.pid !== process.pid && a.name !== 'Commander' && a.name !== 'Electron');
  const paths = await Promise.all(list.map(async (a) => listed.get(await real(a.path)) || a.path));
  const more = await details(paths);
  return Promise.all(list.map(async (a, i) => ({ ...a, path: paths[i], ...more[i], icon: await icon(paths[i]) })));
}

async function openApp(p) {
  if (typeof p !== 'string' || !p.endsWith('.app') || !path.isAbsolute(p) || path.normalize(p) !== p) throw new Error('That isn’t an app.');
  await run('/usr/bin/open', ['-a', p]).catch(() => { throw new Error(`${path.basename(p, '.app')} didn’t open.`); });
}

const QUIT = `
ObjC.import('AppKit');
function run(argv) {
  const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(argv[0]));
  return JSON.stringify(!!a.terminate);
}`;
async function quitApp(pid) {
  if (!Number.isInteger(pid) || pid < 2) throw new Error('That app isn’t open.');
  return jxa(QUIT, [pid]);
}

async function findFiles(q) {
  if (q.trim().length < 3) return [];
  const out = await run('/usr/bin/mdfind', ['-onlyin', os.homedir(), '-name', q.trim()], { timeout: 4000 }).catch(() => '');
  return out.split('\n').filter((p) => p && !p.includes('/Library/') && !p.includes('/node_modules/') && !p.includes('/.')).slice(0, 5)
    .map((p) => ({ path: p, name: path.basename(p), folder: path.dirname(p).replace(os.homedir(), '~') }));
}

const parseBattery = (s) => {
  const m = s.match(/(\d+)%;\s*([^;]+)/);
  return m ? { percent: Number(m[1]), charging: /^(charging|charged|finishing charge|AC attached)/i.test(m[2]) } : null;
};
// Minutes until empty or full, and what the battery is doing.
const parsePower = (s) => {
  const t = s.match(/(\d+):(\d\d) remaining/), left = t ? Number(t[1]) * 60 + Number(t[2]) : 0;
  const doing = /%;\s*(charged|AC attached|(?:finishing )?charg|discharging)/i.exec(s)?.[1].toLowerCase() || '';
  return { left: left || null, doing: doing === 'charged' ? 'full' : doing === 'ac attached' ? 'held' : /charg$/.test(doing) ? 'charging' : 'draining' };
};
const parseWifiDevice = (s) => (s.match(/Hardware Port: Wi-Fi\nDevice: (\w+)/) || [])[1] || null;
// Recent versions of macOS replace the network's name with <redacted> unless an app may see your location.
const parseNetwork = (s) => {
  const name = (s.match(/^\s*SSID : (.+)$/m) || [])[1]?.trim();
  return { up: /LinkStatusActive : TRUE/.test(s), name: name && name !== '<redacted>' ? name : null };
};
const parseBluetooth = (json) => {
  const all = JSON.parse(json).SPBluetoothDataType?.[0], c = all?.controller_properties;
  if (!c) return null;
  return { on: c.controller_state === 'attrib_on',
    connected: (all.device_connected || []).flatMap((d) => Object.entries(d).map(([name, x]) => ({ name, kind: x.device_minorType || '' }))) };
};
const parseVolume = (s) => {
  const [level, muted] = s.trim().split(',');
  return /^\d+$/.test(level) ? { level: Number(level), muted: muted === 'true' } : null;
};
// Whether any Focus is on, from the file macOS keeps it in.
const parseFocus = (json) => (JSON.parse(json).data || []).some((d) => d.storeAssertionRecords?.length > 0);
const parsePlaying = (s) => {
  const [doing, title = '', artist = ''] = s.replace(/\n$/, '').split('\x1f');
  return { playing: doing === 'playing', title, artist };
};

/* ---------- what's playing ---------- */

const PLAYERS = { Music: 'com.apple.Music', Spotify: 'com.spotify.client' };
const PLAY = { look: '', toggle: 'playpause', next: 'next track', back: 'previous track' };
// macOS asks before one app may read another, and it should only ask when a button was pressed.
// So each player is left alone until it has been connected by hand in this build of Commander.
let allowed;
const build = () => { try { return `${process.execPath} ${fs.statSync(process.execPath).mtimeMs}`; } catch { return process.execPath; } };
const may = () => (allowed ||= new JsonFile(path.join(app.getPath('userData'), 'players.json'), {}));
const allow = (name, yes) => { if ((may().value[name] === build()) !== yes) may().set({ ...may().value, [name]: yes ? build() : null }); };

// "is running" never opens the app, and is checked again inside the script in case it has just been closed.
const player = (id, what) => `
if application id "${id}" is not running then return ""
tell application id "${id}"
  ${what && `${what}\n  delay 0.3`}
  set doing to "paused"
  if player state is playing then set doing to "playing"
  set songName to ""
  set songArtist to ""
  try
    set songName to name of current track
    set songArtist to artist of current track
  end try
end tell
return doing & (character id 31) & songName & (character id 31) & songArtist`;

let lastPlayer = '';
async function playing() {
  const open = (await run('/usr/bin/pgrep', ['-lx', 'Music|Spotify']).catch(() => '')).split('\n').map((l) => l.replace(/^\d+\s+/, '').trim());
  const found = await Promise.all(Object.keys(PLAYERS).filter((n) => open.includes(n)).map(async (name) => {
    if (may().value[name] !== build()) return { app: name, ready: false };
    try { return { app: name, ready: true, ...parsePlaying(await applescript(player(PLAYERS[name], ''), [], { timeout: 4000 })) }; }
    catch (err) { if (explain(err, name).code === 'automation') allow(name, false); return { app: name, ready: false }; }
  }));
  const best = found.find((p) => p.playing) || found.find((p) => p.app === lastPlayer) || found.find((p) => p.title) || found[0] || null;
  if (best) lastPlayer = best.app;
  return best;
}

async function music(name, action = 'look') {
  if (!Object.hasOwn(PLAYERS, name) || !Object.hasOwn(PLAY, action)) throw new Error('Commander can’t do that.');
  let out;
  try { out = await applescript(player(PLAYERS[name], PLAY[action]), [], ASKED); } catch (err) { throw explain(err, name); }
  allow(name, true);
  if (!out.trim()) return did('music', null);
  lastPlayer = name;
  return did('music', { app: name, ready: true, ...parsePlaying(out) });
}

/* ---------- reading the controls ---------- */

// After a press, macOS may show a question first; wait for the answer.
const ASKED = { timeout: 120000 };

// A reading that began before something was changed here would show the old value, so changes win over it.
let changes = 0;
const changed = new Map();
const did = (key, value) => { changed.set(key, [++changes, value]); return value; };

// Slow to read and slow to change, so it's read in the background and now and then.
const BLUETOOTH_EVERY = 90000;
let bluetooth, bluetoothAt = 0;
async function readBluetooth() {
  bluetoothAt = Date.now();
  try { bluetooth = parseBluetooth(await run('/usr/sbin/system_profiler', ['SPBluetoothDataType', '-json'])); } catch { bluetooth ??= null; }
  return bluetooth;
}

// The same figure Finder shows, which counts space macOS can clear by itself.
const SPACE = `
ObjC.import('Foundation');
function run(argv) {
  const keys = ['NSURLVolumeTotalCapacityKey', 'NSURLVolumeAvailableCapacityForImportantUsageKey'];
  const v = ObjC.deepUnwrap($.NSURL.fileURLWithPath(argv[0]).resourceValuesForKeysError($(keys), $()));
  return JSON.stringify({ total: Number(v[keys[0]]), free: Number(v[keys[1]]) });
}`;
let space = null, spaceAt = 0;
async function storage() {
  if (Date.now() - spaceAt < 600000) return space;
  spaceAt = Date.now();
  const seen = await jxa(SPACE, [os.homedir()]).catch(() => null);
  if (seen?.total > 0 && seen.free > 0) return (space = seen);
  try { const d = await fs.promises.statfs(os.homedir()); space = { total: d.blocks * d.bsize, free: d.bavail * d.bsize }; } catch { /* leave it out */ }
  return space;
}

let wifiDevice;
async function systemStatus() {
  const before = changes;
  if (wifiDevice === undefined) wifiDevice = parseWifiDevice(await run('/usr/sbin/networksetup', ['-listallhardwareports']).catch(() => ''));
  if (Date.now() - bluetoothAt > BLUETOOTH_EVERY) readBluetooth();
  const [batt, vol, wifi, net, dark, focus, tune, disk] = await Promise.all([
    run('/usr/bin/pmset', ['-g', 'batt']).catch(() => ''),
    applescript('set v to get volume settings\nreturn ((output volume of v) as text) & "," & (output muted of v)').catch(() => ''),
    wifiDevice ? run('/usr/sbin/networksetup', ['-getairportpower', wifiDevice]).catch(() => '') : '',
    wifiDevice ? run('/usr/sbin/ipconfig', ['getsummary', wifiDevice]).catch(() => '') : '',
    run('/usr/bin/defaults', ['read', '-g', 'AppleInterfaceStyle']).catch(() => ''),
    // Only readable with Full Disk Access; without it, macOS refuses quietly.
    fs.promises.readFile(path.join(os.homedir(), 'Library/DoNotDisturb/DB/Assertions.json'), 'utf8').then(parseFocus).catch(() => null),
    playing().catch(() => null),
    storage(),
  ]);
  const battery = /InternalBattery/.test(batt) ? parseBattery(batt) : null;
  const now = {
    battery: battery && { ...battery, ...parsePower(batt) },
    volume: parseVolume(vol),
    wifi: wifiDevice ? /: On/.test(wifi) : null,
    network: parseNetwork(net),
    bluetooth, // left out until it has been read once
    dark: /Dark/.test(dark),
    focus,
    music: tune,
    storage: disk,
  };
  for (const [key, [n, value]] of changed) if (n > before) now[key] = value;
  return now;
}

/* ---------- changing them ---------- */

const percent = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
const setVolume = async (n) => {
  await applescript('on run argv\nset volume output volume ((item 1 of argv) as integer)\nset volume output muted false\nend run', [percent(n)]);
  did('volume', { level: percent(n), muted: false });
};
const setMuted = async (on) => {
  await applescript(`set volume output muted ${on ? 'true' : 'false'}\nset v to get volume settings\nreturn ((output volume of v) as text) & "," & (output muted of v)`).then((s) => did('volume', parseVolume(s)));
};
const setWifi = async (on) => {
  if (!wifiDevice) throw new Error('This Mac has no Wi-Fi.');
  await run('/usr/sbin/networksetup', ['-setairportpower', wifiDevice, on ? 'on' : 'off']).catch(() => {});
  // Some Macs only let an administrator switch it, and this command doesn't always say so.
  for (let i = 0; i < 3; i++) {
    if (/: On/.test(await run('/usr/sbin/networksetup', ['-getairportpower', wifiDevice]).catch(() => '')) === !!on) return did('wifi', !!on);
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('macOS didn’t let Commander switch Wi-Fi.');
};
const setDark = async (on) => {
  await applescript(`tell application "System Events" to tell appearance preferences to set dark mode to ${on ? 'true' : 'false'}`, [], ASKED).catch((e) => { throw explain(e, 'System Events'); });
  did('dark', !!on);
};

// macOS has no command for this, only a function its own menu uses.
const SWITCH_BLUETOOTH = `
ObjC.import('IOBluetooth');
ObjC.bindFunction('IOBluetoothPreferenceSetControllerPowerState', ['void', ['int']]);
function run(argv) {
  $.IOBluetoothPreferenceSetControllerPowerState(argv[0] === 'on' ? 1 : 0);
  delay(0.5);
  return 'true';
}`;
async function setBluetooth(on) {
  await jxa(SWITCH_BLUETOOTH, [on ? 'on' : 'off'], ASKED).catch(() => {});
  // It says nothing when it's refused, so look.
  for (let i = 0; i < 4; i++) {
    const now = await readBluetooth();
    if (now?.on === !!on) return did('bluetooth', now);
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new SourceError('bluetooth', 'macOS didn’t let Commander switch Bluetooth. You can switch it in System Settings.');
}

const keys = (what, does) => applescript(`tell application "System Events" to ${what}`, [], ASKED).catch((err) => {
  if (/1002|-1719|-25211|not allowed to send keystrokes|assistive access/i.test(err.message)) throw new SourceError('accessibility', `To ${does}, turn on Commander in System Settings, under Privacy & Security, Accessibility.`);
  throw explain(err, 'System Events');
});

// One step, as the brightness keys take. The display's own function needs no permission; pressing the keys does.
const BRIGHTNESS = `
ObjC.import('AppKit');
$.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/DisplayServices.framework').load;
ObjC.bindFunction('DisplayServicesCanChangeBrightness', ['bool', ['unsigned int']]);
ObjC.bindFunction('DisplayServicesGetBrightness', ['int', ['unsigned int', 'float *']]);
ObjC.bindFunction('DisplayServicesSetBrightness', ['int', ['unsigned int', 'float']]);
function run(argv) {
  const screens = $.NSScreen.screens;
  let can = false;
  for (let i = 0; i < Number(screens.count); i++) {
    const id = Number(ObjC.unwrap(screens.objectAtIndex(i).deviceDescription.objectForKey('NSScreenNumber')));
    if (!$.DisplayServicesCanChangeBrightness(id)) continue;
    can = true;
    const at = Ref();
    if (Number($.DisplayServicesGetBrightness(id, at)) !== 0) continue;
    const now = Number(at[0]);
    if (!(now > 0 && now <= 1)) continue;
    const to = Math.max(0.03, Math.min(1, now + Number(argv[0]) / 16));
    if (Number($.DisplayServicesSetBrightness(id, to)) === 0) return JSON.stringify({ level: to });
  }
  return JSON.stringify({ can });
}`;
async function brightness(way) {
  const up = Number(way) > 0;
  const r = await jxa(BRIGHTNESS, [up ? 1 : -1]).catch(() => ({ can: true }));
  if (r.level != null) return r.level;
  if (!r.can) throw new Error('This display has its own buttons for brightness.');
  await keys(`key code ${up ? 144 : 145}`, 'change the brightness');
}

// Only a shortcut may switch a Focus, so Commander runs one with this name.
async function doNotDisturb() {
  const names = (await run('/usr/bin/shortcuts', ['list']).catch(() => '')).split('\n').map((n) => n.trim());
  const name = names.find((n) => /^do not disturb$/i.test(n));
  if (!name) throw new SourceError('shortcut', 'There is no shortcut named Do Not Disturb yet.');
  await run('/usr/bin/shortcuts', ['run', name], ASKED);
}

const LOCK = `
ObjC.import('Foundation');
$.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/login.framework').load;
ObjC.bindFunction('SACLockScreenImmediate', ['int', []]);
function run() { return JSON.stringify(Number($.SACLockScreenImmediate())); }`;
async function lock() {
  const r = await jxa(LOCK).catch(() => -1);
  if (r !== 0) await keys('keystroke "q" using {control down, command down}', 'lock the screen');
}
const screenOff = () => run('/usr/bin/pmset', ['displaysleepnow']);
const sleep = () => run('/usr/bin/pmset', ['sleepnow']);
// Asked for through System Events, so every app gets to save first.
const power = (what) => applescript(`tell application "System Events" to ${what}`, [], ASKED).catch((e) => { throw explain(e, 'System Events'); });

// Everything the interface may call.
const controls = {
  setVolume, setMuted, setWifi, setDark, setBluetooth, brightness, doNotDisturb, music, lock, screenOff, sleep,
  restart: () => power('restart'), shutDown: () => power('shut down'),
};
const pane = (id) => `x-apple.systempreferences:com.apple.${id}`;
const PANES = {
  'accessibility': pane('preference.security?Privacy_Accessibility'), 'bluetooth': pane('BluetoothSettings'), 'storage': pane('settings.Storage'),
  'shortcut': 'shortcuts://create-shortcut',
};

module.exports = { installedApps, runningApps, openApp, quitApp, findFiles, findApps, details, parseAbout, systemStatus, controls, PANES, setVolume, setWifi, setDark, screenOff, sleep, parseBattery, parsePower, parseWifiDevice, parseNetwork, parseBluetooth, parseVolume, parseFocus, parsePlaying, player };
