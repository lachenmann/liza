// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Torneos temáticos. Un tema es una posición; sus variantes son las líneas conocidas que pasan por ella,
// aunque lleguen por otro orden de jugadas. Las líneas vienen en variantes.tsv, que genera build/variantes.js.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Chess } = require('chess.js');

// Nombre | otras formas de buscarlo | jugadas hasta la posición que lo define
const THEMES = `
Siciliana||e4 c5
Siciliana, Najdorf||e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6
Siciliana, Dragón||e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6
Siciliana, Dragón, ataque Yugoslavo|Rauzer|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3
Siciliana, Dragón acelerado||e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6
Siciliana, Maróczy|Dragón acelerado, atadura, bind|e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4
Siciliana, Scheveningen||e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6
Siciliana, clásica||e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6
Siciliana, Richter-Rauzer||e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5
Siciliana, Sveshnikov|Lasker-Pelikan, Cheliábinsk|e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5
Siciliana, Taimánov||e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6
Siciliana, Kan|Paulsen|e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6
Siciliana, Rossolimo||e4 c5 Nf3 Nc6 Bb5
Siciliana, Moscú||e4 c5 Nf3 d6 Bb5+
Siciliana, Alapín|c3|e4 c5 c3
Siciliana cerrada||e4 c5 Nc3 Nc6 g3
Siciliana, Grand Prix||e4 c5 Nc3 Nc6 f4
Siciliana, gambito Morra|Smith-Morra|e4 c5 d4 cxd4 c3
Francesa||e4 e6
Francesa, Winawer||e4 e6 d4 d5 Nc3 Bb4
Francesa, clásica||e4 e6 d4 d5 Nc3 Nf6
Francesa, Tarrasch||e4 e6 d4 d5 Nd2
Francesa, avance||e4 e6 d4 d5 e5
Francesa, cambio||e4 e6 d4 d5 exd5
Caro-Kann||e4 c6
Caro-Kann, clásica|Capablanca|e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5
Caro-Kann, avance||e4 c6 d4 d5 e5
Caro-Kann, Pánov|Pánov-Botvínnik|e4 c6 d4 d5 exd5 cxd5 c4
Escandinava|Centro-contraataque|e4 d5
Alekhine||e4 Nf6
Pirc||e4 d6 d4 Nf6 Nc3 g6
Moderna|Robatsch|e4 g6
Española|Ruy López|e4 e5 Nf3 Nc6 Bb5
Española, Berlinesa|Muro de Berlín|e4 e5 Nf3 Nc6 Bb5 Nf6
Española, cerrada||e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O
Española, Marshall|gambito, ataque|e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5
Española, abierta||e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4
Española, cambio||e4 e5 Nf3 Nc6 Bb5 a6 Bxc6
Italiana|Giuoco Piano|e4 e5 Nf3 Nc6 Bc4 Bc5
Gambito Evans|Italiana|e4 e5 Nf3 Nc6 Bc4 Bc5 b4
Dos caballos|Italiana, Fegatello|e4 e5 Nf3 Nc6 Bc4 Nf6
Escocesa||e4 e5 Nf3 Nc6 d4
Cuatro caballos||e4 e5 Nf3 Nc6 Nc3 Nf6
Petrov|Rusa|e4 e5 Nf3 Nf6
Philidor||e4 e5 Nf3 d6
Vienesa||e4 e5 Nc3
Gambito de rey||e4 e5 f4
Gambito de rey aceptado||e4 e5 f4 exf4
Gambito letón||e4 e5 Nf3 f5
Gambito de dama||d4 d5 c4
Gambito de dama rehusado|Ortodoxa|d4 d5 c4 e6
Gambito de dama aceptado||d4 d5 c4 dxc4
Gambito de dama, cambio||d4 d5 c4 e6 Nc3 Nf6 cxd5
Tarrasch|Gambito de dama|d4 d5 c4 e6 Nc3 c5
Eslava||d4 d5 c4 c6
Semieslava|Merano, Botvínnik, Moscú|d4 d5 c4 c6 Nf3 Nf6 Nc3 e6
Contragambito Albin||d4 d5 c4 e5
Catalana||d4 Nf6 c4 e6 g3
Nimzoindia||d4 Nf6 c4 e6 Nc3 Bb4
India de dama||d4 Nf6 c4 e6 Nf3 b6
Bogoindia||d4 Nf6 c4 e6 Nf3 Bb4+
India de rey||d4 Nf6 c4 g6 Nc3 Bg7
India de rey, clásica|Mar del Plata|d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5
India de rey, Sämisch||d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3
Grünfeld|India|d4 Nf6 c4 g6 Nc3 d5
Grünfeld, cambio||d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4
Benoni moderna||d4 Nf6 c4 c5 d5 e6
Gambito Benko|Volga|d4 Nf6 c4 c5 d5 b5
Budapest|gambito|d4 Nf6 c4 e5
Holandesa||d4 f5
Holandesa, Leningrado||d4 f5 g3 Nf6 Bg2 g6
Londres|sistema|d4 d5 Bf4
Trompowsky||d4 Nf6 Bg5
Gambito Blackmar-Diemer||d4 d5 e4 dxe4 Nc3
Inglesa||c4
Inglesa, simétrica||c4 c5
Inglesa, siciliana invertida||c4 e5
Réti||Nf3 d5 c4
Bird||f4
Larsen|Nimzo-Larsen|b3
Sokolski|Orangután, polaca|b4
`.trim().split('\n').map(l => { const [name, alias, s] = l.split('|'); return { name, alias, moves: s }; });

