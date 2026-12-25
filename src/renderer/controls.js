// Sound, Wi-Fi, screen and power in one place: below the middle, whatever else is open.
import { h, fill } from './util.js';
import { state } from './state.js';

export function createControls() {
  const el = h('div', { class: 'pod' });
  function render() {
    const s = state.system;
    fill(el, s?.volume && h('span', {}, `Volume ${s.volume.level}%`), s?.wifi != null && h('span', {}, s.wifi ? 'Wi-Fi' : 'Wi-Fi off'), s?.battery && h('span', {}, `${s.battery.percent}%`));
    el.hidden = !s;
  }
  return { el, render };
}
