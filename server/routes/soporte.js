// server/routes/soporte.js
// Soporte técnico: alumnos y docentes reportan un problema y lo platican con el administrador.
// Tablas: soporte_tickets y soporte_mensajes (migración 015_soporte_tecnico).
//
// Dos "lados" con las mismas acciones (ver, escribir, adjuntar, "escribiendo…"):
//   /api/soporte/tickets/:id/...        → quien reportó (solo SUS reportes)
//   /api/soporte/admin/tickets/:id/...  → administrador (todos)
// El permiso se valida aquí (rol leído de la BD), no solo ocultando botones.
//
// Tiempo real: GET /api/soporte/stream (Server-Sent Events). El cliente lo lee con fetch (para mandar el token
// en el encabezado, que EventSource no permite). Los avisos viven en memoria: si el servidor se reinicia,
// los clientes se reconectan solos y vuelven a pedir la lista.
//
// Adjuntos: fotos (JPG, PNG, WEBP, GIF) y PDF de hasta 20 MB, y videos (MP4, WEBM, MOV) de hasta 25 MB; el tipo se
// decide por los primeros bytes (no por la extensión). Los videos se sirven con rangos (se pueden adelantar). Se guardan en
// server/uploads/soporte/ con nombre aleatorio y solo se sirven a quien puede ver el reporte.
import express, { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { query } from '../db.js';
import { verifyToken } from '../middleware/auth.js';
import { registrarActividad } from '../actividad.js';

const router = Router();

/* ───────── Reglas ───────── */
export const CATEGORIAS = {
  acceso: 'Cuenta e inicio de sesión',
  simulador: 'Simulador 3D',
  lecciones: 'Lecciones y avance',
  entregas: 'Entregas y calificaciones',
  sugerencia: 'Sugerencia',
  otro: 'Otro',
};
export const ESTADOS = ['pendiente', 'revisado', 'resuelto'];
export const PRIORIDADES = ['baja', 'normal', 'alta'];
const ESTADO_TEXTO = { pendiente: 'Pendiente', revisado: 'En revisión', resuelto: 'Resuelto' };
const DESC_MIN = 10, DESC_MAX = 2000, MSG_MAX = 1000;
const ABIERTOS_MAX = 5;                 // reportes sin resolver por persona
const MENSAJES_POR_MIN = 20;            // por persona (evita inundar el chat)
const ARCHIVO_MAX = 20 * 1024 * 1024;  // fotos y PDF
const VIDEO_MAX = 25 * 1024 * 1024;    // videos (MP4, WEBM, MOV)
const esVideo = (tipo) => tipo.startsWith('video/');
const maximoDe = (tipo) => (esVideo(tipo) ? VIDEO_MAX : ARCHIVO_MAX);
const ESCRIBE_MS = 6000;                // "escribiendo…" se apaga solo tras esto
const STREAMS_POR_USUARIO = 6;

const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads', 'soporte');
const TIPOS = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
};
// Nombre guardado válido (aleatorio + extensión conocida): evita rutas raras al servir o borrar
const GUARDADO_VALIDO = new RegExp(`^[a-f0-9]{32}\\.(${Object.values(TIPOS).join('|')})$`);

const idValido = (v) => /^[1-9]\d{0,9}$/.test(String(v ?? ''));
const texto = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() : '');

function detectarTipo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') return 'image/gif';
  if (buf.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  // MP4 / MOV: caja "ftyp" en el byte 4; la marca "qt  " es QuickTime (iPhone)
  if (buf.toString('ascii', 4, 8) === 'ftyp') return buf.toString('ascii', 8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  // WEBM: cabecera EBML
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'video/webm';
  return null;
}

function dispositivo(ua = '') {
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua)) return 'tableta';
  if (/Mobi|iPhone|iPod|Android/i.test(ua)) return 'celular';
  return 'computadora';
}

