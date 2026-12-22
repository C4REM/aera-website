/* Events: what the team is going to or putting on. The screen (#events) is
   drawn here, and so are the rows for the Week, the month, To do and people's
   own pages, which ask for them from portal/index.html. That page calls
   AeraEvents.start() with the helpers both share. */
window.AeraEvents = (() => {
  'use strict';
  const API = '/portal/api/events';
  let P = null, list = [], loaded = false, failed = false, open = null, busy = false;   // open: the event being edited, {} for a new one
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const d = s => new Date(s + 'T12:00:00'), fmt = (s, o) => d(s).toLocaleDateString('en-GB', o);
  const days = e => Math.round((d(e.to) - d(e.from)) / 864e5) + 1;
  const names = e => P.split(e.who).map(P.firstName);
  const at = e => e.time ? P.T(e.from, e.time, e.tz) : '';
  const sorted = l => [...l].sort((a, b) => (a.from + (a.time || '~')).localeCompare(b.from + (b.time || '~')) || a.name.localeCompare(b.name));
  // Everyone's events show for the whole team; with one person picked, only theirs.
  const between = (from, to, people) => sorted(list.filter(e => e.from <= to && e.to >= from && P.isMine(e.who, people)));
  const on = (date, people) => between(date, date, people);
  const who = e => names(e).join(', ') || 'Nobody going yet';
  // "14 to 17 Jan", "30 Jan to 2 Feb", "Thu 14 Jan"
  function when(e){
    const far = e.from.slice(0, 4) !== P.today().slice(0, 4), y = far ? { year: 'numeric' } : {};
    if (e.from === e.to) return fmt(e.from, { weekday: 'short', day: 'numeric', month: 'short', ...y }).replace(',', '');
    return `${fmt(e.from, e.from.slice(0, 7) === e.to.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} to ${fmt(e.to, { day: 'numeric', month: 'short', ...y })}`;
  }

  /* ---------------- on the Week ----------------
     One card across every day it runs, on its own line under the shoots. On a
     phone, which shows a day at a time, the card is there on each of its days. */
  function weekRow(isos, people){
    const l = between(isos[0], isos[6], people); if (!l.length) return '';
    return `<div class="shoot-h ev-h">Events</div>` + l.map(e => {
      const a = Math.max(0, isos.indexOf(e.from)), z = isos.includes(e.to) ? isos.indexOf(e.to) : 6;
      return `<div class="evcell" style="grid-column:${a + 2}/${z + 3}" data-dows="${isos.map((_, i) => i).slice(a, z + 1).join(' ')}"><button type="button" class="shoot ev${e.from < isos[0] ? ' from' : ''}${e.to > isos[6] ? ' on' : ''}" data-event="${esc(e.id)}" title="Open this event"><b>${esc(e.name)}</b>${[days(e) > 1 ? when(e) : '', at(e), e.place].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}<span>${esc(who(e))}</span></button></div>`;
    }).join('');
  }
  const monthRows = (date, people) => on(date, people).map(e => `<button type="button" class="mo-e shoot ev" data-event="${esc(e.id)}" title="Event: ${esc(e.name)}">${esc(e.name)}</button>`);
  const copyLines = (from, to, people) => between(from, to, people).map(e => `${when(e)}: ${[e.name, at(e), e.place, names(e).join(', ')].filter(Boolean).join(', ')}`);
  const dayRow = (e, lead) => `<div class="dayrow"><span class="t">${lead}</span><div><button type="button" class="linkbtn" data-event="${esc(e.id)}">${esc(e.name)}</button><small>${esc([days(e) > 1 ? when(e) : '', e.place, names(e).join(', ')].filter(Boolean).join(', '))}</small></div><span></span></div>`;

  /* ---------------- the screen ---------------- */
  function row(e){
    const month = fmt(e.from, { month: 'short' }), same = e.from.slice(0, 7) === e.to.slice(0, 7);
    return `<li class="ev-r"><div class="ev-d"><b>${fmt(e.from, { day: 'numeric' })}${e.to !== e.from && same ? `<i>to</i>${fmt(e.to, { day: 'numeric' })}` : ''}</b><small>${month}${e.to !== e.from && !same ? ` to ${fmt(e.to, { day: 'numeric', month: 'short' })}` : ''}</small></div>
      <div class="ev-t"><button type="button" class="ev-n" data-event="${esc(e.id)}">${esc(e.name)}</button><p>${esc([at(e) && at(e) + (e.until ? ` to ${P.T(e.from, e.until, e.tz)}` : ''), e.place].filter(Boolean).join(', ') || 'No time or place yet')}</p>${e.note ? `<p class="ev-note">${esc(e.note)}</p>` : ''}</div>
      <div class="ev-w"><p>${esc(who(e))}</p><small class="${e.booked ? '' : 'gold'}">${e.booked ? 'Booked' : 'Not booked yet'}</small></div>
      <div class="ev-a">${e.link ? `<a class="btn ghost sm" href="${esc(e.link)}" target="_blank" rel="noopener">Details</a>` : ''}</div></li>`;
  }
  function paint(){
    const box = $('ev-list'); if (!box || !P) return;
    if (!loaded){ box.innerHTML = failed ? '<p class="quiet">Couldn’t load the events. <button type="button" class="linkbtn" data-ev="retry">Try again</button></p>' : '<p class="quiet">Loading…</p>'; return; }
    const t = P.today(), l = sorted(list), next = l.filter(e => e.to >= t), past = l.filter(e => e.to < t).reverse(), groups = [];
    next.forEach(e => { const m = e.from < t ? 'On now' : fmt(e.from, { month: 'long', year: 'numeric' }); let g = groups.find(x => x[0] === m); if (!g) groups.push(g = [m, []]); g[1].push(e); });
    const wasOpen = !!box.querySelector('details[open]');
    box.innerHTML = (groups.map(([m, es]) => `<section class="ev-g"><h3>${esc(m)}</h3><ul>${es.map(row).join('')}</ul></section>`).join('') || '<p class="ev-none">Nothing coming up. Add festivals, screenings, launches and anything else worth going to.</p>')
      + (past.length ? `<details class="ev-past"${wasOpen ? ' open' : ''}><summary>Past events (${past.length})</summary><ul>${past.map(row).join('')}</ul></details>` : '');
    const n = next[0]; AeraShell.note('events', n ? `Next: ${n.name}, ${when(n)}` : 'What’s on, and who’s going');
  }
  function form(){
    const box = $('ev-form'); if (!box) return;
    $('ev-add').hidden = !!open;
    if (!open){ box.innerHTML = ''; return; }
    const e = open, fresh = !e.id;
    box.innerHTML = `<form class="ev-f mt-form" id="evform" novalidate><h3>${fresh ? 'New event' : 'Change this event'}</h3>
      <label for="ev-name">Name</label><input id="ev-name" name="name" maxlength="100" autocomplete="off" placeholder="A festival, screening or launch" value="${esc(e.name)}">
      <div class="ev-g4"><div><label for="ev-from">Starts</label><input id="ev-from" name="from" type="date" placeholder="20 Dec" value="${esc(e.from)}"></div>
        <div><label for="ev-to">Ends</label><input id="ev-to" name="to" type="date" placeholder="Same day" value="${esc(e.to && e.to !== e.from ? e.to : '')}"></div>
        <div><label for="ev-time">From</label><input id="ev-time" name="time" autocomplete="off" placeholder="All day" value="${esc(e.time)}"></div>
        <div><label for="ev-until">Until</label><input id="ev-until" name="until" autocomplete="off" value="${esc(e.until)}"></div></div>
      <div class="ev-g2"><div><label for="ev-place">Where</label><input id="ev-place" name="place" maxlength="120" autocomplete="off" placeholder="Venue and city" value="${esc(e.place)}"></div>
        <div><label>Times are in</label>${P.zoneSel('tz', e.tz || (fresh && P.Z ? P.Z.dev() : P.Z ? P.Z.HOME : ''))}<div class="tzhint" id="ev-tzhint"></div></div></div>
      <label for="ev-link">Link</label><input id="ev-link" name="link" inputmode="url" autocomplete="off" placeholder="https://" value="${esc(e.link)}">
      <label>Who’s going</label><div class="mt-ppl">${P.pplOptions(e.who)}</div>
      <label for="ev-note">Notes</label><textarea id="ev-note" name="note" maxlength="2000" placeholder="Who to meet, what to take, how to get there">${esc(e.note)}</textarea>
      <div class="mt-ppl ev-bk"><label><input type="checkbox" name="booked"${e.booked ? ' checked' : ''}><i></i>Tickets or places are booked</label></div>
      <p class="ev-err" role="alert"></p>
      <div class="formfoot"><button class="btn">${fresh ? 'Add event' : 'Save'}</button><button type="button" class="btn ghost" data-ev="cancel">Cancel</button><span style="flex:1"></span>${fresh ? '' : '<button type="button" class="btn danger sm" data-ev="delete">Delete</button>'}</div></form>`;
    P.tzHint($('evform'), 'time', $('ev-tzhint'), 'from');
    box.scrollIntoView({ block: 'start' }); scrollBy(0, -(document.querySelector('.top').offsetHeight + 24));
    $('ev-name').focus({ preventScroll: true });
  }
  const isNew = () => { open = {}; form(); };
  function show(id){ const e = list.find(x => x.id === id); if (!e) return loaded ? P.toast('That event has been deleted') : undefined; open = { ...e }; form(); }
  function take(data){ list = (data.events || []).filter(e => !AeraShell.gone.has(e.id)); loaded = true; failed = false; paint(); P.changed(); }
  async function load(){ try { take(await P.api(API, 'GET')); } catch { failed = !loaded; paint(); } }

  async function save(f){
    if (busy) return;
    const v = n => f.elements[n].value.trim(), err = f.querySelector('.ev-err'), say = (m, n) => { err.textContent = m; f.elements[n].focus(); };
    const time = v('time') ? P.parseTime(v('time')) : '', until = v('until') ? P.parseTime(v('until')) : '', from = v('from') && P.parseDate(v('from')), to = v('to') && P.parseDate(v('to'));
    if (!v('name')) return say('Give the event a name.', 'name');
    if (!from) return say(v('from') ? 'Try a date like 20 Dec or 20/12.' : 'Choose the day it starts.', 'from');
    if (to === null) return say('Try a date like 20 Dec or 20/12.', 'to');
    if (to && to < from) return say('It can’t finish before it starts.', 'to');
    if (time === null) return say('Try a time like 14:30 or 2.30pm.', 'time');
    if (until === null) return say('Try a time like 14:30 or 2.30pm.', 'until');
    if (until && !time) return say('Add the time it starts too.', 'time');
    let link = v('link'); if (link && !/^[a-z][a-z0-9+.-]*:/i.test(link)) link = 'https://' + link;
    const event = { id: open.id, name: v('name'), from, to: to || from, time, until, tz: f.elements.tz ? f.elements.tz.value : '', place: v('place'), link, note: v('note'), booked: f.elements.booked.checked,
      who: [...f.querySelectorAll('[data-person]:checked')].map(i => i.value).join(', ') };
    busy = true; const b = f.querySelector('.formfoot .btn'); b.disabled = true;
    try { const data = await P.api(API, 'POST', { op: 'save', event }), was = open.id; open = null; form(); take(data); P.toast(was ? 'Saved' : 'Event added'); }
    catch (x) { err.textContent = x.message; b.disabled = false; }
    busy = false;
  }
  function start(helpers){
    P = helpers;
    // An event opens the same way wherever you press it.
    document.addEventListener('click', e => { const b = e.target.closest('[data-event]'); if (b){ e.stopPropagation(); AeraShell.go('event=' + encodeURIComponent(b.dataset.event)); } }, true);
    $('ev-add').onclick = isNew;
    $('events').addEventListener('submit', e => { e.preventDefault(); save(e.target); });
    $('events').addEventListener('input', e => { if (e.target.form && e.target.form.id === 'evform') P.tzHint(e.target.form, 'time', $('ev-tzhint'), 'from'); });
    $('events').addEventListener('click', e => {
      const b = e.target.closest('[data-ev]'); if (!b) return;
      if (b.dataset.ev === 'retry') return load();
      if (b.dataset.ev === 'cancel'){ open = null; return form(); }
      const x = list.find(y => y.id === open.id); open = null; form(); if (!x) return;
      P.removeSoon({ list: () => list, x, name: x.name, paint: () => { paint(); P.changed(); }, run: () => P.api(API, 'POST', { op: 'event.delete', id: x.id }) });
    });
    return load();
  }
  return { start, load, paint, isNew, show, on, between, weekRow, monthRows, copyLines, dayRow, when, days, at, names };
})();
