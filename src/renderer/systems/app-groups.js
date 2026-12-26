// Which group an app belongs to: where the person put it, then the well-known ones, then what the app says about itself.

// In the order they sit on the orbit. No more than nine, so the orbit goes all the way round.
export const GROUPS = [
  ['work', 'Work'], ['social', 'Social'], ['creative', 'Creative'], ['play', 'Play'], ['learn', 'Read and learn'],
  ['life', 'Everyday'], ['code', 'Code'], ['tools', 'Utilities'], ['other', 'Other'],
].map(([id, name]) => ({ id, name }));
const isGroup = (id) => GROUPS.some((g) => g.id === id);

// public.app-category.<name>, as written in an app's Info.plist.
const CATEGORIES = {
  business: 'work', productivity: 'work', finance: 'work',
  'social-networking': 'social',
  'graphics-design': 'creative', photography: 'creative', video: 'creative',
  music: 'play', entertainment: 'play', games: 'play', sports: 'play',
  books: 'learn', education: 'learn', news: 'learn', reference: 'learn', magazines: 'learn',
  lifestyle: 'life', travel: 'life', weather: 'life', 'healthcare-fitness': 'life', medical: 'life', navigation: 'life', 'food-drink': 'life', shopping: 'life',
  'developer-tools': 'code',
  utilities: 'tools',
};

// Apps that say nothing about themselves, or something unhelpful. A name ending in .* covers everything a maker ships.
const KNOWN = new Map(Object.entries({
  work: `com.apple.mail com.apple.iCal com.apple.AddressBook com.apple.Notes com.apple.reminders com.apple.freeform com.apple.Preview com.apple.TextEdit
    com.apple.Stickies com.apple.iWork.* com.apple.Safari com.google.Chrome org.mozilla.firefox company.thebrowser.Browser company.thebrowser.dia com.brave.Browser
    com.microsoft.edgemac com.operasoftware.Opera com.vivaldi.Vivaldi com.kagi.kagimacOS com.microsoft.Word com.microsoft.Excel com.microsoft.Powerpoint com.microsoft.Outlook
    com.microsoft.onenote.mac com.microsoft.teams com.microsoft.teams2 com.tinyspeck.slackmacgap us.zoom.xos notion.id md.obsidian com.linear
    com.culturedcode.ThingsMac org.libreoffice.script org.mozilla.thunderbird com.adobe.Reader com.adobe.Acrobat.Pro com.openai.chat com.anthropic.claudefordesktop`,
  social: `com.apple.MobileSMS com.apple.FaceTime com.apple.mobilephone net.whatsapp.WhatsApp desktop.WhatsApp org.whispersystems.signal-desktop com.tdesktop.Telegram
    ru.keepcoder.Telegram com.hnc.Discord com.facebook.archon com.skype.skype`,
  creative: `com.apple.Photos com.apple.PhotoBooth com.apple.iMovieApp com.apple.FinalCut com.apple.motionapp com.apple.Compressor com.apple.logic10 com.apple.garageband10
    com.apple.mainstage3 com.apple.GenerativePlaygroundApp com.figma.Desktop com.adobe.* com.seriflabs.* com.bohemiancoding.sketch3 com.canva.CanvaDesktop
    org.blenderfoundation.blender org.gimp.* org.inkscape.Inkscape org.kde.krita org.audacityteam.audacity com.ableton.live com.obsproject.obs-studio
    com.blackmagic-design.DaVinciResolve`,
  play: `com.apple.Music com.apple.TV com.apple.podcasts com.apple.QuickTimePlayerX com.apple.Chess com.apple.games com.spotify.client org.videolan.vlc com.colliderli.iina
    tv.plex.desktop com.valvesoftware.steam com.epicgames.EpicGamesLauncher com.mojang.minecraftlauncher`,
  learn: `com.apple.iBooksX com.apple.news com.apple.Dictionary com.apple.tips com.amazon.Lassen org.zotero.zotero net.ankiweb.dtop net.kovidgoyal.calibre`,
  life: `com.apple.Maps com.apple.weather com.apple.Home com.apple.findmy com.apple.clock com.apple.stocks com.apple.journal`,
  code: `com.apple.dt.* com.apple.ScriptEditor2 com.microsoft.VSCode com.todesktop.230313mzl4w4u92 dev.zed.Zed com.sublimetext.* com.jetbrains.* com.google.android.studio
    com.github.GitHubClient com.docker.docker com.postmanlabs.mac com.openai.codex`,
  tools: `com.apple.finder com.apple.systempreferences com.apple.AppStore com.apple.calculator com.apple.VoiceMemos com.apple.FontBook com.apple.Image_Capture com.apple.Automator
    com.apple.shortcuts com.apple.Terminal com.apple.Passwords com.apple.backup.launcher com.apple.siri.launcher com.apple.exposelauncher com.apple.launchpad.launcher
    com.apple.apps.launcher com.apple.ScreenContinuity com.googlecode.iterm2 dev.warp.Warp-Stable com.mitchellh.ghostty net.kovidgoyal.kitty org.alacritty
    com.adobe.acc.AdobeCreativeCloud com.1password.1password com.bitwarden.desktop com.raycast.macos com.runningwithcrayons.Alfred com.getdropbox.dropbox com.google.drivefs
    fr.handbrake.HandBrake`,
}).flatMap(([group, ids]) => ids.split(/\s+/).map((id) => [id.toLowerCase(), group])));

