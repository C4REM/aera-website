/* ==========================================================================
   AERA — PORTAL CALL NOTES API
   Everything under /portal/api/calls. It sits behind the portal password
   (_middleware.js), and on top of that every route except /auth needs a Call
   Notes sign-in: each team member gets their own passcode, and each call is
   only visible to the people it's shared with (plus admins).

   The repo is PUBLIC. No recordings, transcripts, names or notes are ever
   committed: they live in KV (or R2 if a CALLS_BUCKET is bound).

   Routes
     GET    /calls                    -> who you are, the team, your calls
     POST   /calls                    -> new call (consent recorded first)
     POST   /calls/auth               -> { op: setup | login | logout | grant | revoke }
     GET    /calls/search?q=          -> matching calls with transcript snippets
     GET    /calls/:id                -> one call (access is logged)
     PUT    /calls/:id                -> edit details, consent, speakers, notes, actions, email, transcript
     DELETE /calls/:id                -> delete the call and its recording
     PUT    /calls/:id/audio?part=&of= -> upload the recording in pieces (raw body)
     GET    /calls/:id/audio          -> the recording
     DELETE /calls/:id/audio          -> delete just the recording
     POST   /calls/:id/transcribe     -> one piece of audio -> speaker-labelled segments
     POST   /calls/:id/analyse        -> summary, points, decisions, actions, deadlines, email
     POST   /calls/:id/email          -> redraft the follow-up email
     POST   /calls/:id/tasks          -> turn actions into Week planner tasks
   Scheduled calls live in the Meetings list (kind 'call', see meetings.js);
   a call made from one carries meetingId and sets that meeting's callId.

   Cloudflare settings it uses (Pages -> Settings -> Variables and bindings):
     PORTAL_KV                 already bound
     OPENAI_API_KEY            already used by Drafts; needed for transcripts and notes
     CALLS_TRANSCRIBE_MODEL    optional, default gpt-4o-transcribe-diarize
     CALLS_TRANSCRIBE_USD_MIN  optional, estimated $ per audio minute, default 0.006
     CALLS_BUCKET              optional R2 bucket binding for recordings. Without
                               it recordings go in KV in 20 MB pieces.
   AI spend counts towards the same monthly cap as Drafts (GPT_MONTHLY_CAP_USD).
   ========================================================================== */

import { status as gptStatus, addSpend, cost, VOICE } from '../gpt.js';
import { onRequest as rosterApi } from '../roster.js';

const COOKIE = 'aera_calls';
const SESSION_HOURS = 12;
const PART_MAX = 20 * 1024 * 1024;   // per stored piece (KV values cap at 25 MiB)
const PARTS_MAX = 15;                // so 300 MB per recording at most
const CHUNK_MAX = 25 * 1024 * 1024;  // OpenAI's per-file limit
const CONSENT = ['agreed', 'pending', 'declined'];

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', ...headers }
  });
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const ukToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const low = s => String(s || '').trim().toLowerCase();
const first = s => low(s).split(/\s+/)[0] || '';

async function getJSON(kv, k, fb) { const r = await kv.get(k); if (!r) return fb; try { return JSON.parse(r); } catch { return fb; } }

/* ---------------- crypto ---------------- */
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = h => new Uint8Array((h.match(/../g) || []).map(b => parseInt(b, 16)));
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
async function hashPass(pass, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: 100000 }, k, 256));
}
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('='); if (k === name) return v.join('=');
  }
  return null;
}

/* ---------------- who's who ---------------- */
/* access = { secret, members: { id: { salt, hash, admin, ver, added } }, fails: { id: { n, until } } } */
async function readAccess(kv) {
  const a = await getJSON(kv, 'calls:access', null);
  if (a && a.secret) { a.members = a.members || {}; a.fails = a.fails || {}; return a; }
  return { secret: randHex(32), members: {}, fails: {} };
}
const saveAccess = (kv, a) => kv.put('calls:access', JSON.stringify(a));

/* The team comes from the Week planner, so there's one list of people. */
async function team(env) {
  try {
    const r = await rosterApi({ request: new Request('https://portal.local/portal/api/roster'), env });
    const d = await r.json();
    return (d.members || []).map(m => ({ id: m.id, name: m.name, role: m.role || '' }));
  } catch { return []; }
}

