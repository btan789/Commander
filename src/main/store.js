const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  setupDone: false,
  place: null, // { name, lat, lon }
  units: 'celsius',
  mail: false,
  messages: false,
  calendar: false,
  services: [], // ids from renderer/services.js
  appGroups: {}, // apps the person moved: app identifier -> group, from renderer/systems/app-groups.js
  searchEngine: 'google',
  assistant: 'claude',
  hotkey: 'Alt+Space',
  takeover: false,
  openAtLogin: false,
};

class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    try {
      this.value = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      // Keep an unreadable file rather than silently writing over it.
      if (err.code !== 'ENOENT') fs.copyFileSync(file, `${file}.unreadable`);
      this.value = fallback;
    }
  }
  set(value) {
    this.value = value;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { JsonFile, DEFAULTS };
