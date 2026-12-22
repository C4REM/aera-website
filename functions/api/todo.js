/* ==========================================================================
   AERA — PERSONAL TO-DO (public endpoint, key-protected)
   Used by /todo/. The caller proves who they are with the long random key from
   their private link (sent in a header, never in the URL, so it doesn't end up
   in logs or referrers). Returns only that person's tasks, plus the shared
   "who's working on what" overview and the pitch decks.
   ========================================================================== */

import { changeActions, isCopy, isFor, readJSON } from '../_lib/actions.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }
  });

// Their to-dos from every meeting: all that's open, and what was done lately.
function fromMeetings(meetings, name) {
  const lately = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return meetings.flatMap(m => (m.actions || []).filter(a => isFor(a.owner, name) && (!a.done || (m.date || '9') >= lately))
    .map(a => ({ id: `m:${m.id}:${a.id}`, text: a.text + (/^\d{4}-\d\d-\d\d$/.test(a.due) ? ` (by ${day(a.due)})` : ''), plain: a.text, done: !!a.done, links: [],
      meetingId: m.id, meetingTitle: m.title, meetingDate: m.date, attendees: m.attendees })));
}

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'unavailable' }, 503);

  const key = String(request.headers.get('X-Todo-Key') || '').trim();
  if (!/^[a-f0-9]{36}$/.test(key)) return json({ error: 'Not found' }, 404);

  const keys = await readJSON(kv, 'todo:keys', {});
  const memberId = Object.keys(keys).find(id => keys[id] === key);
  if (!memberId) return json({ error: 'Not found' }, 404);
  const doc = await readJSON(kv, 'todo:' + memberId, null);
  if (!doc) return json({ error: 'Not found' }, 404);

  const meetings = await readJSON(kv, 'meetings', []);
  if (request.method === 'PUT') {
    let body; try { body = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
    if (body.sheetSeen) {
      const sk = 'job:' + String(body.sheetSeen).slice(0, 60) + ':sheet';
      const sh = await readJSON(kv, sk, null);
      if (!sh) return json({ error: 'No such sheet' }, 404);
      sh.seen = sh.seen || {}; sh.seen[memberId] = new Date().toISOString();
      await kv.put(sk, JSON.stringify(sh));
      return json({ ok: true });
    }
    const [, mid, aid] = /^m:([^:]+):(.+)$/.exec(String(body.id)) || [];
    if (aid) {   // only their own to-dos, and only the tick
      const m = meetings.find(x => x.id === mid), a = m && (m.actions || []).find(x => x.id === aid);
      if (!a || !isFor(a.owner, doc.name)) return json({ error: 'No such task' }, 404);
      m.actions = await changeActions(kv, m, [{ id: aid, done: !!body.done }]);
      m.updated = new Date().toISOString();
      await kv.put('meetings', JSON.stringify(meetings));
      return json({ ok: true });
    }
    const it = (doc.items || []).find(i => i.id === body.id);
    if (!it) return json({ error: 'No such task' }, 404);
    it.done = !!body.done;
    doc.updated = new Date().toISOString();
    await kv.put('todo:' + memberId, JSON.stringify(doc));
    return json({ ok: true });
  }

  if (request.method !== 'GET') return json({ error: 'Not supported' }, 405);

  // An older copy of a to-do gives way to the meeting's own entry, and keeps its tick.
  const listFor = d => {
    const mine = fromMeetings(meetings, d.name), rest = [];
    for (const i of d.items || []) {
      const a = mine.find(x => isCopy(i, x.meetingId, x.plain));
      if (a) { a.done = a.done || i.done; a.links = i.links || []; } else rest.push(i);
    }
    return [...mine, ...rest];
  };

  // Who's working on what: everyone's open tasks + the jobs they're on. To-dos
  // from a meeting only show to the people who were in it.
  const team = [];
  for (const id of Object.keys(keys)) {
    const d = id === memberId ? doc : await readJSON(kv, 'todo:' + id, null);
    if (!d) continue;
    team.push({ name: d.name, me: id === memberId, tasks: listFor(d)
      .filter(i => !i.done && (id === memberId || !i.plain || isFor(i.attendees, doc.name))).map(i => i.text) });
  }
  const jobs = (await readJSON(kv, 'jobs', [])).filter(j => j.active !== false);
  team.forEach(t => {
    const first = (t.name || '').split(' ')[0].toLowerCase();
    t.jobs = jobs.filter(j => String(j.assignee || '').toLowerCase().split(',').map(s => s.trim().split(' ')[0]).includes(first))
      .map(j => ({ client: j.client, status: j.status }));
  });

  // Pitch decks: from the meetings this person was given, plus any pitch a lead has.
  const files = [];
  const seen = new Set();
  Object.values(doc.links || {}).flat().forEach(l => { if (l && l.url && !seen.has(l.url)) { seen.add(l.url); files.push(l); } });
  jobs.forEach(j => {
    if (j.pitchUrl && !seen.has(j.pitchUrl)) { seen.add(j.pitchUrl); files.push({ label: j.client + ' pitch', url: j.pitchUrl }); }
  });
  (await readJSON(kv, 'leads', [])).forEach(l => {
    if (l.pitchUrl && !seen.has(l.pitchUrl)) { seen.add(l.pitchUrl); files.push({ label: l.name + ' pitch', url: l.pitchUrl }); }
  });

  // Shoot sheets for the jobs this person is crewing, from yesterday onwards.
  const mine = (doc.name || '').split(' ')[0].toLowerCase();
  const yday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const sheets = [];
  for (const j of jobs) {
    const sh = await readJSON(kv, 'job:' + j.id + ':sheet', null);
    if (!sh) continue;
    const crew = [...String(j.assignee || '').split(','), ...(sh.crew || []).map(c => c.name)].map(n => String(n).trim().split(' ')[0].toLowerCase());
    if (!mine || !crew.includes(mine)) continue;
    if ((sh.date || j.date) && (sh.date || j.date) < yday) continue;
    sheets.push({ jobId: j.id, client: j.client, type: j.type, date: sh.date || j.date, tz: sh.tz || '', call: sh.call, start: sh.start, end: sh.end,
      venue: sh.venue, address: sh.address, access: sh.access, contact: sh.contact, crew: sh.crew || [], kit: (sh.kit || []).map(k => k.text),
      shots: (sh.shots || []).map(x => x.text), notes: sh.notes, seen: !!(sh.seen && sh.seen[memberId]) });
  }
  sheets.sort((a, b) => String(a.date || '9').localeCompare(String(b.date || '9')));

  return json({ name: doc.name, items: listFor(doc).map(({ plain, attendees, ...i }) => i), team, files, sheets, updated: doc.updated });
}
