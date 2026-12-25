import { compact, modelName } from '../util.js';
import { state } from '../state.js';
import { soon } from '../shared.js';

export function createAi() {
  return soon('ai', 'AI usage', () => {
    const a = state.ai, models = (a?.models || []).slice(0, 5), all = models.reduce((n, m) => n + m.tokens, 0) || 1;
    return { big: a?.today ? compact(a.today) : null, under: a?.today ? 'tokens today' : null, note: a && !a.today ? 'Nothing used today' : models.length ? `Mostly ${modelName(models[0].model)}` : '',
      moons: models.map((m, i) => ({ key: `ai:${m.model}`, share: m.tokens / all, shade: ['#fff', '#9a9a9a', '#5f5f5f', '#454545', '#363636'][i], label: `${modelName(m.model)}, ${compact(m.tokens)} tokens`, r: 4, v: 235 })) };
  });
}
