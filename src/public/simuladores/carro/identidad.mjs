/**
 * identidad.mjs — v7.8.2: QUIÉN está usando el simulador y DÓNDE se guarda su trabajo.
 *
 *  · identidad(): { alumno, rol, origen, intento, proyecto }. Orden de prioridad:
 *      1) Sesión de la plataforma STEAM (modo integrado): globalThis.STEAM_SESION o globalThis.STEAM.sesion
 *         con la forma { alumno_id, rol: 'alumno' | 'docente' | 'admin', intento?, proyecto_id? }.
 *         El rol lo decide el SERVIDOR; el simulador no lo inventa.
 *      2) Cuenta local del dispositivo (cuentas.mjs), cuando el simulador se abre por separado.
 *      3) 'invitado'.
 *  · claveAlumno(base): clave de almacenamiento separada por proyecto, alumno e intento
 *      (p. ej. «camaro_bitacora_v1::carro-desde-cero::ana::1»). Así dos alumnos en el mismo equipo no se mezclan.
 *  · Al iniciar o cerrar sesión se avisa con el evento «cdc:alumno» para que cada módulo cambie a las claves del nuevo alumno.
 *
 * Sin dependencias; funciona en Node (pruebas) y en el navegador.
 */
export const PROYECTO_ID = 'carro-desde-cero';
export const EVENTO_ALUMNO = 'cdc:alumno';
const ROLES = { alumno: 'alumno', estudiante: 'alumno', docente: 'docente', profesor: 'docente', maestro: 'docente', admin: 'admin', administrador: 'admin' };

let cuentasRef = null;
/** cuentas.mjs se registra aquí para que identidad() sepa qué cuenta local tiene la sesión abierta. */
export function registrarCuentas(c) { cuentasRef = c || null; }

/** Sesión entregada por la plataforma STEAM (o null si el simulador está abierto por separado). */
export function sesionPlataforma(g = globalThis) {
  let s = null;
  try { s = (g && (g.STEAM_SESION || (g.STEAM && g.STEAM.sesion))) || null; if (typeof s === 'function') s = s(); } catch (e) { s = null; }
  if (!s || typeof s !== 'object' || s.alumno_id === undefined || s.alumno_id === null || String(s.alumno_id).trim() === '') return null;
  return { alumno_id: String(s.alumno_id).trim(), rol: ROLES[String(s.rol || 'alumno').toLowerCase()] || 'alumno', intento: String(s.intento ?? 1), proyecto_id: String(s.proyecto_id || PROYECTO_ID) };
}
export const modoIntegrado = (g = globalThis) => !!sesionPlataforma(g);

export function identidad(g = globalThis) {
  const s = sesionPlataforma(g);
  if (s) return { alumno: s.alumno_id, rol: s.rol, origen: 'plataforma', intento: s.intento, proyecto: s.proyecto_id };
  const u = cuentasRef && cuentasRef.usuario;
  if (u && u.usuario) return { alumno: String(u.usuario), rol: u.rol === 'admin' ? 'admin' : 'alumno', origen: 'cuenta-local', intento: '1', proyecto: PROYECTO_ID };
  return { alumno: 'invitado', rol: 'alumno', origen: 'invitado', intento: '1', proyecto: PROYECTO_ID };
}
/** true si quien usa el simulador puede ver el trabajo de otros (docente o administrador). */
export const puedeRevisar = (id = identidad()) => id.rol === 'docente' || id.rol === 'admin';

/** Clave separada por proyecto, alumno e intento. */
export function claveAlumno(base, id = identidad()) {
  return `${base}::${id.proyecto || PROYECTO_ID}::${encodeURIComponent(String(id.alumno || 'invitado'))}::${id.intento || '1'}`;
}

/** Pasa una clave GENERAL de versiones anteriores a la clave del alumno actual (una sola vez; nunca pisa datos ya separados). */
export function migrarClaveGeneral(store, general, destino, acepta = () => true) {
  try {
    const v = store && store.getItem(general); if (v === null || v === undefined) return false;
    let o = null; try { o = JSON.parse(v); } catch (e) { o = null; }
    if (!acepta(o)) return false;
    if (store.getItem(destino) === null) store.setItem(destino, v);
    store.removeItem(general); return true;
  } catch (e) { return false; }
}

export function avisarCambioAlumno(g = globalThis) {
  try { if (g && g.dispatchEvent && typeof CustomEvent !== 'undefined') g.dispatchEvent(new CustomEvent(EVENTO_ALUMNO, { detail: identidad(g) })); } catch (e) { /* sin DOM */ }
}
export function alCambiarAlumno(fn, g = globalThis) {
  try { if (g && g.addEventListener) g.addEventListener(EVENTO_ALUMNO, (e) => fn(e.detail || identidad(g))); } catch (e) { /* sin DOM */ }
}
