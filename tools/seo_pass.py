"""SEO pass over every page. Safe to rerun, and should be rerun after
tools/gen_team.py or tools/gen_services.py (they write plain .html links and
empty alts; this tidies both).

What it does to each page:
  * rewrites the <head> meta block: title, description, canonical, robots,
    Open Graph, Twitter card and icons, from the PAGES table below
  * rebuilds the JSON-LD (studio, website, service, person, project,
    breadcrumbs, and an FAQPage read from the FAQ actually on the page)
  * internal links -> clean URLs (Cloudflare Pages 308s /x.html to /x, so a
    .html link or canonical costs a redirect every time)
  * Squarespace images get ?format=1500w instead of the full-size original
  * fills empty alt text on real work photos

    python3 tools/seo_pass.py
"""
import html, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = 'https://aerastudios.org'
OG = SITE + '/assets/img/og/'

PAGES_ORDER = ['index', 'social-media', 'brand-commercial', 'events', 'work', 'team',
               'jack-careem', 'toosh-alzaeem', 'vance-serania',
               'rolls-royce', 'kia-motors', 'headspace', 'warwick-application', 'never-felt-so-alone', 'i-feel-good', 'green-planet-dubai',
               'photography', 'eid-al-etihad', 'on-stage', 'live-music', 'on-set', 'socotra', 'summer-wedding', 'privacy', '404']
SLUGS = set(PAGES_ORDER)

def url(slug):
    return SITE + '/' if slug == 'index' else f'{SITE}/{slug}'

SQ = 'https://images.squarespace-cdn.com/content/v1/67a046e3af281e412f15579a/'

