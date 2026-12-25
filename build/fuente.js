// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// La lista de aperturas de lichess-org/chess-openings (CC0-1.0), fijada en un commit. La usan los generadores de esta carpeta.
const COMMIT = '48a8c0e733facfdc9a3723fe882e51ec28014074';
async function rows() {
  const all = [];
  for (const f of 'abcde') {
    const r = await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/${COMMIT}/${f}.tsv`);
    if (!r.ok) throw new Error(`${f}.tsv: ${r.status}`);
    for (const l of (await r.text()).trim().split('\n').slice(1)) {
      const [eco, name, pgn] = l.trim().split('\t');
      all.push({ eco, name, sans: pgn.replace(/\d+\.+\s*/g, '').split(/\s+/) });
    }
  }
  return all;
}
module.exports = { COMMIT, rows };
