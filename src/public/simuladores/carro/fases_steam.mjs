/**
 * fases_steam.mjs — Las 5 fases STEAM como MAQUINA DE ESTADOS desbloqueable en el orden de la palabra: S -> T -> E -> A -> M (v7.8).
 *   M  compuerta de calculo (Ackermann, relacion de engranes, frenado) ANTES de armar
 *   S  laboratorio del ciclo Otto (evaluable)        E  ensamblaje por pasos (guia del taller: construir el motor)
 *   T  juego de bloques (42 pasos)                   A  diseno: color de carroceria y entrega
 * El avance se guarda en `avance_rutas` (localStorage: cdc_avance_rutas_v1). No toca fisica ni aspecto.
 */
import { PROYECTO_ID } from './telemetria_std.mjs';
import { META_PROBLEMAS, registroIntento, dominio } from './evidencias.mjs';
export const ORDEN = ['S', 'T', 'E', 'A', 'M'];
export const NOMBRES = { S: 'Ciencia', T: 'Tecnología', E: 'Ingeniería', A: 'Arte y diseño', M: 'Matemáticas' };
export const CLAVE = 'cdc_avance_rutas_v1';
/** Umbrales de aprobacion (configurables). E: pasos cerrados de la guia de ensamblaje del taller (motor: 10 pasos).
 *  T: pasos del juego de bloques «Arma tu Camaro desde cero» (42). */
/*  v7.8.2 — criterios justificados:
 *   E: 10 pasos = la guía COMPLETA del motor (antes 5: la mitad de la guía, sin culata, turbo, encendido ni arranque, que son
 *      justo los pasos donde se mide torque, huelgo y se verifica el arranque; con 5 no había evidencia de OBJ-E1 completo).
 *   T: 42 pasos para TERMINAR; para DEMOSTRAR la habilidad: ≥ 70 % de preguntas bien y ≥ 70 % de piezas colocadas sin ayuda.
 *      El puntaje del juego mezcla colocación, ayuda y respuestas: aquí se separan y se dice qué representa cada uno.
 *   A: color + JUSTIFICACIÓN escrita (la rúbrica pide justificar el color; antes bastaba con elegirlo y entregar).
 *   orden: S T E A M (la palabra). Se puede cambiar o desactivar (construcción libre) con ?orden=MSETA / ?secuencia=libre
 *      o con la sesión de la plataforma (STEAM_SESION.config.orden / .secuencial).                                         */
export const CONFIG = { M: { minimo: 0.66 }, S: { minimo: 0.66 }, E: { pasos_requeridos: 10 }, T: { pasos_requeridos: 42, aciertos_dominio: 0.7, sin_ayuda_dominio: 0.7 }, A: { requiere_color: true, justificacion_min: 40 } };
/** Lee el orden y si es obligatorio desde la URL o la sesión de la plataforma. */
export function configOrden(search = '', sesion = null) {
  const c = (sesion && sesion.config) || {}; let orden = ORDEN.slice(), secuencial = true;
  const m = /[?&]orden=([MSETAmseta]{5})\b/.exec(String(search || '')); const cand = (m ? m[1] : (c.orden || '')).toUpperCase();
  if (cand.length === 5 && [...'STEAM'].every((x) => cand.includes(x))) orden = [...cand];
  if (/[?&]secuencia=libre\b/.test(String(search || '')) || c.secuencial === false) secuencial = false;
  return { orden, secuencial };
}

