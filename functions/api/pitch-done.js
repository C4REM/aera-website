/* AERA — Claude reports back when a pitch build finishes (public, but only
   with the one-off callback code the portal handed to that build).
   POST { code, forSlug, draftAt } on success, or { code, error } if blocked. */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (request.method !== 'POST' || !kv) return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  if (!/^[a-f0-9]{32}$/.test(String(b.code || ''))) return json({ error: 'Bad code' }, 400);
  const cb = JSON.parse(await kv.get('pitchcb:' + b.code) || 'null');
  if (!cb) return json({ error: 'Unknown or used code' }, 404);
  const leads = JSON.parse(await kv.get('leads') || '[]');
  const l = leads.find(x => x.id === cb.leadId);
  if (!l) return json({ error: 'Lead gone' }, 404);
  if (b.error) { l.pitchError = String(b.error).slice(0, 300); }
  else {
    if (!/^[a-z0-9-]{2,60}$/.test(String(b.forSlug || ''))) return json({ error: 'forSlug must be lowercase-with-dashes' }, 400);
    l.forSlug = b.forSlug; l.pitchError = ''; l.pitchStatus = 'ready';
    l.draftAt = /^\d{4}-\d{2}-\d{2}$/.test(String(b.draftAt || '')) ? b.draftAt : '';
  }
  l.updated = new Date().toISOString();
  await kv.put('leads', JSON.stringify(leads));
  if (!b.error) await kv.delete('pitchcb:' + b.code);
  return json({ ok: true });
}
