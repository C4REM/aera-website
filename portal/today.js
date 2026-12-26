/* Today: Jack's private daily page. The first thing on their own page, with
   Progress and You (the rest of the page, unchanged) beside it.

   This only draws and sends. What's worth doing is decided on the server
   (functions/_lib/today-engine.js), and functions/portal/api/today.js answers
   nobody but the owner, so nothing here is a lock.

   Every change is an op with its own id, sent one at a time. If the connection
   drops they wait and go later, and the same op twice only counts once. The page
   changes straight away and the server's answer settles it. */
(() => {
  'use strict';
  const ME = AeraShell.me, root = document.getElementById('me'), day = document.getElementById('dy');
  if (!ME || !ME.owner || !root || !day) return;
  const API = '/portal/api/today', $ = id => document.getElementById(id), prog = $('dy-prog'), first = String(ME.name).trim().split(/\s+/)[0];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const calmQ = matchMedia('(prefers-reduced-motion:reduce)'), calm = () => calmQ.matches, phone = () => innerWidth <= 900;
  const EASE = 'cubic-bezier(.2,.8,.2,1)', tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36), wait = ms => new Promise(r => setTimeout(r, ms));
  const dur = m => { m = Math.max(0, Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r} min`; };
  const D = d => new Date(d + 'T12:00:00'), long = d => D(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), brief = d => D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const add = (d, n) => { const x = D(d); x.setDate(x.getDate() + n); return iso(x); };
  const soon = d => { const n = Math.round((D(d) - D(V.today)) / 864e5); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? D(d).toLocaleDateString('en-GB', { weekday: 'long' }) : brief(d); };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1), web = u => /^https?:\/\//i.test(u || '') ? u : '', TICK = '<i aria-hidden="true"></i>', DOTS = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><g fill="currentColor"><circle cx="5.500" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18.500" cy="12" r="1.600"/></g></svg>';
  let V = null, P = null, open = '', at = -1, view = 'day', answer = null, week = '', fetched = 0, showed = false;

  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2800); };

  /* ---------------- talking to the server ---------------- */
  const store = { get: k => { try { return JSON.parse(sessionStorage.getItem('aera-today-' + k)); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem('aera-today-' + k, JSON.stringify(v)); } catch {} } };   // cleared by Sign out
  let queue = store.get('queue') || [], busy = false, rev = 0;
  async function call(body, q = '') {
    const r = await fetch(API + '?' + new URLSearchParams({ tz, ...(rev ? { rev } : {}), ...Object.fromEntries(new URLSearchParams(q)) }), { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body && JSON.stringify({ tz, rev, ...body }) });
    if (r.status === 401) { location.reload(); throw new Error('Signed out'); }
    const d = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(d.error === 'private' ? d.message : d.error || 'That didn’t save. Try again.'); e.status = r.status; throw e; }
    if (d.rev) rev = Math.max(rev, d.rev); return d;
  }
  const TOUCHES = new Set(['done', 'said', 'undo', 'record', 'week', 'target', 'count']);   // these can change the Week, meetings, leads or plan
  async function flush() {
    if (busy) return; busy = true; document.body.classList.add('dy-busy');
    let d = null, touched = false;
    try {
      while (queue.length) {
        const j = queue[0];
        try { d = await call({ ops: [j.op] }); if (TOUCHES.has(j.op.op)) touched = true; queue.shift(); store.set('queue', queue); if (waiting.has(j.op.id)) { waiting.get(j.op.id).ok(d); waiting.delete(j.op.id); } }
        catch (e) {
          if (!e.status || e.status === 409 && !/there any more|answered/.test(e.message) && (j.tries = (j.tries || 0) + 1) < 5) { if (!e.status) { toast('You’re offline. This will save when you’re back.'); setTimeout(flush, 15000); return; } await wait(900 * j.tries); continue; }
          queue.shift(); store.set('queue', queue); toast(e.message); if (waiting.has(j.op.id)) { waiting.get(j.op.id).no(e); waiting.delete(j.op.id); }
          d = await call().catch(() => null);
        }
      }
    } finally { busy = false; document.body.classList.remove('dy-busy'); }
    if (d) take(d); if (touched) { window.dispatchEvent(new Event('aera:records')); P = null; if (view === 'progress') progress(); }
  }
  const waiting = new Map();
  /* Sends a change. `now` changes the page straight away; the answer comes back as a promise. */
  const ended = { key: '', at: 0 };
  function send(op, now) {
    // The second half of a double click: it's already on its way.
    if (op.op === 'done') { if (ended.key === op.key && Date.now() - ended.at < 1200) return new Promise(() => {}); ended.key = op.key; ended.at = Date.now(); } else ended.key = '';
    op = { id: uid(), ...op }; const last = queue[queue.length - 1];
    // Typing sends one save, not one per letter.
    if (op.op === 'edit' && last && last.op.op === 'edit' && last.op.key === op.key && !busy) last.op.patch = { ...last.op.patch, ...op.patch }; else queue.push({ op });
    store.set('queue', queue); if (now) { now(); keepView(); draw(); }
    const p = new Promise((ok, no) => waiting.set(op.id, { ok, no })); p.catch(() => {}); flush(); return p;
  }
  const keepView = () => V && store.set('view', V);
  function take(d) { V = d; fetched = Date.now(); keepView(); draw(); if (d.say && !(d.undo && ['Done', 'Moved', 'Skipped', 'Swapped', 'Deleted', 'Noted', 'Set aside', 'Added'].includes(d.undo.what))) toast(d.say); if (d.undo) offerUndo(d.undo, d.say); if (d.answer) { answer = d.answer; drawAnswer(); } if (d.added) glow(d.added); }
  async function refresh() { if (busy || queue.length) return flush(); try { const d = await call(); if (!queue.length) { V = d; fetched = Date.now(); keepView(); draw(); } } catch (e) { if (!V) day.innerHTML = `<div class="dy-empty"><h2>Today didn’t load</h2><p>${esc(e.message)}</p><button type="button" class="btn" data-a="reload">Try again</button></div>`; else toast('Couldn’t refresh. This is from ' + new Date(fetched || Date.now()).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '.'); } }

  /* a way back from anything */
  let bar = null, lastUndo = null;
  function offerUndo(u, say) {
    if (bar) bar.remove(); lastUndo = u.id; bar = document.createElement('div'); bar.className = 'undo'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>${esc(say || u.what)}</span><button type="button">Undo</button>`; (document.querySelector('dialog.fc[open]') || document.body).append(bar);
    const me = bar; bar.querySelector('button').onclick = undo; clearTimeout(offerUndo.t); offerUndo.t = setTimeout(() => { me.remove(); if (bar === me) bar = null; }, 7000);
  }
  function undo() { if (!lastUndo) return; const of = lastUndo; lastUndo = null; if (bar) { bar.remove(); bar = null; } send({ op: 'undo', of }); }

  /* ---------------- movement ----------------
     Rows glide to where they're going (measure, change, measure, play), and what
     leaves is a copy that fades, so nothing jumps. All off with reduced motion. */
  const rows = () => new Map([...day.querySelectorAll('[data-k]')].filter(e => e.offsetParent).map(e => [e.dataset.k, e]));
  function glide(change) {
    if (calm() || document.hidden || !day.offsetParent) return change();
    const was = new Map([...rows()].map(([k, e]) => [k, { r: e.getBoundingClientRect(), c: e.cloneNode(true), t: e.querySelector('.t') && e.querySelector('.t').getBoundingClientRect(), big: e.classList.contains('dy-first') }])), box = $('dy-one'), h0 = box ? box.offsetHeight : 0;
    change();
    const now = rows(), opt = { duration: 460, easing: EASE }; let n = 0;
    for (const [k, e] of now) {
      const w = was.get(k), r = e.getBoundingClientRect(), big = e.classList.contains('dy-first');
      if (!w) { if (was.size) e.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { ...opt, delay: Math.min(n++, 4) * 35, fill: 'backwards' }); continue; }
      if (w.big !== big) {   // moving up to be the one thing, or back down: its name travels
        const t = e.querySelector('.t'), r2 = t && t.getBoundingClientRect(); e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
        if (t && w.t && r2.height) { const s = Math.min(1.6, Math.max(.45, parseFloat(big ? 18 : 40) / parseFloat(getComputedStyle(t).fontSize))); t.animate([{ transform: `translate(${w.t.left - r2.left}px,${w.t.top - r2.top}px) scale(${s})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 560, easing: EASE }); }
        continue;
      }
      const dy = w.r.top - r.top; if (Math.abs(dy) > 1) e.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], opt);
    }
    for (const [k, w] of was) if (!now.has(k) && w.r.bottom > 0 && w.r.top < innerHeight) {
      const g = w.c; g.removeAttribute('data-k'); g.inert = true; g.setAttribute('aria-hidden', 'true'); g.classList.add('dy-ghost'); Object.assign(g.style, { left: w.r.left + 'px', top: w.r.top + 'px', width: w.r.width + 'px', height: w.r.height + 'px' }); document.body.append(g);
      g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 240, easing: 'ease-out' }).onfinish = () => g.remove();
    }
    if (box && $('dy-one') && h0) { const b = $('dy-one'), h1 = b.offsetHeight; if (Math.abs(h1 - h0) > 2) b.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], opt); }
  }
  const glow = k => { const e = day.querySelector(`[data-k="${CSS.escape(k)}"]`); if (e && !calm()) e.animate([{ backgroundColor: 'rgba(205,176,131,.16)' }, { backgroundColor: 'rgba(205,176,131,0)' }], { duration: 1500, easing: 'ease-out' }); };

  /* ---------------- the day ---------------- */
  const find = k => V && [...V.list, ...V.more, ...V.blocked].find(c => c.key === k);
  const meta = c => [dur(c.mins), c.since ? 'started' : c.spent ? `${dur(c.spent)} in` : '', c.due && c.due < V.today ? `since ${brief(c.due)}` : c.due && c.due !== V.today ? `by ${soon(c.due)}` : ''].filter(Boolean).join(', ');
  const WHERE = { lead: 'Open the lead', job: 'Open the job', meeting: 'Open the meeting', event: 'Open the event', leads: 'Open Leads', task: 'Open the Week' };
  const go = r => !r ? '' : r.type === 'lead' ? '/portal/assistant/#lead=' + encodeURIComponent(r.id) : r.type === 'leads' ? '/portal/assistant/' : r.type === 'screen' ? '#' + r.id : r.type === 'task' ? '#week' : r.type === 'progress' ? '#me=progress' : r.id ? `#${r.type}=${encodeURIComponent(r.id)}` : '';
  const openText = r => r.type === 'screen' ? `Open ${r.name}` : r.type === 'progress' ? 'Open the review' : WHERE[r.type] || 'Open it';
  const tick = (c, big) => `<button type="button" class="dy-tick" data-a="tick" aria-label="Mark as done: ${esc(c.title)}">${TICK}${big ? '<span>Done</span>' : ''}</button>`;
  const why = c => `<div class="dy-why"><p>${esc(c.why)}</p><ul>${[...c.basis, ...c.moves].map(b => `<li>${esc(b)}</li>`).join('')}</ul></div>`;
  const steps = c => c.steps.length ? `<ul class="dy-steps">${c.steps.map((s, i) => `<li><button type="button" class="dy-step${s.d ? ' on' : ''}" data-a="step" data-i="${i}" aria-pressed="${s.d}">${TICK}<span>${esc(s.t)}</span></button></li>`).join('')}</ul>` : '';

  const one = c => `<article class="dy-first" data-k="${esc(c.key)}">
      <p class="dy-kick">${c.since ? 'You’re on this' : V.done.length ? 'Next' : 'Do this first'}</p>
      <h3 class="t">${esc(c.title)}</h3>
      <p class="dy-because">${esc(c.why)}</p>
      <div class="dy-go"><button type="button" class="btn" data-a="start">${c.since || c.spent ? 'Carry on' : 'Start'}</button>${tick(c, true)}<span class="dy-m">${esc(meta(c))}${c.use < c.mins ? `. Do the first ${dur(c.use)}` : ''}</span>
        <button type="button" class="dy-i" data-a="why" aria-expanded="${open === c.key}">Why this?</button><button type="button" class="dy-dots" data-a="menu" aria-label="More for ${esc(c.title)}" aria-haspopup="menu">${DOTS}</button></div>
      <div class="dy-ex${open === c.key ? ' on' : ''}"><div>${why({ ...c, why: 'This is what it’s based on.' })}</div></div></article>`;
  const row = (c, extra = '') => `<li class="dy-row${c.since ? ' live' : ''}" data-k="${esc(c.key)}" tabindex="-1">${extra ? '' : `<span class="dy-grip" aria-hidden="true"></span>`}${tick(c)}
      <button type="button" class="dy-t" data-a="open" aria-expanded="${open === c.key}"><b class="t">${esc(c.title)}</b><small>${esc(meta(c))}${c.by && c.by !== 'jack' ? `, from ${c.by === 'claude' ? 'Claude' : 'North'}` : ''}</small></button>${extra}
      <button type="button" class="dy-dots" data-a="menu" aria-label="More for ${esc(c.title)}" aria-haspopup="menu">${DOTS}</button>
      <div class="dy-ex${open === c.key ? ' on' : ''}"><div>${open === c.key ? why(c) + steps(c) + `<div class="dy-acts"><button type="button" class="btn sm" data-a="start">Start</button><button type="button" class="btn ghost sm" data-a="tofirst">Do this first</button>${go(c.ref) ? `<a class="linkbtn" href="${esc(go(c.ref))}">${esc(openText(c.ref))}</a>` : ''}</div>` : ''}</div></div></li>`;

  const TIMES = [[15, '15 minutes', 'The one thing that matters most'], [30, '30 minutes', 'A light day'], [90, '1 hour 30', 'A normal day'], [180, '3 hours', 'A proper working day'], [360, '6 hours', 'A full day, with breaks']];
  function headline() {
    const n = V.list.length, off = V.mode === 'off';
    return [long(V.today), n ? `${n} ${n === 1 ? 'thing' : 'things'}, ${dur(V.total)}${V.minutes && V.total > V.left * 1.15 + 5 ? ', a little over because of what’s due' : ''}` : ''].filter(Boolean).join('. ') + '.';
  }
  function emptyDay() {
    if (V.mode === 'off') return `<div class="dy-clear"><h3>Enjoy your day off.</h3><p>Nothing needs you. It’ll all be here when you’re back.</p></div>`;
    if (V.done.length) return `<div class="dy-clear"><h3>That’s today’s list done.</h3><p>${V.done.filter(d => d.mins).length ? `About ${dur(V.done.reduce((s, d) => s + d.mins, 0))} of work. ` : ''}You can stop here.</p><button type="button" class="btn ghost" data-a="more">What else would be useful?</button></div>`;
    return `<div class="dy-clear"><h3>${V.hasLeads ? 'Nothing needs you right now.' : 'Let’s get this started.'}</h3><p>${V.hasLeads ? 'Set some time, or ask for something useful.' : 'Add a lead or type a task below, and this page will take it from there.'}</p><button type="button" class="btn ghost" data-a="more">Find me something useful</button></div>`;
  }
  function draw() {
    if (!V) return;
    if (!$('dy-head')) { day.innerHTML = `<header class="dy-top" id="dy-head"></header><div class="dy-grid"><div class="dy-main"><div id="dy-one"></div><div id="dy-next"></div>
      <form id="dy-ask" autocomplete="off"><label for="dy-q" class="vh">Add a task, or ask something</label><input id="dy-q" maxlength="300" enterkeyhint="go" placeholder="${phone() ? 'Add a task, or ask' : 'Add a task, say how long you’ve got, or tell me what happened'}"><button type="submit" class="btn sm">Go</button></form><div id="dy-ans" aria-live="polite"></div>
      <div id="dy-rest"></div></div><aside id="dy-side" aria-label="Your day"></aside></div>`; }
    const held = document.activeElement && day.contains(document.activeElement) && document.activeElement.closest('[data-k]'), a = held && document.activeElement.dataset.a;
    glide(() => {
      put('dy-head', `<div><h2>${esc(V.hello)}, ${esc(first)}</h2><p class="dy-date">${esc(headline())}</p></div>
        <div class="dy-ctl"><button type="button" data-a="time" aria-haspopup="menu"><small>Time today</small><b>${V.minutes ? dur(V.minutes) : 'None'}</b></button><button type="button" data-a="mode" aria-haspopup="menu"><small>${V.because ? esc(V.because) : 'Today is'}</small><b>${esc(V.modes[V.mode])}</b></button></div>
        ${V.focus ? `<p class="dy-focus">${esc(V.focus)}${V.lean ? ` <button type="button" class="linkbtn" data-a="unlean">Stop leaning towards ${esc(V.areas[V.lean].toLowerCase())}</button>` : ''}</p>` : ''}`);
      put('dy-one', V.list.length ? one(V.list[0]) : emptyDay());
      const rest = V.list.slice(1);
      put('dy-next', rest.length ? `<h4 class="dy-h">Up next</h4><ol class="dy-list">${rest.map(c => row(c) + (V.breaks[c.key] ? `<li class="dy-break"><span>${esc(V.breaks[c.key])}</span></li>` : '')).join('')}</ol>` : '');
      const op = [...day.querySelectorAll('#dy-rest details[open]')].map(d => d.dataset.d), det = (id, h, n, body) => body ? `<details data-d="${id}"${op.includes(id) ? ' open' : ''}><summary>${h}${n ? `<span>${n}</span>` : ''}</summary>${body}</details>` : '';
      put('dy-rest', det('more', 'If you have more time', V.more.length, V.more.length ? `<ul class="dy-list">${V.more.map(c => row(c, `<button type="button" class="dy-pull linkbtn" data-a="pull">Add to today</button>`)).join('')}</ul>` : '')
        + det('wait', 'Waiting on something', V.blocked.length, V.blocked.length ? `<ul class="dy-plain">${V.blocked.map(c => `<li data-k="${esc(c.key)}"><p><b>${esc(c.title)}</b><small>${esc(c.waits ? `After “${c.waits}”` : c.blocked)}</small></p><button type="button" class="linkbtn" data-a="free">It’s free now</button></li>`).join('')}</ul>` : '')
        + det('ahead', 'Coming up', V.ahead.length, V.ahead.length ? `<ul class="dy-plain">${V.ahead.map(c => `<li data-k="${esc(c.key)}"><p><b>${esc(c.title)}</b><small>${esc(soon(c.day))}</small></p><button type="button" class="linkbtn" data-a="pull">Do it today</button><button type="button" class="linkbtn" data-a="drop">Delete</button></li>`).join('')}</ul>` : ''));
      side();
    });
    if (held && !day.contains(held)) { const e = day.querySelector(`[data-k="${CSS.escape(held.dataset.k)}"] [data-a="${a}"]`); if (e) e.focus({ preventScroll: true }); }
    if (at > -1) mark(Math.min(at, V.list.length - 1), true);
    if (fc.open) focusTick();
  }
  const seen = {};
  function put(id, html) { if (seen[id] === html && $(id).childNodes.length) return; seen[id] = html; $(id).innerHTML = html; }
  function side() {
    const s = V.schedule, t = V.tomorrow, clock = V.clock, dn = V.done;
    put('dy-side', `${s.length || t.length ? `<section><h4 class="dy-h">Today</h4>${s.length ? `<ul class="dy-sch">${s.map(e => `<li class="${e.time && e.time < clock ? 'past' : ''}"><span>${esc(e.time || '')}</span><p>${e.go ? `<button type="button" class="dy-link" data-go="${esc(e.go)}">${esc(e.title)}</button>` : esc(e.title)}${e.join && web(e.join) ? `<a class="linkbtn" href="${esc(e.join)}" target="_blank" rel="noopener">Join</a>` : ''}</p></li>`).join('')}</ul>` : '<p class="quiet">Nothing in the diary.</p>'}
        ${t.length ? `<p class="dy-tom">Tomorrow: ${t.map(e => esc((e.time ? e.time + ' ' : '') + e.title)).join(', ')}</p>` : ''}</section>` : ''}
      ${V.notes.length ? `<section><h4 class="dy-h">Worth knowing</h4><ul class="dy-notes">${V.notes.map(n => `<li><p>${esc(n.text)}</p><span>${n.go ? `<button type="button" class="linkbtn" data-go="${esc(n.go)}">Have a look</button>` : ''}<button type="button" class="linkbtn" data-a="hush" data-w="${esc(n.id)}">Hide for a week</button></span></li>`).join('')}</ul></section>` : ''}
      ${dn.length ? `<section><h4 class="dy-h">Done today</h4><ul class="dy-done">${dn.map(d => `<li><span>${TICK}</span><p>${esc(d.title)}${d.ask ? `<button type="button" class="linkbtn" data-a="said" data-x="${esc(d.key)}">What happened?</button>` : ''}</p></li>`).join('')}</ul></section>` : ''}
      <section class="dy-end">${V.review ? '<p class="quiet">You’ve finished for the day.</p>' : ''}<button type="button" class="linkbtn" data-a="close">${V.review ? 'Look at it again' : 'Finish the day'}</button>
        <button type="button" class="linkbtn dy-keys" data-a="keys">Keyboard shortcuts</button>${V.calendar === 'off' ? '<a class="linkbtn" href="#private">Connect your calendar</a>' : V.calendar === 'away' ? '<small class="dy-cal">Your calendar couldn’t be read just now, so this doesn’t allow for it.</small>' : ''}</section>`);
  }

  /* ---------------- answers ---------------- */
  function drawAnswer() {
    const a = answer, el = $('dy-ans'); if (!el) return; if (!a) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="dy-a"><p>${esc(a.text)}</p>${a.items && a.items.length ? `<ul>${a.items.map(i => `<li><button type="button" class="dy-link" data-a="show" data-x="${esc(i.key)}">${esc(i.title)}</button><small>${dur(i.mins)}</small></li>`).join('')}</ul>` : ''}
      ${a.choices ? `<div class="dy-ch">${a.choices.map((c, i) => `<button type="button" class="btn ${i ? 'ghost ' : ''}sm" data-a="record" data-i="${i}">${esc(c.label)}</button>`).join('')}</div>` : ''}${a.go === 'progress' ? '<button type="button" class="linkbtn" data-go="me=progress">See the week</button>' : ''}<button type="button" class="linkbtn" data-a="unask">${a.choices ? 'Leave it' : 'Close'}</button></div>`;
    if (!calm()) el.firstElementChild.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
  }

  /* ---------------- menus: beside the button, or a sheet from the bottom on a phone ---------------- */
  let menu = null;
  function shut(back = true) { if (!menu) return; const m = menu; menu = null; m.scrim.remove(); m.from && m.from.setAttribute('aria-expanded', 'false'); if (back && m.from && m.from.isConnected) m.from.focus({ preventScroll: true }); if (calm()) return m.el.remove(); m.el.inert = true; m.el.animate(phone() ? [{ transform: 'none' }, { transform: 'translateY(100%)' }] : [{ opacity: 1 }, { opacity: 0 }], { duration: phone() ? 220 : 110, easing: 'ease-in', fill: 'forwards' }).onfinish = () => m.el.remove(); }
  function pop(from, title, items, foot = '') {
    const had = menu, el = had ? had.el : document.createElement('div');
    if (!had) { const scrim = document.createElement('div'); scrim.className = 'dy-scrim'; scrim.onclick = () => shut(); (document.querySelector('dialog.fc[open],dialog.dy-dlg[open]') || document.body).append(scrim, el); menu = { el, scrim, from }; el.className = 'dy-menu'; el.setAttribute('role', 'dialog'); }
    el.setAttribute('aria-label', title || 'Options'); const h0 = had ? el.offsetHeight : 0;
    el.innerHTML = `${title ? `<p class="dy-mh">${esc(title)}</p>` : ''}${items.map((i, n) => i === '-' ? '<hr>' : `<button type="button" data-n="${n}"${i.on ? ' aria-current="true"' : ''} class="${i.bad ? 'bad' : ''}"><b>${esc(i.label)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ''}${i.key ? `<kbd>${i.key}</kbd>` : ''}</button>`).join('')}${foot}`;
    el.onclick = e => { const b = e.target.closest('[data-n]'); if (!b) return; const i = items[b.dataset.n]; if (!i.stay) shut(); i.run(from); };
    el.onkeydown = e => { const b = [...el.querySelectorAll('button,input')], n = b.indexOf(document.activeElement); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); } else if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); b[(n + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length].focus(); } else if (e.key === 'Tab') { e.preventDefault(); b[(n + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); } e.stopPropagation(); };
    if (!phone()) { const r = from.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, up = r.bottom + h + 12 > innerHeight && r.top - h > 12; el.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w < 12 ? r.left : r.width > 120 ? r.left : r.right - w)) + 'px'; el.style.top = Math.max(12, up ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 12)) + 'px'; el.style.transformOrigin = up ? 'bottom right' : 'top right'; }
    from.setAttribute('aria-expanded', 'true');
    if (!calm()) { if (had) el.animate([{ height: h0 + 'px' }, { height: el.offsetHeight + 'px' }], { duration: 200, easing: EASE }); else el.animate(phone() ? [{ transform: 'translateY(100%)' }, { transform: 'none' }] : [{ opacity: 0, transform: 'scale(.96) translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: phone() ? 320 : 170, easing: EASE }); }
    const f = el.querySelector('[aria-current],button,input'); if (f) f.focus({ preventScroll: true });
    return el;
  }
  addEventListener('resize', () => { if (menu && !phone()) shut(false); });

  const timeMenu = from => {
    const el = pop(from, 'How long have you got today?', TIMES.map(([m, label, sub]) => ({ label, sub, on: V.minutes === m, run: () => setTime(m) })), `<form class="dy-cust"><label for="dy-min">Something else</label><input id="dy-min" inputmode="numeric" placeholder="minutes" maxlength="3" value="${TIMES.some(t => t[0] === V.minutes) ? '' : V.minutes || ''}"><button class="btn sm">Set</button></form>`);
    el.querySelector('form').onsubmit = e => { e.preventDefault(); const n = parseInt(el.querySelector('input').value, 10); if (!(n >= 5 && n <= 720)) return toast('Type between 5 and 720 minutes.'); shut(); setTime(n); };
  };
  const setTime = m => send({ op: 'time', minutes: m }, () => { V.minutes = m; });
  const modeMenu = from => pop(from, 'What kind of day is it?', Object.entries(V.modes).map(([k, label]) => ({ label, on: V.mode === k, sub: { work: '', limited: 'Short jobs only', travel: 'Things you can do from your phone', uni: 'Short jobs only', longwave: 'Short jobs only', off: 'Only what truly can’t wait' }[k], run: () => send({ op: 'mode', mode: k }, () => { V.mode = k; V.because = ''; }) })));

  const drop = k => { V.list = V.list.filter(c => c.key !== k); V.more = V.more.filter(c => c.key !== k); if (open === k) open = ''; };
  function taskMenu(from, k) {
    const c = find(k); if (!c) return; const inList = V.list.some(x => x.key === k), firstOne = V.list[0] && V.list[0].key === k;
    pop(from, '', [...(inList && !firstOne ? [{ label: 'Do this first', run: () => toFirst(k) }] : []), ...(inList ? [] : [{ label: 'Add to today', run: () => send({ op: 'pull', key: k }) }]),
      { label: 'Move to tomorrow', key: 'P', run: () => later(k, add(V.today, 1)) }, { label: 'Another day', stay: true, run: f => dayMenu(f, k) }, ...(inList ? [{ label: 'Swap for something else', key: 'R', run: () => send({ op: 'swap', key: k }) }] : []), { label: 'Skip it', stay: true, run: f => skipMenu(f, k) }, '-',
      { label: 'Edit', key: 'E', run: () => editor(k) }, { label: 'Waiting on someone', run: () => blockAsk(k) }, { label: 'Do it after another task', stay: true, run: f => afterMenu(f, k) }, ...(go(c.ref) ? [{ label: openText(c.ref), run: () => goTo(go(c.ref)) }] : []), ...(c.own ? ['-', { label: 'Delete', bad: true, run: () => send({ op: 'drop', key: k }, () => drop(k)) }] : [])]);
  }
  const dayMenu = (f, k) => { const n = D(V.today).getDay(), mon = add(V.today, (8 - n) % 7 || 7), sat = add(V.today, (6 - n + 7) % 7 || 7); const el = pop(f, 'Move it to', [['Tomorrow', add(V.today, 1)], ['In three days', add(V.today, 3)], ['Saturday', sat], ['Next Monday', mon], ['In two weeks', add(V.today, 14)]].filter((x, i, a) => a.findIndex(y => y[1] === x[1]) === i).map(([label, d]) => ({ label, sub: brief(d), run: () => later(k, d) })), `<form class="dy-cust"><label for="dy-on">Choose a day</label><input id="dy-on" type="date" min="${add(V.today, 1)}"><button class="btn sm">Move</button></form>`); el.querySelector('form').onsubmit = e => { e.preventDefault(); const d = el.querySelector('input').value; if (!d) return; shut(); later(k, d); }; };
  const later = (k, d) => send({ op: 'later', key: k, to: d }, () => drop(k));
  const skipMenu = (f, k) => pop(f, 'Why skip it?', [['later', 'Not today', 'It can come back tomorrow'], ['time', 'It’s too long for today', 'It can come back tomorrow'], ['notnow', 'Not the right time', 'Rests for a week'], ['useless', 'It’s not useful', 'You’ll see fewer like it']].map(([r, label, sub]) => ({ label, sub, run: () => send({ op: 'skip', key: k, reason: r }, () => drop(k)) })));
  const afterMenu = (f, k) => { const o = V.list.filter(c => c.key !== k); pop(f, 'Do it after', o.length ? o.slice(0, 8).map(c => ({ label: c.title, run: () => send({ op: 'edit', key: k, patch: { after: c.key } }, () => drop(k)) })) : [{ label: 'There’s nothing else on today’s list', run: () => {} }]); };
  const toFirst = k => { const keys = [k, ...V.list.map(c => c.key).filter(x => x !== k)]; open = ''; return send({ op: 'order', keys }, () => { V.list = keys.map(x => V.list.find(c => c.key === x)).filter(Boolean); }); };
  const goTo = u => { if (u.startsWith('/')) location.href = u; else if (u === '#me=progress') show('progress'); else AeraShell.go(u.replace(/^#/, '')); };

  /* Done. If it touched a lead, a job or a number, ask what happened first: the
     choice says what it will change, and nothing changes without one. */
  function finish(k, from, then) {
    const c = find(k); if (!c) return;
    if (c.outcomes.length) return pop(from, 'What happened?', c.outcomes.map(o => ({ label: o.label, sub: o.does, run: () => complete(k, o.id, then) })));
    complete(k, '', then);
  }
  async function complete(k, out, then) {
    const el = day.querySelector(`[data-k="${CSS.escape(k)}"]`), c = find(k), b = el && el.querySelector('.dy-tick');
    if (b && !fc.open) { b.classList.add('on'); el.classList.add('going'); if (!calm()) await wait(380); }
    const gone = send({ op: 'done', key: k, ...(out ? { out } : {}) }, () => { drop(k); V.left = Math.max(0, V.left - c.mins); V.total = V.list.reduce((s, x) => s + x.use, 0); V.done.push({ key: k, title: c.title, mins: c.mins, area: c.area }); });
    if (then) then(); return gone;
  }
  const saidMenu = (from, k) => { const d = V.done.find(x => x.key === k && x.ask); if (d) pop(from, 'What happened?', (d.outcomes || []).map(o => ({ label: o.label, sub: o.does, run: () => send({ op: 'said', key: k, out: o.id }, () => { d.ask = false; }) }))); };

  /* ---------------- edit, and other small windows ---------------- */
  const dlg = document.createElement('dialog'); dlg.className = 'dy-dlg'; document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x-close]')) dlg.close(); }); dlg.addEventListener('keydown', e => e.stopPropagation());
  function win(html, submit) { dlg.innerHTML = `<form method="dialog">${html}</form>`; dlg.querySelector('form').onsubmit = e => { e.preventDefault(); if (submit(Object.fromEntries(new FormData(e.target)), e) !== false) dlg.close(); }; dlg.showModal(); const f = dlg.querySelector('[autofocus],input,textarea'); if (f && !phone()) f.focus(); }
  const acts = (ok, x = '') => `<div class="acts"><button class="btn">${ok}</button><button type="button" class="btn ghost" data-x-close>Cancel</button>${x}</div>`;
  function editor(k) {
    const c = find(k); if (!c) return;
    win(`<h4>Edit task</h4><label for="de-t">Task</label><input id="de-t" name="title" maxlength="160" required value="${esc(c.title)}">
      <div class="two"><div><label for="de-m">Minutes</label><input id="de-m" name="mins" inputmode="numeric" maxlength="3" value="${c.mins}"></div><div><label for="de-d">Needed by</label><input id="de-d" type="date" name="due" value="${esc(c.due)}"></div></div>
      <div class="two"><div><label for="de-p">Priority</label><select id="de-p" name="prio">${[['high', 'High'], ['', 'Normal'], ['low', 'Low']].map(([v, n]) => `<option value="${v}"${v === c.prio ? ' selected' : ''}>${n}</option>`).join('')}</select></div><div><label for="de-a">Part of Aera</label><select id="de-a" name="area">${Object.entries(V.areas).map(([v, n]) => `<option value="${v}"${v === c.area ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div></div>
      <label for="de-s">Steps, one on each line</label><textarea id="de-s" name="steps">${esc(c.steps.map(s => s.t).join('\n'))}</textarea><label for="de-n">Notes</label><textarea id="de-n" name="notes">${esc(c.notes)}</textarea>${c.place ? `<p class="quiet">This also lives in ${esc(c.place)}. Changing the name here only changes it here.</p>` : ''}${acts('Save')}`, v => {
      const old = new Map(c.steps.map(s => [s.t, s.d])), patch = { title: v.title.trim(), mins: parseInt(v.mins, 10) || c.mins, notes: v.notes, steps: v.steps.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t, d: !!old.get(t) })) };
      if (v.due !== c.due) patch.due = v.due; if (v.prio !== c.prio) patch.prio = v.prio; if (v.area !== c.area) patch.area = v.area;
      if (!patch.title) return false; send({ op: 'edit', key: k, patch }, () => Object.assign(c, patch));
    });
  }
  const blockAsk = k => win(`<h4>What are you waiting on?</h4><label for="de-b">It’ll stay out of the way until you say it’s free</label><input id="de-b" name="why" maxlength="200" placeholder="A reply from the venue" autofocus>${acts('Set aside')}`, v => { send({ op: 'block', key: k, why: v.why }, () => drop(k)); });
  const keys = () => { dlg.innerHTML = `<h4>Keyboard shortcuts</h4><dl class="dy-kl">${[['/', 'Add a task or ask something'], ['↓ ↑', 'Move through the list'], ['Enter', 'Open the one you’re on'], ['S', 'Start it'], ['X', 'Mark it as done'], ['P', 'Move it to tomorrow'], ['R', 'Swap it for something else'], ['E', 'Edit it'], ['Alt ↑ ↓', 'Move it up or down'], ['T', 'Change how long you’ve got'], ['Z', 'Undo']].map(([a, b]) => `<div><dt><kbd>${a}</kbd></dt><dd>${b}</dd></div>`).join('')}</dl><div class="acts"><button type="button" class="btn ghost" data-x-close>Close</button></div>`; dlg.showModal(); };

  /* ---------------- focus ----------------
     One task and nothing else. Everything saves as you type; leaving pauses it. */
  const fc = document.createElement('dialog'); fc.className = 'fc'; fc.setAttribute('aria-labelledby', 'fc-t'); document.body.append(fc);
  let F = null, clock = 0, typing = 0, saved = 0;
  const timerOn = () => localStorage.getItem('aera-today-timer') !== 'off';
  const dl = rows => { const r = rows.filter(x => x[1]); return r.length ? `<dl>${r.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>` : ''; };
  const link = (u, t) => web(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t || u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>` : '';
  const sec = (t, body, on) => body ? `<details${on ? ' open' : ''}><summary>${t}</summary><div>${body}</div></details>` : '';
  const met = b => b.met && b.met.length ? b.met.map(m => `<p><button type="button" class="dy-link" data-go="meeting=${esc(m.id)}">${esc(m.title)}</button>, ${esc(brief(m.date))}${m.said ? `<br>${esc(m.said)}` : ''}</p>`).join('') : '';
  function about(c) {
    const b = c.brief; if (!b) return '';
    if (b.type === 'lead') return `<div class="fc-about">${sec('Who they are', `${b.kind ? `<p class="quiet">${esc(b.kind)}${b.points !== null ? `, ${b.points} out of 10` : ''}</p>` : ''}<p>${esc(b.about) || '<span class="quiet">Nothing written about them yet.</span>'}</p>${dl([['Their date', esc(b.keyDate)], ['Next step', esc([b.next, b.nextAt && brief(b.nextAt)].filter(Boolean).join(', '))], ['First sent', b.dates.sentAt && brief(b.dates.sentAt)], ['Followed up', b.dates.followedAt && brief(b.dates.followedAt)]])}${b.verify ? `<p class="fc-check"><b>Check first</b> ${esc(b.verify)}</p>` : ''}`, true)}
      ${sec('Contact', dl([['Email', b.email && `<a href="mailto:${esc(encodeURIComponent(b.email).replace(/%40/g, '@'))}">${esc(b.email)}</a>`], ['Phone', b.phone && `<a href="tel:${esc(b.phone.replace(/[^\d+]/g, ''))}">${esc(b.phone)}</a>`], ['Instagram', link(b.instagram)], ['Website', link(b.website)], ['Facebook', link(b.facebook)]]) || '<p class="quiet">No contact details yet. Add them in Leads.</p>', true)}
      ${sec('What to say', `<div id="fc-draft">${draftHtml(b)}</div>`, true)}
      ${sec('Work to show them', `<ul>${b.pieces.map(p => `<li>${esc(p[0])} <span class="quiet">(${esc(p[1])})</span></li>`).join('')}</ul>${b.pitch ? `<p><a href="${esc(b.pitch)}" target="_blank" rel="noopener">Open their pitch</a></p>` : ''}`)}${sec('What’s been said', met(b))}</div>`;
    if (b.type === 'meeting') return `<div class="fc-about">${sec('Agenda', `<p class="quiet">${esc(cap([soon(b.date), b.time, b.attendees].filter(Boolean).join(', ')))}</p>${b.agenda.length ? `<ol>${b.agenda.map(a => `<li>${esc(a.title)}${a.notes ? `<br><span class="quiet">${esc(a.notes)}</span>` : ''}</li>`).join('')}</ol>` : '<p class="quiet">Nothing written yet.</p>'}${web(b.join) ? `<p>${link(b.join, 'Join link')}</p>` : ''}`, true)}</div>`;
    if (b.type === 'job') return `<div class="fc-about">${sec('The job', `${dl([['What', esc(b.kind)], ['Stage', esc(b.status)], ['Date', b.date && brief(b.date)], ['Proposal', esc(b.proposal)], ['Email', b.email && `<a href="mailto:${esc(encodeURIComponent(b.email).replace(/%40/g, '@'))}">${esc(b.email)}</a>`]])}${b.notes ? `<p>${esc(b.notes)}</p>` : ''}`, true)}${sec('What’s been said', met(b))}</div>`;
    return `<div class="fc-about">${sec('The event', `${dl([['When', esc(cap([soon(b.date), b.time].filter(Boolean).join(', ')))], ['Where', esc(b.place)], ['Link', link(b.link)]])}${b.notes ? `<p>${esc(b.notes)}</p>` : ''}`, true)}</div>`;
  }
  const draftHtml = b => b.draft ? `${b.subject ? `<p><b>${esc(b.subject)}</b></p>` : ''}<p class="fc-d">${esc(b.draft)}</p><div class="dy-acts"><button type="button" class="btn ghost sm" data-f="copy">Copy</button><button type="button" class="linkbtn" data-f="draft">Write another</button></div>` : '<p class="quiet">Nothing written yet. This only writes words for you to change. It never sends anything.</p><button type="button" class="btn ghost sm" data-f="draft">Write a first draft</button>';
  function focusOn(k, from) {
    const c = find(k); if (!c) return; F = { key: k, c, on: true, from: Date.now(), was: c.spent * 6e4 + (c.since ? Date.now() - Date.parse(c.since) : 0) }; shut(false);
    const go2 = () => { drawFocus(); if (!fc.open) fc.showModal(); fc.scrollTop = 0; };
    const src = !fc.open && !calm() && document.startViewTransition && day.querySelector(`[data-k="${CSS.escape(k)}"] .t`);
    if (src) { src.style.viewTransitionName = 'dy-title'; const t = document.startViewTransition(() => { src.style.viewTransitionName = ''; go2(); $('fc-t').style.viewTransitionName = 'dy-title'; }); t.finished.finally(() => { const h = $('fc-t'); if (h) h.style.viewTransitionName = ''; }); t.ready.catch(() => {}); }
    else { go2(); if (!calm()) fc.firstElementChild.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE }); }
    send({ op: 'start', key: k }, () => { const x = V.list.find(y => y.key === k); if (!x) { V.more = V.more.filter(y => y.key !== k); V.list.unshift(c); } c.since = c.since || new Date().toISOString(); });
    clearInterval(clock); clock = setInterval(focusTick, 1000); focusTick();
  }
  function drawFocus() {
    const c = F.c;
    fc.innerHTML = `<div class="fc-in"><header><button type="button" class="linkbtn" data-f="leave">Back to today</button><div class="fc-time"><button type="button" class="fc-clock" data-f="hide" aria-label="Show or hide the timer"></button><button type="button" class="linkbtn" data-f="pause"></button></div></header>
      <div class="fc-body${c.brief ? ' two' : ''}"><div class="fc-main"><h2 id="fc-t" tabindex="-1">${esc(c.title)}</h2><p class="dy-because">${esc(c.why)}</p>
        <div class="fc-steps"><div id="fc-s"></div><form data-f="add"><input name="t" maxlength="200" placeholder="Add a step" aria-label="Add a step" autocomplete="off"></form></div>
        <label for="fc-n">Notes <span id="fc-saved" role="status"></span></label><textarea id="fc-n" maxlength="6000" placeholder="Anything worth keeping">${esc(c.notes)}</textarea>
        <div class="fc-end"><button type="button" class="btn" data-f="done" aria-haspopup="menu">Finish</button><button type="button" class="btn ghost" data-f="leave">Pause and leave</button>${go(c.ref) ? `<a class="linkbtn" href="${esc(go(c.ref))}">${esc(openText(c.ref))}</a>` : ''}</div></div>${about(c)}</div></div>`;
    fsteps(); if (!phone()) $('fc-t').focus({ preventScroll: true });
  }
  const fsteps = () => { $('fc-s').innerHTML = steps(F.c); };
  function focusTick() {
    if (!F || !fc.open) return; const b = fc.querySelector('.fc-clock'); if (!b) return; const s = Math.floor((F.was + (F.on ? Date.now() - F.from : 0)) / 1000), h = Math.floor(s / 3600);
    b.textContent = timerOn() ? `${h ? h + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}` : 'Show the timer'; b.classList.toggle('off', !timerOn()); fc.querySelector('[data-f=pause]').textContent = F.on ? 'Pause' : 'Carry on'; fc.classList.toggle('paused', !F.on);
  }
  const halt = () => { if (!F || !F.on) return; F.was += Date.now() - F.from; F.on = false; const c = F.c; send({ op: 'pause', key: F.key }, () => { c.spent = Math.round(F.was / 6e4); c.since = ''; }); focusTick(); };
  function saveNotes() { if (!F || !typing) return; clearTimeout(typing); typing = 0; const el = $('fc-n'); if (!el || el.value === F.c.notes) return; const notes = el.value, c = F.c; send({ op: 'edit', key: F.key, patch: { notes } }, () => { c.notes = notes; }).then(() => { const s = $('fc-saved'); if (s) { s.textContent = 'Saved'; clearTimeout(saved); saved = setTimeout(() => { s.textContent = ''; }, 1600); } }, () => {}); }
  function leave() { if (!F) return fc.close(); saveNotes(); halt(); F = null; clearInterval(clock); const c = () => { fc.close(); draw(); }; if (!calm() && document.startViewTransition) document.startViewTransition(c); else c(); }
  function after() {   // finished: what's next, without a fuss
    clearInterval(clock); F = null; const n = V.list[0], had = V.done.length;
    fc.innerHTML = `<div class="fc-in fc-after"><div><p class="dy-kick">Done</p>${n ? `<p class="quiet">${V.left >= 5 ? `${dur(V.left)} left of the time you set.` : 'That’s the time you set, so stopping here is fine.'}</p><h2 id="fc-t" tabindex="-1">${esc(n.title)}</h2><p class="dy-because">${esc(n.why)}</p><div class="fc-end"><button type="button" class="btn" data-f="next">Start this next</button><button type="button" class="btn ghost" data-f="stop">Back to today</button></div>` : `<h2 id="fc-t" tabindex="-1">That’s today’s list done.</h2><p class="dy-because">${had} ${had === 1 ? 'thing' : 'things'} finished.</p><div class="fc-end"><button type="button" class="btn" data-f="stop">Back to today</button></div>`}</div></div>`;
    $('fc-t').focus({ preventScroll: true }); if (!calm()) fc.firstElementChild.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE });
  }
  fc.addEventListener('cancel', e => { e.preventDefault(); if (menu) shut(); else if (F) leave(); else { fc.close(); draw(); } });
  fc.addEventListener('keydown', e => e.stopPropagation());
  fc.addEventListener('input', e => { if (e.target.id === 'fc-n') { clearTimeout(typing); typing = setTimeout(saveNotes, 900); } });
  fc.addEventListener('submit', e => { if (e.target.dataset.f !== 'add') return; e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return; F.c.steps = [...F.c.steps, { t, d: false }]; e.target.reset(); fsteps(); send({ op: 'edit', key: F.key, patch: { steps: F.c.steps } }); });
  fc.addEventListener('click', async e => {
    const g = e.target.closest('[data-go]'), a = e.target.closest('a[href^="#"]'); if (g || a) { e.preventDefault(); const u = g ? g.dataset.go : a.getAttribute('href').slice(1); leave(); return goTo('#' + u); }
    const st = e.target.closest('[data-a=step]'); if (st) { const s = F.c.steps[+st.dataset.i]; s.d = !s.d; st.classList.toggle('on', s.d); st.setAttribute('aria-pressed', s.d); return void send({ op: 'edit', key: F.key, patch: { steps: F.c.steps } }); }
    const b = e.target.closest('[data-f]'), f = b && b.dataset.f; if (!f || f === 'add') return;
    if (f === 'leave') leave(); else if (f === 'stop') { const c = () => { fc.close(); draw(); }; !calm() && document.startViewTransition ? document.startViewTransition(c) : c(); }
    else if (f === 'next') { if (V.list[0]) focusOn(V.list[0].key); }
    else if (f === 'pause') { if (F.on) halt(); else { F.on = true; F.from = Date.now(); send({ op: 'start', key: F.key }); focusTick(); } }
    else if (f === 'hide') { localStorage.setItem('aera-today-timer', timerOn() ? 'off' : 'on'); focusTick(); }
    else if (f === 'done') { saveNotes(); finish(F.key, b, after); }
    else if (f === 'copy' || f === 'copyprompt') { const c = F.c.brief, t = f === 'copyprompt' ? F.prompt : ($('fc-dt') ? $('fc-dt').value : [c.subject && 'Subject: ' + c.subject, c.draft].filter(Boolean).join('\n\n')); try { await navigator.clipboard.writeText(t); toast('Copied'); } catch { toast('Select the text and copy it.'); } }
    else if (f === 'draft') {
      const me = F, box = $('fc-draft'); b.disabled = true; b.textContent = 'Writing…';
      try { const d = await call({ draft: me.key }); if (F !== me) return; F.prompt = d.prompt;
        box.innerHTML = d.text ? `<textarea id="fc-dt" aria-label="Draft">${esc(d.text)}</textarea><p class="quiet">Check every fact before you use it.</p><div class="dy-acts"><button type="button" class="btn ghost sm" data-f="copy">Copy</button><button type="button" class="btn ghost sm" data-f="keep">Save to the lead</button><button type="button" class="linkbtn" data-f="draft">Try again</button></div>` : `<p>${esc(d.why)}</p><div class="dy-acts"><button type="button" class="btn ghost sm" data-f="copyprompt">Copy the brief</button><button type="button" class="linkbtn" data-f="draft">Try again</button></div>`; }
      catch (x) { b.disabled = false; b.textContent = 'Try again'; toast(x.message); }
    } else if (f === 'keep') { const t = $('fc-dt').value, m = /^\s*subject(?: line)?:\s*(.+)\n+/i.exec(t), draft = m ? t.slice(m[0].length).trim() : t.trim(), subject = m ? m[1].trim() : ''; F.c.brief.draft = draft; F.c.brief.subject = subject; b.textContent = 'Saved'; b.disabled = true; send({ op: 'record', effects: [{ t: 'lead', id: F.c.ref.id, patch: { draft, ...(subject ? { draftSubject: subject } : {}) } }] }); }
  });
  addEventListener('pagehide', () => { if (typing) { const el = $('fc-n'); if (el && F) { queue.push({ op: { id: uid(), op: 'edit', key: F.key, patch: { notes: el.value } } }); store.set('queue', queue); } } });

  /* ---------------- the end of the day ---------------- */
  async function closeDay() {
    let d; try { await flush(); d = await call(null, 'view=close'); } catch (e) { return toast(e.message); }
    const com = [d.sent.length && `Introduced Aera to ${esc(names(d.sent))}.`, d.followed.length && `Followed up with ${esc(names(d.followed))}.`, d.replied.length && `${esc(names(d.replied))} replied.`].filter(Boolean), left = d.left.filter(x => !x.idea);
    dlg.innerHTML = `<div class="dy-cl"><h4>${d.done.length ? 'Here’s today.' : 'A quiet one.'}</h4>
      ${d.done.length ? `<ul class="dy-done">${d.done.map(x => `<li><span>${TICK}</span><p>${esc(x.title)}</p></li>`).join('')}</ul>` : '<p class="quiet">Nothing’s ticked off, and that’s fine.</p>'}${com.length ? `<p>${com.join(' ')}</p>` : ''}
      ${d.done.filter(x => x.ask).map(x => `<div class="dy-a"><p>${esc(x.title)}: what happened?</p><div class="dy-ch">${x.outcomes.map(o => `<button type="button" class="btn ghost sm" data-s="${esc(o.id)}" data-x="${esc(x.key)}" title="${esc(o.does)}">${esc(o.label)}</button>`).join('')}</div></div>`).join('')}
      <form data-q><label for="cl-q">Did anything happen away from the portal?</label><div class="dy-in"><input id="cl-q" maxlength="300" placeholder="I spoke to the owner of a restaurant" autocomplete="off"><button class="btn ghost sm">Add</button></div></form><div data-ans aria-live="polite"></div>
      ${left.length ? `<div class="dy-left"><p>${left.length === 1 ? 'One thing is' : `${left.length} things are`} still open. Move any you want on a certain day. The rest only come back if they still matter.</p><ul class="dy-plain">${left.slice(0, 5).map(x => `<li><p><b>${esc(x.title)}</b></p><button type="button" class="linkbtn" data-tom="${esc(x.key)}">Tomorrow</button></li>`).join('')}</ul></div>` : ''}
      <p class="dy-tm">${d.off ? 'Tomorrow is a day off.' : d.tomorrow ? `Tomorrow will probably start with <b>${esc(d.tomorrow.title)}</b>` : 'Tomorrow’s clear so far.'}${d.schedule.length ? `<br><span class="quiet">${d.schedule.slice(0, 3).map(s => esc([s.time, s.title].filter(Boolean).join(' '))).join(', ')}</span>` : ''}</p>
      <div class="acts"><button type="button" class="btn" data-fin>Finish the day</button><button type="button" class="btn ghost" data-x-close>Not yet</button></div></div>`;
    dlg.showModal(); const q = dlg.querySelector('[data-q]'), out = dlg.querySelector('[data-ans]');
    q.onsubmit = async e => { e.preventDefault(); const t = $('cl-q').value.trim(); if (!t) return; try { const r = await send({ op: 'ask', text: t }); $('cl-q').value = ''; answer = null; drawAnswer(); const a = r.answer;
      if (!a || !a.choices) { out.innerHTML = `<p class="quiet">${esc(a ? a.text : r.say || 'Added.')}</p>`; return; }
      out.innerHTML = `<div class="dy-a"><p>${esc(a.text)}</p><div class="dy-ch">${a.choices.map((c, i) => `<button type="button" class="btn ghost sm" data-c="${i}">${esc(c.label)}</button>`).join('')}</div></div>`;
      out.onclick = async x => { const b = x.target.closest('[data-c]'); if (!b) return; out.onclick = null; await send({ op: 'record', effects: a.choices[b.dataset.c].effects }); out.innerHTML = '<p class="quiet">Noted.</p>'; }; } catch {} };
    dlg.querySelector('.dy-cl').addEventListener('click', e => {
      const t = e.target.closest('[data-tom]'), s = e.target.closest('[data-s]'); if (t) { later(t.dataset.tom, add(V.today, 1)); t.closest('li').remove(); }
      if (s) { send({ op: 'said', key: s.dataset.x, out: s.dataset.s }); s.closest('.dy-a').remove(); }
      if (e.target.closest('[data-fin]')) { dlg.close(); send({ op: 'review' }, () => { V.review = { at: new Date().toISOString() }; }); }
    });
  }
  const names = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];

  /* ---------------- progress ---------------- */
  async function progress(w) {
    if (w !== undefined) week = w; if (!P) prog.innerHTML = prog.innerHTML || '<p class="quiet">Loading…</p>';
    try { P = await call(null, 'view=progress' + (week ? '&week=' + week : '')); } catch (e) { prog.innerHTML = `<p class="quiet">${esc(e.message)}</p>`; return; }
    drawProgress();
  }
  const monthName = m => D(m + '-15').toLocaleDateString('en-GB', { month: 'long' });
  const goal = (t, m, live) => { const p = Math.min(1, t.have / Math.max(1, t.low)), hit = t.have >= t.low; return `<li class="pg-t${hit ? ' met' : ''}" data-t="${esc(t.key)}" style="--p:${p};--g:${live ? P.gone : 0}"><button type="button" class="pg-n" data-a="target" data-m="${m}">${esc(t.label)}</button><span class="pg-v"><b>${t.have}</b> of ${t.high > t.low ? `${t.low} to ${t.high}` : t.low}</span>${t.auto ? '' : `<span class="pg-s"><button type="button" data-a="count" data-n="-1" data-m="${m}" aria-label="One fewer: ${esc(t.label)}"${t.have > (t.part || 0) ? '' : ' disabled'}>−</button><button type="button" data-a="count" data-n="1" data-m="${m}" aria-label="One more: ${esc(t.label)}">+</button></span>`}<i aria-hidden="true"></i></li>`; };
  function drawProgress() {
    const n = P.now, w = P.week, x = P.next, one = (k, s, p) => `${k} ${k === 1 ? s : p}`, lag = P.pace && Object.entries(P.pace).filter(([k, v]) => ['intros', 'researched'].includes(k) && v.want).sort((a, b) => a[1].ratio - b[1].ratio)[0];
    const line = !n.targets.length ? (x ? `${monthName(x.month)}’s targets are ready and start counting on the 1st.` : 'There are no targets for this month yet.') : `${one(n.actual.researched, 'lead', 'leads')} found, ${n.drafted ? one(n.drafted, 'message', 'messages') + ' written, ' : ''}${n.actual.intros} sent, ${one(n.actual.responses, 'reply', 'replies')}.${lag && lag[1].ratio < .8 ? ` ${lag[0] === 'intros' ? 'Contacting people' : 'Finding leads'} is the part that’s behind.` : ''}`;
    const table = (l, h, note) => { const r = l.filter(y => y.sent); return r.some(y => y.name !== 'Not recorded') ? `<div><h4 class="dy-h">${h}</h4><table class="pg-tb"><thead><tr><th scope="col"><span class="vh">Which</span></th><th scope="col">Sent</th><th scope="col">Replied</th></tr></thead><tbody>${r.map(y => `<tr><th scope="row">${esc(y.name)}</th><td>${y.sent}</td><td>${y.replied}</td></tr>`).join('')}</tbody></table>${note || ''}</div>` : ''; };
    const facts = [w.sent.length && ['Introduced Aera to', names(w.sent)], w.followed.length && ['Followed up with', names(w.followed)], w.replied.length && ['Heard back from', names(w.replied)], w.meetings.length && ['Meetings', names(w.meetings)], w.proposals && ['Proposals sent', w.proposals], w.won && ['New business', w.won], w.open.length && ['Conversations open', names(w.open)]].filter(Boolean), busyAreas = w.areas.filter(a => a.n);
    const now = mondayOf(P.today), isNow = w.from === now;
    prog.innerHTML = `<section class="pg-m"><div class="pg-hd"><div><h2>${esc(monthName(n.month))}</h2><p class="dy-focus">${esc(line)}</p></div><button type="button" class="btn ghost sm" data-a="target" data-m="${n.targets.length || !x ? n.month : x.month}">Add a target</button></div>
        ${n.targets.length ? `<ul class="pg">${n.targets.map(t => goal(t, n.month, true)).join('')}</ul>` : ''}${x && (!n.targets.length || P.gone > .75) ? `${n.targets.length ? `<h3 class="pg-h">${esc(monthName(x.month))}</h3>` : ''}<ul class="pg">${x.targets.map(t => goal(t, x.month)).join('')}</ul>` : ''}
        ${n.targets.length || x ? '<p class="quiet pg-foot">Leads, introductions and replies count themselves from Leads. The small mark on each line is where the month is up to. Targets live in the Business plan.</p>' : ''}</section>
      <section class="pg-w"><div class="pg-hd"><div><h3 class="pg-h">${isNow ? 'This week' : `Week of ${esc(brief(w.from))}`}</h3></div><div class="me-nav"><button type="button" class="btn ghost sm" data-a="week" data-w="${add(w.from, -7)}" aria-label="The week before">‹</button><button type="button" class="btn ghost sm" data-a="week" data-w="${add(w.from, 7)}" aria-label="The week after"${isNow ? ' disabled' : ''}>›</button></div></div>
        <div class="pg-two"><div>${facts.length ? `<dl class="pg-f">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : `<p class="quiet">Nothing’s recorded for ${isNow ? 'this week yet' : 'that week'}.</p>`}
          ${w.notes.length ? `<ul class="pg-notes">${w.notes.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${w.quiet.length && facts.length + busyAreas.length ? `<p class="quiet">Nothing recorded for ${esc(names(w.quiet))}. That may just mean it wasn’t noted here.</p>` : ''}
          <form data-week><label for="pg-n">What did you learn, and what’s next week for?</label><textarea id="pg-n" maxlength="500">${esc(w.review ? w.review.note : '')}</textarea><button class="btn sm">${w.review ? 'Save again' : 'Save the review'}</button></form></div>
        <div>${busyAreas.length ? `<h4 class="dy-h">Where the time went</h4><ul class="pg-a">${busyAreas.sort((a, b) => b.n - a.n).map(a => `<li><span>${esc(a.label)}</span><span>${a.n} done${a.mins ? `, ${dur(a.mins)}` : ''}</span></li>`).join('')}</ul>` : ''}${table(w.markets, 'Who’s replying', '')}${table(w.sources, 'Where they came from', '')}${w.small && (w.markets.some(m => m.sent) || w.sources.some(m => m.sent)) ? `<p class="quiet">${esc(w.small)}</p>` : ''}</div></div></section>
      ${P.days.length ? `<section><h3 class="pg-h">Lately</h3><div class="pg-days">${P.days.map(d => `<div><h4>${esc(long(d.date))}</h4><ul>${d.items.map(i => `<li>${esc(i.text)}</li>`).join('')}</ul></div>`).join('')}</div></section>` : ''}`;
    prog.querySelector('[data-week]').onsubmit = e => { e.preventDefault(); send({ op: 'week', week: w.from, note: $('pg-n').value }); };
  }
  const mondayOf = d => add(d, -((D(d).getDay() + 6) % 7));
  function target(m, k) {
    const t = [P.now, P.next].filter(x => x && x.month === m).flatMap(x => x.targets).find(x => x.key === k);
    win(`<h4>${t ? 'Change this target' : 'Add a target'}</h4><label for="tg-l">What you’re counting</label><input id="tg-l" name="label" maxlength="60" required value="${esc(t ? t.label : '')}" placeholder="Venues visited"><div class="two"><div><label for="tg-a">Target</label><input id="tg-a" name="low" inputmode="numeric" pattern="[0-9]+" required maxlength="4" value="${t ? t.low : ''}"></div><div><label for="tg-b">Or up to</label><input id="tg-b" name="high" inputmode="numeric" pattern="[0-9]*" maxlength="4" value="${t && t.high > t.low ? t.high : ''}"></div></div>${acts('Save', t ? '<button type="button" class="linkbtn" data-del>Take it off</button>' : '')}`, v => { send({ op: 'target', month: m, ...(t ? { what: k } : {}), label: v.label.trim(), low: +v.low, high: +v.high || 0 }); });
    const del = dlg.querySelector('[data-del]'); if (del) del.onclick = () => { dlg.close(); send({ op: 'target', month: m, what: k, label: t.label, low: 0 }); };
  }
  prog.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, li = b.closest('[data-t]');
    if (a === 'target') target(b.dataset.m, li ? li.dataset.t : ''); else if (a === 'week') progress(b.dataset.w);
    else if (a === 'count') { const n = +b.dataset.n, t = [P.now, P.next].filter(Boolean).flatMap(x => x.month === b.dataset.m ? x.targets : []).find(x => x.key === li.dataset.t); t.have = Math.max(0, t.have + n); li.style.setProperty('--p', Math.min(1, t.have / t.low)); li.querySelector('b').textContent = t.have; li.classList.toggle('met', t.have >= t.low); li.querySelector('[data-n="-1"]').disabled = t.have <= (t.part || 0); send({ op: 'count', what: t.key, n, month: b.dataset.m }); }
  });

  /* ---------------- presses ---------------- */
  root.addEventListener('submit', async e => {
    if (e.target.id !== 'dy-ask') return; e.preventDefault(); const q = $('dy-q'), text = q.value.trim(); if (!text) return; q.value = ''; answer = null; drawAnswer();
    try { await send({ op: 'ask', text }); } catch { if (!q.value) q.value = text; }
  });
  day.addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (g) return goTo('#' + g.dataset.go);
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, li = b.closest('[data-k]'), k = li && li.dataset.k;
    if (a === 'time') timeMenu(b); else if (a === 'mode') modeMenu(b); else if (a === 'unlean') send({ op: 'lean', area: '' }); else if (a === 'reload') refresh(); else if (a === 'more') send({ op: 'more' });
    else if (a === 'hush') send({ op: 'hush', what: b.dataset.w }, () => { V.notes = V.notes.filter(n => n.id !== b.dataset.w); }); else if (a === 'said') saidMenu(b, b.dataset.x); else if (a === 'close') closeDay(); else if (a === 'keys') keys();
    else if (a === 'unask') { answer = null; drawAnswer(); $('dy-q').focus(); } else if (a === 'record') { const c = answer.choices[b.dataset.i]; answer = null; drawAnswer(); send({ op: 'record', effects: c.effects }); }
    else if (a === 'show') { const x = b.dataset.x; answer = null; drawAnswer(); if (V.list.some(c => c.key === x)) { if (V.list[0].key !== x) expand(x); glow(x); } else send({ op: 'pull', key: x }); }
    else if (!k) return;
    else if (a === 'tick') finish(k, b); else if (a === 'start') { const c = find(k); if (c && c.ref && c.ref.type === 'progress') return show('progress'); focusOn(k, b); } else if (a === 'menu') taskMenu(b, k); else if (a === 'open' || a === 'why') expand(k); else if (a === 'tofirst') toFirst(k);
    else if (a === 'pull') send({ op: 'pull', key: k }); else if (a === 'free') send({ op: 'free', key: k }); else if (a === 'drop') send({ op: 'drop', key: k }, () => { V.ahead = V.ahead.filter(x => x.key !== k); });
    else if (a === 'step') { const c = find(k), s = c.steps[+b.dataset.i]; s.d = !s.d; b.classList.toggle('on', s.d); b.setAttribute('aria-pressed', s.d); send({ op: 'edit', key: k, patch: { steps: c.steps } }); }
  });
  function expand(k) {
    const was = open; open = open === k ? '' : k;
    if (was && was !== open) { const x = day.querySelector(`[data-k="${CSS.escape(was)}"]`); if (x) { x.querySelector('.dy-ex').classList.remove('on'); const b = x.querySelector('[aria-expanded]'); if (b) b.setAttribute('aria-expanded', 'false'); } }
    const li = day.querySelector(`[data-k="${CSS.escape(k)}"]`), c = find(k); if (!li || !c) return;
    const ex = li.querySelector('.dy-ex'); if (open && !ex.firstElementChild.childNodes.length) { const t = document.createElement('template'); t.innerHTML = row(c).trim(); ex.firstElementChild.innerHTML = t.content.querySelector('.dy-ex>div').innerHTML; }
    ex.offsetHeight; ex.classList.toggle('on', !!open); li.querySelector('.dy-t,.dy-i').setAttribute('aria-expanded', String(!!open)); seen['dy-one'] = seen['dy-next'] = seen['dy-rest'] = '';
  }

  /* drag a row by its grip */
  day.addEventListener('pointerdown', e => {
    const g = e.target.closest('.dy-grip'); if (!g || e.button) return; e.preventDefault();
    const li = g.closest('.dy-row'), ul = li.parentElement, y0 = e.clientY; let base = li.offsetTop; li.setPointerCapture(e.pointerId); li.classList.add('drag');
    const move = v => {
      li.style.transform = `translateY(${v.clientY - y0 - (li.offsetTop - base)}px)`; const r = li.getBoundingClientRect(), mid = r.top + r.height / 2;
      for (const o of ul.querySelectorAll('.dy-row')) { if (o === li) continue; const q = o.getBoundingClientRect(), up = o.offsetTop < li.offsetTop; if (up ? mid < q.top + q.height / 2 : mid > q.top + q.height / 2) { const all = [...ul.querySelectorAll('.dy-row')].filter(z => z !== li), t = new Map(all.map(z => [z, z.getBoundingClientRect().top])); up ? o.before(li) : o.after(li); li.style.transform = `translateY(${v.clientY - y0 - (li.offsetTop - base)}px)`; if (!calm()) all.forEach(z => { const d = t.get(z) - z.getBoundingClientRect().top; if (d) z.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 240, easing: EASE }); }); break; } }
    };
    const end = () => { li.removeEventListener('pointermove', move); li.removeEventListener('pointerup', end); li.removeEventListener('pointercancel', end); li.classList.remove('drag'); if (!calm()) li.animate([{ transform: li.style.transform || 'none' }, { transform: 'none' }], { duration: 220, easing: EASE }); li.style.transform = ''; const keys = [V.list[0].key, ...[...ul.querySelectorAll('.dy-row')].map(z => z.dataset.k)]; if (keys.join() !== V.list.map(c => c.key).join()) { V.list = keys.map(k => V.list.find(c => c.key === k)); seen['dy-next'] = ''; send({ op: 'order', keys }); } };
    li.addEventListener('pointermove', move); li.addEventListener('pointerup', end); li.addEventListener('pointercancel', end);
  });

  /* keys */
  const mark = (n, quiet) => { at = n; day.querySelectorAll('.at').forEach(e => e.classList.remove('at')); const c = V.list[n], e = c && day.querySelector(`[data-k="${CSS.escape(c.key)}"]`); if (e) { e.classList.add('at'); if (!quiet) e.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); } };
  document.addEventListener('keydown', e => {
    if (root.hidden || view !== 'day' || !V || menu || document.querySelector('dialog[open],.modal:not([hidden])') || document.body.classList.contains('menu-open') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
    const k = e.key, l = k.toLowerCase(), c = V.list[at < 0 ? 0 : at], el = c && day.querySelector(`[data-k="${CSS.escape(c.key)}"]`), mod = e.metaKey || e.ctrlKey;
    if (mod && l === 'z' && lastUndo) { e.preventDefault(); return undo(); } if (mod) return;
    if (e.altKey && /^Arrow(Up|Down)$/.test(k) && at > -1) { e.preventDefault(); const to = at + (k === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= V.list.length) return; const keys = V.list.map(x => x.key); keys.splice(to, 0, keys.splice(at, 1)[0]); at = to; return void send({ op: 'order', keys }, () => { V.list = keys.map(x => V.list.find(y => y.key === x)); }); }
    if (e.altKey) return;
    if (k === '/') { e.preventDefault(); $('dy-q').focus(); } else if (l === 'j' || k === 'ArrowDown') { if (!V.list.length) return; e.preventDefault(); mark(Math.min(V.list.length - 1, at + 1)); } else if (l === 'k' || k === 'ArrowUp') { if (at < 0) return; e.preventDefault(); mark(Math.max(0, at - 1)); }
    else if (l === 't') { e.preventDefault(); timeMenu(day.querySelector('[data-a=time]')); } else if (l === 'z' && lastUndo) undo(); else if (k === '?') keys(); else if (k === 'Escape' && open) expand(open);
    else if (!c) return; else if (k === 'Enter' && at > -1 && !/^(BUTTON|A|SUMMARY)$/.test(document.activeElement.tagName)) { e.preventDefault(); expand(c.key); } else if (l === 's') { e.preventDefault(); el.querySelector('[data-a=start]') ? focusOn(c.key) : focusOn(c.key); } else if (l === 'x') { e.preventDefault(); finish(c.key, el.querySelector('.dy-tick')); } else if (l === 'p') later(c.key, add(V.today, 1)); else if (l === 'r') send({ op: 'swap', key: c.key }); else if (l === 'e') { e.preventDefault(); editor(c.key); }
  });
  day.addEventListener('keydown', e => { if (e.target.id === 'dy-q' && e.key === 'Escape') e.target.blur(); });

  /* ---------------- which part of the page ---------------- */
  const seg = $('dy-seg'), you = $('me-you');
  function show(v, quiet) {
    v = ['day', 'progress', 'you'].includes(v) ? v : 'day'; const same = v === view && showed; view = v; showed = true; root.dataset.view = v;
    day.hidden = v !== 'day'; prog.hidden = v !== 'progress'; you.hidden = v !== 'you'; seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    if (!quiet) { const h = v === 'day' ? '#me' : '#me=' + v; if (location.hash !== h) history.pushState(null, '', h); if (root.hidden) AeraShell.go('me'); if (!same) scrollTo(0, 0); }
    if (v === 'progress') progress(); else if (v === 'you') window.dispatchEvent(new Event('aera:you')); else if (V) draw();
  }
  seg.hidden = false; seg.onclick = e => { const b = e.target.closest('[data-v]'); if (b) show(b.dataset.v); };
  document.addEventListener('click', e => { if (e.target.closest('[data-tab=me],[data-go=me]') && !e.target.closest('#me')) show('day', true); });
  const fromHash = () => { const m = /^#me(?:=(\w+))?$/.exec(location.hash); if (m) show(m[1] || 'day', true); };
  addEventListener('hashchange', fromHash); addEventListener('popstate', fromHash);
  // Back on this page, or back at the computer: catch up with anything changed elsewhere. A new day always.
  const stale = ms => !root.hidden && view === 'day' && (Date.now() - fetched > ms || (V && V.today !== iso(new Date()) && Date.now() - fetched > 6e4));
  new MutationObserver(() => { if (stale(8000)) refresh(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !fc.open && stale(3e4)) refresh(); }); setInterval(() => { if (!document.hidden && !fc.open && !menu && !dlg.open && stale(3e5)) refresh(); }, 6e4);
  addEventListener('online', () => flush());

  const old = store.get('view'); if (old && old.today === iso(new Date())) { V = old; rev = old.rev; draw(); }
  show((/^#me=(\w+)/.exec(location.hash) || [])[1], true); if (queue.length) flush(); refresh();
  window.AeraToday = { show, refresh };
})();
