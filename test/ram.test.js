// Chasse shiny sur émulateur : rencontres lues dans la mémoire du jeu (valeurs relevées dans Pokémon Cristal).
const test = require('node:test');
const assert = require('node:assert');
const R = require('../src/ram-core.js');
const C = R.identify([...'PM_CRYSTAL\0BYTE\xc0'].map((c) => c.charCodeAt(0)));

// [combat (0 non, 1 sauvage, 2 dresseur), Pokémon ennemi, DV, DV] → octets lus d'un coup par l'appli
function ram([battle, sp, d1 = 0, d2 = 0], game = C) {
  const b = new Array(game.size).fill(0);
  b[game.battle - game.addr] = battle; b[game.species - game.addr] = sp;
  b[game.dvs - game.addr] = d1; b[game.dvs - game.addr + 1] = d2;
  return b;
}
function play(states, opts) {
  const w = R.createWatcher({ game: C, mode: 'any', ...opts });
  return states.flatMap((s) => [s, s, s]).map((s) => w.push(ram(s))).filter(Boolean);
}
const RUN = [[0, 0], [1, 48, 150, 102], [0, 48, 150, 102], [1, 16, 39, 248], [0, 16, 39, 248], [1, 170, 121, 198], [0, 170, 121, 198]];

test('émulateur : +1 par rencontre sauvage, avec le bon Pokémon', () => {
  assert.deepEqual(play(RUN).map((h) => h.id), [48, 16, 170]);
});
test('émulateur : un Pokémon cible ne compte que lui', () => {
  assert.deepEqual(play(RUN, { mode: 'one', target: 16 }).map((h) => h.id), [16]);
});
test('émulateur : les combats de dresseurs ne comptent pas', () => {
  assert.deepEqual(play([[0, 0], [2, 19, 1, 1], [2, 41, 1, 1], [0, 41], [1, 41, 1, 1]]).map((h) => h.id), [41]);
});
test('émulateur : combat déjà commencé au démarrage du suivi, pas compté', () => {
  assert.deepEqual(play([[1, 48, 150, 102], [0, 48], [1, 16]]).map((h) => h.id), [16]);
});
test('émulateur : valeur impossible ou lecture isolée ignorée', () => {
  assert.deepEqual(play([[0, 0], [1, 0], [0, 0], [1, 255]]), []);
  const w = R.createWatcher({ game: C, mode: 'any' });
  assert.deepEqual([[0, 0], [0, 0], [1, 48], [0, 0], [0, 0]].map((s) => w.push(ram(s))).filter(Boolean), []);
});
test('émulateur : shiny reconnu par ses DV', () => {
  assert.deepEqual(play([[0, 0], [1, 130, 0xea, 0xaa], [0, 130], [1, 129, 0x1a, 0xaa]]).map((h) => h.shiny), [true, false]);
});
test('émulateur : jeu reconnu, autre langue ou autre jeu refusés', () => {
  const head = (s) => R.identify([...s.padEnd(16, '\0')].map((c) => c.charCodeAt(0)));
  assert.equal(C.name, 'Cristal');
  assert.equal(head('POKEMON_SLVAAXE').name, 'Argent');
  assert.equal(head('POKEMON_GLDAAUE').name, 'Or');
  assert.equal(head('POKEMON_GLDAAUF'), null);
  assert.equal(head('ZELDA'), null);
});

// ---- échange avec RetroArch
const dgram = require('dgram');
const { readRam } = require('../retroarch.js');
function fakeRetroArch(reply) {
  return new Promise((ok) => { const s = dgram.createSocket('udp4'); s.on('message', (m, from) => { const r = reply(m.toString()); if (r) s.send(r, from.port, from.address); }); s.bind(0, '127.0.0.1', () => ok(s)); });
}
test('RetroArch : mémoire lue, cœur sans mémoire, RetroArch fermé', async () => {
  const s = await fakeRetroArch((q) => (q === 'READ_CORE_MEMORY d206 3' ? 'READ_CORE_MEMORY d206 30 00 FF\n' : q.replace(/ \d+$/, '') + ' -1 no memory map defined\n'));
  const port = s.address().port;
  assert.deepEqual(await readRam(0xd206, 3, { port }), { bytes: [0x30, 0, 0xff] });
  assert.deepEqual(await readRam(0x134, 16, { port }), { error: 'none' });
  await new Promise((r) => s.close(r));
  assert.deepEqual(await readRam(0xd206, 3, { port, timeout: 80 }), { error: 'off' });
});
test('installeur : tous les fichiers chargés par main.js sont inclus', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const files = require('../package.json').build.files;
  for (const [, f] of fs.readFileSync(path.join(root, 'main.js'), 'utf8').matchAll(/require\('\.\/([\w-]+)'\)/g)) assert.ok(files.includes(f + '.js'), f);
});
