import test from 'node:test';
import assert from 'node:assert/strict';

// The page's modules expect a window; the logic under test doesn't use it.
globalThis.window = {}; globalThis.location = { hash: '#demo' };
const { deal, by, size, paragraphs } = await import('../src/renderer/systems/messages.js');
const { linkName, distinct } = await import('../src/renderer/shared.js');

const talk = (key, bright = false, more) => ({ key, bright, m: {}, ...more });
const service = (key, bright = false) => ({ key, bright });
const many = (n, name, bright) => Array.from({ length: n }, (_, i) => talk(`${name}${i}`, bright));

test('messages: unread first round the loop, then read, then services with nothing new', () => {
  const all = [talk('a', true), service('slack', true), talk('b', true), talk('c'), service('teams')];
  assert.deepEqual(deal(all), ['a', 'slack', 'b', 'c', 'teams']);
});

test('messages: a full inbox keeps to nine places, and nothing falls off', () => {
  const all = [...many(3, 'new', true), ...many(50, 'old'), service('teams')];
  assert.deepEqual(deal(all), ['new0', 'new1', 'new2', 'old0', 'old1', 'old2', 'old3', 'teams', 'rest']);
  // Whatever is asked for has a place, once.
  assert.deepEqual(deal(all, 'old40').slice(0, 3), ['old40', 'new0', 'new1']);
  assert.equal(deal(all, 'old40').length, 9);
  assert.deepEqual(deal(all, 'new1'), deal(all));
  assert.deepEqual(deal(all, 'gone'), deal(all));
  // A reply half written is not left among the rest.
  assert.ok(deal([...many(20, 'new', true), talk('mine', false, { draft: true })]).includes('mine'));
});

test('messages: one person in two places is told apart in words', () => {
  const mail = { kind: 'mail', from: 'Priya' }, text = { kind: 'imessage', from: 'Priya' }, dad = { kind: 'imessage', from: 'Dad' };
  assert.deepEqual([mail, text, dad].map((m, _, all) => by(m, all)), ['by email', 'by text', '']);
  assert.equal(by(mail, [mail, { ...mail }]), '');
});

test('messages: the longer it is, the smaller it is set', () => {
  assert.deepEqual([10, 80, 200, 900].map((n) => size('x'.repeat(n))), ['xl', 'l', 'm', 's']);
  assert.equal(size('https://x.org/a'), 's');
});

test('messages: an email becomes paragraphs', () => {
  const line = 'x'.repeat(30), wrapped = `${line} ${line} ${line.slice(0, 8)}`;
  const got = paragraphs(`Hi,\r\n\r\n${wrapped}\n${wrapped}\nend\n\n- one\n- two\n\n-- \nInes\n\n> quoted`);
  assert.deepEqual(got.map((p) => p.text), ['Hi,', `${wrapped} ${wrapped} end`, '- one\n- two', 'Ines', 'quoted']);
  assert.deepEqual(got.map((p) => p.aside), [false, false, false, true, true]);
  assert.deepEqual(paragraphs('one\n\n> two\n\nthree').map((p) => p.aside), [false, true, false]);
});

test('links: the same words everywhere, and one for each person', () => {
  const mail = { view: 'messages', key: 'mail:1', note: 'Priya Raman' }, text = { view: 'messages', key: 'im:1', note: 'Priya Raman' }, maya = { view: 'messages', key: 'im:2', note: 'Maya Lindqvist' }, topic = { view: 'research', key: 't1', title: 'Ablative heat shield materials' };
  assert.deepEqual(distinct([mail, text, maya, topic]).map(linkName), ['Email from Priya Raman', 'Message from Maya Lindqvist', 'Research: Ablative heat shield materials']);
  assert.match(linkName({ view: 'day', key: 'e', title: 'Review', start: new Date().setHours(14, 0, 0, 0) }), /^Review, 2:00/);
});
