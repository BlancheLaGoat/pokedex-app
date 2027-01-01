// Page « Chasse shiny » : compteur de rencontres, et +1 automatique sur émulateur (PC, mémoire du jeu) ou par la caméra (téléphone).
// Comptage dans hunt-core.js, reconnaissance dans ram-core.js (émulateur) et eye-core.js (image), utilitaires de app.js (h, img, toast, persist, S…).
'use strict';

const Hunt = (() => {
  const H = window.HuntCore, E = window.EyeCore, R = window.RamCore;
  const mobile = !!window.api.mobile;
  const SENS = { strict: ['Stricte', 0.92], normal: ['Normale', 0.85], wide: ['Large', 0.75] }; // écran appris par la caméra
  const CAM_PAUSE = 8; // secondes sans recompter après un écran reconnu
  let link = null; // suivi de l'émulateur en cours : { id }
  let cam = null; // caméra ouverte : { id, close }
  let last = '';
  const awake = () => window.api.keepAwake(!!(link || cam));

  const all = () => S.save.tracking.chasses || {};
  const local = () => S.save.settings.hunt || (S.save.settings.hunt = { cur: null, sens: 'normal' }); // propre à l'appareil
  const list = () => Object.entries(all()).sort((a, b) => (a[1].done || 0) - (b[1].done || 0) || (a[0] < b[0] ? 1 : -1));
  const current = () => { const id = local().cur; return all()[id] ? id : (list()[0] || [null])[0]; };
  const name = (x) => S.core.species[x.sp].fr;
  const shown = () => S.view.type === 'hunt';
  const fmt = (n) => (n || 0).toLocaleString('fr-FR');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function add(id, d) {
    const x = all()[id];
    if (!x) return;
    H.bump(x, d);
    persist();
    for (const e of document.querySelectorAll(`[data-hunt="${id}"]`)) e.textContent = fmt(x.n);
  }

  // ---------------------------------------------------------------- émulateur (PC) : RetroArch donne la mémoire du jeu
  function note(txt) { if (txt === last) return; last = txt; for (const k of ['hunt-note', 'cam-note']) { const e = $(k); if (e) e.textContent = txt; } }
  const WHY = {
    off: 'RetroArch ne répond pas : lance le jeu, et active les commandes réseau (voir plus bas).',
    none: 'RetroArch répond, mais ne donne pas la mémoire de ce jeu. Change de cœur, par exemple mGBA ou Gambatte.',
  };
  async function follow(id) {
    unfollow();
    const mine = link = { id };
    let game = null, watcher = null, seen = 0;
    note('Je cherche RetroArch…');
    awake();
    if (shown()) render();
    while (link === mine) {
      const x = all()[id];
      if (!x) { unfollow(); return; }
      if (!game || performance.now() - seen > 5000) { // le jeu a pu changer
        const r = await window.api.readRam(R.HEADER.addr, R.HEADER.size);
        const g = r.bytes ? R.identify(r.bytes) : null;
        if (link !== mine) return;
        if (!g) { game = null; note(r.bytes ? 'Ce jeu n\'est pas encore reconnu : il faut Or, Argent ou Cristal en anglais.' : WHY[r.error]); await wait(1000); continue; }
        if (g !== game) { game = g; watcher = R.createWatcher({ game, mode: x.mode, target: x.sp }); note('Pokémon ' + g.name + ' trouvé, je compte les rencontres.'); }
        seen = performance.now();
      }
      const r = await window.api.readRam(game.addr, game.size);
      if (link !== mine) return;
      if (!r.bytes) { game = null; continue; }
      const hit = watcher.push(r.bytes);
      if (hit && all()[id]) {
        add(id, 1);
        note(S.core.species[hit.id].fr + (hit.shiny ? ' SHINY !' : '') + ' → +1');
        if (hit.shiny) toast('✨ ' + S.core.species[hit.id].fr + ' shiny !');
      }
      await wait(100);
    }
  }
  function unfollow() {
    if (!link) return;
    link = null;
    note('');
    awake();
    if (shown()) render();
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
        box.remove(); document.body.classList.remove('cam-open'); awake();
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
      awake(); arm(); mine.refresh();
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
      (S.save.tracking.chasses || (S.save.tracking.chasses = {}))[id] = { sp: +mons.value, v: +game.value, n: 0, mode: 'any' };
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
        if (link && link.id === id) unfollow();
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
    if (link && link.id === id) unfollow();
    x.done = x.done ? 0 : 1;
    if (x.done) { setRec(x.v, x.sp, { c: 1, s: 1 }); toast('Bravo ! ' + name(x) + ' shiny en ' + fmt(x.n) + ' rencontres'); }
    persist(); renderNav(); render();
  }

  function autoBox(id, x) {
    if (mobile) {
      return h('div', { class: 'box' }, h('h4', null, 'Comptage avec la caméra'),
        h('div', { class: 'modal-row' }, h('button', { class: 'primary', onclick: () => openCamera(id) }, 'Ouvrir la caméra'),
          field('Sensibilité', select(Object.entries(SENS).map(([k, v]) => [k, v[0]]), local().sens, (v) => { local().sens = v; persist(); }))),
        h('p', { class: 'muted' }, 'Le Pokémon et le compteur s\'affichent par-dessus l\'image. Pour un +1 automatique, pose le téléphone face au jeu sans qu\'il bouge, et apprends-lui un écran fixe qui ne passe qu\'une fois par reset ou par rencontre, comme l\'écran titre.'));
    }
    if (S.core.games[x.v].gen !== 2) return h('div', { class: 'box muted' }, 'Le +1 automatique sur émulateur marche pour l\'instant avec Or, Argent et Cristal. Pour ce jeu, compte à la main ou avec la caméra du téléphone.');
    const on = !!link && link.id === id;
    return h('div', { class: 'box' }, h('h4', null, 'Comptage automatique avec RetroArch'),
      h('div', { class: 'tool-ctrl' }, field('+1 quand je rencontre', select([['any', 'n\'importe quel Pokémon'], ['one', name(x) + ' seulement']], x.mode, (v) => { x.mode = v; persist(); }, on))),
      h('div', { class: 'modal-row' }, h('button', { class: 'primary', onclick: () => (on ? unfollow() : follow(id)) }, on ? 'Arrêter' : 'Suivre le jeu'), h('span', { id: 'hunt-note', class: 'muted' }, last)),
      h('p', { class: 'muted' }, 'À faire une fois dans RetroArch : Réglages → Réseau → active « Commandes réseau » (port 55355), puis relance le jeu. Seuls les Pokémon sauvages comptent, pas les combats de dresseurs. Jeux reconnus : Or, Argent et Cristal en anglais.'));
  }

  function render() {
    $('banner').classList.add('hidden');
    $('title').textContent = 'Chasse shiny';
    $('subtitle').textContent = 'Compte tes rencontres et tes resets, à la main ou automatiquement.';
    $('progress').innerHTML = ''; $('tabs').innerHTML = '';
    for (const id of ['toolbar', 'chips', 'legend']) $(id).classList.add('hidden');
    clearInterval(S.honeyTimer);
    S.toolTurn = (S.toolTurn || 0) + 1; // annule un outil encore en chargement
    const content = $('content'), id = current(), x = all()[id];
    local().cur = id; // la chasse affichée reste la même quand l'ordre de la liste change
    content.innerHTML = '';
    if (x && x.mode !== 'one') x.mode = 'any'; // anciens modes de comptage
    content.append(h('div', { class: 'hunt-list' }, list().map(([k, y]) => h('button', { class: 'hunt-item' + (k === id ? ' active' : ''), onclick: () => { local().cur = k; persist(); render(); } },
      img(S.defForm[y.sp].spr, true, false, ''), h('span', null, name(y) + (y.done ? ' ✓' : ''), h('small', null, S.core.games[y.v].name)), h('b', { 'data-hunt': k }, fmt(y.n)))),
      h('button', { class: 'hunt-item', onclick: createDialog }, '+ Nouvelle chasse')));
    if (!x) { content.append(h('div', { class: 'box muted' }, 'Aucune chasse en cours. Crée-en une pour commencer à compter.')); return; }
    content.append(h('div', { class: 'hunt-main' },
      img(S.defForm[x.sp].spr, true, false, name(x) + ' shiny'), h('h2', null, name(x)), h('div', { class: 'muted' }, vName(x.v)),
      h('button', { class: 'hunt-count', title: 'Corriger le compteur', 'data-hunt': id, onclick: () => countDialog(id) }, fmt(x.n)), h('div', { class: 'muted' }, 'rencontres'),
      h('div', { class: 'hunt-btns' }, h('button', { onclick: () => add(id, -1) }, '−1'), h('button', { class: 'plus', onclick: () => add(id, 1) }, '+1')),
      h('div', { class: 'hunt-foot' }, h('button', { class: 'ghost', onclick: () => found(id) }, x.done ? 'Reprendre la chasse' : 'Shiny trouvé !'), h('button', { class: 'ghost', onclick: () => removeDialog(id) }, 'Supprimer'))));
    if (!x.done) content.append(autoBox(id, x));
  }
  return { render, closeCamera: () => { if (!cam) return false; cam.close(); return true; } };
})();
