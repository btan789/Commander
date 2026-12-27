// Uses the interface as a person would, on sample data, and says what doesn't hold: node scripts/uses.cjs [part of a name]
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '../src/renderer');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const AREAS = ['messages', 'day', 'research', 'apps', 'mac', 'ai'];

const uses = {
  async 'a flick sideways turns, even over something that scrolls'({ open, flick, wait, top, p }) {
    await open('research');
    await p.mouse.move(720, 400);
    const was = await top();
    await flick(1); await wait(700);
    assert.notEqual(await top(), was);
  },
  async 'the keys that read a page read it'({ open, key, wait, p }) {
    await open('research');
    const down = () => p.evaluate(() => document.querySelector('.pages > .on .scroll').scrollTop);
    await key('PageDown'); await wait(500);
    assert.ok(await down() > 40);
    await key('Home'); await wait(500);
    assert.equal(await down(), 0);
  },
  async 'after a switch, arrows still turn and typing still searches'({ open, key, wait, top, p }) {
    await open('mac');
    await p.click('.settings [role=switch]'); await wait(300);
    const was = await top();
    await key('ArrowRight'); await wait(700);
    assert.notEqual(await top(), was);
    await key('s');
    assert.equal(await p.inputValue('#overlay input'), 's');
  },
  async 'Escape or typing lets go of a turn'({ key, wait, at, p }) {
    await key('ArrowRight'); await wait(100); await key('Escape'); await wait(1300);
    assert.equal(await at(), 'home');
    await key('ArrowRight'); await wait(100); await p.keyboard.type('sa'); await wait(1300);
    assert.deepEqual([await at(), await p.inputValue('#home .ask')], ['home', 'sa']);
  },
  async 'one press after another goes on to the next area, at any pace'({ key, wait, at }) {
    for (const pace of [120, 500, 700]) {
      for (let i = 0; i < 4; i++) { await key('ArrowRight'); await wait(pace); }
      await wait(1500);
      assert.equal(await at(), 'apps', `${pace} ms apart`);
      await key('Escape'); await wait(900);
    }
  },
  async 'the controls open for a pointer that rests on them, not one passing by, and close when it has gone'({ wait, p }) {
    const opened = () => p.locator('.pod.open').count();
    await p.mouse.move(500, 700);
    for (let x = 500; x <= 940; x += 11) { await p.mouse.move(x, 850); await wait(12); }
    for (let y = 880; y >= 500; y -= 11) { await p.mouse.move(700, y); await wait(12); }
    await wait(300);
    assert.equal(await opened(), 0, 'it opened for a pointer passing by');
    await p.mouse.move(720, 850, { steps: 4 }); await wait(500);
    assert.equal(await opened(), 1, 'resting on it did not open it');
    await p.mouse.move(980, 860, { steps: 20 }); await wait(900); // out along what has unfolded
    assert.equal(await opened(), 1, 'it closed on the way into it');
    await p.mouse.move(980, 600, { steps: 4 }); await wait(250);
    assert.equal(await opened(), 1, 'it closed at once');
    await p.mouse.move(980, 860, { steps: 4 }); await wait(900);
    assert.equal(await opened(), 1, 'coming back did not keep it open');
    await p.mouse.move(980, 500, { steps: 4 }); await wait(1000);
    assert.equal(await opened(), 0, 'it stayed when the pointer had gone');
    await p.mouse.click(720, 850); await wait(300);
    assert.equal(await opened(), 1, 'a press did not open it');
    await p.mouse.move(980, 500); await wait(1200);
    assert.equal(await opened(), 0, 'pressed, it stayed when the pointer had gone');
  },
  async 'opening moves nothing that was there, and a press meant to open it changes nothing'({ wait, p }) {
    const at = () => p.evaluate(() => ['.pod-rim', '.pod-rim i', '.level', '.i-charge'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [b.x, b.y].map(Math.round); }));
    const was = await at(), wifi = () => p.evaluate(async () => (await import('/state.js')).state.system.wifi);
    const mark = await p.locator('.i-wifi').nth(2).boundingBox();
    await p.mouse.move(mark.x + 8, mark.y + 4, { steps: 3 });
    await p.waitForSelector('.pod.open'); await p.mouse.down(); await p.mouse.up(); await wait(600);
    assert.equal(await wifi(), true);
    assert.deepEqual(await at(), was);
    await p.mouse.down(); await p.mouse.up(); await wait(200);
    assert.equal(await wifi(), false);
  },
  async 'the first press on a control counts, and the speaker does not even wait for it to open'({ wait, p }) {
    const now = () => p.evaluate(async () => { const s = (await import('/state.js')).state.system; return [s.wifi, s.volume.muted]; });
    const middle = async (at) => { const b = await p.locator(at).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const wifi = await middle('.bit.right .ball'), speaker = await middle('.bit.left .ball');
    await p.mouse.move(...wifi, { steps: 5 }); await wait(500); await p.mouse.down(); await p.mouse.up(); await wait(200);
    assert.deepEqual(await now(), [false, false], 'half a second after arriving, the press was lost');
    await p.mouse.move(980, 500); await wait(1200);
    await p.mouse.click(...speaker); await wait(200);
    assert.deepEqual(await now(), [false, true], 'a press on the closed speaker did not mute');
    await p.mouse.move(980, 500); await wait(1200);
    await p.mouse.dblclick(...speaker); await wait(200);
    assert.deepEqual(await now(), [false, false], 'pressed twice at once, it counted twice');
  },
  async 'only one name shows at a time, the pointer’s before the keyboard’s, and the battery says how long it lasts at once'({ key, wait, p }) {
    const names = () => p.evaluate(() => [...document.querySelectorAll('.pod-name, .music > :not(.two)')].filter((x) => !x.hidden && getComputedStyle(x).opacity > 0.05).map((x) => x.textContent.trim()));
    await p.mouse.move(720, 850, { steps: 4 }); await wait(900);
    assert.deepEqual(await names(), ['Clair de lune', 'Battery 4 hr 10 min left']);
    await p.click('.moon[aria-label^=Bluetooth]'); await wait(400); await key('Escape'); await wait(400);
    await p.mouse.move(720, 842, { steps: 4 }); await wait(500);
    assert.ok((await names()).every((n) => !/Bluetooth/.test(n)), (await names()).join(', '));
    await p.mouse.move(607, 842, { steps: 4 }); await wait(500);
    assert.deepEqual(await names(), ['Mute']);
  },
  async 'pressing Cancel twice changes nothing'({ wait, p }) {
    const now = () => p.evaluate(async () => { const s = (await import('/state.js')).state.system; return [s.wifi, s.bluetooth.on, s.focus]; });
    const was = await now();
    await p.mouse.move(720, 850, { steps: 4 }); await wait(500);
    await p.click('.moon[aria-label^=Bluetooth]'); await wait(400);
    const b = await p.locator('.pod .pill', { hasText: 'Cancel' }).boundingBox();
    for (const x of [0.2, 0.5, 0.8]) {
      await p.mouse.dblclick(b.x + b.width * x, b.y + b.height / 2); await wait(400);
      assert.equal(await p.locator('.pod.asks').count(), 0);
      await p.click('.moon[aria-label^=Bluetooth]'); await wait(400);
    }
    assert.deepEqual(await now(), was);
  },
  async 'the controls close when the keyboard leaves them'({ key, wait, p }) {
    await p.focus('.pod .glance'); await key('Enter'); await wait(300);
    for (let i = 0; i < 15 && !await p.evaluate(() => document.activeElement.matches('.ask')); i++) await key('Tab');
    await wait(400);
    assert.equal(await p.locator('.pod.open').count(), 0);
  },
  async 'the volume can be dragged and scrolled where it is, closed, opening or open'({ level, wait, p, at }) {
    const knob = await p.locator('.pod-rim i').boundingBox(), x = knob.x + knob.width / 2, y = knob.y + knob.height / 2;
    for (const [i, rested] of [0, 200, 700].entries()) {
      await p.mouse.move(720, 300); await wait(1200);
      await p.mouse.move(i ? 720 : x, y); await wait(rested);
      await p.mouse.down(); await p.mouse.move(x + 60, y, { steps: 6 }); await p.mouse.up(); await wait(200);
      const loud = await level();
      assert.ok(loud > 58 && loud < 72, `${loud}% after ${rested} ms`);
      for (let n = 0; n < 5; n++) { await p.mouse.wheel(0, 30); await wait(20); }
      await wait(200);
      assert.ok(await level() > loud);
    }
    assert.equal(await at(), 'home');
  },
  async 'the open controls leave the way home clear, and clicking away only closes them'({ open, wait, at, p }) {
    await open('day');
    await p.click('.pod .glance'); await wait(500);
    const home = await p.locator('.clockhome').boundingBox();
    assert.ok((await p.locator('.pod').boundingBox()).width <= 720, 'it is wider than half the screen');
    assert.ok(await p.evaluate(({ x, y, width, height }) => [0.02, 0.5, 0.98].every((k) => document.elementFromPoint(x + width / 2, y + height * k).className === 'clockhome'), home));
    for (const [x, y] of [[60, 450], [720, 300]]) {
      await p.mouse.click(x, y); await wait(700);
      assert.deepEqual([await at(), await p.locator('.pod.open').count()], ['day', 0]);
      await p.click('.pod .glance'); await wait(400);
    }
    await p.keyboard.press('Escape'); await wait(500);
    assert.deepEqual([await at(), await p.locator('.pod.open').count(), await p.locator(':focus-visible').count()], ['day', 0, 0]);
  },
  async 'the controls work from the keyboard, the ways of leaving last, and Escape goes back one step at a time'({ key, wait, p }) {
    const on = () => p.evaluate(() => document.activeElement.ariaLabel || document.activeElement.textContent);
    await p.focus('.pod .glance'); await key('Enter'); await wait(300);
    const been = [await on()];
    while (been.length < 12 && been.at(-1) !== 'Power') { await key('Tab'); been.push(await on()); }
    assert.deepEqual(been.map((s) => s.split(',')[0]), ['Volume', 'Mute', 'Previous song', 'Pause', 'Next song', 'Wi-Fi', 'Bluetooth', 'Do Not Disturb', 'Dark mode', 'Brighter', 'Dimmer', 'Power']);
    await key('Enter'); await wait(300);
    assert.equal(await on(), 'Sleep');
    await key('Tab'); await key('Tab'); await key('Enter'); await wait(300);
    assert.equal(await on(), 'Cancel');
    await key('Escape'); assert.equal(await on(), 'Restart');
    await key('Escape'); assert.equal(await on(), 'Power');
    await key('Escape'); await wait(300);
    assert.deepEqual([await on(), await p.locator('.pod.open').count()], [await p.locator('.glance').getAttribute('aria-label'), 0]);
  },
  async 'without a reading, the controls can still try again and put the Mac to sleep'({ wait, p }) {
    await p.evaluate(() => window.push('system', undefined)); // or it would keep the last good reading
    await p.evaluate(() => window.push('system', null, { code: 'failed', message: 'Could not read your Mac.' }));
    await p.click('.pod .glance', { force: true }); await wait(500);
    for (const words of ['Try again', 'Sleep', 'Lock', 'Restart', 'Shut down']) assert.ok(await p.locator('.pod button', { hasText: words }).first().isVisible(), words);
  },
  async 'empty sky is empty'({ open, wait, at, p }) {
    await open('ai');
    for (const [x, y] of [[60, 450], [1390, 120], [720, 40]]) { await p.mouse.click(x, y); await wait(300); }
    assert.equal(await at(), 'ai');
  },
  async 'Escape goes back along a link, then home'({ open, key, wait, at, p }) {
    await open('day');
    await p.click('.dayview .related button'); await wait(1000);
    assert.notEqual(await at(), 'day');
    await key('Escape'); await wait(1000);
    assert.equal(await at(), 'day');
    await key('Escape'); await wait(900);
    assert.equal(await at(), 'home');
  },
  async 'a search joins the open topic, and is gone from home afterwards'({ key, wait, at, topics, p }) {
    const was = await topics();
    await p.keyboard.type('cork density'); await wait(400);
    await key('Enter'); await wait(1500);
    assert.equal(await at(), 'research');
    assert.equal(await topics(), was);
    await key('Escape'); await wait(900);
    await key('Escape'); await wait(900);
    assert.deepEqual([await at(), await p.inputValue('#home .ask')], ['home', '']);
  },
  async 'Tab stays among what was found, and Escape clears it'({ key, wait, p }) {
    await p.keyboard.type('ma'); await wait(400);
    const chosen = () => p.evaluate(() => [...document.querySelectorAll('.results li')].findIndex((x) => x.ariaSelected === 'true'));
    await key('Tab');
    assert.equal(await chosen(), 1);
    await key('Escape');
    assert.equal(await p.inputValue('#home .ask'), '');
  },
  async 'a search finds the Mac’s own controls, and asks before leaving'({ key, wait, p }) {
    const first = async (words) => { await p.fill('#home .ask', words); await wait(350); return p.locator('.results li').first().innerText(); };
    for (const [words, want] of [['wifi', /Wi-Fi/], ['volume', /Sound|Mute/], ['dark', /light mode/], ['lock', /^Lock/], ['restart', /^Restart/]]) assert.match(await first(words), want, words);
    await key('Enter'); await wait(500);
    assert.ok(await p.locator('.pod h3', { hasText: 'Restart this Mac?' }).isVisible());
  },
  async 'a closed page can be brought back'({ open, wait, top, p }) {
    await open('research');
    const was = await top();
    await p.click('.seek [aria-label="Close this page"]'); await wait(900);
    assert.notEqual(await top(), was);
    await p.click('#toast button'); await wait(900);
    assert.equal(await top(), was);
  },
  async 'what didn’t go says so where it was written'({ open, wait, p }) {
    await p.evaluate(() => { window.refuse = 'sendMessage'; });
    await open('messages');
    await p.fill('.msg textarea', 'on my way'); await p.keyboard.press('Enter'); await wait(400);
    assert.equal(await p.inputValue('.msg textarea'), 'on my way');
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press('ArrowRight'); await wait(800);
    assert.ok(await p.locator('.star small', { hasText: 'Not sent: on my way' }).count());
  },
  async 'nothing is drawn while nothing moves'({ open, wait, p }) {
    await open('day'); await wait(1500);
    const was = await p.evaluate(() => window.frames_); await wait(1500);
    assert.equal(await p.evaluate(() => window.frames_), was);
  },
};

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, b) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': type[path.extname(f)] || 'text/plain' });
      // The sample Mac, with two handles: data can be pushed from here, and one call can be refused.
      if (q.url === '/demo.js') b = `${b}`.replace('emit = fn;', 'emit = window.emit_ = fn;').replace('call: async (name, ...args) => {', '$& if (window.refuse === name) return { error: "You are offline." };') + '\nwindow.push = (key, value, error) => window.emit_({ key, value, error });';
      r.end(b);
    });
  }).listen(0);
  const b = await chromium.launch();
  let wrong = 0;
  for (const [name, use] of Object.entries(uses).filter(([n]) => n.includes(process.argv[2] || ''))) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.stack));
    await p.addInitScript(() => { window.frames_ = 0; const ask = requestAnimationFrame; window.requestAnimationFrame = (f) => { window.frames_++; return ask(f); }; });
    await p.clock.setFixedTime(new Date(new Date().setHours(13, 12, 0, 0)));
    const wait = (ms) => p.waitForTimeout(ms), key = (k) => p.keyboard.press(k), at = () => p.evaluate(() => document.body.dataset.at);
    try {
      await p.goto(`http://localhost:${srv.address().port}/`);
      await p.waitForSelector('body.ready'); await wait(1400);
      await use({ p, wait, key, at,
        open: async (id) => { for (let i = 0; i <= AREAS.indexOf(id); i++) { await key('ArrowRight'); await wait(60); } await wait(1900); assert.equal(await at(), id); },
        flick: async (dir) => { for (const d of [6, 18, 34, 40, 30, 18, 8, 3]) { await p.mouse.wheel(dir * d, 0); await wait(12); } },
        top: () => p.evaluate(() => (document.querySelector('.paged .pages > .on h2') || document.querySelector('.centre h2'))?.textContent),
        level: async () => parseInt(await p.locator('.pod .level').innerText(), 10),
        topics: () => p.evaluate(async () => (await import('/state.js')).state.topics.length) });
      assert.deepEqual(errors, []);
      console.log('holds ', name);
    } catch (e) { wrong++; console.log('BROKEN', name, '\n      ', e.message.split('\n').slice(0, 6).join('\n       ')); }
    await p.close();
  }
  await b.close(); srv.close();
  process.exit(wrong ? 1 : 0);
})();
