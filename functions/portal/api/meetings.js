/* ==========================================================================
   AERA — PORTAL MEETINGS API
   Lives under /portal/ so _middleware.js gates it: an unauthenticated request
   gets a 401 from the gate and never reaches this code.

   The repo is PUBLIC, so no meeting content is ever committed here. Minutes
   live only in KV (key `meetings`), written through the portal UI.

   One KV key holding the whole list, same reasoning as jobs.js: a studio has
   tens of meetings a year, not thousands, so reading it whole is simplest.
   ========================================================================== */

import { absorb, changeActions } from '../../_lib/actions.js';
import { combine, findMeeting, foldCertain } from '../../_lib/meetings.js';

const KEY = 'meetings';
const STATUSES = ['Draft', 'Agreed'];
/* Team meetings and scheduled client or lead calls (kind 'call') are one list.
   Everyone on the team can see what's in it. Recordings, transcripts and call
   notes are not here: they're in calls/[[path]].js, each open only to the people
   it's shared with, and point at a meeting by meetingId. Never copy that link,
   or whether a recording exists, onto the meeting. */

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow' }
  });

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

const tzv = v => { const z = String(v ?? '').trim().slice(0, 50); if (!z) return ''; try { new Intl.DateTimeFormat('en-GB', { timeZone: z }); return z; } catch { return ''; } };

