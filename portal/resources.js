/* Curated official resources, checked 17 December 2026. Keep URLs and licence
   summaries together; the original asset's terms always take precedence.
   No resource search requests or saved lists leave the browser. */
(() => {
  'use strict';
  const categories = [["footage","Footage & photos"],["sound","Sound effects"],["music","Music"],["motion","Motion & templates"],["vfx","VFX & overlays"],["design","Fonts & graphics"],["3d","3D & animation"],["colour","Colour & grading"],["tools","Editing tools"],["learn","Learning & reference"]];
  // id, category, title, destination, licence status, description, access, licence note, terms URL, software, search terms
  const catalogue = [
    ["pexels","footage","Pexels","https://www.pexels.com/videos/","Client use","Real-world B-roll, lifestyle, city and vertical footage.","Free downloads","Commercial use; no credit required. Check releases and depicted brands.","https://www.pexels.com/license/","all","stock video broll b-roll photography portrait 4k"],
    ["mixkit-video","footage","Mixkit — stock video","https://mixkit.co/free-stock-video/","Check licence","Curated footage, abstract backgrounds and cinematic inserts.","Free downloads","Choose Free License clips for clients; Restricted License is personal only.","https://mixkit.co/license/","all","stock b-roll 4k hd backgrounds"],
    ["pixabay-video","footage","Pixabay — video","https://pixabay.com/videos/","Client use","Stock clips, nature, motion backgrounds and illustrations.","Free downloads","Commercial projects generally allowed; check third-party rights.","https://pixabay.com/service/license-summary/","all","stock b roll footage 4k backgrounds"],
    ["coverr","footage","Coverr","https://coverr.co/","Client use","Lifestyle and cinematic stock clips; identify filmed versus AI-generated clips.","Free selection","Free website clips cover client work; sponsored material has separate terms.","https://coverr.co/license/","all","stock footage b roll ai"],
    ["unsplash","footage","Unsplash","https://unsplash.com/","Client use","Editorial-quality stills, landscapes and texture references.","Free selection","Free images allow commercial use; check model and property rights.","https://unsplash.com/license","all","stock images photography photos stills pictures"],
    ["adobe-stock","footage","Adobe Stock — free collection","https://stock.adobe.com/uk/free/video","Check licence","Free stock footage and motion graphics templates from Adobe.","Free Adobe ID","Select free items and confirm the licence; avoid editorial-only media.","https://pages.adobe.com/premiere/en/free-assets/faq","all","stock video stills mogrt templates adobe"],
    ["loc","footage","Library of Congress","https://www.loc.gov/free-to-use/","Check licence","Historical photos, film and archival material for documentary edits.","Free downloads","Use rights-cleared material; verify the individual record and UK rights.","https://www.loc.gov/collections/national-screening-room/about-this-collection/rights-and-access/","all","archival archive old vintage historical documentary"],
    ["nasa","footage","NASA Image & Video Library","https://images.nasa.gov/","Check licence","Space, Earth, science and mission footage and imagery.","Free downloads","Many NASA assets are reusable; logos, people and third-party content have limits.","https://www.nasa.gov/nasa-brand-center/images-and-media/","all","archive space stars rocket planets documentary"],
    ["mixkit-sfx","sound","Mixkit — sound effects","https://mixkit.co/free-sound-effects/","Client use","Quick whooshes, impacts, risers, ambience and UI sounds.","Free downloads","Commercial projects permitted; don't distribute raw files.","https://mixkit.co/license/modal/sfxFree/","all","audio sfx sound design transitions foley hit swoosh"],
    ["adobe-sfx","sound","Adobe Audition sound library","https://www.adobe.com/products/audition/offers/audition-dlc.html","Client use","Downloadable uncompressed sound packs and music loops.","Free downloads","Royalty-free audio; check any terms supplied with each pack.","https://www.adobe.com/uk/products/audition/free-sound-effects.html","all","audio wav foley sfx ambience effects sound design"],
    ["freesound","sound","Freesound","https://freesound.org/","Check licence","Huge collection of recorded foley, room tone, atmospheres and unusual sounds.","Free account","Filter for CC0 or CC BY; credit CC BY and avoid NC for client work.","https://freesound.org/help/faq/","all","audio sfx wav field recordings ambience foley sound design"],
    ["zapsplat","sound","ZapSplat","https://www.zapsplat.com/","Client use","Practical sound design, footsteps, atmospheres and cinematic effects.","Free account · limits","Free MP3 downloads allow client work with credit.","https://www.zapsplat.com/license-type/standard-license/","all","audio sfx foley mp3 sound design music"],
    ["mixkit-music","music","Mixkit — music","https://mixkit.co/free-stock-music/","Client use","Instrumentals for social content, promos and podcasts.","Free downloads","Online ads and social use allowed; not TV/radio, games or physical media.","https://mixkit.co/license/modal/musicFree/","all","soundtrack score background tracks beats royalty free audio"],
    ["pixabay-music","music","Pixabay — music","https://pixabay.com/music/","Client use","Broad searchable library of instrumental tracks and cues.","Free selection","Commercial use generally allowed; check rights and keep licence proof for claims.","https://pixabay.com/service/license-summary/","all","soundtrack score background tracks royalty free content id"],
    ["incompetech","music","Incompetech","https://incompetech.com/music/royalty-free/music.html","Client use","Kevin MacLeod's searchable music by mood and genre.","Free with credit","Use the CC BY option and credit the track; paid option removes credit.","https://static.incompetech.com/music/royalty-free/licenses/","all","score cue soundtrack orchestral background music"],
    ["fma","music","Free Music Archive","https://freemusicarchive.org/royalty-free-music/","Check licence","Independent music and niche genres beyond standard stock tracks.","Free selection","Check sync and commercial rights per track; avoid NC and ND for client edits.","https://freemusicarchive.org/faq","all","indie soundtrack music score creative commons"],
    ["uppbeat","music","Uppbeat","https://uppbeat.io/","Personal only","Curated modern tracks for your own creator channels and personal edits.","Free account · limits","Free plan excludes client projects, freelance work and paid ads.","https://uppbeat.io/blog/royalty-free-and-copyright-free-music/commercial-music-licensing-for-client-videos-what-freelancers-need-to-check","all","music background instrumental beats songs youtube"],
    ["misterhorse-ae","motion","Mister Horse — After Effects","https://misterhorse.com/animation-composer-for-after-effects","Check licence","Free starter animations, keyframe easing tools, titles and transitions.","Free plug-in + starter pack","Use the official starter pack; check the current asset terms.","https://misterhorse.com/pricing","ae","presets text motion graphics keyframes plugin animation composer"],
    ["misterhorse-pr","motion","Mister Horse — Premiere","https://misterhorse.com/animation-composer-for-premiere","Check licence","Drag-and-drop titles, transitions and editing shortcuts.","Free plug-in + starter pack","Use the official free elements; check terms before client delivery.","https://misterhorse.com/pricing","pr","presets mogrt transitions titles plugin premiere composer"],
    ["mixkit-templates","motion","Mixkit — video templates","https://mixkit.co/free-video-templates/","Client use","Editable titles, lower thirds, intros and transitions for different NLEs.","Free downloads","Templates permit commercial use; check included dependencies.","https://mixkit.co/license/modal/videoTemplateFree/","ae,pr,resolve,fcp","mogrt opener lower third title template typography premiere after effects davinci final cut"],
    ["aejuice","motion","AEJuice — free bundle","https://aejuice.com/product/1000-free-video-assets-bundle/","Client use","Motion elements, transitions, effects and overlays in Pack Manager.","Free bundle · installer","Free products may be used commercially; paid packs are separate.","https://aejuice.com/eula/","ae,pr","preset animation graphics motion graphics typography transition vfx plugin"],
    ["motionbro","motion","Motion Bro — free presets","https://motionbro.com/products/free-motion-bro-presets/","Personal only","Transitions and effects to experiment with in Premiere or After Effects.","Free personal pack","Free option is non-commercial; client work needs the commercial licence.","https://motionbro.com/products/free-motion-bro-presets/","ae,pr","transition animation text presets plugin"],
    ["motionarray","motion","Motion Array — free templates","https://motionarray.com/premiere-pro-templates/free/","Check licence","Free Premiere templates, useful for exploring layouts and title systems.","Free account","Do not complete free templates for third parties; avoid editorial-only items.","https://help.motionarray.com/hc/en-us/articles/8995511586717-Can-I-Use-Free-Assets-Commercially","pr","templates mogrt titles animation titles lower thirds"],
    ["productioncrate","vfx","ProductionCrate / FootageCrate","https://footagecrate.com/","Check licence","VFX elements, smoke, dust, sparks, compositing and motion graphics.","Free account · daily limit","Use free-marked assets; confirm the usage terms for your account.","https://app.productioncrate.com/questions-answers.html","all","alpha transparent overlays fire explosions particle smoke vfx effects"],
    ["actionvfx","vfx","ActionVFX — free samples","https://www.actionvfx.com/free-samples","Check licence","Production-quality 4K VFX sample files for compositing.","Free samples","Check the licence for the selected collection; practice footage is separate.","https://www.actionvfx.com/free-samples","all","alpha smoke particles effects compositing overlay dust"],
    ["premiumbeat","vfx","PremiumBeat — free asset packs","https://www.premiumbeat.com/blog/free-must-have-video-assets/","Check licence","Curated downloads including transitions, grading presets and overlays.","Free packs","Check each pack's current availability, included licence and compatibility.","https://www.premiumbeat.com/blog/free-must-have-video-assets/","all","film grain light leaks texture transitions overlays lut sound effects"],
    ["saber","vfx","Video Copilot — Saber","https://www.videocopilot.net/tutorials/saber_plug-in/","Check licence","After Effects plug-in for glows, neon, energy and animated outlines.","Free plug-in","Download from Video Copilot and check compatibility and terms.","https://www.videocopilot.net/tutorials/saber_plug-in/","ae","plugin light glow neon electricity text reveal motion graphics"],
    ["google-fonts","design","Google Fonts","https://fonts.google.com/","Client use","Download open-source typefaces for titles, captions and graphics.","Free downloads","Open-source fonts can be used commercially; follow each font licence.","https://developers.google.com/fonts/","all","typography fonts font text type lettering otf ttf serif sans"],
    ["font-squirrel","design","Font Squirrel","https://www.fontsquirrel.com/","Check licence","Curated fonts and a font identification tool.","Free selection","Verify the specific desktop font licence and embedding permissions.","https://www.fontsquirrel.com/faq","all","typography font type ttf otf serif sans matcherator"],
    ["svg-repo","design","SVG Repo","https://www.svgrepo.com/","Check licence","Vector icons, shape graphics and illustrations for explainers and overlays.","Free downloads","Individual icons have different licences; check attribution and rights.","https://www.svgrepo.com/page/licensing","all","vector svg icons arrows graphics illustration symbols shape"],
    ["openverse","design","Openverse","https://openverse.org/en-gb","Check licence","Search openly licensed images and audio across multiple archives.","Free search","Verify the source record, commercial rights and attribution.","https://openverse.org/about","all","creative commons archive images photos illustration sound"],
    ["polyhaven","3d","Poly Haven","https://polyhaven.com/","Client use","High-quality HDRIs, scanned materials and 3D models.","Free downloads","CC0 assets; no credit required.","https://polyhaven.com/license","blender,ae,resolve","3d hdr hdris texture materials lighting model pbr blender cinema 4d"],
    ["ambientcg","3d","ambientCG","https://ambientcg.com/","Client use","PBR materials, textures and HDRIs for realistic 3D scenes.","Free downloads","CC0 assets; no credit required.","https://docs.ambientcg.com/license/","blender,ae,resolve","3d materials texture pbr concrete metal glass wood normal map"],
    ["mixamo","3d","Adobe Mixamo","https://www.mixamo.com/","Client use","Rig humanoid characters and download ready-to-use movement animations.","Free Adobe ID","Characters and animations are royalty-free in projects; don't distribute raw assets.","https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html","blender,ae","character fbx mocap motion capture rigging walking animation 3d"],
    ["duik","3d","Duik Ángela","https://github.com/RxLaboratory/Duik/","Check licence","Open-source rigging, IK and character animation tools for After Effects.","Free script","Review repository licence and installation instructions.","https://github.com/RxLaboratory/Duik/","ae","character rigging bones inverse kinematics animation script motion"],
    ["arri","colour","ARRI — LUT generator","https://tools.arri.com/fileadmin/adapps/lutgenerator/index.html","Tool","Generate technical conversion LUTs for LogC3 footage.","Free tool","Match the input colour space; not a universal creative LUT.","https://www.arri.com/en/software/postproduction-software/legacy","all","lut look up table color grade grading log rec709 technical"],
    ["panasonic","colour","Panasonic — V-Log LUTs","https://av.jpn.support.panasonic.com/support/global/cs/dsc/download/lut/","Tool","Official V-Log to V-709 conversion files for compatible cameras.","Free downloads","Use only with the matching camera and recording profile.","https://av.jpn.support.panasonic.com/support/global/cs/dsc/download/lut/","all","lut color grading camera rec709 vlog log conversion"],
    ["fxconsole","tools","Video Copilot — FX Console","https://www.videocopilot.net/blog?s=fx+console","Tool","Quickly search for and apply After Effects effects and presets.","Free plug-in","Official download; confirm support for your AE version.","https://www.videocopilot.net/blog?s=fx+console","ae","plugin workflow keyboard effect search shortcut"],
    ["shutter","tools","Shutter Encoder","https://www.shutterencoder.com/","Tool","Transcode ProRes, create proxies, rewrap and extract audio locally.","Free desktop app","Use the official download; runs locally with media files.","https://www.shutterencoder.com/","all","convert conversion video compression codec proxy h264 mp4 mov"],
    ["handbrake","tools","HandBrake","https://handbrake.fr/","Tool","Compress delivery copies and convert videos to common playback formats.","Free desktop app","Open-source; download from the official site.","https://handbrake.fr/docs/","all","encode compression mp4 h264 h265 conversion video delivery"],
    ["resolve","tools","DaVinci Resolve","https://www.blackmagicdesign.com/uk/products/davinciresolve/","Tool","Professional editing, grading, Fusion and Fairlight in one app.","Free desktop version","Some effects, codecs and AI features are Studio-only.","https://www.blackmagicdesign.com/uk/products/davinciresolve/","resolve","editing editor color colour grading video audio fusion compositing"],
    ["blender","tools","Blender","https://www.blender.org/","Tool","3D modelling, animation, rendering, tracking and compositing.","Free desktop app","Open-source; use the official download.","https://www.blender.org/about/license/","blender","3d modelling modeling animation vfx render compositing"],
    ["som","learn","School of Motion — free resources","https://schoolofmotion.com/free","Reference","Free project files, motion guides, scripts and learning material.","Free selection","Check the terms of each downloadable project or tool.","https://schoolofmotion.com/free","ae","tutorials motion design animation practice project files c4d"],
    ["videocopilot","learn","Video Copilot — tutorials","https://www.videocopilot.net/tutorials","Reference","After Effects compositing, effects and creative technique tutorials.","Free tutorials","Project files and plug-ins may have separate terms.","https://www.videocopilot.net/tutorials","ae","vfx learning tutorial motion animation compositing"],
    ["resolve-training","learn","Blackmagic — Resolve training","https://www.blackmagicdesign.com/products/davinciresolve/training","Reference","Official training books, lessons and project footage for editing and colour.","Free lessons & files","Training files are for learning; don't assume client-use rights.","https://www.blackmagicdesign.com/products/davinciresolve/training","resolve","tutorial training practice footage editing grading fairlight fusion"],
    ["action-practice","learn","ActionVFX — practice footage","https://www.actionvfx.com/practicefootage","Reference","Green-screen and real plates to practise tracking and compositing.","Free practice files","For practice and demo reels; do not treat as unrestricted client stock.","https://www.actionvfx.com/blog/coming-soon-a-new-era-of-learning-vfx-with-the-practice-footage-library","all","learn practice footage green screen keying roto tracking compositing"],
    ["eyecandy","learn","Eyecandy","https://eyecannndy.com/","Reference","Visual technique library for inventive edits, transitions and camera moves.","Free browsing","Reference only: don't download or reuse the featured films as assets.","https://eyecannndy.com/","all","inspiration reference techniques editing animation transition camera angles shot"]
  ].map(([id, category, title, url, kind, description, access, note, terms, apps, keywords]) => ({
    id, category, title, url, kind, description, access, note, terms, apps: apps.split(','), keywords
  }));
  const software = {pr:'Premiere Pro',ae:'After Effects',resolve:'DaVinci Resolve',fcp:'Final Cut Pro',blender:'Blender'};
  const categoryNames = Object.fromEntries(categories);
  const root = document.getElementById('resources');
  if (!root) return;
  const byId = id => root.querySelector('#' + id);
  const query = byId('res-query'), app = byId('res-app'), rights = byId('res-rights');
  const nav = byId('res-categories'), result = byId('res-results'), count = byId('res-count'), heading = byId('res-heading');
  const key = 'aera_resources_saved_v1';
  const validIds = new Set(catalogue.map(r => r.id));
  let saved = new Set(), selected = 'all', initialised = false;
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(value)) saved = new Set(value.filter(id => validIds.has(id)));
  } catch {}
  function el(tag, cls, txt) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (txt !== undefined) node.textContent = txt;
    return node;
  }
  function link(url, text, cls) {
    const a = el('a', cls, text);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.referrerPolicy = 'no-referrer';
    return a;
  }
  function setStar(button, item) {
    const isSaved = saved.has(item.id);
    button.setAttribute('aria-pressed', String(isSaved));
    button.setAttribute('aria-label', (isSaved ? 'Remove ' : 'Save ') + item.title + (isSaved ? ' from saved resources' : ' to saved resources'));
    button.title = isSaved ? 'Remove from saved' : 'Save resource';
  }
  function itemRow(item) {
    const row = el('article','res-item');
    const info = el('div','res-item-info');
    info.append(
      el('h4','res-name',item.title),
      el('p','res-description',item.description),
      el('p','res-format',item.access + ' · ' + (item.apps.includes('all') ? 'Any editor' : item.apps.map(a => software[a]).join(' / ')))
    );
    const terms = el('div','res-terms');
    const kind = el('span','res-terms-title',item.kind);
    kind.dataset.kind = item.kind;
    terms.append(kind,el('p','',item.note),link(item.terms, item.kind === 'Tool' || item.kind === 'Reference' ? 'Source / details' : 'Licence / details',''));
    const actions = el('div','res-actions');
    const open = link(item.url,'Open ↗','res-open');
    open.setAttribute('aria-label','Open ' + item.title + ' in new tab');
    const star = el('button','res-star');
    star.type = 'button';
    star.dataset.resource = item.id;
    // Fixed icon, not sourced from catalogue or user input.
    star.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.55 4.43 1.07 6.27L12 17.4l-5.62 2.9 1.07-6.27L2.9 9.6l6.3-.9z"/></svg>';
    setStar(star,item);
    star.addEventListener('click', () => {
      if (saved.has(item.id)) saved.delete(item.id); else saved.add(item.id);
      try { localStorage.setItem(key, JSON.stringify([...saved])); } catch {}
      if(selected === 'saved') {
        render();
        const next = result.querySelector('.res-star') || nav.querySelector('[data-category="saved"]');
        if (next) next.focus();
      } else {
        setStar(star,item);
        updateTabs(matching());
      }
    });
    actions.append(open,star);
    row.append(info,terms,actions);
    return row;
  }
  // Match every word, across providers, use cases, formats and software names.
  const normalise = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const index = new Map(catalogue.map(item => [item.id,normalise([
    item.title,item.description,item.access,item.kind,item.note,item.keywords,categoryNames[item.category],
    item.apps.map(a => software[a] || 'any editor').join(' ')
  ].join(' '))]));
  function matching() {
    const words = normalise(query.value).split(' ').filter(Boolean);
    const selectedApp = app.value || 'all', selectedRights = rights.value || 'all';
    return catalogue.filter(item =>
      (selectedApp === 'all' || item.apps.includes('all') || item.apps.includes(selectedApp)) &&
      (selectedRights === 'all' || (selectedRights === 'client' && item.kind === 'Client use') ||
        (selectedRights === 'personal' && ['Personal only','Reference'].includes(item.kind))) &&
      words.every(word => index.get(item.id).includes(word))
    );
  }
  const buttons = new Map();
  const items = [['all','All resources'],['saved','Saved on this device'],...categories];
  function updateTabs(base) {
    for (const [id,button] of buttons) {
      const n = id === 'all' ? base.length : id === 'saved' ? base.filter(r => saved.has(r.id)).length : base.filter(r => r.category === id).length;
      button.lastElementChild.textContent = n;
      button.setAttribute('aria-pressed',String(selected === id));
    }
  }
  function buildTabs() {
    items.forEach(([id,label]) => {
      const button = el('button',id === 'saved' ? 'res-saved-cat' : '');
      button.type = 'button';
      button.dataset.category = id;
      button.append(el('span','',label),el('span','','0'));
      button.addEventListener('click', () => { selected = id; render(); });
      buttons.set(id,button);
      nav.append(button);
    });
  }
  function clear() {
    selected = 'all'; query.value = ''; app.value = 'all'; rights.value = 'all'; render();
  }
  function render() {
    const base = matching();
    const list = base.filter(item => selected === 'all' || (selected === 'saved' ? saved.has(item.id) : item.category === selected));
    updateTabs(base);
    heading.textContent = selected === 'all' ? 'All resources' : selected === 'saved' ? 'Saved resources' : categoryNames[selected];
    count.textContent = list.length + (list.length === 1 ? ' resource' : ' resources');
    const fragment = document.createDocumentFragment();
    if (!list.length) {
      const empty = el('div','res-empty');
      empty.append(el('strong','',selected === 'saved' && !saved.size ? 'Nothing saved yet' : 'No matching resources'),
        el('p','',selected === 'saved' && !saved.size ? 'Use the star beside a resource to keep it here on this device.' : 'Try a different search or clear your filters.'));
      const reset = el('button','btn ghost sm', 'Browse all resources');
      reset.type='button';
      reset.addEventListener('click',() => { clear(); query.focus(); });
      empty.append(reset);
      fragment.append(empty);
    } else {
      categories.forEach(([id,label]) => {
        const group = list.filter(r => r.category === id);
        if (!group.length) return;
        const wrapper = el('div','res-group');
        if (selected === 'all' || selected === 'saved') wrapper.append(el('h4','res-group-heading',label));
        const rows = el('div','res-rows');
        group.forEach(r => rows.append(itemRow(r)));
        wrapper.append(rows);
        fragment.append(wrapper);
      });
    }
    result.replaceChildren(fragment);
  }
  function init() {
    if (initialised) return;
    initialised=true;
    // Explicit defaults also guard against restored blank select values in browsers.
    app.value = 'all';
    rights.value = 'all';
    buildTabs();
    query.addEventListener('input',render);
    app.addEventListener('change',render);
    rights.addEventListener('change',render);
    byId('res-clear').addEventListener('click',clear);
    render();
  }
  document.querySelector('nav.tabs [data-tab="resources"]')?.addEventListener('click',init);
  if (!root.hidden || location.hash === '#resources') init();
})();
