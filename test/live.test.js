// Lancer : npm test
const test = require('node:test');
const assert = require('node:assert');
const { createLive } = require('../src/sync-live.js');

// fausse connexion : on décide quand elle s'ouvre, reçoit ou tombe
function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const socks = [], seen = [];
  class Sock {
    constructor(url) { this.url = url; this.sent = []; this.readyState = 0; socks.push(this); }
    send(x) { this.sent.push(x); }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.onclose && this.onclose(); }
    open() { this.readyState = 1; this.onopen(); }
    get(x) { this.onmessage({ data: x }); }
  }
  const live = createLive({ Socket: Sock, onChange: (rev) => seen.push(rev) });
  return { live, socks, seen, tick: (ms) => t.mock.timers.tick(ms) };
}

test('prévient tout de suite quand l\'autre appareil a écrit', (t) => {
  const { live, socks, seen } = setup(t);
  live.open('wss://relais/v1/a/live');
  socks[0].open();
  assert.deepStrictEqual(seen, [null]); // à la connexion : rattraper ce qui a changé entre-temps
  socks[0].get('{"rev":"r2"}');
  assert.deepStrictEqual(seen, [null, 'r2']);
  assert.ok(live.connected());
});

test('se reconnecte tout seul, de moins en moins souvent', (t) => {
  const { live, socks, tick } = setup(t);
  live.open('wss://x');
  socks[0].open(); socks[0].close();
  assert.ok(!live.connected());
  tick(1000); assert.strictEqual(socks.length, 2);
  socks[1].close(); tick(1000); assert.strictEqual(socks.length, 2);
  tick(1000); assert.strictEqual(socks.length, 3);
});

test('connexion morte sans le dire : détectée et remplacée', (t) => {
  const { live, socks, tick } = setup(t);
  live.open('wss://x');
  socks[0].open();
  tick(25000); assert.deepStrictEqual(socks[0].sent, ['ping']);
  socks[0].get('pong'); tick(10000); assert.ok(live.connected());
  tick(15000); tick(10000); // deuxième ping sans réponse
  assert.ok(!live.connected());
  tick(1000); assert.strictEqual(socks.length, 2);
});

test('fermé exprès : ne se reconnecte pas', (t) => {
  const { live, socks, tick } = setup(t);
  live.open('wss://x'); socks[0].open(); live.close();
  tick(120000); assert.strictEqual(socks.length, 1);
});

test('retour au premier plan : reconnexion immédiate, sans doublon', (t) => {
  const { live, socks } = setup(t);
  live.open('wss://x'); socks[0].open();
  live.wake(); assert.strictEqual(socks.length, 1);
  socks[0].close();
  live.wake(); assert.strictEqual(socks.length, 2);
  live.wake(); assert.strictEqual(socks.length, 2);
});
