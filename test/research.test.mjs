import test from 'node:test';
import assert from 'node:assert/strict';
import { addNote, brief, clipping, host, isWeb, latestTopic, linkAt, linked, nameFor, neighbour, newest, noteLines, passing, searched, split, tidy, whyNot } from '../src/renderer/systems/topics.js';

test('pages get short, plain names', () => {
  assert.equal(tidy('PICA vs cork - Google Search'), 'PICA vs cork');
  assert.equal(tidy('cork at DuckDuckGo'), 'cork');
  assert.equal(tidy('  Many\n  spaces '), 'Many spaces');
  assert.equal(tidy('Rust - The language'), 'Rust - The language');
  assert.equal(tidy('x'.repeat(300)).length, 80);
  assert.equal(tidy(undefined), '');
  assert.equal(host('https://www.example.com/a?b'), 'example.com');
  assert.equal(host('not an address'), '');
  assert.equal(nameFor('https://duckduckgo.com/?q=cork+oak'), 'cork oak');
  assert.equal(nameFor('https://en.wikipedia.org/wiki/Cork'), 'en.wikipedia.org');
  assert.ok(isWeb('HTTPS://x.org') && !isWeb('javascript:alert(1)') && !isWeb('file:///etc/passwd') && !isWeb(null));
});

test('long text is cut at a word', () => {
  assert.equal(brief('short'), 'short');
  assert.equal(brief('one two three', 9), 'one two…');
  assert.equal(brief('x'.repeat(60), 5), 'xxxxx…');
});

test('knows a results page from any other page on the same site', () => {
  assert.deepEqual(searched('https://www.google.com/search?q=heat+shield&sei=abc'), { text: 'heat shield', name: 'Google' });
  assert.equal(searched('https://www.google.com/maps?q=oslo'), null);
  assert.equal(searched('https://www.google.com/search'), null);
  assert.equal(searched('nonsense'), null);
});

test('only an untouched search makes way for the next one', () => {
  const t = { title: 'heat shield', notes: '', tabs: [{ url: 'https://www.google.com/search?q=heat+shield&sei=1', title: 'heat shield' }] };
  assert.equal(passing(t), true);
  assert.equal(passing({ ...t, notes: 'cork' }), false);
  assert.equal(passing({ ...t, title: 'Renamed' }), false);
  assert.equal(passing({ ...t, tabs: [{ url: 'https://example.com/', title: 'heat shield' }] }), false);
  assert.equal(passing({ ...t, tabs: [...t.tabs, { url: 'https://example.com/', title: 'x' }] }), false);
  assert.equal(passing({ ...t, tabs: [] }), false);
  assert.equal(passing(null), false);
});

test('the latest topic, without reordering the saved list', () => {
  const list = [{ id: 'a', updated: 1 }, { id: 'b', updated: 3 }, { id: 'c', updated: 2 }];
  assert.equal(latestTopic(list).id, 'b');
  assert.deepEqual(list.map((t) => t.id), ['a', 'b', 'c']);
  assert.equal(latestTopic([]), null);
});

test('saving adds to the end of the notes', () => {
  const page = { url: 'https://example.com/a', title: 'Example' };
  assert.equal(clipping(page, ''), 'Example\nhttps://example.com/a');
  assert.equal(clipping(page, ' one \r\n\r\n two '), '“one\ntwo”\nExample\nhttps://example.com/a');
  assert.equal(clipping({ url: page.url }, ''), 'example.com\nhttps://example.com/a');
  assert.ok(clipping(page, 'x'.repeat(1e6)).length < 21000);
  assert.equal(addNote('', ' first '), 'first\n');
  assert.equal(addNote('first\n\n\n', 'second'), 'first\n\nsecond\n');
});

test('the Notes circle shows the newest thing', () => {
  assert.equal(newest(''), '');
  assert.equal(newest('Old\n\nmine\nlast line\n'), 'last line');
  assert.equal(newest(addNote('Old', clipping({ url: 'https://example.com', title: 'Example' }, 'a quote'))), '“a quote”');
  assert.equal(newest(addNote('Old', clipping({ url: 'https://example.com', title: 'Example' }, ''))), 'Example');
  assert.equal(newest('https://example.com'), 'https://example.com');
});

test('a page already in the notes is not saved to them again', () => {
  const page = { url: 'https://example.com/a', title: 'Example' }, notes = addNote('mine', clipping(page, 'a quote'));
  assert.ok(linked(notes, page.url));
  assert.ok(!linked(notes, 'https://example.com/') && !linked('see https://example.com/a for more', page.url) && !linked('', page.url));
});

test('finds the link on the line the caret is on', () => {
  const text = 'cork\nsee https://example.com/a_(b), then\nend';
  assert.equal(linkAt(text, 7), 'https://example.com/a_(b)');
  assert.equal(linkAt('(see https://example.com/a).', 9), 'https://example.com/a');
  assert.equal(linkAt(text, 2), null);
  assert.equal(linkAt(text, text.length), null);
  assert.equal(linkAt('', 0), null);
  assert.equal(linkAt('https://x.org', 0), 'https://x.org');
});

test('ten pages: the ones opened last stay out, in their own order', () => {
  const tabs = Array.from({ length: 10 }, (_, i) => ({ n: i }));
  const at = (seen) => { const { near, far } = split(tabs, (t) => seen[t.n]); return [near.map((t) => t.n), far.length]; };
  assert.deepEqual(split(tabs.slice(0, 6), () => 0), { near: tabs.slice(0, 6), far: [] });
  assert.deepEqual(at({}), [[5, 6, 7, 8, 9], 5]);
  assert.deepEqual(at({ 0: 9, 3: 8 }), [[0, 3, 7, 8, 9], 5]);
});

test('closing a page turns to the next one, or the one before at the end', () => {
  assert.equal(neighbour(['a', 'b', 'c'], 'b'), 'c');
  assert.equal(neighbour(['a', 'b', 'c'], 'c'), 'b');
  assert.equal(neighbour(['a'], 'a'), null);
});

test('says why a page did not open without codes', () => {
  for (const code of [-106, -105, -118, -102, -201, -999, 'gone']) assert.doesNotMatch(whyNot(code, 'https://www.example.com/x'), /ERR|-\d|www/);
  assert.match(whyNot(-105, 'https://exmaple.com'), /no site at exmaple\.com/);
});

test('what was saved from a page reads as one: its words, the page, its address', () => {
  const page = { url: 'https://example.com/a', title: 'Example' };
  const kinds = (notes) => noteLines(notes.split('\n')).map((l) => l.kind);
  assert.deepEqual(kinds(addNote('mine\n“just said”', clipping(page, 'one\ntwo'))), ['', '', '', 'quote', 'quote', 'source', 'address', '']);
  assert.deepEqual(kinds(clipping(page, '')), ['source', 'address']);
  assert.deepEqual(kinds('see https://example.com/a for more\n\n“said”\nby someone'), ['', '', '', '']);
  assert.deepEqual(kinds(''), ['']);
  const [, , source] = noteLines(clipping(page, 'one\ntwo').split('\n'));
  assert.deepEqual(source, { kind: 'source', url: page.url, tied: true });
});
