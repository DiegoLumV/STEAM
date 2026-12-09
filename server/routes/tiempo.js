// server/routes/tiempo.js
//
// Tiempo que cada alumno pasa en la TEORÍA (learn.html) y en el SIMULADOR (sandbox.html), por separado.
//
//   POST /api/tiempo/inicio       el alumno abre learn.html: crea la sesión (sesiones_teoria) y devuelve { sesion_id }
//   POST /api/tiempo/heartbeat    cada 30 s CON LA PESTAÑA VISIBLE: suma 30 s a duracion_segundos
//   POST /api/tiempo/fin          el alumno cierra la página: fecha_fin = NOW() (llega con sendBeacon, ver abajo)
//   GET  /api/tiempo/alumno/:id   solo el MAESTRO de ese alumno o un ADMIN. El alumno NO puede ver su propio tiempo (403).
//   POST /api/sesion/cierre       (cierreSesionRouter, montado aparte en index.js) cierra la última sesión abierta del simulador del usuario
//                                 sin necesitar sesion_id: la sesión nunca se cerraba si el navegador cancelaba el aviso de cierre.
//
// Teoría    = SUM(sesiones_teoria.duracion_segundos): solo cuenta el tiempo con la pestaña visible.
// Simulador = por sesión de sesiones_simulacion: fecha_fin - fecha_inicio. Si la sesión nunca se cerró (fecha_fin NULL: el
//             navegador cancela el aviso de cierre de telemetria.js) se usa el último evento menos el primero de
//             telemetria_3d. Nunca se usa NOW(): una sesión abandonada hace semanas inflaría el total sin límite.
// No crea más estructuras que sesiones_teoria (migración 016_sesiones_teoria).
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';
import { verifyToken, requireRole } from '../middleware/auth.js';

const router = Router();

/** Cada heartbeat equivale a este tiempo visible (el cliente avisa cada 30 s). El servidor no se fía del número que mande el cliente. */
export const SEGUNDOS_POR_LATIDO = 30;

/** 8100 → "2h 15min"; 3600 → "1h 0min"; 0 → "0h 0min". Minutos redondeados al más cercano. */
export function formatearTiempo(segundos) {
  const s = Number(segundos);
  const min = Math.round((Number.isFinite(s) && s > 0 ? s : 0) / 60);
  return `${Math.floor(min / 60)}h ${min % 60}min`;
}

const esIdValido = (x) => Number.isInteger(x) && x > 0 && x <= 2147483647;
const idDeParametro = (p) => (/^[1-9]\d{0,9}$/.test(String(p)) ? Number(p) : NaN);

/* POST /api/tiempo/fin  { sesion_id [, token] }
   Va ANTES de verifyToken: navigator.sendBeacon no puede mandar la cabecera Authorization, así que el token también se acepta
   en el cuerpo (mismo patrón que /api/guardado/beacon). Siempre responde 204: al cerrar la pestaña nadie lee la respuesta. */
router.post('/fin', async (req, res) => {
  try {
    const cabecera = req.headers.authorization;
    const token = cabecera?.startsWith('Bearer ') ? cabecera.split(' ')[1] : req.body?.token;
    if (typeof token !== 'string' || !token) return res.sendStatus(401);
    let usuario;
    try { usuario = jwt.verify(token, process.env.JWT_SECRET); } catch { return res.sendStatus(401); }

    const sesionId = Number(req.body?.sesion_id);
    if (!esIdValido(sesionId)) return res.sendStatus(400);
    await query(
      `UPDATE sesiones_teoria SET fecha_fin = NOW()
        WHERE id = $1 AND usuario_id = $2 AND fecha_fin IS NULL`,
      [sesionId, usuario.id]
    );
    res.sendStatus(204);
  } catch (err) {
    console.error('Error cerrando sesión de teoría:', err);
    res.sendStatus(500);
  }
});

router.use(verifyToken);

/* POST /api/tiempo/inicio  { proyecto_id? } */
router.post('/inicio', async (req, res) => {
  try {
    const bruto = req.body?.proyecto_id;
    const proyectoId = esIdValido(Number(bruto)) ? Number(bruto) : null;
    const { rows } = await query(
      `INSERT INTO sesiones_teoria (usuario_id, proyecto_id) VALUES ($1, $2) RETURNING id`,
      [req.user.id, proyectoId]
    );
    res.status(201).json({ sesion_id: rows[0].id });
  } catch (err) {
    console.error('Error iniciando sesión de teoría:', err);
    res.status(500).json({ error: 'No se pudo registrar la sesión' });
  }
});

/* POST /api/tiempo/heartbeat  { sesion_id, segundos? }  → suma SEGUNDOS_POR_LATIDO (el "segundos" del cuerpo se ignora) */
router.post('/heartbeat', async (req, res) => {
  try {
    const sesionId = Number(req.body?.sesion_id);
    if (!esIdValido(sesionId)) return res.status(400).json({ error: 'Sesión inválida' });
    const { rows } = await query(
      `UPDATE sesiones_teoria SET duracion_segundos = COALESCE(duracion_segundos, 0) + $3
        WHERE id = $1 AND usuario_id = $2 AND fecha_fin IS NULL
        RETURNING duracion_segundos`,
      [sesionId, req.user.id, SEGUNDOS_POR_LATIDO]
    );
    // Sesión ajena, inexistente o ya cerrada: 404 (el cliente abre una nueva)
    if (!rows.length) return res.status(404).json({ error: 'Sesión no encontrada o ya cerrada' });
    res.json({ duracion_segundos: rows[0].duracion_segundos });
  } catch (err) {
    console.error('Error en heartbeat de teoría:', err);
    res.status(500).json({ error: 'No se pudo registrar el tiempo' });
  }
});

