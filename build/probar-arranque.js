// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso (solo en GitHub Actions): node build/probar-arranque.js ejecutable [argumentos]
// Abre la app con una carpeta de datos temporal y comprueba, por el protocolo de depuración, que la interfaz responda.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
if (process.env.GITHUB_ACTIONS !== 'true') { console.error('Solo se ejecuta en GitHub Actions.'); process.exit(1); }
const [exe, ...args] = process.argv.slice(2);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'liza-'));
const port = 9333, wait = ms => new Promise(r => setTimeout(r, ms));
const child = spawn(exe, [...args, `--remote-debugging-port=${port}`], { env: { ...process.env, LIZA_DATA: data }, stdio: 'inherit' });
let exited = null;
child.on('exit', (code, signal) => { exited = `${code ?? signal}`; });
child.on('error', e => { exited = e.message; });
async function check() {
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url.endsWith('index.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = () => fail(new Error('sin conexión')); });
  const expression = `(async () => {
    const piece = await new Promise(ok => { const i = new Image(); i.onload = () => ok(true); i.onerror = () => ok(false); i.src = 'liza://recursos/piezas/wK.svg'; });
    const api = await liza.call('metodoInexistente');
    return { title: document.title, text: document.body.innerText.trim().length, piece, api: api.error };
  })()`;
  const reply = new Promise(ok => { ws.onmessage = m => ok(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  const r = await Promise.race([reply, wait(5000).then(() => { throw new Error('la interfaz no responde'); })]);
  ws.close();
  return r.result.result.value;
}
(async () => {
  let state, last;
  for (let i = 0; i < 40 && !state; i++) {
    await wait(1000);
    assert.equal(exited, null, `la app terminó sola: ${exited}`);
    // Puede responder antes de terminar de dibujarse: se insiste hasta que haya contenido.
    try { const s = await check(); last = new Error(JSON.stringify(s)); if (s.text > 0 && s.piece) state = s; } catch (e) { last = e; }
  }
  assert.ok(state, `sin interfaz tras 40 s: ${last?.message}`);
  console.log(state);
  assert.match(state.api, /Método desconocido/);
  assert.ok(fs.existsSync(path.join(data, 'liza.db')), 'no se creó liza.db');
  console.log('Correcto: la app abre, dibuja la interfaz y crea su base.');
})().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => { child.kill(); setTimeout(() => process.exit(), 1500); });
