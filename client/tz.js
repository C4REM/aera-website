/* ==========================================================================
   AERA — TIME ZONES
   Every time saved in the portal belongs to a zone (meetings, shoot sheets,
   pre-pro schedules). Old entries with no zone are UK time. Whoever is looking
   sees times in their device's own zone, with the original in brackets when
   the two differ, so travelling never shifts a call.
   window.AERA_TZ = { HOME, dev, setDev, label, conv, show, banner, options }
   ========================================================================== */
(function () {
  const HOME = 'Europe/London';
  const KEY = 'aera-tz';
  const valid = tz => { try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return true; } catch { return false; } };
  const sys = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || HOME; } catch { return HOME; } };
  // A manual choice (from the banner) wins over the device, for when a phone hasn't switched zone yet.
  function dev() { let o = ''; try { o = localStorage.getItem(KEY) || ''; } catch {} return o && valid(o) ? o : sys(); }
  function setDev(tz) { try { tz ? localStorage.setItem(KEY, tz) : localStorage.removeItem(KEY); } catch {} }

  const NAMES = { 'Europe/London': 'UK', 'Asia/Dubai': 'Dubai', 'Europe/Prague': 'Prague' };
  const label = tz => NAMES[tz] || String(tz || HOME).split('/').pop().replace(/_/g, ' ');

  // minutes the zone is ahead of UTC at that instant
  function offset(tz, ms) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 6e4) * 6e4) / 6e4;
  }
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const HM = /^(\d{1,2})[:.](\d{2})$/;

  // "14:00" on a date in one zone -> the same moment in another zone
  function conv(date, hhmm, from, to) {
    const m = HM.exec(String(hhmm || '').trim()); if (!m) return null;
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : today();
    const [y, mo, da] = d.split('-').map(Number);
    const wall = Date.UTC(y, mo - 1, da, +m[1], +m[2]);
    let ms = wall - offset(from, wall) * 6e4;   // first guess
    ms = wall - offset(from, ms) * 6e4;          // correct across a clock change
    const loc = new Date(ms + offset(to, ms) * 6e4);
    const t = String(loc.getUTCHours()).padStart(2, '0') + ':' + String(loc.getUTCMinutes()).padStart(2, '0');
    const shift = Math.round((Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth(), loc.getUTCDate()) - Date.UTC(y, mo - 1, da)) / 864e5);
    return { t, shift, same: offset(from, ms) === offset(to, ms) };
  }

  // What to print for a saved time. Same offset as the viewer: just "14:00".
  // Otherwise: "18:00 (14:00 UK)", with "next day"/"day before" when the date moves.
  function show(date, hhmm, tz) {
    const raw = String(hhmm || '').trim(); if (!raw) return '';
    const from = tz && valid(tz) ? tz : HOME, to = dev();
    const c = conv(date, raw, from, to);
    if (!c || c.same) return raw;
    const day = c.shift > 0 ? ' next day' : c.shift < 0 ? ' day before' : '';
    return `${c.t}${day} (${raw} ${label(from)})`;
  }

  // One line for the top of a page when the viewer isn't on UK time, or null.
  function banner() {
    const to = dev(), now = Date.now();
    const diff = offset(to, now) - offset(HOME, now);
    if (!diff) return null;
    const h = Math.abs(diff) / 60, hs = (Number.isInteger(h) ? h : h.toFixed(1)) + (h === 1 ? ' hour' : ' hours');
    return `You’re on ${label(to)} time, ${hs} ${diff > 0 ? 'ahead of' : 'behind'} the UK. Times show in your time, with the original in brackets.`;
  }

  // Zones to offer in a "Times are in" picker: the saved one, the device's, and the usual places.
  function options(cur) {
    const set = [...new Set([cur, HOME, dev(), sys(), 'Asia/Dubai', 'Europe/Prague'].filter(z => z && valid(z)))];
    return set.map(z => [z, label(z)]);
  }

  window.AERA_TZ = { HOME, dev, setDev, sys, label, conv, show, banner, options, valid };
})();

/* ==========================================================================
   AERA — PORTAL BRAND REVEAL
   Shared client bootstrap: both existing private pages already load this file.
   Keep this scoped to the two portal paths. Do not alter their data or auth.
   ========================================================================== */
