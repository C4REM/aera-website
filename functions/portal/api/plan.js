/* ==========================================================================
   AERA — BUSINESS PLAN (behind the portal password)
   KV 'plan': {
     goals:      [{ key, label, target, unit, by }]          unit: 'count' | 'gbp'
     phases:     [{ id, name, window, gate }]   north: { line, goal, now }
     milestones: [{ id, phaseId, text, due, owner, done, doneAt, note }]
     needs:      [{ id, cat, item, why, low, high, status }]  status: Have | Need | Ask investor | Not now | Funded | Bought
     investor:   { name, steps: [{ text, done }], offered: [str], ask: [str], notes }
     updated
   }
   The repo is public, so the plan itself only ever lives in KV. A fresh KV
   returns { empty: true } and the portal offers to import a plan file.
   POST ops: import {plan, force}, goal.set {key, target}, ms.add {phaseId, text, due, owner},
   ms.update {id, text|due|owner|done|note|phaseId}, ms.delete {id},
   need.add {cat, item, why, low, high, status}, need.update {id, ...}, need.delete {id},
   inv.step, north.set {line, now, goal} {i, done}, inv.notes {notes}
   ========================================================================== */
const json = (d, s = 200) => new Response(JSON.stringify(d), {
  status: s, headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }
});
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const num = v => { const n = Number(String(v ?? '').replace(/[£,\s]/g, '')); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? Math.max(0, Math.round(n)) : null; };
const date = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
const STATUSES = ['Have', 'Need', 'Ask investor', 'Not now', 'Funded', 'Bought'];
const status = v => STATUSES.includes(v) ? v : 'Need';
const arr = v => Array.isArray(v) ? v : [];
const id = () => crypto.randomUUID().slice(0, 12);

function clean(p) {
  const phases = arr(p.phases).slice(0, 12).map(x => ({ id: str(x.id, 40) || id(), name: str(x.name, 60), window: str(x.window, 40), gate: str(x.gate, 80) }));
  const pids = new Set(phases.map(x => x.id));
  const n = p.north || {};
  return {
    north: { line: str(n.line, 160), goal: str(n.goal, 240), now: str(n.now, 240) },
    goals: arr(p.goals).slice(0, 8).map(g => ({ key: str(g.key, 30), label: str(g.label, 60), target: num(g.target), unit: g.unit === 'gbp' ? 'gbp' : 'count', by: date(g.by), auto: str(g.auto, 20) })),
    phases,
    milestones: arr(p.milestones).slice(0, 200).filter(m => pids.has(m.phaseId)).map(m => ({
      id: str(m.id, 40) || id(), phaseId: m.phaseId, text: str(m.text, 160), due: date(m.due), owner: str(m.owner, 30),
      done: !!m.done, doneAt: m.done ? (date(m.doneAt) || new Date().toISOString().slice(0, 10)) : '', note: str(m.note, 300)
    })),
    needs: arr(p.needs).slice(0, 80).map(n => ({ id: str(n.id, 40) || id(), cat: str(n.cat, 30), item: str(n.item, 100), why: str(n.why, 200), low: num(n.low), high: num(n.high), status: status(n.status) })),
    investor: {
      name: str(p.investor && p.investor.name, 60),
      steps: arr(p.investor && p.investor.steps).slice(0, 12).map(s => ({ text: str(s.text, 120), done: !!s.done })),
      offered: arr(p.investor && p.investor.offered).slice(0, 20).map(s => str(s, 200)),
      ask: arr(p.investor && p.investor.ask).slice(0, 20).map(s => str(s, 200)),
      notes: str(p.investor && p.investor.notes, 2000)
    },
    updated: new Date().toISOString()
  };
}

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'no-kv' }, 501);
  const raw = await kv.get('plan');
  let p = null; try { p = raw ? JSON.parse(raw) : null; } catch {}
  if (request.method === 'GET') return json(p || { empty: true });
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Body must be JSON' }, 400); }

  if (b.op === 'import') {
    if (p && !b.force) return json({ error: 'There is already a plan. Import with force to replace it.' }, 409);
    if (!b.plan || typeof b.plan !== 'object') return json({ error: 'No plan in the file' }, 400);
    const next = clean(b.plan); await kv.put('plan', JSON.stringify(next)); return json(next);
  }
  if (!p) return json({ error: 'No plan yet' }, 400);

  const ms = () => p.milestones.find(m => m.id === b.id);
  const nd = () => p.needs.find(n => n.id === b.id);
  switch (b.op) {
    case 'goal.set': { const g = p.goals.find(x => x.key === b.key); if (!g) return json({ error: 'unknown goal' }, 400); g.target = num(b.target); break; }
    case 'ms.add': {
      if (!p.phases.some(x => x.id === b.phaseId)) return json({ error: 'unknown phase' }, 400);
      const text = str(b.text, 160); if (!text) return json({ error: 'Say what the milestone is' }, 400);
      p.milestones.push({ id: id(), phaseId: b.phaseId, text, due: date(b.due), owner: str(b.owner, 30) || 'Jack', done: false, doneAt: '', note: '' }); break;
    }
    case 'ms.update': {
      const m = ms(); if (!m) return json({ error: 'unknown milestone' }, 400);
      if (b.text !== undefined && str(b.text, 160)) m.text = str(b.text, 160);
      if (b.due !== undefined) m.due = date(b.due);
      if (b.owner !== undefined) m.owner = str(b.owner, 30);
      if (b.note !== undefined) m.note = str(b.note, 300);
      if (b.phaseId !== undefined && p.phases.some(x => x.id === b.phaseId)) m.phaseId = b.phaseId;
      if (b.done !== undefined) { m.done = !!b.done; m.doneAt = m.done ? new Date().toISOString().slice(0, 10) : ''; }
      break;
    }
    case 'ms.delete': p.milestones = p.milestones.filter(m => m.id !== b.id); break;
    case 'need.add': {
      const item = str(b.item, 100); if (!item) return json({ error: 'Name the item' }, 400);
      p.needs.push({ id: id(), cat: str(b.cat, 30) || 'Other', item, why: str(b.why, 200), low: num(b.low), high: num(b.high), status: status(b.status) }); break;
    }
    case 'need.update': {
      const n = nd(); if (!n) return json({ error: 'unknown item' }, 400);
      for (const k of ['cat', 'item', 'why']) if (b[k] !== undefined) n[k] = str(b[k], k === 'why' ? 200 : 100);
      if (b.low !== undefined) n.low = num(b.low);
      if (b.high !== undefined) n.high = num(b.high);
      if (b.status !== undefined) n.status = status(b.status);
      break;
    }
    case 'need.delete': p.needs = p.needs.filter(n => n.id !== b.id); break;
    case 'inv.step': { const s = p.investor.steps[b.i]; if (!s) return json({ error: 'unknown step' }, 400); s.done = !!b.done; break; }
    case 'north.set': p.north = { line: str(b.line, 160), now: str(b.now, 240), goal: str(b.goal, 240) }; break;
    case 'inv.notes': p.investor.notes = str(b.notes, 2000); break;
    default: return json({ error: 'unknown op' }, 400);
  }
  p = clean(p);
  await kv.put('plan', JSON.stringify(p));
  return json(p);
}
