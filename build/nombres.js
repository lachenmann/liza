// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Genera src/core/nombres.tsv: posición, código ECO y nombre en español de cada apertura. La app no usa internet.
// Uso: node build/nombres.js            (con --informe, además muestra las familias y los nombres recortados)
const fs = require('node:fs'), path = require('node:path');
const { Chess } = require('chess.js');
const { COMMIT, rows } = require('./fuente');
const { FAMILIES, translate } = require('./traducir');
const { positionOf } = require('../src/core/names');

// Posiciones que la fuente no nombra y Liza sí: sin esta, la Stonewall incluida se leería «Holandesa, clásica».
const EXTRA = [{ eco: 'A90', name: 'Dutch Defense: Stonewall Variation', sans: 'd4 f5 c4 Nf6 g3 e6 Bg2 d5'.split(' ') }];

(async () => {
  const source = await rows(), all = [...source, ...EXTRA], out = [], cut = [], unknown = [], seen = new Set();
  for (const { eco, name, sans } of all) {
    const t = translate(name);
    // Sin familia segura no hay nombre: la partida conserva el de la última posición que sí lo tenía.
    if (!t.name) { unknown.push(name); continue; }
    if (t.cut) cut.push(`${name} → ${t.name}`);
    const c = new Chess();
    for (const s of sans) c.move(s);
    const pos = positionOf(c.fen());
    if (seen.has(pos)) throw new Error(`Posición repetida: ${name}`);
    seen.add(pos);
    out.push([pos, eco, t.name].join('\t'));
  }
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'core', 'nombres.tsv'), [
    '# Generado por build/nombres.js: no editar. Posición (los cuatro primeros campos del FEN), código ECO y nombre en español.',
    `# Fuente: https://github.com/lichess-org/chess-openings, commit ${COMMIT} (CC0-1.0), más las posiciones propias de build/nombres.js. Traducción: build/traducir.js.`,
    ...out.sort(), ''].join('\n'));
  console.log(`${source.length} posiciones de la fuente y ${EXTRA.length} propia → ${out.length} con nombre; ${cut.length} recortados a la parte segura; ${unknown.length} sin familia segura`);
  if (process.argv.includes('--informe')) {
    console.log('\nFamilias:\n' + Object.entries(FAMILIES).map(([en, { es }]) => `${en} → ${es}`).join('\n'));
    console.log('\nRecortados:\n' + cut.join('\n') + '\n\nOmitidos:\n' + unknown.join('\n'));
  }
})().catch(e => { console.error(e); process.exit(1); });
