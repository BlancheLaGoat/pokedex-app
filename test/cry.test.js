// Reconnaissance des cris, sur des sons fabriqués (réglages mesurés à part sur le vrai son de Pokémon Cristal).
const test = require('node:test');
const assert = require('node:assert');
const K = require('../src/cry-core.js');

let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
// cri : suite de notes propre à chaque numéro
function cry(id, sec = 0.6) {
  const out = new Float32Array(Math.round(sec * K.SR));
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const k = Math.floor(i / K.SR / 0.08);
    const f = 300 + ((id * 7919 + k * k * 977 * (id + 3)) % 2600);
    ph += 2 * Math.PI * f / K.SR;
    out[i] = 0.5 * Math.sign(Math.sin(ph)) * (1 - i / out.length * 0.5);
  }
  return out;
}
function track(sec, events, noise = 0.02) {
  const x = new Float32Array(Math.round(sec * K.SR));
  for (let i = 0; i < x.length; i++) x[i] = (rnd() - 0.5) * 2 * noise;
  for (const [at, id, vol = 1] of events) cry(id).forEach((s, i) => { const j = Math.round(at * K.SR) + i; if (j < x.length) x[j] += s * vol; });
  return x;
}
const set = new Map([1, 2, 3, 4, 5, 6].map((id) => [id, K.fingerprint(cry(id))]));
function listen(pcm, opts, block = 4096) {
  const d = K.createDetector({ set, pause: 3, ...opts }), hits = [];
  for (let i = 0; i < pcm.length; i += block) hits.push(...d.push(pcm.subarray(i, i + block)));
  return hits;
}

test('tous les cris : un +1 par rencontre, avec le bon Pokémon', () => {
  assert.deepEqual(listen(track(12, [[1, 3], [5, 5], [9, 1]]), { mode: 'any' }).map((x) => x.id), [3, 5, 1]);
});
test('un cri qui commence comme un autre : on attend la suite avant de choisir', () => {
  const long = cry(3, 0.6), start = long.slice(0, Math.round(0.2 * K.SR)).map((s) => s + (rnd() - 0.5) * 0.6); // 9 : ressemble au début du 3
  const both = new Map([...set, [9, K.fingerprint(start)]]);
  assert.deepEqual(listen(track(5, [[1, 3]]), { set: both, mode: 'any' }).map((x) => x.id), [3]);
});
test('pause : le cri de ton propre Pokémon juste après ne compte pas', () => {
  const pcm = track(12, [[1, 3], [3, 2], [7, 4], [9, 2]]);
  assert.deepEqual(listen(pcm, { mode: 'any' }).map((x) => x.id), [3, 4]);
});
test('un Pokémon précis : les autres cris ne comptent pas et ne bloquent rien', () => {
  assert.deepEqual(listen(track(12, [[1, 3], [2, 4], [6, 5], [8, 4]]), { mode: 'one', target: 4 }).map((x) => x.id), [4, 4]);
});
test('un Pokémon précis : la fin du cri d\'un autre, même ressemblante, ne compte pas', () => {
  assert.deepEqual(listen(track(6, [[1, 3], [1.6, 4]]), { mode: 'one', target: 4 }), []);
});
test('silence et bruit seul : aucun +1', () => {
  assert.deepEqual(listen(new Float32Array(K.SR * 4), { mode: 'any' }), []);
  assert.deepEqual(listen(track(10, [], 0.3), { mode: 'any' }), []);
});
test('le volume et la taille des blocs ne changent rien', () => {
  const quiet = track(6, [[1, 3, 0.02]], 0.0002);
  assert.deepEqual(listen(quiet, { mode: 'any' }).map((x) => x.id), [3]);
  assert.deepEqual(listen(quiet, { mode: 'any' }, 333), listen(quiet, { mode: 'any' }, 4096));
});
test('empreintes : écrire puis relire donne la même chose', () => {
  const back = K.unpack(K.pack(set));
  assert.deepEqual([...back.keys()], [...set.keys()]);
  assert.deepEqual(back.get(3), set.get(3));
});
test('fichier d\'empreintes abîmé : refusé', () => {
  assert.throws(() => K.unpack(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer), /empreintes/);
  assert.throws(() => K.unpack(K.pack(set).slice(0, -5)), /empreintes/);
});
