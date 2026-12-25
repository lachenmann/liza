// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Vuelve a jugar una partida guardada, para recorrerla: posición, jaque y apertura en cada jugada.
const { Chess, DEFAULT_POSITION } = require('chess.js');
const names = require('./names');

function replay(g) {
  const c = new Chess(g.fen || DEFAULT_POSITION);
  const start = { fen: c.fen(), n: c.moveNumber(), turn: c.turn(), check: c.inCheck() };
  let known = names.nameOf(start.fen);
  start.opening = known;
  const moves = (g.moves || []).map(m => {
    c.move({ from: m.u.slice(0, 2), to: m.u.slice(2, 4), promotion: m.u[4] });
    const fen = c.fen();
    known = names.nameOf(fen) || known;
    return { ...m, fen, check: c.inCheck(), opening: known };
  });
  // Si el nombre guardado es el reconocido, se muestra el de cada momento; si es propio, siempre ese.
  if (g.opening_name && g.opening_name !== known) for (const m of [start, ...moves]) m.opening = g.opening_name;
  return { start, moves };
}
module.exports = { replay };
