// Chasse shiny par la caméra : reconnaît un écran du jeu montré une fois par le joueur (aucun accès à la page, testé dans test/eye.test.js).
// Une image est réduite à W×H points de couleur, sans sa luminosité ni son contraste ; deux images se comparent par corrélation.
(function () {
  const W = 32, H = 20, C = 3, SIZE = W * H * C;
  const SHIFT = 1; // points de décalage acceptés, si le téléphone bouge un peu
  const THRESHOLD = 0.85, GAP = 0.1; // reconnu au-dessus du seuil ; disparu en dessous de seuil - GAP
  const FRAMES = 2; // images de suite pour confirmer

  // px : RGBA de W×H points → empreinte (Int8Array)
  function eyeprint(px) {
    const v = new Float64Array(SIZE);
    let m = 0, max = 0, dev = 0;
    for (let i = 0, k = 0; i < px.length; i += 4) for (let c = 0; c < C; c++) { v[k] = px[i + c]; m += v[k++]; }
    m /= SIZE;
    for (let k = 0; k < SIZE; k++) { v[k] -= m; max = Math.max(max, Math.abs(v[k])); dev += v[k] * v[k]; }
    if (Math.sqrt(dev / SIZE) < 12) throw new Error('image unie');
    return Int8Array.from(v, (x) => Math.round(x / max * 127));
  }
  // ressemblance de -1 à 1, au meilleur décalage
  function compare(a, b) {
    let best = -1;
    for (let dy = -SHIFT; dy <= SHIFT; dy++) for (let dx = -SHIFT; dx <= SHIFT; dx++) {
      let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
      for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(W, W - dx); x++) {
        const i = (y * W + x) * C, j = ((y + dy) * W + x + dx) * C;
        for (let c = 0; c < C; c++) { const p = a[i + c], q = b[j + c]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
      }
      const d = (aa - sa * sa / n) * (bb - sb * sb / n);
      if (d > 0) best = Math.max(best, (ab - sa * sb / n) / Math.sqrt(d));
    }
    return best;
  }
  // push(px, t) → { score, hit } ; hit une fois par apparition de l'écran appris
  function createWatcher({ ref, pause = 8, threshold = THRESHOLD }) {
    let armed = false, run = 0, until = -Infinity;
    return {
      push(px, t) {
        let score = -1;
        try { score = compare(ref, eyeprint(px)); } catch { /* écran noir ou uni : pas l'écran appris */ }
        const want = armed ? score >= threshold : score < threshold - GAP;
        run = want ? run + 1 : 0;
        if (run < FRAMES) return { score, hit: false };
        run = 0;
        armed = !armed;
        const hit = !armed && t >= until;
        if (hit) until = t + pause;
        return { score, hit };
      },
    };
  }
  const toText = (p) => btoa(String.fromCharCode(...new Uint8Array(p.buffer, p.byteOffset, p.length)));
  function fromText(t) {
    const p = Int8Array.from(atob(t), (c) => c.charCodeAt(0));
    if (p.length !== SIZE) throw new Error('image apprise illisible');
    return p;
  }

  const EyeCore = { W, H, THRESHOLD, eyeprint, compare, createWatcher, toText, fromText };
  if (typeof module !== 'undefined') module.exports = EyeCore; else window.EyeCore = EyeCore;
})();