// Encabezado con texto codificado (encodeURIComponent en el cliente); inválido → ''
function encabezado(req, nombre, max) {
  try { return texto(decodeURIComponent(String(req.get(nombre) || ''))).slice(0, max); } catch { return ''; }
}

/* ───────── Límite de mensajes por minuto (en memoria) ───────── */
const envios = new Map(); // usuarioId → [marcas de tiempo]
function excedeLimite(usuarioId) {
  const ahora = Date.now();
  const lista = (envios.get(usuarioId) || []).filter((t) => ahora - t < 60_000);
  lista.push(ahora);
  envios.set(usuarioId, lista);
  return lista.length > MENSAJES_POR_MIN;
}

/* ───────── Tiempo real (SSE en memoria) ───────── */
const clientes = new Set(); // { res, usuarioId, admin }
function emitir(evento, datos, { usuarioId = null, admins = false } = {}) {
  const linea = `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`;
  for (const c of clientes) {
    if ((admins && c.admin) || (usuarioId != null && c.usuarioId === usuarioId)) {
      try { c.res.write(linea); } catch { /* se limpia al cerrarse */ }
    }
  }
}
// Avisa a los dos lados de un reporte
const avisarTicket = (t, evento, datos) => emitir(evento, datos, { usuarioId: t.usuario_id, admins: true });

/* ───────── Middlewares ───────── */
router.use(verifyToken);

// Rol real desde la BD (el del token puede estar viejo si el admin lo cambió)
async function cargarRol(req, res, next) {
  try {
    const r = await query('SELECT nombre FROM roles WHERE id = $1', [req.user.rol_id]);
    req.rol = r.rows[0]?.nombre || null;
    req.uid = Number(req.user.id);
    if (!req.rol) return res.status(403).json({ error: 'Rol no válido' });
    next();
  } catch {
    res.status(500).json({ error: 'Error verificando permisos' });
  }
}
router.use(cargarRol);
const soloAdmin = (req, res, next) => (req.rol === 'admin' ? next() : res.status(403).json({ error: 'Solo el administrador puede hacer esto' }));

// Carga el reporte de :id y valida que este lado pueda verlo
function conTicket(lado) {
  return async (req, res, next) => {
    if (!idValido(req.params.id)) return res.status(400).json({ error: 'Reporte no válido' });
    try {
      const r = await query(
        `SELECT t.*, u.nombre_completo, u.email
           FROM soporte_tickets t LEFT JOIN usuarios u ON u.id = t.usuario_id
          WHERE t.id = $1`, [req.params.id]);
      const t = r.rows[0];
      if (!t || (lado === 'usuario' && t.usuario_id !== req.uid)) return res.status(404).json({ error: 'No encontramos ese reporte' });
      req.ticket = t;
      req.lado = lado;
      next();
    } catch (e) {
      console.error('soporte · ticket:', e.message);
      res.status(500).json({ error: 'No se pudo leer el reporte' });
    }
  };
}

/* ───────── Formato de salida ───────── */
const ticketSalida = (t) => ({
  id: t.id,
  categoria: t.categoria,
  categoria_texto: CATEGORIAS[t.categoria] || 'Otro',
  descripcion: t.descripcion,
  estado: t.estado,
  prioridad: t.prioridad,
  dispositivo: t.dispositivo,
  creado_en: t.creado_en,
  actualizado_en: t.actualizado_en,
  resuelto_en: t.resuelto_en,
  ...(t.sin_leer != null ? { sin_leer: Number(t.sin_leer) } : {}),
  ...(t.ultimo_mensaje !== undefined ? { ultimo: t.ultimo_creado ? { mensaje: t.ultimo_mensaje, autor: t.ultimo_autor, archivo: !!t.ultimo_archivo, creado_en: t.ultimo_creado } : null } : {}),
  ...(t.nombre_completo !== undefined ? { usuario: { id: t.usuario_id, nombre: t.nombre_completo, email: t.email, rol: t.rol || null } } : {}),
});
const mensajeSalida = (m) => ({
  id: Number(m.id),
  ticket_id: m.ticket_id,
  autor: m.autor,
  autor_nombre: m.autor_nombre || null,
  mensaje: m.mensaje,
  archivo: m.archivo ? { tipo: m.archivo_tipo, nombre: m.archivo_nombre, peso: m.archivo_peso } : null,
  leido: m.leido,
  creado_en: m.creado_en,
});

