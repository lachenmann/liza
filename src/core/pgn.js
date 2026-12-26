// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
const { Chess, DEFAULT_POSITION } = require('chess.js');
const { split } = require('./names');

// Muchos lectores de PGN no aceptan comillas escapadas; se cambian por simples.
const esc = s => String(s ?? '?').replace(/\\/g, '/').replace(/"/g, "'").replace(/\s+/g, ' ');
const score = m => m.mate != null ? `${m.mate < 0 ? '-' : '+'}M${Math.abs(m.mate)}` : `${m.cp >= 0 ? '+' : ''}${(m.cp / 100).toFixed(2)}`;

function tcTag(tc) {
  if (!tc) return '-';
  if (tc.type === 'clock') return `${tc.base / 1000}+${tc.inc / 1000}`;
  if (tc.type === 'movetime') return `*${tc.ms / 1000}`;
  return '-';
}

function toPgn(g) {
  const date = g.started ? new Date(g.started) : null;
  const pad = n => String(n).padStart(2, '0');
  const tags = [
    ['Event', g.tournament_name || '?'], ['Site', 'Liza Chess'],
    ['Date', date ? `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}` : '????.??.??'],
    ['Round', g.round ?? '?'], ['White', g.white_name], ['Black', g.black_name], ['Result', g.result || '*'],
    ['TimeControl', tcTag(g.tc)],
  ];
  const { eco, name } = split(g.opening_name);
  if (eco) tags.push(['ECO', eco]);
  if (name) tags.push(['Opening', name]);
  if (g.reason) tags.push(['Termination', g.reason]);
  if (g.fen && g.fen !== DEFAULT_POSITION) tags.push(['SetUp', '1'], ['FEN', g.fen]);
  const c = new Chess(g.fen || DEFAULT_POSITION);
  let n = c.moveNumber(), white = c.turn() === 'w', first = true;
  const words = [];
  for (const m of g.moves) {
    if (white) words.push(`${n}.`); else if (first) words.push(`${n}...`);
    words.push(m.san);
    first = false;
    const bits = [];
    if (m.cp != null || m.mate != null) bits.push(score(m) + (m.d ? `/${m.d}` : ''));
    if (m.ms != null) bits.push(`${(m.ms / 1000).toFixed(2)}s`);
    if (m.book) bits.push('book');
    if (bits.length) { words.push(`{${bits.join(' ')}}`); first = true; }
    if (!white) n++;
    white = !white;
  }
  words.push(g.result || '*');
  const lines = [''];
  for (const w of words) {
    if (lines.at(-1) && lines.at(-1).length + w.length + 1 > 80) lines.push('');
    lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + w;
  }
  return tags.map(([k, v]) => `[${k} "${esc(v)}"]`).join('\n') + '\n\n' + lines.join('\n') + '\n';
}

module.exports = { toPgn };
