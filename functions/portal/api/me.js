/* ==========================================================================
   AERA — YOU
   GET  -> { me, todos, profile }   the to-dos given to you after meetings, and
                             your page (null me = signed in with the team
                             password, not as a person)
   GET ?pic=ID -> one of your own pictures
   POST an image -> { pic }  a picture for your page: your photo or your work
   POST { op: 'profile', profile } keeps your page: role, place, about, photo,
                             best work and goals, in KV 'profile:<you>'
   POST { op: 'todo', id, done } | { op: 'passcode', now, next } | { op: 'everywhere' }
   Only ever reads or changes the person who is signed in.
   ========================================================================== */
import { readAccess, saveAccess, changePass, clearCookie } from '../../_lib/people.js';

const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h } });

const str = (v, n) => String(v ?? '').trim().slice(0, n);
const PIC = /^\/portal\/api\/me\?pic=([a-f0-9]{32})$/;
const picture = v => { const s = str(v, 400); return PIC.test(s) || /^\/assets\/img\/[\w./?=-]+$/.test(s) || /^https:\/\/(cdn\.myportfolio\.com|images\.squarespace-cdn\.com)\/[^\s"'<>()\\]+$/.test(s) ? s : ''; };
const link = v => { const s = str(v, 400); return /^(https?:\/\/|\/(?!\/))[^\s"'<>]+$/i.test(s) ? s : ''; };
const count = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(99999, Math.max(0, n)) : 0; };
const id = v => str(v, 24).replace(/[^\w-]/g, '') || Math.random().toString(36).slice(2, 10);
const clean = p => ({
  role: str(p.role, 90), based: str(p.based, 60), about: str(p.about, 400), photo: picture(p.photo),
  work: (Array.isArray(p.work) ? p.work : []).slice(0, 12).map(w => ({ id: id(w.id), title: str(w.title, 80), kind: str(w.kind, 80), pic: picture(w.pic), link: link(w.link) })).filter(w => w.title && w.pic),
  goals: (Array.isArray(p.goals) ? p.goals : []).slice(0, 12).map(g => { const target = count(g.target); return { id: id(g.id), text: str(g.text, 140), target, now: target ? Math.min(target, count(g.now)) : 0, done: !!g.done, by: /^\d{4}-\d{2}$/.test(g.by || '') ? g.by : '' }; }).filter(g => g.text)
});
const pics = p => new Set(p ? [p.photo, ...(p.work || []).map(w => w.pic)].map(x => (PIC.exec(x || '') || [])[1]).filter(Boolean) : []);
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export async function onRequest({ request, env, data }) {
  const kv = env.PORTAL_KV, me = data.me;
  const key = me && 'todo:' + me.id;
  const list = async () => { try { return JSON.parse(await kv.get(key)) || { items: [] }; } catch { return { items: [] }; } };
  const own = async () => { try { return JSON.parse(await kv.get('profile:' + me.id)); } catch { return null; } };
  if (request.method === 'GET') {
    const pic = new URL(request.url).searchParams.get('pic');
    if (pic !== null) {   // the key holds whose it is, so nobody can open someone else's
      const key = 'mepic:' + (me ? me.id : '') + ':' + pic;
      const got = me && /^[a-f0-9]{32}$/.test(pic) ? await kv.getWithMetadata(key, 'arrayBuffer') : null;
      if (!got || !got.value) return json({ error: 'Not found' }, 404);
      return new Response(got.value, { headers: { 'Content-Type': TYPES.includes((got.metadata || {}).type) ? got.metadata.type : 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }
    return json({ me: me ? { id: me.id, owner: me.owner } : null, todos: me ? (await list()).items || [] : [], profile: me ? await own() : null });
  }
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  if (!me) return json({ error: 'Sign in as yourself first.' }, 403);
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
  if (type.startsWith('image/')) {
    if (!TYPES.includes(type)) return json({ error: 'Use a JPG, PNG or WebP picture.' }, 415);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 4 * 1024 * 1024) return json({ error: 'That picture is too big.' }, 413);
    const n = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    await kv.put(`mepic:${me.id}:${n}`, buf, { metadata: { type } });
    return json({ pic: '/portal/api/me?pic=' + n });
  }
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }

  if (b.op === 'profile') {
    const old = await own(), next = clean(b.profile || {}), keep = pics(next);
    await kv.put('profile:' + me.id, JSON.stringify(next));
    await Promise.all([...pics(old)].filter(x => !keep.has(x)).map(x => kv.delete(`mepic:${me.id}:${x}`)));
    return json({ profile: next });
  }
  if (b.op === 'todo') {
    const doc = await list(), it = (doc.items || []).find(i => i.id === b.id);
    if (!it) return json({ error: 'That one has gone.' }, 404);
    it.done = !!b.done; doc.updated = new Date().toISOString();
    await kv.put(key, JSON.stringify(doc));
    return json({ todos: doc.items });
  }
  if (b.op === 'passcode') {
    const r = await changePass(env, me, b.now, b.next);
    return r.error ? json({ error: r.error }, 400) : json({ ok: true }, 200, { 'Set-Cookie': r.cookie });
  }
  if (b.op === 'everywhere') {
    const access = await readAccess(kv), m = access.members[me.id];
    m.ver += 1; if (me.owner) m.confirmed = m.ver;
    await saveAccess(kv, access);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
  }
  return json({ error: 'Unknown op' }, 400);
}
