// Decisión A (9 dic) · D1 conectado — de punta a punta: navegador real → proxy de Vite → servidor REAL → base de datos TEMPORAL.
//   «abrir sandbox.html, cerrar la pestaña y verificar que sesiones_simulacion tiene fecha_fin después de unos segundos»
//
//   Necesita Vite escuchando (lo arranca playwright.config.js o `npm run dev`) y que el puerto 3001 (destino del proxy de /api) esté libre:
//   esta prueba levanta en él los routers REALES de telemetría y del cierre, igual montados que en server/index.js, sobre la base temporal.
//
//   cd <directorio SIN .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock npx playwright test -c /ruta/al/proyecto/playwright.config.js tests/cierre_simulador_e2e.spec.js
//
//   Sin STEAM_TEST_PG_SOCKET se omite. Solo crea y borra usuarios ce2e_*@example.test (sus sesiones caen por ON DELETE CASCADE). Nunca elimina tablas.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOCKET = process.env.STEAM_TEST_PG_SOCKET;
const SOCKET_AUTORIZADO = '/var/tmp/steam_pg_f2/sock';
const SECRETO = randomBytes(32).toString('hex');
const SUFIJO = `${process.pid}_${Date.now()}`;

test.skip(!SOCKET, 'define STEAM_TEST_PG_SOCKET para ejecutar la prueba de punta a punta con la base temporal');
test.describe.configure({ mode: 'serial' });

let pool, jwt, servidor;
let verificada = false;
const creados = [];

test.beforeAll(async () => {
  if (!SOCKET) return;
  if (SOCKET !== SOCKET_AUTORIZADO) throw new Error(`Socket no autorizado: ${SOCKET}`);
  if (fs.existsSync(path.join(process.cwd(), '.env'))) throw new Error('Hay un .env en el directorio de trabajo: ejecuta desde un directorio sin .env');

  Object.assign(process.env, { DB_HOST: SOCKET, DB_PORT: '54329', DB_NAME: 'steam_tmp_fase2', DB_USER: 'postgres', JWT_SECRET: SECRETO });
  delete process.env.DB_PASSWORD;

  pool = (await import(path.join(RAIZ, 'server', 'db.js') + '')).default;
  const { rows: [id] } = await pool.query(
    `SELECT current_database() AS db, current_setting('port') AS port, current_setting('data_directory') AS dir, current_setting('listen_addresses') AS la`);
  if (id.db !== 'steam_tmp_fase2' || id.port !== '54329' || id.dir !== '/var/tmp/steam_pg_f2/data' || id.la !== '')
    throw new Error('BASE INCORRECTA, se aborta sin escribir: ' + JSON.stringify(id));
  verificada = true;

  const { aplicarMigraciones } = await import(path.join(RAIZ, 'server', 'migraciones.js') + '');
  await aplicarMigraciones((sql, params) => pool.query(sql, params), () => {});

  jwt = (await import('jsonwebtoken')).default;
  const { cierreSesionRouter } = await import(path.join(RAIZ, 'server', 'routes', 'tiempo.js') + '');
  const telemetria = (await import(path.join(RAIZ, 'server', 'routes', 'telemetria.js') + '')).default;
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.get('/api/guardado', (req, res) => res.status(404).json({ error: 'Sin guardado previo' }));   // el guardado de la casa no es lo que se prueba
  app.use('/api/guardado', (req, res) => res.status(204).end());
  app.use('/api/sesion/cierre', cierreSesionRouter);     // mismo orden que server/index.js
  app.use('/api', telemetria);
  servidor = await new Promise((res, rej) => { const s = app.listen(3001, '127.0.0.1', () => res(s)); s.on('error', rej); });
});

