const { execFile } = require('node:child_process');

function run(cmd, args = [], { timeout = 20000, maxBuffer = 32 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(new Error((stderr || err.message).trim()), { exit: err.code }));
      else resolve(stdout);
    });
  });
}

// Values always travel as argv, never spliced into script source.
const applescript = (src, args = [], opts) => run('/usr/bin/osascript', ['-e', src, ...args.map(String)], opts);
const jxa = (src, args = [], opts) =>
  run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', src, ...args.map(String)], opts).then((s) => JSON.parse(s));

// An error the interface can explain and act on.
class SourceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function explain(err, app) {
  const m = String(err.message || err);
  if (/-1743|not authori[sz]ed to send apple events/i.test(m))
    return new SourceError('automation', `Allow Commander to control ${app} in System Settings, under Privacy & Security, Automation.`);
  if (/authorization denied|unable to open database|operation not permitted/i.test(m))
    return new SourceError('full-disk', `Give Commander Full Disk Access in System Settings to read ${app}, then reopen Commander.`);
  return new SourceError('failed', `${app} didn’t respond. Commander will try again shortly.`);
}

module.exports = { run, applescript, jxa, SourceError, explain };
