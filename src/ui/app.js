// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');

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

// ---------- navegación
let route = null, cleanup = null;
const listeners = {};
window.liza.on(e => {
  if (e.type === 'problem') toast(e.message, 12000);
  listeners[e.type]?.(e);
});
const TABS = [['tournaments', 'Torneos'], ['games', 'Partidas'], ['engines', 'Motores']];
let token = 0;
async function go(name, arg) {
  cleanup?.(); cleanup = null;
  for (const k in listeners) delete listeners[k];
  route = [name, arg];
  const mine = ++token;
  const tab = { tournament: 'tournaments', create: 'tournaments', game: 'games', engine: 'engines' }[name] || name;
  $('#nav').replaceChildren(h('div.brand', {}, 'Liza'),
    ...TABS.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', 'aria-current': k === tab ? 'page' : null, onclick: () => go(k) }, l)),
    h('div.sp'), h('button.small', { 'aria-pressed': String(Sound.on), title: 'Sonido de las jugadas', onclick: e => { Sound.toggle(); e.currentTarget.textContent = `Sonido: ${Sound.on ? 'sí' : 'no'}`; e.currentTarget.setAttribute('aria-pressed', String(Sound.on)); } }, `Sonido: ${Sound.on ? 'sí' : 'no'}`), h('button.small', { onclick: () => call('openData'), title: 'Abre la carpeta con el archivo liza.db' }, 'Base de datos'));
  const el = h('div');
  await VIEWS[name](el, arg, () => mine === token);
  if (mine !== token) return;
  view.replaceChildren(el);
  view.scrollTop = 0;
}

const VIEWS = {};

// ---------- torneos
VIEWS.tournaments = async (el, _, alive) => {
  const draw = async () => {
    const [ts, engines] = await Promise.all([call('tournaments'), call('engines')]);
    if (!alive()) return;
    const add = btn('Nuevo torneo', () => go('create'), 'p');
    if (!ts.length) return el.replaceChildren(h('div.head', {}, h('h1', {}, 'Torneos')),
      engines.length < 2
        ? h('div.empty', {}, h('b', {}, 'Primero, los motores'), 'Agrega al menos dos motores UCI y podrás enfrentarlos.', h('br'), btn('Agregar motores', () => go('engines'), 'p'))
        : h('div.empty', {}, h('b', {}, 'Todavía no hay torneos'), `Tienes ${engines.length} motores listos para jugar.`, h('br'), add));
    el.replaceChildren(h('div.head', {}, h('h1.grow', {}, 'Torneos'), add),
      h('table', {}, h('thead', {}, h('tr', {}, ['Nombre', 'Ritmo', 'Motores', 'Partidas', 'Primero', 'Estado'].map((t, i) => h(i === 2 || i === 3 ? 'th.r' : 'th', {}, t)))),
        h('tbody', {}, ts.map(t => rowLink(() => go('tournament', t.id), [
          h('td', {}, t.name), h('td.soft', {}, tcText(t.tc)), h('td.r', {}, t.engines), h('td.r', {}, `${t.done} / ${t.total}`),
          h('td', {}, t.leader || '–'), h('td', { class: t.status === 'running' ? 'good' : 'soft' }, STATUS[t.status])])))));
  };
  await draw();
  listeners.changed = debounce(draw, 400);
};
const rowLink = (f, tds, props = {}) => h('tr.go', { tabindex: '0', onclick: f, onkeydown: e => { if (e.key === 'Enter') f(); }, ...props }, tds);
function debounce(f, ms) { let t, again; const run = async () => { again = false; try { await f(); } finally { t = null; if (again) t = setTimeout(run, ms); } }; return () => { if (t) again = true; else t = setTimeout(run, ms); }; }

