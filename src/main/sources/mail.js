// Apple Mail, so every account already set up on the Mac arrives without a new sign-in.
const { applescript, run, explain } = require('../exec');

const US = '\u001f';
const RS = '\u001e';

const LIST = `
on run argv
  set US to character id 31
  set RS to character id 30
  set out to ""
  set rightNow to current date
  set lim to (item 1 of argv) as integer
  with timeout of 60 seconds
  tell application "Mail"
    set boxes to {}
    try
      set boxes to mailboxes of inbox
    end try
    if (count of boxes) is 0 then set boxes to {inbox}
    repeat with b in boxes
      try
        set n to count of messages of b
        if n > lim then set n to lim
        if n > 0 then
          repeat with m in (messages 1 thru n of b)
            try
              set age to (rightNow - (date received of m)) as integer
              set out to out & (id of m) & US & (sender of m) & US & (subject of m) & US & age & US & (read status of m) & RS
            end try
          end repeat
        end if
      end try
    end repeat
  end tell
  end timeout
  return out
end run`;

const one = (body) => `
on run argv
  tell application "Mail"
    set m to first message of inbox whose id is ((item 1 of argv) as integer)
    ${body}
  end tell
end run`;

function parseSender(raw) {
  const m = raw.match(/^\s*"?(.*?)"?\s*<([^>]+)>\s*$/);
  const address = (m ? m[2] : raw).trim();
  return { from: (m && m[1].trim()) || address, address: address.toLowerCase() };
}

function parseList(out, now = Date.now()) {
  return out
    .split(RS)
    .map((r) => r.replace(/^\n/, '').split(US))
    .filter((f) => f.length === 5)
    .map(([id, sender, subject, age, read]) => ({
      id: `mail:${id}`,
      ref: id,
      kind: 'mail',
      ...parseSender(sender),
      subject: subject.trim() || 'No subject',
      text: '',
      ts: now - Number(age) * 1000,
      unread: read !== 'true',
    }));
}

async function getMail() {
  try {
    // Mail has to be running to sync. -g and -j keep it in the background.
    await run('/usr/bin/open', ['-gja', 'Mail']);
    return parseList(await applescript(LIST, [20], { timeout: 70000 }));
  } catch (err) {
    throw explain(err, 'Mail');
  }
}

const wrap = (p) => p.catch((err) => { throw explain(err, 'Mail'); });
const readMail = (id) => wrap(applescript(one('return content of m'), [id]).then((s) => s.trim().slice(0, 40000)));
const markRead = (id) => wrap(applescript(one('set read status of m to true'), [id]));
// Replies open in Mail's own window: it keeps threading, signatures and attachments right.
const replyMail = (id) => wrap(applescript(one('reply m with opening window\n    activate'), [id]));

module.exports = { getMail, readMail, markRead, replyMail, parseList, parseSender };