PAGES = {
    'index': dict(
        title='Aera | Creative Agency, Photographer & Videographer in Leeds',
        desc='Business meets cinema. An independent creative agency in Leeds, Bournemouth and Dubai for commercial photography, film and video, events and social media.',
        og='og-home.jpg', kind='home'),
    'social-media': dict(
        title='Social Media Agency in Leeds | Content & Management | Aera',
        desc='Social media agency in Leeds. Planning, content creation, reels, captions and posting for brands in Yorkshire, Bournemouth and Dubai, by a film-trained team.',
        og='og-social.jpg', kind='service', service='Social media content and management', crumb='Social Media'),
    'brand-commercial': dict(
        title='Commercial Photography & Video Production in Leeds | Aera',
        desc='Commercial photography, campaign films and promo video in Leeds, Yorkshire, Bournemouth and Dubai. Products, food, interiors, headshots and full campaigns.',
        og='og-brand.jpg', kind='service', service='Commercial photography and video production', crumb='Brand & Commercial'),
    'events': dict(
        title='Event Photographer & Videographer in Leeds | Aera',
        desc='Event photography and video in Leeds, Yorkshire, Bournemouth and Dubai: launches, gigs, festivals and conferences, with photos and a recap film the same week.',
        og='og-events.jpg', kind='service', service='Event photography and videography', crumb='Events'),
    'work': dict(
        title='Portfolio | Film Production & Photography | Aera',
        desc='Selected work from Aera: brand films for Rolls-Royce and KIA, music videos, event and theatre photography, wildlife and street photography.',
        og='og-work.jpg', kind='work'),
    'team': dict(
        title='Meet the Team | Aera, Leeds, Bournemouth & Dubai',
        desc='Meet Jack Careem, Toosh Alzaeem and Vance Serania, the photographers and filmmakers behind Aera, working from Leeds, Bournemouth and Dubai.',
        og='og-team.jpg', kind='team'),
    'jack-careem': dict(
        title='Jack Careem, Photographer & Filmmaker in Leeds | Aera',
        desc='Jack Careem is the founder of Aera: a photographer and filmmaker in Leeds shooting music videos, events, motorsport, portraits and brand content.',
        og='og-jack.jpg', kind='person', person='jack'),
    'toosh-alzaeem': dict(
        title='Toosh Alzaeem, Photographer in Bournemouth | Aera',
        desc='Toosh Alzaeem is Head of Photography and Bournemouth Lead at Aera, shooting live theatre, gigs, film sets, weddings and travel.',
        og='og-toosh.jpg', kind='person', person='toosh'),
    'vance-serania': dict(
        title='Vance Serania, Filmmaker & Photographer in Dubai | Aera',
        desc='Vance Serania leads Aera in the Middle East: film and photography from Dubai, with credits including Rolls-Royce, KIA Motors and F1rst Motors.',
        og='og-vance.jpg', kind='person', person='vance'),
    'rolls-royce': dict(
        title='Rolls-Royce Brand Film, Dubai | Aera',
        desc='A Rolls-Royce Spectre brand film shot by Vance Serania on a desert road outside Dubai, with an empty stretch of road and forty minutes of usable light.',
        kind='project', creator='vance', genre='Brand film'),
    'kia-motors': dict(
        title='KIA Motors Campaign, Behind the Scenes | Aera',
        desc='Behind the scenes of a KIA Motors campaign, with Vance Serania as camera assistant on a set of fifty-odd crew, an ARRI Alexa on the ground and a drone above.',
        kind='project', creator='vance', genre='Commercial'),
    'headspace': dict(
        title='Headspace | Award-Winning Short Film by Jack Careem | Aera',
        desc='Headspace: a psychological thriller by Jack Careem about one man and his alter ego. UAE Student Film Award winner; screening at HollyShorts MENA 2027.',
        og='og-headspace.jpg', kind='project', creator='jack', genre='Psychological thriller', type='Movie',
        award=['UAE Student Film Award, The Black Sheep Film Festival 2026', 'Best Editing, Dune Creative Festival 2025']),
    'warwick-application': dict(
        title='Warwick Application | Video by Jack Careem | Aera',
        desc='A five-minute video application by Jack Careem: told to camera, with his first music video, a Head Boy campaign film and a short for World Ocean Day.',
        og='og-warwick.jpg', kind='project', creator='jack', genre='Video application', type='VideoObject',
        video=dict(thumbnailUrl=SITE + '/assets/img/work/warwick/asleep-hero.jpg', uploadDate='2025-03-05', duration='PT5M3S',
                   contentUrl=SITE + '/assets/video/warwick-application/index.m3u8')),
    'never-felt-so-alone': dict(
        title='Never Felt So Alone | Music Video by Jack Careem | Aera',
        desc='A music video set to Labrinth and Billie Eilish’s Never Felt So Alone, directed by Jack Careem: a man sorting memory from the fact she isn’t coming back.',
        kind='project', creator='jack', genre='Music video', type='VideoObject',
        video=dict(thumbnailUrl=SITE + '/assets/img/work/never-felt-so-alone/poster.webp', uploadDate='2026-11-24', duration='PT3M17S',
                   contentUrl=SITE + '/assets/video/never-felt-so-alone/index.m3u8')),
    'i-feel-good': dict(
        title='I Feel Good | Short Film for World Ocean Day | Aera',
        desc='A short film for World Ocean Day: a man dances round his flat getting ready for a date and wrecks the planet a little on the way out. Directed by Jack Careem.',
        kind='project', creator='jack', genre='Short film', type='VideoObject',
        video=dict(thumbnailUrl=SITE + '/assets/img/work/i-feel-good/poster.webp', uploadDate='2026-11-24', duration='PT3M40S',
                   contentUrl=SITE + '/assets/video/i-feel-good/index.m3u8')),
    'green-planet-dubai': dict(
        title='Green Planet Dubai | Wildlife Photography | Aera',
        desc='Wildlife photography inside the Green Planet biodome in Dubai by Jack Careem: birds and animals that mostly did not want to be photographed.',
        kind='project', creator='jack', genre='Wildlife photography'),
    'photography': dict(
        title='Portrait, Street & Travel Photographer in Leeds | Aera',
        desc='Portrait, street and travel photography by Jack Careem from Leeds, London, Prague and Dubai. Headshots, personal branding and creative portraits to a brief.',
        kind='project', creator='jack', genre='Photography'),
    'eid-al-etihad': dict(
        title='Eid Al Etihad Day Campaign | Aera',
        desc='A UAE National Day (Eid Al Etihad) campaign for a school in Dubai, shot and designed by Jack Careem in three days.',
        kind='project', creator='jack', genre='Campaign', type='VideoObject',
        video=dict(thumbnailUrl=SITE + '/assets/img/work/eid-al-etihad/poster.webp', uploadDate='2026-11-24', duration='PT3M7S',
                   contentUrl=SITE + '/assets/video/eid-al-etihad/index.m3u8')),
    'on-stage': dict(
        title='On Stage | Theatre Photography | Aera',
        desc='Live theatre photography by Toosh Alzaeem and Jack Careem, shot from the stalls and the wings during the real show.',
        kind='project', creator='toosh', genre='Theatre photography'),
    'live-music': dict(
        title='Live Music & Gig Photography by Toosh Alzaeem | Aera',
        desc='Live music and gig photography by Toosh Alzaeem: bands and singers shot from right up by the stage, under whatever the venue lights are doing.',
        og='og-live-music.jpg', kind='project', creator='toosh', genre='Live music photography'),
    'on-set': dict(
        title='On Set | Behind the Scenes Film Photography | Aera',
        desc='Lighting and behind-the-scenes photography by Toosh Alzaeem on independent film sets.',
        kind='project', creator='toosh', genre='Behind the scenes photography'),
    'socotra': dict(
        title='Socotra | Travel Film by Toosh Alzaeem | Aera',
        desc='A short travel film from Socotra, Yemen by Toosh Alzaeem: dragon blood trees, white dunes, green wadi pools and dolphins, mostly from the air.',
        kind='project', creator='toosh', genre='Travel film', type='VideoObject',
        video=dict(thumbnailUrl=SITE + '/assets/img/work/socotra/lagoon.webp', uploadDate='2026-12-23', duration='PT33S',
                   contentUrl=SITE + '/assets/video/socotra-original/index.m3u8')),
    'summer-wedding': dict(
        title='A Summer Wedding | Wedding Film by Toosh Alzaeem | Aera',
        desc='A one-minute wedding highlight film by Toosh Alzaeem: the vows, the speeches, the cake and the dance floor.',
        kind='project', creator='toosh', genre='Wedding film', type='VideoObject',
        video=dict(thumbnailUrl=SITE + '/assets/img/work/summer-wedding/recessional.webp', uploadDate='2026-12-23', duration='PT1M18S',
                   contentUrl=SITE + '/assets/video/summer-wedding-original/index.m3u8')),
    'privacy': dict(title='Privacy | Aera Media Studio, Leeds',
        desc='What Aera keeps when you get in touch, why, who else sees it, how long it is kept, and how to have it deleted. No tracking cookies.',
        og='og-home.jpg', kind='privacy'),
    '404': dict(title='Page not found | Aera', desc='That page has moved or no longer exists. Browse Aera’s film and photography instead.',
                og='og-work.jpg', kind='404'),
}

