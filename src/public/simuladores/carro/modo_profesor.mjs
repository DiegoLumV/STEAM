/**
 * modo_profesor.mjs — Modo de SOLO LECTURA del profesor: ?alumno=ID muestra el avance de ese alumno sin poder cambiarlo.
 * Hoy las cuentas viven en el navegador de cada equipo: este modo lee lo que haya en ESE navegador (o un JSON importado).
 */
export const parametroAlumno = (search = '') => { const m = /[?&]alumno=([^&#]*)/.exec(String(search)); return m ? decodeURIComponent(m[1]).trim() || null : null; };
export const esModoProfesor = (search = '') => parametroAlumno(search) !== null;
/** Envuelve un almacen: lecturas normales, escrituras ignoradas (devuelve cuantas se intentaron en .bloqueadas). */
export function soloLectura(almacen) {
  const w = { bloqueadas: 0, getItem: (k) => almacen.getItem(k), key: (i) => almacen.key?.(i), get length() { return almacen.length; },
    setItem() { w.bloqueadas++; }, removeItem() { w.bloqueadas++; }, clear() { w.bloqueadas++; } };
  return w;
}
const lista = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
/** Resumen de un alumno a partir de las listas guardadas (formas tolerantes: usuario|id|nombre, puntaje|puntos). */
export function resumenAlumno({ usuarios = [], partidas = [], avance = null, alumno }) {
  const idDe = (u) => String(u.usuario ?? u.id ?? u.nombre ?? '');
  const u = lista(usuarios).find((x) => idDe(x) === alumno);
  if (!u) return { encontrado: false, alumno };
  const mias = lista(partidas).filter((p) => String(p.usuario ?? p.alumno ?? p.id_usuario ?? '') === alumno);
  const pts = (p) => Number(p.puntaje ?? p.puntos ?? 0);
  return { encontrado: true, alumno, soloLectura: true, partidas: mias.length, mejorPuntaje: mias.reduce((m, p) => Math.max(m, pts(p)), 0),
    ultimoPuntaje: mias.length ? pts(mias[mias.length - 1]) : 0, fases: avance?.fases ?? null, // NUNCA se expone el hash ni la sal de la contraseña
    avanceFases: avance ? Object.values(avance.fases || {}).filter((f) => f.completada).length : 0 };
}
