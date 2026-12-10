/**
 * camaro_db.mjs — Base de datos PostgreSQL DENTRO DEL NAVEGADOR (Carro desde Cero · v7.0.6)
 *
 * Restriccion del curso: no hay backend. PostgreSQL se ejecuta compilado a WebAssembly (PGlite, cargado por CDN con version
 * fija) y guarda sus datos en IndexedDB (idb://camaro_db). El esquema es database/schema.sql (copia: camaro_schema.mjs).
 *
 * Tablas: sesion, autoguardado, telemetria, color_carro, bitacora, uso_herramienta, progreso_paso, punto_guardado, error_app,
 * usuario, partida_juego y, desde la v7.5.0, evento_std (telemetria estandar de la plataforma) y avance_rutas (fases STEAM).
 * La base es una MEJORA: si no carga (sin red a la CDN, equipo muy ligero, IndexedDB bloqueado) `activa` queda en false y todo
 * sigue funcionando con localStorage/IndexedDB (modulos save.js, telemetry.js y logbook.js).
 *
 * v7.4.1: PostgreSQL corre en un Web Worker (bd_worker.js) para no congelar el dibujo.
 * Es pasiva en equipos lentos: no se inicia durante la carga del modelo; espera a que termine y a un momento de reposo
 * (`esperar`), y en equipos con poca memoria queda "en espera" hasta que el usuario la active.
 */
import { SCHEMA_SQL } from './camaro_schema.mjs';

// v7.5.0: PGlite 0.5.8 se sirve desde el propio sitio (vendor/pglite/): la base funciona sin internet. Si no carga,
// el simulador sigue en "modo local" con localStorage (ver iniciar()).
export const PGLITE_URL = new URL('./vendor/pglite/index.js', import.meta.url).href;
export const PGLITE_WORKER_URL = new URL('./vendor/pglite/worker/index.js', import.meta.url).href;
const KEY_SESION = 'camaro_sesion_id';
const CANALES = [['t', 't_sim_s'], ['speed_kmh', 'velocidad_kmh'], ['rpm', 'rpm'], ['boost_kPa', 'boost_kpa'], ['torque_Nm', 'torque_nm'], ['power_kW', 'potencia_kw'], ['coolant_C', 'refrigerante_c'], ['oil_C', 'aceite_c'], ['oilPressure_kPa', 'presion_aceite_kpa'], ['fuel_L', 'combustible_l'], ['ax_g', 'g_longitudinal'], ['ay_g', 'g_lateral']];

function uuid() {
  try { if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* sin crypto */ }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); });
}

/** Abre PostgreSQL (PGlite) en IndexedDB. Se puede sustituir con la opcion `abrir` (las pruebas de Node usan memoria).
 *  v7.4.1: en el navegador SIEMPRE corre en un Web Worker (bd_worker.js): los ~16 MB de WebAssembly ya no se compilan en el
 *  hilo principal, que era lo que congelaba el simulador unos segundos al poco de abrirlo. Sin Worker de modulo no se usa
 *  la base (queda en "modo local" con localStorage): nunca se vuelve a cargar PGlite en el hilo del dibujo. */
export async function abrirPGlite(almacen = 'idb://camaro_db') {
  if (typeof Worker === 'undefined') throw new Error('este navegador no tiene Web Workers');
  // v7.5.0: PRIMERO se importa PGliteWorker y DESPUES se crea el hilo, y el cliente se construye en la misma tarea.
  // Antes el hilo se creaba primero: si su aviso "here" llegaba mientras la pagina todavia importaba el modulo (hilo
  // principal ocupado cargando el modelo), el aviso se perdia y la base nunca terminaba de iniciar (60 s y "modo local").
  const m = await import(/* @vite-ignore */ PGLITE_WORKER_URL);
  const w = new Worker(new URL('./bd_worker.js', import.meta.url), { type: 'module', name: 'camaro-postgres' });
  try {
    const db = new m.PGliteWorker(w, { dataDir: almacen });
    await Promise.race([db.waitReady, new Promise((_, no) => setTimeout(() => no(new Error('PostgreSQL tardo demasiado en iniciar')), 60000))]);
    return db;
  } catch (e) { try { w.terminate(); } catch (err) { /* */ } throw e; }
}

