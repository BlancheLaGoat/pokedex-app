// Chasse shiny : rencontre reconnue dans le texte lu à l'écran.
const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/text-core.js');
const names = new Map([[19, ['Rattata', 'Rattata']], [167, ['Mimigal', 'Spinarak']], [13, ['Aspicot', 'Weedle']], [10, ['Chenipan', 'Caterpie']], [396, ['Étourmi', 'Starly']], [122, ['M. Mime', 'Mr. Mime']], [120, ['Stari', 'Staryu']], [151, ['Mew', 'Mew']], [150, ['Mewtwo', 'Mewtwo']]]);
// textes lus toutes les 0,5 s
const play = (texts, o) => { const r = T.createReader({ names, mode: 'any', ...o }); return texts.map((x, i) => r.push(x, i / 2)).filter((h) => h && !h.more).map((h) => h.id); };
const gap = Array(12).fill('');

test('texte : phrases de rencontre, en anglais et en français', () => {
  for (const [txt, id] of [['a — Wild WEEDLE appeared?', 13], ['A wild Starly appeared!', 396], ['You encountered a wild Starly!', 396], ['Un Étourmi sauvage apparaît !', 396],
    ['ETOURMI sauvage apparait!', 396], ['Vous rencontrez un Chenipan sauvage !', 10], ['LE — Wild CATERFIE appeared®', 10], ['A wild Mr. Mime appeared!', 122], ['A wild Mewtwo appeared!', 150], ['A wild Mew appeared!', 151]]) assert.deepEqual(play([txt, txt]), [id], txt);
});
test('texte : les autres phrases ne comptent pas', () => {
  for (const txt of ['New POKEDEX data will be added for CATERPIE', 'The wild Starly used Tackle!', 'Starly sauvage utilise Charge !', 'Repels weak wild POKEMON for 250 steps.', 'Lass Madeline sent out Starly!', 'Go! Starly!', '~ -- a | 4']) assert.deepEqual(play([txt, txt]), [], txt);
});
test('texte : une phrase qui reste ou s\'écrit peu à peu compte une fois, la suivante recompte', () => {
  assert.deepEqual(play(['You en', 'You encountered a wi', 'You encountered a wild', 'You encountered a wild Star', 'You encountered a wild Starly!', '', 'You encountered a wild Starly!', ...gap, 'Wild WEEDLE appeared!', 'Wild WEEDLE appeared!']).length, 2);
});
test('texte : avec une cible, seul ce Pokémon compte', () => {
  const s = ['Wild WEEDLE appeared!', ...gap, 'You encountered a wild', 'You encountered a wild Starly!', 'You encountered a wild Starly!', ...gap, 'Wild CATERPIE appeared!'];
  assert.deepEqual(play(s, { mode: 'one', target: 396 }), [396]);
  assert.deepEqual(play(['A wild Mewtwo appeared!'], { mode: 'one', target: 151 }), []);
});
test('texte : nom illisible, compté en mode « tous » seulement', () => {
  assert.deepEqual(play(['A wild x#~q appeared!']), [null]);
  assert.deepEqual(play(['A wild x#~q appeared!'], { mode: 'one', target: 13 }), []);
});
test('texte : légendaire annoncé sans « sauvage », compté seulement si c\'est la cible', () => {
  assert.deepEqual(play(['Mewtwo appeared!'], { mode: 'one', target: 150 }), [150]);
  assert.deepEqual(play(['Mewtwo apparaît !'], { mode: 'one', target: 150 }), [150]);
  assert.deepEqual(play(['Mewtwo appeared!'], { mode: 'one', target: 13 }), []);
  assert.deepEqual(play(['Go! Mewtwo!'], { mode: 'one', target: 150 }), []);
});
test('image : bords noirs autour du jeu ignorés, et la zone ne rétrécit jamais', () => {
  const w = 10, h = 8, px = new Uint8ClampedArray(w * h * 4);
  const light = (x, y) => px.fill(200, (y * w + x) * 4, (y * w + x) * 4 + 3);
  assert.equal(T.grow(null, px, w, h), null); // écran noir : rien à lire
  light(3, 1); light(6, 7);
  const box = T.grow(null, px, w, h);
  assert.deepEqual(box, { x0: 0.3, y0: 0.125, x1: 0.7, y1: 1 });
  px.fill(0); light(4, 4);
  assert.deepEqual(T.grow(box, px, w, h), box);
});
test('image : la barre de titre de la fenêtre ne compte pas comme du jeu en largeur', () => {
  const w = 10, h = 20, px = new Uint8ClampedArray(w * h * 4);
  px.fill(255, 0, w * 4); // barre de titre, toute la largeur
  px.fill(200, (10 * w + 4) * 4, (10 * w + 6) * 4);
  const box = T.grow(null, px, w, h);
  assert.deepEqual([box.x0, box.x1], [0.4, 0.6]);
});
test('texte : un nom en train de s\'écrire n\'est pas pris pour un autre', () => {
  const typing = ['You encountered a wild Star', 'You encountered a wild Starl', 'You encountered a wild Starly!', 'You encountered a wild Starly!'];
  assert.deepEqual(play(typing, { mode: 'one', target: 120 }), []);
  assert.deepEqual(play(typing, { mode: 'one', target: 396 }), [396]);
  assert.deepEqual(play(['You encountered a wild Mew', 'You encountered a wild Mewtwo!'], { mode: 'one', target: 151 }), []);
  // compté tout de suite, le nom arrive ensuite sans recompter
  const r = T.createReader({ names, mode: 'any' });
  assert.deepEqual(typing.map((x, i) => r.push(x, i / 4)).filter(Boolean), [{ id: null }, { id: 396, more: true }]);
});
// image en niveaux de gris dessinée à la main : # = encre
const draw = (rows, ink, paper) => Uint8ClampedArray.from(rows.join('').split('').map((c) => (c === '#' ? ink : paper)));
const show = (g, w) => Array.from({ length: g.length / w }, (_, y) => [...g.slice(y * w, (y + 1) * w)].map((v) => (v ? '.' : '#')).join(''));
test('image : le cadre de la boîte est effacé, les lettres restent en noir sur blanc', () => {
  const rows = ['####################', '#..................#', '#..##..#...........#', '#..#...#...........#', '#..................#', '####################'];
  const want = ['....................', '....................', '...##..#............', '...#...#............', '....................', '....................'];
  assert.deepEqual(show(T.ink(draw(rows, 30, 240), 20, 6), 20), want);
});
test('image : texte clair sur fond sombre retourné en noir sur blanc', () => {
  const rows = ['....................', '...##..#............', '...#...#............', '....................'];
  assert.deepEqual(show(T.ink(draw(rows, 250, 60), 20, 4), 20), rows);
});
test('texte : confusions de la police DS (A lu R, i perdu), vues sur HeartGold', () => {
  for (const mode of ['any', 'one']) assert.deepEqual(play(['R wld RATTATR appeared', 'R wld RRTTRTR appeared!'], { mode, target: 19 }), [19]);
  assert.deepEqual(play(['The wld RRTTRTR usad Tackle!', 'hat wll Crocs do?']), []);
});
test('image : décor chargé sans boîte de texte, rien à lire', () => {
  const w = 200, h = 60, dots = new Uint8ClampedArray(w * h).fill(240);
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) dots[y * w + x] = 10;
  assert.equal(T.ink(dots, w, h), null);
});
test('texte : tous les Pokémon sont reconnus par leur nom, en français et en anglais', () => {
  const species = Object.values(require('../data/core.json').species), all = new Map(species.map((s) => [s.id, [s.fr, s.en]]));
  for (const s of species) for (const txt of ['Un ' + s.fr.toUpperCase() + ' sauvage apparaît !', 'A wild ' + s.en + ' appeared!']) {
    const hit = T.createReader({ names: all, mode: 'one', target: s.id }).push(txt, 0);
    assert.equal(hit && hit.id, s.id, txt);
  }
});
test('texte : « appeared » mal lu, vu sur HeartGold', () => {
  for (const txt of ['A wld SPINRRRK apreared!', 'A wild SPINRRRK appeaned!', 'Un MIMIGAL sauvage apraralt!']) assert.deepEqual(play([txt, txt], { mode: 'one', target: 167 }), [167], txt);
  for (const txt of ['The wild SPINARAK used Appeal!', 'The wild SPINARAK appealed to all', 'MIMIGAL sauvage prépare son attaque !']) assert.deepEqual(play([txt, txt]), [], txt);
});
test('image : petite fenêtre, lettres collées entre elles gardées, traits fins effacés', () => {
  const w = 100, h = 40, g = new Uint8ClampedArray(w * h).fill(240), at = (x, y, l) => g.fill(20, y * w + x, y * w + x + l);
  at(5, 5, 90); // trait du cadre
  for (let y = 15; y < 17; y++) for (let x = 10; x < 70; x += 2) g[y * w + x] = 20; // phrase fine aux lettres collées
  at(10, 17, 60);
  const out = T.ink(g, w, h);
  assert.equal(out[5 * w + 50], 255);
  assert.equal(out[17 * w + 50], 0);
});
test('image : lettres blanches avec une ombre, on lit les lettres et pas l\'ombre (Émeraude)', () => {
  const rows = ['....................', '....................', '....................', '...##..#............', '...#...#............', '....................', '....................', '....................'];
  const g = draw(rows, 250, 110);
  for (let i = 0; i < g.length; i++) if (g[i] === 110 && g[i - 21] === 250) g[i] = 55; // ombre en bas à droite
  g.fill(245, 0, 20); // un peu de décor clair au-dessus de la boîte
  assert.deepEqual(show(T.ink(g, 20, 8), 20), rows);
});
test('texte : autres lectures réelles de HeartGold et Émeraude', () => {
  assert.deepEqual(play(['A wild SPINRRRK apeearaed!'], { mode: 'one', target: 167 }), [167]);
  assert.deepEqual(play(['Mild CATERFIE appeared!'], { mode: 'one', target: 10 }), [10]);
  for (const txt of ['What will Starly do?', 'Starly appeared in the POKEDEX', 'Lass Madeline is about to send out Starly. Will you switch your Pokemon?']) assert.deepEqual(play([txt, txt]), [], txt);
});
