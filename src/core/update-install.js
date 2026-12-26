// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Prepara el reemplazo de la app con la app todavía abierta, sin tocar la instalada: si algo falla aquí, no cambió nada.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, execFile } = require('node:child_process'), { once } = require('node:events'), { promisify } = require('node:util');
// Electron trata app.asar como una carpeta; para copiarla y borrarla hace falta el fs sin ese agregado.
const disk = (() => { try { return require('original-fs'); } catch { return fs; } })();
const run = promisify(execFile);

/** Dónde está instalada esta copia, si puede reemplazarse sola y sin pedir administrador; si no, null. */
function findPlace({ platform, exe, packaged, env = process.env }) {
  if (!packaged) return null;
  const can = (...dirs) => { try { for (const d of dirs) fs.accessSync(d, fs.constants.W_OK); return true; } catch { return false; } };
  if (platform === 'darwin') {
    const app = path.resolve(exe, '..', '..', '..'), parent = path.dirname(app);
    // Abierta directamente desde una descarga, macOS la muestra en una carpeta temporal de solo lectura.
    return app.endsWith('.app') && !app.includes('/AppTranslocation/') && can(parent, app) ? { kind: 'mac', app, parent, exe } : null;
  }
  const app = path.dirname(exe), parent = path.dirname(app);
  if (platform === 'win32') {
    const own = env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'Liza');
    return own && app.toLowerCase() === own.toLowerCase() && fs.existsSync(path.join(app, 'Desinstalar.exe')) ? { kind: 'windows', app, parent, exe } : null;
  }
  // Si alguien le dio permisos de administrador a chrome-sandbox, la copia nueva no los tendría.
  const root = (() => { try { return fs.statSync(path.join(app, 'chrome-sandbox')).uid === 0; } catch { return false; } })();
  return can(parent, app) && !root ? { kind: 'linux', app, parent, exe } : null;
}

const STAGING = /^\.liza-\w{6}$/;
/** Todo se prepara en una carpeta junto a la app: en el mismo disco, cambiar una por otra es solo renombrar. */
async function prepare({ file, size, sha256, place, data, marks, version, from, args }) {
  const { kind, app, parent, exe } = place;
  const staging = fs.mkdtempSync(path.join(parent, '.liza-')), previous = path.join(staging, 'anterior');
  const discard = () => { try { disk.rmSync(staging, { recursive: true, force: true }); } catch {} };
  const helper = path.join(staging, 'cambio.cjs'), job = path.join(marks, 'trabajo.json');
  try {
    fs.writeFileSync(job, JSON.stringify({ app, staging })); // si la app se cierra a mitad de camino, tidy sabe qué borrar
    let fresh = null;
    if (kind === 'windows') await disk.promises.cp(app, previous, { recursive: true }); // de aquí sale el ayudante: la instalada quedará libre
    else {
      const out = path.join(staging, 'nueva'); fs.mkdirSync(out);
      await run('tar', ['-xzf', file, '-C', out]);
      const [top] = fs.readdirSync(out);
      fresh = path.join(out, top);
      if (kind === 'mac') {
        fresh = path.join(fresh, fs.readdirSync(fresh).find(f => f.endsWith('.app')));
        await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh]);
      } else fs.accessSync(path.join(fresh, path.basename(exe)), fs.constants.X_OK);
    }
    fs.writeFileSync(helper, fs.readFileSync(path.join(__dirname, 'update-swap.js')));
    return {
      discard,
      // Arranca el ayudante, que espera a que esta app se cierre.
      async launch(copy) {
        fs.writeFileSync(job, JSON.stringify({ kind, pid: process.pid, app, exe, args, fresh, previous, staging, marks, installer: kind === 'windows' ? file : null, size, sha256,
          db: path.join(data, 'liza.db'), copy, version, from, env: process.env.LIZA_DATA ? { LIZA_DATA: process.env.LIZA_DATA } : {} }));
        const runner = kind === 'windows' ? path.join(previous, path.basename(exe)) : exe;
        const child = spawn(runner, [helper, job], { detached: true, stdio: 'ignore', windowsHide: true, cwd: os.tmpdir(), env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
        await once(child, 'spawn');
        child.unref();
      },
    };
  } catch (e) {
    discard();
    throw e.code === 'ENOSPC' || /No space left/i.test(e.stderr || '') ? Object.assign(new Error(), { code: 'ENOSPC' }) : new Error(`No se pudo preparar la actualización. No se cambió nada. ${e.message}`);
  }
}

/** La versión anterior, si todavía hace falta: { path, left }. left es lo que no se pudo pasar a la nueva, o null si no se sabe. */
function held(marks) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(marks, f), 'utf8')); } catch { return null; } };
  const job = read('trabajo.json'), previous = job?.staging && path.join(job.staging, 'anterior');
  if (!previous || !fs.existsSync(previous)) return null;
  if (!fs.existsSync(job.app)) return { path: previous, left: null }; // el ayudante murió a mitad del cambio: es la única copia
  if (job.kind !== 'linux') return null;
  const left = read('traslado')?.left;
  return Array.isArray(left) ? (left.length ? { path: previous, left } : null) : { path: previous, left: null };
}
/** Borra lo que dejó una actualización, si su ayudante ya terminó. Devuelve si quedó limpio. */
function tidy(marks) {
  const read = f => { try { return fs.readFileSync(path.join(marks, f), 'utf8'); } catch { return null; } };
  const pid = Number(read('ayudante'));
  if (pid) try { process.kill(pid, 0); return false; } catch (e) { if (e.code === 'EPERM') return false; }
  try {
    const job = JSON.parse(read('trabajo.json')), result = JSON.parse(read('resultado')); // sin resultado: null
    // Si no se pudo devolver la app anterior a su sitio, o tiene archivos del usuario que no pasaron a la nueva, no se borra.
    if (job && !result?.kept && !held(marks) && STAGING.test(path.basename(job.staging)) && path.dirname(job.staging) === path.dirname(job.app)) disk.rmSync(job.staging, { recursive: true, force: true, maxRetries: 3 });
  } catch {}
  try { fs.rmSync(marks, { recursive: true, force: true, maxRetries: 3 }); return true; } catch { return false; }
}
module.exports = { findPlace, prepare, held, tidy };
