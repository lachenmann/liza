// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, powerSaveBlocker, Menu, protocol, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createApi } = require('./core/api');
const { starting } = require('./core/updates');
const { RELEASES } = require('./core/update-source');
const { toPgn } = require('./core/pgn');
const { place, heightFor, MIN, WIDTH, HEIGHT } = require('./core/placement');

// La carpeta de datos se llama «Liza» aunque la app se muestre como «Liza Chess»: así cada versión encuentra la base de la
// anterior. Va antes del bloqueo de instancia única, que vive en esa misma carpeta.
app.setPath('userData', process.env.LIZA_DATA || path.join(app.getPath('appData'), 'Liza'));
if (!app.requestSingleInstanceLock()) app.quit(); else starting(app.getPath('userData'));

// Piezas y sonidos: liza://recursos/piezas/wK.svg, liza://recursos/sonidos/Move.mp3.
// Si existe el archivo en <userData>/personal/ se usa ese; si no, el libre incluido.
// Solo se sirven los nombres esperados: nada más de userData queda a la vista.
protocol.registerSchemesAsPrivileged([{ scheme: 'liza', privileges: { standard: true, secure: true, stream: true } }]);
const RESOURCE = /^\/(piezas\/[wb][KQRBNP]\.svg|sonidos\/(?:Move|Capture|Check|GenericNotify)\.mp3)$/;
const MIME = { '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
async function serveResource(req) {
  const url = new URL(req.url);
  const m = url.host === 'recursos' && RESOURCE.exec(url.pathname);
  if (!m) return new Response(null, { status: 404 });
  const rel = m[1].split('/');
  for (const file of [path.join(app.getPath('userData'), 'personal', ...rel), path.join(__dirname, 'ui', ...rel)]) {
    try {
      const body = await fs.promises.readFile(file);
      return new Response(body, { headers: { 'content-type': MIME[path.extname(file)] } });
    } catch {}
  }
  return new Response(null, { status: 404 });
}

let win, mini = null, core, blocker = null, closing = false;
const emit = e => {
  if (e.type === 'changed') {
    // Que el equipo no se duerma a mitad de un torneo.
    if (core.runner.running && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
    else if (!core.runner.running && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
  }
  for (const w of [win, mini]) if (w && !w.isDestroyed()) w.webContents.send('event', e);
};

const safeName = s => s.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim() || 'partidas';
const desktop = {
  pickEngine: async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Elegir motor UCI', properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'Programas', extensions: ['exe'] }] : [],
    });
    return r.filePaths[0] || null;
  },
  pickOpenings: async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Elegir aperturas', properties: ['openFile'], filters: [{ name: 'Aperturas', extensions: ['pgn', 'epd', 'fen', 'txt'] }] });
    return r.filePaths[0] || null;
  },
  exportPgn: async (filter, name) => {
    const r = await dialog.showSaveDialog(win, { title: 'Exportar PGN', defaultPath: path.join(app.getPath('documents'), safeName(name) + '.pgn'), filters: [{ name: 'PGN', extensions: ['pgn'] }] });
    if (r.canceled) return null;
    const fd = fs.openSync(r.filePath, 'w');
    let n = 0;
    try { for (const g of core.db.eachGame(filter)) { fs.writeSync(fd, toPgn(g) + '\n'); n++; } } finally { fs.closeSync(fd); }
    return n;
  },
  copy: text => clipboard.writeText(String(text)),
  openDownload: () => shell.openExternal(`${RELEASES}/latest`),
  openData: () => shell.showItemInFolder(path.join(app.getPath('userData'), 'liza.db')),
  openMini: () => { if (mini) mini.show(); else if (core.runner.running) createMini(); },
  // La página avisa cuando ya escucha: desde ahí el sonido es suyo.
  miniReady: () => { if (mini) emit({ type: 'mini', open: true }); },
  closeMini: () => mini?.close(),
  showMain: () => showMain(),
};

ipcMain.handle('api', async (_, method, args) => {
  const fn = Object.hasOwn(core.api, method) ? core.api[method] : Object.hasOwn(desktop, method) ? desktop[method] : null;
  if (!fn) return { error: `Método desconocido: ${method}` };
  try { return { ok: await fn(...args) }; } catch (e) { return { error: e.message }; }
});

