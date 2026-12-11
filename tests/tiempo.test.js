// Tiempo en teoría y en simulador (servidor):
//   POST /api/tiempo/inicio · /heartbeat · /fin     sesiones_teoria (migración 016_sesiones_teoria)
//   GET  /api/tiempo/alumno/:id                      solo el maestro de ese alumno o un admin; el alumno recibe 403
// Monta el router REAL de server/routes/tiempo.js en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
// Aplica las migraciones (todas son IF NOT EXISTS) solo después de comprobar que la base es la temporal.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/tiempo.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra datos tm_*@example.test. Nunca elimina tablas.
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

let pool, jwt, server, base, formatearTiempo;
let verificada = false;
let n = 0;
const creados = { usuarios: [], rutas: [] };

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

  const { aplicarMigraciones } = await import('../server/migraciones.js');
  await aplicarMigraciones((sql, params) => pool.query(sql, params), () => {});

  jwt = (await import('jsonwebtoken')).default;
  ({ formatearTiempo } = await import('../server/routes/tiempo.js'));
  const tiempo = (await import('../server/routes/tiempo.js')).default;
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/tiempo', tiempo);          // mismo montaje que server/index.js
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api/tiempo`;
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    if (creados.usuarios.length) {
      await pool.query(`DELETE FROM avance_rutas WHERE alumno_id = ANY($1)`, [creados.usuarios]);
      await pool.query(`DELETE FROM rutas_aprendizaje WHERE profesor_id = ANY($1)`, [creados.usuarios]);
      await pool.query(`DELETE FROM usuarios WHERE id = ANY($1)`, [creados.usuarios]);  // sesiones y telemetría caen por ON DELETE CASCADE
    }
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'tm_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

async function crearUsuario(rol) {
  const email = `tm_${SUFIJO}_${++n}@example.test`;
  const { rows: [u] } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
     SELECT $1, $2, NULL, id FROM roles WHERE nombre = $3 RETURNING id, rol_id`,
    [`Prueba ${rol} ${n}`, email, rol]);
  creados.usuarios.push(u.id);
  const token = jwt.sign({ id: u.id, nombre_completo: `Prueba ${rol} ${n}`, email, rol_id: u.rol_id, rol_nombre: rol }, SECRETO, { expiresIn: '1h' });
  return { id: u.id, token };
}
/** Inscribe al alumno en un curso nuevo del maestro (la misma relación que usa GET /api/maestro/alumnos). */
async function inscribir(maestro, alumno) {
  const { rows: [ruta] } = await pool.query(
    `INSERT INTO rutas_aprendizaje (profesor_id, titulo, orden_secuencia) VALUES ($1, $2, 99) RETURNING id`,
    [maestro.id, `Curso tm_${SUFIJO}_${++n}`]);
  creados.rutas.push(ruta.id);
  await pool.query(`INSERT INTO avance_rutas (alumno_id, ruta_id) VALUES ($1, $2)`, [alumno.id, ruta.id]);
}
async function llamar(metodo, ruta, token, cuerpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  let json = null;
  try { json = await r.json(); } catch { /* 204 o vacío */ }
  return { status: r.status, json };
}
const sesionTeoria = async (id) => (await pool.query(`SELECT * FROM sesiones_teoria WHERE id = $1`, [id])).rows[0];

/* ═════════════ formatearTiempo ═════════════ */

test('TM0 · formatearTiempo: «Xh Ymin», minutos redondeados y entradas raras = 0', { skip: OMITIR }, () => {
  assert.equal(formatearTiempo(8100), '2h 15min');
  assert.equal(formatearTiempo(3600), '1h 0min');
  assert.equal(formatearTiempo(11700), '3h 15min');
  assert.equal(formatearTiempo(0), '0h 0min');
  assert.equal(formatearTiempo(59), '0h 1min');
  assert.equal(formatearTiempo(29), '0h 0min');
  assert.equal(formatearTiempo(-5), '0h 0min');
  assert.equal(formatearTiempo(null), '0h 0min');
  assert.equal(formatearTiempo('abc'), '0h 0min');
  assert.equal(formatearTiempo(360000), '100h 0min');
});

/* ═════════════ sesiones_teoria: inicio · heartbeat · fin ═════════════ */

test('T1 · POST /inicio crea una sesión de teoría del usuario (duración 0, sin fecha_fin) y devuelve sesion_id', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const r = await llamar('POST', '/inicio', a.token, { proyecto_id: 1 });
  assert.equal(r.status, 201);
  assert.ok(Number.isInteger(r.json.sesion_id));
  const f = await sesionTeoria(r.json.sesion_id);
  assert.equal(f.usuario_id, a.id);
  assert.equal(f.proyecto_id, 1);
  assert.equal(f.duracion_segundos, 0);
  assert.equal(f.fecha_fin, null);
  assert.ok(f.fecha_inicio);
});

