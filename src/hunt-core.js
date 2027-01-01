// Chasses shiny : règles de comptage (aucun accès à l'écran, testé dans test/hunt.test.js).
(function () {
  const MAX = 9999999;
  const clamp = (n) => Math.max(0, Math.min(MAX, n));
  function bump(hunt, d) { hunt.n = clamp((hunt.n || 0) + d); return hunt.n; }
  // nombre tapé à la main (« 1 247 » accepté) ; null si ce n'est pas un nombre
  function cleanCount(txt) {
    const s = String(txt).replace(/\s/g, '');
    return /^\d+$/.test(s) ? clamp(+s) : null;
  }

  const HuntCore = { bump, cleanCount };
  if (typeof module !== 'undefined') module.exports = HuntCore; else window.HuntCore = HuntCore;
})();
