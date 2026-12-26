// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Página del teléfono: solo mira. Todo se pide a direcciones relativas, que ya llevan la clave.
const view = $('#view'), notice = $('#notice');

// ---------- sonido: apagado hasta tocar el botón, como exigen además los navegadores de teléfono
let audio = null;
const clips = {};
Object.assign(Sound, {
  on: false,
  toggle() {
    this.on = !this.on;
    if (!this.on) return;
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      for (const n of ['Move', 'Capture', 'Check', 'GenericNotify'])
        clips[n] = fetch(`sonidos/${n}.mp3`).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => audio.decodeAudioData(b, ok, no))).catch(() => null);
    }
    audio.resume();
    this.play('Move');
  },
  async play(n) {
    const t = performance.now();
    if (!this.on || (n !== 'GenericNotify' && t - this.last < 45)) return;
    this.last = t;
    const clip = await clips[n];
    if (!clip || !this.on) return;
    if (audio.state !== 'running') audio.resume();
    const s = audio.createBufferSource();
    s.buffer = clip; s.connect(audio.destination); s.start();
  },
});

// ---------- conexión: se rehace sola; con la pantalla apagada no se pide nada
const GONE = 'Esta dirección ya no sirve. Vuelve a escanear el código QR en Liza Chess.';
const link = { es: null, up: false, dead: false, heard: 0, timer: null, skew: Infinity };
function say(text) { notice.textContent = text || ''; notice.hidden = !text; resize(); }
function drop() { link.es?.close(); link.es = null; link.up = false; clearTimeout(link.timer); }
function connect() {
  drop();
  if (link.dead || document.hidden) return;
  const es = link.es = new EventSource('vivo');
  link.heard = Date.now(); link.skew = Infinity;
  let fresh = true;
  const on = (type, f) => es.addEventListener(type, e => {
    if (es !== link.es) return;
    link.heard = Date.now();
    const d = JSON.parse(e.data);
    // La diferencia entre los dos relojes, según el mensaje que menos tardó en llegar.
    if (d.now) link.skew = Math.min(link.skew, Date.now() - d.now);
    f?.(d);
  });
  on('pulso');
  on('cambio', () => refresh());
  on('vivo', d => {
    if (fresh) { fresh = false; link.up = true; states.clear(); say(''); refresh(); }
    receive(d);
  });
  es.onerror = () => { if (es === link.es) lost(); };
}
async function lost() {
  drop();
  say('Sin conexión con Liza Chess. Reconectando…');
  // Distingue un corte, que se arregla solo, de una clave renovada, que no.
  try {
    const r = await fetch('datos/torneos', { signal: AbortSignal.timeout?.(4000) });
    if (r.status === 404 || r.status === 403) { link.dead = true; return say(GONE); }
  } catch {}
  clearTimeout(link.timer);
  link.timer = setTimeout(connect, 1500);
}
setInterval(() => { if (link.es && Date.now() - link.heard > 12000) lost(); }, 2000);
document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); else connect(); });
addEventListener('online', () => { if (!link.up) connect(); });
async function get(what) {
  const r = await fetch(`datos/${what}`);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

// ---------- en vivo
const states = new Map(), slots = new Map(); // puesto → última partida recibida; puesto → LiveSlot
const deck = h('div.deck'), dots = h('div.dots'), idle = h('div.empty');
const stage = h('div.stage', {}, deck, dots, idle);
let shown = null; // puesto a la vista: es el que suena

function receive({ live, set }) {
  for (const p of set) {
    // Un mensaje trae solo lo que cambió; de otra partida del mismo puesto, viene todo.
    const { from = 0, san, now, ...rest } = p;
    const old = [...states.values()].find(s => s.id === p.id);
    const s = { ...old, ...rest };
    s.san = san ? [...(old?.san || []).slice(0, from), ...san] : old.san;
    if (rest.turnAt) s.turnAt = rest.turnAt + link.skew;
    if (rest.overAt) s.overAt = rest.overAt + link.skew;
    states.set(s.slot, s);
    slotFor(s.slot).push(s);
  }
  for (const [k, x] of slots) if (!live.includes(k)) x.end();
  drawDeck();
}
function slotFor(k) {
  let x = slots.get(k);
  if (x) return x;
  x = new LiveSlot(() => { x.card.el.remove(); slots.delete(k); states.delete(k); drawDeck(); });
  slots.set(k, x);
  const next = [...slots.keys()].filter(j => j > k).sort((a, b) => a - b)[0];
  deck.insertBefore(x.card.el, next === undefined ? null : slots.get(next).card.el);
  return x;
}
const order = () => [...slots.keys()].sort((a, b) => a - b);
const jump = k => slots.get(k)?.card.el.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
function drawDeck() {
  const ks = order();
  if (!ks.includes(shown)) shown = ks[0] ?? null;
  for (const [k, x] of slots) x.card.audible = k === shown && tab === 'vivo';
  if (dots.children.length !== (ks.length > 1 ? ks.length : 0)) dots.replaceChildren(...(ks.length > 1 ? ks.map((_, i) => h('button', { type: 'button', 'aria-label': `Tablero ${i + 1} de ${ks.length}`, onclick: () => jump(order()[i]) })) : []));
  [...dots.children].forEach((d, i) => { d.classList.toggle('on', ks[i] === shown); d.setAttribute('aria-current', String(ks[i] === shown)); });
  dots.hidden = ks.length < 2; deck.hidden = !ks.length; idle.hidden = !!ks.length;
  idle.replaceChildren(h('b', {}, 'No hay partidas en juego'), 'Cuando empiece un torneo en Liza Chess, aparecerá aquí.');
}
deck.addEventListener('scroll', () => {
  const k = order()[Math.round(deck.scrollLeft / Math.max(1, deck.clientWidth))];
  if (k !== undefined && k !== shown) { shown = k; drawDeck(); }
}, { passive: true });
setInterval(() => { if (link.up && tab === 'vivo') slots.forEach(x => x.card.tick()); }, 100);

// ---------- torneo: tabla y partidas
let tournaments = [], tid = null, picked = false, t = null, extra = [], turn = 0;
async function refresh() {
  const mine = ++turn;
  try {
    const list = await get('torneos');
    if (mine !== turn) return;
    tournaments = list;
    // Sin elección propia, se sigue el que está en marcha; si no hay, el último.
    if (!picked || !list.some(x => x.id === tid)) tid = list[0]?.id ?? null;
    const next = tid === null ? null : await get(`torneo/${tid}`);
    if (mine !== turn) return;
    // Con partidas nuevas, las páginas ya pedidas se corren: se descartan las repetidas.
    if (next?.id !== t?.id) extra = []; else if (t && extra.length) extra = [...t.games, ...extra];
    t = next;
    if (t) { const seen = new Set(t.games.map(g => g.id)); extra = extra.filter(g => !seen.has(g.id) && seen.add(g.id)); }
  } catch { return; } // si es un corte, ya lo avisa la conexión
  drawTop();
  if (tab === 'tabla' || tab === 'partidas') draw();
}
const table = () => h('div.page', {}, h('h1', {}, 'Clasificación'),
  h('div.soft.small', {}, `${tcText(t.tc)} · ${t.done} de ${t.total} partidas · ${STATUS[t.status]}`),
  h('div.scroll', {}, h('table', {},
    h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'Motor'), ['Pts', 'PJ', 'G', 'E', 'P', 'Elo rel.'].map(x => h('th.r', {}, x)))),
    h('tbody', {}, t.standings.map((r, i) => h('tr', {}, h('td.soft', {}, i + 1), h('td.sticky', { title: r.name }, r.name), h('td.r', {}, h('b', {}, pts(r.pts))), [r.n, r.w, r.d, r.l].map(x => h('td.r', {}, x)),
      h('td.r', {}, r.elo == null ? '–' : `${r.elo >= 0 ? '+' : '−'}${nf(Math.abs(r.elo))}`, r.err != null && h('span.soft.small', {}, ` ± ${nf(r.err)}`))))))));
