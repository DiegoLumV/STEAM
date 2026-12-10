/**
 * conocimiento.mjs — v7.8.2: CUADERNO DE INGENIERÍA del alumno (gestión del conocimiento).
 *
 * Amplía la bitácora automática (logbook.js, que anota lo que pasó) con lo que el alumno PIENSA y DECIDE:
 *   hipotesis    «creo que si subo el octanaje el auto acelera más, porque…»
 *   decision     elección entre opciones de un reto, defendida con argumentos (retos de RETOS)
 *   explicacion  por qué pasó lo que pasó en una prueba
 *   leccion      conclusión «lección aprendida»
 * Cada entrada se liga a la CONFIGURACIÓN del carro (estado_carro.vehiculo) y al RESULTADO de una prueba, guarda versión,
 * autor, proyecto e intento, y puede recibir la REVISIÓN del docente. Las entradas se pueden comparar (qué cambió entre dos
 * configuraciones y qué efecto tuvo), buscar y exportar/importar para reutilizarlas en otros proyectos sin perder la autoría.
 */
import { PROYECTO_ID } from './identidad.mjs';
import { comparar as compararEstados } from './estado_carro.mjs';

export const TIPOS = { hipotesis: 'Hipótesis', decision: 'Decisión', explicacion: 'Explicación', leccion: 'Lección aprendida' };
export const FORMATO_LECCIONES = 'cdc-lecciones';
/** Retos donde el alumno ELIGE una solución y la DEFIENDE (no solo sigue instrucciones). Las opciones son válidas: se evalúa el argumento. */
export const RETOS = [
  { id: 'reto-octanaje', area: 'S', objetivo: 'OBJ-A2', pregunta: '¿Qué gasolina le pondrías al Camaro para un viaje largo por carretera?',
    opciones: ['87 octanos (más barata)', '91 octanos (la que recomienda el manual)', '93 octanos (la más cara)'],
    pista: 'Prueba en Manejar con cada octanaje y compara aceleración y consumo. El turbo y la compresión 9.5 importan.' },
  { id: 'reto-color', area: 'A', objetivo: 'OBJ-A2', pregunta: '¿Qué color de carrocería conviene para una ciudad muy calurosa?',
    opciones: ['Blanco o plata', 'Rojo', 'Negro'], pista: 'Piensa en cuánta luz refleja cada color y en la temperatura dentro del auto.' },
  { id: 'reto-frenado', area: 'M', objetivo: 'OBJ-A2', pregunta: 'Vas a 100 km/h y empieza a llover. ¿Qué distancia de seguimiento dejas con el auto de enfrente?',
    opciones: ['20 m', '40 m', '80 m o más'], pista: 'Usa d = v²/(2μg) con μ = 1.0 en seco y μ ≈ 0.5 en mojado.' },
];

