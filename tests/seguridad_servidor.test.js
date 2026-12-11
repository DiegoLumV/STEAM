// Seguridad del servidor (reporte de testers, 2 dic 2026): fixes 3, 4 y 8.
//   Fix 3  POST /api/auth/register  → contraseña mínima y rol validados EN EL SERVIDOR (nunca admin desde el registro público)
//   Fix 4  GET  /api/guardado(/meta)?alumno_id=X → solo el propio alumno, su maestro (curso) o un admin
//   Fix 8  PUT  /api/progreso-modulos → no se puede marcar un módulo completo sin el avance previo registrado en el servidor
// Monta los routers REALES en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/seguridad_servidor.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra datos creados aquí (usuarios seg_*@example.test,
// un curso de prueba y sus guardados/avances). Nunca crea ni elimina tablas.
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
const MODULOS = ['intro', 'math', 'science', 'engineering', 'tech', 'arts'];

let pool, jwt, server, base;
let verificada = false;
const U = {};              // usuarios de prueba: { clave: { id, token, email } }
let rutaPrueba = null;     // curso de prueba del maestro M

/* ───────── preparación ───────── */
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
  const guardado = await import('../server/routes/guardado.js');
  const progreso = (await import('../server/routes/progreso.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/auth', auth);              // mismo montaje que server/index.js
  app.use('/api', guardado.beaconRouter);
  app.use('/api', guardado.default);
  app.use('/api', progreso);
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;

  for (const [k, rol] of [['a', 'alumno'], ['b', 'alumno'], ['c', 'alumno'], ['p', 'alumno'], ['q', 'alumno'], ['m', 'maestro'], ['n', 'maestro'], ['z', 'admin']]) {
    const email = `seg_${SUFIJO}_${k}@example.test`;
    const { rows } = await pool.query(
      `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
       SELECT $1, $2, 'x', id FROM roles WHERE nombre = $3 RETURNING id, rol_id`, [`Prueba seguridad ${k}`, email, rol]);
    U[k] = { id: rows[0].id, email, token: firmar(rows[0].id, email, rows[0].rol_id, rol) };
  }

  // Curso del maestro M con el alumno B inscrito (el modelo de maestro.js: avance_rutas + rutas_aprendizaje.profesor_id)
  const { rows: [r] } = await pool.query(
    `INSERT INTO rutas_aprendizaje (profesor_id, titulo, orden_secuencia) VALUES ($1, $2, 1) RETURNING id`, [U.m.id, `Curso prueba seguridad ${SUFIJO}`]);
  rutaPrueba = r.id;
  await pool.query(`INSERT INTO avance_rutas (alumno_id, ruta_id, detalle_avance) VALUES ($1, $2, '{}')`, [U.b.id, rutaPrueba]);

  // Un guardado distinguible por alumno (A y B)
  for (const k of ['a', 'b']) {
    await pool.query(
      `INSERT INTO proyecto_guardados (usuario_id, proyecto_id, slot, schema_version, estado, progreso)
       VALUES ($1, 1, 1, 2, $2, '{}')`,
      [U[k].id, { v: 2, objetos: [], contador: 1, progreso: {}, terreno: { excavacion: null }, hitos: {}, dueno: k }]);
  }
});

function firmar(id, email, rolId, rolNombre) {
  return jwt.sign({ id, nombre_completo: `Prueba ${id}`, email, rol_id: rolId, rol_nombre: rolNombre }, SECRETO);
}

