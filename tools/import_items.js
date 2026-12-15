/* Objets tenus disponibles dans chaque jeu (listes « Objet » des onglets Équipes et Combat).

Sources :
  - Pokémon Showdown, data/items.ts et data/mods/<jeu>/items.ts : quels objets existent et sont obtenables dans chaque
    jeu (champs gen et isNonstandard ; chaque génération hérite de la suivante). Fichiers lus comme du texte, jamais exécutés.
  - PokeAPI, data/v2/csv : items.csv, item_names.csv (noms français), item_flavor_text.csv (objets ayant un texte dans le
    jeu : retire ceux qu'un jeu de la même génération n'a pas, ex. Orbe Platiné dans Diamant / Perle).
  - Poképédia : noms français des objets propres à la 2e génération, absents de PokeAPI.

Usage : node tools/import_items.js chemin/vers/pokemon-showdown/data chemin/vers/pokeapi/data/v2/csv
Sortie : data/items.json = { items: { identifiant: [nom français, groupe, formes que l'objet permet] }, games: { groupe de versions: [identifiants] } }
  groupe : b = Baie, m = Méga-Gemme, z = Cristal Z, p = Ball, t = DT, o = autre
*/
const fs = require('fs');
const path = require('path');

const [SD, PK] = process.argv.slice(2);
if (!SD || !PK) { console.error('Usage : node tools/import_items.js <showdown/data> <pokeapi/data/v2/csv>'); process.exit(1); }

// groupe de versions -> [génération, mod Showdown propre au jeu, groupe de versions dont on prend les textes]
const GAMES = {
  3: [2], 4: [2], 5: [3, 'gen3rs'], 6: [3], 7: [3, 'gen3frlg'], 8: [4], 9: [4], 10: [4],
  11: [5, 'gen5bw1'], 14: [5], 15: [6, 'gen6xy'], 16: [6], 17: [7, 'gen7sm'], 18: [7], 20: [8], 23: [8, 'gen8bdsp'], 25: [9],
  12: [3, null, 6], 13: [3, null, 6], // Colosseum / XD : pas de textes dans PokeAPI, on prend ceux d'Émeraude
};
const NO_ITEMS = [1, 2, 19, 24]; // 1re génération, Let's Go, Légendes Arceus : pas d'objet tenu
const TEXT_MISSING = { 25: ['heavyball'] }; // texte oublié dans PokeAPI, l'objet est bien dans le jeu
// objets de la 2e génération (Poképédia) et nom générique des lettres
const EXTRA = {
  berry: ['berry', 'Baie'], goldberry: ['gold-berry', 'Baie Dorée'], psncureberry: ['psn-cure-berry', 'Baie Antidot'],
  mintberry: ['mint-berry', 'Baie Menthe'], iceberry: ['ice-berry', 'Baie Gel'], przcureberry: ['prz-cure-berry', 'Baie Antipar'],
  burntberry: ['burnt-berry', 'Baie Brûlure'], bitterberry: ['bitter-berry', 'Baie Amère'], mysteryberry: ['mystery-berry', 'Baie Mystère'],
  miracleberry: ['miracle-berry', 'Baie Miracle'], berserkgene: ['berserk-gene', 'ADN Berzerk'], pinkbow: ['pink-bow', 'Ruban Rose'],
  polkadotbow: ['polkadot-bow', 'Ruban à Pois'], mail: ['mail', 'Lettre'],
};
const ALIAS = { leek: 'stick', prettyfeather: 'prettywing' }; // nom Showdown -> identifiant PokeAPI