/* Trim and cap everything so a stray paste can't bloat the KV value. */
function clean(body, existing = {}) {
  const pick = k => (body[k] !== undefined ? body[k] : existing[k]);
  return {
    id:        existing.id || crypto.randomUUID(),
    title:     str(pick('title'), 100) || 'Team meeting',
    date:      str(pick('date'), 10),            // YYYY-MM-DD
    time:      str(pick('time'), 20),
    tz:        tzv(pick('tz')),
    location:  str(pick('location'), 100),
    attendees: str(pick('attendees'), 300),
    status:    STATUSES.includes(pick('status')) ? pick('status') : 'Draft',
    // 'call' is one with a client or lead: withName etc. say which. joinUrl is
    // the Zoom/Meet/Teams link.
    kind:      pick('kind') === 'call' ? 'call' : 'meeting',
    joinUrl:   (u => /^https:\/\//i.test(u) ? u : '')(str(pick('joinUrl'), 500)),
    withKind:  ['job', 'lead'].includes(pick('withKind')) ? pick('withKind') : '',
    withId:    str(pick('withId'), 80),
    withName:  str(pick('withName'), 80),
    // Set only by combining and keeping apart, never by a form.
    was:       list(existing.was, 20),       // ids of entries folded into this one
    apart:     list(existing.apart, 20),     // ids someone said are a different meeting
    agenda: list(pick('agenda'), 25).map(a => ({
      title: str(a && a.title, 140),
      notes: str(a && a.notes, 4000)
    })).filter(a => a.title || a.notes),
    decisions: str(pick('decisions'), 4000),
    links: list(pick('links'), 15).map(l => ({
      label: str(l && l.label, 80),
      url:   str(l && l.url, 400)
    })).filter(l => /^https?:\/\//i.test(l.url)),
    actions: list(pick('actions'), 50).map(a => ({
      id:    str(a && a.id, 40) || crypto.randomUUID(),
      text:  str(a && a.text, 300),
      owner: str(a && a.owner, 40),
      due:   str(a && a.due, 10),
      done:  !!(a && a.done)
    })).filter(a => a.text),
    updated: new Date().toISOString()
  };
}

async function readAll(kv) {
  const raw = await kv.get(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/* Put each upcoming meeting on the Week planner for everyone attending.
   Planner cards made this way carry meetingId, so editing the meeting moves
   them, unticking someone removes theirs, and deleting the meeting clears them.
   Past meetings are left alone. Only writes when something actually changed. */
async function syncPlanner(kv, meetings) {
  const raw = await kv.get('planner');
  if (!raw) return;
  let p; try { p = JSON.parse(raw); } catch { return; }
  if (!Array.isArray(p.members) || !Array.isArray(p.tasks)) return;
  const d = new Date(Date.now() - 864e5), cutoff = d.toISOString().slice(0, 10);
  const low = s => String(s || '').trim().toLowerCase();
  const memberFor = name => p.members.find(m => low(m.name) === low(name)) || p.members.find(m => low(m.name).split(' ')[0] === low(name).split(' ')[0]);
  const want = new Map();   // `${meetingId}|${memberId}` -> card fields
  for (const m of meetings) {
    if (!m.date || m.date < cutoff) continue;
    String(m.attendees || '').split(',').map(s => s.trim()).filter(Boolean).forEach(n => {
      const mem = memberFor(n); if (!mem) return;
      want.set(m.id + '|' + mem.id, { meetingId: m.id, memberId: mem.id, date: m.date, client: m.kind === 'call' ? str(m.withName, 60) || 'Call' : 'Meeting', task: String(m.title || 'Team meeting').slice(0, 60), time: m.time || '', tz: m.time ? (m.tz || '') : '' });
    });
  }
  let changed = false;
  p.tasks = p.tasks.filter(t => {
    if (!t.meetingId) return true;
    const w = want.get(t.meetingId + '|' + t.memberId);
    if (!w) { if (t.date >= cutoff) { changed = true; return false; } return true; }   // keep history
    for (const k of ['date', 'client', 'task', 'time', 'tz']) if ((t[k] || '') !== w[k]) { t[k] = w[k]; changed = true; }
    want.delete(t.meetingId + '|' + t.memberId);
    return true;
  });
  p.on = Array.isArray(p.on) ? p.on : [];
  for (const w of want.values()) {
    p.tasks.push({ id: crypto.randomUUID(), ...w, hours: 0, status: 'To do', flag: '', updated: new Date().toISOString() });
    changed = true;
  }
  p.tasks.forEach(t => { if (t.meetingId && t.date >= cutoff) { const k = `${t.date}|${t.memberId}`; if (!p.on.includes(k)) { p.on.push(k); changed = true; } } });
  if (changed) await kv.put('planner', JSON.stringify(p));
}

const sortDesc = arr => arr.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const shown = all => sortDesc(all.map(({ callId, ...m }) => m));   // callId: left over from before Dec 2026
/* How the list was before two entries became one, kept for 90 days. */
const keepCopy = kv => kv.get(KEY).then(raw => raw && kv.put(`meetings:bak:${new Date().toISOString()}`, raw, { expirationTtl: 90 * 86400 }));

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'no-kv', message: 'KV namespace PORTAL_KV is not bound.' }, 501);

  const method = request.method;
  if (method === 'GET') {
    const all = await readAll(kv);
    if (foldCertain(all)) { await keepCopy(kv); await kv.put(KEY, JSON.stringify(all)); }
    try { await syncPlanner(kv, all); } catch {}
    return json({ meetings: shown(all) });
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Body must be JSON' }, 400); }

  const all = await readAll(kv);

  if (method === 'POST' && body.op === 'todos') {
    // { op:'todos', id, set:[{ id, text?, owner?, due?, done? }], remove:[id] }
    const i = findMeeting(all, body.id);
    if (i === -1) return json({ error: 'That meeting has gone' }, 404);
    const set = list(body.set, 50).filter(a => a && typeof a.id === 'string' && a.id);
    all[i] = clean({ actions: await changeActions(kv, all[i], set, list(body.remove, 50)) }, all[i]);
    await kv.put(KEY, JSON.stringify(all));   // who attends hasn't changed, so the Week needn't
    return json({ actions: all[i].actions });
  }
  if (method === 'POST' && ['combine', 'apart'].includes(body.op)) {
    // { op:'combine', id, with }  two entries for one meeting. 'apart' says they aren't.
    const i = findMeeting(all, body.id), j = findMeeting(all, body.with);
    if (i === -1 || j === -1) return json({ error: 'That meeting has gone' }, 404);
    if (i === j) return json({ meetings: shown(all), id: all[i].id });
    if (body.op === 'apart') all[i].apart = [...new Set([...(all[i].apart || []), all[j].id])].slice(-20);
    else {
      const one = combine(all[i], all[j]);
      if (!one) return json({ error: 'Together they’re too long for one meeting. Trim one of them first.' }, 400);
      await keepCopy(kv);
      all[i] = one; all.splice(j, 1);
    }
    await kv.put(KEY, JSON.stringify(all));
    try { await syncPlanner(kv, all); } catch {}
    return json({ meetings: shown(all), id: (all.find(m => m.id === body.id || (m.was || []).includes(body.id)) || {}).id });
  }
  let id = body.id;
  if (method === 'POST') {
    const m = clean(body); id = m.id; all.push(m);
  } else if (method === 'PUT') {
    const i = findMeeting(all, body.id);
    if (i === -1) return json({ error: 'No meeting with that id' }, 404);
    const was = all[i].actions || [], old = all[i].id !== body.id;
    // A page still open on an entry that's since been folded in: add what it has, never replace.
    all[i] = old ? combine(all[i], clean(body, { id: body.id }), true) || all[i] : clean(body, all[i]);
    if (body.actions !== undefined && !old) {
      const now = id => all[i].actions.find(a => a.id === id);
      const same = a => { const b = now(a.id); return b && b.text === a.text && b.owner === a.owner && b.done === a.done; };
      const ticked = await absorb(kv, all[i].id, was.filter(a => !same(a)));
      was.forEach(a => { const b = now(a.id); if (b && b.done === a.done && ticked.has(a.id)) b.done = true; });
    }
  } else if (method === 'DELETE') {
    const i = findMeeting(all, body.id);
    if (i === -1) return json({ error: 'No meeting with that id' }, 404);
    if (all[i].id !== body.id) return json({ meetings: shown(all), id: all[i].id });   // that entry has already gone into this one
    all.splice(i, 1);
  } else {
    return json({ error: `${method} not supported` }, 405);
  }

  if (method !== 'DELETE' && foldCertain(all)) await keepCopy(kv);
  await kv.put(KEY, JSON.stringify(all));
  try { await syncPlanner(kv, all); } catch {}
  return json({ meetings: shown(all), id: (all[findMeeting(all, id)] || {}).id });
}
