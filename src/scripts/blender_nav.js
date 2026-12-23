// src/scripts/blender_nav.js
// Navegación de la vista al estilo Blender (solo con los atajos «Blender» activos; con los clásicos todo queda como antes):
//   botón central        orbita          (antes desplazaba; el clic izquierdo sobre el vacío sigue orbitando)
//   Mayús + botón central desplaza
//   Ctrl + botón central  acerca / aleja arrastrando en vertical
//   teclado numérico      1 frente · Ctrl+1 atrás · 3 derecha · Ctrl+3 izquierda · 7 planta · 0 isométrica
//                         4/6/8/2 orbitan 15° · +/− acercan · . enfoca la pieza · Inicio encuadra todo
import { pasoOrbita, acercar } from './blender_utils.js';

const VISTAS = Object.freeze({
  Numpad1: ['frente', 'atras'],
  Numpad3: ['derecha', 'izquierda'],
  Numpad7: ['planta', null],
  Numpad0: ['isometrica', null],
});
const ORBITA = Object.freeze({ Numpad4: 'izquierda', Numpad6: 'derecha', Numpad8: 'arriba', Numpad2: 'abajo' });

let ctx = null;
let zoom = null;                       // { y } mientras se arrastra con Ctrl + botón central

function restaurarBoton() { if (ctx) ctx.camera._panningMouseButton = ctx.botonDesplazar; }

function alBajar(e) {
  if (!ctx.activo() || e.button !== 1) return;
  ctx.cancelarViaje();
  if (e.ctrlKey) {                     // zoom: la cámara de Babylon no lo hace con el botón central, se hace aquí
    zoom = { y: e.clientY };
    e.stopImmediatePropagation(); e.preventDefault();
  } else if (e.shiftKey) {
    ctx.camera._panningMouseButton = 1;   // desplazar
  } else {
    ctx.camera._panningMouseButton = -1;  // ningún botón «desplaza»: el central orbita
  }
}
function alMover(e) {
  if (!zoom) return;
  const dy = e.clientY - zoom.y;
  zoom.y = e.clientY;
  const c = ctx.camera;
  c.radius = Math.min(c.upperRadiusLimit ?? 60, Math.max(c.lowerRadiusLimit ?? 1.2, c.radius * Math.exp(dy * 0.006)));
}
function alSoltar(e) {
  if (e.button !== 1 && e.type !== 'blur') return;
  zoom = null;
  restaurarBoton();
}

function alTecla(e) {
  if (!ctx.activo() || !ctx.puedeAtajos() || ctx.enModal()) return;
  const t = e.target;
  if (t?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName)) return;
  if (document.querySelector('[id$="-overlay"].open')) return;
  if (e.altKey || e.metaKey) return;
  const c = e.code, cam = ctx.camera;
  if (VISTAS[c]) {
    const v = e.ctrlKey ? VISTAS[c][1] : VISTAS[c][0];
    if (!v || e.shiftKey) return;
    ctx.vistaCamara(v); e.preventDefault();
    return;
  }
  if (e.ctrlKey || e.shiftKey) return;
  if (ORBITA[c]) {
    ctx.cancelarViaje();
    const n = pasoOrbita({ alpha: cam.alpha, beta: cam.beta }, ORBITA[c], { betaMin: cam.lowerBetaLimit ?? 0.18, betaMax: cam.upperBetaLimit ?? 1.55 });
    cam.alpha = n.alpha; cam.beta = n.beta;
    e.preventDefault();
  } else if (c === 'NumpadAdd' || c === 'NumpadSubtract') {
    ctx.cancelarViaje();
    cam.radius = acercar(cam.radius, c === 'NumpadAdd' ? 1 : -1, { min: cam.lowerRadiusLimit ?? 1.2, max: cam.upperRadiusLimit ?? 60 });
    e.preventDefault();
  } else if (c === 'NumpadDecimal') { ctx.enfocarSeleccion(); e.preventDefault(); }
  else if (c === 'Home') { ctx.verTodo(); e.preventDefault(); }
}

export function iniciarNavegacion(contexto) {
  if (ctx) return;
  ctx = contexto;
  ctx.canvas.addEventListener('pointerdown', alBajar, true);
  window.addEventListener('pointermove', alMover, true);
  window.addEventListener('pointerup', alSoltar, true);
  window.addEventListener('pointercancel', alSoltar, true);
  window.addEventListener('blur', alSoltar);
  window.addEventListener('keydown', alTecla);
}
