/* ==========================================================================
   AERA — BUDGET (behind the portal sign-in, on the Money screen)
   What Aera means to spend, and what it has spent. The repo is public, so
   real figures only ever live in KV.

   KV 'budget': { lines: [{ id, name, amount, per }], spent: [{ id, lineId, amount, what, date, who }] }
   Amounts are whole pence. per: 'month' | 'year' | 'once'
   GET                                             → { lines, spent }
   POST { op: 'line.save', id?, name, amount, per }
   POST { op: 'line.delete', id }                  takes its spending with it
   POST { op: 'spend.add', lineId, amount, what, date }
   POST { op: 'spend.delete', id }
   ========================================================================== */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const day = v => { const s = str(v, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s ? s : ''; };
// "£1,200.50" → 120050. null when it isn't an amount of money.
const pence = v => { const s = String(v ?? '').replace(/[£,\s]/g, ''); return /^\d{1,7}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null; };
const PER = ['month', 'year', 'once'];

export async function onRequest({ request, env, data }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'Storage isn’t connected.' }, 501);
  let doc = {}; try { doc = JSON.parse(await kv.get('budget')) || {}; } catch {}
  const b0 = { lines: Array.isArray(doc.lines) ? doc.lines : [], spent: Array.isArray(doc.spent) ? doc.spent : [] };
  if (request.method === 'GET') return json(b0);
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const amount = pence(b.amount);

  if (b.op === 'line.save') {
    const name = str(b.name, 60), per = PER.includes(b.per) ? b.per : 'month', old = b.id && b0.lines.find(x => x.id === b.id);
    if (!name) return json({ error: 'Say what the money is for.' }, 400);
    if (amount === null) return json({ error: 'Enter an amount like 50 or 49.99.' }, 400);
    if (b.id && !old) return json({ error: 'Someone has deleted that part of the budget.' }, 404);
    if (old) Object.assign(old, { name, amount, per });
    else { if (b0.lines.length >= 40) return json({ error: 'That’s as many parts as the budget can hold.' }, 400); b0.lines.push({ id: crypto.randomUUID(), name, amount, per }); }
  } else if (b.op === 'line.delete') {
    b0.lines = b0.lines.filter(x => x.id !== b.id); b0.spent = b0.spent.filter(x => x.lineId !== b.id);
  } else if (b.op === 'spend.add') {
    const what = str(b.what, 100), date = day(b.date);
    if (!b0.lines.some(x => x.id === b.lineId)) return json({ error: 'Someone has deleted that part of the budget.' }, 404);
    if (!what) return json({ error: 'Say what it was spent on.' }, 400);
    if (!amount) return json({ error: 'Enter an amount like 50 or 49.99.' }, 400);
    if (!date) return json({ error: 'Choose the day it was spent.' }, 400);
    if (b0.spent.length >= 3000) return json({ error: 'The budget is full. Delete some old spending first.' }, 400);
    b0.spent.push({ id: crypto.randomUUID(), lineId: b.lineId, amount, what, date, who: data.me ? data.me.id : '' });
  } else if (b.op === 'spend.delete') {
    b0.spent = b0.spent.filter(x => x.id !== b.id);
  } else return json({ error: 'Unknown op' }, 400);
  await kv.put('budget', JSON.stringify(b0));
  return json(b0);
}
