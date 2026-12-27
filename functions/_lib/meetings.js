/* ==========================================================================
   AERA: ONE ENTRY PER MEETING
   A call used to get added twice: once by whoever scheduled it, once with its
   agenda. `foldCertain` turns two entries for the same call into one, and
   `combine` is the same thing when someone asks for it.

   Nothing is lost: the fuller entry leads, its gaps are filled from the other,
   and lists are joined. The entry that goes leaves its id in `was`, so old links
   and recordings that point at it still find the right meeting.
   ========================================================================== */

const HOME = 'Europe/London';   // times with no zone are UK time (client/tz.js)
const low = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
const first = s => low(s).split(' ')[0];
const names = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

export const findMeeting = (all, id) => { const i = all.findIndex(m => m.id === id); return i > -1 || !id ? i : all.findIndex(m => (m.was || []).includes(id)); };

/* 11:30 in London and 15:30 in Dubai are the same moment. */
function instant(m) {
  const t = Date.parse(`${m.date}T${m.time}:00Z`); if (isNaN(t)) return m.date + ' ' + low(m.time) + ' ' + (m.tz || HOME);
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: m.tz || HOME, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return t - (Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - t);
  } catch { return t; }
}
/* https://meet.google.com/abc?authuser=0 and https://meet.google.com/abc are one
   room. Zoom's ?pwd= is only a password; other sites can keep the room in the query. */
function room(u) {
  try { const x = new URL(u), h = x.hostname.replace(/^www\./, ''); return low(h + x.pathname.replace(/\/+$/, '')) + (/(^|\.)(zoom\.us|meet\.google\.com)$/.test(h) ? '' : x.search); } catch { return ''; }
}
export const sameCall = (a, b) => !!(a.date && b.date && a.time && b.time && instant(a) === instant(b)
  && room(a.joinUrl) && room(a.joinUrl) === room(b.joinUrl)) && !keptApart(a, b);
export const keptApart = (a, b) => (a.apart || []).includes(b.id) || (b.apart || []).includes(a.id);

const weight = m => (m.agenda || []).reduce((n, a) => n + 1 + String(a.notes || '').length / 40, 0) + String(m.decisions || '').length / 40 + (m.actions || []).length * 2 + (m.links || []).length;
const joinBy = (a, b, key) => { const have = new Set(a.map(key)); return [...a, ...b.filter(x => !have.has(key(x)) && have.add(key(x)))]; };

/* One meeting out of two, or null if joining them would drop something.
   `keep` makes the first one lead whichever is fuller. */
export function combine(x, y, keep) {
  const [a, b] = !keep && weight(y) > weight(x) ? [y, x] : [x, y], out = { ...a };
  for (const k of ['time', 'location', 'joinUrl']) if (!out[k]) out[k] = b[k] || '';
  if (!a.time && b.time) out.tz = b.tz || '';
  if (!out.withName) for (const k of ['withKind', 'withId', 'withName']) out[k] = b[k] || '';
  out.kind = a.kind === 'call' || b.kind === 'call' ? 'call' : 'meeting';
  out.attendees = joinBy(names(a.attendees), names(b.attendees), n => (n.includes(' ') && names(a.attendees + ',' + b.attendees).filter(o => first(o) === first(n) && o.includes(' ') && low(o) !== low(n)).length ? low(n) : first(n))).join(', ');
  out.agenda = joinBy(a.agenda || [], b.agenda || [], g => low(g.title) + '|' + low(g.notes));
  out.decisions = joinBy(String(a.decisions || '').split('\n').filter(s => s.trim()), String(b.decisions || '').split('\n').filter(s => s.trim()), low).join('\n');
  out.links = joinBy(a.links || [], b.links || [], l => l.url);
  out.actions = joinBy(a.actions || [], b.actions || [], t => low(t.text) + '|' + first(t.owner) + '|' + (t.due || '') + '|' + !!t.done);
  out.was = [...new Set([...(a.was || []), b.id, ...(b.was || [])])].slice(0, 20);
  out.apart = [...new Set([...(a.apart || []), ...(b.apart || [])])].filter(id => id !== a.id && id !== b.id);
  if (out.agenda.length > 25 || out.links.length > 15 || out.actions.length > 50 || out.decisions.length > 4000 || out.attendees.length > 300) return null;
  out.updated = new Date().toISOString();
  return out;
}

/* Same moment, same call link: that's one call. Changes `all` in place. */
export function foldCertain(all) {
  let folded = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (!sameCall(all[i], all[j])) continue;
    const one = combine(all[i], all[j]); if (!one) continue;
    all[i] = one; all.splice(j, 1); j = i; folded++;
  }
  return folded;
}
