// Bloque 4 del PDF de testers (4 dic 2026): lo que el servidor guarda de verdad en la BD.
//   Bug 13  POST /api/auth/google/completar-registro → edad y género escritos a mano se validan y se guardan (ganan a lo que diga Google)
//   Bug 14  POST /api/auth/register y /google/completar-registro → el rol elegido (alumno | maestro) queda en la BD; admin nunca
// Monta los routers REALES en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/bloque4_servidor.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios b4_*@example.test. Nunca crea ni elimina tablas.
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

let pool, jwt, server, base;
let verificada = false;
let contador = 0;
const correo = (etiqueta) => `b4_${SUFIJO}_${etiqueta}_${++contador}@example.test`;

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
    const { rows } = await pool.query(`SELECT id FROM usuarios WHERE email LIKE $1`, [`b4_${SUFIJO}_%@example.test`]);
    const ids = rows.map(r => r.id);
    if (ids.length) {
      await pool.query('DELETE FROM registro_actividad WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [ids]);
    }
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'b4_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

async function http(metodo, ruta, body) {
  const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const texto = await r.text();
  let cuerpo = null;
  try { cuerpo = JSON.parse(texto); } catch { /* vacío */ }
  return { status: r.status, json: cuerpo };
}
const registrar = (cuerpo) => http('POST', '/auth/register', cuerpo);
const completar = (cuerpo) => http('POST', '/auth/google/completar-registro', cuerpo);
const rolEnBD = async (email) => (await pool.query(
  `SELECT r.nombre AS rol FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.email = $1`, [email])).rows[0]?.rol;
const filaEnBD = async (email) => (await pool.query('SELECT edad, genero, carrera FROM usuarios WHERE email = $1', [email])).rows[0];

/** Lo que /api/auth/google entrega al frontend de un usuario NUEVO: un registroToken firmado con los datos de Google. */
const registroToken = (email, extra = {}) => jwt.sign({
  type: 'google_registration', googleId: `g_${SUFIJO}_${randomBytes(4).toString('hex')}`, email, name: 'Ana Prueba',
  picture: null, gender: null, edad: null, fechaNacimiento: null, ...extra,
}, SECRETO, { expiresIn: '15m' });
const CARRERA = 'Ingeniería en Tecnologías de la Información';
const base_ = (email, extra = {}, google = {}) => ({ registroToken: registroToken(email, google), carrera: CARRERA, autoriza_compartir_datos: true, ...extra });

/* ═════════════ BUG 14 · el rol elegido queda en la BD ═════════════ */
test('B14 · registrarse como «maestro» guarda el rol maestro en la BD', { skip: OMITIR }, async () => {
  const email = correo('maestro');
  const r = await registrar({ nombre_completo: 'Profe Prueba', email, password: 'Clave-segura-1', rol: 'maestro' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.user.rol_nombre, 'maestro');
  assert.equal(await rolEnBD(email), 'maestro');
});

test('B14 · registrarse como «alumno», o sin indicar rol, guarda alumno', { skip: OMITIR }, async () => {
  const a = correo('alumno'), b = correo('sinrol');
  assert.equal((await registrar({ nombre_completo: 'Alu Uno', email: a, password: 'Clave-segura-1', rol: 'alumno' })).status, 201);
  assert.equal((await registrar({ nombre_completo: 'Alu Dos', email: b, password: 'Clave-segura-1' })).status, 201);
  assert.equal(await rolEnBD(a), 'alumno');
  assert.equal(await rolEnBD(b), 'alumno');
});

test('B14 · desde el registro público no se puede crear un admin (403) ni un rol inventado (400); no se crea ninguna cuenta', { skip: OMITIR }, async () => {
  const a = correo('admin'), b = correo('inventado');
  assert.equal((await registrar({ nombre_completo: 'Intruso', email: a, password: 'Clave-segura-1', rol: 'admin' })).status, 403);
  assert.equal((await registrar({ nombre_completo: 'Raro', email: b, password: 'Clave-segura-1', rol: 'superusuario' })).status, 400);
  assert.equal(await rolEnBD(a), undefined);
  assert.equal(await rolEnBD(b), undefined);
});

test('B14 · completar el registro con Google como «maestro» guarda el rol maestro en la BD', { skip: OMITIR }, async () => {
  const email = correo('g_maestro');
  const r = await completar(base_(email, { rol: 'maestro' }));
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.user.rol_nombre, 'maestro');
  assert.equal(await rolEnBD(email), 'maestro');
});

test('B14 · completar el registro con Google sin rol (o «alumno») guarda alumno', { skip: OMITIR }, async () => {
  const a = correo('g_sinrol'), b = correo('g_alumno');
  assert.equal((await completar(base_(a))).status, 201);
  assert.equal((await completar(base_(b, { rol: 'alumno' }))).status, 201);
  assert.equal(await rolEnBD(a), 'alumno');
  assert.equal(await rolEnBD(b), 'alumno');
});

test('B14 · con Google tampoco se puede pedir admin (403) ni un rol inventado (400)', { skip: OMITIR }, async () => {
  const a = correo('g_admin'), b = correo('g_inventado');
  assert.equal((await completar(base_(a, { rol: 'admin' }))).status, 403);
  assert.equal((await completar(base_(b, { rol: 'dios' }))).status, 400);
  assert.equal(await rolEnBD(a), undefined);
  assert.equal(await rolEnBD(b), undefined);
});

test('B14 · completar con Google NUNCA cambia el rol de una cuenta que ya existía (no sirve para ascender a maestro)', { skip: OMITIR }, async () => {
  const email = correo('g_existente');
  assert.equal((await registrar({ nombre_completo: 'Ya Existo', email, password: 'Clave-segura-1', rol: 'alumno' })).status, 201);
  const r = await completar(base_(email, { rol: 'maestro' }));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await rolEnBD(email), 'alumno');
});

