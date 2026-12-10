/**
 * telemetria_std.mjs — Telemetria ESTANDAR para la plataforma (contrato/telemetry.schema.json).
 * Eventos: matematicas_intento, ciencia_intento, objeto_colocado, programa_ejecutado. Todos llevan proyecto_id.
 * Es ADICIONAL: la telemetria de fisica (camaro_db.mjs) sigue igual. No toca la fisica ni el aspecto del auto.
 */
export const PROYECTO_ID = 'carro-desde-cero';
export const EVENTOS = ['matematicas_intento', 'ciencia_intento', 'objeto_colocado', 'programa_ejecutado'];
const REQUERIDOS = {
  matematicas_intento: ['pregunta_id', 'correcta'], ciencia_intento: ['pregunta_id', 'correcta'],
  objeto_colocado: ['paso_id', 'modo'], programa_ejecutado: ['programa'],
};
const MODOS = ['solo', 'con_ayuda'];

/** Construye un evento valido; lanza Error si falta algo (asi nunca se emite basura). */
export function crearEvento(evento, datos = {}, ctx = {}) {
  if (!EVENTOS.includes(evento)) throw new Error('evento desconocido: ' + evento);
  const e = { evento, proyecto_id: PROYECTO_ID, alumno_id: String(ctx.alumno_id ?? datos.alumno_id ?? 'anonimo'),
    t: Number.isFinite(ctx.t) ? ctx.t : Date.now(), sesion_id: String(ctx.sesion_id ?? datos.sesion_id ?? 'sin-sesion'), ...datos };
  e.proyecto_id = PROYECTO_ID;                                    // nunca se puede sobrescribir
  for (const k of REQUERIDOS[evento]) if (e[k] === undefined || e[k] === null) throw new Error(evento + ': falta ' + k);
  if (evento === 'objeto_colocado' && !MODOS.includes(e.modo)) throw new Error('objeto_colocado: modo invalido');
  if ((evento === 'matematicas_intento' || evento === 'ciencia_intento') && typeof e.correcta !== 'boolean') throw new Error(evento + ': correcta debe ser booleano');
  return e;
}

/** Valida contra los campos del esquema (sin librerias): devuelve lista de errores ([] = valido). */
export function validar(e) {
  const err = [];
  if (!e || typeof e !== 'object') return ['no es un objeto'];
  if (!EVENTOS.includes(e.evento)) err.push('evento invalido');
  if (e.proyecto_id !== PROYECTO_ID) err.push('proyecto_id debe ser ' + PROYECTO_ID);
  if (typeof e.alumno_id !== 'string' || !e.alumno_id) err.push('alumno_id');
  if (!Number.isInteger(e.t)) err.push('t entero (ms)');
  for (const k of REQUERIDOS[e.evento] || []) if (e[k] === undefined) err.push('falta ' + k);
  return err;
}

/** Decide si una pregunta del juego cuenta como intento de matematicas o de ciencia: es de matematicas si el texto o las
 *  opciones traen cifras o piden calcular/comparar cantidades; si no, es de ciencia. */
export function clasificarPregunta(q = {}) {
  const txt = [q.texto || q.text || '', ...(q.opciones || q.options || [])].join(' ').toLowerCase();
  return /\d|cu[aá]nt|calcul|doble|mitad|porcentaje|relaci[oó]n|suma|divid|multiplic/.test(txt) ? 'matematicas_intento' : 'ciencia_intento';
}

/** Emisor: guarda en una bandeja (outbox, max 500) y avisa a quien escuche; la plataforma central la recoge. */
export class Telemetria {
  constructor({ almacen = null, clave = 'cdc_telemetria_std_v1', ctx = {}, alEmitir = null, maximo = 500 } = {}) {
    Object.assign(this, { almacen, clave, ctx, alEmitir, maximo }); this.bandeja = this._leer();
  }
  _leer() { try { return JSON.parse(this.almacen?.getItem(this.clave) || '[]'); } catch (e) { return []; } }
  _guardar() { try { this.almacen?.setItem(this.clave, JSON.stringify(this.bandeja)); } catch (e) { /* sin almacenamiento */ } }
  emitir(evento, datos = {}) {
    const e = crearEvento(evento, datos, { ...this.ctx, t: Date.now() });
    this.bandeja.push(e); if (this.bandeja.length > this.maximo) this.bandeja.splice(0, this.bandeja.length - this.maximo);
    this._guardar(); if (this.alEmitir) { try { this.alEmitir(e); } catch (err) { /* un escucha roto no debe romper el juego */ } }
    return e;
  }
  vaciar() { const b = this.bandeja; this.bandeja = []; this._guardar(); return b; }
  /** v7.8.2: cambia a la bandeja de otro alumno (cada alumno tiene la suya). */
  cambiarClave(clave, ctx = {}) { if (clave) { this.clave = clave; this.bandeja = this._leer(); } Object.assign(this.ctx, ctx); return this; }
  /** v7.8.2: solo los eventos de ese alumno (una bandeja compartida de versiones anteriores puede traer los de otros). */
  delAlumno(alumno) { return this.bandeja.filter((e) => e && e.alumno_id === String(alumno)); }
}
/** v7.8.2: reparte la bandeja GENERAL de versiones anteriores (eventos de varias cuentas mezclados) en una bandeja por alumno. */
export function repartirBandejaGeneral(almacen, general, claveDe) {
  let b = null; try { b = JSON.parse(almacen.getItem(general) || 'null'); } catch (e) { return 0; }
  if (!Array.isArray(b)) return 0; const grupos = new Map();
  for (const e of b) { if (!e || !e.alumno_id) continue; const k = claveDe(e.alumno_id); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(e); }
  for (const [k, lista] of grupos) { let prev = []; try { prev = JSON.parse(almacen.getItem(k) || '[]'); } catch (e) { prev = []; } almacen.setItem(k, JSON.stringify([...prev, ...lista].slice(-500))); }
  almacen.removeItem(general); return b.length;
}
