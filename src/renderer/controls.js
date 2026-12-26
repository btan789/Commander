// Sound, Wi-Fi, screen and power in one place: below the middle, whatever else is open.
// It is a small horizon of its own: one arc of light, lit as far as the volume goes, which can be dragged as it is.
// Pressed, the same horizon widens and everything else comes up under it, too low to cover the way home.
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
const FLAT = 0.03; // how high the arc is for its width, open or not
const lengths = [0];
for (let i = 1; i <= 200; i++) lengths.push(lengths[i - 1] + Math.hypot(1 / 200, (rise(i / 200) - rise((i - 1) / 200)) * FLAT));
// How much of the arc's length lies before x, and the other way round, so what is lit is truly that share of it.
export function lengthTo(x) { const at = Math.min(1, Math.max(0, x)) * 200, i = Math.min(199, Math.floor(at)); return (lengths[i] + (lengths[i + 1] - lengths[i]) * (at - i)) / lengths[200]; }
export function reach(share) { let a = 0, b = 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (lengthTo(m) < share) a = m; else b = m; } return (a + b) / 2; }
// The stars that gather along the part that is lit.
const DUST = (() => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return Array.from({ length: 520 }, () => { const x = rand(); return [x, rise(x) - rand() ** 3 * 0.18]; }).sort((a, b) => a[0] - b[0]);
})();

const FRESH = 5000; // how often it looks while it's open