// ---------- nuevo torneo
function seg(options, value, onchange) {
  const box = h('div.seg', { role: 'group' });
  const draw = () => box.replaceChildren(...options.map(([v, l]) => h('button', { type: 'button', class: v === value ? 'on' : '', 'aria-pressed': String(v === value), onclick: () => { value = v; draw(); onchange(v); } }, l)));
  draw();
  return box;
}
const num = (v, set, p = {}) => h('input', { type: 'number', value: String(v), min: '0', step: 'any', ...p, oninput: e => set(e.target.value === '' ? NaN : +e.target.value) });
VIEWS.create = async (el, from) => {
  const [engines, sys, ts] = await Promise.all([call('engines'), call('system'), call('tournaments')]);
  const has = new Set(engines.map(e => e.id));
  const s = {
    name: `Torneo ${ts.length + 1}`, format: 'roundrobin', engines: new Set(engines.length <= 8 ? has : []), challenger: engines[0]?.id, gamesPerPair: 10,
    tc: 'clock', base: 60, inc: 0.6, ms: 1, depth: 12, nodes: 100000, concurrency: 1, margin: 100,
    op: { source: 'builtin', random: true, plies: 16, file: null },
    adj: { draw: true, drawFrom: 40, drawMoves: 8, drawCp: 10, resign: true, resignMoves: 4, resignCp: 1000 },
  };
  if (from) {
    const c = from.config, t = c.tc;
    Object.assign(s, { name: `${from.name} (otra vez)`, format: c.format, engines: new Set(c.engines.map(e => e.id).filter(i => has.has(i))), gamesPerPair: c.gamesPerPair, tc: t.type, concurrency: c.concurrency, margin: c.margin, op: { ...s.op, ...c.openings }, adj: { ...s.adj, ...c.adj } });
    if (has.has(c.challenger)) s.challenger = c.challenger;
    if (t.type === 'clock') Object.assign(s, { base: t.base / 1000, inc: t.inc / 1000 }); else if (t.type === 'movetime') s.ms = t.ms / 1000; else s[t.type] = t.n;
    s.op.plies ??= 16;
  }
  const sum = h('span.soft.grow'), chall = h('div.row'), tcBox = h('div.row'), opBox = h('div.row'), warn = h('div.small.soft');
  const refresh = () => {
    const n = s.engines.size, pairs = s.format === 'gauntlet' ? n - 1 : n * (n - 1) / 2, total = Math.max(0, pairs * (s.gamesPerPair || 0));
    let sec = 0;
    if (s.tc === 'clock') sec = 1.7 * (s.base + 60 * s.inc); else if (s.tc === 'movetime') sec = 120 * s.ms;
    sec = sec * total / Math.max(1, s.concurrency);
    const dur = sec ? ` · hasta ${sec < 5400 ? `${Math.ceil(sec / 60)} min` : sec < 172800 ? `${nf(sec / 3600, 1)} h` : `${nf(sec / 86400, 1)} días`} aprox.` : '';
    sum.textContent = n < 2 ? 'Elige al menos dos motores' : `${nf(total)} partidas${dur}`;
    const picked = engines.filter(e => s.engines.has(e.id));
    chall.replaceChildren(...(s.format === 'gauntlet' ? ['Desafiante', h('select', { onchange: e => { s.challenger = +e.target.value; } }, picked.map(e => h('option', { value: String(e.id), selected: e.id === s.challenger }, e.name)))] : []));
    if (s.format === 'gauntlet' && !s.engines.has(s.challenger)) s.challenger = picked[0]?.id;
    const th = Math.max(1, ...picked.map(e => +(Object.entries(e.options).find(([k]) => k.toLowerCase() === 'threads')?.[1] || 1)));
    warn.textContent = th * s.concurrency > sys.cores ? `Ojo: ${s.concurrency} × ${th} hilos supera los ${sys.cores} núcleos de este equipo; los resultados serán menos fiables.` : `Este equipo tiene ${sys.cores} núcleos.`;
  };
  const drawTc = () => {
    const f = { clock: [num(s.base, v => { s.base = v; refresh(); }), 'segundos +', num(s.inc, v => { s.inc = v; refresh(); }), 'por jugada'], movetime: [num(s.ms, v => { s.ms = v; refresh(); }), 'segundos por jugada'], depth: [num(s.depth, v => { s.depth = v; }), 'de profundidad'], nodes: [num(s.nodes, v => { s.nodes = v; }), 'nodos por jugada'] };
    tcBox.replaceChildren(...f[s.tc]);
  };
  const drawOp = () => opBox.replaceChildren(...{
    builtin: [h('span.small.soft', {}, `${sys.openings} aperturas clásicas, de 4 a 8 jugadas. Cada una se juega con ambos colores.`)],
    file: [btn(s.op.file ? 'Cambiar archivo…' : 'Elegir PGN o EPD…', async () => { const f = await call('pickOpenings'); if (f) { s.op.file = f; drawOp(); } }), s.op.file && h('span.small.soft', { title: s.op.file }, s.op.file.split(/[\\/]/).pop()), h('span.small.soft', {}, 'medias jugadas:'), num(s.op.plies, v => { s.op.plies = v; }, { style: 'width:64px' })],
    none: [h('span.small.soft', {}, 'Desde la posición inicial. Los motores tienden a repetir la misma partida.')],
  }[s.op.source].filter(Boolean));
  const chk = (label, val, set) => h('label.ckb', {}, h('input', { type: 'checkbox', checked: val, onchange: e => set(e.target.checked) }), h('span', {}, label));
  const F = (label, ...kids) => h('div.f', {}, h('div.lb', {}, label), h('div', {}, ...kids));
  const G = () => h('div', { style: 'height:8px' });
  drawTc(); drawOp(); refresh();
  el.replaceChildren(h('div.head', {}, h('h1', {}, 'Nuevo torneo')),
    engines.length < 2 ? h('div.empty', {}, h('b', {}, 'Faltan motores'), 'Se necesitan al menos dos.', h('br'), btn('Ir a Motores', () => go('engines'), 'p')) :
    h('form', { onsubmit: async e => {
      e.preventDefault();
      const tc = { clock: { type: 'clock', base: s.base * 1000, inc: s.inc * 1000 }, movetime: { type: 'movetime', ms: s.ms * 1000 }, depth: { type: 'depth', n: s.depth }, nodes: { type: 'nodes', n: s.nodes } }[s.tc];
      const id = await call('createTournament', { name: s.name, format: s.format, engines: engines.map(x => x.id).filter(i => s.engines.has(i)), challenger: s.challenger, gamesPerPair: s.gamesPerPair, tc, concurrency: s.concurrency, margin: s.margin, openings: s.op, adj: s.adj });
      if (!(await call('system')).running) await call('startTournament', id); else toast('Creado en pausa: ya hay otro torneo en marcha.');
      go('tournament', id);
    } },
    F('Nombre', h('input', { value: s.name, style: 'width:100%;max-width:360px', 'aria-label': 'Nombre', oninput: e => { s.name = e.target.value; } })),
    F('Motores', h('div.pick', {}, engines.map(e => h('label', { title: e.name }, h('input', { type: 'checkbox', checked: s.engines.has(e.id), onchange: x => { x.target.checked ? s.engines.add(e.id) : s.engines.delete(e.id); refresh(); } }), h('span', {}, e.name))))),
    F('Formato', h('div.row', {}, seg([['roundrobin', 'Todos contra todos'], ['gauntlet', 'Uno contra el resto']], s.format, v => { s.format = v; refresh(); }), chall), G(),
      h('div.row', {}, num(s.gamesPerPair, v => { s.gamesPerPair = v; refresh(); }, { min: '1', step: '1', 'aria-label': 'Partidas por pareja' }), 'partidas por pareja')),
    F('Ritmo', seg([['clock', 'Reloj'], ['movetime', 'Tiempo fijo'], ['depth', 'Profundidad'], ['nodes', 'Nodos']], s.tc, v => { s.tc = v; drawTc(); refresh(); }), G(), tcBox),
    F('Aperturas', seg([['builtin', 'Incluidas'], ['file', 'Archivo'], ['none', 'Ninguna']], s.op.source, v => { s.op.source = v; drawOp(); }), G(), opBox),
    F('Simultáneas', h('div.row', {}, num(s.concurrency, v => { s.concurrency = v; refresh(); }, { min: '1', step: '1', 'aria-label': 'Partidas simultáneas' }), 'partidas a la vez'), G(), warn),
    h('details', {}, h('summary', {}, 'Adjudicación y márgenes'),
      F('Tablas', chk('Adjudicar tablas', s.adj.draw, v => { s.adj.draw = v; }), h('div.row.small', {}, 'desde la jugada', num(s.adj.drawFrom, v => { s.adj.drawFrom = v; }), 'si ambos marcan ±', num(s.adj.drawCp, v => { s.adj.drawCp = v; }), 'centipeones durante', num(s.adj.drawMoves, v => { s.adj.drawMoves = v; }), 'jugadas')),
      F('Victoria', chk('Adjudicar victoria', s.adj.resign, v => { s.adj.resign = v; }), h('div.row.small', {}, 'si ambos coinciden en más de', num(s.adj.resignCp, v => { s.adj.resignCp = v; }), 'centipeones durante', num(s.adj.resignMoves, v => { s.adj.resignMoves = v; }), 'jugadas')),
      F('Aperturas', chk('Elegirlas al azar', s.op.random, v => { s.op.random = v; })),
      F('Margen de reloj', h('div.row', {}, num(s.margin, v => { s.margin = v; }), 'ms antes de perder por tiempo'))),
    h('div.foot', {}, sum, btn('Cancelar', () => go('tournaments')), h('button.b.p', { type: 'submit' }, 'Comenzar'))));
};

