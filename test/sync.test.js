// Lancer : npm test
const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/sync-core.js');

const save = (tracking, teams = [], tools) => ({ tracking, settings: { battle: { teams }, ...(tools ? { tools } : {}) } });
const doc = (...a) => C.extract(save(...a));
const team = (id, name, ...mons) => ({ id, name, mvg: 25, mons: [...mons, ...Array(6 - mons.length).fill(null)] });

test('première liaison : les deux suivis s\'additionnent', () => {
  const pc = doc({ 8: { 1: { c: 1 }, 4: { c: 1, s: 1 } } }, [team('a', 'PC', { sid: 1 })]);
  const tel = doc({ 8: { 4: { c: 1, b: 'poke-ball' }, 7: { c: 1 } }, 9: { 25: { c: 1 } } }, [team('b', 'Tel', { sid: 2 })]);
  const m = C.merge(null, pc, tel);
  assert.deepStrictEqual(m.tracking, { 8: { 1: { c: 1 }, 4: { c: 1, s: 1, b: 'poke-ball' }, 7: { c: 1 } }, 9: { 25: { c: 1 } } });
  assert.deepStrictEqual(m.order, ['a', 'b']);
});

test('changements des deux côtés hors ligne : tout est gardé, décocher aussi', () => {
  const base = doc({ 8: { 1: { c: 1 }, 2: { c: 1 } } });
  const pc = doc({ 8: { 2: { c: 1 }, 3: { c: 1 } } }); // 1 décoché, 3 coché
  const tel = doc({ 8: { 1: { c: 1 }, 2: { c: 1, s: 1 } } }); // 2 devient shiny
  const want = { 8: { 2: { c: 1, s: 1 }, 3: { c: 1 } } };
  assert.deepStrictEqual(C.merge(base, pc, tel).tracking, want);
  assert.deepStrictEqual(C.merge(base, tel, pc).tracking, want);
});

test('la fusion ne modifie pas ses entrées', () => {
  const pc = doc({ 8: { 4: { c: 1 } } }), tel = doc({ 8: { 4: { s: 1 } } });
  const a = JSON.stringify([pc, tel]);
  assert.deepStrictEqual(C.merge(null, pc, tel).tracking[8][4], { c: 1, s: 1 });
  assert.strictEqual(JSON.stringify([pc, tel]), a);
});

test('réinitialiser un jeu le vide aussi sur l\'autre appareil', () => {
  const base = doc({ 8: { 1: { c: 1 }, 2: { c: 1 } }, 9: { 1: { c: 1 } } });
  assert.deepStrictEqual(C.merge(base, doc({ 9: { 1: { c: 1 } } }), base).tracking, { 9: { 1: { c: 1 } } });
});

test('équipes : Pokémon différents modifiés de chaque côté, équipe supprimée', () => {
  const base = doc({}, [team('a', 'A', { sid: 1 }, { sid: 2 }), team('b', 'B', { sid: 3 })]);
  const pc = doc({}, [team('a', 'A', { sid: 10 }, { sid: 2 })]);
  const tel = doc({}, [team('a', 'A', { sid: 1 }, { sid: 20 }), team('b', 'B', { sid: 3 })]);
  const m = C.merge(base, pc, tel);
  assert.deepStrictEqual(m.order, ['a']);
  assert.deepStrictEqual(m.teams.a.mons.slice(0, 2), [{ sid: 10 }, { sid: 20 }]);
});

test('appliquer puis relire donne le même suivi, sans toucher aux réglages de l\'appareil', () => {
  const s = save({ 8: { 1: { c: 1 } } }, [team('z', 'Mon équipe')], { tool: 'honey', honey: {} });
  s.settings.view = { type: 'global' };
  const d = C.merge(null, C.extract(s), doc({ 9: { 5: { c: 1 } } }, [team('a', 'A', { sid: 1 })], { tidDP: 12345, honey: { 3: 1000 } }));
  C.apply(s, d);
  assert.deepStrictEqual(C.extract(s), d);
  assert.strictEqual(s.settings.tools.tool, 'honey');
  assert.deepStrictEqual(s.settings.view, { type: 'global' });
  assert.deepStrictEqual(s.settings.battle.teams.map((t) => t.id), ['a']); // l'équipe vide créée d'office disparaît
});

test('code : saisie tolérante, contenu illisible sans le bon code', async () => {
  const code = C.newCode();
  assert.strictEqual(C.parseCode(' ' + C.showCode(code).toLowerCase()), code);
  assert.strictEqual(C.parseCode('ABC'), null);
  const d = doc({ 8: { 1: { c: 1 } } });
  const sealed = await C.seal(code, d);
  assert.deepStrictEqual(await C.open(code, sealed), d);
  await assert.rejects(C.open(C.newCode(), sealed));
  assert.match(await C.roomOf(code), /^[0-9a-f]{64}$/);
});

test('suivi complet : le paquet chiffré tient largement dans la limite du relais', async () => {
  const t = {};
  for (let v = 1; v <= 45; v++) { t[v] = {}; for (let i = 1; i <= 1025; i++) t[v][i] = { c: 1, s: i % 7 ? 0 : 1, b: ['poke-ball', 'ultra-ball', 'dusk-ball'][(i * v) % 3] }; }
  assert.ok((await C.seal(C.newCode(), doc(t))).length < 1_000_000);
});
