// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// «Ver en el teléfono», lado de la app. El servidor corre en otro hilo (phone-server.js): aquí se miden los relojes de
// los motores, así que este lado solo le pasa lo que cambió, unas 4 veces por segundo, y nada si nadie mira.
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { randomBytes } = require('node:crypto');
const { qrPath } = require('./qr');
const { lanAddresses, routeAddress } = require('./network');

const PORT = 8717, EVERY = 250, CHANGED = 1000, LONELY = 20000; // ms

// Solo lo que se ve en el teléfono: ni variantes del motor, ni rutas, ni configuración.
const score = i => i && { cp: i.cp, mate: i.mate, d: i.d };
function view(s, from) {
  const { id, tid, slot, round, white, black, opening, tcType, start, fen, last, turn, turnAt, by, check, result, reason, overAt } = s;
  return { id, tid, slot, round, white, black, opening, tcType, start, fen, last, turn, turnAt, by, check, result, reason, overAt,
    clock: { w: s.clock.w, b: s.clock.b }, info: { w: score(s.info.w), b: score(s.info.b) }, from, san: s.san.slice(from) };
}

class Phone {
  // file: la base, que el servidor abre solo para leer. personal: carpeta de piezas y sonidos propios.
  // settings recuerda la red elegida, por nombre: la dirección puede cambiar de un día a otro.
  constructor({ runner, file, personal, settings, addresses = route => lanAddresses(undefined, route), route = routeAddress, port = PORT, lonely = LONELY, onChange = () => {}, onProblem = () => {} }) {
    Object.assign(this, { runner, file, personal, settings, addresses, findRoute: route, port, lonely, onChange, onProblem });
    this.route = null; this.since = null; this._probe();
    this.key = null; this.worker = null; this.address = null; this.chain = Promise.resolve();
    this._quiet();
    runner.on('live', s => this._live(s));
    runner.on('idle', (tid, slot) => this._idle(slot));
    runner.on('changed', () => this.changed());
  }
  _quiet() {
    clearTimeout(this.timer); clearTimeout(this.changedTimer);
    this.timer = this.changedTimer = null; this.watching = 0; this.last = 0;
    this.dirty = new Map(); // puesto → { states, idle }
    this.posted = new Map(); // puesto → { id, n }: jugadas que el servidor ya tiene
  }

  state() {
    this._probe();
    const addresses = this.addresses(this.route), on = !!this.worker, url = on ? `http://${this.address}:${this.port}/${this.key}/` : null;
    const gone = on && !addresses.some(a => a.address === this.address);
    // lonely: lleva un rato encendido y no ha llegado nadie. chosen: la que se usaría al encender.
    return { on, addresses, address: this.address, chosen: this._pick(addresses), url, qr: url && this._qr(url), watching: this.watching, gone,
      lonely: on && !gone && this.since !== null && performance.now() - this.since >= this.lonely, windows: process.platform === 'win32' };
  }
  // La que ya se usaba, la que se eligió la última vez o la más probable.
  _pick(list) { return (list.find(a => a.address === this.address) || list.find(a => a.name === this.settings?.get('network')) || list[0])?.address; }
  // La salida a la red puede cambiar con la app abierta. Preguntarla no espera a nadie: si cambió, se avisa.
  async _probe() {
    const route = await (this.probing ??= this.findRoute().finally(() => { this.probing = null; }));
    if (route !== this.route) { this.route = route; this.onChange(); }
  }
  // La ventana pregunta seguido: el código se calcula una vez por dirección.
  _qr(url) { if (this.drawn?.url !== url) this.drawn = { url, ...qrPath(url) }; return this.drawn; }
  // Encender, apagar y cambiar de red se hacen de a uno, en orden.
  _queue(f) { const r = this.chain.then(f); this.chain = r.catch(() => {}); return r; }
  set({ on, address }) {
    return this._queue(async () => {
      await this._probe();
      const list = this.addresses(this.route), wanted = list.find(a => a.address === address);
      if (address !== undefined && !wanted) throw new Error('Esa dirección ya no está disponible en este equipo.');
      if (wanted) this.settings?.set({ network: wanted.name });
      const next = address ?? this._pick(list);
      if (on && !next) throw new Error('Este equipo no está conectado a una red local.');
      if (this.worker && (!on || next !== this.address)) await this._stop();
      if (next) this.address = next;
      if (on && !this.worker) await this._start();
      this.onChange();
      return this.state();
    });
  }
  /** Clave nueva: la dirección anterior deja de servir y se desconecta a quien esté mirando. */
  renew() {
    return this._queue(() => {
      this.key = randomBytes(24).toString('base64url');
      this.worker?.postMessage({ t: 'key', key: this.key });
      this.onChange();
      return this.state();
    });
  }
  stop() { return this._queue(() => this._stop()); }

