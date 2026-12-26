// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso, en tu terminal: node build/firmar.js carpeta
// La carpeta tiene los paquetes de un Release, tal como salieron de GitHub. Deja ahí Liza-Chess-actualizacion.json, firmado,
// para subirlo al mismo Release. La versión sale de package.json y las novedades, de CHANGELOG.md.
const fs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto');
const { KEY_FILE, publicText, seal, unlock, ask } = require('./firma');
const { KEY, MANIFEST } = require('../src/core/update-source'), { openManifest } = require('../src/core/manifest');
const FILES = { 'darwin-arm64': 'Liza-Chess-darwin-arm64.tar.gz', 'win32-x64': 'Liza-Chess-Instalador.exe', 'linux-x64': 'Liza-Chess-linux-x64.tar.gz' };

/** Manifiesto de los paquetes de una carpeta. */
function describe(dir, version, notes) {
  const files = Object.fromEntries(Object.entries(FILES).map(([target, name]) => {
    const body = fs.readFileSync(path.join(dir, name));
    return [target, { name, size: body.length, sha256: createHash('sha256').update(body).digest('hex') }];
  }));
  return { version, notes, files };
}
/** Las novedades de una versión, como texto simple: solo el comienzo de cada punto. */
function notesOf(changelog, version) {
  const section = changelog.split(/^## /m).find(s => s.startsWith(`${version} `));
  return (section || '').split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).replace(/\*\*|`/g, '')).map(l => (l.length > 200 ? `${l.split(/(?<=[.:;]) /)[0].replace(/[:;]$/, '.')}` : l));
}
module.exports = { FILES, describe, notesOf };

if (require.main === module) (async () => {
  const dir = process.argv[2], root = path.join(__dirname, '..');
  if (!dir) throw new Error('Falta la carpeta con los paquetes.');
  if (!KEY) throw new Error('Falta la clave pública: ejecuta antes build/crear-clave.js.');
  const { version } = require('../package.json'), m = describe(dir, version, notesOf(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), version));
  if (!m.notes.length) throw new Error(`CHANGELOG.md no tiene novedades de la ${version}.`);
  console.log(`Vas a firmar Liza Chess ${version}:\n${m.notes.map(n => `  - ${n}`).join('\n')}\n${Object.values(m.files).map(f => `  ${f.sha256}  ${f.name}  (${f.size} bytes)`).join('\n')}\n`);
  const key = unlock(fs.readFileSync(KEY_FILE, 'utf8'), await ask('Contraseña de la clave: '));
  if (publicText(key) !== KEY) throw new Error('Esa clave no es la de src/core/update-source.js. No se firmó nada.');
  const text = seal(m, key);
  openManifest(text, KEY);
  fs.writeFileSync(path.join(dir, MANIFEST), text);
  console.log(`Listo: ${path.join(dir, MANIFEST)}`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
