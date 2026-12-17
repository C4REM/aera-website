/* One brand entrance per browser visit, shared between the Portal and its tools.
   Only non-sensitive visit flags are stored; a blocked storage API skips the intro. */
(function () {
  const path = location.pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VISIT = 30 * 60 * 1000;
  function firstVisit(name) {
    let seen = false, saved = false;
    const key = 'aera-intro-v2-' + name, now = Date.now();
    try {
      seen = sessionStorage.getItem(key) === '1';
      sessionStorage.setItem(key, '1'); saved = true;
    } catch {}
    try {
      const last = Number(localStorage.getItem(key) || 0);
      if (last > 0 && now >= last && now - last < VISIT) seen = true;
      localStorage.setItem(key, String(now)); saved = true;
    } catch {}
    return saved && !seen;
  }
  const root = document.documentElement;
  const show = firstVisit('portal') && !reduced;
  if (!show) window.aeraStartDone = () => {};
  else {
    root.classList.add('aera-intro-open');
    let started = null, ready = false, leaving = false, minimumTimer, fallback;
    const MINIMUM = 2900, FADE = 700;
    let observer;
    function mounted() {
      if (started !== null || !document.getElementById('aera-opening')) return;
      started = performance.now();
      if (observer) observer.disconnect();
      if (ready) schedule();
    }
    function leave() {
      if (leaving) return; leaving = true;
      clearTimeout(minimumTimer); clearTimeout(fallback);
      if (observer) observer.disconnect();
      root.classList.add('aera-intro-leaving');
      setTimeout(() => {root.classList.remove('aera-intro-open', 'aera-intro-leaving');}, FADE + 30);
    }
    function schedule() {
      if (leaving || started === null) return;
      clearTimeout(minimumTimer);
      const wait = MINIMUM - (performance.now() - started);
      if (wait > 0) minimumTimer = setTimeout(leave, wait); else leave();
    }
    window.aeraStartDone = function () {ready = true; mounted(); schedule();};
    observer = new MutationObserver(mounted);
    observer.observe(root, {childList:true,subtree:true});
    mounted();
    document.addEventListener('DOMContentLoaded', () => {
      mounted();
      // Assistant has no existing completion callback. The other pages do.
      if (path === '/portal/assistant') window.aeraStartDone();
    }, {once:true});
    fallback = setTimeout(leave, 8000);
  }

  // The first actual presentation (not navigation into Pre-production) is
  // allowed one gentle entrance. Changing slides and reopening it do not wait.
  if (path === '/portal/prepro') {
    function bindPresentation() {
      const pres = document.getElementById('pres');
      if (!pres) return;
      let open = false, frameTimer, fadeTimer;
      function reset() {
        clearTimeout(frameTimer); clearTimeout(fadeTimer);
        pres.classList.remove('aera-presentation-intro','aera-presentation-leaving');
      }
      function update() {
        if (pres.hidden) {open = false; reset(); return;}
        const mark = pres.querySelector('.pres-loading .aera-start-mark');
        if (mark && mark.getAttribute('viewBox') !== '61 51 78 98') mark.setAttribute('viewBox','61 51 78 98');
        if (open) return;
        open = true;
        if (!firstVisit('presentation') || reduced) return;
        pres.classList.add('aera-presentation-intro');
        frameTimer = setTimeout(() => {
          const image = pres.querySelector('.pres-image');
          // If a real image is still pending, fall back to the small loading
          // label instead of pretending that it has arrived.
          if (!image || image.hidden || image.classList.contains('is-pending')) {reset(); return;}
          pres.classList.add('aera-presentation-leaving');
          fadeTimer = setTimeout(reset, 580);
        }, 2400);
      }
      new MutationObserver(update).observe(pres,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true});
      update();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',bindPresentation,{once:true});
    else bindPresentation();
  }
})();
