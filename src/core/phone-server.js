// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// «Ver en el teléfono», lado del servidor: un hilo aparte que solo sabe leer. Abre la base en modo de solo lectura,
// entrega una lista cerrada de archivos y no recibe órdenes de la red: todo lo que no esté aquí abajo no existe.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createHash, timingSafeEqual } = require('node:crypto');
const { parentPort, workerData: cfg } = require('node:worker_threads');
const { standings } = require('./schedule');
const { replay } = require('./replay');

const CLIENTS = 12, PAGE = 100, BEAT = 4000, STUCK = 20000;

// ---------- archivos: nombre en la dirección → [tipo, dónde buscarlo, en orden]
const MIME = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png', svg: 'image/svg+xml', mp3: 'audio/mpeg' };
const FILES = new Map();
const add = (name, file = name) => FILES.set(name, [MIME[file.split('.').pop()], [path.join(cfg.ui, file)]]);
add('', 'phone.html');
for (const f of ['phone.css', 'phone.js', 'style.css', 'common.js', 'board.js', 'live.js', 'icon.png']) add(f);
for (const f of [...'wb'].flatMap(c => [...'KQRBNP'].map(p => `piezas/${c}${p}.svg`)).concat(['Move', 'Capture', 'Check', 'GenericNotify'].map(s => `sonidos/${s}.mp3`))) {
  add(f);
  if (cfg.personal) FILES.get(f)[1].unshift(path.join(cfg.personal, f)); // lo personal, si está, manda
}

const HEADERS = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const refuse = (res, status) => { res.writeHead(status, { ...HEADERS, 'content-length': 0, connection: 'close' }); res.end(); };
const reply = (res, type, body, extra) => { res.writeHead(200, { ...HEADERS, ...extra, 'content-type': type, 'content-length': Buffer.byteLength(body) }); res.end(body); };

// ---------- datos: siempre campos elegidos uno a uno, nunca filas enteras
const db = new DatabaseSync(cfg.file, { readOnly: true });
db.exec('PRAGMA busy_timeout=2000');
const tcOf = ({ type, base, inc, ms, n }) => ({ type, base, inc, ms, n });
let cache = new Map(); // torneo → respuesta, mientras no cambie nada y haya alguien mirando
function tournaments() {
  return db.prepare("SELECT t.id, t.name, t.status, COUNT(g.id) total, COALESCE(SUM(g.status='done'),0) done FROM tournaments t LEFT JOIN games g ON g.tournament_id=t.id GROUP BY t.id ORDER BY t.status='running' DESC, t.id DESC LIMIT 200").all();
}
const gamesOf = (id, offset) => db.prepare("SELECT id, white_name white, black_name black, result, reason, opening_name opening, plies, round, finished FROM games WHERE tournament_id=? AND status='done' ORDER BY finished DESC, id DESC LIMIT ? OFFSET ?").all(id, PAGE, offset);
function tournament(id) {
  const t = db.prepare('SELECT name, status, config FROM tournaments WHERE id=?').get(id);
  if (!t) return null;
  const c = JSON.parse(t.config), rows = db.prepare('SELECT white_id, black_id, status, result FROM games WHERE tournament_id=?').all(id);
  return {
    id, name: t.name, status: t.status, format: c.format, tc: tcOf(c.tc), total: rows.length, done: rows.filter(g => g.status === 'done').length,
    standings: standings(c.engines, rows).map(({ name, pts, n, w, d, l, pct, elo, err }) => ({ name, pts, n, w, d, l, pct, elo, err })), games: gamesOf(id, 0),
  };
}
function game(id) {
  const g = db.prepare("SELECT * FROM games WHERE id=? AND status='done'").get(id);
  if (!g) return null;
  const { start, moves } = replay({ ...g, moves: JSON.parse(g.moves || '[]') });
  return {
    id, white: g.white_name, black: g.black_name, result: g.result, reason: g.reason, opening: g.opening_name, tournament: g.tournament_name, round: g.round, tc: tcOf(JSON.parse(g.tc || '{}')), finished: g.finished,
    start, moves: moves.map(({ u, san, fen, check, opening, book, cp, mate, d, clk }) => ({ u, san, fen, check, opening, book, cp, mate, d, clk })),
  };
}
const DATA = [
  [/^datos\/torneos$/, tournaments],
  [/^datos\/torneo\/(\d{1,9})$/, id => {
    if (!clients.size) return tournament(id);
    if (!cache.has(id)) cache.set(id, tournament(id));
    return cache.get(id);
  }],
  [/^datos\/torneo\/(\d{1,9})\/(\d{1,7})$/, gamesOf],
  [/^datos\/partida\/(\d{1,9})$/, game],
];

// ---------- quién puede entrar
const digest = s => createHash('sha256').update(s).digest();
let key = digest(cfg.key), host = '';
async function handle(req, res) {
  if (req.headers.host !== host) return refuse(res, 403); // otro nombre que apunte aquí no sirve
  const m = /^\/([\w-]{32})\/(.*)$/.exec(req.url);
  if (!m || !timingSafeEqual(digest(m[1]), key)) return refuse(res, 404);
  if (req.method !== 'GET') return refuse(res, 405);
  // La dirección se compara tal cual llega, sin decodificar ni juntar rutas.
  const f = FILES.get(m[2]);
  if (f) {
    for (const file of f[1]) {
      let body;
      try { body = await fs.promises.readFile(file); } catch { continue; }
      return reply(res, f[0], body, m[2].includes('/') ? { 'cache-control': 'private, max-age=3600' } : null);
    }
    return refuse(res, 404);
  }
  if (m[2] === 'vivo') return watch(res);
  for (const [re, get] of DATA) {
    const a = re.exec(m[2]);
    if (!a) continue;
    const r = get(...a.slice(1).map(Number));
    return r ? reply(res, 'application/json; charset=utf-8', JSON.stringify(r)) : refuse(res, 404);
  }
  refuse(res, 404);
}

