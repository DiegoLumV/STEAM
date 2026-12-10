/**
 * guardado_core.mjs — Adaptador entre el autoguardado del simulador y el guardado de la plataforma central (Core).
 *
 * El simulador NO trae el código del Core. Este adaptador es el punto único de conexión:
 *   - Si la página tiene un objeto del Core con `guardar(clave, datos)` y `cargar(clave)` (se busca en
 *     globalThis.STEAM.guardado, globalThis.CoreGuardado, globalThis.Guardado o globalThis.guardado), se usa ese y además
 *     se deja copia local. Las dos funciones pueden ser síncronas o devolver una promesa.
 *   - Si no existe (el simulador abierto por separado), todo se guarda en localStorage con el prefijo cdc_core_.
 *
 * v7.8.2:
 *   - cargarAsync() ESPERA la promesa del Core (antes se descartaba el resultado y se usaba la copia local).
 *   - guardarAsync() devuelve { local, remoto, error }: un rechazo del Core ya no se informa como éxito.
 *   - `estado` dice siempre dónde está el trabajo: 'solo-local' | 'pendiente' | 'sincronizado' | 'error'
 *     y se avisa con el evento «cdc:sync» para que la interfaz lo muestre.
 */
const PREFIJO = 'cdc_core_';
export const EVENTO_SYNC = 'cdc:sync';

export function buscarCore(g = globalThis) {
  const cands = [g && g.STEAM && g.STEAM.guardado, g && g.CoreGuardado, g && g.Guardado, g && g.guardado];
  for (const c of cands) if (c && typeof c.guardar === 'function' && typeof c.cargar === 'function') return c;
  return null;
}
const esPromesa = (r) => !!r && typeof r.then === 'function';
const conLimite = (p, ms) => (ms > 0 && typeof setTimeout !== 'undefined' ? Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('el Core no respondió en ' + ms + ' ms')), ms))]) : p);

export function conectarCore(core = buscarCore(), almacen = (typeof localStorage !== 'undefined' ? localStorage : null), o = {}) {
  const limite = o.limiteMs ?? 8000;
  const estado = { modo: core ? 'core' : 'local', ultimo: core ? 'pendiente' : 'solo-local', error: null, t: 0, pendientes: 0 };
  const avisar = () => { try { if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') globalThis.dispatchEvent(new CustomEvent(EVENTO_SYNC, { detail: { ...estado } })); } catch (e) { /* sin DOM */ } };
  const local = {
    guardar(k, v) { try { if (!almacen) return false; almacen.setItem(PREFIJO + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    cargar(k) { try { const v = almacen && almacen.getItem(PREFIJO + k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
  };
  if (!core) {
    return { modo: 'local', estado,
      guardar: (k, v) => local.guardar(k, v),
      guardarAsync: async (k, v) => ({ local: local.guardar(k, v), remoto: false, error: null }),
      cargar: (k) => local.cargar(k),
      cargarAsync: async (k) => local.cargar(k) };
  }
  async function guardarAsync(k, v) {
    const okLocal = local.guardar(k, v); estado.local = okLocal; estado.pendientes++; estado.ultimo = 'pendiente'; avisar();
    try {
      const r = core.guardar(k, v); const res = esPromesa(r) ? await conLimite(r, limite) : r;
      if (res === false) throw new Error('el Core rechazó el guardado');
      estado.pendientes = Math.max(0, estado.pendientes - 1); estado.ultimo = estado.pendientes ? 'pendiente' : 'sincronizado'; estado.error = null; estado.t = Date.now(); avisar();
      return { local: okLocal, remoto: true, error: null };
    } catch (e) {
      estado.pendientes = Math.max(0, estado.pendientes - 1); estado.ultimo = 'error'; estado.error = String((e && e.message) || e); estado.t = Date.now(); avisar();
      return { local: okLocal, remoto: false, error: estado.error };
    }
  }
  async function cargarAsync(k) {
    try { const r = core.cargar(k); const v = esPromesa(r) ? await conLimite(r, limite) : r; if (v !== undefined && v !== null) { local.guardar(k, v); return v; } }
    catch (e) { estado.ultimo = 'error'; estado.error = String((e && e.message) || e); avisar(); }
    return local.cargar(k);
  }
  return { modo: 'core', estado,
    /** Síncrono para el autoguardado: devuelve si quedó la copia LOCAL; el resultado remoto va a `estado` (nunca se finge). */
    guardar(k, v) { const p = guardarAsync(k, v); p.catch(() => {}); return estado.local; },   // la copia local se escribe antes del primer await
    guardarAsync,
    /** Síncrono: solo sirve si el Core responde en el momento; si devuelve una promesa usa la copia local (usa cargarAsync). */
    cargar(k) { try { const r = core.cargar(k); if (r !== undefined && r !== null && !esPromesa(r)) return r; } catch (e) { /* copia local */ } return local.cargar(k); },
    cargarAsync };
}
