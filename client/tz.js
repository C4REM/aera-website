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
