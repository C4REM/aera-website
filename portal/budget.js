/* The budget on the Money screen: what Aera means to spend and what's gone.
   Each part is counted over its own time (this month, this year, or for good),
   whatever the buttons at the top of Money say. portal/index.html calls
   AeraBudget.start() with the helpers both share. */
window.AeraBudget = (() => {
  'use strict';
  const API = '/portal/api/budget', $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gbp = p => '£' + (p / 100).toLocaleString('en-GB', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const plain = p => p % 100 ? (p / 100).toFixed(2) : String(p / 100);
  const PER = { month: ['Every month', 'this month'], year: ['Every year', 'this year'], once: ['One-off', 'in total'] };
  let P = null, D = null, failed = false, open = '', form = '', busy = false;   // open: the part whose spending shows; form: 'new', 'edit' or 'spend'
  const inTime = (l, s) => l.per === 'once' || s.date.slice(0, l.per === 'month' ? 7 : 4) === P.today().slice(0, l.per === 'month' ? 7 : 4);
  const spentOn = l => D.spent.filter(s => s.lineId === l.id && inTime(l, s));
  const total = list => list.reduce((t, x) => t + x.amount, 0);
  const lineForm = l => `<form class="bg-f" data-bg="line"${l ? ` data-id="${esc(l.id)}"` : ''} novalidate><div><label for="bg-n">What it’s for</label><input id="bg-n" name="name" maxlength="60" autocomplete="off" placeholder="Kit hire, travel, software" value="${esc(l ? l.name : '')}"></div>
    <div><label for="bg-a">Budget in £</label><input id="bg-a" name="amount" inputmode="decimal" autocomplete="off" value="${l ? plain(l.amount) : ''}"></div>
    <div><label for="bg-p">How often</label><select id="bg-p" name="per">${Object.entries(PER).map(([k, [n]]) => `<option value="${k}"${l && l.per === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="bg-b"><button class="btn sm">${l ? 'Save' : 'Add'}</button><button type="button" class="linkbtn" data-bgdo="cancel">Cancel</button></div><p class="bg-err" role="alert"></p></form>`;
  const spendForm = l => `<form class="bg-f sp" data-bg="spend" data-id="${esc(l.id)}" novalidate><div><label for="bg-w">What was it?</label><input id="bg-w" name="what" maxlength="100" autocomplete="off"></div>
    <div><label for="bg-a">Cost in £</label><input id="bg-a" name="amount" inputmode="decimal" autocomplete="off"></div><div><label for="bg-d">When</label><input id="bg-d" name="date" type="date" value="${P.today()}"></div>
    <div class="bg-b"><button class="btn sm">Add</button><button type="button" class="linkbtn" data-bgdo="cancel">Cancel</button></div><p class="bg-err" role="alert"></p></form>`;
  function part(l){
    const spent = total(spentOn(l)), left = l.amount - spent, on = open === l.id, over = left < 0;
    const all = on ? D.spent.filter(s => s.lineId === l.id).sort((a, b) => b.date.localeCompare(a.date)) : [];
    return `<li class="bg-l${over ? ' over' : ''}"><div class="bg-top"><button type="button" class="bg-n" data-bgdo="open" data-id="${esc(l.id)}" aria-expanded="${on}">${esc(l.name)}</button>
        <span class="bg-s">${gbp(spent)} of ${gbp(l.amount)} ${PER[l.per][1]}</span><b class="bg-left">${over ? `${gbp(-left)} over` : `${gbp(left)} left`}</b><button type="button" class="btn ghost sm" data-bgdo="spend" data-id="${esc(l.id)}" aria-label="Add spending to ${esc(l.name)}">Add spending</button></div>
      <div class="bg-bar" aria-hidden="true"><i style="--w:${Math.min(1, l.amount ? spent / l.amount : spent ? 1 : 0)}"></i></div>
      ${on ? `<div class="bg-in">${form === 'edit' ? lineForm(l) : form === 'spend' ? spendForm(l) : ''}
        ${all.length ? `<ul>${all.slice(0, 60).map(s => `<li><time>${esc(new Date(s.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(s.date.slice(0, 4) === P.today().slice(0, 4) ? {} : { year: 'numeric' }) }))}</time><span>${esc(s.what)}${s.who ? `<small>${esc(P.nameOf(s.who))}</small>` : ''}</span><b>${gbp(s.amount)}</b><button type="button" class="linkbtn" data-bgdo="unspend" data-id="${esc(s.id)}" aria-label="Delete ${esc(s.what)}">Delete</button></li>`).join('')}</ul>` : '<p class="quiet">Nothing spent yet.</p>'}
        ${form ? '' : `<div class="bg-b"><button type="button" class="linkbtn" data-bgdo="edit">Change this budget</button><button type="button" class="linkbtn" data-bgdo="delete">Delete it</button></div>`}</div>` : ''}</li>`;
  }
  function paint(){
    const box = $('mn-budget'); if (!box || !P) return;
    if (!D){ box.innerHTML = failed ? '<p class="quiet">Couldn’t load the budget. <button type="button" class="linkbtn" data-bgdo="retry">Try again</button></p>' : '<p class="quiet">Loading…</p>'; return; }
    const sum = Object.keys(PER).map(k => { const ls = D.lines.filter(l => l.per === k); if (!ls.length) return ''; const left = ls.reduce((t, l) => t + l.amount - total(spentOn(l)), 0);
      return `${left < 0 ? `${gbp(-left)} over` : `${gbp(left)} left`} ${k === 'once' ? 'for one-offs' : PER[k][1]}`; }).filter(Boolean).join(', ');
    box.innerHTML = `<div class="bg-h"><h3>Budget</h3>${sum ? `<p>${sum}</p>` : ''}${form === 'new' ? '' : '<button type="button" class="btn ghost sm" data-bgdo="new">Add to the budget</button>'}</div>
      ${form === 'new' ? lineForm() : ''}${D.lines.length ? `<ul class="bg-ls">${D.lines.map(part).join('')}</ul>` : form === 'new' ? '' : '<p class="quiet">No budget yet. Set an amount for kit, travel or software, then add what you spend.</p>'}`;
  }
  const focus = sel => { const i = $('mn-budget').querySelector(sel); if (i) i.focus({ preventScroll: true }); };
  const take = d => { D = { lines: (d.lines || []).filter(x => !AeraShell.gone.has(x.id)), spent: (d.spent || []).filter(x => !AeraShell.gone.has(x.id)) }; failed = false; };
  async function load(){
    try { const d = await P.api(API, 'GET'); take(d); if (!form) paint(); else if (!$('mn-budget').querySelector('form')) paint(); }   // never over something being typed
    catch { failed = !D; if (failed) paint(); }
  }
  function start(helpers){
    P = helpers; const box = $('mn-budget');
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-bgdo]'); if (!b) return; const act = b.dataset.bgdo, id = b.dataset.id;
      if (act === 'retry') return load();
      if (act === 'new'){ form = 'new'; open = ''; paint(); return focus('#bg-n'); }
      if (act === 'cancel'){ form = ''; paint(); return focus(open ? `[data-bgdo=open][data-id="${CSS.escape(open)}"]` : '[data-bgdo=new]'); }
      if (act === 'open'){ open = open === id ? '' : id; form = ''; paint(); return focus(`[data-bgdo=open][data-id="${CSS.escape(id)}"]`); }
      if (act === 'spend'){ open = id; form = 'spend'; paint(); return focus('#bg-w'); }
      if (act === 'edit'){ form = 'edit'; paint(); return focus('#bg-n'); }
      const key = act === 'delete' ? 'lines' : 'spent', x = D[key].find(y => y.id === (act === 'delete' ? open : id)); if (!x) return;
      P.removeSoon({ list: () => D[key], x, name: x.name || x.what, paint, run: () => P.api(API, 'POST', { op: act === 'delete' ? 'line.delete' : 'spend.delete', id: x.id }) });
    });
    box.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target; if (busy) return; const v = Object.fromEntries(new FormData(f)), err = f.querySelector('.bg-err');
      if (v.date) v.date = P.parseDate(v.date) || v.date;
      busy = true; f.querySelector('.btn').disabled = true;
      try { take(await P.api(API, 'POST', f.dataset.bg === 'line' ? { op: 'line.save', id: f.dataset.id, ...v } : { op: 'spend.add', lineId: f.dataset.id, ...v })); form = ''; paint(); P.toast(f.dataset.bg === 'spend' ? 'Spending added' : 'Budget saved'); }
      catch (x) { err.textContent = x.message; f.querySelector('.btn').disabled = false; }
      busy = false;
    });
    paint();
  }
  return { start, load };
})();
