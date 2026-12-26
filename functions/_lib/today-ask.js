/* ==========================================================================
   AERA: TODAY, PLAIN WORDS
   Turns what Jack types (or tells North) into something Today can do. Rules
   only: no AI, nothing leaves the portal, and it works offline from everything
   else. If it can't tell what a line means, the line becomes a task as typed.

   ask(text, x) -> one of
     { do: 'add', item }                      a task (never saved twice)
     { do: 'time', minutes, more }            "I have 45 minutes"
     { do: 'mode', mode } | { do: 'lean', area }
     { do: 'pick', key }                      put an existing suggestion first
     { do: 'more', phone, minutes }           "something I can do from my phone"
     { do: 'answer', about }                  now | follow | neglect | week
     { do: 'record', text, choices: [{ label, effects }] }
   A record never changes a lead or a number by itself: each choice says what it
   will change, and nothing happens until Jack presses one.
   ========================================================================== */
import { plusDays, dow, monday, isDay, near, flat, mentions, classify, liveLead } from './today-engine.js';

const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MO = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, couple: 2 };
const n = s => NUM[s] || +s || 0;
const up = s => s.charAt(0).toUpperCase() + s.slice(1);

/* The day a sentence names, and the sentence without it. */
export function when(text, today) {
  const cut = (re, f) => { const m = re.exec(text); if (!m) return null; const d = f(m); return d && isDay(d) ? { day: d, rest: (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() } : null; };
  const pre = '(?:\\b(?:on|by|for|before|until|from)\\s+)?', wd = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|weds?|thurs?|fri|sat)';
  const idx = s => WD.findIndex(d => d.startsWith(s.slice(0, 3).toLowerCase()));
  return cut(new RegExp(pre + '\\bday after tomorrow\\b', 'i'), () => plusDays(today, 2))
    || cut(new RegExp(pre + '\\b(?:tomorrow|tmrw)(?:\\s+(?:morning|afternoon|evening|night))?\\b(?!\\s*[’\']s)', 'i'), () => plusDays(today, 1))
    || cut(new RegExp(pre + '\\b(?:today|tonight|this (?:morning|afternoon|evening))\\b(?!\\s*[’\']s)', 'i'), () => today)
    || cut(new RegExp(pre + '\\bnext\\s+' + wd + '\\b', 'i'), m => plusDays(monday(today), 7 + (idx(m[1]) + 6) % 7))
    || cut(new RegExp(pre + '\\b(?:this\\s+)?' + wd + '\\b(?!\\s*[’\']s)', 'i'), m => { const k = (idx(m[1]) - dow(today) + 7) % 7 || 7; return plusDays(today, k); })
    || cut(new RegExp(pre + '\\bnext week\\b', 'i'), () => plusDays(monday(today), 7))
    || cut(new RegExp(pre + '\\b(?:at |this )?(?:the )?weekend\\b', 'i'), () => plusDays(today, (6 - dow(today) + 7) % 7))
    || cut(/\bin\s+(a|an|one|two|three|four|five|six|seven|eight|ten|a couple of|couple|\d{1,2})\s+(day|week|month)s?\b/i, m => plusDays(today, (/couple/i.test(m[1]) ? 2 : n(m[1].toLowerCase())) * { day: 1, week: 7, month: 30 }[m[2].toLowerCase()]))
    || cut(new RegExp(pre + '\\b(?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b', 'i'), m => { const mo = MO.indexOf(m[2].toLowerCase()) + 1; let d = `${today.slice(0, 4)}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`; return isDay(d) && d < today ? (+today.slice(0, 4) + 1) + d.slice(4) : d; });
}
export function howLong(text) {
  let m = /\b(?:for|have|got|takes?|about|only|just|next)?\s*\b(\d{1,3}|an?|one|two|three|four|five|six|half an)\s*(?:and a half\s*)?(hours?|hrs?|h)\b(?:\s*and a half\b|\s*(?:and\s*)?(\d{1,2})\s*(?:minutes?|mins?|m)\b)?/i.exec(text);
  if (m) { const half = /and a half/i.test(m[0]) ? 30 : 0; return { mins: /half an/i.test(m[1]) ? 30 : n(m[1].toLowerCase()) * 60 + half + (+m[3] || 0), raw: m[0] }; }
  m = /\b(?:for|have|got|takes?|about|only|just|next)?\s*\b(\d{1,3})\s*-?\s*(?:minutes?|mins?|m)\b/i.exec(text);
  return m ? { mins: +m[1], raw: m[0] } : null;
}