// ---------- torneo
function moveText(sans, startFen) {
  const [, turn, , , , n0] = startFen.split(' ');
  let n = +n0 || 1, w = turn !== 'b';
  return sans.map((m, i) => { const t = w ? `${n}. ${san(m)}` : i ? san(m) : `${n}… ${san(m)}`; if (!w) n++; w = !w; return t; }).join(' ');
}
function liveCard() {
  const P = side => { const o = { name: h('b'), info: h('span.small.soft'), ck: h('span.ck') }; o.el = h(`div.pl.${side}`, {}, h('i.sq'), o.name, o.info, o.ck); return o; };
  const w = P('w'), b = P('b'), board = new Board(), bd = h('div.bd', {}, board.el), pvb = h('div.pv'), pvw = h('div.pv'), mv = h('div.lm.small'), title = h('div.small.soft', { style: 'margin-bottom:12px' });
  b.ck.before(h('span.snd', { title: 'Suena este tablero' }, '♪'));
  let st = null, shown = '', count = 0;
  const o = {
    audible: false,
    el: h('div.live', {}, b.el, bd, w.el, h('div.ex', {}, title, pvb, pvw, mv)),
    set(s) {
      st = s;
      if (shown !== s.fen) {
        
        if (shown && o.audible && s.san.length > count) Sound.move(s.san.at(-1), s.check);
        shown = s.fen; count = s.san.length; board.set(s.fen, s.last, false, s.check);
        mv.textContent = moveText(s.san, s.start); mv.scrollTop = 1e9;
      }
      title.textContent = [`Ronda ${s.round}`, s.opening].filter(Boolean).join(' · ');
      for (const [side, p, nm, pv] of [['w', w, s.white, pvw], ['b', b, s.black, pvb]]) {
        const i = s.info[side];
        p.name.textContent = nm; p.name.title = nm;
        p.info.textContent = i ? `${ev(i)}${i.d ? ' / ' + i.d : ''}` : '';
        pv.replaceChildren(h('b', {}, nm), ' ', h('span.soft', {}, i ? `${ev(i)} · prof. ${i.d ?? '–'}${i.nps ? ` · ${nf(i.nps / 1000)} kn/s` : ''}` : ''), h('br'), i?.pv ? i.pv.map(san).join(' ') : '');
      }
      const e = s.by && s.info[s.by];
      board.eval(e, e ? `${ev(e)}, según ${s.by === 'w' ? s.white : s.black}` : '');
      o.tick();
    },
    tick() {
      if (!st) return;
      for (const [side, p] of [['w', w], ['b', b]]) {
        const on = st.turn === side, used = on ? Date.now() - st.turnAt : 0;
        p.ck.classList.toggle('t', on);
        p.ck.textContent = st.tcType === 'clock' ? clockText(st.clock[side] - used) : on ? clockText(used) : '–';
      }
    },
  };
  return o;
}

