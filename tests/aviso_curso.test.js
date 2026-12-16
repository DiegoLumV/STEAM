// Actividad 10 (14 dic 2026): cuando el maestro agrega a un alumno a un curso/proyecto, el alumno recibe un aviso en su campana.
// El aviso se guarda en registro_actividad (tabla que ya existe: sin tablas ni columnas nuevas) y llega en /api/alumno/dashboard → actividad.
// Monta los routers REALES en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/aviso_curso.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios av_*@example.test. Nunca crea ni elimina tablas.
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
const U = {};              // m = maestro dueño de los cursos, a = alumno que se agrega, b = alumno que nunca se agrega, o = otro maestro
const CURSO = {};          // casa = curso «Constructor de Casa» (existe un proyecto con ese nombre), libre = curso sin proyecto con ese nombre
let proyectoCasaId;
const TITULO_LIBRE = `Curso sin proyecto ${SUFIJO}`;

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
  const maestro = (await import('../server/routes/maestro.js')).default;
  const alumno = (await import('../server/routes/alumno.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/maestro', maestro);       // mismo montaje que server/index.js
  app.use('/api/alumno', alumno);
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;

  for (const [k, rol] of [['m', 'maestro'], ['o', 'maestro'], ['a', 'alumno'], ['b', 'alumno']]) {
    const email = `av_${SUFIJO}_${k}@example.test`;
    const { rows } = await pool.query(
      `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
       SELECT $1, $2, 'x', id FROM roles WHERE nombre = $3 RETURNING id, rol_id`, [`Prueba aviso ${k}`, email, rol]);
    U[k] = { id: rows[0].id, email, token: jwt.sign({ id: rows[0].id, nombre_completo: `Prueba aviso ${k}`, email, rol_id: rows[0].rol_id, rol_nombre: rol }, SECRETO) };
  }
  const { rows: [p] } = await pool.query(`SELECT id FROM proyectos WHERE nombre = 'Constructor de Casa'`);
  proyectoCasaId = p.id;
  for (const [k, titulo, orden] of [['casa', 'Constructor de Casa', 1], ['libre', TITULO_LIBRE, 2]]) {
    const { rows: [c] } = await pool.query(
      `INSERT INTO rutas_aprendizaje (profesor_id, titulo, orden_secuencia) VALUES ($1, $2, $3) RETURNING id`, [U.m.id, titulo, orden]);
    CURSO[k] = c.id;
  }
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    const { rows } = await pool.query(`SELECT id FROM usuarios WHERE email LIKE $1`, [`av_${SUFIJO}_%@example.test`]);
    const ids = rows.map(r => r.id);
    if (ids.length) {
      await pool.query('DELETE FROM avance_rutas WHERE alumno_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM rutas_aprendizaje WHERE profesor_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM registro_actividad WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [ids]);
    }
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'av_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

async function agregar(token, alumno_id, ruta_id) {
  const r = await fetch(`${base}/maestro/alumnos`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ alumno_id, ruta_id }),
  });
  return { status: r.status, json: await r.json().catch(() => null) };
}
async function actividadDe(alumno) {
  const r = await fetch(`${base}/alumno/dashboard`, { headers: { Authorization: `Bearer ${alumno.token}` } });
  assert.equal(r.status, 200);
  return (await r.json()).actividad;
}
const avisos = (actividad) => actividad.filter(e => e.tipo_accion === 'agregado_a_curso');

test('N1 · al agregar el maestro a un alumno a «Constructor de Casa», el alumno recibe el aviso con el curso y el proyecto al que entrar', { skip: OMITIR }, async () => {
  assert.deepEqual(avisos(await actividadDe(U.a)), [], 'antes de agregarlo no hay aviso');
  const r = await agregar(U.m.token, U.a.id, CURSO.casa);
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const a = avisos(await actividadDe(U.a));
  assert.equal(a.length, 1);
  assert.equal(a[0].detalle.curso, 'Constructor de Casa');
  assert.equal(a[0].detalle.proyecto_id, proyectoCasaId);
  assert.ok(a[0].creado_en);
});

test('N2 · el aviso es solo del alumno agregado: otro alumno no lo ve', { skip: OMITIR }, async () => {
  assert.deepEqual(avisos(await actividadDe(U.b)), []);
});

test('N3 · intentar agregarlo otra vez (409) no genera un segundo aviso', { skip: OMITIR }, async () => {
  const r = await agregar(U.m.token, U.a.id, CURSO.casa);
  assert.equal(r.status, 409);
  assert.equal(avisos(await actividadDe(U.a)).length, 1);
});

test('N4 · un curso cuyo nombre no coincide con ningún proyecto avisa con el nombre del curso y proyecto_id nulo', { skip: OMITIR }, async () => {
  const r = await agregar(U.m.token, U.a.id, CURSO.libre);
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const a = avisos(await actividadDe(U.a)).find(e => e.detalle.curso === TITULO_LIBRE);
  assert.ok(a, 'debe haber un aviso del curso sin proyecto');
  assert.equal(a.detalle.proyecto_id, null);
});

test('N5 · el alumno solo recibe lo necesario del aviso (curso y proyecto): no se le entrega quién ni con qué datos internos se registró', { skip: OMITIR }, async () => {
  for (const e of avisos(await actividadDe(U.a))) assert.deepEqual(Object.keys(e.detalle).sort(), ['curso', 'proyecto_id', 'ruta_id']);
});

test('N6 · si el maestro no es dueño del curso no se agrega ni se avisa (403) y el otro alumno sigue sin aviso', { skip: OMITIR }, async () => {
  const r = await agregar(U.o.token, U.b.id, CURSO.casa);
  assert.equal(r.status, 403);
  assert.deepEqual(avisos(await actividadDe(U.b)), []);
});

test('N7 · el resto de la actividad del alumno no se ve afectada: el resto de los eventos sigue sin detalle', { skip: OMITIR }, async () => {
  await pool.query(`INSERT INTO registro_actividad (usuario_id, tipo_accion, detalle) VALUES ($1, 'login', '{"ip":"10.0.0.1"}')`, [U.a.id]);
  const login = (await actividadDe(U.a)).find(e => e.tipo_accion === 'login');
  assert.ok(login);
  assert.equal(login.detalle ?? null, null, 'el detalle de otros eventos (p. ej. ip) no se expone al alumno');
});
