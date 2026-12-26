// Starts the real app with empty settings and checks that it works on this machine.
// On a Mac this also hides the Dock and menu bar for a moment, then checks they were put back.
//   npx electron scripts/check.js <out-dir>
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const out = path.resolve(process.argv[process.argv.findIndex((a) => a.endsWith('check.js')) + 1] || 'dist/check');
fs.mkdirSync(out, { recursive: true });
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'commander-check-'));
process.env.COMMANDER_HOME = home;
fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ setupDone: true, hotkey: 'Control+Alt+F12' }));

const { app, BrowserWindow, webContents } = require('electron');
require('../src/main/main.js');
const isMac = process.platform === 'darwin';
// Without a graphics chip the galaxy is drawn in software, so the pictures show it.
if (!isMac) for (const [k, v] of [['use-angle', 'swiftshader'], ['enable-unsafe-swiftshader'], ['ignore-gpu-blocklist']]) app.commandLine.appendSwitch(k, v || '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const say = (ok, name, detail = '') => { if (!ok) failed++; console.log(`::${ok ? 'notice' : 'error'} title=${ok ? 'pass' : 'FAIL'}::${name} ${detail}`); };
async function step(name, fn) {
  try { say(true, name, JSON.stringify(await fn()) || ''); } catch (err) { say(false, name, String(err.message || err).split('\n').slice(0, 3).join(' | ')); }
}
// Wait for something to become true instead of pausing for a fixed time.
async function until(fn, why, ms = 12000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(why);
    await wait(150);
  }
}
process.on('uncaughtException', (err) => { console.error(err); app.exit(1); });
setTimeout(() => { console.error('Stopped after a minute'); app.exit(1); }, 60000);
const must = (v, why) => { if (!v) throw new Error(why); return v; };

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  const js = (s) => win.webContents.executeJavaScript(s);
  const shot = async (n) => fs.writeFileSync(path.join(out, `${n}.png`), (await win.webContents.capturePage()).toPNG());

  await step('starts at home', async () => { await until(async () => (await js('document.body.classList.contains("ready") && document.body.dataset.at')) === 'home', 'not ready'); return win.getBounds(); });
  await wait(2500); // the galaxy comes in
  await shot('home');
  await step('no sample data in the real app', async () => must(!(await js('document.body.innerText')).includes('Priya'), 'sample data shown') && true);
  await step('page cannot reach Node', async () => must((await js('typeof require + typeof process')) === 'undefinedundefined', 'exposed') && true);
  const top = '.pages .sheet.on';
  await step('opens a page from home, beside its notes', async () => {
    await js(`(() => { const i = document.querySelector('.core .ask'); i.focus(); i.value = 'https://github.com/electron'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); })()`);
    const page = await until(() => webContents.getAllWebContents().find((c) => c.getType() === 'webview'), 'no embedded page');
    await until(() => /github/i.test(page.getTitle()) && !page.isLoadingMainFrame(), 'page did not load', 20000);
    await until(() => js(`document.querySelector('${top}').classList.contains('ready') && document.body.dataset.at === 'research'`), 'page not shown');
    const r = { title: page.getTitle(), node: await page.executeJavaScript('typeof require + typeof process'), bridge: await page.executeJavaScript('typeof commander'), agent: page.getUserAgent().includes('Electron') };
    must(/github/i.test(r.title) && r.node === 'undefinedundefined' && r.bridge === 'undefined' && !r.agent, JSON.stringify(r));
    // What's selected in the page goes to the notes in one click.
    await page.executeJavaScript(`getSelection().selectAllChildren(document.querySelector('h1')); String(getSelection())`);
    await js(`document.querySelector('.seeking .main').click()`);
    await until(() => js(`/github\\.com\\/electron/.test(document.querySelector('.pad-text').textContent)`), 'not in the notes');
    await wait(900);
    await shot('research');
    return { ...r, notes: await js(`document.querySelector('.star[data-key^="notes:"] small').textContent`) };
  });
  await step('keeps the topic', async () => {
    const [t] = await until(() => { const l = JSON.parse(fs.readFileSync(path.join(home, 'research.json'), 'utf8')); return l.length === 1 && l[0].tabs.length === 1 && l[0].notes.includes('github.com/electron') && l; }, 'not saved');
    must(Object.keys(t).sort().join() === 'id,notes,tabs,title,updated', Object.keys(t).join());
    return t.title;
  });

  if (isMac) {
    const mac = require('../src/main/sources/mac');
    const takeover = require('../src/main/takeover');
    await step('lists open apps', async () => must(await mac.runningApps(), 'none').map((a) => `${a.name}${a.icon ? '' : ' (no icon)'}`));
    await step('lists installed apps', async () => { const a = await mac.installedApps(); must(a.length > 20, 'too few'); must(a.filter((x) => x.id).length > 20, 'no identifiers read'); return { apps: a.length, withIcons: a.filter((x) => x.icon).length, withCategory: a.filter((x) => x.category).length }; });
    await step('opens and quits an app', async () => {
      await mac.openApp('/System/Applications/Calculator.app'); 
      const c = await until(async () => (await mac.runningApps()).find((a) => a.name === 'Calculator'), 'did not open');
      await mac.quitApp(c.pid);
      await until(async () => !(await mac.runningApps()).some((a) => a.name === 'Calculator'), 'did not quit');
      return true;
    });
    await step('reads controls', () => mac.systemStatus());
    await step('reads the calendar', async () => { try { return (await require('../src/main/sources/calendar').getCalendar()).length; } catch (e) { must(e.code === 'calendar', e.message); return 'asks for permission'; } });
    await step('reads Messages', async () => { try { return (await require('../src/main/sources/messages').getMessages()).length; } catch (e) { must(e.code === 'full-disk', e.message); return 'asks for permission'; } });
    const dock = () => execFileSync('bash', ['-c', 'for k in autohide autohide-delay autohide-time-modifier; do defaults read com.apple.dock $k 2>/dev/null || echo unset; done; osascript -e \'tell application "System Events" to get autohide menu bar of dock preferences\'']).toString().trim().split('\n').join(',');
    await step('hides the Dock and menu bar, then restores them', async () => {
      const file = path.join(home, 'dock-before.json');
      const before = dock();
      await takeover.apply(file); await wait(2500);
      const during = dock();
      execFileSync('screencapture', ['-x', path.join(out, 'screen.png')]);
      await takeover.restore(file); await wait(1500);
      const after = dock();
      must(during === '1,1000,0,true' && after === before, JSON.stringify({ before, during, after }));
      return { before, during, after };
    });
    await step('reads weather', async () => { const w = require('../src/main/sources/weather'); const [p] = await w.findPlace('Sydney'); const r = await w.getWeather({ place: p, units: 'celsius' }); return { place: p.name, now: r.now, hours: r.hours.length }; });
  }
  console.log(failed ? `${failed} failed` : 'All checks passed');
  setTimeout(() => app.exit(failed ? 1 : 0), 300);
});
