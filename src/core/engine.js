// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Un motor UCI: arranque, opciones, búsqueda y cierre.
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');

class EngineError extends Error {}

// Ningún motor debe quedar vivo si la app termina.
const children = new Set();
process.on('exit', () => { for (const c of children) try { c.kill('SIGKILL'); } catch {} });

function splitArgs(s) {
  return (String(s || '').match(/"[^"]*"|'[^']*'|\S+/g) || []).map(a => a.replace(/^(["'])(.*)\1$/, '$2'));
}

function parseOption(line) {
  const m = line.match(/^option name (.+?) type (check|spin|combo|button|string)\b(.*)$/);
  if (!m) return null;
  const o = { name: m[1], type: m[2] };
  const rest = m[3];
  if (o.type === 'combo') o.vars = [...rest.matchAll(/ var (.+?)(?= var |$)/g)].map(x => x[1].trim());
  const d = rest.match(/ default ?(.*?)(?= min | max | var |$)/);
  o.def = d ? d[1].trim() : '';
  if (o.def === '<empty>') o.def = '';
  if (o.type === 'spin') {
    o.min = Number((rest.match(/ min (-?\d+)/) || [])[1]);
    o.max = Number((rest.match(/ max (-?\d+)/) || [])[1]);
  }
  return o;
}

function parseInfo(line) {
  const t = line.split(/\s+/);
  const r = { multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': r.depth = +t[++i]; break;
      case 'nodes': r.nodes = +t[++i]; break;
      case 'nps': r.nps = +t[++i]; break;
      case 'multipv': r.multipv = +t[++i]; break;
      case 'score':
        if (t[i + 1] === 'cp') r.cp = +t[i + 2];
        else if (t[i + 1] === 'mate') r.mate = +t[i + 2];
        i += 2; break;
      case 'lowerbound': case 'upperbound': r.bound = true; break;
      case 'string': return null;
      case 'pv': r.pv = t.slice(i + 1).filter(Boolean); i = t.length; break;
    }
  }
  return r;
}

class Engine extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = cfg;
    this.options = [];
    this.id = {};
    this.dead = false;
    this.waiters = new Set();
    this.search = null;
  }

  async start() {
    const { path: file, args } = this.cfg;
    const absolute = path.isAbsolute(file);
    if (absolute && !fs.existsSync(file)) throw new EngineError(`No se encuentra el archivo del motor: ${file}`);
    if (absolute && process.platform !== 'win32') {
      try { fs.accessSync(file, fs.constants.X_OK); }
      catch { try { fs.chmodSync(file, 0o755); } catch { throw new EngineError(`El archivo no tiene permiso de ejecución: ${file}`); } }
    }
    try {
      this.proc = spawn(file, splitArgs(args), {
        cwd: absolute ? path.dirname(file) : undefined, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
      });
    } catch (e) { throw new EngineError(`No se pudo ejecutar el motor: ${e.message}`); }
    this.proc.on('error', e => this._die(`No se pudo ejecutar el motor: ${e.message}`));
    this.proc.on('exit', (c, s) => this._die(`El motor se cerró (${s || 'código ' + c})`));
    const proc = this.proc;
    children.add(proc);
    proc.on('exit', () => children.delete(proc));
    this.proc.stdin.on('error', () => {});
    let buf = '';
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', d => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) this._line(line);
      }
    });
    try {
      const ok = this.wait('uciok', 15000);
      this.send('uci');
      await ok;
      for (const [k, v] of Object.entries(this.cfg.options || {})) this.setOption(k, v);
      await this.ready(60000);
    } catch (e) { this.quit(); throw e instanceof EngineError ? e : new EngineError(e.message); }
    return this;
  }

  setOption(name, value) {
    if (this.options.some(o => o.name.toLowerCase() === name.toLowerCase()))
      this.send(`setoption name ${name} value ${value === '' ? '<empty>' : value}`);
  }

  send(s) { if (!this.dead) this.proc.stdin.write(s + '\n'); }

  wait(token, ms) {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(new EngineError(this.deathReason));
      const w = { token, resolve, reject };
      w.timer = setTimeout(() => { this.waiters.delete(w); reject(new EngineError(`El motor no respondió «${token}». ¿Es un motor UCI?`)); }, ms);
      this.waiters.add(w);
    });
  }

  ready(ms = 30000) { const p = this.wait('readyok', ms); this.send('isready'); return p; }
  async newGame() { this.send('ucinewgame'); await this.ready(); }

  // Resuelve con { move, info, elapsed } o { timeout } o { crashed }.
  go(position, go, { timeout, onInfo } = {}) {
    return new Promise(resolve => {
      if (this.dead) return resolve({ crashed: this.deathReason, elapsed: 0 });
      const s = this.search = { onInfo, info: null, done: r => {
        clearTimeout(s.timer);
        this.search = null;
        resolve({ ...r, info: s.info, elapsed: performance.now() - s.t0 });
      } };
      this.send(position);
      s.t0 = performance.now();
      this.send(go);
      if (timeout) s.timer = setTimeout(() => s.done({ timeout: true }), timeout);
    });
  }

  stop() { if (this.search) this.send('stop'); }

  _line(line) {
    if (line.startsWith('info ')) {
      const s = this.search;
      const i = s && parseInfo(line);
      if (i && (i.cp !== undefined || i.mate !== undefined)) {
        if (i.multipv === 1 && (!i.bound || !s.info)) s.info = i;
        if (s.onInfo && !i.bound) s.onInfo(i);
      }
    } else if (line.startsWith('bestmove')) {
      if (this.search) this.search.done({ move: line.split(/\s+/)[1] });
    } else if (line.startsWith('option ')) {
      const o = parseOption(line);
      if (o) this.options.push(o);
    } else if (line.startsWith('id ')) {
      const m = line.match(/^id (name|author) (.+)$/);
      if (m) this.id[m[1]] = m[2];
    } else {
      for (const w of [...this.waiters]) if (w.token === line) {
        clearTimeout(w.timer); this.waiters.delete(w); w.resolve();
      }
    }
  }

  _die(reason) {
    if (this.dead) return;
    this.dead = true;
    this.deathReason = reason;
    for (const w of this.waiters) { clearTimeout(w.timer); w.reject(new EngineError(reason)); }
    this.waiters.clear();
    if (this.search) this.search.done({ crashed: reason });
  }

  quit() {
    if (!this.proc || this.proc.exitCode !== null) return;
    const p = this.proc;
    this.send('stop'); this.send('quit');
    this._die('Cerrado');
    const t = setTimeout(() => p.kill('SIGKILL'), 800);
    p.once('exit', () => clearTimeout(t));
  }
}

async function probe(cfg) {
  const e = new Engine({ ...cfg, options: {} });
  await e.start();
  const r = { name: e.id.name || path.basename(cfg.path), author: e.id.author || '', options: e.options };
  e.quit();
  return r;
}

module.exports = { Engine, EngineError, probe, parseOption, parseInfo, splitArgs };
