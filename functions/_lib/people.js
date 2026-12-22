/* ==========================================================================
   AERA — WHO IS SIGNED IN
   One sign-in per person, shared by the whole portal (Calls included).

   KV 'calls:access' = {            (the name is from when only Calls had passcodes)
     secret,                        random, signs everyone's sessions
     ownOnly,                       true = the team password no longer opens the portal
     members: { id: { salt, hash, ver, admin, added, confirmed } }
   }
   KV 'join:<sha256 of the link>' = { id, owner }, one use, expires by itself.

   The owner (Jack, or PORTAL_OWNER) is the only person who can open Private.
   Knowing a passcode isn't enough for that: the passcode has to have been set
   from a link emailed to the studio, which is what `confirmed` records. It holds
   the `ver` it was set at, so a passcode changed any other way loses it.

   Sessions are signed with `secret`, never with PORTAL_PASSWORD. The whole team
   and Compass know that password, so anyone could sign a cookie with it.
   ========================================================================== */
import { onRequest as rosterApi } from '../portal/api/roster.js';

export const COOKIE = 'aera_me';
const DAYS = 180, RENEW_BELOW = 150;
export const PASS_MIN = 8;

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = h => new Uint8Array((h.match(/../g) || []).map(b => parseInt(b, 16)));
export const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const low = s => String(s || '').trim().toLowerCase();

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
async function hashPass(pass, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: 100000 }, k, 256));
}
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('='); if (k === name) return v.join('=');
  }
  return null;
}

export const ownerId = env => env.PORTAL_OWNER || 'jack';

export async function readAccess(kv) {
  let a = null; try { a = JSON.parse(await kv.get('calls:access')); } catch {}
  if (a && a.secret) { a.members = a.members || {}; return a; }
  return { secret: randHex(32), members: {} };
}
export const saveAccess = (kv, a) => { delete a.fails; return kv.put('calls:access', JSON.stringify(a)); };

/* The team comes from the Week planner, so there's one list of people. */
export async function team(env) {
  try {
    const d = await (await rosterApi({ request: new Request('https://portal.local/portal/api/roster'), env })).json();
    return (d.members || []).map(m => ({ id: m.id, name: m.name, role: m.role || '' }));
  } catch { return []; }
}