/** Equipo con poca memoria/CPU o con ahorro de datos: la base se activa solo si el usuario lo pide. */
export function equipoLigero() {
  try {
    const n = globalThis.navigator || {}; const mem = n.deviceMemory, cpu = n.hardwareConcurrency, con = n.connection;
    return (mem !== undefined && mem < 4) || (cpu !== undefined && cpu < 4) || !!(con && (con.saveData || /(^|-)2g$/.test(con.effectiveType || '')));
  } catch (e) { return false; }
}

export class BDPostgres {
  /** opciones: { version, store, ahora:()=>ms, abrir:async()=>cliente, esperar:async()=>void, esquema, forzar } */
  constructor(o = {}) {
    this.version = o.version || ''; this.ahora = o.ahora || (() => Date.now()); this.store = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    this.abrir = o.abrir || (() => abrirPGlite()); this.esperar = o.esperar || (async () => {}); this.esquema = o.esquema || SCHEMA_SQL; this.forzar = !!o.forzar;
    this.cliente = null; this.activa = false; this.estado = 'sin iniciar'; this.sesion = this._sesion(); this.ultimoError = '';
    this._ultEstado = ''; this._tEstado = 0; this._ultColor = null; this._tMuestra = 0; this._buf = []; this._tEnvio = 0; this.enviadas = 0; this.errores = 0; this._lotes = 0; this._iniciando = null;
  }
  _sesion() {
    try { let id = this.store && this.store.getItem(KEY_SESION); if (!id) { id = uuid(); this.store && this.store.setItem(KEY_SESION, id); } return id; } catch (e) { return uuid(); }
  }
  async _q(sql, params) { if (!this.cliente) throw new Error('base de datos no iniciada'); return this.cliente.query(sql, params); }
  /** Abre la base y crea el esquema. Nunca lanza excepcion: devuelve true/false. */
  iniciar() {
    if (this._iniciando) return this._iniciando;
    this._iniciando = (async () => {
      if (!this.forzar && equipoLigero()) { this.estado = 'en espera (equipo ligero)'; return false; }
      try {
        this.estado = 'cargando…'; await this.esperar();
        this.cliente = await this.abrir(); await this.cliente.exec(this.esquema); await this._asegurarSesion();
        this.activa = true; this.estado = 'PostgreSQL (navegador)';
      } catch (e) { this.activa = false; this.cliente = null; this.ultimoError = String(e && e.message || e); this.estado = 'modo local'; }
      return this.activa;
    })();
    return this._iniciando;
  }
  /** El usuario pide activar la base aunque el equipo sea ligero. */
  async activar() { if (this._iniciando) { try { if (await this._iniciando) return true; } catch (e) { /* se reintenta */ } } this.forzar = true; this._iniciando = null; return this.iniciar(); }   // v7.5.0: si ya esta iniciando, se espera (no se abre un segundo hilo)
  async _asegurarSesion() {
    const ag = (globalThis.navigator && navigator.userAgent || '').slice(0, 200);
    await this._q('INSERT INTO sesion (id, version_app, agente) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET ultima_vez = now(), version_app = COALESCE(EXCLUDED.version_app, sesion.version_app)', [this.sesion, this.version || null, ag]);
  }
  // ---------------------------------------------------------------- AUTOGUARDADO
  async leerEstado() {
    if (!this.activa) return null;
    try { const r = await this._q('SELECT estado FROM autoguardado WHERE sesion_id = $1', [this.sesion]); const x = r.rows[0]; return x ? (typeof x.estado === 'string' ? JSON.parse(x.estado) : x.estado) : null; } catch (e) { this.errores++; return null; }
  }
  /** como maximo una vez cada 5 s y solo si el estado cambio. `force` ignora la espera (cierre de pestana). */
  async guardarEstado(estado, force = false) {
    if (!this.activa || !estado) return false;
    const limpio = { ...estado }; delete limpio.savedAt; const j = JSON.stringify(limpio); const t = this.ahora();
    if (j === this._ultEstado || (!force && t - this._tEstado < 5000)) return false;
    this._ultEstado = j; this._tEstado = t;
    try { await this._q('INSERT INTO autoguardado (sesion_id, estado, version_app, actualizado) VALUES ($1, $2::jsonb, $3, now()) ON CONFLICT (sesion_id) DO UPDATE SET estado = EXCLUDED.estado, version_app = EXCLUDED.version_app, actualizado = now()', [this.sesion, j, this.version || null]); return true; } catch (e) { this.errores++; return false; }
  }
  // ---------------------------------------------------------------- COLOR
  async guardarColor(hex) {
    if (!this.activa || !/^#[0-9a-fA-F]{6}$/.test(String(hex || '')) || hex === this._ultColor) return false;
    this._ultColor = hex;
    try { await this._q('INSERT INTO color_carro (sesion_id, color_hex) VALUES ($1, $2)', [this.sesion, hex]); return true; } catch (e) { this.errores++; return false; }
  }
  async leerColor() { if (!this.activa) return null; try { const r = await this._q('SELECT color_hex FROM color_carro WHERE sesion_id = $1 ORDER BY elegido_en DESC, id DESC LIMIT 1', [this.sesion]); return r.rows[0] ? r.rows[0].color_hex : null; } catch (e) { this.errores++; return null; } }
  // ---------------------------------------------------------------- TELEMETRIA
  /** `t` es vehicle.telemetry(). Se acepta una muestra por segundo; cada 10 s se guarda el lote. */
  muestra(t) {
    if (!this.activa || !t) return false; const now = this.ahora(); if (!this._tEnvio) this._tEnvio = now;
    if (now - this._tMuestra >= 1000) {
      this._tMuestra = now; const x = {}; for (const [k] of CANALES) x[k] = typeof t[k] === 'number' ? (isFinite(t[k]) ? +t[k].toFixed(3) : null) : null; x.gear = t.gear === undefined ? null : String(t.gear);
      this._buf.push(x); if (this._buf.length > 240) this._buf.shift();
    }
    if (this._buf.length && now - this._tEnvio >= 10000) { this.enviarLote(); return true; }
    return false;
  }
  async enviarLote() {
    this._tEnvio = this.ahora(); if (!this.activa || !this._buf.length) return 0;
    const lote = this._buf.splice(0, 120); const cols = ['sesion_id', ...CANALES.map((c) => c[1]), 'marcha']; let n = 0;
    try {
      await this.cliente.transaction(async (tx) => {
        for (const m of lote) { const v = [this.sesion, ...CANALES.map((c) => m[c[0]]), m.gear]; await tx.query('INSERT INTO telemetria (' + cols.join(',') + ') VALUES (' + v.map((_, i) => '$' + (i + 1)).join(',') + ')', v); n++; }
      });
      this.enviadas += n;
      if (++this._lotes % 30 === 0) await this._q('DELETE FROM telemetria WHERE sesion_id = $1 AND id < (SELECT max(id) - 5000 FROM telemetria WHERE sesion_id = $1)', [this.sesion]);
      return n;
    } catch (e) { this.errores++; return 0; }
  }
  // ---------------------------------------------------------------- BITACORA, HERRAMIENTAS, PROGRESO, PUNTOS, ERRORES
  async registrarBitacora(e) {
    if (!this.activa || !e) return false;
    try { await this._q('INSERT INTO bitacora (sesion_id, paso, titulo, detalle, herramienta, resultado) VALUES ($1, $2, $3, $4, $5, $6)', [this.sesion, e.paso ?? null, String(e.titulo || '').slice(0, 200), e.detalle ? String(e.detalle).slice(0, 2000) : null, e.herramienta || null, e.resultado || 'nota']); return true; } catch (err) { this.errores++; return false; }
  }
  async leerBitacora() { if (!this.activa) return []; try { return (await this._q('SELECT paso, titulo, detalle, herramienta, resultado, creada FROM bitacora WHERE sesion_id = $1 ORDER BY creada, id', [this.sesion])).rows; } catch (e) { this.errores++; return []; } }
  async registrarHerramienta(h) {
    if (!this.activa || !h) return false;
    try { await this._q('INSERT INTO uso_herramienta (sesion_id, herramienta, pieza, paso, correcto) VALUES ($1, $2, $3, $4, $5)', [this.sesion, String(h.herramienta || '').slice(0, 40), h.pieza ? String(h.pieza).slice(0, 80) : null, h.paso ?? null, h.correcto !== false]); return true; } catch (err) { this.errores++; return false; }
  }
  async resumenHerramientas() { if (!this.activa) return []; try { return (await this._q('SELECT herramienta, count(*)::int AS usos, count(*) FILTER (WHERE correcto)::int AS correctos FROM uso_herramienta WHERE sesion_id = $1 GROUP BY herramienta ORDER BY usos DESC', [this.sesion])).rows; } catch (e) { this.errores++; return []; } }
  async guardarProgreso(p) {
    if (!this.activa || !p || !Number.isInteger(p.paso)) return false;
    try { await this._q('INSERT INTO progreso_paso (sesion_id, paso, completado, intentos, pistas, puntos, actualizado) VALUES ($1, $2, $3, $4, $5, $6, now()) ON CONFLICT (sesion_id, paso) DO UPDATE SET completado = EXCLUDED.completado, intentos = EXCLUDED.intentos, pistas = EXCLUDED.pistas, puntos = EXCLUDED.puntos, actualizado = now()', [this.sesion, p.paso, !!p.completado, p.intentos | 0, p.pistas | 0, p.puntos | 0]); return true; } catch (err) { this.errores++; return false; }
  }
  async leerProgreso() { if (!this.activa) return []; try { return (await this._q('SELECT paso, completado, intentos, pistas, puntos FROM progreso_paso WHERE sesion_id = $1 ORDER BY paso', [this.sesion])).rows; } catch (e) { this.errores++; return []; } }
  async guardarPunto(nombre, estado) {
    if (!this.activa || !nombre || !estado) return false;
    try { await this._q('INSERT INTO punto_guardado (sesion_id, nombre, estado) VALUES ($1, $2, $3::jsonb) ON CONFLICT (sesion_id, nombre) DO UPDATE SET estado = EXCLUDED.estado, creado = now()', [this.sesion, String(nombre).slice(0, 60), JSON.stringify(estado)]); return true; } catch (err) { this.errores++; return false; }
  }
  async leerPuntos() { if (!this.activa) return []; try { return (await this._q('SELECT nombre, estado, creado FROM punto_guardado WHERE sesion_id = $1 ORDER BY creado DESC', [this.sesion])).rows; } catch (e) { this.errores++; return []; } }
  async registrarError(origen, mensaje) {
    if (!this.activa) return false;
    try { await this._q('INSERT INTO error_app (sesion_id, origen, mensaje) VALUES ($1, $2, $3)', [this.sesion, String(origen || '').slice(0, 80), String(mensaje || '').slice(0, 1000)]); return true; } catch (err) { this.errores++; return false; }
  }
  // ---------------------------------------------------------------- CUENTAS Y PUNTAJES DEL JUEGO (v7.4.0, ver cuentas.mjs)
  async crearUsuario(u) { await this._q('INSERT INTO usuario (id, usuario, hash, sal, rol, creado, ultimo_acceso) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING', [u.id, u.usuario, u.hash, u.sal, u.rol, u.creado || new Date().toISOString(), u.ultimo_acceso || null]); return true; }
  async buscarUsuario(usuario) { const r = await this._q('SELECT id, usuario, hash, sal, rol, creado, ultimo_acceso FROM usuario WHERE usuario = $1', [String(usuario).toLowerCase()]); return r.rows[0] || null; }
  async contarUsuarios() { return +(await this._q('SELECT count(*)::int AS n FROM usuario')).rows[0].n; }
  async tocarAcceso(id) { await this._q('UPDATE usuario SET ultimo_acceso = now() WHERE id = $1', [id]); return true; }
  async leerUsuarios() { return (await this._q('SELECT u.id, u.usuario, u.rol, u.creado, u.ultimo_acceso, count(p.id)::int AS partidas, max(p.puntaje) AS mejor FROM usuario u LEFT JOIN partida_juego p ON p.usuario_id = u.id GROUP BY u.id ORDER BY u.creado')).rows; }
  async guardarPartidaJuego(p) {
    await this._q('INSERT INTO partida_juego (id, usuario_id, sesion_id, nombre, puntaje, aciertos, preguntas, pasos, duracion_s) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [p.id, p.usuario_id || null, this.sesion, String(p.nombre).slice(0, 30), p.puntaje | 0, p.aciertos | 0, p.preguntas | 0, p.pasos | 0, p.duracion_s | 0]); return true;
  }
  /** usuarioId = null -> todas las partidas (tabla general / administrador). */
  async leerPartidasJuego(usuarioId = null, n = 10) {
    const sql = 'SELECT p.id, p.usuario_id, u.usuario, p.nombre, p.puntaje, p.aciertos, p.preguntas, p.pasos, p.duracion_s, p.jugada FROM partida_juego p LEFT JOIN usuario u ON u.id = p.usuario_id' + (usuarioId ? ' WHERE p.usuario_id = $2' : '') + ' ORDER BY p.puntaje DESC, p.duracion_s ASC LIMIT $1';
    return (await this._q(sql, usuarioId ? [n, usuarioId] : [n])).rows;
  }
  // ---------------------------------------------------------------- PLATAFORMA (v7.5.0): eventos estandar y Ruta STEAM
  async registrarEvento(e) {
    if (!this.activa || !e || !e.evento) return false;
    try { await this._q('INSERT INTO evento_std (sesion_id, proyecto_id, alumno_id, evento, datos) VALUES ($1, $2, $3, $4, $5)', [this.sesion, e.proyecto_id || 'carro-desde-cero', String(e.alumno_id || 'anonimo'), e.evento, JSON.stringify(e)]); return true; } catch (err) { this.errores++; return false; }
  }
  /** Varios eventos en UNA sola consulta (un solo viaje al hilo de la base). Devuelve cuantos se guardaron. */
  async registrarEventos(lista) {
    if (!this.activa || !Array.isArray(lista) || !lista.length) return 0;
    try { const r = await this._q("INSERT INTO evento_std (sesion_id, proyecto_id, alumno_id, evento, datos) SELECT $1::uuid, COALESCE(x->>'proyecto_id', 'carro-desde-cero'), COALESCE(x->>'alumno_id', 'anonimo'), x->>'evento', x FROM jsonb_array_elements($2::jsonb) AS x", [this.sesion, JSON.stringify(lista)]); return r.affectedRows ?? lista.length; } catch (err) { this.errores++; return 0; }
  }
  async leerEventos(alumno = null, n = 500) {
    if (!this.activa) return [];
    try { return (alumno ? await this._q('SELECT evento, alumno_id, proyecto_id, datos, registrado FROM evento_std WHERE alumno_id = $1 ORDER BY id DESC LIMIT $2', [alumno, n]) : await this._q('SELECT evento, alumno_id, proyecto_id, datos, registrado FROM evento_std ORDER BY id DESC LIMIT $1', [n])).rows; } catch (err) { this.errores++; return []; }
  }
  async guardarAvance(alumno, fase, f = {}) {
    if (!this.activa || !/^[MSETA]$/.test(String(fase))) return false;
    try { await this._q('INSERT INTO avance_rutas (alumno_id, fase, completada, mejor, intentos) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (alumno_id, proyecto_id, fase) DO UPDATE SET completada = avance_rutas.completada OR EXCLUDED.completada, mejor = GREATEST(avance_rutas.mejor, EXCLUDED.mejor), intentos = EXCLUDED.intentos, actualizado = now()', [String(alumno || 'invitado'), fase, !!f.completada, +f.mejor || 0, f.intentos | 0]); return true; } catch (err) { this.errores++; return false; }
  }
  async leerAvance(alumno) { if (!this.activa) return []; try { return (await this._q('SELECT fase, completada, mejor, intentos, actualizado FROM avance_rutas WHERE alumno_id = $1 ORDER BY fase', [String(alumno)])).rows; } catch (err) { this.errores++; return []; } }
  /** Resumen de la sesion (vista resumen_sesion). */
  async resumen() { if (!this.activa) return null; try { return (await this._q('SELECT * FROM resumen_sesion WHERE id = $1', [this.sesion])).rows[0] || null; } catch (e) { this.errores++; return null; } }
  /** Volcado de todas las tablas de la sesion en un objeto (para exportar a archivo). */
  async exportar() {
    if (!this.activa) return null; const out = { proyecto_id: 'carro-desde-cero', sesion: this.sesion, version: this.version, tablas: {} };
    for (const t of ['autoguardado', 'color_carro', 'bitacora', 'uso_herramienta', 'progreso_paso', 'punto_guardado', 'error_app', 'evento_std']) { try { out.tablas[t] = (await this._q('SELECT * FROM ' + t + ' WHERE sesion_id = $1', [this.sesion])).rows; } catch (e) { out.tablas[t] = []; } }
    try { out.tablas.telemetria = (await this._q('SELECT * FROM telemetria WHERE sesion_id = $1 ORDER BY id DESC LIMIT 500', [this.sesion])).rows; } catch (e) { out.tablas.telemetria = []; }
    return out;
  }
  async cerrar() { try { if (this.cliente && this.cliente.close) await this.cliente.close(); } catch (e) { /* ignora */ } this.activa = false; }
}

export { BDPostgres as RemoteDB };   // compatibilidad con el nombre anterior
