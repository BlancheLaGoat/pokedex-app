// Chasses shiny : comptage et synchronisation.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/sync-core.js');
const H = require('../src/hunt-core.js');

const doc = (hunts) => C.extract({ tracking: hunts ? { chasses: hunts } : {}, settings: {} });
const n = (d) => d.tracking.chasses.a.n;

test('+1 sur le PC et sur le téléphone en même temps : tout est compté', () => {
  const base = doc({ a: { sp: 245, v: 6, n: 100 } });
  const m = C.merge(base, doc({ a: { sp: 245, v: 6, n: 103 } }), doc({ a: { sp: 245, v: 6, n: 102 } }));
  assert.equal(n(m), 105);
});
test('correction à la baisse d\'un côté, +1 de l\'autre', () => {
  const base = doc({ a: { sp: 245, v: 6, n: 100 } });
  assert.equal(n(C.merge(base, doc({ a: { sp: 245, v: 6, n: 90 } }), doc({ a: { sp: 245, v: 6, n: 101 } }))), 91);
  assert.equal(n(C.merge(doc({ a: { sp: 245, v: 6, n: 2 } }), doc({ a: { sp: 245, v: 6, n: 0 } }), doc({ a: { sp: 245, v: 6, n: 1 } }))), 0);
});
test('appareils reliés de nouveau : la même chasse n\'est pas comptée deux fois', () => {
  assert.equal(n(C.merge(null, doc({ a: { sp: 245, v: 6, n: 100 } }), doc({ a: { sp: 245, v: 6, n: 104 } }))), 104);
});
test('chasse supprimée : elle disparaît aussi de l\'autre appareil', () => {
  const base = doc({ a: { sp: 245, v: 6, n: 100 } });
  assert.equal(C.merge(base, doc(null), base).tracking.chasses, undefined);
});
test('compteur : jamais négatif, saisie nettoyée', () => {
  const h = { n: 0 };
  H.bump(h, -1); assert.equal(h.n, 0);
  H.bump(h, 1); H.bump(h, 1); assert.equal(h.n, 2);
  assert.equal(H.cleanCount('1 247'), 1247);
  assert.equal(H.cleanCount('abc'), null);
  assert.equal(H.cleanCount('-5'), null);
});
test('cris à utiliser selon le jeu, avec repli si le Pokémon manque', () => {
  assert.deepEqual(H.crySets(2), ['oa']);
  assert.deepEqual(H.crySets(4), ['dp']);
  assert.deepEqual(H.crySets(5), ['dp', 'nb']);
  assert.ok(H.crySets(9).includes('home'));
});
