// Mise à jour de l'appli Android : annoncée seulement si une release plus récente contient l'APK.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'web-api.js'), 'utf8');
const APK = { name: 'Pokedex-Android.apk' };

async function start(reply, obtainium = false) {
  const seen = [], opened = [], asked = [];
  const window = {
    SYNC_URL: 'https://relais.test', WEB_VERSION: '1.23.1',
    Capacitor: { isNativePlatform: () => true, Plugins: {
      App: { addListener() {} },
      AppLauncher: { canOpenUrl: async () => ({ value: obtainium }), openUrl: async ({ url }) => { opened.push(url); return { completed: true }; } },
    } },
  };
  const location = { href: '' };
  vm.runInNewContext(code, { window, location, navigator: {}, document: { addEventListener() {} }, console, fetch: async (u) => { asked.push(u); return reply(); } });
  window.api.onUpdate((d) => seen.push(d.version));
  await new Promise((r) => setImmediate(r));
  return { seen, opened, asked, location, api: window.api };
}
const release = (tag_name, assets) => () => ({ ok: true, json: async () => ({ tag_name, assets }) });

test('nouvelle release avec APK : annoncée, même quand 1.9 < 1.23', async () => {
  const r = await start(release('v1.24.0', [APK]));
  assert.deepEqual(r.seen, ['1.24.0']);
  assert.equal(new URL(r.asked[0]).host, 'api.github.com');
  assert.deepEqual((await start(release('v1.9.9', [APK]))).seen, []);
});
test('rien à annoncer : même version, APK absent, GitHub en erreur ou hors connexion', async () => {
  for (const reply of [release('v1.23.1', [APK]), release('v1.24.0', []), () => ({ ok: false }), () => { throw new Error('hors connexion'); }]) {
    assert.deepEqual((await start(reply)).seen, []);
  }
});
test('installer : Obtainium s\'il est là, sinon l\'APK de la dernière release', async () => {
  const avec = await start(release('v1.24.0', [APK]), true);
  await avec.api.installUpdate();
  assert.deepEqual(avec.opened, ['dev.imranr.obtainium']);
  assert.equal(avec.location.href, '');
  const sans = await start(release('v1.24.0', [APK]));
  await sans.api.installUpdate();
  assert.equal(sans.location.href, 'https://github.com/BlancheLaGoat/pokedex-app/releases/latest/download/Pokedex-Android.apk');
});