VIEWS.tournament = async (el, id, alive) => {
  const head = h('div'), lives = h('div.lives'), table = h('div'), list = h('div'), cards = new Map();
  el.append(head, lives, table, list);
  let t, limit = 100, audible = null;
  // Con varios tableros suena solo uno: el primero, o el que se elija con un clic.
  const listen = k => { audible = k; for (const [i, c] of cards) { c.audible = i === k; c.el.classList.toggle('aud', i === k); } };
  const addLive = s => {
    let c = cards.get(s.id);
    if (!c) { c = liveCard(); cards.set(s.id, c); lives.append(c.el); c.el.addEventListener('click', () => listen(s.id)); if (!cards.has(audible)) listen(s.id); lives.classList.toggle('one', cards.size === 1 && t.config.concurrency === 1); }
    c.set(s);
  };
  const draw = async () => {
    t = await call('tournament', id);
    if (!alive()) return;
    if (!t) return go('tournaments');
    const done = t.games.filter(g => g.status === 'done'), total = t.games.length;
    const running = t.status === 'running';
    const ids = new Set(t.games.filter(g => g.status === 'playing').map(g => g.id));
    for (const [k, c] of cards) if (!ids.has(k)) {
      if (k === audible && done.some(g => g.id === k)) Sound.play('GenericNotify');
      c.el.remove(); cards.delete(k);
    }
    if (!cards.has(audible) && cards.size) listen(cards.keys().next().value);
    lives.classList.toggle('one', t.config.concurrency === 1);
    for (const s of t.live) if (!cards.has(s.id)) addLive(s);
    const remove = async () => {
      if (!confirm(`¿Eliminar «${t.name}»? Las ${done.length} partidas ya jugadas seguirán en la base de datos.`)) return;
      await call('deleteTournament', id); go('tournaments');
    };
    head.replaceChildren(h('div.head', {},
      h('div.grow', {}, h('h1', {}, t.name), h('div.soft.small', {}, `${t.config.format === 'gauntlet' ? 'Uno contra el resto' : 'Todos contra todos'} · ${tcText(t.config.tc)} · ${done.length} de ${total} partidas · ${t.pausing ? 'Pausando al terminar las partidas en curso' : STATUS[t.status]}`)),
      running && !t.pausing && btn('Pausar', () => call('pauseTournament'), '', { title: 'Termina las partidas en curso y se detiene' }),
      running && btn('Detener ya', () => call('stopTournament'), '', { title: 'Descarta las partidas en curso; se jugarán de nuevo al reanudar' }),
      t.status === 'paused' && btn(done.length ? 'Reanudar' : 'Comenzar', () => call('startTournament', id), 'p', { disabled: t.busy, title: t.busy ? 'Hay otro torneo en marcha' : null }),
      done.length > 0 && btn('Exportar PGN', async () => { const n = await call('exportPgn', { tournament: id }, t.name); if (n) toast(`${n} partidas exportadas.`); }),
      btn('Repetir', () => go('create', t), '', { title: 'Nuevo torneo con esta misma configuración' }),
      !running && btn('Eliminar', remove, 'd')), h('div.bar', {}, h('i', { style: `width:${100 * done.length / total}%` })));
    const st = t.standings;
    table.replaceChildren(h('h2', {}, 'Clasificación'), h('div.scroll', {}, h('table', {},
      h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'Motor'), h('th.r', {}, 'Puntos'), h('th.r', {}, 'PJ'), h('th.r', {}, 'G'), h('th.r', {}, 'E'), h('th.r', {}, 'P'), h('th.r', {}, '%'),
        h('th.r', { title: 'Diferencia de Elo respecto del promedio de sus rivales, con intervalo del 95 %' }, 'Elo rel.'), st.length <= 16 && st.map((_, i) => h('th.c', {}, i + 1)))),
      h('tbody', {}, st.map((r, i) => h('tr', {}, h('td.soft', {}, i + 1), h('td', {}, r.name), h('td.r', {}, h('b', {}, pts(r.pts))), h('td.r', {}, r.n), h('td.r', {}, r.w), h('td.r', {}, r.d), h('td.r', {}, r.l), h('td.r', {}, r.n ? nf(r.pct, 1) : '–'),
        h('td.r', {}, r.elo == null ? '–' : `${r.elo >= 0 ? '+' : '−'}${nf(Math.abs(r.elo))}`, r.err != null && h('span.soft.small', {}, ` ± ${nf(r.err)}`)),
        st.length <= 16 && st.map(o => h('td.c', { class: o.id === r.id ? 'soft' : '', title: r.vs[o.id] ? `${r.name} – ${o.name}: ${pts(r.vs[o.id].pts)} de ${r.vs[o.id].n}` : null }, o.id === r.id ? '×' : r.vs[o.id] ? pts(r.vs[o.id].pts) : '·'))))))));
    const recent = done.sort((a, b) => b.finished - a.finished || b.id - a.id);
    list.replaceChildren(...(recent.length ? [h('h2', {}, 'Partidas'), gamesTable(recent.slice(0, limit), false), recent.length > limit && h('div', { style: 'padding:12px 0' }, btn('Mostrar más', () => { limit += 200; draw(); }))].filter(Boolean) : []));
  };
  await draw();
  listeners.changed = debounce(draw, 150);
  listeners.live = e => { if (e.game.tid === id && t.status === 'running') addLive(e.game); };
  const timer = setInterval(() => cards.forEach(c => c.tick()), 100);
  cleanup = () => clearInterval(timer);
};