function list() {
  const all = [...t.games, ...extra];
  const more = btn('Mostrar más', async () => {
    more.disabled = true;
    const id = tid;
    try { const g = await get(`torneo/${id}/${all.length}`); if (id === tid) { const seen = new Set(all.map(x => x.id)); extra.push(...g.filter(x => !seen.has(x.id))); draw(); } } catch { more.disabled = false; }
  });
  return h('div.page', {}, h('h1', {}, 'Partidas'), all.length ? all.map(g => h('button.gm', { type: 'button', onclick: () => { location.hash = `partida/${g.id}`; } },
    h('span', { class: g.result === '1-0' ? 'win' : '' }, g.white), h('span.res', {}, res(g.result)), h('span', { class: g.result === '0-1' ? 'win' : '' }, g.black), h('span.r.small', {}, `${Math.ceil(g.plies / 2)} jug.`),
    h('span.small.soft', {}, [g.opening, g.reason].filter(Boolean).join(' · ')))) : h('div.empty', {}, 'Todavía no termina ninguna partida.'),
  all.length < t.done && h('div.more', {}, more));
}

// ---------- partida terminada, jugada a jugada
async function player(id) {
  const g = await get(`partida/${id}`);
  const board = new Board(), top = h('div.pl.top'), low = h('div.pl.low'), op = h('div.op.soft'), end = h('div.end'), mvs = h('div.mvs'), btns = [];
  let ply = g.moves.length, flip = false;
  const fenAt = p => (p ? g.moves[p - 1].fen : g.start.fen);
  let n = g.start.n, w = g.start.turn === 'w';
  g.moves.forEach((m, i) => {
    if (w || !i) mvs.append(h('span.soft', {}, w ? `${n}. ` : `${n}… `));
    const b = h('button', { type: 'button', onclick: () => show(i + 1) }, san(m.san));
    btns.push(b); mvs.append(b, ' ');
    if (!w) n++;
    w = !w;
  });
  const evalAt = p => {
    if (p === g.moves.length && /mate/i.test(g.reason)) return [{ won: g.result === '1-0' ? 1 : -1 }, 'resultado'];
    for (let i = p - 1; i >= 0; i--) { const m = g.moves[i]; if (m.cp != null || m.mate != null) return [m, `según ${fenAt(i).split(' ')[1] === 'w' ? g.white : g.black}`]; }
    return [null, ''];
  };
  const show = p => {
    const before = ply;
    ply = Math.max(0, Math.min(g.moves.length, p));
    const m = g.moves[ply - 1], at = m || g.start, [e, who] = evalAt(ply);
    board.set(fenAt(ply), m?.u, flip, at.check);
    if (ply === before + 1) Sound.move(m.san, m.check);
    board.eval(e, e ? `${ev(e)}, ${who}` : '');
    op.textContent = op.title = at.opening || '';
    end.textContent = ply === g.moves.length ? `${res(g.result)} · ${g.reason}` : [m?.book ? 'Apertura' : '', e && !m?.book ? `${ev(e)} ${who}` : ''].filter(Boolean).join(' · ');
    btns.forEach((b, i) => b.classList.toggle('on', i === ply - 1));
    const b = btns[ply - 1];
    if (!b) mvs.scrollTop = 0; else if (b.offsetTop < mvs.scrollTop || b.offsetTop + b.offsetHeight > mvs.scrollTop + mvs.clientHeight) mvs.scrollTop = b.offsetTop - mvs.clientHeight / 2;
    for (const [box, s, c] of [[top, flip ? 'w' : 'b', 'top'], [low, flip ? 'b' : 'w', 'low']]) {
      let clk = null;
      for (let i = ply - 1; i >= 0; i--) if (fenAt(i).split(' ')[1] === s && g.moves[i].clk != null) { clk = g.moves[i].clk; break; }
      box.className = `pl ${s} ${c}`;
      box.replaceChildren(h('i.sq'), h('b', {}, s === 'w' ? g.white : g.black), clk != null ? h('span.ck', {}, clockText(clk)) : '');
    }
  };
  const nav = (text, label, f) => btn(text, f, '', { 'aria-label': label });
  const el = h('div.viewbox', {}, h('div.play', {}, top, board.el, low, op, end, mvs,
    h('div.ctl2', {}, nav('⏮\uFE0E', 'Inicio', () => show(0)), nav('◀\uFE0E', 'Anterior', () => show(ply - 1)), nav('▶\uFE0E', 'Siguiente', () => show(ply + 1)), nav('⏭\uFE0E', 'Final', () => show(g.moves.length)), nav('⇅', 'Girar el tablero', () => { flip = !flip; show(ply); }))));
  return { el, show: () => show(ply) };
}