const ULTIMO = `
  LEFT JOIN LATERAL (
    SELECT m.mensaje AS ultimo_mensaje, m.autor AS ultimo_autor, m.archivo AS ultimo_archivo, m.creado_en AS ultimo_creado
      FROM soporte_mensajes m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1
  ) um ON true`;

/* ───────── Mensajes (comunes a los dos lados) ───────── */
async function insertarMensaje(t, { autor, autorId, mensaje = '', archivo = null }) {
  const r = await query(
    `INSERT INTO soporte_mensajes (ticket_id, autor, autor_id, mensaje, archivo, archivo_tipo, archivo_nombre, archivo_peso)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *, (SELECT nombre_completo FROM usuarios WHERE id = $3) AS autor_nombre`,
    [t.id, autor, autorId, mensaje, archivo?.ruta || null, archivo?.tipo || null, archivo?.nombre || null, archivo?.peso || null]);
  return mensajeSalida(r.rows[0]);
}

// Un reporte resuelto tiene la conversación CERRADA: nadie puede escribir ni adjuntar (solo el admin puede reabrirlo)
const CERRADO = 'Este reporte ya está resuelto y la conversación está cerrada.';
const cerrado = (req, res) => {
  if (req.ticket.estado !== 'resuelto') return false;
  res.status(409).json({ error: CERRADO, estado: 'resuelto' });
  return true;
};

// Después de un mensaje: si el admin responde, "pendiente" pasa a "en revisión"; avisa a los dos lados
async function trasMensaje(req, m) {
  const t = req.ticket;
  const estado = req.lado === 'admin' && t.estado === 'pendiente' ? 'revisado' : t.estado;
  await query(`UPDATE soporte_tickets SET actualizado_en = NOW(), estado = $2::varchar WHERE id = $1`, [t.id, estado]);
  escribiendo.delete(`${t.id}:${req.lado}`);
  avisarTicket(t, 'mensaje', m);
  if (estado !== t.estado) avisarTicket(t, 'ticket', { id: t.id, estado });
}

const escribiendo = new Map(); // `${ticketId}:${lado}` → marca de tiempo

