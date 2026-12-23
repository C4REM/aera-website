/* Project pages (see tools/gen_projects.py and assets/css/project.css).
   Each .px-set moves through its pictures in its own way as you scroll. One
   frame of work per scroll, nothing while idle. With reduced motion none of it
   starts and every set stays a plain grid. */
(() => {
  const page = document.querySelector('.px');
  if (!page) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const ease = t => t * t * (3 - 2 * t);
  const mix = (a, b, t) => a + (b - a) * t;
  const jobs = [];
  let queued = false, run = () => {};
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(() => run()); } };
  const through = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };
  const wide = () => document.documentElement.clientWidth;
  const near = el => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 1.5 && r.bottom > -innerHeight * .5; };

  /* ---- opening: the picture grows from its place under the name to fill the screen ---- */
  const open = document.querySelector('.px-open');
  if (open && !still) {
    const frame = open.querySelector('.px-open-frame'), head = open.querySelector('.px-head');
    let box = null;
    const size = () => { const pad = parseFloat(getComputedStyle(head).paddingLeft); box = { top: head.offsetHeight, side: pad, end: Math.min(32, Math.max(18, innerHeight * .032)), round: parseFloat(getComputedStyle(frame).borderRadius) || box && box.round || 14 }; };
    addEventListener('resize', () => { box = null; });
    document.fonts && document.fonts.ready.then(() => { box = null; ask(); });
    jobs.push([open, () => {
      if (!box) { frame.style.borderRadius = ''; size(); }
      const t = ease(clamp(through(open) / .88)), k = 1 - t;
      frame.style.top = frame.style.left = '0';
      frame.style.width = (wide() - 2 * box.side * k).toFixed(1) + 'px';
      frame.style.height = (open.firstElementChild.offsetHeight - (box.top + box.end) * k).toFixed(1) + 'px';
      frame.style.transform = `translate3d(${(box.side * k).toFixed(1)}px,${(box.top * k).toFixed(1)}px,0)`;
      frame.style.borderRadius = (box.round * k).toFixed(1) + 'px';
      head.style.transform = `translate3d(0,${(-box.top * t).toFixed(1)}px,0)`;
    }]);
  }

  /* ---- the ways through the pictures ---- */
  const ways = {
    plates(el, fs) {
      const see = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); see.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
      fs.forEach(f => see.observe(f));
      return () => fs.forEach(f => {   // the picture drifts a little inside its own frame
        const r = f.getBoundingClientRect(), d = clamp((r.top + r.height / 2) / innerHeight - .5, -1, 1);
        f.firstElementChild.style.transform = `translate3d(0,${(d * -4).toFixed(2)}%,0) scale(1.09)`;
      });
    },
    walk(el, fs) {
      const track = el.querySelector('.px-frames');
      let far = 0;
      const size = () => { far = Math.max(0, track.scrollWidth - innerWidth); el.style.height = far + innerHeight + 'px'; };
      size(); addEventListener('resize', size); addEventListener('load', size);
      return p => { track.style.transform = `translate3d(${(-far * p).toFixed(1)}px,0,0)`; };
    },
    grow(el, fs) {
      return p => {
        const k = 1 - ease(clamp(p / .8));
        fs[0].style.clipPath = `inset(${(k * 27).toFixed(2)}% ${(k * 30).toFixed(2)}% round ${(k * 18).toFixed(1)}px)`;
        fs[0].firstElementChild.style.transform = `scale(${mix(1, 1.18, k).toFixed(3)})`;
      };
    },
    rows(el, fs) {
      const box = el.querySelector('.px-frames'), half = Math.ceil(fs.length / 2);
      const rows = [fs.slice(0, half), fs.slice(half)].map(g => { const r = document.createElement('div'); r.className = 'px-row'; r.append(...g); box.append(r); return r; });
      return () => {
        const r = el.getBoundingClientRect(), p = clamp((innerHeight - r.top) / (innerHeight + r.height));
        rows.forEach((w, i) => { const far = Math.max(0, w.scrollWidth - innerWidth) + innerWidth * .12, q = i ? 1 - p : p; w.style.transform = `translate3d(${(innerWidth * .06 - far * q).toFixed(1)}px,0,0)`; });
      };
    },
    drift(el, fs) {
      const box = el.querySelector('.px-frames'), want = innerWidth < 821 ? 2 : +el.dataset.cols || 3;
      box.style.setProperty('--cols', want);
      const cols = Array.from({ length: want }, () => { const c = document.createElement('div'); c.className = 'px-col'; box.append(c); return { c, h: 0 }; });
      fs.forEach(f => { const s = cols.reduce((a, b) => (b.h < a.h - .01 ? b : a)); s.c.append(f); s.h += 1 / +f.dataset.r + .03; });
      const pace = [.05, -.05, .08, -.03];
      return () => { const r = el.getBoundingClientRect(), d = r.top + r.height / 2 - innerHeight / 2; cols.forEach((s, i) => { s.c.style.transform = `translate3d(0,${(clamp(d / r.height, -1, 1) * pace[i] * r.height).toFixed(1)}px,0)`; }); };
    }
  };

  const all = [...document.querySelectorAll('.px-f')];
  if (!still) {
    document.documentElement.classList.add('px-on');
    document.querySelectorAll('.px-set[data-way]').forEach(el => {
      const fs = [...el.querySelectorAll('.px-f')], step = ways[el.dataset.way](el, fs);
      jobs.push([el, () => {
        if (!el._warm) { el._warm = 1; el.querySelectorAll('img').forEach(i => { i.loading = 'eager'; }); }
        step(through(el));
      }]);
    });
    run = () => { queued = false; jobs.forEach(([el, fn]) => { if (near(el)) fn(); }); };
    addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); addEventListener('load', ask);
    jobs.forEach(([, fn]) => fn());
  }

  /* ---- look at one picture properly ---- */
  if (all.length && window.HTMLDialogElement) {
    const v = document.createElement('dialog'); v.className = 'px-view'; v.setAttribute('aria-label', 'Pictures');
    v.innerHTML = '<img alt=""><button class="x" type="button">Close</button><button class="p" type="button">Previous</button><span></span><button class="n" type="button">Next</button>';
    document.body.append(v);
    const img = v.querySelector('img'), num = v.querySelector('span');
    let at = 0, x0 = null;
    const show = i => { at = (i + all.length) % all.length; const s = all[at].querySelector('img'); img.src = s.currentSrc || s.src; img.alt = s.alt; num.textContent = `${at + 1} of ${all.length}`; };
    const start = i => { show(i); v.showModal(); window.lenis && window.lenis.stop(); };
    v.addEventListener('close', () => { window.lenis && window.lenis.start(); });
    v.querySelector('.x').onclick = () => v.close(); v.querySelector('.p').onclick = () => show(at - 1); v.querySelector('.n').onclick = () => show(at + 1);
    v.addEventListener('click', e => { if (e.target === v) v.close(); });
    v.addEventListener('keydown', e => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
    v.addEventListener('pointerdown', e => { x0 = e.clientX; });
    v.addEventListener('pointerup', e => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) show(at + (e.clientX < x0 ? 1 : -1)); x0 = null; });
    all.forEach((f, i) => {
      f.tabIndex = 0; f.setAttribute('role', 'button');
      f.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(i); } };
      f.addEventListener('click', () => start(i));
    });
  }

  /* ---- the name's own play button starts the film below ---- */
  const w = document.querySelector('.px-watch'), film = document.querySelector('.sc-film');
  if (w && film) w.addEventListener('click', () => {
    film.querySelector('.sc-play').click();
    const top = film.getBoundingClientRect().top + scrollY - (innerHeight - film.querySelector('.sc-film-frame').offsetHeight) / 2;
    window.lenis ? window.lenis.scrollTo(top, { duration: 1.4 }) : scrollTo({ top, behavior: still ? 'auto' : 'smooth' });
  });
})();

/* Film player (sc-film). The video carries its HLS playlist in data-hls and
   loads nothing until someone presses play. Safari plays HLS natively; every
   other browser gets our self-hosted hls.js light build, fetched on demand. */
(() => {
  document.querySelectorAll('.sc-film').forEach(box => {
    const v = box.querySelector('video'), btn = box.querySelector('.sc-play');
    if (!v || !btn) return;
    let ready = false;
    const loadScript = src => new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s);
    });
    const start = async () => {
      box.classList.add('is-playing');
      v.controls = true;  // native controls only once the film is running
      if (!ready) {
        ready = true;
        const src = v.dataset.hls;
        if (v.canPlayType('application/vnd.apple.mpegurl')) v.src = src;
        else {
          try { await loadScript('/assets/js/hls.light.min.js'); } catch (e) {}
          if (window.Hls && window.Hls.isSupported()) { const h = new window.Hls({ capLevelToPlayerSize: true }); h.loadSource(src); h.attachMedia(v); }
          else v.src = src;
        }
      }
      v.play().catch(() => {});
    };
    btn.addEventListener('click', start);
    v.addEventListener('play', () => box.classList.add('is-playing'));
  });
})();