async function whoAmI(request, access) {
  const v = readCookie(request, COOKIE); if (!v) return null;
  const [id, exp, ver, mac] = v.split('.');
  if (!id || !/^\d+$/.test(exp || '') || +exp < Date.now()) return null;
  const m = access.members[id]; if (!m || String(m.ver) !== ver) return null;
  if (!safeEqual(mac || '', await hmac(access.secret, `${id}.${exp}.${ver}`))) return null;
  return { id, admin: !!m.admin };
}
async function sessionCookie(access, id) {
  const exp = Date.now() + SESSION_HOURS * 36e5, ver = access.members[id].ver;
  const mac = await hmac(access.secret, `${id}.${exp}.${ver}`);
  return `${COOKIE}=${id}.${exp}.${ver}.${mac}; Path=/portal/api/calls; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`;
}
const clearCookie = `${COOKIE}=; Path=/portal/api/calls; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

const canSee = (call, me) => me.admin || call.createdBy === me.id || (call.team || []).includes(me.id);
const canManage = (call, me) => me.admin || call.createdBy === me.id;

/* ---------------- scheduled calls (kept in the Meetings list) ---------------- */
/* Point a meeting at its Call Notes record (or clear it with ''). Only the id
   crosses over: nothing private from the call goes into the Meetings tab. */
async function linkMeeting(kv, meetingId, callId) {
  if (!meetingId) return;
  const list = await getJSON(kv, 'meetings', []);
  const m = Array.isArray(list) && list.find(x => x.id === meetingId);
  if (!m || (m.callId || '') === callId) return;
  m.callId = callId; m.updated = new Date().toISOString();
  await kv.put('meetings', JSON.stringify(list));
}

/* ---------------- storage ---------------- */
const indexOf = kv => getJSON(kv, 'calls:index', []);
const readCall = (kv, id) => getJSON(kv, 'call:' + id, null);

function summaryOf(c) {
  return {
    id: c.id, title: c.title, date: c.date, link: c.link, team: c.team, createdBy: c.createdBy, meetingId: c.meetingId || '',
    consent: c.consent.status, hasAudio: !!(c.audio && c.audio.complete),
    transcribed: !!(c.transcript && c.transcript.segments && c.transcript.segments.length),
    analysed: !!(c.notes && c.notes.at),
    actionsOpen: ((c.notes && c.notes.actions) || []).filter(a => !a.done).length,
    updated: c.updated
  };
}
async function saveCall(kv, c) {
  c.updated = new Date().toISOString();
  await kv.put('call:' + c.id, JSON.stringify(c));
  const idx = (await indexOf(kv)).filter(x => x.id !== c.id);
  idx.push(summaryOf(c));
  idx.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.updated).localeCompare(String(a.updated)));
  await kv.put('calls:index', JSON.stringify(idx));
}
function logAccess(c, me, what) {
  c.log = [{ at: new Date().toISOString(), who: me.id, what }, ...(c.log || [])].slice(0, 60);
}

function audioStore(env) {
  if (env.CALLS_BUCKET) return {
    kind: 'r2',
    put: (k, v) => env.CALLS_BUCKET.put(k, v),
    get: async k => { const o = await env.CALLS_BUCKET.get(k); return o ? o.arrayBuffer() : null; },
    del: k => env.CALLS_BUCKET.delete(k)
  };
  return {
    kind: 'kv',
    put: (k, v) => env.PORTAL_KV.put(k, v),
    get: k => env.PORTAL_KV.get(k, 'arrayBuffer'),
    del: k => env.PORTAL_KV.delete(k)
  };
}
const partKey = (id, n) => `callaudio:${id}:${n}`;
async function deleteAudio(env, c) {
  if (!c.audio) return;
  const s = audioStore(env);
  for (let n = 0; n < (c.audio.parts || PARTS_MAX); n++) { try { await s.del(partKey(c.id, n)); } catch {} }
  c.audio = null;
}

/* ---------------- cleaning what comes in ---------------- */
function cleanLink(l) {
  if (!l || !['job', 'lead'].includes(l.kind)) return { kind: '', id: '', name: str(l && l.name, 80), email: str(l && l.email, 120) };
  return { kind: l.kind, id: str(l.id, 80), name: str(l.name, 80), email: str(l.email, 120) };
}
function cleanConsent(c, prev = {}) {
  c = c || {};
  const status = CONSENT.includes(c.status) ? c.status : (prev.status || 'pending');
  return {
    status,
    how: str(c.how ?? prev.how, 60),       // e.g. "Said at the start of the recording"
    by: str(c.by ?? prev.by, 200),         // who agreed
    at: str(c.at ?? prev.at, 20),          // when they agreed
    note: str(c.note ?? prev.note, 400),
    recordedBy: str(c.recordedBy ?? prev.recordedBy, 40),
    updated: new Date().toISOString()
  };
}
const cleanList = (v, n, max) => (Array.isArray(v) ? v : []).map(x => str(x, max)).filter(Boolean).slice(0, n);
function cleanActions(v, prev = []) {
  return (Array.isArray(v) ? v : []).slice(0, 60).map(a => {
    const old = prev.find(p => p.id === a.id) || {};
    return {
      id: str(a.id, 40) || crypto.randomUUID(),
      text: str(a.text, 300),
      owner: str(a.owner, 60),
      due: isDate(a.due) ? a.due : '',
      kind: a.kind === 'follow-up' ? 'follow-up' : 'action',
      done: !!a.done,
      taskId: old.taskId || '', taskAt: old.taskAt || '', taskFor: old.taskFor || ''
    };
  }).filter(a => a.text);
}
function cleanSegments(v) {
  return (Array.isArray(v) ? v : []).slice(0, 20000).map(s => ({
    s: Math.max(0, +s.s || 0), e: Math.max(0, +s.e || 0), sp: str(s.sp, 40) || '?', t: str(s.t, 4000)
  })).filter(s => s.t);
}

/* ---------------- OpenAI ---------------- */
async function budgetLeft(env) {
  if (!env.OPENAI_API_KEY) return { ok: false, res: json({ error: 'not_set_up', message: 'Add OPENAI_API_KEY in Cloudflare to turn on transcripts and notes.' }, 501) };
  const st = await gptStatus(env);
  if (st.spent >= st.cap) return { ok: false, res: json({ error: `This month's AI budget ($${st.cap}) is used up. Raise GPT_MONTHLY_CAP_USD in Cloudflare if you want more.` }, 429) };
  return { ok: true, st };
}

