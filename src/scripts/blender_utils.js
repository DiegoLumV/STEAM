// src/scripts/blender_utils.js
// Modelado estilo Blender · funciones PURAS (sin DOM, sin Babylon.js, sin estado global).
// Reciben y devuelven arreglos de números ([x, y, z] / [x, y]); se prueban en Node (tests/blender_utils.test.js).
// Las operaciones con Babylon.js (agarrar, rotar, escalar, deshacer sobre la escena) viven en blender.js.

const EPS = 1e-9;
const suma = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const resta = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mult = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Entrada numérica como en Blender: dígitos, punto (o coma) decimal, «-» alterna el signo, Backspace borra. */
export class EntradaNumerica {
  constructor() { this.reiniciar(); }
  reiniciar() { this._txt = ''; this._neg = false; }
  activa() { return this._txt !== '' || this._neg; }
  tecla(k) {
    if (/^[0-9]$/.test(k)) {
      if (this._txt.length < 10) this._txt += k;
    } else if (k === '.' || k === ',') {
      if (!this._txt.includes('.') && this._txt.length < 10) this._txt = (this._txt === '' ? '0' : this._txt) + '.';
    } else if (k === '-') {
      this._neg = !this._neg;
    }
  }
  borrar() {
    if (this._txt !== '') this._txt = this._txt.slice(0, -1);
    else this._neg = false;
  }
  texto() { return (this._neg ? '-' : '') + this._txt; }
  valor() {
    if (!this.activa()) return null;
    const n = parseFloat(this._txt || '0');
    const v = this._neg ? -n : n;
    return v === 0 ? 0 : v;
  }
}

/** Punto donde el rayo {o, d} corta el plano (punto p, normal n); null si es paralelo o queda detrás del origen. */
export function interseccionRayoPlano(o, d, p, n) {
  const denom = punto(d, n);
  if (Math.abs(denom) < EPS) return null;
  const t = punto(resta(p, o), n) / denom;
  if (t < 0) return null;
  return suma(o, mult(d, t));
}

/** Desplazamiento horizontal [dx, 0, dz] entre dos rayos del puntero, medido sobre el plano y = altura. */
export function desplazamientoLibre(rayoIni, rayoAct, altura) {
  const p = [0, altura, 0], n = [0, 1, 0];
  const a = interseccionRayoPlano(rayoIni.o, rayoIni.d, p, n);
  const b = interseccionRayoPlano(rayoAct.o, rayoAct.d, p, n);
  if (!a || !b) return null;
  return [b[0] - a[0], 0, b[2] - a[2]];
}

/**
 * Desplazamiento a lo largo de un eje (vector unitario `eje` que pasa por `origen`): se toma, para cada rayo del puntero,
 * el punto del eje más cercano al rayo y se mide cuánto avanzó. Devuelve [dx, dy, dz] o null si el rayo es casi paralelo al eje.
 */
export function desplazamientoEnEje(eje, origen, rayoIni, rayoAct) {
  const posicion = r => {
    const w0 = resta(origen, r.o);
    const A = punto(eje, eje), B = punto(eje, r.d), C = punto(r.d, r.d);
    const D = punto(eje, w0), E = punto(r.d, w0);
    const denom = A * C - B * B;
    if (Math.abs(denom) < 1e-4 * A * C) return null;
    return (B * E - C * D) / denom;
  };
  const s0 = posicion(rayoIni), s1 = posicion(rayoAct);
  if (s0 === null || s1 === null) return null;
  return mult(eje, s1 - s0);
}

/** Ángulo (rad, con signo) de giro del puntero alrededor de `centro` de p0 a p1. Con `previo` evita el salto de ±360° al cruzar ±180°. */
export function anguloEntre(centro, p0, p1, previo = null) {
  const a0 = Math.atan2(p0[1] - centro[1], p0[0] - centro[0]);
  const a1 = Math.atan2(p1[1] - centro[1], p1[0] - centro[0]);
  let d = a1 - a0;
  d = Math.atan2(Math.sin(d), Math.cos(d)); // (-π, π]
  if (previo !== null && Number.isFinite(previo)) {
    while (d - previo > Math.PI) d -= 2 * Math.PI;
    while (d - previo < -Math.PI) d += 2 * Math.PI;
  }
  return d;
}

