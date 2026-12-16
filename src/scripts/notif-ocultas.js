/* Borrar avisos de la campana (alumno.html y maestro.html).
 *
 * Solo se quitan de la campana de ESTE usuario en ESTE navegador (localStorage): el registro de actividad
 * (tabla registro_actividad, «Actividad del sistema» del administrador) no se toca. Mismo criterio que la
 * campana del administrador (administracion.js → pintarNotificaciones).
 * Se guardan las claves quitadas una a una y, con «Borrar todo», la fecha del aviso más reciente:
 * lo anterior a esa fecha ya no aparece y los avisos nuevos sí. */

const TOPE = 200;   // claves guardadas como máximo: no crece sin límite

/**
 * @param {string} nombre  clave de localStorage (incluye rol e id del usuario)
 * @param {(e: object) => string} claveDe  identifica un aviso (su id, o tipo + fecha si no trae id)
 */
export function crearAvisosOcultos(nombre, claveDe) {
  const leer = () => {
    try {
      const g = JSON.parse(localStorage.getItem(nombre)) || {};
      return { claves: Array.isArray(g.claves) ? g.claves.map(String) : [], hasta: g.hasta || null };
    } catch { return { claves: [], hasta: null }; }
  };
  const guardar = (o) => {
    try { localStorage.setItem(nombre, JSON.stringify({ claves: o.claves.slice(-TOPE), hasta: o.hasta })); } catch { /* sin almacenamiento: no se recuerda */ }
  };
  return {
    /** Los avisos que siguen visibles. */
    visibles(eventos) {
      const o = leer();
      const hasta = o.hasta ? new Date(o.hasta).getTime() : null;
      return eventos.filter(e => !o.claves.includes(String(claveDe(e))) && !(hasta && new Date(e.creado_en).getTime() <= hasta));
    },
    /** Quita un aviso por su clave. */
    ocultar(clave) {
      const o = leer();
      o.claves.push(String(clave));
      guardar(o);
    },
    /** Quita todos los avisos recibidos hasta ahora. */
    ocultarTodos(eventos) {
      if (!eventos.length) return;
      const masReciente = eventos.reduce((m, e) => (new Date(e.creado_en) > new Date(m) ? e.creado_en : m), eventos[0].creado_en);
      guardar({ claves: [], hasta: masReciente });
    },
  };
}