function rutasDeLado(base, lado, ...guardias) {
  const ticket = [...guardias, conTicket(lado)];

  // Ver un reporte con su conversación (marca como leído lo del otro lado)
  router.get(`${base}/:id`, ...ticket, async (req, res) => {
    try {
      const otros = lado === 'usuario' ? ['admin', 'sistema'] : ['usuario'];
      const leidos = await query(
        `UPDATE soporte_mensajes SET leido = true WHERE ticket_id = $1 AND autor = ANY($2) AND NOT leido RETURNING id`,
        [req.ticket.id, otros]);
      if (leidos.rowCount) avisarTicket(req.ticket, 'leido', { ticket_id: req.ticket.id, lado, hasta: Math.max(...leidos.rows.map((x) => Number(x.id))) });
      const m = await query(
        `SELECT m.*, u.nombre_completo AS autor_nombre FROM soporte_mensajes m
           LEFT JOIN usuarios u ON u.id = m.autor_id
          WHERE m.ticket_id = $1 ORDER BY m.id LIMIT 500`, [req.ticket.id]);
      let rol = null;
      if (lado === 'admin') {
        const r = await query('SELECT r.nombre FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.id = $1', [req.ticket.usuario_id]);
        rol = r.rows[0]?.nombre || null;
      }
      res.json({ ticket: ticketSalida({ ...req.ticket, rol }), mensajes: m.rows.map(mensajeSalida) });
    } catch (e) {
      console.error('soporte · ver:', e.message);
      res.status(500).json({ error: 'No se pudo abrir el reporte' });
    }
  });

  // Mensaje de texto
  router.post(`${base}/:id/mensajes`, ...ticket, async (req, res) => {
    if (cerrado(req, res)) return;
    const mensaje = texto(req.body?.mensaje);
    if (!mensaje) return res.status(400).json({ error: 'Escribe un mensaje' });
    if (mensaje.length > MSG_MAX) return res.status(400).json({ error: `El mensaje no puede pasar de ${MSG_MAX} caracteres` });
    if (excedeLimite(req.uid)) return res.status(429).json({ error: 'Vas muy rápido. Espera un momento antes de enviar otro mensaje.' });
    try {
      const m = await insertarMensaje(req.ticket, { autor: lado, autorId: req.uid, mensaje });
      await trasMensaje(req, m);
      res.status(201).json({ mensaje: m });
    } catch (e) {
      console.error('soporte · mensaje:', e.message);
      res.status(500).json({ error: 'No se pudo enviar el mensaje' });
    }
  });

  // Adjunto (cuerpo binario). Texto opcional en X-Texto y nombre en X-Nombre (codificados con encodeURIComponent)
  router.post(`${base}/:id/adjunto`,
    express.raw({ type: () => true, limit: VIDEO_MAX }), // el tope por tipo se revisa abajo
    ...ticket,
    async (req, res) => {
      if (cerrado(req, res)) return;
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'No llegó ningún archivo' });
      const tipo = detectarTipo(buf);
      if (!tipo) return res.status(415).json({ error: 'Solo se pueden enviar fotos (JPG, PNG, WEBP, GIF), PDF o videos (MP4, WEBM, MOV)' });
      if (buf.length > maximoDe(tipo)) {
        return res.status(413).json({ error: esVideo(tipo) ? 'El video pesa más de 25 MB' : 'La foto o el PDF pesa más de 20 MB' });
      }
      if (excedeLimite(req.uid)) return res.status(429).json({ error: 'Vas muy rápido. Espera un momento antes de enviar otro archivo.' });
      const mensaje = encabezado(req, 'X-Texto', MSG_MAX);
      const nombre = encabezado(req, 'X-Nombre', 150).replace(/[\\/]/g, '_') || `archivo.${TIPOS[tipo]}`;
      const guardado = `${crypto.randomBytes(16).toString('hex')}.${TIPOS[tipo]}`;
      try {
        await fs.promises.mkdir(CARPETA, { recursive: true });
        await fs.promises.writeFile(path.join(CARPETA, guardado), buf, { flag: 'wx' });
        const m = await insertarMensaje(req.ticket, { autor: lado, autorId: req.uid, mensaje, archivo: { ruta: guardado, tipo, nombre, peso: buf.length } });
        await trasMensaje(req, m);
        res.status(201).json({ mensaje: m });
      } catch (e) {
        console.error('soporte · adjunto:', e.message);
        fs.promises.unlink(path.join(CARPETA, guardado)).catch(() => {});
        res.status(500).json({ error: 'No se pudo guardar el archivo' });
      }
    });

  // "Escribiendo…" (el cliente lo manda como mucho cada 2-3 s mientras teclea)
  router.post(`${base}/:id/escribiendo`, ...ticket, (req, res) => {
    const clave = `${req.ticket.id}:${lado}`;
    const ahora = Date.now();
    if (req.ticket.estado !== 'resuelto' && ahora - (escribiendo.get(clave) || 0) > 1500) {
      escribiendo.set(clave, ahora);
      const destino = lado === 'usuario' ? { admins: true } : { usuarioId: req.ticket.usuario_id };
      emitir('escribiendo', { ticket_id: req.ticket.id, lado, por_ms: ESCRIBE_MS }, destino);
    }
    res.sendStatus(204);
  });
}

