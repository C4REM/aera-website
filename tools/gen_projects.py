"""Generate every project page.

Run from the repo root:  python3 tools/gen_projects.py && python3 tools/seo_pass.py

Each page keeps its own <head> and nav (seo_pass.py owns the SEO block) and gets
a new body: the project's name, its picture clear underneath, the facts, then
its words and pictures. How the pictures are shown is chosen per project with a
('set', way, from, to) block. Keep the movement quiet: Jack found effects that
act out the subject (splitting, spotlights, prints dropping) comical.
  plates     large pictures set off against each other, like a printed spread
  rows       two lines of frames stepping past each other (I Feel Good)
  walk       a wall of pictures you pass sideways (Photography, KIA)
  drift      columns moving at different speeds (Green Planet)
  grow       one picture opens to fill the screen
('side', label, paras, from, to) holds the words still while pictures pass.
The movement is in assets/js/project.js, the look in assets/css/project.css.

All copy is third person: the studio talks about Jack, Vance and Toosh, never
"I" or "me". Image lists for the older pages live in projects_images.json;
sizes of pictures hosted elsewhere are in SIZES.
"""
import html, json, pathlib, re
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMGS = json.loads((ROOT / 'tools/projects_images.json').read_text())
JS_V = '20261223c'
CSS_V = '20261223c'
e = lambda s: html.escape(s, quote=True)
H = 'assets/img/work/headspace/'

def imgs(slug):
    d = IMGS[slug]
    return d['hero'], d['gal']

ORDER = ['headspace', 'warwick-application', 'never-felt-so-alone', 'i-feel-good', 'rolls-royce', 'green-planet-dubai',
         'photography', 'kia-motors', 'eid-al-etihad', 'on-stage', 'live-music', 'on-set', 'socotra', 'summer-wedding']

TOOSH_NOTE = ('Photographed by <a href="/toosh-alzaeem">Toosh Alzaeem</a>. More of her work at '
              '<a href="http://madebyzooshportfolio.com" target="_blank" rel="noopener">madebyzoosh</a>.')

P = {}

