/* =======================================================================
   AERA — PORTAL ACCESS GATE
   A Cloudflare Pages Function that runs on Cloudflare's edge BEFORE any file
   under /portal/ is served. Nothing behind it is ever sent to a browser that
   hasn't authenticated, so unlike a client-side password check there is no
   "view source and read the answer" hole — the HTML simply never leaves the
   server.

   The password lives in the PORTAL_PASSWORD environment variable set in the
   Cloudflare dashboard, NOT in this repository. The repo is public; anything
   committed here is world-readable forever, including in git history.

   Sessions: on a correct password we set a cookie holding an expiry timestamp
   plus an HMAC of that timestamp, keyed on the password itself. The browser
   can read the cookie but cannot forge one, because it never learns the key.
   Keying on the password also means changing PORTAL_PASSWORD instantly signs
   everyone out — which is exactly what you want the moment someone leaves.

   That's the shared team password. On top of it each person can have their own
   sign-in (functions/_lib/people.js), remembered on their device for 180 days.
   Whoever it is goes to the API routes as context.data.me; with the team
   password there is no `me`. /portal/api/private needs me.owner. Compass signs
   its own 5-minute team cookie, so that keeps working when Jack turns the team
   password off for people (access.ownOnly).
   ========================================================================== */

import { readAccess, whoAmI, sessionCookie, clearCookie, signIn, useLink, emailOwnerLink, team, ownerId, PASS_MIN } from '../_lib/people.js';

const COOKIE_NAME  = 'aera_portal';
const SESSION_DAYS = 14;

/* ---------- crypto helpers ---------- */