// An app keeps its place when it's updated or moved, so it's remembered by identifier where it has one.
export const whoIs = (app) => app.id || app.path;

export function usualGroup({ id = '', category = '', path = '' }) {
  let name = id.toLowerCase();
  if (KNOWN.has(name)) return KNOWN.get(name);
  while (name.includes('.')) {
    name = name.slice(0, name.lastIndexOf('.'));
    if (KNOWN.has(`${name}.*`)) return KNOWN.get(`${name}.*`);
  }
  if (/^\/(System\/)?Applications\/Utilities\//.test(path)) return 'tools';
  const said = category.replace(/^public\.app-category\./, '');
  if (Object.hasOwn(CATEGORIES, said)) return CATEGORIES[said];
  return said.endsWith('-games') ? 'play' : 'other';
}

export function groupOf(app, moved) {
  const chosen = moved && Object.hasOwn(moved, whoIs(app)) && moved[whoIs(app)];
  return isGroup(chosen) ? chosen : usualGroup(app);
}

// What to save when an app is put in a group. Back where it would be anyway, nothing needs remembering.
export function move(moved, app, group) {
  const next = { ...moved };
  delete next[whoIs(app)];
  if (isGroup(group) && group !== usualGroup(app)) next[whoIs(app)] = group;
  return next;
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Every app once, in its group: open ones first, then by name. Groups with nothing in them are left out.
export function groupApps(installed, running, moved) {
  const list = (installed || []).map((a) => ({ ...a, pid: null }));
  const at = new Map(list.map((a) => [a.path, a])), named = new Map(list.filter((a) => a.id).map((a) => [a.id, a]));
  for (const r of running || []) {
    const same = at.get(r.path) || named.get(r.id);
    if (same && !same.pid) same.pid = r.pid;
    else if (!same || same.path !== r.path) { const loose = { ...r }; list.push(loose); at.set(r.path, loose); }
  }
  const sets = new Map(GROUPS.map((g) => [g.id, { ...g, apps: [] }]));
  for (const a of list) sets.get(groupOf(a, moved)).apps.push(a);
  return [...sets.values()].filter((g) => g.apps.length).map((g) => ({
    ...g, open: g.apps.filter((a) => a.pid).length, apps: g.apps.sort((a, b) => !!b.pid - !!a.pid || byName.compare(a.name, b.name)),
  }));
}

// How large icons are in the middle and how much room each has, in u. An open one is always the larger, in any group.
export const sizes = (closed, open) => ({
  closed: closed > 12 || open > 5 ? [42, 87] : closed > 5 ? [54, 86] : [58, 100],
  open: closed > 12 || open > 12 ? [60, 87] : open > 5 ? [66, 100] : open > 3 ? [80, 104] : [96, 142],
});