P['headspace'] = dict(
    name='Headspace', credit='A film by Jack Careem',
    hero=(H + 'mirror.webp?v=20261203', 'Nolan faces his Alter Ego across a mirrored pillar under a spotlight'), origin='84% 58%',
    logline='Nolan isn’t the only version of himself in the room. A psychological thriller about the things people keep to themselves.',
    billing=[('Written, directed, edited & scored by', 'Jack Careem'), ('Starring', 'Andrija Jovanovic'), ('Year', '2025'),
             ('Next screening', 'HollyShorts MENA, Dubai<br>14–17 January 2027')],
    laurels=[('assets/img/awards/black-sheep-winner.png?v=20261123b', 'Winner, UAE Student Film Award, The Black Sheep Film Festival, 14th edition, 2026'),
             ('assets/img/awards/dune-editing.svg?v=20261203', 'Winner, Best Editing, Dune Creative Festival 2025'),
             ('assets/img/awards/dune-cinematography-nominee.svg?v=20261203', 'Nominee, Best Cinematography, Dune Creative Festival 2025'),
             ('assets/img/awards/dune-mise-en-scene.svg?v=20261203', 'Nominee, Best Mise en Scène, Dune Creative Festival 2025'),
             ('assets/img/awards/hollyshorts-dubai.svg?v=20261123b', 'Official selection, HollyShorts MENA, Dubai, January 2027')],
    frames=[(H + 'library.webp?v=20261203', 'Nolan walks through a library as blurred figures rush past him'),
            (H + 'table.webp?v=20261203', 'Nolan sits across a lamp-lit library table from his Alter Ego'),
            (H + 'phone.webp?v=20261203', 'A phone on a desk lights up with a message from an unknown number'),
            (H + 'red.webp?v=20261203', 'A kaleidoscope of red-lit doorways, Nolan standing in each one'),
            (H + 'eye.webp?v=20261203', 'An extreme close-up of Nolan’s eye with red doorways reflected in it'),
            (H + 'lifts.webp?v=20261203', 'Three glass lifts in an atrium, each with the same man inside'),
            (H + 'run.webp?v=20261203', 'A blurred figure runs through a dim corridor'),
            (H + 'falling.webp', 'Nolan falling backwards through total darkness'),
            (H + 'floor.webp?v=20261203', 'Nolan sits on the floor of a dark stage beside a tipped-over chair'),
            (H + 'kick.webp?v=20261203', 'Nolan kicks out at the mirror in a single shaft of light'),
            (H + 'shattered.webp?v=20261203', 'Nolan’s face seen upside down through shards of broken mirror')],
    blocks=[('text', 'The film', [
                'Nolan has spent years keeping his doubts to himself. In Headspace they take a body of their own: the Alter Ego, the physical form of every insecurity he has ever carried. It follows him through the library, waits in every doorway and pushes harder the further he runs, until Nolan finally snaps.',
                'It’s built like a thriller, but it’s about men’s mental health, and what it takes to stop carrying something alone and open up to the people closest to you.']),
            ('set', 'plates', 0, 5),
            ('side', 'Making it', [
                'Headspace was Jack’s first script, written as his final BTEC project at Sunmarke School in Dubai. Andrija Jovanovic plays both Nolan and his alter ego, and Jack shot it with Vaino Ritari over eleven days across the UAE.',
                'The shoot ran from late nights in the Mohammed Bin Rashid Library to a black void built in the school’s black box, where the mirror smash was captured in a single take, and wrapped in the scorching heat of the Al Madam ghost village.',
                'Then six weeks in the edit. Jack taught himself rotoscoping to build more than 19 VFX shots, with three or four Nolans sharing a frame, and wrote the original score himself. Those sequences won Best Editing at Dune.'], 5, 10),
            ('set', 'plates', 10, 11),
            ('ledger', 'Festival run', [('2026', 'The Black Sheep Film Festival, Dubai', 'UAE Student Film Award · Winner'),
                                        ('2025', 'Dune Creative Festival', 'Best Editing · Winner'),
                                        ('2025', 'Dune Creative Festival', 'Best Cinematography · Nominee'),
                                        ('2025', 'Dune Creative Festival', 'Best Mise en Scène · Nominee'),
                                        ('2027', 'HollyShorts MENA, Dubai', 'Official selection')]),
            ('note', 'The UAE Student Film Award was new at Black Sheep’s fourteenth edition, the first year SAE Dubai opened its festival to students from across the country. HollyShorts MENA is the Dubai edition of the Oscar and BAFTA qualifying HollyShorts festival.')])

h, g = imgs('never-felt-so-alone')
P['never-felt-so-alone'] = dict(
    name='Never Felt So Alone', credit='A music video by Jack Careem', hero=(h[0], 'A frame from Never Felt So Alone'),
    logline='A man sorting memory from the fact that she isn’t coming back. Set to Labrinth and Billie Eilish.',
    billing=[('Directed, shot & edited by', 'Jack Careem'), ('Year', '2023'), ('Format', 'Music video'), ('Camera', 'Canon EOS 5D Mark IV')],
    film=dict(src='assets/video/never-felt-so-alone/index.m3u8', poster='assets/img/work/never-felt-so-alone/poster.webp', title='Never Felt So Alone', runtime='3:17'),
    frames=g,
    blocks=[('film',),
            ('text', 'The film', [
                'The video follows one man through the end of a relationship. He moves through the memories first, then runs into the flat fact that she has gone for good.',
                'Nothing is spelled out. The heartache, the regret and the slow letting go are all carried by the pictures.']),
            ('set', 'plates', 0, None),
            ('text', 'Making it', [
                'It was 2023, and the first time Jack had used a professional camera. Everything was new at once: real settings, real problems on set, and a schedule that didn’t wait for him to catch up.',
                'It still ran like a proper production, with hired actors, paperwork and fixed deadlines. It’s also where he first pushed effects, grading and lighting, and learned how much of a film’s look is decided long after the shoot.'])])

