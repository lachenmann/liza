// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// «Ver en el teléfono»: qué entrega, a quién, y que no estorbe.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http'), net = require('node:net'), path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { EventEmitter, once } = require('node:events');
const { createApi } = require('../src/core/api');
const { DB } = require('../src/core/db');
const { Phone } = require('../src/core/phone');
const { lanAddresses, routeAddress } = require('../src/core/network');
const { Settings } = require('../src/core/settings');
const { qr } = require('../src/core/qr');

const HERE = '127.0.0.1', wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { const r = await f(); if (r) return r; await wait(20); } assert.fail(`no ocurrió: ${what}`); };
const options = { addresses: () => [{ name: 'prueba', address: HERE }], port: 0 };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'liza-'));

// Petición tal cual, sin que el cliente arregle la ruta.
function ask(url, rel = '', { method = 'GET', headers = {}, raw, body } = {}) {
  const u = new URL(url);
  return new Promise((ok, no) => {
    const req = http.request({ host: u.hostname, port: u.port, path: raw ?? u.pathname + rel, method, headers, agent: false }, res => {
      const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on('error', no); req.end(body);
  });
}
// Un teléfono: junta los eventos que recibe.
function watch(url) {
  const c = { events: [], closed: false, bytes: 0 };
  c.req = http.get(`${url}vivo`, { agent: false }, res => {
    c.res = res; let buf = '';
    res.setEncoding('utf8');
    res.on('data', d => { c.bytes += d.length; buf += d; for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) { const m = /^event: (.*)\ndata: (.*)$/s.exec(buf.slice(0, i)); c.events.push({ type: m[1], at: Date.now(), ...JSON.parse(m[2]) }); } });
    res.on('close', () => { c.closed = true; });
  });
  c.req.on('error', () => { c.closed = true; });
  c.live = () => c.events.filter(e => e.type === 'vivo');
  return c;
}
const SECRET = 'ruta-secreta-del-motor';
// Un torneo de verdad, ya jugado, con motores cuya configuración no debe verse.
async function played({ modes = ['winner', 'loser'], games = 2, adj = true } = {}) {
  const dir = tmp(), file = path.join(dir, 'liza.db'), personal = path.join(dir, 'personal');
  const app = createApi(file, () => {}, { phone: { ...options, personal } });
  const exe = path.join(dir, `${SECRET}.js`);
  fs.copyFileSync(path.join(__dirname, 'fake-engine.js'), exe);
  fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  const ids = modes.map(m => app.db.saveEngine({ name: m, author: '', path: process.execPath, args: `"${exe}" ${m}`, options: { Hash: '77' }, available: [] }));
  const id = app.api.createTournament({ name: 'Prueba', engines: ids, format: 'roundrobin', gamesPerPair: games, tc: { type: 'movetime', ms: 50 }, concurrency: 2, openings: { source: 'builtin' }, adj: { draw: adj, resign: adj } });
  return { app, dir, file, personal, id };
}

test('QR: tamaño, esquinas y un código conocido', () => {
  // Contrastado al escribirlo con dos bibliotecas y con el lector de macOS; aquí se vigila que no cambie.
  const m = qr('http://192.168.1.23:8717/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/');
  assert.equal(m.length, 33);
  for (const [r, c] of [[0, 0], [0, 26], [26, 0]]) assert.deepEqual([0, 1, 2, 3].map(i => m[r + i].slice(c, c + 7).join('')), ['1111111', '1000001', '1011101', '1011101']);
  assert.equal(require('node:crypto').createHash('sha256').update(m.flat().join('')).digest('hex').slice(0, 16), '51b10a683a9f4a83');
  assert.throws(() => qr('x'.repeat(200)));
});

test('redes: solo direcciones locales, con la wifi primero', () => {
  const a = (address, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.deepEqual(lanAddresses({ lo0: a('127.0.0.1', true), 'vEthernet (WSL)': a('172.20.0.1'), eth0: a('10.0.0.5'), 'Wi-Fi': a('192.168.1.9'), pub: a('8.8.8.8') }).map(x => x.address), ['192.168.1.9', '10.0.0.5', '172.20.0.1']);
});

const nic = (address, mac = '3c:7c:3f:00:00:01', netmask = '255.255.255.0') => [{ family: 'IPv6', address: 'fe80::1', mac, internal: false }, { family: 'IPv4', address, mac, netmask, internal: false }];
// El PC de Alevi: «Ethernet 2» es de VirtualBox y «Ethernet 3», la de verdad.
const PC = { 'Ethernet 2': nic('192.168.56.1', '0a:00:27:00:00:0b'), 'Ethernet 3': nic('192.168.1.3'), 'vEthernet (WSL (Hyper-V firewall))': nic('172.28.112.1', '00:15:5d:8a:01:02', '255.255.240.0') };
const show = l => l.map(a => `${a.name.split(' (')[0]}${a.virtual ? ' virtual' : ''}`);

test('redes: la de salida primero, y las virtuales al final aunque el nombre no lo diga', () => {
  const good = ['Ethernet 3', 'Ethernet 2 virtual', 'vEthernet virtual'];
  assert.deepEqual(show(lanAddresses(PC, '192.168.1.3')), good);
  // Sin conexión, o con una VPN de salida: el orden de siempre, con lo virtual al final
  assert.deepEqual(show(lanAddresses(PC, null)), good);
  const vpn = { NordLynx: nic('10.5.0.2', '00:00:00:00:00:00', '255.255.0.0'), ...PC };
  assert.deepEqual(show(lanAddresses(vpn, '10.5.0.2')), ['Ethernet 3', 'NordLynx virtual', 'Ethernet 2 virtual', 'vEthernet virtual']);
  // Una VPN de nombre cualquiera se nota en que no tiene MAC, es de un solo equipo o usa un adaptador TAP
  for (const n of [nic('10.9.0.2', '00:00:00:00:00:00'), nic('10.9.0.2', undefined, '255.255.255.255'), nic('10.9.0.2', '00:ff:12:34:56:78')])
    assert.deepEqual(show(lanAddresses({ Trabajo: n, 'Ethernet 3': nic('192.168.1.3') }, '10.9.0.2')), ['Ethernet 3', 'Trabajo virtual']);
  // Solo por el rango, y solo por la MAC
  assert.deepEqual(show(lanAddresses({ A: nic('192.168.56.1'), B: nic('10.0.0.1', '00:50:56:c0:00:08'), C: nic('192.168.0.9') })), ['C', 'A virtual', 'B virtual']);
  // Si de verdad se sale por ahí, es la red: un conmutador externo de Hyper-V, o Liza Chess dentro de una máquina virtual
  assert.deepEqual(show(lanAddresses({ 'vEthernet (Externo)': nic('192.168.1.3', '00:15:5d:00:00:01'), 'Wi-Fi': nic('192.168.1.8') }, '192.168.1.3')), ['vEthernet', 'Wi-Fi']);
  // La salida gana a la wifi
  assert.equal(lanAddresses({ 'Wi-Fi': nic('192.168.1.8'), Ethernet: nic('192.168.1.3') }, '192.168.1.3')[0].name, 'Ethernet');
  assert.deepEqual(lanAddresses({}, null), []);
});

test('redes: averiguar la salida no falla aunque no la haya', async () => {
  const own = Object.values(os.networkInterfaces()).flat().map(a => a.address), out = await routeAddress();
  assert.ok(out === null || own.includes(out), out);
  assert.equal(await routeAddress('no es una dirección'), null);
});

test('teléfono: recuerda la red elegida, ofrece ayuda si nadie llega y vive sin conexión', async t => {
  const dir = tmp(), file = path.join(dir, 'liza.db'), saved = path.join(dir, 'ajustes.json'); new DB(file).close();
  const keep = new DB(file); let nets = PC, out = '192.168.1.3';
  const make = (extra = {}) => new Phone({ runner: Object.assign(new EventEmitter(), { live: new Map() }), file, port: 0, settings: new Settings(saved), addresses: r => lanAddresses(nets, r), route: async () => out, ...extra });
  const a = make(); await a.set({ on: false });
  assert.equal(a.state().chosen, '192.168.1.3');
  await a.set({ on: false, address: '172.28.112.1' });
  // Otro día, con otra dirección en esa misma red
  nets = { ...PC, 'vEthernet (WSL (Hyper-V firewall))': nic('172.30.0.1', '00:15:5d:8a:01:02') };
  const b = make(); await b.set({ on: false });
  assert.equal(b.state().chosen, '172.30.0.1');
  // Si esa red ya no está, vuelve a la de salida, sin olvidarla
  nets = { 'Ethernet 2': PC['Ethernet 2'], 'Ethernet 3': PC['Ethernet 3'] };
  const c = make(); await c.set({ on: false });
  assert.equal(c.state().chosen, '192.168.1.3');
  assert.match(JSON.parse(fs.readFileSync(saved, 'utf8')).network, /WSL/);
  // Sin red
  nets = {}; out = null;
  const d = make();
  await assert.rejects(d.set({ on: true }), /no está conectado/);
  assert.deepEqual([d.state().addresses, d.state().on, d.state().lonely], [[], false, false]);

  // La ayuda aparece al rato, se va cuando alguien llega y no vuelve
  const e = make({ ...options, lonely: 600 });
  t.after(async () => { await e.stop(); keep.close(); });
  const { url } = await e.set({ on: true });
  assert.equal(e.state().lonely, false);
  await until(() => e.state().lonely, 'la ayuda');
  const w = watch(url);
  await until(() => e.state().watching === 1, 'alguien mirando');
  assert.equal(e.state().lonely, false);
  w.req.destroy();
  await until(() => e.state().watching === 0, 'nadie mirando');
  assert.equal(e.state().lonely, false);
});

test('teléfono: nada sin clave, solo lectura, lista cerrada y sin datos de más', async t => {
  const { app, dir, personal, id } = await played();
  t.after(() => app.close());
  assert.equal(app.api.phone().on, false, 'viene apagado');
  await app.api.startTournament(id); await app.runner.finished;
  fs.mkdirSync(path.join(personal, 'piezas'), { recursive: true });
  fs.writeFileSync(path.join(personal, 'piezas', 'wK.svg'), '<svg>mía</svg>');
  fs.writeFileSync(path.join(personal, 'secreto.txt'), 'no');
  const { url } = await app.api.phoneSet({ on: true }), { host, port, pathname } = new URL(url), key = pathname.slice(1, -1);
  assert.match(key, /^[\w-]{32}$/);

  // Clave ausente o equivocada
  const wrong = (key[0] === 'A' ? 'B' : 'A') + key.slice(1);
  for (const raw of ['/', '/phone.js', '/datos/torneos', '/vivo', `/${wrong}/`, `/${wrong}/datos/torneos`, `/${wrong}/vivo`, `/${key.slice(0, -1)}/`, `/${key}`, `/?${key}`]) {
    const r = await ask(url, '', { raw });
    assert.equal(r.status, 404, raw); assert.equal(r.body.length, 0, raw);
  }
  // Host ajeno: ni con la clave correcta
  for (const h of ['malo.example', `malo.example:${port}`, `localhost:${port}`, HERE]) { const r = await ask(url, '', { headers: { host: h } }); assert.ok(r.status === 403 || r.status === 400, h); assert.equal(r.body.length, 0); }
  // Escritura
  const before = JSON.stringify([app.api.tournaments(), app.api.games({})]);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) for (const rel of ['', 'datos/torneos', `datos/torneo/${id}`, 'datos/partida/1', 'vivo'])
    assert.equal((await ask(url, rel, { method, body: ['POST', 'PUT', 'PATCH'].includes(method) ? '{"on":false}' : undefined })).status, 405, `${method} ${rel}`);
  for (const rel of ['api', 'pauseTournament', `datos/torneo/${id}/borrar`, `datos/torneo/${id}?borrar=1`, 'datos/motores', 'datos/partida/99999', 'datos/partida/1;DROP%20TABLE%20games', 'datos/torneo/-1']) assert.equal((await ask(url, rel)).status, 404, rel);
  assert.equal(JSON.stringify([app.api.tournaments(), app.api.games({})]), before);
  // Salir de la carpeta
  for (const rel of ['../core/api.js', '..%2fcore%2fapi.js', '%2e%2e/main.js', 'piezas/../../main.js', 'piezas/..%5c..%5cmain.js', 'piezas/../secreto.txt', '../secreto.txt', '/etc/passwd', '//etc/passwd', 'app.js', 'index.html', 'liza.db', 'piezas/', 'piezas/wK.svg%00', 'sonidos/standard.mp3', 'constructor', '__proto__'])
    assert.equal((await ask(url, rel)).status, 404, rel);
  // Lo que sí se entrega
  for (const f of ['', 'phone.js', 'phone.css', 'style.css', 'common.js', 'board.js', 'live.js', 'icon.png', 'piezas/bQ.svg', 'sonidos/Move.mp3']) { const r = await ask(url, f); assert.equal(r.status, 200, f); assert.ok(r.body.length, f); assert.match(r.headers['content-security-policy'], /default-src 'none'/); assert.equal(r.headers['access-control-allow-origin'], undefined); }
  assert.equal(String((await ask(url, 'piezas/wK.svg')).body), '<svg>mía</svg>', 'manda la pieza personal');

  // Datos: completos para mirar, sin rutas ni configuración
  const json = async rel => { const r = await ask(url, rel); assert.equal(r.status, 200, rel); for (const s of [SECRET, dir, process.execPath, JSON.stringify(process.execPath).slice(1, -1), 'options', 'Hash', '"args"', '"path"', 'config']) assert.ok(!String(r.body).includes(s), `${rel} muestra «${s}»`); return JSON.parse(r.body); };
  assert.deepEqual((await json('datos/torneos')).map(x => [x.name, x.status, x.done]), [['Prueba', 'done', 2]]);
  const all = await json(`datos/torneo/${id}`);
  assert.deepEqual(all.standings.map(s => [s.name, s.pts]), app.api.tournament(id).standings.map(s => [s.name, s.pts]));
  assert.equal(all.games.length, 2);
  assert.deepEqual(await json(`datos/torneo/${id}/2`), []);
  const g = await json(`datos/partida/${all.games[0].id}`), own = app.api.game(all.games[0].id);
  assert.deepEqual(g.moves.map(m => [m.san, m.fen, m.opening]), own.moves.map(m => [m.san, m.fen, m.opening]));
});

test('teléfono: en vivo, renovar la clave, reconectar y apagar', async t => {
  // Muchas partidas y sin adjudicar: tiene que haber juego hasta que se detenga, no milisegundos.
  const { app, id } = await played({ modes: ['random', 'random'], games: 400, adj: false });
  t.after(() => app.close());
  const { url } = await app.api.phoneSet({ on: true });
  const a = watch(url);
  await until(() => app.api.phone().watching === 1 && a.live().length, 'primer mensaje');
  app.api.startTournament(id);
  await until(() => a.live().some(e => e.set.some(s => s.san?.length)), 'jugadas en vivo');
  await until(() => a.events.some(e => e.type === 'cambio'), 'aviso de cambios');
  assert.ok(!JSON.stringify(a.events).includes(SECRET));

  // Renovar: lo anterior deja de servir y quien mira queda fuera
  const next = (await app.api.phoneRenew()).url;
  assert.notEqual(next, url);
  await until(() => a.closed, 'desconexión al renovar');
  assert.equal((await ask(url, 'datos/torneos')).status, 404);
  await until(() => app.api.phone().watching === 0, 'nadie mirando');

  // Reconectar: el primer mensaje trae todo de nuevo
  const b = watch(next);
  await until(() => b.live().some(e => e.set.some(s => s.san?.length)), 'reconexión');
  await app.api.stopTournament();
  await until(() => b.live().at(-1).live.length === 0, 'fin de los puestos');

  // Apagado limpio: corta, libera el puerto y no deja el hilo
  const { hostname, port } = new URL(next);
  const off = await app.api.phoneSet({ on: false });
  assert.deepEqual([off.on, off.url, off.qr, off.watching], [false, null, null, 0]);
  await until(() => b.closed, 'corte al apagar');
  const free = net.createServer().listen(+port, hostname); await once(free, 'listening'); free.close(); await once(free, 'close');
  // Se puede volver a encender, y cerrar Liza lo apaga
  const again = (await app.api.phoneSet({ on: true })).url, c = watch(again);
  await until(() => c.live().length, 'vuelve a servir');
  await app.phone.stop();
  await until(() => c.closed, 'corte al cerrar');
  await assert.rejects(ask(again), /ECONNREFUSED/);
  await assert.rejects(app.api.phoneSet({ on: true, address: '203.0.113.7' }), /ya no está disponible/);
});

test('teléfono: máximo de actualizaciones, solo cambios, y uno lento no frena', async t => {
  const dir = tmp(), file = path.join(dir, 'liza.db'); new DB(file).close();
  const keep = new DB(file), runner = Object.assign(new EventEmitter(), { live: new Map() });
  const phone = new Phone({ ...options, runner, file });
  t.after(async () => { await phone.stop(); keep.close(); });
  const { url } = await phone.set({ on: true });
  let posts = 0;
  const send = phone.worker.postMessage.bind(phone.worker); phone.worker.postMessage = m => { posts++; send(m); };
  const san = [], state = () => ({ id: 1, tid: 1, slot: 0, round: 1, white: 'A', black: 'B', opening: 'Francesa', tcType: 'clock', start: 's', fen: `f${san.length}`, last: 'e2e4', turn: 'w', turnAt: 1, by: 'w', check: false, clock: { w: 1, b: 2 }, info: { w: { cp: san.length, d: 9, pv: ['no se manda'] }, b: null }, san: [...san] });
  const emit = () => { san.push('e4'); const s = state(); runner.live.set(1, s); runner.emit('live', s); };
  for (let i = 0; i < 100; i++) emit();
  await wait(400);
  assert.equal(posts, 0, 'sin nadie mirando no se manda nada');

  const c = watch(url);
  await until(() => c.live().some(e => e.set.length), 'estado inicial');
  assert.equal(c.live().find(e => e.set.length).set[0].san.length, 100);
  const n0 = c.live().length, t0 = Date.now();
  while (Date.now() - t0 < 3000) { emit(); await wait(5); }
  await wait(400);
  const got = c.live().slice(n0), secs = (got.at(-1).at - t0) / 1000;
  assert.ok(got.length <= Math.ceil(secs * 4) + 1 && got.length >= 8, `${got.length} en ${secs} s`);
  // Solo lo que cambió, y sin huecos
  for (const e of got) assert.ok(!('white' in e.set[0]) && !('opening' in e.set[0]) && !('clock' in e.set[0]));
  let have = 100; for (const e of got) { assert.equal(e.set[0].from, have); have += e.set[0].san.length; }
  assert.equal(have, san.length);
  assert.ok(!JSON.stringify(c.events).includes('no se manda'));

  // Uno que no lee: lo demás sigue igual y no se acumula
  const slow = net.connect(new URL(url).port, HERE); slow.on('error', () => {});
  slow.write(`GET ${new URL(url).pathname}vivo HTTP/1.1\r\nHost: ${new URL(url).host}\r\n\r\n`); slow.pause();
  await until(() => phone.watching === 2, 'el lento entra');
  const big = 'x'.repeat(200000); let worst = 0; const n1 = c.live().length;
  for (let i = 0; i < 40; i++) { san.push(big); const s = state(), t1 = performance.now(); runner.emit('live', s); worst = Math.max(worst, performance.now() - t1); await wait(60); }
  await until(() => c.live().slice(n1).reduce((n, e) => n + (e.set[0]?.san?.length || 0), 0) === 40, 'el rápido recibe todo');
  assert.ok(worst < 20, `avisar tomó ${worst} ms`);
  slow.destroy(); c.req.destroy();
  await until(() => phone.watching === 0, 'nadie mirando');
  posts = 0; for (let i = 0; i < 20; i++) emit(); await wait(400);
  assert.equal(posts, 0, 'al irse todos, no se manda nada');
});
