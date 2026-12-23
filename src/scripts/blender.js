// src/scripts/blender.js
// Modelado estilo Blender sobre la escena del simulador (Babylon.js).
//   G mover · R rotar · S escalar (puertas/ventanas sueltas) · X / Supr eliminar · Shift+D duplicar
//   X/Y/Z fija el eje · números = medida exacta · Ctrl = ajuste · clic o Enter confirman · Esc o clic derecho cancelan
//   Ctrl+Z deshacer · Ctrl+Shift+Z (o Ctrl+Y) rehacer · Alt+R / Alt+S limpian giro / tamaño
// Presentación inspirada en los simuladores de diseño de casas: teclas como «chips» en la barra inferior, huella cian bajo la pieza
// mientras se coloca y la medida flotando junto a ella.
//
// No guarda nada nuevo: lo que cambia es posición/giro/escala del nodo, que el guardado ya serializa (campos p, r, s).
// La matemática pura está en blender_utils.js (probada en Node). Aquí solo está lo que toca Babylon.js, el DOM y casa.js.
// casa.js le entrega un «contexto» (iniciarBlender) con lo que necesita; así este módulo no depende de las variables internas de casa.js.
import { Vector3, Matrix, MeshBuilder, StandardMaterial, Color3 } from '@babylonjs/core';
import {
  EntradaNumerica, desplazamientoLibre, desplazamientoEnEje, anguloEntre, ajustarPaso, factorEscala, ejeVector, rotulo, PilaDeshacer,
} from './blender_utils.js';

const CLAVE_MODO = 'steam_atajos';
const CIAN = '#34E0F0';
const COLOR_EJE = Object.freeze({ x: '#ff5a5a', y: '#6bff7a', z: '#5aa0ff' }); // los mismos colores de las flechas del simulador
const PASO_MOVER = 0.5;          // m (Ctrl)
const PASO_GIRO = Math.PI / 12;  // 15° (Ctrl) — el mismo paso de Q/E
const PASO_ESCALA = 0.1;
const MAX_PILA = 60;
const IDX = { x: 0, y: 1, z: 2 };
const NOMBRE_OP = { G: 'Mover', R: 'Rotar', S: 'Escalar' };

let ctx = null;
let modo = leerModo();
let modal = null;
let huella = null, guia = null, etiqueta = null;
let arrastreAntes = null;        // instantánea al empezar a arrastrar una flecha del gizmo (para poder deshacer)
const pila = new PilaDeshacer(MAX_PILA, descartar);

function leerModo() {
  try { return localStorage.getItem(CLAVE_MODO) === 'clasico' ? 'clasico' : 'blender'; } catch (e) { return 'blender'; }
}
export const modoAtajos = () => modo;
export const activo = () => !!ctx && modo === 'blender';

export function ponerModo(nuevo) {
  modo = nuevo === 'clasico' ? 'clasico' : 'blender';
  try { localStorage.setItem(CLAVE_MODO, modo); } catch (e) { }
  pintarBoton();
  const sel = ctx?.getSel();
  if (sel && !modal) ctx.refrescarTip();
}

// ── Utilidades ────────────────────────────────────────────────────────────────
const kc = t => `<span class="kc">${t}</span>`;
const teclas = (...ts) => ts.map(kc).join('');
const grados = r => r * 180 / Math.PI;
const fmt = (n, d = 2) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(d);
const signo = n => (n >= 0 ? '+' : '−') + fmt(Math.abs(n));

const inst = n => ({
  p: [n.position.x, n.position.y, n.position.z],
  r: [n.rotation.x, n.rotation.y, n.rotation.z],
  s: [n.scaling.x, n.scaling.y, n.scaling.z],
});
const igual = (a, b) => ['p', 'r', 's'].every(k => a[k].every((v, i) => Math.abs(v - b[k][i]) < 1e-6));
function aplicarInst(n, i) {
  n.position.copyFromFloats(...i.p);
  n.rotation.copyFromFloats(...i.r);
  n.scaling.copyFromFloats(...i.s);
  n.computeWorldMatrix(true);
}
export const instantanea = inst;

