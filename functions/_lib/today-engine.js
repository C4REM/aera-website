/* ==========================================================================
   AERA: TODAY, THE PRIORITY ENGINE (the owner's page only)
   Works out what Jack should do next from what's really in the portal. Plain
   rules, no AI and no network, so it gives the same answer every time and the
   tests in tools/tests/today.mjs can check it. functions/portal/api/today.js
   collects the facts and keeps the private list.

   Every task it suggests carries `basis`: the facts it came from, in words.
   If there is no fact to point at, there is no task.

   Order of importance (KIND), before anything else is taken into account:
     client   a paying client, or someone's deadline
     close    a warm chance of paid work: a reply, a proposal, a deposit
     commit   a meeting to prepare for, or something Jack said he'd do
     follow   a follow-up that is due
     acquire  a new introduction, or finding someone to introduce Aera to
     partner  people who could bring work in
     market   Aera's own marketing
     brand    Jack's own channels
     craft    portfolio and creative work
     admin    paperwork and internal improvements
   Then dates, how good the lead is, how the month's targets are going, what has
   been neglected and what Jack has said about it move things up or down.
   ========================================================================== */

export const KIND = { client: 90, close: 84, commit: 77, follow: 72, acquire: 60, partner: 54, market: 44, brand: 40, craft: 38, admin: 30 };
export const AREAS = { client: 'Active clients', acquisition: 'Finding clients', partnerships: 'Partnerships', marketing: 'Marketing', portfolio: 'Portfolio', operations: 'Portal, site and systems', admin: 'Admin', other: 'Everything else' };
export const OUTWARD = ['client', 'acquisition', 'partnerships'];
export const MODES = { work: 'Working', limited: 'Limited time', travel: 'Travelling', uni: 'University day', longwave: 'Longwave day', off: 'Day off' };
const AREA_OF = { client: 'client', close: 'acquisition', commit: 'client', follow: 'acquisition', acquire: 'acquisition', partner: 'partnerships', market: 'marketing', brand: 'marketing', craft: 'portfolio', admin: 'admin' };
export const KIND_OF = { client: 'client', acquisition: 'acquire', partnerships: 'partner', marketing: 'market', portfolio: 'craft', operations: 'admin', admin: 'admin', other: 'commit' };

/* ---------------- small things ---------------- */
const arr = v => Array.isArray(v) ? v : [];
export const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !isNaN(Date.parse(v));
export const plusDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const between = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export const dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
export const monday = d => plusDays(d, -((dow(d) + 6) % 7));
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const say = d => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)}`;
export const near = (d, today) => { const n = between(today, d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n > 1 && n < 7 ? DAYS[dow(d)] : say(d); };
export const flat = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and');
const key = s => flat(s).replace(/[^a-z0-9]+/g, '');
const words = s => flat(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
export const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const up = s => s.charAt(0).toUpperCase() + s.slice(1);
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const first = s => words(s)[0] || '';
/* "Hafeez call 2: agenda and what's needed" is better said as "Hafeez call 2". */
/* "Call with Sam" reads better inside a sentence as "the call with Sam". */
const inLine = s => /^(call|meeting|chat|catch-?up|coffee|lunch|intro(?:duction)?|interview|review)\b/i.test(s) ? 'the ' + s.charAt(0).toLowerCase() + s.slice(1) : s;
const short = s => String(s || '').split(/:\s/)[0].trim() || String(s || '');
const mine = (names, me) => String(names || '').split(/,|&|\band\b/).some(n => first(n) && first(n) === me);

/* The same name twice ("Cheena Chatti" the lead and the job), or a name inside a sentence. */
export const sameName = (a, b) => { const x = key(a), y = key(b); return !!x && x === y; };
const DULL = new Set('the and for with studio studios leeds hall bar cafe club call meeting media company group ltd events event'.split(' '));
export function mentions(text, name) {
  const t = ' ' + words(text).join(' ') + ' ', n = words(name); if (!n.length) return false;
  if (t.includes(' ' + n.join(' ') + ' ')) return true;
  const w = n.filter(x => x.length > 2 && !DULL.has(x));   // "POV" is enough for "POV PR", "Hall" isn't for "New Craven Hall"
  return w.length > 0 && t.includes(' ' + w[0] + ' ') && (n[0] === w[0]) && (w[0].length > 3 || w[0] === n[0]) && !['new', 'love', 'north', 'reset', 'studio'].includes(w[0]);
}

/* What a line of text is about. Only used for things people typed themselves. */
export function classify(text) {
  const t = flat(text), has = re => re.test(t);
  if (has(/\b(portal|website|web site|compass|north app|automation|dashboard|branding|logo|template|workflow|software|the site)\b/)) return 'operations';
  if (has(/\b(invoice|tax|hmrc|register|registration|companies house|insurance|bank|accounts?|accountant|mou|contract|legal|passport|visa|expenses)\b/)) return 'admin';
  if (has(/\b(proposal|quote|pitch|introductions?|follow(ing)? ?up|prospects?|leads?|enquir\w+|outreach|clients?|chase)\b/)) return 'acquisition';
  if (has(/\b(agency|agencies|partner\w*|collab\w*|network\w*|referral|introduce me|roundtable)\b/)) return 'partnerships';
  if (has(/\b(instagram|reel|linkedin|tiktok|caption|post|posts|social|newsletter|content)\b/)) return 'marketing';
  if (has(/\b(portfolio|showreel|edit|editing|film|filming|filmed|shoot|photos?|case study|grade|grading)\b/)) return 'portfolio';
  return '';
}

/* ---------------- leads ---------------- */
const SCALE = { strong: 7, good: 5, medium: 3, low: 1 };
/* The same ten-point check as portal/leadscore.js. An unknown counts as 1. */
export function leadScore(l) {
  let sum = 0, unknown = 0;
  for (const k of ['need', 'invest', 'dm', 'fit', 'repeat']) { const v = (l.qual || {})[k]; if (v === 0 || v === 1 || v === 2) sum += v; else unknown++; }
  if (unknown === 5) return { points: SCALE[l.score] ?? 3, scored: false, tier: l.score === 'strong' ? 'A' : l.score === 'good' ? 'B' : '' };
  const n = sum + unknown;
  return { points: n, scored: true, tier: n >= 8 ? 'A' : n >= 5 ? 'B' : '' };
}
export const liveLead = l => !['Won', 'Dismissed'].includes(l.status);
const outDates = l => [l.sentAt, l.followedAt, l.finalAt].filter(isDay);

/* The first date written in a lead's key date ("Nominations close 31 Jan"), if there is one. */
export function dateIn(text, today) {
  const m = /\b(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:to|-|–)\s*\d{1,2})?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?/i.exec(String(text || ''));
  if (!m) return '';
  const mo = MONTHS.findIndex(x => x.toLowerCase().startsWith(m[2].toLowerCase())), y = +(m[3] || today.slice(0, 4));
  let d = `${y}-${String(mo + 1).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
  if (!isDay(d)) return '';
  if (!m[3] && between(today, d) < -60) d = (y + 1) + d.slice(4);
  return d;
}

/* ---------------- what each market is up to ----------------
   Ideas for finding people. `when` is months (1 to 12). {n} is the month after
   next, so there's time to pitch. None of these claims anything about anyone:
   they say where to look and what to find out. */
