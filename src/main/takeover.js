// Moves the Dock and menu bar out of the way everywhere, not just while Commander is in front.
// The original settings are saved before anything changes and put back on quit.
const fs = require('node:fs');
const { run, applescript, explain } = require('./exec');

const KEYS = { 'autohide': 'bool', 'autohide-delay': 'float', 'autohide-time-modifier': 'float' };
const readKey = (k) => run('/usr/bin/defaults', ['read', 'com.apple.dock', k]).then((s) => s.trim(), () => null);
const writeKey = (k, v) => run('/usr/bin/defaults', ['write', 'com.apple.dock', k, `-${KEYS[k]}`, KEYS[k] === 'bool' ? (v === '1' ? 'true' : 'false') : v]);
const restartDock = () => run('/usr/bin/killall', ['Dock']).catch(() => {});
// The first time, macOS asks for permission here, so leave time to answer.
const menuBarHides = () => applescript('tell application "System Events" to get autohide menu bar of dock preferences', [], { timeout: 120000 }).then((s) => s.trim() === 'true');
const hideMenuBar = (on) => applescript(`tell application "System Events" to set autohide menu bar of dock preferences to ${on ? 'true' : 'false'}`);

async function apply(file) {
  if (!fs.existsSync(file)) {
    const saved = { dock: {} };
    // Ask about the menu bar first: if permission is refused, nothing has changed yet.
    try { saved.menuBar = await menuBarHides(); } catch (err) { throw explain(err, 'System Events'); }
    for (const k of Object.keys(KEYS)) saved.dock[k] = await readKey(k);
    fs.writeFileSync(file, JSON.stringify(saved));
  }
  await hideMenuBar(true);
  await writeKey('autohide', '1');
  await writeKey('autohide-delay', '1000');
  await writeKey('autohide-time-modifier', '0');
  await restartDock();
}

async function restore(file) {
  if (!fs.existsSync(file)) return;
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of Object.keys(KEYS)) {
    if (saved.dock[k] === null) await run('/usr/bin/defaults', ['delete', 'com.apple.dock', k]).catch(() => {});
    else await writeKey(k, saved.dock[k]);
  }
  await restartDock();
  await hideMenuBar(saved.menuBar);
  fs.unlinkSync(file);
}

module.exports = { apply, restore };