h, g = imgs('i-feel-good')
P['i-feel-good'] = dict(
    name='I Feel Good', credit='A short film by Jack Careem', hero=(h[0], 'A frame from I Feel Good'),
    logline='A man dances round his flat getting ready for a date, and wrecks the planet a little on the way out.',
    billing=[('Directed, shot & edited by', 'Jack Careem'), ('Year', '2024'), ('Format', 'Short film'), ('Made for', 'World Ocean Day')],
    laurels=[('assets/img/awards/dune-creative-concept.svg?v=20261203', 'Nominee, Best Creative Concept, Dune Creative Festival 2025')],
    film=dict(src='assets/video/i-feel-good/index.m3u8', poster='assets/img/work/i-feel-good/poster.webp', title='I Feel Good', runtime='3:40'),
    frames=[f for k, f in enumerate(g) if k != 4],  # 4 is the opening picture again
    blocks=[('film',),
            ('text', 'The idea', [
                'He’s getting ready for a date and he’s thrilled about it, tearing round the flat without a second thought. Behind him he leaves the tap running, the hob on and rubbish everywhere.',
                'It starts as a silly few minutes and turns into a film about the habits nobody thinks twice about.']),
            ('set', 'rows', 0, None),
            ('text', 'Making it', [
                'The environmental point was the reason for making it, but a film that lectures gets switched off. Wrapping it in something funny meant it reached people who would never sit through the serious version.',
                'It was the most ambitious thing Jack had tried at that point. The choreography alone took more planning than everything he’d shot before it.'])])

h, g = imgs('rolls-royce')
P['rolls-royce'] = dict(
    name='Rolls-Royce', credit='A brand film by Vance Serania', hero=(g[0][0], 'A Rolls-Royce Spectre on a desert road at sunset'), origin='50% 62%',
    logline='A Spectre, an empty stretch of road, and about forty minutes of usable light.',
    billing=[('Directed & shot by', 'Vance Serania'), ('Year', '2025'), ('Client', 'Rolls-Royce'), ('Location', 'Desert road outside Dubai')],
    frames=g,
    blocks=[('text', 'The job', [
                'Vance shot this film for Rolls-Royce on a single stretch of road in the desert outside Dubai. The job came the way the good ones usually do: someone who had seen his work put his name forward.']),
            ('text', 'The light', [
                'Everything was built around sunset. A Spectre is a mirror on wheels, so the film depends on what it reflects. Too much sun and the paint blows out; too little and the car sinks into the road. The usable window was about forty minutes.',
                'The road did the rest. One lane, no traffic, and nothing either side competing with the car.'])])

h, g = imgs('green-planet-dubai')
P['green-planet-dubai'] = dict(
    name='Green Planet Dubai', credit='Photographs by Jack Careem', hero=(h[0], 'A bird in the rainforest canopy at the Green Planet, Dubai'),
    logline='A day inside a biodome, photographing birds and animals that mostly didn’t want to be photographed.',
    billing=[('Photographed by', 'Jack Careem'), ('Year', '2024'), ('Location', 'The Green Planet, Dubai'), ('For', 'A photography competition')],
    frames=g,
    blocks=[('text', 'The shoot', [
                'The Green Planet is an indoor rainforest in the middle of Dubai, and a strange place to shoot: humid, dim under the canopy, and full of animals moving at their own pace.',
                'It was for a photography competition, so Jack set his own brief. He went for personality and movement over clean field-guide portraits, which mostly meant standing very still for a long time.']),
            ('set', 'drift', 0, None)])

h, g = imgs('photography')
P['photography'] = dict(
    name='Photography', credit='Photographs by Jack Careem', hero=(h[0], 'A photograph by Jack Careem'),
    logline='No brief and no client. The running set of frames worth keeping.',
    billing=[('Photographed by', 'Jack Careem'), ('Years', 'Ongoing'), ('Places', 'Leeds, London, Prague, Dubai'), ('Subjects', 'Portraits, streets, cars, sport')],
    frames=g,
    blocks=[('text', 'The set', [
                'This is what Jack shoots when nobody has asked for anything: portraits, nights out, cars, whatever was in front of him. Each frame is here because it worked, not because it fits a theme.',
                'It’s the most honest answer to what his eye looks like without a brief.']),
            ('set', 'walk', 0, None),
            ('text', 'Look like yourself. On a good day.', [
                'We shoot portraits to a brief as well: headshots, personal branding and creative portraits, on location or in your own space.',
                'You don’t need to know how to pose. That part’s our job.'])])

