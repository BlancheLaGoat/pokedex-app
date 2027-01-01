// Lit la mémoire du jeu lancé dans RetroArch, par ses « commandes réseau » (UDP, sur ce PC seulement). Lecture seule.
const dgram = require('dgram');

// → { bytes: [...] }, ou { error: 'off' } (pas de réponse) / { error: 'none' } (mémoire non fournie par le cœur)
function readRam(addr, size, { port = 55355, timeout = 300 } = {}) {
  if (!Number.isInteger(addr) || !Number.isInteger(size) || addr < 0 || size < 1 || size > 256) return Promise.resolve({ error: 'none' });
  const ask = `READ_CORE_MEMORY ${addr.toString(16)}`;
  return new Promise((resolve) => {
    const s = dgram.createSocket('udp4');
    const end = (r) => { clearTimeout(timer); s.removeAllListeners('message'); try { s.close(); } catch { /* déjà fermé */ } resolve(r); };
    const timer = setTimeout(end, timeout, { error: 'off' });
    s.on('error', () => end({ error: 'off' }));
    s.on('message', (m) => {
      const t = m.toString().trim();
      if (!t.startsWith(ask + ' ')) return;
      const bytes = t.slice(ask.length + 1).split(' ').map((x) => parseInt(x, 16));
      end(bytes.length === size && bytes.every((b) => b >= 0 && b <= 255) ? { bytes } : { error: 'none' });
    });
    s.send(`${ask} ${size}`, port, '127.0.0.1', (e) => { if (e) end({ error: 'off' }); });
  });
}
module.exports = { readRam };