test('T1b · /inicio sin proyecto_id o con uno inválido guarda NULL; sin token → 401', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const r1 = await llamar('POST', '/inicio', a.token, {});
  const r2 = await llamar('POST', '/inicio', a.token, { proyecto_id: 'abc' });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  assert.equal((await sesionTeoria(r1.json.sesion_id)).proyecto_id, null);
  assert.equal((await sesionTeoria(r2.json.sesion_id)).proyecto_id, null);
  assert.equal((await llamar('POST', '/inicio', null, {})).status, 401);
});

test('T2 · cada heartbeat suma 30 s a duracion_segundos (el «segundos» del cuerpo no se obedece)', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const { json: { sesion_id } } = await llamar('POST', '/inicio', a.token, { proyecto_id: 1 });
  const h1 = await llamar('POST', '/heartbeat', a.token, { sesion_id, segundos: 30 });
  assert.equal(h1.status, 200);
  assert.equal(h1.json.duracion_segundos, 30);
  const h2 = await llamar('POST', '/heartbeat', a.token, { sesion_id, segundos: 99999 });
  assert.equal(h2.json.duracion_segundos, 60);
  assert.equal((await sesionTeoria(sesion_id)).duracion_segundos, 60);
});

test('T2b · heartbeat de una sesión ajena, inexistente o inválida no suma nada', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const b = await crearUsuario('alumno');
  const { json: { sesion_id } } = await llamar('POST', '/inicio', a.token, {});
  assert.equal((await llamar('POST', '/heartbeat', b.token, { sesion_id })).status, 404);
  assert.equal((await llamar('POST', '/heartbeat', a.token, { sesion_id: 2147483646 })).status, 404);
  assert.equal((await llamar('POST', '/heartbeat', a.token, { sesion_id: 'x' })).status, 400);
  assert.equal((await llamar('POST', '/heartbeat', a.token, {})).status, 400);
  assert.equal((await llamar('POST', '/heartbeat', null, { sesion_id })).status, 401);
  assert.equal((await sesionTeoria(sesion_id)).duracion_segundos, 0);
});

test('T3 · /fin cierra la sesión (fecha_fin) con el token en la cabecera o en el cuerpo (sendBeacon); después ya no suma', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const { json: { sesion_id } } = await llamar('POST', '/inicio', a.token, {});
  await llamar('POST', '/heartbeat', a.token, { sesion_id });
  // Como sendBeacon: sin cabecera Authorization, el token va en el cuerpo
  const r = await llamar('POST', '/fin', null, { sesion_id, token: a.token });
  assert.equal(r.status, 204);
  const f = await sesionTeoria(sesion_id);
  assert.ok(f.fecha_fin, 'fecha_fin debe quedar escrita');
  assert.equal(f.duracion_segundos, 30);
  assert.equal((await llamar('POST', '/heartbeat', a.token, { sesion_id })).status, 404);
  assert.equal((await sesionTeoria(sesion_id)).duracion_segundos, 30);

  const { json: { sesion_id: otra } } = await llamar('POST', '/inicio', a.token, {});
  assert.equal((await llamar('POST', '/fin', a.token, { sesion_id: otra })).status, 204);   // con cabecera también
  assert.ok((await sesionTeoria(otra)).fecha_fin);
});

test('T3b · /fin sin token o con token falso → 401; token de OTRO usuario no cierra la sesión ajena', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const b = await crearUsuario('alumno');
  const { json: { sesion_id } } = await llamar('POST', '/inicio', a.token, {});
  assert.equal((await llamar('POST', '/fin', null, { sesion_id })).status, 401);
  assert.equal((await llamar('POST', '/fin', null, { sesion_id, token: 'falso' })).status, 401);
  assert.equal((await llamar('POST', '/fin', null, { sesion_id: 'x', token: a.token })).status, 400);
  await llamar('POST', '/fin', null, { sesion_id, token: b.token });
  assert.equal((await sesionTeoria(sesion_id)).fecha_fin, null);
});

/* ═════════════ GET /alumno/:id · permisos ═════════════ */

test('T6 · el ALUMNO no puede consultar tiempo: ni el suyo ni el de otro (403)', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const b = await crearUsuario('alumno');
  assert.equal((await llamar('GET', `/alumno/${a.id}`, a.token)).status, 403);
  assert.equal((await llamar('GET', `/alumno/${b.id}`, a.token)).status, 403);
});

test('GET /alumno/:id · sin token → 401; id inválido → 400', { skip: OMITIR }, async () => {
  const adm = await crearUsuario('admin');
  assert.equal((await llamar('GET', '/alumno/1', null)).status, 401);
  assert.equal((await llamar('GET', '/alumno/abc', adm.token)).status, 400);
  assert.equal((await llamar('GET', '/alumno/0', adm.token)).status, 400);
  assert.equal((await llamar('GET', '/alumno/7abc', adm.token)).status, 400);
});

