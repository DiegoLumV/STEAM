// server/ajustesSistema.js
// Ajustes de la plataforma que el administrador cambia desde Configuración (tabla ajustes_sistema, migración 017).
// La tabla nace vacía: lo que no está guardado toma su valor POR DEFECTO de aquí (= cómo funcionaba antes).
// Se leen con caché de 5 s (cada petición no va a la BD) y la caché se renueva al guardar.
//   registro_abierto       false → nadie crea cuenta por su cuenta (correo o Google); el admin sí puede crear usuarios.
//   google_habilitado      false → no se entra ni se registra con Google; /api/config deja de enviar el Client ID.
//   mantenimiento          true  → solo los administradores pueden entrar y usar la API (los demás reciben 503).
//   mensaje_mantenimiento  texto que ven los demás mientras dura el mantenimiento.
//   aviso_general / aviso_tipo  franja con un aviso en los paneles de alumno, maestro y admin (info | aviso | urgente).
//   institucion            nombre de la escuela que se muestra en la portada y en los paneles.
import jwt from 'jsonwebtoken';
import { query } from './db.js';

export const AJUSTES_POR_DEFECTO = Object.freeze({
  registro_abierto: true,
  google_habilitado: true,
  mantenimiento: false,
  mensaje_mantenimiento: '',
  aviso_general: '',
  aviso_tipo: 'info',
  institucion: '',
});
const LIMITES = { mensaje_mantenimiento: 300, aviso_general: 300, institucion: 120 };
const TIPOS_AVISO = ['info', 'aviso', 'urgente'];
export const MENSAJE_MANTENIMIENTO = 'La plataforma está en mantenimiento. Vuelve a intentarlo más tarde.';

let cache = null;
let cacheHasta = 0;

/** Ajustes vigentes (por defecto + guardados). Si la BD falla, se usan los últimos conocidos o los de por defecto. */
export async function leerAjustes() {
  if (cache && Date.now() < cacheHasta) return cache;
  try {
    const r = await query('SELECT clave, valor FROM ajustes_sistema');
    const guardados = Object.fromEntries(r.rows.filter((f) => Object.hasOwn(AJUSTES_POR_DEFECTO, f.clave)).map((f) => [f.clave, f.valor]));
    cache = { ...AJUSTES_POR_DEFECTO, ...guardados };
    cacheHasta = Date.now() + 5000;
  } catch (e) {
    console.error('ajustes_sistema · no se pudieron leer:', e.message);
    if (!cache) return { ...AJUSTES_POR_DEFECTO };
  }
  return cache;
}

/** Valida los cambios que manda el admin. Devuelve { cambios } o { error }. Solo se aceptan claves conocidas. */
export function validarCambios(cuerpo) {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return { error: 'Datos inválidos' };
  const cambios = {};
  for (const [clave, valor] of Object.entries(cuerpo)) {
    if (!Object.hasOwn(AJUSTES_POR_DEFECTO, clave)) return { error: `Ajuste desconocido: ${clave}` };
    const tipo = typeof AJUSTES_POR_DEFECTO[clave];
    if (tipo === 'boolean') {
      if (typeof valor !== 'boolean') return { error: `«${clave}» debe ser verdadero o falso` };
      cambios[clave] = valor;
    } else if (clave === 'aviso_tipo') {
      if (!TIPOS_AVISO.includes(valor)) return { error: 'Tipo de aviso inválido' };
      cambios[clave] = valor;
    } else {
      if (typeof valor !== 'string') return { error: `«${clave}» debe ser texto` };
      const limpio = valor.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
      if (limpio.length > LIMITES[clave]) return { error: `«${clave}» admite como máximo ${LIMITES[clave]} caracteres` };
      cambios[clave] = limpio;
    }
  }
  if (!Object.keys(cambios).length) return { error: 'No hay cambios que guardar' };
  return { cambios };
}

/** Guarda los cambios ya validados (una fila por clave) y renueva la caché. */
export async function guardarAjustes(cambios, adminId) {
  for (const [clave, valor] of Object.entries(cambios)) {
    await query(
      `INSERT INTO ajustes_sistema (clave, valor, actualizado_en, actualizado_por) VALUES ($1, $2::jsonb, NOW(), $3)
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = NOW(), actualizado_por = EXCLUDED.actualizado_por`,
      [clave, JSON.stringify(valor), adminId || null]
    );
  }
  cache = null;
  return leerAjustes();
}

/** Lo que cualquiera puede ver (portada y paneles): sin secretos ni quién cambió qué. */
export async function ajustesPublicos() {
  const a = await leerAjustes();
  return {
    registroAbierto: a.registro_abierto,
    googleHabilitado: a.google_habilitado,
    mantenimiento: a.mantenimiento,
    mensajeMantenimiento: a.mantenimiento ? (a.mensaje_mantenimiento || MENSAJE_MANTENIMIENTO) : '',
    aviso: a.aviso_general ? { texto: a.aviso_general, tipo: a.aviso_tipo } : null,
    institucion: a.institucion,
  };
}

/* Modo mantenimiento para toda la API. Pasan siempre: salud, configuración pública y el inicio de sesión
   (que decide por rol: solo entra un admin). Con token de admin, todo pasa. Lo demás recibe 503. */
const LIBRES = [/^\/api\/health$/, /^\/api\/config$/, /^\/api\/auth\/login$/, /^\/api\/auth\/google$/];
export function middlewareMantenimiento(secreto) {
  return async (req, res, next) => {
    if (!req.path.startsWith('/api/') || LIBRES.some((re) => re.test(req.path))) return next();
    const a = await leerAjustes();
    if (!a.mantenimiento) return next();
    const cabecera = req.headers.authorization || '';
    if (cabecera.startsWith('Bearer ')) {
      try {
        if (jwt.verify(cabecera.slice(7), secreto)?.rol_nombre === 'admin') return next();
      } catch { /* token inválido: se trata como cualquier otro */ }
    }
    res.status(503).json({ error: a.mensaje_mantenimiento || MENSAJE_MANTENIMIENTO, mantenimiento: true });
  };
}
