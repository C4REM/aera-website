/* ==========================================================================
   AERA — START A PITCH BUILD (behind the portal password)
   POST { lead } -> fires Jack's "Build Aera pitch" Claude scheduled task through
   its API trigger, passing the lead's details and a one-off callback code.
   When Claude finishes it calls /api/pitch-done with that code, which links
   the finished page and draft to the lead.
   Needs two Cloudflare Pages settings (Settings -> Variables and secrets):
     ROUTINE_FIRE_URL   the trigger's URL from claude.ai/code/routines
     ROUTINE_FIRE_TOKEN the trigger's token (secret)
   ========================================================================== */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
async function get(kv, k, fb = null) { const r = await kv.get(k); if (!r) return fb; try { return JSON.parse(r); } catch { return fb; } }
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  if (!env.ROUTINE_FIRE_URL || !env.ROUTINE_FIRE_TOKEN) return json({ error: 'not_set_up' }, 501);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const leads = await get(kv, 'leads', []);
  const l = leads.find(x => x.id === b.lead);
  if (!l) return json({ error: 'No such lead' }, 404);
  const code = hex(16);
  await kv.put('pitchcb:' + code, JSON.stringify({ leadId: l.id }), { expirationTtl: 259200 });
  const text = [
    `Lead: ${l.name}`, `Type: ${l.type || '-'}`, `Area: ${l.area || '-'}`,
    `Website: ${l.website || '-'}`, `Instagram: ${l.instagram || '-'}`, `Facebook: ${l.facebook || '-'}`,
    `Email: ${l.email || 'none yet, find one if you can'}`, `Phone: ${l.phone || '-'}`,
    `Jack's notes (internal, never put these in the pitch): ${l.assessment || 'none'}`,
    (l.signals || []).length ? `Signals: ${l.signals.join(', ')}` : '',
    b.note ? `Extra from Jack: ${String(b.note).slice(0, 500)}` : '',
    `Callback code: ${code}`
  ].filter(Boolean).join('\n');
  let r, d = {};
  try {
    r = await fetch(env.ROUTINE_FIRE_URL, { method: 'POST', headers: {
      Authorization: 'Bearer ' + env.ROUTINE_FIRE_TOKEN, 'anthropic-version': '2023-06-01',
      'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    d = await r.json().catch(() => ({}));
  } catch (e) { return json({ error: 'Could not reach Claude' }, 502); }
  if (!r.ok) return json({ error: (d.error && d.error.message) || `Claude said ${r.status}` }, 502);
  l.status = l.status === 'New' ? 'Pursuing' : l.status;
  l.pitchStatus = 'requested'; l.pitchError = '';
  l.pitchSession = String(d.claude_code_session_url || '').slice(0, 200);
  l.pitchStarted = new Date().toISOString();
  await kv.put('leads', JSON.stringify(leads));
  return json({ ok: true, session: l.pitchSession });
}
