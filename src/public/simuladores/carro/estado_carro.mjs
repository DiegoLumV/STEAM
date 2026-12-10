/**
 * estado_carro.mjs — v7.8.2: FORMATO PROPIO del estado del carro y restauración UNIFICADA.
 *
 * Antes el trabajo del alumno estaba repartido en mecanismos distintos (camaro_sim_state, guardados del taller, bitácora,
 * progreso del juego de bloques, Escuela, Misiones, Ruta STEAM), cada uno con su forma de guardar y de restaurar.
 * Aquí se juntan en UN objeto versionado, compatible con el contrato general de proyectos de la plataforma:
 *
 *   { formato: 'cdc-estado-carro', version: 1, proyecto_id, alumno_id, intento, app_version, creado,
 *     vehiculo:     estado de camaro_persist (color, calidad, gasolina, odómetro, desgaste…),
 *     taller:       { motor, carro }  guardados de las guías Construir (save.js),
 *     actividades:  { escuela, misiones, bloques, bitacora, conocimiento },
 *     progreso:     avance de la Ruta STEAM (fases_steam.mjs) }
 *
 * capturar() lo arma leyendo las claves del alumno; restaurar() escribe cada parte en su clave y devuelve la lista de partes,
 * para que la página se recargue y cada módulo arranque con su parte (una sola forma de restaurar todo).
 */
import { PROYECTO_ID, claveAlumno, identidad } from './identidad.mjs';

export const FORMATO = 'cdc-estado-carro', VERSION_FORMATO = 1;
/** Partes del estado -> clave de almacenamiento (por alumno cuando corresponde). */
export function clavesDe(id = identidad()) {
  return {
    vehiculo: 'camaro_sim_state',
    'taller.motor': claveAlumno('camaro_guia_motor_v1', id),
    'taller.carro': claveAlumno('camaro_juego_carro_v1', id),
    'actividades.bitacora': claveAlumno('camaro_bitacora_v1', id),
    'actividades.conocimiento': claveAlumno('cdc_conocimiento_v1', id),
    'actividades.escuela': 'cdc_escuela_v1',
    'actividades.misiones': 'camaro_juego_v1',
    'actividades.bloques': 'cdc_bloques_progreso_v2',
    progreso: 'cdc_avance_rutas_v1:' + id.alumno,
  };
}
const leer = (st, k) => { try { const v = st && st.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const poner = (o, ruta, v) => { const p = ruta.split('.'); let x = o; for (let i = 0; i < p.length - 1; i++) x = x[p[i]] = x[p[i]] || {}; x[p[p.length - 1]] = v; };
const tomar = (o, ruta) => ruta.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);

export function capturar(store, { id = identidad(), appVersion = '' } = {}) {
  const e = { formato: FORMATO, version: VERSION_FORMATO, proyecto_id: PROYECTO_ID, alumno_id: id.alumno, intento: id.intento || '1', app_version: appVersion, creado: new Date().toISOString() };
  for (const [ruta, k] of Object.entries(clavesDe(id))) poner(e, ruta, leer(store, k));
  return e;
}
/** Valida la forma mínima. Devuelve lista de errores ([] = válido). */
export function validarEstado(e) {
  const err = [];
  if (!e || typeof e !== 'object') return ['no es un objeto'];
  if (e.formato !== FORMATO) err.push('formato distinto de ' + FORMATO);
  if (e.version !== VERSION_FORMATO) err.push('versión de formato no compatible: ' + e.version);
  if (e.proyecto_id !== PROYECTO_ID) err.push('proyecto_id distinto');
  if (!e.alumno_id) err.push('falta alumno_id');
  return err;
}
/** Escribe cada parte en su clave. soloLectura=true no escribe nada (vista del docente): devuelve qué se restauraría. */
export function restaurar(store, e, { id = null, soloLectura = false } = {}) {
  const err = validarEstado(e); if (err.length) return { ok: false, errores: err, partes: [] };
  const dest = id || { alumno: e.alumno_id, intento: e.intento || '1', proyecto: e.proyecto_id }, partes = [];
  for (const [ruta, k] of Object.entries(clavesDe(dest))) {
    const v = tomar(e, ruta); if (v === undefined || v === null) continue; partes.push(ruta);
    if (!soloLectura) { try { store.setItem(k, JSON.stringify(v)); } catch (er) { return { ok: false, errores: ['no se pudo escribir ' + ruta], partes }; } }
  }
  return { ok: true, errores: [], partes };
}
/** Diferencias entre dos estados (para comparar versiones del trabajo: qué cambió). */
export function comparar(a, b) {
  const cambios = [], ver = (x, y, ruta) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) ver(x[k], y[k], ruta ? ruta + '.' + k : k); return; }
    cambios.push({ ruta, antes: x === undefined ? null : x, despues: y === undefined ? null : y });
  };
  ver(a && a.vehiculo, b && b.vehiculo, 'vehiculo'); ver(a && a.progreso, b && b.progreso, 'progreso');
  return cambios.filter((c) => !/savedAt|build|actualizado|historial/.test(c.ruta));
}
