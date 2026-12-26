// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
const view = $('#view');

// ---------- navegación
let route = null, cleanup = null, miniOpen = false;
const listeners = {};
window.liza.on(e => {
  if (e.type === 'problem') toast(e.message, 12000);
  if (e.type === 'mini') miniOpen = e.open;
  if (e.type === 'phone') phoneChanged();
  if (e.type === 'update') updateChanged();
  if (e.type === 'updates-open') updateDialog();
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
  $('#nav').replaceChildren(h('div.brand', {}, 'Liza Chess'),
    ...TABS.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', 'aria-current': k === tab ? 'page' : null, onclick: () => go(k) }, l)),
    h('div.sp'), h('button.small', { id: 'phone', onclick: phoneDialog, title: 'Mirar los torneos desde el teléfono, en la misma red wifi' }, 'Ver en el teléfono'), h('button.small', { 'aria-pressed': String(Sound.on), title: 'Sonido de las jugadas', onclick: e => { Sound.toggle(); e.currentTarget.textContent = `Sonido: ${Sound.on ? 'sí' : 'no'}`; e.currentTarget.setAttribute('aria-pressed', String(Sound.on)); } }, `Sonido: ${Sound.on ? 'sí' : 'no'}`), h('button.small', { onclick: () => call('openData'), title: 'Abre la carpeta con el archivo liza.db' }, 'Base de datos'), h('button.small', { onclick: updateDialog }, 'Buscar actualizaciones'));
  phoneMark();
  const el = h('div');
  await VIEWS[name](el, arg, () => mine === token);
  if (mine !== token) return;
  view.replaceChildren(el);
  view.scrollTop = 0;
}

// ---------- ver en el teléfono
let phoneOn = false, drawPhone = null;
const phoneMark = () => $('#phone')?.classList.toggle('lit', phoneOn);
async function phoneChanged() { phoneOn = (await call('phone')).on; phoneMark(); drawPhone?.(); }
function phoneDialog() {
  const box = h('div'), dlg = h('dialog.phone-box', { 'aria-label': 'Ver en el teléfono', onclick: e => { if (e.target === dlg) dlg.close(); } }, box);
  let busy = false, before = '';
  const act = async f => { if (busy) return; busy = true; try { await f(); } catch {} finally { busy = false; before = ''; draw(); } }; // el error ya se avisó
  const draw = async () => {
    const s = await call('phone');
    if (!dlg.isConnected || busy || before === JSON.stringify(s)) return; // sin cambios, no se redibuja: no se pierde el foco
    before = JSON.stringify(s);
    const focus = document.activeElement?.dataset?.k;
    const many = s.addresses.length > 1;
    box.replaceChildren(h('div.row', {}, h('h1.grow', {}, 'Ver en el teléfono'), btn('Cerrar', () => dlg.close(), '', { 'data-k': 'close' })),
      h('label.ckb.switch', {}, h('input', { type: 'checkbox', role: 'switch', 'data-k': 'on', checked: s.on, disabled: !s.on && !s.addresses.length, onchange: e => act(() => call('phoneSet', { on: e.target.checked })) }), h('span', {}, s.on ? 'Encendido' : 'Apagado')),
      many || s.gone ? h('div.row', {}, h('span.soft', {}, 'Red'), h('select', { 'aria-label': 'Red', 'data-k': 'net', onchange: e => act(() => call('phoneSet', { on: s.on, address: e.target.value })) },
        s.gone && h('option', { value: s.address, selected: true, disabled: true }, `${s.address} (desconectada)`), s.addresses.map(a => h('option', { value: a.address, selected: a.address === (s.address || s.chosen) }, `${a.address} · ${a.name}${a.virtual ? ' · red virtual' : ''}`)))) : '',
      ...(s.on ? [
        s.gone ? h('p.bad', {}, 'Este equipo cambió de red. Elige la nueva y vuelve a escanear el código.') : h('div', { html: `<svg class="qr" viewBox="0 0 ${s.qr.size} ${s.qr.size}" role="img" aria-label="Código QR con la dirección" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${s.qr.path}" fill="#000"/></svg>` }),
        h('p.small.url', {}, s.url),
        h('p.soft.small', { role: 'status' }, s.watching ? `${s.watching} ${s.watching === 1 ? 'teléfono mirando' : 'teléfonos mirando'}.` : 'Escanea el código con la cámara del teléfono, conectado a la misma red wifi.'),
        s.lonely && h('div.help', { role: 'note' }, h('b', {}, '¿No conecta?'), h('ul', {},
          h('li', {}, 'El teléfono tiene que estar en la misma red que este equipo: ni datos móviles ni una wifi de invitados.'),
          many && h('li', {}, 'Prueba otra red de la lista de arriba y vuelve a escanear el código.'),
          s.windows && h('li', {}, 'En Windows, permite Liza Chess en redes privadas: Seguridad de Windows → Firewall → Permitir una aplicación. Liza Chess nunca cambia el cortafuegos.'))),
        h('div.row', {}, btn('Copiar dirección', async () => { await call('copy', s.url); toast('Dirección copiada.', 1500); }, '', { 'data-k': 'copy' }), btn('Renovar clave', () => act(() => call('phoneRenew')), '', { 'data-k': 'key', title: 'La dirección anterior deja de servir y se desconecta a quien esté mirando' })),
      ] : [h('p.soft', {}, s.addresses.length ? 'Muestra las partidas en vivo, la tabla y las partidas terminadas en el navegador del teléfono, sin instalar nada. Solo se puede mirar.' : 'Este equipo no está conectado a una red local.')]),
      h('p.soft.small', {}, 'Quien tenga la dirección puede mirar mientras esté encendido. La conexión no va cifrada: úsala solo en una red de confianza. Se apaga al cerrar Liza Chess.'));
    if (focus) $(`[data-k="${focus}"]`, box)?.focus();
  };
  drawPhone = draw;
  const timer = setInterval(draw, 2000); // por si el equipo cambia de red
  dlg.addEventListener('close', () => { clearInterval(timer); drawPhone = null; document.body.append($('#toast')); dlg.remove(); });
  dlg.append($('#toast')); // un cuadro modal tapa lo que queda fuera de él
  document.body.append(dlg); dlg.showModal(); draw();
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
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-,]/g, ' ');
const FEW_LINES = 6; // con menos variantes que estas, conviene partir de la posición base
// Temas de apertura: buscador, tema propio y modo. `need` dice cuántas parejas hay y cuántas variantes juega cada una.
function themePicker(op, need, ready) {
  let all = [], turn = 0;
  const list = h('div.pick.themes'), chosen = h('div.row'), info = h('div.small.soft', { role: 'status' });
  const noSubmit = f => e => { if (e.key === 'Enter') { e.preventDefault(); f?.(); } };
  const has = t => op.themes.some(x => x.moves === t.moves);
  const toggle = t => { op.themes = has(t) ? op.themes.filter(x => x.moves !== t.moves) : [...op.themes, { name: t.name, moves: t.moves }]; drawList(); draw(); };
  const find = h('input', { type: 'search', placeholder: 'Buscar tema: Najdorf, Francesa…', 'aria-label': 'Buscar tema', oninput: () => drawList(), onkeydown: noSubmit() });
  const own = h('input.grow', { placeholder: 'o escribe sus jugadas: 1. e4 c5 2. c3', 'aria-label': 'Jugadas del tema propio', onkeydown: noSubmit(() => add()) });
  const add = async () => {
    const t = await call('ownTheme', own.value);
    own.value = '';
    if (!has(t)) toggle(all.find(x => x.moves === t.moves) || t);
  };
  const drawList = () => {
    const q = plain(find.value).split(/\s+/).filter(Boolean);
    const hits = all.filter(t => q.every(w => plain(`${t.name} ${t.alias}`).includes(w)));
    list.replaceChildren(...hits.map(t => h('label', { title: `${t.name}: ${t.lines} ${t.lines === 1 ? 'variante' : 'variantes'}` }, h('input', { type: 'checkbox', checked: has(t), onchange: () => toggle(t) }), h('span', {}, t.name), h('span.small.soft.n', {}, nf(t.lines)))));
    if (!hits.length && all.length) list.append(h('span.small.soft', {}, 'Ningún tema coincide. Puedes escribir sus jugadas.'));
  };
  const draw = async () => {
    const mine = ++turn;
    chosen.replaceChildren(...op.themes.map(t => btn(`${t.name} ×`, () => toggle(t), 'small', { 'aria-label': `Quitar ${t.name}` })));
    if (!op.themes.length) { info.textContent = 'Elige uno o varios temas.'; return; }
    const { known, n, none } = await call('themeCount', op.themes);
    if (mine !== turn) return;
    if (!op.picked) { op.mode = known < FEW_LINES ? 'base' : 'lines'; drawMode(); }
    if (op.mode === 'base') {
      info.replaceChildren(known >= FEW_LINES ? '' : known ? `Solo hay ${known} ${known === 1 ? 'variante conocida' : 'variantes conocidas'}. ` : 'No hay variantes conocidas. ',
        'Los motores piensan desde la posición del tema. Ojo: las partidas pueden repetirse.');
      return;
    }
    const { pairs, per } = need(), total = pairs * per;
    info.replaceChildren(`${nf(n)} ${n === 1 ? 'variante distinta' : 'variantes distintas'}. Cada una se juega con ambos colores.`,
      ...(total > n ? [h('br'), `Ojo: estas partidas necesitan ${nf(total)}, así que se repetirán${pairs > 1 && per <= n ? ', aunque ninguna pareja jugará dos veces la misma' : ''}.`] : []),
      ...(none.length ? [h('br'), `Sin variantes conocidas, se ${none.length > 1 ? 'juegan' : 'juega'} desde su posición: ${none.join('; ')}.`] : []));
  };
  const modeBox = h('div');
  const drawMode = () => modeBox.replaceChildren(seg([['base', 'Desde la posición base'], ['lines', 'Con variantes']], op.mode, v => { op.mode = v; op.picked = true; draw(); }));
  drawMode();
  call('themes').then(t => { all = t; drawList(); });
  drawList(); draw(); ready(draw);
  return h('div.tema', {}, h('div.row', {}, find, own, btn('Agregar', add)), list, chosen, modeBox, info);
}
const num = (v, set, p = {}) => h('input', { type: 'number', value: String(v), min: '0', step: 'any', ...p, oninput: e => set(e.target.value === '' ? NaN : +e.target.value) });
VIEWS.create = async (el, from) => {
  const [engines, sys, ts] = await Promise.all([call('engines'), call('system'), call('tournaments')]);
  const has = new Set(engines.map(e => e.id));
  const s = {
    name: `Torneo ${ts.length + 1}`, format: 'roundrobin', engines: new Set(engines.length <= 8 ? has : []), challenger: engines[0]?.id, gamesPerPair: 10,
    tc: 'clock', base: 60, inc: 0.6, ms: 1, depth: 12, nodes: 100000, concurrency: 1, margin: 100,
    op: { source: 'builtin', random: true, plies: 16, file: null, themes: [], mode: 'lines' },
    adj: { draw: true, drawFrom: 40, drawMoves: 8, drawCp: 10, resign: true, resignMoves: 4, resignCp: 1000 },
  };
  if (from) {
    const c = from.config, t = c.tc;
    Object.assign(s, { name: `${from.name} (otra vez)`, format: c.format, engines: new Set(c.engines.map(e => e.id).filter(i => has.has(i))), gamesPerPair: c.gamesPerPair, tc: t.type, concurrency: c.concurrency, margin: c.margin, op: { ...s.op, ...c.openings }, adj: { ...s.adj, ...c.adj } });
    if (has.has(c.challenger)) s.challenger = c.challenger;
    if (t.type === 'clock') Object.assign(s, { base: t.base / 1000, inc: t.inc / 1000 }); else if (t.type === 'movetime') s.ms = t.ms / 1000; else s[t.type] = t.n;
    s.op.plies ??= 16;
    s.op.picked = !!c.openings.mode; // al repetir, manda el modo del torneo original
  }
  const sum = h('span.soft.grow'), chall = h('div.row'), tcBox = h('div.row'), opBox = h('div.row'), warn = h('div.small.soft');
  let drawThemes = null; // solo con «Tema» a la vista
  const refresh = () => {
    const n = s.engines.size, pairs = s.format === 'gauntlet' ? n - 1 : n * (n - 1) / 2, total = Math.max(0, pairs * (s.gamesPerPair || 0));
    let sec = 0;
    if (s.tc === 'clock') sec = 1.7 * (s.base + 60 * s.inc); else if (s.tc === 'movetime') sec = 120 * s.ms;
    sec = sec * total / Math.max(1, s.concurrency);
    drawThemes?.();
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
  const drawOp = () => { drawThemes = null; opBox.replaceChildren(...{
    theme: [themePicker(s.op, () => {
      const n = s.engines.size, pairs = s.format === 'gauntlet' ? n - 1 : n * (n - 1) / 2, per = Math.ceil((s.gamesPerPair || 0) / 2);
      return { pairs: Math.max(0, pairs), per };
    }, f => { drawThemes = f; })],
    builtin: [h('span.small.soft', {}, `${sys.openings} aperturas clásicas, de 4 a 8 jugadas. Cada una se juega con ambos colores.`)],
    file: [btn(s.op.file ? 'Cambiar archivo…' : 'Elegir PGN o EPD…', async () => { const f = await call('pickOpenings'); if (f) { s.op.file = f; drawOp(); } }), s.op.file && h('span.small.soft', { title: s.op.file }, s.op.file.split(/[\\/]/).pop()), h('span.small.soft', {}, 'medias jugadas:'), num(s.op.plies, v => { s.op.plies = v; }, { style: 'width:64px' })],
    none: [h('span.small.soft', {}, 'Desde la posición inicial. Los motores tienden a repetir la misma partida.')],
  }[s.op.source].filter(Boolean)); };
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
    F('Aperturas', seg([['builtin', 'Incluidas'], ['file', 'Archivo'], ['theme', 'Tema'], ['none', 'Ninguna']], s.op.source, v => { s.op.source = v; drawOp(); }), G(), opBox),
    F('Simultáneas', h('div.row', {}, num(s.concurrency, v => { s.concurrency = v; refresh(); }, { min: '1', step: '1', 'aria-label': 'Partidas simultáneas' }), 'partidas a la vez'), G(), warn),
    h('details', {}, h('summary', {}, 'Adjudicación y márgenes'),
      F('Tablas', chk('Adjudicar tablas', s.adj.draw, v => { s.adj.draw = v; }), h('div.row.small', {}, 'desde la jugada', num(s.adj.drawFrom, v => { s.adj.drawFrom = v; }), 'si ambos marcan ±', num(s.adj.drawCp, v => { s.adj.drawCp = v; }), 'centipeones durante', num(s.adj.drawMoves, v => { s.adj.drawMoves = v; }), 'jugadas')),
      F('Victoria', chk('Adjudicar victoria', s.adj.resign, v => { s.adj.resign = v; }), h('div.row.small', {}, 'si ambos coinciden en más de', num(s.adj.resignCp, v => { s.adj.resignCp = v; }), 'centipeones durante', num(s.adj.resignMoves, v => { s.adj.resignMoves = v; }), 'jugadas')),
      F('Aperturas', chk('Elegirlas al azar', s.op.random, v => { s.op.random = v; })),
      F('Margen de reloj', h('div.row', {}, num(s.margin, v => { s.margin = v; }), 'ms antes de perder por tiempo'))),
    h('div.foot', {}, sum, btn('Cancelar', () => go('tournaments')), h('button.b.p', { type: 'submit' }, 'Comenzar'))));
};