const S = { h: 'Hospitality and leisure', e: 'Events and venues', p: 'Agency partners', a: 'Automotive and lifestyle' };
const RESEARCH = [
  ['h1', S.h, 'Leeds', 'Find three independent Leeds restaurants or cafés that have opened since the autumn, and note who runs their social media', [], 'A new place needs pictures of the food, the room and the people straight away.'],
  ['h2', S.h, 'Leeds', 'Find three Leeds restaurants with a Valentine’s menu to sell, and note what photos they’re using now', [1], 'Valentine’s menus go on sale through January, so they need pictures now.'],
  ['h3', S.h, 'Leeds', 'Find three Leeds hotels or bars with a Mother’s Day or Easter offer coming, and who to speak to there', [1, 2, 3], 'Spring offers are planned a few weeks ahead.'],
  ['h4', S.h, 'Leeds', 'Find three Leeds gyms, saunas or wellness studios running ads now, and note what their videos are missing', [], 'If they’re already paying for ads, they already spend on marketing.'],
  ['h5', S.h, 'Leeds', 'Pick three Leeds bars or restaurants with a terrace, and note who plans their summer campaign', [4, 5, 6], 'Summer campaigns are made in spring.'],
  ['h6', S.h, 'Leeds', 'Find three Leeds venues selling Christmas parties, and note who handles their marketing', [8, 9, 10], 'Christmas party sales start in early autumn.'],
  ['h7', S.h, '', 'Find three hospitality groups with more than one site near Leeds, and write down who looks after their marketing', [], 'One yes from a group can mean several venues.'],
  ['e1', S.e, 'Leeds', 'Find three Leeds venues that host corporate events in {n}, and find out who runs their preferred supplier list', [], 'Venues recommend the same photographers again and again.'],
  ['e2', S.e, 'Leeds', 'Find three awards nights or conferences in Leeds or Bradford in {n}, and note who organises each one', [], 'Organisers choose photo and video a month or two ahead.'],
  ['e3', S.e, 'Leeds', 'Find three Leeds venues that hold weddings and corporate days, and look at how they show their rooms online', [], 'A venue film sells the room all year, and it could be repeat work.'],
  ['e4', S.e, 'Leeds', 'Look through {n}’s events on Eventbrite and Leeds-List, and pick three that will want a film afterwards', [], 'Events with sponsors need something to show them afterwards.'],
  ['e5', S.e, 'Leeds', 'Find three Yorkshire festivals on this summer, and note who books their content team', [1, 2, 3, 4], 'Summer festivals book their suppliers from January to spring.'],
  ['p1', S.p, 'Leeds', 'Find three small Leeds PR or social agencies with no in-house video, and note one client each could use film for', [], 'Agencies that win a client often need someone to shoot it.'],
  ['p2', S.p, 'Leeds', 'Find three Leeds branding or web studios that launched a site this winter, and see who did the photography', [], 'New websites need new pictures, and the studio is asked who to use.'],
  ['p3', S.p, '', 'Find three event production companies working in Yorkshire, and note who hires their camera crews', [], 'They hire crew all year, often at short notice.'],
  ['a1', S.a, 'Leeds', 'Find three premium car dealers or detailers near Leeds, and note how they film their stock', [], 'You have real car films to show them.'],
  ['a2', S.a, '', 'Find three car meets or shows in the north in {n}, and note who runs them', [2, 3, 4, 5, 6, 7, 8], 'Car events need content on the day and after it.'],
  ['a3', S.a, 'Leeds', 'Find three Leeds jewellers, tailors or interiors shops with good products and flat pictures', [], 'High-value products are where better pictures pay back fastest.'],
  ['d1', S.h, 'Dubai', 'Find three Dubai restaurants or cafés planning for Ramadan, and note who runs their marketing', [1, 2], 'Ramadan menus and iftars are planned well ahead.'],
  ['d2', S.p, 'Dubai', 'Find three small Dubai production companies or agencies, and note who hires freelance crew', [], 'Crew work is the quickest way in while you’re there.'],
  ['d3', S.a, 'Dubai', 'Find three Dubai supercar rental or detailing companies, and look at how they film their cars', [], 'You and Vance have car films to show them.'],
  ['d4', S.e, 'Dubai', 'Find three events on in Dubai while you’re there, and note who’s organising them', [], 'A short trip is easier to fill around events that are already happening.']
];
const PARTNER = [
  ['k1', '', 'Message one person you know who works in events, food or marketing, and ask who they’d speak to in your place', 10, true, 'warm', 'Introductions are where most agencies’ work comes from.'],
  ['k2', 'Leeds', 'Ask one Leeds agency person for a 15-minute coffee, with one honest question about how they pick film crews', 15, true, 'met', 'You learn how they buy, and they remember you.'],
  ['k3', '', 'Send one past collaborator something useful: a photo of theirs, a contact or an event they’d like', 10, true, 'warm', 'Staying useful is what makes people think of you.'],
  ['k4', 'Dubai', 'Message one person in Dubai you could meet this trip, and suggest a day', 10, true, 'met', 'Diaries fill up, and you’re only there for so long.'],
  ['k5', '', 'Ask one of the team who they know who runs a venue, a restaurant or a brand', 10, true, 'warm', 'Everyone on the team has a network you haven’t used yet.'],
  ['k6', 'Leeds', 'Pick one Leeds business or creative event in the next month to go to, and add it to Events', 15, true, '', 'Meeting people in person starts better conversations than a cold email.']
];
/* Real pieces on aerastudios.org, and whose they are, so nobody's work is claimed by someone else. */
const WORK = [['Headspace', 'yours', 'short film'], ['Never Felt So Alone', 'yours', 'music video'], ['the Green Planet Dubai photos', 'yours', 'photo set'], ['the Rolls-Royce film', 'Vance’s', 'car film'], ['the KIA film', 'Vance’s', 'car film'], ['the live music photos', 'Toosh’s', 'gig photos'], ['the Socotra film', 'Toosh’s', 'travel film'], ['I Feel Good', 'yours', 'short film'], ['the Eid Al Etihad film', 'yours', 'commissioned film']];
const MARKET = [
  ['m1', 'market', w => `Write a short breakdown of ${w[0]}: three choices you made and why`, 25, 'It shows how you think, which is what a client is buying.'],
  ['m2', 'market', w => `Pick five frames from ${w[0]} and put them in order as a carousel, with one line each`, 25, 'It’s work you already have, so it only needs putting together.'],
  ['m3', 'craft', w => `Turn ${w[0]} into a half-page case study: what was needed, what was made, what came of it`, 45, 'Clients want to see the outcome as well as the pictures. Leave out anything you can’t back up.'],
  ['m4', 'brand', () => 'Record a 30-second video on one thing you learned from your last shoot', 20, 'People hire people. This one is for your own channels.'],
  ['m5', 'market', () => 'Ask one person you’ve worked with for two sentences you can quote on the website', 10, 'The site has no client quotes yet, and it’s the first thing a new client looks for.'],
  ['m6', 'brand', () => 'Write a LinkedIn post about one real decision on a recent job', 20, 'Agency and venue people are on LinkedIn more than Instagram.']
];

/* ---------------- collecting everything that could be done ---------------- */
export function dayFacts(x) {
  const { today } = x, g = (x.plan && x.plan.growth) || null, me = x.me || 'jack';
  const away = arr(x.planner && x.planner.away).filter(a => a.memberId === (x.meId || me)), nowAway = away.find(a => a.from <= today && (a.to || a.from) >= today);
  const weeks = arr(g && g.months).flatMap(m => arr(m.weeks)), week = weeks.find(w => w.from <= today && today <= (w.to || w.from)) || null;
  const cal = x.cal || {}, trips = arr(cal.trips), trip = trips.find(t => t.from <= today && t.to >= today);
  const inDubai = /dubai/i.test([trip && trip.where, trip && trip.name, nowAway && nowAway.note].join(' ')) || x.tz === 'Asia/Dubai' || (!trip && !!week && /^dubai/i.test(week.where || ''));
  const nextDubai = inDubai ? '' : ([...trips.filter(t => /dubai/i.test(t.where + ' ' + t.name)).map(t => t.from), ...weeks.filter(w => /^dubai/i.test(w.where || '')).map(w => w.from)].filter(d => d > today).sort()[0] || '');
  const events = arr(cal.events).filter(e => e.date === today), lw = events.some(e => /longwave/i.test(e.title));
  const due = arr(cal.deadlines).find(d => d.due === today || d.due === plusDays(today, 1));
  const busy = events.reduce((n, e) => n + (e.start && e.end ? Math.max(0, mins(e.end) - mins(e.start)) : 0), 0);
  let mode = 'work', because = '';
  const edge = trip || nowAway;
  if (edge && (edge.from === today || edge.to === today) && edge.from !== edge.to) { mode = 'travel'; because = `${trip ? trip.name : nowAway.note || 'Time away'} ${edge.from === today ? 'starts' : 'ends'} today`; }
  else if (nowAway && !inDubai && !trip) { mode = 'off'; because = nowAway.note ? `The Week says you’re away: ${nowAway.note}` : 'The Week says you’re away'; }
  else if (lw) { mode = 'longwave'; because = 'Longwave is in your calendar'; }
  else if (due) { mode = 'uni'; because = `${due.title} is due ${near(due.due, today)}`; }
  else if (busy >= 300) { mode = 'limited'; because = `Your calendar has ${Math.round(busy / 60)} hours in it`; }
  else if (dow(today) === 3 && !cal.at && !inDubai) { mode = 'longwave'; because = 'Assumed, as it’s Wednesday'; }
  else if (inDubai) because = 'You’re in Dubai';
  return { mode, because, place: inDubai ? 'Dubai' : 'Leeds', nextDubai, week, busy, events };
}
export const mins = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : 0; };
export const DEFAULT_MINS = { work: 90, limited: 30, travel: 15, uni: 30, longwave: 30, off: 0 };

