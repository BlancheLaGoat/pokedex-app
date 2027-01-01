// Reconnaissance des cris de Pokémon dans le son du jeu (aucun accès à l'écran ni au micro, testé dans test/cry.test.js).
// Chaque cri est résumé en « empreinte » : l'énergie de 40 bandes de fréquence, 62 fois par seconde.
// On compare sans arrêt la fin du son entendu à toutes les empreintes ; le volume n'a pas d'importance.
(function () {
  const SR = 16000, N = 1024, HOP = 256, BANDS = 40;
  const LENS = [12, 18, 24, 32]; // durées comparées, en pas de 16 ms ; un cri long est reconnu sur son début
  const MAX_LEN = 250; // 4 s, pour un son enregistré par le joueur
  const EPS = 0.1; // part de l'énergie moyenne en dessous de laquelle une bande compte comme vide : la musique remplit les silences du cri
  const SETTLE = 24; // pas attendus après le premier dépassement (0,4 s) : le début d'un cri ressemble souvent à un autre Pokémon
  // Note d'un cri = ressemblance + avance sur le 6e Pokémon le plus ressemblant : une musique ressemble un peu à tout le monde,
  // un cri à un seul Pokémon (et sa famille). Réglé sur une heure de Pokémon Cristal et des extraits de chaque génération.
  const THRESHOLD = 1;
  const RANK = 6;
  const SOUND_THRESHOLD = 0.82; // son enregistré : sur Cristal, les rencontres font au moins 0,84 (micro simulé) et le reste au plus 0,80
  const BEEPS = { 270: 0.3 }; // Nénupiot : son cri ressemble aux bips des menus, il lui faut une meilleure note
  const DEAF = 0.8; // secondes ignorées après le cri d'un autre Pokémon : sa fin peut ressembler à la cible
  const MAGIC = 0x31595243; // « CRY1 »

  const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N));
  const sin = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin(2 * Math.PI * i / N));
  const rev = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 1, k = N >> 1; b < N; b <<= 1, k >>= 1) if (i & b) r |= k; return r; });
  // bandes de 200 à 5200 Hz, régulières à l'oreille
  const edge = Array.from({ length: BANDS + 1 }, (_, i) => 200 * Math.pow(26, i / BANDS));
  const filters = edge.slice(0, -1).map((a, i) => {
    const b = edge[i + 1], mid = Math.sqrt(a * b), w = [];
    for (let k = 1; k < N / 2; k++) { const g = 1 - Math.abs(Math.log(k * SR / N / mid)) / Math.log(b / a); if (g > 0) w.push([k, g]); }
    if (!w.length) w.push([Math.round(mid * N / SR), 1]);
    return w;
  });
  const re = new Float64Array(N), im = new Float64Array(N);
  function bands(x, at, out, o) {
    for (let i = 0; i < N; i++) { re[rev[i]] = x[at + i] * hann[i]; im[i] = 0; }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let s = 0; s < N; s += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = s + j, b = a + half;
        const tr = re[b] * cos[k] + im[b] * sin[k], ti = im[b] * cos[k] - re[b] * sin[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    for (let b = 0; b < BANDS; b++) { let e = 0; for (const [k, g] of filters[b]) e += g * (re[k] * re[k] + im[k] * im[k]); out[o + b] = e; }
  }
  // énergies -> vecteur centré de longueur 1 ; false si c'est du silence
  function normalise(E, from, n, out) {
    let ref = 0;
    for (let i = 0; i < n; i++) ref += E[from + i];
    ref /= n;
    if (!(ref > 1e-7)) return false;
    let mean = 0, sq = 0;
    for (let i = 0; i < n; i++) mean += (out[i] = Math.log(E[from + i] / ref + EPS));
    mean /= n;
    for (let i = 0; i < n; i++) { out[i] -= mean; sq += out[i] * out[i]; }
    const k = 1 / Math.sqrt(sq || 1);
    for (let i = 0; i < n; i++) out[i] *= k;
    return true;
  }

  // pcm : le cri seul, à 16 kHz
  function fingerprint(pcm) {
    let top = 0;
    for (const s of pcm) top = Math.max(top, Math.abs(s));
    let a = 0, b = pcm.length;
    while (a < b && Math.abs(pcm[a]) <= top * 0.02) a++;
    while (b > a && Math.abs(pcm[b - 1]) <= top * 0.02) b--;
    if (b - a < HOP) throw new Error('cri vide');
    const frames = Math.round((b - a) / HOP);
    const len = LENS.filter((l) => l <= frames).pop() || LENS[0];
    return print(pcm, a, len);
  }
  // empreinte de len pas à partir de l'échantillon a
  function print(pcm, a, len) {
    const x = new Float32Array(N + len * HOP);
    x.set(pcm.subarray(a, Math.min(pcm.length, a + len * HOP + N / 2)), N / 2);
    const E = new Float64Array(len * BANDS), v = new Float64Array(len * BANDS);
    for (let f = 0; f < len; f++) bands(x, f * HOP, E, f * BANDS);
    if (!normalise(E, 0, E.length, v)) throw new Error('silence');
    let m = 0;
    for (const s of v) m = Math.max(m, Math.abs(s));
    return { len, data: Int8Array.from(v, (s) => Math.round(s / m * 127)) };
  }
  // son enregistré par le joueur : on garde tout le passage (0,5 à 4 s)
  function soundprint(pcm) {
    const len = Math.min(MAX_LEN, Math.floor(pcm.length / HOP));
    if (len < 31) throw new Error('son trop court');
    return print(pcm, 0, len);
  }
  // où commence le son intéressant ? Là où le son change le plus entre la seconde d'avant et celle d'après. sec : durée à garder
  function suggestStart(pcm, sec) {
    const n = Math.floor((pcm.length - N) / HOP), W = Math.round(SR / HOP);
    if (n < 2 * W) return 0;
    const E = new Float64Array(n * BANDS);
    for (let f = 0; f < n; f++) { bands(pcm, f * HOP, E, f * BANDS); for (let b = 0; b < BANDS; b++) E[f * BANDS + b] = Math.log(E[f * BANDS + b] + 1e-3); }
    let at = 0, max = -1;
    for (let f = W; f + W <= n && (f * HOP) / SR + sec <= pcm.length / SR + 0.01; f++) {
      let d = 0;
      for (let b = 0; b < BANDS; b++) { let u = 0, v = 0; for (let k = 0; k < W; k++) { u += E[(f - 1 - k) * BANDS + b]; v += E[(f + k) * BANDS + b]; } d += Math.abs(u - v); }
      if (d > max) { max = d; at = f; }
    }
    return at * HOP / SR;
  }

  function pack(set) {
    let size = 6;
    for (const f of set.values()) size += 3 + f.data.length;
    const buf = new ArrayBuffer(size), d = new DataView(buf);
    d.setUint32(0, MAGIC, true); d.setUint16(4, set.size, true);
    let o = 6;
    for (const [id, f] of set) { d.setUint16(o, id, true); d.setUint8(o + 2, f.len); new Int8Array(buf, o + 3, f.data.length).set(f.data); o += 3 + f.data.length; }
    return buf;
  }
  function unpack(buf) {
    const bad = () => { throw new Error('fichier d\'empreintes illisible'); };
    const d = new DataView(buf), out = new Map();
    if (buf.byteLength < 6 || d.getUint32(0, true) !== MAGIC) bad();
    let o = 6;
    for (let i = d.getUint16(4, true); i > 0; i--) {
      if (o + 3 > buf.byteLength) bad();
      const id = d.getUint16(o, true), len = d.getUint8(o + 2), n = len * BANDS;
      if (!len || len > MAX_LEN || o + 3 + n > buf.byteLength) bad();
      out.set(id, { len, data: new Int8Array(buf.slice(o + 3, o + 3 + n)) });
      o += 3 + n;
    }
    if (o !== buf.byteLength) bad();
    return out;
  }

  // mode 'any' : n'importe quel cri ; 'one' : seulement celui de target ;
  // 'sound' : le son enregistré par le joueur (set ne contient que lui). pause : secondes sans nouveau +1 après un +1.
  // push(son) renvoie les cris reconnus : [{ id, score, like, t }] : note, ressemblance (0 à 1), secondes depuis le début.
  function createDetector({ set, mode = 'any', target = null, pause = 8, threshold = mode === 'sound' ? SOUND_THRESHOLD : THRESHOLD, onScore = null }) {
    const lens = [...new Set([...set.values()].map((f) => f.len))];
    const groups = lens.map((len) => {
      const list = [...set].filter(([, f]) => f.len === len), n = len * BANDS;
      const T = new Float32Array(list.length * n);
      list.forEach(([, f], i) => { let sq = 0; for (const s of f.data) sq += s * s; const k = 1 / Math.sqrt(sq); for (let j = 0; j < n; j++) T[i * n + j] = f.data[j] * k; });
      return { len, n, ids: list.map(([id]) => id), T, w: new Float64Array(n) };
    });
    const one = mode === 'one';
    const KEEP = Math.max(...lens), CAP = KEEP * 8;
    const E = new Float64Array(CAP * BANDS); // dernières bandes calculées, recopiées au début quand c'est plein
    const inp = new Float32Array(N);
    let fill = 0, rows = 0, hop = 0, best = null, bestHop = 0, wait = 0, until = -1;

    function frame() {
      if (rows === CAP) { E.copyWithin(0, (CAP - KEEP) * BANDS); rows = KEEP; }
      bands(inp, 0, E, rows * BANDS);
      rows++; hop++;
      let id = null, like = -1;
      const top = new Array(RANK).fill(0);
      for (const g of groups) {
        if (rows < g.len || !normalise(E, (rows - g.len) * BANDS, g.n, g.w)) continue;
        for (let i = 0, p = 0; i < g.ids.length; i++) {
          let s = 0;
          for (let j = 0; j < g.n; j++) s += g.T[p++] * g.w[j];
          if (s > like) { like = s; id = g.ids[i]; }
          if (s > top[RANK - 1]) { let k = RANK - 1; for (; k > 0 && top[k - 1] < s; k--) top[k] = top[k - 1]; top[k] = s; }
        }
      }
      const score = mode === 'sound' ? like : 2 * like - top[RANK - 1] - (BEEPS[id] || 0);
      if (onScore) onScore(hop * HOP / SR, id, score);
      return score >= threshold ? { id, score, like } : null;
    }
    function step() {
      const r = frame();
      if (hop <= until) return null;
      if (r && (!best || r.score > best.score)) { best = { ...r, t: hop * HOP / SR }; bestHop = hop; }
      if (!best || ++wait <= SETTLE) return null;
      const hit = best, other = one && hit.id !== target;
      best = null; wait = 0; until = bestHop + Math.round((other ? DEAF : pause) * SR / HOP);
      return other ? null : hit;
    }
    return {
      push(pcm) {
        const hits = [];
        for (let i = 0; i < pcm.length;) {
          const k = Math.min(N - fill, pcm.length - i);
          inp.set(pcm.subarray(i, i + k), fill); fill += k; i += k;
          if (fill < N) break;
          const r = step();
          if (r) hits.push(r);
          inp.copyWithin(0, HOP); fill = N - HOP;
        }
        return hits;
      },
    };
  }

  const CryCore = { SR, fingerprint, soundprint, suggestStart, pack, unpack, createDetector };
  if (typeof module !== 'undefined') module.exports = CryCore; else window.CryCore = CryCore;
})();