PEOPLE = {
    'jack': dict(name='Jack Careem', job='Founder, photographer & filmmaker', slug='jack-careem', img='assets/img/team/cast-jack.webp',
                 place='Leeds', same=['https://instagram.com/_c4rem', 'https://c4rem.co.uk']),
    'toosh': dict(name='Toosh Alzaeem', job='Head of Photography and Bournemouth Lead', slug='toosh-alzaeem', img='assets/img/team/cast-toosh.webp',
                  place='Bournemouth', same=['http://madebyzooshportfolio.com']),
    'vance': dict(name='Vance Serania', job='Middle East lead, filmmaker & photographer', slug='vance-serania', img='assets/img/team/cast-vance.webp',
                  place='Dubai', same=['https://vanceserania.myportfolio.com']),
}

def person_ref(k):
    return {'@id': url(PEOPLE[k]['slug']) + '#person'}

def person_node(k):
    p = PEOPLE[k]
    return {'@type': 'Person', '@id': url(p['slug']) + '#person', 'name': p['name'], 'jobTitle': p['job'],
            'url': url(p['slug']), 'image': f"{SITE}/{p['img']}", 'worksFor': {'@id': SITE + '/#studio'},
            'homeLocation': {'@type': 'Place', 'name': p['place']}, 'sameAs': p['same']}

