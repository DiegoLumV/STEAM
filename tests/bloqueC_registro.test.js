// Bloque C · Bug 7 (registro con edad, género y carrera opcionales), lado servidor.
// Monta el router REAL de server/routes/auth.js en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/bloqueC_registro.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios c7_*@example.test. Nunca crea ni elimina tablas.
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

let pool, server, base;
let verificada = false;
let n = 0;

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

  const express = (await import('express')).default;
  const auth = (await import('../server/routes/auth.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/auth', auth);              // mismo montaje que server/index.js
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    await pool.query(`DELETE FROM usuarios WHERE email LIKE $1`, [`c7_${SUFIJO}_%@example.test`]);
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'c7_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

async function registrar(extra = {}) {
  const email = `c7_${SUFIJO}_${++n}@example.test`;
  const r = await fetch(`${base}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre_completo: 'Prueba bug siete', email, password: 'contraseña-larga-1', rol: 'alumno', ...extra }),
  });
  let json = null;
  try { json = await r.json(); } catch { /* vacío */ }
  return { status: r.status, json, email };
}
const fila = async (email) =>
  (await pool.query('SELECT edad, genero, carrera FROM usuarios WHERE email = $1', [email])).rows[0];

test('B7 · el registro guarda edad, género y carrera cuando se mandan', { skip: OMITIR }, async () => {
  const r = await registrar({ edad: 21, genero: 'Femenino', carrera: 'Ingeniería en Tecnologías de la Información' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.deepEqual(await fila(r.email), { edad: 21, genero: 'Femenino', carrera: 'Ingeniería en Tecnologías de la Información' });
});

test('B7 · la edad llega como texto «19» (así la manda un <input>) y se guarda como número', { skip: OMITIR }, async () => {
  const r = await registrar({ edad: '19', genero: '  Masculino  ', carrera: '  Mecatrónica  ' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.deepEqual(await fila(r.email), { edad: 19, genero: 'Masculino', carrera: 'Mecatrónica' });
});

test('B7 · los tres campos siguen siendo OPCIONALES: sin ellos el registro se crea con NULL', { skip: OMITIR }, async () => {
  const r = await registrar();
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.deepEqual(await fila(r.email), { edad: null, genero: null, carrera: null });
});

test('B7 · cadenas vacías (campo del formulario sin llenar) se guardan como NULL', { skip: OMITIR }, async () => {
  const r = await registrar({ edad: '', genero: '', carrera: '   ' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.deepEqual(await fila(r.email), { edad: null, genero: null, carrera: null });
});

test('B7 · edad fuera de 5–120 o no numérica → 400 y NO se crea la cuenta', { skip: OMITIR }, async () => {
  for (const edad of [4, 121, -3, 'abc', '12.5', 20.5, {}]) {
    const r = await registrar({ edad });
    assert.equal(r.status, 400, `edad ${JSON.stringify(edad)} → ${r.status} ${JSON.stringify(r.json)}`);
    assert.match(r.json.error, /edad/i);
    assert.equal(await fila(r.email), undefined, `la cuenta con edad ${JSON.stringify(edad)} no debía crearse`);
  }
});

test('B7 · género de más de 50 caracteres, o carrera de más de 150 → 400 y NO se crea la cuenta', { skip: OMITIR }, async () => {
  const g = await registrar({ genero: 'x'.repeat(51) });
  assert.equal(g.status, 400, JSON.stringify(g.json));
  assert.match(g.json.error, /género/i);
  assert.equal(await fila(g.email), undefined);

  const c = await registrar({ carrera: 'y'.repeat(151) });
  assert.equal(c.status, 400, JSON.stringify(c.json));
  assert.match(c.json.error, /carrera/i);
  assert.equal(await fila(c.email), undefined);
});

test('B7 · género o carrera que no son texto → 400', { skip: OMITIR }, async () => {
  for (const extra of [{ genero: 5 }, { genero: ['M'] }, { carrera: 42 }, { carrera: { a: 1 } }]) {
    const r = await registrar(extra);
    assert.equal(r.status, 400, `${JSON.stringify(extra)} → ${r.status} ${JSON.stringify(r.json)}`);
    assert.equal(await fila(r.email), undefined);
  }
});

test('B7 · el registro de un maestro también acepta los datos opcionales y sigue sin permitir admin', { skip: OMITIR }, async () => {
  const m = await registrar({ rol: 'maestro', edad: 40, carrera: 'Docencia' });
  assert.equal(m.status, 201, JSON.stringify(m.json));
  assert.deepEqual(await fila(m.email), { edad: 40, genero: null, carrera: 'Docencia' });

  const a = await registrar({ rol: 'admin', edad: 30 });
  assert.equal(a.status, 403, JSON.stringify(a.json));
  assert.equal(await fila(a.email), undefined);
});