function gamesTable(games, withTournament) {
  return h('table', {}, h('thead', {}, h('tr', {}, ['Blancas', 'Negras', 'Resultado', 'Final', 'Apertura', 'Jugadas', withTournament ? 'Torneo' : 'Ronda', 'Fecha'].map(t => h(t === 'Resultado' ? 'th.c' : t === 'Jugadas' ? 'th.r' : 'th', {}, t)))),
    h('tbody', {}, games.map(g => rowLink(() => go('game', { id: g.id, back: route }), [
      h('td', { style: g.result === '1-0' ? 'font-weight:600' : null }, g.white_name), h('td', { style: g.result === '0-1' ? 'font-weight:600' : null }, g.black_name), h('td.c', { style: 'white-space:nowrap' }, res(g.result)),
      h('td.soft.small', {}, g.reason), h('td.soft.small', {}, g.opening_name || '–'), h('td.r', {}, Math.ceil(g.plies / 2)), h('td.soft.small', {}, withTournament ? g.tournament_name : g.round), h('td.soft.small', { style: 'white-space:nowrap' }, dateText(g.finished))]))));
}

// ---------- base de partidas
const gf = { text: '', result: '', limit: 100 };
VIEWS.games = async (el, _, alive) => {
  const body = h('div'), count = h('span.soft');
  const exp = btn('Exportar PGN', async () => { const n = await call('exportPgn', { ...gf }, 'Partidas de Liza'); if (n) toast(`${n} partidas exportadas.`); });
  let seq = 0;
  const draw = async () => {
    const mine = ++seq, r = await call('games', gf);
    if (!alive() || mine !== seq) return;
    count.textContent = `${nf(r.total)} partidas`; exp.disabled = !r.total;
    body.replaceChildren(...(r.games.length ? [gamesTable(r.games, true), r.total > r.games.length && h('div', { style: 'padding:12px 0' }, btn('Mostrar más', () => { gf.limit += 300; draw(); }))].filter(Boolean)
      : [h('div.empty', {}, gf.text || gf.result ? 'Ninguna partida coincide con la búsqueda.' : [h('b', {}, 'Aquí quedarán todas las partidas'), 'Cada partida terminada se guarda sola, con evaluaciones y tiempos.'])]));
  };
  el.append(h('div.head', {}, h('h1', {}, 'Partidas'), count, h('div.grow'),
    h('input', { type: 'search', placeholder: 'Motor, torneo, apertura…', 'aria-label': 'Buscar', value: gf.text, style: 'width:240px', oninput: e => { gf.text = e.target.value; gf.limit = 100; draw(); } }),
    h('select', { 'aria-label': 'Resultado', onchange: e => { gf.result = e.target.value; draw(); } }, [['', 'Todos los resultados'], ['1-0', 'Ganan blancas'], ['0-1', 'Ganan negras'], ['1/2-1/2', 'Tablas']].map(([v, l]) => h('option', { value: v, selected: v === gf.result }, l))), exp), body);
  await draw();
  listeners.changed = debounce(draw, 1000);
};

