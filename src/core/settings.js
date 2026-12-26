// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Ajustes de este equipo que no son partidas: la red del teléfono y las actualizaciones. Un JSON junto a liza.db.
const fs = require('node:fs');
class Settings {
  constructor(file) {
    this.file = file; this.data = {};
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d && typeof d === 'object') this.data = d; } catch {}
  }
  get(key) { return this.data[key]; }
  // Si no se puede escribir, el ajuste vale hasta cerrar la app.
  set(changes) {
    Object.assign(this.data, changes);
    try { fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data)); fs.renameSync(`${this.file}.tmp`, this.file); } catch {}
  }
}
module.exports = { Settings };
