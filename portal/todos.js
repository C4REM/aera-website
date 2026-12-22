/* What's left to do after a meeting. One list sits on the meeting itself:
   to-dos that need someone first, then each person's. Pick a face to give one
   out, tick it, change its words or its date, all in place. portal/index.html
   calls AeraTodos.start() with the helpers both share, then mount() each time it
   draws a meeting. A to-do is an entry in that meeting's `actions`; the person's
   own page and their /todo/ link read the same entry, so giving one out here is
   all it takes.

   Nothing jumps: repaint() notes where everything was, draws the list again and
   slides each piece from its old place to its new one. */
window.AeraTodos = (() => {
  'use strict';
  const API = '/portal/api/meetings', MOVE = 520, HOLD = 750;   // HOLD: how long a ticked to-do waits before it leaves
  let P = null, box = null, meet = null, menu = null, showDone = false, showPoints = false;
  const lately = new Set();      // ticked a moment ago, still in their old place
  const waits = new Map();       // id -> the timer that lets it go
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const low = s => String(s || '').trim().toLowerCase(), first = s => String(s || '').trim().split(/\s+/)[0];
  const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
  const $ = q => box && box.querySelector(q);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

  /* ---------------- who and when ---------------- */
  const PHOTO = ['jack', 'toosh', 'vance'];
  const face = name => PHOTO.includes(low(first(name))) && !name.includes(',')
    ? `<img src="/assets/img/team/portrait-${low(first(name))}.webp" alt="" width="42" height="52">` : `<span class="pt" aria-hidden="true">${esc(first(name).charAt(0).toUpperCase() || '?')}</span>`;
  const member = name => P.members().find(m => low(first(m.name)) === low(first(name)));
  const there = () => P.split(meet.attendees).map(n => (member(n) || { name: n }).name);
  const others = () => P.members().map(m => m.name).filter(n => !there().some(t => low(first(t)) === low(first(n))));
  const known = a => a.owner.includes(',') ? a.owner : (member(a.owner) || { name: a.owner }).name;   // "Jack" and "Jack Careem" are one person
  const short = n => n.includes(',') ? n : first(n);
  const day = (s, o) => new Date(s + 'T12:00:00').toLocaleDateString('en-GB', o || { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const plus = n => { const d = new Date(P.today() + 'T12:00:00'); d.setDate(d.getDate() + n); return P.iso(d); };
  const late = a => !a.done && a.due && a.due < P.today();
  function when(a){
    if (!a.due) return ['Add a date', 'none'];
    if (late(a)) return ['Was due ' + day(a.due, { day: 'numeric', month: 'short' }), 'bad'];
    return a.due === P.today() ? ['Today', 'gold'] : a.due === plus(1) ? ['Tomorrow', ''] : [day(a.due), ''];
  }

  /* ---------------- drawing ---------------- */
  const left = m => (m.actions || []).filter(a => !a.done).length;
  const placed = a => a.done && !lately.has(a.id);   // in Done, rather than on its way there
  function points(){   // agenda points that are still open and aren't a to-do yet
    if (meet.date > P.today()) return [];
    const have = new Set(meet.actions.map(a => low(a.text)));
    return meet.agenda.flatMap(g => P.points(g.notes)).filter(p => !p.done && !have.has(low(p.text))).map(p => p.text);
  }
  function row(a){
    const [w, c] = when(a), quick = !a.owner && !a.done;
    return `<li class="tl-r${a.done ? ' done' : ''}${quick ? ' open' : ''}" data-k="${esc(a.id)}"><button type="button" class="ah-tick" data-tl="tick" aria-pressed="${a.done}" aria-label="${a.done ? 'Not done yet' : 'Mark as done'}: ${esc(a.text)}"><i></i></button>
      <div class="tl-x"><span class="tl-t" ${a.done ? '' : 'contenteditable="plaintext-only" role="textbox" aria-label="To-do" spellcheck="true" data-tledit'}>${esc(a.text)}</span></div>
      ${a.done ? `<span class="tl-by">${esc(short(known(a)))}</span>` : `<div class="tl-a">
        ${quick ? `<span class="tl-give">${there().slice(0, 5).map(n => `<button type="button" class="tl-f" data-tl="give" data-who="${esc(n)}" title="Give it to ${esc(first(n))}" aria-label="Give it to ${esc(first(n))}">${face(n)}</button>`).join('')}<button type="button" class="tl-m" data-tl="who" aria-haspopup="true">${there().length ? 'Someone else' : 'Choose who'}</button></span>` : ''}
        <button type="button" class="tl-w ${c}" data-tl="when" aria-haspopup="true">${esc(w)}</button>
        ${quick ? '' : `<button type="button" class="tl-f" data-tl="who" aria-haspopup="true" title="Give it to someone else" aria-label="${esc(short(known(a)))} has this. Give it to someone else">${face(known(a))}</button>`}
        <button type="button" class="tl-del" data-tl="del" aria-label="Delete: ${esc(a.text)}">×</button></div>`}</li>`;
  }
  const byDue = (a, b) => (a.due || '9').localeCompare(b.due || '9');
  function groups(){
    const open = meet.actions.filter(a => !placed(a)), out = [], order = [...(P.me ? [P.me.name] : []), ...there(), ...P.members().map(m => m.name)].map(n => low(first(n)));
    open.forEach(a => { const n = a.owner ? known(a) : '', k = low(short(n)); let g = out.find(x => x.k === k); if (!g) out.push(g = { k, n, list: [] }); g.list.push(a); });
    const at = g => g.k === '' ? -1 : order.includes(g.k) ? order.indexOf(g.k) : 99;
    return out.sort((a, b) => at(a) - at(b)).map(g => ({ ...g, list: g.list.sort(byDue) }));
  }
  function listHtml(){
    const done = meet.actions.filter(placed), pts = points();
    return groups().map(g => {
      const n = g.list.filter(a => !a.done).length, mine = P.me && g.k === low(first(P.me.name));
      return `<section class="tl-g${g.k ? '' : ' need'}"><h6 data-k="g:${esc(g.k)}">${g.k ? `<span class="tl-p">${face(g.n)}</span>${mine ? 'You' : esc(short(g.n))}<small>${n ? `${n} left` : 'All done'}</small>` : `Needs someone<small>Tap a face to give it to them</small>`}</h6><ul>${g.list.map(row).join('')}</ul></section>`;
    }).join('')
      + (pts.length ? `<section class="tl-g tl-pts"><h6 data-k="g:points"><button type="button" class="tl-fold" data-tl="points" aria-expanded="${showPoints}">${plural(pts.length, 'open point')} on the agenda</button></h6>${showPoints ? `<ul>${pts.map(t => `<li class="tl-pt" data-k="p:${esc(low(t))}"><span>${esc(t)}</span><button type="button" class="btn ghost sm" data-tl="point" data-text="${esc(t)}">Make it a to-do</button></li>`).join('')}</ul>` : ''}</section>` : '')
      + (done.length ? `<section class="tl-g tl-done"><h6 data-k="g:done"><button type="button" class="tl-fold" data-tl="done" aria-expanded="${showDone}">Done<b>${done.length}</b></button></h6>${showDone ? `<ul>${done.map(row).join('')}</ul>` : ''}</section>` : '');
  }
  function paintHead(){
    const all = meet.actions, n = left(meet), nobody = all.filter(a => !a.done && !a.owner).length, over = all.filter(late).length;
    const num = $('.tl-n'), word = !all.length ? '' : n ? String(n) : 'All';
    if (num.dataset.n !== word){
      const down = +word < +num.dataset.n || !n, was = num.firstElementChild;
      num.innerHTML = `<b>${word}</b>`;
      if (was && was.textContent && !still()){
        was.className = 'old'; num.append(was); const y = down ? 1 : -1, o = { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' };
        was.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-45 * y}%)`, opacity: 0 }], o).finished.catch(() => {}).then(() => was.remove());
        num.firstElementChild.animate([{ transform: `translateY(${45 * y}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], o);
      } else if (was) was.remove();
      num.dataset.n = word;
    }
    $('.tl-h h5').textContent = !all.length ? 'What’s left to do' : n ? 'left to do' : 'done';
    $('.tl-say').innerHTML = !all.length ? 'Nothing written down yet. Add the first one below.' : [`${all.length - n} of ${all.length} done`, nobody && `<b class="gold">${nobody} ${nobody === 1 ? 'needs' : 'need'} someone</b>`, over && `<b class="bad">${over} late</b>`].filter(Boolean).join('<i>,</i> ');
    const bar = $('.tl-bar'); bar.hidden = !all.length; bar.classList.toggle('all', !!all.length && !n);
    while (bar.children.length > all.length) bar.lastChild.remove();
    while (bar.children.length < all.length) bar.append(document.createElement('i'));
    [...bar.children].forEach((x, i) => x.classList.toggle('on', i < all.length - n));
  }
  const spots = el => new Map([...el.querySelectorAll('[data-k]')].map(x => [x.dataset.k, { x, r: x.getBoundingClientRect() }]));
  // Draws the list again and slides everything to where it now belongs. `went` says where a to-do that's no longer showing has gone.
  function repaint(went = {}, land){
    if (!box || !meet) return;
    shut(); paintHead();
    const el = $('.tl-list'), calm = still(), was = calm ? null : spots(el), top = el.getBoundingClientRect(), h0 = el.offsetHeight;
    const f = document.activeElement, held = f && el.contains(f) && f.closest('[data-k]'), what = held && f.dataset.tl;
    el.getAnimations().forEach(a => a.cancel());
    el.innerHTML = listHtml();
    if (held){ const li = el.querySelector(`[data-k="${CSS.escape(held.dataset.k)}"]`), t = li ? li.querySelector(`[data-tl="${what}"]`) || li.querySelector('button') : el.querySelector('button') || $('.tl-add input'); if (t) t.focus({ preventScroll: true }); }
    P.changed(meet);
    if (calm) return;
    const o = { duration: MOVE, easing: 'cubic-bezier(.3,.7,.1,1)' }, now = spots(el), h1 = el.offsetHeight;
    if (h0 !== h1) el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], o);   // what's under the list moves with it
    now.forEach(({ x, r }, k) => {
      const b = was.get(k); if (!b){ x.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { ...o, delay: 90, fill: 'backwards' }); }
      else { const dy = b.r.top - r.top; if (Math.abs(dy) > .5) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], o); }
      if (k === land) x.classList.add('land');
    });
    was.forEach(({ x, r }, k) => {
      if (now.has(k)) return;
      const to = now.get(went[k]), g = x.cloneNode(true);
      g.removeAttribute('data-k'); g.setAttribute('aria-hidden', 'true'); g.inert = true; g.classList.add('tl-gone');
      g.style.cssText = `top:${r.top - top.top}px;left:${r.left - top.left}px;width:${r.width}px;height:${r.height}px`;
      el.append(g);
      g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: to ? `translateY(${to.r.top - r.top}px)` : 'none' }], { ...o, duration: to ? MOVE : 220 }).finished.catch(() => {}).then(() => g.remove());
    });
  }

  /* ---------------- saving ----------------
     Only what changed is sent, so two people on one list don't undo each other.
     Storage can hand back a copy that's a few seconds old, so each save also
     repeats this page's other changes from the last minute and a half. */
  const recent = new Map();
  let queue = Promise.resolve();
  function save(m, { set = [], remove = [] }, back){
    const t = Date.now(), log = recent.get(m.id) || new Map(); recent.set(m.id, log);
    log.forEach((v, k) => { if (t - v.at > 9e4) log.delete(k); });
    set.forEach(s => log.set(s.id, { at: t, set: { ...(log.get(s.id) || {}).set, ...s } }));
    remove.forEach(id => log.set(id, { at: t }));
    const job = queue.then(() => P.api(API, 'POST', { op: 'todos', id: m.id, set: [...log.values()].map(v => v.set).filter(Boolean), remove: [...log].filter(([, v]) => !v.set).map(([k]) => k) }));
    queue = job.catch(() => {});
    return job.then(() => true, e => {
      [...set.map(s => s.id), ...remove].forEach(id => log.delete(id));
      if (back) back();
      if (box && meet === m) repaint(); else P.changed(m);
      P.toast(back ? 'That didn’t save, so it’s back as it was' : 'That didn’t save'); return false;
    });
  }
  // A list that has just been loaded may be older than what was changed here a moment ago.
  function fresh(list){
    list.forEach(m => {
      m.actions = (m.actions || []).filter(a => !AeraShell.gone.has(a.id));   // deleted, and can still be undone
      const log = recent.get(m.id); if (!log) return;
      log.forEach((v, id) => { if (Date.now() - v.at > 9e4) return; const a = m.actions.find(x => x.id === id);
        if (!v.set) m.actions = m.actions.filter(x => x !== a); else if (a) Object.assign(a, v.set); else if (v.set.text) m.actions.push({ owner: '', due: '', done: false, ...v.set }); }); });
    return list;
  }
  function change(a, to, land){
    const m = meet, was = {}; Object.keys(to).forEach(k => { was[k] = a[k]; });
    Object.assign(a, to); repaint({}, land && a.id);
    return save(m, { set: [{ id: a.id, ...to }] }, () => Object.assign(a, was));
  }
  function add(l){
    const m = meet, news = l.map(x => ({ id: crypto.randomUUID(), text: '', owner: '', due: '', done: false, ...x }));
    if (m.actions.length + news.length > 50){ P.toast('That’s as many to-dos as one meeting can hold'); return false; }
    m.actions.push(...news); repaint({}, news[0].id);
    save(m, { set: news }, () => { m.actions = m.actions.filter(a => !news.includes(a)); });
    return true;
  }
  function tick(a){
    const to = !a.done, m = meet, li = $(`[data-k="${CSS.escape(a.id)}"]`);
    clearTimeout(waits.get(a.id)); waits.delete(a.id);
    a.done = to; save(m, { set: [{ id: a.id, done: to }] }, () => { a.done = !to; lately.delete(a.id); });
    const inDone = li && li.closest('.tl-done');
    if (!to){ lately.delete(a.id); if (inDone) return repaint({}, a.id); }
    else { lately.add(a.id); waits.set(a.id, setTimeout(() => { waits.delete(a.id); settle(a, m); }, HOLD)); }
    // It ticks where it is first, then goes.
    if (li){ li.classList.toggle('done', to); const b = li.querySelector('.ah-tick'); b.setAttribute('aria-pressed', to); b.setAttribute('aria-label', `${to ? 'Not done yet' : 'Mark as done'}: ${a.text}`);
      const small = li.closest('.tl-g').querySelector('h6 small'), n = groups().find(g => g.list.includes(a)); if (small && n && n.k) small.textContent = (c => c ? `${c} left` : 'All done')(n.list.filter(x => !x.done).length); }
    paintHead(); P.changed(m);
  }
  function settle(a, m){
    if (box && meet === m && (box.contains(document.activeElement) && document.activeElement.matches('[data-tledit]') || menu)){ waits.set(a.id, setTimeout(() => { waits.delete(a.id); settle(a, m); }, HOLD)); return; }   // not while someone is typing or choosing
    lately.delete(a.id); if (meet === m) repaint({ [a.id]: 'g:done' });
  }
  function give(a, who){
    if (who === '*'){   // one each, so everyone ticks their own
      const all = there(), have = n => meet.actions.some(x => x !== a && low(x.text) === low(a.text) && low(first(x.owner)) === low(first(n)));
      const want = all.filter(n => !have(n)); if (!want.length) return P.toast('Everyone has this already');
      change(a, { owner: want[0] }, true);
      if (want.length > 1) add(want.slice(1).map(owner => ({ text: a.text, due: a.due, owner })));
      return P.toast('One each for ' + (all.length === 2 ? 'both of you' : `all ${all.length}`));
    }
    change(a, { owner: who }, true);
    P.toast(!who ? 'Nobody has this now' : P.me && low(first(who)) === low(first(P.me.name)) ? 'It’s on your page' : member(who) ? `Given to ${first(who)}. It’s on their page now` : `Given to ${first(who)}`);
  }

  /* ---------------- choosing who or when ---------------- */
  function shut(back){
    if (!menu) return; const { el, from } = menu; menu = null; el.remove();
    if (back && from.isConnected) from.focus({ preventScroll: true });
  }
  function open(kind, a, from){
    if (menu && menu.from === from) return shut(true);
    shut();
    const el = document.createElement('div'); el.className = 'tl-menu'; el.setAttribute('role', 'dialog');
    if (kind === 'who'){
      el.setAttribute('aria-label', 'Who’s doing it?');
      const cur = low(first(a.owner)), opt = n => `<button type="button" data-pick="${esc(n)}"${cur && cur === low(first(n)) ? ' aria-current="true"' : ''}><span class="tl-p">${face(n)}</span>${esc(first(n))}</button>`, rest = others();
      el.innerHTML = `<div>${there().map(opt).join('')}</div>${rest.length ? `<p>Wasn’t there</p><div>${rest.map(opt).join('')}</div>` : ''}<div class="tl-ex">${there().length > 1 ? '<button type="button" data-pick="*">Everyone who was there</button>' : ''}${a.owner ? '<button type="button" data-pick="">Nobody yet</button>' : ''}</div>`;
    } else {
      el.setAttribute('aria-label', 'When’s it due?');
      const dow = new Date(P.today() + 'T12:00:00').getDay(), fri = (5 - dow + 7) % 7, mon = (8 - dow) % 7 || 7;
      const opts = [['Today', 0], ['Tomorrow', 1], ...(fri > 1 ? [['Friday', fri]] : []), ...(mon > 1 ? [['Monday', mon]] : []), ['In two weeks', 14]].sort((x, y) => x[1] - y[1]);
      el.innerHTML = `<div>${opts.map(([l, n]) => `<button type="button" data-pick="${plus(n)}"${a.due === plus(n) ? ' aria-current="true"' : ''}>${l}<small>${day(plus(n), { day: 'numeric', month: 'short' })}</small></button>`).join('')}</div>
        <form><input aria-label="Another day" placeholder="Another day, like 5 Jan" autocomplete="off"><button class="btn sm">Set</button></form>${a.due ? '<div class="tl-ex"><button type="button" data-pick="">No date</button></div>' : ''}`;
    }
    menu = { el, from, a, kind }; box.append(el);
    const b = box.getBoundingClientRect(), f = from.getBoundingClientRect(), up = f.bottom + el.offsetHeight + 90 > innerHeight && f.top - el.offsetHeight > 80;
    el.style.left = Math.max(0, Math.min(f.right - b.left - el.offsetWidth, b.width - el.offsetWidth)) + 'px';
    el.style.top = (up ? f.top - b.top - el.offsetHeight - 6 : f.bottom - b.top + 6) + 'px'; el.classList.toggle('up', up);
    el.querySelector('[aria-current],button').focus({ preventScroll: true });
    const foot = matchMedia('(max-width:760px)').matches ? 84 : 16, under = el.getBoundingClientRect().bottom + foot - innerHeight;   // clear of the phone's menu bar
    if (under > 0) scrollBy({ top: under, behavior: still() ? 'auto' : 'smooth' });
  }
  function pick(v){ const { a, kind } = menu; shut(true); if (kind === 'who') give(a, v); else if (v !== a.due) change(a, { due: v }, true); }

  /* ---------------- adding one ----------------
     "Toosh: book the studio by Friday" is given to Toosh, due on Friday. */
  function read(raw){
    let text = raw.replace(/\s+/g, ' ').trim(), owner = '', due = '';
    const who = /^([\p{L}'’-]+)(?::| to | will | needs to )\s*(\S.*)$/iu.exec(text), m = who && [...there(), ...P.members().map(x => x.name)].find(n => low(first(n)) === low(who[1]));
    if (m){ owner = m; text = who[2]; }
    const by = /^(.*\S)\s+(?:(?:by|on|due)\s+(.{3,20})|(today|tomorrow))$/i.exec(text), d = by && P.parseDate(by[2] || by[3]);
    if (d){ due = d; text = by[1]; }
    return { text: (text.charAt(0).toUpperCase() + text.slice(1)).slice(0, 300), owner, due };
  }
  const HINT = 'Start with a name and end with a day, like “Toosh: book the studio by Friday”.';
  function hint(){
    const v = $('.tl-add input').value.trim(), q = v && read(v);
    $('.tl-add').classList.toggle('has', !!v);
    $('.tl-hint').textContent = q && (q.owner || q.due) ? [q.owner ? 'For ' + first(q.owner) : 'Needs someone', q.due ? 'by ' + day(q.due) : ''].filter(Boolean).join(', ') : HINT;
  }

  /* ---------------- on the page ---------------- */
  function mount(el, m){
    if (meet !== m){ if (!meet || meet.id !== m.id){ showDone = showPoints = false; } waits.forEach(clearTimeout); waits.clear(); lately.clear(); }
    const again = meet && meet.id === m.id;
    menu = null; meet = m; box = el; m.actions = m.actions || []; m.agenda = m.agenda || [];
    el.className = 'todos' + (again ? '' : ' in');
    el.innerHTML = `<div class="tl-h"><span class="tl-n" data-n=""></span><h5></h5></div><p class="tl-say" aria-live="polite"></p><div class="tl-bar" aria-hidden="true"></div>
      <div class="tl-list"></div>
      <form class="tl-add"><input maxlength="340" autocomplete="off" placeholder="Add a to-do" aria-label="Add a to-do"><button class="btn sm">Add</button></form><p class="tl-hint">${HINT}</p>`;
    paintHead(); $('.tl-list').innerHTML = listHtml();
  }
  const find = t => { const li = t.closest('[data-k]'); return li && meet.actions.find(a => a.id === li.dataset.k); };
  function start(helpers){
    P = helpers;
    const doc = P.root;
    doc.addEventListener('click', e => {
      if (!box || !box.contains(e.target)) return;
      const p = e.target.closest('.tl-menu [data-pick]'); if (p) return pick(p.dataset.pick);
      const b = e.target.closest('[data-tl]'); if (!b) return;
      const a = find(b), k = b.dataset.tl;
      if (k === 'done'){ showDone = !showDone; return repaint(); }
      if (k === 'points'){ showPoints = !showPoints; return repaint(); }
      if (k === 'point') return void add([{ text: b.dataset.text }]);
      if (!a) return;
      if (k === 'tick') return tick(a);
      if (k === 'give') return give(a, b.dataset.who);
      if (k === 'who' || k === 'when') return open(k, a, b);
      if (k === 'del'){ const m = meet; P.removeSoon({ list: () => m.actions, x: a, name: a.text.length > 40 ? 'To-do' : a.text, paint: () => { if (meet === m) repaint(); else P.changed(m); }, run: async () => { if (!await save(m, { remove: [a.id] })) throw new Error('not saved'); } }); }
    });
    doc.addEventListener('submit', e => {
      if (!box || !box.contains(e.target)) return;
      e.preventDefault(); e.stopImmediatePropagation();   // the minutes form listens here too
      const i = e.target.querySelector('input');
      if (e.target.closest('.tl-menu')){ const d = P.parseDate(i.value); if (d) return pick(d); P.toast('Try 5 Jan or Friday'); return i.focus(); }
      const q = read(i.value); if (!q.text) return i.focus();
      if (add([q])){ i.value = ''; hint(); } i.focus();
    }, true);
    doc.addEventListener('input', e => { if (box && e.target.closest('.tl-add')) hint(); });
    doc.addEventListener('keydown', e => {
      const t = e.target.closest('[data-tledit]'); if (!t) return;
      if (e.key === 'Enter'){ e.preventDefault(); t.blur(); }
      if (e.key === 'Escape'){ const a = find(t); if (a) t.textContent = a.text; t.blur(); }
    });
    doc.addEventListener('focusout', e => {
      const t = e.target.closest && e.target.closest('[data-tledit]'), a = t && t.isConnected && find(t); if (!a) return;
      const v = t.textContent.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!v){ t.textContent = a.text; return; }
      if (v !== a.text){ const m = meet, was = a.text; a.text = v; t.textContent = v; P.changed(m); save(m, { set: [{ id: a.id, text: v }] }, () => { a.text = was; }); }   // no redraw: they may be heading for a button
    });
    // Names and faces come from the team list, which can load after the meetings do.
    let team = '';
    addEventListener('aera:work', () => { const now = P.members().map(m => m.name).join(); if (now === team) return; team = now; if (box && box.isConnected && !box.contains(document.activeElement)) mount(box, meet); });
    document.addEventListener('pointerdown', e => { if (menu && !menu.el.contains(e.target) && !menu.from.contains(e.target)) shut(); });
    document.addEventListener('keydown', e => { if (menu && e.key === 'Escape'){ e.stopPropagation(); shut(true); } }, true);
  }
  // Ticked from somewhere else, such as your own page.
  function set(m, id, done){
    const a = m.actions.find(x => x.id === id); a.done = done;
    if (box && box.isConnected && meet === m) repaint();
    return save(m, { set: [{ id, done }] }, () => { a.done = !done; });
  }
  return { start, mount, left, set, fresh };
})();