/* What the month's numbers are. Counted the same way as the Plan tab (winActual), which holds the targets. */
export function actuals(x, month) {
  const inM = d => isDay(d) && d.slice(0, 7) === month, ls = arr(x.leads), c = (((x.plan || {}).growth || {}).counts || {})[month] || {};
  const sent = ls.filter(l => inM(l.sentAt)), drafted = new Set([...ls.filter(l => inM(l.draftAt)).map(l => l.id), ...arr(x.log).filter(e => e.out === 'drafted' && inM(e.date) && e.ref).map(e => e.ref.id)]);
  return { researched: ls.filter(l => inM(l.added)).length, drafted: drafted.size, intros: sent.length, warm: c.warm || 0, inperson: sent.filter(l => l.via === 'In person').length + (c.inperson || 0),
    responses: ls.filter(l => inM(l.repliedAt)).length, meetings: c.meetings || 0, proposals: c.proposals || 0, clients: c.clients || 0, recurring: c.recurring || 0, posts: c.posts || 0,
    ...Object.fromEntries(Object.entries(c).filter(([k]) => !['warm', 'inperson', 'meetings', 'proposals', 'clients', 'recurring', 'posts'].includes(k))) };
}
export function pace(x) {
  const mo = x.today.slice(0, 7), m = arr(((x.plan || {}).growth || {}).months).find(y => y.month === mo); if (!m) return null;
  const len = new Date(Date.UTC(+mo.slice(0, 4), +mo.slice(5), 0)).getUTCDate(), f = +x.today.slice(8) / len, a = actuals(x, mo), out = {};
  for (const t of arr(m.targets)) if (t.low) out[t.key] = { have: a[t.key] || 0, want: t.low, ratio: (a[t.key] || 0) / Math.max(1, t.low * f) };
  return out;
}
/* The plan's split between markets, nudged by real replies once there are enough to mean something. */
export function marketWeights(x) {
  const mix = arr(((x.plan || {}).growth || {}).mix), base = mix.length ? mix : [{ sector: S.h, pct: 35 }, { sector: S.e, pct: 30 }, { sector: S.p, pct: 20 }, { sector: S.a, pct: 15 }];
  const ls = arr(x.leads), all = ls.filter(l => l.sentAt), rate = all.length ? all.filter(l => l.repliedAt).length / all.length : 0;
  return base.map(m => {
    const s = all.filter(l => l.sector === m.sector), r = s.filter(l => l.repliedAt).length, open = ls.filter(l => liveLead(l) && l.sector === m.sector).length;
    const enough = s.length >= 8 && all.length >= 20 && rate > 0, k = enough ? Math.min(1.5, Math.max(.6, (r / s.length) / rate)) : 1;
    return { sector: m.sector, pct: Math.round((m.pct || 0) * k), plan: m.pct || 0, sent: s.length, replied: r, open, learned: enough };
  });
}
/* What Jack has done lately, by area, from things that carry a date. */
export function activity(x, days = 7) {
  const from = plusDays(x.today, -days + 1), out = Object.fromEntries(Object.keys(AREAS).map(k => [k, 0]));
  for (const e of arr(x.log)) if (e.date >= from && e.date <= x.today && out[e.area] !== undefined) out[e.area]++;
  const logged = new Set(arr(x.log).filter(e => e.out === 'sent' && e.ref).map(e => e.ref.id + e.date));
  let contacted = 0;
  for (const l of arr(x.leads)) for (const d of outDates(l)) if (d >= from && d <= x.today) { contacted++; if (!logged.has(l.id + d)) out[l.sector === S.p ? 'partnerships' : 'acquisition']++; }
  return { ...out, contacted };
}

