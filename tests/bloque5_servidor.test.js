// Bloque 5 del PDF de testers (4 dic 2026) y Bloque final (7 dic 2026), lado servidor:
//   Bug 32  DELETE /api/admin/users/:id → un administrador NO puede borrarse a sí mismo (403 «No puedes eliminarte a ti mismo»)
//   Fix A   PUT /api/admin/users/:id/role → el id solo vale si son dígitos («7abc» ya no cambia al usuario 7): 400 «ID inválido»
//   Fix B   GET /api/maestro/actividad → el feed del maestro (maestro o admin) sin pasar por el endpoint solo-admin
// (La ruta real es server/routes/admin.js, montada en /api/admin; no existe un usuarios.js.)
// Monta los routers REALES en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/bloque5_servidor.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios b5_*@example.test (y su curso, inscripción y
// actividad de prueba). Nunca crea ni elimina tablas.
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
const U = {};            // admin A (el que prueba borrarse), admin B, maestro M (dueño del curso), alumno X (víctima legítima del borrado), alumno Y,
                         // alumno Z (cambios de rol), maestro N (otro maestro, sin cursos), alumno S (inscrito en el curso de M), alumno T (sin curso)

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
  const admin = (await import('../server/routes/admin.js')).default;
  const maestro = (await import('../server/routes/maestro.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/admin', admin);            // mismo montaje que server/index.js
  app.use('/api/maestro', maestro);
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;

  for (const [k, rol] of [['a', 'admin'], ['b', 'admin'], ['m', 'maestro'], ['x', 'alumno'], ['y', 'alumno'], ['z', 'alumno'], ['n', 'maestro'], ['s', 'alumno'], ['t', 'alumno']]) {
    const email = `b5_${SUFIJO}_${k}@example.test`;
    const { rows } = await pool.query(
      `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
       SELECT $1, $2, 'x', id FROM roles WHERE nombre = $3 RETURNING id, rol_id`, [`Prueba bloque 5 ${k}`, email, rol]);
    U[k] = { id: rows[0].id, email, token: jwt.sign({ id: rows[0].id, nombre_completo: `Prueba ${k}`, email, rol_id: rows[0].rol_id, rol_nombre: rol }, SECRETO) };
  }

  // Fix B: el maestro M tiene un curso con el alumno S inscrito; T y el maestro N no tienen nada que ver con él.
  const { rows: [curso] } = await pool.query(
    `INSERT INTO rutas_aprendizaje (profesor_id, titulo, orden_secuencia) VALUES ($1, 'Curso prueba bloque 5', 1) RETURNING id`, [U.m.id]);
  await pool.query('INSERT INTO avance_rutas (alumno_id, ruta_id) VALUES ($1, $2)', [U.s.id, curso.id]);
  for (const [k, tipo] of [['t', 'b5_t_login'], ['n', 'b5_n_login'], ['s', 'b5_s_entrega'], ['m', 'b5_m_calificacion']]) {   // el último insertado es el más reciente
    await pool.query('INSERT INTO registro_actividad (usuario_id, tipo_accion) VALUES ($1, $2)', [U[k].id, tipo]);
    await new Promise(r => setTimeout(r, 15));
  }
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    const { rows } = await pool.query(`SELECT id FROM usuarios WHERE email LIKE $1`, [`b5_${SUFIJO}_%@example.test`]);
    const ids = rows.map(r => r.id);
    if (ids.length) {
      await pool.query('DELETE FROM calificaciones WHERE alumno_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM avance_rutas WHERE alumno_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM rutas_aprendizaje WHERE profesor_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM registro_actividad WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [ids]);
    }
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'b5_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

async function borrar(idEnRuta, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}/admin/users/${idEnRuta}`, { method: 'DELETE', headers });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* vacío */ }
  return { status: r.status, json };
}
const existe = async (id) => (await pool.query('SELECT 1 FROM usuarios WHERE id = $1', [id])).rows.length === 1;

/* ═════════════ BUG 32 · el administrador no puede borrarse a sí mismo ═════════════ */
test('B32 · un admin que intenta borrarse a sí mismo recibe 403 «No puedes eliminarte a ti mismo» y su cuenta sigue en la BD', { skip: OMITIR }, async () => {
  const r = await borrar(U.a.id, U.a.token);
  assert.equal(r.status, 403, JSON.stringify(r.json));
  assert.equal(r.json.error, 'No puedes eliminarte a ti mismo');
  assert.equal(await existe(U.a.id), true);
});

test('B32 · escribir su propio id con ceros delante («0007») o con basura al final («7abc») no esquiva la regla', { skip: OMITIR }, async () => {
  assert.equal((await borrar('0' + U.a.id, U.a.token)).status, 403);        // es el mismo número: sigue siendo borrarse a sí mismo
  assert.equal((await borrar(U.a.id + 'abc', U.a.token)).status, 400);      // no es un id válido: se rechaza sin tocar nada
  assert.equal(await existe(U.a.id), true);
});

test('B32 · un id que no es un entero positivo se rechaza con 400 y no borra nada', { skip: OMITIR }, async () => {
  for (const malo of ['abc', '1.5', '-3', '0', '1e3', '%20', 'NaN']) {
    const r = await borrar(malo, U.a.token);
    assert.equal(r.status, 400, `id=${malo} → ${r.status}`);
  }
  assert.equal(await existe(U.a.id), true);
});

test('B32 · el admin SÍ puede borrar a otro usuario (alumno) y desaparece de la BD', { skip: OMITIR }, async () => {
  const r = await borrar(U.x.id, U.a.token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await existe(U.x.id), false);
  assert.equal(await existe(U.a.id), true);
});

test('B32 · un admin puede borrar a otro admin (la regla es solo «a sí mismo»)', { skip: OMITIR }, async () => {
  const r = await borrar(U.b.id, U.a.token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await existe(U.b.id), false);
});

test('B32 · un maestro o un alumno no pueden borrar a nadie (403) y sin token es 401', { skip: OMITIR }, async () => {
  assert.equal((await borrar(U.y.id, U.m.token)).status, 403);
  assert.equal((await borrar(U.y.id, U.y.token)).status, 403);
  assert.equal((await borrar(U.y.id)).status, 401);
  assert.equal(await existe(U.y.id), true);
});

/* ═════════════ FIX A · PUT /api/admin/users/:id/role valida el id ═════════════ */
async function cambiarRol(idEnRuta, rol, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}/admin/users/${idEnRuta}/role`, { method: 'PUT', headers, body: JSON.stringify({ rol_nombre: rol }) });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* vacío */ }
  return { status: r.status, json };
}
const rolDe = async (id) => (await pool.query('SELECT r.nombre FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.id = $1', [id])).rows[0]?.nombre;

