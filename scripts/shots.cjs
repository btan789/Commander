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
  await Promise.all([[1440, 900], [1920, 1080], [1280, 720]].map(async ([w, h]) => {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    p.setDefaultTimeout(8000);
    p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
    p.on('pageerror', (e) => console.log('error:', e.stack));
    await p.clock.install({ time: new Date(new Date().setHours(13, 12, 0, 0)) });
    await p.goto(`http://localhost:${srv.address().port}/`);
    await p.waitForSelector('body.ready');
    await p.clock.runFor(1500);
    const shot = (n) => p.screenshot({ path: `${out}/${w}-${n}.png` });
    const spin = async (n) => { await p.mouse.move(20, h - 20); for (let i = 0; i < Math.abs(n) * 2; i++) { await p.mouse.wheel(0, Math.sign(n) * 65); await p.clock.runFor(20); } };
    await shot('home');
    await p.hover('[data-key="mail:m1"]'); await p.clock.runFor(50); await shot('home-hover');
    await spin(1); await shot('home-turning'); await p.clock.runFor(520); await shot('flying'); await p.clock.runFor(1500);
    console.log(w, 'turning one place opened', await p.evaluate(() => document.body.dataset.at));
    await shot('messages-1');
    await spin(1); await p.clock.runFor(900); await shot('messages-2');
    await p.click('.star[data-key="svc:slack"]'); await p.clock.runFor(1200); await shot('messages-slack');
    await p.keyboard.press('Escape'); await p.clock.runFor(1200); await shot('home-back');
  }));
  await b.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
