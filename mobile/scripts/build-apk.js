// Construit et signe l'APK : dist-web/android/Pokedex.apk + version.json. Lancer : npm run apk
// Il faut Java 21, le SDK Android et la clé de signature. Sans la même clé, Android refuse les mises à jour.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const M = path.join(__dirname, '..');
const ROOT = path.join(M, '..');
const HOME = os.homedir();
const WIN = process.platform === 'win32';
const { version } = require(path.join(ROOT, 'package.json'));
const last = (dir, re) => { const l = fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => re.test(x)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })) : []; return l.length ? path.join(dir, l.at(-1)) : null; };

const java = process.env.JAVA_21 || last(path.join(HOME, '.bubblewrap'), /^jdk-21/);
const sdk = process.env.ANDROID_HOME || path.join(HOME, '.bubblewrap', 'android_sdk');
// clé rangée à côté du projet, ou dans le dossier personnel
const keys = [path.join(ROOT, '..'), HOME].map((d) => path.join(d, '.cles-android', 'pokedex.jks'));
const key = process.env.POKEDEX_KEYSTORE || keys.find((f) => fs.existsSync(f)) || keys[0];
const pass = process.env.POKEDEX_KEYSTORE_PASSWORD || (fs.existsSync(key.replace(/\.jks$/, '.txt')) && fs.readFileSync(key.replace(/\.jks$/, '.txt'), 'utf8').trim());
if (!java || !fs.existsSync(java)) throw new Error('Java 21 introuvable (variable JAVA_21)');
if (!fs.existsSync(sdk)) throw new Error('SDK Android introuvable (variable ANDROID_HOME)');
if (!fs.existsSync(key) || !pass) throw new Error('Clé de signature introuvable : ' + key);

const env = { ...process.env, JAVA_HOME: java, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk, KS_PASS: pass };
const run = (cmd, args, cwd = M) => execFileSync(cmd, args, { cwd, env, stdio: 'inherit' });
const node = (...a) => run(process.execPath, a);
const cap = path.join(M, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');

node(path.join(ROOT, 'tools', 'build_web.js'), '--android');
if (!fs.existsSync(path.join(M, 'android'))) node(cap, 'add', 'android');
node(cap, 'sync', 'android');
node(path.join(__dirname, 'patch-android.js'));

const A = path.join(M, 'android');
if (WIN) run(process.env.ComSpec || 'cmd.exe', ['/d', '/c', '.\\gradlew.bat', 'assembleRelease', '--console=plain', '-q'], A);
else run('sh', ['gradlew', 'assembleRelease', '--console=plain', '-q'], A);

const tools = last(path.join(sdk, 'build-tools'), /^\d/);
const out = path.join(ROOT, 'dist-web', 'android');
fs.mkdirSync(out, { recursive: true });
const aligned = path.join(A, 'app', 'build', 'aligned.apk');
const apk = path.join(out, 'Pokedex.apk');
run(path.join(tools, WIN ? 'zipalign.exe' : 'zipalign'), ['-p', '-f', '4', path.join(A, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk'), aligned]);
const signer = (...a) => run(path.join(java, 'bin', WIN ? 'java.exe' : 'java'), ['-jar', path.join(tools, 'lib', 'apksigner.jar'), ...a]);
signer('sign', '--ks', key, '--ks-key-alias', 'pokedex', '--ks-pass', 'env:KS_PASS', '--key-pass', 'env:KS_PASS', '--v4-signing-enabled', 'false', '--out', apk, aligned);
signer('verify', apk);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version }));
// page lue par Obtainium pour savoir s'il y a une nouvelle version
fs.writeFileSync(path.join(out, 'obtainium.html'), `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Pokédex pour Android</title><a href="Pokedex-${version}.apk">Pokédex ${version}</a></html>\n`);
console.log(`APK prêt : v${version}, ${(fs.statSync(apk).size / 1e6).toFixed(1)} Mo`);
