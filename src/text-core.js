// Chasse shiny : reconnaît une rencontre dans le texte lu à l'écran du jeu (aucun accès à la page, testé dans test/text.test.js).
// Presque tous les jeux écrivent « A wild X appeared! », « You encountered a wild X! », « Un X sauvage apparaît ! »… : rien à régler par jeu.
(function () {
  const GAP = 4; // secondes sans la phrase avant de pouvoir recompter
  // minuscules sans accents ni ponctuation
  const clean = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9♀♂|!]+/g, ' ').trim();
  const WILD = /\b(w[il1|!]{1,2}d|sauvage)\b/; // « wld » : i perdu dans la police DS
  const MEET = /\b(app?ear|encounter|appara|rencontr|surgi)/;

  // nombre de lettres à changer pour passer de a à b
  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }
  // lettres confondues dans les polices des jeux (A et R sur DS, I et L, O et 0…), ramenées à la même
  const same = (s) => s.replace(/r/g, 'a').replace(/[i1]/g, 'l').replace(/0/g, 'o').replace(/5/g, 's').replace(/8/g, 'b');
  const allowed = (n) => (n >= 7 ? 2 : n >= 5 ? 1 : 0); // lettres mal lues acceptées selon la longueur du nom

  // « appeared » ou « apparaît » avec une ou deux lettres mal lues (« apreared »)
  const near = (x, w, max) => Math.abs(x.length - w.length) <= max && distance(same(x), same(w)) <= max;
  const THE_WILD = /\bthe w[il1|!]{1,2}d\b/; // « The wild X used… » : suite du combat, jamais une rencontre
  const isMeeting = (t) => !THE_WILD.test(t) && (MEET.test(t) || t.split(/[ |!]+/).some((x) => near(x, 'appeared', 2) || near(x, 'apparait', 2)));

  const isWild = (t) => WILD.test(t) || t.split(/[ |!]+/).some((x) => near(x, 'wild', 1) || near(x, 'sauvage', 1)); // « Mild »

  // names : id → noms (français, anglais…)
  function createReader({ names, mode, target }) {
    const list = [...names].flatMap(([id, l]) => [...new Set(l.map((n) => clean(n).replace(/[^a-z0-9]/g, '')))].filter(Boolean).map((n) => [id, n]));
    list.sort((a, b) => (b[0] === target) - (a[0] === target) || b[1].length - a[1].length); // à égalité : la cible (Nidoran♂ et ♀ se lisent pareil), puis le nom le plus long (Porygon-Z)
    function find(t) {
      const w = t.split(' ').map((x) => x.replace(/[^a-z0-9]/g, '')).filter(Boolean);
      const words = [...w, ...w.slice(1).map((x, i) => w[i] + x), ...w.slice(2).map((x, i) => w[i] + w[i + 1] + x)]; // « mr mime », « roue de fer »
      let best = null, min = Infinity;
      for (const [id, n] of list) for (const x of words) {
        if (Math.abs(x.length - n.length) > allowed(n.length)) continue;
        if (distance(same(x), same(n)) > allowed(n.length)) continue;
        const score = (distance(same(x), same(n)) + distance(x, n) / 100) / n.length; // à égalité, l'orthographe exacte gagne
        if (score < min) { min = score; best = id; }
      }
      return best;
    }
    let seen = -Infinity, counted = false, named = false, before = '';
    return {
      // push(texte lu, secondes) → null, ou { id } une fois par rencontre (id null si le nom n'est pas encore lisible),
      // puis { id, more: true } si le nom est lu ensuite (ne pas recompter)
      push(text, t) {
        const s = clean(text);
        if (!isMeeting(s)) return null;
        let id = find(s);
        // un légendaire peut être annoncé sans « sauvage » : accepté seulement si c'est la cible
        if (!isWild(s) && !(mode === 'one' && id === target)) return null;
        if (t - seen > GAP) { counted = named = false; before = ''; }
        seen = t;
        // « You encountered a wild Star… » s'écrit lettre par lettre : nom sûr s'il est suivi de « ! » ou lu deux fois de suite
        const sure = !/encounter/.test(s) || /!\W*$/.test(s) || s === before;
        before = s;
        if (!sure) id = null;
        if (counted) { if (named || id == null) return null; named = true; return { id, more: true }; }
        if (mode === 'one' && id !== target) return null;
        counted = true; named = id != null;
        return { id };
      },
    };
  }

  // Zone du jeu dans la fenêtre, sans les bords noirs (fractions de 0 à 1). Elle ne fait que s'agrandir : un écran sombre ne la réduit pas.
  // En largeur, on ignore le haut de la fenêtre : sa barre de titre en prend toute la largeur.
  function grow(box, rgba, w, h) {
    let b = box, top = 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 40) continue;
      if (y / h < 0.12) { top = Math.min(top, y / h); continue; }
      const p = { x0: x / w, y0: y / h, x1: (x + 1) / w, y1: (y + 1) / h };
      b = b ? { x0: Math.min(b.x0, p.x0), y0: Math.min(b.y0, p.y0), x1: Math.max(b.x1, p.x1), y1: Math.max(b.y1, p.y1) } : p;
    }
    return b && top < b.y0 ? { ...b, y0: top } : b;
  }

  // Ne garde que les lettres, en noir (0) sur blanc (255) : les grandes formes (cadre de la boîte, décor) empêchent de lire le texte.
  // null si l'image est un décor chargé, sans texte à lire.
  const MAX_SHAPES = 200; // une boîte de texte en a moins de 150 ; au-delà c'est du décor, long à lire pour rien
  function letters(mask, w, h) {
    const out = new Uint8ClampedArray(w * h).fill(255), stack = new Int32Array(w * h);
    let shapes = 0, area = 0;
    for (let start = 0; start < mask.length; start++) {
      if (!mask[start]) continue;
      let n = 1, x0 = w, x1 = 0, y0 = h, y1 = 0;
      stack[0] = start; mask[start] = 0;
      for (let k = 0; k < n; k++) { // pixels reliés entre eux
        const i = stack[k], x = i % w, y = (i - x) / w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (x > 0 && mask[i - 1]) { mask[i - 1] = 0; stack[n++] = i - 1; }
        if (x < w - 1 && mask[i + 1]) { mask[i + 1] = 0; stack[n++] = i + 1; }
        if (y > 0 && mask[i - w]) { mask[i - w] = 0; stack[n++] = i - w; }
        if (y < h - 1 && mask[i + w]) { mask[i + w] = 0; stack[n++] = i + w; }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      // cadre ou trait plein ; une ligne de lettres collées (petite fenêtre) est gardée
      if (bh > h * 0.5 || (bw > w * 0.3 && (bh > h * 0.3 || n > bw * bh * 0.8))) continue;
      if (++shapes > MAX_SHAPES) return null;
      area += n;
      for (let k = 0; k < n; k++) out[stack[k]] = 0;
    }
    return { out, area };
  }
  function ink(gray, w, h) {
    const count = new Array(256).fill(0);
    for (const v of gray) count[v]++;
    // couleur du fond de la boîte : la plus présente (par groupes de 9 nuances)
    let back = 0, most = -1;
    for (let v = 0; v < 256; v++) { let n = 0; for (let k = Math.max(0, v - 4); k <= Math.min(255, v + 4); k++) n += count[k]; if (n > most) { most = n; back = v; } }
    let best = null, score = -1;
    // lettres foncées ou claires : on garde les plus contrastées, l'ombre des lettres l'est moins
    for (const contrast of [-back, 255 - back]) {
      if (Math.abs(contrast) < 60) continue;
      const mask = new Uint8Array(w * h), limit = back + contrast * 0.4; // réglé sur HeartGold, Émeraude, Platine et Diamant Étincelant
      for (let i = 0; i < gray.length; i++) mask[i] = contrast < 0 ? gray[i] < limit : gray[i] > limit;
      const r = letters(mask, w, h);
      if (r && r.area * Math.abs(contrast) > score) { score = r.area * Math.abs(contrast); best = r.out; }
    }
    return best;
  }

  const TextCore = { createReader, grow, ink };
  if (typeof module !== 'undefined') module.exports = TextCore; else window.TextCore = TextCore;
})();