export function candidates(x) {
  const { today } = x, me = x.me || 'jack', out = [], F = x.facts || dayFacts(x), g = (x.plan && x.plan.growth) || {}, P = pace(x);
  const leads = arr(x.leads), jobs = arr(x.jobs).filter(j => j.active !== false), meetings = arr(x.meetings), focus = arr(g.focus);
  const add = c => { out.push({ area: AREA_OF[c.kind], mins: 30, basis: [], steps: [], phone: false, moves: [], ...c, base: KIND[c.kind] + (c.plus || 0) }); };
  const leadFor = name => leads.find(l => sameName(l.name, name)), internal = j => /^(aera|c4rem)$/i.test(String(j.client).trim());

  /* ---- jobs ---- */
  const quiet = [], stale = [];
  for (const j of jobs) {
    if (internal(j)) continue;
    const p = (x.proposals || {})[j.id], r = (x.reviews || {})[j.id], l = leads.find(y => y.jobId === j.id) || leadFor(j.client);
    // A lead that hasn't said yes isn't a job yet (the same rule as Jobs), so it's handled under leads.
    if (j.status === 'Enquiry' && !j.unread && !j.date && !p && l && l.status !== 'Won') continue;
    const ref = { type: 'job', id: j.id, name: j.client }, sub = 'job:' + j.id, resting = isDay(j.snoozeUntil) && j.snoozeUntil > today;
    const touched = [j.lastContact, String(j.created || '').slice(0, 10)].filter(isDay).sort().pop() || '';
    if (j.unread) { add({ key: `job:${j.id}:enquiry`, sub, ref, kind: 'close', plus: 10, title: `Reply to ${j.client}’s enquiry`, mins: 15, phone: true, why: 'Someone has asked you for work. A quick, personal reply matters more than anything else on this list.', basis: [`New enquiry${j.type ? ': ' + j.type : ''}, not opened yet`], out: 'reply' }); continue; }
    if (r && r.changes) { add({ key: `job:${j.id}:changes:${r.changes}:${r.approved || 0}`, sub, ref, kind: 'client', title: `Make the ${plural(r.changes, 'change')} ${j.client} asked for`, mins: 60, why: 'They’re waiting on you, and finished work is what gets you asked back.', basis: [`${plural(r.changes, 'change')} asked for in Review`] }); continue; }
    if (isDay(j.date) && j.date >= today && between(today, j.date) <= 7 && ['Confirmed', 'Enquiry'].includes(j.status)) {
      add({ key: `job:${j.id}:shoot:${j.date}`, sub, ref, kind: 'client', plus: j.date <= plusDays(today, 1) ? 6 : -6, due: j.date > today ? plusDays(j.date, -1) : today, title: `Get the ${j.client} shoot ready`, mins: 40, why: `The shoot is ${near(j.date, today)}. Check the sheet, the kit and that everyone knows when to turn up.`, basis: [`Shoot dated ${say(j.date)} in Jobs`], steps: ['Check the call time and address', 'Check the kit is booked and charged', 'Confirm with the client and crew'] }); continue; }
    if (resting) continue;
    if (p) {
      const lapsed = isDay(p.validUntil) && p.validUntil < today;
      if (p.accepted && !p.depositPaid) { add({ key: `job:${j.id}:deposit`, sub, ref, kind: 'close', plus: 4, title: `Ask ${j.client} about the deposit`, mins: 10, phone: true, why: 'They’ve said yes. The deposit is what makes it a booking.', basis: ['Proposal accepted, deposit not marked as paid'] }); continue; }
      if (p.accepted && p.depositPaid && !p.balancePaid && j.status === 'Delivered') { add({ key: `job:${j.id}:balance`, sub, ref, kind: 'close', plus: 2, title: `Ask ${j.client} for the balance`, mins: 10, phone: true, why: 'The work is delivered and the balance isn’t marked as paid.', basis: ['Job delivered, balance not marked as paid'] }); continue; }
      if (!p.accepted && (p.status === 'draft' || !p.status)) { add({ key: `job:${j.id}:proposal`, sub, ref, kind: 'close', plus: 2, title: `Finish the ${j.client} proposal and send it`, mins: 40, why: `It’s been started but not sent, so they can’t say yes to it yet.${lapsed ? ` Its end date has passed too, so change that first.` : ''}`, basis: ['Proposal is still a draft', ...(lapsed ? [`It was valid until ${say(p.validUntil)}`] : []), ...(isDay(j.date) ? [`The job is dated ${say(j.date)}`] : [])], out: 'proposal' }); continue; }
      const since = [touched, String(p.viewedAt || '').slice(0, 10), p.issued].filter(isDay).sort().pop();
      if (!p.accepted && since && between(since, today) >= 4) { add({ key: `job:${j.id}:chaseprop:${since}`, sub, ref, kind: 'close', plus: -4, title: `Follow up ${j.client}’s proposal`, mins: 10, phone: true, why: p.status === 'viewed' ? 'They’ve opened it and gone quiet. Ask if anything in it needs changing.' : 'They haven’t opened it. Check it reached them.', basis: [`Proposal ${p.status}, last touched ${say(since)}`], out: 'chase' }); continue; }
    }
    if (j.status === 'Enquiry' && !isDay(j.date) && touched && between(touched, today) >= 7) quiet.push([j, touched]);
    if (j.status === 'Delivered' && touched && between(touched, today) >= 14 && between(touched, today) <= 150) add({ key: `job:${j.id}:again:${today.slice(0, 7)}`, sub, ref, kind: 'partner', plus: 6, area: 'acquisition', title: `Ask ${j.client} how the work has done, and what’s next`, mins: 10, phone: true, why: 'Someone who has already paid you is the easiest next yes, and the best person to ask for an introduction.', basis: [`Job delivered, last touched ${say(touched)}`], out: 'warm' });
    if (isDay(j.date) && j.date < plusDays(today, -1) && between(j.date, today) <= 45 && j.status === 'Confirmed') stale.push(j);
  }
  quiet.sort((a, b) => b[1].localeCompare(a[1])).slice(0, 2).forEach(([j, t]) => add({ key: `job:${j.id}:quiet:${t}`, sub: 'job:' + j.id, ref: { type: 'job', id: j.id, name: j.client }, kind: 'follow', plus: between(t, today) > 45 ? -22 : -6, title: between(t, today) > 45 ? `Decide whether to keep ${j.client} open` : `Check in with ${j.client}`, mins: 10, phone: true, why: between(t, today) > 45 ? 'Nothing has happened for over six weeks. Send one last message or close it.' : 'They got in touch and it’s gone quiet.', basis: [`Enquiry, last touched ${say(t)}`], out: 'chase' }));
  if (stale.length) add({ key: 'jobs:stale:' + monday(today), sub: 'jobs:stale', ref: { type: 'screen', id: 'jobs', name: 'Jobs' }, kind: 'admin', plus: 4, title: `Bring ${stale.length === 1 ? stale[0].client : plural(stale.length, 'job')} up to date in Jobs`, mins: 10, phone: true, why: 'The date has passed and it still says Confirmed. This list is only as good as what’s in Jobs.', basis: stale.slice(0, 4).map(j => `${j.client}: ${say(j.date)}, still Confirmed`) });

  /* ---- leads: one task each, whatever matters most for them ---- */
  const waiting = leads.filter(l => ['New', 'Pursuing'].includes(l.status) && (leadScore(l).tier || focus.some(n => sameName(n, l.name)))).length;
  for (const l of leads.filter(liveLead)) {
    const s = leadScore(l), at = focus.findIndex(n => sameName(n, l.name)), kd = dateIn(l.keyDate, today), agency = l.sector === S.p;
    const c = { sub: 'lead:' + l.id, ref: { type: 'lead', id: l.id, name: l.name }, area: agency ? 'partnerships' : 'acquisition', basis: [], moves: [], plus: 0 };
    if (s.tier === 'A') { c.plus += 6; c.moves.push('One of your strongest leads'); } else if (s.tier === 'B') { c.plus += 2; c.moves.push('A good lead'); }
    if (at > -1) { c.plus += at < 3 ? 6 : 4; c.moves.push(`Number ${at + 1} on your priority list in the plan`); }
    if ((l.qual || {}).repeat === 2) { c.plus += 2; c.moves.push('Could turn into regular work'); }
    if (kd && kd >= today && between(today, kd) <= 28) { c.plus += 5; c.moves.push(`Their date is close: ${l.keyDate}`); }
    if (l.status && l.status !== 'New') c.basis.push({ Pursuing: 'Marked to contact', Sent: 'First message sent' + (l.sentAt ? ' ' + say(l.sentAt) : ''), Replied: 'They replied' + (l.repliedAt ? ' ' + say(l.repliedAt) : '') }[l.status] || l.status);
    if (l.followedAt) c.basis.push('Followed up ' + say(l.followedAt));
    if (l.next && isDay(l.nextAt)) c.basis.push(`Next step for ${say(l.nextAt)}: ${l.next}`);
    const steps = l.verify ? [`Check first: ${l.verify}`.slice(0, 220)] : [], ready = l.draftAt || l.pitchUrl || l.draft || l.forSlug;
    const due = isDay(l.nextAt) ? l.nextAt : '';
    if (due && due <= today && l.next) {
      const kind = l.status === 'Replied' ? 'close' : l.status === 'Sent' ? 'follow' : 'acquire';
      add({ ...c, key: `lead:${l.id}:next:${due}`, kind, plus: c.plus + (kind === 'acquire' ? 6 : 0), due, title: `${l.name}: ${l.next.charAt(0).toLowerCase() === l.next.charAt(0) ? l.next : l.next.charAt(0).toLowerCase() + l.next.slice(1)}`, mins: 25, steps, why: due === today ? 'You set this as the next step for today.' : `You set this for ${say(due)}, so it’s the oldest promise here.`.replace('so it’s the oldest promise here', 'and it hasn’t been done'), out: l.status === 'Sent' ? 'follow' : l.status === 'Replied' ? 'meeting' : 'intro' }); continue; }
    if (l.status === 'Replied') {
      if (due > today) continue;   // the next step has its own day
      add({ ...c, key: `lead:${l.id}:replied:${l.repliedAt || ''}`, kind: 'close', plus: c.plus + 4, title: `Answer ${l.name} and suggest a short call`, mins: 15, phone: true, why: 'They’ve written back, which makes this one of the warmest chances you have.', out: 'meeting' }); continue; }
    if (l.status === 'Sent') {
      if (l.sentAt && !l.followedAt && l.sentAt <= plusDays(today, -4)) add({ ...c, key: `lead:${l.id}:follow:${l.sentAt}`, kind: 'follow', due: due > today ? due : '', plus: c.plus + (due > today ? -12 : 0) - (between(l.sentAt, today) > 40 ? 10 : 0), title: `Follow up with ${l.name}`, mins: 10, phone: true, steps, why: `Your first message went ${between(l.sentAt, today)} days ago with no reply. Send one short follow-up with something useful in it.`, out: 'follow' });
      else if (l.sentAt && l.followedAt && !l.finalAt && l.sentAt <= plusDays(today, -11)) add({ ...c, key: `lead:${l.id}:final:${l.followedAt}`, kind: 'follow', plus: c.plus - 14, title: `Send ${l.name} one last check-in`, mins: 5, phone: true, why: 'You’ve followed up once. One last short note, then leave it.', out: 'final' });
      continue; }
    if (due > today) {
      if (!ready && between(today, due) <= 10) add({ ...c, key: `lead:${l.id}:ready:${due}`, kind: 'acquire', plus: c.plus - 4, title: `Write ${l.name}’s introduction, ready for ${say(due)}`, mins: 20, steps, why: `You plan to contact them ${near(due, today) === say(due) ? 'on ' + say(due) : near(due, today)}. Write it now and it only needs sending.`, out: 'intro' });
      continue; }
    if (ready) add({ ...c, key: `lead:${l.id}:send:${l.draftAt || 'draft'}`, kind: 'acquire', plus: c.plus + 7, title: `Check your introduction to ${l.name} and send it`, mins: 15, steps, basis: [...c.basis, l.draftAt ? `Email draft ready since ${say(l.draftAt)}` : l.pitchUrl || l.forSlug ? 'Their pitch is ready' : 'A draft is saved in Leads'], why: 'The writing is done. It can’t bring any work in until it’s sent.', out: 'intro' });
    else if (l.status === 'Pursuing' || s.tier || at > -1) add({ ...c, key: `lead:${l.id}:intro`, kind: 'acquire', plus: c.plus, title: `Write a personal introduction to ${l.name}`, mins: 20, steps, basis: [...c.basis, ...(l.status === 'New' ? [`In Leads since ${isDay(l.added) ? say(l.added) : 'recently'}, not contacted`] : [])], why: 'Nobody has contacted them yet. One specific compliment and one clear idea is enough.', out: 'intro' });
  }

  /* ---- meetings and what was agreed in them ---- */
  for (const m of meetings) {
    const id = { type: 'meeting', id: m.id, name: m.title }, name = short(m.title), ag = arr(m.agenda), goes = mine(m.attendees, me);
    if (isDay(m.date) && m.date >= today && between(today, m.date) <= 3 && goes && !(m.date === today && m.time && x.clock && mins(m.time) <= mins(x.clock))) {
      const need = ag.map(a => a.title || '').filter(t => /^needed\b/i.test(t)).map(t => up(t.replace(/^needed\s*:?\s*/i, ''))), close = between(today, m.date) <= 1;
      const basis = [`${m.title}, ${near(m.date, today)}${m.time ? ' at ' + m.time : ''}`, !ag.length ? 'Nothing written in its agenda' : need.length ? `${plural(need.length, 'line')} marked “needed” in the agenda` : plural(ag.length, 'agenda point')];
      if (need.length) add({ key: `meeting:${m.id}:need:${m.date}`, sub: 'meeting:' + m.id, ref: id, kind: 'commit', plus: close ? 10 : 7, due: plusDays(m.date, m.date > today ? -1 : 0), title: `Get what you need for ${inLine(name)}`, mins: 45, steps: need, basis, why: `It’s ${near(m.date, today)}${m.time ? ' at ' + m.time : ''}, and the agenda lists things to have ready.` });
      else if (!ag.length) add({ key: `meeting:${m.id}:prep:${m.date}`, sub: 'meeting:' + m.id, ref: id, kind: 'commit', plus: close ? 9 : 0, due: plusDays(m.date, m.date > today ? -1 : 0), title: `Prepare for ${inLine(name)}`, mins: 20, steps: ['Write down what you want from it', 'Look over what you last said to each other', 'Decide the next step you’ll ask for'], basis, why: `It’s ${near(m.date, today)}${m.time ? ' at ' + m.time : ''} and nothing is written down for it yet.` });
      else if (close) add({ key: `meeting:${m.id}:read:${m.date}`, sub: 'meeting:' + m.id, ref: id, kind: 'commit', plus: 2, soft: true, due: m.date, title: `Read through the agenda for ${inLine(name)}`, mins: 10, phone: true, basis, why: `It’s ${near(m.date, today)}${m.time ? ' at ' + m.time : ''}. Ten minutes now makes it a better conversation.` });
    }
    if (isDay(m.date) && goes && m.date < today && between(m.date, today) <= 7 && m.status !== 'Agreed' && !m.decisions && !arr(m.actions).length && !ag.some(a => a.notes))
      add({ key: `meeting:${m.id}:notes`, sub: 'meeting:' + m.id, ref: id, kind: 'commit', plus: -4, title: `Write down what was agreed in ${name}`, mins: 10, phone: true, basis: [`Held ${say(m.date)}, no notes or to-dos saved`], why: 'Do it while you still remember. Your next steps come from here.' });
    for (const a of arr(m.actions)) if (!a.done && mine(a.owner, me)) {
      const due = isDay(a.due) ? a.due : '', age = isDay(m.date) ? between(m.date, today) : 0; if (due && between(today, due) > 5) continue;
      add({ key: `todo:${m.id}:${a.id}`, sub: `todo:${m.id}:${a.id}`, ref: id, same: { type: 'action', meeting: m.id, id: a.id }, kind: 'commit', plus: due ? 0 : age > 21 ? -26 : -8, due, area: classify(a.text) || 'client', title: a.text, mins: 20, phone: /\b(email|message|text|call|send|reply)\b/i.test(a.text), basis: [`From ${m.title}${isDay(m.date) ? ', ' + say(m.date) : ''}`], why: due ? `You said you’d do this by ${say(due)}.` : age > 21 ? `It’s been open since ${say(m.date)}. Do it, or let it go.` : 'You agreed to do this in the meeting.' });
    }
  }
  for (const i of arr(x.todos)) if (!i.done && !out.some(c => c.same && c.same.type === 'action' && flat(i.text).startsWith(flat(c.title)))) add({ key: `mytodo:${i.id}`, sub: 'mytodo:' + i.id, ref: { type: 'meeting', id: i.meetingId || '', name: i.meetingTitle || 'Meeting' }, same: { type: 'todo', id: i.id }, kind: 'commit', plus: -10, area: classify(i.text) || 'client', title: i.text, mins: 20, basis: [`Given to you after ${i.meetingTitle || 'a meeting'}`], why: 'It was given to you after a meeting.' });

  /* ---- the Week, and the business plan ---- */
  for (const t of arr(x.planner && x.planner.tasks)) {
    if (t.memberId !== (x.meId || me) || t.meetingId || t.status === 'Done' || !isDay(t.date) || t.date > today || t.date < plusDays(today, -30)) continue;
    const text = [t.client, t.task].filter(Boolean).join(': '), job = jobs.find(j => sameName(j.client, t.client)), area = (job && !internal(job) && ['Confirmed', 'Shot', 'Editing'].includes(job.status) ? 'client' : classify(text)) || 'client';
    add({ key: 'task:' + t.id, sub: 'task:' + t.id, ref: { type: 'task', id: t.id, name: 'the Week', date: t.date }, same: { type: 'task', id: t.id }, kind: area === 'operations' || area === 'admin' ? 'admin' : 'commit', plus: (t.flag === 'urgent' ? 14 : t.flag === 'important' ? 8 : 0) + (area === 'admin' ? 20 : area === 'operations' ? 8 : 0) - (between(t.date, today) > 10 ? 12 : 0), area, soft: t.flag !== 'urgent', due: t.date, blocked: t.status === 'Blocked' ? 'Marked as blocked on the Week' : '', title: t.client && t.task ? `${t.client}: ${t.task}` : text, mins: Math.min(180, Math.round((t.hours || .5) * 60)) || 30, basis: [`On the Week for ${say(t.date)}${t.flag ? ', marked ' + t.flag : ''}`], why: t.date === today ? 'You put this on the Week for today.' : `This was on the Week for ${say(t.date)} and isn’t done.` });
  }
  arr(x.plan && x.plan.milestones).filter(m => !m.done && isDay(m.due) && between(today, m.due) <= 7 && mine(m.owner, me)).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 8).forEach(m => {
    const area = classify(m.text) || 'admin', late = between(m.due, today);
    add({ key: 'plan:' + m.id, sub: 'plan:' + m.id, ref: { type: 'screen', id: 'plan', name: 'Business plan' }, same: { type: 'plan', id: m.id }, kind: KIND_OF[area], plus: area === 'admin' ? 22 : area === 'operations' ? 6 : 4, area, due: m.due, title: m.text, mins: 40, basis: [`Business plan step, due ${say(m.due)}`], why: late > 0 ? `It was due in the business plan on ${say(m.due)}.` : `The business plan has this down for ${near(m.due, today)}.` });
  });

  /* ---- the team ---- */
  for (const p of arr(x.stuck)) add({ key: `stuck:${p.id}:${p.at}`, sub: 'stuck:' + p.id, ref: { type: 'screen', id: 'around', name: 'Team now' }, kind: 'commit', plus: 2, area: 'operations', title: `Help ${p.name.split(' ')[0]} get moving again`, mins: 10, phone: true, basis: [`${p.name.split(' ')[0]} is stuck: ${p.need}`], why: 'They can’t carry on until you answer.' });
  for (const h of arr(x.handovers)) add({ key: 'handover:' + h.id, sub: 'handover:' + h.id, ref: { type: 'screen', id: 'around', name: 'Team now' }, kind: 'commit', plus: -14, area: 'operations', title: `Read ${h.name}’s handover`, mins: 5, phone: true, basis: [`Left for you ${say(h.at.slice(0, 10))}`], why: 'They left it for you.' });

  /* ---- events Jack is going to ---- */
  for (const e of arr(x.events)) {
    if (!isDay(e.from) || e.from < today || !mine(e.who, me)) continue;
    const n = between(today, e.from), ref = { type: 'event', id: e.id, name: e.name };
    if (!e.booked && n <= 21) add({ key: `event:${e.id}:book`, sub: 'event:' + e.id, ref, kind: 'partner', plus: n <= 7 ? 14 : 4, due: n <= 7 ? today : '', title: `Book your place at ${e.name}`, mins: 10, phone: true, basis: [`${say(e.from)}, not marked as booked in Events`], why: `You said you’re going and it isn’t booked yet.` });
    else if (n <= 5) add({ key: `event:${e.id}:who:${e.from}`, sub: 'event:' + e.id, ref, kind: 'partner', plus: 10, due: e.from, title: `Pick three people to meet at ${e.name}`, mins: 15, phone: true, basis: [`${e.name}, ${near(e.from, today)}`], why: 'Going in with names makes it worth going.', out: 'met' });
  }

  /* ---- finding new people. Ideas are picked for where the gaps are. ---- */
  const seed = hash(today), rest = x.used || {}, fresh = id => !rest[id] || between(rest[id], today) >= 21, nextMonth = MONTHS[(+today.slice(5, 7) - 1 + 2) % 12], mo = +today.slice(5, 7);
  const W = marketWeights(x), live = leads.filter(liveLead), sorted = live.filter(l => l.sector).length;
  const gap = s => { const w = W.find(y => y.sector === s); return w ? w.pct - (sorted ? w.open / sorted * 100 : 0) : 0; };
  const ideas = RESEARCH.filter(r => fresh(r[0]) && (!r[4].length || r[4].includes(mo)) && (r[2] === 'Dubai' ? F.place === 'Dubai' || (F.nextDubai && between(today, F.nextDubai) <= 16) : r[2] !== 'Leeds' || F.place !== 'Dubai'))
    .map(r => ({ r, v: gap(r[1]) + (r[4].length ? 14 : 0) + (r[2] === 'Dubai' ? 16 : 0) + hash(r[0] + today) % 12 })).sort((a, b) => b.v - a.v);
  const seen = new Set();
  for (const { r } of ideas) {
    if (seen.has(r[1]) || seen.size >= 3) continue; seen.add(r[1]);
    const w = W.find(y => y.sector === r[1]);
    let plus = -seen.size * 3 + 2; const moves = [];
    if (P && P.researched && P.intros) {
      if (P.researched.ratio > P.intros.ratio + .25) { plus -= 16; moves.push('Lower than usual: you’re ahead on finding people and behind on contacting them'); }
      else if (P.researched.ratio < .7) { plus += 4; moves.push(`${P.researched.have} of ${P.researched.want} found this month`); }
    }
    if (waiting >= 8) { plus -= 14; moves.push(`Lower than usual: ${waiting} good leads are still waiting for a first message`); }
    add({ key: `find:${r[0]}:${today}`, sub: 'find:' + r[0], idea: r[0], kind: 'acquire', area: r[1] === S.p ? 'partnerships' : 'acquisition', group: 'research', ref: { type: 'leads', id: '', name: 'Leads' }, plus, moves, title: r[3].replace('{n}', nextMonth), mins: 25, why: r[5], steps: ['Add each one to Leads, with who to speak to', 'Score them and set a next step'],
      basis: [sorted ? `${w ? w.open : 0} of your ${sorted} sorted leads are in ${r[1].toLowerCase()}. The plan aims for ${w ? w.plan : 0}%` : `The plan puts ${w ? w.plan : 0}% of your effort into ${r[1].toLowerCase()}`, ...(w && w.learned ? [`${w.replied} of ${w.sent} here have replied, so this market counts for ${w.pct > w.plan ? 'more' : 'less'} than the plan says`] : [])], out: 'research' });
  }
  if (F.nextDubai && between(today, F.nextDubai) <= 21) add({ key: `dubai:${F.nextDubai}:${monday(today)}`, sub: 'dubai:meet', kind: 'partner', plus: 12, ref: { type: 'leads', id: '', name: 'Leads' }, title: 'Line up two people to meet in Dubai', mins: 25, phone: true, steps: ['Write down who you, Vance and Hafeez already know there', 'Message two of them and suggest a day'], basis: [`Dubai from ${say(F.nextDubai)}`], why: `You’re there in ${plural(between(today, F.nextDubai), 'day')}. Diaries fill up before you land.`, out: 'met' });
  const pick = (all, n) => all.filter(r => fresh(r[0])).sort((a, b) => hash(a[0] + today) - hash(b[0] + today)).slice(0, n);
  pick(PARTNER.filter(r => !r[1] || r[1] === F.place), 2).forEach((r, i) => { const w = P && P.warm; add({ key: `people:${r[0]}:${today}`, sub: 'people:' + r[0], idea: r[0], kind: 'partner', plus: (w && w.ratio < .7 ? 5 : 0) - i * 3, moves: w && w.ratio < .7 ? [`${w.have} of ${w.want} introductions asked for this month`] : [], title: r[2], mins: r[3], phone: r[4], why: r[6], basis: ['The plan puts relationships and introductions first'], out: r[5] }); });
  const w0 = WORK[seed % WORK.length];
  pick(MARKET, 2).forEach((r, i) => { const p = P && P.posts; add({ key: `make:${r[0]}:${today}`, sub: 'make:' + r[0], idea: r[0], kind: r[1], plus: (p && p.ratio < .7 ? 5 : 0) - i * 2, moves: p && p.ratio < .7 ? [`${p.have} of ${p.want} posts published this month`] : [], title: r[2](w0), mins: r[3], phone: ['m4', 'm5', 'm6'].includes(r[0]), why: r[4], basis: [r[2].length ? `${up(w0[0])} is on the website (${w0[1]}, ${w0[2]})` : 'Part of the plan’s marketing time'], steps: r[2].length && w0[1] !== 'yours' ? [`Credit ${w0[1].replace('’s', '')}`] : [], out: 'post' }); });

  /* ---- the weekly look back ---- */
  const wk = dow(today) === 1 ? plusDays(today, -7) : monday(today), done = arr(g.reviews).some(r => r.week === wk);
  if ((dow(today) === 0 || dow(today) === 1) && !done && x.plan && x.plan.growth) add({ key: 'review:' + wk, sub: 'review', ref: { type: 'progress', id: 'week', name: 'Weekly review' }, kind: 'admin', plus: 26, area: 'admin', title: 'Look back at the week', mins: 15, phone: true, basis: [`No review saved for the week of ${say(wk)}`], why: 'Ten minutes on what worked decides what next week is for.' });
  return out;
}

