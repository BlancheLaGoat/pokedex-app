// Collecte le son à part de la page et l'envoie par blocs : rien ne se perd, même quand la page est occupée.
registerProcessor('ecoute', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (!x) return true;
    this.buf.set(x, this.n);
    this.n += x.length;
    if (this.n === this.buf.length) { this.port.postMessage(this.buf); this.n = 0; }
    return true;
  }
});
