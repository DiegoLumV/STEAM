// server/routes/cuestionario.js
import { Router } from 'express';
import { query } from '../db.js';
import { verifyToken } from '../middleware/auth.js';
import { registrarActividad } from '../actividad.js';
import { createHash } from 'node:crypto';

const router = Router();
router.use(verifyToken);

/* ── Foro de preguntas: límites y ayudas ── */
const TITULO_MAX = 200;                 // = VARCHAR(200) de casa_preguntas.titulo
const CUERPO_MAX = 2000;
const RESPUESTA_MAX = 1000;
const LISTA_MAX = 100;                  // la lista trae las 100 más recientes (y dice el total)
const VENTANA_DUPLICADO_MS = 10_000;    // mismo texto, mismo usuario, en menos de 10 s = doble envío
const ID_PG_MAX = 2147483647;

/** id de ruta (BIGINT): solo dígitos, sin ceros a la izquierda, sin desbordar. Cualquier otra cosa → 400, nunca un 500 de PostgreSQL. */
const idValido = valor => typeof valor === 'string' && /^[1-9]\d{0,14}$/.test(valor);
/** proyecto_id (INTEGER): entero positivo (número o texto de dígitos). `undefined` o vacío → 1, como antes. */
function leerProyecto(valor) {
  if (valor === undefined || valor === '') return 1;
  const n = typeof valor === 'number' ? valor : (typeof valor === 'string' && /^[1-9]\d{0,9}$/.test(valor) ? Number(valor) : NaN);
  return Number.isInteger(n) && n > 0 && n <= ID_PG_MAX ? n : null;
}
/** Texto recortado y validado: devuelve { texto } o { error }. `vacioOk` deja pasar la cadena vacía (el cuerpo de una pregunta es opcional). */
function leerTexto(valor, { nombre, max, vacioOk = false, msgVacio }) {
  if (valor === undefined && msgVacio) return { error: msgVacio };
  if (typeof valor !== 'string') return { error: `${nombre} debe ser texto` };
  const texto = valor.trim();
  if (!texto && !vacioOk) return { error: msgVacio || `${nombre} no puede estar vacío` };
  if (texto.length > max) return { error: `${nombre} es demasiado largo (máximo ${max} caracteres)` };
  return { texto };
}

/** El rol sale de la BASE, no del token: un token viejo no da (ni quita) permisos de moderación. */
async function rolEnBase(usuarioId) {
  const { rows } = await query(
    `SELECT r.nombre FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.id = $1`, [usuarioId]);
  return rows[0]?.nombre || null;
}
const esModerador = rol => rol === 'maestro' || rol === 'admin';

/** Doble envío: el primer intento marca la huella y los idénticos dentro de la ventana devuelven true. Se marca y consulta sin `await` entre medias. */
const huellas = new Map();
function esDuplicado(...partes) {
  const ahora = Date.now();
  for (const [h, t] of huellas) if (ahora - t > VENTANA_DUPLICADO_MS) huellas.delete(h);
  const huella = createHash('sha1').update(JSON.stringify(partes)).digest('hex');
  if (huellas.has(huella)) return null;
  huellas.set(huella, ahora);
  return huella;
}
const soltarHuella = huella => { if (huella) huellas.delete(huella); };   // si el INSERT falla, reintentar debe poder

/* ── POST /api/entrega  · marca la casa como entregada y genera la calificación pendiente ── */
router.post('/entrega', async (req, res) => {
  const { proyecto_id = 1, slot = 1 } = req.body;
  try {
    const { rows } = await query(
      `UPDATE proyecto_guardados
          SET entregado_en = NOW()
        WHERE usuario_id = $1 AND proyecto_id = $2 AND slot = $3
        RETURNING entregado_en, estado`,
      [req.user.id, proyecto_id, slot]
    );
    if (!rows.length) return res.status(400).json({ error: 'Guarda tu casa antes de entregarla' });

    // Práctica "ancla" sembrada en la migración 006. Si por alguna razón no
    // existe (BD muy vieja sin migrar), la entrega igual se marca; la
    // calificación pendiente simplemente no se crea y se registra el motivo.
    const practica = await query(
      `SELECT id FROM practicas WHERE titulo = 'Examen Final: Construcción de Casa' LIMIT 1`
    );
    if (practica.rows.length) {
      const totalObjetos = Array.isArray(rows[0].estado?.objetos) ? rows[0].estado.objetos.length : 0;
      await query(
        `INSERT INTO calificaciones (alumno_id, practica_id, calificacion_final, respuestas_alumno)
         VALUES ($1, $2, NULL, $3)
         ON CONFLICT (alumno_id, practica_id) DO UPDATE
           SET respuestas_alumno = EXCLUDED.respuestas_alumno,
               fecha_realizacion = NOW()`,
        [req.user.id, practica.rows[0].id, { total_objetos: totalObjetos }]
      );
    } else {
      console.warn('No existe la práctica "Examen Final: Construcción de Casa" — corre las migraciones.');
    }

    res.json({ entregado_en: rows[0].entregado_en });
    registrarActividad(req.user.id, 'entrega_casa', { proyecto_id, total_objetos: rows[0].estado?.objetos?.length || 0 });
  } catch (e) {
    console.error('Error marcando entrega:', e);
    res.status(500).json({ error: 'No se pudo registrar la entrega' });
  }
});

