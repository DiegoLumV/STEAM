import express, { Router } from 'express';
import { query } from '../db.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { guardarImagen, borrarImagen, versionImagen, idValido, TAM_MAXIMO } from '../imagenesProyectos.js';

const router = Router();

// Todos los endpoints de admin requieren token + rol admin
router.use(verifyToken, requireRole('admin'));

/* ───────────────────────────────────────────
   GET /api/admin/users
   Lista todos los usuarios con su rol
   ─────────────────────────────────────────── */
router.get('/users', async (req, res) => {
  try {
    const result = await query(
      `SELECT u.id, u.nombre_completo, u.email, r.nombre AS rol, u.creado_en
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       ORDER BY u.creado_en DESC`
    );
    res.json({ users: result.rows });
  } catch (err) {
    console.error('Error listando usuarios:', err);
    res.status(500).json({ error: 'Error obteniendo usuarios' });
  }
});

/* ───────────────────────────────────────────
   GET /api/admin/stats
   Estadísticas generales del sistema
   ─────────────────────────────────────────── */
router.get('/stats', async (req, res) => {
  try {
    const [
      totalUsers,
      totalAlumnos,
      totalMaestros,
      totalAdmins,
      totalRutas,
      totalProyectos,
      proyectosActivos,
      avgCalif,
      totalEntregas,
      actividadPorTipo,
      actividadReciente
    ] = await Promise.all([
      query('SELECT COUNT(*) AS total FROM usuarios'),
      query("SELECT COUNT(*) AS total FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.nombre = 'alumno'"),
      query("SELECT COUNT(*) AS total FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.nombre = 'maestro'"),
      query("SELECT COUNT(*) AS total FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE r.nombre = 'admin'"),
      query('SELECT COUNT(*) AS total FROM rutas_aprendizaje'),
      query('SELECT COUNT(*) AS total FROM proyectos'),
      query('SELECT COUNT(*) AS total FROM proyectos WHERE activo = true'),
      query('SELECT COALESCE(AVG(calificacion_final), 0) AS promedio FROM calificaciones'),
      query('SELECT COUNT(*) AS total FROM proyecto_guardados WHERE entregado_en IS NOT NULL'),
      query(`SELECT tipo_accion, COUNT(*) as cantidad FROM registro_actividad GROUP BY tipo_accion ORDER BY cantidad DESC LIMIT 6`),
      query(`SELECT DATE_TRUNC('day', creado_en) as dia, COUNT(*) as total 
             FROM registro_actividad 
             WHERE creado_en >= NOW() - INTERVAL '14 days' 
             GROUP BY dia ORDER BY dia ASC`)
    ]);

    res.json({
      total_usuarios:   parseInt(totalUsers.rows[0].total),
      total_alumnos:    parseInt(totalAlumnos.rows[0].total),
      total_maestros:   parseInt(totalMaestros.rows[0].total),
      total_admins:     parseInt(totalAdmins.rows[0].total),
      total_rutas:      parseInt(totalRutas.rows[0].total),
      total_proyectos:  parseInt(totalProyectos.rows[0].total),
      proyectos_activos: parseInt(proyectosActivos.rows[0].total),
      promedio_general: parseFloat(parseFloat(avgCalif.rows[0].promedio).toFixed(2)),
      total_entregas:   parseInt(totalEntregas.rows[0].total),
      actividad_por_tipo: actividadPorTipo.rows,
      actividad_reciente: actividadReciente.rows,
    });
  } catch (err) {
    console.error('Error en stats:', err);
    res.status(500).json({ error: 'Error obteniendo estadísticas' });
  }
});

/* ───────────────────────────────────────────
   DELETE /api/admin/users/:id
   Elimina un usuario. Un administrador NO puede eliminarse a sí mismo (Bug 32): 403.
   El id debe ser un entero positivo escrito solo con dígitos («7abc» o «1e3» no valen).
   ─────────────────────────────────────────── */