function descartar(e) {
  // Una pieza quitada con X que ya no se puede recuperar (se acabó el historial) se libera de verdad.
  if (e?.tipo === 'existencia' && !e.presente && e.nodo && !e.nodo.isDisposed()) {
    try { e.nodo.getChildMeshes().forEach(m => m.dispose()); e.nodo.dispose(); } catch (err) { }
  }
}

function permitido(e) {
  if (!ctx || ctx.vistaAlumno) return false;
  const t = e.target, a = document.activeElement;
  const escribiendo = x => !!x && (x.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(x.tagName));
  if (escribiendo(t) || escribiendo(a)) return false;
  if (document.querySelector('[id$="-overlay"].open')) return false;
  const corte = document.getElementById('cut-overlay');
  if (corte && getComputedStyle(corte).display !== 'none') return false;
  return ctx.puedeAtajos();
}

// ── Pantalla ↔ mundo ─────────────────────────────────────────────────────────
function rayo(p) {
  const r = ctx.scene.createPickingRay(p[0], p[1], Matrix.Identity(), ctx.camera);
  return { o: [r.origin.x, r.origin.y, r.origin.z], d: [r.direction.x, r.direction.y, r.direction.z] };
}
function proyectar(v) {
  const { scene, engine, camera, canvas } = ctx;
  const w = engine.getRenderWidth(), h = engine.getRenderHeight();
  const p = Vector3.Project(v, Matrix.Identity(), scene.getTransformMatrix(), camera.viewport.toGlobal(w, h));
  const r = canvas.getBoundingClientRect();
  return [p.x * r.width / w, p.y * r.height / h];
}
function punteroActual() {
  const s = ctx.scene;
  if (Number.isFinite(s.pointerX) && Number.isFinite(s.pointerY)) return [s.pointerX, s.pointerY];
  const r = ctx.canvas.getBoundingClientRect();
  return [r.width / 2, r.height / 2];
}
function punteroDe(e) {
  const r = ctx.canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

// ── Huella cian, guía de eje y medida flotante ────────────────────────────────
function crearHuella() {
  if (huella && !huella.isDisposed()) return huella;
  const { scene } = ctx;
  const m = MeshBuilder.CreateGround('bl_huella', { width: 1, height: 1 }, scene);
  const mat = new StandardMaterial('bl_huella_mat', scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.FromHexString(CIAN);
  mat.alpha = 0.3;
  mat.backFaceCulling = false;
  m.material = mat;
  m.isPickable = false;
  const borde = MeshBuilder.CreateLines('bl_huella_borde', {
    points: [new Vector3(-0.5, 0.004, -0.5), new Vector3(0.5, 0.004, -0.5), new Vector3(0.5, 0.004, 0.5), new Vector3(-0.5, 0.004, 0.5), new Vector3(-0.5, 0.004, -0.5)],
  }, scene);
  borde.color = Color3.FromHexString(CIAN);
  borde.isPickable = false;
  borde.parent = m;
  m.setEnabled(false);
  huella = m;
  return m;
}
function mostrarHuella(si) {
  if (!ctx) return;
  if (!si) { if (huella && !huella.isDisposed()) huella.setEnabled(false); return; }
  crearHuella().setEnabled(true);
  actualizarHuella();
}
function actualizarHuella() {
  const nodo = ctx.getSel();
  if (!nodo || !huella || huella.isDisposed() || !huella.isEnabled(false)) return;
  const b = nodo.getHierarchyBoundingVectors(true);
  if (![b.min.x, b.min.z, b.max.x, b.max.z].every(Number.isFinite)) return;
  huella.position.set((b.min.x + b.max.x) / 2, b.min.y < 0.6 ? Math.max(0.03, b.min.y + 0.02) : 0.03, (b.min.z + b.max.z) / 2);
  huella.scaling.set(Math.max(b.max.x - b.min.x, 0.3), 1, Math.max(b.max.z - b.min.z, 0.3));
}

function ponerGuia(eje, origen) {
  if (guia && !guia.isDisposed()) guia.dispose();
  guia = null;
  if (!eje) return;
  const v = ejeVector(eje);
  const a = new Vector3(origen[0] - v[0] * 60, origen[1] - v[1] * 60, origen[2] - v[2] * 60);
  const b = new Vector3(origen[0] + v[0] * 60, origen[1] + v[1] * 60, origen[2] + v[2] * 60);
  guia = MeshBuilder.CreateLines('bl_eje', { points: [a, b] }, ctx.scene);
  guia.color = Color3.FromHexString(COLOR_EJE[eje]);
  guia.isPickable = false;
  guia.renderingGroupId = 1;
}

function crearEtiqueta() {
  if (etiqueta && document.body.contains(etiqueta)) return etiqueta;
  etiqueta = document.createElement('div');
  etiqueta.id = 'bl-medida';
  etiqueta.hidden = true;
  document.body.appendChild(etiqueta);
  return etiqueta;
}
function textoEtiqueta(m) {
  const num = m.num.activa() ? `<span class="bl-num">${m.num.texto()}<i></i></span>` : '';
  const eje = m.eje ? `<span class="bl-eje bl-eje-${m.eje}">${rotulo(m.eje)}</span>` : '';
  let dato = '';
  if (m.tipo === 'G') {
    const d = m.delta;
    dato = m.eje ? `${signo(d[IDX[m.eje]])} m` : `X ${signo(d[0])} · Z ${signo(d[2])} m`;
  } else if (m.tipo === 'R') {
    dato = `${fmt(-grados(m.angulo), 1)}°`;
  } else if (m.tipo === 'S' && m.medida) {
    dato = `${fmt(m.medida.ancho)} × ${fmt(m.medida.alto)} m`;
  }
  return `<b>${NOMBRE_OP[m.tipo]}</b>${eje}<span class="bl-dato">${num || dato}</span>`;
}
function posicionarEtiqueta() {
  if (!modal || !etiqueta) return;
  const b = modal.nodo.getHierarchyBoundingVectors(true);
  if (![b.min.x, b.max.x, b.max.y].every(Number.isFinite)) return;
  const [x, y] = proyectar(new Vector3((b.min.x + b.max.x) / 2, b.max.y + 0.2, (b.min.z + b.max.z) / 2));
  const r = ctx.canvas.getBoundingClientRect();
  etiqueta.style.left = Math.round(r.left + x) + 'px';
  etiqueta.style.top = Math.round(r.top + y) + 'px';
}

// ── Operación modal (G / R / S) ───────────────────────────────────────────────
function chipsModal(m) {
  const base = `${teclas('X')}${teclas('Y')}${teclas('Z')} Eje · ${teclas('0-9')} Medida exacta`;
  const ajuste = m.tipo === 'G' ? `${teclas('Ctrl')} Ajustar a 0,5 m` : m.tipo === 'R' ? `${teclas('Ctrl')} Ajustar a 15°` : `${teclas('Ctrl')} Ajustar`;
  return `<b>${NOMBRE_OP[m.tipo]}</b> · ${base} · ${ajuste} · ${teclas('Clic', 'Enter')} Confirmar · ${teclas('Esc')} Cancelar`;
}

function iniciar(tipo) {
  const nodo = ctx.getSel();
  if (!nodo || modal) return false;
  const ud = nodo.userData || {};
  if (ud.type === 'concreto_slab_20') {
    ctx.setTip(ctx.icono('concreto') + ' El concreto 20×20 es estático: no se mueve, no gira ni cambia de tamaño.');
    return false;
  }
  if (ud.embeddedInWall) {
    ctx.setTip(ctx.icono('info') + ' Esta pieza forma parte de la pared: muévela junto con la pared.');
    return false;
  }
  if (tipo === 'S' && !ctx.vano.esRedimensionable(nodo)) {
    ctx.setTip(ctx.icono('info') + ' Los bloques, la madera, la lámina y el resto de piezas tienen medidas fijas del material; solo las puertas y ventanas sueltas se pueden escalar.');
    return false;
  }
  const b = nodo.getHierarchyBoundingVectors(true);
  const centro3 = new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
  const ptr0 = punteroActual();
  modal = {
    tipo, nodo, ini: inst(nodo), eje: tipo === 'R' ? 'y' : null, num: new EntradaNumerica(), snap: false,
    rayoIni: rayo(ptr0), ptr0, ptr: ptr0, centro: proyectar(centro3), angulo: 0, delta: [0, 0, 0], medida: null,
  };
  document.addEventListener('keydown', alTeclaModal, true);
  document.addEventListener('keyup', alSoltarTeclaModal, true);
  window.addEventListener('pointermove', alMoverModal, true);
  window.addEventListener('pointerdown', alPulsarModal, true);
  window.addEventListener('wheel', tragarRueda, { capture: true, passive: false });
  crearEtiqueta().hidden = false;
  mostrarHuella(true);
  if (tipo === 'R') ponerGuia('y', modal.ini.p);
  ctx.setTip(chipsModal(modal));
  actualizarModal();
  return true;
}

function actualizarModal() {
  const m = modal;
  if (!m) return;
  const { nodo, ini } = m;
  const n = m.num.valor();
  if (m.tipo === 'G') {
    let d = null;
    if (n !== null) {
      d = ejeVector(m.eje || 'x').map(c => c * n);
    } else {
      const ra = rayo(m.ptr);
      d = m.eje ? desplazamientoEnEje(ejeVector(m.eje), ini.p, m.rayoIni, ra) : desplazamientoLibre(m.rayoIni, ra, ini.p[1]);
      if (d && m.snap) d = d.map(c => ajustarPaso(c, PASO_MOVER));
    }
    if (d) m.delta = d;
    nodo.position.copyFromFloats(ini.p[0] + m.delta[0], ini.p[1] + m.delta[1], ini.p[2] + m.delta[2]);
  } else if (m.tipo === 'R') {
    let ang;
    if (n !== null) ang = -n * Math.PI / 180;                                   // número positivo = antihorario visto desde arriba (como Blender)
    else {
      ang = anguloEntre(m.centro, m.ptr0, m.ptr, m.angulo);
      if (m.snap) ang = ajustarPaso(ang, PASO_GIRO);
    }
    m.angulo = ang;
    const i = IDX[m.eje || 'y'];
    nodo.rotation.copyFromFloats(ini.r[0], ini.r[1], ini.r[2]);
    if (i === 0) nodo.rotation.x = ini.r[0] + ang;
    else if (i === 1) nodo.rotation.y = ini.r[1] + ang;
    else nodo.rotation.z = ini.r[2] + ang;
  } else if (m.tipo === 'S') {
    const t = ctx.vano.base(nodo);
    const a0 = t.ancho * ini.s[0], h0 = t.alto * ini.s[1];
    let f = n !== null ? n : factorEscala(m.centro, m.ptr0, m.ptr);
    if (n === null && m.snap) f = ajustarPaso(f, PASO_ESCALA) || PASO_ESCALA;
    f = Math.max(f, 0.05);
    const L = ctx.vano.limitar(nodo, m.eje === 'y' ? a0 : a0 * f, m.eje === 'x' ? h0 : h0 * f);
    nodo.scaling.x = L.ancho / t.ancho;
    nodo.scaling.y = L.alto / t.alto;
    m.medida = L;
  }
  nodo.computeWorldMatrix(true);
  if (etiqueta) { etiqueta.innerHTML = textoEtiqueta(m); posicionarEtiqueta(); }
  actualizarHuella();
}

function terminarModal() {
  document.removeEventListener('keydown', alTeclaModal, true);
  document.removeEventListener('keyup', alSoltarTeclaModal, true);
  window.removeEventListener('pointermove', alMoverModal, true);
  window.removeEventListener('pointerdown', alPulsarModal, true);
  window.removeEventListener('wheel', tragarRueda, { capture: true });
  if (etiqueta) etiqueta.hidden = true;
  mostrarHuella(false);
  ponerGuia(null);
  modal = null;
}

function confirmar() {
  const m = modal;
  if (!m) return;
  terminarModal();
  if (m.tipo === 'S' && m.medida) ctx.vano.poner(m.nodo, m.medida.ancho, m.medida.alto); // fija tamaño, revisa colocación y guarda
  const despues = inst(m.nodo);
  if (!igual(m.ini, despues)) {
    pila.agregar({ tipo: 'transform', nodo: m.nodo, antes: m.ini, despues, etiqueta: NOMBRE_OP[m.tipo] });
    ctx.evaluarAviso();
    ctx.marcarSucio();
  }
  ctx.refrescarTip();
}

function cancelar() {
  const m = modal;
  if (!m) return;
  terminarModal();
  aplicarInst(m.nodo, m.ini);
  if (m.tipo === 'S') ctx.vano.panel(m.nodo);
  ctx.refrescarTip();
}

// Los eventos del ratón que cierran la operación no deben llegar al resto de la aplicación (si no, el clic de confirmar
// deseleccionaría la pieza o el clic derecho abriría el menú de cortar).
function tragarSiguientes() {
  const tipos = ['pointerup', 'click', 'contextmenu', 'dblclick', 'auxclick'];
  const f = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  tipos.forEach(t => window.addEventListener(t, f, true));
  setTimeout(() => tipos.forEach(t => window.removeEventListener(t, f, true)), 450);
}
function tragarRueda(e) { e.stopImmediatePropagation(); e.preventDefault(); }

function alMoverModal(e) {
  if (!modal) return;
  modal.ptr = punteroDe(e);
  modal.snap = e.ctrlKey || e.metaKey;
  actualizarModal();
}
function alPulsarModal(e) {
  if (!modal) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (e.button === 0) { tragarSiguientes(); confirmar(); }
  else if (e.button === 2) { tragarSiguientes(); cancelar(); }
}
function alSoltarTeclaModal(e) {
  if (!modal) return;
  if (modal.snap !== (e.ctrlKey || e.metaKey)) { modal.snap = e.ctrlKey || e.metaKey; actualizarModal(); }
}
function alTeclaModal(e) {
  const m = modal;
  if (!m) return;
  const soloModificador = /^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code);
  const snap = e.ctrlKey || e.metaKey;
  if (m.snap !== snap) { m.snap = snap; actualizarModal(); }
  if (soloModificador || e.code.startsWith('Arrow')) { if (e.code.startsWith('Arrow')) { e.stopImmediatePropagation(); e.preventDefault(); } return; }
  e.stopImmediatePropagation(); e.preventDefault();
  if (e.code === 'Escape') { cancelar(); return; }
  if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { confirmar(); return; }
  if (e.code === 'Backspace') { m.num.borrar(); actualizarModal(); return; }
  if ((e.code === 'KeyX' || e.code === 'KeyY' || e.code === 'KeyZ') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (m.tipo === 'S' && e.code === 'KeyZ') return;                  // el grosor de puertas y ventanas no cambia
    const eje = e.code.slice(3).toLowerCase();
    m.eje = m.eje === eje ? (m.tipo === 'R' ? 'y' : null) : eje;      // repetir el mismo eje lo suelta (R vuelve al eje vertical)
    if (m.tipo === 'R') {
      // Al cambiar de eje de giro se parte del giro original: lo ya girado en otro eje se descarta.
      aplicarInst(m.nodo, m.ini);
      m.angulo = 0;
    }
    ponerGuia(m.eje, m.ini.p);
    actualizarModal();
    return;
  }
  if (/^[0-9.,-]$/.test(e.key)) { m.num.tecla(e.key); actualizarModal(); }
}

// ── Eliminar y duplicar con historial ─────────────────────────────────────────
function eliminar() {
  const nodo = ctx.getSel();
  if (!nodo) return;
  const ud = nodo.userData || {};
  if (ud.type === 'concreto_slab_20') { ctx.deleteSelected(); return; }  // muestra su propio aviso
  const lista = ctx.getObjList();
  const entradas = [], indices = [];
  lista.forEach((o, i) => { if (o.id === ud.id || o.embeddedInWall === ud.id) { entradas.push(o); indices.push(i); } });
  if (!entradas.length) return;
  ctx.deleteSelected({ suave: true });    // la pieza se oculta y sale de la lista, pero no se destruye: así Ctrl+Z la devuelve tal cual
  if (!nodo.isDisposed() && !nodo.isEnabled(false)) {
    pila.agregar({ tipo: 'existencia', nodo, entradas, indices, creado: false, presente: false, etiqueta: 'Eliminar' });
    ctx.setTip(`${ctx.icono('info')} Pieza eliminada · ${teclas('Ctrl', 'Z')} para recuperarla`);
  }
}

function duplicar() {
  const src = ctx.getSel();
  if (!src) return;
  const n0 = ctx.getObjList().length;
  ctx.cloneObj(src.userData.id);            // aplica las mismas reglas de siempre (una sola lámpara, paredes con hueco, concreto…)
  const lista = ctx.getObjList();
  const nuevo = ctx.getSel();
  if (lista.length <= n0 || !nuevo || nuevo === src) return;
  const entrada = lista.find(o => o.node === nuevo);
  pila.agregar({ tipo: 'existencia', nodo: nuevo, entradas: [entrada], indices: [lista.indexOf(entrada)], creado: true, presente: true, etiqueta: 'Duplicar' });
  iniciar('G');                             // como Shift+D en Blender: la copia queda «en la mano» para colocarla
}

function restaurar(e) {
  const n = e.nodo;
  n.setEnabled(true);
  const sg = ctx.getShadowGen();
  if (sg) n.getChildMeshes().forEach(m => { try { sg.addShadowCaster(m, false); } catch (err) { } });
  ctx.reinsertar(e.entradas, e.indices);
  e.presente = true;
  ctx.selectObject(n);
}
function quitar(e) {
  ctx.selectObject(e.nodo);
  ctx.deleteSelected({ suave: true });
  e.presente = false;
}

// Aplica una entrada del historial en un sentido. Devuelve false si la pieza ya no existe (se salta).
function aplicarEntrada(e, sentido) {
  const n = e.nodo;
  if (!n || n.isDisposed()) return false;
  if (e.tipo === 'transform') {
    if (!n.isEnabled(false)) return false;
    aplicarInst(n, sentido === 'antes' ? e.antes : e.despues);
    if (ctx.getSel() !== n) ctx.selectObject(n);
    else ctx.evaluarAviso();
    ctx.vano.panel(n);
    ctx.marcarSucio();
    return true;
  }
  if (e.tipo === 'existencia') {
    const debePresente = sentido === 'antes' ? !e.creado : e.creado;
    if (debePresente === e.presente) return true;
    if (debePresente) restaurar(e); else quitar(e);
    return true;
  }
  return false;
}

export function deshacer() {
  for (;;) {
    const e = pila.deshacer();
    if (!e) { ctx.setTip(ctx.icono('info') + ' No hay nada que deshacer'); return false; }
    if (aplicarEntrada(e, 'antes')) { ctx.setTip(`${ctx.icono('info')} Deshacer · ${e.etiqueta} · ${teclas('Ctrl', 'Shift', 'Z')} para rehacer`); return true; }
  }
}
export function rehacer() {
  for (;;) {
    const e = pila.rehacer();
    if (!e) { ctx.setTip(ctx.icono('info') + ' No hay nada que rehacer'); return false; }
    if (aplicarEntrada(e, 'despues')) { ctx.setTip(`${ctx.icono('info')} Rehacer · ${e.etiqueta}`); return true; }
  }
}

/** Para movimientos hechos fuera de este módulo (flechas del gizmo, Q/E): guarda el cambio en el historial. */
export function registrarCambio(nodo, antes, etiquetaOp = 'Mover') {
  if (!ctx || !nodo || !antes || nodo.isDisposed()) return;
  const despues = inst(nodo);
  if (!igual(antes, despues)) pila.agregar({ tipo: 'transform', nodo, antes, despues, etiqueta: etiquetaOp });
}

export function enlazarGizmo(gizmoMgr) {
  const pg = gizmoMgr?.gizmos?.positionGizmo;
  if (!pg) return;
  pg.onDragStartObservable.add(() => {
    const n = ctx?.getSel();
    arrastreAntes = n ? inst(n) : null;
    if (activo()) mostrarHuella(true);
  });
  pg.onDragEndObservable.add(() => {
    const n = ctx?.getSel();
    if (n && arrastreAntes) registrarCambio(n, arrastreAntes, 'Mover');
    arrastreAntes = null;
    mostrarHuella(false);
  });
}

// ── Barra inferior (chips de teclas) ──────────────────────────────────────────
export function tipSeleccion(nodo) {
  if (!activo() || !nodo) return null;
  const vano = ctx.vano.esRedimensionable(nodo);
  const lista = [
    [['G'], 'Mover'], [['R'], 'Rotar'], ...(vano ? [[['S'], 'Escalar']] : []),
    [['X'], 'Eliminar'], [['Shift', 'D'], 'Duplicar'], [['Ctrl', 'Z'], 'Deshacer'], [['N'], 'Panel'], [['C'], 'Enfocar'],
  ];
  return lista.map(([ts, txt]) => `${teclas(...ts)} ${txt}`).join(' · ');
}

// ── Teclado ───────────────────────────────────────────────────────────────────
function alTecla(e) {
  if (!ctx || modal || e.isComposing) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
    if (e.defaultPrevented || e.repeat || !permitido(e)) return;     // «Apoyar» y «Desapoyar» tienen su propio Ctrl+Z (ya lo atendieron)
    e.preventDefault();
    if (e.code === 'KeyY' || e.shiftKey) rehacer(); else deshacer();
    return;
  }
  if (modo !== 'blender' || ctrl || e.repeat || !permitido(e)) return;
  if (!ctx.getSel()) return;
  if (e.altKey) {
    if (e.code === 'KeyR' || e.code === 'KeyS') { e.preventDefault(); limpiar(e.code === 'KeyR' ? 'R' : 'S'); }
    return;
  }
  switch (e.code) {
    case 'KeyG': if (!e.shiftKey) { e.preventDefault(); iniciar('G'); } break;
    case 'KeyR': if (!e.shiftKey) { e.preventDefault(); iniciar('R'); } break;
    case 'KeyS': if (!e.shiftKey) { e.preventDefault(); iniciar('S'); } break;
    case 'KeyX': case 'Delete': if (!e.shiftKey) { e.preventDefault(); eliminar(); } break;
    case 'KeyD': if (e.shiftKey) { e.preventDefault(); duplicar(); } break;
    default: break;
  }
}