// ---------- visor
let aEngine = null, aMs = 0.5;
VIEWS.game = async (el, { id, back }, alive) => {
  const [g, engines, sys] = await Promise.all([call('game', id), call('engines'), call('system')]);
  if (!alive()) return;
  if (!g) return go('games');
  if (!engines.some(e => e.id === aEngine)) aEngine = engines[0]?.id;
  let ply = g.moves.length, flip = false, live = false, busy = false;
  const board = new Board(), bd = board.el, mv = h('div.mv'), gr = h('div'), lines = h('div.lines.small'), info = h('div.small.soft', { style: 'padding:8px 0;min-height:36px' }), mark = {}, moveBtns = [];
  const fenAt = p => p ? g.moves[p - 1].fen : g.start.fen;
  const top = h('div.pl'), bottom = h('div.pl');

  const judge = () => {
    for (const k in mark) delete mark[k];
    const a = g.analysis?.evals;
    if (!a) return;
    g.moves.forEach((m, i) => {
      if (m.book || !a[i + 1]) return;
      const white = (g.start.turn === 'w') === (i % 2 === 0);
      const loss = (winp(a[i]) - winp(a[i + 1])) * (white ? 1 : -1);
      if (loss > .3) mark[i] = '??'; else if (loss > .2) mark[i] = '?'; else if (loss > .1) mark[i] = '?!';
    });
  };
  const drawMoves = () => {
    judge(); moveBtns.length = 0;
    const kids = []; let n = g.start.n, w = g.start.turn === 'w';
    if (!w) kids.push(h('span.n', {}, n), h('span', {}, '…'));
    g.moves.forEach((m, i) => {
      if (w) kids.push(h('span.n', {}, n));
      const b = h('button', { class: m.book ? 'bk' : '', title: m.book ? 'Apertura' : `${m.d ? `Profundidad ${m.d} · ` : ''}${m.ms != null ? secs(m.ms) + ' s' : ''}`, onclick: () => show(i + 1) }, h('span', {}, san(m.san), mark[i] && h('em', {}, mark[i])), h('i', {}, ev(g.analysis?.evals[i + 1] || m)));
      moveBtns.push(b); kids.push(b);
      if (!w) n++; w = !w;
    });
    mv.replaceChildren(...kids);
  };
  const drawGraph = () => {
    const N = Math.max(1, g.moves.length), W = 600, H = 92, X = p => p / N * W, Y = e => 4 + (1 - winp(e)) * (H - 8);
    const path = pts => pts.length ? 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') : '';
    const side = s => g.moves.map((m, i) => [m, i]).filter(([m, i]) => (m.cp != null || m.mate != null) && ((g.start.turn === 'w') === (i % 2 === 0)) === (s === 'w')).map(([m, i]) => [X(i + 1), Y(m)]);
    const an = g.analysis?.evals.map((e, i) => [e, i]).filter(([e]) => e.cp != null || e.mate != null).map(([e, i]) => [X(i), Y(e)]);
    gr.innerHTML = `<svg class="graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Evaluación a lo largo de la partida"><g fill="none" vector-effect="non-scaling-stroke">
      <path d="M0 ${H / 2}H${W}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>
      <path d="${path(side('w'))}" stroke="var(--accent)" stroke-width="1.6" opacity="${an ? .4 : 1}" vector-effect="non-scaling-stroke"/><path d="${path(side('b'))}" stroke="var(--gr-b)" stroke-width="1.6" opacity="${an ? .4 : 1}" vector-effect="non-scaling-stroke"/>
      ${an ? `<path d="${path(an)}" stroke="var(--ink)" stroke-width="1.8" vector-effect="non-scaling-stroke"/>` : ''}<path id="cur" stroke="var(--soft)" vector-effect="non-scaling-stroke"/></g></svg>
      <div class="small soft" style="margin-top:5px"><i class="key" style="background:var(--accent)"></i>según blancas &nbsp; <i class="key" style="background:var(--gr-b)"></i>según negras${an ? ' &nbsp; <i class="key" style="background:var(--ink)"></i><span id="who"></span>' : ''}</div>`;
    if (an) $('#who', gr).textContent = `${g.analysis.engine}, ${secs(g.analysis.ms)} s por posición`;
    $('.graph', gr).onclick = e => { const r = e.currentTarget.getBoundingClientRect(); show(Math.round((e.clientX - r.left) / r.width * N)); };
  };
  const evalAt = p => {
    const a = g.analysis?.evals[p];
    if (a && (a.won || a.cp != null || a.mate)) return [a, g.analysis.engine];
    if (p === g.moves.length && /mate/i.test(g.reason)) return [{ won: g.result === '1-0' ? 1 : -1 }, 'resultado'];
    for (let i = p - 1; i >= 0; i--) { const m = g.moves[i]; if (m.cp != null || m.mate != null) return [m, fenAt(i).split(' ')[1] === 'w' ? g.white_name : g.black_name]; }
    return [null, ''];
  };
  const show = p => {
    const before = ply;
    ply = Math.max(0, Math.min(g.moves.length, p));
    const m = g.moves[ply - 1];
    board.set(fenAt(ply), m?.u, flip, (m || g.start).check);
    if (ply === before + 1) Sound.move(m.san, m.check);
    const [e, who] = evalAt(ply);
    board.eval(e, e ? `${ev(e)}, según ${who}` : '');
    moveBtns.forEach((b, i) => b.classList.toggle('on', i === ply - 1));
    const b = moveBtns[ply - 1]; if (b && mv.isConnected) { const r = b.offsetTop - mv.offsetTop; if (r < mv.scrollTop || r > mv.scrollTop + mv.clientHeight - 30) mv.scrollTop = r - mv.clientHeight / 2; } else mv.scrollTop = 0;
    $('#cur', gr)?.setAttribute('d', `M${ply / Math.max(1, g.moves.length) * 600} 0V92`);
    const best = mark[ply - 1] && g.analysis.evals[ply - 1].best;
    info.textContent = ply === g.moves.length ? `${res(g.result)} · ${g.reason}` : best && best !== m.san ? `Mejor era ${san(best)}` : m?.book ? g.opening_name || 'Apertura' : '';
    for (const [box, s] of [[top, flip ? 'w' : 'b'], [bottom, flip ? 'b' : 'w']]) {
      let c = null; for (let i = ply - 1; i >= 0; i--) if ((fenAt(i).split(' ')[1] === s) && g.moves[i].clk != null) { c = g.moves[i].clk; break; }
      box.className = 'pl ' + s; box.replaceChildren(h('i.sq'), h('b', {}, s === 'w' ? g.white_name : g.black_name), c != null ? h('span.ck', {}, clockText(c)) : '');
    }
    if (live) call('analyze', aEngine, fenAt(ply)).catch(() => setLive(false));
  };
  const liveBtn = btn('Motor en vivo', () => setLive(!live), '', { disabled: !engines.length });
  const setLive = v => { live = v; liveBtn.classList.toggle('on', v); liveBtn.setAttribute('aria-pressed', String(v)); if (v) { lines.replaceChildren(h('span.soft', {}, 'Pensando…')); call('analyze', aEngine, fenAt(ply)).catch(() => setLive(false)); } else { call('analyzeStop'); lines.replaceChildren(); } };
  listeners.lines = e => { if (!live || e.fen !== fenAt(ply)) return; if (e.lines[0]) board.eval(e.lines[0], `${ev(e.lines[0])}, motor en vivo`); lines.replaceChildren(...(e.lines.length ? e.lines.map(l => h('div', {}, h('b', {}, ev(l)), h('span.soft', {}, l.d ?? ''), h('span', {}, moveText(l.pv, e.fen)))) : [h('span.soft', {}, 'La partida terminó en esta posición.')])); };
  const full = btn('Analizar partida', async () => {
    if (busy) return call('analyzeGameStop');
    busy = true; full.textContent = 'Cancelar 0 %';
    try { const a = await call('analyzeGame', aEngine, id, aMs * 1000); if (a && alive()) { g.analysis = a; drawMoves(); drawGraph(); show(ply); } }
    finally { busy = false; full.textContent = 'Analizar partida'; }
  }, '', { disabled: !engines.length });
  listeners.analysis = e => { if (busy && e.id === id) full.textContent = `Cancelar ${Math.floor(100 * e.done / e.total)} %`; };
  const nav = (t, l, f) => btn(t, f, '', { 'aria-label': l, title: l });
  el.append(h('div.head', {}, btn('Volver', () => go(...(back || ['games']))), h('div.grow', {}, h('h1', { style: 'font-size:18px' }, `${g.white_name} – ${g.black_name}`), h('div.soft.small', {}, [g.tournament_name, g.round && `ronda ${g.round}`, tcText(g.tc), dateText(g.finished)].filter(Boolean).join(' · '))),
    btn('Copiar PGN', async () => { await call('copy', await call('pgn', id)); toast('PGN copiado.', 1500); }), btn('Copiar FEN', async () => { await call('copy', fenAt(ply)); toast('FEN copiado.', 1500); }),
    btn('Eliminar', async () => { if (confirm('¿Eliminar esta partida de la base de datos? No se puede deshacer.')) { await call('deleteGame', id); go(...(back || ['games'])); } }, 'd')),
  h('div.viewer', {}, h('div', {}, top, bd, bottom, h('div.row', {}, nav('⏮', 'Inicio', () => show(0)), nav('◀', 'Anterior', () => show(ply - 1)), nav('▶', 'Siguiente', () => show(ply + 1)), nav('⏭', 'Final', () => show(g.moves.length)), btn('Girar', () => { flip = !flip; show(ply); })), info),
    h('div.side', {}, gr, mv, h('div.row', {}, h('select', { 'aria-label': 'Motor de análisis', style: 'max-width:190px', onchange: e => { aEngine = +e.target.value; if (live) show(ply); } }, engines.map(e => h('option', { value: String(e.id), selected: e.id === aEngine }, e.name))), liveBtn, full, num(aMs, v => { aMs = v; }, { style: 'width:66px', 'aria-label': 'Segundos por posición' }), h('span.small.soft', {}, 's por posición')),
      sys.running && h('div.small.soft', {}, 'Hay un torneo en marcha: analizar ahora le quita procesador a los motores que juegan.'), lines)));
  drawMoves(); drawGraph(); show(ply);
  const keys = e => {
    if (/INPUT|SELECT/.test(e.target.tagName)) return;
    const k = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: g.moves.length }[e.key];
    if (k !== undefined) { e.preventDefault(); show(k); }
  };
  document.addEventListener('keydown', keys);
  cleanup = () => { document.removeEventListener('keydown', keys); call('analyzeStop'); if (busy) call('analyzeGameStop'); };
  requestAnimationFrame(() => show(ply));
};

