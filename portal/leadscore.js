/* Aera: the ten-point lead check, shared by Leads and the Plan tab.
   Five questions, 0 to 2 each. A question nobody has answered yet stays
   "not known" and is never counted as 0, so a lead is only called A, B or
   Monitor once the answers settle it. */
(function(){
  const Q = [
    ['need',   'Need right now',            'Do they need content now? An opening, event, launch, rebrand or gap.'],
    ['invest', 'Spends on marketing',       'Do they already pay for ads, shoots, PR or an agency?'],
    ['dm',     'Can reach the decision-maker', 'Do we know who decides, and can we get to them?'],
    ['fit',    'We have work to show',      'Do we have relevant work in the portfolio for this?'],
    ['repeat', 'Could come back',           'Could it turn into regular work or a retainer?']
  ];
  const SECTORS = ['Hospitality and leisure', 'Events and venues', 'Agency partners', 'Automotive and lifestyle', 'Other'];
  function score(l){
    const q = (l && l.qual) || {};
    let sum = 0, unknown = 0;
    Q.forEach(([k]) => { const v = q[k]; if (v === 0 || v === 1 || v === 2) sum += v; else unknown++; });
    const max = sum + unknown * 2;
    const tierOf = n => n >= 8 ? 'A' : n >= 5 ? 'B' : 'Monitor';
    const lo = tierOf(sum), hi = tierOf(max);
    const scored = unknown < Q.length;
    // Settled once the unknowns can't change the tier. Until then the tier
    // shown assumes 1 point for each unknown and carries a question mark.
    const settled = scored && lo === hi;
    const tier = !scored ? '' : settled ? lo : tierOf(sum + unknown);
    const rank = !scored ? 99 : (10 - (sum + unknown)) * 2 + (settled ? 0 : 1);
    const label = !scored ? '' : (tier === 'Monitor' ? 'Monitor' : 'Priority ' + tier) + (settled ? '' : '?');
    return { sum, unknown, max, tier, settled, scored, rank, label,
      detail: scored ? `${sum}/10${unknown ? `, ${unknown} not known` : ''}` : 'Not scored' };
  }
  const norm = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
  // A name from the plan's focus list, matched to one lead (or none).
  function find(leads, name){
    const n = norm(name); if (!n) return null;
    const hits = leads.filter(l => { const m = norm(l.name); return m && (m === n || m.includes(n) || n.includes(m)); });
    return hits.length === 1 ? hits[0] : hits.find(l => norm(l.name) === n) || null;
  }
  window.AeraLeadScore = { Q, SECTORS, score, find, norm };
})();
