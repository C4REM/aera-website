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
  const through = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };
  const near = el => { const r = el.getBoundingClientRect(); return r.top < innerHeight * 1.5 && r.bottom > -innerHeight * .5; };

  /* ---- opening ---- */
  const open = document.querySelector('.px-open');
  if (open && !still) {
    const img = open.querySelector('.px-open-img'), head = open.querySelector('.px-head');
    const light = open.classList.contains('px-light'), zoom = +open.dataset.zoom || 1.16;
    jobs.push([open, () => {
      const p = through(open);
      if (light) {            // from the wheel in the dark, back to the whole car in the sun
        const t = ease(clamp(p / .8));
        img.style.transform = `scale(${mix(2.1, 1, t).toFixed(4)})`;
        img.style.filter = `brightness(${mix(.34, 1, t).toFixed(3)}) saturate(${mix(.5, 1, t).toFixed(3)})`;
      } else {
        img.style.transform = `scale(${mix(1, zoom, 1 - (1 - p) ** 2).toFixed(4)})`;
        head.style.opacity = clamp(1.35 - p * 1.9).toFixed(3);
        head.style.transform = `translateY(${(-p * 14).toFixed(2)}vh)`;
        open.style.setProperty('--dim', (p * .6).toFixed(3));
      }
    }]);
  }

  /* ---- the ways through the pictures ---- */
  const halves = f => {
    const img = f.querySelector('img');
    for (let i = 0; i < 2; i++) { const h = document.createElement('div'); h.className = 'px-half'; const c = i ? img.cloneNode() : img; if (i) c.alt = ''; h.append(c); f.append(h); }
    return [...f.children];
  };
  const ways = {
    split(el, fs) {
      const hs = fs.map(halves), n = fs.length;
      fs.forEach((f, i) => { f.style.zIndex = n - i; });
      return p => {
        const t = clamp(p * 1.1) * (n - 1);
        fs.forEach((f, i) => {
          const k = i === n - 1 ? 0 : ease(clamp((t - i - .25) / .75));
          hs[i][0].style.transform = `translateY(${(-101 * k).toFixed(2)}%)`;
          hs[i][1].style.transform = `translateY(${(101 * k).toFixed(2)}%)`;
          f.style.visibility = i < t - 1 || i > t + 1.01 ? 'hidden' : '';
        });
        return Math.round(t);
      };
    },
    projector(el, fs) {
      const n = fs.length;
      return p => {
        const t = clamp(p * 1.06) * (n - 1);
        fs.forEach((f, i) => {
          const d = t - i, a = clamp(Math.abs(d) * 2 - .5);  // hold, then burn out to white and into the next
          f.style.opacity = (1 - ease(clamp((Math.abs(d) - .45) / .22))).toFixed(3);
          f.style.filter = a ? `brightness(${(1 + a * 1.7).toFixed(2)}) blur(${(a * 9).toFixed(1)}px)` : '';
          f.style.visibility = Math.abs(d) > .7 ? 'hidden' : '';
        });
        return Math.round(t);
      };
    },
    spot(el, fs) {
      const n = fs.length;
      return p => {
        const t = p * n, r = Math.hypot(innerWidth, innerHeight);
        fs.forEach((f, i) => {
          const d = t - i, last = i === n - 1;
          const small = innerHeight * .15;
          let R = d <= 0 ? (i ? 0 : small) : d < .16 ? (i ? mix(0, small, ease(d / .16)) : small) : mix(small, r, ease(clamp((d - .16) / .34)));
          if (!last && d > .8) R = mix(r * .8, 0, ease(clamp((d - .8) / .2)));
          f.style.clipPath = `circle(${R.toFixed(1)}px at ${f.dataset.at || '50% 45%'})`;
          f.style.visibility = R < 1 ? 'hidden' : '';
        });
        return Math.min(n - 1, Math.floor(t));
      };
    },
    pile(el, fs) {
      const n = fs.length, tilt = [-3, 2.4, -1.4, 4, -4.4, 1.6, -2.2, 3.2], off = [[-4, 0], [5, 1], [-7, -1], [8, -2], [0, 2], [-9, 1], [6, -1], [3, 2]];
      fs.forEach((f, i) => { f.style.zIndex = i + 1; });
      return p => {
        const t = clamp(p * 1.06) * (n - 1);
        fs.forEach((f, i) => {
          const k = i ? ease(clamp(t - i + 1)) : 1, under = clamp((t - i) / 4), [x, y] = off[i % 8];
          f.style.transform = `translate(-50%,-50%) translate(${(x * k).toFixed(2)}vw,${mix(110, y, k).toFixed(2)}vh) rotate(${mix(tilt[i % 8] * 4, tilt[i % 8], k).toFixed(2)}deg) scale(${mix(1, .93, under).toFixed(3)})`;
          f.style.filter = under ? `brightness(${mix(1, .45, under).toFixed(2)})` : '';
          f.style.visibility = k ? '' : 'hidden';
        });
        return Math.round(t);
      };
    },
    walk(el, fs) {
      const track = el.querySelector('.px-frames'), n = fs.length;
      let far = 0;
      const size = () => { far = Math.max(0, track.scrollWidth - innerWidth); el.style.height = far + innerHeight + 'px'; };
      size(); addEventListener('resize', size); addEventListener('load', size);
      return p => { track.style.transform = `translate3d(${(-far * p).toFixed(1)}px,0,0)`; return Math.round(p * (n - 1)); };
    },
    grow(el, fs) {
      return p => {
        const k = 1 - ease(clamp(p / .8));
        fs[0].style.clipPath = `inset(${(k * 27).toFixed(2)}% ${(k * 30).toFixed(2)}% round ${(k * 18).toFixed(1)}px)`;
        fs[0].firstElementChild.style.transform = `scale(${mix(1, 1.18, k).toFixed(3)})`;
        return 0;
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
      const num = el.querySelector('.px-count b');
      jobs.push([el, () => {
        if (!el._warm) { el._warm = 1; el.querySelectorAll('img').forEach(i => { i.loading = 'eager'; }); }
        const at = step(through(el));
        if (at !== undefined && at !== el._at) { el._at = at; if (num) num.textContent = at + 1; }
      }]);
    });
    let queued = false;
    const run = () => { queued = false; jobs.forEach(([el, fn]) => { if (near(el)) fn(); }); };
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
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
    const shown = el => all.indexOf(el.querySelectorAll('.px-f')[el._at || 0]);
    all.forEach((f, i) => {
      const set = f.closest('.px-stackd');
      if (!set || still) { f.tabIndex = 0; f.setAttribute('role', 'button'); f.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(i); } }; }
      f.addEventListener('click', () => start(set && !still ? shown(set) : i));
    });
    document.querySelectorAll('.px-count button').forEach(b => { b.onclick = () => start(shown(b.closest('.px-set'))); });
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