const keyOf = c => createHash('sha1').update(c.fen().split(' ').slice(0, 4).join(' ')).digest('base64url').slice(0, 8);
const ES = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' }, EN = { R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N' };

let lines = null, index = null; // índice: posición → líneas que pasan por ella
function load() {
  if (lines) return;
  index = new Map();
  lines = fs.readFileSync(path.join(__dirname, 'variantes.tsv'), 'utf8').split(/\r?\n/).filter(l => l && l[0] !== '#').map(l => {
    const [eco, moves, keys] = l.split('\t');
    return { eco, moves: moves.split(' '), keys: keys.split(' ') };
  });
  for (const l of lines) for (const k of l.keys) { if (!index.has(k)) index.set(k, []); index.get(k).push(l); }
}

/** Lee jugadas escritas a mano, con o sin números, en notación inglesa o española (Cf3, Ab5). */
function parse(text) {
  const words = String(text).replace(/\d+\.+/g, ' ').replace(/[!?]+/g, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').split(/\s+/).filter(Boolean);
  if (!words.length) throw new Error('Escribe las jugadas del tema.');
  if (words.length > 60) throw new Error('El tema admite hasta 60 medias jugadas.');
  const play = list => {
    const c = new Chess(), moves = [];
    for (let i = 0; i < list.length; i++) { try { moves.push(c.move(list[i])); } catch { return { bad: i }; } }
    return { c, moves };
  };
  const en = play(words), es = en.bad == null ? null : play(words.map(w => w.replace(/^[RDTAC]|(?<==)[DTAC]/g, p => EN[p])));
  const r = es && (es.bad == null || es.bad > en.bad) ? es : en;
  if (r.bad != null) throw new Error(`No es una jugada legal: «${words[r.bad]}».`);
  if (r.c.isGameOver()) throw new Error('En esa posición la partida ya terminó.');
  return { key: keyOf(r.c), moves: r.moves.map(m => m.lan), sans: r.moves.map(m => m.san) };
}

const numbered = sans => sans.map((s, i) => (i % 2 ? '' : `${i / 2 + 1}. `) + s.replace(/[KQRBN]/g, p => ES[p])).join(' ');

/** Líneas de una posición. Si dos llegan a la misma posición final, queda una: para los motores son iguales. */
function linesOf(key) {
  load();
  const ends = new Map();
  for (const l of index.get(key) || []) { const e = l.keys.at(-1); if (!ends.has(e)) ends.set(e, l); }
  return [...ends.values()];
}

let list = null;
/** Temas incluidos, con su cantidad de variantes. */
const themes = () => list ||= THEMES.map(t => ({ ...t, lines: linesOf(parse(t.moves).key).length }));

/** Tema propio: nombre legible y jugadas normalizadas. */
function own(text) {
  const p = parse(text);
  return { name: numbered(p.sans), alias: '', moves: p.sans.join(' '), lines: linesOf(p.key).length };
}

/**
 * Aperturas de los temas elegidos. mode 'base': la posición de cada tema. mode 'lines': sus variantes, una de cada
 * tema por turno, para que un tema grande no tape a uno chico. Un tema sin variantes conocidas aporta su posición.
 */
function openingsFor({ themes: chosen, mode }, shuffle = a => a) {
  if (!chosen?.length) throw new Error('Elige al menos un tema.');
  const seen = new Set();
  const groups = chosen.map(t => {
    const p = parse(t.moves), base = { name: t.name, fen: null, moves: p.moves, end: p.key };
    const ls = mode === 'base' ? [] : linesOf(p.key);
    return ls.length ? shuffle(ls.map(l => ({ name: `${t.name} (${l.eco})`, fen: null, moves: l.moves, end: l.keys.at(-1) }))) : [base];
  });
  const out = [];
  while (groups.some(g => g.length)) for (const g of groups) {
    let o;
    while ((o = g.shift())) if (!seen.has(o.end)) { seen.add(o.end); out.push({ name: o.name, fen: o.fen, moves: o.moves }); break; }
  }
  return out;
}

module.exports = { THEMES, themes, own, parse, linesOf, openingsFor, keyOf };
