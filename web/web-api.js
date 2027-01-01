// Téléphone (APK Android et version web) : remplace ce que main.js / preload.js font sur PC. Ajouté par tools/build_web.js.
'use strict';
(() => {
  const KEY = 'pokedex-suivi';
  window.HB_ROOT = window.SYNC_URL + '/hb/';
  function pick() {
    return new Promise((resolve) => {
      const i = document.createElement('input');
      i.type = 'file';
      i.onchange = () => resolve(i.files[0] || null);
      i.oncancel = () => resolve(null);
      i.click();
    });
  }
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform()); // vrai dans l'APK
  const P = native ? Cap.Plugins : {};
  let waiting = null;
  let notify = () => {};
  let fullWarned = false;
  // écran allumé pendant une chasse automatique ; Android le relâche quand l'appli passe en arrière-plan, on le redemande au retour
  let wantAwake = false, lock = null;
  async function wake() {
    if (!wantAwake || document.hidden || !navigator.wakeLock || (lock && !lock.released)) return;
    try { lock = await navigator.wakeLock.request('screen'); if (!wantAwake) lock.release(); } catch { /* économie d'énergie */ }
  }
  document.addEventListener('visibilitychange', wake);

  window.api = {
    mobile: true,
    async keepAwake(on) { wantAwake = on; if (on) await wake(); else if (lock) { lock.release(); lock = null; } },
    async readData(rel) {
      const r = await fetch('data/' + rel);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(rel + ' : ' + r.status);
      return r.text();
    },
    async loadSave() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
    async writeSave(o) {
      try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch {
        if (!fullWarned) toast('Enregistrement impossible : la mémoire du navigateur est pleine');
        fullWarned = true;
        return false;
      }
    },
    async exportSave(o) {
      if (native) { // enregistre puis ouvre le partage d'Android (Drive, Fichiers, message…)
        const f = await P.Filesystem.writeFile({ path: 'pokedex-suivi.json', data: JSON.stringify(o, null, 1), directory: 'CACHE', encoding: 'utf8' });
        try { await P.Share.share({ title: 'Suivi Pokédex', files: [f.uri] }); return true; } catch { return false; } // partage annulé
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' }));
      a.download = 'pokedex-suivi.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      return true;
    },
    async importSave() { const f = await pick(); return f ? JSON.parse(await f.text()) : null; },
    async openGameSave() {
      const f = await pick();
      if (!f) return null;
      if (f.size > 4 * 1024 * 1024) return { name: f.name, tooBig: true };
      return { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
    },
    async openJournal() { location.href = 'journal/journal.html'; },
    async appVersion() { return window.WEB_VERSION; },
    async clockStatus() { return { supported: false, advanced: false }; }, // un site ne peut pas changer l'heure
    onUpdate(cb) { notify = cb; if (native) checkApk(); else if (waiting) ready(); },
    // lien « pokedex://lier/CODE » ouvert depuis la page du QR code
    onLink(cb) {
      if (!native) return;
      const open = (url) => { const m = /^pokedex:\/\/lier\/(.+)$/.exec(url || ''); if (m) cb(m[1]); };
      P.App.addListener('appUrlOpen', (e) => open(e.url));
      if (sessionStorage.getItem('lien-vu')) return; // déjà traité (retour depuis le journal)
      sessionStorage.setItem('lien-vu', '1');
      P.App.getLaunchUrl().then((r) => open(r && r.url));
    },
    async installUpdate() { if (native) await openUpdate(); else if (waiting) waiting.postMessage('activer'); },
  };

  // APK : une nouvelle version est-elle publiée sur GitHub ?
  const REPO = 'BlancheLaGoat/pokedex-app', APK = 'Pokedex-Android.apk';
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  async function checkApk() {
    try {
      const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { cache: 'no-store' });
      if (!r.ok) return;
      const { tag_name, assets } = await r.json();
      const version = tag_name.replace(/^v/, '');
      if (!assets.some((a) => a.name === APK)) return;
      if (newer(version, window.WEB_VERSION)) notify({ state: 'ready', version, label: 'Mettre à jour' });
    } catch { /* hors connexion : on réessaiera au prochain lancement */ }
  }
  // par Obtainium s'il est installé, sinon l'APK directement
  async function openUpdate() {
    for (const url of ['dev.imranr.obtainium', 'dev.imranr.obtainium.fdroid']) {
      try { if ((await P.AppLauncher.canOpenUrl({ url })).value && (await P.AppLauncher.openUrl({ url })).completed) return; } catch { /* pas installé */ }
    }
    location.href = `https://github.com/${REPO}/releases/latest/download/${APK}`;
  }
  async function ready() {
    let version = '';
    try { version = (await (await fetch('version.json', { cache: 'no-store' })).json()).version; } catch { /* hors connexion */ }
    notify({ state: 'ready', version });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if (native) {
    // bouton Retour : ferme ce qui est ouvert, sinon met l'appli en arrière-plan
    P.App.addListener('backButton', ({ canGoBack }) => (canGoBack ? history.back() : P.App.minimizeApp()));
  } else if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const seen = (w) => { if (w && navigator.serviceWorker.controller) { waiting = w; ready(); } };
      seen(reg.waiting);
      reg.addEventListener('updatefound', () => { const w = reg.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') seen(w); }); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch((e) => console.error('Mode hors ligne indisponible :', e.message));
  }
})();
