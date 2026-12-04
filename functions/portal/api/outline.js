/* ==========================================================================
   AERA — PERSONALISED OUTLINE PAGES FOR LEADS (behind the portal password)
   POST { lead } -> builds (or refreshes) a short client-facing page for that
   lead at /o/#<key>: what we'd make for them, how it works, a call to book.
   Built only from public facts (name, type, area). Never the internal
   assessment, signals or score: those are our notes, not theirs.
   GET ?lead=<id> -> { key, views, lastView } for the Assistant card.
   ========================================================================== */
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' } });
async function get(kv, k, fb = null) { const r = await kv.get(k); if (!r) return fb; try { return JSON.parse(r); } catch { return fb; } }
const newKey = () => [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join('');

// What we'd make, by kind of business. Plain, concrete, no prices.
const KINDS = [
  [/barber|hair|salon|beauty|nail|lash|brow|tattoo|spa/, 'business', {
    hook: 'The work your team puts out deserves to be seen properly, and most of that happens on a phone screen before anyone walks through the door.',
    items: [['A month of posts', 'Around 30 edited photos of the cuts, the team and the space, ready to post.'], ['Three or four reels', 'Short vertical videos: a transformation, the craft up close, the feel of the place.'], ['Website and Google photos', 'Clean images for your site and Google listing, where most new customers look first.']] }],
  [/restaurant|caf|coffee|bar|pub|bakery|kitchen|food|deli|cocktail/, 'business', {
    hook: 'A room like yours is hard to get across on a phone, and the first few photos people see decide whether they book.',
    items: [['Dishes and drinks', 'Your best plates and drinks shot properly, for the menu, socials and delivery apps.'], ['The room and the people', 'The space, the team and the atmosphere on a real service.'], ['Three or four reels', 'Short vertical videos that show what it feels like to be there.']] }],
  [/wedding|venue|barn|hall|hotel/, 'event', {
    hook: 'Couples and guests choose on what they see first, so the photos and film on your pages are doing a lot of the work.',
    items: [['The spaces, styled', 'Every room and outdoor space at its best, in daylight and evening light.'], ['A short venue film', 'A minute that walks people through the day as they would live it.'], ['A bank of photos', 'Images for your website, brochure and listings.']] }],
  [/band|music|artist|gig|dj|singer/, 'band', {
    hook: 'People decide whether to come and see you from a few seconds of video, so it has to feel like the real thing.',
    items: [['A live session or gig film', 'Properly lit and recorded, cut to the music.'], ['Reels and clips', 'Short vertical videos for Instagram and TikTok.'], ['Press photos', 'Stills for promoters, posters and streaming profiles.']] }],
  [/event|ball|festival|gala|market|club|night|society/, 'event', {
    hook: 'With that many people involved, everyone wants something good to share the next day.',
    items: [['Event photography', 'The moments, the people and the details, delivered fast.'], ['A highlight film', 'A short film that captures the night, plus vertical cuts for socials.'], ['Next-day selects', 'A handful of edited photos the morning after, while people are still talking about it.']] }],
  [/gym|fitness|pilates|yoga|studio|dance|climb/, 'business', {
    hook: 'Classes like yours sell on how they feel, and that is very hard to show with stock photos.',
    items: [['Classes in action', 'Real sessions, real energy, shot so people can picture themselves there.'], ['Three or four reels', 'Short vertical videos for socials and ads.'], ['Coach and space photos', 'Portraits of the team and images of the space for your website.']] }],
  [/shop|boutique|brand|store|fashion|jewel|product|maker/, 'business', {
    hook: 'Good products deserve photos that match them, and it shows when they do.',
    items: [['Product photos', 'Clean shots for your shop and styled ones for socials.'], ['Lifestyle content', 'Your products in use, with people and places that fit the brand.'], ['Three or four reels', 'Short vertical videos that sell the product in seconds.']] }]
];
const DEFAULT = ['business', { hook: 'Good work deserves photos and film that match it, and it shows when it does.',
  items: [['Photo and film in one visit', 'We shoot both at once, so one session covers it.'], ['A month of content', 'Edited photos and short videos ready to post.'], ['Images for your website', 'Clean, consistent photos for your site and listings.']] }];

export function build(l) {
  const t = `${l.type || ''} ${l.name || ''}`.toLowerCase();
  const [enq, k] = (KINDS.find(([re]) => re.test(t)) || [null, ...DEFAULT]).slice(1);
  return { name: l.name, type: l.type || '', area: l.area || 'Leeds', hook: k.hook, items: k.items, enquire: enq, made: new Date().toISOString() };
}

export async function onRequest({ request, env }) {
  const kv = env.PORTAL_KV;
  if (!kv) return json({ error: 'no-kv' }, 501);
  const u = new URL(request.url);
  const leads = await get(kv, 'leads', []);
  if (request.method === 'GET') {
    const l = leads.find(x => x.id === u.searchParams.get('lead'));
    if (!l || !l.outlineKey) return json({ key: '' });
    const o = await get(kv, 'outline:' + l.outlineKey, {});
    return json({ key: l.outlineKey, views: o.views || 0, lastView: o.lastView || '' });
  }
  if (request.method !== 'POST') return json({ error: 'Not supported' }, 405);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const l = leads.find(x => x.id === b.lead);
  if (!l) return json({ error: 'No such lead' }, 404);
  const key = l.outlineKey || newKey();
  const old = await get(kv, 'outline:' + key, {});
  await kv.put('outline:' + key, JSON.stringify({ ...build(l), views: old.views || 0, lastView: old.lastView || '' }));
  if (!l.outlineKey) {
    await kv.put('pub:' + key, JSON.stringify({ kind: 'outline', leadId: l.id }));
    l.outlineKey = key;
  }
  l.outlineSent = new Date().toISOString().slice(0, 10);
  await kv.put('leads', JSON.stringify(leads));
  return json({ key });
}
