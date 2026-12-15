// Disponibilité par jeu : rien d'impossible (Pokémon absents du jeu, évolutions d'un autre jeu)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const D = (f) => path.join(__dirname, '..', 'data', f);
const read = (f) => JSON.parse(fs.readFileSync(D(f), 'utf8'));
global.window = global.window || {};
require('../src/engine.js');
const Engine = global.window.PokeEngine || globalThis.PokeEngine;
const core = read('core.json'), glob = read('curated/global.json');
glob.dispo = read('curated/dispo.json');
glob.exclusives = read('curated/exclusives.json').versions;
glob.livingdex = read('curated/livingdex.json');
const eng = new Engine(core, glob, { gen1: read('curated/gen1.json'), sv: read('curated/sv.json'), others: read('curated/others.json'), za: read('curated/za.json') },
  async (r) => (fs.existsSync(D(r)) ? read(r) : null));
const ready = Promise.all(Object.keys(core.games).map((v) => eng.ensure(+v)));
const id = (fr) => Object.values(core.species).find((s) => s.fr === fr).id;
const st = (v, fr) => eng.status(v).get(id(fr));

test('un Pokémon absent d\'un jeu n\'y est jamais obtenable', async () => {
  await ready;
  for (const g of Object.values(core.games)) for (const [sid, i] of eng.status(g.id)) {
    if (core.species[sid].gen > g.gen) assert.ok(!i.avail, `${core.species[sid].fr} dans ${g.name}`);
    if (i.avail) assert.ok(eng.exists(g.id, sid), `${core.species[sid].fr} dans ${g.name}`);
  }
  assert.strictEqual(st(1, 'Nostenfer').kind, 'absent');
  assert.strictEqual(st(33, 'Aspicot').kind, 'absent');
  assert.strictEqual(st(33, 'Darkrai').kind, 'absent');
});
test('Pokémon bien présents malgré un oubli de PokeAPI', async () => {
  await ready;
  for (const n of ['Deoxys', 'Darkrai', 'Shaymin', 'Arceus', 'Phione']) assert.ok(eng.exists(37, id(n)), n);
  assert.ok(eng.exists(39, id('Porygon2')));
  assert.ok(eng.exists(48, id('Latias')) && !eng.exists(48, id('Miraidon')));
});
test('les méthodes d\'évolution sont celles du jeu', async () => {
  await ready;
  const txt = (v, n) => eng.evoRows(v, id(n)).map((r) => r.txt).join(' | ');
  assert.match(txt(12, 'Magnézone'), /^Monter de niveau à Mont Couronné$/);
  assert.match(txt(17, 'Magnézone'), /^Monter de niveau à Grotte Électrolithe$/);
  assert.match(txt(33, 'Magnézone'), /^Utiliser Pierre Foudre$/);
  assert.strictEqual(txt(15, 'Phyllali'), ''); // HeartGold : pas de rocher spécial
  assert.strictEqual(txt(10, 'Mentali'), ''); // Rouge Feu : pas d'horloge
  assert.match(txt(9, 'Milobellus'), /Beauté/); assert.doesNotMatch(txt(17, 'Milobellus'), /Beauté/);
  assert.doesNotMatch(txt(23, 'Nymphali'), /Bonheur/); assert.doesNotMatch(txt(40, 'Nymphali'), /Affection/);
  assert.strictEqual(txt(40, 'Ursaking'), '');
});
test('chaque espèce évoluée a encore au moins une méthode dans un jeu', async () => {
  await ready;
  const bad = Object.values(core.species).filter((s) => s.from && core.evolutions[s.id] && !Object.keys(core.games).some((v) => eng.exists(+v, s.id) && eng.evoRows(+v, s.id).length)).map((s) => s.fr);
  assert.deepStrictEqual(bad, []);
});

test('plus aucune « donnée manquante », et les statuts de Bulbapedia sont respectés', async () => {
  for (const v of Object.keys(core.games).map(Number)) await eng.ensure(v);
  for (const v of Object.keys(core.games).map(Number)) for (const [sid, i] of eng.status(v)) assert.notStrictEqual(i.kind, 'unknown', core.games[v].name + ' : ' + core.species[sid].fr);
  const k = (v, s) => eng.status(v).get(s).kind;
  assert.strictEqual(k(25, 10), 'transfer'); // Chenipan dans Rubis Oméga : échange avec X / Y
  assert.strictEqual(k(25, 650), 'transfer'); // Marisson aussi, bien qu'il soit de la même génération
  for (const s of [150, 377, 380, 382, 383, 384, 479, 485, 486, 487, 488]) for (const v of [37, 38]) assert.strictEqual(k(v, s), 'unique', v + ' ' + s);
  assert.strictEqual(k(37, 491), 'event');
  assert.strictEqual(eng.status(47).get(252).avail, false); // Arcko : seulement Méga-Dimension
  assert.ok(eng.status(48).get(252).avail);
  assert.strictEqual(k(48, 867), 'evo'); // Tutétékri
});
test('Bleu japonais : lieux, échanges PNJ et exclusivités propres', () => {
  const st = eng.status(46);
  const at = (s) => st.get(s).entries.map((e) => e.locFr + '/' + e.method);
  assert.ok(at(13).some((x) => x.startsWith('Forêt de Jade'))); // Aspicot
  assert.strictEqual(st.get(128).entries.find((e) => e.method === 'npc-trade').give, 53); // Tauros contre Persian
  assert.strictEqual(st.get(23).kind, 'exclusive'); // Abo : Rouge japonais
  assert.strictEqual(st.get(94).needTrade, false); // Spectrum échangé à Azuria évolue aussitôt
});
