// Page « Chasse shiny » : compteur de rencontres par Pokémon cherché.
// Sur PC, +1 automatique en lisant la phrase de rencontre dans la fenêtre du jeu (phrases reconnues par text-core.js).
// Comptage dans hunt-core.js, utilitaires de app.js (h, img, toast, persist, S…).
'use strict';

const Hunt = (() => {
  const H = window.HuntCore;

  const all = () => S.save.tracking.chasses || {};
  const local = () => S.save.settings.hunt || (S.save.settings.hunt = { cur: null }); // propre à l'appareil
  const list = () => Object.entries(all()).filter(([, x]) => !x.done).sort((a, b) => (a[0] < b[0] ? 1 : -1)); // en cours
  const current = () => { const id = local().cur; return all()[id] && !all()[id].done ? id : (list()[0] || [null])[0]; };
  const name = (x) => S.core.species[x.sp].fr;
  const fmt = (n) => (n || 0).toLocaleString('fr-FR');

  function add(id, d) {
    const x = all()[id];
    if (!x) return;
    H.bump(x, d);
    persist();
    for (const e of document.querySelectorAll(`[data-hunt="${id}"]`)) e.textContent = fmt(x.n);
  }

  // ---------------------------------------------------------------- lecture du jeu (PC)
  // on lit seulement la boîte de texte : en bas de l'écran, ou au milieu quand deux écrans sont empilés (DS, 3DS)
  const BANDS = [[0.75, 0.25], [0.36, 0.2]];
  const TICK = 200; // la phrase ne reste parfois qu'une seconde
  let watch = null; // { id, stream, last }
  const say = (t) => { if (watch) watch.last = t; const e = $('hunt-watch'); if (e) e.textContent = t; };
  function createGrabber(video) {
    const canvas = h('canvas'), small = h('canvas', { width: 160, height: 120 });
    const c = canvas.getContext('2d', { willReadFrequently: true }), sc = small.getContext('2d', { willReadFrequently: true });
    let box = null, size = '';
    return {
      look() {
        const now = video.videoWidth + 'x' + video.videoHeight;
        if (now !== size) { size = now; box = null; } // fenêtre redimensionnée
        sc.drawImage(video, 0, 0, 160, 120);
        box = window.TextCore.grow(box, sc.getImageData(0, 0, 160, 120).data, 160, 120);
        return !!box;
      },
      async band([top, height]) {
        const bw = (box.x1 - box.x0) * video.videoWidth, bh = (box.y1 - box.y0) * video.videoHeight;
        const w = canvas.width = 1400, hh = canvas.height = Math.max(40, Math.round(bh * height * 1400 / bw));
        c.imageSmoothingQuality = 'high';
        c.drawImage(video, box.x0 * video.videoWidth, box.y0 * video.videoHeight + bh * top, bw, bh * height, 0, 0, w, hh);
        const px = c.getImageData(0, 0, w, hh), gray = new Uint8ClampedArray(w * hh);
        for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * px.data[i * 4] + 0.587 * px.data[i * 4 + 1] + 0.114 * px.data[i * 4 + 2];
        const ink = window.TextCore.ink(gray, w, hh);
        if (!ink) return null;
        for (let i = 0; i < ink.length; i++) px.data.fill(ink[i], i * 4, i * 4 + 3);
        c.putImageData(px, 0, 0);
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        return new Uint8Array(await blob.arrayBuffer());
      },
    };
  }
  function stopWatch(msg) {
    if (!watch) return;
    for (const t of watch.stream.getTracks()) t.stop();
    watch = null;
    window.api.gameStop();
    if (msg) toast(msg);
    if (S.view.type === 'hunt') render();
  }
  async function startWatch(id, source) {
    stopWatch();
    let stream;
    try { await window.api.gameChoose(source.id); stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10 }, audio: false }); }
    catch { toast('Impossible de lire cette fenêtre'); return; }
    const me = watch = { id, stream, last: 'Lecture de « ' + source.name + ' »…' };
    const names = new Map(Object.values(S.core.species).map((s) => [s.id, [s.fr, s.en]]));
    const mode = local().only ? 'one' : 'any';
    const reader = window.TextCore.createReader({ names, mode, target: all()[id].sp });
    stream.getVideoTracks()[0].onended = () => { if (watch === me) stopWatch('Fenêtre du jeu fermée : comptage arrêté'); };
    const video = h('video', { muted: true }), grabber = createGrabber(video);
    video.srcObject = stream;
    render();
    try {
      await video.play();
      while (watch === me) {
        const t0 = performance.now();
        if (video.videoWidth && grabber.look()) for (const band of BANDS) {
          const png = await grabber.band(band);
          if (watch !== me) return;
          if (!png) continue;
          const text = await window.api.gameRead(png);
          if (watch !== me) return;
          const hit = reader.push(text, performance.now() / 1000);
          if (!hit) continue;
          if (!all()[id] || all()[id].done) { stopWatch(); return; }
          if (!hit.more) add(id, 1);
          say('+1 : ' + (hit.id ? S.core.species[hit.id].fr : 'Pokémon sauvage') + ', à ' + new Date().toLocaleTimeString('fr-FR'));
        }
        await new Promise((r) => setTimeout(r, Math.max(50, TICK - (performance.now() - t0))));
      }
    } catch (e) { console.error(e); if (watch === me) stopWatch('La lecture du jeu s\'est arrêtée'); }
  }
  async function watchDialog(id) {
    const wins = await window.api.gameWindows();
    openModal(h('h3', null, 'Choisis la fenêtre du jeu'), h('p', { class: 'muted' }, 'Lance le jeu d\'abord, et ne réduis pas sa fenêtre.'),
      h('div', { class: 'hunt-wins' }, wins.map((w) => h('button', { onclick: () => { closeModal(); startWatch(id, w); } }, h('img', { src: w.thumb, alt: '' }), h('span', null, w.name)))),
      wins.length ? null : h('p', null, 'Aucune fenêtre trouvée.'),
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: closeModal }, 'Annuler'), h('button', { class: 'ghost', onclick: () => watchDialog(id) }, 'Actualiser')));
  }
  function watchBox(id) {
    const on = watch && watch.id === id;
    return h('div', { class: 'box hunt-auto' }, h('b', null, '+1 automatique'),
      select([['', 'à chaque Pokémon sauvage'], ['1', 'seulement pour ' + name(all()[id])]], local().only ? '1' : '', (v) => { local().only = !!v; persist(); if (on) stopWatch('Comptage arrêté : relance-le avec ce réglage'); }),
      h('button', { class: on ? 'ghost' : 'primary', onclick: () => (on ? stopWatch() : watchDialog(id)) }, on ? 'Arrêter' : 'Choisir la fenêtre du jeu'),
      h('div', { class: 'muted', id: 'hunt-watch' }, on ? watch.last : 'L\'appli lit les phrases comme « Un Étourmi sauvage apparaît ! » (jeux en français ou en anglais).'));
  }

  // ---------------------------------------------------------------- page
  const select = (opts, value, onchange) => h('select', { onchange: (e) => onchange(e.target.value) }, opts.map(([k, t]) => h('option', { value: k, selected: String(k) === String(value) }, t)));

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
      local().cur = id; local().tab = 'hunt';
      persist(); closeModal(); render();
    };
    mons.ondblclick = ok;
    openModal(h('h3', null, 'Nouvelle chasse'), h('div', { class: 'modal-row' }, game, q), mons,
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: closeModal }, 'Annuler'), h('button', { class: 'primary', onclick: ok }, 'Commencer')));
    fill();
    q.focus();
  }
  function removeDialog(id) {
    openModal(h('h3', null, 'Supprimer cette chasse ?'), h('p', null, name(all()[id]) + ' : ' + fmt(all()[id].n) + ' rencontres. Le compteur sera perdu, sur tous tes appareils liés.' + (all()[id].done ? ' Le shiny restera coché dans ton Pokédex.' : '')),
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: closeModal }, 'Annuler'), h('button', { class: 'primary', onclick: () => {
        if (watch && watch.id === id) stopWatch();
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
    if (watch && watch.id === id) stopWatch();
    setRec(x.v, x.sp, H.finish(x, isS(x.v, x.sp), Date.now()));
    local().tab = 'mine';
    toast('Bravo ! ' + name(x) + ' shiny en ' + fmt(x.n) + ' rencontres');
    persist(); renderNav(); render();
  }
  function resume(id) {
    const x = all()[id], undo = H.resume(x);
    if (undo) setRec(x.v, x.sp, undo);
    local().cur = id; local().tab = 'hunt';
    persist(); closeModal(); renderNav(); render();
  }

  // ---------------------------------------------------------------- mes shiny
  // Pokémon d'une case du Pokédex : « 25 », « f10101 » (forme) ou « g25 » (femelle)
  function monOf(key) {
    if (key[0] === 'f') {
      const f = S.core.forms[key.slice(1)];
      const sid = f && Object.keys(S.core.species).find((id) => S.core.species[id].vars.some((p) => S.core.pokemon[p].forms.includes(f.id)));
      return sid ? { spr: f.spr, name: S.core.species[sid].fr, form: f.fname || f.name } : null;
    }
    const female = key[0] === 'g', sid = female ? key.slice(1) : key;
    return S.core.species[sid] && S.defForm[sid] ? { spr: S.defForm[sid].spr, name: S.core.species[sid].fr + (female ? ' ♀' : ''), female } : null;
  }
  function shinyDialog(x) {
    openModal(h('h3', null, monOf(x.key).name + ' shiny'), h('p', null, vName(x.v) + ' : ' + fmt(x.n) + ' rencontres' + (x.at ? ', trouvé le ' + new Date(x.at).toLocaleDateString('fr-FR') : '') + '.'),
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: () => resume(x.id) }, 'Reprendre la chasse'), h('button', { class: 'ghost', onclick: () => countDialog(x.id) }, 'Corriger le nombre'),
        h('button', { class: 'ghost', onclick: () => removeDialog(x.id) }, 'Supprimer'), h('button', { class: 'primary', onclick: closeModal }, 'Fermer')));
  }
  function renderMine(content, mine) {
    if (!mine.length) { content.append(h('div', { class: 'box muted' }, 'Aucun shiny pour l\'instant. Ceux de tes chasses terminées et ceux cochés dans le Pokédex apparaîtront ici.')); return; }
    content.append(h('div', { class: 'shiny-grid' }, mine.map((x) => {
      const m = monOf(x.key);
      return h(x.id ? 'button' : 'div', { class: 'shiny-card', onclick: x.id ? () => shinyDialog(x) : null }, img(m.spr, true, m.female, m.name + ' shiny'), h('b', null, m.name), m.form ? h('small', null, m.form) : null, h('small', null, vName(x.v)),
        x.id ? h('span', null, h('span', { 'data-hunt': x.id }, fmt(x.n)), ' rencontres') : h('small', null, 'coché dans le Pokédex'), x.at ? h('small', null, new Date(x.at).toLocaleDateString('fr-FR')) : null);
    })));
  }

  function render() {
    $('banner').classList.add('hidden');
    $('title').textContent = 'Chasse shiny';
    const mine = H.shinies(S.save.tracking).filter((x) => S.core.games[x.v] && monOf(x.key)), onMine = local().tab === 'mine';
    $('subtitle').textContent = onMine ? 'Tous les shiny que tu as eus.' : 'Choisis ta cible, puis +1 à chaque rencontre ou reset.';
    $('progress').innerHTML = ''; $('tabs').innerHTML = '';
    for (const [key, label] of [['hunt', 'Chasses en cours'], ['mine', 'Mes shiny (' + fmt(mine.length) + ')']]) $('tabs').append(h('button', { class: 'tab' + (onMine === (key === 'mine') ? ' active' : ''), onclick: () => { local().tab = key; persist(); render(); } }, label));
    for (const id of ['toolbar', 'chips', 'legend']) $(id).classList.add('hidden');
    clearInterval(S.honeyTimer);
    S.toolTurn = (S.toolTurn || 0) + 1; // annule un outil encore en chargement
    const content = $('content'), id = current(), x = all()[id];
    content.innerHTML = '';
    if (onMine) { renderMine(content, mine); return; }
    local().cur = id; // la chasse affichée reste la même quand l'ordre de la liste change
    for (const y of Object.values(all())) for (const k of ['mode', 'pause', 'snd', 'img']) delete y[k]; // restes des anciens comptages automatiques
    content.append(h('div', { class: 'hunt-list' }, list().map(([k, y]) => h('button', { class: 'hunt-item' + (k === id ? ' active' : ''), onclick: () => { local().cur = k; persist(); render(); } },
      img(S.defForm[y.sp].spr, true, false, ''), h('span', null, name(y), h('small', null, S.core.games[y.v].name)), h('b', { 'data-hunt': k }, fmt(y.n)))),
      h('button', { class: 'hunt-item', onclick: createDialog }, '+ Nouvelle chasse')));
    if (!x) { content.append(h('div', { class: 'box muted' }, 'Aucune chasse en cours. Crée-en une pour commencer à compter.')); return; }
    content.append(h('div', { class: 'hunt-main' },
      img(S.defForm[x.sp].spr, true, false, name(x) + ' shiny'), h('h2', null, name(x)), h('div', { class: 'muted' }, vName(x.v)),
      h('button', { class: 'hunt-count', title: 'Corriger le compteur', 'data-hunt': id, onclick: () => countDialog(id) }, fmt(x.n)), h('div', { class: 'muted' }, 'rencontres'),
      h('div', { class: 'hunt-btns' }, h('button', { onclick: () => add(id, -1) }, '−1'), h('button', { class: 'plus', onclick: () => add(id, 1) }, '+1')),
      h('div', { class: 'hunt-foot' }, h('button', { class: 'ghost', onclick: () => found(id) }, 'Shiny trouvé !'), h('button', { class: 'ghost', onclick: () => removeDialog(id) }, 'Supprimer'))));
    if (window.api.gameWindows) content.append(watchBox(id)); // PC seulement
  }
  return { render };
})();
