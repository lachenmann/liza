// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Dónde poner el mini tablero: donde estaba, si todavía se ve; si no, en una pantalla conectada.
const WIDTH = 100, HEIGHT = 109; // proporción de la ventana (ver .mini en style.css)
const MIN = 240, START = 320, GAP = 24;
const heightFor = width => Math.round(width * HEIGHT / WIDTH);

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

// saved: { x, y, width } o null. areas: zonas útiles de las pantallas; la primera es la principal.
function place(saved, areas) {
  const ok = saved && [saved.x, saved.y, saved.width].every(Number.isFinite);
  let width = Math.max(MIN, Math.round(ok ? saved.width : START));
  const box = ok && { x: Math.round(saved.x), y: Math.round(saved.y), width, height: heightFor(width) };
  const seen = box ? areas.map(a => overlap(box, a)) : [0];
  const total = seen.reduce((a, b) => a + b, 0), area = areas[Math.max(0, seen.indexOf(Math.max(...seen)))];
  // Entre dos pantallas, o apenas asomada al borde, se respeta.
  if (box && total >= box.width * box.height / 2) return box;
  width = Math.max(MIN, Math.min(width, area.width, Math.floor(area.height * WIDTH / HEIGHT)));
  const height = heightFor(width), right = area.x + area.width, bottom = area.y + area.height;
  if (!total) return { x: Math.max(area.x, right - width - GAP), y: Math.max(area.y, bottom - height - GAP), width, height };
  return { x: Math.max(area.x, Math.min(box.x, right - width)), y: Math.max(area.y, Math.min(box.y, bottom - height)), width, height };
}
module.exports = { place, heightFor, MIN, WIDTH, HEIGHT };