/* ---------------- putting them in order ---------------- */
export function score(c, x) {
  let s = c.base; const { today } = x, moves = [...arr(c.moves)], move = (n, why) => { s += n; if (why) moves.push(why); };
  if (isDay(c.due)) { const n = between(today, c.due); if (n < 0) move(Math.min(14, 9 - n), `Was due ${say(c.due)}`); else if (n === 0) move(10, 'Due today'); else if (n === 1) move(6, 'Due tomorrow'); else if (n <= 3) move(3); }
  if (c.prio === 'high') move(24, 'You marked it as high priority'); else if (c.prio === 'low') move(-20, 'You marked it as low priority');
  const a = x.act || (x.act = activity(x)), inside = a.operations + a.admin;
  if (['acquire', 'follow', 'partner', 'close'].includes(c.kind) && !a.contacted && inside >= 3) move(10, `${plural(inside, 'internal job')} done this week and nobody new contacted`);
  if (['operations'].includes(c.area) && !a.contacted && inside >= 3) move(-12, 'Moved down until someone new has been contacted');
  if (x.lean && c.area === x.lean) move(16, 'You asked to focus on this today');
  if (c.moved >= 3) move(-8, `You’ve moved this ${c.moved} times`);
  const taste = arr(x.taste).filter(t => between(t.at, today) <= 45 && (t.idea ? t.idea === c.idea : t.area === c.area && !!c.idea)).length;
  if (taste) move(-Math.min(12, taste * 5), 'You’ve passed on ones like this lately');
  const P = x.pace === undefined ? (x.pace = pace(x)) : x.pace;
  if (P && P.intros && c.out === 'intro' && P.intros.ratio < .8) move(5, `${P.intros.have} of ${P.intros.want} introductions sent this month`);
  return { ...c, score: s, moves: [...new Set(moves)] };
}
export const must = (c, today) => (isDay(c.due) && c.due <= today && ((['client', 'commit', 'close'].includes(c.kind) && !c.soft) || c.by === 'jack')) || (c.kind === 'client' && isDay(c.due) && c.due <= plusDays(today, 1));

