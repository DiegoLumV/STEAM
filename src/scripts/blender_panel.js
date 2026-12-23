// src/scripts/blender_panel.js
// Panel «N» (propiedades de la pieza seleccionada), como en Blender: Ubicación, Rotación y Dimensiones. Se abre y se cierra con N
// (solo con los atajos «Blender»). Los números se escriben con punto o coma; Enter o salir del campo aplica el cambio, y cada cambio
// entra en el historial (Ctrl+Z lo deshace) igual que las operaciones G/R/S.
import { normalizarGrados, parsearNumero } from './blender_utils.js';

let ctx = null, panel = null, abierto = false, firma = '';
const DEG = 180 / Math.PI;

const CAMPOS = Object.freeze([
  { id: 'px', grupo: 'pos', rotulo: 'X', paso: 0.05, eje: 'x' },
  { id: 'py', grupo: 'pos', rotulo: 'Y', paso: 0.05, eje: 'y', titulo: 'Altura' },
  { id: 'pz', grupo: 'pos', rotulo: 'Z', paso: 0.05, eje: 'z' },
  { id: 'rx', grupo: 'rot', rotulo: 'X', paso: 5, eje: 'x', titulo: 'Inclinación alrededor de X' },
  { id: 'ry', grupo: 'rot', rotulo: 'Y', paso: 5, eje: 'y', titulo: 'Giro (positivo = contra las manecillas del reloj, como la R de Blender)' },
  { id: 'rz', grupo: 'rot', rotulo: 'Z', paso: 5, eje: 'z', titulo: 'Inclinación alrededor de Z' },
]);

const fmt = (n, d) => (Math.abs(n) < 0.0005 ? 0 : n).toFixed(d);

/** Valores que se muestran para un nodo: metros y grados (el giro Y con el signo de la R de Blender). */
function leer(n) {
  return {
    px: n.position.x, py: n.position.y, pz: n.position.z,
    rx: normalizarGrados(n.rotation.x * DEG), ry: normalizarGrados(-n.rotation.y * DEG), rz: normalizarGrados(n.rotation.z * DEG),
  };
}

function esEditable(n) {
  const t = n.userData?.type;
  return !!n && !n.isDisposed() && t !== 'concreto_slab_20' && !n.userData?.embeddedInWall;
}

function dimensiones(n) {
  try {
    const b = n.getHierarchyBoundingVectors(true);
    const d = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    return d.every(Number.isFinite) ? `${fmt(d[0], 2)} × ${fmt(d[1], 2)} × ${fmt(d[2], 2)} m` : '—';
  } catch (e) { return '—'; }
}

function construir() {
  panel = document.createElement('div');
  panel.id = 'bl-npanel';
  panel.hidden = true;
  const grupo = (g, titulo) => `<div class="npn-grupo"><div class="npn-tit">${titulo}</div>` + CAMPOS.filter(c => c.grupo === g).map(c =>
    `<label class="npn-fila" title="${c.titulo || ''}"><span class="npn-eje npn-eje-${c.eje}">${c.rotulo}</span>` +
    `<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-campo="${c.id}" aria-label="${titulo} ${c.rotulo}"><em>${g === 'pos' ? 'm' : '°'}</em></label>`).join('') + '</div>';
  panel.innerHTML = `<div class="npn-cab"><b>Transformar</b><span class="kc">N</span></div><div class="npn-vacio">Elige una pieza para ver sus valores</div>` +
    `<div class="npn-cuerpo">${grupo('pos', 'Ubicación')}${grupo('rot', 'Rotación')}` +
    `<div class="npn-grupo"><div class="npn-tit">Dimensiones</div><div class="npn-dim" id="npn-dim">—</div></div></div>`;
  document.body.appendChild(panel);
  panel.addEventListener('change', e => { const i = e.target.closest('input[data-campo]'); if (i) aplicar(i); });
  panel.addEventListener('keydown', e => {
    const i = e.target.closest?.('input[data-campo]');
    if (!i) return;
    e.stopPropagation();                                   // escribir aquí no dispara G/R/X ni los atajos de cámara
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { i.blur(); e.preventDefault(); }
    else if (e.code === 'Escape') { firma = ''; i.blur(); e.preventDefault(); }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {   // las flechas ajustan un paso, como la rueda de un campo numérico
      const c = CAMPOS.find(k => k.id === i.dataset.campo), v = parsearNumero(i.value);
      if (v !== null) { i.value = String(+(v + (e.code === 'ArrowUp' ? 1 : -1) * c.paso).toFixed(4)); aplicar(i); }
      e.preventDefault();
    }
  });
}

