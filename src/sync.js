// Lien entre le PC et le téléphone : envoie et reçoit le suivi (fusion et chiffrement dans sync-core.js).
'use strict';

const Sync = (() => {
  const C = window.SyncCore;
  let running = null, again = false, timer = null, state = 'off', detail = '';
  const link = () => S.save.sync; // { code, rev, base }
  const listeners = [];
  const live = window.createLive({ Socket: window.WebSocket, onChange: (rev) => { if (link() && (!rev || rev !== link().rev)) run(); } });
  async function listen() { // reste branché sur le relais tant que l'appareil est lié
    const L = link();
    if (!L) return live.close();
    const url = window.SYNC_URL.replace(/^http/, 'ws') + '/v1/' + await C.roomOf(L.code) + '/live';
    if (link() === L) live.open(url);
  }
  function setState(s, d = '') {
    state = s; detail = d;
    const b = $('btn-sync');
    if (b) b.textContent = { off: 'Lier PC et téléphone', busy: 'Synchronisation…', ok: 'Synchronisé ✓', wait: 'Hors connexion', error: 'Synchronisation : problème' }[s];
    listeners.forEach((f) => f());
  }

  async function call(code, body, rev) {
    const url = window.SYNC_URL + '/v1/' + await C.roomOf(code) + (rev ? '?rev=' + rev : '');
    const r = await fetch(url, { signal: AbortSignal.timeout(15000), ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
    if (![200, 404, 409].includes(r.status)) throw new Error('relais indisponible (' + r.status + ')');
    return { status: r.status, doc: await r.json() };
  }

  // on ne redessine pas la page pendant une saisie
  const typing = () => { const a = document.activeElement; return !!a && a.id !== 'q' && ['INPUT', 'SELECT', 'TEXTAREA'].includes(a.tagName) && a.type !== 'checkbox' && !a.closest('#modal'); };
  function redraw() {
    const y = $('content').scrollTop, d = $('drawer').scrollTop;
    renderNav(); render();
    $('content').scrollTop = y; $('drawer').scrollTop = d;
  }

  async function once() {
    const L = link();
    let { status, doc } = await call(L.code, null, L.rev);
    for (let i = 0; i < 6; i++) {
      if (link() !== L) return; // délié entre-temps
      const known = status === 404 ? null : doc.rev;
      const remote = status === 404 ? null : doc.data ? await C.open(L.code, doc.data) : L.base;
      if (link() !== L) return;
      // à partir d'ici et jusqu'à l'envoi, rien d'asynchrone : une coche faite entre-temps ne peut pas se perdre
      const local = C.extract(S.save);
      const merged = remote ? C.merge(L.base, local, remote) : local;
      if (!C.eq(merged, local)) {
        if (typing()) { schedule(4000); return; }
        C.apply(S.save, merged);
        window.api.writeSave(S.save);
        redraw();
      }
      if (remote && C.eq(merged, remote)) { L.rev = known; L.base = merged; window.api.writeSave(S.save); return; }
      const res = await call(L.code, { rev: known, data: await C.seal(L.code, merged) });
      if (link() !== L) return;
      if (res.status === 200) { L.rev = res.doc.rev; L.base = merged; window.api.writeSave(S.save); return; }
      // l'autre appareil a écrit juste avant : on refusionne avec sa version
      doc = res.doc; status = doc.rev ? 200 : 404;
    }
    schedule(5000);
  }

  function run() {
    if (!link() || !window.SYNC_URL) return Promise.resolve();
    if (running) { again = true; return running; }
    if (state !== 'ok') setState('busy');
    running = once().then(() => setState(link() ? 'ok' : 'off'), (e) => {
      const offline = !navigator.onLine || e.name === 'TypeError' || e.name === 'TimeoutError';
      setState(offline ? 'wait' : 'error', offline ? '' : e.message || e.name);
      schedule(10000);
    }).finally(() => { running = null; if (again) { again = false; run(); } });
    return running;
  }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(run, ms); }

  async function create() {
    S.save.sync = { code: C.newCode(), rev: null, base: null };
    await run();
    if (state !== 'ok') { const why = detail; delete S.save.sync; setState('off'); throw new Error(why || 'pas de connexion'); }
    listen();
  }
  async function join(code) {
    if ((await call(code)).status === 404) throw new Error('code inconnu');
    S.save.sync = { code, rev: null, base: null }; // base vide : les deux suivis s'additionnent
    window.api.writeSave(S.save);
    await run();
    listen();
  }
  function unlink() { delete S.save.sync; live.close(); window.api.writeSave(S.save); setState('off'); }

  // ---------------------------------------------------------------- fenêtre
  function qr(text) {
    const q = window.qrcode(0, 'M');
    q.addData(text); q.make();
    return h('img', { class: 'sync-qr', src: q.createDataURL(6, 12), alt: 'QR code à scanner avec le téléphone' });
  }
  function dialog() {
    const msg = h('p', { class: 'muted' });
    const close = h('button', { class: 'ghost', onclick: closeModal }, 'Fermer');
    const act = (label, fn, cls = 'primary') => {
      const b = h('button', { class: cls, onclick: async () => {
        b.disabled = true; msg.textContent = 'Connexion…';
        try { await fn(); dialog(); } catch (e) { b.disabled = false; msg.textContent = 'Échec : ' + (e.name === 'TypeError' || e.name === 'TimeoutError' ? 'pas de connexion' : e.message) + '.'; }
      } }, label);
      return b;
    };
    if (link()) {
      const code = link().code;
      const info = () => { msg.textContent = { ok: 'Tout est synchronisé.', busy: 'Synchronisation…', wait: 'Hors connexion : ce sera envoyé dès le retour d\'Internet.', error: 'Problème : ' + detail + '. Nouvel essai automatique.' }[state] || ''; };
      openModal(h('h3', null, 'PC et téléphone liés'),
        h('p', null, 'Scanne ce QR code avec l\'appareil photo du téléphone. La page qui s\'ouvre te donne l\'APK à installer, puis le bouton pour relier l\'appli.'),
        qr(window.WEB_APP_URL + 'telephone.html#lier=' + code),
        h('p', null, 'Ou tape ce code sur l\'autre appareil :'), h('div', { class: 'sync-code' }, C.showCode(code)),
        h('p', { class: 'muted' }, 'Garde ce code pour toi : il donne accès à ton suivi.'), msg,
        h('div', { class: 'modal-actions' }, h('button', { class: 'ghost', onclick: () => { unlink(); dialog(); } }, 'Délier cet appareil'), close));
      info();
      listeners.length = 0; listeners.push(() => { if (msg.isConnected) info(); });
      return;
    }
    const input = h('input', { class: 'sync-input', placeholder: 'Code de l\'autre appareil', autocomplete: 'off', spellcheck: 'false' });
    openModal(h('h3', null, 'Lier PC et téléphone'),
      h('p', null, 'Captures, shiny, équipes et minuteurs restent identiques sur tes appareils. À la première liaison, les deux suivis s\'additionnent : rien n\'est effacé.'),
      h('div', { class: 'modal-row' }, act('Créer un lien', create)),
      h('p', { class: 'muted' }, 'Tu as déjà un code ?'),
      h('div', { class: 'modal-row' }, input, act('Lier', async () => { const c = C.parseCode(input.value); if (!c) throw new Error('ce code n\'est pas complet'); await join(c); }, 'ghost sync-join')),
      msg, h('div', { class: 'modal-actions' }, close));
  }
  // arrivée par le QR code : on demande avant de lier
  function fromHash() {
    const m = /^#lier=(.+)$/.exec(location.hash);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    ask(m[1]);
  }
  function ask(txt) {
    const code = C.parseCode(txt);
    if (!code || (link() && link().code === code)) return;
    const msg = h('p', { class: 'muted' });
    const go = h('button', { class: 'primary', onclick: async () => {
      go.disabled = true; msg.textContent = 'Connexion…';
      try { await join(code); closeModal(); toast('Appareils liés'); } catch (e) { go.disabled = false; msg.textContent = 'Échec : ' + (e.name === 'TypeError' ? 'pas de connexion' : e.message) + '.'; }
    } }, 'Lier');
    openModal(h('h3', null, 'Lier cet appareil ?'), h('p', null, 'Le suivi de cet appareil et celui du QR code vont s\'additionner, puis rester identiques. N\'accepte que si ce QR code vient de ton propre Pokédex.'), msg,
      h('div', { class: 'modal-actions' }, h('button', { class: 'ghost', onclick: closeModal }, 'Annuler'), go));
  }

  function start() {
    const b = $('btn-sync');
    if (!window.SYNC_URL) { b.classList.add('hidden'); return; }
    b.onclick = dialog;
    setState('off');
    run(); listen();
    // secours si la connexion permanente est bloquée ou coupée
    setInterval(() => { if (!document.hidden && !live.connected()) { live.wake(); run(); } }, 30000);
    for (const ev of ['focus', 'online', 'hashchange']) window.addEventListener(ev, () => { fromHash(); live.wake(); run(); });
    document.addEventListener('visibilitychange', () => { live.wake(); run(); }); // à l'ouverture : recevoir ; en quittant : envoyer
    fromHash();
    if (window.api.onLink) window.api.onLink(ask);
  }
  return { start, live, changed: () => { if (link()) schedule(200); }, run, create, join, unlink, dialog, state: () => state };
})();