const room = m => m <= 15 ? 1 : m <= 45 ? 3 : m <= 120 ? 5 : m <= 240 ? 7 : 10;
/* Builds the day. `keep` is what was already on today's list, in order, so the list
   never reshuffles under Jack. New things only join if they're urgent, or if `fill`. */
export function buildDay(all, { today, minutes, mode, place, keep = [], fill = true, pinned = [] }) {
  const ok = c => !c.blocked && !c.waits && (mode === 'off' ? must(c, today) && !(c.same && c.same.type === 'plan') : mode === 'travel' ? c.phone || must(c, today) : mode === 'work' ? true : c.mins <= 30 || must(c, today));
  const pool = all.filter(c => ok(c) || (pinned.includes(c.key) && !c.blocked && !c.waits)).sort((a, b) => b.score - a.score || a.mins - b.mins || a.key.localeCompare(b.key));
  const get = k => pool.find(c => c.key === k), out = [], left = () => budget - out.reduce((n, c) => n + c.use, 0);
  const budget = minutes <= 15 ? minutes : Math.round(minutes * .88), n = room(minutes), big = minutes >= 180;
  const cap = { inside: big ? 2 : 1, show: big ? 2 : 1, research: big ? 2 : 1, intro: big ? 4 : 2, plan: 2, people: big ? 2 : 1 };
  const type = c => c.by === 'jack' || must(c, today) ? '' : ['operations', 'admin'].includes(c.area) ? 'inside' : ['marketing', 'portfolio'].includes(c.area) ? 'show' : c.group === 'research' ? 'research' : c.idea ? 'people' : c.same && c.same.type === 'plan' ? 'plan' : c.out === 'intro' ? 'intro' : '';
  const used = {}, put = (c, at) => { const t = type(c); used[t] = (used[t] || 0) + 1; const x = { ...c, use: Math.min(c.mins, Math.max(minutes, 5)) }; at === undefined ? out.push(x) : out.splice(at, 0, x); };
  const allowed = c => { const t = type(c); return !out.some(o => o.key === c.key || (c.ref && o.ref && c.ref.id && c.ref.type === o.ref.type && c.ref.id === o.ref.id && c.ref.type === 'lead')) && (!t || (used[t] || 0) < cap[t]); };

  // Something hot gets in even when the time is nearly full. The same rule later in the day, so the list holds still.
  const hot = c => c.score >= 98 || (c.score >= 92 && left() > 0 && out.length < n);
  for (const k of keep) { const c = get(k); if (c && !out.some(o => o.key === k) && (pinned.includes(k) || must(c, today) || !fill || c.mins <= Math.max(left(), out.length ? 0 : minutes))) put(c); }
  if (minutes > 0 || mode === 'off') {
    if (!fill) for (const c of pool) if (hot(c) && allowed(c) && !(minutes <= 15 && out.length)) put(c, out.findIndex(o => o.score < c.score) < 0 ? undefined : out.findIndex(o => o.score < c.score));
    if (fill) {
      if (!keep.length && minutes <= 15 && mode !== 'off') { const c = pool.find(y => y.mins <= minutes && y.score >= (pool[0] ? pool[0].score - 14 : 0)) || pool[0]; if (c) put(c); }
      for (const c of pool) { if (out.length >= n && !(minutes > 15 && hot(c))) continue; if (!allowed(c)) continue; if (!out.length || c.mins <= left() || hot(c) || must(c, today)) put(c); }
      // A proper working day always has something in it that could bring in work.
      const out1 = c => ['close', 'follow', 'acquire', 'partner', 'client'].includes(c.kind);
      if (minutes >= 60 && mode === 'work' && !out.some(out1)) { const c = pool.find(y => out1(y) && allowed(y)); if (c) { while (out.length && left() < c.mins && !must(out[out.length - 1], today) && !pinned.includes(out[out.length - 1].key)) out.pop(); put(c); } }
      if (!keep.length) out.sort((a, b) => b.score - a.score);
    }
  }
  // What Jack asked for himself is always in sight, then one idea from each area.
  const kinds = new Set(), more = pool.filter(c => c.by && !out.some(o => o.key === c.key)).slice(0, 6).map(c => ({ ...c, use: c.mins })), asked = more.length;
  for (const c of pool) { if (more.length >= asked + 4) break; if (c.by || !allowed({ ...c, by: 'jack' }) || kinds.has(c.area + (c.group || ''))) continue; kinds.add(c.area + (c.group || '')); more.push({ ...c, use: c.mins }); }
  return { list: out, more: mode === 'off' ? [] : more, total: out.reduce((s, c) => s + c.use, 0) };
}

