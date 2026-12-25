// The lines between stars. Two things are joined when they share a person or a distinctive subject.
const STOP = new Set('about after again also been before being between call check could draft every final first from have here into just know last like make meeting more need next only other over please quick review reply request subject team thanks that their them then there these they this time today tomorrow update week weekly were what when where which will with would your you’re notes sync'.split(' '));

const norm = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
export const words = (s) => new Set((norm(s).match(/[\p{L}\d]{4,}/gu) || []).filter((w) => !STOP.has(w) && !/^\d+$/.test(w)));

function samePerson(a, b) {
  if (a.address && a.address === b.address) return true;
  return a.name.includes(' ') && a.name === b.name;
}

const FIRST = (n) => n.split(' ')[0];

// items: { key, group, people: [{ name, address }], text }
export function connect(items, limit = 14) {
  const list = items.map((it) => ({
    ...it,
    people: (it.people || []).map((p) => ({ name: norm(p.name), address: norm(p.address).replace(/^mailto:/, '') })),
    words: words(it.text),
    plain: ` ${norm(it.text).replace(/[^\p{L}\d]+/gu, ' ')} `,
  }));
  const freq = new Map();
  for (const it of list) for (const w of it.words) freq.set(w, (freq.get(w) || 0) + 1);

  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if (a.group === b.group) continue;
      const person = a.people.find((p) => b.people.some((q) => samePerson(p, q)));
      // "1:1 with Dana" names a person without inviting them.
      const mention = (x, y) => x.people.find((p) => p.name.includes(' ') && FIRST(p.name).length > 2 && y.plain.includes(` ${FIRST(p.name)} `));
      const shared = [...a.words].filter((w) => b.words.has(w));
      const rare = shared.filter((w) => w.length >= 6 && freq.get(w) <= 3);
      let score = 0;
      if (person) score += 3;
      else if (mention(a, b) || mention(b, a)) score += 2;
      if (shared.length >= 2 || rare.length) score += Math.min(3, shared.length + rare.length * 0.5);
      if (score) out.push({ a: a.key, b: b.key, score });
    }
  }
  return out.sort((x, y) => y.score - x.score).slice(0, limit);
}
