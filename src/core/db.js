// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Un solo archivo SQLite con todo: motores, torneos y partidas.
const { DatabaseSync, backup } = require('node:sqlite');
const { recognize } = require('./names');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS engines(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, author TEXT, path TEXT NOT NULL, args TEXT NOT NULL DEFAULT '',
  options TEXT NOT NULL DEFAULT '{}', available TEXT NOT NULL DEFAULT '[]', deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS tournaments(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, config TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'paused', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS games(
  id INTEGER PRIMARY KEY, tournament_id INTEGER, tournament_name TEXT, round INTEGER, tc TEXT,
  white_id INTEGER, black_id INTEGER, white_name TEXT, black_name TEXT,
  fen TEXT, opening TEXT NOT NULL DEFAULT '[]', opening_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending', result TEXT, reason TEXT, moves TEXT, plies INTEGER, analysis TEXT,
  started INTEGER, finished INTEGER);
CREATE INDEX IF NOT EXISTS games_t ON games(tournament_id, status);
CREATE INDEX IF NOT EXISTS games_f ON games(status, finished);
`;

const J = (o, ...keys) => { if (o) for (const k of keys) if (typeof o[k] === 'string') o[k] = JSON.parse(o[k]); return o; };
// Para buscar sin fijarse en mayúsculas ni tildes: «dragon» encuentra «Dragón».
const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Cambios de la base entre versiones: MIGRATIONS[n] lleva de user_version n+1 a n+2. No se editan: se agregan.
const MIGRATIONS = [
  // 0.5.0: nombre de la apertura en las partidas jugadas que no lo tienen. No toca nada más.
  db => {
    const set = db.prepare('UPDATE games SET opening_name=? WHERE id=?');
    const rows = db.prepare("SELECT id, fen, moves FROM games WHERE status='done' AND COALESCE(opening_name,'')='' AND id>? ORDER BY id LIMIT 500");
    for (let last = 0, some; (some = rows.all(last)).length;) for (const g of some) {
      last = g.id;
      let known = null;
      try { known = recognize(JSON.parse(g.moves).map(m => m.u), g.fen); } catch {} // una partida ilegible se deja como está
      if (known) set.run(known.name, g.id);
    }
  },
];

const LITE = 'id,tournament_id,tournament_name,round,white_id,black_id,white_name,black_name,opening_name,status,result,reason,plies,started,finished';

class DB {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=3000;');
    this.db.exec(SCHEMA);
    this.db.function('plain', { deterministic: true }, plain);
    this._migrate();
    // Si la app se cerró a la fuerza, lo que estaba en juego se vuelve a jugar.
    this.db.exec(`UPDATE games SET status='pending', started=NULL WHERE status='playing';
                  UPDATE tournaments SET status='paused' WHERE status='running';`);
  }
  close() { this.db.close(); }
  /** Copia consistente en otro archivo, con la base abierta. Se comprueba antes de darla por buena. */
  async backup(file) {
    await backup(this.db, file);
    const copy = new DatabaseSync(file);
    try {
      copy.exec('PRAGMA journal_mode=DELETE'); // un solo archivo, sin -wal ni -shm
      if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('La copia de la base salió dañada. No se cambió nada.');
    } finally { copy.close(); }
  }
  // Todo o nada: si algo falla, la base queda como estaba. Una base de una versión posterior no se toca.
  _migrate() {
    const v = Math.max(1, this.db.prepare('PRAGMA user_version').get().user_version);
    this.db.exec('BEGIN');
    try {
      for (const step of MIGRATIONS.slice(v - 1)) step(this.db);
      this.db.exec(`PRAGMA user_version=${Math.max(v, MIGRATIONS.length + 1)}`);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  all(q, ...a) { return this.db.prepare(q).all(...a).map(r => ({ ...r })); }
  get(q, ...a) { const r = this.db.prepare(q).get(...a); return r && { ...r }; }
  run(q, ...a) { return this.db.prepare(q).run(...a); }

  engines() { return this.all('SELECT * FROM engines WHERE deleted=0 ORDER BY name COLLATE NOCASE').map(e => J(e, 'options', 'available')); }
  engine(id) { return J(this.get('SELECT * FROM engines WHERE id=?', id), 'options', 'available'); }
  saveEngine(e) {
    const v = [e.name, e.author || '', e.path, e.args || '', JSON.stringify(e.options || {}), JSON.stringify(e.available || [])];
    if (e.id) { this.run('UPDATE engines SET name=?,author=?,path=?,args=?,options=?,available=? WHERE id=?', ...v, e.id); return e.id; }
    return Number(this.run('INSERT INTO engines(name,author,path,args,options,available) VALUES(?,?,?,?,?,?)', ...v).lastInsertRowid);
  }
  deleteEngine(id) { this.run('UPDATE engines SET deleted=1 WHERE id=?', id); }

  createTournament(name, config, games) {
    this.db.exec('BEGIN');
    try {
      const id = Number(this.run('INSERT INTO tournaments(name,config,created) VALUES(?,?,?)', name, JSON.stringify(config), Date.now()).lastInsertRowid);
      const names = Object.fromEntries(config.engines.map(e => [e.id, e.name]));
      const st = this.db.prepare('INSERT INTO games(tournament_id,tournament_name,round,tc,white_id,black_id,white_name,black_name,fen,opening,opening_name) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
      for (const g of games) st.run(id, name, g.round, JSON.stringify(config.tc), g.white, g.black, names[g.white], names[g.black], g.opening.fen, JSON.stringify(g.opening.moves), g.opening.name);
      this.db.exec('COMMIT');
      return id;
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  tournaments() {
    return this.all(`SELECT t.*, COUNT(g.id) total, COALESCE(SUM(g.status='done'),0) done FROM tournaments t LEFT JOIN games g ON g.tournament_id=t.id GROUP BY t.id ORDER BY t.id DESC`).map(t => J(t, 'config'));
  }
  tournament(id) { return J(this.get('SELECT * FROM tournaments WHERE id=?', id), 'config'); }
  setStatus(id, s) { this.run('UPDATE tournaments SET status=? WHERE id=?', s, id); }
  // Borra el torneo, pero las partidas jugadas permanecen en la base.
  deleteTournament(id) {
    this.run("DELETE FROM games WHERE tournament_id=? AND status<>'done'", id);
    this.run('UPDATE games SET tournament_id=NULL WHERE tournament_id=?', id);
    this.run('DELETE FROM tournaments WHERE id=?', id);
  }

  tournamentGames(id) { return this.all(`SELECT ${LITE} FROM games WHERE tournament_id=? ORDER BY id`, id); }
  nextGame(tid) { return J(this.get("SELECT * FROM games WHERE tournament_id=? AND status='pending' ORDER BY id LIMIT 1", tid), 'opening', 'tc'); }
  startGame(id) { this.run("UPDATE games SET status='playing', started=? WHERE id=?", Date.now(), id); }
  resetGame(id) { this.run("UPDATE games SET status='pending', started=NULL WHERE id=?", id); }
  finishGame(id, r) {
    this.run("UPDATE games SET status='done',result=?,reason=?,moves=?,plies=?,finished=?,opening_name=? WHERE id=?", r.result, r.reason, JSON.stringify(r.moves), r.moves.length, Date.now(), r.opening, id);
  }
  game(id) { return J(this.get('SELECT * FROM games WHERE id=?', id), 'opening', 'moves', 'tc', 'analysis'); }
  deleteGame(id) { this.run("DELETE FROM games WHERE id=? AND status='done'", id); }
  saveAnalysis(id, a) { this.run('UPDATE games SET analysis=? WHERE id=?', JSON.stringify(a), id); }

  _where({ text, result, tournament } = {}) {
    const w = ["status='done'"], a = [];
    for (const t of (text || '').trim().split(/\s+/).filter(Boolean)) {
      w.push("instr(plain(white_name||' '||black_name||' '||COALESCE(opening_name,'')||' '||COALESCE(tournament_name,'')||' '||COALESCE(reason,'')), ?)>0");
      a.push(plain(t));
    }
    if (result) { w.push('result=?'); a.push(result); }
    if (tournament) { w.push('tournament_id=?'); a.push(tournament); }
    return [w.join(' AND '), a];
  }
  searchGames(f = {}) {
    const [w, a] = this._where(f);
    return {
      total: this.get(`SELECT COUNT(*) n FROM games WHERE ${w}`, ...a).n,
      games: this.all(`SELECT ${LITE} FROM games WHERE ${w} ORDER BY finished DESC, id DESC LIMIT ? OFFSET ?`, ...a, f.limit || 100, f.offset || 0),
    };
  }
  *eachGame(f = {}) {
    const [w, a] = this._where(f);
    for (const { id } of this.all(`SELECT id FROM games WHERE ${w} ORDER BY id`, ...a)) yield this.game(id);
  }
}
module.exports = { DB };
