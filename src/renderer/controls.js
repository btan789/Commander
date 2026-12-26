// Sound, Wi-Fi, screen and power in one place: below the middle, whatever else is open.
// Closed, it's a glance; pointed at, it grows up into the full controls.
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
  dim: ['M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z', 'M12 5.4h.01M12 18.6h.01M5.4 12h.01M18.6 12h.01M7.4 7.4h.01M16.6 16.6h.01M7.4 16.6h.01M16.6 7.4h.01'],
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

const OPEN = 170, CLOSE = 340; // ms of pointing before it opens, and of being away before it closes
const FRESH = 5000; // how often it looks while it's open

export function createControls() {
  let open = false, inside = false, dragging = false, question = null;
  let timer, looking, before = null, quiet = false;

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
    if (!inside) leave();
  }
  const title = h('h3', { id: 'pod-ask' }), text = h('p', { id: 'pod-why' });
  const yes = h('button', { class: 'main', onclick: () => answer(true) }), no = h('button', { class: 'pill', onclick: () => answer(false) });
  const asking = h('div', { class: 'asking-first', role: 'alertdialog', 'aria-labelledby': 'pod-ask', 'aria-describedby': 'pod-why' }, title, text, h('div', { class: 'two' }, no, yes));

  /* ---------- the parts ---------- */

  const button = (cls, label, onclick, ...kids) => h('button', { class: cls, 'aria-label': label, title: label, onclick }, kids);

  const song = h('b'), by = h('small');
  const back = button('ball small', 'Previous song', () => tune('back'), icon('back')), next = button('ball small', 'Next song', () => tune('next'), icon('next'));
  const play = button('ball on', 'Play', () => tune('toggle'));
  const meet = h('button', { class: 'pill', onclick: () => { const m = now().music; if (m) tune('look'); else act('openApp', '/System/Applications/Music.app'); } });
  const music = h('div', { class: 'music' }, h('span', { class: 'beat', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('div', { class: 'song' }, song, by), meet, back, play, next);

  const mute = button('ball small', 'Mute', () => { const v = now().volume; volume({ ...v, muted: !v.muted }); });
  const slider = h('input', { type: 'range', min: '0', max: '100', 'aria-label': 'Volume',
    oninput: () => volume({ level: Number(slider.value), muted: false }),
    onpointerdown: () => { dragging = true; },
    onkeydown: (e) => {
      const by = { ArrowRight: 6, ArrowUp: 6, ArrowLeft: -6, ArrowDown: -6 }[e.key];
      if (!by) return;
      e.preventDefault();
      volume({ level: Math.max(0, Math.min(100, Number(slider.value) + by)), muted: false });
    } });
  const own = h('p', { class: 'own' }, 'This speaker has its own volume');
  const sound = h('div', { class: 'sound' }, mute, slider, own);

  function round(label, onclick, ...drawn) {
    const note = h('small'), b = h('button', { class: 'round', onclick }, h('span', { class: 'ball' }, icon(...drawn)), h('b', {}, label), note);
    return { b, set(on, line) {
      if (on == null) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', String(on));
      if (note.textContent !== line) { note.textContent = line; b.title = line; }
    } };
  }
  const air = round('Wi-Fi', () => wifi(!now().wifi), 'wifi');
  const tooth = round('Bluetooth', switchBluetooth, 'bluetooth');
  const shade = round('Dark mode', () => dark(!now().dark), 'shade', 'half');
  const hush = round('Do Not Disturb', focus, 'moon');
  const rounds = h('div', { class: 'rounds' }, air.b, tooth.b, shade.b, hush.b);

  const light = h('div', { class: 'light', role: 'group', 'aria-label': 'Brightness' },
    h('button', { onclick: () => quietly('brightness', -1) }, icon('dim'), 'Dimmer'), h('button', { onclick: () => quietly('brightness', 1) }, 'Brighter', icon('sun')));
  const off = (what, name) => () => ask({ title: `${what} this Mac?`, text: 'Your apps will be asked to close first, so you can save what’s open.', yes: what, run: () => { show(false); quietly(name); } });
  const power = h('div', { class: 'power' },
    h('button', { class: 'pill', onclick: () => { show(false); quietly('sleep'); } }, 'Sleep'), h('button', { class: 'pill', onclick: () => { show(false); quietly('lock'); } }, 'Lock'),
    h('button', { class: 'pill', onclick: off('Restart', 'restart') }, 'Restart'), h('button', { class: 'pill', onclick: off('Shut down', 'shutDown') }, 'Shut down'));
  const sorry = h('p', { class: 'sorry' });

  const all = h('div', { class: 'all' }, music, sound, rounds, light, power, sorry);
  const panel = h('div', { class: 'panel', id: 'pod-panel', inert: true }, all, asking);

  const level = h('span'), left = h('span'), more = h('span', { class: 'more' });
  const loud = h('span', { class: 'bit' }), wave = h('span', { class: 'bit' }), cell = h('span', { class: 'bit' }), name = h('span', { class: 'bit' }, 'Controls');
  const glance = h('button', { class: 'glance', 'data-key': 'pod', 'aria-controls': 'pod-panel', 'aria-expanded': 'false',
    onclick: (e) => { if (e.pointerType !== 'mouse') show(!open); else if (!open) show(true); } }, name, loud, wave, cell);
  const el = h('div', { class: 'pod' }, glance, panel);

  /* ---------- opening and closing ---------- */

  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const held = () => inside || dragging || question || el.querySelector(':focus-visible');
  const leave = () => { if (open) later(() => { if (!held()) show(false); }, CLOSE); };
  function look() { if (!document.hidden) call('refresh', 'system').catch(() => {}); }
  function show(on) {
    clearTimeout(timer);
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
        if (panel.contains(document.activeElement)) {
          quiet = true;
          if (document.activeElement.matches(':focus-visible') || !before?.isConnected) glance.focus({ preventScroll: true }); else before.focus({ preventScroll: true });
          quiet = false;
        }
      }
    }
    render();
  }
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return;
    inside = true;
    if (open) clearTimeout(timer); else if (!e.buttons) later(() => show(true), OPEN); // not while the sky is being dragged past
  });
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'touch') return;
    inside = false;
    if (open) leave(); else clearTimeout(timer);
  });
  el.addEventListener('focusin', (e) => { if (!quiet && !open && e.target.matches(':focus-visible')) show(true); });
  // Coming back to the window gives focus back too, which isn't a reason to open.
  addEventListener('focus', () => { quiet = true; setTimeout(() => { quiet = false; }); });
  el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget)) leave(); });
  // The arrow keys belong to what's in here while it's open, not to the orbit.
  el.addEventListener('keydown', (e) => { if (open && /^Arrow/.test(e.key)) e.stopPropagation(); });
  const drop = () => { if (dragging) { dragging = false; leave(); } };
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);
  addEventListener('pointerdown', (e) => { if (open && !el.contains(e.target)) { inside = false; show(false); } }, true);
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

    loud.hidden = !v; wave.hidden = s.wifi == null; cell.hidden = !b; name.hidden = [v, b, s.wifi != null].filter(Boolean).length > 1;
    const drawnLoud = !v ? '' : v.muted || !v.level ? 'silent' : v.level < 50 ? 'wave1' : 'both';
    redraw(loud, drawnLoud, () => [icon('speaker', ...(drawnLoud === 'both' ? ['wave1', 'wave2'] : drawnLoud ? [drawnLoud] : [])), level]);
    say(level, !v ? '' : v.muted ? 'Muted' : `${v.level}%`);
    redraw(wave, String(s.wifi && (s.network?.up ? 'up' : 'on')), () => icon('wifi', ...(s.wifi ? [] : ['gap', 'slash'])));
    wave.classList.toggle('faint', !!s.wifi && !s.network?.up);
    redraw(cell, String(!!b?.charging), () => [icon('shell', b?.charging ? 'bolt' : 'charge'), left, more]);
    if (b && !b.charging) cell.querySelector('.i-charge').style.transform = `scaleX(${Math.max(0.06, b.percent / 100)})`;
    say(left, b ? `${b.percent}%` : ''); say(more, batteryLine(b));
    glance.setAttribute('aria-label', ['Controls', v && (v.muted ? 'Sound is off' : `Volume ${v.level}%`), s.wifi != null && `Wi-Fi ${wifiLine(s).toLowerCase() === 'off' ? 'off' : 'on'}`, b && `Battery ${b.percent}%`].filter(Boolean).join('. '));

    say(song, !m ? 'Nothing playing' : m.ready ? m.title || m.app : `${m.app} is open`);
    say(by, !m ? 'Music and Spotify show here' : !m.ready ? 'macOS will ask you once' : m.title ? m.artist || m.app : 'Nothing playing');
    song.title = m?.title || '';
    meet.hidden = !!m?.ready; say(meet, m ? 'Show what’s playing' : 'Open Music');
    for (const x of [back, play, next]) x.hidden = !m?.ready;
    redraw(play, String(!!m?.playing), () => icon(m?.playing ? 'pause' : 'play'));
    play.setAttribute('aria-label', m?.playing ? 'Pause' : 'Play'); play.title = m?.playing ? 'Pause' : 'Play';
    music.classList.toggle('live', !!m?.playing);

    redraw(mute, drawnLoud, () => icon('speaker', ...(drawnLoud === 'both' ? ['wave1', 'wave2'] : drawnLoud ? [drawnLoud] : [])));
    mute.setAttribute('aria-pressed', String(!!v?.muted)); mute.disabled = !v;
    slider.hidden = !v; own.hidden = !!v;
    if (v) {
      if (Number(slider.value) !== v.level) slider.value = v.level;
      slider.style.setProperty('--v', v.level / 100);
      slider.classList.toggle('muted', v.muted);
      slider.setAttribute('aria-valuetext', v.muted ? `${v.level}%, muted` : `${v.level}%`);
    }
    air.b.hidden = s.wifi == null; air.set(!!s.wifi, wifiLine(s));
    tooth.b.hidden = s.bluetooth === null; tooth.b.disabled = !s.bluetooth;
    tooth.set(!!s.bluetooth?.on, asked.has('bluetooth') ? 'Switching…' : bluetoothLine(s.bluetooth));
    if (s.bluetooth?.connected.length) tooth.b.title = s.bluetooth.connected.map((d) => d.name).join(', ');
    shade.set(!!s.dark, s.dark ? 'On' : 'Off');
    hush.set(s.focus, s.focus == null ? 'Press to switch' : s.focus ? 'On' : 'Off');

    sorry.hidden = !nothing; say(sorry, nothing ? state.errors.system?.message || 'Checking your Mac…' : '');
    for (const x of [music, sound, rounds, light, power]) x.hidden = nothing;
    shape();
  }

  function shape() {
    glance.setAttribute('aria-expanded', String(open));
    el.classList.toggle('open', open);
    el.classList.toggle('asks', !!question);
    panel.inert = !open;
    all.inert = !!question; asking.inert = !question;
    el.style.width = `${open ? panel.offsetWidth : glance.offsetWidth}px`;
    el.style.height = `${glance.offsetHeight + (open ? panel.offsetHeight : 0)}px`;
  }

  return { el, render };
}