function showMain() { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

// Lo mismo para las dos ventanas: aislamiento de contexto y sandbox, y nada de navegar a otra parte.
const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' };
function load(w, page) {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.loadFile(path.join(__dirname, 'ui', page));
}

// ---------- mini tablero
const miniFile = () => path.join(app.getPath('userData'), 'mini.json');
const areas = () => { const p = screen.getPrimaryDisplay(); return [p, ...screen.getAllDisplays().filter(d => d.id !== p.id)].map(d => d.workArea); };
function createMini() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(miniFile(), 'utf8')); } catch {}
  const mac = process.platform === 'darwin', bounds = place(saved, areas());
  const w = mini = new BrowserWindow({
    ...bounds, minWidth: MIN, minHeight: heightFor(MIN), title: 'Liza Chess: mini tablero', show: false,
    frame: false, alwaysOnTop: true, skipTaskbar: true, maximizable: false, minimizable: false, fullscreenable: false,
    ...(mac ? { type: 'panel' } : {}), // un panel puede verse sobre las apps a pantalla completa
    icon: path.join(__dirname, 'ui', 'icon.png'),
    // Sin freno en segundo plano: relojes y animación siguen aunque se use otro programa.
    webPreferences: { ...webPreferences, backgroundThrottling: false },
  });
  w.setAspectRatio(WIDTH / HEIGHT);
  w.setBounds(bounds); // con pantallas de distinta escala, el tamaño inicial puede no respetarse
  if (mac) { w.setAlwaysOnTop(true, 'screen-saver'); w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); }
  let timer;
  const save = () => { clearTimeout(timer); const { x, y, width } = w.getBounds(); try { fs.writeFileSync(miniFile(), JSON.stringify({ x, y, width })); } catch {} };
  const later = () => { clearTimeout(timer); timer = setTimeout(save, 400); };
  w.on('move', later); w.on('resize', later);
  const back = () => w.setBounds(place(w.getBounds(), areas()));
  screen.on('display-removed', back); screen.on('display-metrics-changed', back);
  w.once('ready-to-show', () => w.show());
  w.on('close', save);
  w.webContents.on('render-process-gone', () => w.destroy());
  w.on('closed', () => {
    clearTimeout(timer); screen.off('display-removed', back); screen.off('display-metrics-changed', back);
    mini = null; emit({ type: 'mini', open: false });
  });
  load(w, 'mini.html');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 900, minHeight: 600, title: 'Liza Chess', show: false,
    icon: path.join(__dirname, 'ui', 'icon.png'),
    webPreferences,
  });
  win.once('ready-to-show', () => win.show());
  load(win, 'index.html');
  win.on('close', e => {
    if (closing) return;
    e.preventDefault();
    if (core.runner.running) {
      const r = dialog.showMessageBoxSync(win, {
        type: 'question', buttons: ['Seguir jugando', 'Cerrar'], defaultId: 0, cancelId: 0,
        message: 'Hay un torneo en marcha.', detail: 'Si cierras, las partidas en curso se jugarán de nuevo cuando reanudes el torneo.',
      });
      if (r === 0) return;
    }
    quit();
  });
}
function quit() {
  if (closing) return;
  closing = true;
  // En otra vuelta: si se pidió salir (Cmd+Q) y no hay nada que esperar, Electron todavía está cancelando ese cierre.
  core.close().finally(() => setTimeout(() => app.quit()));
}

app.whenReady().then(() => {
  protocol.handle('liza', serveResource);
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  try { core = createApi(path.join(app.getPath('userData'), 'liza.db'), emit, {
    phone: { personal: path.join(app.getPath('userData'), 'personal') },
    updates: { version: app.getVersion(), where: { platform: process.platform, arch: process.arch, exe: process.execPath, packaged: app.isPackaged, args: process.argv.slice(1).filter(a => a.startsWith('--')) }, quit },
  }); }
  catch (e) { dialog.showErrorBox('Liza Chess no pudo abrir la base de datos', e.message); closing = true; return app.quit(); }
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu', submenu: [{ role: 'about' }, { label: 'Buscar actualizaciones…', click: () => { showMain(); emit({ type: 'updates-open' }); } }, ...['separator', 'services', 'separator', 'hide', 'hideOthers', 'unhide', 'separator', 'quit'].map(r => (r === 'separator' ? { type: r } : { role: r }))] }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]) : null);
  createWindow();
});
app.on('second-instance', () => { if (win) showMain(); });
app.on('window-all-closed', () => app.quit());