/* Who it's about: a lead, a job or a meeting that's really in the portal. The longest name wins. */
export function who(text, x) {
  const all = [...(x.leads || []).map(l => ({ type: 'lead', id: l.id, name: l.name, l })), ...(x.jobs || []).filter(j => j.active !== false && !/^(aera|c4rem)$/i.test(j.client)).map(j => ({ type: 'job', id: j.id, name: j.client }))];
  return all.filter(r => r.name && mentions(text, r.name)).sort((a, b) => b.name.length - a.name.length || (a.type === 'lead' ? -1 : 1))[0] || null;
}

const lead = (id, patch) => ({ t: 'lead', id, patch }), count = key => ({ t: 'count', key }), note = (area, text, out) => ({ t: 'log', area, text, ...(out ? { out } : {}) });
const tidy = s => up(s.replace(/^[\s,.:;-]+|[\s,;:-]+$/g, '').replace(/\s+/g, ' ').replace(/[.]+$/, ''));

export function ask(raw, x) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 300), t = flat(text).replace(/[’‘]/g, "'"), today = x.today, has = re => re.test(t);
  if (!text) return { do: 'none' };
  const long = howLong(text), w = when(text, today), about = who(text, x), said = has(/^(i('ve| have)?|we('ve| have)?|just|had|met|spoke|sent|filmed|posted|finished)\b/) && !has(/^i (need|want|have to|should|must|will|would|can|could|have \d|have (a|an|half|one|two|three))\b/) && !has(/^i('ve| have) (got |only got |only )?(\d|an? |half|one|two|three)/);

  /* ---- questions ---- */
  if (has(/^(what|which|who|how|where|when|am i|give me|show me|find me|find something|anything)\b|\?$/) || has(/\b(what else|finished everything|done everything|all done)\b/)) {
    const phone = has(/\bphone\b|\bon the (go|train|bus)\b|\bwithout my laptop\b/);
    if (has(/who (needs|do i need|should i|have i|to)|follow(ing)? ?up/) && has(/\?|^who|^which|^what/)) return { do: 'answer', about: 'follow' };
    if (has(/neglect|missing|forgetting|ignoring|overlook/)) return { do: 'answer', about: 'neglect' };
    if (has(/(achieve|get done|got done|did i do|have i done|accomplish)/)) return { do: 'answer', about: has(/today/) ? 'today' : 'week' };
    if (has(/what else|finished everything|done everything|all done|anything else/) || phone || has(/^(give|show|find) /)) return { do: 'more', phone, minutes: long ? long.mins : 0 };
    if (has(/(should i|valuable|important|priority|priorities|next|right now|first|do for aera)/)) return long ? { do: 'time', minutes: long.mins } : { do: 'answer', about: 'now' };
  }
  if (has(/\bfrom my phone\b|\bon my phone\b/)) return { do: 'more', phone: true, minutes: long ? long.mins : 0 };

  /* ---- time and the kind of day ---- */
  if (long && has(/^(i('ve| have)?( only)?( got| have)?|only|just|got|there's|we have)\b/) && !/\b(call|meeting|shoot)\b/.test(t) && !said) return { do: 'time', minutes: long.mins };
  if (long && t.replace(flat(long.raw).trim(), '').trim().length < 4) return { do: 'time', minutes: long.mins };
  if (has(/\b(day off|taking today off|not working today|off today|having a break today)\b/) && (!w || w.day === today)) return { do: 'mode', mode: 'off' };
  if (has(/^(i'?m |i am )?(travelling|traveling|flying|on a (train|plane))\b/) && (!w || w.day === today)) return { do: 'mode', mode: 'travel' };
  if (has(/^(i'?m |i am )?(at|in|working at) (uni|university|longwave)\b/) && (!w || w.day === today)) return { do: 'mode', mode: /longwave/.test(t) ? 'longwave' : 'uni' };
  if (has(/\b(focus on|concentrate on|spend today on)\b/)) {
    const area = has(/client|lead|acquisition|outreach|sales|work in\b|new business/) ? 'acquisition' : has(/partner|network|people|agenc/) ? 'partnerships' : has(/instagram|marketing|post|social|content|brand/) ? 'marketing' : has(/edit|portfolio|film|creative/) ? 'portfolio' : has(/admin|paperwork|invoice|legal/) ? 'admin' : '';
    if (area) return { do: 'lean', area };
  }
  if (has(/\b(prepare|prep|get ready|ready)\b.*\b(meeting|call)\b/)) {
    const day = w ? w.day : /tomorrow/.test(t) ? plusDays(today, 1) : '', m = (x.meetings || []).filter(y => isDay(y.date) && (day ? y.date === day : y.date >= today)).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''))[0];
    if (m) return { do: 'pick', meeting: m.id, title: `Prepare for ${m.title}`, day: m.date };
  }

  /* ---- things that happened ---- */
  const nm = about ? about.name : '', L = about && about.type === 'lead' ? about.l : null, sentPatch = via => ({ status: 'Sent', via, sentAt: today }), just = { label: 'Just keep a note of it' };
  const rec = (area, choices) => ({ do: 'record', text: tidy(text), area, choices: [...choices, { ...just, effects: [note(area, tidy(text))] }].slice(0, 4) });
  if (has(/\b(not|wasn'?t|isn'?t|weren'?t|aren'?t|no longer)\b.{0,14}\binterested\b|\b(said no|turned (us|me|it) down|passed on it)\b/)) {
    const pool = L ? [L] : (x.leads || []).filter(l => ['Sent', 'Replied'].includes(l.status)).sort((a, b) => String(b.repliedAt || b.sentAt).localeCompare(String(a.repliedAt || a.sentAt))).slice(0, 3);
    return rec('acquisition', pool.map(l => ({ label: L ? `Close ${l.name} in Leads` : `It was ${l.name}: close it`, effects: [lead(l.id, { status: 'Dismissed', ...(l.repliedAt ? {} : { repliedAt: today }) }), note('acquisition', `${l.name} wasn’t interested`)] })));
  }
  if (has(/\b(replied|wrote back|got back to (me|us)|messaged back|emailed back)\b/) && !has(/^i\b/) && L && liveLead(L)) return rec('acquisition', [{ label: `Mark ${nm} as replied`, effects: [lead(L.id, { status: 'Replied', repliedAt: today }), note('acquisition', `${nm} replied`)] }]);
  if (has(/\bwants?( to)? (speak|talk|meet|chat|call|catch up)\b|\bspeak again\b/) && !has(/^(i|we) want\b/)) {
    const day = w ? w.day : plusDays(today, 2), who = nm || tidy(text.split(/\bwants?\b/i)[0]) || 'them', item = { title: `Arrange the next call with ${who}`, day: today, due: day, mins: 10, area: 'acquisition', kind: 'close', phone: true, ref: about && { type: about.type, id: about.id, name: about.name } };
    return rec('acquisition', [{ label: `Add “${item.title}”, by ${near(day, today)}`, effects: [note('acquisition', tidy(text)), { t: 'add', item }] }, ...(L && liveLead(L) ? [{ label: `Mark ${nm} as replied, and add it`, effects: [lead(L.id, { status: 'Replied', repliedAt: L.repliedAt || today }), note('acquisition', tidy(text)), { t: 'add', item }] }] : [])]);
  }
  if (said) {
    if (has(/\b(spoke|talked|met|chatted|bumped into|introduced myself)\b/)) {
      const place = tidy((/\b(?:owner|manager|founder|head chef|director) of ([^,.]+)/i.exec(text) || [])[1] || '').replace(/\s+(today|yesterday|tonight)$/i, ''), who = nm || (place && !/^(an?|the) /i.test(place) ? place : ''), more = { t: 'add', item: { title: `Follow up with ${who || 'the person you met'}`, day: plusDays(today, 2), mins: 10, area: 'acquisition', kind: 'follow', phone: true, ref: about && { type: about.type, id: about.id, name: about.name } } };
      if (L && ['New', 'Pursuing'].includes(L.status)) return rec('acquisition', [{ label: `Mark ${nm} as met in person, and remind me in two days`, effects: [lead(L.id, sentPatch('In person')), note('acquisition', tidy(text), 'met'), more] }]);
      return rec('acquisition', [{ label: 'Count it as an in-person conversation, and remind me in two days', effects: [count('inperson'), note('acquisition', tidy(text), 'met'), more] }, { label: 'Count it, no reminder', effects: [count('inperson'), note('acquisition', tidy(text), 'met')] }]);
    }
    if (has(/\b(sent|emailed|messaged|dm'?d|wrote to|contacted)\b/) && L) {
      const via = has(/dm|instagram/) ? 'Instagram' : has(/\brang|phoned|called\b/) ? 'Phone' : 'Email', fresh = ['New', 'Pursuing'].includes(L.status);
      return rec('acquisition', [fresh ? { label: `Mark ${nm} as contacted today`, effects: [lead(L.id, sentPatch(via)), note('acquisition', `Introduced Aera to ${nm}`, 'sent')] } : { label: `Mark the follow-up to ${nm} as sent`, effects: [lead(L.id, L.followedAt ? { finalAt: today } : { followedAt: today }), note('acquisition', `Followed up with ${nm}`, 'sent')] }]);
    }
    if (has(/\b(call|meeting) (with|today)|had a (call|meeting|chat)\b/)) return rec(about && about.type === 'job' ? 'client' : 'acquisition', [{ label: 'Count it as a discovery meeting this month', effects: [count('meetings'), note('acquisition', tidy(text), 'booked')] }]);
    if (has(/\b(sent|finished) .*proposal\b/)) return rec('acquisition', [{ label: 'Count it as a proposal sent this month', effects: [count('proposals'), note('acquisition', tidy(text), 'proposal')] }]);
    if (has(/\b(posted|published|put up)\b/) && has(/\b(post|reel|instagram|linkedin|tiktok|video|story|carousel|content)\b/)) return rec('marketing', [{ label: 'Count it as a post this month', effects: [count('posts'), note('marketing', tidy(text), 'post')] }]);
    if (has(/\b(filmed|shot|recorded|photographed|made)\b/) && has(/\b(content|reel|instagram|linkedin|tiktok|video|post)\b/)) return rec('marketing', [{ label: 'Note it, and remind me to edit and post it', effects: [note('marketing', tidy(text), 'made'), { t: 'add', item: { title: 'Edit and post what you filmed', day: plusDays(today, 1), mins: 45, area: 'marketing', kind: 'market' } }] }, { label: 'It’s already posted, so count it', effects: [count('posts'), note('marketing', tidy(text), 'post')] }]);
    return rec(classify(text) || 'operations', []);
  }

  /* ---- otherwise it's something to do ---- */
  let title = (w ? w.rest : text).replace(/^(please\s+)?(can you\s+|could you\s+)?(remind me|i need|i have|i want|i should|i must|need|remember|don'?t forget|add|add a task|todo|to do)( to)?\b[:\s]*/i, '').replace(/^to\s+/i, '');
  if (long) title = title.replace(long.raw, ' ');
  const urgent = /\b(urgent|asap|high priority)\b|!!/i.test(title); title = tidy(title.replace(/\b(urgent|asap|high priority)\b:?|!!+/ig, ' '));
  if (!title) return { do: 'none' };
  const by = /\bby\s+/i.test(text) && w, area = classify(title) || (about ? about.type === 'job' ? 'client' : 'acquisition' : 'other'), fu = /\bfollow(ing)? ?up|chase\b/i.test(title);
  return { do: 'add', item: { title: title.slice(0, 160), day: w && !by ? w.day : today, due: w ? w.day : '', mins: long ? Math.min(480, Math.max(5, long.mins)) : fu || /\b(email|message|text|call|ring|reply|book|check)\b/i.test(title) ? 10 : 30, area, ...(fu ? { kind: 'follow' } : {}), phone: /\b(email|message|text|call|ring|reply|dm|book)\b/i.test(title) || fu, prio: urgent ? 'high' : '', ref: about && { type: about.type, id: about.id, name: about.name } }, day: w ? w.day : today };
}

