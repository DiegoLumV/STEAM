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

const app = express();
app.disable('x-powered-by');   // Bug 39: Express no anuncia su nombre en ninguna respuesta (cabecerasSeguridad lo repite por si acaso)
const PORT = process.env.PORT || 3001;

/* ── Middleware global ── */
app.use(cabecerasSeguridad);   // primero: CSP, X-Frame-Options y nosniff en TODAS las respuestas
app.use(cors({
  origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
}));
app.use(express.json());

/* ── Health check (solo estado: sin hora de la base ni mensajes de error) ── */
app.get('/api/health', manejadorHealth(pool));

/* ── Configuración pública (sin secretos) ── */
app.get('/api/config', (req, res) => {
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  });
});

/* ── Rutas API ── */
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', beaconRouter);
app.use('/api', telemetriaRoutes);
app.use('/api', evaluacionRoutes);
app.use('/api', guardadoRoutes);
app.use('/api', cuestionarioRoutes);
app.use('/api/maestro', maestroRoutes);
app.use('/api/alumno', alumnoRoutes);
app.use('/api', progresoRoutes);
app.use('/api', proyectosRoutes);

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