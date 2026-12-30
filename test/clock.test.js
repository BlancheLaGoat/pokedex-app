// Lancer : npm test (l'heure du PC n'est jamais changée ici : l'exécution est simulée)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClock, createRunner } = require('../clock.js');

function setup(t, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const run = async (s) => { calls.push(s); return { code: opts.code || 0, now: 123 }; };
  const file = path.join(dir, 'heure');
  return { calls, file, opts, clock: createClock(file, { run, offset: async () => opts.offset ?? null, supported: true, ...opts.deps }) };
}

test('avancer puis remettre l\'heure, avance retenue après redémarrage de l\'appli', async (t) => {
  const { clock, calls, file } = setup(t);
  assert.deepStrictEqual(await clock.advance(), { ok: true, advanced: true, now: 123 });
  assert.ok(createClock(file, { supported: true }).advanced());
  assert.deepStrictEqual(await clock.restore(), { ok: true, advanced: false, now: 123 });
  assert.deepStrictEqual(calls, ['advance', 'restore']);
});

test('un échec ne change pas l\'état', async (t) => {
  const x = setup(t, { code: 4 });
  const r = await x.clock.advance();
  assert.ok(!r.ok && !r.advanced && /refusée/.test(r.error));
  fs.writeFileSync(x.file, '');
  x.opts.code = 2;
  const r2 = await x.clock.restore();
  assert.ok(!r2.ok && r2.advanced && /connexion/.test(r2.error));
});

test('deux changements ne se chevauchent pas', async (t) => {
  const { clock, calls } = setup(t);
  const [a, b] = await Promise.all([clock.advance(), clock.advance()]);
  assert.ok(a.ok && !b.ok);
  assert.strictEqual(calls.length, 1);
});

test('l\'avance est oubliée seulement si l\'heure est vraiment redevenue juste', async (t) => {
  const x = setup(t, { offset: 370 * 60000 });
  fs.writeFileSync(x.file, '');
  assert.ok((await x.clock.status()).advanced);
  x.opts.offset = null; // hors connexion : dans le doute, on garde
  assert.ok((await x.clock.status()).advanced);
  x.opts.offset = 2000;
  assert.ok(!(await x.clock.status()).advanced);
});

test('hors Windows, rien n\'est lancé', async (t) => {
  const { clock, calls } = setup(t, { deps: { supported: false } });
  assert.ok(!(await clock.advance()).ok);
  assert.strictEqual(calls.length, 0);
});

// Vrai script PowerShell, mais sans droits administrateur et avec Set-Date et les services remplacés
test('un seul lancement du script pour toute la session', { skip: process.platform !== 'win32' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clock-'));
  const log = path.join(dir, 'log.txt');
  const run = createRunner({ verb: '', prelude: `
Add-Content '${log}' 'lancement'
function Set-Date { param($Date) Add-Content '${log}' ([Math]::Round(($Date - (Get-Date)).TotalMinutes)) }
function Start-Service { }
function Stop-Service { }` });
  t.after(() => { run.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (const cmd of ['advance', 'advance']) assert.strictEqual((await run(cmd)).code, 0);
  const lines = () => fs.readFileSync(log, 'utf8').trim().split(/\r?\n/);
  assert.strictEqual(lines().filter((l) => l === 'lancement').length, 1);
  assert.deepStrictEqual(lines().slice(1), ['370', '370']);
  // script arrêté : le prochain ordre en relance un
  run.close();
  await new Promise((r) => setTimeout(r, 200));
  assert.strictEqual((await run('advance')).code, 0);
  assert.strictEqual(lines().filter((l) => l === 'lancement').length, 2);
});

test('autorisation refusée : code 4', { skip: process.platform !== 'win32' }, async () => {
  assert.strictEqual((await createRunner({ verb: '-Verb Inconnu' })('advance')).code, 4);
});
