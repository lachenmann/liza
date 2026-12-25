// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Aperturas incluidas y lectura de archivos PGN / EPD / FEN.
const fs = require('node:fs');
const { Chess, validateFen } = require('chess.js');
const { openingsFor } = require('./themes');

const BUILTIN = `
Española, Morphy|e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7
Española, Berlinesa|e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4
Italiana, Giuoco Piano|e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6
Dos caballos|e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5
Escocesa|e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6
Petrov|e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5
Vienesa|e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4
Gambito de rey|e4 e5 f4 exf4 Nf3 g5 h4 g4
Siciliana, Najdorf|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6
Siciliana, Dragón|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6
Siciliana, Sveshnikov|e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5
Siciliana, Taimánov|e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7
Siciliana, Alapín|e4 c5 c3 Nf6 e5 Nd5 d4 cxd4
Siciliana cerrada|e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6
Francesa, Winawer|e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+
Francesa, clásica|e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7
Francesa, avance|e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6
Caro-Kann, clásica|e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6
Caro-Kann, avance|e4 c6 d4 d5 e5 Bf5 Nf3 e6
Escandinava|e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6
Alekhine|e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4
Pirc|e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 O-O
Moderna|e4 g6 d4 Bg7 Nc3 d6 Be3 a6
Gambito de dama rehusado|d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O
Gambito de dama, cambio|d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6
Gambito de dama aceptado|d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5
Eslava|d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5
Semieslava|d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7
Tarrasch|d4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6
Catalana|d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O
Nimzoindia, Rubinstein|d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5
Nimzoindia, clásica|d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+
India de dama|d4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+
India de rey, clásica|d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5
India de rey, Sämisch|d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3 O-O
Grünfeld, cambio|d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7
Benoni moderna|d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6
Gambito Benko|d4 Nf6 c4 c5 d5 b5 cxb5 a6
Holandesa, Leningrado|d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7
Holandesa, Stonewall|d4 f5 c4 Nf6 g3 e6 Bg2 d5
Budapest|d4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6
Londres|d4 d5 Bf4 Nf6 e3 c5 c3 Nc6
Trompowsky|d4 Nf6 Bg5 Ne4 Bf4 c5
Inglesa, simétrica|c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6
Inglesa, siciliana invertida|c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5
Réti|Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7
Bird|f4 d5 Nf3 g6 e3 Bg7
Larsen|b3 e5 Bb2 Nc6 e3 d5
`.trim().split('\n').map(l => { const [name, s] = l.split('|'); return { name, sans: s.split(' ') }; });

function playSans(sans, { fen, max = Infinity } = {}) {
  const c = fen ? new Chess(fen) : new Chess();
  const moves = [];
  for (const s of sans) {
    if (moves.length >= max) break;
    try { moves.push(c.move(s).lan); } catch { return { moves, bad: s, over: false }; }
  }
  return { moves, over: c.isGameOver() };
}

function builtin() { return BUILTIN.map(o => ({ name: o.name, fen: null, moves: playSans(o.sans).moves })); }

function stripVariations(s) {
  let depth = 0, out = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (!depth) out += ch;
  }
  return out;
}

function parsePgnGame(text, plies) {
  const tag = n => (text.match(new RegExp(`^\\s*\\[${n}\\s+"([^"]*)"`, 'm')) || [])[1];
  const body = stripVariations(text.replace(/^\s*\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;.*$/gm, ' '));
  const sans = body.replace(/\$\d+/g, ' ').replace(/\d+\.+/g, ' ').split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).slice(0, plies);
  const fen = tag('FEN') || null;
  if (fen && !validateFen(fen).ok) return null;
  const r = playSans(sans, { fen, max: plies });
  if (r.bad || r.over || (!r.moves.length && !fen)) return null;
  const name = [tag('ECO'), tag('Opening'), tag('Variation')].filter(t => t && t !== '?').join(' '); // «?» es «sin dato»
  return { name, fen, moves: r.moves };
}

function parseEpd(line) {
  const p = line.trim().split(/\s+/);
  if (p.length < 4) return null;
  const n = /^\d+$/.test(p[4]) && /^\d+$/.test(p[5]) ? p.slice(4, 6) : ['0', '1'];
  const fen = [...p.slice(0, 4), ...n].join(' ');
  if (!validateFen(fen).ok || new Chess(fen).isGameOver()) return null;
  return { name: (line.match(/id "([^"]+)"/) || [])[1] || '', fen, moves: [] };
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** cfg: {source:'builtin'|'file'|'theme'|'none', file, plies, themes, mode, random}. Devuelve hasta `need` aperturas. */
function load(cfg, need) {
  if (cfg.source === 'none') return [{ name: '', fen: null, moves: [] }];
  if (cfg.source === 'theme') return openingsFor(cfg, cfg.random ? shuffle : undefined).slice(0, need);
  if (cfg.source !== 'file') { const b = builtin(); return (cfg.random ? shuffle(b) : b).slice(0, need); }
  if (fs.statSync(cfg.file).size > 200e6) throw new Error('El archivo de aperturas supera los 200 MB.');
  const text = fs.readFileSync(cfg.file, 'utf8').replace(/^\uFEFF/, '');
  const isPgn = /\.pgn$/i.test(cfg.file);
  const items = isPgn
    ? (/^\s*\[Event /m.test(text) ? text.split(/^(?=\s*\[Event )/m) : [text])
    : text.split('\n');
  const chunks = items.filter(s => s.trim());
  if (cfg.random) shuffle(chunks);
  const out = [];
  for (const ch of chunks) {
    const o = isPgn ? parsePgnGame(ch, cfg.plies || 16) : parseEpd(ch);
    if (o) out.push(o);
    if (out.length >= need) break;
  }
  if (!out.length) throw new Error('No encontré ninguna apertura válida en el archivo.');
  return out;
}

module.exports = { builtin, load, BUILTIN, playSans, parsePgnGame, parseEpd };
