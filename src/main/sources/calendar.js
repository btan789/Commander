// EventKit, so every account in macOS Calendar works (iCloud, Google, Outlook)
// and repeating events come back already expanded.
const { jxa, SourceError } = require('../exec');

const SCRIPT = `
ObjC.import('EventKit');
function run(argv) {
  const store = $.EKEventStore.alloc.init;
  const status = () => Number($.EKEventStore.authorizationStatusForEntityType(0));
  if (status() === 0 && argv[1] === 'ask') {
    let done = false;
    const cb = () => { done = true; };
    if (store.respondsToSelector('requestFullAccessToEventsWithCompletion:')) store.requestFullAccessToEventsWithCompletion(cb);
    else store.requestAccessToEntityTypeCompletion(0, cb);
    const until = Date.now() + 90000;
    while (!done && Date.now() < until) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
  }
  if (status() !== 3) return JSON.stringify({ denied: true });
  const cal = $.NSCalendar.currentCalendar;
  const today = cal.startOfDayForDate($.NSDate.date);
  const DAY = 16; // NSCalendarUnitDay: a day is 23 or 25 hours when the clocks change
  const start = cal.dateByAddingUnitValueToDateOptions(DAY, -1, today, 0); // yesterday stands beside today
  const end = cal.dateByAddingUnitValueToDateOptions(DAY, Number(argv[0]), today, 0);
  const found = store.eventsMatchingPredicate(store.predicateForEventsWithStartDateEndDateCalendars(start, end, $()));
  const str = (v) => { try { return ObjC.unwrap(v) || ''; } catch (e) { return ''; } };
  const out = [];
  for (let i = 0; i < Number(found.count); i++) {
    const e = found.objectAtIndex(i);
    const people = [];
    try {
      const at = e.attendees;
      for (let j = 0; j < Number(at.count); j++) {
        const p = at.objectAtIndex(j);
        if (!p.isCurrentUser) people.push({ name: str(p.name), address: str(p.URL.resourceSpecifier) });
      }
    } catch (err) {}
    let url = '';
    try { url = str(e.URL.absoluteString); } catch (err) {}
    out.push({
      id: str(e.eventIdentifier) + '@' + Number(e.startDate.timeIntervalSince1970),
      title: str(e.title), start: Number(e.startDate.timeIntervalSince1970) * 1000,
      end: Number(e.endDate.timeIntervalSince1970) * 1000, allDay: !!e.isAllDay,
      location: str(e.location), calendar: str(e.calendar.title), notes: str(e.notes).slice(0, 4000), url, people,
    });
  }
  return JSON.stringify({ events: out });
}`;

const MEETING = /https:\/\/(?:[\w-]+\.)?(?:zoom\.us\/(?:j|my)|meet\.google\.com|teams\.microsoft\.com\/(?:l\/meetup-join|meet)|teams\.live\.com\/meet|[\w-]+\.webex\.com)\/?[^\s<>"')]*/i;
const joinLink = (e) => ([e.url, e.location, e.notes].join(' ').match(MEETING) || [''])[0];

async function getCalendar({ days = 7, ask = false } = {}) {
  const res = await jxa(SCRIPT, [days, ask ? 'ask' : ''], { timeout: 100000 });
  if (res.denied) throw new SourceError('calendar', 'Allow Commander full access to Calendar in System Settings, under Privacy & Security.');
  return res.events.map(({ notes, ...e }) => ({ ...e, join: joinLink({ ...e, notes }) })).sort((a, b) => a.start - b.start);
}

module.exports = { getCalendar, joinLink };
