// Construit la version web (téléphone) dans dist-web/ à partir des mêmes fichiers que l'appli PC.
// Lancer : npm run web. Avec --android : même chose dans mobile/www, pour l'APK (sans mode hors ligne : tout est déjà dedans).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.join(__dirname, '..');
const android = process.argv.includes('--android');
const out = android ? path.join(root, 'mobile', 'www') : path.join(root, 'dist-web');
const at = (...p) => path.join(out, ...p);
const { version } = require('../package.json');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'src'), out, { recursive: true });
fs.cpSync(path.join(root, 'data'), at('data'), { recursive: true });
fs.cpSync(path.join(root, 'journal'), at('journal'), { recursive: true });
for (const f of ['web-api.js', 'mobile.js', 'mobile.css', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', ...(android ? [] : ['telephone.html', 'telephone.js'])]) fs.copyFileSync(path.join(root, 'web', f), at(f));

const VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
function patch(file, pairs) {
  let s = fs.readFileSync(at(file), 'utf8').replace(/\r\n/g, '\n');
  for (const [a, b] of pairs) { if (s.split(a).length !== 2) throw new Error(`${file} : repère introuvable « ${a} »`); s = s.replace(a, () => b); }
  fs.writeFileSync(at(file), s);
}
const cfg = {};
new Function('window', fs.readFileSync(at('sync-config.js'), 'utf8'))(cfg);
patch('index.html', [
  ['</head>', `  ${VIEWPORT}\n  <meta name="theme-color" content="#14161c">\n${android ? '' : '  <link rel="manifest" href="manifest.webmanifest">\n'}  <link rel="stylesheet" href="mobile.css">\n</head>`],
  [' http://tshadowknight.com', cfg.SYNC_URL ? ' ' + cfg.SYNC_URL : ''],
  ...(android ? [["connect-src 'self'", "connect-src 'self' https://api.github.com"]] : []), // recherche de mise à jour de l'APK
  ['  <script src="sync-core.js"></script>', '  <script src="version.js"></script>\n  <script src="web-api.js"></script>\n  <script src="sync-core.js"></script>'],
  ['  <script src="app.js"></script>', '  <script src="app.js"></script>\n  <script src="mobile.js"></script>'],
]);
patch('journal/journal.html', [['</head>', `  ${VIEWPORT}\n</head>`]]);
fs.writeFileSync(at('version.js'), `window.WEB_VERSION = ${JSON.stringify(version)};\n`);
fs.rmSync(at('data', 'curated', 'bulba'), { recursive: true, force: true }); // sources d'import, inutiles à l'appli
if (android) { console.log(`mobile/www : v${version}`); process.exit(0); }
fs.writeFileSync(at('version.json'), JSON.stringify({ version }));
fs.writeFileSync(at('.nojekyll'), '');
fs.writeFileSync(at('manifest.webmanifest'), JSON.stringify({
  id: './', name: 'Pokédex', short_name: 'Pokédex', description: 'Suivi du Pokédex par jeu', lang: 'fr', start_url: './', scope: './',
  display: 'standalone', background_color: '#14161c', theme_color: '#14161c',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 1));

const files = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
  .map((d) => path.relative(out, path.join(d.parentPath, d.name)).replace(/\\/g, '/'))
  .filter((f) => !['version.json', '.nojekyll', 'telephone.html', 'telephone.js'].includes(f) && !f.startsWith('android/')).sort();
const hash = crypto.createHash('sha256');
for (const f of files) hash.update(f).update(fs.readFileSync(at(f)));
const sw = fs.readFileSync(path.join(root, 'web', 'sw.js'), 'utf8')
  .replace("'__VERSION__'", JSON.stringify(version + '-' + hash.digest('hex').slice(0, 10))).replace('__FILES__', JSON.stringify(['./', ...files]));
fs.writeFileSync(at('sw.js'), sw);
console.log(`dist-web : ${files.length} fichiers, v${version}`);
