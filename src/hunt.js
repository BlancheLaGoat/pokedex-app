// Page « Chasse shiny » : compteur de rencontres, et +1 automatique par le son du jeu (PC, micro) ou par la caméra (téléphone).
// Comptage dans hunt-core.js, reconnaissance dans cry-core.js (son) et eye-core.js (image), utilitaires de app.js (h, img, toast, persist, S…).
'use strict';

const Hunt = (() => {
  const H = window.HuntCore, K = window.CryCore, E = window.EyeCore;
  const mobile = !!window.api.mobile;
  const SENS = { strict: ['Stricte', 1.1], normal: ['Normale', 1], wide: ['Large', 0.85] };
  const SOUND_SENS = { strict: 0.88, normal: 0.82, wide: 0.72 }; // pour un son enregistré
  const EYE_SENS = { strict: 0.92, normal: 0.85, wide: 0.75 }; // pour un écran appris
  const REC_MAX = 10; // secondes gardées pendant un enregistrement
  let ear = null; // écoute en cours : { id, stop, note }
  let cam = null; // caméra ouverte : { id, close }
  let last = '';
  const awake = () => window.api.keepAwake(!!(ear || cam));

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
      for (const [id, f] of K.unpack(fromB64(txt))) if (!set.has(id)) set.set(id, f);
    }
    return set;
  }
  async function openSound(source) {
    if (source === 'mic') return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (source !== 'pc') return navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: source }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const s = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true }); // main.js donne le son du PC, sans rien demander
    s.getVideoTracks().forEach((t) => { t.stop(); s.removeTrack(t); });
    return s;
  }
  function note(txt) { last = txt; for (const k of ['hunt-note', 'cam-note']) { const e = $(k); if (e) e.textContent = txt; } }

  // ouvre le son et envoie chaque bloc à onPcm ; rend la fonction qui ferme tout. alive() faux : arrêté pendant le chargement
  async function capture(source, alive, onPcm, onEnd) {
    let stream = null, ctx = null;
    const close = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); if (ctx) ctx.close(); stream = ctx = null; awake(); };
    try {
      stream = await openSound(source);
      if (!stream.getAudioTracks().length) throw new Error('aucun son reçu');
      if (!alive()) { close(); return close; }
      ctx = new AudioContext({ sampleRate: K.SR });
      await ctx.audioWorklet.addModule('hunt-worklet.js');
      if (!alive()) { close(); return close; }
      const node = new AudioWorkletNode(ctx, 'ecoute', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      let level = 0;
      node.port.onmessage = (e) => {
        if (!alive()) return;
        let top = 0;
        for (const v of e.data) top = Math.max(top, Math.abs(v));
        level = Math.max(top, level * 0.7);
        const bar = $('hunt-level');
        if (bar) bar.style.width = Math.min(100, Math.round(Math.sqrt(level) * 100)) + '%';
        onPcm(e.data);
      };
      ctx.createMediaStreamSource(stream).connect(node);
      stream.getAudioTracks()[0].onended = onEnd;
      window.api.keepAwake(true);
      return close;
    } catch (e) { close(); throw e; }
  }
  const why = (e) => (e.name === 'NotAllowedError' ? 'accès au son refusé' : e.message);
  const fromB64 = (t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)).buffer;

  async function start(id) {
    stop();
    const x = all()[id], mine = { id, stop() {} }, sound = x.mode === 'sound';
    if (x.mode === 'image') { if (mobile) openCamera(id); return; }
    if (sound && !x.snd) { recordDialog(id); return; }
    ear = mine;
    note('Démarrage…');
    if (shown()) render();
    try {
      const set = sound ? K.unpack(fromB64(x.snd)) : await loadCries(S.core.games[x.v].gen);
      if (x.mode === 'one' && !set.has(x.sp)) throw new Error('le cri de ' + name(x) + ' n\'est pas disponible');
      const sens = local().sens;
      const det = K.createDetector({ set, mode: x.mode, target: x.sp, pause: x.pause, threshold: sound ? SOUND_SENS[sens] : SENS[sens][1] });
      const close = await capture(local().source, () => ear === mine, (pcm) => {
        for (const r of det.push(pcm)) {
          if (!all()[id]) return stop();
          add(id, 1);
          note((sound ? 'Ton son' : 'Cri entendu : ' + S.core.species[r.id].fr) + ' (' + Math.round(r.like * 100) + ' %) → +1');
        }
      }, () => { if (ear === mine) { stop(); note('Le son a été coupé.'); } });
      if (ear !== mine) return close();
      mine.stop = close;
      note('J\'écoute… lance une rencontre.');
      if (cam) cam.refresh();
    } catch (e) {
      if (ear === mine) ear = null;
      note('Écoute impossible : ' + why(e) + '.');
    }
    if (shown()) render();
  }

  // enregistre un son du jeu, puis laisse choisir le passage à reconnaître
  function recordDialog(id) {
    stop();
    let on = true, close = () => {}, parts = [], size = 0;
    const box = h('div', null), msg = h('p', { class: 'muted' }, 'Ouverture du son…');
    const quit = () => { on = false; close(); closeModal(); };
    const done = h('button', { class: 'primary', disabled: true, onclick: () => { on = false; close(); choose(); } }, 'Je viens de l\'entendre');
    box.append(h('p', null, 'Lance une rencontre (ou un reset) dans le jeu. Dès que la musique de combat a commencé, clique sur le bouton.'),
      h('div', { class: 'bar hunt-bar' }, h('span', { id: 'hunt-level' })), msg,
      h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: quit }, 'Annuler'), done));
    openModal(h('h3', null, 'Enregistrer un son du jeu'), box);
    const live = () => { if (on && !box.isConnected) { on = false; close(); } return on; }; // fenêtre fermée autrement
    capture(local().source, live, (pcm) => {
      parts.push(pcm); size += pcm.length;
      while (size - parts[0].length >= REC_MAX * K.SR) size -= parts.shift().length;
      if (size > 3 * K.SR && done.disabled) { done.disabled = false; msg.textContent = 'J\'enregistre : les ' + REC_MAX + ' dernières secondes sont gardées.'; }
    }, () => { if (on) msg.textContent = 'Le son a été coupé.'; }).then((c) => { close = c; if (!on) c(); }, (e) => { msg.textContent = 'Enregistrement impossible : ' + why(e) + '.'; });

    function choose() {
      const pcm = new Float32Array(size);
      let o = 0;
      for (const p of parts) { pcm.set(p, o); o += p.length; }
      const total = size / K.SR;
      let play = null;
      const hush = () => { if (play) { play.close(); play = null; } };
      const len = select([[1, '1 s'], [1.5, '1,5 s'], [2, '2 s'], [3, '3 s']], 2, () => place());
      const from = h('input', { type: 'range', min: 0, step: 0.1, 'aria-label': 'Début du passage', oninput: () => label() });
      const at = h('span', { class: 'muted' });
      const label = () => { at.textContent = (+from.value).toFixed(1).replace('.', ',') + ' s'; };
      const place = () => { from.max = Math.max(0, total - len.value).toFixed(1); from.value = K.suggestStart(pcm, +len.value); label(); };
      const piece = () => { const a = Math.round(from.value * K.SR); return pcm.slice(a, a + Math.round(len.value * K.SR)); };
      const listen = () => {
        hush();
        const cut = piece(), ctx = play = new AudioContext(), buf = ctx.createBuffer(1, cut.length, K.SR), src = ctx.createBufferSource();
        buf.copyToChannel(cut, 0); src.buffer = buf; src.connect(ctx.destination); src.onended = () => { if (play === ctx) hush(); }; src.start();
      };
      const save = () => {
        let p;
        try { p = K.soundprint(piece()); } catch { toast('Ce passage est silencieux, choisis-en un autre'); return; }
        hush();
        const x = all()[id];
        if (x) { x.snd = btoa(String.fromCharCode(...new Uint8Array(K.pack(new Map([[0, p]]))))); x.mode = 'sound'; persist(); }
        closeModal(); render(); toast('Son enregistré');
      };
      box.replaceChildren(h('p', null, 'Écoute le passage proposé. Il doit contenir le début du combat, et rien que tu entendes ailleurs dans le jeu.'),
        h('div', { class: 'tool-ctrl' }, field('Début', from), at, field('Durée', len), h('button', { onclick: listen }, 'Écouter')),
        h('div', { class: 'modal-actions modal-row' }, h('button', { class: 'ghost', onclick: () => { hush(); recordDialog(id); } }, 'Recommencer'), h('button', { class: 'primary', onclick: save }, 'Utiliser ce son')));
      place();
    }
  }
  function stop() {
    if (!ear) return;
    const e = ear;
    ear = null;
    e.stop();
    note('');
    if (cam) cam.refresh();
    if (shown()) render();
  }

  // ---------------------------------------------------------------- caméra (téléphone) : l'image, et par-dessus le Pokémon et le compteur
  async function openCamera(id) {
    if (cam) cam.close();
    const x = all()[id];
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
    const arm = () => { eye = x.mode === 'image' && x.img ? E.createWatcher({ ref: E.fromText(x.img), pause: x.pause, threshold: EYE_SENS[local().sens] }) : null; };
    const mine = {
      id,
      refresh() {
        const on = !!ear && ear.id === id, image = x.mode === 'image';
        guide.classList.toggle('hidden', !image);
        act.replaceChildren(image ? h('button', { onclick: learn }, x.img ? 'Apprendre un autre écran' : 'Apprendre cet écran') : h('button', { onclick: () => (on ? stop() : start(id)) }, on ? 'Arrêter l\'écoute' : 'Écouter le jeu'));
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
    cam = mine;
    document.body.append(box);
    document.body.classList.add('cam-open'); // bouton Retour : voir web/mobile.js
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (cam !== mine) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream;
      document.addEventListener('visibilitychange', back);
      awake(); arm(); mine.refresh();
      if (x.mode === 'image') note(x.img ? 'Je cherche l\'écran appris…' : 'Place l\'écran du jeu dans le cadre, attends l\'écran voulu, puis appuie sur « Apprendre ».');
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
    if (ear && ear.id === id) stop();
    x.done = x.done ? 0 : 1;
    if (x.done) { setRec(x.v, x.sp, { c: 1, s: 1 }); toast('Bravo ! ' + name(x) + ' shiny en ' + fmt(x.n) + ' rencontres'); }
    persist(); renderNav(); render();
  }

  function autoBox(id, x) {
    const on = !!ear && ear.id === id, set = (k, v) => { x[k] = v; persist(); render(); };
    const first = mobile ? 'mic' : 'pc', image = x.mode === 'image';
    if (mobile && local().source === 'pc') local().source = first;
    const src = select([mobile ? ['mic', 'Micro du téléphone'] : ['pc', 'Son du PC (émulateur)']], first, (v) => { local().source = v; persist(); }, on);
    navigator.mediaDevices.enumerateDevices().then((l) => {
      l.filter((d) => d.kind === 'audioinput' && d.deviceId && !(mobile && !d.label) && d.deviceId !== 'default' && d.deviceId !== 'communications').forEach((d) => src.append(h('option', { value: d.deviceId, selected: d.deviceId === local().source }, d.label || 'Micro')));
      if (src.value !== local().source) local().source = src.value; // appareil débranché
    });
    return h('div', { class: 'box' }, h('h4', null, 'Comptage automatique'),
      h('div', { class: 'tool-ctrl' },
        field('+1 quand', select([['any', 'un Pokémon crie'], ['one', name(x) + ' crie'], ['sound', 'j\'entends mon son enregistré'], ...(mobile || image ? [['image', 'je vois l\'écran appris (caméra)']] : [])], x.mode, (v) => set('mode', v), on)),
        field('Pause après un +1', select([3, 5, 8, 12, 20].map((s) => [s, s + ' s']), x.pause, (v) => set('pause', +v), on)),
        field('Sensibilité', select(Object.entries(SENS).map(([k, v]) => [k, v[0]]), local().sens, (v) => { local().sens = v; persist(); }, on)),
        image ? null : field('Écouter', src)),
      image && !mobile ? h('p', null, 'Cette chasse se compte avec la caméra du téléphone. Le compteur reste synchronisé ici.') :
      h('div', { class: 'modal-row' }, h('button', { class: 'primary', onclick: () => (on ? stop() : start(id)) }, image ? 'Ouvrir la caméra' : on ? 'Arrêter l\'écoute' : x.mode === 'sound' && !x.snd ? 'Enregistrer un son' : 'Écouter le jeu'),
        x.mode === 'sound' && x.snd && !on ? h('button', { class: 'ghost', onclick: () => recordDialog(id) }, 'Changer le son') : null,
        mobile && !image ? h('button', { onclick: () => openCamera(id) }, 'Afficher la caméra') : null,
        on ? h('div', { class: 'bar hunt-bar' }, h('span', { id: 'hunt-level' })) : null, h('span', { id: 'hunt-note', class: 'muted' }, last)),
      h('p', { class: 'muted' }, image ? 'Pose le téléphone face à l\'écran, sans qu\'il bouge. Choisis un écran fixe qui ne passe qu\'une fois par rencontre ou par reset, comme l\'écran titre. Pour des rencontres dans un jeu en 3D, le son est plus sûr.' : x.mode === 'sound' ? 'Enregistre un son qui revient à chaque rencontre, comme le début de la musique de combat : +1 à chaque fois qu\'il est entendu. Pour des resets, choisis un son qui ne passe qu\'une fois par reset. Coupe les autres sons autour.' : 'La pause évite de compter aussi le cri de ton propre Pokémon. Laisse le jeu à vitesse normale et coupe les autres sons. ' + (mobile ? 'Au micro, les cris sont souvent mal reconnus : « mon son enregistré » est plus sûr. ' : '') + 'Si un Pokémon n\'est pas reconnu, passe la sensibilité sur « Large ».'));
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