// ---------- en vivo: eventos del servidor (SSE), que solo van hacia el teléfono
const slots = new Map(); // puesto → { cur, over, idle }: la partida en juego, la última terminada y si ya no tendrá más
const clients = new Set();
let ready = false; // hasta recibir de la app lo que está en juego
const KEYS = ['tid', 'slot', 'round', 'white', 'black', 'opening', 'tcType', 'start', 'fen', 'last', 'turn', 'turnAt', 'by', 'check', 'clock', 'info', 'result', 'reason', 'overAt'];

function watch(res) {
  if (clients.size >= CLIENTS) return refuse(res, 503);
  res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream; charset=utf-8' });
  res.flushHeaders();
  const c = { res, sent: new Map(), stuck: 0, changed: false, hello: false };
  clients.add(c);
  // Si el teléfono no alcanza a recibir, no se acumula nada: al ponerse al día recibe solo lo más reciente.
  res.on('drain', () => { c.stuck = 0; sync(c); if (c.changed) { c.changed = false; write(c, 'cambio', {}); } });
  res.on('close', () => { clients.delete(c); count(); });
  if (clients.size === 1) { ready = false; slots.clear(); cache.clear(); }
  count();
  if (ready) sync(c);
}
const count = () => parentPort.postMessage({ t: 'watching', n: clients.size });
function write(c, event, data) {
  if (!c.res.write(`event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`)) c.stuck ||= Date.now();
}
// Lo que cambió en una partida respecto de lo último que recibió este teléfono.
function patch(c, s) {
  const old = c.sent.get(s.slot), same = old?.id === s.id, out = [`"id":${s.id}`];
  for (const k of KEYS) if (s.parts[k] !== undefined && !(same && old.parts[k] === s.parts[k])) out.push(`"${k}":${s.parts[k]}`);
  const from = same ? old.n : 0;
  if (!same || s.san.length > from) out.push(`"from":${from},"san":${JSON.stringify(s.san.slice(from))}`);
  c.sent.set(s.slot, { id: s.id, parts: s.parts, n: s.san.length });
  return out.length > 1 ? `{${out.join()}}` : null;
}
function sync(c) {
  if (c.stuck || !ready) return;
  const set = [], live = [];
  let ended = false;
  for (const [slot, { cur, over, idle }] of slots) {
    if (!idle) live.push(slot);
    if (over && c.sent.get(slot)?.id === over.id) set.push(patch(c, over));
    if (cur) set.push(patch(c, cur));
  }
  for (const slot of c.sent.keys()) if (!live.includes(slot)) { c.sent.delete(slot); ended = true; }
  const some = set.filter(Boolean);
  if (some.length || ended || !c.hello) write(c, 'vivo', `{"now":${Date.now()},"live":${JSON.stringify(live)},"set":[${some.join()}]}`);
  c.hello = true;
}
function update({ first, slots: list }) {
  if (first) { slots.clear(); ready = true; }
  for (const { slot, states, idle } of list) {
    const r = slots.get(slot) || {};
    slots.set(slot, r);
    for (const { from, san, ...s } of states) {
      const prev = r.cur?.id === s.id ? r.cur : null;
      const next = { id: s.id, slot, san: prev ? [...prev.san.slice(0, from), ...san] : san, parts: Object.fromEntries(KEYS.map(k => [k, JSON.stringify(s[k])])) };
      if (s.result) { r.over = next; r.cur = null; } else r.cur = next;
    }
    r.idle = idle;
    if (idle) r.cur = null;
  }
  for (const c of clients) sync(c);
}
const beat = setInterval(() => {
  for (const c of clients) if (!c.stuck) write(c, 'pulso', { now: Date.now() }); else if (Date.now() - c.stuck > STUCK) c.res.destroy();
}, BEAT);

// ---------- marcha
const server = http.createServer({ maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 10000, keepAliveTimeout: 5000, connectionsCheckingInterval: 2000 }, (req, res) => {
  handle(req, res).catch(() => { if (res.headersSent) res.destroy(); else refuse(res, 500); });
});
server.maxConnections = 100;
server.on('clientError', (_, socket) => socket.destroy());
server.once('error', e => { parentPort.postMessage({ t: 'error', code: e.code }); close(); });
server.listen({ host: cfg.address, port: cfg.port, exclusive: true }, () => {
  const { port } = server.address();
  host = port === 80 ? cfg.address : `${cfg.address}:${port}`;
  parentPort.postMessage({ t: 'open', port });
});
function close() {
  clearInterval(beat);
  if (server.listening) server.close();
  server.closeAllConnections();
  db.close();
  parentPort.close();
}
parentPort.on('message', m => {
  if (m.t === 'live') update(m);
  else if (m.t === 'changed') { cache.clear(); for (const c of clients) if (c.stuck) c.changed = true; else write(c, 'cambio', {}); }
  else if (m.t === 'key') { key = digest(m.key); server.closeAllConnections(); }
  else if (m.t === 'close') close();
});
