/* ==========================================================================
   AERA — BUSINESS PLAN (behind the portal password)
   KV 'plan': {
     goals:      [{ key, label, target, unit, by }]          unit: 'count' | 'gbp'
     phases:     [{ id, name, window, gate }]   north: { line, goal, now }
     milestones: [{ id, phaseId, text, due, owner, done, doneAt, note }]
     needs:      [{ id, cat, item, why, low, high, status }]  status: Have | Need | Ask investor | Not now | Funded | Bought
     investor:   { name, steps: [{ text, done }], offered: [str], ask: [str], notes }
     growth:     how Aera wins clients (see cleanGrowth): positioning, channels, sector mix,
                 weekly focus, daily routine, retention, the month's PROPOSED targets, the
                 manual actual counts that can't be read from Leads or Jobs, weekly reviews.
     updated
   }
   Every import and growth.set first copies the current plan to 'plan:bak:<time>' (last 10
   kept, listed by GET ?backups, put back with op restore {key}).
   }
   The repo is public, so the plan itself only ever lives in KV. A fresh KV
   returns { empty: true } and the portal offers to import a plan file.
   POST ops: import {plan, force}, goal.set {key, target}, ms.add {phaseId, text, due, owner},
   ms.update {id, text|due|owner|done|note|phaseId}, ms.delete {id},
   need.add {cat, item, why, low, high, status}, need.update {id, ...}, need.delete {id},
   inv.step, north.set {line, now, goal} {i, done}, inv.notes {notes},
   import {plan, merge:true} adds/replaces only the parts in the file (milestones by id),
   growth.set {growth}, growth.count {key, month, delta}, growth.review {week, note},
   growth.target {month, key, label, low, high} changes one of a month's targets, or adds one
     (low 0 takes it off). Used by Today, Progress; the targets still only live here.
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
const strs = (v, n, max) => arr(v).slice(0, max || 20).map(x => str(x, n)).filter(Boolean);
const pct = v => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null; };
const month = v => /^\d{4}-\d{2}$/.test(String(v || '')) ? String(v) : '';

/* Growth: the client-winning side of the plan. Targets are always proposals;
   actual numbers come from Leads and Jobs in the portal, plus 'counts' for the
   few things the portal can't see (warm intros asked for, meetings, posts). */
