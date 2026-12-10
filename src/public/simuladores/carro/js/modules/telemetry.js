/**
 * telemetry.js — Telemetría del taller (módulo exigido por el curso).
 * Mide FPS, tiempo por paso (física, dibujo, escena), herramientas usadas, errores y pistas, y los muestra en un <aside> con <dl><dt><dd>.
 * Los errores también se guardan en PostgreSQL (tabla error_app) si la base está activa.
 */
const CLAVE = 'camaro_telemetria_v1';
const fmt = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');

export class Telemetria {
  /** o: { A: AppState, db, store, ahora } */
  constructor(o = {}) {
    this.A = o.A || {}; this.db = o.db || null; this.store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null); this.ahora = o.ahora || (() => Date.now()); this.clave = o.clave || CLAVE;
    this.herramientas = { llave: 0, destornillador: 0, martillo: 0, medidor: 0, manos: 0 }; this.herramientasMal = 0; this.pistas = 0; this.errores = []; this.erroresTotal = 0; this.aside = null; this._t = null;
    this._cargar();
  }
  _cargar() { try { const j = this.store && JSON.parse(this.store.getItem(this.clave) || 'null'); if (j && j.herramientas) { Object.assign(this.herramientas, j.herramientas); this.herramientasMal = j.herramientasMal | 0; this.pistas = j.pistas | 0; this.erroresTotal = j.erroresTotal | 0; } } catch (e) { /* sin datos previos */ } }
  _guardar() { try { this.store && this.store.setItem(this.clave, JSON.stringify({ herramientas: this.herramientas, herramientasMal: this.herramientasMal, pistas: this.pistas, erroresTotal: this.erroresTotal })); } catch (e) { /* ignora */ } }
  /** v7.8.2: cambia a los contadores de otro alumno o intento. */
  cambiarClave(clave) { if (!clave || clave === this.clave) return false; this.clave = clave; this.herramientas = { llave: 0, destornillador: 0, martillo: 0, medidor: 0, manos: 0 }; this.herramientasMal = 0; this.pistas = 0; this.erroresTotal = 0; this.errores = []; this._cargar(); return true; }
  // ------------------------------------------------------------------ eventos
  herramienta(h, correcto = true) { const k = this.herramientas[h] === undefined ? 'manos' : h; this.herramientas[k]++; if (!correcto) this.herramientasMal++; this._guardar(); try { if (this.db && this.db.activa) this.db.registrarHerramienta({ herramienta: h || 'manos', correcto }); } catch (e) { /* opcional */ } }
  pista() { this.pistas++; this._guardar(); }
  error(origen, mensaje) {
    this.erroresTotal++; this.errores.push({ t: this.ahora(), origen, mensaje: String(mensaje).slice(0, 300) }); if (this.errores.length > 20) this.errores.shift(); this._guardar();
    try { if (this.db && this.db.activa) this.db.registrarError(origen, mensaje); } catch (e) { /* opcional */ }
  }
  /** captura los errores no controlados de la página (no tapa la consola: solo cuenta y registra) */
  escucharErrores(win = globalThis) {
    if (!win || !win.addEventListener) return this;
    win.addEventListener('error', (e) => this.error('ventana', e && (e.message || e.error)));
    win.addEventListener('unhandledrejection', (e) => this.error('promesa', e && e.reason && (e.reason.message || e.reason)));
    return this;
  }
  // ------------------------------------------------------------------ lecturas
  /** Métricas actuales: FPS, ms por etapa del bucle (AppState.tiempos), ms del dibujo, resolución dinámica, calidad. */
  instantanea() {
    const A = this.A, r = A.renderer, P = (r && r.perf) || {}, T = A.tiempos || {}, ms = (k) => (T[k] !== undefined ? T[k] : NaN);
    return {
      fps: A.fpsCounter ? A.fpsCounter.fps : NaN, fisicaMs: ms('fisica'), escenaMs: P.walkMs, dibujoMs: P.renderMs, piezas3dMs: ms('piezas3d'), cuadroMs: A.fpsCounter && A.fpsCounter.fps ? 1000 / A.fpsCounter.fps : NaN,
      resolucion: r && r.getAdaptiveScale ? r.getAdaptiveScale() : 1, sombras: P.casters, descartadas: P.culled,
      herramientas: { ...this.herramientas }, herramientasMal: this.herramientasMal, pistas: this.pistas, errores: this.erroresTotal, erroresBucle: A.erroresBucle || 0, ocultaPausada: !!A.pausadoOculto
    };
  }
  // ------------------------------------------------------------------ vista: <aside><dl>
  montar(aside, cada = 500) {
    this.aside = aside; const doc = aside.ownerDocument; aside.textContent = '';
    const h = doc.createElement('h2'); h.textContent = 'Telemetría'; this._dl = doc.createElement('dl'); this._dl.className = 'telemetria-lista'; aside.append(h, this._dl);
    this.pintar(); if (typeof setInterval !== 'undefined') this._t = setInterval(() => { if (!this.aside.hidden) this.pintar(); }, cada); return this;
  }
  pintar() {
    if (!this._dl) return; const s = this.instantanea(), doc = this._dl.ownerDocument, u = s.herramientas;
    const filas = [['FPS', fmt(s.fps, 0)], ['Cuadro', fmt(s.cuadroMs) + ' ms'], ['Física', fmt(s.fisicaMs, 2) + ' ms'], ['Escena', fmt(s.escenaMs, 2) + ' ms'], ['Dibujo', fmt(s.dibujoMs, 2) + ' ms'],
      ['Resolución', Math.round(s.resolucion * 100) + ' %'], ['Sombras / descartadas', (s.sombras ?? '—') + ' / ' + (s.descartadas ?? '—')],
      ['Herramientas', `🔧${u.llave} 🪛${u.destornillador} 🔨${u.martillo} 📏${u.medidor} ✋${u.manos}`], ['Herramienta errónea', s.herramientasMal], ['Pistas', s.pistas], ['Errores', s.errores + (s.erroresBucle ? ' (+' + s.erroresBucle + ' del bucle)' : '')]];
    this._dl.textContent = ''; for (const [k, v] of filas) { const dt = doc.createElement('dt'), dd = doc.createElement('dd'); dt.textContent = k; dd.textContent = v; this._dl.append(dt, dd); }
  }
  /** Una muestra para guardar/exportar */
  aTexto() { const s = this.instantanea(); return JSON.stringify({ tipo: 'camaro-telemetria', generada: new Date(this.ahora()).toISOString(), ...s }, null, 2); }
  detener() { if (this._t) clearInterval(this._t); this._t = null; }
}