router.delete('/users/:id', async (req, res) => {
  try {
    if (!/^\d{1,9}$/.test(req.params.id) || Number(req.params.id) < 1) {
      return res.status(400).json({ error: 'ID de usuario inválido' });
    }
    const userId = Number(req.params.id);

    if (userId === Number(req.user.id)) {
      return res.status(403).json({ error: 'No puedes eliminarte a ti mismo' });
    }

    // Eliminar registros relacionados primero
    await query('DELETE FROM calificaciones WHERE alumno_id = $1', [userId]);
    await query('DELETE FROM avance_rutas WHERE alumno_id = $1', [userId]);
    await query('DELETE FROM usuarios WHERE id = $1', [userId]);

    res.json({ message: 'Usuario eliminado correctamente' });
  } catch (err) {
    console.error('Error eliminando usuario:', err);
    res.status(500).json({ error: 'Error eliminando usuario' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/admin/users/:id/role
   Cambia el rol de un usuario.
   El id debe ser un entero positivo escrito solo con dígitos: «7abc» ya no se lee como 7 (parseInt lo aceptaba): 400 «ID inválido».
   ─────────────────────────────────────────── */
router.put('/users/:id/role', async (req, res) => {
  try {
    if (!/^\d{1,9}$/.test(req.params.id) || Number(req.params.id) < 1) {
      return res.status(400).json({ error: 'ID inválido' });
    }
    const userId = Number(req.params.id);
    const { rol_nombre } = req.body;

    if (userId === req.user.id) {
      return res.status(400).json({ error: 'No puedes cambiar tu propio rol' });
    }

    if (!['admin', 'alumno', 'maestro'].includes(rol_nombre)) {
      return res.status(400).json({ error: 'Rol inválido' });
    }

    // Obtener el ID del nuevo rol
    const rolResult = await query('SELECT id FROM roles WHERE nombre = $1', [rol_nombre]);
    if (rolResult.rows.length === 0) {
      return res.status(400).json({ error: 'Rol no encontrado en la base de datos' });
    }
    const newRolId = rolResult.rows[0].id;

    await query('UPDATE usuarios SET rol_id = $1 WHERE id = $2', [newRolId, userId]);

    res.json({ message: 'Rol actualizado correctamente' });
  } catch (err) {
    console.error('Error actualizando rol:', err);
    res.status(500).json({ error: 'Error actualizando el rol' });
  }
});

/* ───────────────────────────────────────────
   GET /api/admin/actividad?limit=50&offset=0&tipo=
   Feed de acciones del sistema (login, entregas, reinicios, preguntas, etc.)
   ─────────────────────────────────────────── */
router.get('/actividad', async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  const offset = parseInt(req.query.offset) || 0;
  const tipo = req.query.tipo;
  try {
    const params = [];
    let where = '';
    if (tipo) { params.push(tipo); where = `WHERE a.tipo_accion = $${params.length}`; }
    params.push(limit, offset);

    const { rows } = await query(
      `SELECT a.id, a.tipo_accion, a.detalle, a.creado_en,
              u.nombre_completo AS usuario, r.nombre AS rol
         FROM registro_actividad a
         LEFT JOIN usuarios u ON u.id = a.usuario_id
         LEFT JOIN roles r ON r.id = u.rol_id
         ${where}
        ORDER BY a.creado_en DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json({ actividad: rows });
  } catch (err) {
    console.error('Error obteniendo actividad:', err);
    res.status(500).json({ error: 'Error obteniendo actividad' });
  }
});

/* ───────────────────────────────────────────
   GET /api/admin/proyectos
   Lista todos los proyectos
   ─────────────────────────────────────────── */
router.get('/proyectos', async (req, res) => {
  try {
    const result = await query(
      `SELECT p.id, p.nombre, p.descripcion, p.url_simulador, p.activo,
              (SELECT COUNT(*) FROM sesiones_simulacion s WHERE s.proyecto_id = p.id) as usos
       FROM proyectos p
       ORDER BY p.id ASC`
    );
    // imagen_v: versión de la portada (o null si no tiene); ver server/imagenesProyectos.js
    res.json({ proyectos: result.rows.map(p => ({ ...p, imagen_v: versionImagen(p.id) })) });
  } catch (err) {
    console.error('Error listando proyectos:', err);
    res.status(500).json({ error: 'Error obteniendo proyectos' });
  }
});

/* ───────────────────────────────────────────
   POST /api/admin/proyectos
   Crea un nuevo proyecto
   ─────────────────────────────────────────── */
router.post('/proyectos', async (req, res) => {
  try {
    const { nombre, descripcion, url_simulador, activo } = req.body;
    if (!nombre) return res.status(400).json({ error: 'El nombre es obligatorio' });

    const result = await query(
      `INSERT INTO proyectos (nombre, descripcion, url_simulador, activo)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [nombre, descripcion || '', url_simulador || '', activo !== false]
    );
    res.json({ message: 'Proyecto creado', proyecto: result.rows[0] });
  } catch (err) {
    console.error('Error creando proyecto:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Ya existe un proyecto con ese nombre' });
    }
    res.status(500).json({ error: 'Error creando proyecto' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/admin/proyectos/:id
   Modifica un proyecto existente
   ─────────────────────────────────────────── */
router.put('/proyectos/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { nombre, descripcion, url_simulador, activo } = req.body;
    
    if (!nombre) return res.status(400).json({ error: 'El nombre es obligatorio' });

    const result = await query(
      `UPDATE proyectos
       SET nombre = $1, descripcion = $2, url_simulador = $3, activo = $4
       WHERE id = $5 RETURNING *`,
      [nombre, descripcion || '', url_simulador || '', activo !== false, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Proyecto no encontrado' });
    }

    res.json({ message: 'Proyecto actualizado', proyecto: result.rows[0] });
  } catch (err) {
    console.error('Error actualizando proyecto:', err);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Ya existe un proyecto con ese nombre' });
    }
    res.status(500).json({ error: 'Error actualizando proyecto' });
  }
});

/* ───────────────────────────────────────────
   PUT /api/admin/proyectos/:id/imagen
   Sube o reemplaza la portada. Cuerpo: el archivo tal cual (Content-Type image/jpeg, image/png o image/webp).
   El tipo real se comprueba por los bytes del archivo; máximo 3 MB.
   ─────────────────────────────────────────── */
router.put('/proyectos/:id/imagen',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: TAM_MAXIMO }),
  async (req, res) => {
    try {
      if (!idValido(req.params.id)) return res.status(400).json({ error: 'Proyecto inválido' });
      if (!Buffer.isBuffer(req.body) || !req.body.length) {
        return res.status(415).json({ error: 'Envía una imagen JPG, PNG o WEBP' });
      }
      const existe = await query('SELECT 1 FROM proyectos WHERE id = $1', [Number(req.params.id)]);
      if (!existe.rows.length) return res.status(404).json({ error: 'Proyecto no encontrado' });

      const { version } = guardarImagen(req.params.id, req.body);
      res.json({ message: 'Imagen guardada', imagen_v: version });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      console.error('Error guardando imagen de proyecto:', err);
      res.status(500).json({ error: 'No se pudo guardar la imagen' });
    }
  }
);

/* ───────────────────────────────────────────
   DELETE /api/admin/proyectos/:id/imagen
   Quita la portada (el proyecto vuelve a su ilustración por defecto)
   ─────────────────────────────────────────── */
router.delete('/proyectos/:id/imagen', (req, res) => {
  if (!idValido(req.params.id)) return res.status(400).json({ error: 'Proyecto inválido' });
  try {
    borrarImagen(req.params.id);
    res.json({ message: 'Imagen eliminada', imagen_v: null });
  } catch (err) {
    console.error('Error borrando imagen de proyecto:', err);
    res.status(500).json({ error: 'No se pudo quitar la imagen' });
  }
});

// Errores del lector de la imagen (archivo demasiado grande, etc.) con mensaje claro
router.use('/proyectos/:id/imagen', (err, req, res, next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'La imagen pesa más de 3 MB' });
  next(err);
});

export default router;
