// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, powerSaveBlocker, Menu, protocol } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createApi } = require('./core/api');
const { toPgn } = require('./core/pgn');

if (process.env.LIZA_DATA) app.setPath('userData', process.env.LIZA_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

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

let win, core, blocker = null, closing = false;
const emit = e => {
  if (e.type === 'changed') {
    // Que el equipo no se duerma a mitad de un torneo.
    if (core.runner.running && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
    else if (!core.runner.running && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
  }
  if (win && !win.isDestroyed()) win.webContents.send('event', e);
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
  openData: () => shell.showItemInFolder(path.join(app.getPath('userData'), 'liza.db')),
};

ipcMain.handle('api', async (_, method, args) => {
  const fn = Object.hasOwn(core.api, method) ? core.api[method] : Object.hasOwn(desktop, method) ? desktop[method] : null;
  if (!fn) return { error: `Método desconocido: ${method}` };
  try { return { ok: await fn(...args) }; } catch (e) { return { error: e.message }; }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 900, minHeight: 600, title: 'Liza', show: false,
    icon: path.join(__dirname, 'ui', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), autoplayPolicy: 'no-user-gesture-required' },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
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
    closing = true;
    core.close().finally(() => app.quit());
  });
}

app.whenReady().then(() => {
  protocol.handle('liza', serveResource);
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  try { core = createApi(path.join(app.getPath('userData'), 'liza.db'), emit); }
  catch (e) { dialog.showErrorBox('Liza no pudo abrir la base de datos', e.message); closing = true; return app.quit(); }
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]) : null);
  createWindow();
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