h, g = imgs('kia-motors')
P['kia-motors'] = dict(
    name='KIA Motors', credit='Behind the scenes with Vance Serania', hero=(h[0], 'On set for a KIA Motors campaign'),
    logline='Fifty-odd people on set, and Vance somewhere in the middle holding something expensive.',
    billing=[('Camera assistant', 'Vance Serania'), ('Year', '2024'), ('Client', 'KIA Motors'), ('Kit', 'ARRI Alexa · DJI Inspire 3')],
    frames=g,
    blocks=[('text', 'The set', [
                'A campaign for KIA Motors, and a big production: more than fifty crew, each with a job so specific you could go a whole day without working out what half of them did.',
                'Vance was camera assistant. On a set that size you are not the one making decisions, which was exactly the point of being there.']),
            ('set', 'walk', 0, None, 'px-wide'),
            ('text', 'What stuck', [
                'Not the cameras, though an Alexa on the ground and an Inspire 3 in the air are hard to forget. It was watching fifty people hold a schedule together, and seeing how much of a big shoot is really logistics.',
                'Knowing how a proper set runs is worth more to a client than the credit is to us, which is why it’s on this page.'])])

h, g = imgs('eid-al-etihad')
P['eid-al-etihad'] = dict(
    name='Eid Al Etihad Day', credit='A campaign by Jack Careem', hero=(h[0], 'The UAE flag'),
    logline='A national day campaign for a school in Dubai, planned, shot, lit and edited in three days.',
    billing=[('Shot, lit & edited by', 'Jack Careem'), ('Year', '2024'), ('Client', 'A school in Dubai'), ('Turnaround', 'Three days')],
    film=dict(src='assets/video/eid-al-etihad/index.m3u8', poster='assets/img/work/eid-al-etihad/poster.webp', title='Eid Al Etihad Day', runtime='3:07'),
    frames=[],
    blocks=[('film',),
            ('text', 'The brief', [
                'Eid Al Etihad is the UAE’s national day, marking the union of the seven emirates. Jack’s school came to him with an idea for it and a deadline three days away, covering the planning, shooting, lighting and the full edit.']),
            ('text', 'Three days', [
                'There was no room to try anything twice, so the thinking had to be done before anyone picked up a camera. It’s the job that taught him to plan a shoot properly.',
                'It went out on time, which still feels like the real achievement.'])])

h, g = imgs('on-stage')
S = 'assets/img/work/on-stage/'
P['on-stage'] = dict(
    name='On Stage', credit='Photographs by Toosh Alzaeem & Jack Careem', hero=(h[0], h[1]), origin='50% 22%',
    logline='Shot from the stalls and the wings, during the real show.',
    billing=[('Photographed by', 'Toosh Alzaeem<br>Jack Careem'), ('Work', 'Theatre photography'), ('Shot during', 'Live performances, not photocalls')],
    frames=g + [(S + 'jack-hat-smoke.webp', 'A performer in a wide black hat and green scarf, caught in a single beam through stage haze'),
                (S + 'jack-roses-dark.webp', 'A woman in a green dress with a basket of red roses, alone in a pool of light on a dark stage'),
                (S + 'jack-hat-point.webp', 'The same performer in a mustard shirt, pointing skyward mid-song under blue light'),
                (S + 'jack-roses.webp', 'The flower seller holding out a single red rose')],
    blocks=[('text', 'The job', [
                'Toosh shoots theatre during real performances rather than a staged photocall, so what you see is the show itself: the lights, the costumes, and a cast clearly having the time of their lives.',
                'She works from the stalls and the wings. Nothing is posed or restaged afterwards, and the cast and crew get pictures they can relive the night with.']),
            ('set', 'plates', 0, 5),
            ('text', 'Jack’s frames', [
                'Jack shoots the same way, during the real show, but leans into the dark: one light, one performer, and everything else allowed to fall away to black.',
                'It suits the quiet moments as much as the big numbers. A flower seller alone in a spotlight can carry a frame on her own.']),
            ('set', 'drift', 5, 9, '', 4),
            ('note', 'Photographed by <a href="/toosh-alzaeem">Toosh Alzaeem</a> and <a href="/jack-careem">Jack Careem</a>. More of Toosh’s work at <a href="http://madebyzooshportfolio.com" target="_blank" rel="noopener">madebyzoosh</a>.')])

