import { time, dayName } from '../util.js';
import { state, eventsOn } from '../state.js';
import { soon } from '../shared.js';

const bare = (ts) => time(ts).replace(/\s?[ap]\.?m\.?$/i, '');

export function createDay() {
  return soon('day', 'Day', () => {
    const now = Date.now(), list = eventsOn().filter((e) => !e.allDay && e.end > now);
    const next = list.find((e) => e.start > now), lead = next || list[0];
    if (!lead) {
      // Nothing left today: the first thing after it is what's worth knowing.
      const later = (state.calendar || []).filter((e) => !e.allDay && e.start > now).sort((a, b) => a.start - b.start)[0];
      if (later) return { note: 'Nothing left today', moons: [{ key: `day:${later.id}`, item: later.id, row: { text: later.title, more: `${dayName(later.start)}, ${time(later.start)}`, lead: true, wrap: true }, label: `${later.title}, ${time(later.start)}`, r: 4, v: 230 }] };
    }
    const second = list[list.indexOf(lead) + 1];
    const rows = new Map([[lead, { big: next ? bare(next.start) : 'Now', text: lead?.title, lead: true, wrap: true }], [second, { text: second && `${bare(second.start)} ${second.title}` }]]);
    return { note: next ? `${list.length} left today` : lead ? 'Nothing after it' : state.calendar ? 'Nothing left today' : state.settings.calendar ? '' : 'Connect your calendar', moons: list.slice(0, 7).map((e) => ({ key: `day:${e.id}`, item: e.id, row: rows.get(e), label: `${e.title}, ${time(e.start)}`, r: 4, v: 230 })).sort((x, y) => !!y.row?.lead - !!x.row?.lead) };
  });
}
