// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso: node build/verificar.js carpeta-del-paquete
// Comprueba que estén las licencias, que la versión sea la de package.json y que no haya nada de personal/.
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
// SHA-256 de https://www.gnu.org/licenses/agpl-3.0.txt, con saltos de línea de Unix.
const AGPL = '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0';
(async () => {
  const asar = await import('@electron/asar');
  const dir = path.resolve(process.argv[2]);
  const files = fs.readdirSync(dir, { recursive: true }).map(f => f.replaceAll('\\', '/'));
  const asars = files.filter(f => f.endsWith('/app.asar'));
  assert.equal(asars.length, 1, 'debe haber un solo app.asar');
  const archive = path.join(dir, asars[0]);
  const inside = asar.listPackage(archive, { isPack: false }).map(f => f.replaceAll('\\', '/').replace(/^\//, ''));
  assert.ok(inside.includes('src/main.js'), 'app.asar no contiene la app');
  // Todo lo que hay en src/ tiene que ir dentro, y en particular lo que solo se abre al usarlo.
  const sources = fs.readdirSync(path.join(__dirname, '..', 'src'), { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).map(f => path.relative(path.join(__dirname, '..'), path.join(f.parentPath, f.name)).replaceAll('\\', '/'));
  const used = ['core/nombres.tsv', 'core/variantes.tsv', 'core/names.js', 'core/phone.js', 'core/phone-server.js', 'core/network.js', 'core/settings.js', 'core/manifest.js', 'core/updates.js', 'core/update-source.js', 'core/update-install.js', 'core/update-swap.js', 'core/qr.js', 'core/replay.js', 'ui/updates.js', 'ui/phone.html', 'ui/phone.css', 'ui/phone.js'].map(f => `src/${f}`);
  assert.deepEqual([...new Set([...used, ...sources])].filter(f => !inside.includes(f)), [], 'faltan archivos en app.asar');

  // La clave y la dirección de las actualizaciones son las del repositorio; lo que se publica tiene que llevar clave.
  assert.ok(asar.extractFile(archive, path.join('src', 'core', 'update-source.js')).equals(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'update-source.js'))), 'update-source.js no es el del repositorio');
  if (process.env.GITHUB_REF_TYPE === 'tag') assert.ok(require('../src/core/update-source').KEY, 'falta la clave pública de las actualizaciones (build/crear-clave.js)');

  const personal = [...files, ...inside].filter(f => f.split('/').some(p => p.toLowerCase() === 'personal'));
  assert.deepEqual(personal, [], 'el paquete contiene personal/');

  const root = path.join(__dirname, '..');
  const same = { 'LICENSE': 'LICENSE', 'CREDITOS.md': 'CREDITOS.md', 'LICENSE.chess.js.txt': 'node_modules/chess.js/LICENSE' };
  const agpl = 'LICENSE.AGPL-3.0.txt';
  const marks = { 'LICENSE.electron.txt': 'Electron contributors', 'LICENSES.chromium.html': 'The Chromium Authors' };
  for (const base of files.includes('Liza Chess.app') ? ['', 'Liza Chess.app/Contents/Resources/licencias'] : ['']) {
    const read = name => fs.readFileSync(path.join(dir, base, name));
    for (const [name, source] of Object.entries(same)) assert.ok(read(name).equals(fs.readFileSync(path.join(root, source))), `${base}/${name} no coincide con el original`);
    const text = read(agpl).toString('utf8').replaceAll('\r\n', '\n');
    assert.equal(createHash('sha256').update(text).digest('hex'), AGPL, `${base}/${agpl} no es el texto oficial`);
    for (const [name, mark] of Object.entries(marks)) assert.ok(read(name).includes(mark), `${base}/${name} no es la licencia esperada`);
  }
  const { version } = JSON.parse(asar.extractFile(archive, 'package.json'));
  assert.equal(version, require('../package.json').version);
  console.log(`Correcto: Liza Chess ${version}, ${files.length} archivos y ${inside.length} en app.asar; licencias completas, sin personal/.`);
})().catch(e => { console.error(e.message); process.exit(1); });