test.afterAll(async () => {
  try {
    if (verificada && creados.length) await pool.query(`DELETE FROM usuarios WHERE id = ANY($1)`, [creados]);
    if (verificada) {
      const { rows: [r] } = await pool.query(`SELECT count(*) AS restantes FROM usuarios WHERE email LIKE 'ce2e_%@example.test'`);
      console.log('limpieza: restantes de prueba ->', JSON.stringify(r));
    }
  } finally {
    if (servidor) await new Promise(res => { servidor.closeAllConnections?.(); servidor.close(res); });
    if (pool) await pool.end();
  }
});

async function crearUsuario() {
  const email = `ce2e_${SUFIJO}@example.test`;
  const { rows: [u] } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id) SELECT $1, $2, NULL, id FROM roles WHERE nombre = 'alumno' RETURNING id, rol_id`,
    ['Prueba extremo a extremo', email]);
  creados.push(u.id);
  const token = jwt.sign({ id: u.id, nombre_completo: 'Prueba extremo a extremo', email, rol_id: u.rol_id, rol_nombre: 'alumno' }, SECRETO, { expiresIn: '1h' });
  return { id: u.id, token };
}
const sesiones = async id => (await pool.query(
  `SELECT id, fecha_inicio, fecha_fin, EXTRACT(EPOCH FROM (fecha_fin - fecha_inicio)) AS segundos FROM sesiones_simulacion WHERE usuario_id = $1 ORDER BY id`, [id])).rows;

test('E2E · abrir el simulador y cerrar la pestaña deja fecha_fin en sesiones_simulacion', async ({ page }) => {
  test.setTimeout(150_000);
  const u = await crearUsuario();
  await page.addInitScript(([t, id]) => { localStorage.setItem('token', t); localStorage.setItem('tutorial_completado_' + id, 'true'); }, [u.token, u.id]);   // sin el tutorial guiado encima
  // Sin page.route: interceptar peticiones haría que Playwright retenga el aviso de cierre cuando la pestaña muere y se perdería.
  // Todo (/api/sesion, /api/telemetria, /api/sesion/cierre) llega al servidor real por el proxy de Vite; el guardado de la casa, que no se prueba aquí, se contesta en el servidor de la prueba.
  await page.goto('/sandbox.html?proyecto=1&steamTest=1');

  // 1) el simulador abre su sesión de telemetría: una fila con fecha_fin NULL
  await expect.poll(async () => (await sesiones(u.id)).length, { timeout: 90_000, intervals: [500] }).toBeGreaterThanOrEqual(1);
  const antes = await sesiones(u.id);
  expect(antes[antes.length - 1].fecha_fin).toBeNull();
  await page.waitForTimeout(2500);               // que dure unos segundos

  // Quien jugó deja eventos de telemetría sin enviar (se mandan cada 10 s): aquí uno, al cambiar Día/Noche.
  // Con eventos pendientes, el cierre propio de telemetria.js (flush y luego PUT /fin con fetch) se pierde porque la pestaña muere antes.
  await page.waitForFunction(() => { const l = document.getElementById('loading'); return !!window.__steamTest && l && getComputedStyle(l).display === 'none'; }, null, { timeout: 90_000 });
  await page.locator('#btnNight').click({ timeout: 10_000 });

  // 2) se cierra la pestaña (con los avisos de salida, como cuando la cierra una persona)
  await page.close({ runBeforeUnload: true });

  // 3) «después de unos segundos» la fila tiene fecha_fin
  await expect.poll(async () => (await sesiones(u.id)).filter(s => s.fecha_fin).length, { timeout: 15_000, intervals: [500] }).toBeGreaterThanOrEqual(1);
  const despues = await sesiones(u.id);
  const cerrada = despues[despues.length - 1];
  expect(cerrada.fecha_fin).not.toBeNull();
  expect(Number(cerrada.segundos)).toBeGreaterThanOrEqual(2);          // duró lo que estuvo abierto, no cero
  expect(Number(cerrada.segundos)).toBeLessThan(150);
  console.log(`sesión ${cerrada.id}: fecha_fin escrita, duración ${Math.round(Number(cerrada.segundos))} s`);
});
