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
    await p.clock.setFixedTime(new Date(new Date().setHours(13, 12, 0, 0)));
    await p.goto(`http://localhost:${srv.address().port}/`);
    await p.waitForSelector('body.ready');
    await p.waitForSelector('.galaxy', { state: 'attached' });
    await p.waitForTimeout(1500);
    const shot = (n) => p.screenshot({ path: `${out}/${w}-${n}.png` });
    // One flick: a push, then the glide a trackpad adds after the fingers lift. It keeps to the clock, as a
    // trackpad does, however long the page takes to draw.
    const flick = (dir) => p.evaluate(async (dir) => {
      let due = performance.now();
      for (const d of [8, 20, 34, 40, 38, 33, 28, 24, 20, 17, 14, 11, 8, 6, 4, 3, 2, 1]) {
        document.elementFromPoint(5, 5).dispatchEvent(new WheelEvent('wheel', { deltaY: dir * d, bubbles: true, cancelable: true }));
        due += 12;
        const wait = due - performance.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    }, dir);
    const at = () => p.evaluate(() => document.body.dataset.at);
    const top = () => p.evaluate(() => document.querySelector('.centre h2')?.textContent);
    await shot('home');
    await p.hover('[data-key="mail:m1"]'); await p.waitForTimeout(450); await shot('home-hover');
    await flick(1); await p.waitForTimeout(1500);
    if ((await at()) !== 'messages') throw new Error(`${w}: one flick opened ${await at()}`);
    await shot('messages-1');
    const first = await top();
    await flick(1); await p.waitForTimeout(700); await shot('messages-2');
    const second = await top();
    await flick(-1); await p.waitForTimeout(700);
    if (second === first || (await top()) !== first) throw new Error(`${w}: a flick each way went ${first}, ${second}, ${await top()}`);
    await p.click('.star[data-key="svc:slack"]'); await p.waitForTimeout(1200); await shot('messages-slack');
    await p.keyboard.press('Escape'); await p.waitForTimeout(1200); await shot('home-back');
    // Two flicks pass the first system without opening it.
    await flick(1); await flick(1); await p.waitForTimeout(1500);
    if ((await at()) !== 'day') throw new Error(`${w}: two flicks opened ${await at()}`);
    console.log(w, 'turning works');
  }));
  await b.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