STUDIO = {
    '@type': 'ProfessionalService', '@id': SITE + '/#studio', 'name': 'Aera', 'alternateName': 'Aera Studios',
    'description': 'Independent, production-led creative agency in Leeds, Bournemouth and Dubai, bringing film-set craft to commercial photography, video production, event coverage and social media.',
    'url': SITE + '/', 'email': 'bookings@aerastudios.org', 'logo': SITE + '/assets/img/icons/icon-512.png', 'image': OG + 'og-home.jpg',
    'foundingDate': '2026',
    'address': {'@type': 'PostalAddress', 'addressLocality': 'Leeds', 'addressRegion': 'West Yorkshire', 'addressCountry': 'GB'},
    'areaServed': [{'@type': 'City', 'name': 'Leeds'}, {'@type': 'City', 'name': 'Bradford'}, {'@type': 'City', 'name': 'Wakefield'},
                   {'@type': 'City', 'name': 'York'}, {'@type': 'Place', 'name': 'Harrogate'}, {'@type': 'Place', 'name': 'Huddersfield'},
                   {'@type': 'AdministrativeArea', 'name': 'West Yorkshire'}, {'@type': 'AdministrativeArea', 'name': 'Yorkshire'},
                   {'@type': 'City', 'name': 'Bournemouth'}, {'@type': 'Country', 'name': 'United Kingdom'}, {'@type': 'City', 'name': 'Dubai'}],
    'slogan': 'Looks effortless. Isn’t.',
    'founder': person_ref('jack'), 'employee': [person_ref('jack'), person_ref('toosh'), person_ref('vance')],
    'sameAs': ['https://instagram.com/aeramediastudios'],
    'knowsAbout': ['Creative direction', 'Film production', 'Video production', 'Content creation', 'Event photography', 'Videography', 'Social media management', 'Social media content creation', 'Commercial photography',
                   'Product photography', 'Food and restaurant photography', 'Business headshots', 'Personal branding photography',
                   'Promotional video', 'Brand films', 'Music videos'],
    'hasOfferCatalog': {'@type': 'OfferCatalog', 'name': 'Services', 'itemListElement': [
        {'@type': 'Offer', 'itemOffered': {'@type': 'Service', 'name': 'Social media content and management', 'url': url('social-media')}},
        {'@type': 'Offer', 'itemOffered': {'@type': 'Service', 'name': 'Commercial photography and video production', 'url': url('brand-commercial')}},
        {'@type': 'Offer', 'itemOffered': {'@type': 'Service', 'name': 'Event photography and videography', 'url': url('events')}}]},
}
WEBSITE = {'@type': 'WebSite', '@id': SITE + '/#website', 'url': SITE + '/', 'name': 'Aera', 'inLanguage': 'en-GB', 'publisher': {'@id': SITE + '/#studio'}}

def crumbs(*items):
    return {'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(items)]}

def text(s):
    s = re.sub(r'<[^>]+>', '', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()

def faq_from(body):
    qa = re.findall(r'<button class="faq-q"><span>(.*?)</span>.*?<div class="faq-a">(.*?)</div>', body, re.S)
    if not qa:
        return None
    return {'@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': text(q), 'acceptedAnswer': {'@type': 'Answer', 'text': text(a)}} for q, a in qa]}

def ways_from(body):
    """The ways of working listed on a service page, as a plain catalogue (no prices)."""
    rows = re.findall(r'<li class="sv-way"[^>]*>\s*<h3>(.*?)</h3>\s*<p>(.*?)</p>', body, re.S)
    return {'@type': 'OfferCatalog', 'name': 'Ways of working', 'itemListElement': [
        {'@type': 'Offer', 'itemOffered': {'@type': 'Service', 'name': text(n), 'description': text(d)}} for n, d in rows]}