h, g = imgs('on-set')
L = 'assets/img/work/live-music/'
P['live-music'] = dict(
    name='Live Music', credit='Photographs by Toosh Alzaeem',
    hero=(L + 'music-02.webp', 'A guitarist with long red hair singing at the mic, the band behind her'), origin='55% 12%',
    logline='Gigs and live sets, shot from right up by the stage.',
    billing=[('Photographed by', 'Toosh Alzaeem'), ('Work', 'Live music photography'), ('Shot during', 'Real gigs, from the front')],
    frames=[(L + 'music-03.webp', 'A small venue stage under purple light, with big light-up letters on the floor'),
            (L + 'music-04.webp', 'A guitarist with red hair singing under green and blue stage light'),
            (L + 'music-08.webp', 'A singer gripping a red microphone, lit in deep blue'),
            (L + 'music-01.webp', 'A singer with glasses and a red microphone, eyes closed mid-note under blue light'),
            (L + 'music-06.webp', 'A singer playing guitar, lit pink and red, mid-song'),
            (L + 'music-07.webp', 'A bassist in a white t-shirt playing in front of a dark curtain'),
            (L + 'music-10.webp', 'A black and white shot of a bassist, head down'),
            (L + 'music-05.webp', 'A singer in a blue shirt belting into the mic in front of a red curtain'),
            (L + 'music-12.webp', 'A guitarist with red hair singing into the mic with green light behind her'),
            (L + 'music-13.webp', 'A guitarist in a cap and hoodie playing an angular electric guitar'),
            (L + 'music-09.webp', 'A singer and guitarist lit in pink and blue, mid-chorus'),
            (L + 'music-14.webp', 'A singer holding a red microphone with both hands')],
    blocks=[('text', 'The job', [
                'Toosh gets as close to the stage as she can, then waits for the moment the band really goes for it: the held note, the chorus, the guitarist leaning into the mic.',
                'She works with whatever the venue’s lights are doing rather than fighting them, so every set comes out looking like its own room, and you can almost hear it.']),
            ('set', 'drift', 0, None),
            ('text', 'For bands and venues', [
                'Nothing is staged and nobody is asked to stop. Bands and venues come away with pictures that look the way the night felt, ready for the next poster, post or press kit.']),
            ('note', 'Photographed by <a href="/toosh-alzaeem">Toosh Alzaeem</a>. More of her live work at <a href="https://madebyzooshportfolio.com/photography.html#live-music" target="_blank" rel="noopener">madebyzoosh</a>.')])

P['on-set'] = dict(
    name='On Set', credit='Photographs by Toosh Alzaeem', hero=g[0],  # not the clapperboard: it has its own words under the title
    logline='Lighting and behind-the-scenes photography on independent film sets.',
    billing=[('Gaffer & BTS photographer', 'Toosh Alzaeem'), ('Project', 'Short film teaser'), ('Work', 'Lighting · stills')],
    frames=[h],
    blocks=[('text', 'The job', [
                'Toosh has worked on independent film sets as head of gaffing and as the behind-the-scenes photographer. These are from a short film teaser, and she likes the moments between takes as much as the takes.',
                'Gaffing has taught her a lot about light and about how a crew works together. The long-term plan is cinematography on big productions.']),
            ('set', 'grow', 0, None),
            ('note', TOOSH_NOTE)])

W = 'assets/img/work/warwick/'
P['warwick-application'] = dict(
    name='Warwick Application', credit='A video application by Jack Careem',
    hero=(W + 'asleep-hero.webp', 'Jack asleep face-down on a glowing keyboard, monitors lit behind him'), origin='45% 55%',
    logline='Five minutes, straight to camera: who Jack is, and the three projects that taught him how to make things.',
    billing=[('Written, shot & edited by', 'Jack Careem'), ('Year', '2025'), ('Made for', 'University of Warwick application'), ('Runtime', '5 minutes')],
    film=dict(src='assets/video/warwick-application/index.m3u8', poster=W + 'poster.webp', title='Warwick Application', runtime='5:03'),
    frames=[(W + 'laptop-reveal.webp', 'Jack lit from below as he opens a glowing laptop'),
            (W + 'notebook.webp', '2023 written in a notebook'),
            (W + 'flip-screen.webp', 'Jack seen on the flip-out screen of a camera'),
            (W + 'doorway-three.webp', 'Jack in a warm-lit doorway with a large yellow number three across his back'),
            (W + 'phone-laptop.webp', 'A phone showing 5:50 resting on a closed laptop'),
            (W + 'stick-figures.webp', 'Stick-figure animation of the three-person crew, each with a camera or clapperboard'),
            (W + 'editing-room.webp', 'A dark room at night, an edit open on the laptop by the window')],
    blocks=[('film',),
            ('side', 'The brief', [
                'Applicants were asked for a short video introducing themselves. Jack made a five-minute film instead: half confession, half showreel.',
                'It opens on home videos of him as a kid, then comes back to the present to walk through how he learned to make things. A media diploma course in Dubai and his first music video. A campaign film for Head Boy, made in two weeks with nothing but a phone. A short for World Ocean Day.'], 0, 3),
            ('side', 'Making it', [
                'Each project gets its own look. The Head Boy section leans into being shot on a phone, with a retro 4:3 frame and a scrapbook feel. The rest mixes talking to camera with stick-figure animation, behind-the-scenes clips and recreated scenes.',
                'Jack wrote, shot and cut all of it around his own narration, captions included.'], 3, 7)])


