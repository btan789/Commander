// Sound, Wi-Fi, screen and power in one place: below the middle, whatever else is open.
// It is a small system of its own: one arc of light, lit as far as the volume goes, which can be dragged as it is.
// Rested on, everything else unfolds from the ends of that arc. What was there already stays exactly where it was.
import { h } from './util.js';
import { state, call, act, changed, toast } from './state.js';

const SVG = 'http://www.w3.org/2000/svg';
const DRAWN = {
  speaker: ['M4 9.3v5.4h3.6l4.9 4V5.3l-4.9 4z'],
  wave1: ['M15.6 9.2a4 4 0 0 1 0 5.6'], wave2: ['M18.2 6.7a7.5 7.5 0 0 1 0 10.6'], silent: ['M16 9.6l4.8 4.8m0-4.8L16 14.4'],
  wifi: ['M12 18.7h.01', 'M8.7 15.2a4.7 4.7 0 0 1 6.6 0', 'M5.6 11.9a9.1 9.1 0 0 1 12.8 0', 'M2.6 8.7a13.4 13.4 0 0 1 18.8 0'], gap: ['M5.9 2.6l15.4 16.2'], slash: ['M4 3.4l16.4 17.2'],
  bluetooth: ['M6.8 7.6l10.4 8.8L12 21V3l5.2 4.6L6.8 16.4'],
  shade: ['M12 3.8a8.2 8.2 0 1 0 0 16.4 8.2 8.2 0 0 0 0-16.4z'], half: ['M12 3.8a8.2 8.2 0 0 1 0 16.4z'],
  moon: ['M20 14.4A8.4 8.4 0 0 1 9.6 4a8.4 8.4 0 1 0 10.4 10.4z'],
  sun: ['M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z', 'M12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2M5.4 5.4l1.4 1.4M17.2 17.2l1.4 1.4M5.4 18.6l1.4-1.4M17.2 6.8l1.4-1.4'],
  dim: ['M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z', 'M12 4h.01M12 20h.01M4 12h.01M20 12h.01M6.4 6.4h.01M17.6 17.6h.01M6.4 17.6h.01M17.6 6.4h.01'],
  play: ['M8 5.2v13.6L19 12z'], pause: ['M7.5 5.5h2.6v13H7.5zM13.9 5.5h2.6v13h-2.6z'],
  next: ['M5.5 6.2v11.6L14 12zM16.4 6.2h1.8v11.6h-1.8z'], back: ['M18.5 6.2v11.6L10 12zM5.8 6.2h1.8v11.6H5.8z'],
  power: ['M12 3.6v8.2', 'M7.4 6.6a7.6 7.6 0 1 0 9.2 0'],
  shell: ['M5 7h11.6a2.6 2.6 0 0 1 2.6 2.6v4.8a2.6 2.6 0 0 1-2.6 2.6H5a2.6 2.6 0 0 1-2.6-2.6V9.6A2.6 2.6 0 0 1 5 7z', 'M21.8 10.6v2.8'], charge: ['M4.8 9.4h12v5.2h-12z'], bolt: ['M11.9 8.1L7.6 12.5h3l-.9 3.4 4.3-4.4h-3z'],
};
const SOLID = /speaker|half|play|pause|next|back|charge|bolt/;
function icon(...names) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const n of names) for (const d of DRAWN[n]) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    p.setAttribute('class', `i-${n}${SOLID.test(n) ? ' solid' : ''}`);
    svg.append(p);
  }
  return svg;
}

