import { state } from '../state.js';
import { soon } from '../shared.js';

export function createMac() {
  return soon('mac', 'Mac', () => {
    const s = state.system, b = s?.battery;
    return { big: b && `${b.percent}%`, under: b && (b.charging ? 'battery, charging' : 'battery'), note: s ? '' : 'Controls and settings',
      moons: s ? [s.volume && ['volume', `Volume ${s.volume.level}%`], s.wifi != null && ['wifi', s.wifi ? 'Wi-Fi on' : 'Wi-Fi off'], ['dark', s.dark ? 'Dark mode' : 'Light mode']].filter(Boolean).map(([k, label]) => ({ key: `mac:${k}`, row: k === 'volume' && !b ? { big: `${s.volume.level}%`, text: 'Volume', lead: true } : { text: label, half: k !== 'volume' }, label, r: 4, v: 190 })) : [] };
  });
}
