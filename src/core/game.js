// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// El árbitro: juega una partida completa entre dos motores.
const { Chess, DEFAULT_POSITION } = require('chess.js');
const { Engine } = require('./engine');
const { nameOf } = require('./names');

const MATE = 100000;
const uciToMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const value = m => m.mate != null ? Math.sign(m.mate || 1) * MATE : m.cp;

function pvToSan(fen, pv, max = 10) {
  const c = new Chess(fen), out = [];
  for (const u of (pv || []).slice(0, max)) {
    try { out.push(c.move(uciToMove(u)).san); } catch { break; }
  }
  return out;
}

// Puntajes del motor (desde quien juega) a puntajes desde las blancas.
function whitePov(info, turn) {
  if (!info) return {};
  const s = turn === 'w' ? 1 : -1;
  if (info.mate !== undefined) return { mate: s * info.mate, d: info.depth };
  return { cp: s * info.cp, d: info.depth };
}

function boardEnd(c) {
  if (c.isCheckmate()) return c.turn() === 'w' ? ['0-1', 'Jaque mate'] : ['1-0', 'Jaque mate'];
  if (c.isStalemate()) return ['1/2-1/2', 'Ahogado'];
  if (c.isInsufficientMaterial()) return ['1/2-1/2', 'Material insuficiente'];
  if (c.isThreefoldRepetition()) return ['1/2-1/2', 'Triple repetición'];
  if (c.isDrawByFiftyMoves()) return ['1/2-1/2', 'Regla de las 50 jugadas'];
  return null;
}

function adjudicate(moves, fullmove, adj) {
  if (!adj) return null;
  const tail = n => {
    const t = moves.slice(-n);
    return t.length === n && t.every(m => !m.book && (m.cp != null || m.mate != null)) ? t.map(value) : null;
  };
  if (adj.resign) {
    const t = tail(adj.resignMoves * 2);
    if (t && t.every(v => v >= adj.resignCp)) return ['1-0', 'Adjudicada: ventaja decisiva'];
    if (t && t.every(v => v <= -adj.resignCp)) return ['0-1', 'Adjudicada: ventaja decisiva'];
  }
  if (adj.draw && fullmove >= adj.drawFrom) {
    const t = tail(adj.drawMoves * 2);
    if (t && t.every(v => Math.abs(v) <= adj.drawCp)) return ['1/2-1/2', 'Adjudicada: tablas'];
  }
  return null;
}

/**
 * tc: {type:'clock',base,inc} | {type:'movetime',ms} | {type:'depth',n} | {type:'nodes',n}   (tiempos en ms)
 * Lanza EngineError si un motor no arranca; devuelve null si se aborta.
 */
async function playGame({ white, black, fen, opening = [], tc, adj, margin = 100, signal, onUpdate = () => {} }) {
  const start = fen || DEFAULT_POSITION;
  const c = new Chess(start);
  const moves = [];
  // Última posición con nombre. Se busca entre jugada y jugada, cuando no corre el reloj de nadie.
  let known = null;
  const look = fen => { const name = nameOf(fen); if (name) known = { name, ply: moves.length }; };
  look(c.fen());
  for (const u of opening) {
    const m = c.move(uciToMove(u));
    moves.push({ u, san: m.san, book: 1 });
    look(c.fen());
  }
  const eng = { w: new Engine(white), b: new Engine(black) };
  const clock = { w: tc.base || 0, b: tc.base || 0 };
  const abort = () => { eng.w.quit(); eng.b.quit(); };
  signal?.addEventListener('abort', abort, { once: true });
  const live = { fen: c.fen(), last: moves.at(-1)?.u, turn: c.turn(), clock, info: { w: null, b: null }, san: moves.map(m => m.san), check: c.inCheck(), start, known };
  let end = null;
  try {
    // Se espera a los dos para no dejar un proceso huérfano si uno falla.
    const starts = await Promise.allSettled([eng.w.start(), eng.b.start()]);
    if (signal?.aborted) return null;
    const bad = starts.findIndex(s => s.status === 'rejected');
    if (bad >= 0) {
      const e = starts[bad].reason;
      e.message = `${[white, black][bad].name}: ${e.message}`;
      throw e;
    }
    for (const s of ['w', 'b']) {
      try { await eng[s].newGame(); }
      catch (e) {
        if (signal?.aborted) return null;
        e.message = `${(s === 'w' ? white : black).name}: ${e.message}`;
        throw e;
      }
    }
    onUpdate({ ...live, turnAt: Date.now() }, true);
    end = boardEnd(c);
    while (!end) {
      const side = c.turn();
      const lose = why => [side === 'w' ? '0-1' : '1-0', `${side === 'w' ? 'Blancas' : 'Negras'}: ${why}`];
      const history = moves.map(m => m.u).join(' ');
      const position = (start === DEFAULT_POSITION ? 'position startpos' : `position fen ${start}`) + (history ? ` moves ${history}` : '');
      let go, timeout;
      if (tc.type === 'clock') {
        go = `go wtime ${Math.round(clock.w)} btime ${Math.round(clock.b)} winc ${tc.inc} binc ${tc.inc}`;
        timeout = clock[side] + margin;
      } else if (tc.type === 'movetime') { go = `go movetime ${tc.ms}`; timeout = tc.ms + 1000 + margin; }
      else { go = `go ${tc.type} ${tc.n}`; timeout = 30 * 60000; }

      const now = c.fen();
      live.turnAt = Date.now();
      let lastSent = 0;
      const r = await eng[side].go(position, go, {
        timeout: Math.ceil(timeout),
        onInfo: i => {
          if (i.multipv !== 1) return;
          const t = performance.now();
          if (t - lastSent < 300) return;
          lastSent = t;
          live.info[side] = { ...whitePov(i, side), nps: i.nps, pv: pvToSan(now, i.pv) };
          live.by = side; // quién evaluó por última vez
          onUpdate(live);
        },
      });
      if (signal?.aborted) return null;
      if (r.crashed) { end = lose('el motor se cerró'); break; }
      if (tc.type === 'clock') {
        clock[side] -= r.elapsed;
        if (r.timeout || clock[side] < -margin) { clock[side] = 0; end = lose('tiempo agotado'); break; }
        clock[side] = Math.max(0, clock[side]) + tc.inc;
      } else if (r.timeout) { end = lose('no respondió a tiempo'); break; }

      let m;
      try { m = c.move(uciToMove(r.move || '')); }
      catch { end = lose(`jugada ilegal (${r.move || 'vacía'})`); break; }
      const rec = { u: m.lan, san: m.san, ...whitePov(r.info, side), ms: Math.round(r.elapsed) };
      if (tc.type === 'clock') rec.clk = Math.round(clock[side]);
      moves.push(rec);
      live.info[side] = r.info ? { ...whitePov(r.info, side), nps: r.info.nps, pv: pvToSan(now, r.info.pv) } : null;
      if (r.info) live.by = side;
      const fen = c.fen();
      look(fen);
      Object.assign(live, { known, fen, last: m.lan, turn: c.turn(), turnAt: Date.now(), san: moves.map(x => x.san), check: c.inCheck() });
      onUpdate(live, true);
      end = boardEnd(c) || adjudicate(moves, c.moveNumber(), adj);
    }
  } finally {
    signal?.removeEventListener('abort', abort);
    abort();
  }
  return { result: end[0], reason: end[1], moves, fen: c.fen(), known };
}

module.exports = { playGame, pvToSan, whitePov, uciToMove, boardEnd, adjudicate, MATE };