def first_image(body):
    m = re.search(r'<img[^>]+src="([^"]+)"', body)
    if not m:
        return None
    src = m.group(1)
    return src if src.startswith('http') else f'{SITE}/{src}'

def graph(slug, body, meta):
    k = meta['kind']; page = url(slug); nodes = []
    home = ('Home', SITE + '/')
    if k == 'home':
        nodes += [STUDIO, WEBSITE, {'@type': 'WebPage', '@id': page + '#page', 'url': page, 'name': meta['title'], 'isPartOf': {'@id': SITE + '/#website'}, 'about': {'@id': SITE + '/#studio'}}]
    elif k == 'service':
        nodes += [{'@type': 'Service', '@id': page + '#service', 'name': meta['service'], 'serviceType': meta['service'], 'url': page,
                   'description': meta['desc'], 'provider': {'@id': SITE + '/#studio'}, 'image': OG + meta['og'],
                   'areaServed': STUDIO['areaServed'], 'hasOfferCatalog': ways_from(body)},
                  crumbs(home, (meta['crumb'], page))]
    elif k == 'work':
        nodes += [{'@type': 'CollectionPage', '@id': page + '#page', 'url': page, 'name': 'Selected work', 'isPartOf': {'@id': SITE + '/#website'}},
                  crumbs(home, ('Work', page))]
    elif k == 'team':
        nodes += [{'@type': 'AboutPage', '@id': page + '#page', 'url': page, 'name': 'The team', 'about': {'@id': SITE + '/#studio'},
                   'mainEntity': {'@type': 'ItemList', 'itemListElement': [
                       {'@type': 'ListItem', 'position': i + 1, 'item': person_ref(p)} for i, p in enumerate(['jack', 'toosh', 'vance'])]}},
                  crumbs(home, ('Team', page))]
    elif k == 'person':
        pn = person_node(meta['person'])
        nodes += [{'@type': 'ProfilePage', '@id': page + '#page', 'url': page, 'mainEntity': pn},
                  crumbs(home, ('Team', url('team')), (PEOPLE[meta['person']]['name'], page))]
    elif k == 'project':
        name = re.sub(r'\s*\|.*$', '', meta['title'])
        work = {'@type': meta.get('type', 'CreativeWork'), '@id': page + '#work', 'name': name, 'headline': name, 'url': page, 'description': meta['desc'],
                'genre': meta['genre'], 'image': OG + meta['og'] if meta.get('og') else first_image(body), 'creator': person_ref(meta['creator']),
                'publisher': {'@id': SITE + '/#studio'}}
        if meta.get('award'):
            work['award'] = meta['award']
        if meta.get('video'):  # Google needs these four for a VideoObject to be eligible
            work.update(meta['video'])
        nodes += [work,
                  crumbs(home, ('Work', url('work')), (name, page))]
    elif k == 'privacy':
        nodes += [{'@type': 'WebPage', '@id': page + '#page', 'url': page, 'name': 'Privacy', 'isPartOf': {'@id': SITE + '/#website'},
                   'about': {'@id': SITE + '/#studio'}, 'dateModified': '2026-11-23'},
                  crumbs(home, ('Privacy', page))]
    else:
        return ''
    f = faq_from(body)
    if f and k in ('home', 'service'):
        nodes.append(f)
    return '<script type="application/ld+json">\n' + json.dumps({'@context': 'https://schema.org', '@graph': nodes}, ensure_ascii=False, indent=1) + '\n</script>\n'

# reachable by link, kept out of search: a university application isn't what a
# Leeds business searching for a photographer should land on
NOINDEX = {'404', 'warwick-application'}

