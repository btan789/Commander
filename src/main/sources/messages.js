// iMessage and SMS from the Mac's own Messages database (read only). Needs Full Disk Access.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, applescript, explain } = require('../exec');

const DB = path.join(os.homedir(), 'Library/Messages/chat.db');
const CONTACTS = path.join(os.homedir(), 'Library/Application Support/AddressBook');
const TS = '(m.date / 1000000 + 978307200000)';

async function query(db, sql) {
  const out = await run('/usr/bin/sqlite3', ['-readonly', '-json', db, sql]);
  return out.trim() ? JSON.parse(out) : [];
}

// Recent macOS leaves message.text empty and stores a typedstream blob instead:
// NSString, a short header ending in '+', a length, then UTF-8.
function decodeBody(hex) {
  if (!hex) return '';
  const buf = Buffer.from(hex, 'hex');
  const at = buf.indexOf('NSString');
  if (at < 0) return '';
  let i = buf.indexOf(0x2b, at + 8);
  if (i < 0) return '';
  i += 1;
  let len = buf[i++];
  if (len === 0x81) { len = buf.readUInt16LE(i); i += 2; }
  else if (len === 0x82) { len = buf.readUInt32LE(i); i += 4; }
  return buf.subarray(i, i + len).toString('utf8');
}

const clean = (text, body) => (text || decodeBody(body) || '').replace(/\ufffc/g, '').trim() || 'Attachment';
const phoneKey = (s) => (s.includes('@') ? s.toLowerCase() : s.replace(/\D/g, '').slice(-9));

let names = null;
async function contactNames() {
  if (names) return names;
  const found = new Map();
  let dbs = [path.join(CONTACTS, 'AddressBook-v22.abcddb')];
  try {
    dbs = dbs.concat(fs.readdirSync(path.join(CONTACTS, 'Sources')).map((d) => path.join(CONTACTS, 'Sources', d, 'AddressBook-v22.abcddb')));
  } catch { /* no synced accounts, or no access: numbers are shown instead */ }
  for (const db of dbs.filter((d) => fs.existsSync(d))) {
    try {
      const rows = await query(db, `
        SELECT TRIM(COALESCE(r.ZFIRSTNAME,'') || ' ' || COALESCE(r.ZLASTNAME,'')) name, r.ZORGANIZATION org, x.v
        FROM ZABCDRECORD r JOIN (
          SELECT ZOWNER o, ZFULLNUMBER v FROM ZABCDPHONENUMBER UNION ALL SELECT ZOWNER, ZADDRESS FROM ZABCDEMAILADDRESS
        ) x ON x.o = r.Z_PK WHERE x.v IS NOT NULL`);
      for (const r of rows) if (r.name || r.org) found.set(phoneKey(r.v), r.name || r.org);
    } catch { /* same */ }
  }
  if (found.size) names = found;
  return found;
}

const LIST_SQL = `
  SELECT c.ROWID id, c.guid, c.display_name title, c.chat_identifier ident, c.style,
    m.text, hex(m.attributedBody) body, m.is_from_me mine, ${TS} ts, h.id handle,
    (SELECT COUNT(*) FROM chat_message_join j JOIN message u ON u.ROWID = j.message_id
      WHERE j.chat_id = c.ROWID AND u.is_from_me = 0 AND u.is_read = 0 AND u.item_type = 0
        AND u.date > (strftime('%s','now') - 978307200 - 30*86400) * 1000000000) unread
  FROM chat c
  JOIN (SELECT chat_id, MAX(message_id) mid FROM chat_message_join GROUP BY chat_id) l ON l.chat_id = c.ROWID
  JOIN message m ON m.ROWID = l.mid
  LEFT JOIN handle h ON h.ROWID = m.handle_id
  ORDER BY m.date DESC LIMIT 40`;

async function getMessages(db = DB) {
  try {
    const who = await contactNames();
    const name = (h) => (h && who.get(phoneKey(h))) || h || '';
    return (await query(db, LIST_SQL)).map((r) => ({
      id: `im:${r.id}`,
      ref: r.id,
      guid: r.guid,
      kind: 'imessage',
      from: r.title || (r.style === 43 ? `Group with ${name(r.handle) || 'you'}` : name(r.ident)),
      address: r.ident,
      subject: '',
      text: (r.mine ? 'You: ' : '') + clean(r.text, r.body),
      ts: r.ts,
      unread: r.unread > 0,
    }));
  } catch (err) {
    throw explain(err, 'Messages');
  }
}

async function readThread(chatId, db = DB) {
  try {
    const who = await contactNames();
    const rows = await query(db, `
      SELECT m.ROWID id, m.text, hex(m.attributedBody) body, m.is_from_me mine, ${TS} ts, h.id handle
      FROM message m JOIN chat_message_join j ON j.message_id = m.ROWID LEFT JOIN handle h ON h.ROWID = m.handle_id
      WHERE j.chat_id = ${Number(chatId)} AND m.item_type = 0 AND m.associated_message_type = 0
      ORDER BY m.date DESC LIMIT 60`);
    return rows.reverse().map((r) => ({
      id: r.id, mine: !!r.mine, ts: r.ts, text: clean(r.text, r.body),
      from: r.mine ? '' : who.get(phoneKey(r.handle || '')) || r.handle || '',
    }));
  } catch (err) {
    throw explain(err, 'Messages');
  }
}

const SEND = `on run argv
  tell application "Messages" to send (item 2 of argv) to chat id (item 1 of argv)
end run`;
const sendMessage = (guid, text) => applescript(SEND, [guid, text]).catch((err) => { throw explain(err, 'Messages'); });

module.exports = { getMessages, readThread, sendMessage, decodeBody, phoneKey };
