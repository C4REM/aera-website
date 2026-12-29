/* ==========================================================================
   AERA — PRIVATE (the owner only)
   Roles, pay, shares, sign-ins and North. The check is the first thing this
   does, on the server, on every request. Nobody else gets anything but a 403,
   whatever their browser asks for, and neither does Compass.

   The repo is PUBLIC. None of what's in here is ever committed: it lives in KV
     private:team  = { people: { id: { ...terms, payments: [] } }, updated }
     private:doc:<person>:<doc> = a signed PDF, listed in that person's docs
     private:north = { token }       lets the portal talk to North in Compass
   Nothing is filled in to start with: an empty field means Jack hasn't decided.

   GET            -> everything the Management and Sign-ins screens show
   GET ?doc=ID&id=PERSON  -> one document, to read in the browser
   POST ?doc=NAME&id=PERSON, the PDF as the body -> adds a document
   GET ?north=1   -> what North is waiting on, watching and has said
   POST { op }    -> person.save, person.add, person.remove, pay.add, pay.set,
                     pay.remove, doc.remove, signin.link, signin.remove, signin.ownonly,
                     north.link, north.ask, north.off
   ========================================================================== */
import { readAccess, saveAccess, team, makeLink, ownerId } from '../../_lib/people.js';

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const date = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
const num = v => { const s = String(v ?? '').replace(/[£,%\s]/g, ''); const n = Number(s); return s !== '' && Number.isFinite(n) && n >= 0 ? n : null; };
const AGREED = ['', 'Proposed', 'Agreed'];
const agreed = v => AGREED.includes(v) ? v : '';
const ukToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const low = s => String(s || '').trim().toLowerCase();
const first = s => low(s).split(/\s+/)[0] || '';
const get = async (kv, k, fb) => { const r = await kv.get(k); if (!r) return fb; try { return JSON.parse(r) ?? fb; } catch { return fb; } };

const terms = (b, old = {}) => ({
  name: str(b.name ?? old.name, 60),                 // only used for people who aren't on the team list
  role: str(b.role ?? old.role, 80),
  does: str(b.does ?? old.does, 600),
  pay: str(b.pay ?? old.pay, 200), payState: agreed(b.payState ?? old.payState),
  share: b.share !== undefined ? (n => n === null ? null : Math.min(100, Math.round(n * 100) / 100))(num(b.share)) : old.share ?? null,
  shareState: agreed(b.shareState ?? old.shareState),
  notes: str(b.notes ?? old.notes, 2000),
  payments: old.payments || [],
  docs: old.docs || []
});

const DOC_MAX = 10 * 1024 * 1024;
const docKey = (person, doc) => `private:doc:${person}:${doc}`;
const isKnown = async (env, doc, id) => !!id && (Object.hasOwn(doc.people, id) || (await team(env)).some(p => p.id === id));

async function view(env) {
  const kv = env.PORTAL_KV;
  const [doc, access, members, planner, jobs, north] = await Promise.all([get(kv, 'private:team', { people: {} }), readAccess(kv), team(env),
    get(kv, 'planner', {}), get(kv, 'jobs', []), get(kv, 'private:north', null)]);
  const today = ukToday(), ahead = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), back = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const rows = [...members.map(m => ({ ...m, onTeam: true })),
    ...Object.entries(doc.people).filter(([id]) => !members.some(m => m.id === id)).map(([id, p]) => ({ id, name: p.name || id, role: '', onTeam: false }))];
  const people = await Promise.all(rows.map(async m => {
    const { name, ...t } = terms({}, doc.people[m.id]), a = access.members[m.id];
    const todos = m.onTeam ? ((await get(kv, 'todo:' + m.id, {})).items || []).filter(i => !i.done).map(i => str(i.text, 300)) : [];
    return {
      id: m.id, name: m.name, onTeam: m.onTeam, weekRole: m.role, ...t,
      tasks: (planner.tasks || []).filter(x => x.memberId === m.id && x.status !== 'Done' && !x.meetingId && x.date >= back && x.date <= ahead)
        .sort((x, y) => x.date.localeCompare(y.date)).map(x => ({ date: x.date, text: [x.client, x.task].filter(Boolean).join(', '), status: x.status || 'To do', late: x.date < today })),
      todos,
      jobs: m.onTeam ? jobs.filter(j => j.active !== false && String(j.assignee || '').split(',').some(n => first(n) && first(n) === first(m.name))).map(j => ({ id: j.id, client: j.client, status: j.status })) : [],
      signIn: a ? { added: a.added || '', callsAdmin: !!a.admin } : null
    };
  }));
  return { owner: ownerId(env), people, ownOnly: !!access.ownOnly, north: !!(north && north.token) };
}

