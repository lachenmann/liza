// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Firma de los manifiestos y custodia de la clave privada. La usan crear-clave.js, firmar.js y las pruebas.
const { sign, scryptSync, randomBytes, createCipheriv, createDecipheriv, createPrivateKey, createPublicKey } = require('node:crypto');
const path = require('node:path'), os = require('node:os');
const { PREFIX } = require('../src/core/manifest');

const KEY_FILE = path.join(os.homedir(), '.liza-chess', 'clave-de-firma.json'); // fuera del repositorio
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 2 ** 20 };

const publicText = key => createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
/** Texto del manifiesto firmado. */
function seal(manifest, privateKey) {
  const data = JSON.stringify(manifest);
  return JSON.stringify({ data, signature: sign(null, Buffer.from(PREFIX + data), privateKey).toString('base64') });
}
/** Clave privada cifrada con una contraseña: scrypt y AES-256-GCM. */
function lock(privateKey, password) {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', scryptSync(password, salt, 32, SCRYPT), iv);
  const box = Buffer.concat([c.update(privateKey.export({ format: 'der', type: 'pkcs8' })), c.final()]);
  return JSON.stringify({ kdf: 'scrypt-131072-8-1', cipher: 'aes-256-gcm', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), box: box.toString('base64') }, null, 1);
}
function unlock(text, password) {
  const k = JSON.parse(text), b = s => Buffer.from(s, 'base64');
  const d = createDecipheriv('aes-256-gcm', scryptSync(password, b(k.salt), 32, SCRYPT), b(k.iv), { authTagLength: 16 }).setAuthTag(b(k.tag));
  try { return createPrivateKey({ key: Buffer.concat([d.update(b(k.box)), d.final()]), format: 'der', type: 'pkcs8' }); }
  catch { throw new Error('Contraseña incorrecta, o archivo dañado.'); }
}
/** Pregunta sin mostrar lo que se escribe. Solo en una terminal: la contraseña no pasa por argumentos ni variables. */
function ask(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) return Promise.reject(new Error('Ejecútalo tú en una terminal: la contraseña se escribe ahí.'));
  return new Promise((ok, no) => {
    let s = '';
    stdout.write(question); stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.resume();
    const end = f => { stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); stdout.write('\n'); f(); };
    const on = d => { for (const c of d) {
      if (c === '\r' || c === '\n') return end(() => ok(s));
      if (c === '\u0003') return end(() => no(new Error('Cancelado.')));
      if (c === '\u007f' || c === '\b') s = [...s].slice(0, -1).join(''); else if (c >= ' ') s += c;
    } };
    stdin.on('data', on);
  });
}
module.exports = { KEY_FILE, publicText, seal, lock, unlock, ask };
