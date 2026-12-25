// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Genera src/core/variantes.tsv. Solo hace falta para cambiar de commit o completar un tema; la app no usa internet.
// Uso: node build/variantes.js
const fs = require('node:fs'), path = require('node:path');
const { Chess } = require('chess.js');
const { keyOf } = require('../src/core/themes');

const COMMIT = '48a8c0e733facfdc9a3723fe882e51ec28014074';
// Temas que en la fuente quedan cortos, completados a mano con variantes conocidas.
const EXTRA = `
B22 e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7
B22 e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 Bc4 Nb6 Bb3 d5 exd6 Qxd6 O-O Be6
B22 e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 cxd4 d6 Nf3 Nc6 Bc4 e6 O-O Be7
B22 e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 e6 cxd4 b6 Nc3 Nxc3 bxc3 Qc7
B22 e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Qxd4 e6 Nf3 Nc6 Qe4 f5
B22 e4 c5 c3 Nf6 e5 Nd5 g3 d6 exd6 Qxd6 Bg2 Nc6
B22 e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Bd3 Nc6 O-O Be7
B22 e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Na3 Nc6 Nb5 Qd8
B22 e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 Bg4 Be2 e6 O-O Nc6
B22 e4 c5 c3 d5 exd5 Qxd5 d4 Nc6 Nf3 Bg4 Be2 cxd4 cxd4 e6 Nc3 Qa5
B22 e4 c5 c3 e6 d4 d5 exd5 exd5 Nf3 Nc6 Bb5 Bd6 dxc5 Bxc5
B22 e4 c5 c3 e6 d4 d5 e5 Nc6 Nf3 Bd7 Be2 Nge7
B22 e4 c5 c3 d6 d4 Nf6 Bd3 cxd4 cxd4 g6 Nc3 Bg7
B22 e4 c5 c3 g6 d4 cxd4 cxd4 d5 e5 Nc6 Nc3 Bg7
B22 e4 c5 c3 e5 Nf3 Nc6 Bc4 Be7 O-O d6
B22 e4 c5 c3 b6 d4 Bb7 Bd3 e6 Nf3 Nf6
B36 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Nf6 Nc3 Nxd4 Qxd4 d6 Bg5 Bg7 Qd2 O-O
B36 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Nf6 Nc3 Nxd4 Qxd4 d6 Be2 Bg7 O-O O-O Qe3
B36 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Nf6 Nc3 Nxd4 Qxd4 d6 Be2 Bg7 Be3 O-O Qd2 Be6
B36 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Nf6 Nc3 Nxd4 Qxd4 d6 f3 Bg7 Be3 O-O Qd2 Be6
B37 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Nc2 Nf6 Nc3 d6 Be2 O-O O-O Nd7
B37 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Nc2 Nf6 Nc3 d6 Be2 O-O O-O Be6
B38 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 d6 O-O Bd7
B38 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 d6 O-O Nxd4 Bxd4 Bd7
B38 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 O-O Be2 b6 O-O Bb7
B38 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nh6 Nc3 d6 Be2 O-O O-O f5
B39 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 Ng4 Qxg4 Nxd4 Qd1 Ne6
B39 e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6 Nc3 Ng4 Qxg4 Nxd4 Qd1 e5
`.trim().split('\n').map(l => { const [eco, ...sans] = l.split(' '); return { eco, sans }; });

(async () => {
  const all = [];
  for (const f of 'abcde') {
    const r = await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/${COMMIT}/${f}.tsv`);
    if (!r.ok) throw new Error(`${f}.tsv: ${r.status}`);
    for (const l of (await r.text()).trim().split('\n').slice(1)) {
      const [eco, , pgn] = l.trim().split('\t');
      all.push({ eco, sans: pgn.replace(/\d+\.+\s*/g, '').split(/\s+/) });
    }
  }
  const total = all.length;
  all.push(...EXTRA);
  for (const l of all) {
    const c = new Chess();
    l.keys = [];
    l.moves = l.sans.map(s => { const m = c.move(s).lan; l.keys.push(keyOf(c)); return m; });
    l.id = l.moves.join(' ');
    if (c.isGameOver()) l.over = true;
  }
  // Si una línea es el comienzo de otra, sobra: donde pasa una, pasa la otra.
  const sorted = all.filter(l => !l.over).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const kept = sorted.filter((l, i) => !(sorted[i + 1] && `${sorted[i + 1].id} `.startsWith(`${l.id} `)));
  kept.sort((a, b) => (a.eco < b.eco ? -1 : a.eco > b.eco ? 1 : a.id < b.id ? -1 : 1));
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'core', 'variantes.tsv'), [
    `# Generado por build/variantes.js: no editar. Código ECO, jugadas y huella de la posición tras cada jugada.`,
    `# Fuente: https://github.com/lichess-org/chess-openings, commit ${COMMIT} (CC0-1.0), más las líneas propias de build/variantes.js.`,
    ...kept.map(l => [l.eco, l.id, l.keys.join(' ')].join('\t')), ''].join('\n'));
  console.log(`${total} líneas de la fuente y ${EXTRA.length} propias → ${kept.length}; terminadas en mate o tablas: ${all.filter(l => l.over).length}`);
})().catch(e => { console.error(e); process.exit(1); });
