// Apps, files and system controls: what the Dock, Launchpad, Spotlight and Control Centre did.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, nativeImage } = require('electron');
const { run, applescript, jxa, explain } = require('../exec');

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

async function installedApps() {
  const found = new Map();
  for (const dir of APP_DIRS) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) if (n.endsWith('.app') && !n.startsWith('.')) found.set(n, path.join(dir, n));
  }
  found.set('Finder.app', '/System/Library/CoreServices/Finder.app');
  const list = await Promise.all([...found].map(async ([n, p]) => ({ name: n.slice(0, -4), path: p, icon: await icon(p) })));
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
  return Promise.all(list.map(async (a) => ({ ...a, icon: await icon(a.path) })));
}

async function openApp(p) {
  if (typeof p !== 'string' || !p.endsWith('.app') || !path.isAbsolute(p)) throw new Error('That isn’t an app.');
  await run('/usr/bin/open', ['-a', p]);
}

const QUIT = `
ObjC.import('AppKit');
function run(argv) {
  const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(argv[0]));
  return JSON.stringify(!!a.terminate);
}`;
const quitApp = (pid) => jxa(QUIT, [Number(pid)]);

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
const parseWifiDevice = (s) => (s.match(/Hardware Port: Wi-Fi\nDevice: (\w+)/) || [])[1] || null;

let wifiDevice;
async function systemStatus() {
  if (wifiDevice === undefined) wifiDevice = parseWifiDevice(await run('/usr/sbin/networksetup', ['-listallhardwareports']).catch(() => ''));
  const [batt, vol, wifi, dark] = await Promise.all([
    run('/usr/bin/pmset', ['-g', 'batt']).catch(() => ''),
    applescript('set v to get volume settings\nreturn ((output volume of v) as text) & "," & (output muted of v)').catch(() => ''),
    wifiDevice ? run('/usr/sbin/networksetup', ['-getairportpower', wifiDevice]).catch(() => '') : '',
    run('/usr/bin/defaults', ['read', '-g', 'AppleInterfaceStyle']).catch(() => ''),
  ]);
  const [level, muted] = vol.trim().split(',');
  return {
    battery: parseBattery(batt),
    volume: /^\d+$/.test(level) ? { level: Number(level), muted: muted === 'true' } : null,
    wifi: wifiDevice ? /: On/.test(wifi) : null,
    dark: /Dark/.test(dark),
  };
}

const setVolume = (n) => applescript('on run argv\nset volume output volume ((item 1 of argv) as integer)\nset volume output muted false\nend run', [Math.max(0, Math.min(100, Math.round(Number(n) || 0)))]);
const setWifi = (on) => wifiDevice && run('/usr/sbin/networksetup', ['-setairportpower', wifiDevice, on ? 'on' : 'off']);
const setDark = (on) => applescript(`tell application "System Events" to tell appearance preferences to set dark mode to ${on ? 'true' : 'false'}`).catch((e) => { throw explain(e, 'System Events'); });
const screenOff = () => run('/usr/bin/pmset', ['displaysleepnow']);
const sleep = () => run('/usr/bin/pmset', ['sleepnow']);

module.exports = { installedApps, runningApps, openApp, quitApp, findFiles, systemStatus, setVolume, setWifi, setDark, screenOff, sleep, parseBattery, parseWifiDevice };
