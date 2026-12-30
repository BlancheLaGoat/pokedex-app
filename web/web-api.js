// Version web (téléphone) : remplace ce que main.js / preload.js font sur PC. Ajouté par tools/build_web.js.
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
  let waiting = null;
  let notify = () => {};
  let fullWarned = false;

  window.api = {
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
    onUpdate(cb) { notify = cb; if (waiting) ready(); },
    async installUpdate() { if (waiting) waiting.postMessage('activer'); },
  };

  async function ready() {
    let version = '';
    try { version = (await (await fetch('version.json', { cache: 'no-store' })).json()).version; } catch { /* hors connexion */ }
    notify({ state: 'ready', version });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) {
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
