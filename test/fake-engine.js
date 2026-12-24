// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Motor de prueba: juega al azar o falla a propósito, según el argumento.
const { Chess } = require('chess.js');
const mode = process.argv[2] || 'random';
let c = new Chess();
const out = s => process.stdout.write(s + '\n');
require('node:readline').createInterface({ input: process.stdin }).on('line', l => {
  if (l === 'uci') {
    if (mode === 'mute') return;
    out(`id name Falso ${mode}`); out('id author Prueba');
    out('option name Hash type spin default 16 min 1 max 1024');
    out('option name Estilo Raro type combo default Normal var Normal var Muy Loco');
    out('option name Ruta type string default <empty>');
    out('uciok');
  } else if (l === 'isready') out('readyok');
  else if (l.startsWith('position')) {
    const [p, m] = l.split(' moves ');
    c = p.includes('fen ') ? new Chess(p.split('fen ')[1]) : new Chess();
    for (const u of m ? m.trim().split(' ') : []) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  } else if (l.startsWith('go')) {
    const n = c.history().length;
    if (mode === 'crash' && n > 14) process.exit(3);
    if (mode === 'illegal' && n > 14) return out('bestmove a1a1');
    if (mode === 'slow' && n > 14) return;
    const ms = c.moves({ verbose: true });
    const m = ms[Math.floor(Math.random() * ms.length)];
    const s = mode === 'loser' ? -2000 : mode === 'winner' ? 2000 : mode === 'drawish' ? 0 : 30;
    out(`info depth 1 score cp ${s} nodes 1 pv ${m.lan}`);
    out(`bestmove ${m.lan}`);
  } else if (l === 'quit') process.exit(0);
});
