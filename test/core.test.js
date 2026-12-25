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
    const opening = line.split(' '), seen = [];
    const r = await playGame({ white: fake('random'), black: fake('random'), fen, opening, tc: clock, adj: {}, signal: AbortSignal.timeout(400), onUpdate: s => seen.push({ ...s }) });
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
  // Cada par de partidas repite la apertura con colores cambiados
  assert.equal(T.games[0].opening_name, T.games[1].opening_name);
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
