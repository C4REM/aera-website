/* North for the team: the tour the first time you sign in, and Ask North.
   This North knows the portal and your own work, nothing from Jack's Compass
   (see /portal/api/north). Used by /portal/ and /portal/assistant/; the tour
   only runs on /portal/, because it walks through its screens. */
window.AeraNorth = (() => {
  'use strict';
  const ME = AeraShell.me; if (!ME) return null;
  const API = '/portal/api/north', portal = !!document.getElementById('around');
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const first = String(ME.name).trim().split(/\s+/)[0], phone = () => innerWidth <= 900;
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  // The needle is North's face: it turns towards whatever is being talked about.
  const needle = '<svg class="ndl" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22.5" fill="none" stroke="currentColor" stroke-opacity=".35"/><g><path d="M24 5l5 19h-10z" fill="#cdb083"/><path d="M24 43l5-19h-10z" fill="currentColor" fill-opacity=".35"/></g></svg>';
  async function call(url, body){
    const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body && JSON.stringify(body) });
    if (r.status === 401){ location.reload(); throw new Error('signed out'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'That didn’t work');
    return d;
  }

  /* ---------------- ask North ---------------- */
  let S = null, asking = '', draft = '', note = '';
  const box = document.createElement('dialog'); box.className = 'nq'; box.setAttribute('aria-labelledby', 'nq-h');
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tl nq-b'; btn.innerHTML = 'Ask North<i></i>';
  const SEEN = 'aera-north-seen';
  const seen = () => { try { return localStorage.getItem(SEEN) || ''; } catch { return ''; } };
  const waiting = () => S ? ME.owner ? S.questions.filter(q => !q.answer && q.from !== ME.id).length : S.questions.filter(q => q.answer && q.answered > seen()).length : 0;
  const badge = () => { const n = waiting(); btn.querySelector('i').textContent = n || ''; btn.setAttribute('aria-label', n ? `Ask North, ${n} ${ME.owner ? 'waiting for you' : 'new from Jack'}` : 'Ask North'); };
  const screen = () => { const s = [...document.querySelectorAll('section[data-screen]')].find(x => !x.hidden); return s ? s.id : 'leads'; };
  const START = { week: ['What should I do first?', 'How do I add work?'], me: ['What should I do first?', 'I’m stuck, what now?'], around: ['Who’s around right now?', 'What makes a good handover?'], jobs: ['What’s on a shoot sheet?', 'What jobs am I on?'],
    meetings: ['When’s my next meeting?', 'How do I share minutes?'], gear: ['How do I book kit?'], events: ['How do I add an event?', 'What events are coming up?'], leads: ['How do leads work?'], drafts: ['What can Drafts write?'] };
  const NAMES = { week: 'the Week', me: 'your page', around: 'Team now', jobs: 'Jobs', events: 'Events', money: 'Money', leads: 'Leads', meetings: 'Meetings', calls: 'Calls', gear: 'Kit', drafts: 'Drafts', resources: 'Resources', kit: 'Brand kit' };
  const who = id => { const d = window.AeraNow && AeraNow.data(), p = d && d.people.find(x => x.id === id); return p ? String(p.name).split(/\s+/)[0] : id; };
  function paint(){
    if (!box.open) return;
    const t = box.querySelector('textarea[name=message]'); if (t) draft = t.value;
    const at = document.activeElement && box.contains(document.activeElement) ? document.activeElement.name : '';
    const qs = S ? S.questions : [], open = ME.owner ? qs.filter(q => !q.answer && q.from !== ME.id) : [], own = qs.filter(q => q.from === ME.id && (!q.answer || Date.now() - Date.parse(q.answered) < 14 * 864e5));
    const asked = S && [...S.thread].reverse().find(m => m.role === 'user');
    box.innerHTML = `<header>${needle}<h2 id="nq-h">North</h2><button type="button" class="linkbtn" data-n="close">Close</button></header>
      <div class="nq-l" aria-live="polite">
        ${open.map(q => `<form class="nq-q" data-q="${esc(q.id)}"><p><b>${esc(who(q.from))} asked you</b></p><p>${esc(q.text)}</p><textarea name="text" maxlength="1500" required aria-label="Your answer to ${esc(who(q.from))}"></textarea><button class="btn sm">Answer</button></form>`).join('')}
        ${own.map(q => `<div class="nq-q"><p><b>You asked Jack</b></p><p>${esc(q.text)}</p>${q.answer ? `<p><b>Jack</b></p><p>${esc(q.answer)}</p>` : '<p class="quiet">No answer yet. It’ll show up here.</p>'}</div>`).join('')}
        ${!S ? '<p class="quiet">Loading…</p>' : S.thread.length || asking ? '' : `<p class="nq-hi">What do you need, ${esc(first)}?</p><p class="quiet">Ask how something works, what to do next, or for advice on a shoot or an edit. Nobody else sees this chat.</p>`}
        ${(S ? S.thread : []).map(m => `<div class="nq-m${m.role === 'user' ? ' you' : ''}"><p>${esc(m.content)}</p>${m.go && NAMES[m.go] ? `<button type="button" class="linkbtn" data-go="${esc(m.go)}">Open ${NAMES[m.go]}</button>` : ''}</div>`).join('')}
        ${asking ? `<div class="nq-m you"><p>${esc(asking)}</p></div><div class="nq-m think">${needle}<p class="quiet">North is thinking…</p></div>` : ''}
        ${S && !asking && !S.thread.length ? `<ul>${(START[screen()] || START.week).map(q => `<li><button type="button" class="linkbtn" data-ask="${esc(q)}">${esc(q)}</button></li>`).join('')}</ul>` : ''}
        ${note ? `<p class="quiet">${esc(note)}</p>` : ''}${S && !S.ready && ME.owner ? '<p class="quiet">Only you see this: North is answering from the portal’s own guide, so it can’t give advice yet. Add OPENAI_API_KEY in Cloudflare to switch the full answers on.</p>' : ''}</div>
      <form class="nq-f" data-ask-form><textarea name="message" maxlength="1500" placeholder="Ask North" aria-label="Ask North" rows="2" required>${esc(draft)}</textarea>
        <div><button class="btn sm"${asking ? ' disabled' : ''}>Ask</button>${ME.owner ? '' : `<button type="button" class="linkbtn" data-n="jack"${asked || draft.trim() ? '' : ' hidden'}>Send to Jack instead</button>`}${portal ? '<button type="button" class="linkbtn" data-n="tour">Show me round</button>' : ''}${S && S.thread.length ? '<button type="button" class="linkbtn" data-n="clear">Clear</button>' : ''}</div></form>`;
    const l = box.querySelector('.nq-l'); if (!open.length) l.scrollTop = l.scrollHeight;
    if (at === 'message' || !at) box.querySelector('[name=message]').focus({ preventScroll: true });
  }
  async function load(){ try { S = await call(API); badge(); window.dispatchEvent(new CustomEvent('aera:north')); } catch {} }
  async function open(){
    if (box.open) return; note = ''; box.showModal(); paint();
    await load(); paint();
    try { localStorage.setItem(SEEN, new Date().toISOString()); } catch {} badge();
  }
  async function ask(q){
    q = String(q).trim(); if (!q || asking) return;
    asking = q; draft = ''; note = ''; const t = box.querySelector('[name=message]'); if (t) t.value = ''; paint();
    try { const a = await call(API, { op: 'ask', message: q, screen: screen() }); S.thread.push({ role: 'user', content: q }, { role: 'assistant', content: a.text, go: a.go }); }
    catch (e) { note = e.message; const b = box.querySelector('[name=message]'); if (b) b.value = q; }
    asking = ''; paint();
  }
  box.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target;
    if ('askForm' in f.dataset) return ask(f.message.value);
    try { S = { ...S, ...await call(API, { op: 'answer', id: f.dataset.q, text: f.text.value }) }; note = 'Sent. They’ll see it when they open North.'; } catch (x) { note = x.message; }
    badge(); paint(); window.dispatchEvent(new CustomEvent('aera:north'));
  });
  box.addEventListener('input', e => { if (e.target.name === 'message'){ const j = box.querySelector('[data-n=jack]'); if (j && e.target.value.trim()) j.hidden = false; } });
  box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && e.target.name === 'message'){ e.preventDefault(); ask(e.target.value); } });
  box.addEventListener('click', async e => {
    if (e.target === box) return box.close();
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ask) return ask(b.dataset.ask);
    if (b.dataset.go){ box.close(); return b.dataset.go === 'leads' ? portal && (location.href = '/portal/assistant/') : AeraShell.go(b.dataset.go); }
    const n = b.dataset.n;
    if (n === 'close') box.close();
    if (n === 'tour'){ box.close(); tour(); }
    if (n === 'clear'){ try { S = { ...S, ...await call(API, { op: 'clear' }) }; } catch (x) { note = x.message; } paint(); }
    if (n === 'jack'){
      const t = box.querySelector('[name=message]'), last = [...S.thread].reverse().find(m => m.role === 'user'), text = t.value.trim() || (last ? last.content : ''); if (!text) return;
      b.disabled = true;
      try { S = { ...S, ...await call(API, { op: 'jack', text }) }; t.value = ''; note = 'Sent to Jack. The answer will show up here.'; } catch (x) { note = x.message; }
      paint();
    }
  });

  /* ---------------- the tour ----------------
     A light moves from one real part of the portal to the next, and the needle
     swings round to point at it. Skip works at any time, and it only starts by
     itself once per person, on whichever device they use first. */
  const stage = document.createElement('dialog'); stage.className = 'tour'; stage.setAttribute('aria-labelledby', 'tr-h'); stage.setAttribute('aria-describedby', 'tr-p');
  const DONE = 'aera-toured-' + ME.id, done = () => { try { return !!localStorage.getItem(DONE); } catch { return false; } };
  let at = 0, steps = [], angle = 0, turn = 0;
  const nav = id => phone() ? document.querySelector(`.bottom [data-go="${id}"]`) || document.querySelector('.bottom [data-go="more"]') : document.querySelector(`nav.tabs .pri [data-nav="${id}"]`) || $('morebtn');
  const plan = () => [
    { big: true, h: `Hello, ${first}. I’m North.`, p: 'I help the team find their way round, wherever they’re working from. Shall I show you the portal? It takes about a minute.', go: 'Show me round' },
    { big: true, h: 'Where are you working from?', p: 'Everyone here keeps their own hours. Set yours and the rest of the team can see when you’re around, in their own time.', form: true, go: 'Save and carry on' },
    { on: 'week', el: () => $('gridwrap'), h: 'This is the Week', p: 'Everything the team is working on. Your row has your name on it. Press a day to add work, and the round mark as you move it along.' },
    { on: 'week', el: () => { const w = $('now-week'); return w && w.offsetHeight ? w : nav('week'); }, h: 'Who’s around', p: 'Each person’s local time and what they’ve said they’re on. Nobody is tracked: it only changes when someone presses a button.' },
    { on: 'me', el: () => nav('me'), h: 'Your own page', p: 'Your work, your meetings and the jobs you’re on, without everyone else’s. Your photo, best work and goals live here too.' },
    { on: 'me', part: 'you', el: () => document.querySelector('#now-me .nx') || $('now-me'), h: 'Start here each day', p: 'This picks out what to do next. Press Start and the team can see you’re on it. If you’re stuck, say so here and Jack gets told.' },
    { on: 'me', part: 'you', el: () => $('me-work'), h: 'What’s ahead', p: 'Everything given to you, your meetings and shoots, and anything waiting on your answer.' },
    { on: 'around', el: () => document.querySelector('.tn') || $('around-body'), h: 'Everyone’s hours, in your time', p: 'The bars show when each person usually works, and the line is now. Use it to find a good time to talk.' },
    { on: 'around', el: () => document.querySelector('.ho') || $('around-body'), h: 'Pass it on', p: 'Finishing as someone else starts? Leave a handover. It’s waiting on their page when they sit down.' },
    { on: 'around', el: () => btn, h: 'And I’m always here', p: ME.owner ? 'Ask me how something works. When someone sends you a question, you answer it here.' : 'Ask me how something works, or for advice on a shoot or an edit. That chat is only yours. If I don’t know, you can send it to Jack.' },
    { big: true, last: true, h: 'That’s everything', p: '', go: 'Let’s go' }
  ];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const wordy = t => t.split(' ').map((w, i) => `<span style="--w:${i}">${esc(w)}</span>`).join(' ');
  function aim(){
    const s = steps[at]; if (!s || !stage.open) return;
    const light = stage.querySelector('.tr-light'), card = stage.querySelector('.tr-card'), W = innerWidth, H = innerHeight, el = !s.big && s.el();
    stage.classList.toggle('ctr', !el);
    if (!el){ Object.assign(light.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: 0, height: 0 }); card.style.cssText = ''; point(at === 0 ? 720 : 0, true); return; }
    const r = el.getBoundingClientRect(), g = 8, x0 = Math.max(6, r.left - g), y0 = Math.max(6, r.top - g), x1 = Math.min(W - 6, r.right + g), y1 = Math.min(H - 6, r.bottom + g);
    Object.assign(light.style, { left: x0 + 'px', top: y0 + 'px', width: Math.max(0, x1 - x0) + 'px', height: Math.max(0, y1 - y0) + 'px' });
    const c = card.offsetHeight, w = card.offsetWidth, m = phone() ? 14 : 24, mid = (x0 + x1) / 2;
    let left = Math.min(W - w - m, Math.max(m, mid - w / 2)), top;
    if (H - y1 > c + m + 16) top = y1 + 16; else if (y0 > c + m + 16) top = y0 - c - 16; else { top = H - c - m; if (W - w - m > x0) left = W - w - m; }   // no room either side: sit on the corner of it
    card.style.cssText = `left:${left}px;top:${top}px`;
    const nx = left + 46, ny = top + 46, tx = Math.min(x1, Math.max(x0, mid)), ty = Math.min(y1, Math.max(y0, (y0 + y1) / 2));
    point(Math.atan2(tx - nx, ny - ty) * 180 / Math.PI);
  }
  function point(deg, exact){
    if (exact) angle = deg; else { let d = (deg - angle) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; angle += d; }   // the short way round
    stage.style.setProperty('--n', angle + 'deg');
  }
  async function show(i){
    const mine = ++turn; at = i; const s = steps[i], card = stage.querySelector('.tr-card'), body = stage.querySelector('.tr-b');
    if (s.on && portal){
      const sec = $(s.on);
      if (s.on === 'me' && window.AeraToday) AeraToday.show(s.part || 'day');   // the owner's page has three parts
      if (sec.hidden){ AeraShell.go(s.on); await wait(calm.matches ? 60 : 420); if (mine !== turn) return; }
      const el = s.el(), r = el && el.getBoundingClientRect();
      if (el && !el.closest('.top,.bottom')) scrollTo({ top: Math.max(0, scrollY + r.top - (phone() ? 90 : 130)), behavior: 'instant' }); else scrollTo({ top: 0, behavior: 'instant' });
      await wait(60); if (mine !== turn) return;
    }
    const next = s.last && window.AeraNow && AeraNow.next();
    body.innerHTML = `<h2 id="tr-h" aria-label="${esc(s.h)}">${wordy(s.h)}</h2><p id="tr-p">${esc(s.last ? next ? `First up for you is ${AeraNow.title(next)}: ${AeraNow.why(next)}.` : 'There’s nothing waiting on you yet, so have a look round.' : s.p)}</p>${s.form ? AeraNow.hoursForm(AeraNow.data().people.find(p => p.id === ME.id), 'tr') : ''}
      <div class="tr-a">${s.form ? '' : `<button type="button" class="btn" data-t="next">${esc(s.last && next ? 'Start on it' : s.go || 'Next')}</button>`}${s.last ? next ? '<button type="button" class="linkbtn" data-t="end">Look round first</button>' : '' : `${i > 1 ? '<button type="button" class="linkbtn" data-t="back">Back</button>' : ''}<button type="button" class="linkbtn" data-t="${s.form ? 'next' : 'skip'}">${s.form ? 'Do this later' : i ? 'Skip the rest' : 'Not now'}</button>`}</div>`;
    if (s.form) body.querySelector('form .btn').textContent = s.go;
    stage.querySelector('.tr-n').style.setProperty('--p', i / (steps.length - 1));
    card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
    aim();
    (body.querySelector('[data-t=next].btn') || body.querySelector('select') || body.querySelector('button')).focus({ preventScroll: true });
  }
  function tour(){
    if (!portal || stage.open || !window.AeraNow || !AeraNow.data() || !AeraNow.data().people.some(p => p.id === ME.id)) return;
    steps = plan(); angle = 0;
    stage.innerHTML = `<div class="tr-light"></div><div class="tr-card">${needle}<div class="tr-b"></div><i class="tr-n" aria-hidden="true"></i></div>`;
    stage.classList.remove('out'); stage.showModal(); document.documentElement.classList.add('touring'); show(0);
  }
  async function end(home){
    turn++; document.documentElement.classList.remove('touring'); stage.classList.add('out');
    try { localStorage.setItem(DONE, '1'); } catch {}   // the server can take a minute to catch up, and a reload shouldn't start it again
    call('/portal/api/team', { op: 'toured' }).catch(() => {});
    await wait(calm.matches ? 0 : 350); if (stage.open) stage.close();
    if (home) AeraShell.go(home);
  }
  stage.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return; const t = b.dataset.t;
    if (t === 'back') return show(at - 1);
    if (t === 'skip') return end();
    if (t === 'end') return end('week');
    if (!steps[at].last) return show(at + 1);
    const n = AeraNow.next(); end(n ? 'me' : 'week'); if (n) AeraNow.start(n.id);
  });
  stage.addEventListener('submit', async e => { e.preventDefault(); e.stopPropagation(); if (await AeraNow.op(AeraNow.readHours(e.target), '')) show(at + 1); });
  stage.addEventListener('cancel', e => { e.preventDefault(); end(); });
  stage.addEventListener('keydown', e => {
    e.stopPropagation(); if (/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' && !steps[at].last && !steps[at].form) show(at + 1);
    if (e.key === 'ArrowLeft' && at > 0) show(at - 1);
  });
  let moved; addEventListener('resize', () => { clearTimeout(moved); moved = setTimeout(aim, 80); });

  /* ---------------- starting up ---------------- */
  document.body.append(box, stage);
  const acts = document.querySelector('.top .acts'); if (acts) acts.insertBefore(btn, acts.querySelector('[data-find]'));
  btn.onclick = open; badge(); load();
  setInterval(() => { if (!document.hidden && !box.open) load(); }, 180000);
  if (portal && window.AeraNow) (async () => {
    await AeraNow.ready; const d = AeraNow.data(); if (!d || d.toured || done()) return;
    for (let i = 0; i < 40 && (document.documentElement.classList.contains('aera-intro-open') || i < 3); i++) await wait(300);   // after the opening, and once the Week is drawn
    if (!document.querySelector('dialog[open]')) tour();
  })();
  return { open, tour, needs: () => ME.owner && S ? S.questions.filter(q => !q.answer && q.from !== ME.id).map(q => [1, 'Question', q.text, `${who(q.from)} asked you`, '<button type="button" class="btn ghost sm" data-fugo="north">Answer</button>']) : [] };
})();