function aplicar(input) {
  const nodo = ctx.getSel();
  const v = parsearNumero(input.value);
  if (!nodo || !esEditable(nodo) || v === null) { firma = ''; refrescar(); return; }    // texto no numérico: vuelve al valor real
  const campo = input.dataset.campo;
  const antes = ctx.instantanea(nodo);
  const lim = ctx.limiteXZ(nodo);
  if (campo === 'px') nodo.position.x = Math.max(-lim, Math.min(lim, v));
  else if (campo === 'pz') nodo.position.z = Math.max(-lim, Math.min(lim, v));
  else if (campo === 'py') nodo.position.y = Math.max(0, v);
  else if (campo === 'rx') nodo.rotation.x = v / DEG;
  else if (campo === 'ry') nodo.rotation.y = -v / DEG;
  else if (campo === 'rz') nodo.rotation.z = v / DEG;
  nodo.computeWorldMatrix(true);
  ctx.registrarCambio(nodo, antes, campo[0] === 'p' ? 'Ubicación' : 'Rotación');
  ctx.evaluarAviso();
  ctx.marcarSucio();
  firma = '';
  refrescar();
}

function refrescar() {
  if (!panel) return;
  const visible = abierto && ctx.activo() && ctx.puedeAtajos();
  panel.hidden = !visible;
  if (!visible) return;
  const nodo = ctx.getSel();
  const hay = !!nodo && !nodo.isDisposed();
  panel.classList.toggle('sin-sel', !hay);
  if (!hay) { firma = ''; return; }
  const v = leer(nodo);
  const f = CAMPOS.map(c => fmt(v[c.id], c.grupo === 'pos' ? 3 : 1)).join('|') + '|' + (nodo.userData?.id ?? '') + '|' + esEditable(nodo);
  if (f === firma) return;
  firma = f;
  const edit = esEditable(nodo);
  panel.querySelectorAll('input[data-campo]').forEach(i => {
    const c = CAMPOS.find(k => k.id === i.dataset.campo);
    i.disabled = !edit;
    if (document.activeElement !== i) i.value = fmt(v[c.id], c.grupo === 'pos' ? 3 : 1);
  });
  panel.querySelector('#npn-dim').textContent = dimensiones(nodo);
}

export const abrirPanel = () => { abierto = true; firma = ''; refrescar(); };
export const cerrarPanel = () => { abierto = false; refrescar(); };
export const alternarPanel = () => (abierto ? cerrarPanel() : abrirPanel());
export const panelAbierto = () => abierto && !!panel && !panel.hidden;

function alTecla(e) {
  if (e.code !== 'KeyN' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (!ctx.activo() || !ctx.puedeAtajos() || ctx.enModal()) return;
  const t = e.target;
  if (t?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName)) return;
  if (document.querySelector('[id$="-overlay"].open')) return;
  alternarPanel();
  e.preventDefault();
}

export function iniciarPanelN(contexto) {
  if (ctx) return;
  ctx = contexto;
  construir();
  window.addEventListener('keydown', alTecla);
  ctx.scene.registerBeforeRender(refrescar);
}

/** Solo lectura, para las pruebas automatizadas (?steamTest=1). */
export function estadoPanelN() {
  const campos = {};
  panel?.querySelectorAll('input[data-campo]').forEach(i => { campos[i.dataset.campo] = i.value; });
  return { abierto: panelAbierto(), campos, dimensiones: panel?.querySelector('#npn-dim')?.textContent ?? '', sinSeleccion: !!panel?.classList.contains('sin-sel') };
}
