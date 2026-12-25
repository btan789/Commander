export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

// Redraw without losing keyboard focus or scroll position.
export function fill(el, ...kids) {
  const key = el.contains(document.activeElement) && document.activeElement.dataset.key;
  const top = el.scrollTop;
  el.replaceChildren(...kids.flat(Infinity).filter((c) => c != null && c !== false));
  el.scrollTop = top;
  if (key) el.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

export const time = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const dayName = (ts, now = Date.now()) => {
  const d = Math.round((new Date(ts).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86400000);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return new Date(ts).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
};
export const ago = (ts, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - ts) / 60000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} hr`;
  return new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
};
export const until = (ts, now = Date.now()) => {
  const m = Math.round((ts - now) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `in ${m} min`;
  const hr = Math.floor(m / 60);
  if (hr >= 48) return `in ${Math.round(hr / 24)} days`;
  return m % 60 && hr < 4 ? `in ${hr} hr ${m % 60} min` : `in ${hr} hr`;
};
export const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));
export const modelName = (id) => {
  const s = id.replace(/-\d{8}$/, '').replace(/^claude-/, '');
  const m = s.match(/^([a-z]+)-(\d+)(?:-(\d+))?$/);
  if (m) return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
  return s.replace(/^gpt/i, 'GPT');
};

// New things shine white; they fade to grey as they age.
export function heat(hours) {
  const v = Math.round(255 - 140 * Math.min(1, Math.log1p(Math.max(0, hours)) / Math.log1p(168)));
  return `rgb(${v} ${v} ${v})`;
}

const WEATHER = [[0, 'clear'], [2, 'partly cloudy'], [3, 'overcast'], [48, 'fog'], [57, 'drizzle'], [67, 'rain'], [77, 'snow'], [82, 'showers'], [86, 'snow showers'], [99, 'thunderstorms']];
export const sky = (code) => WEATHER.find(([c]) => code <= c)?.[1] || 'clear';
export function weatherLine(w, hour = new Date().getHours()) {
  if (!w) return '';
  const later = w.hours.filter((x) => x.hour > hour);
  const wet = (x) => x.rain >= 50;
  const raining = w.code >= 51;
  let next = '';
  if (raining) {
    const dry = later.find((x) => !wet(x));
    if (dry) next = `, easing around ${clock(dry.hour)}`;
  } else {
    const rain = later.find(wet);
    if (rain) next = `, rain likely around ${clock(rain.hour)}`;
  }
  return `${w.now}° and ${sky(w.code)}${next}`;
}
const clock = (hr) => new Date(2000, 0, 1, hr).toLocaleTimeString([], { hour: 'numeric' });

// Arithmetic without eval.
export function calc(src) {
  const s = src.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  if (!/^[\d.+\-*/()%^]+$/.test(s) || !/\d[+\-*/%^]+.*\d/.test(s)) return null;
  let i = 0;
  const atom = () => {
    if (s[i] === '-') { i++; return -power(); }
    if (s[i] === '(') { i++; const v = sum(); if (s[i++] !== ')') throw 0; return v; }
    const m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)/);
    if (!m) throw 0;
    i += m[0].length;
    return Number(m[0]);
  };
  const power = () => { const a = atom(); if (s[i] === '^') { i++; return a ** power(); } return a; };
  const product = () => { let a = power(); while ('*/%'.includes(s[i] || ' ')) { const o = s[i++]; const b = power(); a = o === '*' ? a * b : o === '/' ? a / b : a % b; } return a; };
  const sum = () => { let a = product(); while ('+-'.includes(s[i] || ' ')) a = s[i++] === '+' ? a + product() : a - product(); return a; };
  try {
    const v = sum();
    return i === s.length && Number.isFinite(v) ? Number(v.toPrecision(12)) : null;
  } catch { return null; }
}

export function fuzzy(q, text) {
  q = q.toLowerCase().trim();
  const t = text.toLowerCase();
  if (!q) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 90 - Math.min(20, t.length - q.length);
  if (t.split(/[\s\-_.@]+/).some((w) => w.startsWith(q))) return 65;
  if (t.split(/\s+/).map((w) => w[0]).join('').startsWith(q) && q.length > 1) return 55;
  if (q.length > 2 && t.includes(q)) return 40;
  return 0;
}
