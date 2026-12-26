/* ==========================================================================
   AERA — PORTAL LEADS API
   Lives under /portal/api/ so it sits BEHIND _middleware.js, like jobs.js.
   One KV key ('leads') holds the whole list as JSON. The repo is public, so
   lead data (names, assessments, contact details) lives ONLY in KV, never in
   code. POST accepts either one lead or { leads: [...] } and upserts by a
   slug of name + area, so importing the same batch twice does not duplicate.
   ========================================================================== */

const KEY = 'leads';
/* New, Pursuing (shown as "To contact"), Sent, Replied, Won (now a job), Dismissed.
   Only Won leads count as jobs: portal/index.html hides the rest from Jobs. */
const STATUSES = ['New', 'Pursuing', 'Sent', 'Replied', 'Won', 'Dismissed'];
const VIA = ['', 'Email', 'Instagram', 'Phone', 'In person'];
const SCORES = ['strong', 'good', 'medium', 'low'];
const PITCH = ['', 'requested', 'ready'];
/* The plan's four target markets (Plan tab, Growth). '' = not sorted yet. */
const SECTORS = ['', 'Hospitality and leisure', 'Events and venues', 'Agency partners', 'Automotive and lifestyle', 'Other'];
/* Ten-point check: five questions, 0 to 2 each. null = not known yet, which is
   kept apart from 0 so nobody's score is guessed. */
const QUAL = ['need', 'invest', 'dm', 'fit', 'repeat'];

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow' }
  });

const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

/* A pitch link must be one of Jack's own Claude artifacts. */
const pitchLink = v => {
  const s = String(v ?? '').trim().slice(0, 200);
  return /^https:\/\/claude\.ai\/(artifact|code\/artifact)\/[A-Za-z0-9_\-]+/.test(s) ? s : '';
};

/* Links are rendered as href attributes, so only http(s) survives. */
const url = v => {
  const s = String(v ?? '').trim().slice(0, 300);
  return /^https?:\/\//i.test(s) ? s : '';
};

function clean(body, existing = {}) {
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const signals = Array.isArray(body.signals ?? existing.signals)
    ? (body.signals ?? existing.signals).map(x => str(x, 40)).filter(Boolean).slice(0, 8)
    : [];
  const day = k => { const v = body[k] ?? existing[k] ?? ''; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; };
  const name = str(body.name ?? existing.name, 80);
  const qIn = body.qual && typeof body.qual === 'object' ? body.qual : null, qOld = existing.qual || {};
  const qual = {};
  for (const k of QUAL) {
    const v = qIn && k in qIn ? qIn[k] : qOld[k];
    qual[k] = v === 0 || v === 1 || v === 2 ? v : null;
  }
  const area = str(body.area ?? existing.area, 60);
  return {
    id:         existing.id || slug(name + ' ' + area) || crypto.randomUUID(),
    name,
    type:       str(body.type       ?? existing.type,       40),
    area,
    website:    url(body.website    ?? existing.website),
    facebook:   url(body.facebook   ?? existing.facebook),
    instagram:  url(body.instagram  ?? existing.instagram),
    phone:      str(body.phone      ?? existing.phone,      30),
    email:      str(body.email      ?? existing.email,      80),
    assessment: str(body.assessment ?? existing.assessment, 700),
    draftSubject: str(body.draftSubject ?? existing.draftSubject, 140),
    draft:      str(body.draft      ?? existing.draft,      3000),
    signals,
    score:      pick(body.score ?? existing.score, SCORES, 'medium'),
    source:     str(body.source     ?? existing.source,     60),
    added:      existing.added || str(body.added, 10) || new Date().toISOString().slice(0, 10),
    status:     pick(body.status ?? existing.status, STATUSES, 'New'),
    via:        pick(body.via ?? existing.via, VIA, ''),
    sentAt:     day('sentAt'),       // first message went out
    followedAt: day('followedAt'),   // the one follow-up went out
    repliedAt:  day('repliedAt'),
    finalAt:    day('finalAt'),      // the last check-in went out (about day 12)
    sector:     pick(body.sector ?? existing.sector ?? '', SECTORS, ''),
    qual,
    next:       str(body.next       ?? existing.next,       160),   // the next thing to do
    nextAt:     day('nextAt'),                                       // and when
    keyDate:    str(body.keyDate    ?? existing.keyDate,    120),   // their own deadline or event
    verify:     str(body.verify     ?? existing.verify,     300),   // facts still to check
    jobId:      str(body.jobId      ?? existing.jobId,      80),
    pitchUrl:   pitchLink(body.pitchUrl ?? existing.pitchUrl),
    pitchStatus: (() => {
      const url = pitchLink(body.pitchUrl ?? existing.pitchUrl);
      if (url) return 'ready';
      return pick(body.pitchStatus ?? existing.pitchStatus, PITCH, '');
    })(),
    // set by outline.js only: the lead's personalised outline page
    // bespoke pitch built by Claude: aerastudios.org/for/<forSlug> (+ .pdf, img/<slug>-preview.jpg)
    forSlug:    /^[a-z0-9-]{2,60}$/.test(body.forSlug ?? existing.forSlug ?? '') ? (body.forSlug ?? existing.forSlug) : '',
    draftAt:    /^\d{4}-\d{2}-\d{2}$/.test(body.draftAt ?? existing.draftAt ?? '') ? (body.draftAt ?? existing.draftAt) : '',
    // set server-side when the portal starts a pitch build (pitchjob.js / pitch-done.js)
    pitchSession: existing.pitchSession || '',
    pitchStarted: existing.pitchStarted || '',
    pitchError: body.pitchError !== undefined ? String(body.pitchError).slice(0, 300) : (existing.pitchError || ''),
    outlineKey: existing.outlineKey || '',
    outlineSent: existing.outlineSent || '',
    updated:    new Date().toISOString()
  };
}

