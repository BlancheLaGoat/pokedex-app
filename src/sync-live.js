// Connexion permanente au relais : il prévient dès que l'autre appareil a écrit (testé dans test/live.test.js).
(function () {
  const PING_MS = 25000, PONG_MS = 10000, MAX_WAIT = 30000;

  function createLive({ Socket, onChange }) {
    let url = null, sock = null, ready = false, wait = 1000, retry = null, ping = null, pong = null;

    function drop() { // oublie la connexion actuelle sans déclencher de reconnexion
      clearInterval(ping); clearTimeout(pong); clearTimeout(retry);
      const s = sock;
      sock = null; ready = false;
      if (s) { s.onclose = null; s.close(); }
    }
    function lost() {
      drop();
      if (!url) return;
      retry = setTimeout(connect, wait);
      wait = Math.min(wait * 2, MAX_WAIT);
    }
    function connect() {
      drop();
      const s = sock = new Socket(url);
      s.onopen = () => {
        ready = true; wait = 1000;
        ping = setInterval(() => { s.send('ping'); clearTimeout(pong); pong = setTimeout(lost, PONG_MS); }, PING_MS);
        onChange(null);
      };
      s.onmessage = (e) => {
        clearTimeout(pong);
        if (e.data === 'pong') return;
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.rev) onChange(m.rev);
      };
      s.onclose = lost;
    }
    return {
      open(u) { if (u === url && sock) return; url = u; wait = 1000; connect(); },
      close() { url = null; drop(); },
      wake() { if (url && !sock) { wait = 1000; connect(); } },
      connected: () => ready,
    };
  }
  if (typeof module !== 'undefined') module.exports = { createLive }; else window.createLive = createLive;
})();
