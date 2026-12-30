// Relais de synchronisation : garde un seul paquet chiffré par lien. La clé n'arrive jamais ici, le contenu est illisible.
import { DurableObject } from 'cloudflare:workers';

const MAX = 1_500_000; // taille maxi d'un paquet (caractères)
const KEEP_MS = 400 * 24 * 3600e3; // effacé après 400 jours sans modification
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // sans réveiller le relais
  }

  // connexion permanente d'un appareil : il est prévenu à chaque écriture
  async fetch() {
    if (this.ctx.getWebSockets().length >= 20) return new Response('trop d\'appareils', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage() {} // les appareils n'envoient que des « ping »
  webSocketClose(ws) { try { ws.close(); } catch { /* déjà fermée */ } }

  async read() { return (await this.ctx.storage.get('doc')) || null; }

  // n'écrit que si « rev » est bien la dernière version connue de l'appareil ; sinon renvoie la version actuelle
  async write(rev, data) {
    const cur = await this.read();
    if ((cur ? cur.rev : null) !== rev) return { ok: false, doc: cur };
    const doc = { rev: crypto.randomUUID(), data };
    await this.ctx.storage.put('doc', doc);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    for (const ws of this.ctx.getWebSockets()) try { ws.send(JSON.stringify({ rev: doc.rev })); } catch { /* connexion en cours de fermeture */ }
    return { ok: true, doc: { rev: doc.rev } };
  }

  async alarm() { await this.ctx.storage.deleteAll(); }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/' && (req.method === 'GET' || req.method === 'HEAD')) return env.ASSETS.fetch(new Request(new URL('/index.html', url), req));

    // APK et numéro de version, lus par l'appli Android pour se mettre à jour
    if (url.pathname.startsWith('/android/') && req.method === 'GET') {
      // Obtainium lit le numéro de version dans le nom du fichier : Pokedex-1.2.3.apk est toujours le dernier APK
      const apk = /^\/android\/Pokedex(-\d+\.\d+\.\d+)?\.apk$/.test(url.pathname);
      const r = await env.ASSETS.fetch(apk ? new Request(new URL('/android/Pokedex.apk', url), req) : req);
      const head = new Headers(r.headers);
      head.set('Access-Control-Allow-Origin', '*');
      if (!apk) head.set('Cache-Control', 'no-store');
      if (r.ok && apk) { head.set('Content-Type', 'application/vnd.android.package-archive'); head.set('Content-Disposition', 'attachment; filename="Pokedex.apk"'); }
      return new Response(r.body, { status: r.status, headers: head });
    }

    // cartes « Headbutt Grid » : le site d'origine n'a pas de https, un navigateur refuserait de les afficher
    const map = /^\/hb\/([A-Za-z0-9_]{1,60}\.png)$/.exec(url.pathname);
    if (map && req.method === 'GET') {
      const r = await fetch('http://tshadowknight.com/headbuttgrid/img/maps/' + map[1], { cf: { cacheEverything: true, cacheTtl: 604800 } });
      if (!r.ok || !(r.headers.get('Content-Type') || '').startsWith('image/')) return new Response('introuvable', { status: 404, headers: CORS });
      return new Response(r.body, { headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800' } });
    }

    const m = /^\/v1\/([0-9a-f]{64})(\/live)?$/.exec(url.pathname);
    if (!m) return json({ error: 'introuvable' }, 404);
    const room = env.ROOMS.get(env.ROOMS.idFromName(m[1]));

    if (m[2]) return req.headers.get('Upgrade') === 'websocket' ? room.fetch(req) : json({ error: 'connexion attendue' }, 426);

    if (req.method === 'GET') {
      const doc = await room.read();
      if (!doc) return json({ error: 'lien inconnu' }, 404);
      return json(url.searchParams.get('rev') === doc.rev ? { rev: doc.rev } : doc);
    }
    if (req.method === 'POST') {
      if (+req.headers.get('Content-Length') > MAX + 1000) return json({ error: 'trop gros' }, 413);
      const text = await req.text();
      if (text.length > MAX + 1000) return json({ error: 'trop gros' }, 413);
      let b;
      try { b = JSON.parse(text); } catch { return json({ error: 'illisible' }, 400); }
      if (!b || typeof b.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b.data) || !(b.rev === null || typeof b.rev === 'string')) return json({ error: 'illisible' }, 400);
      const r = await room.write(b.rev, b.data);
      return json(r.doc || { rev: null }, r.ok ? 200 : 409);
    }
    return json({ error: 'méthode refusée' }, 405);
  },
};
