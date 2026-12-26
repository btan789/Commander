const { app, BrowserWindow, globalShortcut, ipcMain, shell, session, Menu, screen } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JsonFile, DEFAULTS } = require('./store');
const { SourceError } = require('./exec');
const { getWeather, findPlace } = require('./sources/weather');
const { getCalendar } = require('./sources/calendar');
const mail = require('./sources/mail');
const texts = require('./sources/messages');
const { getAi } = require('./sources/ai');
const mac = require('./sources/mac');
const takeover = require('./takeover');

const isMac = process.platform === 'darwin';
const demo = process.env.COMMANDER_DEMO === '1';
const PAGE = pathToFileURL(path.join(__dirname, '../renderer/index.html')).href;

app.setName('Commander');
if (process.env.COMMANDER_HOME) app.setPath('userData', process.env.COMMANDER_HOME);
if (!app.requestSingleInstanceLock()) app.exit();

let win;
let settings;
let topics;
let quitting = false;
const data = (name) => path.join(app.getPath('userData'), name);
const send = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };

/* ---------- live data ---------- */

const needMac = (fn) => () => {
  if (!isMac) throw new SourceError('mac-only', 'Only available on a Mac.');
  return fn();
};

const sources = {
  weather: { every: 15 * 60, get: () => getWeather(settings.value) },
  ai: { every: 60, get: () => getAi() },
  mail: { every: 60, on: () => settings.value.mail, get: needMac(mail.getMail) },
  messages: { every: 20, on: () => settings.value.messages, get: needMac(() => texts.getMessages()) },
  calendar: { every: 120, on: () => settings.value.calendar, get: needMac(() => getCalendar()) },
  running: { every: 4, get: needMac(mac.runningApps) },
  system: { every: 20, get: needMac(mac.systemStatus) },
  installed: { every: 600, get: needMac(mac.installedApps) },
};

async function refresh(key) {
  const s = sources[key];
  if (!s) return;
  if (s.busy) { s.again = true; return; }
  s.busy = true;
  s.last = Date.now();
  try {
    send('data', { key, value: s.on && !s.on() ? null : await s.get() });
  } catch (err) {
    if (!(err instanceof SourceError)) console.error(key, err);
    send('data', { key, error: { code: err.code || 'failed', message: err instanceof SourceError ? err.message : 'This didn’t load. Commander will try again shortly.' } });
  }
  s.busy = false;
  if (s.again) { s.again = false; refresh(key); }
}

function tick() {
  // Nothing to keep fresh while nobody can see it, except what drives unread counts.
  const visible = win?.isVisible();
  for (const [key, s] of Object.entries(sources)) {
    if (!visible && !['mail', 'messages', 'calendar'].includes(key)) continue;
    if (Date.now() - (s.last || 0) >= s.every * 1000) refresh(key);
  }
}

/* ---------- window ---------- */

function show() {
  if (!win) return;
  win.show();
  if (isMac) app.focus({ steal: true });
  win.focus();
  send('shown');
  tick();
}

function toggle() {
  if (win?.isVisible() && win.isFocused()) isMac ? app.hide() : win.hide();
  else show();
}

let hotkeyOk = true;
function bindHotkey() {
  globalShortcut.unregisterAll();
  try { hotkeyOk = globalShortcut.register(settings.value.hotkey, toggle); } catch { hotkeyOk = false; }
  return hotkeyOk;
}

function createWindow() {
  const area = screen.getPrimaryDisplay().bounds;
  win = new BrowserWindow({
    ...area,
    show: false,
    frame: false,
    hasShadow: false,
    backgroundColor: '#000000',
    title: 'Commander',
    webPreferences: { preload: path.join(__dirname, '../preload.js'), webviewTag: true, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  // Simple full screen covers the menu bar and Dock without moving to a separate Space,
  // so other apps open on top of Commander as if it were the desktop.
  if (isMac) win.setSimpleFullScreen(true);
  win.loadURL(PAGE + (demo ? '#demo' : ''));
  win.once('ready-to-show', show);
  win.on('close', (e) => { if (isMac && !quitting) { e.preventDefault(); app.hide(); } });
}

/* ---------- embedded pages ---------- */

const isWeb = (u) => /^https?:\/\//i.test(u);
const PARTITION = /^persist:(research|assistant|svc-[a-z]+)$/;

// Research and the assistant beside it, where Commander's own page keys work too.
const reads = (contents) => ['persist:research', 'persist:assistant'].some((p) => contents.session === session.fromPartition(p));
let escaped = 0;

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true });
    if (!isWeb(params.src) || !PARTITION.test(params.partition)) e.preventDefault();
  });
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url, disposition }) => {
      if (isWeb(url)) {
        if (contents.session === session.fromPartition('persist:research')) send('open-tab', { url, background: disposition === 'background-tab', from: contents.id });
        else shell.openExternal(url);
      }
      return { action: 'deny' };
    });
    contents.on('before-input-event', (_ev, input) => {
      // Keep Commander's own keys working while a web page has focus.
      if (input.type === 'keyDown' && (input.meta || input.control) && /^[1-5kwt]$/i.test(input.key) && (isMac ? input.meta : true)) {
        _ev.preventDefault();
        if (/[kt]/i.test(input.key)) win.webContents.focus();
        send('key', input.key.toLowerCase());
      } else if (input.type === 'keyDown' && (isMac ? input.meta : input.control) && !input.shift && !input.alt && /^[lnrs[\]]$/i.test(input.key) && reads(contents)) {
        _ev.preventDefault();
        if (/[ln]/i.test(input.key)) win.webContents.focus();
        send('key', input.key.toLowerCase());
      } else if (input.type === 'keyDown' && input.key === 'Escape' && !input.isAutoRepeat) {
        // The page always gets its Escape. A second one straight after leaves the page.
        const twice = Date.now() - escaped < 700;
        escaped = twice ? 0 : Date.now();
        if (twice) win.webContents.focus();
        send('key', twice ? 'escape' : 'escape?');
      }
    });
  } else {
    contents.on('will-navigate', (e) => e.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }
});