  async _start() {
    this.key ||= randomBytes(24).toString('base64url');
    const open = port => new Promise((resolve, reject) => {
      const w = new Worker(path.join(__dirname, 'phone-server.js'), {
        workerData: { address: this.address, port, key: this.key, file: this.file, ui: path.join(__dirname, '..', 'ui'), personal: this.personal },
        env: {}, execArgv: [],
      });
      // Los mismos avisos sirven para el arranque y para la marcha: hasta «open», un fallo rechaza la promesa.
      let ready = false;
      w.on('message', m => {
        if (m.t === 'open') { ready = true; this.worker = w; this.port = m.port; this.since = performance.now(); resolve(); }
        else if (m.t === 'error') reject(Object.assign(new Error(`No se pudo abrir ${this.address} (${m.code}).`), { code: m.code }));
        else if (m.t === 'watching' && w === this.worker) this._watching(m.n);
      });
      w.on('error', e => { if (ready) this.onProblem(`Se apagó «Ver en el teléfono»: ${e.message}`); else reject(e); });
      w.on('exit', () => {
        if (!ready) return reject(new Error('El servidor se cerró.'));
        if (w === this.worker) { this.worker = null; this._quiet(); this.onChange(); }
      });
    });
    try { await open(this.port); }
    catch (e) { if (!['EADDRINUSE', 'EACCES'].includes(e.code)) throw e; await open(0); } // puerto ocupado: otro cualquiera
  }
  async _stop() {
    const w = this.worker;
    if (!w) return;
    this.worker = null; this._quiet();
    const gone = new Promise(r => w.once('exit', r));
    w.postMessage({ t: 'close' });
    const t = setTimeout(() => w.terminate(), 1500);
    await gone;
    clearTimeout(t);
  }

  _watching(n) {
    const first = !this.watching && n;
    if (!n) this._quiet();
    this.watching = n;
    if (n) this.since = null; // ya se conectó alguien
    if (first) {
      for (const s of this.runner.live.values()) this.dirty.set(s.slot, { states: [s], idle: false });
      this._flush(true);
    }
    this.onChange();
  }
  _live(s) {
    if (!this.watching) return;
    const d = this.dirty.get(s.slot) || { states: [] };
    if (d.states.at(-1)?.id === s.id) d.states.pop();
    // El final de una partida no se pierde aunque la siguiente empiece enseguida.
    d.states = [...d.states.slice(-1), s]; d.idle = false;
    this.dirty.set(s.slot, d);
    this._later();
  }
  _idle(slot) {
    if (!this.watching) return;
    this.dirty.set(slot, { states: this.dirty.get(slot)?.states || [], idle: true });
    this._later();
  }
  _later() { this.timer ??= setTimeout(() => this._flush(), Math.max(0, this.last + EVERY - performance.now())); }
  _flush(first = false) {
    clearTimeout(this.timer); this.timer = null; this.last = performance.now();
    const slots = [...this.dirty].map(([slot, { states, idle }]) => ({ slot, idle, states: states.map(s => {
      const p = this.posted.get(slot), from = p?.id === s.id ? p.n : 0;
      this.posted.set(slot, { id: s.id, n: s.san.length });
      return view(s, from);
    }) }));
    this.dirty.clear();
    this.worker?.postMessage({ t: 'live', first, slots });
  }
  /** Cambió la base: la tabla y la lista del teléfono se vuelven a pedir. */
  changed() {
    if (this.watching) this.changedTimer ??= setTimeout(() => { this.changedTimer = null; this.worker?.postMessage({ t: 'changed' }); }, CHANGED);
  }
}
module.exports = { Phone };
