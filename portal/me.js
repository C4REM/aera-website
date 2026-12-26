/* Your own page: portrait, role, best work and goals. What's ahead of you (to
   do, meetings, waiting on you) sits right under your name and is drawn by
   paintMe() in index.html.

   Nobody has to fill it in to start: Jack, Toosh and Vance begin with what the
   public team page already says about them. The first change saves your own copy
   (KV 'profile:<you>'), which only you can open. */
(() => {
  'use strict';
  const ME = AeraShell.me, root = document.getElementById('me'), API = '/portal/api/me';
  if (!ME || !root) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = msg => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => t.classList.remove('show'), 2400); };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const W = '/assets/img/work/', T = '/assets/img/team/', MP = 'https://cdn.myportfolio.com/306f0dec-b99e-4a9e-a71a-768e23a6c7b5/';
  const w = (id, title, kind, pic, link) => ({ id, title, kind, pic, link });
  const START = {
    jack: { role: 'Founder, photographer and filmmaker', based: 'Leeds', photo: T + 'cast-jack.webp', about: 'Started with a camera and a lot of frames that missed.', work: [
      w('hs', 'Headspace', 'Short film, award winner', W + 'headspace/mirror.webp', '/headspace'),
      w('nf', 'Never Felt So Alone', 'Music video', W + 'nfsa-memory.webp', '/never-felt-so-alone'),
      w('wa', 'Warwick Application', 'Video application', W + 'warwick/asleep-hero.webp', '/warwick-application'),
      w('ig', 'I Feel Good', 'Short film', W + 'i-feel-good/poster.webp', '/i-feel-good'),
      w('ee', 'Eid Al Etihad Day', 'Commissioned film', W + 'eid-al-etihad/poster.webp', '/eid-al-etihad')] },
    toosh: { role: 'Photographer and videographer', based: 'Bournemouth', photo: T + 'cast-toosh.webp', about: 'Theatre, gigs, weddings and anything with a crowd and some energy in the room.', work: [
      w('fi', 'On Stage', 'Theatre', T + 'toosh/theatre-finale.jpg', '/on-stage'),
      w('lm', 'Live Music', 'Gig photography', W + 'live-music/music-06.webp', '/live-music'),
      w('os', 'On Set', 'Behind the scenes', T + 'toosh/set-clapperboard.jpg', '/on-set'),
      w('wd', 'At the altar', 'Wedding', T + 'toosh/wedding-altar.jpg', ''),
      w('so', 'Dragon tree, Socotra', 'Night photography', T + 'toosh/socotra-dragon-tree.jpg', '')] },
    vance: { role: 'Middle East lead, filmmaker and photographer', based: 'UAE', photo: T + 'cast-vance.webp', about: 'The reason Aera can work in the Gulf.', work: [
      w('rr', 'Rolls-Royce', 'Brand film, 2025', MP + '4e1dea05-cfeb-4ec8-8bbb-edff7475ac5f_rwc_0x157x1920x768x1920.jpg?h=6da19d20ea4eb957d336eb7de3dbc5bf', '/rolls-royce'),
      w('ki', 'KIA Motors', 'Brand film, 2024', MP + '16daea74-6710-467e-943d-5a01a1150467_rw_3840.jpg?h=7c2bac025a21c60797a1bfc4a38d48bf', '/kia-motors')] }
  };
  const first = String(ME.name).trim().split(/\s+/)[0], rest = String(ME.name).trim().split(/\s+/).slice(1).join(' ');
  let P = { role: '', based: '', about: '', photo: '', work: [], goals: [], ...(START[ME.id] || {}) };

  async function call(body, type){
    const r = await fetch(API, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': type || 'application/json' } : undefined, body: body && (type ? body : JSON.stringify(body)) });
    if (r.status === 401){ location.reload(); throw new Error('signed out'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'That didn’t work');
    return d;
  }
  // One save at a time, always with the newest version, so quick taps can't land out of order.
  let saving = null, again = false;
  function save(msg){
    if (saving){ again = true; return saving; }
    return saving = (async () => {
      try { do { again = false; await call({ op: 'profile', profile: P }); } while (again); if (msg) say(msg); return true; }
      catch (e) { say(e.message); return false; }
      finally { saving = null; }
    })();
  }

  /* ---------------- portrait ---------------- */
  const cutout = p => /cast-|cutout/.test(p);
  function hero(){
    $('me-hero').innerHTML = `
      <div class="me-pic${P.photo ? cutout(P.photo) ? ' cut' : '' : ' none'}">${P.photo ? `<img src="${esc(P.photo)}" alt="${esc(ME.name)}">` : `<button type="button" data-edit="you"><span aria-hidden="true">${esc(first[0] || '')}</span>Add your photo</button>`}</div>
      <div class="me-id">
        <h2 id="me-title" aria-label="${esc(ME.name)}"><span>${esc(first)}</span>${rest ? `<span>${esc(rest)}</span>` : ''}</h2>
        <p class="me-role">${P.role ? esc(P.role) : '<button type="button" class="linkbtn" data-edit="you">Add your role at Aera</button>'}${P.based ? `<span>${esc(P.based)}</span>` : ''}</p>
        <p id="me-line" role="status"></p>
      </div>`;
  }

  /* ---------------- best work ---------------- */
  function reel(){
    const list = P.work.filter(x => !AeraShell.gone.has('mw' + x.id));
    $('me-reel').innerHTML = `<div class="me-h"><div><h3>Best work</h3>${P.about ? `<p class="me-about">${esc(P.about)}</p>` : ''}</div><div class="me-nav"><button type="button" class="btn ghost sm" data-by="-1" aria-label="Earlier work">‹</button><button type="button" class="btn ghost sm" data-by="1" aria-label="More work">›</button><button type="button" class="btn ghost sm" data-edit="work">Add</button><button type="button" class="btn ghost sm" data-edit="you">Edit your page</button></div></div>
      ${list.length ? `<ul class="me-strip" tabindex="0" aria-label="Best work">${list.map((x, i) => `<li style="--i:${i}">
        ${x.link ? `<a href="${esc(x.link)}" target="_blank" rel="noopener">` : '<div>'}<span class="fr"><img src="${esc(x.pic)}" alt="" loading="lazy"></span><b>${esc(x.title)}</b><small>${esc(x.kind)}</small>${x.link ? '</a>' : '</div>'}
        <button type="button" class="linkbtn" data-edit="work" data-id="${esc(x.id)}" aria-label="Edit ${esc(x.title)}">Edit</button></li>`).join('')}</ul>`
      : '<p class="me-none">Nothing here yet. Add the pieces you’d show someone first.</p>'}`;
    const s = root.querySelector('.me-strip'), nav = root.querySelectorAll('[data-by]');
    if (!s){ nav.forEach(b => { b.hidden = true; }); return; }
    const fit = () => { const over = s.scrollWidth - s.clientWidth > 4; nav.forEach(b => { b.hidden = !over; b.disabled = b.dataset.by < 0 ? s.scrollLeft < 4 : s.scrollLeft > s.scrollWidth - s.clientWidth - 4; }); };
    s.addEventListener('scroll', fit, { passive: true }); s.querySelectorAll('img').forEach(i => { i.onload = fit; }); fit(); reel.fit = fit;
  }
  addEventListener('resize', () => reel.fit && reel.fit());

  /* ---------------- goals ---------------- */
  const month = m => new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const met = g => g.target ? g.now >= g.target : g.done;
  function goals(){
    const list = P.goals.filter(x => !AeraShell.gone.has('mg' + x.id));
    $('me-goals').innerHTML = `<div class="me-h"><h3>Goals</h3><div class="me-nav"><button type="button" class="btn ghost sm" data-edit="goal">Add</button></div></div>
      ${list.length ? `<ul class="me-goals">${list.map((g, i) => `<li class="${met(g) ? 'met' : ''}" data-goal="${esc(g.id)}" style="--i:${i};--p:${g.target ? g.now / g.target : g.done ? 1 : 0}">
        <button type="button" class="t" data-edit="goal" data-id="${esc(g.id)}" title="Edit">${esc(g.text)}</button>
        <small>${met(g) ? 'Done' : g.by ? 'By ' + esc(month(g.by)) : ''}</small>
        <div class="n">${g.target ? `<button type="button" data-step="-1" aria-label="One fewer"${g.now ? '' : ' disabled'}>−</button><span><b>${g.now}</b> of ${g.target}</span><button type="button" data-step="1" aria-label="One more"${met(g) ? ' disabled' : ''}>+</button>`
          : `<button type="button" class="linkbtn" data-tick>${g.done ? 'Not done yet' : 'Mark as done'}</button>`}</div><i aria-hidden="true"></i></li>`).join('')}</ul>`
      : '<p class="me-none">Nothing written down yet. What do you want to have made a year from now? Only you can see these.</p>'}`;
  }
  // Move one goal without redrawing the list, so its line glides to the new place.
  function step(li, g){
    const was = li.style.getPropertyValue('--p'); goals();
    const now = root.querySelector(`[data-goal="${CSS.escape(g.id)}"]`); if (!now) return;
    const to = now.style.getPropertyValue('--p'); now.style.setProperty('--p', was); now.offsetWidth; now.style.setProperty('--p', to);
    save();
  }

  /* ---------------- editing ---------------- */
  const dlg = document.createElement('dialog'); dlg.className = 'me-dlg'; dlg.setAttribute('aria-labelledby', 'me-dh'); document.body.append(dlg);
  const field = (name, label, v, o = '') => `<label for="mf-${name}">${label}</label><input id="mf-${name}" name="${name}" value="${esc(v)}" autocomplete="off" ${o}>`;
  const picker = (label, pic) => `<label for="mf-file">${label}</label><div class="me-pick">${pic ? `<img src="${esc(pic)}" alt="">` : ''}<input type="file" id="mf-file" accept="image/*"></div>`;
  let doing = null;
  function edit(kind, id){
    const it = kind === 'work' ? P.work.find(x => x.id === id) : kind === 'goal' ? P.goals.find(x => x.id === id) : null, i = it && kind === 'work' ? P.work.indexOf(it) : -1;
    doing = { kind, id: it ? it.id : '' };
    const html = {
      you: () => `<h4 id="me-dh">Your page</h4>${picker('Photo', P.photo)}${field('role', 'Role at Aera', P.role, 'maxlength="90"')}${field('based', 'Based in', P.based, 'maxlength="60"')}
        <label for="mf-about">A line about you</label><textarea id="mf-about" name="about" maxlength="400">${esc(P.about)}</textarea>`,
      work: () => `<h4 id="me-dh">${it ? 'Edit this piece' : 'Add a piece'}</h4>${picker('Picture', it && it.pic)}${field('title', 'Title', it ? it.title : '', 'maxlength="80" required')}${field('kind', 'What it is', it ? it.kind : '', 'maxlength="80" placeholder="Short film, wedding, brand film"')}
        ${field('link', 'Link, if there is one', it ? it.link : '', 'maxlength="400" placeholder="https://"')}${it && P.work.length > 1 ? `<label for="mf-at">Place in the row</label><select id="mf-at" name="at">${P.work.map((x, n) => `<option value="${n}"${n === i ? ' selected' : ''}>${n + 1}</option>`).join('')}</select>` : ''}`,
      goal: () => `<h4 id="me-dh">${it ? 'Edit this goal' : 'Add a goal'}</h4>${field('text', 'Goal', it ? it.text : '', 'maxlength="140" required placeholder="Shoot three brand films"')}
        <div class="two"><div>${field('target', 'How many, if it counts up', it && it.target ? it.target : '', 'inputmode="numeric" pattern="[0-9]*" maxlength="5"')}</div><div>${field('by', 'By', it ? it.by : '', 'type="month" pattern="[0-9]{4}-[0-9]{2}" placeholder="2027-06"')}</div></div>`
    }[kind]();
    dlg.innerHTML = `<form method="dialog">${html}<p class="bad" role="alert"></p><div class="acts"><button class="btn" value="save">Save</button><button type="button" class="btn ghost" data-close>Cancel</button>${it ? '<button type="button" class="linkbtn" data-del>Delete</button>' : ''}</div></form>`;
    dlg.showModal();
    const f = dlg.querySelector(kind === 'you' ? '#mf-role' : kind === 'work' ? '#mf-title' : '#mf-text'); if (f && innerWidth > 900) f.focus();
  }
  // Shrink before sending: 1800px is plenty, and see-through cutouts stay see-through.
  async function upload(file){
    let bmp; try { bmp = await createImageBitmap(file); } catch { throw new Error('This browser can’t open that picture. Try a JPG or PNG.'); }
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const as = (t, q) => new Promise(r => c.toBlob(r, t, q));
    let out = await as('image/webp', .86);
    if (!out || out.type !== 'image/webp') out = /png|webp/.test(file.type) ? out : await as('image/jpeg', .88);   // Safari can't write WebP
    if (!out || out.size > 4e6) out = await as('image/jpeg', .85);
    return (await call(out, out.type)).pic;
  }
  dlg.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, v = Object.fromEntries(new FormData(f)), file = f.querySelector('[type=file]'), bad = f.querySelector('.bad'), go = f.querySelector('.btn'), { kind, id } = doing;
    bad.textContent = '';
    if (kind === 'work' && !id && !(file && file.files[0])){ bad.textContent = 'Choose a picture for it first.'; return; }
    go.disabled = true; go.textContent = 'Saving…';
    const was = JSON.stringify(P);
    try {
      const pic = file && file.files[0] ? await upload(file.files[0]) : '';
      if (kind === 'you') Object.assign(P, { role: v.role.trim(), based: v.based.trim(), about: v.about.trim(), photo: pic || P.photo });
      if (kind === 'work'){
        let url = v.link.trim(); if (url && !/^(https?:\/\/|\/)/i.test(url)) url = 'https://' + url;
        const old = P.work.find(x => x.id === id), x = { ...(old || { id: uid() }), title: v.title.trim(), kind: v.kind.trim(), link: url };
        if (pic) x.pic = pic;
        P.work = P.work.filter(y => y.id !== id); P.work.splice(old ? +(v.at || 0) : 0, 0, x);
      }
      if (kind === 'goal'){
        const target = Math.max(0, parseInt(v.target, 10) || 0), old = P.goals.find(x => x.id === id), g = { now: 0, done: false, ...(old || { id: uid() }), text: v.text.trim(), target, by: v.by };
        g.now = target ? Math.min(g.now, target) : 0; if (old) P.goals = P.goals.map(x => x.id === id ? g : x); else P.goals.push(g);
      }
      if (!await save('Saved')) throw 0;
      dlg.close(); ({ you: () => { hero(); reel(); told(); }, work: reel, goal: goals })[kind]();
    } catch (x) { P = JSON.parse(was); bad.textContent = x ? x.message : 'It didn’t save. Try again.'; go.disabled = false; go.textContent = 'Save'; }
  });
  dlg.addEventListener('click', e => {
    if (e.target === dlg || e.target.closest('[data-close]')) return dlg.close();
    if (!e.target.closest('[data-del]')) return;
    const { kind, id } = doing, key = kind === 'work' ? 'work' : 'goals', draw = kind === 'work' ? reel : goals, it = P[key].find(x => x.id === id);
    dlg.close();
    AeraShell.remove({ id: (kind === 'work' ? 'mw' : 'mg') + id, name: it.title || it.text, back: draw, run: async () => { P[key] = P[key].filter(x => x.id !== id); if (!await save()){ P[key].push(it); throw new Error('not saved'); } } });
    draw();
  });

  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.edit) return edit(b.dataset.edit, b.dataset.id);
    if (b.dataset.by){ const s = root.querySelector('.me-strip'); s.scrollBy({ left: b.dataset.by * s.clientWidth * .7, behavior: calm.matches ? 'auto' : 'smooth' }); return; }
    const li = b.closest('[data-goal]'), g = li && P.goals.find(x => x.id === li.dataset.goal); if (!g) return;
    if (b.dataset.step){ g.now = Math.min(g.target, Math.max(0, g.now + +b.dataset.step)); step(li, g); }
    else if ('tick' in b.dataset){ g.done = !g.done; step(li, g); }
  });

  /* ---------------- movement ----------------
     The lights come up on your portrait, your name pulls into focus, and each
     section opens the first time you reach it. All of it is off with reduced motion. */
  const seen = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting){ x.target.classList.add('in'); seen.unobserve(x.target); } }), { rootMargin: '0px 0px -12% 0px' });
  const parts = ['me-reel', 'me-goals'].map($);
  const enter = () => { if (root.hidden) return; $('me-hero').classList.remove('in'); void $('me-hero').offsetWidth; $('me-hero').classList.add('in'); const a = $('me-work'); a.classList.remove('in'); void a.offsetWidth; a.classList.add('in'); clearTimeout(enter.t); enter.t = setTimeout(() => a.classList.remove('in'), 2600); parts.forEach(p => { p.classList.remove('in'); seen.unobserve(p); seen.observe(p); }); if (reel.fit) reel.fit(); };
  new MutationObserver(enter).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('aera:you', enter);   // the owner's page opens on Today, with this next to it
  if (matchMedia('(hover:hover)').matches) $('me-hero').addEventListener('pointermove', e => {
    const b = $('me-hero').getBoundingClientRect();
    $('me-hero').style.setProperty('--x', ((e.clientX - b.left) / b.width - .5).toFixed(3)); $('me-hero').style.setProperty('--y', ((e.clientY - b.top) / b.height - .5).toFixed(3));
  }, { passive: true });

  const told = d => window.dispatchEvent(new CustomEvent('aera:me', { detail: d }));   // the page underneath fills in #me-line
  const draw = () => { hero(); reel(); goals(); };
  // Wait for your own copy before drawing, so the lights only come up once.
  call().then(d => { if (d.profile) P = { ...P, ...d.profile }; return d; }).catch(() => null).then(d => { draw(); enter(); told(d); });
})();
