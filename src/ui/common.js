// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Lo que comparten la ventana principal y el mini tablero: elementos, llamadas y formatos.
// En la app, piezas y sonidos llegan por el protocolo propio; en el teléfono, junto a la página.
const RES = window.liza ? 'liza://recursos/' : '';
const $ = (s, el = document) => el.querySelector(s);

function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.');
  const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'class') el.className += ' ' + v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}
async function call(m, ...a) {
  const r = await window.liza.call(m, ...a);
  if (r.error) { toast(r.error); throw new Error(r.error); }
  return r.ok;
}
let toastT;
function toast(s, ms = 5000) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
const btn = (label, onclick, cls = '', props = {}) => h('button.b', { type: 'button', class: cls, onclick, ...props }, label);

// ---------- formato
const nf = (n, d = 0) => n.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
const pts = n => Number.isInteger(n) ? String(n) : (Math.floor(n) || '') + '½';
const ES = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
const san = s => s.replace(/[KQRBN]/g, c => ES[c]);
const res = r => r === '1/2-1/2' ? '½–½' : r === '1-0' ? '1–0' : r === '0-1' ? '0–1' : '–';
const ev = e => !e ? '' : e.won ? (e.won > 0 ? '1–0' : '0–1') : e.mate != null ? `${e.mate < 0 ? '−' : '+'}M${Math.abs(e.mate)}` : e.cp != null ? `${e.cp < 0 ? '−' : '+'}${nf(Math.abs(e.cp) / 100, 2)}` : '';
const clockText = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000); return ms < 20000 ? nf(Math.floor(ms / 100) / 10, 1) : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const dateText = t => t ? new Date(t).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
const secs = ms => nf(ms / 1000, ms % 1000 ? (ms % 100 ? 2 : 1) : 0);
const tcText = tc => tc.type === 'clock' ? (tc.base % 60000 ? `${secs(tc.base)} s` : `${tc.base / 60000} min`) + ` + ${secs(tc.inc)} s` : tc.type === 'movetime' ? `${secs(tc.ms)} s por jugada` : tc.type === 'depth' ? `profundidad ${tc.n}` : `${nf(tc.n)} nodos`;
const STATUS = { running: 'En marcha', paused: 'En pausa', done: 'Terminado' };