/** Redondea `valor` al múltiplo más cercano de `paso` (Ctrl durante la operación). paso ≤ 0: sin ajuste. */
export function ajustarPaso(valor, paso) {
  if (!(paso > 0)) return valor;
  const r = Math.round(valor / paso) * paso;
  return Number(r.toFixed(10)) || 0;
}

/** Factor de escala por distancia del puntero al centro (S). Nunca ≤ 0; 1 si el inicio cae sobre el centro. */
export function factorEscala(centro, p0, p1) {
  const d0 = Math.hypot(p0[0] - centro[0], p0[1] - centro[1]);
  const d1 = Math.hypot(p1[0] - centro[0], p1[1] - centro[1]);
  if (d0 < 1e-6) return 1;
  return Math.max(d1 / d0, 0.01);
}

export function ejeVector(eje) {
  return { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[eje] || null;
}
export const rotulo = eje => (eje ? eje.toUpperCase() : '');

/** Pila de deshacer/rehacer. `alDescartar(entrada)` se llama con lo que sale de la pila (límite o rehacer borrado). */
export class PilaDeshacer {
  constructor(max = 50, alDescartar = () => { }) {
    this.max = max;
    this.alDescartar = alDescartar;
    this._u = [];
    this._r = [];
  }
  agregar(e) {
    this._r.forEach(x => this.alDescartar(x));
    this._r = [];
    this._u.push(e);
    while (this._u.length > this.max) this.alDescartar(this._u.shift());
  }
  get nDeshacer() { return this._u.length; }
  get nRehacer() { return this._r.length; }
  puedeDeshacer() { return this._u.length > 0; }
  puedeRehacer() { return this._r.length > 0; }
  deshacer() {
    const e = this._u.pop();
    if (!e) return null;
    this._r.push(e);
    return e;
  }
  rehacer() {
    const e = this._r.pop();
    if (!e) return null;
    this._u.push(e);
    return e;
  }
  vaciar() {
    [...this._u, ...this._r].forEach(x => this.alDescartar(x));
    this._u = []; this._r = [];
  }
}

// ── Panel N y navegación de la vista ──────────────────────────────────────────
/** Lleva un ángulo en grados al intervalo (−180, 180]. */
export function normalizarGrados(g) {
  let r = ((g % 360) + 360) % 360;      // [0, 360)
  if (r > 180) r -= 360;
  if (r === 0) return 0;                // evita -0
  return r;
}

/** Lee un número escrito por una persona: acepta coma decimal, espacios y signo; null si no es un número finito. */
export function parsearNumero(texto) {
  if (typeof texto !== 'string') return null;
  const t = texto.trim().replace(',', '.');
  if (!t || !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const PASO_ORBITA = Math.PI / 12;       // 15° por pulsación, como en Blender
/**
 * Un paso de órbita con el teclado numérico (4/6 giran, 8/2 suben y bajan). Mismo sentido que las flechas del simulador:
 * derecha = alpha sube; arriba = beta baja (la cámara sube hacia la vista cenital). La elevación se mantiene dentro de {betaMin, betaMax}.
 */
export function pasoOrbita({ alpha, beta }, direccion, { betaMin, betaMax }) {
  if (direccion === 'derecha') return { alpha: alpha + PASO_ORBITA, beta };
  if (direccion === 'izquierda') return { alpha: alpha - PASO_ORBITA, beta };
  const nueva = direccion === 'arriba' ? beta - PASO_ORBITA : beta + PASO_ORBITA;
  return { alpha, beta: Math.min(betaMax, Math.max(betaMin, nueva)) };
}

/** Acerca (sentido > 0) o aleja (sentido < 0) el radio de la cámara un 15 %, dentro de {min, max}. */
export function acercar(radio, sentido, { min, max }) {
  const nuevo = sentido > 0 ? radio * 0.85 : radio / 0.85;
  return Math.min(max, Math.max(min, nuevo));
}