S = 'assets/img/work/socotra/'
P['socotra'] = dict(
    name='Socotra', credit='A travel film by Toosh Alzaeem',
    hero=(S + 'hero.webp', 'Two people standing under a huge dragon blood tree on Socotra'), origin='35% 45%',
    logline='Half a minute on an island off Yemen, where the trees look upside down and the dunes run into the sea.',
    billing=[('Filmed & edited by', 'Toosh Alzaeem'), ('Location', 'Socotra, Yemen'), ('Format', 'Travel film')],
    film=dict(src='assets/video/socotra-original/index.m3u8', poster=S + 'lagoon.webp', title='Socotra', runtime='0:33'),
    frames=[(S + 'dolphins.webp', 'A pod of dolphins seen from above in clear green water'),
            (S + 'dune-walk.webp', 'Someone walking up a white dune at sunset with the sea behind'),
            (S + 'wadi.webp', 'A swimmer dropping off a rock into a deep green pool'),
            (S + 'forest.webp', 'A plateau covered in dragon blood trees, seen from the air'),
            (S + 'pool.webp', 'A rock pool high above the coast'),
            (S + 'sunset.webp', 'Low sun over dunes and the sea')],
    blocks=[('film',),
            ('text', 'The film', [
                'The film moves around the island one place at a time: the Arher dunes, the green pools at Wadi Kalisan, the dragon blood trees at Diksam, the lagoon at Qalansiya.',
                'Most of it is shot from the air. The people in it are kept small, so you can tell how big everything else is.']),
            ('set', 'walk', 0, None, 'px-wide'),
            ('note', 'Filmed by <a href="/toosh-alzaeem">Toosh Alzaeem</a>. More of her work at <a href="http://madebyzooshportfolio.com" target="_blank" rel="noopener">madebyzoosh</a>.')])

D = 'assets/img/work/summer-wedding/'
P['summer-wedding'] = dict(
    name='A Summer Wedding', plain='A Summer Wedding', credit='A wedding film by Toosh Alzaeem',
    hero=(D + 'altar.webp', 'A couple kissing at the altar under a wooden arch, guests either side'), origin='46% 55%',
    logline='A whole wedding day, cut down to about a minute.',
    billing=[('Filmed & edited by', 'Toosh Alzaeem'), ('Year', '2026'), ('Format', 'Highlight film')],
    film=dict(src='assets/video/summer-wedding-original/index.m3u8', poster=D + 'recessional.webp', title='A Summer Wedding', runtime='1:18'),
    frames=[(D + 'first-look.webp', 'The couple laughing together under the trees'),
            (D + 'vows.webp', 'The groom reading his vows beside a wall of flowers'),
            (D + 'toast.webp', 'The couple raising their glasses during a speech'),
            (D + 'first-dance.webp', 'The first dance in front of a staircase hung with flowers'),
            (D + 'cake.webp', 'The couple laughing as they cut the cake'),
            (D + 'dance-floor.webp', 'The couple on the dance floor late in the evening, guests cheering')],
    blocks=[('film',),
            ('text', 'The day', [
                'A highlight film has to feel like the whole day without showing all of it. This one starts at the altar, goes outside with the two of them, ends up on the dance floor, then comes back to the vows.']),
            ('set', 'plates', 0, None),
            ('note', 'Filmed by <a href="/toosh-alzaeem">Toosh Alzaeem</a>. More of her work at <a href="http://madebyzooshportfolio.com" target="_blank" rel="noopener">madebyzoosh</a>.')])


