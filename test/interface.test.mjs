import test from 'node:test';
import assert from 'node:assert/strict';
import { calc, fuzzy, weatherLine, compact, shorter } from '../src/renderer/util.js';
import { connect } from '../src/renderer/links.js';
import { toUrl, unreadFromTitle } from '../src/renderer/services.js';

test('calc', () => {
  for (const [q, v] of [['2+2', 4], ['2 + 3 * 4', 14], ['(1+2)^2', 9], ['-2^2', -4], ['10 % 4', 2], ['0.1+0.2', 0.3], ['2^3^2', 512]]) assert.equal(calc(q), v, q);
  for (const q of ['2026', '1/0', '2+', 'alert(1)', '(2+3', '-5']) assert.equal(calc(q), null, q);
});

test('fuzzy puts the obvious answer first', () => {
  assert.ok(fuzzy('saf', 'Safari') > fuzzy('saf', 'Unsafe tool'));
  assert.ok(fuzzy('ss', 'System Settings') > 0);
  assert.equal(fuzzy('zzz', 'Safari'), 0);
});

test('addresses and searches', () => {
  assert.equal(toUrl('example.com/a', 'google'), 'https://example.com/a');
  assert.equal(toUrl('what is a.b testing', 'google'), 'https://www.google.com/search?q=what%20is%20a.b%20testing');
  assert.equal(toUrl('https://x.org', 'kagi'), 'https://x.org');
  assert.ok(toUrl('javascript:alert(1)', 'google').startsWith('https://www.google.com/'));
});

test('unread counts from page titles', () => {
  assert.equal(unreadFromTitle('(3) WhatsApp'), 3);
  assert.equal(unreadFromTitle('general (Channel) - Acme - 2 new items - Slack'), 2);
  assert.equal(unreadFromTitle('WhatsApp'), 0);
});

test('links join people and distinctive subjects, not coincidences', () => {
  const pairs = connect([
    { key: 'mail', group: 'messages', people: [{ name: 'Priya Raman', address: 'p@x.org' }], text: 'Numbers for this afternoon' },
    { key: 'dad', group: 'messages', people: [{ name: 'Dad' }], text: 'quick update about the meeting' },
    { key: 'review', group: 'day', people: [{ name: 'priya raman', address: 'mailto:p@x.org' }], text: 'Heat shield review' },
    { key: 'one', group: 'day', people: [], text: '1:1 with Priya' },
    { key: 'topic', group: 'research', people: [], text: 'Ablative heat shield materials' },
    { key: 'other', group: 'research', people: [], text: 'Weekly meeting update' },
  ]).map((l) => `${l.a}-${l.b}`).sort();
  assert.deepEqual(pairs, ['mail-one', 'mail-review', 'review-topic']);
});

test('pointing at a star never repeats what is written beside it', async () => {
  globalThis.window = {}; globalThis.location = { hash: '#demo' };
  const { unsaid } = await import('../src/renderer/home.js');
  assert.equal(unsaid({ text: 'Heat shield review', label: 'Heat shield review, 2:00 PM to 3:00 PM', more: '2:00 PM, Room 4' }, true), '');
  assert.equal(unsaid({ text: 'Maya', label: 'Maya: on my way', more: 'on my way' }, true), '');
  assert.equal(unsaid({ text: 'Priya', label: 'Priya: Numbers' }, true), 'Numbers');
  assert.equal(unsaid({ label: 'Dad: Better than my eyes do' }, false), 'Dad: Better than my eyes do');
});

test('plain words', () => {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, rain: hour === 15 ? 80 : 0 }));
  assert.match(weatherLine({ now: 14, code: 2, hours }, 13), /^14° and partly cloudy, rain likely around 3/);
  assert.equal(weatherLine({ now: 14, code: 0, hours }, 16), '14° and clear');
  assert.equal(compact(1184000), '1.2M');
  assert.equal(shorter(shorter('Heat shield numbers, for this afternoon')), 'Heat shield numbers, for…');
  assert.equal(shorter('Heat shield numbers, for…'), 'Heat shield numbers…');
});
