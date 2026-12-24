// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Tablero: casillas fijas, piezas que se deslizan, flecha de la última jugada y barra de evaluación.
const SVG = 'http://www.w3.org/2000/svg';
const ANIM = 190; // ms
const calm = matchMedia('(prefers-reduced-motion:reduce)');

function parsePlacement(fen) {
  const m = new Map();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      m.set('abcdefgh'[f++] + (8 - i), (ch === ch.toLowerCase() ? 'b' : 'w') + ch.toUpperCase());
    }
  });
  return m;
}

// Probabilidad de ganar aproximada: hace comparable un error en +0,5 y en +8.
const winp = e => e.won ? (e.won > 0 ? 1 : 0) : e.mate != null ? (e.mate > 0 ? 1 : 0) : 1 / (1 + Math.exp(-0.00368 * e.cp));

class Board {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'bwrap';
    this.el.innerHTML = '<div class="ebar" role="img"><i></i><span></span></div>';
    this.bar = this.el.firstChild;
    this.svg = document.createElementNS(SVG, 'svg');
    for (const [k, v] of Object.entries({ class: 'board', viewBox: '0 0 360 360', role: 'img', 'aria-label': 'Tablero' })) this.svg.setAttribute(k, v);
    [this.gSq, this.gHl, this.gPc, this.gAr] = Array.from({ length: 4 }, () => this.svg.appendChild(document.createElementNS(SVG, 'g')));
    this.el.append(this.svg);
    this.pieces = new Map(); // casilla → { code, el }
    this.flip = null;
  }
  xy(s) { const f = s.charCodeAt(0) - 97, r = +s[1] - 1; return this.flip ? [(7 - f) * 45, r * 45] : [f * 45, (7 - r) * 45]; }

  _squares() {
    let s = '';
    for (let r = 1; r <= 8; r++) for (let f = 0; f < 8; f++) {
      const n = 'abcdefgh'[f] + r, [x, y] = this.xy(n), dark = (f + r) % 2 === 1;
      s += `<rect x="${x}" y="${y}" width="45" height="45" class="${dark ? 'dk' : 'lt'}"/>`;
      if (y === 315) s += `<text x="${x + 42.5}" y="357.5" text-anchor="end" class="${dark ? 'cl' : 'cd'}">${n[0]}</text>`;
      if (x === 0) s += `<text x="2.5" y="${y + 10}" class="${dark ? 'cl' : 'cd'}">${r}</text>`;
    }
    this.gSq.innerHTML = s;
  }

  set(fen, last, flip = false) {
    const turned = flip !== this.flip;
    if (turned) {
      this.flip = flip; this._squares();
      for (const p of this.pieces.values()) p.el.remove();
      this.pieces.clear();
    }
    const next = parsePlacement(fen), old = this.pieces, now = new Map(), free = [];
    for (const [s, p] of old) if (next.get(s) === p.code) now.set(s, p); else free.push([s, p]);
    const animate = !turned && !calm.matches && document.visibilityState === 'visible';
    const from = last?.slice(0, 2), to = last?.slice(2, 4);
    for (const [s, code] of next) {
      if (now.has(s)) continue;
      // La jugada misma primero; si no, la pieza igual más cercana (enroque, saltos en el visor).
      let i = s === to ? free.findIndex(([o, p]) => o === from && p.code === code) : -1;
      if (i < 0) {
        const [x, y] = this.xy(s); let best = Infinity;
        free.forEach(([o, p], j) => { if (p.code !== code) return; const [a, b] = this.xy(o), d = Math.hypot(a - x, b - y); if (d < best) { best = d; i = j; } });
      }
      const [x, y] = this.xy(s);
      let p, src = null;
      if (i >= 0) { [[src, p]] = free.splice(i, 1); }
      else {
        const el = document.createElementNS(SVG, 'image');
        el.setAttribute('href', `liza://recursos/piezas/${code}.svg`); el.setAttribute('width', 45); el.setAttribute('height', 45);
        p = { code, el };
        if (s === to && from && old.has(from)) src = from; // coronación: la dama llega desde la casilla del peón
      }
      p.el.getAnimations().forEach(a => a.cancel());
      p.el.setAttribute('x', x); p.el.setAttribute('y', y);
      this.gPc.append(p.el); // la que se mueve pasa por encima
      if (animate && src) {
        const [a, b] = this.xy(src);
        // En SVG, los px del transform son unidades del dibujo, no de pantalla.
        p.el.animate([{ transform: `translate(${a - x}px,${b - y}px)` }, { transform: 'none' }], { duration: ANIM, easing: 'cubic-bezier(.3,.1,.3,1)' });
      }
      now.set(s, p);
    }
    for (const [, p] of free) p.el.remove();
    this.pieces = now;
    this.gHl.innerHTML = last ? [from, to].map(s => { const [x, y] = this.xy(s); return `<rect x="${x}" y="${y}" width="45" height="45" class="hl"/>`; }).join('') : '';
    this.gAr.innerHTML = last ? this._arrow(from, to) : '';
  }

  _arrow(from, to) {
    const [a, b] = this.xy(from).map(v => v + 22.5), [c, d] = this.xy(to).map(v => v + 22.5);
    const L = Math.hypot(c - a, d - b), ux = (c - a) / L, uy = (d - b) / L, P = (t, w) => `${(a + ux * t - uy * w).toFixed(1)},${(b + uy * t + ux * w).toFixed(1)}`;
    const tip = L - 3, neck = tip - 15;
    return `<polygon class="arrow" points="${[P(9, 3.4), P(neck, 3.4), P(neck, 9.5), P(tip, 0), P(neck, -9.5), P(neck, -3.4), P(9, -3.4)].join(' ')}"/>`;
  }

  // e: evaluación desde las blancas, o null si todavía no hay.
  eval(e, label = '') {
    const w = e ? winp(e) : .5, lead = w >= .5;
    this.bar.firstChild.style.height = `${(100 * w).toFixed(1)}%`;
    this.bar.classList.toggle('flip', !!this.flip);
    const t = this.bar.lastChild;
    t.textContent = !e ? '' : e.won ? (e.won > 0 ? '1' : '0') : e.mate != null ? `M${Math.abs(e.mate)}` : Math.abs(e.cp) >= 995 ? String(Math.round(Math.abs(e.cp) / 100)) : (Math.abs(e.cp) / 100).toFixed(1).replace('.', ',');
    t.className = lead ? 'w' : 'b';
    this.bar.title = label; this.bar.setAttribute('aria-label', `Evaluación: ${label || 'sin datos'}`);
  }
}

// ---------- sonido
const Sound = {
  on: true, last: 0, cache: {},
  init() { try { this.on = localStorage.getItem('sonido') !== 'no'; } catch {} for (const n of ['Move', 'Capture', 'GenericNotify']) { this.cache[n] = new Audio(`liza://recursos/sonidos/${n}.mp3`); this.cache[n].preload = 'auto'; } },
  toggle() { this.on = !this.on; try { localStorage.setItem('sonido', this.on ? 'si' : 'no'); } catch {} if (this.on) this.play('Move'); },
  play(n) {
    const t = performance.now();
    if (!this.on || (n !== 'GenericNotify' && t - this.last < 45)) return;
    this.last = t;
    this.cache[n].cloneNode().play().catch(e => console.warn('sonido', e.message));
  },
  move(san) { this.play(san.includes('x') ? 'Capture' : 'Move'); },
};
Sound.init();
