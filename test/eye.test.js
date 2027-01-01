// Chasse shiny par la caméra : reconnaissance d'un écran appris.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../src/eye-core.js');

// écran inventé : des rectangles de couleur, décalés de (dx, dy), éclairés par gain
function screen(n, { dx = 0, dy = 0, gain = 1, noise = 0 } = {}) {
  const px = new Uint8ClampedArray(E.W * E.H * 4);
  let s = 7;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let y = 0; y < E.H; y++) for (let x = 0; x < E.W; x++) {
    const a = Math.floor((x + dx + 8) / 6), b = Math.floor((y + dy + 8) / 5), i = (y * E.W + x) * 4;
    for (let c = 0; c < 3; c++) px[i + c] = ((Math.sin((a * 12.9 + b * 78.2 + c * 37.7 + n * 91.3)) * 43758.5) % 1 + 1) % 1 * 180 * gain + 20 + (rnd() - 0.5) * noise;
    px[i + 3] = 255;
  }
  return px;
}
function watch(frames, opts) {
  const w = E.createWatcher({ ref: E.eyeprint(screen(1)), pause: 3, ...opts });
  return frames.map((f, i) => (w.push(f, i * 0.2).hit ? i : -1)).filter((i) => i >= 0);
}
const many = (k, f) => Array.from({ length: k }, f);

test('caméra : un écran qui reste affiché ne compte qu\'une fois', () => {
  const on = () => screen(1, { noise: 30 }), off = () => screen(2, { noise: 30 });
  const hits = watch([...many(10, off), ...many(30, on), ...many(20, off), ...many(30, on)]);
  assert.equal(hits.length, 2);
  assert.ok(hits[0] >= 10 && hits[0] <= 12 && hits[1] >= 60 && hits[1] <= 62);
});
test('caméra : supporte un léger mouvement et un changement de lumière', () => {
  assert.equal(watch([...many(5, () => screen(2)), ...many(5, () => screen(1, { dx: 1, dy: -1, gain: 0.6, noise: 20 }))]).length, 1);
});
test('caméra : une seule image ressemblante ne suffit pas', () => {
  assert.deepEqual(watch([...many(5, () => screen(2)), screen(1), ...many(5, () => screen(2))]), []);
});
test('caméra : l\'écran appris, encore affiché au démarrage, n\'est pas compté', () => {
  assert.deepEqual(watch(many(20, () => screen(1))), []);
});
test('caméra : pas de +1 pendant la pause', () => {
  const f = [...many(5, () => screen(2)), ...many(5, () => screen(1)), ...many(5, () => screen(2)), ...many(5, () => screen(1)), ...many(5, () => screen(2))];
  assert.equal(watch(f).length, 1);
  assert.equal(watch(f, { pause: 1 }).length, 2);
});
test('caméra : image unie refusée, empreinte relue telle quelle', () => {
  assert.throws(() => E.eyeprint(new Uint8ClampedArray(E.W * E.H * 4).fill(90)), /unie/);
  const p = E.eyeprint(screen(1));
  assert.deepEqual(E.fromText(E.toText(p)), p);
  assert.throws(() => E.fromText('AAAA'), /illisible/);
});
