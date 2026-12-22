/* ==========================================================================
   AERA — PORTAL TO-DO LINKS (admin side, behind the portal password)
   Each person can have a private link (/todo/#<key>) that opens only their own
   to-dos, with no portal password: the long random key IS the access. What's on
   the list comes from the meetings themselves (functions/_lib/actions.js).

   KV:
     todo:keys        { memberId: key }           which key belongs to whom
     todo:<memberId>  { name, key, links, items }  `links` are the files from each
                      meeting; `items` are to-dos copied here before Dec 2026
   The repo is public, so none of this content is ever committed.
   ========================================================================== */

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow' }
  });

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const url = v => { const s = str(v, 400); return /^https?:\/\//i.test(s) ? s : ''; };
const links = arr => (Array.isArray(arr) ? arr : []).slice(0, 20)
  .map(l => ({ label: str(l && l.label, 80), url: url(l && l.url) })).filter(l => l.url);

const newKey = () => [...crypto.getRandomValues(new Uint8Array(18))]
  .map(b => b.toString(16).padStart(2, '0')).join('');

async function readJSON(kv, k, fallback) {
  const raw = await kv.get(k);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'no-kv', message: 'KV namespace PORTAL_KV is not bound.' }, 501);

  const keys = await readJSON(kv, 'todo:keys', {});

  if (request.method === 'GET') {
    const people = [];
    for (const [memberId, key] of Object.entries(keys)) {
      const doc = await readJSON(kv, 'todo:' + memberId, null);
      if (doc) people.push({ memberId, name: doc.name, key });
    }
    const settings = await readJSON(kv, 'todo:settings', {});
    return json({ people, igChat: settings.igChat || '' });
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Body must be JSON' }, 400); }

  if (request.method === 'POST') {
    // { meetingId, links:[...], people:[{ memberId, name }] } makes any missing links
    // and shares the meeting's files with each person.
    const meetingId = str(body.meetingId, 60), shared = links(body.links);
    if (!meetingId) return json({ error: 'Which meeting?' }, 400);
    const out = {};
    for (const p of (Array.isArray(body.people) ? body.people : []).slice(0, 20)) {
      const memberId = str(p && p.memberId, 40); if (!/^[\w-]+$/.test(memberId)) continue;
      const doc = await readJSON(kv, 'todo:' + memberId, null) || { items: [] };
      doc.name = str(p.name, 60) || doc.name || memberId;
      doc.key = keys[memberId] = keys[memberId] || newKey();
      doc.links = { ...doc.links, [meetingId]: shared };
      doc.updated = new Date().toISOString();
      await kv.put('todo:' + memberId, JSON.stringify(doc));
      out[memberId] = doc.key;
    }
    await kv.put('todo:keys', JSON.stringify(keys));
    return json({ keys: out });
  }

  if (request.method === 'PUT') {
    // { igChat } — the team's Instagram group chat, where the links get sent.
    const s = str(body.igChat, 300);
    if (s && !/^https:\/\/(www\.)?(instagram\.com\/direct\/|ig\.me\/)/i.test(s))
      return json({ error: 'That doesn’t look like an Instagram chat link' }, 400);
    const settings = await readJSON(kv, 'todo:settings', {});
    settings.igChat = s;
    await kv.put('todo:settings', JSON.stringify(settings));
    return json({ igChat: s });
  }

  if (request.method === 'DELETE') {
    // { memberId, rotate:true } issues a new private link (old one stops working).
    const memberId = str(body.memberId, 40);
    if (!keys[memberId]) return json({ error: 'No list for that person' }, 404);
    const doc = await readJSON(kv, 'todo:' + memberId, null);
    keys[memberId] = newKey();
    if (doc) { doc.key = keys[memberId]; await kv.put('todo:' + memberId, JSON.stringify(doc)); }
    await kv.put('todo:keys', JSON.stringify(keys));
    return json({ key: keys[memberId] });
  }

  return json({ error: `${request.method} not supported` }, 405);
}