(function () {
  const path = location.pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '');
  if (path !== '/portal' && path !== '/portal/prepro') return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MINIMUM = reduced ? 0 : 1750;
  const style = document.createElement('style');
  style.textContent = `
    html #aera-start{box-sizing:border-box;position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#060607;color:#EADFCD;overflow:hidden;}
    html #aera-start[hidden]{display:none}
    #aera-start .aera-premium-lockup{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;max-width:320px;width:100%;margin:0}
    #aera-start .aera-premium-lockup .aera-start-mark{display:block;width:64px;height:80px;margin:0 0 22px;flex:none;overflow:visible}
    #aera-start .aera-premium-lockup .aera-start-word{font-family:var(--display,Georgia,serif);font-weight:400;font-size:clamp(34px,6vw,46px);line-height:1;letter-spacing:.16em;padding-left:.16em;margin:0;animation:aeraPremiumReveal .65s .55s ease both}
    #aera-start .aera-premium-lockup .aera-start-label{font:400 10px/1.5 var(--sans,system-ui,sans-serif);letter-spacing:.22em;text-transform:uppercase;color:#B7AE9C;margin:12px 0 0;animation:aeraPremiumReveal .65s .78s ease both}
    #aera-start .aera-premium-lockup .aera-start-symbol{stroke-dasharray:1;stroke-dashoffset:0;animation:aeraPremiumTrace 1.12s cubic-bezier(.22,.72,.25,1) both}
    @keyframes aeraPremiumTrace{from{stroke-dashoffset:1;opacity:0}15%{opacity:1}to{stroke-dashoffset:0;opacity:1}}
    @keyframes aeraPremiumReveal{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
    #pres .pres-loading{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;text-align:center}
    #pres .pres-loading[hidden]{display:none}
    #pres .pres-loading .aera-start-mark{width:52px;height:64px;margin:0 0 16px;overflow:visible}
    #pres .pres-loading .aera-start-outline,#pres .pres-loading .aera-start-track{display:none}
    #pres .pres-loading .aera-start-word{font-size:29px;letter-spacing:.14em;padding-left:.14em;margin:0;animation:aeraPremiumReveal .6s .24s ease both}
    #pres .pres-loading .aera-start-symbol{animation:aeraPremiumTrace .9s ease both}
    #pres .pres-loading p{font-size:11px;margin:10px 0 0;color:#B7AE9C}
    #pres .pres-loading p[hidden]{display:none}
    #pres.aera-brand-intro .pres-loading[hidden]{display:flex!important}
    #pres.aera-brand-intro .pres-image{opacity:0!important}
    #pres .pres-image{transition:opacity .32s ease}
    @media(prefers-reduced-motion:reduce){#aera-start .aera-premium-lockup .aera-start-word,#aera-start .aera-premium-lockup .aera-start-label,#aera-start .aera-premium-lockup .aera-start-symbol,#pres .pres-loading .aera-start-word,#pres .pres-loading .aera-start-symbol{animation:none}#pres .pres-image{transition:none}}
  `;
  document.head.appendChild(style);

  let shownAt = null, scheduled = null;
  function enhance() {
    const overlay = document.getElementById('aera-start');
    if (!overlay || overlay.hidden || overlay.dataset.premiumReveal) return;
    overlay.dataset.premiumReveal = 'true';
    // Only this static, non-interactive status panel is changed.
    overlay.innerHTML = '<div class="aera-premium-lockup"><svg class="aera-start-mark" viewBox="61 51 78 98" fill="none" aria-hidden="true"><path class="aera-start-symbol" pathLength="1" d="M100,60 L70,100 L130,100 Z M100,140 L70,100 M130,100 L100,140 M82,85 L118,85 M82,115 L118,115" stroke="#C2A878" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="aera-start-word">AERA</div><p class="aera-start-label">'+(path === '/portal' ? 'Studio Portal' : 'Pre-production')+'</p></div>';
    shownAt = performance.now();
  }
  // The pages' existing completion and eight-second fallback still own the
  // exit. Delay only a fast, successful opening to let the brand settle.
  function wrap(original) {
    if (typeof original !== 'function') return original;
    return function (...args) {
      const overlay = document.getElementById('aera-start');
      if (!overlay || overlay.hidden || reduced) return original.apply(this, args);
      enhance();
      const remaining = MINIMUM - (performance.now() - (shownAt ?? performance.now()));
      if (remaining <= 0) {
        clearTimeout(scheduled); scheduled = null;
        return original.apply(this, args);
      }
      if (scheduled === null) scheduled = setTimeout(() => {
        scheduled = null; original.apply(this, args);
      }, remaining);
    };
  }
  if (typeof window.aeraStartDone === 'function') {
    // Main Portal loads this shared script just after the startup markup.
    window.aeraStartDone = wrap(window.aeraStartDone);
    enhance();
  } else {
    // Pre-production loads it in the head before the inline startup script.
    // The property becomes an ordinary writable function on first assignment.
    Object.defineProperty(window, 'aeraStartDone', {
      configurable: true,
      set(original) {
        Object.defineProperty(window, 'aeraStartDone', {
          value: wrap(original), configurable: true, writable: true
        });
        // That inline script makes the overlay visible on its next line.
        queueMicrotask(enhance);
      },
      get() { return undefined; }
    });
    document.addEventListener('DOMContentLoaded', enhance, {once:true});
  }

  // Presentations get a short opening reveal, not a forced pause on every
  // reference. The existing image loading/error handlers remain intact.
  if (path === '/portal/prepro') {
    function initPresentation() {
      const pres = document.getElementById('pres');
      if (!pres) return;
      let open = false, timer = null;
      function update() {
        if (pres.hidden) {
          open = false; clearTimeout(timer); timer = null;
          pres.classList.remove('aera-brand-intro'); return;
        }
        const mark = pres.querySelector('.pres-loading .aera-start-mark');
        if (mark && mark.getAttribute('viewBox') !== '61 51 78 98') mark.setAttribute('viewBox','61 51 78 98');
        const label = pres.querySelector('.pres-loading p');
        if (label) {
          const hide = label.textContent.trim() === 'Loading reference';
          if (label.hidden !== hide) label.hidden = hide;
        }
        if (!open) {
          open = true;
          if (!reduced) {
            pres.classList.add('aera-brand-intro');
            timer = setTimeout(() => {pres.classList.remove('aera-brand-intro'); timer = null;}, 1300);
          }
        }
      }
      new MutationObserver(update).observe(pres,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true});
      update();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',initPresentation,{once:true});
    else initPresentation();
  }
})();
