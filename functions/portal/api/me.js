/* ==========================================================================
   AERA — YOU
   GET  -> { me, todos }     the to-dos given to you after meetings (null me =
                             signed in with the team password, not as a person)
   POST { op: 'todo', id, done } | { op: 'passcode', now, next } | { op: 'everywhere' }
   Only ever reads or changes the person who is signed in.
   ========================================================================== */
import { readAccess, saveAccess, changePass, clearCookie } from '../../_lib/people.js';

const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h } });

export async function onRequest({ request, env, data }) {
  const kv = env.PORTAL_KV, me = data.me;
  const key = me && 'todo:' + me.id;
  const list = async () => { try { return JSON.parse(await kv.get(key)) || { items: [] }; } catch { return { items: [] }; } };
  if (request.method === 'GET') return json({ me: me ? { id: me.id, owner: me.owner } : null, todos: me ? (await list()).items || [] : [] });
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  if (!me) return json({ error: 'Sign in as yourself first.' }, 403);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }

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
