// Sample data, used only by `npm run demo` and the browser preview. The real app never shows it.
const now = Date.now();
const MIN = 60000;
const HR = 60 * MIN;
const today = (h, m = 0) => new Date(now).setHours(h, m, 0, 0);
const day = (n, h, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + n); return d.setHours(h, m, 0, 0); };

const mail = [
  ['m1', 'Priya Raman', 'priya@northwind.dev', 'Heat shield numbers for this afternoon', 9, true, 'Hi,\n\nThe last thermal run finished overnight. Peak came in at 1,412°, about 3% under the limit, so we have margin but not a lot of it.\n\nI’d like to walk through the shoulder region together at the review. The full table is in the shared folder.\n\nPriya'],
  ['m2', 'Tomás Ferreira', 'tomas@northwind.dev', 'Supplier quote came back lower', 150, true, 'Good news on the titanium quote: 11% under what we budgeted, with a six-week lead time.\n\nIf you’re happy, I’ll confirm on Monday.\n\nTomás'],
  ['m3', 'City Library', 'holds@library.example', 'Your hold is ready to collect', 1500, false, 'The Order of Time is waiting for you at the front desk. We’ll keep it for seven days.'],
  ['m4', 'Hana Sato', 'hana@fieldnotes.example', 'Photos from the ridge walk', 3100, false, 'Finally went through them! The one of you and the marmot is a keeper.\n\nHana'],
].map(([ref, from, address, subject, m, unread, body]) => ({ id: `mail:${ref}`, ref, kind: 'mail', from, address, subject, text: '', ts: now - m * MIN, unread, body }));

const texts = [
  { ref: 1, from: 'Maya Lindqvist', address: '+4670000001', m: 3, unread: true, thread: [['them', 'are you still good for the climb tonight?'], ['me', 'yes! 6:30 at the wall?'], ['them', 'perfect. bringing the spare harness']] },
  { ref: 2, from: 'Dad', address: '+4670000002', m: 65, unread: false, thread: [['them', 'Found your old telescope in the attic'], ['me', 'no way. does it still focus?'], ['them', 'Better than my eyes do']] },
  { ref: 3, from: 'Priya Raman', address: 'priya@northwind.dev', m: 420, unread: false, thread: [['me', 'how did the thermal run go?'], ['them', 'Still cooking, will email you in the morning']] },
].map((t) => ({ id: `im:${t.ref}`, ref: t.ref, guid: `demo-${t.ref}`, kind: 'imessage', from: t.from, address: t.address, subject: '', text: t.thread.at(-1)[1], ts: now - t.m * MIN, unread: t.unread, thread: t.thread.map(([w, text], i) => ({ id: i, mine: w === 'me', text, from: w === 'me' ? '' : t.from, ts: now - (t.m + (t.thread.length - i - 1) * 4) * MIN })) }));

const events = [
  ['Stand-up', today(9, 30), 0.5, '', [], ''],
  ['Heat shield review', today(14), 1, 'Room 4', [['Priya Raman', 'priya@northwind.dev'], ['Tomás Ferreira', 'tomas@northwind.dev']], 'https://meet.google.com/abc-defg-hij'],
  ['Climb with Maya', today(18, 30), 2, 'The Wall, Södermalm', [], ''],
  ['Titanium supplier call', day(1, 10), 0.75, '', [['Tomás Ferreira', 'tomas@northwind.dev']], 'https://zoom.us/j/123456'],
  ['Dentist', day(1, 15, 30), 0.5, 'Odenplan 4', [], ''],
  ['Launch window planning', day(3, 11), 1.5, 'Room 2', [['Priya Raman', 'priya@northwind.dev']], ''],
  ['Materials conference', day(4, 0), 48, 'Göteborg', [], '', true],
  ['Talk on heat shields', day(5, 13), 1, 'Hall B', [['Hana Sato', 'hana@fieldnotes.example']], ''],
  ['Late train home', day(5, 22, 40), 3.5, '', [], ''],
].map(([title, start, hrs, location, people, join, allDay = false], i) => ({ id: `e${i}`, title, start, end: start + hrs * HR, allDay, location, calendar: 'Work', url: '', join, people: people.map(([name, address]) => ({ name, address })) }));

