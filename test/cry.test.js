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
test('un son qui ressemble autant à beaucoup de Pokémon est de la musique, pas un cri', () => {
  const near = new Map([11, 12, 13, 14, 15, 16, 17].map((id) => [id, K.fingerprint(cry(3).map((s) => s + (rnd() - 0.5) * 0.5))]));
  assert.deepEqual(listen(track(6, [[1, 3]], 0.3), { set: near, mode: 'any' }), []);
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

// ---- son enregistré par le joueur (ex. la musique de début de combat)
const jingle = (n) => { const out = new Float32Array(2 * K.SR); for (let k = 0; k < 4; k++) out.set(cry(n + k, 0.5), k * 0.5 * K.SR); return out; };
function withJingles(sec, events, noise = 0.05) {
  const x = track(sec, [], noise);
  for (const [at, n, vol = 1] of events) jingle(n).forEach((s, i) => { const j = Math.round(at * K.SR) + i; if (j < x.length) x[j] += s * vol; });
  return x;
}
function hear(pcm, print, opts) {
  const d = K.createDetector({ set: new Map([[0, print]]), mode: 'sound', pause: 3, ...opts }), hits = [];
  for (let i = 0; i < pcm.length; i += 2048) hits.push(...d.push(pcm.subarray(i, i + 2048)));
  return hits;
}
test('son enregistré : +1 à chaque fois qu\'il revient, pas pour les autres sons', () => {
  const print = K.soundprint(withJingles(2, [[0, 20]]));
  const hits = hear(withJingles(24, [[2, 20], [8, 40], [14, 20, 0.4], [19, 60]]), print);
  assert.equal(hits.length, 2);
  assert.ok(Math.abs(hits[0].t - 4) < 0.3 && Math.abs(hits[1].t - 16) < 0.3);
});
test('son enregistré : se garde dans la sauvegarde et se relit', () => {
  const print = K.soundprint(jingle(20));
  assert.deepEqual(K.unpack(K.pack(new Map([[0, print]]))).get(0), print);
});
test('son enregistré : silence ou son trop court refusés', () => {
  assert.throws(() => K.soundprint(new Float32Array(2 * K.SR)), /silence/);
  assert.throws(() => K.soundprint(jingle(20).subarray(0, 0.3 * K.SR)), /court/);
});
test('enregistrement : le passage proposé commence au changement de son', () => {
  const x = withJingles(10, [[0, 70, 0.5], [2, 70, 0.5], [4, 70, 0.5], [6, 20], [8, 24]]);
  assert.ok(Math.abs(K.suggestStart(x, 2) - 6) < 0.4);
});