/* ── GET /api/entrega?proyecto_id=1 ── */
router.get('/entrega', async (req, res) => {
  const proyectoId = parseInt(req.query.proyecto_id || '1');
  try {
    const { rows } = await query(
      `SELECT entregado_en FROM proyecto_guardados
        WHERE usuario_id = $1 AND proyecto_id = $2 AND slot = 1`,
      [req.user.id, proyectoId]
    );
    res.json({ entregado: !!rows[0]?.entregado_en, entregado_en: rows[0]?.entregado_en || null });
  } catch (e) {
    console.error('Error consultando entrega:', e);
    res.status(500).json({ error: 'No se pudo consultar la entrega' });
  }
});

/* ── GET /api/preguntas?proyecto_id=1  · tablero tipo Classroom ── */
router.get('/preguntas', async (req, res) => {
  const proyectoId = leerProyecto(req.query.proyecto_id);
  if (proyectoId === null) return res.status(400).json({ error: 'Proyecto inválido' });
  try {
    const { rows } = await query(
      `SELECT p.id, p.titulo, p.cuerpo, p.creado_en,
              u.nombre_completo AS autor,
              (SELECT COUNT(*) FROM casa_respuestas r WHERE r.pregunta_id = p.id) AS total_respuestas
         FROM casa_preguntas p
         JOIN usuarios u ON u.id = p.autor_id
        WHERE p.proyecto_id = $1
        ORDER BY p.creado_en DESC, p.id DESC
        LIMIT ${LISTA_MAX}`,
      [proyectoId]
    );
    const { rows: [{ total }] } = await query(`SELECT COUNT(*)::int AS total FROM casa_preguntas WHERE proyecto_id = $1`, [proyectoId]);
    res.json({ preguntas: rows, total });
  } catch (e) {
    console.error('Error listando preguntas:', e);
    res.status(500).json({ error: 'No se pudieron cargar las preguntas' });
  }
});

/* ── POST /api/preguntas  · cualquier usuario puede publicar una ── */
router.post('/preguntas', async (req, res) => {
  const { proyecto_id, titulo: tituloCrudo, cuerpo: cuerpoCrudo = '' } = req.body || {};
  const t = leerTexto(tituloCrudo, { nombre: 'El título', max: TITULO_MAX, msgVacio: 'El título es obligatorio' });
  if (t.error) return res.status(400).json({ error: t.error });
  const c = leerTexto(cuerpoCrudo, { nombre: 'El contexto', max: CUERPO_MAX, vacioOk: true });
  if (c.error) return res.status(400).json({ error: c.error });
  const proyectoId = leerProyecto(proyecto_id);
  if (proyectoId === null) return res.status(400).json({ error: 'Proyecto inválido' });
  let huella = null;
  try {
    const proyecto = await query(`SELECT 1 FROM proyectos WHERE id = $1`, [proyectoId]);
    if (!proyecto.rows.length) return res.status(404).json({ error: 'Proyecto no encontrado' });

    huella = esDuplicado('pregunta', req.user.id, proyectoId, t.texto, c.texto);
    if (!huella) return res.status(409).json({ error: 'Ya publicaste esta pregunta hace un momento' });

    const { rows } = await query(
      `INSERT INTO casa_preguntas (proyecto_id, autor_id, titulo, cuerpo)
       VALUES ($1, $2, $3, $4) RETURNING id, creado_en`,
      [proyectoId, req.user.id, t.texto, c.texto]
    );
    res.status(201).json({ id: rows[0].id, creado_en: rows[0].creado_en });
    registrarActividad(req.user.id, 'pregunta_creada', { pregunta_id: rows[0].id, titulo: t.texto });
  } catch (e) {
    soltarHuella(huella);
    console.error('Error creando pregunta:', e);
    res.status(500).json({ error: 'No se pudo publicar la pregunta' });
  }
});