const mmss = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function transcriptText(c, cap = 380000) {
  const names = (c.transcript && c.transcript.speakers) || {};
  let out = '';
  for (const s of (c.transcript && c.transcript.segments) || []) {
    const line = `[${mmss(s.s)}] ${names[s.sp] || s.sp}: ${s.t}\n`;
    if (out.length + line.length > cap) { out += '[transcript cut here for length]\n'; break; }
    out += line;
  }
  return out;
}

async function askModel(env, st, input, schema, maxTokens = 4000) {
  const model = st.model;
  let r, d;
  try {
    r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, instructions: VOICE, input, max_output_tokens: maxTokens,
        text: { format: { type: 'json_schema', name: schema.name, strict: true, schema: schema.schema } } })
    });
    d = await r.json().catch(() => ({}));
  } catch { return { error: 'Could not reach OpenAI' }; }
  if (!r.ok) return { error: (d.error && d.error.message) || `OpenAI said ${r.status}` };
  await addSpend(env, cost(model, d.usage));
  const text = d.output_text || (d.output || []).filter(o => o.type === 'message').flatMap(o => o.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  try { return { data: JSON.parse(text), model }; } catch { return { error: 'The notes came back in a shape the portal could not read. Try again.' }; }
}

const EMAIL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['subject', 'body'],
  properties: { subject: { type: 'string' }, body: { type: 'string' } }
};
const NOTES_SCHEMA = {
  name: 'call_notes',
  schema: {
    type: 'object', additionalProperties: false,
    required: ['summary', 'key_points', 'decisions', 'actions', 'deadlines', 'email'],
    properties: {
      summary: { type: 'string' },
      key_points: { type: 'array', items: { type: 'string' } },
      decisions: { type: 'array', items: { type: 'string' } },
      actions: { type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['text', 'owner', 'due', 'kind'],
        properties: { text: { type: 'string' }, owner: { type: 'string' }, due: { type: 'string' }, kind: { type: 'string', enum: ['action', 'follow-up'] } } } },
      deadlines: { type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['what', 'date'],
        properties: { what: { type: 'string' }, date: { type: 'string' } } } },
      email: EMAIL_SCHEMA
    }
  }
};

function callContext(c, people) {
  const names = (c.team || []).map(id => (people.find(p => p.id === id) || {}).name).filter(Boolean);
  return [
    `Call: ${c.title}`,
    `Date of the call: ${c.date || 'not set'} (today is ${ukToday()})`,
    c.link && c.link.name ? `With: ${c.link.name} (${c.link.kind === 'lead' ? 'a lead Aera is pitching to' : c.link.kind === 'job' ? 'an Aera client' : 'contact'})` : '',
    `Aera team: ${people.map(p => p.name).join(', ')}`,
    names.length ? `Aera people on this call: ${names.join(', ')}` : ''
  ].filter(Boolean).join('\n');
}

