// Heure du PC (Windows) : avancer de 6 h 10 pour les arbres à Miel sur émulateur, puis remettre l'heure réelle.
// Changer l'heure demande les droits administrateur : seul un petit script PowerShell est élevé, pas l'appli.
const { execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const crypto = require('crypto');

const STEP_MIN = 370; // 6 h de maturation + 10 min de marge
const TIME_URL = 'http://www.msftconnecttest.com/connecttest.txt'; // http : un certificat pourrait être refusé avec une heure fausse
const ERRORS = {
  2: 'heure Internet introuvable, vérifie ta connexion',
  3: 'Windows a refusé de changer l\'heure',
  4: 'autorisation administrateur refusée',
};

// Script administrateur : n'accepte que « advance » et « restore », et s'arrête dès que l'appli se ferme
const helper = (pipe, token, prelude) => `${prelude}
function Invoke-Advance {
  try { Stop-Service w32time -Force -ErrorAction Stop } catch {}
  try { Set-Date -Date ([DateTime]::UtcNow.AddMinutes(${STEP_MIN}).ToLocalTime()) -ErrorAction Stop | Out-Null }
  catch { try { Start-Service w32time -ErrorAction Stop } catch {}; return 3 }
  return 0
}
function Invoke-Restore {
  try {
    $q = [Net.HttpWebRequest]::Create('${TIME_URL}')
    $q.Timeout = 10000
    $q.CachePolicy = New-Object Net.Cache.RequestCachePolicy([Net.Cache.RequestCacheLevel]::BypassCache)
    $r = $q.GetResponse()
    $t = [DateTimeOffset]::Parse($r.Headers['Date'], [Globalization.CultureInfo]::InvariantCulture).UtcDateTime
    $r.Close()
  } catch { return 2 }
  try { Set-Date -Date $t.ToLocalTime() -ErrorAction Stop | Out-Null } catch { return 3 }
  try { Start-Service w32time -ErrorAction Stop } catch {}
  return 0
}
try {
  $pipe = New-Object IO.Pipes.NamedPipeClientStream('.', '${pipe}', [IO.Pipes.PipeDirection]::InOut)
  $pipe.Connect(10000)
  $in = New-Object IO.StreamReader($pipe)
  $out = New-Object IO.StreamWriter($pipe)
  $out.AutoFlush = $true
  $out.WriteLine('${token}')
  while ($null -ne ($cmd = $in.ReadLine())) {
    if ($cmd -eq 'advance') { $code = Invoke-Advance } elseif ($cmd -eq 'restore') { $code = Invoke-Restore } else { break }
    $out.WriteLine("$code $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())")
  }
} catch {}`;

const encode = (s) => Buffer.from(s, 'utf16le').toString('base64');

// Lance le script avec la demande d'autorisation Windows ; renvoie false si elle est refusée
function launch(script, verb) {
  const cmd = `$ProgressPreference = 'SilentlyContinue'
try { Start-Process powershell.exe ${verb} -WindowStyle Hidden -ErrorAction Stop -ArgumentList '-NoProfile -NonInteractive -EncodedCommand ${encode(script)}' } catch { exit 4 }`;
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encode(cmd)], { windowsHide: true }, (err) => resolve(!err));
  });
}

// Une seule autorisation par session : le script reste ouvert et reçoit les ordres par un canal nommé
function createRunner({ verb = '-Verb RunAs', prelude = '', connectMs = 20000, replyMs = 60000 } = {}) {
  let sock = null; // script connecté
  let reply = null; // { resolve, reject } de l'ordre en cours

  async function connect() {
    const name = 'pokedex-heure-' + crypto.randomUUID();
    const token = crypto.randomUUID();
    let done;
    const connected = new Promise((resolve) => { done = resolve; });
    const server = net.createServer((s) => {
      let buf = '', known = false;
      s.setEncoding('utf8');
      s.on('error', () => {});
      s.on('close', () => {
        if (sock !== s) return;
        sock = null;
        if (reply) reply.reject(new Error('le script administrateur s\'est arrêté'));
      });
      s.on('data', (d) => {
        buf += d;
        for (let i; (i = buf.indexOf('\n')) >= 0;) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!known) {
            if (line !== token || sock) { s.destroy(); return; }
            known = true; sock = s; done(true);
          } else if (reply) {
            const m = /^(\d+) (\d+)$/.exec(line);
            if (m) reply.resolve({ code: +m[1], now: +m[2] }); else reply.reject(new Error('réponse illisible du script'));
          }
        }
      });
    });
    let timer;
    try {
      await new Promise((resolve, reject) => { server.on('error', reject); server.listen('\\\\.\\pipe\\' + name, resolve); });
      if (!await launch(helper(name, token, prelude), verb)) return false;
      timer = setTimeout(() => done(false), connectMs);
      if (!await connected) throw new Error('le script administrateur ne répond pas');
      return true;
    } finally {
      clearTimeout(timer);
      server.close(); // plus de nouvelle connexion, celle du script reste ouverte
    }
  }

  async function run(cmd) {
    if (!sock && !await connect()) return { code: 4 };
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        reply = { resolve, reject };
        timer = setTimeout(() => { reject(new Error('le script administrateur ne répond pas')); if (sock) sock.destroy(); }, replyMs);
        if (!sock) return reject(new Error('le script administrateur s\'est arrêté'));
        sock.write(cmd + '\n');
      });
    } finally {
      clearTimeout(timer);
      reply = null;
    }
  }
  run.close = () => { if (sock) sock.destroy(); };
  return run;
}

// Écart entre l'heure du PC et l'heure d'Internet, ou null hors connexion
function internetOffset() {
  return new Promise((resolve) => {
    const req = http.get(TIME_URL, { timeout: 5000 }, (res) => {
      res.resume();
      const t = Date.parse(res.headers.date);
      resolve(Number.isNaN(t) ? null : Date.now() - t);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

// L'avance est notée dans un fichier : l'appli s'en souvient même après un plantage
function createClock(file, { run = createRunner(), offset = internetOffset, supported = process.platform === 'win32' } = {}) {
  let busy = false;
  const advanced = () => fs.existsSync(file);

  async function change(cmd, after) {
    if (!supported) return { ok: false, error: 'disponible seulement sous Windows', advanced: false };
    if (busy) return { ok: false, error: 'changement d\'heure déjà en cours', advanced: advanced() };
    busy = true;
    try {
      const { code, now } = await run(cmd);
      if (code !== 0) return { ok: false, error: ERRORS[code] || `erreur ${code}`, advanced: advanced(), now };
      after();
      return { ok: true, advanced: advanced(), now };
    } catch (e) {
      return { ok: false, error: e.message, advanced: advanced() };
    } finally {
      busy = false;
    }
  }

  return {
    advanced,
    advance: () => change('advance', () => fs.writeFileSync(file, 'avancee')),
    restore: () => change('restore', () => fs.rmSync(file, { force: true })),
    // Windows a pu se remettre à l'heure tout seul (redémarrage) : on vérifie avant d'annoncer une avance
    async status() {
      if (supported && !busy && advanced()) {
        const o = await offset();
        if (!busy && o !== null && Math.abs(o) < 5 * 60000) fs.rmSync(file, { force: true });
      }
      return { supported, advanced: advanced() };
    },
  };
}

module.exports = { createClock, createRunner, internetOffset };
