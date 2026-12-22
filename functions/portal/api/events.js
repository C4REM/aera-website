/* ==========================================================================
   AERA — EVENTS (behind the portal sign-in)
   Things the team goes to or puts on: festivals, screenings, media events,
   launches. A paid shoot at someone's event is still a job.

   KV 'events': [{ id, name, from, to, time, until, tz, place, link, who, booked, note }]
   'who' is names, like a meeting's attendees. Times belong to 'tz'.
   GET                          → { events }
   POST { op: 'save', event }   adds it, or updates the one with that id
   POST { op: 'event.delete', id }
   ========================================================================== */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const day = v => { const s = str(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s ? s : ''; };
const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(str(v, 5)) ? str(v, 5) : '';
const zone = v => { const z = str(v, 50); try { return z && new Intl.DateTimeFormat('en-GB', { timeZone: z }) ? z : ''; } catch { return ''; } };
const MAX = 300, LONGEST = 31;   // days

export const readEvents = async kv => { try { const l = JSON.parse(await kv.get('events')); return Array.isArray(l) ? l : []; } catch { return []; } };

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'Storage isn’t connected.' }, 501);
  let events = await readEvents(kv);
  if (request.method === 'GET') return json({ events });
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }

  if (b.op === 'save') {
    const e = b.event || {}, name = str(e.name, 100), from = day(e.from), to = day(e.to) || from, link = str(e.link, 500);
    if (!name) return json({ error: 'Give the event a name.' }, 400);
    if (!from) return json({ error: 'Choose the day it starts.' }, 400);
    if (to < from) return json({ error: 'It can’t finish before it starts.' }, 400);
    if ((Date.parse(to) - Date.parse(from)) / 864e5 >= LONGEST) return json({ error: 'An event can last up to a month.' }, 400);
    if (link && !/^https?:\/\/[^\s]+$/i.test(link)) return json({ error: 'The link should start with https://' }, 400);
    const old = e.id && events.find(x => x.id === e.id);
    if (e.id && !old) return json({ error: 'Someone has deleted that event.' }, 404);
    if (!old && events.length >= MAX) return json({ error: 'That’s as many events as this can hold. Delete some old ones first.' }, 400);
    const time = hhmm(e.time);
    const next = { id: old ? old.id : crypto.randomUUID(), name, from, to, time, until: time ? hhmm(e.until) : '', tz: zone(e.tz), place: str(e.place, 120), link, who: str(e.who, 300), booked: !!e.booked, note: str(e.note, 2000) };
    events = old ? events.map(x => x === old ? next : x) : [...events, next];
    await kv.put('events', JSON.stringify(events));
    return json({ events, id: next.id });
  }
  if (b.op === 'event.delete') {
    events = events.filter(x => x.id !== b.id);
    await kv.put('events', JSON.stringify(events));
    return json({ events });
  }
  return json({ error: 'Unknown op' }, 400);
}
