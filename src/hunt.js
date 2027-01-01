// Page « Chasse shiny » : compteur de rencontres, et +1 automatique quand un cri est reconnu dans le son du jeu (PC).
// Comptage dans hunt-core.js, reconnaissance dans cry-core.js, utilitaires de app.js (h, img, toast, persist, S…).
'use strict';

const Hunt = (() => {
  const H = window.HuntCore, K = window.CryCore;
  const SENS = { strict: ['Stricte', 0.7], normal: ['Normale', 0.63], wide: ['Large', 0.55] };
  let ear = null; // écoute en cours : { id, stop, note }
  let last = '';

  const all = () => S.save.tracking.chasses || {};
  const local = () => S.save.settings.hunt || (S.save.settings.hunt = { cur: null, source: 'pc', sens: 'normal' }); // propre à l'appareil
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

  // ---------------------------------------------------------------- écoute du son
  async function loadCries(gen) {
    const set = new Map();
    for (const key of H.crySets(gen)) {
      const txt = await window.api.readData('cries/' + key + '.b64');
      if (!txt) continue;
      for (const [id, f] of K.unpack(Uint8Array.from(atob(txt.trim()), (c) => c.charCodeAt(0)).buffer)) if (!set.has(id)) set.set(id, f);
    }
    return set;
  }
  async function openSound(source) {
    if (source !== 'pc') return navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: source }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const s = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }); // main.js donne le son du PC, sans rien demander
    s.getVideoTracks().forEach((t) => { t.stop(); s.removeTrack(t); });
    return s;
  }
  function note(txt) { last = txt; const e = $('hunt-note'); if (e) e.textContent = txt; }

  async function start(id) {
    stop();
    const x = all()[id], mine = { id, stop() {} };
    ear = mine;
    note('Démarrage…');
    if (shown()) render();
    let stream = null, ctx = null;
    const close = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); if (ctx) ctx.close(); window.api.keepAwake(false); };
    try {
      const set = await loadCries(S.core.games[x.v].gen);
      if (x.mode === 'one' && !set.has(x.sp)) throw new Error('le cri de ' + name(x) + ' n\'est pas disponible');
      stream = await openSound(local().source);
      if (!stream.getAudioTracks().length) throw new Error('aucun son reçu');
      if (ear !== mine) return close(); // arrêté pendant le chargement
      const det = K.createDetector({ set, mode: x.mode, target: x.sp, pause: x.pause, threshold: SENS[local().sens][1] });
      ctx = new AudioContext({ sampleRate: K.SR });
      await ctx.audioWorklet.addModule('hunt-worklet.js');
      if (ear !== mine) return close();
      const node = new AudioWorkletNode(ctx, 'ecoute', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      let level = 0;
      node.port.onmessage = (e) => {
        if (ear !== mine) return;
        const pcm = e.data;
        let top = 0;
        for (const s of pcm) top = Math.max(top, Math.abs(s));
        level = Math.max(top, level * 0.7);
        const bar = $('hunt-level');
        if (bar) bar.style.width = Math.min(100, Math.round(Math.sqrt(level) * 100)) + '%';
        for (const r of det.push(pcm)) {
          if (!all()[id]) return stop();
          add(id, 1);
          note('Cri entendu : ' + S.core.species[r.id].fr + ' (' + Math.round(r.score * 100) + ' %) → +1');
        }
      };
      ctx.createMediaStreamSource(stream).connect(node);
      mine.stop = close;
      stream.getAudioTracks()[0].onended = () => { if (ear === mine) { stop(); note('Le son a été coupé.'); } };
      window.api.keepAwake(true);
      note('J\'écoute… lance une rencontre.');
    } catch (e) {
      close();
      if (ear === mine) ear = null;
      note('Écoute impossible : ' + (e.name === 'NotAllowedError' ? 'accès au son refusé' : e.message) + '.');
    }
    if (shown()) render();
  }
  function stop() {
    if (!ear) return;
    const e = ear;
    ear = null;
    e.stop();
    note('');
    if (shown()) render();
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
      (S.save.tracking.chasses || (S.save.tracking.chasses = {}))[id] = { sp: +mons.value, v: +game.value, n: 0, mode: 'any', pause: 8 };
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
        if (ear && ear.id === id) stop();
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
    if (ear && ear.id === id) stop();
    x.done = x.done ? 0 : 1;
    if (x.done) { setRec(x.v, x.sp, { c: 1, s: 1 }); toast('Bravo ! ' + name(x) + ' shiny en ' + fmt(x.n) + ' rencontres'); }
    persist(); renderNav(); render();
  }

  function autoBox(id, x) {
    if (!window.api.keepAwake) return h('div', { class: 'box muted' }, 'Le comptage automatique se fait pour l\'instant sur le PC. Le compteur reste synchronisé ici.');
    const on = !!ear && ear.id === id, set = (k, v) => { x[k] = v; persist(); render(); };
    const src = select([['pc', 'Son du PC (émulateur)']], 'pc', (v) => { local().source = v; persist(); }, on);
    navigator.mediaDevices.enumerateDevices().then((l) => {
      l.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications').forEach((d) => src.append(h('option', { value: d.deviceId, selected: d.deviceId === local().source }, d.label || 'Micro')));
      if (src.value !== local().source) local().source = src.value; // appareil débranché
    });
    return h('div', { class: 'box' }, h('h4', null, 'Comptage automatique par le son'),
      h('div', { class: 'tool-ctrl' },
        field('+1 quand', select([['any', 'un Pokémon crie'], ['one', name(x) + ' crie']], x.mode, (v) => set('mode', v), on)),
        field('Pause après un +1', select([3, 5, 8, 12, 20].map((s) => [s, s + ' s']), x.pause, (v) => set('pause', +v), on)),
        field('Sensibilité', select(Object.entries(SENS).map(([k, v]) => [k, v[0]]), local().sens, (v) => { local().sens = v; persist(); }, on)),
        field('Écouter', src)),
      h('div', { class: 'modal-row' }, h('button', { class: 'primary', onclick: () => (on ? stop() : start(id)) }, on ? 'Arrêter l\'écoute' : 'Écouter le jeu'),
        on ? h('div', { class: 'bar hunt-bar' }, h('span', { id: 'hunt-level' })) : null, h('span', { id: 'hunt-note', class: 'muted' }, last)),
      h('p', { class: 'muted' }, 'La pause évite de compter aussi le cri de ton propre Pokémon. Laisse le jeu à vitesse normale et coupe les autres sons du PC. Si un Pokémon n\'est pas reconnu, passe la sensibilité sur « Large ».'));
  }

  function render() {
    $('banner').classList.add('hidden');
    $('title').textContent = 'Chasse shiny';
    $('subtitle').textContent = 'Compte tes rencontres et tes resets, à la main ou avec le son du jeu.';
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
    if (!x.done) content.append(autoBox(id, x));
  }
  return { render };
})();
