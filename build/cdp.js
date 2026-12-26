// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Para las pruebas: habla con la ventana principal de una app abierta con --remote-debugging-port. port puede ser una función:
// con el puerto 0, cada app elige uno libre y lo anota en DevToolsActivePort (ver build/probar-actualizacion.js).
const wait = ms => new Promise(r => setTimeout(r, ms));
async function connect(port, seconds = 60) {
  let last;
  for (const t = Date.now(); Date.now() - t < seconds * 1000; await wait(300)) {
    try {
      const at = typeof port === 'function' ? port() : port;
      const page = (await (await fetch(`http://127.0.0.1:${at}/json`, { signal: AbortSignal.timeout(3000) })).json()).find(p => p.type === 'page' && p.url.endsWith('index.html'));
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('sin conexión')); });
      const waiting = new Map(); let id = 0;
      ws.onmessage = m => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id); };
      const send = (method, params = {}) => Promise.race([
        new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); }),
        wait(20000).then(() => { throw new Error('la interfaz no responde'); }),
      ]);
      const run = async expression => {
        const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
        return result.result.value;
      };
      // Espera a que la primera vista esté dibujada.
      while (!await run("!!document.querySelector('#view')?.innerText.trim()")) await wait(200);
      const api = async (method, ...args) => { const r = await run(`liza.call(${[method, ...args].map(a => JSON.stringify(a)).join()})`); if (r.error) throw new Error(r.error); return r.ok; };
      return { run, api, send, close: () => ws.close() };
    } catch (e) { last = e; }
  }
  throw new Error(`no se pudo hablar con la app: ${last?.message}`);
}
module.exports = { connect, wait };
