import express, { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { query } from '../db.js';
import { registrarActividad } from '../actividad.js';
import { leerAjustes, guardarAjustes, validarCambios, AJUSTES_POR_DEFECTO } from '../ajustesSistema.js';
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
   GET /api/admin/sistema   (Configuración → «Datos de la plataforma»)
   Solo lectura: cuántos registros hay de cada cosa, tamaño de la base de datos y de sus tablas más grandes,
   y datos del proceso del servidor. No devuelve secretos ni variables de entorno.
   ─────────────────────────────────────────── */
router.get('/sistema', async (req, res) => {
  try {
    const n = (sql) => query(sql).then(r => Number(r.rows[0]?.total) || 0);
    const [
      usuariosPorRol, proyectos, casas, entregas, preguntas, respuestas, ticketsAbiertos, ticketsTotal,
      actividad, sesiones, bd, tablas,
    ] = await Promise.all([
      query(`SELECT r.nombre AS rol, COUNT(u.id)::int AS total FROM roles r LEFT JOIN usuarios u ON u.rol_id = r.id GROUP BY r.nombre`),
      n('SELECT COUNT(*) AS total FROM proyectos'),
      n('SELECT COUNT(*) AS total FROM proyecto_guardados'),
      n('SELECT COUNT(*) AS total FROM proyecto_guardados WHERE entregado_en IS NOT NULL'),
      n('SELECT COUNT(*) AS total FROM casa_preguntas'),
      n('SELECT COUNT(*) AS total FROM casa_respuestas'),
      n(`SELECT COUNT(*) AS total FROM soporte_tickets WHERE estado <> 'resuelto'`),
      n('SELECT COUNT(*) AS total FROM soporte_tickets'),
      n('SELECT COUNT(*) AS total FROM registro_actividad'),
      n('SELECT COUNT(*) AS total FROM sesiones_simulacion'),
      query(`SELECT pg_database_size(current_database())::bigint AS bytes, current_setting('server_version') AS version`),
      query(`SELECT c.relname AS tabla, pg_total_relation_size(c.oid)::bigint AS bytes
               FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
              WHERE c.relkind = 'r' AND ns.nspname = 'public'
              ORDER BY bytes DESC LIMIT 6`),
    ]);
    const roles = Object.fromEntries(usuariosPorRol.rows.map(r => [r.rol, r.total]));
    const mem = process.memoryUsage();
    res.json({
      conteos: {
        usuarios: Object.values(roles).reduce((s, x) => s + x, 0),
        alumnos: roles.alumno || 0, maestros: roles.maestro || 0, admins: roles.admin || 0,
        proyectos, casas, entregas, preguntas, respuestas,
        tickets_abiertos: ticketsAbiertos, tickets: ticketsTotal,
        actividad, sesiones,
      },
      base_datos: {
        bytes: Number(bd.rows[0]?.bytes) || 0,
        version: String(bd.rows[0]?.version || '').split(' ')[0],
        tablas: tablas.rows.map(t => ({ tabla: t.tabla, bytes: Number(t.bytes) || 0 })),
      },
      servidor: {
        encendido_s: Math.round(process.uptime()),
        node: process.version,
        memoria_bytes: mem.rss,
        plataforma: process.platform,
        entorno: process.env.NODE_ENV === 'production' ? 'producción' : 'desarrollo',
      },
    });
  } catch (err) {
    console.error('Error en GET /admin/sistema:', err);
    res.status(500).json({ error: 'Error obteniendo los datos de la plataforma' });
  }
});

/* ───────────────────────────────────────────
   GET /api/admin/ajustes · PUT /api/admin/ajustes   (Configuración → «Ajustes de la plataforma»)
   GET: valores vigentes + quién y cuándo cambió cada uno. PUT: { clave: valor, … } solo con claves conocidas
   (server/ajustesSistema.js las valida). Solo admin (router.use de arriba). Cada cambio queda en la actividad.
   ─────────────────────────────────────────── */
router.get('/ajustes', async (req, res) => {
  try {
    const valores = await leerAjustes();
    const r = await query(
      `SELECT a.clave, a.actualizado_en, u.nombre_completo AS por
         FROM ajustes_sistema a LEFT JOIN usuarios u ON u.id = a.actualizado_por`);
    res.json({ ajustes: valores, por_defecto: AJUSTES_POR_DEFECTO, cambios: r.rows });
  } catch (err) {
    console.error('Error en GET /admin/ajustes:', err);
    res.status(500).json({ error: 'Error leyendo los ajustes' });
  }
});

router.put('/ajustes', async (req, res) => {
  try {
    const v = validarCambios(req.body);
    if (v.error) return res.status(400).json({ error: v.error });
    const antes = await leerAjustes();
    const distintos = Object.fromEntries(Object.entries(v.cambios).filter(([k, x]) => antes[k] !== x));
    if (!Object.keys(distintos).length) return res.json({ message: 'Sin cambios', ajustes: antes });
    const ajustes = await guardarAjustes(distintos, req.user.id);
    registrarActividad(req.user.id, 'ajustes_sistema', { cambios: distintos });
    res.json({ message: 'Ajustes guardados', ajustes });
  } catch (err) {
    console.error('Error en PUT /admin/ajustes:', err);
    res.status(500).json({ error: 'Error guardando los ajustes' });
  }
});

/* ───────────────────────────────────────────
   GET /api/admin/exportar/:tipo   (Configuración → «Exportar y respaldos»)
   Descarga un CSV (UTF-8 con BOM, para Excel) de: usuarios · calificaciones · entregas · actividad.
   Nunca incluye contraseñas, fotos ni el estado completo de las casas. Celdas que empiezan con = + - @
   se anteponen con ' (evita fórmulas al abrirlo en Excel), igual que el CSV de soporte.
   ─────────────────────────────────────────── */
const EXPORTES = {
  usuarios: {
    sql: `SELECT u.id, u.nombre_completo, u.email, r.nombre AS rol, u.edad, u.genero, u.carrera,
                 (u.google_id IS NOT NULL) AS google, (u.password_hash IS NOT NULL) AS contrasena,
                 u.autoriza_compartir_datos, u.creado_en
            FROM usuarios u JOIN roles r ON r.id = u.rol_id ORDER BY u.id`,
    columnas: ['ID', 'Nombre', 'Correo', 'Rol', 'Edad', 'Género', 'Carrera', 'Entra con Google', 'Tiene contraseña', 'Comparte datos', 'Registro'],
    fila: (x) => [x.id, x.nombre_completo, x.email, x.rol, x.edad, x.genero, x.carrera, x.google ? 'Sí' : 'No', x.contrasena ? 'Sí' : 'No',
      x.autoriza_compartir_datos == null ? '' : (x.autoriza_compartir_datos ? 'Sí' : 'No'), x.creado_en],
  },
  calificaciones: {
    sql: `SELECT u.nombre_completo, u.email, ra.titulo AS curso, p.titulo AS practica, c.calificacion_final, c.fecha_realizacion
            FROM calificaciones c
            JOIN usuarios u ON u.id = c.alumno_id
            JOIN practicas p ON p.id = c.practica_id
            JOIN rutas_aprendizaje ra ON ra.id = p.ruta_id
           ORDER BY u.nombre_completo, c.fecha_realizacion`,
    columnas: ['Alumno', 'Correo', 'Curso', 'Práctica', 'Calificación', 'Fecha'],
    fila: (x) => [x.nombre_completo, x.email, x.curso, x.practica, x.calificacion_final == null ? 'Pendiente' : Number(x.calificacion_final), x.fecha_realizacion],
  },
  entregas: {
    sql: `SELECT u.nombre_completo, u.email, p.nombre AS proyecto, g.slot, g.bytes, g.creado_en, g.actualizado_en, g.entregado_en
            FROM proyecto_guardados g
            JOIN usuarios u ON u.id = g.usuario_id
            JOIN proyectos p ON p.id = g.proyecto_id
           ORDER BY g.actualizado_en DESC`,
    columnas: ['Alumno', 'Correo', 'Proyecto', 'Ranura', 'Tamaño (bytes)', 'Creada', 'Último guardado', 'Entregada'],
    fila: (x) => [x.nombre_completo, x.email, x.proyecto, x.slot, x.bytes, x.creado_en, x.actualizado_en, x.entregado_en || 'No'],
  },
  actividad: {
    sql: `SELECT a.creado_en, u.nombre_completo, u.email, r.nombre AS rol, a.tipo_accion, a.detalle
            FROM registro_actividad a
            LEFT JOIN usuarios u ON u.id = a.usuario_id
            LEFT JOIN roles r ON r.id = u.rol_id
           ORDER BY a.creado_en DESC LIMIT 50000`,
    columnas: ['Fecha', 'Usuario', 'Correo', 'Rol', 'Acción', 'Detalle'],
    fila: (x) => [x.creado_en, x.nombre_completo || '(usuario eliminado)', x.email, x.rol, x.tipo_accion, x.detalle ? JSON.stringify(x.detalle) : ''],
  },
};
const celdaCsv = (v) => {
  let s = v == null ? '' : (v instanceof Date ? v.toISOString() : String(v));
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

router.get('/exportar/:tipo', async (req, res) => {
  const exp = Object.hasOwn(EXPORTES, req.params.tipo) ? EXPORTES[req.params.tipo] : null;
  if (!exp) return res.status(400).json({ error: 'Tipo de exportación no válido' });
  try {
    const r = await query(exp.sql);
    const filas = [exp.columnas, ...r.rows.map(exp.fila)];
    registrarActividad(req.user.id, 'exportacion', { tipo: req.params.tipo, filas: r.rows.length });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="steam-${req.params.tipo}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send('﻿' + filas.map((f) => f.map(celdaCsv).join(',')).join('\r\n'));
  } catch (err) {
    console.error(`Error exportando ${req.params.tipo}:`, err);
    res.status(500).json({ error: 'No se pudo exportar' });
  }
});

/* ───────────────────────────────────────────
   POST /api/admin/users/:id/password-temporal
   Le pone al usuario una contraseña TEMPORAL generada aquí (aleatoria, 12 caracteres sin letras confusas)
   y la devuelve UNA sola vez para que el admin se la entregue; el usuario la cambia luego en «Ajustes de cuenta».
   · Solo admin (router.use de arriba). No sobre su propia cuenta: 403 (la suya la cambia en Ajustes).
   · Una cuenta que entra con Google también queda con esta contraseña (podrá entrar con correo + contraseña).
   · Se registra en la actividad (sin la contraseña).
   ─────────────────────────────────────────── */
const ALFABETO_TEMPORAL = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';   // sin 0/O, 1/l/I
function generarTemporal() {
  const bytes = crypto.randomBytes(24);
  let t = '';
  for (const b of bytes) {
    if (b >= 256 - (256 % ALFABETO_TEMPORAL.length)) continue;                     // sin sesgo de módulo
    t += ALFABETO_TEMPORAL[b % ALFABETO_TEMPORAL.length];
    if (t.length === 12) break;
  }
  return t.length === 12 ? `${t.slice(0, 4)}-${t.slice(4, 8)}-${t.slice(8)}` : generarTemporal();
}

router.post('/users/:id/password-temporal', async (req, res) => {
  try {
    if (!/^\d{1,9}$/.test(req.params.id) || Number(req.params.id) < 1) {
      return res.status(400).json({ error: 'ID de usuario inválido' });
    }
    const userId = Number(req.params.id);
    if (userId === Number(req.user.id)) {
      return res.status(403).json({ error: 'Tu propia contraseña se cambia en «Ajustes de cuenta»' });
    }

    const temporal = generarTemporal();
    const hash = await bcrypt.hash(temporal, 10);
    const r = await query('UPDATE usuarios SET password_hash = $1 WHERE id = $2 RETURNING id, email', [hash, userId]);
    if (r.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

    registrarActividad(req.user.id, 'password_temporal', { usuario_id: userId, email: r.rows[0].email });
    res.json({ message: 'Contraseña temporal asignada', password_temporal: temporal });
  } catch (err) {
    console.error('Error asignando contraseña temporal:', err);
    res.status(500).json({ error: 'Error asignando la contraseña temporal' });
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