/* ───────── limpieza: siempre; solo datos creados aquí ───────── */
after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    await new Promise(r => setTimeout(r, 300));
    const { rows } = await pool.query(`SELECT id FROM usuarios WHERE email LIKE $1`, [`seg_${SUFIJO}_%@example.test`]);
    const ids = rows.map(r => r.id);
    if (ids.length) {
      await pool.query('DELETE FROM avance_rutas WHERE alumno_id = ANY($1) OR ruta_id = $2', [ids, rutaPrueba]);
      await pool.query('DELETE FROM rutas_aprendizaje WHERE id = $1 AND profesor_id = ANY($2)', [rutaPrueba, ids]);
      await pool.query('DELETE FROM proyecto_guardados_hist WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM proyecto_guardados WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM registro_actividad WHERE usuario_id = ANY($1)', [ids]);
      await pool.query('DELETE FROM usuarios WHERE id = ANY($1)', [ids]);
    }
    const { rows: [r] } = await pool.query(
      `SELECT (SELECT count(*) FROM usuarios WHERE email LIKE 'seg_%@example.test') AS usuarios,
              (SELECT count(*) FROM rutas_aprendizaje WHERE titulo LIKE 'Curso prueba seguridad%') AS cursos`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

/* ───────── utilidades ───────── */
async function http(metodo, ruta, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let cuerpo;
  if (body !== undefined) { cuerpo = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const r = await fetch(base + ruta, { method: metodo, headers, body: cuerpo });
  const texto = await r.text();
  let json = null;
  try { json = JSON.parse(texto); } catch { /* vacío o HTML */ }
  return { status: r.status, json, texto };
}
const registrar = (cuerpo) => http('POST', '/auth/register', { body: cuerpo });
let n = 0;
const datosRegistro = (extra = {}) => ({ nombre_completo: 'Persona de prueba', email: `seg_${SUFIJO}_reg${++n}@example.test`, password: 'Clave-segura-1', ...extra });
const rolEnBD = async email => (await pool.query(`SELECT r.nombre FROM usuarios u JOIN roles r ON r.id = u.rol_id WHERE u.email = $1`, [email])).rows[0]?.nombre ?? null;
const decodificar = t => jwt.decode(t);

/* ═════════════ FIX 3 · registro: validación en el servidor ═════════════ */
test('FIX 3 · contraseña de 3 caracteres → 400 y no se crea la cuenta', { skip: OMITIR }, async () => {
  const d = datosRegistro({ password: '123' });
  const r = await registrar(d);
  assert.equal(r.status, 400);
  assert.equal(await rolEnBD(d.email), null);
});

test('FIX 3 · contraseña de 6 y de 7 caracteres → 400 (mínimo 8)', { skip: OMITIR }, async () => {
  for (const password of ['abcdef', '1234567']) {
    const d = datosRegistro({ password });
    const r = await registrar(d);
    assert.equal(r.status, 400, `"${password}" debió rechazarse`);
    assert.match(r.json.error, /8/);
    assert.equal(await rolEnBD(d.email), null);
  }
});

test('FIX 3 · contraseña que no es texto (número, arreglo, objeto) → 400, no 500', { skip: OMITIR }, async () => {
  for (const password of [12345678, ['abcdefgh'], { x: 'abcdefgh' }]) {
    const r = await registrar(datosRegistro({ password }));
    assert.equal(r.status, 400, JSON.stringify(password));
  }
});

test('FIX 3 · nombre o correo que no son texto → 400, no 500', { skip: OMITIR }, async () => {
  assert.equal((await registrar(datosRegistro({ email: 12345 }))).status, 400);
  assert.equal((await registrar(datosRegistro({ nombre_completo: { a: 1 } }))).status, 400);
});

test('FIX 3 · rol "admin" desde el registro público → 403 y no se crea la cuenta', { skip: OMITIR }, async () => {
  for (const rol of ['admin', 'ADMIN', ' Admin ']) {
    const d = datosRegistro({ rol });
    const r = await registrar(d);
    assert.equal(r.status, 403, `rol ${JSON.stringify(rol)}`);
    assert.equal(r.json.token, undefined);
    assert.equal(await rolEnBD(d.email), null, 'no debe existir la cuenta');
  }
});

test('FIX 3 · rol desconocido o de otro tipo → 400 (solo alumno o maestro)', { skip: OMITIR }, async () => {
  for (const rol of ['superusuario', '', 7, ['admin'], { nombre: 'admin' }]) {
    const d = datosRegistro({ rol });
    const r = await registrar(d);
    assert.equal(r.status, 400, `rol ${JSON.stringify(rol)}`);
    assert.equal(await rolEnBD(d.email), null);
  }
});

test('FIX 3 · rol "maestro" se respeta: cuenta maestro y el token/usuario lo dicen (rol_nombre)', { skip: OMITIR }, async () => {
  const d = datosRegistro({ rol: 'maestro' });
  const r = await registrar(d);
  assert.equal(r.status, 201);
  assert.equal(await rolEnBD(d.email), 'maestro');
  assert.equal(r.json.user.rol_nombre, 'maestro');
  assert.equal(decodificar(r.json.token).rol_nombre, 'maestro');
});

test('FIX 3 · sin rol (o "alumno") → alumno, con rol_nombre en token y usuario', { skip: OMITIR }, async () => {
  for (const extra of [{}, { rol: 'alumno' }]) {
    const d = datosRegistro(extra);
    const r = await registrar(d);
    assert.equal(r.status, 201);
    assert.equal(await rolEnBD(d.email), 'alumno');
    assert.equal(r.json.user.rol_nombre, 'alumno');
    assert.equal(decodificar(r.json.token).rol_nombre, 'alumno');
  }
});

test('FIX 3 · contraseña de 8 caracteres exactos sí se acepta', { skip: OMITIR }, async () => {
  assert.equal((await registrar(datosRegistro({ password: 'abcd1234' }))).status, 201);
});

/* ═════════════ FIX 4 · ?alumno_id= sin validar ═════════════ */
for (const ruta of ['/guardado', '/guardado/meta']) {
  test(`FIX 4 · ${ruta}: un alumno que pide la casa de OTRO alumno → 403`, { skip: OMITIR }, async () => {
    const r = await http('GET', `${ruta}?alumno_id=${U.b.id}`, { token: U.a.token });
    assert.equal(r.status, 403);
    assert.equal(r.json?.estado, undefined, 'no debe filtrar el estado del otro alumno');
  });

  test(`FIX 4 · ${ruta}: un alumno que pide su PROPIO id sí puede`, { skip: OMITIR }, async () => {
    const r = await http('GET', `${ruta}?alumno_id=${U.a.id}`, { token: U.a.token });
    assert.equal(r.status, 200);
    if (ruta === '/guardado') assert.equal(r.json.estado.dueno, 'a');
  });

  test(`FIX 4 · ${ruta}: maestro con el alumno en SU curso → 200 con los datos de ese alumno`, { skip: OMITIR }, async () => {
    const r = await http('GET', `${ruta}?alumno_id=${U.b.id}`, { token: U.m.token });
    assert.equal(r.status, 200);
    if (ruta === '/guardado') assert.equal(r.json.estado.dueno, 'b');
  });

  test(`FIX 4 · ${ruta}: maestro con un alumno que NO es de su curso → 403`, { skip: OMITIR }, async () => {
    assert.equal((await http('GET', `${ruta}?alumno_id=${U.a.id}`, { token: U.m.token })).status, 403);   // A no está inscrito en el curso de M
    assert.equal((await http('GET', `${ruta}?alumno_id=${U.b.id}`, { token: U.n.token })).status, 403);   // B es de M, no de N
  });

  test(`FIX 4 · ${ruta}: admin puede consultar a cualquier alumno`, { skip: OMITIR }, async () => {
    const r = await http('GET', `${ruta}?alumno_id=${U.a.id}`, { token: U.z.token });
    assert.equal(r.status, 200);
  });

  test(`FIX 4 · ${ruta}: token que AFIRMA ser maestro pero en la base ya es alumno → 403 (el rol se lee de la base)`, { skip: OMITIR }, async () => {
    const rolAlumno = (await pool.query(`SELECT rol_id FROM usuarios WHERE id = $1`, [U.c.id])).rows[0].rol_id;
    const tokenViejo = firmar(U.c.id, U.c.email, rolAlumno, 'maestro');       // JWT emitido cuando era maestro
    assert.equal((await http('GET', `${ruta}?alumno_id=${U.b.id}`, { token: tokenViejo })).status, 403);
  });

  test(`FIX 4 · ${ruta}: alumno_id no numérico → 400`, { skip: OMITIR }, async () => {
    for (const v of ['abc', '1;DROP', '-1', '0', '1.5']) {
      const r = await http('GET', `${ruta}?alumno_id=${encodeURIComponent(v)}`, { token: U.m.token });
      assert.equal(r.status, 400, `alumno_id=${v}`);
    }
  });

  test(`FIX 4 · ${ruta}: sin alumno_id cada quien ve lo suyo (alumno y maestro)`, { skip: OMITIR }, async () => {
    const a = await http('GET', ruta, { token: U.a.token });
    assert.equal(a.status, 200);
    if (ruta === '/guardado') assert.equal(a.json.estado.dueno, 'a');
    assert.equal((await http('GET', ruta, { token: U.m.token })).status, 404);   // el maestro no tiene casa guardada propia
  });
}

/* ═════════════ FIX 8 · progreso falso ═════════════ */
const putProg = (k, completed) => http('PUT', '/progreso-modulos', { token: U[k].token, body: { completed } });
const getProg = k => http('GET', '/progreso-modulos', { token: U[k].token });
const vacio = () => Object.fromEntries(MODULOS.map(m => [m, []]));
const completo = () => Object.fromEntries(MODULOS.map(m => [m, [1, 2, 3, 4, 5, 6]]));
const ordenado = a => [...(a || [])].sort((x, y) => x - y);

test('FIX 8 · marcar TODO completo de golpe (36 lecciones) → 400 y no se guarda nada', { skip: OMITIR }, async () => {
  const r = await putProg('p', completo());
  assert.equal(r.status, 400);
  const g = await getProg('p');
  assert.equal(g.json.completed, null, 'no debe quedar progreso falso');
});

test('FIX 8 · un módulo completo de golpe ([1..6] sin registro previo) → 400', { skip: OMITIR }, async () => {
  const r = await putProg('p', { ...vacio(), intro: [1, 2, 3, 4, 5, 6] });
  assert.equal(r.status, 400);
  assert.equal((await getProg('p')).json.completed, null);
});

test('FIX 8 · saltarse una lección ([1,3] o [2] solo) → 400', { skip: OMITIR }, async () => {
  assert.equal((await putProg('p', { ...vacio(), intro: [2] })).status, 400);
  assert.equal((await putProg('p', { ...vacio(), intro: [1, 3] })).status, 400);
  assert.equal((await getProg('p')).json.completed, null);
});

test('FIX 8 · avanzar de a una lección en orden sí funciona (1 → 2 → 3), módulo por módulo', { skip: OMITIR }, async () => {
  for (const paso of [[1], [1, 2], [1, 2, 3]]) {
    const r = await putProg('q', { ...vacio(), intro: paso });
    assert.equal(r.status, 200, `intro ${JSON.stringify(paso)}`);
  }
  assert.deepEqual(ordenado((await getProg('q')).json.completed.intro), [1, 2, 3]);
  // otro módulo avanza de forma independiente, sin perder el anterior
  assert.equal((await putProg('q', { ...vacio(), intro: [1, 2, 3], math: [1] })).status, 200);
  const c = (await getProg('q')).json.completed;
  assert.deepEqual(ordenado(c.intro), [1, 2, 3]);
  assert.deepEqual(ordenado(c.math), [1]);
});

test('FIX 8 · dos lecciones nuevas en un mismo módulo en una sola petición → 400 y se conserva lo guardado', { skip: OMITIR }, async () => {
  const antes = ordenado((await getProg('q')).json.completed.intro);       // [1,2,3] del test anterior
  const r = await putProg('q', { ...vacio(), intro: [1, 2, 3, 4, 5], math: [1] });
  assert.equal(r.status, 400);
  assert.deepEqual(ordenado((await getProg('q')).json.completed.intro), antes);
});

test('FIX 8 · una petición vieja o vacía NO borra el progreso ya guardado', { skip: OMITIR }, async () => {
  const r = await putProg('q', vacio());
  assert.equal(r.status, 200);
  const c = (await getProg('q')).json.completed;
  assert.deepEqual(ordenado(c.intro), [1, 2, 3]);
  assert.deepEqual(ordenado(c.math), [1]);
});

test('FIX 8 · formas inválidas → 400 (módulo desconocido, lección fuera de 1..6, no entera, no arreglo)', { skip: OMITIR }, async () => {
  for (const cuerpo of [
    { ...vacio(), hacker: [1] }, { ...vacio(), intro: [7] }, { ...vacio(), intro: [0] }, { ...vacio(), intro: [1.5] },
    { ...vacio(), intro: ['1'] }, { ...vacio(), intro: 'todo' }, { ...vacio(), intro: [1, 1, 1, 1, 1, 1, 1] }, [], 'x', 5,
  ]) {
    const r = await putProg('p', cuerpo);
    assert.equal(r.status, 400, JSON.stringify(cuerpo).slice(0, 60));
  }
  assert.equal((await getProg('p')).json.completed, null);
});

test('FIX 8 · el progreso de un alumno no afecta al de otro', { skip: OMITIR }, async () => {
  assert.equal((await putProg('p', { ...vacio(), arts: [1] })).status, 200);
  assert.deepEqual(ordenado((await getProg('p')).json.completed.arts), [1]);
  assert.equal(ordenado((await getProg('q')).json.completed.arts).length, 0);
});

test('FIX 8 · repetir el mismo progreso es idempotente (200)', { skip: OMITIR }, async () => {
  assert.equal((await putProg('p', { ...vacio(), arts: [1] })).status, 200);
  assert.deepEqual(ordenado((await getProg('p')).json.completed.arts), [1]);
});
