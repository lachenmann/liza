// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// El ayudante: un proceso aparte que cambia la app mientras está cerrada. Se copia fuera de ella antes de empezar, así que
// solo usa módulos de Node. Cierra → reemplaza → abre → espera a que la versión nueva diga que funciona; si no, deshace.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, execFileSync } = require('node:child_process'), { createHash } = require('node:crypto');
process.noAsar = true; // en Electron, app.asar debe tratarse como un archivo

const wait = ms => new Promise(r => setTimeout(r, ms));
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
async function gone(pid, ms) { for (const t = Date.now(); alive(pid); await wait(100)) if (Date.now() - t > ms) return false; return true; }
// En Windows, un archivo recién cerrado puede seguir ocupado un momento.
async function insist(f, times = 40) { for (let i = 0; ; i++) try { return f(); } catch (e) { if (i >= times || !['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(e.code)) throw e; await wait(250); } }

function open({ kind, app, exe, args, env }) {
  const clean = { ...process.env, ...env }; delete clean.ELECTRON_RUN_AS_NODE;
  // «open -W» dura lo que dure la app: así se sabe si se cerró sola.
  const [file, list] = kind === 'mac' ? ['/usr/bin/open', ['-n', '-W', ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]), app, ...(args.length ? ['--args', ...args] : [])]] : [exe, args];
  return spawn(file, list, { detached: true, stdio: 'ignore', cwd: os.homedir(), env: clean });
}
// Windows no deja abrir para escritura un .exe en uso.
function busy(exe) { try { fs.closeSync(fs.openSync(exe, 'r+')); return false; } catch (e) { return e.code !== 'ENOENT'; } }
async function free(exe, ms) { for (const t = Date.now(); busy(exe); await wait(250)) if (Date.now() - t > ms) return false; return true; }

/** Lanza el instalador. Llama a started cuando ya está corriendo: antes de eso, no pudo cambiar nada. */
async function run({ installer }, started) {
  const child = spawn(installer, ['/S'], { stdio: 'ignore', cwd: os.tmpdir(), env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } });
  child.on('spawn', started);
  const code = await new Promise((ok, no) => { const t = setTimeout(() => { child.kill(); no(new Error('el instalador no terminó')); }, 5 * 60000); child.on('error', e => { clearTimeout(t); no(e); }); child.on('exit', c => { clearTimeout(t); ok(c); }); });
  if (code !== 0) throw new Error(`el instalador terminó con código ${code}`);
}
async function install(job, tools, started) {
  if (!await free(job.exe, tools.patient)) throw new Error('Liza.exe seguía en uso');
  // Pasó tiempo desde la descarga: se comprueba otra vez lo que se va a ejecutar.
  const body = fs.readFileSync(job.installer);
  if (body.length !== job.size || createHash('sha256').update(body).digest('hex') !== job.sha256) throw new Error('el instalador cambió después de comprobarlo');
  await tools.run(job, started);
}
function register({ from }) {
  try { execFileSync('reg', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Liza', '/v', 'DisplayVersion', '/d', from, '/f'], { stdio: 'ignore', windowsHide: true }); } catch {}
}

/**
 * En Linux la carpeta es del usuario: lo que haya agregado, también dentro de las subcarpetas, se copia a la versión nueva.
 * Se copia y no se mueve: la anterior queda entera, y volver atrás es solo devolverla a su sitio. Si un archivo está en las
 * dos, vale el de la nueva. Devuelve lo que no se pudo copiar; sigue con lo demás.
 */
function carry(from, to, left = [], base = '') {
  let list; try { list = fs.readdirSync(from); } catch { left.push(base || '.'); return left; }
  for (const f of list) {
    const a = path.join(from, f), b = path.join(to, f), rel = path.join(base, f);
    try {
      const s = fs.lstatSync(a), o = fs.lstatSync(b, { throwIfNoEntry: false });
      if (s.isDirectory() && (!o || o.isDirectory())) {
        if (!o) fs.mkdirSync(b);
        carry(a, b, left, rel);
        if (!o) fs.chmodSync(b, s.mode); // al final: podría ser de solo lectura
      } else if (o) { if (s.isDirectory() || o.isDirectory()) left.push(rel); }
      else if (s.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(a), b);
      else if (s.isFile()) {
        try { fs.copyFileSync(a, b, fs.constants.COPYFILE_EXCL); } catch (e) { fs.rmSync(b, { force: true }); throw e; } // que no quede a medias
        fs.utimesSync(b, s.atime, s.mtime);
      } else left.push(rel);
    } catch { left.push(rel); }
  }
  return left;
}

async function replace(job, tools, started) {
  if (job.kind === 'windows') return install(job, tools, started);
  if (job.kind === 'linux') {
    fs.accessSync(job.fresh);
    job.left = carry(job.app, job.fresh);
    // Antes de cambiar nada queda anotado cómo salió el traslado: sin esta nota completa, tidy no borra la versión anterior.
    const note = path.join(job.marks, 'traslado'); fs.writeFileSync(`${note}.tmp`, JSON.stringify({ left: job.left })); fs.renameSync(`${note}.tmp`, note);
  }
  started();
  await insist(() => fs.renameSync(job.app, job.previous));
  await insist(() => fs.renameSync(job.fresh, job.app));
}
const same = (a, b) => { try { return fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };
/** Copia una carpeta sobre otra, archivo por archivo. Devuelve los que no se pudieron. */
function overlay(from, to, left = []) {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, f.name), b = path.join(to, f.name);
    try { if (f.isDirectory()) overlay(a, b, left); else fs.copyFileSync(a, b); } catch (e) { if (f.isDirectory() || !same(a, b)) left.push(`${f.name}: ${e.code || e.message}`); }
  }
  return left;
}
// Lo que trajo la versión nueva y la anterior no tenía. Si algo no se puede borrar, no estorba.
function prune(from, to) {
  for (const f of fs.readdirSync(to, { withFileTypes: true })) {
    const a = path.join(from, f.name), b = path.join(to, f.name);
    try { if (!fs.existsSync(a)) fs.rmSync(b, { recursive: true, force: true }); else if (f.isDirectory()) prune(a, b); } catch {}
  }
}
/**
 * Devuelve la app anterior a su sitio, desde cualquier punto en que se haya quedado el reemplazo.
 * En Windows nunca borra primero: con Liza.exe en uso, eso dejaría la app a medias. Copia encima, insiste con lo que falte
 * y solo borra lo sobrante cuando Liza.exe está libre y la anterior ya está completa.
 */
async function undo(job, tools) {
  if (!fs.existsSync(job.previous)) return;
  if (job.kind === 'windows') {
    let left;
    for (const t = Date.now(); ; await wait(250)) {
      const open = !await free(job.exe, 500);
      left = overlay(job.previous, job.app);
      if (!left.length && !open) { prune(job.previous, job.app); break; }
      if (Date.now() - t > tools.patient) break;
    }
    if (left.length) throw new Error(`archivos en uso, ${left.slice(0, 3).join(', ')}`);
    return tools.register(job);
  }
  if (fs.existsSync(job.app)) await insist(() => fs.renameSync(job.app, path.join(job.staging, 'fallida')));
  await insist(() => fs.renameSync(job.previous, job.app));
}
async function restore({ db, copy }) {
  const tmp = `${db}.restaurada`;
  fs.copyFileSync(copy, tmp);
  for (const f of [`${db}-wal`, `${db}-shm`]) await insist(() => fs.rmSync(f, { force: true })); // son de la base que se descarta
  await insist(() => fs.renameSync(tmp, db));
}

/** Abre la versión nueva y espera su señal. Devuelve null si funciona, o qué pasó. */
async function trial(job, at, { launch, patience }) {
  const child = launch(job); let left = null;
  child.on('error', () => { left ??= Date.now(); }); child.on('exit', () => { left ??= Date.now(); });
  for (const t = Date.now(); ; await wait(100)) {
    if (fs.existsSync(at('lista'))) { if (job.kind === 'mac') child.kill(); else child.unref(); return null; } // termina «open», no la app
    if (left && Date.now() - left > 2500) return 'se cerró al abrirla';
    if (Date.now() - t > patience) {
      let pid = child.pid; try { pid = Number(fs.readFileSync(at('proceso'), 'utf8')) || pid; } catch {}
      try { process.kill(pid, 'SIGKILL'); } catch {}
      await gone(pid, 10000);
      return 'no respondió';
    }
  }
}

async function swap(job, { launch = open, run: runner = run, register: registry = register, patience = 120000, quit = 60000, patient = 30000 } = {}) {
  const at = f => path.join(job.marks, f), tools = { launch, run: runner, register: registry, patience, patient };
  const tell = r => { fs.writeFileSync(at('resultado.tmp'), JSON.stringify({ version: job.version, from: job.from, ...r })); fs.renameSync(at('resultado.tmp'), at('resultado')); };
  fs.writeFileSync(at('ayudante'), String(process.pid));
  if (!await gone(job.pid, quit)) return tell({ ok: false, why: 'la app no se cerró' }); // no se tocó nada
  let why = null, touched = false, opened = false; // touched: el reemplazo empezó
  try {
    await replace(job, tools, () => { touched = true; });
    fs.writeFileSync(at('prueba'), job.version);
    opened = true;
    why = await trial(job, at, tools);
  } catch (e) { why = opened ? e.message : `no se pudo reemplazar (${e.code || e.message})`; }
  if (!why) return tell({ ok: true, ...(job.left?.length && { kept: true }) });
  fs.rmSync(at('prueba'), { force: true });
  const failed = [];
  if (touched) try { await undo(job, tools); } catch (e) { failed.push(`no se pudo devolver la app anterior a su sitio (${e.code || e.message}): está en ${job.previous}`); }
  if (opened) try { await restore(job); } catch (e) { failed.push(`no se pudo restaurar la base (${e.code || e.message}): la copia está en ${job.copy}`); }
  tell({ ok: false, why, ...(failed.length && { kept: true, failed }) });
  launch(job).on('error', () => {}).unref();
}
module.exports = { swap };
if (require.main === module) swap(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))).catch(() => {}).finally(() => setTimeout(() => process.exit(), 300));