def meta_block(slug, meta, body):
    t = meta['title']; d = meta['desc']; page = url(slug)
    og_img = OG + meta['og'] if meta.get('og') else first_image(body) or OG + 'og-home.jpg'
    e = lambda s: html.escape(s, quote=True)
    robots = 'noindex, follow' if slug in NOINDEX else 'index, follow, max-image-preview:large'
    lines = [
        f'<title>{e(t)}</title>',
        f'<meta name="description" content="{e(d)}">',
        f'<meta name="robots" content="{robots}">',
    ]
    if slug != '404':
        lines.append(f'<link rel="canonical" href="{page}">')
    lines += [
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="Aera">',
        '<meta property="og:locale" content="en_GB">',
        f'<meta property="og:title" content="{e(t)}">',
        f'<meta property="og:description" content="{e(d)}">',
        f'<meta property="og:url" content="{page}">',
        f'<meta property="og:image" content="{e(og_img)}">',
        f'<meta property="og:image:alt" content="{e(re.sub(r" \| Aera.*$", "", t))}">',
        '<meta name="twitter:card" content="summary_large_image">',
        f'<meta name="twitter:title" content="{e(t)}">',
        f'<meta name="twitter:description" content="{e(d)}">',
        f'<meta name="twitter:image" content="{e(og_img)}">',
        '<meta name="theme-color" content="#060607">',
        '<link rel="icon" type="image/svg+xml" href="/assets/img/logo/aera-monogram-favicon.svg">',
        '<link rel="icon" href="/favicon.ico" sizes="any">',
        '<link rel="icon" type="image/png" sizes="96x96" href="/assets/img/icons/favicon-96.png">',
        '<link rel="icon" type="image/png" sizes="48x48" href="/assets/img/icons/favicon-48.png">',
        '<link rel="icon" type="image/png" sizes="32x32" href="/assets/img/icons/favicon-32.png">',
        '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
        '<link rel="mask-icon" href="/assets/img/logo/aera-mask-icon.svg" color="#C2A878">',
        '<link rel="manifest" href="/site.webmanifest">',
    ]
    if meta.get('og'):
        i = lines.index(f'<meta property="og:image" content="{e(og_img)}">')
        lines[i + 1:i + 1] = ['<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">']
    return '\n'.join(lines) + '\n'

HEAD_STRIP = [
    r'<title>.*?</title>\s*', r'<meta name="description"[^>]*>\s*', r'<meta name="robots"[^>]*>\s*', r'<link rel="canonical"[^>]*>\s*',
    r'<meta property="og:[^"]*"[^>]*>\s*', r'<meta name="twitter:[^"]*"[^>]*>\s*', r'<meta name="theme-color"[^>]*>\s*',
    r'<link rel="icon"[^>]*>\s*', r'<link rel="apple-touch-icon"[^>]*>\s*', r'<link rel="mask-icon"[^>]*>\s*', r'<link rel="manifest"[^>]*>\s*',
    r'<script type="application/ld\+json">.*?</script>\s*', r'<!-- SEO -->\s*', r'<!-- /SEO -->\s*',
]

ALTS = {
    'IMG_1199': 'A racing cockpit lit red under the start lights',
    '717cb03f': 'A sandstone building against a violet evening sky',
    'Lando+Photo': 'A McLaren Formula One car at speed',
    'Green+Planet+Photos-12': 'A bird half hidden in rainforest leaves at the Green Planet, Dubai',
    '1J6A0134': 'A footballer with a ball outside a stadium',
    'theatre-finale': 'A full cast throwing their arms up in a theatre finale',
    'theatre-yellow-suit': 'An actor in a yellow check suit under orange stage light',
    'set-clapperboard': 'An actor peeking over a clapperboard on a short film set',
    'wedding-altar': 'A couple at the altar during a wedding ceremony',
    'summer-wedding/altar': 'A couple at the altar during a wedding ceremony',
    'theatre-stole': 'An actor in pearls and a white fur stole, leaning in to the audience',
    'dog-sunset': 'A dog licking its nose on a hillside at sunset',
    'socotra-stars': 'A dragon blood tree under a purple sky full of stars',
    'socotra-dragon-tree': 'Dragon blood trees on Socotra island',
    '4e1dea05': 'A Rolls-Royce Spectre on a desert road outside Dubai',
    '16daea74': 'A KIA campaign shoot on the beach',
    'b8be5e7b': 'A Rolls-Royce brand film still at sunset',
    '008b52cc': 'Behind the scenes on the KIA Motors campaign',
    '0b3cbde8': 'A still from the KIA Motors campaign',
}