test('FIX A · «7abc» NO se lee como 7: 400 «ID inválido» y el rol del usuario 7 no cambia', { skip: OMITIR }, async () => {
  const r = await cambiarRol(`${U.z.id}abc`, 'maestro', U.a.token);
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.equal(r.json.error, 'ID inválido');
  assert.equal(await rolDe(U.z.id), 'alumno');
});

test('FIX A · un id que no son solo dígitos positivos se rechaza con 400 «ID inválido» y no cambia ningún rol', { skip: OMITIR }, async () => {
  for (const malo of ['abc', '1.5', '-3', '0', '1e3', '%20', 'NaN', '+7', '7%20', '99999999999']) {
    const r = await cambiarRol(malo, 'maestro', U.a.token);
    assert.equal(r.status, 400, `id=${malo} → ${r.status} ${JSON.stringify(r.json)}`);
    assert.equal(r.json.error, 'ID inválido', `id=${malo}`);
  }
  assert.equal(await rolDe(U.z.id), 'alumno');
});

test('FIX A · un id válido («7», el de la prueba) → 200 y el rol cambia de verdad', { skip: OMITIR }, async () => {
  const r = await cambiarRol(String(U.z.id), 'maestro', U.a.token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(await rolDe(U.z.id), 'maestro');
  assert.equal((await cambiarRol(U.z.id, 'alumno', U.a.token)).status, 200);        // y se puede devolver
  assert.equal(await rolDe(U.z.id), 'alumno');
});

test('FIX A · lo demás sigue igual: rol inválido → 400, su propio rol → 400, maestro/alumno → 403, sin token → 401', { skip: OMITIR }, async () => {
  const rolInvalido = await cambiarRol(U.z.id, 'superadmin', U.a.token);
  assert.equal(rolInvalido.status, 400);
  assert.equal(rolInvalido.json.error, 'Rol inválido');
  const propio = await cambiarRol(U.a.id, 'alumno', U.a.token);
  assert.equal(propio.status, 400);
  assert.equal(propio.json.error, 'No puedes cambiar tu propio rol');
  assert.equal(await rolDe(U.a.id), 'admin');
  assert.equal((await cambiarRol(U.z.id, 'admin', U.m.token)).status, 403);
  assert.equal((await cambiarRol(U.z.id, 'admin', U.y.token)).status, 403);
  assert.equal((await cambiarRol(U.z.id, 'admin')).status, 401);
  assert.equal(await rolDe(U.z.id), 'alumno');
});

/* ═════════════ FIX B · GET /api/maestro/actividad ═════════════ */
async function feed(token, consulta = '', ruta = '/maestro/actividad') {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${ruta}${consulta}`, { headers });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* vacío */ }
  return { status: r.status, json };
}
const propios = (r) => r.json.actividad.filter(a => a.tipo_accion.startsWith('b5_')).map(a => a.tipo_accion);

test('FIX B · un maestro que NO es admin recibe 200 con SU actividad y la de los alumnos de SU curso, lo más reciente primero', { skip: OMITIR }, async () => {
  const r = await feed(U.m.token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(Array.isArray(r.json.actividad));
  assert.deepEqual(propios(r), ['b5_m_calificacion', 'b5_s_entrega']);
  const fila = r.json.actividad.find(a => a.tipo_accion === 'b5_s_entrega');
  assert.equal(fila.usuario, 'Prueba bloque 5 s');
  assert.ok(fila.creado_en);
});

test('FIX B · el maestro NO ve la actividad de alumnos que no son de su curso ni la de otros maestros', { skip: OMITIR }, async () => {
  const r = await feed(U.m.token, '?limit=200');
  const tipos = propios(r);
  assert.ok(!tipos.includes('b5_t_login'), 'alumno T (sin curso) no debe aparecer');
  assert.ok(!tipos.includes('b5_n_login'), 'maestro N no debe aparecer');
});

test('FIX B · un maestro sin cursos solo ve lo suyo (no la actividad de otros)', { skip: OMITIR }, async () => {
  const r = await feed(U.n.token, '?limit=200');
  assert.equal(r.status, 200);
  assert.deepEqual(propios(r), ['b5_n_login']);
});

test('FIX B · un admin sigue viendo todo por el feed del maestro y por /api/admin/actividad', { skip: OMITIR }, async () => {
  const porMaestro = await feed(U.a.token, '?limit=200');
  assert.equal(porMaestro.status, 200, JSON.stringify(porMaestro.json));
  assert.deepEqual(propios(porMaestro).sort(), ['b5_m_calificacion', 'b5_n_login', 'b5_s_entrega', 'b5_t_login']);
  const porAdmin = await feed(U.a.token, '?limit=200', '/admin/actividad');
  assert.equal(porAdmin.status, 200);
  assert.deepEqual(propios(porAdmin).sort(), ['b5_m_calificacion', 'b5_n_login', 'b5_s_entrega', 'b5_t_login']);
});

test('FIX B · /api/admin/actividad sigue siendo solo para admin: el maestro recibe 403', { skip: OMITIR }, async () => {
  assert.equal((await feed(U.m.token, '', '/admin/actividad')).status, 403);
});

test('FIX B · un alumno recibe 403 y sin token 401 en el feed del maestro', { skip: OMITIR }, async () => {
  assert.equal((await feed(U.s.token)).status, 403);
  assert.equal((await feed()).status, 401);
});

test('FIX B · limit y tipo se respetan; un limit basura o enorme no rompe ni devuelve más de 200', { skip: OMITIR }, async () => {
  assert.equal((await feed(U.m.token, '?limit=1')).json.actividad.length, 1);
  const soloEntregas = await feed(U.m.token, '?tipo=b5_s_entrega&limit=200');
  assert.deepEqual(soloEntregas.json.actividad.map(a => a.tipo_accion), ['b5_s_entrega']);
  for (const q of ['?limit=abc', '?limit=-5', '?limit=999999', '?offset=abc', '?offset=-1']) {
    const r = await feed(U.m.token, q);
    assert.equal(r.status, 200, `${q} → ${r.status} ${JSON.stringify(r.json)}`);
    assert.ok(r.json.actividad.length <= 200);
  }
});