function emailBrief(c, extra) {
  return `Write the follow-up email Jack sends after the call. From Jack, to ${(c.link && c.link.name) || 'the person Aera spoke to'}.
Thank them briefly, recap what was agreed in plain words, list what Aera will do next and what we need from them (with dates if any were agreed), and end with one clear next step.
Plain text, short paragraphs, under 200 words, signed "Jack". No prices unless they were agreed on the call. Never invent anything not in the call.${extra ? `\nJack's notes for this email: ${extra}` : ''}`;
}

/* ---------------- route handlers ---------------- */

async function handleAuth(request, env, kv) {
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const access = await readAccess(kv);
  const people = await team(env);
  const known = id => people.some(p => p.id === id);
  const pass = str(b.passcode, 200);
  const passOk = p => p.length >= 6;

  if (b.op === 'logout') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });

  if (b.op === 'setup') {
    // Only while nobody has Call Notes access yet: the first person becomes the admin.
    if (Object.keys(access.members).length) return json({ error: 'Call Notes is already set up. Ask an admin for access.' }, 409);
    const id = str(b.memberId, 40);
    if (!known(id)) return json({ error: 'Pick yourself from the team list.' }, 400);
    if (env.CALLS_ADMIN && env.CALLS_ADMIN !== id) return json({ error: 'Only the studio admin can set up Call Notes.' }, 403);
    if (!passOk(pass)) return json({ error: 'Use a passcode of at least 6 characters.' }, 400);
    const salt = randHex(16);
    access.members[id] = { salt, hash: await hashPass(pass, salt), admin: true, ver: 1, added: new Date().toISOString(), by: id };
    await saveAccess(kv, access);
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(access, id) });
  }

  if (b.op === 'login') {
    const id = str(b.memberId, 40), m = access.members[id];
    const f = access.fails[id] || { n: 0, until: 0 };
    if (f.until > Date.now()) return json({ error: 'Too many wrong tries. Wait 15 minutes and try again.' }, 429);
    if (!m || !safeEqual(await hashPass(pass, m.salt), m.hash)) {
      if (m) {
        f.n += 1; if (f.n >= 5) { f.until = Date.now() + 15 * 6e4; f.n = 0; }
        access.fails[id] = f; await saveAccess(kv, access);
      }
      return json({ error: 'That name and passcode don’t match.' }, 401);
    }
    if (access.fails[id]) { delete access.fails[id]; await saveAccess(kv, access); }
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(access, id) });
  }

  // Everything below is admin only.
  const me = await whoAmI(request, access);
  if (!me || !me.admin) return json({ error: 'Only a Call Notes admin can do that.' }, 403);
  const id = str(b.memberId, 40);

  if (b.op === 'grant') {
    if (!known(id)) return json({ error: 'Unknown team member.' }, 400);
    const m = access.members[id];
    if (!pass && !m) return json({ error: 'Give them a passcode.' }, 400);
    if (pass && !passOk(pass)) return json({ error: 'Use a passcode of at least 6 characters.' }, 400);
    const next = m || { ver: 0, added: new Date().toISOString(), by: me.id };
    if (pass) { next.salt = randHex(16); next.hash = await hashPass(pass, next.salt); next.ver = (next.ver || 0) + 1; }  // new passcode signs them out elsewhere
    if (b.admin !== undefined && id !== me.id) next.admin = !!b.admin;
    if (next.admin === undefined) next.admin = false;
    access.members[id] = next;
    delete access.fails[id];
    await saveAccess(kv, access);
    return json({ ok: true });
  }
  if (b.op === 'revoke') {
    if (id === me.id) return json({ error: 'You can’t remove your own access.' }, 400);
    delete access.members[id];
    await saveAccess(kv, access);
    return json({ ok: true });
  }
  return json({ error: 'Unknown op' }, 400);
}