/* ---------------- sessions ---------------- */
export async function sessionCookie(access, id) {
  const exp = Date.now() + DAYS * 864e5, ver = access.members[id].ver;
  const mac = await hmac(access.secret, `portal|${id}|${exp}|${ver}`);
  return `${COOKIE}=${encodeURIComponent(id)}.${exp}.${ver}.${mac}; Path=/portal; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`;
}
export const clearCookie = `${COOKIE}=; Path=/portal; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

/* -> { id, admin, owner, renew } or null. `owner` is what opens Private. */
export async function whoAmI(request, env, access) {
  const [rawId, exp, ver, mac] = (readCookie(request, COOKIE) || '').split('.');
  if (!mac || !/^\d+$/.test(exp) || +exp < Date.now()) return null;
  let id; try { id = decodeURIComponent(rawId); } catch { return null; }
  const m = Object.hasOwn(access.members, id) ? access.members[id] : null;
  if (!m || String(m.ver) !== ver) return null;
  if (!safeEqual(mac, await hmac(access.secret, `portal|${id}|${exp}|${ver}`))) return null;
  const owner = id === ownerId(env) && m.confirmed === m.ver;
  return { id, admin: !!m.admin || owner, owner, renew: +exp - Date.now() < RENEW_BELOW * 864e5 };
}

/* ---------------- signing in ---------------- */
const HERE_MAX = 8, ALL_MAX = 60;   // wrong tries: per person from one address in 15 minutes, and per person in an hour
export async function signIn(request, env, name, pass) {
  const kv = env.PORTAL_KV, access = await readAccess(kv), want = low(name).replace(/\s+/g, ' ');
  const can = (await team(env)).filter(p => access.members[p.id]);
  const full = can.filter(p => low(p.name) === want), first = can.filter(p => low(p.name).split(' ')[0] === want);
  const id = full.length === 1 ? full[0].id : first.length === 1 ? first[0].id : '';
  const wrong = { error: 'That name and passcode don’t match.' }, slow = () => new Promise(r => setTimeout(r, 1000));
  if (!id || !pass) { await slow(); return wrong; }
  const here = `signin:${id}:${request.headers.get('CF-Connecting-IP') || '?'}`, all = `signin:${id}`;
  const [h, a] = (await Promise.all([kv.get(here), kv.get(all)])).map(n => +n || 0);
  if (h >= HERE_MAX || a >= ALL_MAX) return { error: 'Too many wrong tries. Wait 15 minutes, or ask for a new link.', status: 429 };
  const m = access.members[id];
  if (!safeEqual(await hashPass(String(pass).slice(0, 200), m.salt), m.hash)) {
    await Promise.all([kv.put(here, String(h + 1), { expirationTtl: 900 }), kv.put(all, String(a + 1), { expirationTtl: 3600 }), slow()]);
    return wrong;
  }
  return { id, cookie: await sessionCookie(access, id) };
}

/* ---------------- one-time links ---------------- */
export async function makeLink(env, origin, id, { owner = false, minutes }) {
  const token = randHex(24);
  await env.PORTAL_KV.put('join:' + await sha(token), JSON.stringify({ id, owner }), { expirationTtl: minutes * 60 });
  return `${origin}/portal/join#${token}`;   // after the #, so it never reaches a log
}
async function setPass(access, id, pass, confirmed) {
  const old = access.members[id] || { ver: 0, admin: false, added: new Date().toISOString() };
  const salt = randHex(16), ver = Math.max(old.ver || 0, Math.floor(Date.now() / 1000));   // never reuses a number, even if they're removed and invited again
  access.members[id] = { ...old, salt, hash: await hashPass(pass, salt), ver: ver === old.ver ? ver + 1 : ver };
  if (confirmed) access.members[id].confirmed = access.members[id].ver; else delete access.members[id].confirmed;
}
export async function useLink(env, token, pass) {
  const kv = env.PORTAL_KV;
  token = String(token || '').trim(); pass = String(pass || '').slice(0, 200);
  if (pass.length < PASS_MIN) return { error: `Use at least ${PASS_MIN} characters.` };
  const gone = { error: 'This link has been used or has run out. Ask for a new one.' };
  const code = env.PORTAL_SETUP_CODE || '';
  let key = '', link = null;
  if (code.length >= 16 && safeEqual(token, code)) link = { id: ownerId(env), owner: true };
  else if (/^[a-f0-9]{48}$/.test(token)) { key = 'join:' + await sha(token); try { link = JSON.parse(await kv.get(key)); } catch {} }
  if (!link || !(await team(env)).some(p => p.id === link.id)) return gone;
  if (link.id === ownerId(env) && !link.owner) return gone;
  const access = await readAccess(kv);
  await setPass(access, link.id, pass, link.owner);
  if (key) await kv.delete(key);
  await saveAccess(kv, access);
  return { id: link.id, cookie: await sessionCookie(access, link.id) };
}
export async function changePass(env, me, now, next) {
  const access = await readAccess(env.PORTAL_KV), m = access.members[me.id];
  if (!safeEqual(await hashPass(String(now || '').slice(0, 200), m.salt), m.hash)) { await new Promise(r => setTimeout(r, 1000)); return { error: 'That isn’t your current passcode.' }; }
  if (String(next || '').length < PASS_MIN) return { error: `Use at least ${PASS_MIN} characters.` };
  await setPass(access, me.id, String(next).slice(0, 200), me.owner);
  await saveAccess(env.PORTAL_KV, access);
  return { cookie: await sessionCookie(access, me.id) };
}

/* The owner's own link only ever goes to the studio inbox. At most 3 an hour. */
export async function emailOwnerLink(env, origin) {
  const kv = env.PORTAL_KV, n = +(await kv.get('signin:mail')) || 0;
  if (n >= 3) return 'limit';
  const mailer = env.MAILER && env.MAILER.fetch;
  if (!mailer && !env.RESEND_API_KEY) return 'none';
  await kv.put('signin:mail', String(n + 1), { expirationTtl: 3600 });
  const link = await makeLink(env, origin, ownerId(env), { owner: true, minutes: 30 });
  const subject = 'Your Aera portal sign-in link';
  const text = `Open this to choose your portal passcode. It works once, for 30 minutes.\n\n${link}\n\nIf you didn’t ask for this, ignore it and don’t pass it on. Your current passcode still works.`;
  const post = (f, url, headers, body) => f(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  try {
    const r = mailer ? await post(env.MAILER.fetch.bind(env.MAILER), 'https://mailer/send', {}, { subject, text })
      : await post(fetch, 'https://api.resend.com/emails', { Authorization: 'Bearer ' + env.RESEND_API_KEY },
        { from: 'Aera Portal <portal@aerastudios.org>', to: [env.NOTIFY_TO || 'bookings@aerastudios.org'], subject, text });
    return r.ok ? 'sent' : 'failed';
  } catch { return 'failed'; }
}
