// Page « Chasse shiny » : compteur de rencontres par Pokémon cherché. Sur téléphone, vue caméra avec le compteur par-dessus.
// Comptage dans hunt-core.js, reconnaissance d'un écran dans eye-core.js, utilitaires de app.js (h, img, toast, persist, S…).
'use strict';

const Hunt = (() => {
  const H = window.HuntCore, E = window.EyeCore;
  const mobile = !!window.api.mobile;
  const SENS = { strict: ['Stricte', 0.92], normal: ['Normale', 0.85], wide: ['Large', 0.75] }; // écran appris par la caméra
  const CAM_PAUSE = 8; // secondes sans recompter après un écran reconnu
  let cam = null; // caméra ouverte : { id, close }
  const note = (txt) => { const e = $('cam-note'); if (e) e.textContent = txt; };

  const all = () => S.save.tracking.chasses || {};
  const local = () => S.save.settings.hunt || (S.save.settings.hunt = { cur: null, sens: 'normal' }); // propre à l'appareil
  const list = () => Object.entries(all()).sort((a, b) => (a[1].done || 0) - (b[1].done || 0) || (a[0] < b[0] ? 1 : -1));
  const current = () => { const id = local().cur; return all()[id] ? id : (list()[0] || [null])[0]; };
  const name = (x) => S.core.species[x.sp].fr;
  const shown = () => S.view.type === 'hunt';
  const fmt = (n) => (n || 0).toLocaleString('fr-FR');

  function add(id, d) {
    const x = all()[id];
    if (!x) return;
    H.bump(x, d);
    persist();
    for (const e of document.querySelectorAll(`[data-hunt="${id}"]`)) e.textContent = fmt(x.n);
  }

  // ---------------------------------------------------------------- caméra (téléphone) : l'image, et par-dessus le Pokémon et le compteur
  async function openCamera(id) {
    if (cam) cam.close();
    const x = all()[id];
    const HELP = 'Compte à la main, ou place le jeu dans le cadre et apprends un écran : +1 à chaque fois qu\'il revient.';
    let stream = null, timer = 0, eye = null;
    const video = h('video', { autoplay: true, playsinline: true }), guide = h('div', { class: 'cam-guide' }), act = h('div', { class: 'cam-act' });
    video.muted = true;
    const box = h('div', { id: 'hunt-cam' }, video, guide,
      h('div', { class: 'cam-top' }, img(S.defForm[x.sp].spr, true, false, ''), h('span', null, name(x)), h('b', { 'data-hunt': id }, fmt(x.n)), h('button', { 'aria-label': 'Fermer la caméra', onclick: () => mine.close() }, '×')),
      h('div', { class: 'cam-low' }, h('div', { id: 'cam-note' }), act,
        h('div', { class: 'hunt-btns' }, h('button', { onclick: () => add(id, -1) }, '−1'), h('button', { class: 'plus', onclick: () => add(id, 1) }, '+1'))));
    const canvas = h('canvas', { width: E.W, height: E.H }), g = canvas.getContext('2d', { willReadFrequently: true });
    // ce qui est dans le cadre, réduit à la taille de l'empreinte
    function look() {
      if (!video.videoWidth) return null;
      const v = video.getBoundingClientRect(), c = guide.getBoundingClientRect(), k = Math.max(v.width / video.videoWidth, v.height / video.videoHeight); // object-fit: cover
      const ox = (v.width - video.videoWidth * k) / 2, oy = (v.height - video.videoHeight * k) / 2;
      g.imageSmoothingQuality = 'high';
      g.drawImage(video, (c.left - v.left - ox) / k, (c.top - v.top - oy) / k, c.width / k, c.height / k, 0, 0, E.W, E.H);
      return g.getImageData(0, 0, E.W, E.H).data;
    }
    const arm = () => { eye = x.img ? E.createWatcher({ ref: E.fromText(x.img), pause: CAM_PAUSE, threshold: (SENS[local().sens] || SENS.normal)[1] }) : null; };
    const mine = {
      id,
      refresh() {
        act.replaceChildren(...[h('button', { onclick: learn }, x.img ? 'Apprendre un autre écran' : 'Apprendre cet écran'),
          x.img ? h('button', { onclick: forget }, 'Oublier l\'écran') : null].filter(Boolean));
      },
      close() {
        if (cam !== mine) return;
        cam = null;
        clearInterval(timer);
        if (stream) stream.getTracks().forEach((t) => t.stop());
        document.removeEventListener('visibilitychange', back);
        box.remove(); document.body.classList.remove('cam-open'); window.api.keepAwake(false);
        if (shown()) render();
      },
    };
    const back = () => { if (!document.hidden && stream && stream.getVideoTracks()[0].readyState === 'ended') { mine.close(); toast('La caméra a été coupée'); } };
    function learn() {
      const px = look();
      if (!px) return;
      try { x.img = E.toText(E.eyeprint(px)); } catch { toast('Cet écran est presque uni, choisis-en un autre'); return; }
      persist(); arm(); mine.refresh();
      note('Écran appris : +1 à chaque fois qu\'il reviendra. Ne bouge plus le téléphone.');
    }
    function forget() { delete x.img; persist(); arm(); mine.refresh(); note(HELP); }
    cam = mine;
    document.body.append(box);
    document.body.classList.add('cam-open'); // bouton Retour : voir web/mobile.js
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (cam !== mine) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream;
      document.addEventListener('visibilitychange', back);
      window.api.keepAwake(true); arm(); mine.refresh();
      note(x.img ? 'Je cherche l\'écran appris…' : HELP);
      timer = setInterval(() => {
        if (!all()[id]) return mine.close();
        const px = eye && look();
        if (!px) return;
        const r = eye.push(px, performance.now() / 1000);
        if (r.hit) { add(id, 1); note('Écran reconnu (' + Math.round(r.score * 100) + ' %) → +1'); }
      }, 200);
    } catch (e) {
      mine.close();
      toast(e.name === 'NotAllowedError' ? 'Accès à la caméra refusé' : 'Caméra indisponible : ' + e.message);
    }
  }

  // ---------------------------------------------------------------- page
  const field = (label, el) => h('label', { class: 'tool-field' }, label, el);
  const select = (opts, value, onchange, off) => h('select', { onchange: (e) => onchange(e.target.value), disabled: off }, opts.map(([k, t]) => h('option', { value: k, selected: String(k) === String(value) }, t)));

  function createDialog() {
    const games = Object.values(S.core.games).filter((g) => !g.extra && !g.dlc);
    const lastV = (all()[current()] || {}).v || 15;
    const game = select(games.map((g) => [g.id, g.name]), lastV, () => fill());
    const mons = h('select', { size: 8, class: 'hunt-pick' });
    const q = h('input', { type: 'search', placeholder: 'Nom ou numéro', autocomplete: 'off', oninput: () => fill() });
    function fill() {
      const t = norm(q.value.trim());
      mons.innerHTML = '';
      for (const sid of Object.keys(S.core.species)) {
        const fr = S.core.species[sid].fr;
        if ((t && !norm(fr).includes(t) && +t !== +sid) || !S.engine.exists(+game.value, +sid)) continue;
        mons.append(h('option', { value: sid }, pad(sid, 4) + ' ' + fr));
      }
      if (mons.options.length) mons.selectedIndex = 0;
    }
    const ok = () => {
      if (!mons.value) { toast('Choisis un Pokémon'); return; }
      const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      (S.save.tracking.chasses || (S.save.tracking.chasses = {}))[id] = { sp: +mons.value, v: +game.value, n: 0 };
      local().cur = id;
      persist(); closeModal(); render();
    };
    mons.ondblclick = ok;
    openModal(h('h3', null, 'Nouvelle chasse'), h('div', { class: 'modal-row' }, game, q), mons,
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: closeModal }, 'Annuler'), h('button', { class: 'primary', onclick: ok }, 'Commencer')));
    fill();
    q.focus();
  }
  function removeDialog(id) {
    openModal(h('h3', null, 'Supprimer cette chasse ?'), h('p', null, name(all()[id]) + ' : ' + fmt(all()[id].n) + ' rencontres. Le compteur sera perdu, sur tous tes appareils liés.'),
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: closeModal }, 'Annuler'), h('button', { class: 'primary', onclick: () => {
        if (cam && cam.id === id) cam.close();
        delete all()[id];
        if (!Object.keys(all()).length) delete S.save.tracking.chasses;
        persist(); closeModal(); render();
      } }, 'Supprimer')));
  }
  function countDialog(id) {
    const i = h('input', { class: 'sync-input', inputmode: 'numeric', value: all()[id].n });
    const ok = () => { const n = H.cleanCount(i.value); if (n == null) { toast('Tape un nombre'); return; } if (all()[id]) add(id, n - all()[id].n); closeModal(); };
    i.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    openModal(h('h3', null, 'Corriger le compteur'), h('div', { class: 'modal-row' }, i, h('button', { class: 'primary', onclick: ok }, 'Valider')));
    i.select();
  }
  function found(id) {
    const x = all()[id];
    x.done = x.done ? 0 : 1;
    if (x.done) { setRec(x.v, x.sp, { c: 1, s: 1 }); toast('Bravo ! ' + name(x) + ' shiny en ' + fmt(x.n) + ' rencontres'); }
    persist(); renderNav(); render();
  }

  function cameraBox(id) {
    return h('div', { class: 'box' }, h('h4', null, 'Comptage avec la caméra'),
      h('div', { class: 'modal-row' }, h('button', { class: 'primary', onclick: () => openCamera(id) }, 'Ouvrir la caméra'),
        field('Sensibilité', select(Object.entries(SENS).map(([k, v]) => [k, v[0]]), local().sens, (v) => { local().sens = v; persist(); }))),
      h('p', { class: 'muted' }, 'Le Pokémon et le compteur s\'affichent par-dessus l\'image. Pour un +1 automatique, pose le téléphone face au jeu sans qu\'il bouge, et apprends-lui un écran fixe qui ne passe qu\'une fois par reset ou par rencontre, comme l\'écran titre.'));
  }

  function render() {
    $('banner').classList.add('hidden');
    $('title').textContent = 'Chasse shiny';
    $('subtitle').textContent = 'Choisis ta cible, puis +1 à chaque rencontre ou reset.';
    $('progress').innerHTML = ''; $('tabs').innerHTML = '';
    for (const id of ['toolbar', 'chips', 'legend']) $(id).classList.add('hidden');
    clearInterval(S.honeyTimer);
    S.toolTurn = (S.toolTurn || 0) + 1; // annule un outil encore en chargement
    const content = $('content'), id = current(), x = all()[id];
    local().cur = id; // la chasse affichée reste la même quand l'ordre de la liste change
    content.innerHTML = '';
    content.append(h('div', { class: 'hunt-list' }, list().map(([k, y]) => h('button', { class: 'hunt-item' + (k === id ? ' active' : ''), onclick: () => { local().cur = k; persist(); render(); } },
      img(S.defForm[y.sp].spr, true, false, ''), h('span', null, name(y) + (y.done ? ' ✓' : ''), h('small', null, S.core.games[y.v].name)), h('b', { 'data-hunt': k }, fmt(y.n)))),
      h('button', { class: 'hunt-item', onclick: createDialog }, '+ Nouvelle chasse')));
    if (!x) { content.append(h('div', { class: 'box muted' }, 'Aucune chasse en cours. Crée-en une pour commencer à compter.')); return; }
    content.append(h('div', { class: 'hunt-main' },
      img(S.defForm[x.sp].spr, true, false, name(x) + ' shiny'), h('h2', null, name(x)), h('div', { class: 'muted' }, vName(x.v)),
      h('button', { class: 'hunt-count', title: 'Corriger le compteur', 'data-hunt': id, onclick: () => countDialog(id) }, fmt(x.n)), h('div', { class: 'muted' }, 'rencontres'),
      h('div', { class: 'hunt-btns' }, h('button', { onclick: () => add(id, -1) }, '−1'), h('button', { class: 'plus', onclick: () => add(id, 1) }, '+1')),
      h('div', { class: 'hunt-foot' }, h('button', { class: 'ghost', onclick: () => found(id) }, x.done ? 'Reprendre la chasse' : 'Shiny trouvé !'), h('button', { class: 'ghost', onclick: () => removeDialog(id) }, 'Supprimer'))));
    if (mobile && !x.done) content.append(cameraBox(id));
  }
  return { render, closeCamera: () => { if (!cam) return false; cam.close(); return true; } };
})();
