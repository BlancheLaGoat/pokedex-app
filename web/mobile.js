// Version web : menu coulissant, filtres repliés et bouton Retour d'Android.
'use strict';
(() => {
  const body = document.body;
  const btn = (cls, label, txt, fn) => h('button', { class: cls, 'aria-label': label, onclick: fn }, txt);
  const menu = (on) => body.classList.toggle('menu-open', on);
  document.querySelector('.head-row').prepend(btn('m-menu', 'Ouvrir le menu', '☰', () => menu(true)));
  $('app').append(h('div', { class: 'm-shade', onclick: () => menu(false) }));
  $('q').after(btn('m-filters', 'Afficher les filtres', 'Filtres', () => body.classList.toggle('filters-open')));

  // l'onglet choisi reste visible dans la barre d'onglets
  new MutationObserver(() => { const t = $('tabs').querySelector('.tab.active'); if (t) $('tabs').scrollLeft = t.offsetLeft - (innerWidth - t.offsetWidth) / 2; }).observe($('tabs'), { childList: true });

  // choisir un jeu ferme le menu ; déplier une famille avec la flèche le laisse ouvert
  let before = '';
  $('nav').addEventListener('click', () => { before = JSON.stringify(S.view); }, true);
  $('nav').addEventListener('click', (e) => {
    const item = e.target.closest('.nav-item');
    if (item && (JSON.stringify(S.view) !== before || !e.target.classList.contains('caret'))) menu(false);
  });
  document.querySelector('.side-foot').addEventListener('click', () => menu(false));

  // bouton Retour : ferme ce qui est ouvert au lieu de quitter l'appli
  const layers = [
    [() => !$('modal').classList.contains('hidden'), () => closeModal()],
    [() => body.classList.contains('cam-open'), () => Hunt.closeCamera()],
    [() => body.classList.contains('menu-open'), () => menu(false)],
    [() => !$('drawer').classList.contains('closed'), () => $('drawer-close').click()],
  ];
  const depth = () => layers.filter(([open]) => open()).length;
  let pushed = false, skip = false;
  const watch = new MutationObserver(() => {
    if (depth() && !pushed) { pushed = true; history.pushState({ layer: 1 }, ''); }
    else if (!depth() && pushed) { pushed = false; skip = true; history.back(); }
  });
  for (const el of [body, $('modal'), $('drawer')]) watch.observe(el, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('popstate', () => {
    if (skip) { skip = false; return; }
    pushed = false;
    const top = layers.find(([open]) => open());
    if (top) top[1]();
    if (depth()) { pushed = true; history.pushState({ layer: 1 }, ''); }
  });
})();
