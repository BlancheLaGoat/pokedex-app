// Processus principal Electron : fenêtre, lecture des données, sauvegarde du suivi.
const { app, BrowserWindow, ipcMain, shell, dialog, desktopCapturer } = require('electron');
// electron-updater est optionnel en développement : si le module manque (npm install pas relancé), l'appli démarre quand même
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { console.warn('electron-updater absent : lance « npm install » pour activer les mises à jour'); }
const path = require('path');
const fs = require('fs');
const { createClock } = require('./clock');

const DATA_DIR = path.join(__dirname, 'data');
const SAVE_FILE = () => path.join(app.getPath('userData'), 'pokedex-suivi.json');

let mainWin = null;
let clock = null; // créé quand l'appli est prête

// Mises à jour automatiques : l'appli installée vérifie les releases GitHub au démarrage (et toutes les 2 h),
// télécharge la nouvelle version en arrière-plan et l'installe à la fermeture (ou tout de suite si on clique « Redémarrer »).
function setupUpdates() {
  if (!app.isPackaged || !autoUpdater) return; // pas de mise à jour en mode développement (npm start)
  const send = (ch, data) => mainWin && !mainWin.isDestroyed() && mainWin.webContents.send(ch, data);
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => send('update:status', { state: 'downloading', version: i.version }));
  autoUpdater.on('update-downloaded', (i) => send('update:status', { state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => console.error('Mise à jour :', e && e.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 4000);
  setInterval(check, 2 * 60 * 60 * 1000);
}
ipcMain.handle('update:install', () => autoUpdater && autoUpdater.quitAndInstall());
ipcMain.handle('app:version', () => app.getVersion());

function createWindow() {
  const win = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#14161c',
    title: 'Pokédex',
    icon: path.join(__dirname, 'src', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWin = win;
  win.on('close', (e) => askRestoreClock(win, e));
  win.webContents.session.setDisplayMediaRequestHandler(giveGameWindow);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // Les liens externes s'ouvrent dans le navigateur
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// Heure du PC avancée pour les arbres à Miel : on propose de la remettre avant de fermer
let restoring = false;
function askRestoreClock(win, e) {
  if (restoring) { e.preventDefault(); return; }
  if (!clock.advanced()) return;
  const choice = dialog.showMessageBoxSync(win, {
    type: 'question', title: 'Pokédex', message: 'L\'heure du PC est encore avancée.', detail: 'Remettre l\'heure réelle avant de fermer ?',
    buttons: ['Oui', 'Non', 'Annuler'], defaultId: 0, cancelId: 2, noLink: true,
  });
  if (choice === 1) return;
  e.preventDefault();
  if (choice !== 0) return;
  restoring = true;
  clock.restore().then((r) => {
    restoring = false;
    if (r.ok) win.close();
    else dialog.showErrorBox('Heure du PC', 'Échec : ' + r.error + '.');
  });
}
ipcMain.handle('clock:status', () => clock.status());
ipcMain.handle('clock:advance', () => clock.advance());
ipcMain.handle('clock:restore', () => clock.restore());

// Lecture d'un fichier de données (chemin relatif à data/, sans sortir du dossier)
ipcMain.handle('data:read', async (_e, rel) => {
  const full = path.normalize(path.join(DATA_DIR, rel));
  if (!full.startsWith(DATA_DIR)) throw new Error('Chemin refusé');
  if (!fs.existsSync(full)) return null;
  return fs.promises.readFile(full, 'utf-8');
});

ipcMain.handle('save:load', async () => {
  try {
    return JSON.parse(await fs.promises.readFile(SAVE_FILE(), 'utf-8'));
  } catch {
    return null;
  }
});

let writing = Promise.resolve();
ipcMain.handle('save:write', async (_e, obj) => {
  // écriture atomique, les sauvegardes s'enchaînent sans se chevaucher
  // une écriture ratée (disque plein, fichier bloqué…) ne doit pas empêcher les suivantes
  writing = writing.catch(() => {}).then(async () => {
    const tmp = SAVE_FILE() + '.tmp';
    await fs.promises.writeFile(tmp, JSON.stringify(obj), 'utf-8');
    await fs.promises.rename(tmp, SAVE_FILE());
  });
  await writing;
  return true;
});

ipcMain.handle('save:export', async (_e, obj) => {
  const { filePath, canceled } = await dialog.showSaveDialog({
    title: 'Exporter le suivi',
    defaultPath: 'pokedex-suivi.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return false;
  await fs.promises.writeFile(filePath, JSON.stringify(obj, null, 1), 'utf-8');
  return true;
});

ipcMain.handle('save:import', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Importer un suivi',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths[0]) return null;
  return JSON.parse(await fs.promises.readFile(filePaths[0], 'utf-8'));
});

// Sauvegarde d'un jeu Pokémon (émulateur ou cartouche) : on renvoie juste les octets, la lecture se fait dans src/savereader.js
ipcMain.handle('gamesave:open', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Choisir la sauvegarde du jeu',
    filters: [
      { name: 'Sauvegardes Pokémon', extensions: ['sav', 'srm', 'sa1', 'dsv', 'dat', 'bin'] },
      { name: 'Tous les fichiers', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });
  if (canceled || !filePaths[0]) return null;
  const st = await fs.promises.stat(filePaths[0]);
  if (st.size > 4 * 1024 * 1024) return { name: path.basename(filePaths[0]), tooBig: true };
  return { name: path.basename(filePaths[0]), data: await fs.promises.readFile(filePaths[0]) };
});

// Chasse shiny : +1 automatique en lisant le texte de la fenêtre du jeu choisie par le joueur
let reader = null;
let gameSource = null;
ipcMain.handle('game:windows', async () => {
  const own = mainWin.getMediaSourceId();
  const list = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 240, height: 150 } });
  return list.filter((s) => s.id !== own && !s.thumbnail.isEmpty()).map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL() }));
});
ipcMain.handle('game:choose', (_e, id) => { gameSource = typeof id === 'string' && id.startsWith('window:') ? id : null; });
// l'appli ne reçoit que la fenêtre choisie juste avant, une seule fois
function giveGameWindow(_req, callback) {
  const id = gameSource;
  gameSource = null;
  callback(id ? { video: { id, name: '' } } : null);
}
ipcMain.handle('game:read', (_e, png) => {
  if (!reader) reader = require('./reader').createTextReader();
  mainWin.webContents.setBackgroundThrottling(false); // continue de compter derrière la fenêtre du jeu
  return reader.read(png);
});
ipcMain.handle('game:stop', async () => {
  mainWin.webContents.setBackgroundThrottling(true);
  const r = reader;
  reader = null;
  if (r) await r.stop();
});

ipcMain.handle('journal:open', async () => {
  const win = new BrowserWindow({ width: 1100, height: 800, autoHideMenuBar: true, backgroundColor: '#14161c', title: 'Journal des modifications' });
  win.loadFile(path.join(__dirname, 'journal', 'journal.html'));
});

app.whenReady().then(() => { clock = createClock(path.join(app.getPath('userData'), 'heure-avancee')); createWindow(); setupUpdates(); });
app.on('window-all-closed', () => app.quit());
