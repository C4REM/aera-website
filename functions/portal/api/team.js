/* ==========================================================================
   AERA — WHO'S AROUND
   Where everyone is, the hours they keep, what they've said they're on now,
   and handovers between people in different time zones.
     GET  -> { me, toured, people: [{ id, name, role, tz, from, to, days, now }], handovers }
     POST { op: 'hours', tz, from, to, days }        your own place and hours
     POST { op: 'now', state, text, taskId, need }   on | stuck | off
     POST { op: 'handover', to, text } | { op: 'seen', id } | { op: 'toured', done }
   Everyone on the team can read it, because that's the point of it. You can
   only change your own. Nothing here is recorded for you: a person's line
   changes only when they press something.

   KV: 'hours:<id>', 'now:<id>' and 'toured:<id>', one key per thing, so two
   saves at once can't undo each other; 'handovers' is one short list. A read
   can lag a minute behind a write, so a reply to a save uses what was just
   saved, not what KV says. Nothing private belongs in here.
   ========================================================================== */
import { team } from '../../_lib/people.js';

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const get = async (kv, k, fb) => { try { return JSON.parse(await kv.get(k)) ?? fb; } catch { return fb; } };
const zone = v => { const z = str(v, 50); try { return z && new Intl.DateTimeFormat('en-GB', { timeZone: z }) ? z : ''; } catch { return ''; } };
const hhmm = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? v : '';
const KEEP = 30 * 864e5;   // handovers are forgotten after a month
const FRESH = 14 * 36e5;   // what someone said they're on stops being true by the next day

/* Also used by Private and Ask North. `just` is what this request has saved. */
export async function around(env, just = {}) {
  const people = await team(env), read = k => k in just ? just[k] : get(env.PORTAL_KV, k, {});
  const docs = await Promise.all(people.map(p => Promise.all([read('hours:' + p.id), read('now:' + p.id)])));
  return people.map((p, i) => {
    const [h, n] = docs[i], live = n.state && (n.state === 'stuck' || Date.now() - Date.parse(n.at) < FRESH);
    return { ...p, tz: h.tz || '', from: h.from || '', to: h.to || '', days: h.days || [], now: live ? n : null };
  });
}
export const recentHandovers = async kv => (await get(kv, 'handovers', [])).filter(h => Date.now() - Date.parse(h.at) < KEEP);

export async function onRequest({ request, env, data }) {
  const kv = env.PORTAL_KV, me = data.me;
  if (!kv) return json({ error: 'Storage isn’t connected.' }, 501);
  const just = {}, save = (k, v) => { just[k] = v; return kv.put(k, JSON.stringify(v)); };
  const view = async () => {
    const [people, handovers, mine] = await Promise.all([around(env, just), just.handovers || recentHandovers(kv), !me ? {} : just['toured:' + me.id] || get(kv, 'toured:' + me.id, {})]);
    return json({ me: me ? me.id : null, toured: !!mine.at, people, handovers });
  };
  if (request.method === 'GET') return view();
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  if (!me) return json({ error: 'Sign in as yourself first.' }, 403);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const at = new Date().toISOString();

  if (b.op === 'handover' || b.op === 'seen') {
    const list = await recentHandovers(kv);
    if (b.op === 'handover') {
      const text = str(b.text, 1000), to = str(b.to, 40);
      if (!text) return json({ error: 'Write what they need to know first.' }, 400);
      if (to && !(await team(env)).some(p => p.id === to)) return json({ error: 'Choose who it’s for.' }, 400);
      list.unshift({ id: crypto.randomUUID(), from: me.id, to, text, at, seen: [] });
    } else {
      const h = list.find(x => x.id === b.id);
      if (!h) return json({ error: 'That one has gone.' }, 404);
      if (h.to && h.to !== me.id) return json({ error: 'That one isn’t for you.' }, 403);
      if (!h.seen.includes(me.id)) h.seen.push(me.id);
    }
    await save('handovers', list.slice(0, 60));
    return view();
  }

  if (b.op === 'hours') {
    const tz = zone(b.tz), from = hhmm(b.from), to = hhmm(b.to);
    if (!tz) return json({ error: 'Choose where you are.' }, 400);
    if (from && from === to) return json({ error: 'Those two times are the same.' }, 400);
    await save('hours:' + me.id, { tz, from: to ? from : '', to: from ? to : '', days: [...new Set((Array.isArray(b.days) ? b.days : []).map(Number))].filter(n => n >= 0 && n <= 6).sort() });
  } else if (b.op === 'now') {
    if (!['on', 'stuck', 'off'].includes(b.state)) return json({ error: 'Bad request' }, 400);
    const text = str(b.text, 130), need = str(b.need, 300);
    if (b.state === 'on' && !text) return json({ error: 'Say what you’re on.' }, 400);
    if (b.state === 'stuck' && !need) return json({ error: 'Say what would get you moving again.' }, 400);
    await save('now:' + me.id, { state: b.state, text, taskId: str(b.taskId, 60), need: b.state === 'stuck' ? need : '', at });
  } else if (b.op === 'toured') {
    await save('toured:' + me.id, { at: b.done === false ? '' : at });
  } else return json({ error: 'Unknown op' }, 400);
  return view();
}