async function sign(key, message) {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* Compare in constant time. A plain === bails out at the first wrong byte, and
   the time it took to bail leaks how much of the guess was right — enough,
   over many attempts, to recover a password byte by byte. */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function makeCookie(password) {
  const expires = Date.now() + SESSION_DAYS * 864e5;
  return `${expires}.${await sign(password, String(expires))}`;
}

async function cookieValid(value, password, ownOnly) {
  if (!value) return false;
  const dot = value.lastIndexOf('.');
  if (dot < 1) return false;
  const expires = value.slice(0, dot);
  const mac     = value.slice(dot + 1);
  if (!/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  if (ownOnly && Number(expires) > Date.now() + 10 * 6e4) return false;   // only Compass's short ones
  return safeEqual(mac, await sign(password, expires));
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

/* ---------- login page ---------- */
/* Served inline rather than as a file in /portal/ so that it is reachable
   without authentication while everything genuinely private stays gated. */

const FORMS = {
  me: `<h1>Studio portal</h1>
    <form method="POST" action="/portal/signin"><input type="hidden" name="how" value="me">
      <label for="who">Your name</label><input id="who" name="name" autocomplete="username" autocapitalize="words" autofocus required>
      <label for="pc">Passcode</label><input type="password" id="pc" name="passcode" autocomplete="current-password" required>
      <button type="submit">Sign in</button></form>{err}
    <p>You stay signed in on this device.</p>{links}`,
  team: `<h1>Studio portal</h1>
    <form method="POST" action="/portal/signin"><input type="hidden" name="how" value="team">
      <label for="pw">Team password</label><input type="password" id="pw" name="password" autocomplete="off" autofocus required>
      <button type="submit">Sign in</button></form>{err}{links}`,
  help: `<h1>New passcode</h1>
    <p>Ask Jack for a sign-in link. It lets you choose a passcode, whether you’re new or you’ve forgotten yours.</p>
    <p>If you’re Jack, your link goes to your email.</p>
    <form method="POST" action="/portal/signin"><input type="hidden" name="how" value="email"><button type="submit">Email Jack’s link</button></form>{err}{links}`,
  join: `<h1>Choose a passcode</h1>
    <p>You’ll use it with your name to sign in, and this device will remember you.</p>
    <form method="POST" action="/portal/join" id="join"><input type="hidden" name="token" id="token">
      <label for="p1">Passcode, at least ${PASS_MIN} characters</label><input type="password" id="p1" name="passcode" minlength="${PASS_MIN}" autocomplete="new-password" autofocus required>
      <label for="p2">Same again</label><input type="password" id="p2" minlength="${PASS_MIN}" autocomplete="new-password" required>
      <button type="submit">Save and open the portal</button></form>{err}{links}
    <script>(function(){var t=document.getElementById('token'),e=document.querySelector('.err'),b=document.getElementById('p2');
      try{t.value=location.hash.slice(1)||sessionStorage.getItem('aera-join')||'';sessionStorage.setItem('aera-join',t.value)}catch(x){t.value=location.hash.slice(1)}
      history.replaceState(null,'','/portal/join');
      if(!t.value&&!e.textContent)e.textContent='Open the whole link you were sent.';
      document.getElementById('join').onsubmit=function(v){if(document.getElementById('p1').value!==b.value){v.preventDefault();e.textContent='Those two don\u2019t match.'}}})()</script>`
};
const LINKS = { me: ['signin', 'Sign in as yourself'], team: ['signin?with=team', 'Use the team password'], help: ['signin?with=help', 'New here, or forgotten your passcode?'] };
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', ...headers } });

function loginPage(error, form = 'team', links = []) {
  const inner = FORMS[form].replace('{err}', () => `<div class="err" role="alert">${error || ''}</div>`)
    .replace('{links}', () => `<div class="links">${links.filter(l => l !== form).map(l => `<a href="/portal/${LINKS[l][0]}">${LINKS[l][1]}</a>`).join('')}<a href="/">Back to aerastudios.org</a></div>`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex, nofollow">
<title>Aera</title>
<!-- Portal app icon: its own manifest and touch icon, kept outside /portal/ so
     the password gate never answers an icon request with the login page. -->
<link rel="icon" type="image/svg+xml" href="/assets/img/icons/portal-icon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/img/icons/portal-icon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/assets/img/icons/portal-icon-180.png">
<link rel="manifest" href="/portal.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Portal">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="theme-color" content="#060607">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:#060607;color:#EADFCD;font-family:Inter,-apple-system,sans-serif;font-size:15px;line-height:1.5;
    min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
  .box{width:100%;max-width:300px}
  svg{display:block;width:44px;height:44px;margin:0 0 22px -7px}
  h1{font:400 50px/1 "Cormorant Garamond",Georgia,serif;letter-spacing:-.015em;margin-bottom:20px}
  label{display:block;color:#cbc0ad;font-size:14px;margin:14px 0 6px}
  p{color:#cbc0ad;margin-bottom:12px}
  form+p,.err+p{margin-top:14px}
  input{width:100%;background:#1f1a15;border:1px solid #3a332b;border-radius:12px;color:inherit;padding:10px 12px;font:inherit;font-size:16px;outline:none}
  input:focus{border-color:#cdb083}
  button{width:100%;margin-top:18px;background:#EADFCD;color:#12100d;border:0;border-radius:12px;padding:11px;font:inherit;font-weight:500;cursor:pointer}
  button:hover{opacity:.88}
  button:focus-visible,a:focus-visible{outline:2px solid #cdb083;outline-offset:2px}
  .err{color:#e8917c;font-size:14px;margin:12px 0 4px}
  .err:empty{display:none}
  .links{margin-top:10px;display:flex;flex-direction:column;align-items:flex-start}
  .links a{padding:5px 0;font-size:14px;color:#a0968a;text-underline-offset:3px}
  .links a:hover{color:#EADFCD}
</style>
</head>
<body>
  <div class="box">
    <svg viewBox="0 0 200 200" fill="none" aria-label="Aera">
      <path d="M100,52 L138,100 L100,148 L62,100 Z" stroke="#C2A878" stroke-width="1.5" opacity="0.5"/>
      <path d="M100,60 L70,100 L130,100 Z M100,140 L70,100 M130,100 L100,140 M82,85 L118,85 M82,115 L118,115"
            stroke="#C2A878" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    ${inner}
  </div>
<script src="/assets/js/backdrop.js?v=20261222m"></script>
</body>
</html>`;
}

/* ---------- the gate ---------- */

// Presentation-only transformation, applied exclusively to authenticated HTML.
function introPage(path) {
  const p = path.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  return p === '/portal' || p === '/portal/assistant' || p === '/portal/prepro';
}
function withPortalIntro(response, me) {
  const who = `<script>window.AERA_ME=${JSON.stringify(me).replace(/</g, '\\u003c')}</script>`;   // so the menu is right from the first paint
  const transformed = new HTMLRewriter()
    .on('head', { element(el) { el.prepend(who + '<link rel="stylesheet" href="/client/aera-intro-v2.css"><script src="/client/aera-intro-v2.js"></script>', {html:true}); } })
    .on('body', { element(el) { el.prepend('<div id="aera-opening" role="status" aria-label="Opening Aera Studio Portal"><div class="aera-opening-lockup"><svg viewBox="61 51 78 98" class="aera-opening-mark" fill="none" aria-hidden="true"><path d="M100,60 L70,100 L130,100 Z M100,140 L70,100 M130,100 L100,140 M82,85 L118,85 M82,115 L118,115" stroke="#C2A878" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="aera-opening-name">AERA</div><p class="aera-opening-label">STUDIO PORTAL</p></div></div>', {html:true}); } })
    .on('#aera-start', { element(el) { el.remove(); } })
    .transform(response);
  transformed.headers.set('Cache-Control', 'private, no-store');
  return transformed;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const password = env.PORTAL_PASSWORD;
  const url = new URL(request.url);
  const isApi = url.pathname.startsWith('/portal/api/');

  // Fail closed. If the environment variable is missing the portal locks
  // rather than falling open to the public — a misconfiguration should never
  // be the thing that publishes your internal pages.
  if (!password) {
    return new Response(
      isApi
        ? JSON.stringify({ error: 'PORTAL_PASSWORD is not set' })
        : loginPage('Portal not configured yet — set PORTAL_PASSWORD in Cloudflare.'),
      {
        status: isApi ? 500 : 503,
        headers: {
          'Content-Type': isApi ? 'application/json' : 'text/html; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow'
        }
      }
    );
  }

  const kv = env.PORTAL_KV;
  const access = kv ? await readAccess(kv) : { members: {} };
  const anyone = Object.keys(access.members).length > 0;   // until someone has a sign-in, it's just the team password
  const ways = [...(anyone ? ['me'] : []), ...(access.ownOnly ? [] : ['team']), ...(kv ? ['help'] : [])];
  const page = (error, form, status) => html(loginPage(error, form, ways), status);
  const go = (to, ...cookies) => { const r = new Response(null, { status: 303, headers: { Location: to, 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } }); cookies.forEach(c => r.headers.append('Set-Cookie', c)); return r; };
  const teamCookie = (value, age) => `${COOKIE_NAME}=${value}; Path=/portal; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
  const path = url.pathname.replace(/\/+$/, '');

  // Signing in, out, and one-time links. These work whether or not you're signed in.
  if (path === '/portal/signout' && request.method === 'POST') return go('/portal/signin', clearCookie, teamCookie('', 0));
  if (path === '/portal/join' && kv) {
    if (request.method !== 'POST') return page('', 'join', 200);
    const f = await request.formData(), r = await useLink(env, f.get('token'), f.get('passcode'));
    return r.error ? page(r.error, 'join', 400) : go('/portal/', r.cookie, teamCookie('', 0));
  }
  if (path === '/portal/signin' && request.method !== 'POST') {
    const w = url.searchParams.get('with');
    return page('', ways.includes(w) ? w : ways[0], 200);
  }
  if (request.method === 'POST' && !isApi) {
    const form = await request.formData(), how = String(form.get('how') || 'team');
    if (how === 'me' && kv) {
      const r = await signIn(request, env, form.get('name'), form.get('passcode'));
      return r.error ? page(r.error, 'me', r.status || 401) : go('/portal/', r.cookie, teamCookie('', 0));
    }
    if (how === 'email' && kv) {
      const sent = await emailOwnerLink(env, url.origin);
      return page({ sent: 'Sent. Open it within 30 minutes. If it isn’t there, look in junk.', limit: 'Three links have gone out this hour. Use the newest, or wait an hour.' }[sent]
        || 'The email didn’t send. Add a PORTAL_SETUP_CODE in Cloudflare instead (the notes are in AGENTS.md).', 'help', 200);
    }
    if (!access.ownOnly && safeEqual(String(form.get('password') || ''), password))
      return go(path === '/portal/signin' ? '/portal/' : url.pathname, teamCookie(await makeCookie(password), SESSION_DAYS * 86400));
    // Slow every wrong guess down. At ~1s a try, brute-forcing even a weak
    // password over the network stops being practical.
    await new Promise(r => setTimeout(r, 1000));
    return access.ownOnly ? page('The team password is switched off. Sign in as yourself.', 'me', 401) : page('Incorrect password.', 'team', 401);
  }

  // Already signed in → hand the request on to the real page (or API route).
  const me = kv ? await whoAmI(request, env, access) : null;
  if (me || await cookieValid(readCookie(request, COOKIE_NAME), password, access.ownOnly)) {
    context.data.me = me;
    const response = await next();
    // Belt and braces: even authenticated pages should never be indexed.
    const out = new Response(response.body, response);
    out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (me && me.renew && !out.headers.has('Set-Cookie')) out.headers.append('Set-Cookie', await sessionCookie(access, me.id));
    if (request.method === 'GET' && out.status === 200 && introPage(url.pathname) &&
        (out.headers.get('Content-Type') || '').includes('text/html')) {
      const p = me && (await team(env)).find(x => x.id === me.id);
      return withPortalIntro(out, me && { id: me.id, name: p ? p.name : me.id, owner: me.owner, unconfirmed: me.id === ownerId(env) && !me.owner });
    }
    return out;
  }

  // Unauthenticated: API callers get JSON they can act on, humans get the form.
  if (isApi) {
    return new Response(JSON.stringify({ error: 'Not signed in' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow' }
    });
  }

  return page('', ways[0], 401);
}
