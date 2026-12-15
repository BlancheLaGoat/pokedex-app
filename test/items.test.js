// Lancer : npm test
const test = require('node:test');
const assert = require('node:assert');
const read = (f) => require('../data/' + f);
global.window = {};
require('../src/battle.js');
const B = window.Battle;
const data = read('items.json'), core = read('core.json'), fac = read('facilities.json');
const idsOf = (mvg, gen) => B.itemGroups(data, mvg, gen, '').flatMap((g) => g[1].map((o) => o[0]));

test('chaque jeu propose ses propres objets', () => {
  for (const it of ['leftovers', 'focus-sash', 'light-ball', 'choice-band', 'sitrus-berry', 'booster-energy']) assert.ok(idsOf(25, 9).includes(it), it);
  assert.ok(!idsOf(25, 9).includes('charizardite-x'));
  assert.ok(idsOf(15, 6).includes('charizardite-x'));
  assert.ok(!idsOf(15, 6).includes('sceptilite') && idsOf(16, 6).includes('sceptilite')); // X/Y contre ROSA
  assert.ok(!idsOf(17, 7).includes('mimikium-z') && idsOf(18, 7).includes('mimikium-z')); // SL contre USUL
  assert.ok(!idsOf(8, 4).includes('griseous-orb') && idsOf(9, 4).includes('griseous-orb')); // DP contre Platine
  assert.ok(idsOf(3, 2).includes('gold-berry') && !idsOf(3, 2).includes('choice-band'));
  assert.ok(!idsOf(23, 8).includes('assault-vest') && idsOf(20, 8).includes('assault-vest')); // DEPS contre EB
});
test('jeux sans objet tenu : seulement « Aucun objet »', () => { for (const [v, g] of [[1, 1], [2, 1], [19, 7], [24, 8]]) assert.deepStrictEqual(idsOf(v, g), []); });
test('un objet absent du jeu reste affiché à part s\'il est déjà choisi', () => {
  const g = B.itemGroups(data, 25, 9, 'charizardite-x');
  assert.deepStrictEqual(g.at(-1), ['Pas disponible dans ce jeu', [['charizardite-x', 'Dracaufite X']]]);
});
test('tous les jeux du sélecteur ont une liste, sans doublon', () => {
  for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 23, 24, 25]) {
    assert.ok(data.games[v], 'jeu ' + v);
    const ids = idsOf(v, 9); assert.strictEqual(new Set(ids).size, ids.length);
    const names = ids.map((i) => data.items[i][0]); assert.strictEqual(new Set(names).size, names.length, 'noms en double, jeu ' + v);
  }
});
test('anciennes fiches : objet retrouvé', () => {
  assert.strictEqual(B.resolveItem(data, { item: 'type-11', itemName: 'Eau Mystique' }, 5), 'mystic-water');
  assert.strictEqual(B.resolveItem(data, { item: '', itemName: 'Restes' }, 5), 'leftovers');
  assert.strictEqual(B.resolveItem(data, { item: 'type-18' }, 15), 'pixie-plate');
  assert.strictEqual(B.resolveItem(data, { item: 'type-1' }, 3), 'pink-bow');
  assert.strictEqual(B.resolveItem(data, { item: 'choice-band' }, 25), 'choice-band');
  assert.strictEqual(B.resolveItem(data, { item: '' }, 25), '');
});
test('lieux de combat : tous les objets sont reconnus', () => {
  const bad = new Set();
  for (const f of fac.facilities) for (const s of f.sets) if (s.itemName && !B.resolveItem(data, s, f.mvg[0])) bad.add(f.id + ' ' + s.itemName);
  assert.deepStrictEqual([...bad], []);
});
test('les objets de type gardent leur effet sur les dégâts', () => {
  core._moves = B.movesForGame(read('moves.json').moves, [], 25, core.vgOrder);
  const mon = (sp, item) => B.build(core, { sp, pk: sp, lvl: 50, nature: 'hardy', item }, 9);
  const dmg = (item, mid, gen) => B.damage(core, mon(9, item), mon(143, ''), mid, { gen }).max;
  const none = dmg('', 57, 9);
  assert.ok(dmg('mystic-water', 57, 9) > none);
  assert.strictEqual(dmg('mystic-water', 57, 9), dmg('type-11', 57, 9));
  assert.strictEqual(dmg('splash-plate', 57, 9), dmg('type-11', 57, 9));
  assert.strictEqual(dmg('charcoal', 57, 9), none);
  assert.strictEqual(dmg('leftovers', 57, 9), none);
  assert.strictEqual(B.itemType('dragon-fang', 2), 0); // 2e génération : c'est l'Écaille Draco qui renforce les attaques Dragon
  assert.strictEqual(B.itemType('dragon-scale', 2), 16);
});