function cleanGrowth(g) {
  if (!g || typeof g !== 'object') return null;
  const rows = (v, max, f) => arr(v).slice(0, max).map(f).filter(Boolean);
  const pair = (a, b, na, nb) => x => x && str(x[a], na) ? { [a]: str(x[a], na), [b]: str(x[b], nb) } : null;
  const counts = {};
  for (const [m, o] of Object.entries(g.counts || {}).slice(-24)) {
    if (!month(m) || !o || typeof o !== 'object') continue;
    counts[m] = {};
    for (const [k, v] of Object.entries(o).slice(0, 20)) { const n = num(v); if (n != null && /^[a-z]{1,20}$/.test(k)) counts[m][k] = n; }
  }
  return {
    priority: str(g.priority, 300),
    focus: strs(g.focus, 60, 20),
    positioning: str(g.positioning, 300),
    channels: rows(g.channels, 4, pair('name', 'what', 60, 300)),
    mix: rows(g.mix, 8, x => x && str(x.sector, 40) ? { sector: str(x.sector, 40), pct: pct(x.pct), examples: str(x.examples, 200) } : null),
    evidence: { source: str(g.evidence && g.evidence.source, 200), rows: rows(g.evidence && g.evidence.rows, 12, x => x && str(x.channel, 40) ? { channel: str(x.channel, 40), pct: pct(x.pct), tried: num(x.tried) } : null), notes: strs(g.evidence && g.evidence.notes, 240, 10), links: strs(g.evidence && g.evidence.links, 200, 8).filter(u => /^https?:\/\//.test(u)) },
    conclusions: strs(g.conclusions, 200, 10),
    signals: strs(g.signals, 60, 16),
    sources: strs(g.sources, 60, 16),
    sequence: rows(g.sequence, 6, pair('day', 'what', 20, 160)),
    rules: strs(g.rules, 240, 10),
    weekly: rows(g.weekly, 7, pair('day', 'focus', 12, 120)),
    dayFull: rows(g.dayFull, 10, x => x && str(x.what, 100) ? { mins: num(x.mins), what: str(x.what, 100) } : null),
    dayLight: rows(g.dayLight, 10, x => x && str(x.what, 100) ? { mins: num(x.mins), what: str(x.what, 100) } : null),
    lightDays: strs(g.lightDays, 80, 6),
    daily: strs(g.daily, 120, 10),
    review: strs(g.review, 160, 12),
    retention: { before: strs(g.retention && g.retention.before, 120, 8), after: strs(g.retention && g.retention.after, 120, 8), later: strs(g.retention && g.retention.later, 120, 8) },
    content: { jack: strs(g.content && g.content.jack, 80, 10), aera: strs(g.content && g.content.aera, 80, 10), rule: str(g.content && g.content.rule, 200) },
    competitors: rows(g.competitors, 8, x => x && str(x.name, 40) ? { name: str(x.name, 40), url: /^https?:\/\//.test(x.url || '') ? str(x.url, 120) : '', learn: str(x.learn, 240) } : null),
    months: rows(g.months, 6, x => x && month(x.month) ? {
      month: month(x.month), title: str(x.title, 120), note: str(x.note, 300),
      weeks: rows(x.weeks, 6, w => w && date(w.from) ? { from: date(w.from), to: date(w.to), where: str(w.where, 40), focus: str(w.focus, 240) } : null),
      targets: rows(x.targets, 14, t => t && /^[a-z]{1,20}$/.test(t.key || '') ? { key: t.key, label: str(t.label, 60), low: num(t.low), high: num(t.high ?? t.low) } : null)
    } : null),
    counts,
    reviews: rows(g.reviews, 60, x => x && date(x.week) ? { week: date(x.week), at: date(x.at) || date(x.week), note: str(x.note, 500) } : null),
    verify: strs(g.verify, 240, 20),
    updated: str(g.updated, 30)
  };
}

async function backup(kv, raw) {
  if (!raw) return;
  const key = 'plan:bak:' + new Date().toISOString();
  await kv.put(key, raw);
  let list = []; try { list = JSON.parse(await kv.get('plan:baks') || '[]'); } catch {}
  list.push(key);
  while (list.length > 10) await kv.delete(list.shift());
  await kv.put('plan:baks', JSON.stringify(list));
}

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
    growth: cleanGrowth(p.growth),
    updated: new Date().toISOString()
  };
}

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'no-kv' }, 501);
  const raw = await kv.get('plan');
  let p = null; try { p = raw ? JSON.parse(raw) : null; } catch {}
  if (request.method === 'GET') {
    if (new URL(request.url).searchParams.has('backups')) { let l = []; try { l = JSON.parse(await kv.get('plan:baks') || '[]'); } catch {} return json({ backups: l }); }
    return json(p || { empty: true });
  }
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Body must be JSON' }, 400); }

  if (b.op === 'import') {
    if (!b.plan || typeof b.plan !== 'object') return json({ error: 'No plan in the file' }, 400);
    if (p && b.merge) {
      // Only the parts in the file change; milestones are added or updated by id, never removed.
      const f = b.plan, m = { ...p };
      if (f.north) m.north = { ...p.north, ...f.north };
      for (const k of ['goals', 'phases', 'needs', 'investor']) if (f[k]) m[k] = f[k];
      if (f.growth) m.growth = { ...f.growth, counts: (p.growth && p.growth.counts) || f.growth.counts || {}, reviews: (p.growth && p.growth.reviews) || f.growth.reviews || [] };
      if (Array.isArray(f.milestones)) {
        const ms = [...(p.milestones || [])];
        for (const x of f.milestones) { const i = ms.findIndex(y => y.id === x.id); if (i === -1) ms.push(x); else ms[i] = { ...ms[i], ...x, done: ms[i].done, doneAt: ms[i].doneAt }; }
        m.milestones = ms;
      }
      await backup(kv, raw);
      const next = clean(m); await kv.put('plan', JSON.stringify(next)); return json(next);
    }
    if (p && !b.force) return json({ error: 'There is already a plan. Import with merge, or with force to replace it.' }, 409);
    await backup(kv, raw);
    const next = clean(b.plan); await kv.put('plan', JSON.stringify(next)); return json(next);
  }
  if (b.op === 'restore') {
    const key = String(b.key || '');
    if (!key.startsWith('plan:bak:')) return json({ error: 'unknown backup' }, 400);
    const old = await kv.get(key); if (!old) return json({ error: 'That backup has gone' }, 404);
    await backup(kv, raw); await kv.put('plan', old); return json(JSON.parse(old));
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
    case 'growth.set': {
      if (!b.growth || typeof b.growth !== 'object') return json({ error: 'No growth section' }, 400);
      await backup(kv, raw);
      p.growth = { ...b.growth, counts: (p.growth && p.growth.counts) || {}, reviews: (p.growth && p.growth.reviews) || [] }; break;
    }
    case 'growth.count': {
      // Actual results the portal can't read for itself. Never touches targets.
      if (!p.growth) return json({ error: 'No growth section yet' }, 400);
      const mo = month(b.month), k = String(b.key || '');
      if (!mo || !/^[a-z]{1,20}$/.test(k)) return json({ error: 'month and key needed' }, 400);
      const c = p.growth.counts || (p.growth.counts = {}); const row = c[mo] || (c[mo] = {});
      row[k] = Math.max(0, (row[k] || 0) + Math.round(Number(b.delta) || 0)); break;
    }
    case 'growth.target': {
      if (!p.growth) return json({ error: 'No growth section yet' }, 400);
      const mo = month(b.month), k = String(b.key || ''), low = num(b.low), high = num(b.high);
      if (!mo || !/^[a-z]{1,20}$/.test(k)) return json({ error: 'month and key needed' }, 400);
      const ms = p.growth.months || (p.growth.months = []);
      let m = ms.find(x => x.month === mo); if (!m) { if (ms.length >= 6) ms.shift(); ms.push(m = { month: mo, title: '', note: '', weeks: [], targets: [] }); }
      const t = m.targets.find(x => x.key === k), label = str(b.label, 60) || (t && t.label);
      if (!low) { m.targets = m.targets.filter(x => x.key !== k); break; }
      if (!label) return json({ error: 'Say what you’re counting' }, 400);
      if (!t && m.targets.length >= 14) return json({ error: 'That’s as many targets as a month can hold' }, 400);
      const row = { ...(t || {}), key: k, label, low, high: high && high > low ? high : low };
      if (t) Object.assign(t, row); else m.targets.push(row);
      break;
    }
    case 'growth.review': {
      if (!p.growth) return json({ error: 'No growth section yet' }, 400);
      const wk = date(b.week); if (!wk) return json({ error: 'week needed' }, 400);
      const r = p.growth.reviews || (p.growth.reviews = []);
      const i = r.findIndex(x => x.week === wk), row = { week: wk, at: new Date().toISOString().slice(0, 10), note: str(b.note, 500) };
      if (i === -1) r.push(row); else r[i] = row; break;
    }
    default: return json({ error: 'unknown op' }, 400);
  }
  p = clean(p);
  await kv.put('plan', JSON.stringify(p));
  return json(p);
}
