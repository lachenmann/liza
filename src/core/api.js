// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Todo lo que la interfaz puede pedir. Sin dependencia de Electron, para poder probarlo.
const os = require('node:os'), path = require('node:path');
const { DB } = require('./db');
const { Runner } = require('./runner');
const { Analyzer } = require('./analysis');
const { probe } = require('./engine');
const { schedule, standings, pairings, cycles } = require('./schedule');
const { replay } = require('./replay');
const { Phone } = require('./phone');
const { Settings } = require('./settings');
const { Updates } = require('./updates');
const openings = require('./openings');
const themes = require('./themes');
const { toPgn } = require('./pgn');
const names = require('./names');

const int = (v, lo, hi, what) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${what}: debe estar entre ${lo} y ${hi}.`);
  return n;
};

function cleanTc(tc) {
  if (tc.type === 'clock') return { type: 'clock', base: int(tc.base, 100, 36e6, 'Tiempo base (ms)'), inc: int(tc.inc, 0, 36e5, 'Incremento (ms)') };
  if (tc.type === 'movetime') return { type: 'movetime', ms: int(tc.ms, 10, 36e5, 'Tiempo por jugada (ms)') };
  if (tc.type === 'depth') return { type: 'depth', n: int(tc.n, 1, 100, 'Profundidad') };
  if (tc.type === 'nodes') return { type: 'nodes', n: int(tc.n, 1, 1e12, 'Nodos') };
  throw new Error('Control de tiempo desconocido.');
}

// phone: { personal } y, en las pruebas, { addresses, route, port }: ver phone.js.
// updates: { version, where, quit } y, en las pruebas, { source, now, free, install }: ver updates.js.
function createApi(file, emit, { phone: phoneOptions, updates: updateOptions } = {}) {
  names.load(); // ahora, y no en medio de una partida
  const db = new DB(file);
  const runner = new Runner(db);
  const analyzer = new Analyzer(emit);
  const settings = new Settings(path.join(path.dirname(file), 'ajustes.json'));
  const phone = new Phone({ settings, ...phoneOptions, runner, file, onChange: () => emit({ type: 'phone' }), onProblem: message => emit({ type: 'problem', message }) });
  const updates = new Updates({ version: require('../../package.json').version, source: require('./update-source'), ...updateOptions, data: path.dirname(file), settings, runner, backup: to => db.backup(to), onChange: () => emit({ type: 'update' }) });
  // Qué puesto se sigue: es el tablero que suena y el que muestra el mini tablero. Se decide aquí
  // para que las dos ventanas coincidan. Si el puesto se queda sin partidas, pasa al primero que siga.
  const active = new Set();
  let follow = null, leaving = null;
  const setFollow = slot => { clearTimeout(leaving); leaving = null; if (slot !== follow) { follow = slot; emit({ type: 'follow', slot }); } };
  runner.on('live', game => {
    active.add(game.slot);
    if (!active.has(follow) && !leaving) setFollow(game.slot);
    emit({ type: 'live', game });
  });
  runner.on('idle', (tid, slot) => {
    active.delete(slot);
    emit({ type: 'idle', tid, slot });
    // La espera deja ver la posición final (ver HOLD en src/ui/live.js).
    if (slot === follow && !leaving) leaving = setTimeout(() => { leaving = null; if (!active.has(follow) && active.size) setFollow(Math.min(...active)); }, 2000);
  });
  runner.on('changed', tid => emit({ type: 'changed', tid }));
  runner.on('problem', message => emit({ type: 'problem', message }));

  const api = {
    system: () => ({ cores: os.cpus().length, openings: openings.BUILTIN.length, running: runner.tid }),

    themes: () => themes.themes(),
    ownTheme: text => themes.own(text),
    // Variantes conocidas de los temas elegidos, aperturas distintas que dan y temas que no tienen ninguna.
    themeCount: chosen => {
      const some = chosen.filter(t => themes.linesOf(themes.parse(t.moves).key).length);
      return { known: some.length ? themes.openingsFor({ themes: some }).length : 0, n: themes.openingsFor({ themes: chosen }).length, none: chosen.filter(t => !some.includes(t)).map(t => t.name) };
    },

    engines: () => db.engines(),
    addEngine: async ({ path, args = '' }) => {
      const p = await probe({ path, args });
      const taken = new Set(db.engines().map(e => e.name));
      let name = p.name;
      for (let i = 2; taken.has(name); i++) name = `${p.name} (${i})`;
      const id = db.saveEngine({ name, author: p.author, path, args, available: p.options });
      return db.engine(id);
    },
    saveEngine: e => {
      const old = db.engine(e.id);
      if (!e.name?.trim()) throw new Error('El motor necesita un nombre.');
      if (db.engines().some(x => x.id !== e.id && x.name === e.name.trim())) throw new Error('Ya hay un motor con ese nombre.');
      db.saveEngine({ ...old, name: e.name.trim(), args: e.args ?? old.args, options: e.options ?? old.options });
    },
    duplicateEngine: id => {
      const e = db.engine(id);
      const taken = new Set(db.engines().map(x => x.name));
      let name; let i = 2;
      do name = `${e.name} (${i++})`; while (taken.has(name));
      return db.saveEngine({ ...e, id: null, name });
    },
    deleteEngine: id => db.deleteEngine(id),

    tournaments: () => db.tournaments().map(({ config, ...t }) => {
      const s = standings(config.engines, db.tournamentGames(t.id));
      return { ...t, engines: config.engines.length, tc: config.tc, leader: s[0]?.n ? s[0].name : null };
    }),
    createTournament: c => {
      const all = Object.fromEntries(db.engines().map(e => [e.id, e]));
      const ids = [...new Set(c.engines)].filter(i => all[i]);
      if (ids.length < 2) throw new Error('Elige al menos dos motores.');
      const gamesPerPair = int(c.gamesPerPair, 1, 10000, 'Partidas por pareja');
      const pairs = pairings({ format: c.format, engines: ids });
      if (pairs * gamesPerPair > 100000) throw new Error('Son más de 100.000 partidas. Reduce la cantidad.');
      if (c.format === 'gauntlet' && !ids.includes(c.challenger)) throw new Error('Elige el motor desafiante.');
      const config = {
        format: c.format === 'gauntlet' ? 'gauntlet' : 'roundrobin', challenger: c.challenger, gamesPerPair,
        // Copia de los motores tal como están hoy: cambiarlos después no altera este torneo.
        engines: ids.map(i => { const { id, name, path, args, options } = all[i]; return { id, name, path, args, options }; }),
        tc: cleanTc(c.tc), concurrency: int(c.concurrency, 1, 256, 'Partidas simultáneas'), margin: int(c.margin ?? 100, 0, 10000, 'Margen (ms)'),
        openings: { source: c.openings.source, file: c.openings.file, random: !!c.openings.random, plies: c.openings.source === 'file' ? int(c.openings.plies ?? 16, 1, 60, 'Medias jugadas de apertura') : undefined,
          ...(c.openings.source === 'theme' && { mode: c.openings.mode === 'base' ? 'base' : 'lines', themes: (c.openings.themes || []).map(({ name, moves }) => ({ name, moves })) }) },
        adj: {
          draw: !!c.adj.draw, drawFrom: int(c.adj.drawFrom ?? 40, 1, 500, 'Tablas desde la jugada'), drawMoves: int(c.adj.drawMoves ?? 8, 1, 100, 'Jugadas de tablas'), drawCp: int(c.adj.drawCp ?? 10, 0, 200, 'Umbral de tablas'),
          resign: !!c.adj.resign, resignMoves: int(c.adj.resignMoves ?? 4, 1, 100, 'Jugadas de ventaja'), resignCp: int(c.adj.resignCp ?? 1000, 100, 10000, 'Umbral de ventaja'),
        },
      };
      if (config.openings.source === 'file' && !config.openings.file) throw new Error('Elige el archivo de aperturas.');
      const list = openings.load(config.openings, pairs * cycles(gamesPerPair));
      return db.createTournament(c.name?.trim() || 'Torneo', config, schedule({ ...config, engines: ids }, list));
    },
    tournament: id => {
      const t = db.tournament(id);
      if (!t) return null;
      const games = db.tournamentGames(id);
      return { ...t, games, standings: standings(t.config.engines, games), live: runner.tid === id ? [...runner.live.values()] : [], follow, pausing: runner.tid === id && runner.pausing, busy: runner.running && runner.tid !== id };
    },
    live: () => ({ follow, games: [...runner.live.values()] }),
    follow: slot => { if (active.has(slot)) setFollow(slot); },
    startTournament: id => { if (updates.phase === 'installing') throw new Error('Liza Chess se está actualizando y va a cerrarse.'); runner.start(id).catch(e => emit({ type: 'problem', message: e.message })); },
    pauseTournament: () => runner.pause(),
    stopTournament: () => runner.stop(),
    deleteTournament: async id => { if (runner.tid === id) await runner.stop(); db.deleteTournament(id); phone.changed(); },

    games: f => db.searchGames(f),
    game: id => {
      const g = db.game(id);
      if (!g) return null;
      return { ...g, ...replay(g) };
    },
    deleteGame: id => { db.deleteGame(id); phone.changed(); },
    pgn: id => toPgn(db.game(id)),

    analyze: (engineId, fen) => analyzer.position(db.engine(engineId), fen),
    analyzeStop: () => analyzer.stop(),
    analyzeGame: async (engineId, id, ms) => {
      const a = await analyzer.game(db.engine(engineId), db.game(id), int(ms, 10, 600000, 'Tiempo por posición (ms)'), (done, total) => emit({ type: 'analysis', id, done, total }));
      if (a) db.saveAnalysis(id, a);
      return a;
    },
    analyzeGameStop: () => analyzer.cancelGame?.(),

    updates: () => updates.state(),
    updatesReady: () => { updates.ready(); },
    updatesCheck: () => updates.check({ manual: true }),
    updatesAuto: on => updates.setAuto(on),
    updateStart: () => { updates.start(); },
    updateCancel: () => updates.cancel(),
    updateHide: () => updates.hide(),

    phone: () => phone.state(),
    phoneSet: ({ on, address }) => phone.set({ on: !!on, address }),
    phoneRenew: () => phone.renew(),
  };
  return { api, db, runner, phone, updates, async close() { clearTimeout(leaving); updates.close(); await phone.stop(); analyzer.stop(); analyzer.cancelGame?.(); await runner.stop(); db.close(); } };
}
module.exports = { createApi };
