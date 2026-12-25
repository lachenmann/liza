// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Tablero en vivo: la tarjeta de una partida y el paso de una partida a la siguiente.
const HOLD = 2000; // ms que se ve la posición final

function moveText(sans, startFen) {
  const [, turn, , , , n0] = startFen.split(' ');
  let n = +n0 || 1, w = turn !== 'b';
  return sans.map((m, i) => { const t = w ? `${n}. ${san(m)}` : i ? san(m) : `${n}… ${san(m)}`; if (!w) n++; w = !w; return t; }).join(' ');
}
function liveCard() {
  const P = side => { const o = { name: h('b'), info: h('span.inf.small.soft'), ck: h('span.ck') }; o.el = h(`div.pl.${side}`, {}, h('i.sq'), o.name, o.info, o.ck); return o; };
  const w = P('w'), b = P('b'), board = new Board(), bd = h('div.bd', {}, board.el), pvb = h('div.pv'), pvw = h('div.pv'), mv = h('div.lm.small'), title = h('div.small.soft.tt'), op = h('div.op.small.soft');
  b.ck.before(h('span.snd', { title: 'Suena este tablero' }, '♪'));
  const el = h('div.live', {}, b.el, bd, w.el, op, h('div.ex', {}, title, pvb, pvw, mv));
  let st = null, shown = '', count = 0;
  // Resultado en las filas de los nombres, para no tapar la posición final.
  const finish = s => {
    el.classList.add('over');
    for (const [p, won] of [[w, '1-0'], [b, '0-1']]) p.info.replaceChildren(s.result === won || (p === w && !/^(1-0|0-1)$/.test(s.result)) ? h('span.why', { title: s.reason }, s.reason) : '', h('span.pt', {}, s.result === won ? '1' : s.result === '1/2-1/2' ? '½' : '0'));
    // Un instante después, para que no tape el sonido de la última jugada.
    if (o.audible) setTimeout(() => Sound.play('GenericNotify'), 150);
  };
  const o = {
    audible: false,
    el, board,
    set(s) {
      if (st?.id !== s.id) { shown = ''; el.classList.remove('over'); }
      st = s;
      if (shown !== s.fen) {
        if (shown && o.audible && s.san.length > count) Sound.move(s.san.at(-1), s.check);
        shown = s.fen; count = s.san.length; board.set(s.fen, s.last, false, s.check);
        mv.textContent = moveText(s.san, s.start); mv.scrollTop = 1e9;
      }
      title.textContent = [`Ronda ${s.round}`, s.opening].filter(Boolean).join(' · ');
      op.textContent = op.title = s.opening || '';
      for (const [side, p, nm, pv] of [['w', w, s.white, pvw], ['b', b, s.black, pvb]]) {
        const i = s.info[side];
        p.name.textContent = nm; p.name.title = nm;
        p.info.textContent = i ? `${ev(i)}${i.d ? ' / ' + i.d : ''}` : '';
        pv.replaceChildren(h('b', {}, nm), ' ', h('span.soft', {}, i ? `${ev(i)} · prof. ${i.d ?? '–'}${i.nps ? ` · ${nf(i.nps / 1000)} kn/s` : ''}` : ''), h('br'), i?.pv ? i.pv.map(san).join(' ') : '');
      }
      const e = s.by && s.info[s.by];
      board.eval(e, e ? `${ev(e)}, según ${s.by === 'w' ? s.white : s.black}` : '');
      if (s.result) finish(s);
      o.tick();
    },
    // La partida se descartó: el tablero queda quieto.
    freeze() { if (st) { st = { ...st, turn: null }; o.tick(); } },
    tick() {
      if (!st) return;
      for (const [side, p] of [['w', w], ['b', b]]) {
        const on = !st.result && st.turn === side, used = on ? Date.now() - st.turnAt : 0;
        p.ck.classList.toggle('t', on);
        p.ck.textContent = st.tcType === 'clock' ? clockText(st.clock[side] - used) : on ? clockText(used) : '–';
      }
    },
  };
  return o;
}

// Un puesto del torneo: juega una partida tras otra. Al terminar cada una deja la posición final
// un momento; lo que llegue mientras tanto espera, y luego se muestra lo más reciente.
class LiveSlot {
  constructor(onEnd = () => {}) { this.card = liveCard(); this.onEnd = onEnd; this.reset(); }
  reset() { clearTimeout(this.timer); this.id = null; this.until = 0; this.next = null; this.ended = false; }
  push(s) {
    this.ended = false;
    if (!this.until) return this._show(s);
    if (s.id !== this.id) this.next = s;
    // Con la ventana minimizada los temporizadores se atrasan: también se mira la hora.
    if (Date.now() >= this.until) this._release();
  }
  // El puesto no tendrá más partidas.
  end() { this.ended = true; if (!this.until) { this.card.freeze(); this.onEnd(); } }
  _show(s) {
    this.id = s.id; this.card.set(s);
    // Se cuenta desde que terminó, no desde que se muestra: así las dos ventanas van a la par.
    const left = s.result ? s.overAt + HOLD - Date.now() : 0;
    if (left > 0) { this.until = s.overAt + HOLD; this.timer = setTimeout(() => this._release(), left); }
  }
  _release() {
    clearTimeout(this.timer); this.until = 0;
    const s = this.next; this.next = null;
    if (s) this._show(s);
    if (this.ended && !this.until) this.onEnd();
  }
}
