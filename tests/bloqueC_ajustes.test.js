// Bloque C · Bug 12 y «Configuración del usuario editable» (servidor):
//   PUT /api/auth/me        edita el perfil propio: nombre, edad, género, carrera y consentimiento (solo esos campos)
//   PUT /api/auth/password  cambia la contraseña propia pidiendo la actual
// Monta el router REAL de server/routes/auth.js en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/bloqueC_ajustes.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios c12_*@example.test. Nunca crea ni elimina tablas.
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
const CLAVE = 'Clave-actual-1';

let pool, jwt, bcrypt, server, base;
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

  jwt = (await import('jsonwebtoken')).default;
  bcrypt = (await import('bcryptjs')).default;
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
    await pool.query(`DELETE FROM usuarios WHERE email LIKE $1`, [`c12_${SUFIJO}_%@example.test`]);
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'c12_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

/** Crea un alumno de prueba con contraseña CLAVE (o sin contraseña, como una cuenta solo-Google) y devuelve su token. */
async function crearAlumno({ conClave = true, extra = {} } = {}) {
  const email = `c12_${SUFIJO}_${++n}@example.test`;
  const hash = conClave ? await bcrypt.hash(CLAVE, 4) : null;
  const { rows: [u] } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id, edad, genero, carrera)
     SELECT $1, $2, $3, id, $4, $5, $6 FROM roles WHERE nombre = 'alumno' RETURNING id, rol_id`,
    ['Ana Original', email, hash, extra.edad ?? 20, extra.genero ?? 'Femenino', extra.carrera ?? 'Mecatrónica']);
  const token = jwt.sign({ id: u.id, nombre_completo: 'Ana Original', email, rol_id: u.rol_id, rol_nombre: 'alumno' }, SECRETO, { expiresIn: '1h' });
  return { id: u.id, email, token, rol_id: u.rol_id };
}
async function llamar(metodo, ruta, token, cuerpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  let json = null;
  try { json = await r.json(); } catch { /* vacío */ }
  return { status: r.status, json };
}
const fila = async (id) => (await pool.query(
  `SELECT nombre_completo, email, rol_id, edad, genero, carrera, autoriza_compartir_datos, fecha_consentimiento, alcance_consentimiento, password_hash FROM usuarios WHERE id = $1`, [id])).rows[0];

/* ═════════════ PUT /api/auth/me ═════════════ */
test('C12 · el alumno edita nombre, edad, género y carrera y todo queda guardado en la BD', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const r = await llamar('PUT', '/auth/me', u.token, { nombre_completo: '  Ana María Pérez  ', edad: 22, genero: 'No binario', carrera: 'Ingeniería Biomédica' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const f = await fila(u.id);
  assert.equal(f.nombre_completo, 'Ana María Pérez');
  assert.equal(f.edad, 22);
  assert.equal(f.genero, 'No binario');
  assert.equal(f.carrera, 'Ingeniería Biomédica');
  assert.equal(r.json.user.nombre_completo, 'Ana María Pérez');
  assert.equal(r.json.user.edad, 22);
});

test('C12 · al cambiar el nombre se devuelve un token nuevo con el nombre actualizado (y el mismo id, rol y correo)', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const r = await llamar('PUT', '/auth/me', u.token, { nombre_completo: 'Nombre Nuevo' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.json.token, 'devuelve token');
  const p = jwt.verify(r.json.token, SECRETO);
  assert.equal(p.nombre_completo, 'Nombre Nuevo');
  assert.equal(p.id, u.id);
  assert.equal(p.email, u.email);
  assert.equal(p.rol_nombre, 'alumno');
  assert.equal(p.rol_id, u.rol_id);
});

test('C12 · actualización parcial: lo que no se manda no se toca', { skip: OMITIR }, async () => {
  const u = await crearAlumno({ extra: { edad: 31, genero: 'Masculino', carrera: 'Industrial' } });
  const r = await llamar('PUT', '/auth/me', u.token, { edad: 32 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const f = await fila(u.id);
  assert.deepEqual([f.nombre_completo, f.edad, f.genero, f.carrera], ['Ana Original', 32, 'Masculino', 'Industrial']);
});

test('C12 · edad, género y carrera se pueden borrar (cadena vacía o null → NULL); el nombre nunca', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const r = await llamar('PUT', '/auth/me', u.token, { edad: '', genero: null, carrera: '   ' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const f = await fila(u.id);
  assert.deepEqual([f.edad, f.genero, f.carrera], [null, null, null]);
  for (const nombre of ['', '   ', null, 5, 'x'.repeat(151)]) {
    const m = await llamar('PUT', '/auth/me', u.token, { nombre_completo: nombre });
    assert.equal(m.status, 400, `nombre ${JSON.stringify(nombre).slice(0, 20)} → ${m.status}`);
    assert.match(m.json.error, /nombre/i);
  }
  assert.equal((await fila(u.id)).nombre_completo, 'Ana Original');
});

test('C12 · valores inválidos → 400 con mensaje claro y NO se guarda nada (ni lo válido que venía con ellos)', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const casos = [
    [{ nombre_completo: 'Otro Nombre', edad: 4 }, /edad/i],
    [{ nombre_completo: 'Otro Nombre', edad: 121 }, /edad/i],
    [{ nombre_completo: 'Otro Nombre', edad: 'abc' }, /edad/i],
    [{ nombre_completo: 'Otro Nombre', edad: 20.5 }, /edad/i],
    [{ nombre_completo: 'Otro Nombre', genero: 'x'.repeat(51) }, /género/i],
    [{ nombre_completo: 'Otro Nombre', genero: 7 }, /género/i],
    [{ nombre_completo: 'Otro Nombre', carrera: 'y'.repeat(151) }, /carrera/i],
    [{ nombre_completo: 'Otro Nombre', carrera: { a: 1 } }, /carrera/i],
    [{ nombre_completo: 'Otro Nombre', autoriza_compartir_datos: 'si' }, /consentimiento|autoriz/i],
  ];
  for (const [cuerpo, esperado] of casos) {
    const r = await llamar('PUT', '/auth/me', u.token, cuerpo);
    assert.equal(r.status, 400, `${JSON.stringify(cuerpo)} → ${r.status} ${JSON.stringify(r.json)}`);
    assert.match(r.json.error, esperado);
  }
  const f = await fila(u.id);
  assert.deepEqual([f.nombre_completo, f.edad, f.genero, f.carrera], ['Ana Original', 20, 'Femenino', 'Mecatrónica']);
});

test('C12 · cuerpo vacío o sin campos editables → 400 «no hay nada que actualizar»', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  for (const cuerpo of [{}, { rol: 'admin' }, { email: 'otro@example.test' }]) {
    const r = await llamar('PUT', '/auth/me', u.token, cuerpo);
    assert.equal(r.status, 400, `${JSON.stringify(cuerpo)} → ${r.status}`);
    assert.match(r.json.error, /nada que actualizar|ning[uú]n dato/i);
  }
});

test('C12 · correo, rol, id y contraseña NO se pueden cambiar por aquí aunque se manden junto a un campo válido', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const antes = await fila(u.id);
  const r = await llamar('PUT', '/auth/me', u.token, { nombre_completo: 'Nombre Ok', email: 'robado@example.test', rol_id: 999999, rol: 'admin', rol_nombre: 'admin', id: 1, password_hash: 'x', google_id: 'g' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const f = await fila(u.id);
  assert.equal(f.nombre_completo, 'Nombre Ok');
  assert.equal(f.email, u.email);
  assert.equal(f.rol_id, antes.rol_id);
  assert.equal(f.password_hash, antes.password_hash);
  assert.equal(jwt.verify(r.json.token, SECRETO).rol_nombre, 'alumno');
});

test('C12 · el consentimiento: al cambiarlo se guarda la decisión, la fecha y el alcance; si no cambia, la fecha no se reescribe', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const a = await llamar('PUT', '/auth/me', u.token, { autoriza_compartir_datos: true });
  assert.equal(a.status, 200, JSON.stringify(a.json));
  const f1 = await fila(u.id);
  assert.equal(f1.autoriza_compartir_datos, true);
  assert.ok(f1.fecha_consentimiento, 'queda registrada la fecha');
  assert.match(f1.alcance_consentimiento, /Consentimiento explícito otorgado/);

  await new Promise(r => setTimeout(r, 25));
  const igual = await llamar('PUT', '/auth/me', u.token, { autoriza_compartir_datos: true, edad: 23 });
  assert.equal(igual.status, 200);
  const f2 = await fila(u.id);
  assert.equal(f2.edad, 23);
  assert.equal(new Date(f2.fecha_consentimiento).getTime(), new Date(f1.fecha_consentimiento).getTime(), 'misma decisión: la fecha no cambia');

  await new Promise(r => setTimeout(r, 25));
  const b = await llamar('PUT', '/auth/me', u.token, { autoriza_compartir_datos: false });
  assert.equal(b.status, 200);
  const f3 = await fila(u.id);
  assert.equal(f3.autoriza_compartir_datos, false);
  assert.ok(new Date(f3.fecha_consentimiento) > new Date(f1.fecha_consentimiento), 'decisión distinta: fecha nueva');
  assert.match(f3.alcance_consentimiento, /Consentimiento denegado/);
});

test('C12 · sin token → 401; el GET /me refleja lo guardado', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const sin = await llamar('PUT', '/auth/me', null, { nombre_completo: 'X' });
  assert.equal(sin.status, 401);
  await llamar('PUT', '/auth/me', u.token, { genero: 'Femenino', carrera: 'Otra carrera propia' });
  const g = await llamar('GET', '/auth/me', u.token);
  assert.equal(g.status, 200);
  assert.equal(g.json.user.carrera, 'Otra carrera propia');
});

/* ═════════════ PUT /api/auth/password ═════════════ */
test('C12 · cambiar la contraseña con la actual correcta: el login nuevo funciona y el viejo ya no', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const r = await llamar('PUT', '/auth/password', u.token, { password_actual: CLAVE, password_nuevo: 'Clave-nueva-2' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(await bcrypt.compare('Clave-nueva-2', (await fila(u.id)).password_hash));
  const nuevo = await llamar('POST', '/auth/login', null, { email: u.email, password: 'Clave-nueva-2' });
  assert.equal(nuevo.status, 200, JSON.stringify(nuevo.json));
  const viejo = await llamar('POST', '/auth/login', null, { email: u.email, password: CLAVE });
  assert.equal(viejo.status, 401);
});

test('C12 · contraseña actual incorrecta → 400 (NO 401: el cliente lo leería como sesión vencida) y no cambia nada', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const antes = (await fila(u.id)).password_hash;
  const r = await llamar('PUT', '/auth/password', u.token, { password_actual: 'no-es-esta-1', password_nuevo: 'Clave-nueva-2' });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(r.json.error, /contraseña actual/i);
  assert.equal((await fila(u.id)).password_hash, antes);
});

test('C12 · la contraseña nueva se valida: mínimo 8, distinta de la actual, textos', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  const casos = [
    [{ password_actual: CLAVE, password_nuevo: 'corta1' }, /al menos 8/],
    [{ password_actual: CLAVE, password_nuevo: CLAVE }, /distinta/i],
    [{ password_actual: CLAVE }, /obligatori|nueva/i],
    [{ password_nuevo: 'Clave-nueva-2' }, /obligatori|actual/i],
    [{ password_actual: 123, password_nuevo: 'Clave-nueva-2' }, /inválid|texto/i],
    [{ password_actual: CLAVE, password_nuevo: ['a'.repeat(9)] }, /inválid|texto/i],
    [{ password_actual: CLAVE, password_nuevo: 'x'.repeat(201) }, /demasiado larga|200/i],
  ];
  const antes = (await fila(u.id)).password_hash;
  for (const [cuerpo, esperado] of casos) {
    const r = await llamar('PUT', '/auth/password', u.token, cuerpo);
    assert.equal(r.status, 400, `${JSON.stringify(cuerpo)} → ${r.status} ${JSON.stringify(r.json)}`);
    assert.match(r.json.error, esperado);
  }
  assert.equal((await fila(u.id)).password_hash, antes);
});

test('C12 · una cuenta creada solo con Google (sin contraseña) recibe un mensaje claro, no un error 500', { skip: OMITIR }, async () => {
  const u = await crearAlumno({ conClave: false });
  const r = await llamar('PUT', '/auth/password', u.token, { password_actual: 'lo-que-sea-1', password_nuevo: 'Clave-nueva-2' });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(r.json.error, /Google/);
});

test('C12 · sin token → 401', { skip: OMITIR }, async () => {
  const r = await llamar('PUT', '/auth/password', null, { password_actual: CLAVE, password_nuevo: 'Clave-nueva-2' });
  assert.equal(r.status, 401);
});

test('C12 · tras 5 contraseñas actuales incorrectas seguidas se bloquea un rato (429), incluso con la correcta', { skip: OMITIR }, async () => {
  const u = await crearAlumno();
  for (let i = 0; i < 5; i++) {
    const r = await llamar('PUT', '/auth/password', u.token, { password_actual: `mala-${i}-contra`, password_nuevo: 'Clave-nueva-2' });
    assert.equal(r.status, 400, `intento ${i + 1}: ${r.status}`);
  }
  const bloqueado = await llamar('PUT', '/auth/password', u.token, { password_actual: CLAVE, password_nuevo: 'Clave-nueva-2' });
  assert.equal(bloqueado.status, 429, JSON.stringify(bloqueado.json));
  assert.match(bloqueado.json.error, /intentos/i);
  assert.ok(await bcrypt.compare(CLAVE, (await fila(u.id)).password_hash), 'la contraseña no cambió');
});
