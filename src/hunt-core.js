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

  // Shiny trouvé : date gardée. Renvoie ce qu'il faut cocher dans le Pokédex (mark : c'est cette chasse qui l'a coché).
  function finish(hunt, already, now) {
    hunt.done = 1; hunt.at = now;
    if (!already) hunt.mark = 1;
    return { c: 1, s: 1 };
  }
  // Chasse reprise (clic par erreur…) : renvoie ce qu'il faut décocher, ou null
  function resume(hunt) {
    const undo = hunt.mark ? { s: 0 } : null;
    hunt.done = 0;
    delete hunt.at; delete hunt.mark;
    return undo;
  }
  // Tous les shiny obtenus : chasses terminées (les plus récentes d'abord), puis ceux cochés à la main dans le Pokédex
  function shinies(tracking) {
    const hunts = Object.entries(tracking.chasses || {}).filter(([, x]) => x.done)
      .map(([id, x]) => ({ id, key: String(x.sp), v: x.v, n: x.n || 0, at: x.at || 0 })).sort((a, b) => b.at - a.at);
    const seen = new Set(hunts.map((x) => x.v + ':' + x.key));
    const ticked = Object.keys(tracking).filter((v) => /^\d+$/.test(v))
      .flatMap((v) => Object.keys(tracking[v]).filter((key) => tracking[v][key].s && !seen.has(v + ':' + key)).map((key) => ({ key, v: +v })));
    return [...hunts, ...ticked];
  }

  const HuntCore = { bump, cleanCount, finish, resume, shinies };
  if (typeof module !== 'undefined') module.exports = HuntCore; else window.HuntCore = HuntCore;
})();