// ---------- motores
VIEWS.engines = async (el, _, alive) => {
  const draw = async () => {
    const es = await call('engines');
    if (!alive()) return;
    const add = btn('Agregar motor', async () => {
      const path = await call('pickEngine');
      if (!path) return;
      add.disabled = true; add.textContent = 'Comprobando…';
      try { const e = await call('addEngine', { path }); toast(`${e.name} agregado.`, 2500); } finally { draw(); }
    }, 'p');
    const label = e => { const o = Object.entries(e.options); return o.length ? o.map(([k, v]) => `${k} = ${v === '' ? 'vacío' : v}`).join(', ') : 'Por defecto'; };
    el.replaceChildren(h('div.head', {}, h('h1.grow', {}, 'Motores'), add), es.length
      ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Nombre'), h('th', {}, 'Autor'), h('th', {}, 'Opciones'))), h('tbody', {}, es.map(e => rowLink(() => go('engine', e.id), [h('td', {}, e.name), h('td.soft.small', {}, e.author), h('td.soft.small', {}, label(e))]))))
      : h('div.empty', {}, h('b', {}, 'Agrega tu primer motor'), 'Elige el ejecutable de cualquier motor UCI: Stockfish, Leela, Berserk, el tuyo. Liza le pregunta su nombre y sus opciones.'));
  };
  await draw();
};
VIEWS.engine = async (el, id, alive) => {
  const e = (await call('engines')).find(x => x.id === id);
  if (!alive()) return;
  if (!e) return go('engines');
  const opts = { ...e.options };
  const set = (o, v) => { if (String(v) === String(o.def)) delete opts[o.name]; else opts[o.name] = v; };
  const field = o => {
    const v = opts[o.name] ?? o.def, a = { 'aria-label': o.name };
    if (o.type === 'check') return h('input', { type: 'checkbox', checked: String(v) === 'true', style: 'margin-top:10px', onchange: x => set(o, String(x.target.checked)), ...a });
    if (o.type === 'combo') return h('select', { onchange: x => set(o, x.target.value), ...a }, o.vars.map(k => h('option', { value: k, selected: k === v }, k)));
    if (o.type === 'spin') return h('div.row', {}, h('input', { type: 'number', value: String(v), min: String(o.min), max: String(o.max), onchange: x => { x.target.value = String(Math.min(o.max, Math.max(o.min, Math.round(+x.target.value || 0)))); set(o, x.target.value); }, ...a }), h('span.small.soft', {}, `de ${nf(o.min)} a ${nf(o.max)}`));
    return h('input', { value: v, style: 'width:100%', onchange: x => set(o, x.target.value), ...a });
  };
  const F = (l, k) => h('div.f', {}, h('div.lb', {}, l), k);
  const name = h('input', { value: e.name, style: 'width:100%', 'aria-label': 'Nombre' }), args = h('input', { value: e.args, style: 'width:100%', 'aria-label': 'Argumentos', placeholder: 'Opcional' });
  const save = async () => { await call('saveEngine', { id, name: name.value, args: args.value, options: opts }); };
  const rank = o => ({ Threads: 0, Hash: 1 }[o.name] ?? 2);
  el.append(h('div.head', {}, btn('Volver', () => go('engines')), h('h1.grow', {}, e.name),
    btn('Duplicar', async () => { await save(); go('engine', await call('duplicateEngine', id)); }, '', { title: 'Para enfrentar el mismo motor con distintas opciones' }),
    btn('Quitar', async () => { if (confirm(`¿Quitar ${e.name} de la lista? Sus partidas se conservan.`)) { await call('deleteEngine', id); go('engines'); } }, 'd')),
  h('form', { onsubmit: async x => { x.preventDefault(); await save(); toast('Guardado.', 1500); go('engines'); } },
    F('Nombre', name), F('Archivo', h('div.small.soft', { style: 'padding-top:8px;overflow-wrap:anywhere' }, e.path)), F('Argumentos', args),
    e.available.filter(o => o.type !== 'button' && !/^(MultiPV|Ponder|UCI_(AnalyseMode|Chess960|ShowWDL))$/i.test(o.name)).sort((a, b) => rank(a) - rank(b)).map(o => F(o.name, field(o))),
    h('div.foot', {}, h('span.soft.small.grow', {}, 'Los torneos ya creados conservan las opciones con que empezaron.'), h('button.b.p', { type: 'submit' }, 'Guardar'))));
};

go('tournaments');
