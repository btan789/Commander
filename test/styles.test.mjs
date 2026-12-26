import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Every area's styles load together, so a name one area styles must not be used for something else by another.
test('areas do not style each other’s names', () => {
  const dir = new URL('../src/renderer/', import.meta.url);
  const read = (f) => fs.readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const classes = (s) => new Set(s.match(/\.[a-z][\w-]*/g)?.map((c) => c.slice(1)));
  const shared = classes([...read('style.css').matchAll(/([^{}]+)\{/g)].map((m) => m[1]).join());
  const owner = new Map();
  for (const f of ['controls.css', ...fs.readdirSync(new URL('systems/', dir)).filter((n) => n.endsWith('.css')).map((n) => `systems/${n}`)]) {
    // The first name in a selector is what ties it to its area.
    const firsts = new Set([...read(f).matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(',')).map((s) => (s.match(/\.([a-z][\w-]*)/) || [])[1]).filter((c) => c && !shared.has(c)));
    for (const c of firsts) { assert.ok(!owner.has(c), `.${c} is styled by both ${owner.get(c)} and ${f}`); owner.set(c, f); }
  }
});
