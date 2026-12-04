/* AERA — a lead's personalised outline page (public, key-protected).
   GET with X-Key -> the outline. Each open is counted (Jack's own previews
   from the Assistant send X-Preview and aren't counted). */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } });
export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV, key = String(request.headers.get('X-Key') || '');
  if (!kv || !/^[a-f0-9]{36}$/.test(key)) return json({ error: 'Not found' }, 404);
  const raw = await kv.get('outline:' + key); if (!raw) return json({ error: 'Not found' }, 404);
  const o = JSON.parse(raw);
  if (!request.headers.get('X-Preview')) { o.views = (o.views || 0) + 1; o.lastView = new Date().toISOString(); await kv.put('outline:' + key, JSON.stringify(o)); }
  const { views, lastView, ...out } = o;
  return json(out);
}
