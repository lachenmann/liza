// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Emparejamientos y clasificación.

// Rondas por el método del círculo.
function rounds(ids) {
  const a = [...ids];
  if (a.length % 2) a.push(null);
  const n = a.length, out = [];
  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < n / 2; i++) {
      const p = [a[i], a[n - 1 - i]];
      if (p[0] == null || p[1] == null) continue;
      round.push((r + i) % 2 ? [p[1], p[0]] : p);
    }
    out.push(round);
    a.splice(1, 0, a.pop());
  }
  return out;
}

const cycles = games => Math.ceil(games / 2);

const pairings = c => c.format === 'gauntlet' ? c.engines.length - 1 : c.engines.length * (c.engines.length - 1) / 2;

/**
 * Cada apertura se juega dos veces, con los colores cambiados. Las parejas parten de puntos
 * distintos de la lista, y ninguna repite apertura hasta agotarla.
 */
function schedule({ format, engines, challenger, gamesPerPair }, openings) {
  const ids = engines;
  const rs = format === 'gauntlet'
    ? ids.filter(i => i !== challenger).map(i => [[challenger, i]])
    : rounds(ids);
  const out = [];
  const step = Math.max(1, Math.floor(openings.length / pairings({ format, engines })));
  for (let c = 0; c < cycles(gamesPerPair); c++) {
    let k = 0;
    const single = gamesPerPair % 2 && c === cycles(gamesPerPair) - 1;
    rs.forEach((round, r) => {
      for (const [a, b] of round) {
        // En ciclos alternos parte el otro con blancas.
        const [x, y] = c % 2 ? [b, a] : [a, b];
        const o = openings[(c + step * k++) % openings.length];
        out.push({ round: c * rs.length + r + 1, white: x, black: y, opening: o });
        if (!single) out.push({ round: c * rs.length + r + 1, white: y, black: x, opening: o });
      }
    });
  }
  return out;
}

const elo = s => -400 * Math.log10(1 / s - 1);

function standings(engines, games) {
  const rows = new Map(engines.map(e => [e.id, { id: e.id, name: e.name, n: 0, w: 0, d: 0, l: 0, pts: 0, vs: {} }]));
  for (const g of games) {
    if (g.status !== 'done') continue;
    const s = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
    for (const [me, other, p] of [[g.white_id, g.black_id, s], [g.black_id, g.white_id, 1 - s]]) {
      const r = rows.get(me);
      if (!r) continue;
      r.n++; r.pts += p;
      r[p === 1 ? 'w' : p === 0 ? 'l' : 'd']++;
      const v = r.vs[other] ||= { n: 0, pts: 0 };
      v.n++; v.pts += p;
    }
  }
  for (const r of rows.values()) {
    if (!r.n) continue;
    const s = r.pts / r.n;
    r.pct = 100 * s;
    if (s > 0 && s < 1) {
      r.elo = elo(s);
      const se = Math.sqrt((r.w * (1 - s) ** 2 + r.d * (0.5 - s) ** 2 + r.l * s ** 2) / r.n / r.n);
      const lo = s - 1.96 * se, hi = s + 1.96 * se;
      if (se > 0 && lo > 0 && hi < 1) r.err = (elo(hi) - elo(lo)) / 2;
    }
    // Sonneborn-Berger, para desempatar
    r.sb = Object.entries(r.vs).reduce((t, [o, v]) => t + (v.pts / v.n) * (rows.get(+o)?.pts || 0), 0);
  }
  return [...rows.values()].sort((a, b) => b.pts / (b.n || 1) - a.pts / (a.n || 1) || b.pts - a.pts || (b.sb || 0) - (a.sb || 0) || a.name.localeCompare(b.name));
}

module.exports = { pairings, cycles, rounds, schedule, standings };