# width, height of pictures we don't host, by a piece of the file name
SIZES = {'1J6A0134': (1353, 2048), '1J6A0186': (1500, 2296), '1J6A0215': (1500, 2250), 'A7400277': (1365, 2048), 'A7400282': (1365, 2048),
         'A7400284': (1500, 1000), 'DSC00702': (1500, 2250), 'IMG_6821': (1500, 1200), 'IMG_': (1500, 2000),
         'Photos-13': (1500, 2250), 'Photos-15': (1500, 974), 'Photos-22': (1500, 2250), 'Photos-16': (1500, 2250), 'Photos-23': (1500, 2250),
         'Photos-27': (1500, 2250), 'Photos-28': (1500, 2250), 'Green+Planet': (1500, 1000), '2025-02-06': (1500, 938), 'I+Feel+Good': (1500, 938),
         '2025-02-05': (1500, 844), 'b8be5e7b': (1920, 1080), '008b52cc': (1920, 1060), '0b3cbde8': (1920, 1060)}

# how wide each name is in the display font, in ems, so it can fill the line
EM = {'headspace': 3.97, 'warwick-application': 7.25, 'never-felt-so-alone': 6.71, 'i-feel-good': 4.05, 'rolls-royce': 4.19, 'green-planet-dubai': 6.97,
      'photography': 4.52, 'kia-motors': 3.83, 'eid-al-etihad': 5.84, 'on-stage': 3.26, 'live-music': 3.59, 'on-set': 2.46, 'socotra': 2.88, 'summer-wedding': 6.75}

def ratio(src):
    if src.startswith('assets/'):
        w, h = Image.open(ROOT / src.split('?')[0]).size
    else:
        w, h = next(v for k, v in SIZES.items() if k in src)
    return round(w / h, 4)

def fig(src, alt):
    r = ratio(src)
    return f'<figure class="px-f" style="--r:{r}" data-r="{r}"><img src="{e(src)}" loading="lazy" alt="{e(alt)}"></figure>'

def pictures(way, frames, extra='', cols=3):
    cls = ' '.join(['px-set', f'px-{way}'] + (['px-pinned'] if way in ('walk', 'grow') else []) + ([extra] if extra else []))
    figs = '\n      '.join(fig(*f) for f in frames)
    return (f'<section class="{cls}" data-way="{way}" data-cols="{cols}" aria-label="Pictures">\n  <div class="px-pin">\n'
            f'    <div class="px-frames">\n      {figs}\n    </div>\n  </div>\n</section>')

def side(label, paras, frames, k):
    ps = '\n        '.join(f'<p>{e(p)}</p>' for p in paras)
    figs = '\n    '.join(fig(*f) for f in frames)
    return (f'<section class="px-side{" flip" if k % 2 else ""}">\n  <div class="px-hold">\n    <h2 class="reveal">{e(label)}</h2>\n    <div class="px-copy">\n        {ps}\n    </div>\n  </div>\n'
            f'  <div class="px-frames">\n    {figs}\n  </div>\n</section>')

def film(f):
    """The full film, streamed as HLS from our own host (each segment stays under
    Cloudflare Pages' 25 MB file limit). project.js attaches hls.js on first play;
    Safari plays the playlist natively."""
    return (f'<section class="sc-film reveal" aria-label="Watch the film">\n'
            f'  <div class="sc-film-frame">\n'
            f'    <video class="sc-video" data-hls="{e(f["src"])}" poster="{e(f["poster"])}" playsinline preload="none"></video>\n'
            f'    <button class="sc-play" type="button" aria-label="Play {e(f["title"])}"><span class="sc-play-dot" aria-hidden="true"></span>'
            f'<span class="sc-play-lbl">Play film</span><span class="sc-play-rt">{e(f["runtime"])}</span></button>\n'
            f'  </div>\n</section>')

def text(label, paras):
    ps = '\n    '.join(f'<p>{e(p)}</p>' for p in paras)
    return f'<section class="px-text">\n  <h2 class="reveal">{e(label)}</h2>\n  <div class="px-copy reveal">\n    {ps}\n  </div>\n</section>'

