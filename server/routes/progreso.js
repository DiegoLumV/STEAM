// server/routes/progreso.js
//
// Guardado del progreso de los MÓDULOS DE APRENDIZAJE (learn.html) — no
// confundir con proyecto_guardados, que es el guardado de la CASA dentro
// del simulador y no se toca aquí.
//
// Reutiliza avance_rutas (alumno_id, ruta_id, detalle_avance JSONB), que
// ya existía en el esquema y nunca se estaba usando. No se crea tabla
// nueva. El filtro por req.user.id hace imposible que un alumno recupere
// el progreso de otro.
import { Router } from 'express';
import pool, { query } from '../db.js';
import { verifyToken } from '../middleware/auth.js';

const router = Router();
router.use(verifyToken);

const RUTA_TITULO = 'Constructor de Casa'; // misma ruta que ya usa /api/entrega

// Catálogo de los módulos de learn.html: 6 módulos × 6 lecciones. El orden dentro de un módulo es obligatorio.
export const MODULOS = ['intro', 'math', 'science', 'engineering', 'tech', 'arts'];
export const LECCIONES_POR_MODULO = 6;

const esObjetoPlano = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const ordenar = a => [...a].sort((x, y) => x - y);

/* Forma del cuerpo: { modulo: [lecciones enteras 1..6] } solo con módulos conocidos. Devuelve { sets } o { error }. */
export function leerCompleted(completed) {
  if (!esObjetoPlano(completed)) return { error: 'Progreso inválido' };
  const sets = {};
  for (const [mod, lista] of Object.entries(completed)) {
    if (!MODULOS.includes(mod)) return { error: `Módulo desconocido: ${mod.slice(0, 20)}` };
    if (!Array.isArray(lista) || lista.length > LECCIONES_POR_MODULO) return { error: `Lecciones inválidas en ${mod}` };
    for (const n of lista) {
      if (!Number.isInteger(n) || n < 1 || n > LECCIONES_POR_MODULO) return { error: `Lección inválida en ${mod}` };
    }
    sets[mod] = new Set(lista);
  }
  return { sets };
}

/* Fusiona lo enviado con lo YA guardado en el servidor. Reglas (por módulo):
     · nunca se quita nada (una petición vieja o vacía no borra el avance);
     · como mucho UNA lección nueva por petición;
     · la lección nueva debe ser la 1.ª o tener la anterior ya registrada en el servidor (sin saltos).
   Devuelve { completed } (resultado a guardar) o { error }. Función pura. */
export function fusionarProgreso(guardado, enviado) {
  const resultado = {};
  for (const mod of MODULOS) {
    const previo = new Set(Array.isArray(guardado?.[mod]) ? guardado[mod].filter(n => Number.isInteger(n)) : []);
    const nuevas = enviado[mod] ? [...enviado[mod]].filter(n => !previo.has(n)) : [];
    if (nuevas.length > 1) return { error: `No se puede avanzar más de una lección a la vez en ${mod}` };
    if (nuevas.length === 1) {
      const n = nuevas[0];
      if (n !== 1 && !previo.has(n - 1)) return { error: `La lección ${n} de ${mod} requiere haber completado la ${n - 1}` };
      previo.add(n);
    }
    resultado[mod] = ordenar(previo);
  }
  return { completed: resultado };
}

async function resolverRutaId() {
  const r = await query(`SELECT id FROM rutas_aprendizaje WHERE titulo = $1 LIMIT 1`, [RUTA_TITULO]);
  return r.rows[0]?.id || null;
}

/* ── GET /api/progreso-modulos  · recuperar progreso guardado ── */
router.get('/progreso-modulos', async (req, res) => {
  try {
    const rutaId = await resolverRutaId();
    if (!rutaId) return res.json({ completed: null }); // BD sin migrar aún: no romper learn.html

    const { rows } = await query(
      `SELECT detalle_avance, actualizado_en FROM avance_rutas WHERE alumno_id = $1 AND ruta_id = $2`,
      [req.user.id, rutaId]
    );
    if (!rows.length) return res.json({ completed: null });

    res.json({
      completed: rows[0].detalle_avance?.completed || null,
      actualizado_en: rows[0].actualizado_en,
    });
  } catch (err) {
    console.error('Error obteniendo progreso de módulos:', err);
    res.status(500).json({ error: 'No se pudo cargar tu progreso' });
  }
});

/* ── PUT /api/progreso-modulos  · guardar progreso ──
   Body: { completed: { intro:[1,2], math:[1], ... } }
   El servidor NO acepta el cuerpo como verdad: lo fusiona con el avance ya registrado (ver fusionarProgreso).
   Si la petición salta lecciones o avanza de más → 400 con { completed: <avance real> } para que el cliente se resincronice. */
router.put('/progreso-modulos', async (req, res) => {
  const leido = leerCompleted(req.body?.completed);
  if (leido.error) return res.status(400).json({ error: leido.error });

  let client;
  try {
    const rutaId = await resolverRutaId();
    if (!rutaId) return res.status(400).json({ error: 'Falta correr las migraciones (ruta no encontrada)' });

    client = await pool.connect();
    await client.query('BEGIN');
    // Un solo guardado a la vez por alumno: lectura → validación → escritura sin carreras
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1), $2)', ['progreso_modulos', req.user.id]);
    const { rows } = await client.query(
      `SELECT detalle_avance FROM avance_rutas WHERE alumno_id = $1 AND ruta_id = $2`, [req.user.id, rutaId]);
    const guardado = rows[0]?.detalle_avance?.completed || null;

    const fusion = fusionarProgreso(guardado, leido.sets);
    if (fusion.error) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: fusion.error, completed: guardado });
    }

    await client.query(
      `INSERT INTO avance_rutas (alumno_id, ruta_id, estado_general, detalle_avance, actualizado_en)
       VALUES ($1, $2, 'en_progreso', $3, NOW())
       ON CONFLICT (alumno_id, ruta_id) DO UPDATE
         SET detalle_avance = EXCLUDED.detalle_avance,
             actualizado_en = NOW()`,
      [req.user.id, rutaId, { completed: fusion.completed }]
    );
    await client.query('COMMIT');
    res.json({ message: 'Progreso guardado', completed: fusion.completed });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Error guardando progreso de módulos:', err);
    res.status(500).json({ error: 'No se pudo guardar tu progreso' });
  } finally {
    if (client) client.release();
  }
});

export default router;
