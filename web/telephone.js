'use strict';
// même lien que celui à coller à la main dans Obtainium
document.getElementById('obtainium').href = 'obtainium://add/https://github.com/BlancheLaGoat/pokedex-app';

// le code de liaison reste dans la partie « # » de l'adresse : il n'est jamais envoyé au serveur
const m = /^#lier=([0-9A-Za-z-]{26,40})$/.exec(location.hash);
if (m) {
  document.getElementById('open').href = 'pokedex://lier/' + m[1];
  document.getElementById('link').hidden = false;
}