/* Longer days get breaks: roughly every 90 minutes, and lunch in a full day. */
export function breaks(listed, minutes) {
  if (minutes < 180) return {};
  const out = {}; let run = 0, total = 0, lunch = false;
  listed.forEach((c, i) => { run += c.use; total += c.use; if (i === listed.length - 1) return; if (!lunch && minutes >= 300 && total >= 150) { out[c.key] = 'Lunch, 45 min'; lunch = true; run = 0; } else if (run >= 80) { out[c.key] = 'Break, 15 min'; run = 0; } });
  return out;
}

/* One plain sentence for the top of the page. */
export function focusLine(l, { mode, today }) {
  if (l.length === 1 && mode !== 'off') return '';
  if (!l.length) return mode === 'off' ? 'It’s your day off, and nothing needs you.' : '';
  if (mode === 'off') return `It’s your day off. ${l.length === 1 ? 'One thing' : plural(l.length, 'thing')} can’t wait, and the rest can.`;
  const names = f => [...new Set(l.filter(f).map(c => c.ref && c.ref.name).filter(Boolean))].slice(0, 2), bits = [];
  const cl = names(c => c.kind === 'client' && c.ref && c.ref.type === 'job'), cs = names(c => c.kind === 'close'), mt = l.find(c => c.ref && c.ref.type === 'meeting' && /:(need|prep|read):/.test(c.key));
  const fo = l.filter(c => c.kind === 'follow').length, ac = names(c => c.kind === 'acquire' && c.ref && c.ref.type === 'lead'), rs = l.some(c => c.group === 'research'), pa = l.some(c => c.kind === 'partner');
  if (cl.length && !(mt && mentions(mt.ref.name, cl[0]))) bits.push(`look after ${list(cl)}`);
  if (mt) bits.push(`be ready for ${inLine(short(mt.ref.name))}`);
  if (cs.length) bits.push(`move ${list(cs)} closer to paid work`);
  if (fo) bits.push(fo === 1 ? `follow up with ${names(c => c.kind === 'follow')[0] || 'one lead'}` : `follow up with ${fo} people`);
  if (ac.length) bits.push(`${l.some(c => /:send:|:next:/.test(c.key) && c.kind === 'acquire') ? 'introduce Aera to' : 'get introductions ready for'} ${list(ac)}`);
  if (!bits.length && pa) bits.push('put time into the people who could bring work in');
  if (rs && bits.length < 2) bits.push('find your next few leads');
  if (!bits.length) return 'Clear what’s already on your list.';
  return up(bits.slice(0, 2).join(', then ')) + '.';
}