async function read(kv) {
  const raw = await kv.get(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const kv = env.PORTAL_KV;
  if (!kv) {
    return json({ error: 'no-kv', message: 'KV namespace PORTAL_KV is not bound to this Pages project yet.' }, 501);
  }

  const method = request.method;
  if (method === 'GET') return json({ leads: await read(kv) });

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Body must be JSON' }, 400); }

  const leads = await read(kv);

  if (method === 'POST' && body.op === 'backup') {
    // A copy of the whole list before a bulk change. The last 10 are kept.
    const key = 'leads:bak:' + new Date().toISOString();
    await kv.put(key, JSON.stringify(leads));
    let list = []; try { list = JSON.parse(await kv.get('leads:baks') || '[]'); } catch {}
    list.push(key);
    while (list.length > 10) await kv.delete(list.shift());
    await kv.put('leads:baks', JSON.stringify(list));
    return json({ backup: key, count: leads.length });
  }

  if (method === 'POST' && body.op === 'review') {
    // Adds scores and next steps to leads that are ALREADY here, matched by name.
    // Never creates a lead, never changes status, contacts, notes or history,
    // and only fills a field that is still empty (a score that is still unknown).
    const norm = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
    const report = { updated: [], unmatched: [], ambiguous: [] };
    for (const item of (Array.isArray(body.items) ? body.items : []).slice(0, 100)) {
      const n = norm(item.match); if (!n) continue;
      let hits = leads.map((l, i) => [l, i]).filter(([l]) => { const m = norm(l.name); return m && (m === n || m.includes(n) || n.includes(m)); });
      if (hits.length > 1) { const exact = hits.filter(([l]) => norm(l.name) === n); if (exact.length === 1) hits = exact; }
      if (!hits.length) { report.unmatched.push(item.match); continue; }
      if (hits.length > 1) { report.ambiguous.push(item.match + ': ' + hits.map(([l]) => l.name).join(', ')); continue; }
      const [l, i] = hits[0], patch = {};
      if (item.qual) { const q = { ...(l.qual || {}) }; for (const k of QUAL) if ((q[k] == null) && [0, 1, 2].includes(item.qual[k])) q[k] = item.qual[k]; patch.qual = q; }
      for (const k of ['sector', 'next', 'nextAt', 'keyDate', 'verify']) if (item[k] && !l[k]) patch[k] = item[k];
      leads[i] = clean(patch, l);
      report.updated.push(l.name);
    }
    await kv.put(KEY, JSON.stringify(leads));
    return json({ leads, ...report });
  }

  if (method === 'POST') {
    const incoming = Array.isArray(body.leads) ? body.leads : [body];
    let added = 0, updated = 0;
    for (const item of incoming.slice(0, 100)) {
      if (!String(item.name || '').trim()) continue;
      const id = slug(String(item.name) + ' ' + String(item.area || ''));
      const i = leads.findIndex(l => l.id === id);
      if (i === -1) { leads.unshift(clean(item)); added++; }
      else {
        // Re-importing refreshes the facts and assessment but never undoes a
        // decision Jack has already made (any status).
        const keep = leads[i];
        leads[i] = clean({ ...item, status: keep.status, jobId: keep.jobId }, keep);
        updated++;
      }
    }
    await kv.put(KEY, JSON.stringify(leads.slice(0, 500)));
    return json({ leads, added, updated });
  }

  if (method === 'PUT') {
    const i = leads.findIndex(l => l.id === body.id);
    if (i === -1) return json({ error: 'No lead with that id' }, 404);
    leads[i] = clean(body, leads[i]);
    await kv.put(KEY, JSON.stringify(leads));
    return json({ leads });
  }

  if (method === 'DELETE') {
    const remaining = leads.filter(l => l.id !== body.id);
    if (remaining.length === leads.length) return json({ error: 'No lead with that id' }, 404);
    await kv.put(KEY, JSON.stringify(remaining));
    return json({ leads: remaining });
  }

  return json({ error: `${method} not supported` }, 405);
}
