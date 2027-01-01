// Reconnaissance des cris de Pokémon dans le son du jeu (aucun accès à l'écran ni au micro, testé dans test/cry.test.js).
// Chaque cri est résumé en « empreinte » : l'énergie de 40 bandes de fréquence, 62 fois par seconde.
// On compare sans arrêt la fin du son entendu à toutes les empreintes ; le volume n'a pas d'importance.
(function () {
  const SR = 16000, N = 1024, HOP = 256, BANDS = 40;
  const LENS = [12, 18, 24, 32]; // durées comparées, en pas de 16 ms ; un cri long est reconnu sur son début
  const EPS = 0.1; // part de l'énergie moyenne en dessous de laquelle une bande compte comme vide : la musique remplit les silences du cri
  const SETTLE = 24; // pas attendus après le premier dépassement (0,4 s) : le début d'un cri ressemble souvent à un autre Pokémon
  const THRESHOLD = 0.63; // réglé sur une heure de son de Pokémon Cristal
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
    const x = new Float32Array(N + len * HOP);
    x.set(pcm.subarray(a, Math.min(b, a + len * HOP + N / 2)), N / 2);
    const E = new Float64Array(len * BANDS), v = new Float64Array(len * BANDS);
    for (let f = 0; f < len; f++) bands(x, f * HOP, E, f * BANDS);
    normalise(E, 0, E.length, v);
    let m = 0;
    for (const s of v) m = Math.max(m, Math.abs(s));
    return { len, data: Int8Array.from(v, (s) => Math.round(s / m * 127)) };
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
      if (!LENS.includes(len) || o + 3 + n > buf.byteLength) bad();
      out.set(id, { len, data: new Int8Array(buf.slice(o + 3, o + 3 + n)) });
      o += 3 + n;
    }
    if (o !== buf.byteLength) bad();
    return out;
  }

  // mode 'any' : n'importe quel cri ; 'one' : seulement celui de target. pause : secondes sans nouveau +1 après un +1.
  // push(son) renvoie les cris reconnus : [{ id, score, t }], t en secondes depuis le début.
  function createDetector({ set, mode = 'any', target = null, pause = 8, threshold = THRESHOLD, onScore = null }) {
    const groups = LENS.map((len) => {
      const list = [...set].filter(([, f]) => f.len === len), n = len * BANDS;
      const T = new Float32Array(list.length * n);
      list.forEach(([, f], i) => { let sq = 0; for (const s of f.data) sq += s * s; const k = 1 / Math.sqrt(sq); for (let j = 0; j < n; j++) T[i * n + j] = f.data[j] * k; });
      return { len, n, ids: list.map(([id]) => id), T, w: new Float64Array(n) };
    }).filter((g) => g.ids.length);
    const one = mode === 'one';
    const KEEP = LENS.at(-1), CAP = KEEP * 8;
    const E = new Float64Array(CAP * BANDS); // dernières bandes calculées, recopiées au début quand c'est plein
    const inp = new Float32Array(N);
    let fill = 0, rows = 0, hop = 0, best = null, bestHop = 0, wait = 0, until = -1;

    function frame() {
      if (rows === CAP) { E.copyWithin(0, (CAP - KEEP) * BANDS); rows = KEEP; }
      bands(inp, 0, E, rows * BANDS);
      rows++; hop++;
      let id = null, score = -1;
      for (const g of groups) {
        if (rows < g.len || !normalise(E, (rows - g.len) * BANDS, g.n, g.w)) continue;
        for (let i = 0, p = 0; i < g.ids.length; i++) {
          let s = 0;
          for (let j = 0; j < g.n; j++) s += g.T[p++] * g.w[j];
          if (s > score) { score = s; id = g.ids[i]; }
        }
      }
      if (onScore) onScore(hop * HOP / SR, id, score);
      return score >= threshold ? { id, score } : null;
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

  const CryCore = { SR, fingerprint, pack, unpack, createDetector };
  if (typeof module !== 'undefined') module.exports = CryCore; else window.CryCore = CryCore;
})();