function showdown(file) {
  const out = {};
  const txt = fs.readFileSync(path.join(SD, file), 'utf8');
  const re = /^\t(\w+): \{\r?\n([\s\S]*?)^\t\},/gm;
  for (let m; (m = re.exec(txt));) {
    const get = (k) => { const x = m[2].match(new RegExp('^\\t\\t' + k + ': (.*),', 'm')); return x ? x[1].replace(/^["']|["']$/g, '') : undefined; };
    const forms = [...m[2].matchAll(/^\t\t(?:megaStone: \{(.*)\}|forcedForme: "(.*)"),/gm)].flatMap((x) => (x[2] ? [x[2]] : [...x[1].matchAll(/: "([^"]+)"/g)].map((y) => y[1])));
    out[m[1]] = { forms, gen: get('gen'), isNonstandard: get('isNonstandard'), inherit: get('inherit') };
  }
  if (!Object.keys(out).length) throw new Error('aucun objet lu dans ' + file);
  return out;
}
const base = showdown('items.ts');
function itemsOf(gen, mod) {
  const res = {};
  for (const [id, v] of Object.entries(base)) res[id] = { ...v };
  const mods = [];
  for (let g = 8; g >= gen; g--) mods.push('gen' + g);
  if (mod) mods.push(mod);
  for (const name of mods) {
    for (const [id, v] of Object.entries(showdown(`mods/${name}/items.ts`))) {
      res[id] = res[id] || {};
      for (const k of ['gen', 'isNonstandard']) if (v[k] !== undefined) res[id][k] = v[k];
    }
  }
  return Object.entries(res).filter(([, v]) => (!v.isNonstandard || v.isNonstandard === 'null') && (+v.gen || 0) <= gen).map(([id]) => id);
}

const lines = (f) => fs.readFileSync(path.join(PK, f + '.csv'), 'utf8').split(/\r?\n/).slice(1).filter(Boolean);
const key = (s) => s.replace(/--(held|bag)$/, '').replace(/[^a-z0-9]/g, '');
const pk = {}; // clé -> { ident, ids, cat }
for (const l of lines('items')) {
  const [id, ident, cat] = l.split(',');
  const e = pk[key(ident)] || (pk[key(ident)] = { ident: ident.replace(/--(held|bag)$/, ''), ids: [], cat: +cat });
  e.ids.push(id);
}
const fr = {};
for (const l of lines('item_names')) { const m = l.match(/^(\d+),5,"?(.*?)"?$/); if (m) fr[m[1]] = m[2]; }
const texts = {};
for (const l of lines('item_flavor_text')) { const m = l.match(/^(\d+),(\d+),\d+,/); if (m) (texts[m[2]] = texts[m[2]] || new Set()).add(m[1]); }

function group(id, ident, cat) {
  if (/berry$/.test(id)) return 'b';
  if (cat === 44) return 'm';
  if (/iumz$/.test(id)) return 'z';
  if ([33, 34, 39].includes(cat)) return 'p';
  if (/^tr\d\d$/.test(id)) return 't';
  return 'o';
}

// formes obtenues en tenant l'objet (Méga-Évolutions, Primo, Origine, masques d'Ogerpon…) : identifiants de core.json
const core = require('../data/core.json');
const pokeByIdent = new Set(Object.values(core.pokemon).map((p) => p.ident));
const EXTRA_FORMS = { griseousorb: ['Giratina-Origin'] }; // Orbe Platiné : jusqu'à la 8e génération
function formsOf(id) {
  return [...((base[id] || {}).forms || []), ...(EXTRA_FORMS[id] || [])].map((n) => n.toLowerCase().replace(/[^a-z0-9-]/g, ''))
    .map((n) => [n, n + '-mask'].find((x) => pokeByIdent.has(x))).filter(Boolean);
}

const items = {}, games = {};
for (const [vg, [gen, mod, textVg]] of Object.entries(GAMES)) {
  const list = new Set();
  for (const id0 of itemsOf(gen, mod)) {
    const id = ALIAS[id0] || id0;
    if (EXTRA[id]) {
      const [ident, name] = EXTRA[id];
      items[ident] = [name, group(id, ident, 0)];
      list.add(ident);
      continue;
    }
    const e = pk[id];
    if (!e) throw new Error('objet inconnu de PokeAPI : ' + id0);
    const known = texts[textVg || vg]; // aucun texte pour la 2e génération : pas de contrôle
    if (known && !e.ids.some((i) => known.has(i)) && !(TEXT_MISSING[vg] || []).includes(id)) { console.log(`  groupe ${vg} : ${e.ident} retiré (absent du jeu d'après PokeAPI)`); continue; }
    const name = e.ids.map((i) => fr[i]).find(Boolean);
    if (!name) throw new Error('pas de nom français : ' + e.ident);
    const forms = formsOf(id);
    items[e.ident] = [name, group(id, e.ident, e.cat), ...(forms.length ? [forms] : [])];
    list.add(e.ident);
  }
  games[vg] = [...list].sort();
}
for (const vg of NO_ITEMS) games[vg] = [];

const out = path.join(__dirname, '..', 'data', 'items.json');
fs.writeFileSync(out, JSON.stringify({ source: 'Pokémon Showdown (disponibilité par jeu), PokeAPI et Poképédia (noms français)', items, games }));
console.log(Object.keys(items).length, 'objets ;', Object.entries(games).map(([v, l]) => v + ' : ' + l.length).join(', '));