/* ───────── Lado de quien reporta ───────── */
router.get('/categorias', (req, res) => res.json({ categorias: CATEGORIAS, estados: ESTADO_TEXTO, limites: { DESC_MIN, DESC_MAX, MSG_MAX, ARCHIVO_MAX, VIDEO_MAX, ABIERTOS_MAX } }));

router.get('/mios', async (req, res) => {
  try {
    const r = await query(
      `SELECT t.*, um.*,
              (SELECT COUNT(*) FROM soporte_mensajes m WHERE m.ticket_id = t.id AND m.autor <> 'usuario' AND NOT m.leido) AS sin_leer
         FROM soporte_tickets t ${ULTIMO}
        WHERE t.usuario_id = $1
        ORDER BY t.actualizado_en DESC LIMIT 50`, [req.uid]);
    res.json({ tickets: r.rows.map(ticketSalida) });
  } catch (e) {
    console.error('soporte · mios:', e.message);
    res.status(500).json({ error: 'No se pudieron cargar tus reportes' });
  }
});

router.post('/tickets', async (req, res) => {
  const categoria = String(req.body?.categoria || '');
  const descripcion = texto(req.body?.descripcion);
  if (!CATEGORIAS[categoria]) return res.status(400).json({ error: 'Elige de qué trata el problema' });
  if (descripcion.length < DESC_MIN) return res.status(400).json({ error: `Cuéntanos un poco más (mínimo ${DESC_MIN} caracteres)` });
  if (descripcion.length > DESC_MAX) return res.status(400).json({ error: `La descripción no puede pasar de ${DESC_MAX} caracteres` });
  try {
    const abiertos = await query(`SELECT COUNT(*)::int AS n FROM soporte_tickets WHERE usuario_id = $1 AND estado <> 'resuelto'`, [req.uid]);
    if (abiertos.rows[0].n >= ABIERTOS_MAX) {
      return res.status(429).json({ error: `Ya tienes ${ABIERTOS_MAX} reportes sin resolver. Escribe en alguno de ellos o espera a que se resuelvan.` });
    }
    const r = await query(
      `INSERT INTO soporte_tickets (usuario_id, categoria, descripcion, dispositivo) VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.uid, categoria, descripcion, dispositivo(req.get('user-agent'))]);
    const t = r.rows[0];
    registrarActividad(req.uid, 'soporte_reporte', { ticket_id: t.id, categoria });
    emitir('ticket', { id: t.id, nuevo: true }, { usuarioId: req.uid, admins: true });
    res.status(201).json({ ticket: ticketSalida(t) });
  } catch (e) {
    console.error('soporte · crear:', e.message);
    res.status(500).json({ error: 'No se pudo enviar el reporte' });
  }
});

/* ───────── Lado del administrador ───────── */
router.get('/admin/tickets', soloAdmin, async (req, res) => {
  const estado = ESTADOS.includes(req.query.estado) ? req.query.estado : null;
  const q = texto(String(req.query.q || '')).slice(0, 80);
  try {
    const params = [];
    const filtros = [];
    if (estado) { params.push(estado); filtros.push(`t.estado = $${params.length}`); }
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const p = `$${params.length}`;
      filtros.push(`(u.nombre_completo ILIKE ${p} OR u.email ILIKE ${p} OR t.descripcion ILIKE ${p} OR t.categoria ILIKE ${p} OR ('#' || t.id::text) ILIKE ${p})`);
    }
    const r = await query(
      `SELECT t.*, um.*, u.nombre_completo, u.email, ro.nombre AS rol,
              (SELECT COUNT(*) FROM soporte_mensajes m WHERE m.ticket_id = t.id AND m.autor = 'usuario' AND NOT m.leido) AS sin_leer
         FROM soporte_tickets t
         LEFT JOIN usuarios u ON u.id = t.usuario_id
         LEFT JOIN roles ro ON ro.id = u.rol_id
         ${ULTIMO}
        ${filtros.length ? `WHERE ${filtros.join(' AND ')}` : ''}
        ORDER BY (t.estado = 'resuelto'), CASE t.prioridad WHEN 'alta' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.actualizado_en DESC
        LIMIT 200`, params);
    const c = await query(
      `SELECT estado, COUNT(*)::int AS n,
              SUM((SELECT COUNT(*) FROM soporte_mensajes m WHERE m.ticket_id = t.id AND m.autor = 'usuario' AND NOT m.leido))::int AS sin_leer
         FROM soporte_tickets t GROUP BY estado`);
    const conteos = { pendiente: 0, revisado: 0, resuelto: 0, sin_leer: 0 };
    c.rows.forEach((x) => { conteos[x.estado] = x.n; conteos.sin_leer += x.sin_leer || 0; });
    res.json({ tickets: r.rows.map(ticketSalida), conteos });
  } catch (e) {
    console.error('soporte · admin lista:', e.message);
    res.status(500).json({ error: 'No se pudieron cargar los reportes' });
  }
});

// Cambiar estado y/o prioridad
router.patch('/admin/tickets/:id', soloAdmin, conTicket('admin'), async (req, res) => {
  const t = req.ticket;
  const estado = req.body?.estado;
  const prioridad = req.body?.prioridad;
  if (estado !== undefined && !ESTADOS.includes(estado)) return res.status(400).json({ error: 'Estado no válido' });
  if (prioridad !== undefined && !PRIORIDADES.includes(prioridad)) return res.status(400).json({ error: 'Prioridad no válida' });
  if (estado === undefined && prioridad === undefined) return res.status(400).json({ error: 'No hay nada que cambiar' });
  try {
    const nuevoEstado = estado ?? t.estado;
    const nuevaPrioridad = prioridad ?? t.prioridad;
    await query(
      `UPDATE soporte_tickets SET estado = $2::varchar, prioridad = $3::varchar, actualizado_en = NOW(),
              resuelto_en = CASE WHEN $2::varchar = 'resuelto' THEN COALESCE(resuelto_en, NOW()) ELSE NULL END
        WHERE id = $1`, [t.id, nuevoEstado, nuevaPrioridad]);
    if (nuevoEstado !== t.estado) {
      const aviso = nuevoEstado === 'resuelto' ? 'Reporte resuelto · conversación cerrada'
        : t.estado === 'resuelto' ? 'El administrador reabrió el reporte'
        : `Estado: ${ESTADO_TEXTO[nuevoEstado]}`;
      const m = await insertarMensaje(t, { autor: 'sistema', autorId: req.uid, mensaje: aviso });
      avisarTicket(t, 'mensaje', m);
    }
    avisarTicket(t, 'ticket', { id: t.id, estado: nuevoEstado, prioridad: nuevaPrioridad });
    res.json({ ok: true, estado: nuevoEstado, prioridad: nuevaPrioridad });
  } catch (e) {
    console.error('soporte · cambiar:', e.message);
    res.status(500).json({ error: 'No se pudo actualizar el reporte' });
  }
});

router.delete('/admin/tickets/:id', soloAdmin, conTicket('admin'), async (req, res) => {
  try {
    const a = await query('SELECT archivo FROM soporte_mensajes WHERE ticket_id = $1 AND archivo IS NOT NULL', [req.ticket.id]);
    await query('DELETE FROM soporte_tickets WHERE id = $1', [req.ticket.id]);
    a.rows.forEach(({ archivo }) => {
      if (GUARDADO_VALIDO.test(archivo)) fs.promises.unlink(path.join(CARPETA, archivo)).catch(() => {});
    });
    avisarTicket(req.ticket, 'ticket', { id: req.ticket.id, eliminado: true });
    res.json({ ok: true });
  } catch (e) {
    console.error('soporte · eliminar:', e.message);
    res.status(500).json({ error: 'No se pudo eliminar el reporte' });
  }
});

// CSV (con BOM para Excel y protección contra fórmulas)
router.get('/admin/exportar.csv', soloAdmin, async (req, res) => {
  const celda = (v) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  try {
    const r = await query(
      `SELECT t.id, t.creado_en, u.nombre_completo, u.email, ro.nombre AS rol, t.categoria, t.estado, t.prioridad,
              t.dispositivo, t.descripcion, t.resuelto_en,
              (SELECT COUNT(*) FROM soporte_mensajes m WHERE m.ticket_id = t.id AND m.autor <> 'sistema') AS mensajes
         FROM soporte_tickets t
         LEFT JOIN usuarios u ON u.id = t.usuario_id
         LEFT JOIN roles ro ON ro.id = u.rol_id
        ORDER BY t.id DESC`);
    const filas = [['Folio', 'Fecha', 'Nombre', 'Correo', 'Rol', 'Categoría', 'Estado', 'Prioridad', 'Dispositivo', 'Descripción', 'Resuelto', 'Mensajes']]
      .concat(r.rows.map((x) => [`#${x.id}`, x.creado_en?.toISOString(), x.nombre_completo, x.email, x.rol, CATEGORIAS[x.categoria] || x.categoria,
        ESTADO_TEXTO[x.estado], x.prioridad, x.dispositivo, x.descripcion, x.resuelto_en?.toISOString() || '', x.mensajes]));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="soporte-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send('﻿' + filas.map((f) => f.map(celda).join(',')).join('\r\n'));
  } catch (e) {
    console.error('soporte · csv:', e.message);
    res.status(500).json({ error: 'No se pudo exportar' });
  }
});

