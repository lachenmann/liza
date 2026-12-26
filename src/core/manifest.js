// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// El manifiesto de cada Release: versión, novedades y, por sistema, archivo, tamaño y SHA-256. Va firmado con Ed25519.
// Es un JSON { data, signature }: la firma cubre el texto exacto de data, y data no se interpreta hasta comprobarla.
const { verify, createPublicKey } = require('node:crypto');

const PREFIX = 'Liza Chess, manifiesto de actualización 1\n'; // la firma no sirve para otra cosa
const numbers = v => /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(v)?.slice(1).map(Number);
/** ¿Es a posterior a b? Una versión ilegible nunca lo es. */
function newer(a, b) {
  const x = numbers(a), y = numbers(b);
  if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

const bad = () => new Error('La información de la actualización no es válida.');
/** Comprueba la firma y la forma. Devuelve { version, notes, files } o falla. */
function openManifest(text, key) {
  if (!key) throw new Error('Esta copia no trae la clave para comprobar actualizaciones.');
  let data;
  try {
    const e = JSON.parse(text);
    if (typeof e.data !== 'string' || typeof e.signature !== 'string') throw bad();
    const publicKey = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
    if (publicKey.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(PREFIX + e.data), publicKey, Buffer.from(e.signature, 'base64'))) throw bad();
    data = JSON.parse(e.data);
  } catch { throw new Error('La firma de la actualización no es válida. No se descargó nada.'); }
  const { version, notes, files } = data;
  if (!numbers(version) || !Array.isArray(notes) || !notes.every(n => typeof n === 'string') || !files || typeof files !== 'object') throw bad();
  for (const f of Object.values(files)) if (!/^Liza-Chess-[\w.-]+$/.test(f.name) || !Number.isSafeInteger(f.size) || f.size <= 0 || !/^[0-9a-f]{64}$/.test(f.sha256)) throw bad();
  return { version, notes, files };
}
module.exports = { PREFIX, newer, openManifest };
