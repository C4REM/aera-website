/* What's next, who's around, and passing work on. Draws four things:
     #now-me     your own page: the one thing to do next, and what you're on
     #now-week   the Week: where everyone is, in one line
     #around     Team now: hours in your own time, handovers, time away
     [data-now]  Private: what each person says they're on (see private.js)
   index.html sends the week's work over as an 'aera:work' event and changes a
   task's status when it gets 'aera:task-status'. Where people are and what
   they've said comes from /portal/api/team. */
window.AeraNow = (() => {
  'use strict';
  const ME = AeraShell.me, API = '/portal/api/team', Z = () => window.AERA_TZ;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = msg => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(say.t); say.t = setTimeout(() => t.classList.remove('show'), 2400); };
  const first = n => String(n || '').trim().split(/\s+/)[0];
  const low = s => String(s || '').trim().toLowerCase();
  const pad = n => String(n).padStart(2, '0');
  const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => isoOf(new Date());
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const FACES = ['jack', 'toosh', 'vance'];
  const face = p => FACES.includes(low(first(p.name))) ? `<img src="/assets/img/team/portrait-${low(first(p.name))}.webp" alt="" width="42" height="52">` : `<span class="pt" aria-hidden="true">${esc(first(p.name).charAt(0))}</span>`;

  let D = null, W = null, form = '', busy = false;

  /* ---------------- time ---------------- */
  // The clock on the wall somewhere: weekday, minutes past midnight, and as text.
  function wall(tz, ms = Date.now()){
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    const utc = Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute);
    return { utc, dow: new Date(utc).getUTCDay(), min: (+p.hour % 24) * 60 + +p.minute, text: `${pad(+p.hour % 24)}:${p.minute}` };
  }
  const here = () => Z() ? Z().dev() : 'Europe/London';
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const clock = m => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`;
  const place = tz => Z() ? Z().label(tz) : tz;
  const hasHours = p => !!(p.tz && p.from && p.to);
  // Someone's hours as minutes on your clock. Past midnight gives two pieces.
  function band(p){
    const shift = (wall(here()).utc - wall(p.tz).utc) / 6e4, a = ((mins(p.from) + shift) % 1440 + 1440) % 1440;
    const len = ((mins(p.to) - mins(p.from)) + 1440) % 1440, b = a + len;
    return b <= 1440 ? [[a, b]] : [[a, 1440], [0, b - 1440]];
  }
  const within = (p, m, dow) => {   // are they usually working at m minutes, on that weekday, where they are?
    const a = mins(p.from), b = mins(p.to), night = b < a, from = night && m < b ? (dow + 6) % 7 : dow;
    return (!p.days.length || p.days.includes(from)) && (night ? m >= a || m < b : m >= a && m < b);
  };
  const working = p => { if (!hasHours(p)) return null; const w = wall(p.tz); return within(p, w.min, w.dow); };
  const awayNow = p => W && (W.away || []).find(a => a.memberId === p.id && a.from <= today() && today() <= a.to);
  function ago(at){
    const m = Math.round((Date.now() - Date.parse(at)) / 6e4);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
  }
  // The longest stretch of your day when the most people are usually at work.
  function overlap(people){
    const list = people.filter(hasHours); if (list.length < 2) return null;
    const count = Array.from({ length: 96 }, (_, i) => list.filter(p => band(p).some(([a, b]) => i * 15 >= a && i * 15 < b)).length);
    const most = Math.max(...count); if (most < 2) return { none: true };
    let best = [0, 0];
    for (let i = 0; i < 96; i++){ if (count[i] !== most) continue; let j = 0; while (j < 96 && count[(i + j) % 96] === most) j++; if (j > best[1]) best = [i, j]; }
    return { from: clock(best[0] * 15), to: clock((best[0] + best[1]) * 15), all: most === list.length, most, of: list.length };
  }

  /* ---------------- data ---------------- */
  async function call(body){
    const r = await fetch(API, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body && JSON.stringify(body) });
    if (r.status === 401){ location.reload(); throw new Error('signed out'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'That didn’t work');
    return d;
  }
  async function op(body, msg){
    if (busy) return false; busy = true;
    try { D = await call(body); form = ''; paint(true); if (msg) say(msg); return true; }
    catch (e) { say(e.message); return false; }
    finally { busy = false; }
  }
  const mine = () => D && D.people.find(p => p.id === D.me);
  const setStatus = (id, status) => window.dispatchEvent(new CustomEvent('aera:task-status', { detail: { id, status } }));

  /* ---------------- what's next ----------------
     What you've started, then urgent, then late, then today in time order,
     then important, then the next few days. Blocked work waits its turn. */
  function queue(){
    if (!W || !ME) return [];
    const t = today(), end = isoOf(new Date(Date.now() + 14 * 864e5)), back = isoOf(new Date(Date.now() - 30 * 864e5));
    const rank = x => x.status === 'In progress' ? 0 : x.flag === 'urgent' && x.date <= t ? 1 : x.date < t ? 2 : x.date === t ? (x.time ? 3 : x.flag === 'important' ? 4 : 5) : 6;
    return W.tasks.filter(x => x.memberId === ME.id && !x.meetingId && !['Done', 'Blocked', 'Review'].includes(x.status) && x.date >= back && x.date <= end)
      .sort((a, b) => rank(a) - rank(b) || a.date.localeCompare(b.date) || (a.time || '~').localeCompare(b.time || '~'));
  }
  const title = x => x.client || x.task, full = x => [x.client, x.task].filter(Boolean).join(', ');
  const why = x => { const t = today(); return [x.client && x.task ? x.task : '', x.date < t ? `was due ${day(x.date)}` : x.date === t ? (x.time ? `today at ${Z() ? Z().show(x.date, x.time, x.tz) : x.time}` : 'today') : day(x.date), x.flag === 'urgent' ? 'urgent' : ''].filter(Boolean).join(', '); };
  function meHtml(){
    const p = mine(); if (!p) return '';
    const q = queue(), now = p.now, on = now && now.state === 'on', stuck = now && now.state === 'stuck';
    const cur = (on || stuck) && now.taskId ? W.tasks.find(x => x.id === now.taskId) : null, next = q.filter(x => !cur || x.id !== cur.id);
    const top = on || stuck ? null : next[0];
    const notes = D.handovers.filter(h => h.from !== D.me && (!h.to || h.to === D.me) && !h.seen.includes(D.me));
    const head = on || stuck ? `<p class="nx-k">${stuck ? 'You’re stuck' : `You’re on this, since ${esc(new Date(now.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))}`}</p><h3>${esc(cur ? title(cur) : now.text)}</h3><p class="nx-w">${esc(stuck ? now.need : cur ? why(cur) : '')}</p>`
      : top ? `<p class="nx-k">Next for you</p><h3>${esc(title(top))}</h3><p class="nx-w">${esc(why(top))}</p>`
      : '<p class="nx-k">Next for you</p><h3>Nothing waiting</h3><p class="nx-w">Pick something up from a job, or tell the team what you’re on.</p>';
    const acts = form === 'else' ? `<form data-nx="else"><label for="nx-t">What are you on?</label><input id="nx-t" name="text" maxlength="130" required autocomplete="off"><div class="nx-a"><button class="btn">Start</button><button type="button" class="linkbtn" data-form="">Cancel</button></div></form>`
      : form === 'stuck' ? `<form data-nx="stuck"><label for="nx-s">What would get you moving again?</label><input id="nx-s" name="need" maxlength="300" required autocomplete="off" placeholder="The venue’s number, a second pair of eyes"><div class="nx-a"><button class="btn">Tell the team</button><button type="button" class="linkbtn" data-form="">Cancel</button></div></form>`
      : `<div class="nx-a">${stuck ? '<button type="button" class="btn" data-do="on">I’m moving again</button>' : on ? '<button type="button" class="btn" data-do="done">Finished</button>' + (cur ? '<button type="button" class="btn ghost" data-do="review">Ready to check</button>' : '') + '<button type="button" class="linkbtn" data-form="stuck">I’m stuck</button>'
        : top ? `<button type="button" class="btn" data-start="${esc(top.id)}">Start</button>` : ''}
        ${on || stuck ? '<button type="button" class="linkbtn" data-do="off">Stop for now</button>' : `<button type="button" class="${top ? 'linkbtn' : 'btn'}" data-form="else">${top ? 'I’m on something else' : 'Say what you’re on'}</button>`}</div>`;
    return `${notes.map(h => `<div class="nx-note"><p><b>${esc(nameOf(h.from))} left ${h.to ? 'you' : 'everyone'} a handover</b>, ${esc(ago(h.at))}</p><p>${esc(h.text)}</p><button type="button" class="linkbtn" data-seen="${esc(h.id)}">Got it</button></div>`).join('')}
      <div class="nx${on ? ' on' : ''}"><div class="nx-t">${head}</div>${acts}</div>`;
  }
  const nameOf = id => first((D.people.find(p => p.id === id) || {}).name || 'Someone');

  /* ---------------- where everyone is ---------------- */
  function line(p){   // one honest line. Nobody has to fill it in, so silence isn't a mark against them.
    const n = p.now, a = awayNow(p);
    if (n && n.state === 'stuck') return { text: 'Stuck: ' + n.need, c: 'bad' };
    if (n && n.state === 'on') return { text: n.text, c: 'on' };
    if (a) return { text: `Away until ${day(a.to)}`, c: '' };
    if (n && n.state === 'off') return { text: 'Finished for now', c: '' };
    const w = working(p);
    return { text: w ? 'In their usual hours' : w === false ? 'Outside their usual hours' : '', c: '' };
  }
  function weekHtml(){
    const known = D.people.filter(p => p.tz || p.now); if (!known.length) return '';
    const p = mine(), top = p && !(p.now && p.now.state !== 'off') && queue()[0];
    return `${top ? `<p class="ar-me"><span>Next for you</span> <b>${esc(full(top))}</b> <button type="button" class="linkbtn" data-start="${esc(top.id)}">Start</button></p>` : ''}
      <button type="button" class="ar" data-around aria-label="Open Team now">${known.map(x => { const l = line(x); return `<span class="ar-p ${l.c}"><b>${esc(first(x.name))}</b>${x.tz ? `<time>${wall(x.tz).text}</time>` : ''}<small>${esc(l.text)}</small></span>`; }).join('')}</button>`;
  }
  const zones = cur => {
    let all = []; try { all = Intl.supportedValuesOf('timeZone'); } catch {}
    const name = z => { const p = z.split('/'); return p.length > 1 ? `${p.pop().replace(/_/g, ' ')}, ${p[0]}` : z; };
    return [...new Set([cur, 'Europe/London', 'Asia/Dubai', ...all].filter(Boolean))].map(z => [z, name(z)]).sort((a, b) => a[1].localeCompare(b[1]))
      .map(([z, l]) => `<option value="${esc(z)}"${z === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  };
  const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
  function hoursForm(p, id){
    return `<form class="hr" data-nx="hours"><div class="hr-r"><div><label for="${id}-z">Where you are</label><select id="${id}-z" name="tz">${zones(p.tz || here())}</select></div>
      <div><label for="${id}-f">You usually start</label><input id="${id}-f" type="time" name="from" value="${esc(p.from || '09:00')}" required></div><div><label for="${id}-t">And finish</label><input id="${id}-t" type="time" name="to" value="${esc(p.to || '17:00')}" required></div></div>
      <fieldset><legend>Days</legend>${DAYS.map(([n, l]) => `<label><input type="checkbox" name="days" value="${n}"${(p.days.length || p.tz ? p.days.includes(n) : n > 0 && n < 6) ? ' checked' : ''}> ${l}</label>`).join('')}</fieldset>
      <button class="btn sm">Save</button></form>`;
  }
  const readHours = f => { const v = new FormData(f); return { op: 'hours', tz: v.get('tz'), from: v.get('from'), to: v.get('to'), days: v.getAll('days') }; };
  function aroundHtml(){
    const p = mine(), o = overlap(D.people), w = wall(here()), pc = m => (m / 14.4).toFixed(2) + '%';
    const off = W ? (W.away || []).filter(a => a.to >= today() && a.from <= isoOf(new Date(Date.now() + 28 * 864e5))).sort((a, b) => a.from.localeCompare(b.from)) : [];
    const others = D.people.filter(x => x.id !== D.me);
    return `<p class="tn-sum">${o ? o.none ? 'Nobody’s usual hours overlap, so handovers matter most.' : `${o.all ? 'Everyone who’s set their hours' : `${o.most} of ${o.of} people`} overlap${o.all ? 's' : ''} from ${o.from} to ${o.to}, your time.` : 'When two people have set their hours, this shows the best time to reach everyone.'}</p>
      <div class="tn" role="list"><div class="tn-scale" aria-hidden="true"><span>${[0, 6, 12, 18].map(h => `<i style="left:${pc(h * 60)}">${pad(h)}:00</i>`).join('')}</span></div>
      ${D.people.map(x => { const l = line(x), at = x.tz && wall(x.tz); return `<div class="tn-row ${l.c}" role="listitem"><div class="tn-who">${face(x)}<div><b>${esc(x.name)}</b><small>${esc(x.role)}</small></div></div>
        <div class="tn-at">${at ? `<b>${at.text}</b><small>${esc(place(x.tz))}</small>` : '<small>No place set</small>'}</div>
        <div class="tn-on">${esc(l.text)}${x.now && x.now.state !== 'off' ? `<small>${esc(ago(x.now.at))}</small>` : ''}</div>
        <div class="tn-bar"${hasHours(x) ? ` title="${esc(first(x.name))} usually works ${x.from} to ${x.to}, ${esc(place(x.tz))} time"` : ''}>${hasHours(x) ? band(x).map(([a, b]) => `<i style="left:${pc(a)};width:${pc(b - a)}"></i>`).join('') : ''}<u style="left:${pc(w.min)}"></u></div></div>`; }).join('')}</div>
      <div class="tn-cols"><div><h3>Handovers</h3>
        ${p ? `<form data-nx="handover" class="ho"><label for="ho-t">What does the next person need to know?</label><textarea id="ho-t" name="text" maxlength="1000" required placeholder="Where you got to, what’s left, where the files are"></textarea>
          <div class="ho-f"><select name="to" aria-label="Who it’s for"><option value="">Everyone</option>${others.map(x => `<option value="${esc(x.id)}">${esc(first(x.name))}</option>`).join('')}</select><button class="btn sm">Leave it</button></div><p class="quiet">It shows on their page when they start. The whole team can read it here.</p></form>` : ''}
        ${D.handovers.slice(0, 12).map(h => `<div class="ho-i"><p><b>${esc(nameOf(h.from))}</b> to ${esc(h.to ? nameOf(h.to) : 'everyone')}<small>${esc(ago(h.at))}${h.seen.length ? ', seen by ' + esc(h.seen.map(nameOf).join(', ')) : ''}</small></p><p>${esc(h.text)}</p></div>`).join('') || '<p class="quiet">None in the last month.</p>'}</div>
      <div><h3>Your hours</h3>${p ? hoursForm(p, 'hr') : '<p class="quiet">Sign in as yourself to set where you are and the hours you keep.</p>'}
        <h3>Time away</h3>${off.map(a => `<div class="ho-i"><p><b>${esc(nameOf(a.memberId))}</b> ${esc(a.from === a.to ? day(a.from) : `${day(a.from)} to ${day(a.to)}`)}${a.note ? `<small>${esc(a.note)}</small>` : ''}</p></div>`).join('') || '<p class="quiet">Nobody’s away in the next four weeks.</p>'}</div></div>`;
  }
  function nowHtml(){
    return `<div class="rn"><h3>Right now</h3><ul>${D.people.filter(p => p.id !== D.me).map(p => { const l = line(p); return `<li class="${l.c}"><b>${esc(first(p.name))}</b><span>${esc(l.text || 'Hasn’t said')}</span><small>${[p.tz && `${wall(p.tz).text} ${place(p.tz)}`, p.now && ago(p.now.at)].filter(Boolean).map(esc).join(', ')}</small></li>`; }).join('')}</ul>
      <button type="button" class="linkbtn" data-around>Open Team now</button></div>`;
  }

  /* ---------------- painting ----------------
     Never redraw over something being typed, unless it was just saved. */
  function put(el, html, force){
    if (!el) return;
    if (!force && el.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    if (el._html === html) return;
    const draft = !force && el.querySelector('.ho textarea'), kept = draft ? draft.value : '';
    const at = el.contains(document.activeElement) && document.activeElement, key = at && ['do', 'start', 'form', 'seen'].find(k => k in at.dataset);
    el._html = html; el.innerHTML = html;
    if (kept) el.querySelector('.ho textarea').value = kept;
    if (at) (el.querySelector('form [name]') || el.querySelector('button') || el).focus({ preventScroll: true });   // keep the keyboard where it was
    else if (key) el.focus();
  }
  function paint(force){
    if (!D) return;
    if (W) put($('now-me'), meHtml(), force);
    if (W) put($('now-week'), weekHtml(), force);
    if (!$('around').hidden) put($('around-body'), aroundHtml(), force);
    document.querySelectorAll('[data-now]').forEach(el => put(el, nowHtml(), force));
    hint();
  }
  // Rows for "Needs you": people who are stuck. Only the owner has it on their own page.
  const needs = () => D ? D.people.filter(p => p.now && p.now.state === 'stuck' && p.id !== D.me).map(p => [1, 'Stuck', `${first(p.name)} is stuck${p.now.text ? ' on ' + p.now.text : ''}`, p.now.need, '<button type="button" class="btn ghost sm" data-fugo="around">Open</button>']) : [];

  /* ---------------- arranging a meeting ----------------
     What time it'll be for each person, while you pick the time. */
  function hint(){
    const f = $('mtform'); if (!f || !D || !Z()) return;
    let el = f.querySelector('.mt-local');
    if (!el){ el = document.createElement('div'); el.className = 'mt-local'; el.setAttribute('aria-live', 'polite'); f.querySelector('.mt-ppl').after(el); }
    const t = /^(\d{1,2})[:.](\d{2})$/.exec(f.elements.time.value.trim()), date = (f.elements.date || {}).value, from = (f.elements.tz || {}).value || Z().HOME;
    const names = [...f.querySelectorAll('.mt-ppl input:checked')].map(i => low(first(i.value)));
    const rows = t && /^\d{4}-\d\d-\d\d$/.test(date || '') ? D.people.filter(p => p.tz && names.includes(low(first(p.name)))).map(p => {
      const c = Z().conv(date, f.elements.time.value.trim(), from, p.tz); if (!c) return '';
      const dow = (new Date(date + 'T12:00:00').getDay() + c.shift + 7) % 7, out = hasHours(p) && !within(p, mins(c.t), dow);
      return c.same && !out ? '' : `<span${out ? ' class="out"' : ''}>${esc(first(p.name))} ${c.t}${c.shift > 0 ? ' next day' : c.shift < 0 ? ' day before' : ''}${out ? ', outside their usual hours' : ''}</span>`;
    }).filter(Boolean) : [];
    el.innerHTML = rows.join('');
  }
  document.addEventListener('input', e => { if (e.target.form && e.target.form.id === 'mtform') hint(); });
  document.addEventListener('change', e => { if (e.target.form && e.target.form.id === 'mtform') setTimeout(hint, 0); });

  /* ---------------- pressing things ---------------- */
  async function start(id){
    const t = W && W.tasks.find(x => x.id === id); if (!t) return;
    if (await op({ op: 'now', state: 'on', text: full(t), taskId: t.id }, 'Started')) if (t.status !== 'In progress') setStatus(t.id, 'In progress');
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-start],[data-do],[data-form],[data-seen],[data-around]'); if (!b || !b.closest('#now-me,#now-week,#around,[data-now]')) return;
    if ('around' in b.dataset) return AeraShell.go('around');
    if (b.dataset.start) return start(b.dataset.start);
    if (b.dataset.seen) return void op({ op: 'seen', id: b.dataset.seen });
    if ('form' in b.dataset){ form = b.dataset.form; paint(true); const f = $('now-me').querySelector('form [name]'); if (f) f.focus(); return; }
    const n = mine().now, d = b.dataset.do;
    if (d === 'on'){ if (await op({ op: 'now', state: 'on', text: n.text || 'Back on it', taskId: n.taskId }, 'Good') && n.taskId) setStatus(n.taskId, 'In progress'); return; }
    if (await op({ op: 'now', state: 'off' }, { done: 'Finished', review: 'Marked as ready to check', off: 'Stopped' }[d]) && n.taskId && d !== 'off') setStatus(n.taskId, d === 'done' ? 'Done' : 'Review');
  });
  document.addEventListener('submit', async e => {
    const f = e.target, kind = f.dataset.nx; if (!kind) return; e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), n = (mine() || {}).now || {};
    if (kind === 'else') return void op({ op: 'now', state: 'on', text: v.text }, 'Started');
    if (kind === 'stuck'){ if (await op({ op: 'now', state: 'stuck', text: n.text, taskId: n.taskId, need: v.need }, 'The team can see it') && n.taskId) setStatus(n.taskId, 'Blocked'); return; }
    if (kind === 'handover') return void op({ op: 'handover', to: v.to, text: v.text }, 'Handover left');
    if (kind === 'hours') return void op(readHours(f), 'Saved');
  });

  /* ---------------- keeping up ---------------- */
  async function load(){ try { D = await call(); paint(); window.dispatchEvent(new CustomEvent('aera:team')); } catch {} }
  window.addEventListener('aera:work', e => { W = e.detail; paint(); });
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => paint()).observe($('around'), { attributes: true, attributeFilter: ['hidden'] }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  setInterval(() => { if (!document.hidden) load(); }, 60000);   // also moves the clocks on
  const ready = load();
  return { ready, needs, fill: root => { root.querySelectorAll('[data-now]').forEach(el => D && put(el, nowHtml(), true)); }, data: () => D, next: () => queue()[0], start, op, hoursForm, readHours, title, why };
})();