const uid = () => { try { if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* */ } return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); };
const texto = (s, n = 4000) => String(s == null ? '' : s).trim().slice(0, n);
const sinAcentos = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export class Cuaderno {
  /** o: { store, clave, autor, intento, appVersion, ahora } */
  constructor(o = {}) {
    this.store = o.store || null; this.clave = o.clave || 'cdc_conocimiento_v1'; this.autor = o.autor || 'invitado'; this.intento = String(o.intento || '1');
    this.appVersion = o.appVersion || ''; this.ahora = o.ahora || (() => Date.now()); this.entradas = this._leer();
  }
  _leer() { try { const a = JSON.parse((this.store && this.store.getItem(this.clave)) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  _guardar() { try { this.store && this.store.setItem(this.clave, JSON.stringify(this.entradas)); return true; } catch (e) { return false; } }
  cambiarClave(clave, autor, intento = '1') { this.clave = clave; this.autor = autor || this.autor; this.intento = String(intento); this.entradas = this._leer(); return this; }

  /** e: { tipo, titulo, texto, reto?, opcion?, configuracion?, prueba?: { nombre, resultado, unidad }, etiquetas?: [] } */
  agregar(e = {}) {
    if (!TIPOS[e.tipo]) return { ok: false, error: 'tipo desconocido: ' + e.tipo };
    const t = texto(e.texto); if (t.length < 10) return { ok: false, error: 'Escribe al menos una oración (10 caracteres) con tu idea.' };
    if (e.tipo === 'decision' && (e.opcion === undefined || e.opcion === null)) return { ok: false, error: 'Elige una opción del reto antes de defenderla.' };
    const x = { id: uid(), tipo: e.tipo, titulo: texto(e.titulo, 140) || TIPOS[e.tipo], texto: t, reto: e.reto || null, opcion: e.opcion ?? null,
      configuracion: e.configuracion || null, prueba: e.prueba ? { nombre: texto(e.prueba.nombre, 120), resultado: e.prueba.resultado ?? null, unidad: texto(e.prueba.unidad, 20) } : null,
      etiquetas: (e.etiquetas || []).map((s) => texto(s, 30)).filter(Boolean).slice(0, 10),
      autor: this.autor, proyecto_id: PROYECTO_ID, intento: this.intento, app_version: this.appVersion, creado: new Date(this.ahora()).toISOString(),
      revision: null, leccion: null, origen: null };
    this.entradas.push(x); this._guardar(); return { ok: true, entrada: x };
  }
  /** Revisión del docente (solo la puede hacer quien tiene rol de docente o administrador; la UI lo comprueba con identidad). */
  revisar(id, { docente, comentario, valida = null } = {}) {
    const x = this.entradas.find((e) => e.id === id); if (!x) return { ok: false, error: 'no existe' };
    x.revision = { docente: texto(docente, 60) || 'docente', comentario: texto(comentario, 2000), valida, fecha: new Date(this.ahora()).toISOString() }; this._guardar(); return { ok: true, entrada: x };
  }
  /** Conclusión «lección aprendida» ligada a una entrada (normalmente después de la revisión). */
  concluir(id, leccion) {
    const x = this.entradas.find((e) => e.id === id); if (!x) return { ok: false, error: 'no existe' };
    const t = texto(leccion, 2000); if (t.length < 10) return { ok: false, error: 'La lección debe tener al menos 10 caracteres.' };
    x.leccion = { texto: t, fecha: new Date(this.ahora()).toISOString() }; this._guardar(); return { ok: true, entrada: x };
  }
  /** Qué cambió entre las configuraciones de dos entradas y qué efecto tuvo en sus pruebas. */
  comparar(idA, idB) {
    const a = this.entradas.find((e) => e.id === idA), b = this.entradas.find((e) => e.id === idB); if (!a || !b) return null;
    const cambios = compararEstados({ vehiculo: a.configuracion }, { vehiculo: b.configuracion });
    const ra = a.prueba && Number(a.prueba.resultado), rb = b.prueba && Number(b.prueba.resultado);
    const efecto = Number.isFinite(ra) && Number.isFinite(rb) ? { antes: ra, despues: rb, diferencia: rb - ra, unidad: (b.prueba && b.prueba.unidad) || (a.prueba && a.prueba.unidad) || '' } : null;
    return { de: a.id, a: b.id, cambios, efecto, por_que: b.texto };
  }
  buscar(q = '', { tipo = null, etiqueta = null } = {}) {
    const s = sinAcentos(q);
    return this.entradas.filter((e) => (!tipo || e.tipo === tipo) && (!etiqueta || e.etiquetas.includes(etiqueta)) &&
      (!s || sinAcentos([e.titulo, e.texto, e.leccion && e.leccion.texto, e.etiquetas.join(' '), e.autor].join(' ')).includes(s)));
  }
  /** Exporta lecciones para reutilizar en otros proyectos, conservando autor, proyecto, versión y contexto. */
  exportar(soloLecciones = true) {
    const lista = this.entradas.filter((e) => !soloLecciones || e.leccion || e.tipo === 'leccion');
    return { formato: FORMATO_LECCIONES, version: 1, exportado: new Date(this.ahora()).toISOString(), proyecto_id: PROYECTO_ID, entradas: lista };
  }
  /** Importa lecciones de otro proyecto o alumno: se guardan como reutilizadas, con su autoría y contexto originales. */
  importar(paquete) {
    if (!paquete || paquete.formato !== FORMATO_LECCIONES || !Array.isArray(paquete.entradas)) return { ok: false, error: 'no es un paquete de lecciones' };
    let n = 0; const ya = new Set(this.entradas.map((e) => (e.origen && e.origen.id) || e.id));
    for (const e of paquete.entradas) {
      if (!e || !e.id || ya.has(e.id) || !TIPOS[e.tipo]) continue;
      this.entradas.push({ ...e, id: uid(), origen: { id: e.id, autor: e.autor, proyecto_id: e.proyecto_id, intento: e.intento, app_version: e.app_version, creado: e.creado }, reutilizada_por: this.autor }); n++;
    }
    this._guardar(); return { ok: true, importadas: n };
  }
}
