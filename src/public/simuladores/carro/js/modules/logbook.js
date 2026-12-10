/**
 * logbook.js — Bitácora de la construcción (módulo exigido por el curso).
 * Una entrada por acción importante (paso, herramienta, resultado, pista, error). Se guarda en localStorage y, si está activa, en
 * la tabla `bitacora` de PostgreSQL (navegador). Se muestra como lista ordenada <ol> con <li> y <time>, y se exporta a .md y .json.
 */
import { descargarArchivo } from '../../b3/archivos.mjs';

const CLAVE = 'camaro_bitacora_v1', MAX = 500;
const ICONO = { ok: '✅', error: '⚠️', pista: '💡', nota: '📝' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Bitacora {
  /** o: { store, db, ahora:()=>ms, onCambio(entradas) } */
  constructor(o = {}) {
    this.store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null); this.db = o.db || null; this.ahora = o.ahora || (() => Date.now()); this.onCambio = o.onCambio || null; this.clave = o.clave || CLAVE;
    this.entradas = this._leer(); this.lista = null; this._n = this.entradas.reduce((m, e) => Math.max(m, e.id || 0), 0);
  }
  _leer() { try { const j = this.store && this.store.getItem(this.clave); const a = j ? JSON.parse(j) : []; return Array.isArray(a) ? a.slice(-MAX) : []; } catch (e) { return []; } }
  _guardar() { try { this.store && this.store.setItem(this.clave, JSON.stringify(this.entradas)); } catch (e) { /* almacenamiento lleno o bloqueado: la bitácora sigue en memoria */ } }
  /** e: { paso, titulo, detalle, herramienta, resultado: ok|error|pista|nota } */
  registrar(e) {
    const x = { id: ++this._n, t: new Date(this.ahora()).toISOString(), paso: e.paso ?? null, titulo: String(e.titulo || '').slice(0, 200), detalle: e.detalle ? String(e.detalle).slice(0, 2000) : '', herramienta: e.herramienta || '', resultado: e.resultado || 'nota' };
    this.entradas.push(x); if (this.entradas.length > MAX) this.entradas.shift(); this._guardar();
    try { if (this.db && this.db.activa) this.db.registrarBitacora(x); } catch (err) { /* la BD es opcional */ }
    this._pintar(); if (this.onCambio) this.onCambio(this.entradas); return x;
  }
  /** v7.8.2: cambia a la bitácora de otro alumno o intento. */
  cambiarClave(clave) { if (!clave || clave === this.clave) return false; this.clave = clave; this.entradas = this._leer(); this._n = this.entradas.reduce((m, e) => Math.max(m, e.id || 0), 0); this._pintar(); if (this.onCambio) this.onCambio(this.entradas); return true; }
  limpiar() { this.entradas = []; this._guardar(); this._pintar(); if (this.onCambio) this.onCambio(this.entradas); }
  /** Vuelca en la lista las entradas que estaban solo en PostgreSQL (otro equipo). */
  async sincronizarDesdeBD() {
    if (!this.db || !this.db.activa) return 0; const filas = await this.db.leerBitacora(); let n = 0; const vistas = new Set(this.entradas.map((e) => e.t + '|' + e.titulo));
    for (const f of filas) { const t = new Date(f.creada).toISOString(); if (vistas.has(t + '|' + f.titulo)) continue; this.entradas.push({ id: ++this._n, t, paso: f.paso, titulo: f.titulo, detalle: f.detalle || '', herramienta: f.herramienta || '', resultado: f.resultado || 'nota' }); n++; }
    if (n) { this.entradas.sort((a, b) => (a.t < b.t ? -1 : 1)); this._guardar(); this._pintar(); } return n;
  }
  // ------------------------------------------------------------------ vista: <ol><li><time>
  montar(contenedor) {
    this.lista = contenedor; this._pintar(); return this;
  }
  _pintar() {
    const c = this.lista; if (!c) return; const doc = c.ownerDocument; c.textContent = '';
    if (!this.entradas.length) { const p = doc.createElement('p'); p.className = 'vacio'; p.textContent = 'Todavía no hay entradas. Cada herramienta que uses y cada paso que completes quedará anotado aquí.'; c.appendChild(p); return; }
    const ol = doc.createElement('ol'); ol.className = 'bitacora-lista'; ol.setAttribute('aria-label', 'Entradas de la bitácora, de la más antigua a la más reciente');
    for (const e of this.entradas.slice(-200)) {
      const li = doc.createElement('li'); li.className = 'bitacora-item res-' + e.resultado;
      const t = doc.createElement('time'); t.dateTime = e.t; t.textContent = new Date(e.t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const h = doc.createElement('strong'); h.textContent = (ICONO[e.resultado] || '') + ' ' + (e.paso ? 'Paso ' + e.paso + ' · ' : '') + e.titulo;
      li.append(t, ' ', h);
      if (e.herramienta || e.detalle) { const p = doc.createElement('span'); p.className = 'bitacora-detalle'; p.textContent = (e.herramienta ? '[' + e.herramienta + '] ' : '') + e.detalle; li.append(doc.createElement('br'), p); }
      ol.appendChild(li);
    }
    c.appendChild(ol); c.scrollTop = c.scrollHeight;
  }
  // ------------------------------------------------------------------ exportar
  aMarkdown(titulo = 'Bitácora de construcción · Camaro 1LS 2017') {
    const L = ['# ' + titulo, '', `Generada: ${new Date(this.ahora()).toISOString()} · ${this.entradas.length} entradas`, ''];
    let paso = Symbol();
    for (const e of this.entradas) {
      if (e.paso !== paso) { paso = e.paso; L.push('', e.paso ? `## Paso ${e.paso}` : '## Notas', ''); }
      L.push(`- \`${e.t}\` ${ICONO[e.resultado] || ''} **${e.titulo}**` + (e.herramienta ? ` _(herramienta: ${e.herramienta})_` : '') + (e.detalle ? ` — ${e.detalle}` : ''));
    }
    return L.join('\n') + '\n';
  }
  aJSON() { return JSON.stringify({ tipo: 'camaro-bitacora', version: 1, generada: new Date(this.ahora()).toISOString(), entradas: this.entradas }, null, 2); }
  exportarMarkdown() { return descargarArchivo('bitacora_camaro.md', this.aMarkdown(), 'text/markdown;charset=utf-8'); }
  exportarJSON() { return descargarArchivo('bitacora_camaro.json', this.aJSON(), 'application/json'); }
  /** Convierte un evento del juego (guia_steam.mjs) en una entrada legible. */
  desdeEvento(e, nombrePieza = (id) => id) {
    const p = e.pieza ? nombrePieza(e.pieza) : '';
    const M = {
      instalada: { titulo: 'Instalada: ' + p, resultado: 'ok' }, tarea_completa: { titulo: 'Tarea completa: ' + p, resultado: 'ok' },
      torque_ok: { titulo: 'Apriete correcto: ' + p, detalle: `${e.torque} N·m (objetivo ${e.objetivo} N·m)`, resultado: 'ok', herramienta: 'medidor' },
      torque_mal: { titulo: 'Apriete incorrecto', detalle: `${e.resultado}: ${(+e.torque).toFixed(1)} N·m (objetivo ${e.objetivo} N·m)`, resultado: 'error', herramienta: 'medidor' },
      herramienta_mal: { titulo: 'Herramienta incorrecta para ' + p, detalle: `usaste ${e.herramienta}; aquí va ${e.esperada}`, resultado: 'error', herramienta: e.herramienta },
      orden: { titulo: 'Orden equivocado', detalle: 'intentaste ' + p, resultado: 'error', herramienta: e.herramienta },
      herramienta: { titulo: 'Herramienta usada: ' + e.herramienta, detalle: p, resultado: 'ok', herramienta: e.herramienta },
      pista: { titulo: 'Pista nivel ' + e.nivel, resultado: 'pista' }, calculo_ok: { titulo: 'Cálculo correcto', detalle: String(e.valor), resultado: 'ok' }, calculo_mal: { titulo: 'Cálculo incorrecto', detalle: String(e.valor), resultado: 'error' },
      gap_ok: { titulo: 'Huelgo de bujía correcto', detalle: e.valor + ' mm', resultado: 'ok', herramienta: 'medidor' }, gap_mal: { titulo: 'Huelgo de bujía fuera de rango', detalle: e.valor + ' mm', resultado: 'error', herramienta: 'medidor' },
      paso_completo: { titulo: 'Paso completado', detalle: e.errores ? e.errores + ' error(es)' : 'sin errores', resultado: 'ok' }, pregunta: { titulo: e.ok ? 'Pregunta de comprensión: correcta' : 'Pregunta de comprensión: incorrecta', resultado: e.ok ? 'ok' : 'error' },
      arranque_ok: { titulo: 'El motor arrancó', detalle: e.motor ? Math.round(e.motor.rpm) + ' rpm' : '', resultado: 'ok', herramienta: 'medidor' }, arranque_falla: { titulo: 'El motor no arrancó', detalle: 'faltan ' + (e.faltan || []).length + ' piezas', resultado: 'error' },
      fin: { titulo: 'Guía completada', detalle: e.puntos + ' puntos', resultado: 'ok' }, reinicio: { titulo: 'Guía reiniciada', resultado: 'nota' }
    };
    const m = M[e.tipo]; return m ? { paso: e.paso, ...m } : null;
  }
}
