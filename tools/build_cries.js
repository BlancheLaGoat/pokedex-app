// Empreintes des cris (data/cries/*.b64), à partir des fichiers de Poképédia rangés par génération.
// Lancer : node tools/build_cries.js <dossier de cache> [jeu de cris…]   (il faut ffmpeg ; les sons restent dans le cache)
// Un cri absent ou illisible est remplacé par celui de la source suivante.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const K = require('../src/cry-core.js');

const SETS = { // sources dans l'ordre, dernier Pokémon de la génération
  rb: [['rb', 'oa', 'rs'], 151], oa: [['oa', 'rs'], 251], rs: [['rs', 'legacy'], 386], dp: [['dp', 'legacy'], 493], nb: [['nb'], 649], xy: [['xy', 'latest'], 721], home: [['home', 'ev', 'latest'], 1025],
};
const POKEAPI = ['legacy', 'latest']; // dossiers du dépôt PokeAPI/cries
const [, , cache, ...only] = process.argv;
if (!cache) throw new Error('dossier de cache manquant');
const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; generic-client)' };

let index = null;
async function pokepedia() { // adresse de chaque fichier « Cri 0025 DP.ogg »
  const out = {};
  for (let next = {}; next;) {
    const q = new URLSearchParams({ action: 'query', list: 'allimages', aiprefix: 'Cri ', ailimit: '500', aiprop: 'url', format: 'json', ...next });
    const d = await (await fetch('https://www.pokepedia.fr/api.php?' + q, { headers })).json();
    for (const f of d.query.allimages) { const m = /^Cri_(\d{3,4})_([A-Z]+)\.ogg$/.exec(f.name); if (m) out[m[2].toLowerCase() + '/' + +m[1]] = f.url; }
    next = d.continue || null;
  }
  return out;
}
async function file(src, id) {
  const f = path.join(cache, src, id + '.ogg');
  if (fs.existsSync(f)) return f;
  if (!POKEAPI.includes(src) && !index) index = pokepedia();
  const url = POKEAPI.includes(src) ? `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/${src}/${id}.ogg` : (await index)[src + '/' + id];
  if (!url) return null;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(url + ' : ' + r.status);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  return f;
}
const decode = (f) => new Promise((resolve) => execFile('ffmpeg', ['-nostdin', '-v', 'error', '-i', f, '-ac', '1', '-ar', String(K.SR), '-f', 'f32le', '-'],
  { encoding: 'buffer', maxBuffer: 1e8 }, (e, out) => resolve(e || !out.length ? null : new Float32Array(new Uint8Array(out).buffer))));

(async () => {
  for (const name of only.length ? only : Object.keys(SETS)) {
    const [sources, last] = SETS[name], found = new Map(), replaced = [], ids = Array.from({ length: last }, (_, i) => i + 1);
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (ids.length) {
        const id = ids.shift();
        for (const src of sources) {
          const f = await file(src, id), pcm = f && await decode(f);
          if (!pcm) continue;
          found.set(id, K.fingerprint(pcm));
          if (src !== sources[0]) replaced.push(id);
          break;
        }
      }
    }));
    const set = new Map([...found].sort((a, b) => a[0] - b[0]));
    const out = path.join(__dirname, '..', 'data', 'cries', name + '.b64');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(K.pack(set)).toString('base64'));
    const none = name === 'nb' ? [] : Array.from({ length: last }, (_, i) => i + 1).filter((i) => !set.has(i));
    console.log(`${name} : ${set.size} cris, ${Math.round(fs.statSync(out).size / 1024)} Ko, remplacés ${replaced.sort((a, b) => a - b).join(' ') || 'aucun'}, manquants ${none.join(' ') || 'aucun'}`);
  }
})();
