/* ==========================================================================
   AERA — CHATGPT DRAFTS FOR COMPASS AND NORTH
   Same tasks as /portal/api/gpt, for callers outside the portal (Compass,
   North, the WhatsApp bridge). Needs the header
     Authorization: Bearer <GPT_BRIDGE_TOKEN>
   POST { task, ...fields } -> { text, sources, cost, spent, cap }
   GET -> { configured, model, spent, cap, calls, tasks }
   The token and the OpenAI key live in Cloudflare settings, never here.
   ========================================================================== */
import { runTask, status, TASKS } from '../portal/api/gpt.js';

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } });

function authed(request, env) {
  const want = env.GPT_BRIDGE_TOKEN || '';
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (want.length < 24 || got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

export async function onRequest({ request, env }) {
  if (!authed(request, env)) return json({ error: 'Unauthorised' }, 401);
  if (request.method === 'GET') return json({ ...(await status(env)), tasks: Object.fromEntries(Object.entries(TASKS).map(([k, t]) => [k, { label: t.label, fields: t.fields }])) });
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const r = await runTask(env, b, String(b.by || 'compass').slice(0, 20));
  return json(r.body, r.status);
}
