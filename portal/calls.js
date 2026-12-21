/* Call Notes tab. Recordings, speaker-labelled transcripts, notes, actions and
   follow-up emails for calls with clients and leads. Every request goes to
   /portal/api/calls, which needs a Call Notes sign-in on top of the portal
   password, and only returns the calls shared with whoever is signed in.
   Nothing about a call is kept in the browser after the tab closes. */
(() => {
  'use strict';
  const root = document.getElementById('calls');
  if (!root) return;
  const API = '/portal/api/calls';
  const PART = 20 * 1024 * 1024;          // upload pieces (matches the server)
  const DIRECT_MAX = 24 * 1024 * 1024;    // send the file as-is when it's this small
  const CHUNK_SECS = 300;                 // otherwise 5-minute WAV pieces (about 10 MB each), well inside the model's output limit
  const RATE = 16000;
  const OK_TYPES = /\.(mp3|m4a|mp4|mpeg|mpga|wav|webm|ogg|flac)$/i;

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const niceDate = d => { if (!d) return ''; const x = new Date(d + 'T12:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
  const shortDate = d => { if (!d) return ''; const x = new Date(d + 'T12:00:00'); return isNaN(x) ? d : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  const when = iso => { const x = new Date(iso); return isNaN(x) ? '' : x.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const mmss = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  const mb = n => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB';
  const toast = msg => { const t = $('toast'); if (!t) return; t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); };

  async function api(url, method = 'GET', body, raw) {
    const res = await fetch(url, { method, credentials: 'same-origin',
      headers: body && !raw ? { 'Content-Type': 'application/json' } : undefined,
      body: raw ? body : body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.error === 'locked') { S.me = null; load(); throw new Error('Sign in to Call Notes again.'); }
    // Any other 401 outside sign-in is the portal password lapsing: reload to the login page.
    if (res.status === 401 && !url.endsWith('/auth')) { location.reload(); throw new Error('signed out'); }
    if (!res.ok) throw new Error(data.message || data.error || 'Request failed');
    return data;
  }

  const S = { started: false, me: null, people: [], calls: [], sel: null, call: null, view: 'list', q: '', results: null,
    jobs: [], leads: [], filter: '', ai: false, storage: 'kv', busy: '', file: null, audioUrl: null, tab: 'notes', tq: '', meetings: [], meet: null };
  const person = id => S.people.find(p => p.id === id) || { id, name: id };
  const firstName = id => person(id).name.split(' ')[0];
  const withAccess = () => S.people.filter(p => p.hasAccess);

  /* ---------------- loading ---------------- */
  async function load() {
    let d;
    try { d = await api(API); } catch (e) { root.querySelector('.cn-body').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    if (d.locked) return renderLocked(d);
    Object.assign(S, { me: d.me, people: d.people, calls: d.calls, ai: d.ai, storage: d.storage });
    renderTop();
    loadLinks();
    await loadMeetings();
    if (S.sel) openCall(S.sel); else renderMain();
  }
  async function loadMeetings() {
    try { const r = await fetch('/portal/api/meetings', { credentials: 'same-origin' }); S.meetings = r.ok ? ((await r.json()).meetings || []) : []; } catch { S.meetings = []; }
  }
  async function loadLinks() {
    const get = u => fetch(u, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const [j, l] = await Promise.all([get('/portal/api/jobs'), get('/portal/api/leads')]);
    S.jobs = (j.jobs || []).filter(x => x.client).map(x => ({ kind: 'job', id: x.id, name: x.client, email: x.email || '', active: x.active !== false }));
    S.leads = (l.leads || []).filter(x => x.name && x.status !== 'Dismissed').map(x => ({ kind: 'lead', id: x.id, name: x.name, email: x.email || '' }));
    renderFilter();
  }

  /* ---------------- locked / setup ---------------- */
  function renderLocked(d) {
    S.me = null;
    root.querySelector('.cn-tools').innerHTML = '';
    const opts = list => list.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    const can = d.people.filter(p => p.hasAccess);
    root.querySelector('.cn-body').innerHTML = `<form class="cn-lock" id="cn-lock" autocomplete="off">
      <h4>${d.setup ? 'Set up Call Notes' : 'Sign in to Call Notes'}</h4>
      <p>${d.setup
        ? 'Call recordings and transcripts are private, so Call Notes has its own passcode per person. You’ll be the admin: you can give the rest of the team access afterwards, and decide who sees each call.'
        : 'Recordings and transcripts are only shared with the people on each call. Sign in with your own passcode.'}</p>
      <label for="cn-who">${d.setup ? 'You are' : 'Name'}</label>
      <select id="cn-who" required>${d.setup ? opts(d.people) : can.length ? opts(can) : '<option value="">Nobody has access yet</option>'}</select>
      <label for="cn-pass">Passcode</label>
      <input id="cn-pass" type="password" minlength="6" required autocomplete="${d.setup ? 'new-password' : 'current-password'}" placeholder="${d.setup ? 'At least 6 characters' : ''}">
      ${d.setup ? '<label for="cn-pass2">Passcode again</label><input id="cn-pass2" type="password" minlength="6" required autocomplete="new-password">' : ''}
      <div class="formfoot"><button class="btn" type="submit">${d.setup ? 'Set up' : 'Sign in'}</button><span class="cn-err" id="cn-err" role="alert"></span></div>
      ${d.setup ? '' : '<p class="cn-small">No passcode? Ask Jack to give you access.</p>'}
    </form>`;
    $('cn-lock').addEventListener('submit', async e => {
      e.preventDefault();
      const pass = $('cn-pass').value;
      if (d.setup && pass !== $('cn-pass2').value) { $('cn-err').textContent = 'The two passcodes don’t match.'; return; }
      try { await api(API + '/auth', 'POST', { op: d.setup ? 'setup' : 'login', memberId: $('cn-who').value, passcode: pass }); load(); }
      catch (err) { $('cn-err').textContent = err.message; }
    });
  }

  /* ---------------- top bar ---------------- */
  function renderTop() {
    root.querySelector('.cn-tools').innerHTML = `
      <div class="cn-search"><label class="cn-sr" for="cn-q">Search calls and transcripts</label>
        <input id="cn-q" type="search" placeholder="Search calls and transcripts" value="${esc(S.q)}"></div>
      <select id="cn-filter" aria-label="Show calls with"><option value="">All clients and leads</option></select>
      <button class="btn ghost sm" type="button" data-cn="schedule">+ Schedule a call</button>
      <button class="btn sm" type="button" data-cn="new">+ New call</button>
      <span class="cn-who">${esc(firstName(S.me.id))}${S.me.admin ? ' · admin' : ''}</span>
      ${S.me.admin ? '<button class="linkbtn" type="button" data-cn="access">Team access</button>' : ''}
      <button class="linkbtn" type="button" data-cn="signout">Sign out</button>`;
    renderFilter();
    let t;
    $('cn-q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => search(e.target.value), 250); });
    $('cn-filter').addEventListener('change', e => { S.filter = e.target.value; renderList(); });
  }
  function renderFilter() {
    const sel = $('cn-filter'); if (!sel) return;
    const seen = new Map();
    S.calls.forEach(c => { if (c.link && c.link.name) seen.set((c.link.kind || 'x') + ':' + (c.link.id || c.link.name), c.link.name); });
    sel.innerHTML = '<option value="">All clients and leads</option>' + [...seen].sort((a, b) => a[1].localeCompare(b[1]))
      .map(([k, n]) => `<option value="${esc(k)}"${S.filter === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  }

  async function search(q) {
    S.q = q.trim();
    if (S.q.length < 2) { S.results = null; return renderList(); }
    try { S.results = (await api(API + '/search?q=' + encodeURIComponent(S.q))).results; } catch (e) { toast(e.message); }
    renderList();
  }

  /* ---------------- list ---------------- */
  function renderMain() {
    root.querySelector('.cn-body').innerHTML = `<div class="mt-layout cn-layout"><div class="mt-list" id="cn-list"></div><div id="cn-doc"></div></div>`;
    renderList();
    if (S.view === 'new') renderNew();
    else if (S.view === 'access') renderAccess();
    else if (S.view === 'schedule') renderSchedule(S.meet);
    else if (S.view === 'meeting' && S.meet) renderScheduled(S.meet);
    else if (S.call) renderCall();
    else $('cn-doc').innerHTML = S.calls.length
      ? '<div class="empty">Pick a call on the left, or add a new one.</div>'
      : `<div class="mt-doc cn-intro"><h4>No calls yet</h4>
         <p>Add a call, record that everyone agreed to it being recorded, then upload the recording. The portal writes a transcript with who said what, a summary, the decisions and the actions, and drafts the follow-up email. Agreed actions can go straight onto the Week planner.</p>
         <button class="btn sm" type="button" data-cn="new">+ New call</button></div>`;
  }
  function renderList() {
    const el = $('cn-list'); if (!el) return;
    const sched = S.results ? '' : scheduledList();
    const key = c => (c.link && c.link.name) ? (c.link.kind || 'x') + ':' + (c.link.id || c.link.name) : '';
    const list = (S.results || S.calls).filter(c => !S.filter || key(c) === S.filter);
    if (!list.length) { el.innerHTML = sched + `<div class="cn-none">${S.results ? 'Nothing matches “' + esc(S.q) + '”.' : S.calls.length ? 'No calls with them yet.' : ''}</div>`; return; }
    el.innerHTML = sched + (sched && list.length ? '<div class="cn-lh">Call notes</div>' : '') + (S.results ? `<div class="cn-none">${list.length} ${list.length > 1 ? 'calls mention' : 'call mentions'} “${esc(S.q)}”</div>` : '') + list.map(c => {
      const d = c.date ? new Date(c.date + 'T12:00:00') : null;
      const sub = [c.link && c.link.name, c.consent !== 'agreed' ? (c.consent === 'declined' ? 'No recording' : 'Consent needed') : !c.hasAudio ? 'No recording yet' : !c.transcribed ? 'Not transcribed' : c.actionsOpen ? `${c.actionsOpen} open action${c.actionsOpen > 1 ? 's' : ''}` : 'Done'].filter(Boolean).join(' · ');
      return `<button class="mt-item" data-call="${esc(c.id)}" aria-current="${c.id === S.sel}">
        <span class="d">${d ? d.getDate() : '—'}<small>${d ? esc(d.toLocaleDateString('en-GB', { month: 'short' })) : ''}</small></span>
        <span><span class="t" style="display:block">${esc(c.title)}</span><span class="s">${esc(sub)}</span>
        ${(c.hits || []).slice(0, 2).map(h => `<span class="cn-hit">${esc(h.sp)}: ${hl(h.text, S.q)}</span>`).join('')}</span></button>`;
    }).join('');
  }
  const hl = (text, q) => { const t = esc(text); if (!q) return t; const i = t.toLowerCase().indexOf(esc(q).toLowerCase()); return i < 0 ? t : t.slice(0, i) + '<mark>' + t.slice(i, i + esc(q).length) + '</mark>' + t.slice(i + esc(q).length); };


  /* ---------------- scheduled calls ----------------
     These are meetings with kind 'call', stored by /portal/api/meetings, so
     they show on the Meetings tab and the Week planner too. Making notes for
     one creates a Call Notes record that points back at it (meetingId). */
  const isCall = m => m.kind === 'call';
  const shortWhen = m => [shortDate(m.date), m.time].filter(Boolean).join(' · ');
  const mtWith = m => m.withName || '';
  function scheduledList() {
    const calls = S.meetings.filter(isCall).filter(m => !S.filter || (m.withKind || 'x') + ':' + (m.withId || m.withName) === S.filter);
    const t = today(), since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
    const up = calls.filter(m => (m.date || '') >= t).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    const done = calls.filter(m => m.date && m.date < t && m.date >= since && !m.callId).sort((a, b) => b.date.localeCompare(a.date));
    const row = (m, sub) => `<button class="mt-item cn-sched" data-meet="${esc(m.id)}" aria-current="${S.meet && S.meet.id === m.id && S.view === 'meeting'}">
        <span class="d">${m.date ? new Date(m.date + 'T12:00:00').getDate() : '—'}<small>${m.date ? esc(new Date(m.date + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short' })) : ''}</small></span>
        <span><span class="t" style="display:block">${esc(m.title)}</span><span class="s">${esc(sub)}</span></span></button>`;
    if (!up.length && !done.length) return '';
    return (up.length ? '<div class="cn-lh">Coming up</div>' + up.map(m => row(m, [mtWith(m), m.time, m.joinUrl ? 'Link added' : 'No link yet'].filter(Boolean).join(' · '))).join('') : '')
      + (done.length ? '<div class="cn-lh">Needs notes</div>' + done.map(m => row(m, [mtWith(m), 'Add call notes'].filter(Boolean).join(' · '))).join('') : '');
  }
  const joinHost = u => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return /zoom\./.test(h) ? 'Zoom' : /meet\.google/.test(h) ? 'Google Meet' : /teams\.(microsoft|live)/.test(h) ? 'Teams' : /whereby/.test(h) ? 'Whereby' : h; } catch { return ''; } };
  const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
  function parseTime(raw) {
    const v = String(raw || '').trim().toLowerCase().replace(/\s+/g, ''); if (!v) return '';
    const m = v.match(/^(\d{1,2})(?:[:.h](\d{2}))?(am|pm|a|p)?$/); if (!m) return null;
    let h = +m[1]; const min = m[2] ? +m[2] : 0, ap = m[3];
    if (ap) { if (h < 1 || h > 12) return null; if (ap[0] === 'p' && h !== 12) h += 12; if (ap[0] === 'a' && h === 12) h = 0; }
    return h > 23 || min > 59 ? null : String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
  }
  const splitNames = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

  function renderScheduled(m) {
    S.view = 'meeting'; S.meet = m; S.call = null; S.sel = null; renderList();
    const past = m.date && m.date < today();
    const notes = m.callId && S.calls.find(c => c.id === m.callId);
    const who = splitNames(m.attendees);
    $('cn-doc').innerHTML = `<div class="mt-doc">
      <div class="mt-head"><div><h4>${esc(m.title)}</h4>
        <div class="mt-when">${esc([niceDate(m.date), m.time ? m.time + (m.tz && m.tz !== zone() ? ' (' + m.tz.split('/').pop().replace(/_/g, ' ') + ' time)' : '') : '', mtWith(m) ? 'with ' + mtWith(m) : ''].filter(Boolean).join(' · '))}</div></div>
        <div class="mt-acts"><button class="btn ghost sm" data-cn="editmeet">Edit</button><button class="btn ghost sm" data-openmeeting="${esc(m.id)}">Open in Meetings</button></div></div>
      <div class="cn-next cn-join">${m.joinUrl
        ? `<b>${esc(joinHost(m.joinUrl) || 'Call')} link</b><a class="cn-url" href="${esc(m.joinUrl)}" target="_blank" rel="noopener">${esc(m.joinUrl)}</a>
           <button class="linkbtn" data-copy="${esc(m.joinUrl)}">Copy</button><a class="btn sm" href="${esc(m.joinUrl)}" target="_blank" rel="noopener">Join call</a>`
        : '<b>No call link yet.</b> Add the Zoom, Meet or Teams link so everyone can join from here or the Meetings tab.<button class="btn ghost sm" data-cn="editmeet">Add link</button>'}</div>
      <dl class="mt-meta"><dt>Joining</dt><dd>${who.length ? esc(who.join(', ')) : 'To confirm'}</dd>
        ${(m.agenda || []).length ? `<dt>About</dt><dd>${esc(m.agenda.map(a => a.title).filter(Boolean).join(' · '))}</dd>` : ''}</dl>
      ${notes ? `<div class="cn-next"><b>Call notes are in.</b><button class="btn sm" data-call="${esc(notes.id)}">Open call notes</button></div>`
        : m.callId ? '<div class="cn-next"><b>Call notes were made for this call</b> but they aren’t shared with you.</div>'
        : `<div class="cn-next"><b>${past ? 'After the call:' : 'Once it’s happened:'}</b> add the recording and get the transcript, notes and actions.<button class="btn sm" data-cn="notesfrommeet">Add call notes</button></div>`}
      <p class="cn-small">This call is also on the Meetings tab, and on the Week planner for everyone joining. The link and time are shared with the whole team; recordings and notes stay in Call Notes.</p>
    </div>`;
  }

  function renderSchedule(m) {
    S.view = 'schedule'; S.meet = m || null; S.call = null; S.sel = null; renderList();
    m = m || { title: '', date: today(), time: '', joinUrl: '', attendees: (S.people.find(p => p.id === S.me.id) || {}).name || '', agenda: [] };
    const cur = m.withKind ? { kind: m.withKind, id: m.withId } : null;
    const on = splitNames(m.attendees);
    $('cn-doc').innerHTML = `<form class="mt-doc mt-form cn-form" id="cn-sched" autocomplete="off">
      <div class="mt-head"><div><h4>${m.id ? 'Edit scheduled call' : 'Schedule a call'}</h4><div class="mt-when">It goes on the Meetings tab and the Week planner too.</div></div></div>
      <div class="grid2">
        <div><label for="cs-title">What is it</label><input id="cs-title" required maxlength="100" value="${esc(m.title)}" placeholder="e.g. Discovery call"></div>
        <div><label for="cs-link">With</label><select id="cs-link">${linkOptions(cur)}</select></div>
      </div>
      <div class="grid2">
        <div><label for="cs-date">Date</label><input id="cs-date" type="date" required value="${esc(m.date)}"></div>
        <div><label for="cs-time">Time</label><input id="cs-time" value="${esc(m.time)}" placeholder="e.g. 14:30 or 2.30pm"></div>
      </div>
      <div class="grid2">
        <div><label for="cs-url">Call link</label><input id="cs-url" type="text" inputmode="url" value="${esc(m.joinUrl)}" placeholder="https://zoom.us/j/… or meet.google.com/…"></div>
        <div><label for="cs-other">Name, if they’re not in the list</label><input id="cs-other" maxlength="80" value="${esc(!m.withKind ? m.withName || '' : '')}"></div>
      </div>
      <label for="cs-about">What it’s about</label><input id="cs-about" maxlength="140" value="${esc(((m.agenda || [])[0] || {}).title || '')}" placeholder="Optional">
      <h5>Who’s joining</h5>
      <div class="mt-ppl">${S.people.map(p => `<label><input type="checkbox" name="cs-who" value="${esc(p.name)}"${on.includes(p.name) ? ' checked' : ''}><i></i>${esc(p.name.split(' ')[0])}</label>`).join('')}</div>
      <div class="formfoot"><button class="btn" type="submit">${m.id ? 'Save' : 'Schedule it'}</button><button class="btn ghost" type="button" data-cn="${m.id ? 'backmeet' : 'cancel'}">Cancel</button>
        <span style="flex:1"></span>${m.id ? '<button class="btn danger sm" type="button" data-cn="delmeet">Delete</button>' : ''}<span class="cn-err" id="cn-err" role="alert"></span></div>
    </form>`;
  }

  async function saveSchedule() {
    const old = S.meet || {};
    const time = parseTime($('cs-time').value);
    if (time === null) { $('cn-err').textContent = 'Time: try 14:30 or 2.30pm.'; return; }
    let url = $('cs-url').value.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    if (url && !/^https:\/\//i.test(url)) { $('cn-err').textContent = 'The call link should start with https://'; return; }
    const w = pickLink($('cs-link').value, $('cs-other').value);
    const about = $('cs-about').value.trim();
    const agenda = (old.agenda || []).slice();
    if (about) { if (agenda.length) agenda[0] = { ...agenda[0], title: about }; else agenda.push({ title: about, notes: '' }); }
    const body = { ...old, kind: 'call', title: $('cs-title').value, date: $('cs-date').value, time, tz: time ? (old.tz || zone()) : '',
      location: url ? joinHost(url) : (old.location || 'Video call'), joinUrl: url,
      withKind: w.kind, withId: w.id, withName: w.name,
      attendees: [...$('cn-sched').querySelectorAll('[name=cs-who]:checked')].map(x => x.value).join(', '), agenda };
    try {
      const r = await fetch('/portal/api/meetings', { method: old.id ? 'PUT' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not save');
      const known = new Set(S.meetings.map(x => x.id));
      S.meetings = d.meetings || [];
      const m = old.id ? S.meetings.find(x => x.id === old.id) : S.meetings.find(x => !known.has(x.id));
      window.dispatchEvent(new CustomEvent('aera:meetings-changed'));
      toast(old.id ? 'Saved' : 'Call scheduled');
      renderFilter(); renderScheduled(m || body);
    } catch (e) { $('cn-err').textContent = e.message; }
  }

  function notesFromMeeting(m) {
    const ids = splitNames(m.attendees).map(n => (S.people.find(p => p.name === n || p.name.split(' ')[0] === n) || {}).id).filter(Boolean);
    renderNew({ title: m.title, date: m.date, link: m.withKind ? { kind: m.withKind, id: m.withId } : null, other: m.withKind ? '' : m.withName, team: ids, meetingId: m.id });
  }

  /* ---------------- new call ---------------- */
  function linkOptions(cur) {
    const o = (x) => `<option value="${esc(x.kind + ':' + x.id)}"${cur && cur.kind === x.kind && cur.id === x.id ? ' selected' : ''}>${esc(x.name)}</option>`;
    return `<option value="">Someone else (type below)</option>
      ${S.jobs.length ? `<optgroup label="Clients">${S.jobs.filter(j => j.active || (cur && cur.id === j.id)).map(o).join('')}</optgroup>` : ''}
      ${S.leads.length ? `<optgroup label="Leads">${S.leads.map(o).join('')}</optgroup>` : ''}`;
  }
  function pickLink(v, typed) {
    const [kind, ...rest] = String(v || '').split(':'); const id = rest.join(':');
    const x = [...S.jobs, ...S.leads].find(y => y.kind === kind && y.id === id);
    return x ? { kind, id, name: x.name, email: x.email } : { kind: '', id: '', name: typed || '', email: '' };
  }
  const consentFields = (c = {}) => `
    <div class="cn-consent">
      <p class="cn-small">Tell everyone on the call that it’s being recorded and what it’s for, before you start. Don’t upload a recording unless they all said yes.</p>
      <div class="mt-ppl cn-radio">
        ${[['agreed', 'Everyone agreed'], ['pending', 'Not asked yet'], ['declined', 'Someone said no']].map(([v, l]) =>
          `<label><input type="radio" name="cstatus" value="${v}"${(c.status || 'pending') === v ? ' checked' : ''}><i></i>${l}</label>`).join('')}
      </div>
      <div class="grid2">
        <div><label for="cn-chow">How they agreed</label><select id="cn-chow">${['Said yes at the start of the recording', 'Agreed in writing (email or message)', 'Agreed on the booking form', 'Other'].map(x => `<option${c.how === x ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label for="cn-cby">Who agreed</label><input id="cn-cby" value="${esc(c.by || '')}" placeholder="Names of everyone on the call"></div>
      </div>
      <div class="grid2">
        <div><label for="cn-cat">When</label><input id="cn-cat" type="date" value="${esc(c.at || today())}"></div>
        <div><label for="cn-cnote">Note</label><input id="cn-cnote" value="${esc(c.note || '')}" placeholder="Optional"></div>
      </div>
    </div>`;
  const readConsent = form => ({ status: (form.querySelector('[name=cstatus]:checked') || {}).value || 'pending',
    how: $('cn-chow').value, by: $('cn-cby').value, at: $('cn-cat').value, note: $('cn-cnote').value });
  const teamBoxes = (on, lockId) => `<div class="mt-ppl">${withAccess().map(p => `<label><input type="checkbox" name="cteam" value="${esc(p.id)}"${on.includes(p.id) ? ' checked' : ''}${p.id === lockId ? ' disabled' : ''}><i></i>${esc(p.name.split(' ')[0])}${p.admin ? ' <span class="cn-dim">(admin)</span>' : ''}</label>`).join('')}</div>
    <p class="cn-small">Only these people can open it. Admins can always see every call. ${S.people.length > withAccess().length ? 'People without a Call Notes passcode aren’t listed.' : ''}</p>`;

  function renderNew(pre = {}) {
    S.view = 'new'; S.call = null; S.sel = null; renderList();
    const team0 = [...new Set([S.me.id, ...(pre.team || [])])];
    $('cn-doc').innerHTML = `<form class="mt-doc mt-form cn-form" id="cn-new" autocomplete="off">
      <div class="mt-head"><div><h4>New call</h4><div class="mt-when">${pre.meetingId ? 'Notes for the scheduled call. ' : ''}Consent first, then the recording.</div></div></div>
      <h5>The call</h5>
      <div class="grid2">
        <div><label for="cn-title">What was it</label><input id="cn-title" required maxlength="100" placeholder="e.g. Discovery call, venue film" value="${esc(pre.title || '')}"></div>
        <div><label for="cn-date">Date</label><input id="cn-date" type="date" value="${esc(pre.date || today())}"></div>
      </div>
      <div class="grid2">
        <div><label for="cn-link">With</label><select id="cn-link">${linkOptions(pre.link)}</select></div>
        <div><label for="cn-other">Name, if they’re not in the list</label><input id="cn-other" maxlength="80" value="${esc(pre.other || '')}"></div>
      </div>
      <h5>Recording consent</h5>${consentFields()}
      <h5>Recording</h5>
      <div id="cn-filebox"><input id="cn-file" type="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.webm,.ogg,.flac,.mp4,.mov">
        <p class="cn-small">Audio or video, up to 300 MB. Phone voice memos and Zoom or Meet recordings all work. You can also add it later.</p></div>
      <h5>Who can see it</h5>${teamBoxes(team0, S.me.id)}
      <div class="formfoot"><button class="btn" type="submit">Save call</button><button class="btn ghost" type="button" data-cn="cancel">Cancel</button><span class="cn-err" id="cn-err" role="alert"></span></div>
    </form>`;
    const form = $('cn-new');
    const sync = () => { const ok = readConsent(form).status === 'agreed'; $('cn-file').disabled = !ok; $('cn-filebox').classList.toggle('off', !ok); if (!ok) $('cn-file').value = ''; };
    form.addEventListener('change', e => { if (e.target.name === 'cstatus') sync(); });
    sync();
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const file = $('cn-file').files[0];
      if (file && file.size > 15 * PART) { $('cn-err').textContent = 'That file is over 300 MB. Export just the audio and try again.'; return; }
      const body = { title: $('cn-title').value, date: $('cn-date').value, link: pickLink($('cn-link').value, $('cn-other').value),
        consent: readConsent(form), team: [...form.querySelectorAll('[name=cteam]:checked')].map(x => x.value), meetingId: pre.meetingId || '' };
      let d; try { d = await api(API, 'POST', body); } catch (err) { $('cn-err').textContent = err.message; return; }
      if (pre.meetingId) { const mm = S.meetings.find(x => x.id === pre.meetingId); if (mm) mm.callId = d.call.id; window.dispatchEvent(new CustomEvent('aera:meetings-changed')); }
      S.calls.unshift(summary(d.call)); S.view = 'call'; S.sel = d.call.id; S.call = d.call; S.tab = 'notes';
      renderFilter(); renderMain();
      if (file) process(file);
    });
  }
  const summary = c => ({ id: c.id, title: c.title, date: c.date, link: c.link, team: c.team, createdBy: c.createdBy, meetingId: c.meetingId || '', consent: c.consent.status,
    hasAudio: !!(c.audio && c.audio.complete), transcribed: !!(c.transcript && c.transcript.segments && c.transcript.segments.length),
    analysed: !!(c.notes && c.notes.at), actionsOpen: ((c.notes && c.notes.actions) || []).filter(a => !a.done).length, updated: c.updated });
  function setCall(c) {
    S.call = c; const i = S.calls.findIndex(x => x.id === c.id);
    if (i > -1) S.calls[i] = summary(c); else S.calls.unshift(summary(c));
    renderList();
  }

  /* ---------------- one call ---------------- */
  async function openCall(id) {
    S.sel = id; S.view = 'call'; S.tq = '';
    if (S.audioUrl) { URL.revokeObjectURL(S.audioUrl); S.audioUrl = null; }
    if (!$('cn-doc')) renderMain();
    renderList();
    $('cn-doc').innerHTML = '<div class="empty">Loading…</div>';
    try { S.call = (await api(API + '/' + encodeURIComponent(id))).call; } catch (e) { $('cn-doc').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    renderCall();
  }

  const speakerName = sp => (S.call.transcript && S.call.transcript.speakers && S.call.transcript.speakers[sp]) || (sp.length <= 2 ? 'Speaker ' + sp : sp);
  const canManage = () => S.me.admin || S.call.createdBy === S.me.id;

  function renderCall() {
    const c = S.call; if (!c) return;
    const segs = (c.transcript && c.transcript.segments) || [];
    const cs = c.consent || {};
    const consentPill = { agreed: ['Consent recorded', 'ok'], pending: ['Consent needed', 'warn'], declined: ['No recording: consent declined', 'no'] }[cs.status] || ['', ''];
    const stage = c.consent.status !== 'agreed' ? 'consent' : !(c.audio && c.audio.complete) ? 'audio' : !segs.length ? 'transcribe' : !c.notes ? 'analyse' : 'done';
    $('cn-doc').innerHTML = `<div class="mt-doc cn-doc">
      <div class="mt-head"><div>
        <h4>${esc(c.title)}</h4>
        <div class="mt-when">${esc(niceDate(c.date))}${c.link && c.link.name ? ' · with ' + esc(c.link.name) + (c.link.kind ? ` <span class="cn-dim">(${c.link.kind === 'job' ? 'client' : 'lead'})</span>` : '') : ''}</div>
        <div class="cn-pills"><span class="cn-pill ${consentPill[1]}">${consentPill[0]}</span>${c.audio && c.audio.complete ? `<span class="cn-pill">${esc(mb(c.audio.size))} recording</span>` : ''}${segs.length ? `<span class="cn-pill">${mmss(c.transcript.seconds || segs[segs.length - 1].e)} transcribed</span>` : ''}</div>
      </div>
      <div class="mt-acts">${canManage() ? '<button class="btn ghost sm" data-cn="edit">Edit</button><button class="btn danger sm" data-cn="delete">Delete</button>' : ''}</div></div>
      ${(() => { const m = c.meetingId && S.meetings.find(x => x.id === c.meetingId); return m ? `<div class="cn-small cn-from">Scheduled call: ${esc(niceDate(m.date))}${m.time ? ' at ' + esc(m.time) : ''}${m.joinUrl ? ` · <a href="${esc(m.joinUrl)}" target="_blank" rel="noopener">${esc(joinHost(m.joinUrl) || 'call')} link</a>` : ''} · <button class="linkbtn" data-meet="${esc(m.id)}">Details</button> · <button class="linkbtn" data-openmeeting="${esc(m.id)}">Open in Meetings</button></div>` : ''; })()}
      <div id="cn-status" class="cn-status" ${S.busy ? '' : 'hidden'}>${esc(S.busy)}</div>
      ${nextStep(stage)}
      ${c.audio && c.audio.complete ? `<div class="cn-player">${S.audioUrl ? `<audio id="cn-audio" controls preload="metadata" src="${S.audioUrl}"></audio>` : '<button class="btn ghost sm" data-cn="play">Load the recording</button>'}<span class="cn-small">${esc(c.audio.name || '')}</span></div>` : ''}
      <nav class="jp-tabs cn-tabs" role="tablist">
        ${[['notes', 'Notes & actions'], ['transcript', 'Transcript'], ['email', 'Follow-up email'], ['privacy', 'Consent & access']].map(([k, l]) => `<button role="tab" type="button" data-cntab="${k}" aria-selected="${S.tab === k}">${l}</button>`).join('')}
      </nav>
      <div id="cn-pane">${pane()}</div>
    </div>`;
  }

  function nextStep(stage) {
    const c = S.call;
    if (S.busy) return '';
    if (stage === 'consent' && c.consent.status === 'pending') return `<div class="cn-next"><b>Record consent first.</b> Once everyone on the call has agreed to it being recorded, mark it under Consent &amp; access and you can upload the recording.<button class="btn sm" data-cntab="privacy">Record consent</button></div>`;
    if (stage === 'consent') return `<div class="cn-next"><b>Notes only.</b> Someone didn’t want to be recorded, so there’s no recording or transcript. You can still write notes and actions by hand.${c.notes ? '' : '<button class="btn sm" data-cn="handnotes">Write notes</button>'}</div>`;
    if (stage === 'audio') return `<div class="cn-next"><b>Add the recording.</b><label class="btn sm cn-upload">Choose file<input type="file" id="cn-file2" accept="audio/*,video/*,.m4a,.mp3,.wav,.webm,.ogg,.flac,.mp4,.mov" hidden></label>${c.notes ? '' : '<button class="linkbtn" data-cn="handnotes">or write notes by hand</button>'}</div>`;
    if (stage === 'transcribe') return `<div class="cn-next"><b>Ready to transcribe.</b> ${S.ai ? 'Takes a minute or two for an hour-long call. Keep this tab open while it runs.' : 'Transcripts need the OpenAI key added in Cloudflare (OPENAI_API_KEY).'}<button class="btn sm" data-cn="transcribe"${S.ai ? '' : ' disabled'}>Transcribe</button></div>`;
    if (stage === 'analyse') return `<div class="cn-next"><b>Transcript done.</b> Name the speakers on the Transcript tab, then make the notes.<button class="btn sm" data-cn="analyse"${S.ai ? '' : ' disabled'}>Make notes</button></div>`;
    return '';
  }

  function pane() {
    if (S.tab === 'transcript') return paneTranscript();
    if (S.tab === 'email') return paneEmail();
    if (S.tab === 'privacy') return panePrivacy();
    return paneNotes();
  }

  /* ---- notes & actions ---- */
  function actionRow(a) {
    const owners = S.people;
    const isOwner = p => p.name === a.owner || p.name.split(' ')[0] === a.owner;
    const isMember = owners.some(isOwner);
    return `<div class="cn-act${a.done ? ' done' : ''}" data-act="${esc(a.id)}">
      <label class="td-on"><input type="checkbox" data-af="done"${a.done ? ' checked' : ''} aria-label="Done"><i></i></label>
      <input data-af="text" value="${esc(a.text)}" aria-label="Action">
      <select data-af="owner" aria-label="Who">
        <option value="">Who?</option>${owners.map(p => `<option${isOwner(p) ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
        <option value="Client"${a.owner === 'Client' ? ' selected' : ''}>Client</option>
        ${a.owner && !isMember && a.owner !== 'Client' ? `<option selected>${esc(a.owner)}</option>` : ''}
      </select>
      <input type="date" data-af="due" value="${esc(a.due)}" aria-label="Due">
      ${a.taskId ? `<span class="cn-task" title="On the Week planner">On the Week · ${esc(firstName(a.taskFor))} ${esc(shortDate(a.taskAt))}</span>`
        : `<button class="linkbtn" data-totask="${esc(a.id)}">Add to Week</button>`}
      <button class="cn-x" data-delact="${esc(a.id)}" aria-label="Remove">×</button>
    </div>`;
  }
  // Actions that can go on the Week: open, not there yet, and owned by someone on the team.
  const taskable = a => !a.done && !a.taskId && a.text && S.people.some(p => p.name === a.owner || p.name.split(' ')[0] === a.owner);
  function paneNotes() {
    const n = S.call.notes;
    if (!n) return (S.call.transcript && S.call.transcript.segments || []).length
      ? '<div class="cn-none">Make the notes from the transcript, or <button class="linkbtn" data-cn="handnotes">write them by hand</button>.</div>'
      : '<div class="cn-none">No notes yet. <button class="linkbtn" data-cn="handnotes">Write notes by hand</button></div>';
    const acts = (n.actions || []).filter(a => a.kind !== 'follow-up'), fus = (n.actions || []).filter(a => a.kind === 'follow-up');
    const open = (n.actions || []).filter(taskable).length;
    return `<form id="cn-notes" autocomplete="off">
      <h5>Summary ${S.call.transcript ? '<button type="button" class="linkbtn" data-cn="analyse">Make again</button>' : ''}</h5>
      <textarea data-nf="summary" rows="4" placeholder="What the call was about and where it landed">${esc(n.summary)}</textarea>
      <div class="grid2 cn-cols">
        <div><h5>Key points</h5><textarea data-nf="key_points" rows="6" placeholder="One per line">${esc((n.key_points || []).join('\n'))}</textarea></div>
        <div><h5>Decisions</h5><textarea data-nf="decisions" rows="6" placeholder="What was agreed, one per line">${esc((n.decisions || []).join('\n'))}</textarea></div>
      </div>
      <h5>Actions ${open ? `<button type="button" class="linkbtn" data-cn="alltasks">Add all ${open} to the Week</button>` : ''}</h5>
      <div class="cn-acts">${acts.map(actionRow).join('') || '<div class="cn-none">No actions.</div>'}</div>
      <button type="button" class="mt-add" data-addact="action">+ Add action</button>
      <h5>Follow-ups</h5>
      <div class="cn-acts">${fus.map(actionRow).join('') || '<div class="cn-none">No follow-ups.</div>'}</div>
      <button type="button" class="mt-add" data-addact="follow-up">+ Add follow-up</button>
      <h5>Deadlines</h5>
      ${(n.deadlines || []).length ? `<dl class="mt-meta cn-dl">${n.deadlines.map(x => `<dt>${esc(x.date ? shortDate(x.date) : 'No date')}</dt><dd>${esc(x.what)}</dd>`).join('')}</dl>` : '<div class="cn-none">No dates mentioned.</div>'}
      <p class="cn-small">${n.at ? `Notes made ${esc(when(n.at))}. Check them against the transcript before acting on them. ` : ''}Changes save as you go. “Add to Week” puts the action on that person’s Week planner on its due date (today if there isn’t one).</p>
    </form>`;
  }

  /* ---- transcript ---- */
  function paneTranscript() {
    const t = S.call.transcript, segs = (t && t.segments) || [];
    if (!segs.length) return '<div class="cn-none">No transcript yet.</div>';
    const labels = [...new Set(segs.map(s => s.sp))];
    const names = [...S.people.map(p => p.name), S.call.link && S.call.link.name].filter(Boolean);
    // Merge back-to-back lines from the same person into one block.
    const blocks = [];
    segs.forEach(s => { const b = blocks[blocks.length - 1]; if (b && b.sp === s.sp && s.s - b.e < 4) { b.t += ' ' + s.t; b.e = s.e; } else blocks.push({ ...s }); });
    const q = S.tq.toLowerCase();
    return `<h5>Speakers</h5>
      <div class="cn-speakers">${labels.map(l => `<label>${esc(l.length <= 2 ? 'Speaker ' + l : l)}<input list="cn-names" data-speaker="${esc(l)}" value="${esc((t.speakers || {})[l] || '')}" placeholder="Who is this?"></label>`).join('')}</div>
      <datalist id="cn-names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="cn-tbar"><input type="search" id="cn-tq" placeholder="Find in this transcript" value="${esc(S.tq)}"><button class="linkbtn" data-cn="copytranscript">Copy transcript</button></div>
      <div class="cn-transcript">${blocks.filter(b => !q || b.t.toLowerCase().includes(q)).map(b => `<p><button class="cn-ts" data-seek="${b.s}">${mmss(b.s)}</button><b class="sp${labels.indexOf(b.sp) % 6}">${esc(speakerName(b.sp))}</b> ${q ? hl(b.t, S.tq) : esc(b.t)}</p>`).join('') || '<div class="cn-none">Not in this transcript.</div>'}</div>
      <p class="cn-small">${t.model ? `Transcribed by ${esc(t.model)} ${esc(when(t.at))}. ` : ''}Speaker labels are the model’s best guess. Name them above and the notes and search will use the names.</p>`;
  }

  /* ---- email ---- */
  function paneEmail() {
    const e = S.call.email;
    const to = S.call.link && S.call.link.email;
    if (!e && !S.call.notes) return '<div class="cn-none">The follow-up email is drafted with the notes.</div>';
    return `<form id="cn-email" autocomplete="off">
      <h5>Draft</h5>
      <label for="cn-esub">Subject</label><input id="cn-esub" value="${esc(e ? e.subject : '')}">
      <label for="cn-ebody" style="margin-top:12px">Email</label><textarea id="cn-ebody" rows="14">${esc(e ? e.body : '')}</textarea>
      <div class="formfoot"><button class="btn sm" type="submit">Save</button><button class="btn ghost sm" type="button" data-cn="copyemail">Copy</button>
        ${to ? `<a class="btn ghost sm" id="cn-mailto" href="#">Open in email to ${esc(to)}</a>` : '<a class="btn ghost sm" id="cn-mailto" href="#">Open in email</a>'}</div>
      <h5>Redraft</h5>
      <div class="cn-tbar"><input id="cn-extra" placeholder="Anything to change? e.g. shorter, mention the moodboard"><button class="btn ghost sm" type="button" data-cn="redraft"${S.ai ? '' : ' disabled'}>Redraft</button></div>
      <p class="cn-small">Nothing is sent from here. Check it, then send it yourself.</p>
    </form>`;
  }

  /* ---- consent & access ---- */
  function panePrivacy() {
    const c = S.call, cs = c.consent || {};
    const log = (c.log || []).slice(0, 25);
    return `<form id="cn-privacy" class="mt-form" autocomplete="off">
      <h5>Recording consent</h5>
      ${consentFields(cs)}
      <p class="cn-small">${cs.updated ? `Last changed ${esc(when(cs.updated))}${cs.recordedBy ? ' by ' + esc(firstName(cs.recordedBy)) : ''}. ` : ''}Marking “Someone said no” deletes the recording straight away.</p>
      <div class="formfoot"><button class="btn sm" type="submit">Save consent</button></div>
      <h5>Who can see this call</h5>
      ${canManage() ? teamBoxes(c.team || [], c.createdBy) + '<div class="formfoot"><button class="btn sm" type="button" data-cn="saveteam">Save who can see it</button></div>'
        : `<p>${(c.team || []).map(firstName).join(', ')}. Only ${esc(firstName(c.createdBy))} or an admin can change this.</p>`}
      ${c.audio && c.audio.complete && canManage() ? '<h5>Recording</h5><p class="cn-small">Delete the recording once the notes are checked if you don’t need it. The transcript and notes stay.</p><div class="formfoot"><button class="btn danger sm" type="button" data-cn="delaudio">Delete the recording</button></div>' : ''}
      <h5>Access log</h5>
      <dl class="mt-meta cn-dl">${log.map(l => `<dt>${esc(when(l.at))}</dt><dd>${esc(firstName(l.who))} ${esc(l.what)}</dd>`).join('')}</dl>
    </form>`;
  }

  /* ---- edit details ---- */
  function renderEdit() {
    const c = S.call;
    $('cn-doc').innerHTML = `<form class="mt-doc mt-form" id="cn-edit" autocomplete="off">
      <div class="mt-head"><div><h4>Edit call</h4></div></div>
      <div class="grid2"><div><label for="cn-title">What was it</label><input id="cn-title" required maxlength="100" value="${esc(c.title)}"></div>
        <div><label for="cn-date">Date</label><input id="cn-date" type="date" value="${esc(c.date)}"></div></div>
      <div class="grid2"><div><label for="cn-link">With</label><select id="cn-link">${linkOptions(c.link)}</select></div>
        <div><label for="cn-other">Name, if they’re not in the list</label><input id="cn-other" maxlength="80" value="${esc(c.link && !c.link.kind ? c.link.name : '')}"></div></div>
      <div class="formfoot"><button class="btn" type="submit">Save</button><button class="btn ghost" type="button" data-cn="canceledit">Cancel</button><span class="cn-err" id="cn-err"></span></div>
    </form>`;
    $('cn-edit').addEventListener('submit', async e => {
      e.preventDefault();
      try { setCall((await api(API + '/' + c.id, 'PUT', { title: $('cn-title').value, date: $('cn-date').value, link: pickLink($('cn-link').value, $('cn-other').value) })).call); renderFilter(); renderCall(); }
      catch (err) { $('cn-err').textContent = err.message; }
    });
  }

  /* ---- team access (admin) ---- */
  function renderAccess() {
    S.view = 'access'; S.sel = null; S.call = null; renderList();
    $('cn-doc').innerHTML = `<div class="mt-doc"><div class="mt-head"><div><h4>Team access</h4><div class="mt-when">Who can use Call Notes. Each person signs in with their own passcode.</div></div>
      <div class="mt-acts"><button class="btn ghost sm" data-cn="cancel">Done</button></div></div>
      <div class="cn-people">${S.people.map(p => `<form class="cn-person" data-person="${esc(p.id)}" autocomplete="off">
        <div><b>${esc(p.name)}</b><span class="cn-small">${p.hasAccess ? (p.admin ? 'Admin' : 'Has access') : 'No access'}</span></div>
        <input type="password" name="pass" minlength="6" autocomplete="new-password" placeholder="${p.hasAccess ? 'New passcode' : 'Give a passcode'}">
        ${p.id === S.me.id ? '<span></span>' : `<label class="cn-check"><input type="checkbox" name="admin"${p.admin ? ' checked' : ''}> Admin</label>`}
        <button class="btn sm" type="submit">${p.hasAccess ? 'Update' : 'Give access'}</button>
        ${p.hasAccess && p.id !== S.me.id ? '<button class="linkbtn" type="button" data-revoke>Remove</button>' : '<span></span>'}
      </form>`).join('')}</div>
      <p class="cn-small">Send each person their passcode yourself, by message rather than email. A new passcode signs them out everywhere. Removing someone stops them opening any call straight away. People come from the Week planner’s team list.</p></div>`;
  }

  /* ---------------- the pipeline: upload, transcribe, notes ---------------- */
  function busy(msg) { S.busy = msg || ''; const el = $('cn-status'); if (el) { el.hidden = !S.busy; el.textContent = S.busy; } }

  async function process(file) {
    const id = S.call.id;
    try {
      await upload(file, id);
      if (S.ai) { await transcribe(file, id); await analyse(id); }
    } catch (e) { toast(e.message); }
    busy(''); if (S.call && S.call.id === id) renderCall();
  }

  async function upload(file, id) {
    if (file.size > 15 * PART) throw new Error('That file is over 300 MB. Export just the audio and try again.');
    const of = Math.max(1, Math.ceil(file.size / PART));
    for (let n = 0; n < of; n++) {
      busy(`Uploading the recording… ${Math.round((n / of) * 100)}%`);
      const q = new URLSearchParams({ part: n, of, name: file.name, type: file.type || '', size: file.size });
      await api(`${API}/${id}/audio?${q}`, 'PUT', file.slice(n * PART, (n + 1) * PART), true);
    }
    S.file = file;
    const d = await api(API + '/' + id); if (S.call && S.call.id === id) setCall(d.call);
    toast('Recording uploaded');
  }

  async function getRecording(id) {
    if (S.file && S.call && S.file.size === (S.call.audio || {}).size) return S.file;
    busy('Fetching the recording…');
    const r = await fetch(`${API}/${id}/audio`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('Could not load the recording.');
    const b = await r.blob();
    return new File([b], (S.call.audio && S.call.audio.name) || 'call', { type: (S.call.audio && S.call.audio.type) || b.type });
  }

  /* Small enough and in a format OpenAI reads: send it as it is. Otherwise
     decode it in the browser at 16 kHz mono and cut 10-minute WAV pieces. */
  async function pieces(file) {
    if (file.size <= DIRECT_MAX && OK_TYPES.test(file.name)) return { list: [{ blob: file, offset: 0, name: file.name }], pcm: null };
    busy('Preparing the audio…');
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) throw new Error('This browser can’t prepare long recordings. Try Chrome on a computer.');
    let buf;
    try { buf = await new Ctx(1, RATE, RATE).decodeAudioData(await file.arrayBuffer()); }
    catch { throw new Error('Couldn’t read the audio in that file. Try exporting it as MP3 or M4A.'); }
    const len = buf.length, ch = buf.numberOfChannels, pcm = new Float32Array(len);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) pcm[i] += d[i] / ch; }
    const rate = buf.sampleRate, step = CHUNK_SECS * rate, list = [];
    for (let i = 0; i < len; i += step) list.push({ blob: wav(pcm.subarray(i, Math.min(len, i + step)), rate), offset: i / rate, name: `part-${list.length + 1}.wav` });
    return { list, pcm, rate };
  }
  function wav(samples, rate) {
    const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([b], { type: 'audio/wav' });
  }
  const dataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });

  /* A 2-10 second sample of each voice from the first piece, so later pieces
     keep the same labels for the same people. */
  async function voiceRefs(segs, pcm, rate) {
    const best = new Map();
    segs.forEach(s => { const d = s.e - s.s; if (d < 2) return; const cur = best.get(s.sp); if (!cur || Math.abs(d - 7) < Math.abs(cur.e - cur.s - 7)) best.set(s.sp, s); });
    const out = [];
    for (const [sp, s] of [...best].slice(0, 4)) {
      const a = Math.floor(s.s * rate), z = Math.floor(Math.min(s.e, s.s + 9) * rate);
      out.push({ name: sp, ref: await dataUrl(wav(pcm.subarray(a, z), rate)) });
    }
    return out;
  }

  async function transcribe(file, id) {
    const { list, pcm, rate } = await pieces(file);
    let segs = [], refs = [], secs = 0, model = '';
    for (let i = 0; i < list.length; i++) {
      busy(list.length > 1 ? `Transcribing part ${i + 1} of ${list.length}… keep this tab open` : 'Transcribing… keep this tab open');
      const f = new FormData();
      f.append('file', list[i].blob, list[i].name); f.append('filename', list[i].name); f.append('offset', list[i].offset);
      refs.forEach(r => { f.append('speaker_name', r.name); f.append('speaker_ref', r.ref); });
      const d = await api(`${API}/${id}/transcribe`, 'POST', f, true);
      segs = segs.concat(d.segments); secs += d.seconds || 0; model = d.model;
      if (i === 0 && pcm && list.length > 1) refs = await voiceRefs(d.segments, pcm, rate);
    }
    if (!segs.length) throw new Error('No speech found in that recording.');
    busy('Saving the transcript…');
    const d = await api(`${API}/${id}`, 'PUT', { transcript: { segments: segs, seconds: secs, model, pieces: list.length } });
    if (S.call && S.call.id === id) setCall(d.call);
  }

  async function analyse(id) {
    busy('Writing the notes and actions…');
    const d = await api(`${API}/${id}/analyse`, 'POST', {});
    if (S.call && S.call.id === id) { setCall(d.call); S.tab = 'notes'; }
    toast('Notes ready');
  }

  /* ---------------- saving edits ---------------- */
  let saveT;
  function readNotes() {
    const f = $('cn-notes'); if (!f) return null;
    const lines = k => f.querySelector(`[data-nf=${k}]`).value.split('\n').map(x => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
    const actions = [...f.querySelectorAll('.cn-act')].map(r => {
      const a = (S.call.notes.actions || []).find(x => x.id === r.dataset.act) || {};
      return { ...a, id: r.dataset.act, text: r.querySelector('[data-af=text]').value, owner: r.querySelector('[data-af=owner]').value,
        due: r.querySelector('[data-af=due]').value, done: r.querySelector('[data-af=done]').checked };
    });
    return { summary: f.querySelector('[data-nf=summary]').value, key_points: lines('key_points'), decisions: lines('decisions'), actions };
  }
  function saveNotesSoon(now) {
    clearTimeout(saveT);
    const id = S.call.id;
    saveT = setTimeout(async () => {
      const notes = readNotes(); if (!notes || !S.call || S.call.id !== id) return;
      S.call.notes = { ...S.call.notes, ...notes };
      try { const d = await api(`${API}/${id}`, 'PUT', { notes }); const cur = S.call; S.call = d.call; setCall(d.call); if (cur !== d.call && now) renderCall(); }
      catch (e) { toast(e.message); }
    }, now ? 0 : 700);
  }

  async function makeTasks(ids) {
    const notes = readNotes(); if (notes) { clearTimeout(saveT); await api(`${API}/${S.call.id}`, 'PUT', { notes }); }
    try {
      const d = await api(`${API}/${S.call.id}/tasks`, 'POST', { actionIds: ids });
      setCall(d.call); renderCall();
      toast(d.made.length ? `${d.made.length} added to the Week` : 'Nothing added');
      if (d.skipped.length) setTimeout(() => toast(d.skipped[0].why), 2300);
    } catch (e) { toast(e.message); }
  }

  /* ---------------- events ---------------- */
  root.addEventListener('click', async e => {
    const t = e.target;
    const item = t.closest('[data-call]'); if (item) return openCall(item.dataset.call);
    const mt = t.closest('[data-meet]'); if (mt) { const m = S.meetings.find(x => x.id === mt.dataset.meet); if (m) { if (!$('cn-doc')) renderMain(); renderScheduled(m); } return; }
    const om = t.closest('[data-openmeeting]'); if (om) { window.dispatchEvent(new CustomEvent('aera:open-meeting', { detail: om.dataset.openmeeting })); return; }
    const cp = t.closest('[data-copy]'); if (cp) { navigator.clipboard.writeText(cp.dataset.copy).then(() => toast('Link copied')).catch(() => toast('Copy failed')); return; }
    const tab = t.closest('[data-cntab]'); if (tab) { S.tab = tab.dataset.cntab; return renderCall(); }
    const seek = t.closest('[data-seek]'); if (seek) { const a = $('cn-audio'); if (a) { a.currentTime = +seek.dataset.seek; a.play(); } else toast('Load the recording first'); return; }
    const tt = t.closest('[data-totask]'); if (tt) return makeTasks([tt.dataset.totask]);
    const da = t.closest('[data-delact]'); if (da) { S.call.notes.actions = readNotes().actions.filter(a => a.id !== da.dataset.delact); renderCall(); return saveNotesSoon(true); }
    const aa = t.closest('[data-addact]'); if (aa) { const n = readNotes(); S.call.notes = { ...S.call.notes, ...n }; S.call.notes.actions.push({ id: crypto.randomUUID(), text: '', owner: '', due: '', kind: aa.dataset.addact, done: false }); renderCall(); const rows = root.querySelectorAll('.cn-act [data-af=text]'); const last = [...rows].find(r => !r.value); if (last) last.focus(); return; }
    const rv = t.closest('[data-revoke]'); if (rv) { const id = rv.closest('[data-person]').dataset.person; try { await api(API + '/auth', 'POST', { op: 'revoke', memberId: id }); toast('Access removed'); const d = await api(API); S.people = d.people; renderAccess(); } catch (err) { toast(err.message); } return; }
    const b = t.closest('[data-cn]'); if (!b) return;
    const act = b.dataset.cn;
    try {
      if (act === 'new') { S.view = 'new'; return $('cn-doc') ? renderNew() : renderMain(); }
      if (act === 'schedule') { S.view = 'schedule'; S.meet = null; return $('cn-doc') ? renderSchedule() : renderMain(); }
      if (act === 'editmeet') return renderSchedule(S.meet);
      if (act === 'backmeet') return renderScheduled(S.meet);
      if (act === 'notesfrommeet') return notesFromMeeting(S.meet);
      if (act === 'delmeet') {
        if (!confirm(`Delete “${S.meet.title}” from Meetings and the Week planner?`)) return;
        const r = await fetch('/portal/api/meetings', { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: S.meet.id }) });
        const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not delete');
        S.meetings = d.meetings || []; S.meet = null; S.view = 'list'; window.dispatchEvent(new CustomEvent('aera:meetings-changed')); toast('Deleted'); return renderMain();
      }
      if (act === 'cancel') { S.view = 'list'; S.call = null; S.sel = null; return renderMain(); }
      if (act === 'access') return renderAccess();
      if (act === 'signout') { await api(API + '/auth', 'POST', { op: 'logout' }); S.call = null; S.sel = null; return load(); }
      if (act === 'edit') return renderEdit();
      if (act === 'canceledit') return renderCall();
      if (act === 'delete') {
        if (!confirm(`Delete “${S.call.title}”, its recording, transcript and notes? This can’t be undone.`)) return;
        await api(`${API}/${S.call.id}`, 'DELETE'); S.calls = S.calls.filter(c => c.id !== S.call.id); S.call = null; S.sel = null; S.view = 'list'; renderFilter(); return renderMain();
      }
      if (act === 'play') {
        b.disabled = true; b.textContent = 'Loading…';
        const f = await getRecording(S.call.id); busy(''); S.audioUrl = URL.createObjectURL(f); return renderCall();
      }
      if (act === 'transcribe') { const id = S.call.id; b.disabled = true; try { const f = await getRecording(id); await transcribe(f, id); await analyse(id); } finally { busy(''); } return renderCall(); }
      if (act === 'analyse') {
        if (S.call.notes && S.call.notes.at && !confirm('Make the notes again from the transcript? Actions already ticked off or added to the Week are kept; the rest are replaced.')) return;
        b.disabled = true; try { await analyse(S.call.id); } finally { busy(''); } return renderCall();
      }
      if (act === 'handnotes') { const d = await api(`${API}/${S.call.id}`, 'PUT', { notes: { summary: '' } }); setCall(d.call); S.tab = 'notes'; return renderCall(); }
      if (act === 'alltasks') { const n = readNotes(); return makeTasks(n.actions.filter(taskable).map(a => a.id)); }
      if (act === 'copytranscript') {
        const text = S.call.transcript.segments.map(s => `[${mmss(s.s)}] ${speakerName(s.sp)}: ${s.t}`).join('\n');
        await navigator.clipboard.writeText(text); return toast('Transcript copied');
      }
      if (act === 'copyemail') { await navigator.clipboard.writeText(`Subject: ${$('cn-esub').value}\n\n${$('cn-ebody').value}`); return toast('Email copied'); }
      if (act === 'redraft') {
        b.disabled = true; busy('Redrafting the email…');
        try { const d = await api(`${API}/${S.call.id}/email`, 'POST', { extra: $('cn-extra').value }); setCall(d.call); } finally { busy(''); }
        return renderCall();
      }
      if (act === 'saveteam') {
        const team = [...root.querySelectorAll('#cn-privacy [name=cteam]:checked')].map(x => x.value);
        setCall((await api(`${API}/${S.call.id}`, 'PUT', { team })).call); toast('Saved'); return renderCall();
      }
      if (act === 'delaudio') {
        if (!confirm('Delete the recording? The transcript and notes stay.')) return;
        setCall((await api(`${API}/${S.call.id}/audio`, 'DELETE')).call); if (S.audioUrl) { URL.revokeObjectURL(S.audioUrl); S.audioUrl = null; } toast('Recording deleted'); return renderCall();
      }
    } catch (err) { busy(''); toast(err.message); if (S.call) renderCall(); }
  });

  root.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'cn-file2' && t.files[0]) return process(t.files[0]);
    if (t.closest('#cn-notes')) return saveNotesSoon(t.matches('[data-af=done]'));
    if (t.matches('[data-speaker]')) {
      const speakers = {}; root.querySelectorAll('[data-speaker]').forEach(i => { if (i.value.trim()) speakers[i.dataset.speaker] = i.value.trim(); });
      try { setCall((await api(`${API}/${S.call.id}`, 'PUT', { speakers })).call); renderCall(); } catch (err) { toast(err.message); }
    }
    if (t.closest('#cn-privacy') && t.name === 'cstatus' && t.value === 'declined' && S.call.audio) toast('Saving this will delete the recording.');
  });
  root.addEventListener('input', e => {
    if (e.target.closest('#cn-notes') && !e.target.matches('[data-af=done]')) saveNotesSoon(false);
    if (e.target.id === 'cn-tq') { S.tq = e.target.value; const pos = e.target.selectionStart; $('cn-pane').innerHTML = paneTranscript(); const i = $('cn-tq'); i.focus(); i.setSelectionRange(pos, pos); }
  });
  root.addEventListener('submit', async e => {
    const f = e.target;
    if (f.id === 'cn-sched') { e.preventDefault(); return saveSchedule(); }
    if (f.id === 'cn-email') {
      e.preventDefault();
      try { setCall((await api(`${API}/${S.call.id}`, 'PUT', { email: { subject: $('cn-esub').value, body: $('cn-ebody').value } })).call); toast('Saved'); } catch (err) { toast(err.message); }
    }
    if (f.id === 'cn-privacy') {
      e.preventDefault();
      const consent = readConsent(f);
      if (consent.status === 'declined' && S.call.audio && !confirm('Someone said no, so the recording will be deleted now. Carry on?')) return;
      try { setCall((await api(`${API}/${S.call.id}`, 'PUT', { consent })).call); toast('Consent saved'); renderCall(); } catch (err) { toast(err.message); }
    }
    if (f.matches('[data-person]')) {
      e.preventDefault();
      const body = { op: 'grant', memberId: f.dataset.person, passcode: f.pass.value };
      if (f.admin) body.admin = f.admin.checked;
      try { await api(API + '/auth', 'POST', body); toast('Saved'); const d = await api(API); S.people = d.people; renderAccess(); } catch (err) { toast(err.message); }
    }
  });
  // The mailto link is built when clicked so it carries the latest edits.
  root.addEventListener('click', e => {
    const m = e.target.closest('#cn-mailto'); if (!m) return;
    e.preventDefault();
    const to = (S.call.link && S.call.link.email) || '';
    location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent($('cn-esub').value)}&body=${encodeURIComponent($('cn-ebody').value)}`;
  });
  window.addEventListener('beforeunload', e => { if (S.busy) { e.preventDefault(); e.returnValue = ''; } });

  function init() { if (S.started) return; S.started = true; load(); }
  // From the Meetings tab: open a call's notes, or schedule/notes views.
  window.addEventListener('aera:open-call', e => {
    document.querySelector('nav.tabs [data-tab="calls"]')?.click();
    const id = e.detail; if (!id) return;
    if (S.me) openCall(id); else { S.sel = id; init(); }
  });
  window.addEventListener('aera:calls-refresh-meetings', async () => { if (S.me) { await loadMeetings(); renderList(); } });
  document.querySelector('nav.tabs [data-tab="calls"]')?.addEventListener('click', init);
  if (!root.hidden || location.hash === '#calls') init();
})();
