// Comble les « Données manquantes » avec la section « Game locations » des pages Pokémon de Bulbapedia :
//  - Bleu japonais : lieux de capture (data/enc/46.json ; niveaux et taux non indiqués par la source)
//  - Rubis Oméga / Saphir Alpha, Légendes Z-A : Pokémon à échanger, distribués ou impossibles (data/curated/dispo.json)
// Usage : node tools/import_bulba_dispo.js           (relit la copie data/curated/bulba/dispo.tsv)
//         node tools/import_bulba_dispo.js --fetch   (retélécharge les pages)
// À relancer après tools/build_data.py et tools/import_bulba.py.
const fs = require('fs'), path = require('path');
const D = (...p) => path.join(__dirname, '..', 'data', ...p);
const rd = (f) => JSON.parse(fs.readFileSync(D(f), 'utf8'));
const TSV = D('curated/bulba/dispo.tsv');
const core = rd('core.json');
const GAMES = { 25: 'Omega Ruby', 46: 'Blue', 47: 'Legends: Z-A' };

// arguments d'un modèle {{a|b|c=…}} en respectant l'imbrication
function args(s) {
  const out = []; let d = 0, c = '';
  for (let i = 0; i < s.length; i++) {
    const t = s.substr(i, 2);
    if (t === '{{' || t === '[[') { d++; c += t; i++; } else if (t === '}}' || t === ']]') { d--; c += t; i++; } else if (s[i] === '|' && !d) { out.push(c); c = ''; } else c += s[i];
  }
  out.push(c);
  return Object.fromEntries(out.filter((x) => x.includes('=')).map((x) => [x.slice(0, x.indexOf('=')).trim(), x.slice(x.indexOf('=') + 1).trim()]));
}
async function fetchAll() {
  const lines = [], byTitle = {};
  for (const sp of Object.values(core.species)) byTitle[sp.en + ' (Pokémon)'] = sp;
  const titles = Object.keys(byTitle);
  for (let i = 0; i < titles.length; i += 40) {
    const r = await fetch('https://bulbapedia.bulbagarden.net/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=revisions&rvprop=content&rvslots=main&titles=' + encodeURIComponent(titles.slice(i, i + 40).join('|')));
    if (!r.ok) throw new Error('Bulbapedia : HTTP ' + r.status);
    const q = (await r.json()).query;
    const back = Object.fromEntries([...(q.normalized || []), ...(q.redirects || [])].map((x) => [x.to, x.from]));
    for (const p of q.pages) {
      const sp = byTitle[p.title] || byTitle[back[p.title]] || byTitle[back[back[p.title]]];
      if (!sp || p.missing) { console.log('page introuvable : ' + p.title); continue; }
      for (const line of p.revisions[0].slots.main.content.split('\n')) {
        const m = /^\{\{Availability\/(Entry.*)\}\}\s*$/.exec(line);
        if (!m) continue;
        const a = args(m[1]);
        for (const [v, name] of Object.entries(GAMES)) if ([a.v, a.v2].includes(name) && (+v !== 46 || a.ex === '(Japan)')) lines.push([v, sp.id, a.area || ''].join('\t'));
      }
    }
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  fs.writeFileSync(TSV, lines.join('\n') + '\n');
}

const M = { 'old rod': 2, 'good rod': 3, 'super rod': 4, surf: 5 };
const PLACES = { 'cerulean gym': 'cerulean-city', 'viridian forest': 'viridian-forest', 'rock tunnel': 'rock-tunnel', 'mt. moon': 'mt-moon', 'cerulean cave': 'cerulean-cave',
  'seafoam islands': 'seafoam-islands', 'pokémon tower': 'pokemon-tower', "diglett's cave": 'digletts-cave', 'cinnabar island': 'cinnabar-island', 'pallet town': 'pallet-town',
  'viridian city': 'viridian-city', 'cerulean city': 'cerulean-city', 'vermilion city': 'vermilion-city', 'celadon city': 'celadon-city', 'fuchsia city': 'fuchsia-city',
  'indigo plateau': 'indigo-plateau', 'victory road': 'kanto-victory-road-2', 'power plant': 'kanto-power-plant', 'pokémon mansion': 'pokemon-mansion', safari: 'kanto-safari-zone' };
// échanges PNJ de Bleu japonais (Bulbapedia « In-game trade ») : [lieu, Pokémon reçu]
const NPC = [['kanto-route-2', 122], ['kanto-route-5', 60], ['kanto-route-11', 115], ['kanto-route-18', 128], ['cerulean-city', 93], ['vermilion-city', 83], ['cinnabar-island', 75], ['cinnabar-island', 79], ['cinnabar-island', 98]];

async function main() {
  if (process.argv.includes('--fetch') || !fs.existsSync(TSV)) await fetchAll();
  const rows = fs.readFileSync(TSV, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  const locByIdent = {}; for (const [id, l] of Object.entries(core.locations)) locByIdent[l.ident] = +id;
  // --- zone « lieu entier » : celle qui existe, sinon une nouvelle (la source ne donne pas l'étage)
  const FIRST = 95800, newAreas = {}; let next = FIRST;
  const areaOf = (ident) => {
    const l = locByIdent[ident];
    if (!l) throw new Error('lieu inconnu : ' + ident);
    const hit = Object.entries(core.areas).find(([id, a]) => a.l === l && !a.ident);
    if (hit) return +hit[0];
    const made = Object.entries(newAreas).find(([, a]) => a.l === l);
    if (made) return +made[0];
    newAreas[next] = { l, ident: '', fr: core.locations[l].fr };
    return next++;
  };
  // --- Bleu japonais
  const red = rd('enc/44.json'), old = rd('enc/46.json'), enc = {};
  for (const [p, l] of Object.entries(old)) { const k = l.filter((e) => e[0] === 1300); if (k.length) enc[p] = k; } // Casino : déjà connu
  const add = (p, e) => { const l = (enc[p] = enc[p] || []); if (!l.some((x) => x[0] === e[0] && x[1] === e[1])) l.push(e); };
  for (const [v, sid, area] of rows) {
    if (v !== '46' || sid === '151') continue; // Mew : événement (gen1.json)
    for (const part of area.split(/<br\s*\/?>/)) {
      if (!part.trim() || /Evolution\|Evolve|In-game trade|\[\[Trade\]\]/.test(part)) continue;
      if (/Received|First partner|Only one|Only two|Fossil|Old Amber|salesman/i.test(part)) { // cadeaux et Pokémon fixes : comme dans Rouge japonais
        const l = (red[sid] || []).filter((e) => [18, 20, 21].includes(e[1]) && e[0] !== 1300);
        if (!l.length) throw new Error('cadeau inconnu ' + sid + ' ' + part);
        l.forEach((e) => add(sid, e)); continue;
      }
      if (/Game Corner/.test(part) && !(enc[sid] || []).length) throw new Error('Casino ' + sid);
      const low = part.toLowerCase();
      const meth = /\(two\)/i.test(part) ? 20 : M[Object.keys(M).find((k) => low.includes(k))] || 1;
      const places = [];
      for (const m of part.matchAll(/\{\{rtn?\|(\d+)\|/g)) places.push('kanto-' + ([19, 20, 21].includes(+m[1]) ? 'sea-' : '') + 'route-' + m[1]);
      for (const m of part.matchAll(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]|\{\{(?:ka|FB\|Kanto)\|([^}|]*)\}\}|\{\{(safari)\|/g)) {
        const n = (m[1] || m[2] || m[3]).toLowerCase();
        if (PLACES[n]) places.push(PLACES[n]);
        else if (!/^(routes?|super rod|good rod|old rod|.*game corner)$/.test(n)) throw new Error('lieu non reconnu « ' + n + ' » : ' + sid);
      }
      for (const p of places) add(sid, [areaOf(p), meth, [], null, null, null]);
    }
  }
  for (const [loc, sid] of NPC) add(sid, [areaOf(loc), 36, [], null, null, null]);
  fs.writeFileSync(D('enc/46.json'), JSON.stringify(enc));
  // ajout des zones sans réécrire le reste du fichier
  if (Object.keys(newAreas).length) {
    const txt = fs.readFileSync(D('core.json'), 'utf8');
    const ins = Object.entries(newAreas).filter(([id]) => !core.areas[id]).map(([id, a]) => `"${id}":${JSON.stringify(a)},`).join('');
    fs.writeFileSync(D('core.json'), txt.replace('"areas":{', () => '"areas":{' + ins));
  }
  // --- statuts
  const T = { 25: 'Échange avec X / Y, ou transfert par la Banque Pokémon', 47: 'Échange avec un autre joueur (mise à jour 2.0.0 ou plus)' };
  const out = { _info: 'Généré par tools/import_bulba_dispo.js. Sert seulement aux Pokémon sans lieu connu dans le jeu.', 25: {}, 26: '@25', 47: {} };
  for (const [v, sid, area] of rows) {
    if (v === '46') continue;
    const sp = core.species[sid];
    if (!area || /Trade/.test(area)) out[v][sid] = { status: 'transfer', note: T[v] + (/Event/.test(area) ? ' (ou distribution événementielle passée)' : '') };
    else if (/Breed/.test(area)) out[v][sid] = { status: 'event', note: 'Œuf de Manaphy, lui-même distribué par événement ou transféré' };
    else if (/^\[\[#In events|Event/.test(area)) out[v][sid] = { status: 'event', note: 'Distribution événementielle ou transfert' };
    else if (/^Unobtainable/.test(area)) out[v][sid] = { status: 'none', note: sp.fr + (v === '47' ? ' : seulement avec l\'extension Méga-Dimension' : ' : impossible à obtenir') };
  }
  fs.writeFileSync(D('curated/dispo.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('Bleu japonais : ' + Object.keys(enc).length + ' Pokémon ; ' + Object.keys(newAreas).length + ' zones ; statuts ROSA ' + Object.keys(out[25]).length + ', Z-A ' + Object.keys(out[47]).length);
}
main();
