import { state, act } from '../state.js';
import { soon } from '../shared.js';

export function createApps() {
  return soon('apps', 'Apps', () => ({ note: state.running ? `${state.running.length} open` : '', moons: (state.running || []).slice(0, 7).map((a) => ({ key: `app:${a.path}`, label: a.name, icon: a, run: () => act('openApp', a.path) })) }));
}
