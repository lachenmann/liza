// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { playGame } = require('../src/core/game');
const { parseOption, parseInfo, splitArgs } = require('../src/core/engine');
const { schedule, rounds, standings } = require('../src/core/schedule');
const op = require('../src/core/openings');
const themes = require('../src/core/themes');
const { createApi } = require('../src/core/api');
const names = require('../src/core/names');
const { toPgn } = require('../src/core/pgn');
const { place, heightFor } = require('../src/core/placement');
const { Chess } = require('chess.js');

const fake = m => ({ id: m, name: m, path: process.execPath, args: `"${path.join(__dirname, 'fake-engine.js')}" ${m}` });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'liza-'));
const clock = { type: 'clock', base: 4000, inc: 100 };

test('lectura de UCI', () => {
  assert.deepEqual(parseOption('option name Estilo Raro type combo default Normal var Normal var Muy Loco'), { name: 'Estilo Raro', type: 'combo', vars: ['Normal', 'Muy Loco'], def: 'Normal' });
  assert.equal(parseOption('option name Threads type spin default 1 min 1 max 512').max, 512);
  assert.equal(parseInfo('info depth 12 seldepth 3 multipv 2 score mate -3 nodes 5 pv e2e4 e7e5').mate, -3);
  assert.deepEqual(splitArgs('-a "b c" d'), ['-a', 'b c', 'd']);
});

test('todas las aperturas incluidas son legales', () => {
  for (const o of op.BUILTIN) assert.equal(op.playSans(o.sans).bad, undefined, o.name);
});

test('temas: cada línea es legal y pasa por la posición de su tema', () => {
  const pos = c => c.fen().split(' ').slice(0, 4).join(' ');
  const seen = new Map(); // línea → posiciones por las que pasa, vueltas a jugar aquí
  const walk = l => {
    if (!seen.has(l)) { const c = new Chess(); seen.set(l, l.moves.map((m, i) => { c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); assert.equal(themes.keyOf(c), l.keys[i]); return pos(c); })); assert.ok(!c.isGameOver()); }
    return seen.get(l);
  };
  const names = new Set();
  for (const t of themes.THEMES) {
    const c = new Chess();
    for (const s of t.moves.split(' ')) c.move(s);
    const ls = themes.linesOf(themes.keyOf(c));
    assert.ok(ls.length, `${t.name}: sin variantes`);
    for (const l of ls) assert.ok(walk(l).includes(pos(c)), `${t.name}: ${l.moves.join(' ')}`);
    const ids = ls.map(l => l.moves.join(' '));
    assert.ok(!ids.some(a => ids.some(b => b.startsWith(`${a} `))), `${t.name}: una línea es comienzo de otra`);
    assert.ok(!names.has(t.name)); names.add(t.name);
  }
  for (const n of ['Siciliana, Alapín', 'Siciliana, Maróczy']) assert.ok(themes.themes().find(t => t.name === n).lines >= 12, n);
  // Por otro orden: la Maróczy también llega desde 1. c4 o 1. Cf3
  assert.equal(themes.own('1. c4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 g6 5. e4').lines, themes.themes().find(t => t.name === 'Siciliana, Maróczy').lines);
});