def fix_alts(body):
    def rep(m):
        tag = m.group(0)
        if 'alt=""' not in tag or 'aria-hidden' in tag:
            return tag
        src = re.search(r'src="([^"]+)"', tag)
        if not src:
            return tag
        for key, alt in ALTS.items():
            if key in src.group(1):
                return tag.replace('alt=""', f'alt="{alt}"')
        return tag
    # skip images inside aria-hidden containers (svc media, marquee duplicates)
    return re.sub(r'<img\b[^>]*>', rep, body)

def clean_links(s):
    pages = '|'.join(re.escape(p) for p in PAGES_ORDER if p != '404')
    s = re.sub(r'(href=["\'])index\.html(#[^"\']*)?(["\'])', lambda m: f'{m.group(1)}/{m.group(2) or ""}{m.group(3)}', s)
    s = re.sub(rf'(href=["\'])(?:\./|/)?({pages})\.html(#[^"\']*)?(["\'])', lambda m: f'{m.group(1)}/{m.group(2)}{m.group(3) or ""}{m.group(4)}', s)
    # links inside inline JSON (work gallery data)
    s = re.sub(rf'("href":\s*")(?:\./|/)?({pages})\.html(")', r'\1/\2\3', s)
    s = re.sub(rf'(data-href=["\'])(?:\./|/)?({pages})\.html(["\'])', r'\1/\2\3', s)
    return s

def sq_format(s):
    return re.sub(r'(https://images\.squarespace-cdn\.com/[^"\'\s?)]+\.(?:jpe?g|png|JPE?G|PNG))(?=["\'\s)])', r'\1?format=1500w', s)

def process(slug):
    p = ROOT / f'{slug}.html'
    s = p.read_text()
    meta = PAGES[slug]
    hi = s.index('</head>')
    head, body = s[:hi], s[hi:]
    body = fix_alts(sq_format(clean_links(body)))
    for pat in HEAD_STRIP:
        head = re.sub(pat, '', head, flags=re.S)
    head = sq_format(head)
    vp = re.search(r'<meta name="viewport"[^>]*>\n?', head)
    block = '<!-- SEO -->\n' + meta_block(slug, meta, body) + graph(slug, body, meta) + '<!-- /SEO -->\n'
    head = head[:vp.end()] + block + head[vp.end():]
    head = head.replace('<html lang="en">', '<html lang="en-GB">')
    p.write_text(head + body)

def sitemap():
    lastmod = '2026-12-28'
    prio = {'privacy': '0.3', 'index': '1.0', 'social-media': '0.9', 'brand-commercial': '0.9', 'events': '0.9', 'work': '0.8', 'team': '0.7'}
    rows = []
    for slug in PAGES_ORDER:
        if slug in NOINDEX:
            continue
        rows.append(f'  <url><loc>{url(slug)}</loc><lastmod>{lastmod}</lastmod><priority>{prio.get(slug, "0.6")}</priority></url>')
    (ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + '\n'.join(rows) + '\n</urlset>\n')

def manifest():
    (ROOT / 'site.webmanifest').write_text(json.dumps({
        'name': 'Aera', 'short_name': 'Aera', 'start_url': '/', 'display': 'browser', 'background_color': '#060607', 'theme_color': '#060607',
        'icons': [{'src': '/assets/img/icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
                  {'src': '/assets/img/icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png'}]}, indent=1) + '\n')

if __name__ == '__main__':
    for slug in PAGES_ORDER:
        process(slug)
        print('seo', slug)
    sitemap(); manifest()
    print('sitemap + manifest written')
