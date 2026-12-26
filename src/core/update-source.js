// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// De dónde se aceptan actualizaciones, y con qué firma. Es lo único que cambia en las copias de prueba (build/probar-actualizacion.js).
// Clave pública Ed25519 (SPKI en base64). La escribe build/crear-clave.js; la privada nunca está en el repositorio.
const KEY = 'MCowBQYDK2VwAyEAjKWBsS2L8m4AkLpo0AD0cKK7CzP19fAYsRS8b3VB5kE=';
const RELEASES = 'https://github.com/lachenmann/liza/releases';
const MANIFEST = 'Liza-Chess-actualizacion.json';

// GitHub entrega los archivos de un Release desde otro servidor suyo: cada salto se comprueba.
const FILES = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
function allowed(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
  return FILES.has(u.hostname) || (u.hostname === 'github.com' && u.pathname.startsWith('/lachenmann/liza/releases/'));
}
module.exports = { KEY, MANIFEST, RELEASES, allowed };
