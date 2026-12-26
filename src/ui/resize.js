// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Tirador para cambiar el tamaño del tablero. Hay un tamaño para los tableros en vivo y otro para el visor.
// Solo cambia una variable de CSS: el tablero no se vuelve a dibujar. style.css pone el límite según
// la ventana, así que el tamaño elegido se conserva aunque por un rato no quepa.
const MIN_BOARD = 240, STEP = 10; // px, con la barra de evaluación incluida
const boardSize = {
  read(kind) { try { return +localStorage.getItem(`tablero-${kind}`) || null; } catch { return null; } },
  save(kind, v) { try { if (v) localStorage.setItem(`tablero-${kind}`, v); else localStorage.removeItem(`tablero-${kind}`); } catch {} },
  apply(kind, v) {
    const root = document.documentElement;
    root.classList.toggle(`sz-${kind}`, !!v);
    if (v) root.style.setProperty(`--sz-${kind}`, `${v}px`); else root.style.removeProperty(`--sz-${kind}`);
  },
};
for (const kind of ['vivo', 'visor']) boardSize.apply(kind, boardSize.read(kind));

// El encabezado puede ocupar una o dos líneas: se mide para saber cuánto alto queda.
function trackTop(head, target) {
  const o = new ResizeObserver(() => target.style.setProperty('--top', `${target.offsetTop}px`));
  o.observe(head); o.observe($('#aviso')); // el aviso de actualización empuja todo hacia abajo
}

function addGrip(wrap, kind) {
  const width = () => Math.round(wrap.getBoundingClientRect().width);
  const grip = h('div.grip', { role: 'slider', tabindex: '0', 'aria-label': 'Tamaño del tablero', 'aria-valuemin': String(MIN_BOARD), title: 'Arrastra para cambiar el tamaño. Doble clic: tamaño original' });
  const tell = () => { grip.setAttribute('aria-valuenow', String(width())); grip.setAttribute('aria-valuetext', `${width()} píxeles`); };
  // El máximo depende de la ventana: se mide sin llegar a dibujarlo.
  const limit = () => {
    boardSize.apply(kind, 99999); grip.setAttribute('aria-valuemax', String(width())); boardSize.apply(kind, boardSize.read(kind));
  };
  const resize = want => {
    let v = Math.max(MIN_BOARD, Math.round(want));
    boardSize.apply(kind, v);
    // Topó con el borde: se guarda lo que cabe, salvo que ya hubiera uno mayor elegido con más espacio.
    if (width() < v) { v = Math.max(width(), boardSize.read(kind) || 0); boardSize.apply(kind, v); }
    tell();
    return v;
  };
  let from = null, size = null;
  grip.addEventListener('pointerdown', e => {
    if (e.button) return;
    from = { x: e.clientX, y: e.clientY, w: width() }; size = null;
    grip.setPointerCapture(e.pointerId); grip.classList.add('on');
  });
  const follow = e => {
    const dx = e.clientX - from.x, dy = e.clientY - from.y, d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (d || size) size = resize(from.w + d);
  };
  grip.addEventListener('pointermove', e => { if (from && e.buttons & 1) follow(e); });
  const drop = () => { if (from && size) boardSize.save(kind, size); from = null; grip.classList.remove('on'); };
  grip.addEventListener('pointerup', e => { if (from) follow(e); drop(); }); // el último movimiento puede no haber llegado
  grip.addEventListener('lostpointercapture', drop);
  grip.addEventListener('click', e => e.stopPropagation()); // en vivo, el clic en el tablero elige cuál suena
  grip.addEventListener('dblclick', () => { boardSize.save(kind, null); boardSize.apply(kind, null); tell(); });
  grip.addEventListener('keydown', e => {
    const d = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation(); // en el visor, las flechas recorren la partida
    limit(); boardSize.save(kind, resize(width() + d));
  });
  grip.addEventListener('focus', () => { limit(); tell(); });
  wrap.append(grip);
}
