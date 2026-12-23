// Ajustes de la cuenta para los 3 roles (servidor):
//   PUT    /api/auth/email   cambia el correo propio (formato, no repetido, token nuevo)
//   PUT    /api/auth/foto    guarda la foto de perfil (data URL jpeg/png/webp, hasta 1 MB)
//   DELETE /api/auth/foto    la borra
//   (PUT /api/auth/me y PUT /api/auth/password ya existen del Bug 12: aquí se comprueba que siguen valiendo para maestro y admin)
// Monta el router REAL de server/routes/auth.js en una app Express con el MISMO orden de analizadores que server/index.js
// (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/ajustes.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios aj_*@example.test. Nunca crea ni elimina tablas.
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
  app.use('/api/auth/foto', express.json({ limit: '2mb' }));   // igual que server/index.js
  app.use(express.json());
  app.use('/api/auth', auth);
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    await pool.query(`DELETE FROM usuarios WHERE email LIKE $1`, [`aj_${SUFIJO}_%@example.test`]);
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'aj_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

/** Crea un usuario de prueba del rol dado con contraseña CLAVE y devuelve su token. */
async function crearUsuario(rol = 'alumno', { foto = null } = {}) {
  const email = `aj_${SUFIJO}_${++n}@example.test`;
  const hash = await bcrypt.hash(CLAVE, 4);
  const { rows: [u] } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id, foto_perfil)
     SELECT $1, $2, $3, id, $4 FROM roles WHERE nombre = $5 RETURNING id, rol_id`,
    [`Prueba ${rol} ${n}`, email, hash, foto, rol]);
  const token = jwt.sign({ id: u.id, nombre_completo: `Prueba ${rol} ${n}`, email, rol_id: u.rol_id, rol_nombre: rol }, SECRETO, { expiresIn: '1h' });
  return { id: u.id, email, token, rol };
}
async function llamar(metodo, ruta, token, cuerpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  let json = null;
  try { json = await r.json(); } catch { /* vacío */ }
  return { status: r.status, json };
}
const fila = async (id) => (await pool.query(`SELECT nombre_completo, email, foto_perfil, password_hash FROM usuarios WHERE id = $1`, [id])).rows[0];

const dataUrl = (tipo, bytes) => `data:image/${tipo};base64,${Buffer.from(bytes).toString('base64')}`;
const JPEG = dataUrl('jpeg', [0xFF, 0xD8, 0xFF, 0xE0, ...new Array(200).fill(7)]);
const PNG = dataUrl('png', [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...new Array(200).fill(7)]);
const WEBP = dataUrl('webp', [...Buffer.from('RIFF'), 1, 2, 3, 4, ...Buffer.from('WEBP'), ...new Array(200).fill(7)]);

/* ═════════════ Los 3 roles pueden editar sus datos y su contraseña (Bug 12) ═════════════ */

for (const rol of ['alumno', 'maestro', 'admin']) {
  test(`A4/A8/A9 · ${rol}: cambia su nombre, cambia su contraseña con la actual y una actual incorrecta da 400 (NO 401)`, { skip: OMITIR }, async () => {
    const u = await crearUsuario(rol);
    const nombre = await llamar('PUT', '/auth/me', u.token, { nombre_completo: 'Nombre Nuevo' });
    assert.equal(nombre.status, 200);
    assert.equal(nombre.json.user.nombre_completo, 'Nombre Nuevo');
    assert.equal(jwt.verify(nombre.json.token, SECRETO).nombre_completo, 'Nombre Nuevo');

    const mal = await llamar('PUT', '/auth/password', u.token, { password_actual: 'incorrecta-123', password_nuevo: 'Otra-clave-99' });
    assert.equal(mal.status, 400, 'una contraseña actual incorrecta NO puede ser 401: el cliente lo leería como sesión vencida');
    assert.match(mal.json.error, /actual no es correcta/);

    const bien = await llamar('PUT', '/auth/password', u.token, { password_actual: CLAVE, password_nuevo: 'Otra-clave-99' });
    assert.equal(bien.status, 200);
    assert.ok(await bcrypt.compare('Otra-clave-99', (await fila(u.id)).password_hash));
  });
}

/* ═════════════ PUT /api/auth/email ═════════════ */

test('A5 · cambiar el correo a uno válido → 200, token y usuario con el correo nuevo (en minúsculas y sin espacios)', { skip: OMITIR }, async () => {
  const u = await crearUsuario('maestro');
  const nuevo = `aj_${SUFIJO}_nuevo1@example.test`;
  const r = await llamar('PUT', '/auth/email', u.token, { nuevo_email: `  ${nuevo.toUpperCase()}  ` });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.email, nuevo);
  assert.equal(jwt.verify(r.json.token, SECRETO).email, nuevo);
  assert.equal(jwt.verify(r.json.token, SECRETO).id, u.id);
  assert.equal(jwt.verify(r.json.token, SECRETO).rol_nombre, 'maestro');
  assert.equal((await fila(u.id)).email, nuevo);
});

test('A5b · después de cambiar el correo, el login con el correo nuevo funciona y con el viejo ya no', { skip: OMITIR }, async () => {
  const u = await crearUsuario('alumno');
  const nuevo = `aj_${SUFIJO}_nuevo2@example.test`;
  assert.equal((await llamar('PUT', '/auth/email', u.token, { nuevo_email: nuevo })).status, 200);
  assert.equal((await llamar('POST', '/auth/login', null, { email: nuevo, password: CLAVE })).status, 200);
  assert.notEqual((await llamar('POST', '/auth/login', null, { email: u.email, password: CLAVE })).status, 200);
});

test('A6 · un correo que ya usa otro usuario (aunque cambie la capitalización) → 400 «Email ya registrado» y no se cambia nada', { skip: OMITIR }, async () => {
  const a = await crearUsuario('alumno');
  const b = await crearUsuario('admin');
  for (const intento of [b.email, b.email.toUpperCase()]) {
    const r = await llamar('PUT', '/auth/email', a.token, { nuevo_email: intento });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'Email ya registrado');
  }
  assert.equal((await fila(a.id)).email, a.email);
});

test('A7 · formato inválido, vacío, largo o que no es texto → 400; el mismo correo → 400; sin token → 401', { skip: OMITIR }, async () => {
  const u = await crearUsuario('alumno');
  for (const malo of ['abc', 'a@b', 'a b@c.com', '@c.com', 'a@.com', '', '   ', 123, null, { x: 1 }, `${'a'.repeat(250)}@example.test`]) {
    const r = await llamar('PUT', '/auth/email', u.token, { nuevo_email: malo });
    assert.equal(r.status, 400, `debería rechazar ${JSON.stringify(malo)?.slice(0, 30)}`);
  }
  assert.equal((await llamar('PUT', '/auth/email', u.token, {})).status, 400);
  assert.equal((await llamar('PUT', '/auth/email', u.token, { nuevo_email: u.email.toUpperCase() })).status, 400);
  assert.equal((await llamar('PUT', '/auth/email', null, { nuevo_email: 'x@example.test' })).status, 401);
  assert.equal((await fila(u.id)).email, u.email);
});

/* ═════════════ PUT/DELETE /api/auth/foto ═════════════ */

test('A10 · subir una foto JPG, PNG o WebP → 200 y queda en foto_perfil; GET /me la devuelve', { skip: OMITIR }, async () => {
  for (const [rol, foto] of [['alumno', JPEG], ['maestro', PNG], ['admin', WEBP]]) {
    const u = await crearUsuario(rol);
    const r = await llamar('PUT', '/auth/foto', u.token, { foto_base64: foto });
    assert.equal(r.status, 200, `${rol}: ${JSON.stringify(r.json)}`);
    assert.equal((await fila(u.id)).foto_perfil, foto);
    assert.equal((await llamar('GET', '/auth/me', u.token)).json.user.foto_perfil, foto);
  }
});

test('A10b · reemplaza la foto de Google (URL https) y no toca la de otros usuarios', { skip: OMITIR }, async () => {
  const u = await crearUsuario('alumno', { foto: 'https://lh3.googleusercontent.com/a/foto-de-google' });
  const otro = await crearUsuario('alumno', { foto: 'https://lh3.googleusercontent.com/a/otra' });
  assert.equal((await llamar('PUT', '/auth/foto', u.token, { foto_base64: JPEG })).status, 200);
  assert.equal((await fila(u.id)).foto_perfil, JPEG);
  assert.equal((await fila(otro.id)).foto_perfil, 'https://lh3.googleusercontent.com/a/otra');
});

test('A10c · tipos no permitidos, texto que no es base64, bytes que no son imagen o cuerpo vacío → 400; sin token → 401', { skip: OMITIR }, async () => {
  const u = await crearUsuario('alumno');
  const malas = [
    dataUrl('gif', [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 2, 3, 4]),
    dataUrl('svg+xml', Buffer.from('<svg onload="alert(1)"/>')),
    'data:text/html;base64,PGgxPmhvbGE8L2gxPg==',
    'https://example.test/foto.jpg',
    'data:image/jpeg;base64,no es base64 !!!',
    'data:image/jpeg;base64,',
    dataUrl('jpeg', Buffer.from('esto es texto, no una imagen JPEG')),
    dataUrl('png', [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
    dataUrl('webp', Buffer.from('RIFF0000WAVE0000000000')),
    '', 123, null, { x: 1 },
  ];
  for (const m of malas) {
    const r = await llamar('PUT', '/auth/foto', u.token, { foto_base64: m });
    assert.equal(r.status, 400, `debería rechazar ${String(JSON.stringify(m)).slice(0, 50)}`);
  }
  assert.equal((await llamar('PUT', '/auth/foto', u.token, {})).status, 400);
  assert.equal((await llamar('PUT', '/auth/foto', null, { foto_base64: JPEG })).status, 401);
  assert.equal((await fila(u.id)).foto_perfil, null);
});

test('A11 · una foto de más de 1 MB → 400 «La foto es demasiado grande» y no se guarda', { skip: OMITIR }, async () => {
  const u = await crearUsuario('alumno');
  const grande = dataUrl('jpeg', [0xFF, 0xD8, 0xFF, 0xE0, ...new Array(1024 * 1024 + 10).fill(7)]);   // ~1,4 MB en base64, dentro del tope de 2 MB del analizador
  const r = await llamar('PUT', '/auth/foto', u.token, { foto_base64: grande });
  assert.equal(r.status, 400);
  assert.match(r.json.error, /La foto es demasiado grande/);
  assert.equal((await fila(u.id)).foto_perfil, null);
  // Justo por debajo del límite sí entra
  const justa = dataUrl('jpeg', [0xFF, 0xD8, 0xFF, 0xE0, ...new Array(1024 * 1024 - 8).fill(7)]);
  assert.equal((await llamar('PUT', '/auth/foto', u.token, { foto_base64: justa })).status, 200);
});

test('A12 · eliminar la foto → 200 y foto_perfil queda NULL (también si no tenía); sin token → 401', { skip: OMITIR }, async () => {
  const u = await crearUsuario('maestro', { foto: JPEG });
  const r = await llamar('DELETE', '/auth/foto', u.token);
  assert.equal(r.status, 200);
  assert.equal((await fila(u.id)).foto_perfil, null);
  assert.equal((await llamar('DELETE', '/auth/foto', u.token)).status, 200);
  assert.equal((await llamar('DELETE', '/auth/foto', null)).status, 401);
});
