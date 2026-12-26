// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Actualizaciones: qué se acepta, qué no estorba y cómo se vuelve atrás. El recorrido completo, con la app de verdad, lo
// hace build/probar-actualizacion.js en GitHub Actions.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http'), path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { generateKeyPairSync, createHash } = require('node:crypto'), { spawn } = require('node:child_process'), { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { createApi } = require('../src/core/api');
const { newer, openManifest } = require('../src/core/manifest');
const { findPlace, held, tidy } = require('../src/core/update-install');
const { swap } = require('../src/core/update-swap');
const real = require('../src/core/update-source');
const { publicText, seal, lock, unlock } = require('../build/firma');

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { const r = await f(); if (r) return r; await wait(10); } assert.fail(`no ocurrió: ${what}`); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'liza-'));
const pair = generateKeyPairSync('ed25519').privateKey, KEY = publicText(pair);
const TARGET = `${process.platform}-${process.arch}`, NAME = 'Liza-Chess-prueba.tar.gz', BODY = Buffer.alloc(300000, 'liza');
const manifest = (version = '9.0.0', body = BODY, extra = {}) => ({ version, notes: ['Una novedad'], files: { [TARGET]: { name: NAME, size: body.length, sha256: createHash('sha256').update(body).digest('hex'), ...extra } } });