/* ---------------- North, in Compass ---------------- */
const compass = env => env.COMPASS_ORIGIN || 'https://compass-dashboard-b9q.pages.dev';
async function north(env, path, token, body) {
  let r; try {
    r = await fetch(compass(env) + path, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'x-portal-token': token, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch { return { error: 'Couldn’t reach Compass. Try again in a moment.' }; }
  if (r.status === 401 || r.status === 404) return { error: 'North isn’t connected any more. Connect it again.', off: true };
  const d = await r.json().catch(() => null);
  return r.ok && d ? { d } : { error: 'North couldn’t answer just now. Try again in a moment.' };
}

export async function onRequest({ request, env, data }) {
  const me = data.me;
  if (!me || !me.owner) return json({ error: 'private', message: 'Only the studio owner can open this.' }, 403);
  const kv = env.PORTAL_KV, url = new URL(request.url);

  if (request.method === 'GET') {
    if (url.searchParams.has('doc')) {
      const pid = str(url.searchParams.get('id'), 40), x = (((await get(kv, 'private:team', { people: {} })).people[pid] || {}).docs || []).find(y => y.id === url.searchParams.get('doc'));
      const file = x && await kv.get(docKey(pid, x.id), 'arrayBuffer');
      if (!file) return json({ error: 'That document has gone.' }, 404);
      return new Response(file, { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(x.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}.pdf`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    if (!url.searchParams.get('north')) return json(await view(env));
    const token = ((await get(kv, 'private:north', null)) || {}).token;
    if (!token) return json({ on: false, compass: compass(env) });
    const [q, t] = await Promise.all([north(env, '/api/north?view=queue', token), north(env, '/api/ask', token)]);
    if (q.error) return json({ on: !q.off, error: q.error, compass: compass(env) });
    return json({ on: true, compass: compass(env), waiting: q.d.waiting || [], following: q.d.following || [], messages: q.d.messages || [], thread: (t.d && t.d.thread) || [] });
  }
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  if (url.searchParams.has('doc')) {
    const pid = str(url.searchParams.get('id'), 40), name = str(url.searchParams.get('doc'), 120).replace(/\.pdf$/i, '') || 'Document';
    if (Number(request.headers.get('Content-Length')) > DOC_MAX) return json({ error: 'That file is over 10 MB.' }, 413);
    const file = await request.arrayBuffer();
    if (file.byteLength > DOC_MAX) return json({ error: 'That file is over 10 MB.' }, 413);
    if (new TextDecoder().decode(file.slice(0, 5)) !== '%PDF-') return json({ error: 'Only PDFs can go here.' }, 400);
    if (!await isKnown(env, await get(kv, 'private:team', { people: {} }), pid)) return json({ error: 'No one with that id.' }, 404);
    const docId = crypto.randomUUID();
    await kv.put(docKey(pid, docId), file);
    const all = await get(kv, 'private:team', { people: {} }), p = all.people[pid] = terms({}, all.people[pid]);   // read again: the upload can take a while
    p.docs = [{ id: docId, name, added: ukToday() }, ...p.docs];
    all.updated = new Date().toISOString();
    await kv.put('private:team', JSON.stringify(all));
    return json(await view(env));
  }
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const id = str(b.id, 40);

  /* ---- North ---- */
  if (b.op === 'north.link') {
    const token = str(b.token, 80);
    if (!/^[a-f0-9]{48}$/.test(token)) return json({ error: 'That connection didn’t come through. Try again.' }, 400);
    const r = await north(env, '/api/north?view=queue', token);   // only keep one Compass accepts
    if (r.error) return json({ error: r.off ? 'Compass hasn’t caught up yet. Wait a minute, then connect again.' : r.error }, 502);
    await kv.put('private:north', JSON.stringify({ token }));
    return json({ ok: true });
  }
  if (b.op === 'north.off') { await kv.delete('private:north'); return json({ ok: true }); }
  if (b.op === 'north.ask') {
    const message = str(b.message, 4000); if (!message) return json({ error: 'Type something first.' }, 400);
    const token = ((await get(kv, 'private:north', null)) || {}).token;
    if (!token) return json({ error: 'Connect North first.' }, 400);
    const r = await north(env, '/api/ask', token, { message });
    return r.error ? json({ error: r.error }, 502) : json({ reply: str(r.d.reply, 12000) });
  }

  /* ---- sign-ins ---- */
  if (b.op === 'signin.link') {
    if (id === ownerId(env)) return json({ error: 'Your own link is only ever sent by email.' }, 400);
    if (!(await team(env)).some(p => p.id === id)) return json({ error: 'They need to be on the team first.' }, 400);
    return json({ link: await makeLink(env, url.origin, id, { minutes: 7 * 1440 }) });
  }
  if (b.op === 'signin.remove' || b.op === 'signin.ownonly') {
    const access = await readAccess(kv);
    if (b.op === 'signin.ownonly') access.ownOnly = !!b.on;
    else if (id === me.id) return json({ error: 'You can’t remove your own sign-in.' }, 400);
    else delete access.members[id];
    await saveAccess(kv, access);
    return json(await view(env));
  }

  /* ---- roles, pay and shares ---- */
  const doc = await get(kv, 'private:team', { people: {} });
  const known = await isKnown(env, doc, id);
  if (b.op === 'person.add') {
    const name = str(b.name, 60); if (!name) return json({ error: 'Give them a name.' }, 400);
    doc.people['x-' + crypto.randomUUID().slice(0, 12)] = terms({ name });
  } else {
    if (!known) return json({ error: 'No one with that id.' }, 404);
    const p = doc.people[id] = terms(b.op === 'person.save' ? b : {}, doc.people[id]);
    if (b.op === 'person.save') { /* done above */ }
    else if (b.op === 'person.remove') {
      if ((await team(env)).some(x => x.id === id)) return json({ error: 'They’re on the team. Take them off in Week, Team first.' }, 400);
      await Promise.all(p.docs.map(x => kv.delete(docKey(id, x.id))));
      delete doc.people[id];
    }
    else if (b.op === 'pay.add') {
      const amount = num(b.amount); if (!amount) return json({ error: 'How much was it?' }, 400);
      p.payments = [{ id: crypto.randomUUID().slice(0, 12), date: date(b.date) || ukToday(), amount: Math.round(amount * 100) / 100, what: str(b.what, 120), paid: !!b.paid }, ...p.payments]
        .sort((x, y) => y.date.localeCompare(x.date)).slice(0, 500);
    }
    else if (b.op === 'pay.set') { const x = p.payments.find(y => y.id === b.payId); if (!x) return json({ error: 'That payment has gone.' }, 404); x.paid = !!b.paid; }
    else if (b.op === 'pay.remove') p.payments = p.payments.filter(y => y.id !== b.payId);
    else if (b.op === 'doc.remove') {
      const x = p.docs.find(y => y.id === b.docId);
      if (x) { p.docs = p.docs.filter(y => y !== x); await kv.delete(docKey(id, x.id)); }
    }
    else return json({ error: 'Unknown op' }, 400);
  }
  doc.updated = new Date().toISOString();
  await kv.put('private:team', JSON.stringify(doc));
  return json(await view(env));
}