test('temas: modos, tema propio y reparto', () => {
  const T = n => themes.THEMES.find(t => t.name === n), cfg = (mode, ...ts) => ({ source: 'theme', mode, themes: ts, random: true });
  assert.deepEqual(op.load(cfg('base', T('Francesa'), T('Caro-Kann')), 9).map(o => o.moves), [['e2e4', 'e7e6'], ['e2e4', 'c7c6']]);
  // Un tema grande no tapa a uno chico: los primeros se alternan
  assert.deepEqual(op.load(cfg('lines', T('Francesa'), T('Budapest')), 4).map(o => o.name.split(' (')[0]), ['Francesa', 'Budapest', 'Francesa', 'Budapest']);
  // Najdorf ya está dentro de Siciliana: no se cuenta dos veces
  assert.equal(op.load(cfg('lines', T('Siciliana'), T('Siciliana, Najdorf')), 1e6).length, op.load(cfg('lines', T('Siciliana')), 1e6).length);
  assert.deepEqual(themes.own('1. e4 c5 2. c3'), { name: '1. e4 c5 2. c3', alias: '', moves: 'e4 c5 c3', lines: themes.themes().find(t => t.name === 'Siciliana, Alapín').lines });
  assert.equal(themes.own('1.e4 e5 2.Cf3 Cc6 3.Ab5').moves, 'e4 e5 Nf3 Nc6 Bb5');
  assert.deepEqual(op.load(cfg('lines', themes.own('h4 h5 a4')), 5), [{ name: '1. h4 h5 2. a4', fen: null, moves: ['h2h4', 'h7h5', 'a2a4'] }]);
  assert.throws(() => themes.own('e4 c5 Zz'), /«Zz»/);
  assert.throws(() => themes.own(' '), /Escribe/);
  assert.throws(() => op.load(cfg('lines'), 5), /al menos un tema/);
});

test('archivos PGN y EPD', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'a.pgn'), '[Event "x"]\n[ECO "B20"]\n\n1. e4 {hola [%clk 1]} c5 (1... e5 2. Nf3 (2. d4)) 2. Nc3 $1 1-0\n\n[Event "y"]\n\n1. zz 1-0\n');
  assert.deepEqual(op.load({ source: 'file', file: path.join(d, 'a.pgn'), plies: 3 }, 9), [{ name: 'B20', fen: null, moves: ['e2e4', 'c7c5', 'b1c3'] }]);
  fs.writeFileSync(path.join(d, 'a.epd'), 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - id "uno";\nbasura\n');
  assert.equal(op.load({ source: 'file', file: path.join(d, 'a.epd') }, 9).length, 1);
});

// Última posición conocida según chess.js, jugada por jugada: la referencia para el recorrido rápido.
const slow = (moves, fen) => {
  const c = fen ? new Chess(fen) : new Chess();
  let name = names.nameOf(c.fen()), known = name ? { name, ply: 0 } : null;
  moves.forEach((u, i) => { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if ((name = names.nameOf(c.fen()))) known = { name, ply: i + 1 }; });
  return known;
};
const uci = (line, fen) => op.playSans(line.split(' '), { fen }).moves;
const called = (line, fen) => { const m = uci(line, fen), k = names.recognize(m, fen); assert.equal(m.length, line.split(' ').length, line); assert.deepEqual(k, slow(m, fen), line); return k?.name; };

