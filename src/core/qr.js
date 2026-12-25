// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
// Código QR de un texto corto, según ISO/IEC 18004: modo byte, corrección M, versiones 1 a 6 (hasta 106 bytes).
const DATA = [0, 16, 28, 44, 64, 86, 108], EC = [0, 10, 16, 26, 18, 24, 16], BLOCKS = [0, 1, 1, 1, 2, 2, 4];

// Aritmética en GF(256), con el polinomio 0x11d.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function errorCodes(data, n) {
  let gen = [1]; // coeficientes de mayor a menor grado
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((c, j) => c ^ (j ? mul(gen[j - 1], EXP[i]) : 0));
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) gen.forEach((g, j) => { r[i + j] ^= mul(g, f); }); }
  return r.slice(data.length);
}

function codewords(bytes, v) {
  const bits = [], put = (x, n) => { for (let i = n; i--;) bits.push((x >> i) & 1); };
  put(4, 4); put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, DATA[v] * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < DATA[v] * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const all = Array.from({ length: DATA[v] }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));
  // En estas versiones, todos los bloques son iguales. Se intercalan: primero los datos, luego la corrección.
  const size = DATA[v] / BLOCKS[v], data = Array.from({ length: BLOCKS[v] }, (_, b) => all.slice(b * size, (b + 1) * size)), ec = data.map(d => errorCodes(d, EC[v]));
  const weave = bs => bs[0].flatMap((_, i) => bs.map(b => b[i]));
  return [...weave(data), ...weave(ec)];
}

const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2,
  (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2];

function penalty(m) {
  const n = m.length;
  let p = 0, dark = 0;
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) for (let i = 0; i < n; i++) {
    let line = '';
    for (let j = 0; j < n; j++) line += at(i, j);
    for (const run of line.match(/0{5,}|1{5,}/g) || []) p += run.length - 2;
    for (let j = 0; j + 11 <= n; j++) { const s = line.slice(j, j + 11); if (s === '10111010000' || s === '00001011101') p += 40; }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    dark += m[r][c];
    if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3;
  }
  return p + 10 * Math.floor(Math.abs(20 * dark - 10 * n * n) / (n * n));
}

/** Matriz de 0 y 1, sin el margen: hay que dejar 4 módulos claros alrededor. */
function qr(text) {
  const bytes = [...Buffer.from(text, 'utf8')], v = DATA.findIndex((d, i) => i && bytes.length <= d - 2);
  if (v < 0) throw new Error('El texto no cabe en el código QR.');
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(null));
  const square = (r0, c0, size, f) => { for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (m[r0 + r]?.[c0 + c] !== undefined) m[r0 + r][c0 + c] = f(Math.max(Math.abs(r - (size - 1) / 2), Math.abs(c - (size - 1) / 2))); };
  for (const [r, c] of [[-1, -1], [-1, n - 8], [n - 8, -1]]) square(r, c, 9, d => +(d < 2 || d === 3)); // esquinas
  if (v > 1) square(n - 9, n - 9, 5, d => +(d !== 1)); // alineación
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = +(i % 2 === 0);
  const format = mask => {
    let x = mask << 10; // corrección M: 00
    for (let i = 14; i >= 10; i--) if ((x >> i) & 1) x ^= 0x537 << (i - 10);
    const f = ((mask << 10) | x) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const b = (f >> i) & 1;
      m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = b;
      m[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = b;
    }
    m[n - 8][8] = 1;
  };
  format(0); // reserva su lugar
  const free = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) for (const c of [right, right - 1]) { const r = up ? n - 1 - i : i; if (m[r][c] === null) free.push([r, c]); }
  }
  const words = codewords(bytes, v);
  let best = null;
  MASKS.forEach((mask, k) => {
    format(k);
    free.forEach(([r, c], i) => { m[r][c] = (((words[i >> 3] ?? 0) >> (7 - i % 8)) & 1) ^ +(mask(r, c) === 0); });
    const p = penalty(m);
    if (!best || p < best.p) best = { p, m: m.map(row => [...row]) };
  });
  return best.m;
}

/** El mismo código como SVG: { size, path }, con el margen incluido. */
function qrPath(text) {
  const m = qr(text);
  return { size: m.length + 8, path: m.flatMap((row, r) => row.map((b, c) => (b ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('') };
}
module.exports = { qr, qrPath };