async function handleTranscribe(request, env, c) {
  const b = await budgetLeft(env); if (!b.ok) return b.res;
  let form; try { form = await request.formData(); } catch { return json({ error: 'Send the audio as form data.' }, 400); }
  const file = form.get('file');
  if (!file || typeof file === 'string') return json({ error: 'No audio in the request.' }, 400);
  if (file.size > CHUNK_MAX) return json({ error: 'That piece of audio is over 25 MB.' }, 413);
  const offset = Math.max(0, +form.get('offset') || 0);
  const model = env.CALLS_TRANSCRIBE_MODEL || 'gpt-4o-transcribe-diarize';

  const out = new FormData();
  out.append('file', file, str(form.get('filename'), 120) || 'call.wav');
  out.append('model', model);
  out.append('response_format', 'diarized_json');
  out.append('chunking_strategy', 'auto');
  // Voices from the first piece, so "A" in piece one is still "A" in piece three.
  const names = form.getAll('speaker_name').map(n => str(n, 40)).slice(0, 4);
  const refs = form.getAll('speaker_ref').map(r => String(r)).slice(0, 4);
  if (names.length && names.length === refs.length && refs.every(r => /^data:audio\/[a-z0-9.+-]+;base64,/i.test(r) && r.length < 700000)) {
    names.forEach(n => out.append('known_speaker_names[]', n));
    refs.forEach(r => out.append('known_speaker_references[]', r));
  }

  let r, d;
  try {
    r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY }, body: out });
    d = await r.json().catch(() => ({}));
  } catch { return json({ error: 'Could not reach OpenAI' }, 502); }
  if (!r.ok) return json({ error: (d.error && d.error.message) || `OpenAI said ${r.status}` }, 502);

  const segs = (d.segments || []).map(s => ({ s: +(offset + (+s.start || 0)).toFixed(2), e: +(offset + (+s.end || 0)).toFixed(2), sp: str(s.speaker, 40) || '?', t: str(s.text, 4000) })).filter(s => s.t);
  const secs = (d.usage && d.usage.type === 'duration' && +d.usage.seconds) || (segs.length ? segs[segs.length - 1].e - offset : 0);
  // Billed by tokens when OpenAI reports them ($6 per 1M audio in, $10 per 1M text out), otherwise estimated per minute.
  const u = d.usage || {};
  const usd = u.type === 'tokens' && u.input_tokens
    ? ((u.input_token_details && u.input_token_details.audio_tokens) || u.input_tokens) * 6 / 1e6 + (u.output_tokens || 0) * 10 / 1e6
    : (secs / 60) * (+(env.CALLS_TRANSCRIBE_USD_MIN || 0.006));
  await addSpend(env, usd);
  return json({ segments: segs, seconds: secs, model, cost: +usd.toFixed(4) });
}

async function handleTasks(request, env, kv, c, me) {
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const ids = Array.isArray(b.actionIds) ? b.actionIds.map(x => str(x, 40)) : [];
  const people = await team(env);
  const memberFor = name => people.find(p => low(p.name) === low(name)) || people.find(p => first(p.name) && first(p.name) === first(name));
  const actions = ((c.notes && c.notes.actions) || []).filter(a => ids.includes(a.id) && !a.taskId);
  if (!actions.length) return json({ error: 'Nothing to add: those actions are already tasks.' }, 400);
  const made = [], skipped = [];
  for (const a of actions) {
    const who = (b.memberId && people.some(p => p.id === b.memberId)) ? { id: b.memberId } : memberFor(a.owner);
    if (!who) { skipped.push({ id: a.id, why: `No team member called “${a.owner || '?'}”. Pick who it's for first.` }); continue; }
    const date = isDate(a.due) ? a.due : ukToday();
    const req = new Request('https://portal.local/portal/api/roster', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'task.add', date, memberId: who.id, client: str((c.link && c.link.name) || c.title, 60), task: str(a.text, 60), hours: 0, status: 'To do', flag: a.due ? 'important' : '' }) });
    const before = new Set(((await (await rosterApi({ request: new Request('https://portal.local/portal/api/roster'), env })).json()).tasks || []).map(t => t.id));
    const res = await rosterApi({ request: req, env });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { skipped.push({ id: a.id, why: d.error || 'The planner said no.' }); continue; }
    const t = (d.tasks || []).find(x => !before.has(x.id));
    a.taskId = t ? t.id : 'added'; a.taskAt = date; a.taskFor = who.id;
    made.push(a.id);
  }
  if (made.length) { logAccess(c, me, `made ${made.length} task${made.length > 1 ? 's' : ''}`); await saveCall(kv, c); }
  return json({ made, skipped, call: c });
}

