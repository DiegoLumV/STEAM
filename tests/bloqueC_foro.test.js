// Bloque C · «Foro de preguntas funcional» (servidor): server/routes/cuestionario.js
//   · límites de texto (título 200, cuerpo 2000, respuesta 1000) y tipos: nunca un 500 por un dato mal formado
//   · ids inválidos → 400, inexistentes → 404 (antes: 500)
//   · doble envío: la misma pregunta / respuesta idéntica del mismo usuario en pocos segundos → 409
//   · editar la propia pregunta / respuesta (PUT) — solo el autor
//   · borrar: el autor, o un maestro / admin (el rol se lee de la BASE, no del token)
//   · la lista trae es_mio / puede_borrar y se limita a las 100 más recientes
// Monta el router REAL de server/routes/cuestionario.js en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/bloqueC_foro.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra usuarios c13_*@example.test (sus preguntas y respuestas
// se van en cascada). Nunca crea ni elimina tablas ni columnas.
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
  const express = (await import('express')).default;
  const rutas = (await import('../server/routes/cuestionario.js')).default;
  const app = express();
  app.use(express.json());
  app.use('/api', rutas);                  // mismo montaje que server/index.js
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    await pool.query(`DELETE FROM usuarios WHERE email LIKE $1`, [`c13_${SUFIJO}_%@example.test`]);
    const { rows: [r] } = await pool.query(
      `SELECT (SELECT count(*) FROM usuarios WHERE email LIKE 'c13_%@example.test') AS usuarios,
              (SELECT count(*) FROM casa_preguntas p JOIN usuarios u ON u.id = p.autor_id WHERE u.email LIKE 'c13_%@example.test') AS preguntas`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

/** Crea un usuario de prueba con el rol dado y devuelve su token (el token puede declarar OTRO rol para probar que no se confía en él). */
async function crearUsuario(rol = 'alumno', { rolEnToken } = {}) {
  const email = `c13_${SUFIJO}_${++n}@example.test`;
  const { rows: [u] } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
     SELECT $1, $2, NULL, id FROM roles WHERE nombre = $3 RETURNING id, rol_id`,
    [`Foro ${rol} ${n}`, email, rol]);
  const token = jwt.sign({ id: u.id, nombre_completo: `Foro ${rol} ${n}`, email, rol_id: u.rol_id, rol_nombre: rolEnToken || rol }, SECRETO, { expiresIn: '1h' });
  return { id: u.id, email, token, rol };
}
async function llamar(metodo, ruta, token, cuerpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: AbortSignal.timeout(4000) });   // una petición colgada falla, no cuelga la corrida
  let json = null;
  try { json = await r.json(); } catch { /* vacío */ }
  return { status: r.status, json };
}
let k = 0;
const unico = (t = 'texto') => `${t} ${SUFIJO} ${++k}`;
async function publicar(u, extra = {}) {
  const r = await llamar('POST', '/preguntas', u.token, { proyecto_id: 1, titulo: unico('¿Pregunta'), cuerpo: 'Contexto', ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.id;
}
async function responder(u, preguntaId, cuerpo = unico('Respuesta')) {
  const r = await llamar('POST', `/preguntas/${preguntaId}/respuestas`, u.token, { cuerpo });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.id;
}
const filaPregunta = async id => (await pool.query(`SELECT titulo, cuerpo, autor_id FROM casa_preguntas WHERE id = $1`, [id])).rows[0];
const filaRespuesta = async id => (await pool.query(`SELECT cuerpo, autor_id FROM casa_respuestas WHERE id = $1`, [id])).rows[0];

/* ═════════════ Publicar pregunta: límites y tipos ═════════════ */
test('C13 · publicar: el título admite hasta 200, el cuerpo hasta 2000 y se guardan recortados', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const r = await llamar('POST', '/preguntas', a.token, { proyecto_id: 1, titulo: '  ' + 'T'.repeat(200) + '  ', cuerpo: '  ' + 'c'.repeat(2000) + '  ' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const f = await filaPregunta(r.json.id);
  assert.equal(f.titulo.length, 200);
  assert.equal(f.cuerpo.length, 2000);
});

test('C13 · publicar: cuerpo de más de 2000 caracteres → 400 con mensaje claro y no se guarda nada', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const titulo = unico('¿Cuerpo largo');
  const r = await llamar('POST', '/preguntas', a.token, { proyecto_id: 1, titulo, cuerpo: 'c'.repeat(2001) });
  assert.equal(r.status, 400, JSON.stringify(r.json));
  assert.match(r.json.error, /2000/);
  assert.equal((await pool.query(`SELECT 1 FROM casa_preguntas WHERE titulo = $1`, [titulo])).rowCount, 0);
});

test('C13 · publicar: título de más de 200 → 400 (como antes) y título vacío o solo espacios → 400', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  for (const titulo of ['T'.repeat(201), '', '    ']) {
    const r = await llamar('POST', '/preguntas', a.token, { proyecto_id: 1, titulo });
    assert.equal(r.status, 400, `título ${JSON.stringify(titulo.slice(0, 10))}: ${JSON.stringify(r.json)}`);
  }
});

test('C13 · publicar: título o cuerpo que no son texto (número, objeto, lista) → 400, nunca 500', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  for (const malo of [123, { x: 1 }, ['a'], true]) {
    const r1 = await llamar('POST', '/preguntas', a.token, { proyecto_id: 1, titulo: malo });
    assert.equal(r1.status, 400, `titulo=${JSON.stringify(malo)} → ${r1.status} ${JSON.stringify(r1.json)}`);
    const r2 = await llamar('POST', '/preguntas', a.token, { proyecto_id: 1, titulo: unico('¿Cuerpo raro'), cuerpo: malo });
    assert.equal(r2.status, 400, `cuerpo=${JSON.stringify(malo)} → ${r2.status} ${JSON.stringify(r2.json)}`);
  }
});

test('C13 · publicar: proyecto inexistente → 404 y proyecto que no es un número → 400 (antes: 500)', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const r1 = await llamar('POST', '/preguntas', a.token, { proyecto_id: 987654, titulo: unico('¿Proyecto') });
  assert.equal(r1.status, 404, JSON.stringify(r1.json));
  for (const malo of ['abc', -1, 0, 1.5, {}]) {
    const r = await llamar('POST', '/preguntas', a.token, { proyecto_id: malo, titulo: unico('¿Proyecto') });
    assert.equal(r.status, 400, `proyecto_id=${JSON.stringify(malo)} → ${r.status}`);
  }
});

test('C13 · publicar sin proyecto_id sigue usando el proyecto 1 (compatibilidad)', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const r = await llamar('POST', '/preguntas', a.token, { titulo: unico('¿Sin proyecto') });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal((await pool.query(`SELECT proyecto_id FROM casa_preguntas WHERE id = $1`, [r.json.id])).rows[0].proyecto_id, 1);
});

/* ═════════════ Responder: límites, tipos e ids ═════════════ */
test('C13 · responder: hasta 1000 caracteres; 1001 → 400; vacía o no-texto → 400', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const q = await publicar(a);
  const ok = await llamar('POST', `/preguntas/${q}/respuestas`, a.token, { cuerpo: 'r'.repeat(1000) });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  const largo = await llamar('POST', `/preguntas/${q}/respuestas`, a.token, { cuerpo: 'r'.repeat(1001) });
  assert.equal(largo.status, 400, JSON.stringify(largo.json));
  assert.match(largo.json.error, /1000/);
  for (const malo of ['', '   ', 5, { a: 1 }, null]) {
    const r = await llamar('POST', `/preguntas/${q}/respuestas`, a.token, { cuerpo: malo });
    assert.equal(r.status, 400, `cuerpo=${JSON.stringify(malo)} → ${r.status}`);
  }
});

test('C13 · id de pregunta inválido → 400 y pregunta inexistente → 404 en detalle, respuesta y borrado (antes: 500)', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  for (const malo of ['abc', '1abc', '-3', '0', '99999999999999999999999']) {
    assert.equal((await llamar('GET', `/preguntas/${malo}`, a.token)).status, 400, `GET ${malo}`);
    assert.equal((await llamar('POST', `/preguntas/${malo}/respuestas`, a.token, { cuerpo: 'hola' })).status, 400, `POST respuesta ${malo}`);
    assert.equal((await llamar('DELETE', `/preguntas/${malo}`, a.token)).status, 400, `DELETE ${malo}`);
    assert.equal((await llamar('PUT', `/preguntas/${malo}`, a.token, { titulo: 'x' })).status, 400, `PUT ${malo}`);
  }
  assert.equal((await llamar('GET', '/preguntas/987654321', a.token)).status, 404);
  assert.equal((await llamar('POST', '/preguntas/987654321/respuestas', a.token, { cuerpo: 'hola' })).status, 404);
  assert.equal((await llamar('DELETE', '/preguntas/987654321', a.token)).status, 404);
  assert.equal((await llamar('PUT', '/preguntas/987654321', a.token, { titulo: 'x' })).status, 404);
});

/* ═════════════ Doble envío ═════════════ */
test('C13 · doble envío: la misma pregunta dos veces seguidas del mismo usuario → la segunda es 409 y queda UNA sola fila', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const cuerpo = { proyecto_id: 1, titulo: unico('¿Doble clic'), cuerpo: 'igual' };
  const r1 = await llamar('POST', '/preguntas', a.token, cuerpo);
  const r2 = await llamar('POST', '/preguntas', a.token, cuerpo);
  assert.equal(r1.status, 201, JSON.stringify(r1.json));
  assert.equal(r2.status, 409, JSON.stringify(r2.json));
  assert.equal((await pool.query(`SELECT 1 FROM casa_preguntas WHERE titulo = $1`, [cuerpo.titulo])).rowCount, 1);
});

test('C13 · doble envío simultáneo (dos peticiones a la vez) → una sola se guarda', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const cuerpo = { proyecto_id: 1, titulo: unico('¿Carrera'), cuerpo: '' };
  const [r1, r2] = await Promise.all([llamar('POST', '/preguntas', a.token, cuerpo), llamar('POST', '/preguntas', a.token, cuerpo)]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
  assert.equal((await pool.query(`SELECT 1 FROM casa_preguntas WHERE titulo = $1`, [cuerpo.titulo])).rowCount, 1);
});

test('C13 · el mismo texto de OTRO usuario, o un texto distinto del mismo, sí se acepta', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario();
  const cuerpo = { proyecto_id: 1, titulo: unico('¿Repetida'), cuerpo: 'x' };
  assert.equal((await llamar('POST', '/preguntas', a.token, cuerpo)).status, 201);
  assert.equal((await llamar('POST', '/preguntas', b.token, cuerpo)).status, 201);
  assert.equal((await llamar('POST', '/preguntas', a.token, { ...cuerpo, titulo: unico('¿Otra') })).status, 201);
});

test('C13 · doble envío de una respuesta idéntica → 409; la misma en otra pregunta o de otro usuario sí pasa', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario();
  const q1 = await publicar(a), q2 = await publicar(a);
  const texto = unico('Gracias');
  const r1 = await llamar('POST', `/preguntas/${q1}/respuestas`, b.token, { cuerpo: texto });
  const r2 = await llamar('POST', `/preguntas/${q1}/respuestas`, b.token, { cuerpo: texto });
  assert.equal(r1.status, 201, JSON.stringify(r1.json));
  assert.equal(r2.status, 409, JSON.stringify(r2.json));
  assert.equal((await llamar('POST', `/preguntas/${q2}/respuestas`, b.token, { cuerpo: texto })).status, 201);
  assert.equal((await llamar('POST', `/preguntas/${q1}/respuestas`, a.token, { cuerpo: texto })).status, 201);
  assert.equal((await pool.query(`SELECT 1 FROM casa_respuestas WHERE pregunta_id = $1 AND cuerpo = $2`, [q1, texto])).rowCount, 2);
});

/* ═════════════ Editar la propia pregunta ═════════════ */
test('C13 · el autor edita título y cuerpo de su pregunta (recortados) y queda en la BD', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const q = await publicar(a);
  const r = await llamar('PUT', `/preguntas/${q}`, a.token, { titulo: '  ¿Título corregido?  ', cuerpo: '  Cuerpo nuevo  ' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(await filaPregunta(q), { titulo: '¿Título corregido?', cuerpo: 'Cuerpo nuevo', autor_id: a.id });
  assert.equal(r.json.pregunta.titulo, '¿Título corregido?');
});

test('C13 · editar es parcial (solo el cuerpo deja el título) y el cuerpo puede quedar vacío', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const titulo = unico('¿Parcial');
  const q = await publicar(a, { titulo, cuerpo: 'antes' });
  assert.equal((await llamar('PUT', `/preguntas/${q}`, a.token, { cuerpo: '' })).status, 200);
  const f = await filaPregunta(q);
  assert.equal(f.titulo, titulo);
  assert.equal(f.cuerpo, '');
});

test('C13 · editar pregunta: título vacío, de más de 200, cuerpo de más de 2000, no-texto o sin campos → 400 y la fila no cambia', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const titulo = unico('¿Intacta');
  const q = await publicar(a, { titulo, cuerpo: 'intacto' });
  const malos = [{ titulo: '' }, { titulo: '   ' }, { titulo: 'T'.repeat(201) }, { cuerpo: 'c'.repeat(2001) }, { titulo: 5 }, { cuerpo: {} }, {}, { otro: 'x' }];
  for (const m of malos) {
    const r = await llamar('PUT', `/preguntas/${q}`, a.token, m);
    assert.equal(r.status, 400, `${JSON.stringify(m).slice(0, 40)} → ${r.status} ${JSON.stringify(r.json)}`);
  }
  assert.deepEqual(await filaPregunta(q), { titulo, cuerpo: 'intacto', autor_id: a.id });
});

test('C13 · editar la pregunta de OTRO → 403 (también un maestro y un admin: borrar sí, reescribir lo ajeno no)', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario(), m = await crearUsuario('maestro'), d = await crearUsuario('admin');
  const titulo = unico('¿Ajena');
  const q = await publicar(a, { titulo });
  for (const otro of [b, m, d]) {
    const r = await llamar('PUT', `/preguntas/${q}`, otro.token, { titulo: 'Secuestrada' });
    assert.equal(r.status, 403, `${otro.rol}: ${r.status} ${JSON.stringify(r.json)}`);
  }
  assert.equal((await filaPregunta(q)).titulo, titulo);
});

test('C13 · editar pregunta sin token → 401', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const q = await publicar(a);
  assert.equal((await llamar('PUT', `/preguntas/${q}`, null, { titulo: 'x' })).status, 401);
});

/* ═════════════ Editar la propia respuesta ═════════════ */
test('C13 · el autor edita su respuesta; otro usuario (incluido maestro/admin) recibe 403', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario(), m = await crearUsuario('maestro');
  const q = await publicar(a);
  const original = unico('Original');
  const rid = await responder(b, q, original);
  for (const otro of [a, m]) {
    const r = await llamar('PUT', `/respuestas/${rid}`, otro.token, { cuerpo: 'Reescrita' });
    assert.equal(r.status, 403, `${otro.rol}: ${r.status}`);
  }
  assert.equal((await filaRespuesta(rid)).cuerpo, original);
  const ok = await llamar('PUT', `/respuestas/${rid}`, b.token, { cuerpo: '  Corregida  ' });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal((await filaRespuesta(rid)).cuerpo, 'Corregida');
});

test('C13 · editar respuesta: vacía, de más de 1000, no-texto → 400; id inválido → 400; inexistente → 404', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const q = await publicar(a);
  const texto = unico('Fija');
  const rid = await responder(a, q, texto);
  for (const malo of ['', '  ', 'r'.repeat(1001), 7, {}, undefined]) {
    const r = await llamar('PUT', `/respuestas/${rid}`, a.token, malo === undefined ? {} : { cuerpo: malo });
    assert.equal(r.status, 400, `${JSON.stringify(malo)?.slice(0, 20)} → ${r.status}`);
  }
  assert.equal((await filaRespuesta(rid)).cuerpo, texto);
  assert.equal((await llamar('PUT', '/respuestas/abc', a.token, { cuerpo: 'x' })).status, 400);
  assert.equal((await llamar('PUT', '/respuestas/987654321', a.token, { cuerpo: 'x' })).status, 404);
});

/* ═════════════ Borrar ═════════════ */
test('C13 · borrar pregunta: el autor, un maestro y un admin pueden; otro alumno no (403) y la pregunta sigue', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario(), m = await crearUsuario('maestro'), d = await crearUsuario('admin');
  const q = await publicar(a);
  const rb = await llamar('DELETE', `/preguntas/${q}`, b.token);
  assert.equal(rb.status, 403, JSON.stringify(rb.json));
  assert.ok(await filaPregunta(q));
  for (const quien of [a, m, d]) {
    const id = await publicar(a);
    const r = await llamar('DELETE', `/preguntas/${id}`, quien.token);
    assert.equal(r.status, 200, `${quien.rol}: ${r.status} ${JSON.stringify(r.json)}`);
    assert.equal(await filaPregunta(id), undefined);
  }
});

test('C13 · borrar: el rol se lee de la BASE; un token que declara «admin» o «maestro» siendo alumno NO sirve (403)', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), falso1 = await crearUsuario('alumno', { rolEnToken: 'admin' }), falso2 = await crearUsuario('alumno', { rolEnToken: 'maestro' });
  const q = await publicar(a);
  const rid = await responder(a, q);
  for (const falso of [falso1, falso2]) {
    assert.equal((await llamar('DELETE', `/preguntas/${q}`, falso.token)).status, 403);
    assert.equal((await llamar('DELETE', `/respuestas/${rid}`, falso.token)).status, 403);
  }
  assert.ok(await filaPregunta(q));
  assert.ok(await filaRespuesta(rid));
});

test('C13 · un maestro cuyo token dice «alumno» (rol cambiado después) sí modera: manda la BASE', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), m = await crearUsuario('maestro', { rolEnToken: 'alumno' });
  const q = await publicar(a);
  assert.equal((await llamar('DELETE', `/preguntas/${q}`, m.token)).status, 200);
});

test('C13 · borrar respuesta: autor, maestro y admin pueden; otro alumno no; inexistente 404; id inválido 400', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario(), m = await crearUsuario('maestro'), d = await crearUsuario('admin');
  const q = await publicar(a);
  const rid = await responder(a, q);
  const rb = await llamar('DELETE', `/respuestas/${rid}`, b.token);
  assert.equal(rb.status, 403, JSON.stringify(rb.json));
  assert.ok(await filaRespuesta(rid));
  for (const quien of [a, m, d]) {
    const id = await responder(a, q);
    const r = await llamar('DELETE', `/respuestas/${id}`, quien.token);
    assert.equal(r.status, 200, `${quien.rol}: ${r.status} ${JSON.stringify(r.json)}`);
    assert.equal(await filaRespuesta(id), undefined);
  }
  assert.equal((await llamar('DELETE', '/respuestas/987654321', a.token)).status, 404);
  assert.equal((await llamar('DELETE', '/respuestas/abc', a.token)).status, 400);
  assert.ok(await filaPregunta(q), 'borrar una respuesta no borra la pregunta');
});

test('C13 · borrar una pregunta se lleva sus respuestas (cascada, como antes)', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const q = await publicar(a);
  const rid = await responder(a, q);
  assert.equal((await llamar('DELETE', `/preguntas/${q}`, a.token)).status, 200);
  assert.equal(await filaRespuesta(rid), undefined);
});

/* ═════════════ Lectura: es_mio / puede_borrar y límite ═════════════ */
test('C13 · el detalle dice a cada lector qué es suyo y qué puede borrar (es_mio / puede_borrar)', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), b = await crearUsuario(), m = await crearUsuario('maestro');
  const q = await publicar(a);
  const ra = await responder(a, q), rb = await responder(b, q);
  const vistaPara = async u => (await llamar('GET', `/preguntas/${q}`, u.token)).json;

  const comoA = await vistaPara(a);
  assert.equal(comoA.pregunta.es_mio, true);
  assert.equal(comoA.pregunta.puede_borrar, true);
  assert.deepEqual(comoA.respuestas.map(r => [r.id, r.es_mio, r.puede_borrar]).sort(), [[String(ra), true, true], [String(rb), false, false]].sort());

  const comoB = await vistaPara(b);
  assert.equal(comoB.pregunta.es_mio, false);
  assert.equal(comoB.pregunta.puede_borrar, false);
  assert.deepEqual(comoB.respuestas.map(r => [r.id, r.es_mio, r.puede_borrar]).sort(), [[String(ra), false, false], [String(rb), true, true]].sort());

  const comoM = await vistaPara(m);
  assert.equal(comoM.pregunta.es_mio, false);
  assert.equal(comoM.pregunta.puede_borrar, true);
  assert.ok(comoM.respuestas.every(r => r.es_mio === false && r.puede_borrar === true));
});

test('C13 · la lista se limita a las 100 más recientes y avisa del total; la más nueva va primero', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  await pool.query(
    `INSERT INTO casa_preguntas (proyecto_id, autor_id, titulo, cuerpo, creado_en)
     SELECT 1, $1, 'lote ' || g, '', NOW() - (g || ' seconds')::interval FROM generate_series(1, 105) g`, [a.id]);
  const nueva = await publicar(a, { titulo: unico('¿La más nueva') });
  const r = await llamar('GET', '/preguntas?proyecto_id=1', a.token);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.preguntas.length, 100);
  assert.ok(r.json.total >= 106, `total=${r.json.total}`);
  assert.equal(String(r.json.preguntas[0].id), String(nueva));
});

test('C13 · la lista con proyecto_id inválido → 400 (antes: 500) y sin parámetro usa el 1', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  assert.equal((await llamar('GET', '/preguntas?proyecto_id=abc', a.token)).status, 400);
  assert.equal((await llamar('GET', '/preguntas?proyecto_id=-2', a.token)).status, 400);
  assert.equal((await llamar('GET', '/preguntas', a.token)).status, 200);
});

test('C13 · los errores de validación nunca son 401 (el interceptor del navegador lo tomaría por sesión vencida)', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const q = await publicar(a);
  const respuestas = [
    await llamar('POST', '/preguntas', a.token, { titulo: '' }),
    await llamar('POST', `/preguntas/${q}/respuestas`, a.token, { cuerpo: '' }),
    await llamar('PUT', `/preguntas/${q}`, a.token, {}),
    await llamar('DELETE', '/preguntas/abc', a.token),
  ];
  assert.ok(respuestas.every(r => r.status !== 401 && r.status < 500), respuestas.map(r => r.status).join(','));
});
