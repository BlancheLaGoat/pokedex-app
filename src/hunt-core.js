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
  // empreintes de cris à charger pour une génération : les suivantes ne servent que si un Pokémon manque dans les premières
  const SETS = { 1: ['rb'], 2: ['oa'], 3: ['rs'], 4: ['dp'], 5: ['dp', 'nb'], 6: ['xy', 'home'], 7: ['xy', 'home'], 8: ['home'], 9: ['home'] };
  const crySets = (gen) => SETS[gen] || ['home'];

  const HuntCore = { bump, cleanCount, crySets };
  if (typeof module !== 'undefined') module.exports = HuntCore; else window.HuntCore = HuntCore;
})();