test('GET /alumno/:id · el maestro del alumno lo ve; el maestro de otro curso no (403); el admin ve a cualquiera; id inexistente → 404', { skip: OMITIR }, async () => {
  const alumno = await crearUsuario('alumno');
  const maestro = await crearUsuario('maestro');
  const otroMaestro = await crearUsuario('maestro');
  const admin = await crearUsuario('admin');
  await inscribir(maestro, alumno);

  const propio = await llamar('GET', `/alumno/${alumno.id}`, maestro.token);
  assert.equal(propio.status, 200);
  assert.deepEqual(Object.keys(propio.json).sort(),
    ['simulador_formato', 'simulador_segundos', 'teoria_formato', 'teoria_segundos', 'total_formato', 'total_segundos']);

  assert.equal((await llamar('GET', `/alumno/${alumno.id}`, otroMaestro.token)).status, 403);
  assert.equal((await llamar('GET', `/alumno/${alumno.id}`, admin.token)).status, 200);
  assert.equal((await llamar('GET', '/alumno/2147483646', admin.token)).status, 404);
});

/* ═════════════ GET /alumno/:id · cálculo ═════════════ */

test('T7 · devuelve teoría y simulador POR SEPARADO, el total y los formatos «Xh Ymin»', { skip: OMITIR }, async () => {
  const alumno = await crearUsuario('alumno');
  const admin = await crearUsuario('admin');
  // Teoría: dos sesiones, 8100 s en total (2h 15min)
  await pool.query(`INSERT INTO sesiones_teoria (usuario_id, duracion_segundos) VALUES ($1, 5000), ($1, 3100)`, [alumno.id]);
  // Simulador: una sesión cerrada de 3600 s exactos (1h 0min)
  await pool.query(
    `INSERT INTO sesiones_simulacion (usuario_id, fecha_inicio, fecha_fin)
     VALUES ($1, NOW() - interval '2 hours', NOW() - interval '1 hour')`, [alumno.id]);

  const r = await llamar('GET', `/alumno/${alumno.id}`, admin.token);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, {
    teoria_segundos: 8100, simulador_segundos: 3600,
    teoria_formato: '2h 15min', simulador_formato: '1h 0min',
    total_segundos: 11700, total_formato: '3h 15min',
  });
});

test('simulador · sesión sin cerrar (fecha_fin NULL): usa último evento − primero, nunca NOW(); sin eventos suma 0', { skip: OMITIR }, async () => {
  const alumno = await crearUsuario('alumno');
  const admin = await crearUsuario('admin');
  // Abierta hace SEMANAS con eventos de 5 minutos: cuenta 300 s, no semanas
  const { rows: [abierta] } = await pool.query(
    `INSERT INTO sesiones_simulacion (usuario_id, fecha_inicio) VALUES ($1, NOW() - interval '30 days') RETURNING id`, [alumno.id]);
  await pool.query(
    `INSERT INTO telemetria_3d (sesion_id, tipo_evento, marca_tiempo) VALUES
       ($1, 'camara_posicion', '2026-01-01 10:00:00'), ($1, 'objeto_colocado', '2026-01-01 10:02:30'), ($1, 'camara_posicion', '2026-01-01 10:05:00')`,
    [abierta.id]);
  // Abierta y sin ningún evento: 0
  await pool.query(`INSERT INTO sesiones_simulacion (usuario_id, fecha_inicio) VALUES ($1, NOW() - interval '10 days')`, [alumno.id]);
  // Cerrada: 600 s
  await pool.query(
    `INSERT INTO sesiones_simulacion (usuario_id, fecha_inicio, fecha_fin) VALUES ($1, NOW() - interval '20 minutes', NOW() - interval '10 minutes')`, [alumno.id]);

  const r = await llamar('GET', `/alumno/${alumno.id}`, admin.token);
  assert.equal(r.json.simulador_segundos, 900);
  assert.equal(r.json.teoria_segundos, 0);
  assert.equal(r.json.total_segundos, 900);
  assert.equal(r.json.simulador_formato, '0h 15min');
});

test('un alumno sin ninguna sesión devuelve ceros, no error', { skip: OMITIR }, async () => {
  const alumno = await crearUsuario('alumno');
  const admin = await crearUsuario('admin');
  const r = await llamar('GET', `/alumno/${alumno.id}`, admin.token);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, {
    teoria_segundos: 0, simulador_segundos: 0, teoria_formato: '0h 0min', simulador_formato: '0h 0min', total_segundos: 0, total_formato: '0h 0min',
  });
});

test('el tiempo de un alumno no se mezcla con el de otro', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const b = await crearUsuario('alumno');
  const admin = await crearUsuario('admin');
  await pool.query(`INSERT INTO sesiones_teoria (usuario_id, duracion_segundos) VALUES ($1, 600)`, [a.id]);
  await pool.query(`INSERT INTO sesiones_teoria (usuario_id, duracion_segundos) VALUES ($1, 60)`, [b.id]);
  assert.equal((await llamar('GET', `/alumno/${a.id}`, admin.token)).json.teoria_segundos, 600);
  assert.equal((await llamar('GET', `/alumno/${b.id}`, admin.token)).json.teoria_segundos, 60);
});
