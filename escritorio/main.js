'use strict';
// Planner de Cortes - aplicación de escritorio (portable, funciona sin internet).
// Los datos se guardan en la carpeta "datos", junto al .exe.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, session, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');

const TITLE = 'Planner de Cortes';

/* ---------- carpeta de datos (portable) ---------- */
function canWrite(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (e) { return false; }
}
function resolveDataDir() {
  const arg = process.argv.find(a => a.startsWith('--data='));
  if (arg) { const d = arg.slice(7).replace(/^"|"$/g, ''); if (canWrite(d)) return d; }
  const portable = path.join(path.dirname(process.execPath), 'datos');
  if (canWrite(portable)) return portable;
  const fallback = path.join(app.getPath('appData'), 'PlannerDeCortes', 'datos');
  canWrite(fallback);
  return fallback;
}
app.commandLine.appendSwitch('lang', 'es');   // calendarios y avisos en español (día/mes/año)
const dataDir = resolveDataDir();
const dataFile = path.join(dataDir, 'planner.json');
const winFile = path.join(dataDir, 'ventana.json');
// Todo lo que Electron guarda por su cuenta (caché, etc.) también queda dentro de "datos".
app.setPath('userData', path.join(dataDir, '.electron'));
app.setAppUserModelId('PlannerDeCortes');

if (!app.requestSingleInstanceLock()) { app.quit(); }

/* ---------- copias de seguridad al iniciar (conserva las 15 más recientes) ---------- */
function backupOnStart() {
  try {
    const st = fs.statSync(dataFile);
    if (st.size < 3) return;
    const dir = path.join(dataDir, 'respaldos');
    fs.mkdirSync(dir, { recursive: true });
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    fs.copyFileSync(dataFile, path.join(dir, `planner-${stamp}.json`));
    const all = fs.readdirSync(dir).filter(f => /^planner-.*\.json$/.test(f)).sort();
    all.slice(0, Math.max(0, all.length - 15)).forEach(f => { try { fs.unlinkSync(path.join(dir, f)); } catch (e) {} });
  } catch (e) { /* aún no hay datos */ }
}

/* ---------- ventana ---------- */
let win = null;
function loadWinState() {
  try { return JSON.parse(fs.readFileSync(winFile, 'utf8')); } catch (e) { return {}; }
}
function saveWinState() {
  if (!win || win.isDestroyed()) return;
  try {
    const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(winFile, JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() }));
  } catch (e) {}
}
function createWindow() {
  const st = loadWinState();
  const pageUrl = 'file://' + path.join(__dirname, 'app.html').replace(/\\/g, '/');
  win = new BrowserWindow({
    width: st.width || 1380, height: st.height || 900, x: st.x, y: st.y,
    minWidth: 900, minHeight: 600,
    show: false, title: TITLE, autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#070913' : '#e8ecfa',
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      spellcheck: false, devTools: !!process.env.PLANNER_DEVTOOLS
    }
  });
  win.removeMenu();
  win.once('ready-to-show', () => { if (st.maximized) win.maximize(); win.show(); });
  win.on('page-title-updated', e => e.preventDefault());
  win.on('close', saveWinState);
  win.on('closed', () => { win = null; });
  // La app es 100% local: no se permite abrir ventanas ni navegar a ningún otro sitio.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (url.split('#')[0] !== pageUrl) e.preventDefault(); });
  win.loadURL(pageUrl);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  backupOnStart();
  createWindow();
});

/* ---------- archivos: guardar, exportar, importar ---------- */
const FILTERS = [{ name: 'Archivo de Planner de Cortes (*.json)', extensions: ['json'] }, { name: 'Todos los archivos', extensions: ['*'] }];

ipcMain.handle('data:get', () => {
  try { return fs.readFileSync(dataFile, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
});

ipcMain.handle('data:put', (_e, text) => {
  if (typeof text !== 'string' || text.length < 2) throw new Error('datos vacíos');
  const tmp = dataFile + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');                          // escritura segura: archivo temporal + reemplazo
  if (fs.existsSync(dataFile)) { try { fs.copyFileSync(dataFile, dataFile + '.bak'); } catch (e) {} }
  fs.renameSync(tmp, dataFile);
  return true;
});

ipcMain.handle('file:export', async (_e, name, text) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Exportar - ' + TITLE,
    defaultPath: path.join(app.getPath('documents'), String(name || 'planner.json')),
    filters: FILTERS
  });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, String(text), 'utf8');
  return { ok: true, path: r.filePath };
});

ipcMain.handle('file:import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Importar - ' + TITLE, defaultPath: app.getPath('documents'), filters: FILTERS, properties: ['openFile']
  });
  if (r.canceled || !r.filePaths.length) return { ok: false };
  const f = r.filePaths[0];
  if (fs.statSync(f).size > 50 * 1024 * 1024) throw new Error('El archivo es demasiado grande');
  return { ok: true, text: fs.readFileSync(f, 'utf8'), name: path.basename(f) };
});

ipcMain.handle('app:open-folder', () => shell.openPath(dataDir));
