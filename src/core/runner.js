// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Dirige un torneo: toma partidas pendientes y juega varias a la vez.
const { EventEmitter } = require('node:events');
const { playGame } = require('./game');
const { pick } = require('./names');

class Runner extends EventEmitter {
  constructor(db) { super(); this.db = db; this.tid = null; this.live = new Map(); }
  get running() { return this.tid !== null; }

  start(tid) {
    if (this.running) throw new Error(this.tid === tid ? 'El torneo ya está en marcha.' : 'Ya hay otro torneo en marcha. Páusalo primero.');
    const t = this.db.tournament(tid);
    if (!t) throw new Error('No existe ese torneo.');
    this.tid = tid;
    this.pausing = false;
    this.ctl = new AbortController();
    this.db.setStatus(tid, 'running');
    this.emit('changed', tid);
    const n = Math.max(1, t.config.concurrency || 1);
    this.finished = Promise.all(Array.from({ length: n }, (_, i) => this._slot(t, i).finally(() => this.emit('idle', tid, i)))).then(() => this._end(tid));
    return this.finished;
  }

  // Cada puesto juega una partida tras otra; su número permite seguirlo en pantalla.
  async _slot(t, slot) {
    const byId = Object.fromEntries(t.config.engines.map(e => [e.id, e]));
    while (!this.pausing && !this.ctl.signal.aborted) {
      const g = this.db.nextGame(t.id);
      if (!g) return;
      this.db.startGame(g.id);
      this.emit('changed', t.id);
      let r = null;
      const opening = known => pick(g.opening_name, t.config.openings?.source, g.opening.length, known);
      try {
        r = await playGame({
          white: byId[g.white_id], black: byId[g.black_id], fen: g.fen, opening: g.opening,
          tc: t.config.tc, adj: t.config.adj, margin: t.config.margin, signal: this.ctl.signal,
          onUpdate: ({ known, ...s }) => {
            const state = { id: g.id, tid: t.id, slot, white: g.white_name, black: g.black_name, opening: opening(known), round: g.round, tcType: t.config.tc.type, ...s };
            this.live.set(g.id, state);
            this.emit('live', state);
          },
        });
      } catch (e) {
        // No arranca un motor: se detiene el torneo en vez de regalar puntos.
        this.pausing = true;
        this.emit('problem', `Torneo en pausa. ${e.message}`);
      }
      const last = this.live.get(g.id);
      this.live.delete(g.id);
      if (r) this.db.finishGame(g.id, { ...r, opening: opening(r.known) }); else this.db.resetGame(g.id);
      if (r && last) this.emit('live', { ...last, result: r.result, reason: r.reason, overAt: Date.now() });
      this.emit('changed', t.id);
    }
  }

  _end(tid) {
    this.db.setStatus(tid, this.db.nextGame(tid) ? 'paused' : 'done');
    this.tid = null;
    this.live.clear();
    this.emit('changed', tid);
    this.emit('end', tid);
  }

  pause() { this.pausing = true; if (this.running) this.emit('changed', this.tid); }     // termina lo que está en juego
  async stop() { if (!this.running) return; this.pausing = true; this.ctl.abort(); await this.finished; } // lo descarta
}
module.exports = { Runner };
