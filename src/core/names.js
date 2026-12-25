// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Reconoce la apertura por la posición, no por el orden de jugadas. Vale la última posición conocida de la partida.
// Los nombres vienen en nombres.tsv, que genera build/nombres.js.
const fs = require('node:fs');
const path = require('node:path');
const { Chess, DEFAULT_POSITION } = require('chess.js');

/** La posición sin los contadores: piezas, turno, enroques y captura al paso (solo si es posible: así la escribe chess.js). */
const positionOf = fen => fen.split(' ', 4).join(' ');

let names = null, boards = null, fewest = 32; // posición → nombre; colocaciones que aparecen; menor cantidad de piezas
function load() {
  if (names) return;
  names = new Map(); boards = new Set();
  for (const l of fs.readFileSync(path.join(__dirname, 'nombres.tsv'), 'utf8').split(/\r?\n/)) {
    if (!l || l[0] === '#') continue;
    const [pos, eco, name] = l.split('\t'), board = pos.slice(0, pos.indexOf(' '));
    names.set(pos, `${name} (${eco})`);
    boards.add(board);
    fewest = Math.min(fewest, count(board));
  }
}
const count = board => board.replace(/[^a-z]/gi, '').length;

/** Nombre de una posición, «Siciliana, Najdorf (B90)», o undefined. El FEN debe venir de chess.js. */
function nameOf(fen) { load(); return names.get(positionOf(fen)); }

// Un nombre puesto por Liza termina en su código: «… (B90)». Los de un archivo empiezan por él, si lo traen: «B90 …».
const split = name => {
  const m = /^(.*) \(([A-E]\d\d)\)$/.exec(name || '');
  if (m) return { eco: m[2], name: m[1] };
  const f = /^([A-E]\d\d)(?: (.*))?$/.exec(name || '');
  return f ? { eco: f[1], name: f[2] || '' } : { eco: '', name: name || '' };
};

/**
 * Nombre que corresponde a una partida. own: el que trae; source: de dónde salió su apertura; book: medias jugadas de
 * esa apertura; known: última posición conocida, { name, ply }. Un nombre que venga de un archivo nunca se reemplaza.
 * El de un tema jugado desde su posición base se conserva si lo reconocido es anterior a ella.
 */
function pick(own, source, book, known) {
  if (!known) return own || '';
  if (!own || source === 'builtin') return known.name;
  if (source !== 'theme') return own;
  return /\([A-E]\d\d\)$/.test(own) || known.ply >= book ? known.name : own;
}

/**
 * Última posición conocida de una partida ya jugada, en UCI. Mueve las piezas sin comprobar reglas, porque ya se
 * comprobaron al jugarla, y solo consulta a chess.js cuando la colocación coincide: así se revisan miles en un momento.
 */
function recognize(moves, fen) {
  load();
  const start = new Chess(fen || DEFAULT_POSITION).fen(), [board, turn, rights] = start.split(' ');
  const sq = [];
  for (const ch of board) if (ch === '/') continue; else if (ch > '0' && ch < '9') for (let i = +ch; i--;) sq.push(''); else sq.push(ch);
  const at = s => (8 - s[1]) * 8 + s.charCodeAt(0) - 97;
  let castling = rights, white = turn === 'w', left = count(board);
  const first = names.get(positionOf(start));
  let known = first ? { name: first, ply: 0 } : null;
  for (let ply = 1; ply <= moves.length && left >= fewest; ply++) {
    const u = moves[ply - 1], a = at(u), b = at(u.slice(2)), p = sq[a], pawn = p === 'P' || p === 'p';
    let ep = '-';
    if (sq[b]) left--;
    if (pawn && !sq[b] && (a - b) % 8) { sq[a + (b % 8) - (a % 8)] = ''; left--; } // al paso
    if (pawn && Math.abs(a - b) === 16) ep = u[0] + (white ? 3 : 6);
    if ((p === 'K' || p === 'k') && Math.abs(a - b) === 2) { const r = b > a ? b + 1 : b - 2; sq[(a + b) / 2] = sq[r]; sq[r] = ''; }
    sq[b] = u[4] ? (white ? u[4].toUpperCase() : u[4]) : p; sq[a] = '';
    for (const [i, gone] of [[60, /[KQ]/g], [63, /K/], [56, /Q/], [4, /[kq]/g], [7, /k/], [0, /q/]]) if (a === i || b === i) castling = castling.replace(gone, '');
    white = !white;
    let out = '';
    for (let r = 0; r < 64; r += 8) {
      let gap = 0;
      for (let i = r; i < r + 8; i++) if (sq[i]) { if (gap) out += gap; gap = 0; out += sq[i]; } else gap++;
      out += (gap || '') + (r < 56 ? '/' : '');
    }
    if (!boards.has(out)) continue;
    const name = nameOf(new Chess(`${out} ${white ? 'w' : 'b'} ${castling || '-'} ${ep} 0 1`).fen());
    if (name) known = { name, ply };
  }
  return known;
}

module.exports = { load, nameOf, positionOf, split, pick, recognize };