// Apple's own apps are known by identifier; the rest say what they are.
const installed = [
  ...['Finder finder', 'Safari Safari', 'Notes Notes', 'Calendar iCal', 'Mail mail', 'Reminders reminders', 'Pages iWork.Pages', 'Numbers iWork.Numbers', 'Keynote iWork.Keynote', 'Preview Preview',
    'Messages MobileSMS', 'FaceTime FaceTime', 'Photos Photos', 'GarageBand garageband10', 'iMovie iMovieApp', 'Music Music', 'Podcasts podcasts', 'TV TV', 'Chess Chess',
    'Books iBooksX', 'Dictionary Dictionary', 'News news', 'Maps Maps', 'Weather weather', 'Home Home', 'Clock clock', 'Xcode dt.Xcode', 'App Store AppStore', 'Calculator calculator',
    'Font Book FontBook', 'Image Capture Image_Capture', 'Passwords Passwords', 'Shortcuts shortcuts', 'System Settings systempreferences', 'Terminal Terminal', 'Time Machine backup.launcher', 'Voice Memos VoiceMemos',
  ].map((s) => [s.slice(0, s.lastIndexOf(' ')), `com.apple.${s.slice(s.lastIndexOf(' ') + 1)}`, '']),
  ...['Activity Monitor', 'Audio MIDI Setup', 'ColorSync Utility', 'Console', 'Digital Colour Meter', 'Disk Utility', 'Screenshot', 'System Information'].map((n) => [n, `com.apple.${n.replaceAll(' ', '')}`, 'utilities']),
  ...Object.entries({ Slack: 'business', Zoom: 'business', Signal: 'social-networking', WhatsApp: 'social-networking', Figma: 'graphics-design', Blender: 'graphics-design', 'Affinity Designer 2': 'graphics-design',
    Stellarium: 'education', 'Visual Studio Code': 'developer-tools', Docker: 'developer-tools', TablePlus: 'developer-tools', OrbitView: '', 'Telescope Control Panel': '' }).map(([n, c]) => [n, `example.${n.replaceAll(' ', '')}`, c]),
].map(([name, id, category]) => ({ name, id, category: category && `public.app-category.${category}`, path: `/Applications/${name}.app`, icon: '' }));
let running = ['Finder', 'Safari', 'Notes', 'Figma', 'Terminal', 'Music'].map((n, i) => ({ ...installed.find((a) => a.name === n), pid: i + 1 }));

const daily = [310, 540, 120, 0, 880, 1240, 960, 430, 210, 720, 1510, 1080, 640, 1184].map((k, i) => ({ ts: day(i - 13, 0), tokens: k * 1000 }));
const ai = {
  found: true, today: 1184000, cachedToday: 9630000, last5h: 412000, days: daily,
  models: [
    { model: 'Claude Opus', tool: 'Claude Code', tokens: 742000 },
    { model: 'Claude Haiku', tool: 'Claude Code', tokens: 268000 },
    { model: 'GPT Codex', tool: 'Codex', tokens: 174000 },
  ],
  windows: [{ label: 'Codex, 5 hours', percent: 34, resets: now + 2.2 * HR }, { label: 'Codex, 7 days', percent: 61, resets: now + 74 * HR }],
};

// What each day went to: Opus and Haiku in Claude Code, then Codex.
ai.detail = daily.map(({ tokens }, i) => {
  const codex = [0.3, 0.12, 0, 0, 0.25, 0.52, 0.1][i % 7];
  const [opus, haiku, gpt] = i === 13 ? ai.models.map((m) => m.tokens) : [0.74 * (1 - codex), 0.26 * (1 - codex), codex].map((x) => Math.round(x * tokens));
  const used = (list) => list.filter((x) => x.tokens).sort((a, b) => b.tokens - a.tokens);
  return {
    tools: used([{ tool: 'Claude Code', tokens: opus + haiku }, { tool: 'Codex', tokens: gpt }]),
    models: used([opus, haiku, gpt].map((n, k) => ({ ...ai.models[k], tokens: n }))),
    projects: used([['thermal-model', opus], ['launch-planner', gpt], ['telescope', haiku]].map(([name, n]) => ({ name, tokens: n }))),
  };
});