/* ---------------- worth knowing ----------------
   Only things the data can back up, two at most. Never a score. */
export function insights(x, planned = []) {
  const { today } = x, a = activity(x), leads = arr(x.leads), out = [], live = leads.filter(liveLead), add = (id, text, go) => out.push({ id, text, go });
  const inside = a.operations + a.admin;
  if (inside >= 3 && !a.contacted) add('inside', `You’ve finished ${inside} internal jobs in the last week and haven’t contacted anyone new.`, 'leads');
  const due = leads.filter(l => l.status === 'Sent' && l.sentAt && !l.followedAt && l.sentAt <= plusDays(today, -4)).length;
  if (due >= 3) add('follow', `${due} people are waiting for a follow-up from you.`, 'leads');
  const m = arr(x.meetings).find(y => y.date === plusDays(today, 1) && mine(y.attendees, x.me || 'jack') && !arr(y.agenda).length);
  if (m) add('prep:' + m.id, `${short(m.title)} is tomorrow and nothing is written down for it.`, 'meeting=' + m.id);
  for (const e of clashes(x)) add('clash:' + e.a + e.b, `${e.a} and ${e.b} are at the same time today, ${e.at}.`, '');
  const sorted = live.filter(l => l.sector);
  if (sorted.length >= 6) { const by = {}; sorted.forEach(l => { by[l.sector] = (by[l.sector] || 0) + 1; }); const [s, n] = Object.entries(by).sort((p, q) => q[1] - p[1])[0]; if (n / sorted.length >= .6) add('mix', `${n} of your ${sorted.length} sorted leads are in ${s.toLowerCase()}. If that market goes quiet, so does everything.`, 'plan'); }
  else if (live.length >= 6) add('unsorted', `${live.length - sorted.length} of your ${live.length} open leads have no market set, so this can’t tell yet whether you’re relying on one.`, 'leads');
  const replied = leads.filter(l => l.repliedAt && between(l.repliedAt, today) <= 90 && l.source); if (replied.length >= 4) { const by = {}; replied.forEach(l => { by[l.source] = (by[l.source] || 0) + 1; }); const [s, n] = Object.entries(by).sort((p, q) => q[1] - p[1])[0]; if (n >= 3 && n / replied.length >= .5) add('source', `${n} of your last ${replied.length} replies came from ${s}.`, 'leads'); }
  const wait = leads.filter(l => ['New', 'Pursuing'].includes(l.status) && leadScore(l).tier === 'A').length;
  if (wait >= 3) add('strong', `${wait} of your strongest leads haven’t had a first message.`, 'leads');
  const often = arr(x.items).filter(i => i.moved >= 3 && i.status !== 'done')[0];
  if (often) add('moved:' + often.key, `You’ve moved “${often.title}” ${often.moved} times. Make it smaller, or let it go.`, '');
  const old = [...leads.flatMap(outDates)].filter(d => d <= today).sort().pop();
  if (old && between(old, today) >= 10 && !(inside >= 3 && !a.contacted)) add('silent', `The last message marked as sent in Leads was ${say(old)}.`, 'leads');
  const hidden = x.hushed || {};
  return out.filter(i => !hidden[i.id] || hidden[i.id] < today).slice(0, 2);
}
export function clashes(x) {
  const { today } = x, ev = [...arr(x.meetings).filter(m => m.date === today && m.time && mine(m.attendees, x.me || 'jack')).map(m => ({ t: short(m.title), s: mins(m.time), e: mins(m.time) + 45 })), ...arr((x.cal || {}).events).filter(e => e.date === today && e.start).map(e => ({ t: e.title, s: mins(e.start), e: e.end ? mins(e.end) : mins(e.start) + 30, c: 1 }))].sort((a, b) => a.s - b.s), out = [];
  for (let i = 0; i < ev.length; i++) for (let j = i + 1; j < ev.length; j++) { const a = ev[i], b = ev[j]; if (b.s < a.e && !(Math.abs(a.s - b.s) < 5 && (a.c || 0) !== (b.c || 0) && (mentions(a.t, b.t) || mentions(b.t, a.t) || words(a.t).some(w => w.length > 3 && !DULL.has(w) && words(b.t).includes(w))))) out.push({ a: a.t, b: b.t, at: `${String(Math.floor(b.s / 60)).padStart(2, '0')}:${String(b.s % 60).padStart(2, '0')}` }); }
  return out.slice(0, 2);
}

/* ---------------- the week, for the founder review ---------------- */
export function weekly(x, from) {
  const to = plusDays(from, 6), inW = d => isDay(d) && d >= from && d <= to, ls = arr(x.leads), log = arr(x.log).filter(e => inW(e.date)), nm = l => l.map(y => y.name);
  const sent = ls.filter(l => inW(l.sentAt)), fol = ls.filter(l => inW(l.followedAt) || inW(l.finalAt)), rep = ls.filter(l => inW(l.repliedAt)), o = k => log.filter(e => e.out === k).length;
  const areas = Object.entries(AREAS).map(([k, label]) => ({ key: k, label, n: log.filter(e => e.area === k).length, mins: log.filter(e => e.area === k).reduce((s, e) => s + (e.mins || 0), 0) }));
  const by = (f, only) => { const m = {}; ls.filter(l => l.sentAt && between(l.sentAt, x.today) <= 90).forEach(l => { const k = f(l); if (!k && only) return; const r = m[k || 'Not recorded'] = m[k || 'Not recorded'] || { sent: 0, replied: 0 }; r.sent++; if (l.repliedAt) r.replied++; }); return Object.entries(m).map(([name, v]) => ({ name, ...v })).sort((p, q) => q.replied - p.replied || q.sent - p.sent).slice(0, 5); };
  const all = ls.filter(l => l.sentAt && between(l.sentAt, x.today) <= 60), r60 = all.filter(l => l.repliedAt).length, good = ls.filter(l => ['New', 'Pursuing'].includes(l.status) && leadScore(l).tier).length, notes = [];
  const c = ((((x.plan || {}).growth || {}).counts) || {}), months = [x.today.slice(0, 7), plusDays(x.today.slice(0, 7) + '-01', -5).slice(0, 7)], hand = k => months.reduce((n, m) => n + ((c[m] || {})[k] || 0), 0);
  if (good >= 5 && sent.length < 3) notes.push(`${good} good leads are waiting and ${sent.length === 0 ? 'no introductions' : `only ${plural(sent.length, 'introduction')}`} went out. Next week, send before you search.`);
  if (all.length >= 15 && r60 / all.length < .08) notes.push(`${r60} of ${all.length} introductions in two months got a reply. Look at who you’re writing to and the first two lines.`);
  if (hand('meetings') >= 4 && hand('proposals') <= 1) notes.push(`${hand('meetings')} meetings and ${plural(hand('proposals'), 'proposal')}. Ask about budget and timing earlier, and end with what you’ll send.`);
  if (hand('proposals') >= 4 && !hand('clients')) notes.push(`${hand('proposals')} proposals and no bookings yet. Ask one of them what held them back.`);
  const small = all.length < 15 ? `Only ${plural(all.length, 'introduction')} in the last two months, so treat the reply numbers as a hint, not a pattern.` : '';
  const quiet = areas.filter(a => ['acquisition', 'partnerships', 'marketing'].includes(a.key) && !a.n && !(a.key === 'acquisition' && sent.length + fol.length)).map(a => a.label.toLowerCase());
  return { from, to, sent: nm(sent), followed: nm(fol), replied: nm(rep), conversations: rep.length + o('met'), meetings: arr(x.meetings).filter(m => inW(m.date) && m.date <= x.today && mine(m.attendees, x.me || 'jack')).map(m => m.title), booked: o('booked'), proposals: o('proposal'), won: o('won'), done: log.length, areas, markets: by(l => l.sector, true), sources: by(l => l.source), notes, small, quiet,
    open: ls.filter(l => l.status === 'Replied').map(l => l.name).slice(0, 6), review: arr(((x.plan || {}).growth || {}).reviews).find(r => r.week === from) || null };
}
