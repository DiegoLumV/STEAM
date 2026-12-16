import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

// Cargar variables de entorno
dotenv.config();

import pool, { query } from './db.js';
import { aplicarMigraciones } from './migraciones.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import telemetriaRoutes from './routes/telemetria.js';
import evaluacionRoutes from './routes/evaluacion.js';
import guardadoRoutes, { beaconRouter } from './routes/guardado.js';
import cuestionarioRoutes from './routes/cuestionario.js';
import maestroRoutes from './routes/maestro.js';
import alumnoRoutes from './routes/alumno.js';
import progresoRoutes from './routes/progreso.js';
import proyectosRoutes from './routes/proyectos.js';

import { cabecerasSeguridad, manejadorHealth, noEncontrado, manejadorErrores } from './seguridad.js';
import presenciaRoutes from './routes/presencia.js';
import tiempoRoutes, { cierreSesionRouter } from './routes/tiempo.js';
import soporteRoutes from './routes/soporte.js';
import { ajustesPublicos, middlewareMantenimiento } from './ajustesSistema.js';

const app = express();
app.disable('x-powered-by');   // Bug 39: Express no anuncia su nombre en ninguna respuesta (cabecerasSeguridad lo repite por si acaso)
const PORT = process.env.PORT || 3001;

/* ── Middleware global ── */
app.use(cabecerasSeguridad);   // primero: CSP, X-Frame-Options y nosniff en TODAS las respuestas
app.use(cors({
  origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
}));
// La foto de perfil (data URL de hasta 1 MB, ~1,4 MB en base64) no cabe en el tope por defecto de 100 KB de express.json():
// solo esta ruta admite más. Va ANTES del analizador general, que se salta lo que ya está leído.
app.use('/api/auth/foto', express.json({ limit: '2mb' }));
app.use(express.json());

/* ── Health check (solo estado: sin hora de la base ni mensajes de error) ── */
app.get('/api/health', manejadorHealth(pool));

/* ── Configuración pública (sin secretos) ──
   Con los ajustes de la plataforma (Configuración del admin · server/ajustesSistema.js). Si el admin desactiva Google,
   no se manda el Client ID y la portada oculta sola los botones de Google (scripts/autenticacion.js). */
app.get('/api/config', async (req, res) => {
  const ajustes = await ajustesPublicos();
  res.set('Cache-Control', 'no-store');
  res.json({
    googleClientId: ajustes.googleHabilitado ? (process.env.GOOGLE_CLIENT_ID || '') : '',
    ...ajustes,
  });
});

/* ── Modo mantenimiento (solo administradores usan la API; salud, config e inicio de sesión siempre responden) ── */
app.use(middlewareMantenimiento(process.env.JWT_SECRET));

/* ── Rutas API ── */
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/presencia', presenciaRoutes); // quién está en línea (en memoria, sin BD)
app.use('/api/tiempo', tiempoRoutes);       // tiempo en teoría y en simulador (maestro del alumno y admin)
app.use('/api/sesion/cierre', cierreSesionRouter);   // cierra la última sesión abierta del simulador sin sesion_id (antes de /api: acepta el token en el cuerpo)
app.use('/api/soporte', soporteRoutes);     // soporte técnico: reportes, chat en tiempo real (SSE) y adjuntos
// Antes que los routers con router.use(verifyToken): la portada GET /api/proyectos/:id/imagen es pública
app.use('/api', proyectosRoutes);
app.use('/api', beaconRouter);
app.use('/api', telemetriaRoutes);
app.use('/api', evaluacionRoutes);
app.use('/api', guardadoRoutes);
app.use('/api', cuestionarioRoutes);
app.use('/api/maestro', maestroRoutes);
app.use('/api/alumno', alumnoRoutes);
app.use('/api', progresoRoutes);

/* ── Rutas inexistentes y errores: respuestas JSON genéricas, con las cabeceras de seguridad ── */
app.use(noEncontrado);
app.use(manejadorErrores);

/* ── Arrancar servidor ── */
try {
  await aplicarMigraciones(query);
} catch (e) {
  console.error('El servidor NO arrancó: hay una migración pendiente con error. Corrígela y reinicia.');
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`\n CasaSTEAM API corriendo en http://localhost:${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/api/health\n`);
});