/* GET /api/tiempo/alumno/:id — solo maestro del alumno o admin (requireRole responde 403 al alumno, también con su propio id) */
router.get('/alumno/:id', requireRole('maestro', 'admin'), async (req, res) => {
  const alumnoId = idDeParametro(req.params.id);
  if (!esIdValido(alumnoId)) return res.status(400).json({ error: 'Alumno inválido' });
  try {
    if (req.rolActual === 'maestro') {
      // Misma regla que GET /api/maestro/alumnos: el alumno debe estar inscrito en un curso de ESTE maestro
      const propio = await query(
        `SELECT 1 FROM avance_rutas av
           JOIN rutas_aprendizaje ra ON ra.id = av.ruta_id
          WHERE av.alumno_id = $1 AND ra.profesor_id = $2
          LIMIT 1`,
        [alumnoId, req.user.id]
      );
      if (!propio.rows.length) return res.status(403).json({ error: 'Este alumno no está en tus cursos' });
    } else {
      const existe = await query('SELECT 1 FROM usuarios WHERE id = $1', [alumnoId]);
      if (!existe.rows.length) return res.status(404).json({ error: 'Alumno no encontrado' });
    }

    const [teoria, simulador] = await Promise.all([
      query(`SELECT COALESCE(SUM(duracion_segundos), 0)::int AS segundos FROM sesiones_teoria WHERE usuario_id = $1`, [alumnoId]),
      query(
        `SELECT COALESCE(SUM(GREATEST(0, CASE
                  WHEN s.fecha_fin IS NOT NULL THEN EXTRACT(EPOCH FROM (s.fecha_fin - s.fecha_inicio))
                  ELSE COALESCE(EXTRACT(EPOCH FROM (t.ultimo - t.primero)), 0)
                END)), 0)::int AS segundos
           FROM sesiones_simulacion s
           LEFT JOIN LATERAL (
             SELECT MIN(marca_tiempo) AS primero, MAX(marca_tiempo) AS ultimo
               FROM telemetria_3d WHERE sesion_id = s.id
           ) t ON true
          WHERE s.usuario_id = $1`,
        [alumnoId]
      ),
    ]);

    const teoriaSeg = teoria.rows[0].segundos;
    const simuladorSeg = simulador.rows[0].segundos;
    const total = teoriaSeg + simuladorSeg;
    res.json({
      teoria_segundos: teoriaSeg,
      simulador_segundos: simuladorSeg,
      teoria_formato: formatearTiempo(teoriaSeg),
      simulador_formato: formatearTiempo(simuladorSeg),
      total_segundos: total,
      total_formato: formatearTiempo(total),
    });
  } catch (err) {
    console.error('Error calculando el tiempo del alumno:', err);
    res.status(500).json({ error: 'No se pudo calcular el tiempo' });
  }
});

/* POST /api/sesion/cierre  [{ token }]   (Decisión 1, opción b: sin sesion_id)
   Cierra la ÚLTIMA sesión de sesiones_simulacion del usuario que siga abierta (fecha_fin IS NULL) con fecha_fin = NOW(). Si no hay
   ninguna abierta responde 200 sin cambiar nada: es seguro llamarlo siempre que se cierre la página del simulador.
   Requiere token: cabecera Authorization o, para navigator.sendBeacon (no puede mandar cabeceras), "token" en el cuerpo, igual que /fin.
   Solo toca sesiones del propio usuario (el id sale del token). Tiempo resultante: fecha_fin - fecha_inicio (ver GET /alumno/:id).
   Vive aquí, y no en routes/telemetria.js, para no tocar las rutas del simulador. */
export const cierreSesionRouter = Router();
cierreSesionRouter.post('/', async (req, res) => {
  try {
    const cabecera = req.headers.authorization;
    const token = cabecera?.startsWith('Bearer ') ? cabecera.split(' ')[1] : req.body?.token;
    if (typeof token !== 'string' || !token) return res.status(401).json({ error: 'Token requerido' });
    let usuario;
    try { usuario = jwt.verify(token, process.env.JWT_SECRET); } catch { return res.status(401).json({ error: 'Token inválido o expirado' }); }
    if (!esIdValido(usuario?.id)) return res.status(401).json({ error: 'Token inválido o expirado' });

    const { rows } = await query(
      `UPDATE sesiones_simulacion
          SET fecha_fin = NOW()
        WHERE id = (SELECT id FROM sesiones_simulacion
                     WHERE usuario_id = $1 AND fecha_fin IS NULL
                     ORDER BY fecha_inicio DESC, id DESC
                     LIMIT 1)
          AND fecha_fin IS NULL
      RETURNING id, EXTRACT(EPOCH FROM (fecha_fin - fecha_inicio)) AS segundos`,
      [usuario.id]
    );
    if (!rows.length) return res.json({ message: 'No había ninguna sesión abierta', sesion_id: null });
    res.json({ message: 'Sesión cerrada', sesion_id: rows[0].id, duracion_segundos: Math.round(Number(rows[0].segundos)) });
  } catch (err) {
    console.error('Error cerrando la sesión del simulador:', err);
    res.status(500).json({ error: 'No se pudo cerrar la sesión' });
  }
});

export default router;
