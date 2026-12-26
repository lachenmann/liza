// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// El ayudante: un proceso aparte que cambia la app mientras está cerrada. Se copia fuera de ella antes de empezar, así que
// solo usa módulos de Node. Cierra → reemplaza → abre → espera a que la versión nueva diga que funciona; si no, deshace.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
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
async function install({ exe, installer }) {
  await insist(() => { if (fs.existsSync(exe)) fs.closeSync(fs.openSync(exe, 'r+')); }, 120);
  const child = spawn(installer, ['/S'], { stdio: 'ignore', cwd: os.tmpdir(), env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined } });
  const code = await new Promise((ok, no) => { const t = setTimeout(() => { child.kill(); no(new Error('el instalador no terminó')); }, 5 * 60000); child.on('error', no); child.on('exit', c => { clearTimeout(t); ok(c); }); });
  if (code !== 0) throw new Error(`el instalador terminó con código ${code}`);
}

async function replace(job, tools) {
  if (job.kind === 'windows') return tools.install(job);
  await insist(() => fs.renameSync(job.app, job.previous));
  await insist(() => fs.renameSync(job.fresh, job.app));
}
// Vale desde cualquier punto en que se haya quedado el reemplazo.
async function undo(job) {
  if (!fs.existsSync(job.previous)) return;
  if (job.kind === 'windows') {
    await insist(() => fs.rmSync(job.app, { recursive: true, force: true }));
    await insist(() => fs.cpSync(job.previous, job.app, { recursive: true, force: true }));
    try { execFileSync('reg', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Liza', '/v', 'DisplayVersion', '/d', job.from, '/f'], { stdio: 'ignore', windowsHide: true }); } catch {}
    return;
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

async function swap(job, { launch = open, install: installer = install, patience = 120000, quit = 60000 } = {}) {
  const at = f => path.join(job.marks, f), tools = { launch, install: installer, patience };
  const tell = r => { fs.writeFileSync(at('resultado.tmp'), JSON.stringify({ version: job.version, from: job.from, ...r })); fs.renameSync(at('resultado.tmp'), at('resultado')); };
  fs.writeFileSync(at('ayudante'), String(process.pid));
  if (!await gone(job.pid, quit)) return tell({ ok: false, why: 'la app no se cerró' }); // no se tocó nada
  let why = null, opened = false;
  try {
    await replace(job, tools);
    fs.writeFileSync(at('prueba'), job.version);
    opened = true;
    why = await trial(job, at, tools);
  } catch (e) { why = opened ? e.message : `no se pudo reemplazar (${e.code || e.message})`; }
  if (!why) {
    tell({ ok: true });
    // En Linux la carpeta es del usuario: lo que haya agregado junto a la app pasa a la nueva.
    if (job.kind === 'linux') for (const f of fs.readdirSync(job.previous)) if (!fs.existsSync(path.join(job.app, f))) fs.renameSync(path.join(job.previous, f), path.join(job.app, f));
    return;
  }
  fs.rmSync(at('prueba'), { force: true });
  const failed = [];
  try { await undo(job); } catch (e) { failed.push(`no se pudo devolver la app anterior a su sitio (${e.code || e.message}): está en ${job.previous}`); }
  if (opened) try { await restore(job); } catch (e) { failed.push(`no se pudo restaurar la base (${e.code || e.message}): la copia está en ${job.copy}`); }
  tell({ ok: false, why, ...(failed.length && { kept: true, failed }) });
  launch(job).on('error', () => {}).unref();
}
module.exports = { swap };
if (require.main === module) swap(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))).catch(() => {}).finally(() => setTimeout(() => process.exit(), 300));