const prepared = new WeakSet();
app.on('session-created', (ses) => {
  if (prepared.has(ses)) return;
  prepared.add(ses);
  // Several chat services refuse to load when they see "Electron" in the browser name.
  ses.setUserAgent(ses.getUserAgent().replace(/ (Electron|Commander|commander)\/\S+/g, ''));
  const ok = new Set(['fullscreen', 'clipboard-sanitized-write', 'notifications']);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(ok.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => ok.has(perm));
});

/* ---------- calls from the interface ---------- */

const PANES = {
  'automation': 'Privacy_Automation', 'full-disk': 'Privacy_AllFiles', 'calendar': 'Privacy_Calendars',
};

async function changeSettings(patch) {
  const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => k in DEFAULTS));
  if (isMac && 'takeover' in allowed) {
    if (allowed.takeover) await takeover.apply(data('dock-before.json'));
    else await takeover.restore(data('dock-before.json'));
  }
  if ('openAtLogin' in allowed && isMac) app.setLoginItemSettings({ openAtLogin: !!allowed.openAtLogin });
  const before = settings.value.hotkey;
  settings.set({ ...settings.value, ...allowed });
  if ('hotkey' in allowed && !bindHotkey()) {
    settings.set({ ...settings.value, hotkey: before });
    bindHotkey();
    throw new Error('Another app is using that shortcut. Pick a different one.');
  }
  if (allowed.calendar && isMac) getCalendar({ days: 1, ask: true }).catch(() => {}).then(() => refresh('calendar'));
  // The calendar is read once macOS has had its answer, just above.
  for (const k of ['mail', 'messages', 'calendar']) if (k in allowed && !(k === 'calendar' && allowed.calendar && isMac)) refresh(k);
  if ('place' in allowed || 'units' in allowed) refresh('weather');
  return settings.value;
}

const api = {
  boot: () => ({ settings: settings.value, topics: topics.value, isMac, version: app.getVersion() }),
  loaded: () => { for (const k of Object.keys(sources)) refresh(k); },
  refresh,
  settings: changeSettings,
  topics: (list) => { if (Array.isArray(list)) topics.set(list); },
  findPlace,
  readMail: mail.readMail,
  markRead: (id) => mail.markRead(id).then(() => refresh('mail')),
  replyMail: mail.replyMail,
  readThread: (id) => texts.readThread(id),
  sendMessage: (guid, text) => texts.sendMessage(guid, text).then(() => refresh('messages')),
  openApp: mac.openApp,
  showApp: (p) => { if (typeof p === 'string' && p.endsWith('.app') && path.isAbsolute(p)) shell.showItemInFolder(p); },
  quitApp: (pid) => mac.quitApp(pid).then(() => setTimeout(() => refresh('running'), 600)),
  findFiles: (q) => (isMac ? mac.findFiles(q) : []),
  openFile: async (p) => { const err = await shell.openPath(p); if (err) throw new Error(err); },
  openUrl: (u) => { if (isWeb(u)) return shell.openExternal(u); },
  openPane: (code) => { if (Object.hasOwn(mac.PANES, code)) return shell.openExternal(mac.PANES[code]); if (Object.hasOwn(PANES, code)) return shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${PANES[code]}`); },
  ...mac.controls,
  hide: () => (isMac ? app.hide() : win.hide()),
  quit: () => app.quit(),
};

ipcMain.handle('call', async (e, name, ...args) => {
  // Only Commander's own page may call in, never a web page shown inside it.
  if (e.sender !== win?.webContents || e.senderFrame !== win.webContents.mainFrame || !Object.hasOwn(api, name)) return { error: 'Not allowed' };
  try {
    return { value: await api[name](...args) };
  } catch (err) {
    if (!(err instanceof SourceError)) console.error(name, err);
    return { error: err.message, code: err.code };
  }
});

/* ---------- life cycle ---------- */

app.whenReady().then(async () => {
  settings = new JsonFile(data('settings.json'), { ...DEFAULTS });
  settings.value = { ...DEFAULTS, ...settings.value };
  topics = new JsonFile(data('research.json'), []);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
  ]));
  createWindow();
  bindHotkey();
  if (isMac && !demo) {
    const file = data('dock-before.json');
    // Also cleans up after a crash.
    (settings.value.takeover ? takeover.apply(file) : takeover.restore(file)).catch((err) => console.error('takeover', err));
  }
  if (!demo) setInterval(tick, 2000);
});

app.on('second-instance', show);
app.on('activate', show);
app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  if (!isMac || demo) return;
  e.preventDefault();
  takeover.restore(data('dock-before.json')).catch((err) => console.error('restore', err)).finally(() => app.quit());
});
