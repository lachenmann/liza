// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso: node build/probar-actualizacion.js paquete-de-este-sistema [makensis]
// Actualización completa entre versiones ficticias, con la app de verdad: 90.0.1 → 90.0.2, y luego una 90.0.3 que daña la base y
// no arranca. Las tres salen del paquete ya construido; solo cambian la versión, el servidor (uno local) y la clave, que se crea
// aquí y no se guarda. En Windows solo corre en GitHub Actions, porque instala; en los demás, todo ocurre en carpetas temporales.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), http = require('node:http'), assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process'), { once } = require('node:events'), { promisify } = require('node:util');
const { generateKeyPairSync } = require('node:crypto'), { DatabaseSync } = require('node:sqlite');
const { connect, wait } = require('./cdp');
const { publicText, seal } = require('./firma'), { FILES, describe } = require('./firmar');
const { MANIFEST } = require('../src/core/update-source');
const run = promisify(execFile), CI = process.env.GITHUB_ACTIONS === 'true', P = process.platform, target = `${P}-${process.arch}`;
if (P === 'win32' && !CI) { console.error('En Windows solo se ejecuta en GitHub Actions.'); process.exit(1); }
const [pack, makensis] = process.argv.slice(2).map(p => path.resolve(p));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'liza-act-')), data = path.join(work, 'datos');
// Cada app elige un puerto de depuración libre y lo anota en su carpeta de datos. Uno fijo no sirve: Chromium no marca ese
// socket para cerrarlo al crear procesos, el ayudante lo hereda y la app que se reabre lo encuentra ocupado.
const portFile = path.join(data, 'DevToolsActivePort');
let last = null;
const port = () => { try { last = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]); fs.rmSync(portFile); } catch {} if (!last) throw new Error('la app aún no abre su puerto'); return last; };
const asarOf = P === 'darwin' ? 'Liza Chess.app/Contents/Resources/app.asar' : 'resources/app.asar';
const until = async (f, what, seconds = 90) => { for (const t = Date.now(); Date.now() - t < seconds * 1000; await wait(500)) { const r = await f(); if (r) return r; } throw new Error(`no ocurrió: ${what}`); };

