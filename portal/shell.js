/* Aera portal shell: the top menu, phone bar and "Find" box, shared by
   /portal/ and /portal/assistant/. Each page calls AeraShell.mount('week')
   where its menu goes. To add a screen, add it to MENU here and a <section>
   in portal/index.html. */
window.AeraShell = (() => {
  'use strict';
  // [id, name, one line for the More panel, address if it isn't part of /portal/]
  const MENU = {
    top: [['week', 'Week'], ['jobs', 'Jobs'], ['leads', 'Leads', '', '/portal/assistant/'], ['meetings', 'Meetings'], ['money', 'Money']],
    more: [['today', 'To do', 'Everything waiting on someone'], ['events', 'Events', 'What’s on, and who’s going'], ['around', 'Team now', 'Where everyone is and what they’re on'], ['plan', 'Business plan', 'Stages, steps and goals'], ['gear', 'Kit', 'What’s booked out, and who has it'],
      ['drafts', 'Drafts', 'Captions, replies and chasers'], ['resources', 'Resources', 'Free footage, sound, fonts and tools'], ['kit', 'Brand kit', 'Colours, type and logo']]
  };
  // Who's signed in (the gate puts this in the page). Nothing with the team password.
  // This only decides what the menu shows: the server decides what you can open.
  const ME = window.AERA_ME || null, HOME = ME && ME.owner ? 'me' : 'week';   // everyone starts on the Week, and the owner on their own page, which opens on Today
  if (ME) MENU.top.splice(HOME === 'me' ? 0 : 1, 0, ['me', String(ME.name).trim().split(/\s+/)[0]]);
  if (ME && (ME.owner || ME.unconfirmed)) MENU.more.push(['private', 'Private', 'Team, pay, shares and North. Only you']);
  // Back from Compass with a North connection: keep it out of the address bar and history.
  let northToken = '';
  if (location.hash.startsWith('#north-link=')){ northToken = location.hash.slice(12); history.replaceState(null, '', '#private'); }
  const ALL = [...MENU.top, ...MENU.more];
  const ICON = {
    today: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
    week: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8.5 3v4M15.5 3v4"/>',
    jobs: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
    meetings: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c.6-3.6 3-5.2 6-5.2s5.4 1.600 6 5.200M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17.500 14.200c2 .7 3.200 2.300 3.500 4.800"/>',
    me: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.500 20c.8-4.200 3.700-6.200 7.500-6.200s6.700 2 7.500 6.200"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>'
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isPortal = () => /^\/portal\/?(index\.html)?$/.test(location.pathname);

  const BAR = HOME === 'me' ? ['me', 'week', 'jobs', 'meetings'] : ME ? ['week', 'me', 'jobs', 'meetings'] : ['week', 'jobs', 'meetings', 'today'];   // phone bar, before More
  const SHORT = { leads: 'Businesses worth contacting', money: 'Booked, paid and owed' };

  function mount(current){
    const here = isPortal();
    const item = ([id, name, line, href], only) => {
      const attr = `${only ? `class="${only}" ` : ''}data-nav="${id}"${id === current ? ' aria-current="page"' : ''}`, inner = line ? `<b>${name}</b><small>${line}</small><i></i>` : `${name}<i></i>`;
      return href || !here ? `<a href="${href || '/portal/#' + id}" ${attr}>${inner}</a>` : `<button type="button" data-tab="${id}" ${attr}>${inner}</button>`;
    };
    const html = `<header class="top">
      <a class="mk" href="/portal/#${HOME}" aria-label="Aera portal"><svg viewBox="61 51 78 98" fill="none" aria-hidden="true"><path d="M100,60 L70,100 L130,100 Z M100,140 L70,100 M130,100 L100,140 M82,85 L118,85 M82,115 L118,115" stroke="#C2A878" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>AERA</a>
      <nav class="tabs" aria-label="Portal"><div class="pri">${MENU.top.map(x => item(x)).join('')}<button type="button" class="morebtn" id="morebtn" aria-expanded="false" aria-controls="more">More</button></div>
        <div class="more" id="more"><div class="more-l">${[...MENU.top.filter(x => SHORT[x[0]]).map(x => item([x[0], x[1], SHORT[x[0]], x[3]], 'ph')), ...MENU.more.map(x => item(x, BAR.includes(x[0]) ? 'wide' : ''))].join('')}</div>
          <div class="more-foot"><a class="tl" href="/" target="_blank" rel="noopener">Live website</a><button type="button" class="tl" id="bgswitch" hidden></button>${ME ? '' : '<a class="tl" href="/portal/signin">Sign in as you</a>'}<button type="button" class="tl" data-signout>Sign out</button></div></div></nav>
      <div class="acts"><button type="button" class="tl add" data-quick title="N">Add</button><button type="button" class="tl" data-find title="${/Mac|iP(hone|ad)/.test(navigator.platform || '') ? '⌘' : 'Ctrl '}K">Find</button>${!ME ? '<a class="tl" id="signout" href="/portal/signin">Sign in as you</a>' : ME.owner || ME.unconfirmed ? `<a class="tl" id="signout" href="/portal/#private">Private</a>` : ''}</div></header>
    <div class="bottom" role="navigation" aria-label="Main screens">${[...BAR, 'more'].map(id =>
      `<button type="button" data-go="${id}"${id === current ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[id]}</svg>${id === 'more' ? 'More' : ALL.find(x => x[0] === id)[1]}</button>`).join('')}</div>
    <dialog class="finder" id="finder" aria-label="Find"><input id="finder-q" type="search" placeholder="Find a job, event, meeting, lead or screen" autocomplete="off" aria-controls="finder-list"><ul id="finder-list" role="listbox"></ul></dialog>`;
    document.currentScript.insertAdjacentHTML('beforebegin', html);
    try { ['today', 'leads', 'jobs'].forEach(id => badge(id, sessionStorage.getItem(COUNT + id))); } catch {}

    document.querySelectorAll('[data-signout]').forEach(b => b.onclick = () => {
      try { sessionStorage.clear(); } catch {}
      // The cookies are HttpOnly, so only the server can clear them.
      fetch('/portal/signout', { method: 'POST', redirect: 'manual' }).then(() => { location.href = '/portal/signin'; }, () => { b.textContent = 'Couldn’t sign out, try again'; });
    });
    const bg = document.getElementById('bgswitch'), paintBg = () => {
      const b = window.AeraBackdrop; bg.hidden = !b || !b.moves; if (b) bg.textContent = b.still ? 'Start the moving background' : 'Pause the moving background';
    };
    bg.onclick = () => { window.AeraBackdrop.pause(!window.AeraBackdrop.still); paintBg(); };
    paintBg();
    document.querySelector('.top .mk').onclick = e => { if (here){ e.preventDefault(); go(HOME); } };
    document.getElementById('morebtn').onclick = () => menu(!document.body.classList.contains('menu-open'));
    document.addEventListener('click', e => { if (innerWidth > 900 && !e.target.closest('nav.tabs')) menu(false); });
    document.querySelector('nav.tabs').addEventListener('click', e => { if (e.target.closest('[data-nav]')) menu(false); });
    document.querySelector('.bottom').onclick = e => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      if (b.dataset.go === 'more') return menu(!document.body.classList.contains('menu-open'));
      menu(false); go(b.dataset.go);
    };
    document.querySelector('[data-find]').onclick = openFinder;
    document.querySelector('[data-quick]').onclick = () => { menu(false); go('add'); };
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k'){ e.preventDefault(); openFinder(); }
      if (e.key === 'Escape') menu(false);
    });
    wireFinder();
  }
  const menu = on => { document.body.classList.toggle('menu-open', on); document.getElementById('morebtn').setAttribute('aria-expanded', String(on)); };
  // The one-line status under a screen's name in More.
  function note(id, text){ const el = document.querySelector(`.more-l [data-nav="${id}"] small`); if (el && text) el.textContent = text; }
  function go(hash){
    if (!isPortal()){ location.href = '/portal/#' + hash; return; }
    const tab = document.querySelector(`nav.tabs button[data-tab="${hash}"]`);
    if (tab) return tab.click();
    // The same job or action twice in a row still has to do something.
    if (location.hash === '#' + hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash;
  }
  function current(id){
    document.querySelectorAll('nav.tabs [data-nav]').forEach(b => b.dataset.nav === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    document.getElementById('morebtn').classList.toggle('on', MENU.more.some(x => x[0] === id));
    const inBar = document.querySelector(`.bottom [data-go="${id}"]`) ? id : 'more';
    document.querySelectorAll('.bottom [data-go]').forEach(b => b.dataset.go === inBar ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  }
  // Counts are remembered for the visit so the menu looks the same on Leads.
  const COUNT = 'aera-portal-count-';
  function badge(id, n){
    try { sessionStorage.setItem(COUNT + id, n || ''); } catch {}
    document.querySelectorAll(`nav.tabs [data-nav="${id}"] i`).forEach(i => i.textContent = n || '');
    const b = document.querySelector(`.bottom [data-go="${id}"]`); if (!b) return;
    const dot = b.querySelector('i'); if (n && !dot) b.append(document.createElement('i')); else if (!n && dot) dot.remove();
  }

  /* ---- delete, with a way back ----
     remove() hides something straight away and deletes it for real a few
     seconds later, or when you leave the page. Undo calls it off. While it
     waits its id is in `gone`, so a refresh of the list can't bring it back:
     each page's api() leaves out anything in there. */
  const gone = new Set(), WAIT = 7000;
  let waiting = null;
  function remove({ id, name, run, back }){
    flush(); gone.add(id);
    const bar = document.createElement('div'); bar.className = 'undo'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>${esc(name)} deleted</span><button type="button">Undo</button>`;
    document.body.append(bar);
    waiting = { id, run, back, bar, timer: setTimeout(flush, WAIT) };
    bar.querySelector('button').onclick = undo;
  }
  function undo(){
    const w = waiting; if (!w) return;
    waiting = null; clearTimeout(w.timer); w.bar.remove(); gone.delete(w.id); w.back();
  }
  async function flush(){
    const w = waiting; if (!w) return;
    waiting = null; clearTimeout(w.timer); w.bar.remove();
    try { await w.run(); } catch { gone.delete(w.id); w.back(true); }
  }
  addEventListener('pagehide', flush);
  document.addEventListener('keydown', e => {
    if (!waiting || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
    e.preventDefault(); undo();
  });

  /* ---- find ---- */
  let items = [], shown = [], at = 0;
  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');   // so "cafe" finds Café
  const screens = () => ALL.map(([id, name, , href]) => ({ name, kind: 'Screen', href, hash: id }));
  const actions = [{ name: 'Add work to the Week', kind: 'Do', hash: 'add' }, { name: 'Add a job', kind: 'Do', hash: 'new-job' }, { name: 'Add an event', kind: 'Do', hash: 'new-event' }, { name: 'Add a meeting or call', kind: 'Do', hash: 'new-meeting' }, { name: 'Add a recording of a call', kind: 'Do', hash: 'new-recording' }];
  async function openFinder(){
    const d = document.getElementById('finder'); if (d.open) return;
    menu(false); items = [...screens(), ...actions]; document.getElementById('finder-q').value = ''; paint(); d.showModal();
    const get = u => fetch(u, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const [j, m, l, v] = await Promise.all([get('/portal/api/jobs'), get('/portal/api/meetings'), get('/portal/api/leads'), get('/portal/api/events')]);
    const day = s => s ? new Date(s + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
    items = [...(j.jobs || []).map(x => ({ name: [x.client, x.type].filter(Boolean).join(', '), kind: x.active === false ? 'Finished job' : 'Job', hash: 'job=' + x.id })),
      ...(m.meetings || []).map(x => ({ name: [x.title, x.withName].filter(Boolean).join(', '), kind: (x.kind === 'call' ? 'Call ' : 'Meeting ') + day(x.date), hash: 'meeting=' + x.id })),
      ...(v.events || []).map(x => ({ name: [x.name, x.place].filter(Boolean).join(', '), kind: 'Event ' + day(x.from), hash: 'event=' + x.id })),
      ...(l.leads || []).filter(x => x.status !== 'Dismissed').map(x => ({ name: x.name, kind: 'Lead', href: '/portal/assistant/#lead=' + encodeURIComponent(x.id) })),
      ...screens(), ...actions];
    paint();
  }
  function paint(){
    const q = plain(document.getElementById('finder-q').value.trim()), ul = document.getElementById('finder-list');
    shown = (q ? items.filter(i => q.split(/\s+/).every(w => plain(i.name + ' ' + i.kind).includes(w)))
      .sort((a, b) => plain(b.name).startsWith(q) - plain(a.name).startsWith(q)) : [...actions, ...screens()]).slice(0, 30);
    at = 0;
    ul.innerHTML = shown.length ? shown.map((i, n) => `<li role="option" data-n="${n}" aria-selected="${n === 0}"><b>${esc(i.name)}</b><span>${esc(i.kind)}</span></li>`).join('') : '<p>Nothing matches that.</p>';
  }
  function choose(n){
    const i = shown[n]; if (!i) return;
    document.getElementById('finder').close();
    if (i.href) location.href = i.href; else go(i.hash);
  }
  function wireFinder(){
    const d = document.getElementById('finder'), q = document.getElementById('finder-q'), ul = document.getElementById('finder-list');
    q.oninput = paint;
    const mark = n => { at = Math.max(0, Math.min(shown.length - 1, n)); [...ul.children].forEach((li, k) => { li.setAttribute('aria-selected', String(k === at)); if (k === at) li.scrollIntoView({ block: 'nearest' }); }); };
    q.onkeydown = e => {
      if (e.key === 'ArrowDown'){ e.preventDefault(); mark(at + 1); }
      else if (e.key === 'ArrowUp'){ e.preventDefault(); mark(at - 1); }
      else if (e.key === 'Enter'){ e.preventDefault(); choose(at); }
    };
    ul.onclick = e => { const li = e.target.closest('li'); if (li) choose(+li.dataset.n); };
    d.onclick = e => { if (e.target === d) d.close(); };
    // Keep the page's own shortcuts (Escape closes a job, arrows move the week) out of here.
    d.addEventListener('keydown', e => e.stopPropagation());
  }
  return { me: ME, home: HOME, takeNorth: () => { const t = northToken; northToken = ''; return t; }, mount, go, current, badge, note, remove, gone };
})();