const weather = {
  now: 14, code: 2, high: 17, low: 8, sunrise: 372, sunset: 1158,
  hours: Array.from({ length: 24 }, (_, i) => ({ hour: i, temp: Math.round(12 - 5 * Math.cos(((i - 3) / 24) * Math.PI * 2)), rain: [0, 0, 0, 5, 10, 10, 5, 0, 0, 5, 10, 15, 20, 30, 35, 55, 70, 85, 75, 60, 40, 30, 10, 5][i], code: i > 14 && i < 20 ? 61 : 2 })),
};

weather.now = weather.hours[new Date(now).getHours()].temp;
const local = (ts) => { const d = new Date(ts); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
weather.week = [[17, 8, 61, null], [15, 7, 2, [30, 9]], [19, 9, 0, [5, 12]], [21, 11, 1, [5, 12]], [16, 10, 63, [90, 11]], [13, 6, 61, [70, 18]], [14, 5, 3, [15, 6]]].map(([high, low, code, wet], i) => ({
  date: local(day(i, 0)), high, low, code, chance: wet ? Array.from({ length: 24 }, (_, x) => Math.max(0, wet[0] - 12 * Math.abs(x - wet[1]))) : weather.hours.map((x) => x.rain),
}));

const topics = [
  { id: 't1', title: 'Ablative heat shield materials', notes: 'PICA vs cork phenolic\n\nCork is a third of the cost but chars unevenly above 1,300°.\n\n“An ablative shield chars, melts and wears away on purpose, and each layer that leaves takes its heat with it.”\nAtmospheric entry\nhttps://en.wikipedia.org/wiki/Atmospheric_entry\n\nAsk Priya about the shoulder region.\n', tabs: [{ url: 'https://en.wikipedia.org/wiki/Atmospheric_entry', title: 'Atmospheric entry' }, { url: 'https://www.google.com/search?q=PICA+vs+cork', title: 'PICA vs cork' }], updated: now - 5 * HR },
  { id: 't2', title: 'Restoring an old telescope', notes: 'Mirror can be re-silvered at home.\n', tabs: [{ url: 'https://en.wikipedia.org/wiki/Newtonian_telescope', title: 'Newtonian telescope' }], updated: now - 50 * HR },
];

// What the preview shows where the Mac app has the live page.
export const samplePages = {
  'https://en.wikipedia.org/wiki/Atmospheric_entry': [
    'A craft coming home from orbit is moving at nearly eight kilometres a second. All of that energy has to go somewhere, and most of it goes into the air ahead of it, which is squeezed so quickly that it glows.',
    'A blunt shape keeps the hottest gas away from the craft. The shock wave stands off in front of the shield, and most of the heat is carried around the sides instead of through it.',
    'What reaches the surface is taken by the shield itself. An ablative shield chars, melts and wears away on purpose, and each layer that leaves takes its heat with it.',
    'Reusable craft use tiles that radiate the heat back out instead. They last longer, but they are fragile and have to be checked one by one after every flight.',
  ],
  'https://www.google.com/search?q=PICA+vs+cork': [
    'PICA is a light carbon felt soaked in phenolic resin. It takes the most heat for its weight, so it is what capsules coming back from deep space are covered with.',
    'Cork bound with resin is cheap and easy to shape by hand. It has long covered the parts of rockets and capsules that get warm rather than white hot, though it wears away less evenly.',
  ],
  'https://en.wikipedia.org/wiki/Newtonian_telescope': [
    'A Newtonian telescope gathers light with a curved mirror at the bottom of an open tube, and a small flat mirror near the top turns that light out to the side, where the eyepiece is.',
    'The mirrors carry a very thin coating of metal that dulls over the years. It can be taken off and laid down again without touching the shape of the glass underneath.',
  ],
};

const settings = { setupDone: true, place: { name: 'Stockholm', region: 'Sweden', lat: 59.3, lon: 18.1 }, units: 'celsius', mail: true, messages: true, calendar: true, services: ['slack', 'teams'], searchEngine: 'google', assistant: 'claude', hotkey: 'Alt+Space', takeover: false, openAtLogin: false, appGroups: {} };
const system = {
  battery: { percent: 82, charging: false, left: 250, doing: 'draining' }, volume: { level: 40, muted: false }, wifi: true, network: { up: true, name: 'Skylab' }, dark: true, focus: false,
  bluetooth: { on: true, connected: [{ name: 'Magic Keyboard', kind: 'Keyboard' }, { name: 'AirPods Pro', kind: 'Headphones' }] },
  music: { app: 'Music', ready: true, playing: true, title: 'Clair de lune', artist: 'Claude Debussy' }, storage: { total: 994.7e9, free: 312.4e9 },
};
const songs = [['Clair de lune', 'Claude Debussy'], ['Spiegel im Spiegel', 'Arvo Pärt'], ['An Ending (Ascent)', 'Brian Eno']];

export function demoBridge() {
  let emit = () => {};
  const push = (key, value) => emit({ key, value: structuredClone(value) });
  const quiet = async () => {};
  const api = {
    boot: async () => ({ settings, topics, isMac: true, version: 'preview' }),
    loaded: async () => {
      for (const [k, v] of Object.entries({ weather, ai, mail, messages: texts, calendar: events, running, system, installed })) push(k, v);
    },
    refresh: quiet,
    settings: async (p) => {
      Object.assign(settings, p);
      for (const [k, v] of Object.entries({ mail, messages: texts, calendar: events })) if (k in p) push(k, p[k] ? v : null);
      return settings;
    },
    topics: quiet,
    findPlace: async (name) => [{ name, region: 'Sample result', lat: 0, lon: 0 }],
    readMail: async (ref) => mail.find((x) => x.ref === ref).body,
    markRead: async (ref) => { mail.find((x) => x.ref === ref).unread = false; push('mail', mail); },
    replyMail: async () => { throw new Error('In the Mac app, this opens a reply in Mail.'); },
    readThread: async (ref) => { const t = texts.find((x) => x.ref === ref); if (t.unread) { t.unread = false; push('messages', texts); } return structuredClone(t.thread); },
    sendMessage: async (guid, text) => { const t = texts.find((x) => x.guid === guid); t.thread.push({ id: t.thread.length, mine: true, text, from: '', ts: Date.now() }); t.text = `You: ${text}`; t.ts = Date.now(); push('messages', texts); },
    openApp: async (p) => { const a = installed.find((x) => x.path === p); if (!running.some((x) => x.path === p)) { running = [...running, { ...a, pid: Date.now() }]; push('running', running); } throw new Error(`In the Mac app, this opens ${a.name}.`); },
    quitApp: async (pid) => { running = running.filter((a) => a.pid !== pid); push('running', running); },
    findFiles: async (q) => ['Thermal run 14.numbers', 'Launch checklist.pdf', 'Ridge walk.jpg'].filter((n) => n.toLowerCase().includes(q.toLowerCase())).map((name) => ({ name, path: `/${name}`, folder: '~/Documents' })),
    setVolume: async (n) => { system.volume = { level: Number(n), muted: false }; push('system', system); },
    setWifi: async (v) => { system.wifi = v; push('system', system); },
    setDark: async (v) => { system.dark = v; push('system', system); },
    setMuted: async (v) => { system.volume.muted = v; push('system', system); },
    setBluetooth: async (v) => { system.bluetooth = { on: v, connected: [] }; push('system', system); },
    doNotDisturb: async () => { system.focus = !system.focus; push('system', system); },
    music: async (app, what = 'look') => {
      const step = { next: 1, back: -1 }[what] || 0, at = songs.findIndex(([t]) => t === system.music.title);
      const [title, artist] = songs[(at + step + songs.length) % songs.length];
      system.music = { ...system.music, title, artist, playing: what === 'toggle' ? !system.music.playing : system.music.playing };
      push('system', system);
      return system.music;
    },
  };
  return {
    demo: true,
    call: async (name, ...args) => {
      if (!api[name]) return { error: 'This works in the Mac app, not in the preview.' };
      try { return { value: await api[name](...args) }; } catch (e) { return { error: e.message }; }
    },
    on: (name, fn) => { if (name === 'data') emit = fn; },
  };
}