export const span = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}`);
export function batteryLine(b) {
  if (!b) return '';
  if (b.doing === 'full' || (b.percent === 100 && b.charging)) return 'charged';
  if (b.doing === 'held') return 'plugged in';
  if (b.charging) return b.left ? `full in ${span(b.left)}` : 'charging';
  return b.left ? `${span(b.left)} left` : '';
}
export const wifiLine = (s) => (!s.wifi ? 'Off' : s.network?.name || (s.network?.up ? 'Connected' : 'Not connected'));
export const bluetoothLine = (b) => (!b ? 'Checking' : !b.on ? 'Off' : !b.connected.length ? 'On' : b.connected.length === 1 ? b.connected[0].name : `${b.connected.length} connected`);

// Sends one change at a time. What's asked for meanwhile waits, and only the last of it is sent.
export function latest(send, done) {
  let busy = false, next = null;
  return async (v) => {
    next = { v };
    if (busy) return;
    busy = true;
    let err, out;
    while (next) {
      ({ v } = next); next = null; err = null;
      try { out = await send(v); } catch (e) { err = e; }
    }
    busy = false;
    done(v, err, out);
  };
}

/* ---------- the arc ---------- */

// Drawn in a box 1 by 1 that is stretched to size: from one foot to the other, highest in the middle.
const rise = (x) => (1 - 2 * x) ** 2;
const FLAT = 0.045; // how high the arc is for its width
const lengths = [0];
for (let i = 1; i <= 200; i++) lengths.push(lengths[i - 1] + Math.hypot(1 / 200, (rise(i / 200) - rise((i - 1) / 200)) * FLAT));
// How much of the arc's length lies before x, and the other way round, so what is lit is truly that share of it.
export function lengthTo(x) { const at = Math.min(1, Math.max(0, x)) * 200, i = Math.min(199, Math.floor(at)); return (lengths[i] + (lengths[i + 1] - lengths[i]) * (at - i)) / lengths[200]; }
export function reach(share) { let a = 0, b = 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (lengthTo(m) < share) a = m; else b = m; } return (a + b) / 2; }

const FRESH = 5000; // how often it looks while it's open
const REST = 150; // ms the pointer is still before it opens, so one passing through opens nothing
const LINGER = 600; // ms the pointer has been gone before it closes
const SETTLE = 200; // ms after it opens in which a press was still meant to open it, not for what is there

// opened: told when it opens and closes, so the galaxy can make room.
export function createControls({ opened = () => {} } = {}) {
  let open = false, dragging = false, question = null, leaving = false;
  let looking, before = null;
  let held = false; // the keyboard is at work in it, so it stays without the pointer
  let entered = false; // the keyboard has been in it, so it closes when that goes elsewhere
  let spent = false; // closed under the pointer, which has to leave before it opens anything again
  let timer = 0, since = 0;

  /* ---------- what to show: the Mac's own reading, with whatever was just asked for on top ---------- */

  const asked = new Map();
  const now = () => ({ ...state.system, ...Object.fromEntries(asked) });
  function settled(key, value) {
    state.system = { ...state.system, [key]: value };
    state._system = null; // so the next reading counts, even one that matches the last
    changed();
  }
  const change = (key, send) => {
    const go = latest(send, (v, err, out) => {
      asked.delete(key);
      if (err) problem(err); else settled(key, out ?? v);
      render();
    });
    return (v) => { asked.set(key, v); render(); go(v); };
  };
  const volume = change('volume', (v) => (v.muted ? call('setMuted', true) : call('setVolume', v.level)));
  const wifi = change('wifi', (v) => call('setWifi', v));
  const bluetooth = change('bluetooth', (v) => call('setBluetooth', v.on));
  const dark = change('dark', (v) => call('setDark', v));
  const quietly = async (name, ...args) => { try { return await call(name, ...args); } catch (err) { problem(err); } return undefined; };

  let playing = false;
  async function tune(what) {
    const m = now().music;
    if (!m || playing) return;
    playing = true;
    if (what === 'toggle') { asked.set('music', { ...m, playing: !m.playing }); render(); }
    const got = await quietly('music', m.app, what);
    playing = false;
    asked.delete('music');
    if (got !== undefined) settled('music', got);
    render();
  }
  function switchBluetooth() {
    const b = now().bluetooth;
    if (!b || asked.has('bluetooth')) return;
    const flip = () => bluetooth({ on: !b.on, connected: [] });
    const hands = b.on ? b.connected.filter((d) => /keyboard|mouse|trackpad/i.test(`${d.kind} ${d.name}`)).map((d) => d.name) : [];
    if (hands.length) ask({ title: 'Turn off Bluetooth?', text: `${new Intl.ListFormat('en-GB').format(hands)} will stop working until you turn it back on.`, yes: 'Turn off', run: flip });
    else flip();
  }
  async function focus() {
    await quietly('doNotDisturb');
    act('refresh', 'system');
  }

  /* ---------- questions, in place of the controls ---------- */

  function problem(err) {
    if (err.code === 'shortcut') ask({ title: 'One shortcut to make first', text: 'macOS only lets a shortcut switch Do Not Disturb. Make one with the action Set Focus, choose Toggle, and name it Do Not Disturb. Then this button runs it.', yes: 'Open Shortcuts', no: 'Not now', run: () => act('openPane', 'shortcut') });
    else if (['automation', 'accessibility', 'bluetooth'].includes(err.code)) ask({ title: err.code === 'bluetooth' ? 'Bluetooth didn’t switch' : 'macOS needs your permission', text: err.message, yes: 'Open System Settings', no: 'Not now', run: () => act('openPane', err.code) });
    else toast(err.message);
  }
  function ask(q) {
    question = { from: el.contains(document.activeElement) ? document.activeElement : null, ...q };
    title.textContent = q.title; text.textContent = q.text; yes.textContent = q.yes; no.textContent = q.no || 'Cancel';
    show(true);
    no.focus({ preventScroll: true });
  }
  function answer(ok) {
    const q = question;
    question = null;
    since = performance.now(); // the switches come back under the pointer: a second press isn't for them
    render();
    q.from?.focus({ preventScroll: true });
    if (ok) q.run();
    gone();
  }
  const title = h('h3', { id: 'pod-ask' }), text = h('p', { id: 'pod-why' });
  const yes = h('button', { class: 'main', onclick: () => answer(true) }), no = h('button', { class: 'pill', onclick: () => answer(false) });
  const asking = h('div', { class: 'asking-first', role: 'alertdialog', 'aria-labelledby': 'pod-ask', 'aria-describedby': 'pod-why' }, title, text, h('div', { class: 'two' }, no, yes));

  /* ---------- the parts ---------- */

  const button = (cls, label, onclick, ...kids) => h('button', { class: cls, 'aria-label': label, onclick }, kids);

  const song = h('b'), by = h('small');
  const back = button('ball', 'Previous song', () => tune('back'), icon('back')), next = button('ball', 'Next song', () => tune('next'), icon('next'));
  const play = button('ball pod-play', 'Play', () => tune('toggle'));
  const meet = h('button', { class: 'word', onclick: () => { const m = now().music; if (m) tune('look'); else act('openApp', '/System/Applications/Music.app'); } });
  // The song on one side, whose it is on the other, and what moves it always in the middle.
  const music = h('div', { class: 'pod-foot music', role: 'group', 'aria-label': 'Music' }, song, h('div', { class: 'two' }, back, play, next), by, meet);

  const silence = () => { const v = now().volume; if (v) volume({ ...v, muted: !v.muted }); };
  const slider = h('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Volume',
    oninput: () => volume({ level: Number(slider.value), muted: false }),
    onkeydown: (e) => {
      const by = { ArrowRight: 6, ArrowUp: 6, ArrowLeft: -6, ArrowDown: -6 }[e.key];
      if (!by) return;
      e.preventDefault();
      volume({ level: Math.max(0, Math.min(100, Number(slider.value) + by)), muted: false });
    } });
  const curve = (cls, d = '') => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('class', cls); if (d) p.setAttribute('d', d); return p; };
  const drawing = (box, ...paths) => { const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', box); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true'); svg.append(...paths); return svg; };
  // It is held by the space above it as well, as what is under it can be pressed.
  const WHOLE = 'M0 1Q.5 -1 1 1', lit = curve('pod-lit'), grab = curve('pod-grab', 'M0 .5Q.5 -1.5 1 .5');
  const tip = h('i', { 'aria-hidden': 'true' });
  const rim = h('div', { class: 'pod-rim' }, drawing('0 0 1 1', curve('pod-track', WHOLE), lit, grab), tip);
  const aim = (e) => { const b = rim.getBoundingClientRect(); volume({ level: Math.round(100 * lengthTo((e.clientX - b.x) / b.width)), muted: false }); };
  grab.addEventListener('pointerdown', (e) => { if (e.button || !now().volume) return; dragging = true; grab.setPointerCapture(e.pointerId); aim(e); });
  grab.addEventListener('pointermove', (e) => { if (dragging) aim(e); });
  // Fingers moving up make it louder. A hard flick can't: each event counts for little.
  let owed = 0;
  function nudge(d) {
    const v = now().volume;
    if (!v) return;
    owed += Math.max(-24, Math.min(24, d)) / 8;
    const by = Math.trunc(owed);
    owed -= by;
    if (by) volume({ level: Math.max(0, Math.min(100, v.level + by)), muted: false });
  }

  // Something to press, or only to read, with its name along the bottom while it's pointed at.
  function part(cls, label, onclick, ...kids) {
    const line = h('span'), name = h('small', { class: 'pod-name', 'aria-hidden': 'true' }, h('b', {}, label), ' ', line);
    const at = h(onclick ? 'button' : 'span', { class: cls, role: onclick ? null : 'img', 'aria-label': label, onclick }, kids, name);
    return { at, set(on, words = '', as = label) {
      if (on == null) at.removeAttribute('aria-pressed'); else at.setAttribute('aria-pressed', String(on));
      say(name.firstChild, as); say(line, words);
      at.setAttribute('aria-label', [as, words].filter(Boolean).join(', '));
    } };
  }
  const ball = (...drawn) => h('span', { class: 'ball' }, icon(...drawn));
  // Out from the ends of the arc: x from the middle.
  function moon(x, label, onclick, ...drawn) {
    const p = part(`moon${x < 0 ? ' left' : ''}`, label, onclick, ball(...drawn));
    for (const [k, v] of Object.entries({ x, from: 100 * Math.sign(x) - x, after: Math.abs(x) / 40 - 3.3 })) p.at.style.setProperty(`--${k}`, v);
    return p;
  }
  const speaker = h('span', { class: 'ball' }), level = h('span', { class: 'level' }), air = h('span', { class: 'ball' });
  const mute = part('bit left', 'Mute', silence, speaker, level);
  const cell = h('span', { class: 'bit' }), charge = part('bit about', 'Battery', null, cell);
  const wave = part('bit right', 'Wi-Fi', () => wifi(!now().wifi), air);
  const tooth = moon(132, 'Bluetooth', switchBluetooth, 'bluetooth');
  const hush = moon(172, 'Do Not Disturb', focus, 'moon');
  const power = moon(212, 'Power', (e) => { leaving = !leaving; render(); if (!e.detail) (leaving ? words.firstChild : power.at).focus({ preventScroll: true }); }, 'power');
  const shade = moon(-132, 'Dark mode', () => does.dark(), 'shade', 'half');
  const brighter = moon(-172, 'Brighter', () => does.brighter(), 'sun'), dimmer = moon(-212, 'Dimmer', () => does.dimmer(), 'dim');

  const off = (what, name) => () => ask({ title: `${what} this Mac?`, text: 'Your apps close first, and ask you to save what’s open.', yes: what, run: () => { show(false); quietly(name); } });
  // What a search for one of these does. Leaving always asks first.
  const does = { sleep: () => { show(false); quietly('sleep'); }, lock: () => { show(false); quietly('lock'); }, restart: off('Restart', 'restart'), shutDown: off('Shut down', 'shutDown'),
    wifi: () => wifi(!now().wifi), bluetooth: switchBluetooth, mute: silence, focus, dark: () => dark(!now().dark), dimmer: () => quietly('brightness', -1), brighter: () => quietly('brightness', 1), open: () => hold() };
  // The ways of leaving stand behind one mark, and take the place of the music when it's pressed.
  const words = h('div', { class: 'pod-foot words', id: 'pod-words' }, [['Sleep', does.sleep], ['Lock', does.lock], ['Restart', does.restart], ['Shut down', does.shutDown]].map(([name, onclick]) => h('button', { class: 'word', onclick }, name)));
  power.at.setAttribute('aria-controls', 'pod-words');
  const again = h('button', { class: 'pill', onclick: async () => { again.disabled = true; await quietly('refresh', 'system'); again.disabled = false; } }, 'Try again');
  const why = h('p'), sorry = h('div', { class: 'sorry' }, why, again);

  // In the order they matter, which is the order the keyboard goes through them.
  const all = h('div', { class: 'all' }, slider, mute.at, music, charge.at, wave.at, sorry, tooth.at, hush.at, shade.at, brighter.at, dimmer.at, power.at, words);
  const panel = h('div', { class: 'panel', id: 'pod-panel', inert: true }, all, asking);
  // Closed it is one button, over what can be read of it.
  const glance = h('button', { class: 'glance', 'data-key': 'pod', 'aria-controls': 'pod-panel', 'aria-expanded': 'false',
    onmousedown: (e) => e.preventDefault(), // what had the keyboard keeps it
    onclick: (e) => {
      if (!e.detail) { hold(); (slider.disabled ? again : slider).focus({ preventScroll: true }); return; }
      if (e.clientX < speaker.getBoundingClientRect().right) silence(); // quiet can't wait for it to open
      show(true);
    } });
  const el = h('div', { class: 'pod' }, panel, rim, glance);

  /* ---------- opening and closing ---------- */

  function look() { if (!document.hidden) call('refresh', 'system').catch(() => {}); }
  function show(on) {
    if (!on && !open) return;
    clearTimeout(timer);
    const inside = panel.contains(document.activeElement);
    if (on !== open) {
      open = on;
      opened(on);
      clearInterval(looking);
      if (on) {
        before = document.activeElement;
        since = performance.now();
        look();
        looking = setInterval(look, FRESH);
      } else {
        question = null; held = entered = leaving = false; spent = el.matches(':hover');
      }
    }
    render();
    if (!on && inside) (before?.isConnected ? before : glance).focus({ preventScroll: true }); // the keyboard goes back to what had it
  }
  function hold() { held = true; show(true); }
  const later = (ms, go) => { clearTimeout(timer); timer = setTimeout(go, ms); };
  const gone = () => { if (open && !held && !question && !dragging && !el.matches(':hover')) later(LINGER, () => show(false)); };
  el.addEventListener('pointermove', (e) => { if (open) clearTimeout(timer); else if (!spent && !e.buttons) later(REST, () => show(true)); });
  el.addEventListener('pointerleave', () => { spent = false; clearTimeout(timer); gone(); });
  el.addEventListener('pointerdown', () => { if (!open) clearTimeout(timer); });
  el.addEventListener('click', (e) => {
    if (!e.detail || !open || performance.now() - since > SETTLE || (e.detail === 1 && speaker.contains(e.target))) return;
    e.stopPropagation();
  }, true);
  addEventListener('focusin', (e) => { if (!open) return; if (el.contains(e.target)) entered = true; else if (entered && !question) show(false); });
  // The arrow keys belong to what's in here while it has the keyboard, not to the orbit.
  el.addEventListener('keydown', (e) => { if (!open) return; held = true; if (/^Arrow/.test(e.key)) e.stopPropagation(); });
  const drop = () => { if (dragging) { dragging = false; gone(); } };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  addEventListener('pointerdown', (e) => { if (open && !el.contains(e.target)) show(false); }, true);
  addEventListener('keydown', (e) => {
    if (!open || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (question) answer(false); else if (leaving) power.at.click(); else show(false);
  }, true);

  /* ---------- drawing: everything is made once and only changed here ---------- */

  const drawn = new Map();
  const redraw = (at, sig, make) => { if (drawn.get(at) !== sig) { drawn.set(at, sig); at.replaceChildren(...[make()].flat()); } };
  const say = (at, words) => { if (at.textContent !== words) at.textContent = words; };

  function render() {
    const s = now(), v = s.volume, b = s.battery, m = s.music;
    const nothing = !state.system, heard = !v ? 'none' : v.muted || !v.level ? 'silent' : v.level < 50 ? 'wave1' : 'wave2';

    redraw(speaker, heard, () => icon('speaker', ...{ none: [], silent: ['silent'], wave1: ['wave1'], wave2: ['wave1', 'wave2'] }[heard]));
    say(level, v ? `${v.level}%` : ''); level.classList.toggle('muted', !!v?.muted);
    mute.set(null, v ? '' : 'Set on speaker', !v ? 'Volume' : v.muted ? 'Unmute' : 'Mute');
    mute.at.classList.toggle('dim', !v); mute.at.ariaDisabled = v ? null : 'true';
    rim.classList.toggle('muted', !v || v.muted); slider.disabled = !v; tip.hidden = !v;
    const x = v ? reach(v.level / 100) : 0;
    lit.setAttribute('d', `M0 1Q${x / 2} ${1 - 2 * x} ${x} ${rise(x)}`);
    Object.assign(tip.style, { left: `${x * 100}%`, top: `${rise(x) * 100}%` });
    if (v) {
      if (Number(slider.value) !== v.level) slider.value = v.level;
      slider.setAttribute('aria-valuetext', v.muted ? `${v.level}%, muted` : `${v.level}%`);
    }

    say(song, !m ? 'Nothing playing' : !m.ready ? `${m.app} is open` : m.title || 'Nothing playing');
    say(by, m?.ready ? m.artist || m.app : '');
    song.title = m?.title || ''; by.title = by.textContent;
    meet.hidden = !!m?.ready; say(meet, m ? 'Show what’s playing' : 'Open Music'); meet.title = m && !m.ready ? 'macOS will ask you once' : '';
    by.hidden = back.parentNode.hidden = !m?.ready;
    redraw(play, String(!!m?.playing), () => icon(m?.playing ? 'pause' : 'play'));
    play.setAttribute('aria-label', m?.playing ? 'Pause' : 'Play');

    redraw(air, String(s.wifi && (s.network?.up ? 'up' : 'on')), () => icon('wifi', ...(s.wifi ? [] : ['gap', 'slash'])));
    air.classList.toggle('faint', !!s.wifi && !s.network?.up);
    wave.set(!!s.wifi, wifiLine(s));
    if (b) {
      redraw(cell, String(b.charging), () => [icon('shell', b.charging ? 'bolt' : 'charge'), h('span')]);
      if (!b.charging) cell.querySelector('.i-charge').style.transform = `scaleX(${Math.max(0.06, b.percent / 100)})`;
      say(cell.lastChild, `${b.percent}%`);
      charge.set(null, batteryLine(b) || `${b.percent}%`);
      charge.at.classList.toggle('low', b.percent <= 10 && !b.charging);
    }
    glance.setAttribute('aria-label', ['Controls', v && (v.muted ? 'Sound is off' : `Volume ${v.level}%`), s.wifi != null && `Wi-Fi ${s.wifi ? 'on' : 'off'}`, b && `Battery ${b.percent}%`].filter(Boolean).join('. '));

    tooth.at.disabled = !s.bluetooth;
    tooth.set(!!s.bluetooth?.on, asked.has('bluetooth') ? 'Switching…' : bluetoothLine(s.bluetooth));
    shade.set(!!s.dark, s.dark ? 'On' : 'Off');
    hush.set(s.focus, s.focus == null ? '' : s.focus ? 'On' : 'Off');

    // What can't be read can't be shown, but the Mac can still be put to sleep.
    say(why, nothing ? state.errors.system?.message || 'Checking your Mac…' : '');
    sorry.hidden = !nothing; again.hidden = !state.errors.system; say(glance, nothing ? 'Controls' : '');
    for (const x of [slider, mute.at, music, power.at, shade.at, dimmer.at, brighter.at, hush.at]) x.hidden = nothing;
    charge.at.hidden = !b; wave.at.hidden = s.wifi == null; tooth.at.hidden = nothing || s.bluetooth === null;

    const out = leaving || nothing;
    music.inert = out; words.inert = !out; power.at.ariaExpanded = String(out);
    glance.setAttribute('aria-expanded', String(open));
    for (const [name, on] of Object.entries({ open, asks: question, leaving: out })) el.classList.toggle(name, !!on);
    panel.inert = !open; all.inert = !!question; asking.inert = !question;
  }

  return { el, render, show, nudge, run: (what) => does[what]() };
}