/* ═════════════ BUG 13 · edad y género escritos a mano ═════════════ */
test('B13 · la edad y el género escritos a mano se guardan en la BD', { skip: OMITIR }, async () => {
  const email = correo('g_datos');
  const r = await completar(base_(email, { edad: 21, genero: 'Femenino' }));
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.user.edad, 21);
  assert.equal(r.json.user.genero, 'Femenino');
  assert.deepEqual(await filaEnBD(email), { edad: 21, genero: 'Femenino', carrera: CARRERA });
});

test('B13 · lo escrito a mano gana a lo que Google haya mandado', { skip: OMITIR }, async () => {
  const email = correo('g_gana');
  const r = await completar(base_(email, { edad: 22, genero: 'No binario' }, { edad: 30, gender: 'female' }));
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.deepEqual(await filaEnBD(email), { edad: 22, genero: 'No binario', carrera: CARRERA });
});

test('B13 · sin escribir nada, queda lo que Google mandó (o vacío si no mandó nada)', { skip: OMITIR }, async () => {
  const conGoogle = correo('g_solo_google'), vacio = correo('g_vacio');
  assert.equal((await completar(base_(conGoogle, {}, { edad: 30, gender: 'female' }))).status, 201);
  assert.equal((await completar(base_(vacio, { edad: null, genero: '' }))).status, 201);
  assert.deepEqual(await filaEnBD(conGoogle), { edad: 30, genero: 'female', carrera: CARRERA });
  assert.deepEqual(await filaEnBD(vacio), { edad: null, genero: null, carrera: CARRERA });
});

test('B13 · la edad llega como texto numérico («21») y también se acepta', { skip: OMITIR }, async () => {
  const email = correo('g_edad_texto');
  assert.equal((await completar(base_(email, { edad: '21' }))).status, 201);
  assert.equal((await filaEnBD(email)).edad, 21);
});

test('B13 · una edad imposible (0, 4, 121, 3.5, «abc», objeto) se rechaza con 400 y no se crea la cuenta', { skip: OMITIR }, async () => {
  for (const edad of [0, 4, 121, -3, 3.5, 'abc', {}, [], true]) {
    const email = correo('g_edad_mala');
    const r = await completar(base_(email, { edad }));
    assert.equal(r.status, 400, `edad=${JSON.stringify(edad)} → ${r.status}`);
    assert.match(r.json.error, /edad/i);
    assert.equal(await rolEnBD(email), undefined, `edad=${JSON.stringify(edad)} creó la cuenta`);
  }
});

test('B13 · un género de más de 50 caracteres, o que no es texto, se rechaza con 400', { skip: OMITIR }, async () => {
  for (const genero of ['x'.repeat(51), 7, {}, []]) {
    const email = correo('g_genero_malo');
    const r = await completar(base_(email, { genero }));
    assert.equal(r.status, 400, `genero=${JSON.stringify(genero)} → ${r.status}`);
    assert.match(r.json.error, /g[eé]nero/i);
    assert.equal(await rolEnBD(email), undefined);
  }
});

test('B13 · el género se guarda sin espacios sobrantes y un texto con acentos no se daña', { skip: OMITIR }, async () => {
  const email = correo('g_genero_acentos');
  assert.equal((await completar(base_(email, { genero: '  Prefiero no decirlo  ' }))).status, 201);
  assert.equal((await filaEnBD(email)).genero, 'Prefiero no decirlo');
});

test('B13 · en una cuenta que ya existía, lo escrito a mano actualiza edad y género', { skip: OMITIR }, async () => {
  const email = correo('g_existente_datos');
  assert.equal((await registrar({ nombre_completo: 'Ya Existo', email, password: 'Clave-segura-1' })).status, 201);
  const r = await completar(base_(email, { edad: 25, genero: 'Masculino' }));
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(await filaEnBD(email), { edad: 25, genero: 'Masculino', carrera: CARRERA });
});