// Si falla, cuenta en qué punto quedó.
const seen = [], see = x => { const l = typeof x === 'string' ? x : JSON.stringify(x); if (seen.at(-1) !== l) seen.push(l); };
let look = () => ({});
(async () => {
  const asar = await import('@electron/asar');
  const site = {}, server = http.createServer((req, res) => {
    const file = req.url === `/latest/download/${MANIFEST}` ? site.manifest : /^\/download\/v([\d.]+)\/([\w.-]+)$/.exec(req.url);
    if (typeof file === 'string') return res.end(file);
    if (!file) { res.statusCode = 404; return res.end(); }
    fs.createReadStream(path.join(work, 'sitio', file[1], file[2])).pipe(res);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`, key = generateKeyPairSync('ed25519').privateKey;

  // Una versión ficticia a partir del paquete. Devuelve su carpeta.
  async function build(version, first = '') {
    const dir = path.join(work, version, `Liza-Chess-${target}`), src = path.join(work, version, 'src');
    fs.cpSync(pack, dir, { recursive: true, verbatimSymlinks: true });
    asar.extractAll(path.join(dir, asarOf), src);
    const edit = (f, g) => fs.writeFileSync(path.join(src, f), g(fs.readFileSync(path.join(src, f), 'utf8')));
    edit('package.json', s => JSON.stringify({ ...JSON.parse(s), version }));
    edit('src/core/update-source.js', () => `module.exports = { KEY: '${publicText(key)}', MANIFEST: '${MANIFEST}', RELEASES: '${base}', allowed: u => u.startsWith('${base}/') };\n`);
    edit('src/main.js', s => first + s);
    // El ayudante de la primera se detiene con la app ya cerrada, para ver qué retiene mientras vive.
    if (version === '90.0.1') edit('src/core/update-swap.js', s => {
      const mark = '  let why = null, touched'; assert.ok(s.includes(mark));
      return s.replace(mark, `  fs.writeFileSync(at('en-pausa'), ''); while (!fs.existsSync(at('seguir'))) await wait(100);\n${mark}`);
    });
    await asar.createPackage(src, path.join(dir, asarOf));
    if (P === 'darwin') await run('codesign', ['--force', '--deep', '--sign', '-', path.join(dir, 'Liza Chess.app')]);
    return dir;
  }
  // Su Release: el paquete de este sistema y el manifiesto firmado.
  async function publish(version, dir) {
    const out = path.join(work, 'sitio', version); fs.mkdirSync(out, { recursive: true });
    for (const f of Object.values(FILES)) fs.writeFileSync(path.join(out, f), 'otro sistema');
    if (P === 'win32') await run(makensis, ['/V2', '/XSetCompressor /FINAL zlib', `-DVERSION=${version}`, `-DORIGEN=${dir}`, `-DSALIDA=${path.join(out, FILES[target])}`, path.join(__dirname, 'instalador.nsi')], { cwd: __dirname });
    else await run('tar', ['-czf', path.join(out, FILES[target]), '-C', path.dirname(dir), path.basename(dir)]);
    return seal(describe(out, version, [`Novedad de la ${version}`]), key);
  }
  const breaks = `const D = new (require('node:sqlite').DatabaseSync)(require('node:path').join(process.env.LIZA_DATA, 'liza.db')); D.exec('DELETE FROM games; PRAGMA user_version=99'); D.close(); process.exit(1);\n`;
  const [one, two, three] = await Promise.all([build('90.0.1'), build('90.0.2'), build('90.0.3', breaks)]);
  const [, good, broken] = await Promise.all([P === 'win32' ? publish('90.0.1', one) : null, publish('90.0.2', two), publish('90.0.3', three)]);

  // Instalar la primera. En Linux, con archivos del usuario en la carpeta de la app.
  const OWN = ['mi motor', path.join('resources', 'mis libros', 'libro.bin')];
  let app;
  if (P === 'win32') {
    app = path.join(process.env.LOCALAPPDATA, 'Programs', 'Liza');
    assert.ok(!fs.existsSync(app), 'el equipo parte sin la app');
    await run(path.join(work, 'sitio', '90.0.1', FILES[target]), ['/S']);
  } else if (P === 'darwin') {
    app = path.join(CI ? '/Applications' : path.join(work, 'Mis apps'), 'Liza Chess.app');
    if (CI) fs.rmSync(app, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(app), { recursive: true });
    fs.renameSync(path.join(one, 'Liza Chess.app'), app);
  } else {
    app = path.join(work, 'mi carpeta'); fs.renameSync(one, app);
    fs.mkdirSync(path.join(app, 'resources', 'mis libros'));
    for (const f of OWN) fs.writeFileSync(path.join(app, f), 'del usuario');
  }
  const exe = path.join(app, { darwin: 'Contents/MacOS/Liza Chess', win32: 'Liza.exe', linux: 'liza' }[P]);
  const installed = () => JSON.parse(asar.extractFile(path.join(app, P === 'darwin' ? 'Contents/Resources/app.asar' : 'resources/app.asar'), 'package.json')).version;
  const own = () => { if (P === 'linux') for (const f of OWN) assert.equal(fs.readFileSync(path.join(app, f), 'utf8'), 'del usuario'); };
  const leftovers = () => fs.readdirSync(path.dirname(app)).filter(f => f.startsWith('.liza-'));
  look = () => { const dir = path.join(data, 'actualizacion'); let v; try { v = installed(); } catch (e) { v = e.code || e.message; } let args; try { args = JSON.parse(fs.readFileSync(path.join(dir, 'trabajo.json'), 'utf8')).args; } catch {} return { instalada: v, args, marcas: fs.existsSync(dir) && fs.readdirSync(dir), junto: leftovers().map(f => [f, ...fs.readdirSync(path.join(path.dirname(app), f))]) }; };
  const rows = () => { const db = new DatabaseSync(path.join(data, 'liza.db'), { readOnly: true }); try { return JSON.stringify([db.prepare('SELECT * FROM games ORDER BY id').all(), db.prepare('PRAGMA user_version').get()]); } finally { db.close(); } };
  const notice = page => page.run("document.querySelector('#aviso').hidden ? '' : document.querySelector('#aviso').innerText");
  const press = (page, label) => page.run(`[...document.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(label)}).click()`);

  fs.mkdirSync(data); site.manifest = good;
  const open = () => spawn(exe, ['--remote-debugging-port=0', ...(P === 'linux' ? ['--no-sandbox'] : [])], { env: { ...process.env, LIZA_DATA: data }, stdio: 'ignore', detached: true }).unref();
  const closed = p => until(async () => fetch(`http://127.0.0.1:${p}/json`, { signal: AbortSignal.timeout(2000) }).then(() => false, () => true), 'la app se cierra', 20);
  open();
  let page = await connect(port);
  assert.equal((await page.api('updates')).version, '90.0.1');
  const fake = path.join(__dirname, '..', 'test', 'fake-engine.js'), ids = [];
  for (const m of ['winner', 'loser']) ids.push((await page.api('addEngine', { path: process.execPath, args: `"${fake}" ${m}` })).id);
  const t = await page.api('createTournament', { name: 'Antes de actualizar', engines: ids, format: 'roundrobin', gamesPerPair: 2, tc: { type: 'movetime', ms: 50 }, concurrency: 1, openings: { source: 'builtin' }, adj: { resign: true } });
  await page.api('startTournament', t);
  await until(async () => (await page.api('tournament', t)).status === 'done', 'el torneo termina', 60);
  const before = rows();

  await until(async () => /90\.0\.2 está disponible/.test(await notice(page)), 'el aviso', 20);
  assert.match(await notice(page), /Novedad de la 90\.0\.2/);
  // Lo que hace la app desde que se pulsa el botón hasta que responde otra vez
  const update = async (label, done, during = async () => {}) => {
    const t0 = Date.now(); await press(page, 'Actualizar'); page.close(); await during();
    const s = await until(async () => {
      try { const next = await connect(port, 5), s = await next.api('updates'); see({ version: s.version, phase: s.phase, error: s.error, result: s.result, ...look() }); if (done(s)) { page = next; return s; } next.close(); if (s.error) throw Object.assign(new Error(s.error), { stop: true }); } catch (e) { if (e.stop) throw e; see(`${e.message} ${JSON.stringify(look())}`); }
    }, label);
    console.log(`${label}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    return s;
  };
  // Con el teléfono encendido, para que haya un puerto abierto cuando nace el ayudante
  const phone = Number(new URL((await page.api('phoneSet', { on: true })).url).port), marks = path.join(data, 'actualizacion');
  await update('90.0.1 → 90.0.2', s => s.version === '90.0.2' && s.result, async () => {
    const helper = Number(await until(() => fs.existsSync(path.join(marks, 'en-pausa')) && fs.readFileSync(path.join(marks, 'ayudante'), 'utf8'), 'el ayudante en pausa'));
    // El puerto de depuración sí puede quedar tomado (no existe en uso normal): se anota, para saber dónde pasa.
    const probe = require('node:net').createServer().listen(last, '127.0.0.1'), taken = await Promise.race([once(probe, 'listening').then(() => false), once(probe, 'error').then(() => true, () => true)]).catch(() => true);
    if (!taken) probe.close();
    console.log(`Puerto de depuración de la app cerrada: ${taken ? 'tomado por el ayudante' : 'libre'}`);
    // liza.db: en Windows, renombrarla falla si alguien la tiene abierta
    const db = path.join(data, 'liza.db'); fs.renameSync(db, `${db}.x`); fs.renameSync(`${db}.x`, db);
    const d = new DatabaseSync(db); d.exec('BEGIN EXCLUSIVE; COMMIT'); d.close();
    // La instancia única y el puerto del teléfono: la app abre y lo enciende en el mismo puerto
    open();
    const other = await connect(port), used = last;
    assert.equal((await other.api('games', {})).total, 2);
    assert.equal(Number(new URL((await other.api('phoneSet', { on: true })).url).port), phone, 'el puerto del teléfono sigue ocupado');
    process.kill(helper, 0); // seguía vivo: la comprobación vale
    other.run('window.close()').catch(() => {}); await closed(used);
    console.log(`Con el ayudante vivo: instancia única, liza.db y puerto ${phone} libres`);
    await wait(1500); // que terminen los procesos auxiliares
    fs.writeFileSync(path.join(marks, 'seguir'), '');
  });
  assert.match(await notice(page), /se actualizó a la 90\.0\.2/);
  assert.equal(installed(), '90.0.2'); assert.equal(rows(), before, 'la base cambió');
  own();
  await until(() => !leftovers().length && !fs.existsSync(path.join(data, 'actualizacion')), 'limpiar lo que sobró', 40);
  assert.equal(fs.readdirSync(path.join(data, 'respaldos')).length, 1);

  site.manifest = broken;
  await press(page, 'Cerrar'); await press(page, 'Buscar actualizaciones');
  await until(async () => /90\.0\.3 está disponible/.test(await notice(page)), 'el aviso', 20);
  const s = await update('90.0.3 rota → de vuelta a la 90.0.2', s => s.version === '90.0.2' && s.result && !s.result.ok);
  assert.deepEqual([s.result.version, s.result.failed], ['90.0.3', undefined]);
  assert.match(await notice(page), /90\.0\.3 no se instaló/);
  assert.equal(installed(), '90.0.2'); assert.equal(rows(), before, 'la base no se restauró');
  assert.equal((await page.api('games', {})).total, 2); own();
  await until(() => !leftovers().length && !fs.existsSync(path.join(data, 'actualizacion')), 'limpiar lo que sobró', 40);
  assert.equal(fs.readdirSync(path.join(data, 'respaldos')).length, 2);
  if (P === 'win32') assert.match((await run('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Liza', '/v', 'DisplayVersion'])).stdout, /90\.0\.2/);

  page.run('window.close()').catch(() => {});
  await closed(last);
  server.close(); fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  console.log(`Correcto en ${target}: actualiza, conserva la base, y vuelve atrás con su base si la versión nueva no abre.`);
})().then(() => process.exit(0), e => {
  console.error(e, `\nPaso a paso:\n${seen.join('\n')}\nAl final: ${JSON.stringify(look())}`);
  for (const f of ['resultado', 'trabajo.json']) try { console.error(f, fs.readFileSync(path.join(data, 'actualizacion', f), 'utf8')); } catch {}
  const [cmd, ...list] = P === 'win32' ? ['powershell', '-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='Liza.exe'\" | % { $_.CommandLine }"] : ['ps', '-axwwo', 'pid,ppid,command'];
  run(cmd, list, { maxBuffer: 1e7 }).then(({ stdout }) => console.error(stdout.split('\n').filter(l => /liza/i.test(l)).map(l => l.slice(0, 400)).join('\n'))).catch(() => {}).finally(() => process.exit(1));
});