/* ── GET /api/preguntas/:id  · detalle + respuestas ── */
router.get('/preguntas/:id', async (req, res) => {
  const id = req.params.id;
  if (!idValido(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    const pregunta = await query(
      `SELECT p.id, p.titulo, p.cuerpo, p.creado_en, p.autor_id, u.nombre_completo AS autor
         FROM casa_preguntas p JOIN usuarios u ON u.id = p.autor_id
        WHERE p.id = $1`,
      [id]
    );
    if (!pregunta.rows.length) return res.status(404).json({ error: 'Pregunta no encontrada' });

    const respuestas = await query(
      `SELECT r.id, r.cuerpo, r.creado_en, r.autor_id, u.nombre_completo AS autor
         FROM casa_respuestas r JOIN usuarios u ON u.id = r.autor_id
        WHERE r.pregunta_id = $1
        ORDER BY r.creado_en ASC, r.id ASC`,
      [id]
    );
    // Qué es del lector y qué puede borrar: así el navegador no adivina permisos (autor, o maestro / admin).
    const moderador = esModerador(await rolEnBase(req.user.id));
    const conPermisos = fila => {
      const { autor_id, ...resto } = fila;
      const esMio = autor_id === req.user.id;
      return { ...resto, es_mio: esMio, puede_borrar: esMio || moderador };
    };
    res.json({ pregunta: conPermisos(pregunta.rows[0]), respuestas: respuestas.rows.map(conPermisos) });
  } catch (e) {
    console.error('Error obteniendo pregunta:', e);
    res.status(500).json({ error: 'No se pudo cargar la pregunta' });
  }
});

/* ── POST /api/preguntas/:id/respuestas ── */
router.post('/preguntas/:id/respuestas', async (req, res) => {
  const id = req.params.id;
  if (!idValido(id)) return res.status(400).json({ error: 'ID inválido' });
  const r = leerTexto((req.body || {}).cuerpo, { nombre: 'La respuesta', max: RESPUESTA_MAX, msgVacio: 'La respuesta no puede estar vacía' });
  if (r.error) return res.status(400).json({ error: r.error });
  let huella = null;
  try {
    const existe = await query(`SELECT id FROM casa_preguntas WHERE id = $1`, [id]);
    if (!existe.rows.length) return res.status(404).json({ error: 'Pregunta no encontrada' });

    huella = esDuplicado('respuesta', req.user.id, id, r.texto);
    if (!huella) return res.status(409).json({ error: 'Ya enviaste esta respuesta hace un momento' });

    const { rows } = await query(
      `INSERT INTO casa_respuestas (pregunta_id, autor_id, cuerpo)
       VALUES ($1, $2, $3) RETURNING id, creado_en`,
      [id, req.user.id, r.texto]
    );
    res.status(201).json({ id: rows[0].id, creado_en: rows[0].creado_en });
  } catch (e) {
    soltarHuella(huella);
    console.error('Error respondiendo pregunta:', e);
    res.status(500).json({ error: 'No se pudo enviar la respuesta' });
  }
});

/* ── PUT /api/preguntas/:id  · editar la PROPIA pregunta (título y/o contexto). Maestros y admins moderan borrando, no reescribiendo ── */
router.put('/preguntas/:id', async (req, res) => {
  const id = req.params.id;
  if (!idValido(id)) return res.status(400).json({ error: 'ID inválido' });
  const { titulo, cuerpo } = req.body || {};
  const sets = [], valores = [];
  if (titulo !== undefined) {
    const t = leerTexto(titulo, { nombre: 'El título', max: TITULO_MAX });
    if (t.error) return res.status(400).json({ error: t.error });
    valores.push(t.texto); sets.push(`titulo = $${valores.length}`);
  }
  if (cuerpo !== undefined) {
    const c = leerTexto(cuerpo, { nombre: 'El contexto', max: CUERPO_MAX, vacioOk: true });
    if (c.error) return res.status(400).json({ error: c.error });
    valores.push(c.texto); sets.push(`cuerpo = $${valores.length}`);
  }
  if (!sets.length) return res.status(400).json({ error: 'No hay nada que actualizar: manda titulo y/o cuerpo' });
  try {
    const existe = await query(`SELECT autor_id FROM casa_preguntas WHERE id = $1`, [id]);
    if (!existe.rows.length) return res.status(404).json({ error: 'Pregunta no encontrada' });
    if (existe.rows[0].autor_id !== req.user.id) return res.status(403).json({ error: 'Solo el autor puede editar su pregunta' });
    valores.push(id);
    const { rows } = await query(`UPDATE casa_preguntas SET ${sets.join(', ')} WHERE id = $${valores.length} RETURNING id, titulo, cuerpo`, valores);
    res.json({ message: 'Pregunta actualizada', pregunta: rows[0] });
  } catch (e) {
    console.error('Error editando pregunta:', e);
    res.status(500).json({ error: 'No se pudo guardar la pregunta' });
  }
});

/* ── PUT /api/respuestas/:id  · editar la PROPIA respuesta ── */
router.put('/respuestas/:id', async (req, res) => {
  const id = req.params.id;
  if (!idValido(id)) return res.status(400).json({ error: 'ID inválido' });
  const r = leerTexto((req.body || {}).cuerpo, { nombre: 'La respuesta', max: RESPUESTA_MAX, msgVacio: 'La respuesta no puede estar vacía' });
  if (r.error) return res.status(400).json({ error: r.error });
  try {
    const existe = await query(`SELECT autor_id FROM casa_respuestas WHERE id = $1`, [id]);
    if (!existe.rows.length) return res.status(404).json({ error: 'Respuesta no encontrada' });
    if (existe.rows[0].autor_id !== req.user.id) return res.status(403).json({ error: 'Solo el autor puede editar su respuesta' });
    const { rows } = await query(`UPDATE casa_respuestas SET cuerpo = $1 WHERE id = $2 RETURNING id, cuerpo`, [r.texto, id]);
    res.json({ message: 'Respuesta actualizada', respuesta: rows[0] });
  } catch (e) {
    console.error('Error editando respuesta:', e);
    res.status(500).json({ error: 'No se pudo guardar la respuesta' });
  }
});

/* ── DELETE /api/preguntas/:id  · el autor, o un maestro / admin (moderación) ── */
router.delete('/preguntas/:id', async (req, res) => {
  const id = req.params.id;
  if (!idValido(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    const existe = await query(`SELECT autor_id FROM casa_preguntas WHERE id = $1`, [id]);
    if (!existe.rows.length) return res.status(404).json({ error: 'Pregunta no encontrada' });
    if (existe.rows[0].autor_id !== req.user.id && !esModerador(await rolEnBase(req.user.id))) {
      return res.status(403).json({ error: 'Solo el autor, un maestro o un admin puede borrarla' });
    }
    await query(`DELETE FROM casa_preguntas WHERE id = $1`, [id]);
    res.json({ message: 'Pregunta eliminada' });
  } catch (e) {
    console.error('Error borrando pregunta:', e);
    res.status(500).json({ error: 'No se pudo borrar la pregunta' });
  }
});

/* ── DELETE /api/respuestas/:id  · el autor, o un maestro / admin (moderación) ── */
router.delete('/respuestas/:id', async (req, res) => {
  const id = req.params.id;
  if (!idValido(id)) return res.status(400).json({ error: 'ID inválido' });
  try {
    const existe = await query(`SELECT autor_id FROM casa_respuestas WHERE id = $1`, [id]);
    if (!existe.rows.length) return res.status(404).json({ error: 'Respuesta no encontrada' });
    if (existe.rows[0].autor_id !== req.user.id && !esModerador(await rolEnBase(req.user.id))) {
      return res.status(403).json({ error: 'Solo el autor, un maestro o un admin puede borrarla' });
    }
    await query(`DELETE FROM casa_respuestas WHERE id = $1`, [id]);
    res.json({ message: 'Respuesta eliminada' });
  } catch (e) {
    console.error('Error borrando respuesta:', e);
    res.status(500).json({ error: 'No se pudo borrar la respuesta' });
  }
});

export default router;