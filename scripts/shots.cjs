// Screenshots of the interface on sample data: node scripts/shots.cjs <out-dir>
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '../src/renderer');
const out = process.argv[2] || 'dist/shots';
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = http.createServer((q, r) => {
    const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': type[path.extname(f)] || 'text/plain' }); r.end(b); } });
  }).listen(0);
  const b = await chromium.launch();
  for (const [w, h] of [[1440, 900], [1920, 1080], [1280, 720]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
    p.on('pageerror', (e) => console.log('error:', e.message));
    await p.clock.install({ time: new Date(new Date().setHours(13, 12, 0, 0)) });
    await p.goto(`http://localhost:${srv.address().port}/`);
    await p.waitForSelector('body.ready');
    await p.clock.runFor(2500);
    const shot = (n) => p.screenshot({ path: `${out}/${w}-${n}.png` });
    await shot('home');
    if (w !== 1440) continue;
    await p.locator('[data-key="mail:m1"]').first().hover(); await p.clock.runFor(300); await shot('hover');
    await p.mouse.move(5, 5);
    await p.fill('.core .ask', 'pri'); await p.clock.runFor(500); await shot('ask');
    await p.keyboard.press('Escape');
    for (const [k, n] of [['2', 'messages'], ['3', 'day'], ['4', 'research'], ['5', 'ai'], [',', 'settings']]) {
      await p.keyboard.press(`Control+${k}`); await p.clock.runFor(1200);
      if (n === 'messages') { await p.click('.comms .list [data-key="mail:m1"]'); await p.clock.runFor(300); }
      await shot(n);
    }
    await p.keyboard.press('Control+1'); await p.clock.runFor(1200);
    await p.click('[data-key="app-all"]'); await p.clock.runFor(300); await shot('apps');
    await p.keyboard.press('Escape'); await p.click('.corner .status'); await p.clock.runFor(300); await shot('controls');
  }
  await b.close(); srv.close();
})();
