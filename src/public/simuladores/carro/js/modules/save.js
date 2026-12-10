/**
 * save.js — Guardado, "alto guardado" (puntos de control) y exportar/importar archivo (módulo exigido por el curso).
 *  · autoguardado: cada pocos segundos si algo cambió (localStorage, y PostgreSQL del navegador si está activo);
 *  · puntos de control con nombre (alto guardado): se crean solos al completar cada paso y a mano;
 *  · exportar el progreso a un archivo .json y volver a cargarlo (otro equipo, otro navegador).
 */
import { descargarArchivo, leerArchivoUsuario } from '../../b3/archivos.mjs';

// v7.8.2: antes 'camaro_juego_v1', la MISMA clave que usan las Misiones STEAM (juego.js): se pisaban. Ver MIGRACIONES en camaro_persist.mjs.
const CLAVE = 'camaro_guia_motor_v1', MAX_PUNTOS = 20, TIPO = 'camaro-guardado', VERSION = 1;

export class Guardado {
  /** o: { obtenerEstado()->objeto, aplicarEstado(obj), store, db, ahora, extra()->objeto (p. ej. bitácora) } */
  constructor(o) {
    this.obtener = o.obtenerEstado; this.aplicar = o.aplicarEstado; this.clave = o.clave || CLAVE; this.store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null); this.db = o.db || null; this.ahora = o.ahora || (() => Date.now());
    this.extra = o.extra || (() => ({})); this.onCambio = o.onCambio || null; this._ult = ''; this._t = null; this.data = this._leer();
  }
  _leer() { try { const j = this.store && JSON.parse(this.store.getItem(this.clave) || 'null'); if (j && j.tipo === TIPO && j.version === VERSION) return j; } catch (e) { /* vacío o dañado */ } return { tipo: TIPO, version: VERSION, auto: null, puntos: [] }; }
  _escribir() { try { this.store && this.store.setItem(this.clave, JSON.stringify(this.data)); return true; } catch (e) { return false; } }
  // ------------------------------------------------------------------ autoguardado
  guardarAuto(forzar = false) {
    let est; try { est = this.obtener(); } catch (e) { return false; } const j = JSON.stringify(est); if (!forzar && j === this._ult) return false; this._ult = j;
    this.data.auto = { t: new Date(this.ahora()).toISOString(), estado: est }; const ok = this._escribir();
    try { if (this.db && this.db.activa) this.db.guardarPunto('auto', est); } catch (e) { /* opcional */ }
    if (this.onCambio) this.onCambio('auto'); return ok;
  }
  iniciarAuto(cadaMs = 3000) {
    this.detener(); this._t = setInterval(() => this.guardarAuto(), cadaMs);
    try { const w = globalThis; if (w.addEventListener) { w.addEventListener('pagehide', () => this.guardarAuto(true)); w.document && w.document.addEventListener('visibilitychange', () => { if (w.document.visibilityState === 'hidden') this.guardarAuto(true); }); } } catch (e) { /* sin DOM */ }
    return this;
  }
  detener() { if (this._t) clearInterval(this._t); this._t = null; }
  /** v7.8.2: cambia a la clave de otro alumno o intento y carga lo que haya ahí. */
  cambiarClave(clave) { if (!clave || clave === this.clave) return false; this.clave = clave; this.data = this._leer(); this._ult = ''; if (this.onCambio) this.onCambio('carga'); return true; }
  /** Carga el autoguardado (si existe) y lo aplica. */
  cargarAuto() { const a = this.data.auto; if (!a || !a.estado) return false; try { this.aplicar(JSON.parse(JSON.stringify(a.estado))); this._ult = JSON.stringify(a.estado); return true; } catch (e) { return false; } }
  // ------------------------------------------------------------------ alto guardado (puntos de control)
  punto(nombre) {
    nombre = String(nombre || '').trim().slice(0, 60) || 'Punto ' + (this.data.puntos.length + 1); let est; try { est = this.obtener(); } catch (e) { return null; }
    const p = { nombre, t: new Date(this.ahora()).toISOString(), estado: JSON.parse(JSON.stringify(est)) }; const i = this.data.puntos.findIndex((x) => x.nombre === nombre);
    if (i >= 0) this.data.puntos.splice(i, 1); this.data.puntos.unshift(p); if (this.data.puntos.length > MAX_PUNTOS) this.data.puntos.length = MAX_PUNTOS; this._escribir();
    try { if (this.db && this.db.activa) this.db.guardarPunto(nombre, est); } catch (e) { /* opcional */ }
    if (this.onCambio) this.onCambio('punto'); return p;
  }
  puntos() { return this.data.puntos.map((p) => ({ nombre: p.nombre, t: p.t })); }
  cargarPunto(nombre) { const p = this.data.puntos.find((x) => x.nombre === nombre); if (!p) return false; try { this.aplicar(JSON.parse(JSON.stringify(p.estado))); this._ult = ''; if (this.onCambio) this.onCambio('carga'); return true; } catch (e) { return false; } }
  borrarPunto(nombre) { const n = this.data.puntos.length; this.data.puntos = this.data.puntos.filter((x) => x.nombre !== nombre); this._escribir(); if (this.onCambio) this.onCambio('borrar'); return this.data.puntos.length < n; }
  borrarTodo() { this.data = { tipo: TIPO, version: VERSION, auto: null, puntos: [] }; this._ult = ''; try { this.store && this.store.removeItem(this.clave); } catch (e) { /* ignora; v7.8.2: antes borraba la clave fija aunque el guardado usara otra */ } if (this.onCambio) this.onCambio('borrar'); }
  // ------------------------------------------------------------------ exportar / importar archivo
  aArchivo() { let est = null; try { est = this.obtener(); } catch (e) { /* sin estado */ } return JSON.stringify({ tipo: TIPO, version: VERSION, exportado: new Date(this.ahora()).toISOString(), estado: est, puntos: this.data.puntos, extra: this.extra() }, null, 2); }
  exportar(nombre = 'guardado_camaro.json') { return descargarArchivo(nombre, this.aArchivo(), 'application/json'); }
  /** Valida y aplica un guardado exportado. `texto`: contenido del archivo (o un File). Devuelve {ok, mensaje}. */
  async importar(texto) {
    try {
      if (texto && typeof texto !== 'string') texto = await leerArchivoUsuario(texto);
      if (typeof texto !== 'string' || texto.length > 3e6) return { ok: false, mensaje: 'El archivo está vacío o es demasiado grande.' };
      const o = JSON.parse(texto);
      if (!o || o.tipo !== TIPO) return { ok: false, mensaje: 'No es un archivo de guardado del simulador del Camaro.' };
      if (o.version !== VERSION) return { ok: false, mensaje: 'Versión de guardado no compatible (' + o.version + ').' };
      if (!o.estado || typeof o.estado !== 'object') return { ok: false, mensaje: 'El archivo no contiene un estado de juego.' };
      this.aplicar(JSON.parse(JSON.stringify(o.estado)));
      if (Array.isArray(o.puntos)) { this.data.puntos = o.puntos.filter((p) => p && typeof p.nombre === 'string' && p.estado && typeof p.estado === 'object').slice(0, MAX_PUNTOS); this._escribir(); }
      this._ult = ''; this.guardarAuto(true); if (this.onCambio) this.onCambio('importar');
      return { ok: true, mensaje: 'Guardado importado correctamente.', extra: o.extra || null };
    } catch (e) { return { ok: false, mensaje: 'No se pudo leer el archivo: ' + (e && e.message ? e.message : e) }; }
  }
  // ------------------------------------------------------------------ vista
  montarLista(ol) {
    this.lista = ol; const pintar = () => { const doc = ol.ownerDocument; ol.textContent = ''; const p = this.puntos(); if (!p.length) { const li = doc.createElement('li'); li.className = 'vacio'; li.textContent = 'Sin puntos de control todavía.'; ol.appendChild(li); return; }
      for (const x of p) { const li = doc.createElement('li'), t = doc.createElement('time'); t.dateTime = x.t; t.textContent = new Date(x.t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); const b = doc.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = 'Cargar'; b.addEventListener('click', () => this.cargarPunto(x.nombre)); li.append(x.nombre + ' · ', t, ' ', b); ol.appendChild(li); } };
    const prev = this.onCambio; this.onCambio = (q) => { pintar(); if (prev) prev(q); }; pintar(); return this;
  }
}