export async function onRequest({ request, env, params }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'no-kv', message: 'KV namespace PORTAL_KV is not bound.' }, 501);
  const path = Array.isArray(params.path) ? params.path : (params.path ? [params.path] : []);
  const method = request.method;

  if (path[0] === 'auth' && method === 'POST') return handleAuth(request, env, kv);

  const access = await readAccess(kv);
  const me = await whoAmI(request, access);
  const people = await team(env);

  if (!path.length && method === 'GET' && !me) {
    // Locked: just enough to show the sign-in (or first-time setup) form.
    return json({ locked: true, setup: !Object.keys(access.members).length,
      people: people.map(p => ({ id: p.id, name: p.name, hasAccess: !!access.members[p.id] })) });
  }
  if (!me) return json({ error: 'locked', message: 'Sign in to Call Notes first.' }, 401);

  /* ---- list / create ---- */
  if (!path.length) {
    if (method === 'GET') {
      const idx = (await indexOf(kv)).filter(c => canSee(c, me));
      return json({ me, people: people.map(p => ({ ...p, hasAccess: !!access.members[p.id], admin: !!(access.members[p.id] || {}).admin })),
        calls: idx, ai: (await gptStatus(env)).configured, storage: audioStore(env).kind });
    }
    if (method === 'POST') {
      let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
      const team_ = cleanList(b.team, 20, 40).filter(id => people.some(p => p.id === id));
      if (!team_.includes(me.id)) team_.unshift(me.id);
      const c = {
        id: crypto.randomUUID(), title: str(b.title, 100) || 'Call', date: isDate(b.date) ? b.date : ukToday(), time: str(b.time, 5),
        link: cleanLink(b.link), team: team_, createdBy: me.id, created: new Date().toISOString(),
        consent: cleanConsent({ ...(b.consent || {}), recordedBy: me.id }),
        meetingId: str(b.meetingId, 60),
        audio: null, transcript: null, notes: null, email: null, log: []
      };
      logAccess(c, me, 'created');
      await saveCall(kv, c);
      await linkMeeting(kv, c.meetingId, c.id);
      return json({ call: c });
    }
    return json({ error: 'Not supported' }, 405);
  }

  /* ---- search ---- */
  if (path[0] === 'search' && method === 'GET') {
    const q = low(new URL(request.url).searchParams.get('q')).slice(0, 80);
    if (q.length < 2) return json({ results: [] });
    const idx = (await indexOf(kv)).filter(c => canSee(c, me)).slice(0, 300);
    const calls = await Promise.all(idx.map(x => readCall(kv, x.id)));
    const results = [];
    for (const c of calls) {
      if (!c) continue;
      const names = (c.transcript && c.transcript.speakers) || {};
      const hits = [];
      for (const s of (c.transcript && c.transcript.segments) || []) {
        const i = low(s.t).indexOf(q);
        if (i > -1) hits.push({ s: s.s, sp: names[s.sp] || s.sp, text: (i > 60 ? '…' : '') + s.t.slice(Math.max(0, i - 60), i + q.length + 80) + (i + q.length + 80 < s.t.length ? '…' : '') });
        if (hits.length >= 4) break;
      }
      const n = c.notes || {};
      const inNotes = [c.title, c.link && c.link.name, n.summary, ...(n.key_points || []), ...(n.decisions || []), ...((n.actions || []).map(a => a.text))].some(x => low(x).includes(q));
      if (hits.length || inNotes) results.push({ ...summaryOf(c), hits });
    }
    return json({ results });
  }

  /* ---- one call ---- */
  const id = str(path[0], 60);
  const c = await readCall(kv, id);
  if (!c || !canSee(c, me)) return json({ error: 'No call with that id, or it isn’t shared with you.' }, 404);
  const sub = path[1] || '';

  if (!sub) {
    if (method === 'GET') { logAccess(c, me, 'opened'); await kv.put('call:' + c.id, JSON.stringify(c)); return json({ call: c }); }
    if (method === 'DELETE') {
      if (!canManage(c, me)) return json({ error: 'Only the person who added the call, or an admin, can delete it.' }, 403);
      await deleteAudio(env, c);
      await linkMeeting(kv, c.meetingId, '');
      await kv.delete('call:' + c.id);
      await kv.put('calls:index', JSON.stringify((await indexOf(kv)).filter(x => x.id !== c.id)));
      return json({ ok: true });
    }
    if (method === 'PUT') {
      let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
      const changed = [];
      if (b.title !== undefined) c.title = str(b.title, 100) || c.title;
      if (b.date !== undefined && isDate(b.date)) c.date = b.date;
      if (b.link !== undefined) c.link = cleanLink(b.link);
      if (b.team !== undefined) {
        if (!canManage(c, me)) return json({ error: 'Only the person who added the call, or an admin, can change who sees it.' }, 403);
        const t = cleanList(b.team, 20, 40).filter(x => people.some(p => p.id === x));
        if (!t.includes(c.createdBy)) t.unshift(c.createdBy);
        c.team = t; changed.push('changed who can see it');
      }
      if (b.consent !== undefined) {
        const prev = c.consent.status;
        c.consent = cleanConsent(b.consent, c.consent);
        changed.push(`consent: ${c.consent.status}`);
        if (c.consent.status === 'declined' && prev !== 'declined') { await deleteAudio(env, c); changed.push('recording deleted'); }
      }
      if (b.speakers !== undefined && c.transcript) {
        const sp = {}; for (const [k, v] of Object.entries(b.speakers || {}).slice(0, 12)) if (str(v, 40)) sp[str(k, 40)] = str(v, 40);
        c.transcript.speakers = sp;
      }
      if (b.transcript !== undefined) {
        if (c.consent.status !== 'agreed') return json({ error: 'Record consent before saving a transcript.' }, 400);
        const t = b.transcript || {};
        c.transcript = { segments: cleanSegments(t.segments), speakers: (c.transcript && c.transcript.speakers) || {}, model: str(t.model, 60),
          seconds: Math.max(0, +t.seconds || 0), pieces: Math.max(1, +t.pieces || 1), at: new Date().toISOString(), by: me.id };
        changed.push('transcribed');
      }
      if (b.notes !== undefined) {
        const n = b.notes || {};
        if (!c.notes) { c.notes = { summary: '', key_points: [], decisions: [], actions: [], deadlines: [], at: '', model: '', by: me.id }; changed.push('started notes by hand'); }
        if (n.summary !== undefined) c.notes.summary = str(n.summary, 3000);
        if (n.key_points !== undefined) c.notes.key_points = cleanList(n.key_points, 30, 400);
        if (n.decisions !== undefined) c.notes.decisions = cleanList(n.decisions, 30, 400);
        if (n.actions !== undefined) c.notes.actions = cleanActions(n.actions, c.notes.actions || []);
        if (n.deadlines !== undefined) c.notes.deadlines = (Array.isArray(n.deadlines) ? n.deadlines : []).slice(0, 20).map(x => ({ what: str(x.what, 200), date: isDate(x.date) ? x.date : '' })).filter(x => x.what);
      }
      if (b.email !== undefined) c.email = { subject: str(b.email && b.email.subject, 200), body: str(b.email && b.email.body, 6000), at: new Date().toISOString() };
      if (changed.length) logAccess(c, me, changed.join(', '));
      await saveCall(kv, c);
      return json({ call: c });
    }
    return json({ error: 'Not supported' }, 405);
  }

  if (sub === 'audio') {
    const s = audioStore(env);
    if (method === 'GET') {
      if (!c.audio || !c.audio.complete) return json({ error: 'No recording yet.' }, 404);
      logAccess(c, me, 'played the recording'); await kv.put('call:' + c.id, JSON.stringify(c));
      const parts = c.audio.parts;
      const stream = new ReadableStream({
        async pull(ctrl) {
          if (this.n === undefined) this.n = 0;
          if (this.n >= parts) return ctrl.close();
          const buf = await s.get(partKey(c.id, this.n++));
          if (!buf) return ctrl.error(new Error('missing piece'));
          ctrl.enqueue(new Uint8Array(buf));
        }
      });
      return new Response(stream, { headers: { 'Content-Type': c.audio.type || 'application/octet-stream', 'Content-Length': String(c.audio.size), 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
    }
    if (method === 'PUT') {
      if (c.consent.status !== 'agreed') return json({ error: 'Record that everyone agreed to the recording before uploading it.' }, 400);
      const u = new URL(request.url).searchParams;
      const part = Math.floor(+u.get('part')), of = Math.floor(+u.get('of'));
      if (!(of >= 1 && of <= PARTS_MAX && part >= 0 && part < of)) return json({ error: `Recordings can be up to ${PARTS_MAX * 20} MB.` }, 413);
      const buf = await request.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > PART_MAX) return json({ error: 'Each piece must be 20 MB or less.' }, 413);
      if (part === 0) { await deleteAudio(env, c); c.audio = { name: str(u.get('name'), 160), type: str(u.get('type'), 80), size: +u.get('size') || 0, parts: of, store: s.kind, complete: false, at: new Date().toISOString(), by: me.id }; }
      else if (!c.audio || c.audio.parts !== of) return json({ error: 'Start the upload again from the first piece.' }, 409);
      await s.put(partKey(c.id, part), buf);
      if (part === of - 1) { c.audio.complete = true; logAccess(c, me, 'uploaded the recording'); }
      await saveCall(kv, c);
      return json({ ok: true, complete: c.audio.complete });
    }
    if (method === 'DELETE') {
      await deleteAudio(env, c); logAccess(c, me, 'deleted the recording'); await saveCall(kv, c);
      return json({ call: c });
    }
    return json({ error: 'Not supported' }, 405);
  }

  if (sub === 'transcribe' && method === 'POST') {
    if (c.consent.status !== 'agreed') return json({ error: 'Record consent before transcribing.' }, 400);
    return handleTranscribe(request, env, c);
  }

  if (sub === 'analyse' && method === 'POST') {
    const b = await budgetLeft(env); if (!b.ok) return b.res;
    if (!c.transcript || !(c.transcript.segments || []).length) return json({ error: 'Transcribe the call first.' }, 400);
    const input = `${callContext(c, people)}

From the transcript below, write call notes for the Aera team:
- summary: three to five plain sentences on what the call was about and where it landed.
- key_points: the main things discussed, one line each.
- decisions: what was actually agreed. Leave it empty if nothing was agreed.
- actions: every task someone took on. text says what to do. owner is the person's name as it appears in the Aera team list when it's an Aera person, otherwise their name or "Client". due is YYYY-MM-DD only if a date was said or is clear from the call (work it out from the call date), otherwise "". kind is "follow-up" for chasing, sending or checking back with someone, otherwise "action".
- deadlines: dates that matter (shoot days, delivery, decisions), date as YYYY-MM-DD or "".
- email: ${emailBrief(c)}
Use only what is in the transcript. Speaker names may be generic labels like "A"; work out who is who from context where you can.

Transcript:
"""
${transcriptText(c)}"""`;
    const r = await askModel(env, b.st, input, NOTES_SCHEMA, 5000);
    if (r.error) return json({ error: r.error }, 502);
    const d = r.data;
    const keep = ((c.notes && c.notes.actions) || []).filter(a => a.taskId || a.done);   // re-running keeps anything already acted on
    const fresh = cleanActions(d.actions.map(a => ({ ...a, id: crypto.randomUUID() })))
      .filter(a => !keep.some(k => low(k.text) === low(a.text)));
    c.notes = {
      summary: str(d.summary, 3000), key_points: cleanList(d.key_points, 30, 400), decisions: cleanList(d.decisions, 30, 400),
      actions: [...keep, ...fresh],
      deadlines: (d.deadlines || []).slice(0, 20).map(x => ({ what: str(x.what, 200), date: isDate(x.date) ? x.date : '' })).filter(x => x.what),
      at: new Date().toISOString(), model: r.model, by: me.id
    };
    c.email = { subject: str(d.email.subject, 200), body: str(d.email.body, 6000), at: new Date().toISOString() };
    logAccess(c, me, 'made the notes');
    await saveCall(kv, c);
    return json({ call: c });
  }

  if (sub === 'email' && method === 'POST') {
    const b = await budgetLeft(env); if (!b.ok) return b.res;
    let body = {}; try { body = await request.json(); } catch {}
    if (!c.notes) return json({ error: 'Make the notes first.' }, 400);
    const n = c.notes;
    const input = `${callContext(c, people)}

${emailBrief(c, str(body.extra, 600))}

Summary: ${n.summary}
Decisions: ${(n.decisions || []).join('; ') || 'none'}
Actions: ${(n.actions || []).map(a => `${a.owner || '?'}: ${a.text}${a.due ? ' by ' + a.due : ''}`).join('; ') || 'none'}
Dates: ${(n.deadlines || []).map(x => `${x.what} ${x.date}`).join('; ') || 'none'}`;
    const r = await askModel(env, b.st, input, { name: 'follow_up_email', schema: EMAIL_SCHEMA }, 1500);
    if (r.error) return json({ error: r.error }, 502);
    c.email = { subject: str(r.data.subject, 200), body: str(r.data.body, 6000), at: new Date().toISOString() };
    await saveCall(kv, c);
    return json({ call: c });
  }

  if (sub === 'tasks' && method === 'POST') return handleTasks(request, env, kv, c, me);

  return json({ error: 'Not found' }, 404);
}
