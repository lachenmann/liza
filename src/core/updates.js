// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Actualizaciones: cuándo se consulta, qué se acepta y en qué orden se hace. Lo que toca la app instalada está en
// update-install.js y update-swap.js. Con un torneo en marcha no se consulta, no se descarga y no se instala.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), https = require('node:https');
const { createHash } = require('node:crypto'), { pipeline } = require('node:stream/promises'), { Transform } = require('node:stream');
const { newer, openManifest } = require('./manifest');
const { findPlace, prepare, held, tidy } = require('./update-install');

const DAY = 24 * 3600e3, IDLE = 20000, KEEP = 3, MANIFEST_MAX = 256 * 1024;

async function get(url, { allowed, signal, idle = IDLE }) {
  for (let hops = 0; hops < 6; hops++) {
    if (!allowed(url)) throw new Error('La descarga apuntaba fuera de los Releases oficiales y se rechazó.');
    const res = await new Promise((ok, no) => {
      const req = (url.startsWith('https:') ? https : http).get(url, { signal, timeout: idle, headers: { 'user-agent': 'Liza-Chess', accept: '*/*' } }, ok);
      req.on('timeout', () => req.destroy(Object.assign(new Error('sin respuesta'), { code: 'ETIMEDOUT' })));
      req.on('error', no);
    });
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); url = new URL(res.headers.location, url).href; continue; }
    if (res.statusCode !== 200) { res.resume(); throw Object.assign(new Error(`GitHub respondió ${res.statusCode}.`), { status: res.statusCode }); }
    return res;
  }
  throw new Error('Demasiadas redirecciones.');
}
async function getText(url, options) {
  const parts = []; let n = 0;
  for await (const d of await get(url, options)) { if ((n += d.length) > MANIFEST_MAX) throw new Error('La información de la actualización es demasiado grande.'); parts.push(d); }
  return Buffer.concat(parts).toString('utf8');
}
const NET = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH', 'ENETDOWN', 'EPIPE', 'ERR_STREAM_PREMATURE_CLOSE']);
const explain = (e, cut) => (e.code === 'ENOSPC' ? 'No hay espacio suficiente en el disco. No se cambió nada.'
  : NET.has(e.code) || /aborted/.test(e.message) ? (cut ? 'La descarga se cortó. Vuelve a intentarlo.' : 'No se pudo consultar. Revisa la conexión a internet.') : e.message);

/** El archivo en disco es exactamente el del manifiesto. */
async function check(file, { size, sha256 }) {
  const hash = createHash('sha256'); let n = 0;
  for await (const d of fs.createReadStream(file)) { n += d.length; hash.update(d); }
  if (n !== size || hash.digest('hex') !== sha256) throw new Error('El archivo descargado no coincide con el publicado. Se descartó.');
}

const marks = data => path.join(data, 'actualizacion');
/** Al arrancar, antes que nada: si esta es la versión que se está probando, dice qué proceso es, por si se cuelga. */
function starting(data) { if (fs.existsSync(path.join(marks(data), 'prueba'))) try { fs.writeFileSync(path.join(marks(data), 'proceso'), String(process.pid)); } catch {} }

