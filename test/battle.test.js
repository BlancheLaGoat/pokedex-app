// Règles de combat propres à chaque génération. Lancer : npm test
const test = require('node:test');
const assert = require('node:assert');
const read = (f) => require('../data/' + f);
global.window = {};
require('../src/battle.js');
const B = window.Battle;
const core = read('core.json'), moves = read('moves.json'), items = read('items.json');
core._stpast = read('stats-past.json');
const changes = read('moves-changes.json');
const abId = (en) => +Object.keys(core.abilities).find((k) => core.abilities[k].en === en);
function setup(mvg) { core._moves = B.movesForGame(moves.moves, changes, mvg, core.vgOrder); core._movesVg = mvg; core._noAb = false; }
const mon = (pk, o = {}) => ({ sp: core.pokemon[pk].sp, pk, lvl: 50, nature: 'hardy', ab: 0, item: '', iv: Array(6).fill(31), ev: Array(6).fill(0), moves: [], ...o });
const dmg = (mvg, gen, a, d, mid) => { setup(mvg); return B.damage(core, B.build(core, a, gen), B.build(core, d, gen), mid, { gen }).max; };
const ratio = (mvg, gen, a, boost, d, mid) => dmg(mvg, gen, { ...a, ...boost }, d, mid) / dmg(mvg, gen, a, d, mid);
const near = (x, y) => assert.ok(Math.abs(x - y) < 0.06, x + ' au lieu de ' + y);

test('1re et 2e génération : pas de nature, DV pairs', () => {
  setup(1);
  const a = B.build(core, mon(6, { nature: 'adamant' }), 1), b = B.build(core, mon(6, { iv: Array(6).fill(30) }), 1);
  assert.deepStrictEqual(a.stats, b.stats);
});
test('Let\'s Go : les bonbons s\'ajoutent à la stat', () => {
  setup(19);
  const s = (ev) => B.build(core, mon(25, { ev }), 7).stats;
  assert.strictEqual(s([0, 200, 0, 0, 0, 0])[1] - s([0, 0, 0, 0, 0, 0])[1], 200);
});
test('objets propres à une espèce', () => {
  near(ratio(25, 9, mon(25), { item: 'light-ball' }, mon(143), 85), 2); // Pikachu, Tonnerre
  near(ratio(25, 9, mon(26), { item: 'light-ball' }, mon(143), 85), 1); // Raichu : aucun effet
  near(ratio(9, 4, mon(105), { item: 'thick-club' }, mon(143), 89), 2); // Ossatueur, Séisme
  near(ratio(16, 6, mon(381), { item: 'soul-dew' }, mon(143), 94), 1.5); // Latios, Psyko : stats jusqu'à la 6e génération
  near(ratio(18, 7, mon(381), { item: 'soul-dew' }, mon(143), 94), 1.2); // puissance ensuite
});
test('talents dont le bonus a changé', () => {
  near(ratio(20, 8, mon(894), { ab: abId('Transistor') }, mon(143), 85), 1.5);
  near(ratio(25, 9, mon(894), { ab: abId('Transistor') }, mon(143), 85), 1.3);
});
test('Balle Fer : Vitesse divisée par 2', () => {
  setup(25);
  const s = (item) => B.speed(B.build(core, mon(6, { item }), 9), {});
  assert.strictEqual(s('iron-ball'), Math.floor(s('') / 2));
});
test('les formes liées à un objet existent', () => {
  const idents = new Set(Object.values(core.pokemon).map((p) => p.ident));
  for (const [id, [, , forms]] of Object.entries(items.items)) for (const f of forms || []) assert.ok(idents.has(f), id + ' : ' + f);
  assert.deepStrictEqual(items.items['charizardite-x'][2], ['charizard-mega-x']);
});
