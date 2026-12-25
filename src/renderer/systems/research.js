import { state } from '../state.js';
import { soon, brightness } from '../shared.js';

export function createResearch() {
  return soon('research', 'Research', () => {
    const t = [...state.topics].sort((a, b) => b.updated - a.updated);
    return { note: t.length ? `${t.length} ${t.length === 1 ? 'topic' : 'topics'}` : 'Search the web to start', moons: t.slice(0, 7).map((x, i) => ({ key: x.id, row: i < 2 && { text: x.title, lead: i === 0, wrap: i === 0 }, label: x.title, r: 4, v: brightness(x.updated) })) };
  });
}
