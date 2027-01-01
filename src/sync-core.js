// Synchronisation : fusion sans perte et chiffrement (aucun accès à l'écran, testé dans test/sync.test.js).
// La fusion compare chaque appareil à la dernière version commune ; elle ne se sert jamais de l'heure,
// car l'heure du PC peut être décalée exprès pour les arbres à Miel.
(function () {
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  function eq(a, b) {
    if (a === b) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => eq(x, b[i]));
    if (!isObj(a) || !isObj(b)) return false;
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && eq(a[k], b[k]));
  }

  // base : dernière version commune ; l : cet appareil ; r : l'autre
  function merge3(base, l, r) {
    if (eq(l, r) || eq(r, base)) return l;
    if (eq(l, base)) return r;
    if (l === undefined) return r; // supprimé d'un côté, modifié de l'autre : on garde la modification
    if (r === undefined) return l;
    if (isObj(l) && isObj(r)) return mergeKeys(isObj(base) ? base : {}, l, r);
    if (Array.isArray(l) && Array.isArray(r) && l.length === r.length) {
      const b = Array.isArray(base) && base.length === l.length ? base : [];
      return l.map((x, i) => merge3(b[i], x, r[i]));
    }
    return l;
  }
  function mergeKeys(base, l, r, each = merge3) {
    const out = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const v = each(base[k], l[k], r[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  // un Pokémon coché d'un côté le reste ; capturé et shiny s'additionnent
  function mergeRec(base, l, r) {
    const m = merge3(base, l, r);
    if (!l || !r || eq(l, r) || eq(l, base) || eq(r, base)) return m;
    const out = { ...m }; // copie : l et r ne doivent pas être modifiés
    for (const k of ['c', 's']) if (l[k] || r[k]) out[k] = 1;
    return out;
  }

  // chasses shiny : les +1 des deux appareils s'additionnent. Elles sont rangées dans tracking (et pas à part) :
  // une version de l'appli qui ne les connaît pas les conserve quand même.
  const HUNTS = 'chasses';
  function mergeHunt(base, l, r) {
    const m = merge3(base, l, r);
    if (!l || !r) return m;
    const a = l.n || 0, b = r.n || 0;
    return { ...m, n: base ? Math.max(0, a + b - (base.n || 0)) : Math.max(a, b) };
  }

  const TOOL_KEYS = ['tidGSC', 'tidDP', 'sidDP', 'honey'];
  const isBlankTeam = (t) => t.name === 'Mon équipe' && !(t.mons || []).some(Boolean); // créée d'office par l'appli

  // ce qui est partagé : captures, équipes, ID dresseur et minuteurs (pas l'onglet ouvert ni les filtres)
  function extract(save) {
    const s = save.settings || {};
    const doc = { tracking: {}, teams: {}, order: [], tools: {} };
    for (const [v, t] of Object.entries(save.tracking || {})) if (Object.keys(t).length) doc.tracking[v] = t;
    for (const t of (s.battle && s.battle.teams) || []) if (!isBlankTeam(t)) { doc.teams[t.id] = t; doc.order.push(t.id); }
    for (const k of TOOL_KEYS) if (s.tools && s.tools[k] != null) doc.tools[k] = s.tools[k];
    if (doc.tools.honey && !Object.keys(doc.tools.honey).length) delete doc.tools.honey;
    return clone(doc);
  }

  function merge(base, l, r) {
    const b = base || { tracking: {}, teams: {}, order: [], tools: {} };
    const out = { tracking: {}, teams: mergeKeys(b.teams, l.teams, r.teams), order: [], tools: mergeKeys(b.tools, l.tools, r.tools) };
    for (const v of new Set([...Object.keys(l.tracking), ...Object.keys(r.tracking)])) {
      const t = mergeKeys(b.tracking[v] || {}, l.tracking[v] || {}, r.tracking[v] || {}, v === HUNTS ? mergeHunt : mergeRec);
      if (Object.keys(t).length) out.tracking[v] = t;
    }
    if (l.tools.honey || r.tools.honey) {
      const y = mergeKeys(b.tools.honey || {}, l.tools.honey || {}, r.tools.honey || {});
      if (Object.keys(y).length) out.tools.honey = y; else delete out.tools.honey;
    }
    const first = eq(l.order, b.order) ? r.order : l.order;
    out.order = [...new Set([...first, ...l.order, ...r.order])].filter((id) => out.teams[id]);
    return clone(out);
  }

  // remet le résultat dans la sauvegarde de l'appli
  function apply(save, doc) {
    const d = clone(doc);
    const s = save.settings || (save.settings = {});
    save.tracking = d.tracking;
    const teams = d.order.map((id) => d.teams[id]);
    if (teams.length) (s.battle || (s.battle = {})).teams = teams;
    else if (s.battle && s.battle.teams) s.battle.teams = s.battle.teams.filter(isBlankTeam);
    if (Object.keys(d.tools).length && !s.tools) s.tools = { tool: 'team', hbVersion: 6, hbMap: 0, hbZoom: 2, honeyVersion: 'pt', honey: {} };
    if (s.tools) for (const k of TOOL_KEYS) { if (d.tools[k] !== undefined) s.tools[k] = d.tools[k]; else if (k === 'honey') s.tools.honey = {}; else delete s.tools[k]; }
  }

  // ---------------------------------------------------------------- code de liaison (130 bits) et chiffrement
  const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // sans I, L, O, U : pas de confusion à la lecture
  const newCode = () => [...crypto.getRandomValues(new Uint8Array(26))].map((x) => ALPHA[x & 31]).join('');
  function parseCode(txt) {
    const c = String(txt || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    return c.length === 26 && [...c].every((x) => ALPHA.includes(x)) ? c : null;
  }
  const showCode = (c) => c.match(/.{1,5}/g).join('-');
  const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const roomOf = async (code) => [...await digest('pokedex-room:' + code)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const keyOf = async (code) => crypto.subtle.importKey('raw', await digest('pokedex-key:' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  function toB64(u) { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  async function seal(code, doc) {
    const plain = await pipe(new TextEncoder().encode(JSON.stringify(doc)), new CompressionStream('gzip'));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(code), plain));
    const out = new Uint8Array(12 + enc.length);
    out.set(iv); out.set(enc, 12);
    return toB64(out);
  }
  async function open(code, data) {
    const u = fromB64(data);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, await keyOf(code), u.subarray(12)));
    return JSON.parse(new TextDecoder().decode(await pipe(plain, new DecompressionStream('gzip'))));
  }

  const SyncCore = { eq, merge, extract, apply, newCode, parseCode, showCode, roomOf, seal, open };
  if (typeof module !== 'undefined') module.exports = SyncCore; else window.SyncCore = SyncCore;
})();