test('apertura: por posición, con transposiciones, enroques y FEN', () => {
  const najdorf = 'Siciliana, Najdorf, ataque inglés (B90)';
  assert.equal(called('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3'), najdorf);
  // Otro orden, misma posición
  assert.equal(called('Nf3 c5 e4 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3'), najdorf);
  assert.equal(called('d4 e6 e4 d5'), called('e4 e6 d4 d5'));
  assert.equal(called('Nf3 d5 d4 Nf6 c4 e6 Nc3'), called('d4 d5 c4 e6 Nc3 Nf6 Nf3'));
  // Sale de la teoría: queda la última conocida
  assert.equal(called('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 h5 a3 a5 Rb1 Ra6'), najdorf);
  // Enroques: cuentan, y perder el derecho a enrocar deja otra posición
  assert.match(called('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'), /^Española, .*cerrada/);
  assert.equal(called('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8'), "Española, defensa berlinesa, l'Hermet, Muro de Berlín (C67)");
  assert.equal(names.nameOf('rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b KQkq - 0 2'), 'Gambito de rey (C30)');
  assert.equal(names.nameOf('rnbqkbnr/pppp1ppp/8/4p3/4PP2/8/PPPP2PP/RNBQKBNR b kq - 0 2'), undefined);
  // Desde un FEN: conocido, por conocer y sin nombre
  const e4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
  assert.match(names.recognize([], e4).name, /B00/);
  assert.equal(called('c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3', e4), najdorf);
  assert.equal(called('Kd2 Kd7', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'), undefined);
  assert.equal(names.recognize([]), null);
});

test('apertura: el recorrido rápido coincide con chess.js', () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
  const fens = [undefined, undefined, 'r3k2r/pppqpppp/2n5/8/8/2N5/PPPQPPPP/R3K2R w KQkq - 0 1', 'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3', 'rnbq1bnr/pPppkppp/8/8/8/8/PPPPPpPP/RNBQK1NR w KQ - 0 1'];
  for (let i = 0; i < 40; i++) {
    const fen = fens[i % fens.length], c = fen ? new Chess(fen) : new Chess(), moves = [];
    while (moves.length < 60 && !c.isGameOver()) { const m = c.moves(); moves.push(c.move(m[rnd(m.length)]).lan); }
    assert.deepEqual(names.recognize(moves, fen), slow(moves, fen), moves.join(' '));
  }
  for (const o of op.BUILTIN) assert.ok(called(o.sans.join(' ')), o.name);
  // Las líneas de los temas también, con todas sus transposiciones
  for (const l of themes.linesOf(themes.parse('d4').key).filter((_, i) => i % 12 === 0)) assert.deepEqual(names.recognize(l.moves), slow(l.moves), l.moves.join(' '));
});

test('apertura: afina los nombres de Liza y nunca los de un archivo', () => {
  const k = { name: 'Siciliana, Najdorf (B90)', ply: 10 };
  assert.equal(names.pick('', 'none', 0, k), k.name);
  assert.equal(names.pick('', 'file', 8, k), k.name);
  assert.equal(names.pick(null, 'none', 0, null), '');
  assert.equal(names.pick('Mi línea', 'file', 4, k), 'Mi línea');
  assert.equal(names.pick('B20', 'file', 4, k), 'B20');
  assert.equal(names.pick('B20 Siciliana (B20)', 'file', 4, k), 'B20 Siciliana (B20)');
  // Aperturas incluidas y variantes de un tema
  assert.equal(names.pick('Siciliana, Najdorf', 'builtin', 12, k), k.name);
  assert.equal(names.pick('Siciliana (B96)', 'theme', 14, k), k.name);
  assert.equal(names.pick('Siciliana, Najdorf', 'builtin', 10, null), 'Siciliana, Najdorf');
  assert.equal(called('e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'), 'Siciliana, Sveshnikov (B33)');
  assert.equal(called('d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'), 'Eslava, variante checa (D17)');
  assert.equal(called('e4 e6 d4 d5 e5'), 'Francesa, avance (C02)');
  // Sin partes repetidas y con una sola forma para cada variante
  assert.equal(called('e4 c5 Nf3 Nc6 Bb5 g6'), 'Siciliana, Rossolimo, fianchetto (B31)');
  assert.equal(called('d4 c5'), 'Benoni antigua (A43)');
  assert.equal(called('d4 c5 d5 Nf6'), 'Benoni india (A43)');
  assert.equal(called('d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3'), 'Grünfeld, cambio moderno (D85)');
  assert.equal(called('e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Be7'), 'Gambito de rey aceptado, gambito Kieseritzky, defensa Polerio (C39)');
  assert.equal(called('d4 Nf6 c4 g6 Nc3 Bg7 e4 d6'), 'India de rey, variante normal (E70)');
  assert.equal(called('e4 e5 Nf3 d5'), 'Gambito del Elefante (C40)');
  assert.equal(called('e4 c5 Nc3'), 'Siciliana, cerrada (B23)');
  assert.equal(called(op.BUILTIN.find(o => o.name === 'Holandesa, Stonewall').sans.join(' ')), 'Holandesa, Stonewall (A90)');
  for (const t of themes.THEMES) { // ninguna variante pierde precisión: lo reconocido no es anterior a la posición del tema
    const { key } = themes.parse(t.moves);
    for (const l of themes.linesOf(key).filter((_, i) => i % 5 === 0)) assert.ok(names.recognize(l.moves).ply > l.keys.indexOf(key), l.moves.join(' '));
  }
  // Tema desde su posición base: se afina, salvo que lo reconocido sea anterior a esa posición
  assert.equal(names.pick('Siciliana', 'theme', 2, k), k.name);
  assert.equal(names.pick('1. e4 c5 2. a3', 'theme', 11, k), '1. e4 c5 2. a3');
  // Etiquetas del PGN
  const tags = name => toPgn({ opening_name: name, moves: [] }).split('\n').filter(l => /^\[(ECO|Opening)/.test(l));
  assert.deepEqual(tags(k.name), ['[ECO "B90"]', '[Opening "Siciliana, Najdorf"]']);
  assert.deepEqual(tags('B20 Sicilian Defense'), ['[ECO "B20"]', '[Opening "Sicilian Defense"]']);
  assert.deepEqual(tags('B20'), ['[ECO "B20"]']);
  assert.deepEqual(tags('Mi línea'), ['[Opening "Mi línea"]']);
  assert.deepEqual(tags(''), []);
});

test('apertura: en vivo se afina, se guarda y se busca', async () => {
  const d = tmp(), ev = [], L = createApi(path.join(d, 'a.db'), e => ev.push(structuredClone(e)));
  fs.writeFileSync(path.join(d, 'a.pgn'), '[Event "x"]\n[Opening "?"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 *\n\n[Event "y"]\n[Opening "Mi línea"]\n\n1. e4 c5 2. Nf3 d6 *\n');
  const ids = [];
  for (const m of ['drawish', 'drawish']) ids.push((await L.api.addEngine(fake(m))).id);
  const play = async openings => {
    const t = L.api.createTournament({ name: 'P', engines: ids, format: 'roundrobin', gamesPerPair: 4, tc: { type: 'depth', n: 1 }, concurrency: 2, openings, adj: { draw: true, drawFrom: 6, drawMoves: 1 } });
    L.api.startTournament(t);
    await L.runner.finished;
    return L.api.tournament(t).games.map(g => L.api.game(g.id));
  };
  const file = await play({ source: 'file', file: path.join(d, 'a.pgn'), plies: 16 });
  assert.deepEqual(file.map(g => /^Siciliana, Najdorf.*\(B9\d\)$/.test(g.opening_name) ? 'reconocida' : g.opening_name), ['reconocida', 'reconocida', 'Mi línea', 'Mi línea']);
  assert.ok(file[2].moves.every(m => m.opening === 'Mi línea'));
  assert.equal(file[0].moves[1].opening, 'Siciliana (B20)');
  assert.equal(file[0].moves.at(-1).opening, file[0].opening_name);
  const none = await play({ source: 'none' });
  for (const g of none) {
    assert.equal(g.opening_name, slow(g.moves.map(m => m.u)).name);
    const live = ev.filter(e => e.type === 'live' && e.game.id === g.id).map(e => e.game);
    assert.equal(live[0].opening, ''); // posición inicial
    assert.equal(live.at(-1).opening, g.opening_name);
    for (const s of live) if (s.san.length) assert.equal(s.opening, g.moves[s.san.length - 1].opening || '');
  }
  assert.ok(L.api.games({ text: 'NAJDORF siciliana' }).total >= 2);
  assert.ok(L.api.games({ text: 'b9' }).total >= 2);
  assert.equal(L.api.games({ text: 'mi linea' }).total, 2); // sin tilde
  assert.equal(L.api.games({ text: 'mi_linea' }).total, 0);
  await L.close();
});

test('migración desde 0.4.0: completa lo que falta y nada más', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const file = path.join(tmp(), 'm.db'), old = new DatabaseSync(file);
  old.exec(`CREATE TABLE engines(id INTEGER PRIMARY KEY, name TEXT NOT NULL, author TEXT, path TEXT NOT NULL, args TEXT NOT NULL DEFAULT '', options TEXT NOT NULL DEFAULT '{}', available TEXT NOT NULL DEFAULT '[]', deleted INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE tournaments(id INTEGER PRIMARY KEY, name TEXT NOT NULL, config TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'paused', created INTEGER NOT NULL);
    CREATE TABLE games(id INTEGER PRIMARY KEY, tournament_id INTEGER, tournament_name TEXT, round INTEGER, tc TEXT, white_id INTEGER, black_id INTEGER, white_name TEXT, black_name TEXT, fen TEXT, opening TEXT NOT NULL DEFAULT '[]', opening_name TEXT, status TEXT NOT NULL DEFAULT 'pending', result TEXT, reason TEXT, moves TEXT, plies INTEGER, analysis TEXT, started INTEGER, finished INTEGER);
    PRAGMA user_version=1;`);
  const add = (name, status, moves, fen = null) => old.prepare('INSERT INTO games(opening_name,status,moves,fen,white_name,black_name,result) VALUES(?,?,?,?,?,?,?)').run(name, status, moves, fen, 'a', 'b', '1-0');
  const J = line => JSON.stringify(uci(line).map(u => ({ u, cp: 12 })));
  add('', 'done', J('d4 Nf6 c4 e6 Nc3 Bb4')); add(null, 'done', J('e4 e6')); add('Mi línea', 'done', J('e4 e6')); add('', 'pending', null);
  add('', 'done', 'ilegible'); add('', 'done', null); add('', 'done', '[]', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  const all = db => db.prepare('SELECT * FROM games ORDER BY id').all().map(r => ({ ...r })), before = all(old);
  old.close();
  for (let i = 0; i < 2; i++) { // la segunda vez no hay nada que hacer
    const L = createApi(file, () => {});
    assert.equal(L.db.get('PRAGMA user_version').user_version, 2);
    assert.deepEqual(all(L.db.db), before.map((g, k) => ({ ...g, opening_name: ['Nimzoindia (E20)', 'Francesa (C00)'][k] ?? g.opening_name })));
    await L.close();
  }
});

test('calendario: todos contra todos, colores equilibrados', () => {
  for (const n of [2, 3, 4, 5, 8]) {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    assert.equal(rounds(ids).flat().length, n * (n - 1) / 2);
    const g = schedule({ format: 'roundrobin', engines: ids, gamesPerPair: 4 }, [{}, {}]);
    assert.equal(g.length, 2 * n * (n - 1));
    for (const i of ids) assert.equal(g.filter(x => x.white === i).length, g.filter(x => x.black === i).length);
  }
  const o = Array.from({ length: 48 }, (_, i) => i), s6 = schedule({ format: 'roundrobin', engines: [1, 2, 3, 4], gamesPerPair: 96 }, o);
  for (const [a, b] of [[1, 2], [3, 4]]) assert.equal(new Set(s6.filter(g => g.white === a && g.black === b).map(g => g.opening)).size, 48);
  assert.equal(schedule({ format: 'gauntlet', engines: [1, 2, 3], challenger: 2, gamesPerPair: 3 }, [{}]).length, 6);
});

test('clasificación y Elo', () => {
  const G = (w, b, result) => ({ status: 'done', white_id: w, black_id: b, result });
  const s = standings([{ id: 1, name: 'a' }, { id: 2, name: 'b' }], [G(1, 2, '1-0'), G(2, 1, '0-1'), G(1, 2, '1-0'), G(2, 1, '1-0')]);
  assert.equal(s[0].id, 1); assert.equal(s[0].pts, 3); assert.ok(Math.abs(s[0].elo - 190.8) < 0.1);
});

test('el árbitro castiga caída, jugada ilegal y tiempo', async () => {
  for (const [m, re] of [['crash', /se cerró/], ['illegal', /ilegal/], ['slow', /tiempo/]]) {
    const r = await playGame({ white: fake(m), black: fake('random'), tc: { type: 'clock', base: 1500, inc: 50 } });
    if (r.moves.length > 14) { assert.equal(r.result, '0-1', m); assert.match(r.reason, re); }
  }
});

test('jaque: se avisa en vivo y en el visor', async () => {
  // Con captura, a la descubierta, enroque, coronación, mate, y una jugada sin jaque.
  const cases = [[undefined, 'e2e4 e7e5 f1c4 b8c6 c4f7', true], [undefined, 'e2e4 e7e5 g1f3 g8f6 f3e5 f6e4 d1e2 e4f6 e5c6', true],
    ['5k2/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1', true], ['7k/P7/8/8/8/8/8/K7 w - - 0 1', 'a7a8q', true], [undefined, 'f2f3 e7e5 g2g4 d8h4', true], [undefined, 'e2e4', false]];
  const L = createApi(path.join(tmp(), 'j.db'), () => {});
  for (const [fen, line, check] of cases) {
    const opening = line.split(' '), seen = [], ctl = new AbortController();
    // El plazo corre desde el primer aviso: cuánto tarden en arrancar los motores no importa aquí.
    const r = await playGame({ white: fake('random'), black: fake('random'), fen, opening, tc: clock, adj: {}, signal: ctl.signal, onUpdate: s => { if (!seen.length) setTimeout(() => ctl.abort(), 300); seen.push({ ...s }); } });
    assert.equal(seen[0].check, check, line);
    for (const s of seen) assert.equal(s.check, new Chess(s.fen).inCheck());
    const id = Number(L.db.run("INSERT INTO games(fen,status,moves) VALUES(?,'done',?)", fen ?? null, JSON.stringify(r?.moves ?? opening.map(u => ({ u })))).lastInsertRowid);
    const g = L.api.game(id);
    assert.equal(g.moves[opening.length - 1].check, check);
    assert.equal(g.start.check, false);
  }
  await L.close();
});

test('adjudicación', async () => {
  const adj = { draw: true, drawFrom: 10, drawMoves: 4, drawCp: 10, resign: true, resignMoves: 4, resignCp: 1000 };
  const a = await playGame({ white: fake('winner'), black: fake('loser'), tc: clock, adj });
  assert.equal(a.result, '1-0');
  const b = await playGame({ white: fake('drawish'), black: fake('drawish'), tc: clock, adj });
  if (/Adjud/.test(b.reason)) assert.equal(b.result, '1/2-1/2');
});

test('mini tablero: vuelve a una pantalla conectada', () => {
  const main = { x: 0, y: 0, width: 1920, height: 1040 }, side = { x: 1920, y: 0, width: 1280, height: 1000 };
  const saved = { x: 2200, y: 300, width: 500 }, inside = (b, a) => b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height;
  assert.deepEqual(place(saved, [main, side]), { ...saved, height: heightFor(500) });
  const moved = place(saved, [main]);
  assert.ok(inside(moved, main)); assert.equal(moved.width, 500);
  assert.ok(inside(place(null, [main]), main));
  assert.ok(inside(place({ x: 'a' }, [main]), main));
  assert.ok(inside(place({ x: 1800, y: 900, width: 400 }, [main]), main)); // casi fuera
  assert.ok(inside(place({ x: 5000, y: 0, width: 3000 }, [main]), main)); // más grande que la pantalla
  assert.deepEqual(place({ x: 1700, y: 100, width: 400 }, [main, side]), { x: 1700, y: 100, width: 400, height: heightFor(400) }); // entre dos
});

test('puestos: final con resultado, y se sigue uno con partidas', async () => {
  const ev = [], L = createApi(path.join(tmp(), 'p.db'), e => ev.push(structuredClone(e)));
  const ids = [];
  for (const m of ['drawish', 'drawish']) ids.push((await L.api.addEngine(fake(m))).id);
  const t = L.api.createTournament({ name: 'P', engines: ids, format: 'roundrobin', gamesPerPair: 3, tc: { type: 'depth', n: 1 }, concurrency: 2, openings: { source: 'builtin' }, adj: { draw: true, drawFrom: 12, drawMoves: 2 } });
  L.api.startTournament(t);
  await L.runner.finished;
  const live = ev.filter(e => e.type === 'live').map(e => e.game), over = live.filter(g => g.result);
  assert.equal(over.length, 3);
  for (const g of over) {
    const saved = L.api.game(g.id);
    assert.deepEqual([g.result, g.reason, g.fen], [saved.result, saved.reason, saved.moves.at(-1).fen]);
    assert.ok(!live.slice(live.indexOf(g) + 1).some(x => x.id === g.id));
  }
  assert.deepEqual([...new Set(live.map(g => g.slot))].sort(), [0, 1]);
  assert.equal(ev.filter(e => e.type === 'idle').length, 2);
  assert.equal(ev.filter(e => e.type === 'follow')[0].slot, live[0].slot);
  await L.close();
});

test('motor mudo o inexistente: error claro', async () => {
  await assert.rejects(playGame({ white: { name: 'X', path: '/no/existe' }, black: fake('random'), tc: clock }), /X: No se encuentra/);
});

test('torneo completo, pausa, reanudación, PGN y persistencia', async () => {
  const file = path.join(tmp(), 't.db');
  const ev = [];
  let L = createApi(file, e => ev.push(e));
  const ids = [];
  for (const m of ['random', 'drawish', 'uno']) ids.push((await L.api.addEngine(fake(m))).id);
  assert.equal(L.api.engines()[0].available.length, 3);
  const t = L.api.createTournament({ name: 'Copa "A"', engines: ids, format: 'roundrobin', gamesPerPair: 4, tc: { type: 'movetime', ms: 50 }, concurrency: 3, openings: { source: 'builtin', random: true }, adj: {} });
  assert.equal(L.api.tournament(t).games.length, 12);
  L.api.startTournament(t);
  assert.throws(() => L.api.startTournament(t), /ya está/);
  while (L.api.tournament(t).games.filter(g => g.status === 'done').length < 3) await new Promise(r => setTimeout(r, 30));
  await L.api.stopTournament();
  let T = L.api.tournament(t);
  assert.ok(T.games.every(g => g.status !== 'playing'));
  await L.close();
  L = createApi(file, () => {});
  L.api.startTournament(t);
  await L.runner.finished;
  T = L.api.tournament(t);
  assert.equal(T.status, 'done');
  assert.equal(T.standings.reduce((s, r) => s + r.pts, 0), 12);
  // Cada par de partidas repite la apertura con colores cambiados, y su nombre se afina según lo jugado
  const [g0, g1] = [0, 1].map(i => L.api.game(T.games[i].id));
  assert.deepEqual(g0.opening, g1.opening);
  for (const g of [g0, g1]) assert.equal(g.opening_name, slow(g.moves.map(m => m.u)).name);
  assert.equal(T.games[0].white_id, T.games[1].black_id);
  for (const { id } of T.games) {
    const c = new Chess(); c.loadPgn(L.api.pgn(id));
    assert.equal(c.history().length, L.api.game(id).moves.length);
    assert.equal(c.fen(), L.api.game(id).moves.at(-1).fen);
  }
  assert.equal(L.api.games({ text: 'copa uno' }).total, 8);
  L.api.deleteTournament(t);
  assert.equal(L.api.games({}).total, 12);
  await L.close();
});