// Alt+R (giro a cero) y Alt+S (tamaño original), con historial.
function limpiar(tipo) {
  const n = ctx.getSel();
  if (!n || n.userData?.type === 'concreto_slab_20' || n.userData?.embeddedInWall) return;
  const antes = inst(n);
  if (tipo === 'R') n.rotation.set(0, 0, 0);
  else if (ctx.vano.esRedimensionable(n)) { const t = ctx.vano.base(n); ctx.vano.poner(n, t.ancho, t.alto); }
  else return;
  n.computeWorldMatrix(true);
  registrarCambio(n, antes, tipo === 'R' ? 'Limpiar giro' : 'Tamaño original');
  ctx.evaluarAviso();
  ctx.marcarSucio();
}

// ── Botón de la barra de cámara ───────────────────────────────────────────────
function pintarBoton() {
  const b = document.getElementById('bl-atajos');
  if (!b) return;
  b.textContent = modo === 'blender' ? 'Atajos: Blender' : 'Atajos: Clásico';
  b.classList.toggle('on', modo === 'blender');
  b.title = modo === 'blender'
    ? 'Atajos tipo Blender: G mover · R rotar · S escalar · X eliminar · Shift+D duplicar · Ctrl+Z deshacer. Clic para usar los atajos clásicos (R/F/T/G inclinan, X endereza).'
    : 'Atajos clásicos: Q/E rotar · R/F y T/G inclinar · X enderezar. Clic para usar los de Blender (G mover · R rotar · S escalar · X eliminar).';
}
function crearBoton() {
  // Botón propio, abajo a la izquierda junto a «?»: en la barra de cámaras la ensanchaba y tapaba el selector de color (prueba T11).
  if (document.getElementById('bl-atajos')) { pintarBoton(); return; }
  const b = document.createElement('button');
  b.type = 'button'; b.id = 'bl-atajos'; b.dataset.atajos = '1'; b.setAttribute('aria-label', 'Alternar atajos Blender / clásico');
  b.addEventListener('click', () => { ponerModo(modo === 'blender' ? 'clasico' : 'blender'); b.blur(); });
  document.body.appendChild(b);
  pintarBoton();
}

// ── Arranque ──────────────────────────────────────────────────────────────────
export function iniciarBlender(contexto) {
  if (ctx) return;
  ctx = contexto;
  crearBoton();
  window.addEventListener('keydown', alTecla);
  ctx.scene.registerBeforeRender(() => {
    if (modal || arrastreAntes) actualizarHuella();
    if (modal) posicionarEtiqueta();
  });
}

/** Solo lectura, para las pruebas automatizadas (?steamTest=1). */
export function estadoPrueba() {
  return {
    modo,
    modal: modal ? { tipo: modal.tipo, eje: modal.eje, numero: modal.num.texto() } : null,
    deshacer: pila.nDeshacer,
    rehacer: pila.nRehacer,
    huella: !!huella && !huella.isDisposed() && huella.isEnabled(false),
  };
}