// ---------- torneo
VIEWS.tournament = async (el, id, alive) => {
  const head = h('div'), lives = h('div.lives'), table = h('div'), list = h('div'), slots = new Map(); // puesto → LiveSlot
  el.append(head, lives, table, list);
  trackTop(head, lives);
  let t, limit = 100, follow = null;
  // Con varios tableros suena solo uno: el primero, o el que se elija con un clic.
  // Si está abierto el mini tablero, el sonido sale de ahí.
  const mark = () => { for (const [k, x] of slots) { x.card.audible = k === follow && !miniOpen; x.card.el.classList.toggle('aud', k === follow); } };
  const push = s => {
    let x = slots.get(s.slot);
    if (!x) {
      x = new LiveSlot(() => { x.card.el.remove(); slots.delete(s.slot); });
      slots.set(s.slot, x);
      addGrip(x.card.board.el, 'vivo');
      const after = [...slots.keys()].filter(k => k > s.slot).sort((a, b) => a - b)[0];
      lives.insertBefore(x.card.el, after === undefined ? null : slots.get(after).card.el);
      x.card.el.addEventListener('click', () => call('follow', s.slot));
      mark();
    }
    x.push(s);
  };
  const draw = async () => {
    t = await call('tournament', id);
    if (!alive()) return;
    if (!t) return go('tournaments');
    const done = t.games.filter(g => g.status === 'done'), total = t.games.length;
    const running = t.status === 'running';
    follow = t.follow; mark();
    lives.classList.toggle('one', t.config.concurrency === 1);
    for (const s of t.live) if (!slots.has(s.slot)) push(s);
    const remove = async () => {
      if (!confirm(`¿Eliminar «${t.name}»? Las ${done.length} partidas ya jugadas seguirán en la base de datos.`)) return;
      await call('deleteTournament', id); go('tournaments');
    };
    head.replaceChildren(h('div.head', {},
      h('div.grow', {}, h('h1', {}, t.name), h('div.soft.small', {}, `${t.config.format === 'gauntlet' ? 'Uno contra el resto' : 'Todos contra todos'} · ${tcText(t.config.tc)} · ${done.length} de ${total} partidas · ${t.pausing ? 'Pausando al terminar las partidas en curso' : STATUS[t.status]}`)),
      running && !t.pausing && btn('Pausar', () => call('pauseTournament'), '', { title: 'Termina las partidas en curso y se detiene' }),
      running && btn('Detener ya', () => call('stopTournament'), '', { title: 'Descarta las partidas en curso; se jugarán de nuevo al reanudar' }),
      running && btn('Mini tablero', () => call('openMini'), '', { title: 'Ventana pequeña, siempre visible, para seguir el torneo' }),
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
  listeners.live = e => { if (e.game.tid === id) push(e.game); };
  listeners.idle = e => { if (e.tid === id) slots.get(e.slot)?.end(); };
  listeners.follow = e => { follow = e.slot; mark(); };
  listeners.mini = mark;
  await draw();
  if (!alive()) return;
  listeners.changed = debounce(draw, 150);
  const timer = setInterval(() => slots.forEach(x => x.card.tick()), 100);
  cleanup = () => { clearInterval(timer); slots.forEach(x => x.reset()); };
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
  const exp = btn('Exportar PGN', async () => { const n = await call('exportPgn', { ...gf }, 'Partidas de Liza Chess'); if (n) toast(`${n} partidas exportadas.`); });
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
  const board = new Board(), bd = board.el, mv = h('div.mv'), gr = h('div'), lines = h('div.lines.small'), info = h('div.small.soft', { style: 'padding:8px 0;min-height:36px' }), name = h('div.small.soft'), mark = {}, moveBtns = [];
  addGrip(bd, 'visor');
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
    name.textContent = (m || g.start).opening || (ply === g.moves.length && g.opening_name) || '–'; name.title = 'Apertura, según la última posición conocida';
    const best = mark[ply - 1] && g.analysis.evals[ply - 1].best;
    info.textContent = ply === g.moves.length ? `${res(g.result)} · ${g.reason}` : best && best !== m.san ? `Mejor era ${san(best)}` : m?.book ? 'Jugada de la apertura' : '';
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
    h('div.side', {}, gr, name, mv, h('div.row', {}, h('select', { 'aria-label': 'Motor de análisis', style: 'max-width:190px', onchange: e => { aEngine = +e.target.value; if (live) show(ply); } }, engines.map(e => h('option', { value: String(e.id), selected: e.id === aEngine }, e.name))), liveBtn, full, num(aMs, v => { aMs = v; }, { style: 'width:66px', 'aria-label': 'Segundos por posición' }), h('span.small.soft', {}, 's por posición')),
      sys.running && h('div.small.soft', {}, 'Hay un torneo en marcha: analizar ahora le quita procesador a los motores que juegan.'), lines)));
  trackTop($('.head', el), $('.viewer', el));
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
      : h('div.empty', {}, h('b', {}, 'Agrega tu primer motor'), 'Elige el ejecutable de cualquier motor UCI: Stockfish, Leela, Berserk, el tuyo. Liza Chess le pregunta su nombre y sus opciones.'));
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

// Con la primera vista dibujada, la app funciona: recién ahí se da por buena una actualización.
go('tournaments').then(() => call('updatesReady'));