// Una app con un Release falso. site: { manifest, body(req, res) }.
async function setup(t, { site = {}, install, ...options } = {}) {
  const dir = tmp(), hits = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url);
    if (site.reply) return site.reply(req, res);
    if (req.url.endsWith(real.MANIFEST)) { if (site.manifest === undefined) { res.statusCode = 404; return res.end(); } return res.end(site.manifest); }
    if (site.body) return site.body(req, res);
    res.setHeader('content-length', BODY.length); res.end(BODY);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`, log = [];
  const app = createApi(path.join(dir, 'liza.db'), () => {}, { updates: {
    version: '0.6.0', source: { ...real, KEY, RELEASES: base, allowed: u => u.startsWith(`${base}/`) }, quit: () => log.push('cerrar'), free: () => 1e12,
    install: install || (async job => { log.push('preparar'); return { discard: () => log.push('descartar'), launch: async copy => { log.push('lanzar'); log.copy = copy; } }; }), ...options } });
  // Una copia instalada cualquiera: aquí no se reemplaza nada.
  Object.defineProperty(app.updates, 'place', { value: { kind: 'linux', app: dir, parent: dir, exe: dir }, writable: true });
  t.after(async () => { await app.close(); server.closeAllConnections(); server.close(); });
  return { app, U: app.updates, dir, log, hits, site, server };
}
const tournament = (app, games = 200) => {
  const ids = ['random', 'random'].map((m, i) => app.db.saveEngine({ name: `${m}${i}`, path: process.execPath, args: `"${path.join(__dirname, 'fake-engine.js')}" ${m}` }));
  return app.api.createTournament({ name: 'P', engines: ids, format: 'roundrobin', gamesPerPair: games, tc: { type: 'movetime', ms: 50 }, concurrency: 1, openings: { source: 'builtin' }, adj: {} });
};

test('actualizar: firma, forma y versión del manifiesto', () => {
  const ok = seal(manifest(), pair);
  assert.equal(openManifest(ok, KEY).version, '9.0.0');
  const other = generateKeyPairSync('ed25519').privateKey, e = JSON.parse(ok);
  for (const [what, text] of Object.entries({
    'otra clave': seal(manifest(), other), 'datos cambiados': JSON.stringify({ ...e, data: e.data.replace('9.0.0', '9.0.1') }), 'sin firma': JSON.stringify({ data: e.data }),
    'firma vacía': JSON.stringify({ ...e, signature: '' }), 'no es JSON': '<html>', nulo: 'null', 'datos como objeto': JSON.stringify({ ...e, data: JSON.parse(e.data) }),
  })) assert.throws(() => openManifest(text, KEY), /firma/, what);
  assert.throws(() => openManifest(ok, ''), /no trae la clave/);
  for (const bad of [{ name: '../../x' }, { name: 'Otra.exe' }, { size: -1 }, { sha256: 'abc' }]) assert.throws(() => openManifest(seal(manifest('9.0.0', BODY, bad), pair), KEY), /no es válida/);
  for (const [a, b, r] of [['0.6.1', '0.6.0', true], ['0.10.0', '0.9.9', true], ['1.0.0', '0.99.99', true], ['0.6.0', '0.6.0', false], ['0.5.9', '0.6.0', false], ['0.6', '0.5.0', false], ['0.7.0-beta', '0.6.0', false], ['', '0.6.0', false]]) assert.equal(newer(a, b), r, `${a} ${b}`);
});

test('actualizar: solo HTTPS y solo los Releases oficiales; la app pública no acepta la clave de prueba', () => {
  for (const u of ['https://github.com/lachenmann/liza/releases/latest/download/x', 'https://release-assets.githubusercontent.com/a?b=c']) assert.ok(real.allowed(u), u);
  for (const u of ['http://github.com/lachenmann/liza/releases/download/x', 'https://github.com/otro/liza/releases/download/x', 'https://github.com/lachenmann/liza/releases/../../../otro/x', 'https://github.com.malo.example/lachenmann/liza/releases/x', 'https://raw.githubusercontent.com/lachenmann/liza/x', 'https://a@github.com/lachenmann/liza/releases/x', 'https://github.com:444/lachenmann/liza/releases/x', 'file:///etc/passwd', 'https://127.0.0.1/lachenmann/liza/releases/x']) assert.ok(!real.allowed(u), u);
  assert.throws(() => openManifest(seal(manifest(), pair), real.KEY));
});

test('actualizar: la clave privada solo se abre con su contraseña', () => {
  const box = lock(pair, 'una contraseña larga');
  assert.ok(!box.includes(pair.export({ format: 'der', type: 'pkcs8' }).toString('base64').slice(-40)));
  assert.equal(publicText(unlock(box, 'una contraseña larga')), KEY);
  assert.throws(() => unlock(box, 'otra contraseña'), /incorrecta/);
});

test('actualizar: se consulta una vez al día, se puede apagar y nunca descarga sola', async t => {
  let now = 1e12;
  const { app, U, hits, site, dir } = await setup(t, { site: { manifest: seal(manifest(), pair) }, now: () => now });
  await U.ready();
  assert.equal(U.state().update.version, '9.0.0');
  assert.deepEqual(U.state().update.notes, ['Una novedad']);
  await U.check(); now += 23 * 3600e3; await U.check();
  assert.equal(hits.length, 1);
  now += 2 * 3600e3; await U.check();
  assert.equal(hits.length, 2);
  app.api.updatesAuto(false); now += 48 * 3600e3; await U.check();
  assert.equal(hits.length, 2, 'apagada, no consulta');
  await U.check({ manual: true });
  assert.equal(hits.length, 3, 'a mano, siempre');
  assert.ok(hits.every(h => h.endsWith(real.MANIFEST)), 'no descargó nada');
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'ajustes.json'), 'utf8'));
  assert.equal(saved.auto, false);
  // Versiones iguales o anteriores, y firmas falsas
  for (const v of ['0.6.0', '0.5.0']) { site.manifest = seal(manifest(v), pair); await U.check({ manual: true }); assert.equal(U.state().update, null, v); assert.match(U.state().message, /última versión/); }
  site.manifest = seal(manifest(), generateKeyPairSync('ed25519').privateKey);
  await U.check({ manual: true });
  assert.equal(U.state().update, null); assert.match(U.state().message, /firma/);
  site.manifest = undefined; await U.check({ manual: true });
  assert.match(U.state().message, /no trae información/);
});

test('actualizar: sin internet no molesta', async t => {
  const { U, server } = await setup(t, { site: { manifest: seal(manifest(), pair) } });
  server.closeAllConnections(); server.close(); await once(server, 'close');
  await U.check();
  assert.deepEqual([U.state().phase, U.state().message, U.state().error, U.state().last], ['idle', null, null, null]);
  await U.check({ manual: true });
  assert.match(U.state().message, /Revisa la conexión/);
});

test('actualizar: descarga, respalda la base y recién entonces cierra; quedan tres copias', async t => {
  const { app, U, dir, log } = await setup(t, { site: { manifest: seal(manifest(), pair) } });
  app.db.saveEngine({ name: 'En el WAL', path: 'x' });
  fs.mkdirSync(path.join(dir, 'respaldos'));
  for (const d of ['01', '02', '03']) fs.writeFileSync(path.join(dir, 'respaldos', `liza-202601${d}-000000-v0.5.0.db`), 'x');
  fs.writeFileSync(path.join(dir, 'respaldos', 'mi copia.db'), 'x');
  await U.check(); await U.start();
  assert.deepEqual([...log], ['preparar', 'lanzar', 'cerrar']);
  assert.equal(U.state().phase, 'installing');
  assert.throws(() => app.api.startTournament(1), /actualizando/);
  assert.ok(fs.readFileSync(path.join(dir, 'actualizacion', NAME)).equals(BODY));
  const list = fs.readdirSync(path.join(dir, 'respaldos')).sort();
  assert.equal(list.length, 4); assert.ok(list.includes('mi copia.db')); assert.ok(!list.includes('liza-20260101-000000-v0.5.0.db'));
  const copy = new DatabaseSync(log.copy);
  assert.equal(copy.prepare('SELECT name FROM engines').get().name, 'En el WAL');
  assert.equal(copy.prepare('PRAGMA user_version').get().user_version, app.db.get('PRAGMA user_version').user_version);
  copy.close();
});

test('actualizar: archivo alterado, descarga cortada, disco lleno y redirección ajena no cambian nada', async t => {
  const { U, site, log, dir } = await setup(t, { site: { manifest: seal(manifest(), pair) } });
  await U.check();
  const attempt = async (body, message) => {
    site.body = body; await U.start();
    assert.match(U.state().error, message); assert.equal(U.state().phase, 'idle');
    assert.deepEqual(log, []); assert.ok(!fs.existsSync(path.join(dir, 'actualizacion')), 'no deja restos');
  };
  const altered = Buffer.from(BODY); altered[1234] ^= 1;
  await attempt((_, res) => res.end(altered), /no coincide/);
  await attempt((_, res) => res.end(BODY.subarray(1)), /no coincide/);
  await attempt((_, res) => res.end(Buffer.concat([BODY, BODY])), /no coincide/);
  await attempt((_, res) => { res.setHeader('content-length', BODY.length); res.write(BODY.subarray(0, 100000)); setTimeout(() => res.destroy(), 50); }, /se cortó/);
  await attempt((_, res) => { res.statusCode = 302; res.setHeader('location', 'http://localhost:1/malo'); res.end(); }, /fuera de los Releases/);
  await attempt((_, res) => { res.statusCode = 500; res.end(); }, /500/);
  U.free = () => 1000; await attempt(null, /espacio/);
  U.free = () => 1e12; U.install = async () => { throw Object.assign(new Error(), { code: 'ENOSPC' }); }; await attempt(null, /espacio/);
  // Falla el respaldo: tampoco se sigue
  U.install = async () => ({ discard: () => {}, launch: () => log.push('lanzar') }); U.backup = async () => { throw new Error('La copia de la base salió dañada.'); };
  await attempt(null, /salió dañada/);
});

test('actualizar: con un torneo en marcha no consulta, no descarga y no instala', async t => {
  const { app, U, hits, site, log } = await setup(t, { site: { manifest: seal(manifest(), pair) } });
  const long = tournament(app), short = tournament(app, 1);
  app.api.startTournament(long);
  await U.check(); await U.check({ manual: true });
  assert.equal(hits.length, 0); assert.match(U.state().message, /torneo en marcha/);
  await app.api.stopTournament();
  await U.check(); assert.equal(hits.length, 1);
  // Pedida durante un torneo que se detiene: no se instala
  app.api.startTournament(long); await U.start();
  assert.deepEqual([U.state().pending, U.state().phase, hits.length], [true, 'idle', 1]);
  await app.api.stopTournament(); await wait(50);
  assert.deepEqual([U.state().pending, log.length, hits.length], [false, 0, 1]);
  // Un torneo que empieza a media descarga la corta, y se retoma cuando termina
  site.body = (_, res) => { res.setHeader('content-length', BODY.length); res.write(BODY.subarray(0, 1000)); };
  const going = U.start();
  await until(() => hits.length === 2, 'la descarga');
  site.body = null;
  app.api.startTournament(short); await going;
  assert.deepEqual([U.state().phase, U.state().error, log.length], ['idle', null, 0]);
  await app.runner.finished;
  await until(() => log.includes('cerrar'), 'se actualiza al terminar', 20000);
  assert.equal(hits.length, 3);
});

test('actualizar: qué copias pueden reemplazarse solas', () => {
  const d = tmp(), exe = (...p) => { const f = path.join(d, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); return f; };
  const mac = exe('Otra carpeta', 'Liza Chess.app', 'Contents', 'MacOS', 'Liza Chess'), linux = exe('liza-linux', 'liza');
  assert.equal(findPlace({ platform: 'darwin', exe: mac, packaged: true }).app, path.join(d, 'Otra carpeta', 'Liza Chess.app'));
  assert.equal(findPlace({ platform: 'linux', exe: linux, packaged: true }).app, path.join(d, 'liza-linux'));
  assert.equal(findPlace({ platform: 'linux', exe: linux, packaged: false }), null);
  const env = { LOCALAPPDATA: d }, win = exe('Programs', 'Liza', 'Liza.exe');
  assert.equal(findPlace({ platform: 'win32', exe: win, packaged: true, env }), null, 'sin desinstalador');
  exe('Programs', 'Liza', 'Desinstalar.exe');
  assert.equal(findPlace({ platform: 'win32', exe: win, packaged: true, env }).kind, 'windows');
  assert.equal(findPlace({ platform: 'win32', exe: exe('Descargas', 'Liza.exe'), packaged: true, env }), null, 'la del .zip');
  if (process.platform === 'win32' || process.getuid() === 0) return;
  fs.chmodSync(path.join(d, 'Otra carpeta'), 0o555);
  assert.equal(findPlace({ platform: 'darwin', exe: mac, packaged: true }), null, 'sin permiso');
  fs.chmodSync(path.join(d, 'Otra carpeta'), 0o755);
});

// Apps ficticias: una carpeta con un main.js. La nueva puede funcionar, caerse o colgarse, y siempre altera la base.
function fakeSwap(mode, { fresh = true } = {}) {
  const parent = tmp(), at = (...p) => path.join(parent, ...p), app = at('app'), staging = at('.liza-abc123'), marks = at('datos', 'actualizacion');
  for (const p of [app, path.join(staging, 'nueva'), marks]) fs.mkdirSync(p, { recursive: true });
  const code = (v, m) => `const fs=require('fs'),M=${JSON.stringify(marks)};fs.appendFileSync(${JSON.stringify(at('abiertas'))},'${v} ');
    if(fs.existsSync(M+'/prueba')){fs.writeFileSync(M+'/proceso',String(process.pid));fs.writeFileSync(${JSON.stringify(at('datos', 'liza.db'))},'cambiada por ${v}');fs.writeFileSync(${JSON.stringify(at('datos', 'liza.db-wal'))},'x')}
    ${{ ok: "fs.writeFileSync(M+'/lista','2');", crash: 'process.exit(1);', hang: 'setInterval(()=>{},1000);', old: '' }[m]}`;
  fs.writeFileSync(path.join(app, 'main.js'), code('vieja', 'old')); fs.writeFileSync(path.join(app, 'del usuario.txt'), 'mío');
  if (fresh) fs.writeFileSync(path.join(staging, 'nueva', 'main.js'), code('nueva', mode));
  else fs.rmSync(path.join(staging, 'nueva'), { recursive: true });
  fs.writeFileSync(at('datos', 'liza.db'), 'original'); fs.writeFileSync(at('datos', 'copia.db'), 'original');
  const gone = spawn(process.execPath, ['-e', 'setTimeout(()=>{},300)']);
  const job = { kind: 'linux', pid: gone.pid, app, staging, marks, fresh: path.join(staging, 'nueva'), previous: path.join(staging, 'anterior'), db: at('datos', 'liza.db'), copy: at('datos', 'copia.db'), version: '2', from: '1', args: [], env: {} };
  fs.writeFileSync(path.join(marks, 'trabajo.json'), JSON.stringify(job));
  const read = (...p) => fs.readFileSync(at(...p), 'utf8');
  return { job, at, read, result: () => JSON.parse(read('datos', 'actualizacion', 'resultado')), tools: { launch: j => spawn(process.execPath, [path.join(j.app, 'main.js')], { stdio: 'ignore' }), patience: 3000 } };
}
test('actualizar: reemplaza y conserva lo que el usuario tenía junto a la app', async () => {
  const f = fakeSwap('ok');
  fs.mkdirSync(f.at('app', 'motores')); fs.writeFileSync(f.at('app', 'motores', 'uno'), 'x'); fs.chmodSync(f.at('app', 'motores', 'uno'), 0o755);
  // Al abrir la nueva, lo del usuario ya está en su sitio, y la copia anterior sigue entera
  await swap(f.job, { ...f.tools, launch: j => {
    for (const d of ['app', '.liza-abc123/anterior']) { assert.equal(f.read(d, 'del usuario.txt'), 'mío'); assert.equal(f.read(d, 'motores', 'uno'), 'x'); }
    return f.tools.launch(j);
  } });
  assert.deepEqual(f.result(), { version: '2', from: '1', ok: true });
  if (process.platform !== 'win32') assert.equal(fs.statSync(f.at('app', 'motores', 'uno')).mode & 0o777, 0o755);
  assert.match(f.read('app', 'main.js'), /nueva/); assert.equal(f.read('app', 'del usuario.txt'), 'mío');
  assert.equal(f.read('datos', 'liza.db'), 'cambiada por nueva', 'la base sigue con la versión nueva');
  // El ayudante aquí es este mismo proceso: mientras viva no se borra nada
  assert.equal(tidy(f.job.marks), false); assert.ok(fs.existsSync(f.job.staging));
  fs.rmSync(path.join(f.job.marks, 'ayudante'));
  assert.equal(tidy(f.job.marks), true); assert.ok(!fs.existsSync(f.job.staging)); assert.ok(!fs.existsSync(f.job.marks));
});
// Lo del usuario, suelto, en una carpeta suya y dentro de una de la app
const OWN = ['del usuario.txt', path.join('motores', 'uno'), path.join('recursos', 'mis libros', 'libro.bin')];
function withOwn(mode) {
  const f = fakeSwap(mode);
  for (const p of OWN.slice(1)) { fs.mkdirSync(path.dirname(f.at('app', p)), { recursive: true }); fs.writeFileSync(f.at('app', p), 'mío'); }
  for (const d of [f.job.app, f.job.fresh]) { fs.mkdirSync(path.join(d, 'recursos'), { recursive: true }); fs.writeFileSync(path.join(d, 'recursos', 'app.asar'), d === f.job.app ? 'anterior' : 'nuevo'); }
  f.has = dir => OWN.filter(p => fs.existsSync(path.join(dir, p)) && fs.readFileSync(path.join(dir, p), 'utf8') === 'mío');
  // Como si el ayudante ya no estuviera
  f.dead = () => fs.rmSync(path.join(f.job.marks, 'ayudante'), { force: true });
  return f;
}
test('traslado: también las subcarpetas, y ya están cuando abre la nueva', async () => {
  const f = withOwn('ok'); let seen = null;
  await swap(f.job, { ...f.tools, launch: j => { seen = f.has(j.app); return f.tools.launch(j); } });
  assert.deepEqual(seen, OWN); assert.deepEqual(f.result(), { version: '2', from: '1', ok: true });
  assert.equal(f.read('app', 'recursos', 'app.asar'), 'nuevo', 'lo de la app es de la versión nueva');
  f.dead(); assert.equal(tidy(f.job.marks), true); assert.ok(!fs.existsSync(f.job.staging)); assert.deepEqual(f.has(f.job.app), OWN);
});
test('traslado: con la vuelta atrás, todo lo del usuario sigue en su sitio', async () => {
  const f = withOwn('crash');
  await swap(f.job, f.tools);
  assert.equal(f.result().ok, false); assert.equal(f.result().kept, undefined);
  assert.deepEqual(f.has(f.job.app), OWN); assert.equal(f.read('app', 'recursos', 'app.asar'), 'anterior');
  f.dead(); assert.equal(tidy(f.job.marks), true); assert.deepEqual(f.has(f.job.app), OWN);
});
test('traslado: si un archivo falla, se conserva la versión anterior y se avisa hasta que se cierre el aviso', async t => {
  const f = withOwn('ok'), copy = fs.copyFileSync;
  fs.copyFileSync = (a, b, m) => { if (String(a).endsWith(OWN[1])) { fs.writeFileSync(b, 'a medias'); throw Object.assign(new Error('EIO'), { code: 'EIO' }); } return copy(a, b, m); };
  try { await swap(f.job, f.tools); } finally { fs.copyFileSync = copy; }
  assert.deepEqual(f.result(), { version: '2', from: '1', ok: true, kept: true });
  assert.deepEqual(f.has(f.job.app), [OWN[0], OWN[2]], 'pasa todo lo demás'); assert.ok(!fs.existsSync(f.at('app', OWN[1])), 'y no queda a medias');
  // La versión nueva lo cuenta y no lo borra
  f.dead(); const { app, U, dir } = await setup(t, {}), marks = path.join(dir, 'actualizacion');
  fs.cpSync(f.job.marks, marks, { recursive: true }); fs.writeFileSync(path.join(marks, 'prueba'), '0.6.0');
  await U.ready();
  assert.deepEqual(U.state().result, { ok: true, version: '0.6.0', kept: { path: f.job.previous, left: [OWN[1]] } });
  assert.ok(!fs.existsSync(marks)); assert.deepEqual(f.has(f.job.previous), OWN);
  U.result = null; await U.ready(); // reabrir sin haber cerrado el aviso
  assert.equal(U.state().result.kept.path, f.job.previous);
  app.api.updateHide(); await U.ready(); assert.equal(U.state().result, null);
  assert.deepEqual(f.has(f.job.previous), OWN);
});
// El ayudante de verdad, en su proceso, muerto de golpe en un punto elegido
async function killed(f, where) {
  const pre = f.at('corte.cjs');
  fs.writeFileSync(pre, `const fs=require('fs'),die=()=>process.kill(process.pid,'SIGKILL'),{copyFileSync:c,renameSync:r}=fs;let n=0;
    fs.copyFileSync=(...a)=>{if(${where === 'copy'}&&++n===2)die();return c(...a)};
    fs.renameSync=(a,b)=>{r(a,b);if(b===${JSON.stringify({ between: f.job.previous, after: f.job.app }[where] || '')})die()};`);
  const child = spawn(process.execPath, ['-r', pre, path.join(__dirname, '..', 'src', 'core', 'update-swap.js'), path.join(f.job.marks, 'trabajo.json')], { stdio: 'ignore' });
  const [code] = await once(child, 'exit'); assert.notEqual(code, 0, 'murió antes de terminar');
  assert.ok(!fs.existsSync(path.join(f.job.marks, 'resultado')));
}
test('traslado: el ayudante muere a la mitad y no se pierde nada', async () => {
  // Copiando: la app instalada no se había tocado
  const a = withOwn('ok'); await killed(a, 'copy');
  assert.deepEqual(a.has(a.job.app), OWN); assert.match(a.read('app', 'main.js'), /'vieja /);
  assert.equal(tidy(a.job.marks), true); assert.ok(!fs.existsSync(a.job.staging)); assert.deepEqual(a.has(a.job.app), OWN);
  // Entre un cambio de nombre y el otro: la anterior es la única copia
  const b = withOwn('ok'); await killed(b, 'between');
  assert.ok(!fs.existsSync(b.job.app)); assert.deepEqual(held(b.job.marks), { path: b.job.previous, left: null });
  tidy(b.job.marks); assert.deepEqual(b.has(b.job.previous), OWN);
  // Ya cambiada, con el traslado completo: se puede limpiar
  const c = withOwn('ok'); await killed(c, 'after');
  assert.deepEqual(c.has(c.job.app), OWN); assert.equal(held(c.job.marks), null);
  tidy(c.job.marks); assert.ok(!fs.existsSync(c.job.staging)); assert.deepEqual(c.has(c.job.app), OWN);
  // Ya cambiada, pero con un traslado incompleto, o sin nota de cómo salió: no se borra
  for (const note of [JSON.stringify({ left: ['x'] }), '{"left":', null]) {
    const d = withOwn('ok'); await killed(d, 'after');
    const file = path.join(d.job.marks, 'traslado'); if (note === null) fs.rmSync(file); else fs.writeFileSync(file, note);
    assert.ok(held(d.job.marks)); tidy(d.job.marks); assert.deepEqual(d.has(d.job.previous), OWN);
  }
});
for (const [mode, why] of [['crash', /se cerró/], ['hang', /no respondió/]]) test(`actualizar: vuelta atrás si la nueva ${mode === 'crash' ? 'se cae' : 'se cuelga'}`, async () => {
  const f = fakeSwap(mode);
  await swap(f.job, f.tools);
  assert.equal(f.result().ok, false); assert.match(f.result().why, why); assert.equal(f.result().failed, undefined);
  assert.match(f.read('app', 'main.js'), /'vieja /); assert.equal(f.read('app', 'del usuario.txt'), 'mío');
  assert.equal(f.read('datos', 'liza.db'), 'original'); assert.ok(!fs.existsSync(f.at('datos', 'liza.db-wal')));
  await until(() => f.read('abiertas') === 'nueva vieja ', 'se reabre la anterior');
  if (mode === 'hang') assert.throws(() => process.kill(Number(f.read('datos', 'actualizacion', 'proceso')), 0), 'la colgada ya no corre');
});
test('actualizar: si no se puede reemplazar, o la app no se cierra, todo queda igual', async () => {
  const f = fakeSwap('ok', { fresh: false });
  await swap(f.job, f.tools);
  assert.match(f.result().why, /no se pudo reemplazar/);
  assert.match(f.read('app', 'main.js'), /'vieja /); assert.equal(f.read('datos', 'liza.db'), 'original');
  await until(() => fs.existsSync(f.at('abiertas')) && f.read('abiertas') === 'vieja ', 'se reabre la anterior');
  const g = fakeSwap('ok'); g.job.pid = process.pid;
  await swap(g.job, { ...g.tools, quit: 300 });
  assert.match(g.result().why, /no se cerró/); assert.match(g.read('app', 'main.js'), /'vieja /); assert.ok(!fs.existsSync(g.at('abiertas')));
});

// Reemplazo al estilo de Windows, con un Liza.exe que se puede ocupar: allí, corriéndolo de verdad; en los demás, sin permiso de escritura.
const NODE = process.platform === 'win32';
function fakeWindows(mode = 'ok') {
  const f = fakeSwap(mode), exe = f.at('app', 'Liza.exe'), installer = f.at('instalador.exe'), body = Buffer.from('instalador comprobado');
  fs.writeFileSync(exe, 'exe anterior'); fs.writeFileSync(installer, body);
  fs.cpSync(f.job.app, f.job.previous, { recursive: true });
  Object.assign(f.job, { kind: 'windows', exe, installer, size: body.length, sha256: createHash('sha256').update(body).digest('hex') });
  let user = null; const log = [];
  f.occupy = async () => {
    if (!NODE) return fs.chmodSync(exe, 0o444);
    fs.copyFileSync(process.execPath, exe); user = spawn(exe, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }); await once(user, 'spawn'); await wait(300);
  };
  f.release = async () => { if (!NODE) return fs.chmodSync(exe, 0o644); if (user && user.exitCode === null && user.signalCode === null) { user.kill(); await once(user, 'exit'); } };
  // Lo que hace el instalador: borra lo anterior y deja lo nuevo
  f.files = j => { fs.rmSync(path.join(j.app, 'del usuario.txt')); fs.writeFileSync(path.join(j.app, 'main.js'), fs.readFileSync(path.join(j.fresh, 'main.js'))); fs.writeFileSync(path.join(j.app, 'nuevo.dll'), 'x'); fs.writeFileSync(exe, 'exe nuevo, más largo'); };
  f.log = log; f.tools = { ...f.tools, patient: 800, register: j => log.push(`registro ${j.from}`), run: async (j, started) => { started(); log.push('instalador'); f.files(j); } };
  f.intact = () => { assert.match(f.read('app', 'main.js'), /'vieja /); assert.equal(f.read('app', 'del usuario.txt'), 'mío'); };
  f.reopened = n => until(() => fs.existsSync(f.at('abiertas')) && f.read('abiertas') === n, 'se reabre la anterior');
  return f;
}
test('actualizar en Windows: con Liza.exe en uso, el instalador no se ejecuta y no se deshace nada', async t => {
  const f = fakeWindows(); t.after(() => f.release());
  await f.occupy();
  const before = fs.readdirSync(f.job.app).map(n => [n, fs.statSync(path.join(f.job.app, n)).mtimeMs]);
  await swap(f.job, f.tools);
  assert.match(f.result().why, /en uso/); assert.equal(f.result().failed, undefined);
  assert.deepEqual(f.log, []); f.intact();
  assert.deepEqual(fs.readdirSync(f.job.app).map(n => [n, fs.statSync(path.join(f.job.app, n)).mtimeMs]), before, 'no se tocó ningún archivo');
  assert.equal(f.read('datos', 'liza.db'), 'original'); await f.reopened('vieja ');
});
test('actualizar en Windows: un instalador cambiado o que no arranca no toca la app', async () => {
  const f = fakeWindows(); fs.writeFileSync(f.job.installer, 'instalador comprobadX');
  await swap(f.job, f.tools);
  assert.match(f.result().why, /cambió después/); assert.deepEqual(f.log, []); f.intact();
  // Este sí es el esperado, pero no es un programa: se usa el lanzador de verdad
  const g = fakeWindows(), { run, ...tools } = g.tools;
  await swap(g.job, tools);
  assert.match(g.result().why, /no se pudo reemplazar/); assert.deepEqual(g.log, []); g.intact();
});
test('actualizar en Windows: vuelve atrás si el instalador falla o la nueva no abre', async () => {
  const f = fakeWindows(); f.tools.run = async (j, started) => { started(); fs.rmSync(path.join(j.app, 'main.js')); throw new Error('código 2'); };
  await swap(f.job, f.tools);
  assert.match(f.result().why, /código 2/); assert.deepEqual(f.log, ['registro 1']); f.intact();
  const g = fakeWindows('crash');
  await swap(g.job, g.tools);
  assert.match(g.result().why, /se cerró/); assert.equal(g.result().kept, undefined); g.intact();
  assert.equal(g.read('app', 'Liza.exe'), 'exe anterior'); assert.ok(!fs.existsSync(g.at('app', 'nuevo.dll')), 'no queda nada de la nueva');
  assert.equal(g.read('datos', 'liza.db'), 'original'); await g.reopened('nueva vieja ');
});
test('actualizar en Windows: Liza.exe ocupado durante la vuelta atrás', async t => {
  // Se libera a tiempo: queda como si nada
  const f = fakeWindows(); t.after(() => f.release()); f.tools.patient = 8000;
  f.tools.run = async (j, started) => { started(); f.files(j); await f.occupy(); setTimeout(() => f.release(), 1500); throw new Error('código 2'); };
  await swap(f.job, f.tools);
  assert.equal(f.result().kept, undefined); f.intact();
  assert.equal(f.read('app', 'Liza.exe'), 'exe anterior'); assert.ok(!fs.existsSync(f.at('app', 'nuevo.dll')));
  // No se libera: vuelve todo lo demás, no se borra nada y la copia anterior se conserva
  const g = fakeWindows(); t.after(() => g.release());
  g.tools.run = async (j, started) => { started(); g.files(j); await g.occupy(); throw new Error('código 2'); };
  await swap(g.job, g.tools);
  assert.equal(g.result().kept, true); assert.match(g.result().failed[0], /Liza\.exe/); assert.ok(g.result().failed[0].includes(g.job.previous));
  g.intact(); assert.ok(fs.existsSync(g.at('app', 'Liza.exe'))); assert.ok(fs.existsSync(g.at('app', 'nuevo.dll')), 'con el .exe en uso no se borra');
  assert.deepEqual(g.log, []);
  fs.rmSync(path.join(g.job.marks, 'ayudante')); assert.equal(tidy(g.job.marks), true);
  assert.equal(g.read('.liza-abc123', 'anterior', 'Liza.exe'), 'exe anterior');
});
test('actualizar: una consulta en curso no impide limpiar lo que dejó la actualización', async t => {
  const { U, dir } = await setup(t, { site: { reply: () => {} } }); // el servidor nunca contesta
  const marks = path.join(dir, 'actualizacion'), helper = spawn(process.execPath, ['-e', 'setTimeout(()=>{},1500)']);
  fs.mkdirSync(marks); fs.writeFileSync(path.join(marks, 'prueba'), '0.6.0'); fs.writeFileSync(path.join(marks, 'ayudante'), String(helper.pid));
  U.ready();
  assert.equal(U.state().phase, 'checking'); assert.deepEqual(U.state().result, { ok: true, version: '0.6.0' });
  assert.equal(fs.readFileSync(path.join(marks, 'lista'), 'utf8'), '0.6.0');
  await until(() => !fs.existsSync(marks), 'la limpieza');
  assert.equal(U.state().phase, 'checking');
});
test('actualizar: después de fallar lo cuenta una vez y no insiste con esa versión', async t => {
  const { app, U, dir } = await setup(t, { site: { manifest: seal(manifest(), pair) } });
  fs.mkdirSync(path.join(dir, 'actualizacion')); fs.writeFileSync(path.join(dir, 'actualizacion', 'resultado'), JSON.stringify({ ok: false, version: '9.0.0', from: '0.6.0', why: 'se cerró al abrirla' }));
  await U.ready();
  assert.equal(U.state().result.version, '9.0.0'); assert.ok(!fs.existsSync(path.join(dir, 'actualizacion')));
  assert.equal(U.state().hidden, true); assert.equal(U.state().update.way, 'page');
  app.api.updateHide(); assert.equal(U.state().result, null);
});