def ledger(label, rows):
    li = '\n      '.join(f'<li><span class="y">{e(y)}</span><span class="f">{e(f)}</span><span class="a">{e(a)}</span></li>' for y, f, a in rows)
    return (f'<section class="px-text">\n  <h2 class="reveal">{e(label)}</h2>\n'
            f'  <ol class="sc-ledger reveal">\n      {li}\n  </ol>\n</section>')

def body(slug):
    p = P[slug]
    plain = p.get('plain', html.unescape(p['name']))
    nxt = ORDER[(ORDER.index(slug) + 1) % len(ORDER)]
    np = P[nxt]
    hero_src, hero_alt = p['hero']
    bill = '\n    '.join(f'<div><dt>{e(k)}</dt><dd>{v if "<br>" in v else e(v)}</dd></div>' for k, v in p['billing'])
    laur = ''
    if p.get('laurels'):
        laur = ('\n  <ul class="sc-laurels reveal" aria-label="Awards">\n    ' +
                '\n    '.join(f'<li><img src="{e(s)}" alt="{e(a)}"></li>' for s, a in p['laurels']) + '\n  </ul>')
    parts, k = [], 0
    for b in p['blocks']:
        if b[0] == 'text':
            parts.append(text(b[1], b[2]))
        elif b[0] == 'side':
            parts.append(side(b[1], b[2], p['frames'][b[3]:b[4]], k)); k += 1
        elif b[0] == 'set':
            fr = p['frames'][b[2]:b[3]]
            if fr: parts.append(pictures(b[1], fr, *b[4:]))
        elif b[0] == 'ledger':
            parts.append(ledger(b[1], b[2]))
        elif b[0] == 'film':
            parts.append(film(p['film']))
        elif b[0] == 'note':
            parts.append(f'<section class="sc-text sc-note-wrap"><p class="sc-note reveal">{b[1] if "<a " in b[1] else e(b[1])}</p></section>')
    focus = f' style="object-position:{p["origin"]}"' if p.get('origin') else ''
    watch = (f'\n      <button class="px-watch" type="button"><i aria-hidden="true"></i>Watch the film<span>{e(p["film"]["runtime"])}</span></button>'
             if p.get('film') else '')
    return f'''<!-- PROJECT ({slug}): generated by tools/gen_projects.py; edit the data there, not here. -->
<header class="px-open">
  <div class="px-stick">
    <div class="px-head">
      <h1 class="px-h1" style="--em:{EM[slug]}"><span>{p["name"]}</span></h1>
      <p class="px-credit">{e(p["credit"])}</p>{watch}
    </div>
    <div class="px-open-frame"><img src="{e(hero_src)}" alt="{e(hero_alt)}" fetchpriority="high"{focus}></div>
  </div>
</header>

<section class="px-facts">
  <p class="px-logline reveal">{e(p["logline"])}</p>
  <dl class="px-bill reveal">
    {bill}
  </dl>{laur}
</section>

''' + '\n\n'.join(parts) + f'''

<a class="sc-next" href="/{nxt}">
  <img src="{e(np["hero"][0])}" alt="" loading="lazy">
  <span class="sc-next-lbl">Next</span>
  <span class="sc-next-ttl">{np["name"]}</span>
</a>

'''

for slug in ORDER:
    f = ROOT / f'{slug}.html'
    s = f.read_text()
    a = min(i for i in [s.find('<header class="pj-hero'), s.find('<header class="sc-open'), s.find('<!-- HEADSPACE'), s.find('<!-- PROJECT (')] if i >= 0)
    b = s.index('<section id="contact"')
    s = s[:a] + body(slug) + s[b:]
    s = re.sub(r'<body[^>]*>', '<body class="sc-page px">', s, count=1)
    s = re.sub(r'\n<link rel="stylesheet" href="assets/css/project\.css[^>]*>', '', s)
    s = s.replace('\n<noscript><style>', f'\n<link rel="stylesheet" href="assets/css/project.css?v={CSS_V}">\n<noscript><style>', 1)
    s = re.sub(r'\n<script src="assets/js/(hs|project)\.js[^"]*"( defer)?></script>', '', s)
    s = s.replace('<script src="assets/js/main.js', f'<script src="assets/js/project.js?v={JS_V}" defer></script>\n<script src="assets/js/main.js', 1)
    f.write_text(s)
    print('project', slug)