// ---------- navegación
const TABS = [['vivo', 'En vivo'], ['tabla', 'Tabla'], ['partidas', 'Partidas']];
let tab = 'vivo', playing = null;
function drawTop() {
  const sound = h('button', { type: 'button', 'aria-pressed': String(Sound.on), 'aria-label': 'Sonido', onclick: () => { Sound.toggle(); drawTop(); } }, Sound.on ? 'Sonido: sí' : 'Sonido: no');
  if (tab === 'partida') return $('#top').replaceChildren(h('button', { type: 'button', onclick: () => { location.hash = 'partidas'; } }, '‹ Volver'), h('span.t'), sound);
  const running = tournaments.find(x => x.status === 'running');
  const title = tab === 'vivo' || tournaments.length < 2 ? h('span.t', {}, (tab === 'vivo' ? running?.name : t?.name) || 'Liza Chess')
    : h('select', { 'aria-label': 'Torneo', onchange: e => { tid = +e.target.value; picked = true; view.scrollTop = 0; refresh(); } }, tournaments.map(x => h('option', { value: String(x.id), selected: x.id === tid }, x.name)));
  $('#top').replaceChildren(title, sound);
}
function draw() {
  if (tab === 'vivo') { view.replaceChildren(stage); drawDeck(); const k = shown; if (k !== null) deck.scrollLeft = order().indexOf(k) * deck.clientWidth; return; }
  const top = view.scrollTop, side = $('.scroll', view)?.scrollLeft;
  view.replaceChildren(!t ? h('div.empty', {}, h('b', {}, 'Todavía no hay torneos')) : tab === 'tabla' ? table() : list());
  view.scrollTop = top; if (side && $('.scroll', view)) $('.scroll', view).scrollLeft = side;
}
async function route() {
  const [name, id] = location.hash.slice(1).split('/');
  tab = name === 'partida' && /^\d+$/.test(id) ? 'partida' : TABS.some(([k]) => k === name) ? name : 'vivo';
  playing = tab === 'partida' ? id : null;
  $('#nav').replaceChildren(...TABS.map(([k, l]) => { const on = k === (playing ? 'partidas' : tab); return h('button', { type: 'button', class: on ? 'on' : '', 'aria-current': on ? 'page' : null, onclick: () => { location.hash = k; } }, l); }));
  drawTop();
  if (!playing) { view.scrollTop = 0; draw(); return resize(); }
  view.replaceChildren(h('div.empty', {}, 'Cargando…'));
  try { const p = await player(id); if (playing !== id) return; view.replaceChildren(p.el); resize(); p.show(); }
  catch { if (playing === id) view.replaceChildren(h('div.empty', {}, 'No se pudo abrir la partida.', h('br'), btn('Reintentar', route))); }
}
function resize() {
  document.documentElement.style.setProperty('--h', `${view.clientHeight}px`);
  if (tab === 'vivo' && shown !== null) deck.scrollLeft = order().indexOf(shown) * deck.clientWidth;
}
new ResizeObserver(resize).observe(view);
addEventListener('hashchange', route);
route();
connect();
