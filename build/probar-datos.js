// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso (solo en GitHub Actions): node build/probar-datos.js crear|comprobar ejecutable [argumentos]
// ¿Encuentra esta versión los datos de la 0.5.0? «crear» juega un torneo con la 0.5.0 publicada, en su carpeta de siempre
// (sin LIZA_DATA), y agrega piezas y sonidos personales; «comprobar» abre la app nueva y compara.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process'), { once } = require('node:events'), { DatabaseSync } = require('node:sqlite');
const { connect, wait } = require('./cdp');
if (process.env.GITHUB_ACTIONS !== 'true') { console.error('Solo se ejecuta en GitHub Actions.'); process.exit(1); }
const [mode, exe, ...args] = process.argv.slice(2);
const base = { darwin: path.join(os.homedir(), 'Library', 'Application Support'), win32: process.env.APPDATA }[process.platform] || path.join(os.homedir(), '.config');
const data = path.join(base, 'Liza'), saved = path.join(process.env.RUNNER_TEMP, 'base-0.5.0.json');
const dump = () => {
  const db = new DatabaseSync(path.join(data, 'liza.db'));
  try { return Object.fromEntries(['engines', 'tournaments', 'games'].map(t => [t, db.prepare(`SELECT * FROM ${t} ORDER BY id`).all()])); } finally { db.close(); }
};
const PIECE = '<svg xmlns="http://www.w3.org/2000/svg" width="77" height="77"><rect width="77" height="77"/></svg>';
(async () => {
  if (mode === 'crear') fs.rmSync(data, { recursive: true, force: true });
  const env = { ...process.env }; delete env.LIZA_DATA;
  const child = spawn(exe, [...args, '--remote-debugging-port=9334'], { env, stdio: 'ignore' }), exit = once(child, 'exit');
  try {
    const app = await connect(9334);
    if (mode === 'crear') {
      const engine = path.join(__dirname, '..', 'test', 'fake-engine.js');
      const a = await app.api('addEngine', { path: process.execPath, args: `"${engine}" winner` }), b = await app.api('addEngine', { path: process.execPath, args: `"${engine}" loser` });
      const id = await app.api('createTournament', { name: 'Torneo de la 0.5.0', engines: [a.id, b.id], format: 'roundrobin', gamesPerPair: 6, tc: { type: 'movetime', ms: 50 }, concurrency: 2, openings: { source: 'builtin' }, adj: { draw: true, resign: true } });
      await app.api('startTournament', id);
      for (let i = 0; (await app.api('tournament', id)).status !== 'done'; i++) { assert.ok(i < 120, 'el torneo no termina'); await wait(500); }
      await app.run("localStorage.setItem('tablero-vivo', '333')");
      fs.mkdirSync(path.join(data, 'personal', 'piezas'), { recursive: true }); fs.mkdirSync(path.join(data, 'personal', 'sonidos'));
      fs.writeFileSync(path.join(data, 'personal', 'piezas', 'wK.svg'), PIECE);
      fs.writeFileSync(path.join(data, 'personal', 'sonidos', 'Move.mp3'), 'sonido de prueba');
    } else {
      const seen = await app.run(`(async () => ({
        title: document.title, brand: document.querySelector('.brand').textContent, view: document.querySelector('#view').innerText, size: localStorage.getItem('tablero-vivo') }))()`);
      assert.deepEqual([seen.title, seen.brand], ['Liza Chess', 'Liza Chess']);
      assert.match(seen.view, /Torneo de la 0\.5\.0/);
      assert.equal(seen.size, '333', 'se perdió el tamaño del tablero');
      const width = f => app.run(`new Promise(ok => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = 'liza://recursos/${f}'; })`);
      assert.equal(await width('piezas/wK.svg'), 77, 'no se ve la pieza personal');
      assert.equal((await app.api('games', {})).total, 6);
      assert.equal((await app.api('engines')).length, 2);
    }
    await wait(1000); // Chromium guarda el tamaño del tablero con un pequeño retraso
    app.run('window.close()').catch(() => {});
    await Promise.race([exit, wait(20000).then(() => { throw new Error('la app no se cerró'); })]);
  } finally { child.kill(); }
  if (mode === 'crear') { const d = dump(); assert.equal(d.games.length, 6); fs.writeFileSync(saved, JSON.stringify(d)); console.log('Creada con la 0.5.0:', d.games.length, 'partidas en', data); }
  else {
    assert.deepEqual(JSON.parse(JSON.stringify(dump())), JSON.parse(fs.readFileSync(saved, 'utf8')), 'la base cambió');
    assert.ok(!fs.existsSync(path.join(base, 'Liza Chess')), 'se creó una carpeta de datos nueva');
    assert.equal(fs.readFileSync(path.join(data, 'personal', 'sonidos', 'Move.mp3'), 'utf8'), 'sonido de prueba');
    console.log('Correcto: la base de la 0.5.0 aparece completa, con sus piezas, sonidos y ajustes, en la misma carpeta.');
  }
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => setTimeout(() => process.exit(), 500));
