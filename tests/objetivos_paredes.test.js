// Actividad 11 (14 dic 2026): el objetivo «Paredes» del alumno (5 paredes) ahora cuenta las tres clases de pared que construye el simulador:
// block, madera y LÁMINA. Antes ignoraba `wall_lamina` (limitación documentada en docs/F0_cierre.md y CONTEXTO_PROYECTO.md §«Datos / lógica» 6),
// así que un alumno que construía sus paredes de lámina veía «0 de 5» aunque las tuviera todas.
// Monta el router REAL del alumno en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/objetivos_paredes.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios ob_*@example.test (sus guardados caen por ON DELETE CASCADE).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const SOCKET = process.env.STEAM_TEST_PG_SOCKET;
const OMITIR = SOCKET ? false : 'define STEAM_TEST_PG_SOCKET para ejecutar las pruebas HTTP con la base temporal';
const SOCKET_AUTORIZADO = '/var/tmp/steam_pg_f2/sock';
const SECRETO = randomBytes(32).toString('hex');
const SUFIJO = `${process.pid}_${Date.now()}`;

let pool, jwt, server, base, proyectoId;
let contador = 0;
let verificada = false;
const creados = [];

before(async () => {
  if (OMITIR) return;
  if (SOCKET !== SOCKET_AUTORIZADO) throw new Error(`Socket no autorizado: ${SOCKET}`);
  if (fs.existsSync(path.join(process.cwd(), '.env')))
    throw new Error('Hay un .env en el directorio de trabajo: ejecuta desde un directorio sin .env');

  Object.assign(process.env, { DB_HOST: SOCKET, DB_PORT: '54329', DB_NAME: 'steam_tmp_fase2', DB_USER: 'postgres', JWT_SECRET: SECRETO });
  delete process.env.DB_PASSWORD;

  pool = (await import('../server/db.js')).default;
  const { rows: [id] } = await pool.query(
    `SELECT current_database() AS db, current_setting('port') AS port, current_setting('data_directory') AS dir, current_setting('listen_addresses') AS la`);
  if (id.db !== 'steam_tmp_fase2' || id.port !== '54329' || id.dir !== '/var/tmp/steam_pg_f2/data' || id.la !== '')
    throw new Error('BASE INCORRECTA, se aborta sin escribir: ' + JSON.stringify(id));
  verificada = true;

  jwt = (await import('jsonwebtoken')).default;
  const express = (await import('express')).default;
  const alumno = (await import('../server/routes/alumno.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/alumno', alumno);          // mismo montaje que server/index.js
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  proyectoId = (await pool.query(`SELECT id FROM proyectos ORDER BY id LIMIT 1`)).rows[0].id;
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    if (creados.length) await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [creados]);   // los guardados se van en cascada
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'ob_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

/** Crea un alumno con un guardado que tiene `tipos` como objetos de la escena y devuelve sus objetivos (panel general y del proyecto). */
async function objetivosCon(tipos) {
  const email = `ob_${SUFIJO}_${++contador}@example.test`;
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
     SELECT 'Prueba objetivos', $1, 'x', id FROM roles WHERE nombre = 'alumno' RETURNING id, rol_id`, [email]);
  creados.push(rows[0].id);
  const token = jwt.sign({ id: rows[0].id, nombre_completo: 'Prueba objetivos', email, rol_id: rows[0].rol_id, rol_nombre: 'alumno' }, SECRETO);
  await pool.query(
    `INSERT INTO proyecto_guardados (usuario_id, proyecto_id, slot, schema_version, estado, progreso) VALUES ($1, $2, 1, 2, $3, '{}'::jsonb)`,
    [rows[0].id, proyectoId, { objetos: tipos.map((type, i) => ({ id: i + 1, type })) }]);
  const headers = { Authorization: `Bearer ${token}` };
  const general = await (await fetch(`${base}/alumno/dashboard`, { headers })).json();
  const proyecto = await (await fetch(`${base}/alumno/proyectos/${proyectoId}/dashboard`, { headers })).json();
  return {
    paredes: proyecto.objetivos.find(o => o.clave === 'paredes'),
    completos: general.proyectos.find(p => p.id === proyectoId).objetivos_completos,
    completosProyecto: proyecto.progreso.objetivos_completos,
  };
}
const n = (tipo, cuantas) => Array(cuantas).fill(tipo);

test('O1 · cinco paredes de lámina completan el objetivo «Paredes»', { skip: OMITIR }, async () => {
  const r = await objetivosCon(n('wall_lamina', 5));
  assert.equal(r.paredes.actual, 5);
  assert.equal(r.paredes.completo, true);
});

test('O2 · block, madera y lámina suman juntas hacia las 5 paredes', { skip: OMITIR }, async () => {
  const r = await objetivosCon([...n('wall_block', 2), ...n('wall_madera', 2), ...n('wall_lamina', 1)]);
  assert.equal(r.paredes.actual, 5);
  assert.equal(r.paredes.completo, true);
});

test('O3 · cuatro paredes siguen sin completar el objetivo (el mínimo no cambia)', { skip: OMITIR }, async () => {
  const r = await objetivosCon([...n('wall_block', 1), ...n('wall_madera', 1), ...n('wall_lamina', 2)]);
  assert.equal(r.paredes.actual, 4);
  assert.equal(r.paredes.completo, false);
});

test('O4 · puertas, ventanas, pisos y techos no cuentan como paredes', { skip: OMITIR }, async () => {
  const r = await objetivosCon([...n('puerta', 2), ...n('ventana', 3), 'floor_vitropiso', 'roof', 'wall_lamina']);
  assert.equal(r.paredes.actual, 1);
});

test('O5 · con 5 paredes (de lámina), 2 puertas y 3 ventanas los tres objetivos quedan completos en el panel general y en el del proyecto', { skip: OMITIR }, async () => {
  const r = await objetivosCon([...n('wall_lamina', 5), ...n('puerta', 2), ...n('ventana', 3)]);
  assert.equal(r.completos, 3);
  assert.equal(r.completosProyecto, 3);
});