// ---- problemas de la compuerta M (datos del Camaro: batalla 2.811 m, via 1.588 m; relaciones aproximadas) ----
const L = 2.811, VIA = 1.588, GEAR1 = 4.56, FINAL = 3.27, G = 9.80665;
const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
export const anguloExterior = (internoDeg, batalla = L, via = VIA) => deg(Math.atan(batalla / (batalla / Math.tan(rad(internoDeg)) + via)));
export const relacionTotal = (marcha = GEAR1, final = FINAL) => marcha * final;
export const distanciaFrenado = (kmh, mu = 1.0) => { const v = kmh / 3.6; return v * v / (2 * mu * G); };
export const eficienciaOtto = (r, gamma = 1.4) => 1 - Math.pow(r, 1 - gamma);
export function problemasM() {
  return [
    { id: 'm-ackermann', ...META_PROBLEMAS['m-ackermann'], texto: 'Con la batalla de 2.811 m y la vía de 1.588 m, si la rueda interior gira 20°, ¿cuánto gira la exterior (geometría de Ackermann)?', unidad: '°', respuesta: anguloExterior(20) },
    { id: 'm-engranes', ...META_PROBLEMAS['m-engranes'], texto: 'Primera marcha 4.56 y diferencial final 3.27: ¿cuál es la relación total?', unidad: ':1', respuesta: relacionTotal() },
    { id: 'm-frenado', ...META_PROBLEMAS['m-frenado'], texto: 'A 100 km/h con μ = 1.0, ¿qué distancia necesita el auto para frenar?', unidad: 'm', respuesta: distanciaFrenado(100) },
  ];
}
export function problemasS() {
  return [
    { id: 's-otto', ...META_PROBLEMAS['s-otto'], texto: 'Ciclo Otto ideal con relación de compresión 9.5 y γ = 1.4: ¿cuál es la eficiencia térmica?', unidad: '', respuesta: eficienciaOtto(9.5) },
    { id: 's-otto2', ...META_PROBLEMAS['s-otto2'], texto: 'Si la relación de compresión sube a 11.5 (γ = 1.4), ¿cuál es la eficiencia?', unidad: '', respuesta: eficienciaOtto(11.5) },
  ];
}
/** Acepta respuestas con 2 % de tolerancia relativa. Devuelve {correctas,total,detalle}.
 *  v7.8.2: cada detalle guarda la respuesta numérica, la unidad, el valor esperado y el error cometido (no solo correcto/incorrecto). */
export function evaluar(problemas, respuestas, intento = 1) {
  const detalle = problemas.map((p) => { const reg = registroIntento({ problema: p.id, respuesta: respuestas?.[p.id], esperado: p.respuesta, unidad: p.unidad, intento }); return { id: p.id, ...reg }; });
  return { correctas: detalle.filter((d) => d.correcta).length, total: problemas.length, detalle };
}

