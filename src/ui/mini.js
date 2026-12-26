// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Mini tablero: sigue el puesto que suena. Mientras está abierto, el sonido del torneo sale de aquí.
let follow = null;
const slot = new LiveSlot(), wait = h('div.wait.soft', {}, 'Esperando la próxima partida…');
slot.card.audible = true;
const push = s => { wait.remove(); slot.push(s); };
const sync = ({ follow: k, games }) => {
  if (k !== follow) { follow = k; slot.reset(); }
  const s = games.find(g => g.slot === follow);
  if (s && slot.id === null) push(s);
};
window.liza.on(e => {
  if (e.type === 'live' && e.game.slot === follow) push(e.game);
  else if (e.type === 'idle' && e.slot === follow) slot.end();
  else if (e.type === 'follow') call('live').then(sync);
});
$('#view').append(slot.card.el, wait, h('div.ctl', {},
  h('button', { type: 'button', 'aria-label': 'Volver a Liza Chess', title: 'Volver a Liza Chess', onclick: () => call('showMain') }, '↗'),
  h('button', { type: 'button', 'aria-label': 'Cerrar el mini tablero', title: 'Cerrar', onclick: () => call('closeMini') }, '✕')));
setInterval(() => slot.card.tick(), 100);
call('miniReady').then(() => call('live')).then(sync);
