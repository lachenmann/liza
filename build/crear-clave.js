// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Uso, en tu terminal: node build/crear-clave.js
// Crea la clave con que se firman las actualizaciones. La privada queda cifrada con tu contraseña en ~/.liza-chess, fuera del
// repositorio; la pública se escribe en src/core/update-source.js. Se hace una sola vez: con otra clave, las copias ya
// instaladas rechazarían las versiones siguientes.
const fs = require('node:fs'), path = require('node:path');
const { generateKeyPairSync } = require('node:crypto');
const { KEY_FILE, publicText, lock, unlock, ask } = require('./firma');
const SOURCE = path.join(__dirname, '..', 'src', 'core', 'update-source.js'), EMPTY = "const KEY = '';";
(async () => {
  if (fs.existsSync(KEY_FILE)) throw new Error(`Ya existe ${KEY_FILE}. No se cambió nada.`);
  if (!fs.readFileSync(SOURCE, 'utf8').includes(EMPTY)) throw new Error('src/core/update-source.js ya tiene una clave. No se cambió nada.');
  const password = await ask('Contraseña nueva para la clave (mínimo 12 caracteres): ');
  if ([...password].length < 12) throw new Error('Demasiado corta. No se creó nada.');
  if (await ask('Repítela: ') !== password) throw new Error('No coinciden. No se creó nada.');
  const { privateKey } = generateKeyPairSync('ed25519'), text = lock(privateKey, password), key = publicText(privateKey);
  if (publicText(unlock(text, password)) !== key) throw new Error('La clave cifrada no se pudo volver a abrir. No se creó nada.');
  fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(KEY_FILE, text, { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(SOURCE, fs.readFileSync(SOURCE, 'utf8').replace(EMPTY, `const KEY = '${key}';`));
  console.log(`\nClave privada, cifrada: ${KEY_FILE}\nClave pública, ya escrita en src/core/update-source.js: ${key}\n
Guarda una copia del archivo y la contraseña en tu gestor de contraseñas. Si pierdes cualquiera de los dos, no podrás publicar
actualizaciones que acepten las copias ya instaladas.`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
