// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
'use strict';
// Aviso de versión nueva y cuadro «Buscar actualizaciones». Lo que se decide y se comprueba está en src/core/updates.js.
let drawUpdate = null;
const NAME = 'Liza Chess';
async function updateChanged() {
  const s = await call('updates');
  drawNotice(s); drawUpdate?.(s);
}
function drawNotice(s) {
  const box = $('#aviso'), u = s.update, r = s.result, focus = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const say = (title, body, ...buttons) => {
    box.replaceChildren(h('div.grow', {}, h('b', {}, title), body), ...buttons);
    box.hidden = false;
    if (focus) $(`[data-k="${focus}"]`, box)?.focus();
  };
  const act = (k, label, method, cls) => btn(label, () => call(method), cls, { 'data-k': k });
  const close = label => act('hide', label, 'updateHide'), page = act('go', 'Ir a la descarga', 'openDownload', 'p'), byHand = act('hand', 'Ir a la descarga', 'openDownload');
  if (s.phase === 'installing') return say(`Instalando ${NAME} ${u.version}…`, h('p.soft.small', {}, 'La app se cerrará y volverá a abrirse sola.'));
  if (s.phase === 'downloading') return say(`Descargando ${NAME} ${u.version}… ${Math.floor(s.progress * 100)} %`, h('div.bar', {}, h('i', { style: `width:${s.progress * 100}%` })), act('stop', 'Cancelar', 'updateCancel'));
  if (r && !r.ok) return say(`La versión ${r.version} no se instaló: ${r.why}`, h('p.soft.small', {}, r.failed ? `${r.failed.join('. ')}.` : `Sigues en la ${s.version}, con tus datos como estaban. Puedes instalarla a mano.`), close('Cerrar'), page);
  if (r?.ok && r.kept) {
    const { left, path } = r.kept, some = left?.slice(0, 5).join(', ');
    return say(`${NAME} se actualizó a la ${r.version}, pero revisa tus archivos`, h('p.small', { style: 'overflow-wrap:anywhere' },
      left ? `No se pudo pasar a la versión nueva: ${some}${left.length > 5 ? ` y ${left.length - 5} más` : ''}. ` : 'La actualización se interrumpió y no consta que se pasara todo lo que tenías en la carpeta de la app. ',
      'No se borró nada: la carpeta anterior, completa, está en ', h('b', {}, path)), close('Cerrar'));
  }
  if (r?.ok) return say(`${NAME} se actualizó a la ${r.version}.`, '', close('Cerrar'));
  if (!u || s.hidden) { box.hidden = true; return; }
  const news = h('ul', {}, u.notes.map(n => h('li', {}, n)));
  if (s.pending) return say(`${NAME} ${u.version} se instalará cuando termine el torneo.`, '', act('stop', 'Cancelar', 'updateCancel'));
  say(`${NAME} ${u.version} está disponible`, [s.error && h('p.bad.small', { role: 'alert' }, s.error), news], close('Ahora no'), ...(s.error && u.way !== 'page' ? [byHand] : []),
    u.way === 'page' ? page : btn(s.running ? 'Actualizar al terminar el torneo' : 'Actualizar', () => call('updateStart'), 'p', { 'data-k': 'go', title: `Descarga${u.size ? ` ${nf(u.size / 1e6)} MB` : ''}, respalda tu base, cierra la app y vuelve a abrirla` }));
}
function updateDialog() {
  if (drawUpdate) return;
  const box = h('div'), dlg = h('dialog.phone-box', { 'aria-label': 'Buscar actualizaciones', onclick: e => { if (e.target === dlg) dlg.close(); } }, box);
  const again = btn('Buscar ahora', () => call('updatesCheck'), 'p'), auto = h('input', { type: 'checkbox', onchange: e => call('updatesAuto', e.target.checked) }), state = h('p', { role: 'status' }), last = h('p.soft.small');
  let shown = false;
  drawUpdate = s => {
    if (s.update && !s.hidden && s.phase !== 'checking' && shown) return dlg.close(); // el aviso ya lo cuenta, con sus botones
    shown = true;
    auto.checked = s.auto; again.disabled = s.phase !== 'idle';
    state.textContent = s.phase === 'checking' ? 'Buscando…' : s.message || (s.running ? 'Hay un torneo en marcha. Busca actualizaciones cuando termine.' : '');
    last.textContent = s.last ? `Última consulta: ${dateText(s.last)}.` : 'Todavía no se ha consultado.';
  };
  box.append(h('div.row', {}, h('h1.grow', {}, 'Actualizaciones'), btn('Cerrar', () => dlg.close())), h('p', {}, `Tienes ${NAME} `, h('b', { id: 'version' })), state, again,
    h('label.ckb.switch', {}, auto, h('span', {}, 'Buscar al abrir, una vez al día')), last,
    h('p.soft.small', {}, 'La consulta va a GitHub y no envía datos de uso. Nada se descarga ni se instala sin que pulses «Actualizar».'));
  dlg.addEventListener('close', () => { drawUpdate = null; document.body.append($('#toast')); dlg.remove(); });
  dlg.append($('#toast'));
  document.body.append(dlg); dlg.showModal();
  call('updates').then(s => { $('#version', box).textContent = s.version; if (!s.running) call('updatesCheck'); else drawUpdate?.(s); });
}
