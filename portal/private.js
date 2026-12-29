/* Private: the owner's own screen. Team (roles, pay, shares, what everyone's
   on), North (the assistant in Compass) and Sign-ins.
   This file holds no private information and hiding the screen isn't what keeps
   it private: /portal/api/private refuses everyone else on the server. */
(() => {
  'use strict';
  const body = document.getElementById('own-body'), tabs = document.getElementById('own-tabs'), ME = AeraShell.me;
  if (!body || !ME || !(ME.owner || ME.unconfirmed)) return;
  const API = '/portal/api/private';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) });
  const gbp = n => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const pc = n => +n.toFixed(2) + '%';
  const add = (list, f = x => x) => list.reduce((n, x) => n + (f(x) || 0), 0);
  const say = msg => { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => t.classList.remove('show'), 2400); };
  const FACES = ['jack', 'toosh', 'vance'], first = n => String(n || '').trim().split(/\s+/)[0];
  const face = p => { const f = first(p.name).toLowerCase(); return p.onTeam && FACES.includes(f) ? `<img src="/assets/img/team/portrait-${f}.webp" alt="" width="42" height="52">` : `<span class="pt" aria-hidden="true">${esc(first(p.name).charAt(0))}</span>`; };

  let S = null, N = null, view = 'team', open = '', links = {}, asking = '', started = false;

  async function api(url, payload){
    const r = await fetch(url, { method: payload ? 'POST' : 'GET', headers: payload ? { 'Content-Type': 'application/json' } : undefined, body: payload && JSON.stringify(payload), keepalive: !!payload && /\.remove$/.test(payload.op) });
    if (r.status === 401){ location.reload(); throw new Error('signed out'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || d.error || 'That didn’t work');
    return d;
  }
  // Leave out a payment that was just deleted and can still be undone.
  const take = d => { d.people.forEach(p => { p.payments = p.payments.filter(x => !AeraShell.gone.has(x.id)); p.docs = p.docs.filter(x => !AeraShell.gone.has(x.id)); }); S = d; };
  async function op(payload, msg){
    try { take(await api(API, payload)); paint(); if (msg) say(msg); return true; } catch (e) { say(e.message); return false; }
  }

  /* ---------------- team ---------------- */
  const paidThis = (p, n) => add(p.payments.filter(x => x.paid && x.date.slice(0, n) === today().slice(0, n)), x => x.amount);
  const owed = p => add(p.payments.filter(x => !x.paid), x => x.amount);
  // Aera's cream, golds and bronzes, one each. Neighbours on the ring step between light
  // and dark, so they stay apart without borrowing colours from outside the brand.
  const HUES = ['#EADFCD', '#C29A5B', '#8A5F38', '#D8C09A', '#A67843'], hue = p => HUES[S.people.filter(x => x.share > 0).indexOf(p)] || '#a0968a';
  const count = (n, f) => `<span data-n="${n}" data-f="${f}">${f === 'gbp' ? gbp(n) : pc(n)}</span>`;
  function ringHtml(given, agreed, rest){
    const held = S.people.filter(p => p.share > 0), all = Math.max(100, given), left = Math.max(0, 100 - given), over = given > 100;
    let at = 0;
    const arcs = held.map(p => { const v = p.share / all * 100, gap = held.length > 1 || left ? Math.min(.6, v / 3) : 0, o = `<circle data-arc="${esc(p.id)}" class="${p.shareState === 'Agreed' ? '' : 'soon'}" cx="160" cy="160" r="132" pathLength="100" stroke="${hue(p)}" style="--v:${(v - gap).toFixed(3)};--o:${(-at - gap / 2).toFixed(3)};--d:${(at / 100).toFixed(3)}s"/>`; at += v; return o; }).join('');
    const words = !given ? 'No shares written down yet. Open someone below to add theirs.' : over ? `<span class="late">These add up to ${pc(given)}, which is more than there is.</span>` : rest ? `${pc(agreed)} agreed, ${pc(rest)} still to agree. A thin line means not agreed yet.` : 'All of these are agreed.';
    return `<section class="own-share" aria-label="Shares"><h3>Shares</h3><div class="own-pie"><div class="own-ring">
        <svg viewBox="0 0 320 320" aria-hidden="true"><circle class="bed" cx="160" cy="160" r="132"/>${arcs}</svg>
        <div class="own-mid" aria-live="polite" data-rest="${esc(over ? pc(given) : pc(left))}"><b>${count(over ? given : left, 'pc')}</b><span>${over ? 'written down' : 'not given out'}</span></div></div>
      <div class="own-key">${held.map(p => `<button type="button" data-hold="${esc(p.id)}"><i style="--c:${hue(p)}"${p.shareState === 'Agreed' ? '' : ' class="soon"'}></i><span>${esc(p.name)}<small>${p.shareState || 'Not agreed'}</small></span><b>${count(p.share, 'pc')}</b></button>`).join('')}<p>${words}</p></div></div></section>`;
  }
  function paidHtml(due){
    const now = today(), months = [5, 4, 3, 2, 1, 0].map(n => { const d = new Date(+now.slice(0, 4), +now.slice(5, 7) - 1 - n, 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
    const cols = months.map(m => { const who = S.people.map(p => [p.name, add(p.payments.filter(x => x.paid && x.date.slice(0, 7) === m), x => x.amount)]).filter(x => x[1]); return { m, who, sum: add(who, x => x[1]) }; });
    const top = Math.max(...cols.map(c => c.sum), 1), any = cols.some(c => c.sum), name = (m, o) => new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: o });
    return `<section class="own-paid" aria-label="Paid out"><h3>Paid out</h3><p class="own-big"><b>${count(cols[5].sum, 'gbp')}</b> this month${due ? `, with ${gbp(due)} still owed` : ''}</p>
      ${any ? `<div class="own-cols6">${cols.map((c, i) => `<div tabindex="0" style="--h:${(c.sum / top).toFixed(4)};--i:${i}" aria-label="${name(c.m, 'long')}: ${gbp(c.sum)}"><div class="bar">${c.sum ? `<em>${gbp(c.sum)}</em>` : ''}<i></i></div><small>${name(c.m, 'short')}</small>${c.who.length ? `<div class="tip"><b>${name(c.m, 'long')}</b>${c.who.map(x => `<span>${esc(x[0])}<em>${gbp(x[1])}</em></span>`).join('')}</div>` : ''}</div>`).join('')}</div>`
        : '<p class="quiet">Payments you write down for people show here, month by month.</p>'}</section>`;
  }
  // Numbers count up once, when the page opens. Not on every save.
  function play(){
    body.classList.remove('play'); void body.offsetWidth; body.classList.add('play'); clearTimeout(play.t); play.t = setTimeout(() => body.classList.remove('play'), 3200);
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const els = [...body.querySelectorAll('[data-n]')], t0 = performance.now();
    (function tick(t){ const k = Math.min(1, Math.max(0, (t - t0) / 1500)), e = 1 - (1 - k) ** 4;
      els.forEach(x => { const n = +x.dataset.n, v = k === 1 ? n : n % 1 ? Math.round(n * e * 10) / 10 : Math.round(n * e); x.textContent = x.dataset.f === 'gbp' ? gbp(v) : pc(v); });
      if (k < 1) requestAnimationFrame(tick); })(t0);
  }
  // Point at someone, on the ring or beside it, and the middle shows theirs.
  function hold(id){
    const mid = body.querySelector('.own-mid'), box = body.querySelector('.own-share'); if (!mid) return;
    const p = S.people.find(x => x.id === id); box.classList.toggle('held', !!p);
    box.querySelectorAll('[data-arc],[data-hold]').forEach(x => x.classList.toggle('on', !!p && (x.dataset.arc || x.dataset.hold) === id));
    const over = add(S.people, x => x.share) > 100;
    mid.innerHTML = p ? `<b>${pc(p.share)}</b><span>${esc(first(p.name))}</span>` : `<b>${mid.dataset.rest}</b><span>${over ? 'written down' : 'not given out'}</span>`;
  }
  const over = e => { const x = e.target.closest && e.target.closest('[data-arc],[data-hold]'), id = x ? x.dataset.arc || x.dataset.hold : ''; if (id !== hold.id && view === 'team'){ hold.id = id; hold(id); } };
  body.addEventListener('pointerover', over); body.addEventListener('focusin', over); body.addEventListener('pointerleave', () => { if (hold.id){ hold.id = ''; hold(''); } });

  function teamHtml(){
    const by = st => add(S.people.filter(p => p.shareState === st), p => p.share), given = add(S.people, p => p.share), agreed = by('Agreed'), rest = given - agreed;
    const due = add(S.people, owed);
    return `<div class="own-top">${ringHtml(given, agreed, rest)}${paidHtml(due)}</div>
      <div class="own-line hd" aria-hidden="true"><span>Person</span><span>Role</span><span>Earning</span><span>Share</span><span>Working on</span><span style="visibility:hidden" class="btn ghost sm">Close</span></div>
      ${S.people.map(rowHtml).join('')}
      <form class="own-add" data-form="add"><input name="name" maxlength="60" placeholder="Someone who isn’t on the team" aria-label="Name" required><button class="btn ghost sm">Add person</button></form>`;
  }
  const unset = t => `<span class="unset">${t}</span>`;
  function rowHtml(p){
    const now = [...p.tasks.map(t => `<div${t.late ? ' class="late"' : ''}>${esc(t.text)} <small style="display:inline">${esc(t.late ? 'late, ' + day(t.date) : day(t.date))}</small></div>`), ...p.todos.map(t => `<div>${esc(t)}</div>`)];
    const year = paidThis(p, 4), due = owed(p), isOpen = open === p.id;
    return `<div class="own-row" data-id="${esc(p.id)}"><div class="own-line">
        <div class="own-who">${face(p)}<div><b>${esc(p.name)}</b><small>${p.onTeam ? esc(p.weekRole) : 'Not on the team'}</small></div></div>
        <div><span class="lab">Role</span>${p.role ? esc(p.role) : unset('Not set')}</div>
        <div><span class="lab">Earning</span>${p.pay ? `${esc(p.pay)}<small>${p.payState || 'Not agreed'}</small>` : unset('Not set')}${year || due ? `<small>${[year ? gbp(year) + ' paid this year' : '', due ? gbp(due) + ' owed' : ''].filter(Boolean).join(', ')}</small>` : ''}</div>
        <div><span class="lab">Share</span>${p.share !== null ? `<span class="share"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13"/><circle cx="16" cy="16" r="13" pathLength="100" stroke="${hue(p)}" stroke-dasharray="${Math.min(100, p.share)} 100"/></svg>${pc(p.share)}</span><small>${p.shareState || 'Not agreed'}</small>` : unset('Not set')}</div>
        <div class="now"><span class="lab">Working on</span>${now.slice(0, 3).join('') || unset(p.onTeam ? 'Nothing on the Week' : '')}${now.length > 3 ? `<small>and ${now.length - 3} more</small>` : ''}</div>
        <button type="button" class="btn ghost sm" data-open aria-expanded="${isOpen}" aria-label="${isOpen ? 'Close' : 'Open'} ${esc(p.name)}">${isOpen ? 'Close' : 'Open'}</button>
      </div>${isOpen ? openHtml(p) : ''}</div>`;
  }
  const pick = (name, v, label) => `<select name="${name}" aria-label="${label}">${[['', 'Not agreed'], ['Proposed', 'Proposed'], ['Agreed', 'Agreed']].map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  function openHtml(p){
    const x = 'own-' + p.id;
    return `<div class="own-open">
      <form class="own-form" data-form="person" autocomplete="off">
        <h3>Role and terms</h3>
        <label for="${x}-r">Role</label><input id="${x}-r" name="role" maxlength="80" value="${esc(p.role)}">
        <label for="${x}-d">What they’re responsible for</label><textarea id="${x}-d" name="does" maxlength="600">${esc(p.does)}</textarea>
        <label for="${x}-p">What they earn</label><div class="own-two"><input id="${x}-p" name="pay" maxlength="200" placeholder="A day rate, a cut of each job…" value="${esc(p.pay)}">${pick('payState', p.payState, 'Is the pay agreed?')}</div>
        <label for="${x}-s">Share of the company, %</label><div class="own-two"><input id="${x}-s" name="share" inputmode="decimal" value="${p.share ?? ''}">${pick('shareState', p.shareState, 'Is the share agreed?')}</div>
        <label for="${x}-n">Your notes</label><textarea id="${x}-n" name="notes" maxlength="2000">${esc(p.notes)}</textarea>
        <div class="foot"><button class="btn sm">Save</button>${p.onTeam ? '' : '<button type="button" class="linkbtn" data-removeperson>Remove from here</button>'}</div>
      </form>
      <div><h3>Documents</h3>
        ${p.docs.map(d => `<div class="own-doc" data-doc="${esc(d.id)}"><div><a href="${API}?doc=${encodeURIComponent(d.id)}&amp;id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc(d.name)}</a><small>Added ${esc(day(d.added))}</small></div>
          <button type="button" class="linkbtn" data-deldoc aria-label="Delete ${esc(d.name)}">Delete</button></div>`).join('') || '<p class="quiet">None yet.</p>'}
        <div class="own-adddoc"><input type="file" accept="application/pdf,.pdf" data-file hidden aria-label="PDF for ${esc(p.name)}"><button type="button" class="btn ghost sm" data-adddoc>Add a PDF</button><small>Only you can open these.</small></div>
        <h3>Payments</h3>
        ${p.payments.map(y => `<div class="own-pay" data-pay="${esc(y.id)}"><div>${gbp(y.amount)}${y.what ? ', ' + esc(y.what) : ''}<small>${esc(day(y.date))}</small></div>
          <label class="own-check"><input type="checkbox" data-paid${y.paid ? ' checked' : ''}> Paid</label><button type="button" class="linkbtn" data-delpay>Delete</button></div>`).join('') || '<p class="quiet">None written down.</p>'}
        <form class="own-addpay" data-form="pay"><input name="amount" inputmode="decimal" placeholder="£" aria-label="Amount in pounds" required><input name="what" maxlength="120" placeholder="What for" aria-label="What for"><input name="date" type="date" value="${today()}" aria-label="Date">
          <div class="foot"><label class="own-check"><input type="checkbox" name="paid" checked> Already paid</label><button class="btn ghost sm">Add payment</button></div></form>
        ${p.onTeam ? `<h3>Working on</h3><ul class="own-list">${[...p.tasks.map(t => `<li${t.late ? ' class="late"' : ''}>${esc(t.text)}<small>${esc(day(t.date))}, ${esc(t.status.toLowerCase())}</small></li>`), ...p.todos.map(t => `<li>${esc(t)}<small>From a meeting</small></li>`),
          ...p.jobs.map(j => `<li><button type="button" class="linkbtn" data-openjob="${esc(j.id)}">${esc(j.client)}</button><small>On this job, ${esc(j.status.toLowerCase())}</small></li>`)].join('') || '<li class="quiet">Nothing at the moment.</li>'}</ul>` : ''}
      </div></div>`;
  }

  /* ---------------- North ---------------- */
  const compassLink = '<a class="linkbtn" target="_blank" rel="noopener" href="COMPASS">Open Compass</a>';
  function northHtml(){
    if (!N) return '<p class="quiet">Asking North…</p>';
    const c = esc(N.compass);
    if (!N.on) return `<div class="own-gate"><p>${N.error ? esc(N.error) + ' ' : ''}Connect North to see what’s waiting on you and talk to it here. Compass will ask you to confirm, then bring you back.</p><button type="button" class="btn" data-connect>Connect North</button></div>`;
    if (N.error) return `<div class="own-gate"><p>${esc(N.error)}</p><button type="button" class="btn ghost" data-again>Try again</button></div>`;
    const li = (a, b) => `<li>${esc(a)}${b ? `<small>${esc(b)}</small>` : ''}</li>`, list = (x, none) => x.length ? `<ul class="own-list">${x.join('')}</ul>` : `<p class="quiet">${none}</p>`;
    return `<div class="own-cols"><div><h3>Talk to North</h3>
        <div class="own-chat" id="own-chat" aria-live="polite">${N.thread.map(m => `<p${m.role === 'user' ? ' class="you"' : ''}>${esc(m.content)}</p>`).join('') || '<p class="quiet">Ask about your day, a client or what to do next.</p>'}${asking ? `<p class="you">${esc(asking)}</p><p class="quiet">North is thinking…</p>` : ''}</div>
        <form data-form="ask"><textarea name="message" maxlength="4000" placeholder="Message North" aria-label="Message North" required></textarea><div class="foot" style="margin-top:10px"><button class="btn sm"${asking ? ' disabled' : ''}>Send</button></div></form></div>
      <div><h3>Waiting on you</h3>${list(N.waiting.map(w => li(w.title, w.body)), 'Nothing.')}${N.waiting.length ? `<p class="quiet">Approve or answer these in Compass.</p>` : ''}
        <h3>Latest from North</h3>${list(N.messages.slice(0, 5).map(m => li(m.title, m.short)), 'No messages yet.')}
        <h3>Keeping an eye on</h3>${list(N.following.slice(0, 8).map(w => li(w.text, w.until ? 'Until ' + day(w.until) : '')), 'Nothing at the moment.')}
        <p style="margin-top:18px;display:flex;gap:20px">${compassLink.replace('COMPASS', c)}<button type="button" class="linkbtn" data-disconnect>Disconnect North</button></p></div></div>`;
  }
  async function loadNorth(){
    try { N = await api(API + '?north=1'); } catch (e) { N = { on: true, error: e.message, compass: '' }; }
    paint();
  }

  /* ---------------- sign-ins ---------------- */
  function signHtml(){
    return `<p class="sum">Make someone a link and send it to them yourself. They choose their own passcode, and the portal remembers them on that device. Links work once, for a week.</p>
      ${S.people.filter(p => p.onTeam).map(p => { const me = p.id === S.owner; return `<div class="own-sign" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><span>${me ? 'You' : p.signIn ? 'Has a sign-in' : 'No sign-in yet'}</span>
        ${me ? '<span></span><span></span>' : `<button type="button" class="btn ghost sm" data-link>${p.signIn ? 'New passcode link' : 'Make a link'}</button>${p.signIn ? '<button type="button" class="linkbtn" data-unsign>Remove</button>' : '<span></span>'}`}
        ${links[p.id] ? `<div class="own-link"><input readonly value="${esc(links[p.id])}" aria-label="Link for ${esc(p.name)}"><button type="button" class="btn sm" data-copylink>Copy</button><small>Only send this to ${esc(first(p.name))}. Whoever opens it can sign in as them.</small></div>` : ''}</div>`; }).join('')}
      <div class="own-only"><label class="own-check"><input type="checkbox" data-ownonly${S.ownOnly ? ' checked' : ''}> Everyone has to use their own sign-in</label>
        <p>Turns off the shared team password. Do this once everyone above has a sign-in. Until then they can still get in with the team password, but they won’t have their own page.</p></div>`;
  }

  /* ---------------- painting and wiring ---------------- */
  function paint(){
    if (!S) return;
    tabs.hidden = false;
    tabs.innerHTML = [['team', 'Team'], ['north', 'North'], ['signins', 'Sign-ins']].map(([k, n]) => `<button type="button" data-v="${k}" aria-pressed="${k === view}">${n}</button>`).join('');
    const typed = view === 'north' && body.querySelector('[data-form=ask] textarea');
    const draft = typed ? typed.value : '';
    body.innerHTML = view === 'team' ? '<div data-now></div>' + teamHtml() : view === 'north' ? northHtml() : signHtml();
    if (view === 'team' && window.AeraNow) AeraNow.fill(body);   // what everyone's on, from now.js
    const chat = document.getElementById('own-chat'); if (chat) chat.scrollTop = chat.scrollHeight;
    if (draft){ const t = body.querySelector('[data-form=ask] textarea'); if (t) t.value = draft; }
  }
  const show = v => { view = v; paint(); play(); if (v === 'north') loadNorth(); };
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) show(b.dataset.v); });
  const person = el => S.people.find(p => p.id === el.closest('[data-id]').dataset.id);

  body.addEventListener('click', async e => {
    const t = e.target, on = s => t.closest(s);
    if (on('[data-hold]')){ open = on('[data-hold]').dataset.hold; paint(); body.querySelector(`[data-id="${CSS.escape(open)}"]`).scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); return; }
    if (on('[data-open]')){ const id = person(t).id; open = open === id ? '' : id; paint(); body.querySelector(`[data-id="${CSS.escape(id)}"] [data-open]`).focus(); return; }
    if (on('[data-delpay]')){
      const p = person(t), y = p.payments.find(x => x.id === t.closest('[data-pay]').dataset.pay), at = p.payments.indexOf(y);
      p.payments.splice(at, 1); paint();
      return AeraShell.remove({ id: y.id, name: `${gbp(y.amount)} payment`, run: () => api(API, { op: 'pay.remove', id: p.id, payId: y.id }),
        back: failed => { const q = S.people.find(x => x.id === p.id); if (q && !q.payments.some(x => x.id === y.id)) q.payments.splice(at, 0, y); paint(); say(failed ? 'Couldn’t delete that' : 'It’s back'); } });
    }
    if (on('[data-adddoc]')){ t.closest('.own-adddoc').querySelector('[data-file]').click(); return; }
    if (on('[data-deldoc]')){
      const p = person(t), d = p.docs.find(x => x.id === t.closest('[data-doc]').dataset.doc), at = p.docs.indexOf(d);
      p.docs.splice(at, 1); paint();
      return AeraShell.remove({ id: d.id, name: d.name, run: () => api(API, { op: 'doc.remove', id: p.id, docId: d.id }),
        back: failed => { const q = S.people.find(x => x.id === p.id); if (q && !q.docs.some(x => x.id === d.id)) q.docs.splice(at, 0, d); paint(); say(failed ? 'Couldn’t delete that' : 'It’s back'); } });
    }
    if (on('[data-removeperson]')){ const p = person(t); if (confirm(`Remove ${p.name}, with their terms, documents and payments?`)) op({ op: 'person.remove', id: p.id }, 'Removed'); return; }
    if (on('[data-link]')){ const id = person(t).id; try { links[id] = (await api(API, { op: 'signin.link', id })).link; paint(); } catch (x) { say(x.message); } return; }
    if (on('[data-copylink]')){ const i = t.previousElementSibling; try { await navigator.clipboard.writeText(i.value); say('Copied'); } catch { i.select(); say('Press copy on your keyboard'); } return; }
    if (on('[data-unsign]')){ const p = person(t); if (confirm(`Remove ${p.name}’s sign-in? They’ll be signed out everywhere.`)){ delete links[p.id]; op({ op: 'signin.remove', id: p.id }, 'Sign-in removed'); } return; }
    if (on('[data-connect]')){ location.href = `${N.compass}/portal-link?to=${encodeURIComponent(location.origin)}`; return; }
    if (on('[data-again]')){ N = null; paint(); return loadNorth(); }
    if (on('[data-disconnect]')){ try { await api(API, { op: 'north.off' }); } catch (x) { say(x.message); } return loadNorth(); }
  });
  body.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches('[data-file]') && t.files[0]){
      const f = t.files[0], id = person(t).id, b = t.parentNode.querySelector('[data-adddoc]');
      if (f.size > 10 * 1024 * 1024){ t.value = ''; return say('That file is over 10 MB'); }
      b.disabled = true; b.textContent = 'Adding…';
      try {
        const r = await fetch(`${API}?doc=${encodeURIComponent(f.name)}&id=${encodeURIComponent(id)}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: f });
        if (r.status === 401){ location.reload(); return; }
        const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || d.error || 'That didn’t upload');
        take(d); paint(); say('Document added');
      } catch (x) { say(x.message); b.disabled = false; b.textContent = 'Add a PDF'; t.value = ''; }
      return;
    }
    if (t.matches('[data-paid]')) op({ op: 'pay.set', id: person(t).id, payId: t.closest('[data-pay]').dataset.pay, paid: t.checked });
    if (t.matches('[data-ownonly]') && !await op({ op: 'signin.ownonly', on: t.checked }, t.checked ? 'The team password is off' : 'The team password works again')) t.checked = !t.checked;
  });
  body.addEventListener('submit', async e => {
    const f = e.target, kind = f.dataset.form; if (!kind) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    if (kind === 'add') return op({ op: 'person.add', name: v.name }, `${v.name} added`);
    if (kind === 'person'){
      if (v.share.trim() && !(parseFloat(v.share) >= 0 && parseFloat(v.share) <= 100)) return say('A share is a number from 0 to 100');
      return op({ op: 'person.save', id: person(f).id, ...v }, 'Saved');
    }
    if (kind === 'pay') return op({ op: 'pay.add', id: person(f).id, ...v, paid: !!v.paid }, 'Payment added');
    if (kind === 'ask'){
      if (asking || !v.message.trim()) return;
      asking = v.message.trim(); f.reset(); paint();
      try { const r = await api(API, { op: 'north.ask', message: asking }); N.thread.push({ role: 'user', content: asking }, { role: 'assistant', content: r.reply }); asking = ''; paint(); }
      catch (x) { const m = asking; asking = ''; paint(); const box = body.querySelector('[data-form=ask] textarea'); if (box) box.value = m; say(x.message); }
    }
  });

  async function start(){
    if (started) return; started = true;
    if (!ME.owner){
      // Signed in with a passcode that wasn't set from the owner's email (an old Calls one).
      body.innerHTML = '<form class="own-gate" method="POST" action="/portal/signin"><p>One more step before this opens. We’ll email you a link to choose a new passcode, so the portal knows it’s you and not someone who was given your old one.</p><input type="hidden" name="how" value="email"><button class="btn">Email me the link</button></form>';
      return;
    }
    const token = AeraShell.takeNorth();
    if (token){ view = 'north'; try { await api(API, { op: 'north.link', token }); say('North is connected'); } catch (x) { say(x.message); } }
    try { take(await api(API)); } catch (x) { started = false; body.innerHTML = `<p class="quiet">${esc(x.message)}</p>`; return; }
    show(view);
  }
  document.querySelector('nav.tabs [data-tab="private"]').addEventListener('click', start);
  if (location.hash === '#private') start();
  // Coming back to the screen plays it again.
  const sec = document.getElementById('private');
  new MutationObserver(() => { if (!sec.hidden && S) play(); }).observe(sec, { attributes: true, attributeFilter: ['hidden'] });
})();
