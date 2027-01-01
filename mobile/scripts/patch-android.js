// Ajuste le projet Android généré par Capacitor : version, icône et liens « pokedex:// » du QR code.
const fs = require('fs');
const path = require('path');

const M = path.join(__dirname, '..');
const A = path.join(M, 'android', 'app');
const { version } = require(path.join(M, '..', 'package.json'));
const [maj, min, pat] = version.split('.').map(Number);

function edit(file, fn, check) {
  const s = fn(fs.readFileSync(file, 'utf8'));
  if (!s.includes(check)) throw new Error(path.basename(file) + ' : modification impossible');
  fs.writeFileSync(file, s);
}
edit(path.join(A, 'src', 'main', 'AndroidManifest.xml'), (x) => (x.includes('android:scheme="pokedex"') ? x : x.replace('</activity>', `    <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="pokedex" />
            </intent-filter>
        </activity>`)), 'android:scheme="pokedex"');
// Android 11+ : pour savoir si Obtainium est installé
edit(path.join(A, 'src', 'main', 'AndroidManifest.xml'), (x) => (x.includes('dev.imranr.obtainium') ? x : x.replace('<application', `<queries>
        <package android:name="dev.imranr.obtainium" />
        <package android:name="dev.imranr.obtainium.fdroid" />
    </queries>

    <application`)), 'dev.imranr.obtainium');
// chasse shiny : micro et caméra, demandés seulement quand on s'en sert
edit(path.join(A, 'src', 'main', 'AndroidManifest.xml'), (x) => (x.includes('permission.RECORD_AUDIO') ? x : x.replace('</manifest>', `    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />
</manifest>`)), 'permission.RECORD_AUDIO');
edit(path.join(A, 'build.gradle'), (x) => x.replace(/versionCode \d+/, `versionCode ${maj * 10000 + min * 100 + pat}`).replace(/versionName "[^"]*"/, `versionName "${version}"`), `versionName "${version}"`);
// fond sombre derrière les barres d'Android et au démarrage
edit(path.join(A, 'src', 'main', 'res', 'values', 'styles.xml'), (x) => (x.includes('android:windowBackground') ? x : x
  .replace('<item name="android:background">@null</item>', '<item name="android:background">@null</item>\n        <item name="android:windowBackground">@color/ic_launcher_background</item>')
  .replace('<item name="android:background">@drawable/splash</item>', '<item name="windowSplashScreenBackground">@color/ic_launcher_background</item>\n        <item name="android:background">@drawable/splash</item>')), 'android:windowBackground');
fs.cpSync(path.join(M, 'res-android'), path.join(A, 'src', 'main', 'res'), { recursive: true });
console.log('Projet Android prêt : v' + version);
