/* Recordings, transcripts, notes and follow-up emails, drawn inside the meeting
   they belong to (portal/index.html draws the list and the minutes, and calls
   AeraCalls.start() with what both share). A recording with no meeting gets its
   own line in the same list. Every request goes to /portal/api/calls, which needs
   you to be signed in as yourself, and only returns what's shared with you, so
   nobody else sees that a recording exists. Minutes and to-dos are the team's;
   everything here isn't. Nothing is kept in the browser after the tab closes. */
window.AeraCalls = (() => {
  'use strict';
  let root = null, P = null;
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
    const res = await fetch(url, { method, credentials: 'same-origin', keepalive: method === 'DELETE',
      headers: body && !raw ? { 'Content-Type': 'application/json' } : undefined,
      body: raw ? body : body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && data.error === 'locked') { S.me = null; load(); throw new Error('Sign in as yourself to open recordings.'); }
    // Any other 401 outside sign-in is the portal password lapsing: reload to the login page.
    if (res.status === 401 && !url.endsWith('/auth')) { location.reload(); throw new Error('signed out'); }
    if (!res.ok) throw new Error(data.message || data.error || 'Request failed');
    return data;
  }

  const S = { started: false, loaded: false, me: null, people: [], calls: [], sel: null, call: null, meet: null, results: null,
    jobs: [], leads: [], ai: false, storage: 'kv', busy: '', busyId: '', file: null, audioUrl: null, tab: 'notes', tq: '' };
  const person = id => S.people.find(p => p.id === id) || { id, name: id };
  const firstName = id => person(id).name.split(' ')[0];
  const withAccess = () => S.people.filter(p => p.hasAccess);

  /* ---------------- loading ---------------- */
  async function load() {
    loadLinks();
    let d;
    try { d = await api(API); } catch (e) { if (S.me) toast(e.message); return; }
    if (d.locked) Object.assign(S, { me: null, people: [], calls: [], call: null });
    else Object.assign(S, { me: d.me, people: d.people, calls: (d.calls || []).filter(c => !AeraShell.gone.has(c.id)), ai: d.ai, storage: d.storage });
    S.loaded = true;
    P.loaded();
  }
  async function loadLinks() {
    const get = u => fetch(u, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    const [j, l] = await Promise.all([get('/portal/api/jobs'), get('/portal/api/leads')]);
    S.jobs = (j.jobs || []).filter(x => x.client).map(x => ({ kind: 'job', id: x.id, name: x.client, email: x.email || '', active: x.active !== false }));
    S.leads = (l.leads || []).filter(x => x.name && x.status !== 'Dismissed').map(x => ({ kind: 'lead', id: x.id, name: x.name, email: x.email || '' }));
    document.querySelectorAll('select[data-links]').forEach(sel => { const v = sel.value, x = known(v); sel.innerHTML = linkOptions(x || (sel.dataset.links ? JSON.parse(sel.dataset.links) : null)); if (v) sel.value = v; });
  }

  /* ---------------- which meeting a recording belongs to ----------------
     It says so itself (meetingId), or it's the only meeting that day with the same
     name or person in it. 'none' means someone asked for it to be kept on its own. */
  const STOP = new Set('call calls meeting meetings with the and for from about team aera notes recording chat catch video zoom google meet teams first second new'.split(' '));
  const low = s => String(s || '').trim().toLowerCase();
  function words(...parts) {
    const team = new Set(P.members().map(m => low(m.name)).flatMap(n => n.split(/\s+/)));
    return new Set(low(parts.join(' ')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !/^\d+$/.test(w) && !STOP.has(w) && !team.has(w)));
  }
  const mWords = m => words(m.title, m.withName, m.attendees);
  const share = (a, b) => [...a].some(w => b.has(w));
  function meetingOf(c) {
    if (c.meetingId === 'none') return null;
    const all = P.meetings(), said = c.meetingId && all.find(m => m.id === c.meetingId || (m.was || []).includes(c.meetingId));
    if (said) return said;
    const day = all.filter(m => c.date && m.date === c.date), same = day.filter(m => low(m.title) === low(c.title));
    if (same.length === 1) return same[0];
    const w = words(c.title, c.link && c.link.name), near = day.filter(m => share(w, mWords(m)));
    return near.length === 1 ? near[0] : null;
  }
  const recs = m => S.calls.filter(c => meetingOf(c) === m);
  const loose = () => S.calls.filter(c => !meetingOf(c));
  /* Another entry that looks like the same meeting: same day, and the same time or the same person or name. */
  const twin = m => P.meetings().find(x => x !== m && x.date && x.date === m.date && !(x.apart || []).includes(m.id) && !(m.apart || []).includes(x.id)
    && ((x.time && x.time === m.time && (x.tz || '') === (m.tz || '')) || share(mWords(x), mWords(m))));

  async function search(q) {
    if (q.length < 2 || !S.me) { S.results = null; return; }
    try { S.results = (await api(API + '/search?q=' + encodeURIComponent(q))).results; } catch (e) { toast(e.message); }
  }
  const hl = (text, q) => { const t = esc(text); if (!q) return t; const i = t.toLowerCase().indexOf(esc(q).toLowerCase()); return i < 0 ? t : t.slice(0, i) + '<mark>' + t.slice(i, i + esc(q).length) + '</mark>' + t.slice(i + esc(q).length); };
  const hits = (c, q) => (((S.results || []).find(x => x.id === c.id) || {}).hits || []).slice(0, 2).map(h => `<span class="cn-hit">${esc(h.sp)}: ${hl(h.text, q)}</span>`).join('');
  const state = c => c.transcribed || c.analysed ? 'notes in' : c.hasAudio ? 'recording in' : 'notes started';

  /* What goes on a meeting's minutes about recordings, when there's nothing to open yet. */
  function prompt(m) {
    if (!S.loaded || (m.date && m.date > today())) return '';
    if (!S.me) return '<div class="cn-next">Recordings and transcripts are only open to the people they’re shared with.<a class="btn ghost sm" href="/portal/signin">Sign in as yourself</a></div>';
    return `<div class="cn-next"><b>Was it recorded?</b> Add the recording for a transcript, notes and a follow-up email.<button class="btn ghost sm" data-cn="addto" data-id="${esc(m.id)}">Add recording or notes</button></div>`;
  }
  const splitNames = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
  function preFrom(m) {
    const ids = splitNames(m.attendees).map(n => (S.people.find(p => p.name === n || low(p.name.split(' ')[0]) === low(n.split(' ')[0])) || {}).id).filter(Boolean);
    return { title: m.title, date: m.date, link: m.withKind ? { kind: m.withKind, id: m.withId } : null, other: m.withKind ? '' : m.withName, team: ids, meetingId: m.id };
  }

  /* ---------------- new call ---------------- */
  function linkOptions(cur) {
    const o = (x) => `<option value="${esc(x.kind + ':' + x.id)}"${cur && cur.kind === x.kind && cur.id === x.id ? ' selected' : ''}>${esc(x.name)}</option>`;
    const jobs = S.jobs.filter(j => j.active || (cur && cur.id === j.id)), gone = cur && cur.kind && cur.name && ![...jobs, ...S.leads].some(x => x.kind === cur.kind && x.id === cur.id);
    return `<option value="">Someone else (type below)</option>${gone ? o(cur) : ''}
      ${jobs.length ? `<optgroup label="Clients">${jobs.map(o).join('')}</optgroup>` : ''}
      ${S.leads.length ? `<optgroup label="Leads">${S.leads.map(o).join('')}</optgroup>` : ''}`;
  }
  function known(v) {
    const [kind, ...rest] = String(v || '').split(':'); const id = rest.join(':');
    return [...S.jobs, ...S.leads].find(y => y.kind === kind && y.id === id);
  }
  /* `was` is what it said before, in case the lists haven't loaded or it's since been archived. */
  function pickLink(v, typed, was) {
    const x = known(v) || (v && was && was.kind + ':' + was.id === v ? was : null);
    return x ? { kind: x.kind, id: x.id, name: x.name, email: x.email || '' } : { kind: '', id: '', name: typed || '', email: '' };
  }
  const teamBoxes = (on, lockId) => `<div class="mt-ppl">${withAccess().map(p => `<label><input type="checkbox" name="cteam" value="${esc(p.id)}"${on.includes(p.id) ? ' checked' : ''}${p.id === lockId ? ' disabled' : ''}><i></i>${esc(p.name.split(' ')[0])}${p.admin ? ' <span class="cn-dim">(admin)</span>' : ''}</label>`).join('')}</div>
    <p class="cn-small">Only these people can open the recording, transcript and notes, or tell that they’re here. Admins can always see them. ${S.people.length > withAccess().length ? 'People without their own sign-in aren’t listed.' : ''}</p>`;

  const near = date => P.meetings().filter(m => m.date && m.date <= today()).sort((a, b) => Math.abs(new Date(a.date) - new Date(date)) - Math.abs(new Date(b.date) - new Date(date)) || b.date.localeCompare(a.date)).slice(0, 25);
  function renderNew(pre = {}) {
    const m = pre.meetingId && P.meetings().find(x => x.id === pre.meetingId);
    S.call = null; S.sel = null; P.form();
    const team0 = [...new Set([S.me.id, ...(pre.team || [])])];
    $('cn-doc').innerHTML = `<form class="mt-doc mt-form cn-form" id="cn-new" autocomplete="off">
      <div class="mt-head"><div><h4>Add a recording</h4><div class="mt-when">${m ? esc(m.title) + ', ' + esc(niceDate(m.date)) : 'Add the file now or later.'}</div></div></div>
      ${m ? '' : `<label for="cn-part">Which meeting is it from?</label><select id="cn-part"><option value="">One that isn’t in the list</option>${near(today()).map(x => `<option value="${esc(x.id)}">${esc(shortDate(x.date))}, ${esc(x.title)}</option>`).join('')}</select>
      <div id="cn-own"><div class="grid2">
        <div><label for="cn-title">What was it</label><input id="cn-title" required maxlength="100" placeholder="e.g. Discovery call, venue film"></div>
        <div><label for="cn-date">Date</label><input id="cn-date" type="date" value="${esc(today())}"></div>
      </div>
      <div class="grid2">
        <div><label for="cn-link">With</label><select id="cn-link" data-links="">${linkOptions()}</select></div>
        <div><label for="cn-other">Name, if they’re not in the list</label><input id="cn-other" maxlength="80"></div>
      </div></div>`}
      <h5>Recording</h5>
      <div id="cn-filebox"><input id="cn-file" type="file" aria-label="Recording" accept="audio/*,video/*,.m4a,.mp3,.wav,.webm,.ogg,.flac,.mp4,.mov">
        <p class="cn-small">Audio or video, up to 300 MB. Phone voice memos and Zoom or Meet recordings all work. Leave it empty to write notes by hand.</p></div>
      <h5>Who can see it</h5>${teamBoxes(team0, S.me.id)}
      <div class="formfoot"><button class="btn" type="submit">Save</button><button class="btn ghost" type="button" data-cn="cancel">Cancel</button><span class="cn-err" id="cn-err" role="alert"></span></div>
    </form>`;
    const form = $('cn-new'), part = $('cn-part');
    if (part) part.addEventListener('change', () => {
      $('cn-own').hidden = !!part.value; $('cn-title').required = !part.value;
      const x = P.meetings().find(y => y.id === part.value), ids = x ? preFrom(x).team : [];
      form.querySelectorAll('[name=cteam]').forEach(b => { if (!b.disabled) b.checked = ids.includes(b.value); });
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const file = $('cn-file').files[0], go = form.querySelector('[type=submit]');
      if (file && file.size > 15 * PART) { $('cn-err').textContent = 'That file is over 300 MB. Export just the audio and try again.'; return; }
      const from = m || (part.value && P.meetings().find(x => x.id === part.value)), pf = from && preFrom(from);
      const body = { ...(pf ? { title: pf.title, date: pf.date, link: from.withKind ? pickLink(from.withKind + ':' + from.withId, '', { kind: from.withKind, id: from.withId, name: from.withName }) : pickLink('', from.withName), meetingId: from.id }
        : { title: $('cn-title').value, date: $('cn-date').value, link: pickLink($('cn-link').value, $('cn-other').value), meetingId: '' }),
        team: [...form.querySelectorAll('[name=cteam]:checked')].map(x => x.value) };
      go.disabled = true;
      let d; try { d = await api(API, 'POST', body); } catch (err) { $('cn-err').textContent = err.message; go.disabled = false; return; }
      S.calls.unshift(summary(d.call)); S.sel = d.call.id; S.call = d.call;
      P.open(d.call.id, 'notes');
      if (file) process(file, d.call.id);
    });
  }
  const summary = c => ({ id: c.id, title: c.title, date: c.date, link: c.link, team: c.team, createdBy: c.createdBy, meetingId: c.meetingId || '',
    hasAudio: !!(c.audio && c.audio.complete), transcribed: !!(c.transcript && c.transcript.segments && c.transcript.segments.length),
    analysed: !!(c.notes && c.notes.at), actionsOpen: ((c.notes && c.notes.actions) || []).filter(a => !a.done).length, updated: c.updated });
  function setCall(c) {
    if (S.sel === c.id) S.call = c;
    const i = S.calls.findIndex(x => x.id === c.id);
    if (i > -1) S.calls[i] = summary(c); else S.calls.unshift(summary(c));
    P.list();
  }

  /* ---------------- one recording ---------------- */
  /* Draws it in #cn-doc, on the tab index.html asked for. */
  async function show(id, tab, m) {
    S.tab = tab; S.meet = m || null;
    if (S.sel === id && S.call && S.call.id === id) return renderCall();
    S.sel = id; S.call = null; S.tq = '';
    if (S.audioUrl) { URL.revokeObjectURL(S.audioUrl); S.audioUrl = null; }
    $('cn-doc').innerHTML = '<div class="empty">Loading…</div>';
    let c;
    try { c = (await api(API + '/' + encodeURIComponent(id))).call; } catch (e) { if (S.sel === id && $('cn-doc')) $('cn-doc').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
    if (S.sel !== id) return;
    S.call = c; renderCall();
  }

  const speakerName = sp => (S.call.transcript && S.call.transcript.speakers && S.call.transcript.speakers[sp]) || (sp.length <= 2 ? 'Speaker ' + sp : sp);
  const canManage = () => S.me.admin || S.call.createdBy === S.me.id;

  function renderCall() {
    const c = S.call, box = $('cn-doc'); if (!c || !box || S.sel !== c.id || $('cn-new')) return;
    const segs = (c.transcript && c.transcript.segments) || [], working = S.busy && S.busyId === c.id;
    const stage = !(c.audio && c.audio.complete) && !segs.length ? 'audio' : !segs.length ? 'transcribe' : !c.notes ? 'analyse' : 'done';
    const who = [...new Set([c.createdBy, ...(c.team || [])])].map(id => id === S.me.id ? 'you' : firstName(id)), last = who.length > 1 ? ' and ' + who.pop() : '';
    box.innerHTML = `<div class="cn-doc">
      <p class="cn-small cn-who">Shared with ${esc(who.join(', ') + last)}.${c.audio && c.audio.complete ? ` ${esc(mb(c.audio.size))} recording${segs.length ? `, ${mmss(c.transcript.seconds || segs[segs.length - 1].e)} transcribed` : ''}.` : ''}</p>
      <div id="cn-status" class="cn-status" role="status" ${working ? '' : 'hidden'}>${esc(working ? S.busy : '')}</div>
      ${working ? '' : nextStep(stage)}
      ${c.audio && c.audio.complete ? `<div class="cn-player">${S.audioUrl ? `<audio id="cn-audio" controls preload="metadata" src="${S.audioUrl}"></audio>` : '<button class="btn ghost sm" data-cn="play">Load the recording</button>'}<span class="cn-small">${esc(c.audio.name || '')}</span></div>` : ''}
      <div id="cn-pane">${pane()}</div>
    </div>`;
  }

  function nextStep(stage) {
    const c = S.call;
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
  /* Once an action is on the meeting's to-dos, that's the one people tick and change. This list only points at it. */
  const onTodos = a => String(a.taskId || '').startsWith('todo:');
  function actionRow(a) {
    const owners = S.people;
    const isOwner = p => p.name === a.owner || p.name.split(' ')[0] === a.owner;
    const isMember = owners.some(isOwner);
    const given = onTodos(a) && S.meet && (S.meet.actions || []).find(x => x.id === a.id);
    if (given) return `<div class="cn-act given${given.done ? ' done' : ''}" data-act="${esc(a.id)}"><span class="cn-gt">${esc(given.text)}</span><span>${esc(given.owner || 'Needs someone')}</span><span>${given.done ? 'Done' : given.due ? esc(shortDate(given.due)) : ''}</span><button type="button" class="linkbtn" data-mttab="minutes">On the to-dos</button></div>`;
    return `<div class="cn-act${a.done ? ' done' : ''}" data-act="${esc(a.id)}">
      <label class="td-on"><input type="checkbox" data-af="done"${a.done ? ' checked' : ''} aria-label="Done"><i></i></label>
      <input data-af="text" value="${esc(a.text)}" aria-label="Action">
      <select data-af="owner" aria-label="Who">
        <option value="">Who?</option>${owners.map(p => `<option${isOwner(p) ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}
        <option value="Client"${a.owner === 'Client' ? ' selected' : ''}>Client</option>
        ${a.owner && !isMember && a.owner !== 'Client' ? `<option selected>${esc(a.owner)}</option>` : ''}
      </select>
      <input type="date" data-af="due" value="${esc(a.due)}" aria-label="Due">
      ${onTodos(a) ? '<span class="cn-task">Was on the to-dos</span>' : a.taskId ? `<span class="cn-task" title="On the Week planner">On the Week · ${esc(firstName(a.taskFor))} ${esc(shortDate(a.taskAt))}</span>`
        : `<button type="button" class="linkbtn" data-totask="${esc(a.id)}">${S.meet ? 'Add to to-dos' : 'Add to Week'}</button>`}
      <button type="button" class="cn-x" data-delact="${esc(a.id)}" aria-label="Remove">×</button>
    </div>`;
  }
  // Actions that can go on the Week: open, not there yet, and owned by someone on the team.
  const taskable = a => !a.done && !a.taskId && a.text && (S.meet ? a.owner !== 'Client' : true) && (S.meet || S.people.some(p => p.name === a.owner || p.name.split(' ')[0] === a.owner));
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
      <h5>Actions ${open > 1 ? `<button type="button" class="linkbtn" data-cn="alltasks">Add all ${open} to the ${S.meet ? 'to-dos' : 'Week'}</button>` : ''}</h5>
      <div class="cn-acts">${acts.map(actionRow).join('') || '<div class="cn-none">No actions.</div>'}</div>
      <button type="button" class="mt-add" data-addact="action">+ Add action</button>
      <h5>Follow-ups</h5>
      <div class="cn-acts">${fus.map(actionRow).join('') || '<div class="cn-none">No follow-ups.</div>'}</div>
      <button type="button" class="mt-add" data-addact="follow-up">+ Add follow-up</button>
      <h5>Deadlines</h5>
      ${(n.deadlines || []).length ? `<dl class="mt-meta cn-dl">${n.deadlines.map(x => `<dt>${esc(x.date ? shortDate(x.date) : 'No date')}</dt><dd>${esc(x.what)}</dd>`).join('')}</dl>` : '<div class="cn-none">No dates mentioned.</div>'}
      <p class="cn-small">${n.at ? `Notes made ${esc(when(n.at))}. Check them against the transcript before acting on them. ` : ''}Changes save as you go. ${S.meet ? '“Add to to-dos” puts that one line on the meeting, where the whole team can see it. The rest of this stays with the people it’s shared with.' : '“Add to Week” puts the action on that person’s Week planner on its due date (today if there isn’t one).'}</p>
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

  /* ---- access ---- */
  function panePrivacy() {
    const c = S.call;
    const log = (c.log || []).slice(0, 25);
    return `<form id="cn-privacy" class="mt-form" autocomplete="off">
      <h5>Who can see this</h5>
      ${canManage() ? teamBoxes(c.team || [], c.createdBy) + '<div class="formfoot"><button class="btn sm" type="button" data-cn="saveteam">Save who can see it</button></div>'
        : `<p>${(c.team || []).map(firstName).join(', ')}. Only ${esc(firstName(c.createdBy))} or an admin can change this.</p>`}
      ${c.audio && c.audio.complete && canManage() ? '<h5>Recording</h5><p class="cn-small">Delete the recording once the notes are checked if you don’t need it. The transcript and notes stay.</p><div class="formfoot"><button class="btn danger sm" type="button" data-cn="delaudio">Delete the recording</button></div>' : ''}
      ${canManage() ? `<h5>${S.meet ? 'Part of this meeting' : 'On its own'}</h5><div class="formfoot">${S.meet ? '<button class="btn ghost sm" type="button" data-cn="apart">Keep it separate from this meeting</button><button class="btn danger sm" type="button" data-cn="delete">Delete recording and notes</button>' : '<button class="btn ghost sm" type="button" data-cn="edit">Add it to a meeting</button>'}</div>` : ''}
      <h5>Access log</h5>
      <dl class="mt-meta cn-dl">${log.map(l => `<dt>${esc(when(l.at))}</dt><dd>${esc(firstName(l.who))} ${esc(l.what)}</dd>`).join('')}</dl>
    </form>`;
  }

  /* ---- edit details ---- */
  function renderEdit() {
    const c = S.call; P.form();
    $('cn-doc').innerHTML = `<form class="mt-doc mt-form" id="cn-edit" autocomplete="off">
      <div class="mt-head"><div><h4>Edit recording</h4></div></div>
      <label for="cn-part">Which meeting is it from?</label><select id="cn-part"><option value="">Keep it on its own</option>${near(c.date).map(x => `<option value="${esc(x.id)}">${esc(shortDate(x.date))}, ${esc(x.title)}</option>`).join('')}</select>
      <div class="grid2"><div><label for="cn-title">What was it</label><input id="cn-title" required maxlength="100" value="${esc(c.title)}"></div>
        <div><label for="cn-date">Date</label><input id="cn-date" type="date" value="${esc(c.date)}"></div></div>
      <div class="grid2"><div><label for="cn-link">With</label><select id="cn-link" data-links="${esc(JSON.stringify(c.link || null))}">${linkOptions(c.link)}</select></div>
        <div><label for="cn-other">Name, if they’re not in the list</label><input id="cn-other" maxlength="80" value="${esc(c.link && !c.link.kind ? c.link.name : '')}"></div></div>
      <div class="formfoot"><button class="btn" type="submit">Save</button><button class="btn ghost" type="button" data-cn="canceledit">Cancel</button><span class="cn-err" id="cn-err"></span></div>
    </form>`;
    $('cn-edit').addEventListener('submit', async e => {
      e.preventDefault();
      const to = $('cn-part').value;
      try { setCall((await api(API + '/' + c.id, 'PUT', { title: $('cn-title').value, date: $('cn-date').value, link: pickLink($('cn-link').value, $('cn-other').value, c.link), ...(to ? { meetingId: to } : {}) })).call); P.open(c.id, 'notes'); }
      catch (err) { $('cn-err').textContent = err.message; }
    });
  }

  /* ---- team access (admin) ---- */
  function renderAccess() {
    S.sel = null; S.call = null; P.form();
    $('cn-doc').innerHTML = `<div class="mt-doc"><div class="mt-head"><div><h4>Team access</h4><div class="mt-when">Everyone on the team sees meetings and minutes. Recordings and notes are only open to the people they’re shared with, and to admins.</div></div>
      <div class="mt-acts"><button class="btn ghost sm" data-cn="cancel">Done</button></div></div>
      <div class="cn-people">${S.people.map(p => `<div class="cn-person"><b>${esc(p.name)}</b>${!p.hasAccess ? '<span class="cn-small">No sign-in yet</span>'
        : p.owner || p.id === S.me.id ? '<span class="cn-small">Admin</span>'
        : `<label class="cn-check"><input type="checkbox" data-admin="${esc(p.id)}"${p.admin ? ' checked' : ''}> Admin</label>`}</div>`).join('')}</div>
      <p class="cn-small">Jack gives people their sign-in links from Private.</p></div>`;
  }

  /* ---------------- the pipeline: upload, transcribe, notes ---------------- */
  function busy(msg, id) { S.busy = msg || ''; if (id) S.busyId = id; const el = $('cn-status'); if (el && S.call && S.call.id === S.busyId) { el.hidden = !S.busy; el.textContent = S.busy; } }

  async function process(file, id = S.call.id) {
    busy('Uploading the recording…', id); renderCall();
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
      busy(`Uploading the recording… ${Math.round((n / of) * 100)}%`, id);
      const q = new URLSearchParams({ part: n, of, name: file.name, type: file.type || '', size: file.size });
      await api(`${API}/${id}/audio?${q}`, 'PUT', file.slice(n * PART, (n + 1) * PART), true);
    }
    S.file = file;
    const d = await api(API + '/' + id); setCall(d.call);
    toast('Recording uploaded');
  }

  async function getRecording(id) {
    if (S.file && S.call && S.file.size === (S.call.audio || {}).size) return S.file;
    busy('Fetching the recording…', id);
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
    setCall(d.call);
  }

  async function analyse(id) {
    busy('Writing the notes and actions…');
    const d = await api(`${API}/${id}/analyse`, 'POST', {});
    setCall(d.call);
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
    saveT = setTimeout(() => flush(now), now ? 0 : 700);
  }
  /* Saves what's typed. index.html calls it before it draws something else here, so leaving a tab never loses the last few words. */
  async function flush(redraw) {
    if (!saveT) return;
    clearTimeout(saveT); saveT = 0;
    const notes = S.call && readNotes(), id = S.call && S.call.id; if (!notes) return;
    S.call.notes = { ...S.call.notes, ...notes };
    try { const d = await api(`${API}/${id}`, 'PUT', { notes }); if (saveT) return; setCall(d.call); if (redraw) renderCall(); }
    catch (e) { toast(e.message); }
  }

  async function makeTasks(ids) {
    const notes = readNotes(); if (notes) { clearTimeout(saveT); saveT = 0; await api(`${API}/${S.call.id}`, 'PUT', { notes }); }
    try {
      const d = await api(`${API}/${S.call.id}/tasks`, 'POST', { actionIds: ids, ...(S.meet ? { meetingId: S.meet.id } : {}) });
      if (d.actions && S.meet) S.meet.actions = d.actions;
      setCall(d.call); renderCall();
      toast(d.made.length ? `${d.made.length} added to the ${d.actions ? 'to-dos' : 'Week'}` : 'Nothing added');
      if (d.skipped.length) setTimeout(() => toast(d.skipped[0].why), 2300);
    } catch (e) { toast(e.message); }
  }

  /* ---------------- events ---------------- */
  async function onClick(e) {
    const t = e.target;
    const cp = t.closest('[data-copy]'); if (cp) { navigator.clipboard.writeText(cp.dataset.copy).then(() => toast('Link copied')).catch(() => toast('Copy failed')); return; }
    const seek = t.closest('[data-seek]'); if (seek) { const a = $('cn-audio'); if (a) { a.currentTime = +seek.dataset.seek; a.play(); } else toast('Load the recording first'); return; }
    const tt = t.closest('[data-totask]'); if (tt) return makeTasks([tt.dataset.totask]);
    const da = t.closest('[data-delact]'); if (da) { S.call.notes.actions = readNotes().actions.filter(a => a.id !== da.dataset.delact); renderCall(); return saveNotesSoon(true); }
    const aa = t.closest('[data-addact]'); if (aa) { const n = readNotes(); S.call.notes = { ...S.call.notes, ...n }; S.call.notes.actions.push({ id: crypto.randomUUID(), text: '', owner: '', due: '', kind: aa.dataset.addact, done: false }); renderCall(); const rows = root.querySelectorAll('.cn-act [data-af=text]'); const last = [...rows].find(r => !r.value); if (last) last.focus(); return; }
    const b = t.closest('[data-cn]'); if (!b) return;
    const act = b.dataset.cn;
    try {
      if (act === 'new') return renderNew();
      if (act === 'addto') { const m = P.meetings().find(x => x.id === b.dataset.id); return m && renderNew(preFrom(m)); }
      if (act === 'cancel' || act === 'canceledit') return P.back();
      if (act === 'access') return renderAccess();
      if (act === 'apart') { const c = S.call; setCall((await api(`${API}/${c.id}`, 'PUT', { meetingId: 'none' })).call); toast('It has its own line in the list now'); return P.open(c.id, 'notes'); }
      if (act === 'edit') return renderEdit();
      if (act === 'delete') {
        const c = S.call, row = S.calls.find(x => x.id === c.id), at = S.calls.indexOf(row);
        AeraShell.remove({ id: c.id, name: `Recording of ${c.title}`,
          run: () => api(`${API}/${c.id}`, 'DELETE'),
          back: failed => { if (row && !S.calls.includes(row)) S.calls.splice(at, 0, row); P.loaded(); toast(failed ? `Couldn’t delete ${c.title}` : `${c.title} is back`); } });
        S.calls = S.calls.filter(x => x.id !== c.id); S.call = null; S.sel = null; return P.removed();
      }
      if (act === 'play') {
        b.disabled = true; b.textContent = 'Loading…';
        const id = S.call.id, f = await getRecording(id); busy(''); if (S.sel !== id) return; S.audioUrl = URL.createObjectURL(f); return renderCall();
      }
      if (act === 'transcribe') { const id = S.call.id; b.disabled = true; try { const f = await getRecording(id); await transcribe(f, id); await analyse(id); } finally { busy(''); } return renderCall(); }
      if (act === 'analyse') {
        if (S.call.notes && S.call.notes.at && !confirm('Make the notes again from the transcript? Actions already ticked off or added to the Week are kept; the rest are replaced.')) return;
        b.disabled = true; try { await analyse(S.call.id); } finally { busy(''); } return renderCall();
      }
      if (act === 'handnotes') { const d = await api(`${API}/${S.call.id}`, 'PUT', { notes: { summary: '' } }); setCall(d.call); return P.open(d.call.id, 'notes'); }
      if (act === 'alltasks') { const n = readNotes(); return makeTasks(n.actions.filter(taskable).map(a => a.id)); }
      if (act === 'copytranscript') {
        const text = S.call.transcript.segments.map(s => `[${mmss(s.s)}] ${speakerName(s.sp)}: ${s.t}`).join('\n');
        await navigator.clipboard.writeText(text); return toast('Transcript copied');
      }
      if (act === 'copyemail') { await navigator.clipboard.writeText(`Subject: ${$('cn-esub').value}\n\n${$('cn-ebody').value}`); return toast('Email copied'); }
      if (act === 'redraft') {
        b.disabled = true; busy('Redrafting the email…', S.call.id);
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
  }

  function wire() {
  root.addEventListener('click', onClick);
  root.addEventListener('change', async e => {
    const t = e.target;
    if (t.id === 'cn-file2' && t.files[0]) return process(t.files[0]);
    if (t.closest('#cn-notes')) return saveNotesSoon(t.matches('[data-af=done]'));
    if (t.matches('[data-speaker]')) {
      const speakers = {}; root.querySelectorAll('[data-speaker]').forEach(i => { if (i.value.trim()) speakers[i.dataset.speaker] = i.value.trim(); });
      try { setCall((await api(`${API}/${S.call.id}`, 'PUT', { speakers })).call); renderCall(); } catch (err) { toast(err.message); }
    }
  });
  root.addEventListener('input', e => {
    if (e.target.closest('#cn-notes') && !e.target.matches('[data-af=done]')) saveNotesSoon(false);
    if (e.target.id === 'cn-tq') { S.tq = e.target.value; const pos = e.target.selectionStart; $('cn-pane').innerHTML = paneTranscript(); const i = $('cn-tq'); i.focus(); i.setSelectionRange(pos, pos); }
  });
  root.addEventListener('submit', async e => {
    const f = e.target;
    if (f.id !== 'mtform') e.preventDefault();   // nothing here ever leaves the page
    if (f.id === 'cn-email') {
      e.preventDefault();
      try { setCall((await api(`${API}/${S.call.id}`, 'PUT', { email: { subject: $('cn-esub').value, body: $('cn-ebody').value } })).call); toast('Saved'); } catch (err) { toast(err.message); }
    }
  });
  root.addEventListener('change', async e => {
    const id = e.target.dataset && e.target.dataset.admin; if (!id) return;
    try { await api(API + '/auth', 'POST', { op: 'admin', memberId: id, admin: e.target.checked }); S.people.find(p => p.id === id).admin = e.target.checked; toast('Saved'); }
    catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
  });
  // The mailto link is built when clicked so it carries the latest edits.
  root.addEventListener('click', e => {
    const m = e.target.closest('#cn-mailto'); if (!m) return;
    e.preventDefault();
    const to = (S.call.link && S.call.link.email) || '';
    location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent($('cn-esub').value)}&body=${encodeURIComponent($('cn-ebody').value)}`;
  });
  window.addEventListener('beforeunload', e => { if (S.busy) { e.preventDefault(); e.returnValue = ''; } });

  }

  function start(p) { P = p; root = p.root; wire(); }
  return { start, load: () => S.started || (S.started = load()), get ready() { return S.loaded; }, get me() { return S.me; }, all: () => S.calls, get results() { return S.results; },
    recs, loose, twin, meetingOf, search, hits, state, prompt, show, flush, linkOptions, pickLink };
})();