class Updates {
  // where: { platform, arch, exe, packaged, env, args }: qué copia de la app es esta. quit: cierra la app limpiamente.
  constructor({ version, source, data, settings, runner, backup, where = {}, quit = () => {}, onChange = () => {}, now = Date.now, free = dir => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; }, install = prepare }) {
    Object.assign(this, { version, source, data, settings, runner, backup, where, quit, onChange, now, free, install });
    this.target = `${where.platform || process.platform}-${where.arch || process.arch}`;
    this.phase = 'idle'; this.found = null; this.error = null; this.result = null; this.message = null;
    this.progress = 0; this.pending = false; this.hidden = false; this.closed = false;
    // Lo último que se supo, para avisar sin volver a consultar. Se comprueba otra vez: es un archivo como cualquiera.
    try { this._accept(settings.get('update')); } catch {}
    if (this.found && settings.get('failed') === this.found.version) this.hidden = true;
    let was = runner.running;
    runner.on('changed', () => { if (runner.running !== was) { was = runner.running; this._tournament(); } });
    runner.on('end', id => this._ended(id));
  }
  get place() { return findPlace(this.where); }
  get auto() { return this.settings.get('auto') !== false; }
  // «page»: esta copia no se puede reemplazar sola (el .zip de Windows, una carpeta sin permiso), o ya falló al intentarlo.
  get way() { return this.place && this.found?.files[this.target] && this.settings.get('failed') !== this.found.version ? 'install' : 'page'; }
  state() {
    const f = this.found;
    return { version: this.version, auto: this.auto, last: this.settings.get('checked') || null, phase: this.phase, running: this.runner.running,
      update: f && { version: f.version, notes: f.notes, size: f.files[this.target]?.size, way: this.way }, progress: this.progress,
      pending: this.pending, hidden: this.hidden, error: this.error, message: this.message, result: this.result };
  }
  _set(changes) { Object.assign(this, changes); this.onChange(); }
  _accept(text) {
    const m = text ? openManifest(text, this.source.KEY) : null;
    this.found = m && newer(m.version, this.version) ? m : null;
  }
  setAuto(on) { this.settings.set({ auto: !!on }); this.onChange(); }
  hide() { if (this.result?.kept?.path) this.settings.set({ kept: null }); this._set({ hidden: true, error: null, result: null }); }

  /** Consulta el último Release. Sola, como máximo una vez al día y sin molestar si falla. */
  async check({ manual = false } = {}) {
    if (this.phase !== 'idle' || this.closed) return;
    if (this.runner.running) { if (manual) this._set({ message: 'Hay un torneo en marcha. Busca actualizaciones cuando termine.' }); return; }
    const last = this.settings.get('checked') || 0, now = this.now();
    if (!manual && (!this.auto || !this.source.KEY || (last <= now && now - last < DAY))) return;
    this.ctl = new AbortController();
    this._set({ phase: 'checking', error: null, message: null });
    let message = null;
    try {
      const text = await getText(`${this.source.RELEASES}/latest/download/${this.source.MANIFEST}`, { allowed: this.source.allowed, signal: this.ctl.signal });
      this.settings.set({ checked: this.now() });
      this._accept(text);
      this.settings.set({ update: this.found ? text : null });
      if (this.found) this.hidden = !manual && this.settings.get('failed') === this.found.version;
      else message = 'Tienes la última versión.';
    } catch (e) {
      if (e.status) this.settings.set({ checked: this.now() });
      message = this.ctl.signal.aborted ? null : e.status === 404 ? 'El último Release no trae información para actualizar.' : explain(e);
    }
    this._set({ phase: 'idle', message: manual ? message : null });
  }

  /** «Actualizar»: descarga, comprueba, respalda la base, cierra, reemplaza y vuelve a abrir. Con un torneo en marcha, espera a que termine. */
  async start() {
    if (!this.found || this.phase !== 'idle' || this.closed || this.way === 'page') return;
    if (this.runner.running) return this._set({ pending: true, error: null });
    const m = this.found, f = m.files[this.target], place = this.place, dir = marks(this.data), file = path.join(dir, f.name);
    const { signal } = this.ctl = new AbortController();
    this._set({ phase: 'downloading', progress: 0, pending: false, error: null, result: null, hidden: false });
    let ready = null;
    try {
      tidy(dir); fs.mkdirSync(dir, { recursive: true });
      // La app ocupa unas 3 veces lo que su paquete, y por un momento hay dos o tres copias.
      const need = f.size * (place.kind === 'windows' ? 8 : 5);
      if ([dir, place.parent].some(d => this.free(d) < need)) throw Object.assign(new Error(), { code: 'ENOSPC' });
      await this._download(`${this.source.RELEASES}/download/v${m.version}/${f.name}`, file, f, signal);
      signal.throwIfAborted();
      await check(file, f);
      signal.throwIfAborted();
      // Desde aquí no puede empezar un torneo (ver startTournament en api.js).
      this._set({ phase: 'installing' });
      ready = await this.install({ file, size: f.size, sha256: f.sha256, place, data: this.data, marks: dir, version: m.version, from: this.version, args: this.where.args || [] });
      const copy = await this._backup();
      if (this.closed) throw new Error('Liza Chess se cerró antes de actualizar.');
      await ready.launch(copy);
    } catch (e) {
      ready?.discard(); tidy(dir);
      return this._set({ phase: 'idle', progress: 0, error: signal.aborted ? null : explain(e, true) });
    }
    this.quit();
  }
  async _download(url, file, { size }, signal) {
    const res = await get(url, { allowed: this.source.allowed, signal });
    let n = 0, told = 0;
    await pipeline(res, new Transform({ transform: (d, _, next) => {
      n += d.length;
      if (n > size) return next(new Error('El archivo descargado no coincide con el publicado. Se descartó.'));
      if (Date.now() - told > 250) { told = Date.now(); this._set({ progress: n / size }); }
      next(null, d);
    } }), fs.createWriteStream(file), { signal });
  }
  /** Copia consistente de la base. Quedan las tres últimas. */
  async _backup() {
    const dir = path.join(this.data, 'respaldos'), stamp = new Date(this.now()).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `liza-${stamp}-v${this.version}.db`);
    try { await this.backup(file); } catch (e) { fs.rmSync(file, { force: true }); throw e; }
    for (const old of fs.readdirSync(dir).filter(f => /^liza-\d{8}-\d{6}-v[\d.]+\.db$/.test(f)).sort().slice(0, -KEEP)) fs.rmSync(path.join(dir, old), { force: true });
    return file;
  }
  cancel() { if (this.phase === 'downloading') this.ctl.abort(); this._set({ pending: false }); }

  // Empezó o terminó un torneo.
  _tournament() {
    if (this.runner.running && this.phase === 'checking') this.ctl.abort();
    if (this.runner.running && this.phase === 'downloading') { this.ctl.abort(); this.pending = true; }
    this.onChange();
  }
  // Solo si terminó de verdad: quien pausa un torneo no espera que la app se cierre.
  _ended(id) {
    if (!this.pending || this.closed) return;
    this.pending = false;
    if (this.runner.db.tournament(id)?.status === 'done') this.start(); else this.onChange();
  }

  /** La interfaz ya se dibujó: esta versión funciona. Cuenta cómo salió la actualización y borra lo que sobró. */
  ready() {
    const dir = marks(this.data), read = f => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } };
    // Archivos del usuario que se quedaron en la versión anterior: se avisa hasta que pulse «Cerrar», aunque reinicie antes.
    const now = held(dir); if (now) this.settings.set({ kept: { ...now, version: this.version } });
    const kept = this.settings.get('kept');
    if (kept?.path && fs.existsSync(kept.path)) this.result = { ok: true, version: kept.version, kept };
    if (read('prueba') === this.version) {
      fs.writeFileSync(path.join(dir, 'lista'), this.version);
      this.result = { ok: true, version: this.version, ...(now && { kept: now }) };
      this.settings.set({ failed: null, update: null });
    } else {
      let r = null; try { r = JSON.parse(read('resultado')); } catch {}
      if (r && !r.ok) { this.result = r; this.settings.set({ failed: r.version }); this.hidden = false; }
    }
    this.onChange();
    // Consultar no estorba a la limpieza; una descarga nueva sí usa esa carpeta, y ya la limpió ella.
    const later = (n = 0) => { if (!this.closed && ['idle', 'checking'].includes(this.phase) && !tidy(dir) && n < 120) this.tidying = setTimeout(later, 1000, n + 1).unref(); };
    later();
    return this.check();
  }
  close() { this.closed = true; clearTimeout(this.tidying); if (this.phase !== 'installing') this.ctl?.abort(); }
}
module.exports = { Updates, starting, get, check };