/* ───────── Rutas con los dos lados ───────── */
rutasDeLado('/tickets', 'usuario');
rutasDeLado('/admin/tickets', 'admin', soloAdmin);

// Archivo adjunto: solo para quien reportó o el admin
router.get('/archivo/:id', async (req, res) => {
  if (!idValido(req.params.id)) return res.sendStatus(400);
  try {
    const r = await query(
      `SELECT m.archivo, m.archivo_tipo, m.archivo_nombre, t.usuario_id
         FROM soporte_mensajes m JOIN soporte_tickets t ON t.id = m.ticket_id
        WHERE m.id = $1 AND m.archivo IS NOT NULL`, [req.params.id]);
    const a = r.rows[0];
    if (!a || (req.rol !== 'admin' && a.usuario_id !== req.uid)) return res.sendStatus(404);
    if (!GUARDADO_VALIDO.test(a.archivo)) return res.sendStatus(404);
    res.setHeader('Content-Type', a.archivo_tipo);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(a.archivo_nombre || 'archivo')}`);
    res.sendFile(path.join(CARPETA, a.archivo), (err) => { if (err && !res.headersSent) res.sendStatus(404); });
  } catch (e) {
    console.error('soporte · archivo:', e.message);
    res.sendStatus(500);
  }
});

// Tiempo real
router.get('/stream', (req, res) => {
  const propios = [...clientes].filter((c) => c.usuarioId === req.uid);
  if (propios.length >= STREAMS_POR_USUARIO) { try { propios[0].res.end(); } catch { /* ya cerrado */ } clientes.delete(propios[0]); }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 4000\nevent: hola\ndata: {}\n\n');
  const cliente = { res, usuarioId: req.uid, admin: req.rol === 'admin' };
  clientes.add(cliente);
  const latido = setInterval(() => { try { res.write(': latido\n\n'); } catch { /* cerrado */ } }, 25_000);
  req.on('close', () => { clearInterval(latido); clientes.delete(cliente); });
});

// Errores del cuerpo binario (archivo muy grande)
router.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo pesa más de 25 MB' });
  next(err);
});

export default router;