export class FasesSteam {
  constructor({ almacen = null, alumno = 'anonimo', telemetria = null, config = CONFIG, orden = ORDEN, secuencial = true } = {}) {
    Object.assign(this, { almacen, alumno, telemetria, config, orden: orden.slice(), secuencial }); this.s = this._cargar();
  }
  _vacio() { return { proyecto_id: PROYECTO_ID, alumno: this.alumno, fases: Object.fromEntries(ORDEN.map((f) => [f, { completada: false, mejor: 0, intentos: 0, demostrada: false, ayudas: 0, historial: [] }])), actualizado: 0 }; }
  _cargar() {
    const base = this._vacio(); base.alumno = this.alumno;
    try { const g = JSON.parse(this.almacen?.getItem(CLAVE + ':' + this.alumno) || 'null'); if (g && g.proyecto_id === PROYECTO_ID) return { ...base, ...g, fases: { ...base.fases, ...g.fases } }; } catch (e) { /* vacio */ }
    return base;
  }
  _guardar() { this.s.actualizado = Date.now(); try { this.almacen?.setItem(CLAVE + ':' + this.alumno, JSON.stringify(this.s)); } catch (e) { /* */ } }
  /** La primera fase (S) siempre esta abierta; cada fase se abre cuando la anterior esta completada. */
  desbloqueada(f) { const i = this.orden.indexOf(f); if (i < 0) return false; if (!this.secuencial) return true; return i === 0 || this.s.fases[this.orden[i - 1]].completada; }
  faseActual() { return this.orden.find((f) => !this.s.fases[f].completada) || null; }
  progreso() { return this.orden.filter((f) => this.s.fases[f].completada).length / this.orden.length; }
  /** v7.8.2: cuántas fases tienen la habilidad DEMOSTRADA (no solo la actividad terminada). */
  dominio() { return this.orden.filter((f) => this.s.fases[f].demostrada).length / this.orden.length; }
  estado() { return this.orden.map((f) => ({ fase: f, nombre: NOMBRES[f], desbloqueada: this.desbloqueada(f), ...this.s.fases[f] })); }
  /** Registra un resultado. Devuelve {aceptado, completada, motivo}. Una fase bloqueada NO acepta resultados. */
  registrar(f, r = {}) {
    if (!this.desbloqueada(f)) return { aceptado: false, completada: false, motivo: 'bloqueada: completa primero ' + this.orden[Math.max(0, this.orden.indexOf(f) - 1)] };
    const fa = this.s.fases[f], c = this.config[f] || {}; fa.intentos++; fa.historial = fa.historial || []; fa.ayudas = (fa.ayudas | 0) + (r.ayudas | 0);
    let ok = false, valor = 0, demo = false, motivo = '';
    if (f === 'M' || f === 'S') { valor = r.total ? r.correctas / r.total : 0; ok = valor >= c.minimo; demo = ok && !(r.ayudas > 0); }
    else if (f === 'E') { valor = r.pasos || 0; ok = valor >= c.pasos_requeridos; demo = ok && (r.pistas | 0) === 0 && (r.errores | 0) <= 3; }
    else if (f === 'T') {
      valor = r.pasos || 0; ok = valor >= c.pasos_requeridos;
      const pAc = r.preguntas ? (r.aciertos | 0) / r.preguntas : 0, pSolo = valor ? (r.propias | 0) / valor : 0;
      demo = ok && pAc >= c.aciertos_dominio && pSolo >= c.sin_ayuda_dominio; fa.desglose = { pasos: valor, aciertos: r.aciertos | 0, preguntas: r.preguntas | 0, sin_ayuda: r.propias | 0, con_ayuda: r.ayudasColocar | 0 };
    } else if (f === 'A') {
      const just = String(r.justificacion || '').trim(); valor = r.color ? 1 : 0;
      ok = (!c.requiere_color || !!r.color) && r.entregado !== false && just.length >= (c.justificacion_min | 0); demo = ok;
      if (!ok && r.color && just.length < (c.justificacion_min | 0)) motivo = `falta justificar el color (mínimo ${c.justificacion_min} caracteres)`;
      if (ok) fa.justificacion = just.slice(0, 2000);
    }
    fa.historial.push({ t: Date.now(), valor, ok, demo, ayudas: r.ayudas | 0, detalle: r.detalle ? r.detalle.map((d) => ({ id: d.id, respuesta: d.respuesta, unidad: d.unidad, esperado: d.esperado, error_rel: d.error_rel, correcta: d.correcta, objetivo: d.objetivo })) : undefined });
    if (fa.historial.length > 20) fa.historial.splice(0, fa.historial.length - 20);
    fa.mejor = Math.max(fa.mejor, valor); if (ok) fa.completada = true; if (demo) fa.demostrada = true;
    fa.dominio = dominio(fa.historial.map((h) => ({ correcta: h.ok && h.demo, ayudas: h.ayudas })));
    this._guardar();
    if (this.telemetria) { try { this.telemetria.emitir('programa_ejecutado', { programa: 'fase_' + f, pasos_completados: r.pasos ?? r.correctas ?? 0, puntaje: r.puntaje ?? Math.round(valor * 100) }); } catch (e) { /* */ } }
    return { aceptado: true, completada: fa.completada, demostrada: !!fa.demostrada, motivo: ok ? 'fase completada' : (motivo || 'aun no alcanza el minimo') };
  }
  reiniciar() { this.s = this._vacio(); this.s.alumno = this.alumno; this._guardar(); }
}
