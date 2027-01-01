// Chasse shiny sur émulateur : reconnaît une rencontre sauvage dans la mémoire du jeu (aucun accès au réseau ni à la page, testé dans test/ram.test.js).
// Adresses : projets pret/pokecrystal et pret/pokegold (wBattleMode, wEnemyMonSpecies, wEnemyMonDVs), versions anglaises.
(function () {
  const HEADER = { addr: 0x134, size: 16 }; // titre de la cartouche
  const block = (name, species, battle) => ({ name, addr: species, size: battle - species + 1, species, dvs: species + 6, battle });
  const GAMES = [
    ['PM_CRYSTAL', block('Cristal', 0xd206, 0xd22d)],
    ['POKEMON_GLD', block('Or', 0xd0ef, 0xd116)],
    ['POKEMON_SLV', block('Argent', 0xd0ef, 0xd116)],
  ];
  const READS = 2; // lectures identiques de suite pour être sûr
  const WILD = 1;

  function identify(head) {
    const title = String.fromCharCode(...head);
    if (title[14] !== 'E') return null; // les autres langues n'ont pas été vérifiées
    const g = GAMES.find(([t]) => title.startsWith(t));
    return g ? g[1] : null;
  }
  // 2e génération : shiny si Défense, Vitesse et Spécial = 10 et Attaque parmi 2, 3, 6, 7, 10, 11, 14, 15
  const isShiny = (a, b) => (a & 0x2f) === 0x2a && b === 0xaa;

  // push(octets lus à game.addr) → null, ou { id, shiny } une fois par combat sauvage. mode : 'any' tous, 'one' seulement target
  function createWatcher({ game, mode, target }) {
    let armed = false, last = '', run = 0;
    return {
      push(b) {
        const battle = b[game.battle - game.addr], id = b[game.species - game.addr], d = game.dvs - game.addr;
        const key = battle ? battle + '/' + id : '0';
        run = key === last ? run + 1 : 1;
        last = key;
        if (run < READS) return null;
        if (!battle) { armed = true; return null; }
        if (!armed || battle !== WILD || id < 1 || id > 251) return null;
        armed = false;
        return mode === 'one' && id !== target ? null : { id, shiny: isShiny(b[d], b[d + 1]) };
      },
    };
  }

  const RamCore = { HEADER, identify, createWatcher };
  if (typeof module !== 'undefined') module.exports = RamCore; else window.RamCore = RamCore;
})();
