// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Análisis posterior: posición en vivo y partida completa.
const { Chess, DEFAULT_POSITION } = require('chess.js');
const { Engine } = require('./engine');
const { pvToSan, whitePov, uciToMove, boardEnd } = require('./game');

class Analyzer {
  constructor(emit) { this.emit = emit; this.token = 0; }

  async position(cfg, fen) {
    const token = ++this.token;
    if (this.engine && (this.engine.dead || this.engineId !== cfg.id)) { this.engine.quit(); this.engine = null; }
    if (!this.engine) {
      this.engineId = cfg.id;
      const e = this.engine = new Engine({ ...cfg, options: { ...cfg.options, MultiPV: 3 } });
      this.starting = e.start();
    }
    const e = this.engine;
    await this.starting;
    if (token !== this.token) return;
    e.stop();
    if (this.current) await this.current;
    if (token !== this.token || e.dead) return;
    const c = new Chess(fen);
    if (c.isGameOver()) { this.emit({ type: 'lines', fen, lines: [] }); return; }
    const lines = [];
    let last = 0, timer;
    const flush = () => {
      clearTimeout(timer); timer = null; last = Date.now();
      if (token === this.token) this.emit({ type: 'lines', fen, lines: lines.filter(Boolean).map(i => ({ ...whitePov(i, c.turn()), nps: i.nps, pv: pvToSan(fen, i.pv, 14) })) });
    };
    this.current = e.go(`position fen ${fen}`, 'go infinite', {
      onInfo: i => {
        if (i.pv) lines[i.multipv - 1] = i;
        if (Date.now() - last > 200) flush(); else timer ||= setTimeout(flush, 200);
      },
    }).then(() => { if (lines.length) flush(); clearTimeout(timer); });
  }

  stop() { this.token++; this.engine?.quit(); this.engine = null; this.current = null; }

  async game(cfg, g, ms, onProgress) {
    this.cancelGame?.();
    let cancelled = false;
    const e = new Engine(cfg);
    const cancel = this.cancelGame = () => { cancelled = true; e.quit(); };
    try {
      await e.start();
      await e.newGame();
      const start = g.fen || DEFAULT_POSITION;
      const c = new Chess(start);
      const evals = [], played = [];
      for (let i = 0; i <= g.moves.length; i++) {
        if (i) { c.move(uciToMove(g.moves[i - 1].u)); played.push(g.moves[i - 1].u); }
        const end = boardEnd(c);
        if (end) evals.push(end[0] === '1/2-1/2' ? { cp: 0 } : { mate: 0, won: end[0] === '1-0' ? 1 : -1 });
        else {
          const r = await e.go(`position fen ${start}` + (played.length ? ` moves ${played.join(' ')}` : ''), `go movetime ${ms}`, { timeout: ms + 15000 });
          if (cancelled) return null;
          if (r.crashed || r.timeout) throw new Error(`${cfg.name}: ${r.crashed || 'dejó de responder'}`);
          evals.push({ ...whitePov(r.info, c.turn()), best: pvToSan(c.fen(), [r.move], 1)[0] });
        }
        onProgress(i + 1, g.moves.length + 1);
      }
      return { engine: cfg.name, ms, evals };
    } catch (err) { if (cancelled) return null; throw err; }
    finally { e.quit(); if (this.cancelGame === cancel) this.cancelGame = null; }
  }
}
module.exports = { Analyzer };