export function createControls() {
  let open = false, dragging = false, question = null;
  let looking, before = null;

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
    if (hands.length) ask({ title: 'Turn off Bluetooth?', text: `${hands.join(' and ')} will stop working until you turn it back on.`, yes: 'Turn off', run: flip });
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
    render();
    q.from?.focus({ preventScroll: true });
    if (ok) q.run();
  }
  const title = h('h3', { id: 'pod-ask' }), text = h('p', { id: 'pod-why' });
  const yes = h('button', { class: 'main', onclick: () => answer(true) }), no = h('button', { class: 'pill', onclick: () => answer(false) });
  const asking = h('div', { class: 'asking-first', role: 'alertdialog', 'aria-labelledby': 'pod-ask', 'aria-describedby': 'pod-why' }, title, text, h('div', { class: 'two' }, no, yes));

  /* ---------- the parts ---------- */

  const button = (cls, label, onclick, ...kids) => h('button', { class: cls, 'aria-label': label, title: label, onclick }, kids);

  const song = h('b'), by = h('small', { class: 'pod-by' });
  const back = button('ball', 'Previous song', () => tune('back'), icon('back')), next = button('ball', 'Next song', () => tune('next'), icon('next'));
  const play = button('ball pod-play', 'Play', () => tune('toggle'));
  const meet = h('button', { class: 'pill', onclick: () => { const m = now().music; if (m) tune('look'); else act('openApp', '/System/Applications/Music.app'); } });
  const music = h('div', { class: 'music' }, h('p', { class: 'song' }, song, ' ', by), h('div', { class: 'two' }, meet, back, play, next));

  const silence = () => { const v = now().volume; if (v) volume({ ...v, muted: !v.muted }); };
  const mute = button('pod-mute', 'Mute', silence);
  const heard = h('span', { 'aria-hidden': 'true' });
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
  const ground = drawing('0 0 100 100', curve('pod-ground', 'M0 34Q50 -24 100 34V100H0Z'));
  const WHOLE = 'M0 1Q.5 -1 1 1', lit = curve('pod-lit'), dust = curve('pod-dust'), grab = curve('pod-grab', WHOLE);
  const tip = h('i', { 'aria-hidden': 'true' });
  const rim = h('div', { class: 'pod-rim' }, drawing('0 0 1 1', curve('pod-track', WHOLE), dust, lit, grab), tip);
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

  function round(label, onclick, ...drawn) {
    const note = h('small'), b = h('button', { class: 'round', title: label, onclick }, h('span', { class: 'ball' }, icon(...drawn)), h('span', {}, label), note);
    return { b, set(on, line) {
      if (on == null) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', String(on));
      say(note, line || ''); b.title = line ? `${label}: ${line}` : label;
    } };
  }
  const air = round('Wi-Fi', () => wifi(!now().wifi), 'wifi');
  const tooth = round('Bluetooth', switchBluetooth, 'bluetooth');
  const shade = round('Dark mode', () => does.dark(), 'shade', 'half');
  const hush = round('Do Not Disturb', focus, 'moon');
  const dimmer = round('Dimmer', () => quietly('brightness', -1), 'dim'), brighter = round('Brighter', () => quietly('brightness', 1), 'sun');
  // What the Mac is joined to on one side of the music, and its screen on the other.
  const joined = h('div', { class: 'pod-side' }, hush.b, tooth.b, air.b), screen = h('div', { class: 'pod-side', role: 'group', 'aria-label': 'Screen' }, shade.b, dimmer.b, brighter.b);

  const off = (what, name) => () => ask({ title: `${what} this Mac?`, text: 'Your apps will be asked to close first, so you can save what’s open.', yes: what, run: () => { show(false); quietly(name); } });
  const word = (name, onclick) => h('button', { class: 'pod-word', onclick }, name);
  // What a search for one of these does. Leaving always asks first.
  const does = { sleep: () => { show(false); quietly('sleep'); }, lock: () => { show(false); quietly('lock'); }, restart: off('Restart', 'restart'), shutDown: off('Shut down', 'shutDown'),
    wifi: () => wifi(!now().wifi), bluetooth: switchBluetooth, mute: silence, focus, dark: () => dark(!now().dark), dimmer: () => quietly('brightness', -1), brighter: () => quietly('brightness', 1), open: () => show(true) };
  const rest = h('div', { class: 'pod-power' }, word('Sleep', does.sleep), word('Lock', does.lock));
  const end = h('div', { class: 'pod-power pod-end' }, word('Restart', does.restart), word('Shut down', does.shutDown));
  const again = h('button', { class: 'pill', onclick: async () => { again.disabled = true; await quietly('refresh', 'system'); again.disabled = false; } }, 'Try again');
  const why = h('p'), sorry = h('div', { class: 'sorry' }, why, again);
  const sound = h('div', { class: 'pod-foot' }, mute, heard), cell = h('span', { class: 'bit' }), left = h('small'), power = h('div', { class: 'pod-foot pod-cell' }, cell, left);

  const all = h('div', { class: 'all' }, slider, h('div', { class: 'pod-half' }, sound, rest, joined), music, sorry, h('div', { class: 'pod-half' }, screen, end, power));
  const panel = h('div', { class: 'panel', id: 'pod-panel', inert: true }, all, asking);

  const level = h('span');
  const loud = h('span', { class: 'bit' }), wave = h('span', { class: 'bit' }), charge = h('span', { class: 'bit' }), name = h('span', { class: 'bit' }, 'Controls');
  const glance = h('button', { class: 'glance', 'data-key': 'pod', 'aria-controls': 'pod-panel', 'aria-expanded': 'false',
    onmousedown: (e) => e.preventDefault(), // what had the keyboard keeps it
    onclick: (e) => { show(true); if (!e.detail) (slider.disabled ? again : slider).focus({ preventScroll: true }); } }, name, loud, wave, charge);
  const el = h('div', { class: 'pod' }, ground, rim, glance, panel);

  /* ---------- opening and closing ---------- */

  function look() { if (!document.hidden) call('refresh', 'system').catch(() => {}); }
  function show(on) {
    if (!on && !open) return;
    if (on !== open) {
      open = on;
      clearInterval(looking);
      if (on) {
        before = document.activeElement;
        look();
        looking = setInterval(look, FRESH);
      } else {
        question = null;
        // Give the keyboard back to whatever had it.
        if (panel.contains(document.activeElement)) (before?.isConnected ? before : glance).focus({ preventScroll: true });
      }
    }
    render();
  }
  el.addEventListener('focusout', (e) => { if (open && !question && e.relatedTarget && !el.contains(e.relatedTarget)) show(false); });
  // The arrow keys belong to what's in here while it has the keyboard, not to the orbit.
  el.addEventListener('keydown', (e) => { if (open && /^Arrow/.test(e.key)) e.stopPropagation(); });
  const drop = () => { dragging = false; };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  addEventListener('pointerdown', (e) => { if (open && !el.contains(e.target)) show(false); }, true);
  addEventListener('keydown', (e) => {
    if (!open || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (question) answer(false); else show(false);
  }, true);

  /* ---------- drawing: everything is made once and only changed here ---------- */

  const drawn = new Map();
  const redraw = (at, sig, make) => { if (drawn.get(at) !== sig) { drawn.set(at, sig); at.replaceChildren(...[make()].flat()); } };
  const say = (at, words) => { if (at.textContent !== words) at.textContent = words; };

  function render() {
    const s = now(), v = s.volume, b = s.battery, m = s.music;
    const nothing = !state.system;

    loud.hidden = !v; wave.hidden = s.wifi == null; charge.hidden = power.hidden = !b; name.hidden = [v, b, s.wifi != null].filter(Boolean).length > 1;
    const drawnLoud = !v ? '' : v.muted || !v.level ? 'silent' : v.level < 50 ? 'wave1' : 'both';
    redraw(loud, drawnLoud, () => [icon('speaker', ...(drawnLoud === 'both' ? ['wave1', 'wave2'] : drawnLoud ? [drawnLoud] : [])), level]);
    say(level, !v ? '' : v.muted ? 'Muted' : `${v.level}%`);
    redraw(wave, String(s.wifi && (s.network?.up ? 'up' : 'on')), () => icon('wifi', ...(s.wifi ? [] : ['gap', 'slash'])));
    wave.classList.toggle('faint', !!s.wifi && !s.network?.up);
    if (b) for (const at of [charge, cell]) {
      redraw(at, String(b.charging), () => [icon('shell', b.charging ? 'bolt' : 'charge'), h('span')]);
      if (!b.charging) at.querySelector('.i-charge').style.transform = `scaleX(${Math.max(0.06, b.percent / 100)})`;
      say(at.lastChild, `${b.percent}%`);
    }
    say(left, batteryLine(b));
    glance.setAttribute('aria-label', ['Controls', v && (v.muted ? 'Sound is off' : `Volume ${v.level}%`), s.wifi != null && `Wi-Fi ${wifiLine(s).toLowerCase() === 'off' ? 'off' : 'on'}`, b && `Battery ${b.percent}%`].filter(Boolean).join('. '));

    say(song, !m ? 'Nothing playing' : m.ready ? m.title || m.app : `${m.app} is open`);
    say(by, m?.ready ? (m.title ? m.artist || m.app : 'Nothing playing') : '');
    song.parentNode.title = m?.ready ? [m.title, m.artist].filter(Boolean).join(', ') : m ? 'macOS will ask you once' : '';
    meet.hidden = !!m?.ready; say(meet, m ? 'Show what’s playing' : 'Open Music');
    for (const x of [back, play, next]) x.hidden = !m?.ready;
    redraw(play, String(!!m?.playing), () => icon(m?.playing ? 'pause' : 'play'));
    play.setAttribute('aria-label', m?.playing ? 'Pause' : 'Play'); play.title = m?.playing ? 'Pause' : 'Play';

    redraw(mute, drawnLoud, () => icon('speaker', ...(drawnLoud === 'both' ? ['wave1', 'wave2'] : drawnLoud ? [drawnLoud] : [])));
    mute.setAttribute('aria-pressed', String(!!v?.muted)); mute.disabled = !v;
    say(heard, !v ? 'Set on speaker' : v.muted ? 'Muted' : `${v.level}%`);
    rim.classList.toggle('muted', !v || v.muted); slider.disabled = !v; tip.hidden = !v;
    const x = v ? reach(v.level / 100) : 0;
    lit.setAttribute('d', `M0 1Q${x / 2} ${1 - 2 * x} ${x} ${rise(x)}`);
    dust.setAttribute('d', DUST.filter(([at]) => at < x).map(([a, b]) => `M${a.toFixed(4)} ${b.toFixed(4)}h0`).join(''));
    Object.assign(tip.style, { left: `${x * 100}%`, top: `${rise(x) * 100}%` });
    if (v) {
      if (Number(slider.value) !== v.level) slider.value = v.level;
      slider.setAttribute('aria-valuetext', v.muted ? `${v.level}%, muted` : `${v.level}%`);
    }
    air.b.hidden = s.wifi == null; air.set(!!s.wifi, wifiLine(s));
    tooth.b.hidden = s.bluetooth === null; tooth.b.disabled = !s.bluetooth;
    tooth.set(!!s.bluetooth?.on, asked.has('bluetooth') ? 'Switching…' : bluetoothLine(s.bluetooth));
    if (s.bluetooth?.connected.length) tooth.b.title = s.bluetooth.connected.map((d) => d.name).join(', ');
    shade.set(!!s.dark); hush.set(s.focus);

    // What can't be read can't be shown, but the Mac can still be put to sleep.
    sorry.hidden = !nothing; again.hidden = !state.errors.system; say(why, nothing ? state.errors.system?.message || 'Checking your Mac…' : '');
    for (const x of [slider, sound, music, joined, screen]) x.hidden = nothing;
    shape();
  }

  // What's written where the horizon rises goes out while it stands there: the lines under a name, but not the name.
  function clear() {
    const { left: from, right: to, bottom: foot } = el.getBoundingClientRect(), high = panel.offsetHeight * 1.1;
    for (const at of document.querySelectorAll('.system > *, #inner :is(.star small, .apps-few)')) {
      const b = open && at.getBoundingClientRect();
      at.classList.toggle('pod-under', open && b.bottom > foot - high && b.right > from && b.left < to);
    }
  }
  function shape() {
    clear();
    glance.setAttribute('aria-expanded', String(open));
    el.classList.toggle('open', open);
    el.classList.toggle('asks', !!question);
    panel.inert = !open;
    all.inert = !!question; asking.inert = !question;
    el.style.width = open ? '' : `${glance.offsetWidth}px`;
  }

  return { el, render, show, nudge, run: (what) => does[what]() };
}
