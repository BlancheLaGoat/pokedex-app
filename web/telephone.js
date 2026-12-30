'use strict';
// fiche Obtainium toute prête : le numéro de version est lu dans le nom de l'APK
const fiche = {
  id: 'com.blanchelagoat.pokedex', url: location.origin + '/android/obtainium.html', author: 'BlancheLaGoat', name: 'Pokédex', overrideSource: 'HTML',
  additionalSettings: JSON.stringify({ versionExtractionRegEx: 'Pokedex-([0-9.]+)\\.apk', matchGroupToUse: '$1', versionDetection: true }),
};
document.getElementById('obtainium').href = 'obtainium://app/' + encodeURIComponent(JSON.stringify(fiche));

// le code de liaison reste dans la partie « # » de l'adresse : il n'est jamais envoyé au serveur
const m = /^#lier=([0-9A-Za-z-]{26,40})$/.exec(location.hash);
if (m) {
  document.getElementById('open').href = 'pokedex://lier/' + m[1];
  document.getElementById('link').hidden = false;
}
