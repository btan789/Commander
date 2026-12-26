import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { GROUPS, groupApps, groupOf, move, usualGroup, sizes } from '../src/renderer/systems/app-groups.js';

const load = Module._load;
Module._load = (id, ...rest) => (id === 'electron' ? { app: {}, nativeImage: {} } : load(id, ...rest));
const { findApps, details, parseAbout, openApp, quitApp } = createRequire(import.meta.url)('../src/main/sources/mac.js');

const cat = (c) => `public.app-category.${c}`;

test('apps: groups fit once round the orbit', () => {
  assert.ok(GROUPS.length <= 9);
  assert.equal(new Set(GROUPS.map((g) => g.id)).size, GROUPS.length);
});

test('apps: a group from what is known, then what the app says, then where it is', () => {
  for (const [app, group] of [
    [{ id: 'com.apple.Terminal' }, 'tools'],
    [{ id: 'com.apple.DiskUtility', path: '/System/Applications/Utilities/Disk Utility.app' }, 'tools'],
    [{ id: 'com.apple.logic10', category: cat('music') }, 'creative'],
    [{ id: 'com.apple.iWork.Pages' }, 'work'],
    [{ id: 'COM.ADOBE.Photoshop' }, 'creative'],
    [{ id: 'com.adobe.Reader' }, 'work'],
    [{ id: 'com.jetbrains.intellij.ce' }, 'code'],
    [{ id: 'org.gimp.gimp-2.10' }, 'creative'],
    [{ id: 'x.y', category: cat('social-networking') }, 'social'],
    [{ id: 'x.y', category: cat('strategy-games') }, 'play'],
    [{ id: 'x.y', category: cat('constructor') }, 'other'],
    [{ id: 'x.y' }, 'other'],
    [{ path: '/Applications/Plain.app' }, 'other'],
  ]) assert.equal(usualGroup(app), group, JSON.stringify(app));
  for (const c of ['business', 'developer-tools', 'education', 'entertainment', 'finance', 'games', 'graphics-design', 'healthcare-fitness', 'lifestyle', 'medical', 'music', 'news', 'photography', 'productivity', 'reference', 'social-networking', 'sports', 'travel', 'utilities', 'video', 'weather'])
    assert.notEqual(usualGroup({ id: 'x.y', category: cat(c) }), 'other', c);
});

test('apps: moving one is remembered, and forgotten when it goes back', () => {
  const app = { id: 'a.b', category: cat('music'), path: '/Applications/A.app' };
  const moved = move({ 'c.d': 'work' }, app, 'learn');
  assert.deepEqual(moved, { 'c.d': 'work', 'a.b': 'learn' });
  assert.equal(groupOf(app, moved), 'learn');
  assert.equal(groupOf({ ...app, path: '/elsewhere/A.app' }, moved), 'learn');
  assert.deepEqual(move(moved, app, 'play'), { 'c.d': 'work' });
  assert.equal(groupOf(app, { 'a.b': 'gone' }), 'play');
  assert.equal(groupOf({ path: '/P.app' }, move(undefined, { path: '/P.app' }, 'work')), 'work');
  assert.equal(groupOf({ id: 'constructor' }, {}), 'other');
});

test('apps: each app once, open ones first, no empty groups', () => {
  const at = (name, id, category = '') => ({ name, id, category, path: `/Applications/${name}.app` });
  const installed = [at('beta', 'x.beta', cat('games')), at('Alpha', 'x.alpha', cat('games')), at('Zed 10', 'x.z10', cat('games')), at('Zed 9', 'x.z9', cat('games')), at('Safari', 'com.apple.Safari')];
  const running = [{ ...installed[3], pid: 9 }, { name: 'Safari', id: 'com.apple.Safari', path: '/System/Cryptexes/App/Safari.app', pid: 7 }, { name: 'Loose', id: 'x.loose', path: '/Users/a/Downloads/Loose.app', pid: 8 }];
  const groups = groupApps(installed, running, {});
  assert.deepEqual(groups.map((g) => [g.id, g.open, g.apps.map((a) => a.name)]), [
    ['work', 1, ['Safari']], ['play', 1, ['Zed 9', 'Alpha', 'beta', 'Zed 10']], ['other', 1, ['Loose']],
  ]);
  assert.equal(groups[0].apps[0].path, '/Applications/Safari.app');
  assert.equal(installed[3].pid, undefined);
  assert.deepEqual(groupApps(null, null), []);
  assert.equal(groupApps(null, running, {}).length, 3);
  // Two copies of one app that isn't in a usual folder.
  assert.equal(groupApps([], [running[2], { ...running[2], pid: 9 }], {})[0].apps.length, 1);
});

test('apps: finds them one folder down, without uninstallers', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'commander-apps-'));
  for (const p of ['Notes.app/Contents', 'Adobe Photoshop 2026/Adobe Photoshop 2026.app', 'Adobe Photoshop 2026/Uninstall Adobe Photoshop 2026.app', 'Adobe Photoshop 2026/Presets/Deep.app', 'Old/Notes.app', '.Hidden.app']) fs.mkdirSync(path.join(dir, p), { recursive: true });
  fs.writeFileSync(path.join(dir, 'readme.txt'), '');
  const found = findApps([dir, path.join(dir, 'missing')]);
  assert.deepEqual([...found.keys()].sort(), ['Adobe Photoshop 2026.app', 'Notes.app']);
  assert.equal(found.get('Notes.app'), path.join(dir, 'Notes.app'));
});

test('apps: reads each Info.plist once, all together, and again when it changes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'commander-apps-'));
  const paths = ['A', 'B', 'C'].map((n) => path.join(dir, `${n}.app`));
  for (const p of paths.slice(0, 2)) { fs.mkdirSync(path.join(p, 'Contents'), { recursive: true }); fs.writeFileSync(path.join(p, 'Contents/Info.plist'), ''); }
  const asked = [];
  const read = async (list) => { asked.push(list); return list.map((p) => (p === paths[2] ? [null, null] : [`x.${path.basename(p, '.app')}`, cat('games')])); };
  await details(paths, async () => { throw new Error('busy'); });
  assert.deepEqual(await details(paths, read), [{ id: 'x.A', category: cat('games') }, { id: 'x.B', category: cat('games') }, { id: '', category: '' }]);
  await details(paths, read);
  fs.utimesSync(path.join(paths[1], 'Contents/Info.plist'), 1, 1);
  await details(paths, read);
  assert.deepEqual(asked, [paths, [paths[1]]]);
});

test('apps: takes only what it expects', async () => {
  assert.deepEqual(parseAbout(['com.x', 'rubbish']), { id: 'com.x', category: '' });
  assert.deepEqual(parseAbout(null), { id: '', category: '' });
  for (const p of [null, 'Safari', '/bin/sh', '/Applications/../tmp/X.app', 'x/Y.app']) await assert.rejects(openApp(p), /isn’t an app/);
  for (const pid of [undefined, '12', 0, 1, NaN, -5]) await assert.rejects(quitApp(pid), /isn’t open/);
});

test('an app that is not open is never as large as one that is, whichever group it is in', () => {
  const each = [0, 1, 3, 4, 5, 6, 12, 13, 40].flatMap((closed) => [0, 1, 3, 4, 5, 6, 12, 13, 30].map((open) => sizes(closed, open)));
  assert.ok(Math.max(...each.map((s) => s.closed[0])) < Math.min(...each.map((s) => s.open[0])));
});
