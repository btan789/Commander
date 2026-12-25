// Starts the real app with empty settings and checks that it works on this machine.
// On a Mac this also hides the Dock and menu bar for a moment, then checks they were put back.
//   npx electron scripts/check.js <out-dir>
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const out = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('-')) || 'dist/check');
fs.mkdirSync(out, { recursive: true });
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'commander-check-'));
process.env.COMMANDER_HOME = home;
fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ setupDone: true, hotkey: 'Control+Alt+F12' }));

const { app, BrowserWindow, webContents } = require('electron');
require('../src/main/main.js');
const isMac = process.platform === 'darwin';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const say = (ok, name, detail = '') => { if (!ok) failed++; console.log(`::${ok ? 'notice' : 'error'} title=${ok ? 'pass' : 'FAIL'}::${name} ${detail}`); };
async function step(name, fn) {
  try { say(true, name, JSON.stringify(await fn()) || ''); } catch (err) { say(false, name, String(err.message || err).split('\n').slice(0, 3).join(' | ')); }
}
const must = (v, why) => { if (!v) throw new Error(why); return v; };

app.whenReady().then(async () => {
  await wait(6000);
  const win = BrowserWindow.getAllWindows()[0];
  const js = (s) => win.webContents.executeJavaScript(s);
  const shot = async (n) => fs.writeFileSync(path.join(out, `${n}.png`), (await win.webContents.capturePage()).toPNG());

  await step('starts at home', async () => must((await js('document.body.classList.contains("ready") && document.body.dataset.at')) === 'home', 'not ready') && win.getBounds());
  await shot('home');
  await step('no sample data in the real app', async () => must(!(await js('document.body.innerText')).includes('Priya'), 'sample data shown') && true);
  await step('page cannot reach Node', async () => must((await js('typeof require + typeof process')) === 'undefinedundefined', 'exposed') && true);
  await step('searches the web beside notes', async () => {
    await js(`(() => { const i = document.querySelector('.core .ask'); i.focus(); i.value = 'https://github.com/electron'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); })()`);
    await wait(9000);
    const page = must(webContents.getAllWebContents().find((c) => c.getType() === 'webview'), 'no embedded page');
    const r = { title: page.getTitle(), node: await page.executeJavaScript('typeof require'), bridge: await page.executeJavaScript('typeof commander'), agent: page.getUserAgent().includes('Electron') };
    await shot('research');
    must(/github/i.test(r.title) && r.node === 'undefined' && r.bridge === 'undefined' && !r.agent, JSON.stringify(r));
    return r;
  });
  await step('keeps the topic', async () => { await wait(700); const t = JSON.parse(fs.readFileSync(path.join(home, 'research.json'), 'utf8')); return must(t.length === 1 && t[0].tabs.length === 1, JSON.stringify(t)) && t[0].title; });

  if (isMac) {
    const mac = require('../src/main/sources/mac');
    const takeover = require('../src/main/takeover');
    await step('lists open apps', async () => must(await mac.runningApps(), 'none').map((a) => `${a.name}${a.icon ? '' : ' (no icon)'}`));
    await step('lists installed apps', async () => { const a = await mac.installedApps(); must(a.length > 20, 'too few'); return { apps: a.length, withIcons: a.filter((x) => x.icon).length }; });
    await step('opens and quits an app', async () => {
      await mac.openApp('/System/Applications/Calculator.app'); await wait(4000);
      const c = must((await mac.runningApps()).find((a) => a.name === 'Calculator'), 'did not open');
      await mac.quitApp(c.pid); await wait(2500);
      must(!(await mac.runningApps()).some((a) => a.name === 'Calculator'), 'did not quit');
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
