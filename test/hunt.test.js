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

test('mes shiny : chasses terminées et shiny cochés dans le Pokédex, sans doublon, les plus récents d\'abord', () => {
  const tracking = {
    15: { 19: { c: 1, s: 1 }, 25: { c: 1 }, 130: { c: 1, s: 1 }, f10101: { s: 1 } },
    6: { 245: { c: 1, s: 1 } },
    chasses: { a: { sp: 19, v: 15, n: 812, done: 1, at: 2000 }, b: { sp: 245, v: 6, n: 40, done: 1, at: 3000 }, c: { sp: 1, v: 15, n: 9 }, d: { sp: 19, v: 15, n: 50, done: 1, at: 1000 } },
  };
  assert.deepEqual(H.shinies(tracking), [
    { id: 'b', key: '245', v: 6, n: 40, at: 3000 },
    { id: 'a', key: '19', v: 15, n: 812, at: 2000 },
    { id: 'd', key: '19', v: 15, n: 50, at: 1000 },
    { key: '130', v: 15 },
    { key: 'f10101', v: 15 },
  ]);
  assert.deepEqual(H.shinies({}), []);
});
test('shiny trouvé puis chasse reprise : la coche du Pokédex suit, sauf si elle était déjà là', () => {
  const x = { sp: 19, v: 15, n: 5 };
  assert.deepEqual(H.finish(x, false, 1234), { c: 1, s: 1 });
  assert.deepEqual(x, { sp: 19, v: 15, n: 5, done: 1, at: 1234, mark: 1 });
  assert.deepEqual(H.resume(x), { s: 0 });
  assert.deepEqual(x, { sp: 19, v: 15, n: 5, done: 0 });
  H.finish(x, true, 1234);
  assert.equal(H.resume(x), null);
});
test('mes shiny : la date et le nombre arrivent sur l\'autre appareil', () => {
  const base = doc({ a: { sp: 19, v: 15, n: 100 } });
  const m = C.merge(base, doc({ a: { sp: 19, v: 15, n: 101, done: 1, at: 5000, mark: 1 } }), base);
  assert.deepEqual(m.tracking.chasses.a, { sp: 19, v: 15, n: 101, done: 1, at: 5000, mark: 1 });
});
