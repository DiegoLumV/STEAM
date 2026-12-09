// Decisión 1 · POST /api/sesion/cierre (cierre de la sesión del simulador SIN necesitar sesion_id)
//   Cierra la última sesión de sesiones_simulacion del usuario con fecha_fin IS NULL (fecha_fin = NOW()).
//   Si no hay ninguna abierta responde 200 sin hacer nada. Requiere token (cabecera o, para sendBeacon, en el cuerpo).
//   Después, el tiempo de simulador que ven el maestro y el admin (GET /api/tiempo/alumno/:id) sale de fecha_fin - fecha_inicio.
// Monta los routers REALES de server/routes/tiempo.js en una app Express independiente (NO importa server/index.js) sobre la base TEMPORAL.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/cierre_sesion.test.js
//
// Sin STEAM_TEST_PG_SOCKET todas las pruebas se omiten. Solo inserta y borra datos cs_*@example.test. Nunca elimina tablas.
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

  const { aplicarMigraciones } = await import('../server/migraciones.js');
  await aplicarMigraciones((sql, params) => pool.query(sql, params), () => {});

  jwt = (await import('jsonwebtoken')).default;
  const { default: tiempo, cierreSesionRouter } = await import('../server/routes/tiempo.js');
  const express = (await import('express')).default;
  const app = express();
  app.use(express.json());
  app.use('/api/tiempo', tiempo);                        // mismo montaje que server/index.js
  app.use('/api/sesion/cierre', cierreSesionRouter);
  server = await new Promise(res => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (OMITIR || !verificada) { if (server) server.close(); if (pool) await pool.end(); return; }
  try {
    if (creados.length) await pool.query(`DELETE FROM usuarios WHERE id = ANY($1)`, [creados]);   // sesiones y telemetría caen por ON DELETE CASCADE
    const { rows: [r] } = await pool.query(`SELECT count(*) AS usuarios FROM usuarios WHERE email LIKE 'cs_%@example.test'`);
    console.log('# limpieza: restantes de prueba ->', JSON.stringify(r));
  } finally {
    await new Promise(res => { server.closeAllConnections?.(); server.close(res); });
    await pool.end();
  }
});

async function crearUsuario(rol = 'alumno') {
  const email = `cs_${SUFIJO}_${++n}@example.test`;
  const { rows: [u] } = await pool.query(
    `INSERT INTO usuarios (nombre_completo, email, password_hash, rol_id)
     SELECT $1, $2, NULL, id FROM roles WHERE nombre = $3 RETURNING id, rol_id`,
    [`Prueba ${rol} ${n}`, email, rol]);
  creados.push(u.id);
  const token = jwt.sign({ id: u.id, nombre_completo: `Prueba ${rol} ${n}`, email, rol_id: u.rol_id, rol_nombre: rol }, SECRETO, { expiresIn: '1h' });
  return { id: u.id, token };
}
/** Inserta una sesión del simulador: inicio = hace `minutosInicio` minutos; cerrada (fecha_fin = inicio + duracion) o abierta (null). */
async function sesion(usuarioId, minutosInicio, duracionMin = null) {
  const { rows: [s] } = await pool.query(
    `INSERT INTO sesiones_simulacion (usuario_id, fecha_inicio, fecha_fin)
     VALUES ($1, NOW() - make_interval(mins => $2), CASE WHEN $3::int IS NULL THEN NULL ELSE NOW() - make_interval(mins => $2) + make_interval(mins => $3::int) END)
     RETURNING id`, [usuarioId, minutosInicio, duracionMin]);
  return s.id;
}
const fila = async (id) => (await pool.query(
  `SELECT fecha_inicio, fecha_fin, EXTRACT(EPOCH FROM (fecha_fin - fecha_inicio)) AS segundos FROM sesiones_simulacion WHERE id = $1`, [id])).rows[0];
async function llamar(metodo, ruta, token, cuerpo) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  let json = null;
  try { json = await r.json(); } catch { /* vacío */ }
  return { status: r.status, json };
}

/* ═════════════ POST /api/sesion/cierre ═════════════ */

test('D1a · con una sesión abierta, POST /cierre le pone fecha_fin = ahora y responde 200 con su id y su duración', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const s = await sesion(a.id, 10);                          // abierta, empezó hace 10 min
  assert.equal((await fila(s)).fecha_fin, null);
  const antes = Date.now();
  const r = await llamar('POST', '/sesion/cierre', a.token, {});
  assert.equal(r.status, 200);
  assert.equal(r.json.sesion_id, s);
  assert.ok(Math.abs(r.json.duracion_segundos - 600) <= 3, `duración ${r.json.duracion_segundos}`);
  const f = await fila(s);
  assert.ok(f.fecha_fin, 'fecha_fin debe quedar escrita');
  assert.ok(Math.abs(Number(f.segundos) - 600) <= 3);
  assert.ok(Math.abs(new Date(f.fecha_fin).getTime() - antes) < 60_000, 'fecha_fin es "ahora"');
});

test('D1b · cierra SOLO la última sesión abierta del usuario: no toca las anteriores abiertas, las cerradas ni las de otro usuario', { skip: OMITIR }, async () => {
  const a = await crearUsuario(), otro = await crearUsuario();
  const vieja = await sesion(a.id, 120);                     // abierta y más antigua
  const cerrada = await sesion(a.id, 60, 5);                 // ya cerrada
  const reciente = await sesion(a.id, 3);                    // abierta y la más reciente
  const ajena = await sesion(otro.id, 2);                    // abierta de otro alumno
  const finCerradaAntes = (await fila(cerrada)).fecha_fin.getTime();
  const r = await llamar('POST', '/sesion/cierre', a.token, {});
  assert.equal(r.status, 200);
  assert.equal(r.json.sesion_id, reciente);
  assert.ok((await fila(reciente)).fecha_fin);
  assert.equal((await fila(vieja)).fecha_fin, null, 'la abierta más antigua se queda como estaba');
  assert.equal((await fila(cerrada)).fecha_fin.getTime(), finCerradaAntes, 'una sesión ya cerrada no se reescribe');
  assert.equal((await fila(ajena)).fecha_fin, null, 'la sesión de otro usuario no se toca');
});

test('D1c · sin ninguna sesión abierta (o sin sesiones) responde 200 y no cambia nada', { skip: OMITIR }, async () => {
  const sinSesiones = await crearUsuario();
  const r0 = await llamar('POST', '/sesion/cierre', sinSesiones.token, {});
  assert.equal(r0.status, 200);
  assert.equal(r0.json.sesion_id, null);

  const a = await crearUsuario();
  const cerrada = await sesion(a.id, 30, 10);
  const antes = (await fila(cerrada)).fecha_fin.getTime();
  const r = await llamar('POST', '/sesion/cierre', a.token, {});
  assert.equal(r.status, 200);
  assert.equal(r.json.sesion_id, null);
  assert.equal((await fila(cerrada)).fecha_fin.getTime(), antes);
});

test('D1d · llamarlo dos veces seguidas es inofensivo: la segunda no encuentra nada abierto y deja la fecha_fin de la primera', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const s = await sesion(a.id, 5);
  assert.equal((await llamar('POST', '/sesion/cierre', a.token, {})).json.sesion_id, s);
  const fin1 = (await fila(s)).fecha_fin.getTime();
  const r2 = await llamar('POST', '/sesion/cierre', a.token, {});
  assert.equal(r2.status, 200);
  assert.equal(r2.json.sesion_id, null);
  assert.equal((await fila(s)).fecha_fin.getTime(), fin1);
});

test('D1e · exige token: sin token o con uno inválido → 401 y no cierra nada; el token también vale en el cuerpo (sendBeacon no manda cabeceras)', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const s = await sesion(a.id, 5);
  assert.equal((await llamar('POST', '/sesion/cierre', null, {})).status, 401);
  assert.equal((await llamar('POST', '/sesion/cierre', 'token.falso.aqui', {})).status, 401);
  assert.equal((await llamar('POST', '/sesion/cierre', null, { token: 'token.falso.aqui' })).status, 401);
  assert.equal((await fila(s)).fecha_fin, null);
  const r = await llamar('POST', '/sesion/cierre', null, { token: a.token });
  assert.equal(r.status, 200);
  assert.equal(r.json.sesion_id, s);
  assert.ok((await fila(s)).fecha_fin);
});

/* ═════════════ El tiempo de simulador sigue bien después de cerrar ═════════════ */

test('D1f · el tiempo de simulador que ve el admin: abierta = último evento − primero; ya cerrada = fecha_fin − fecha_inicio', { skip: OMITIR }, async () => {
  const alumno = await crearUsuario(), admin = await crearUsuario('admin');
  const s = await sesion(alumno.id, 10);                     // abierta, empezó hace 10 min
  await pool.query(
    `INSERT INTO telemetria_3d (sesion_id, tipo_evento, marca_tiempo)
     SELECT $1, 'prueba', fecha_inicio FROM sesiones_simulacion WHERE id = $1
     UNION ALL SELECT $1, 'prueba', fecha_inicio + interval '120 seconds' FROM sesiones_simulacion WHERE id = $1`, [s]);

  const antes = await llamar('GET', `/tiempo/alumno/${alumno.id}`, admin.token);
  assert.equal(antes.status, 200);
  assert.equal(antes.json.simulador_segundos, 120, 'abierta: se usa el rango de la telemetría, nunca NOW()');

  assert.equal((await llamar('POST', '/sesion/cierre', alumno.token, {})).status, 200);
  const esperado = Number((await fila(s)).segundos);         // EXTRACT(EPOCH FROM (fecha_fin - fecha_inicio))
  const despues = await llamar('GET', `/tiempo/alumno/${alumno.id}`, admin.token);
  assert.equal(despues.status, 200);
  assert.ok(Math.abs(despues.json.simulador_segundos - esperado) <= 1, `${despues.json.simulador_segundos} vs ${esperado}`);
  assert.ok(Math.abs(despues.json.simulador_segundos - 600) <= 3, 'cerrada: 10 min de reloj');
  assert.equal(despues.json.simulador_formato, '0h 10min');
  assert.equal(despues.json.total_segundos, despues.json.teoria_segundos + despues.json.simulador_segundos);
});

/* ═════════════ Cómo debe mandarlo el navegador (src/scripts/cierre_simulador.js) ═════════════ */

test('D1g · el token en el cuerpo solo se lee si va como application/json: navigator.sendBeacon con una cadena suelta (text/plain) da 401', { skip: OMITIR }, async () => {
  const a = await crearUsuario();
  const s = await sesion(a.id, 5);
  const cuerpo = JSON.stringify({ token: a.token });
  // sendBeacon(url, "cadena") manda Content-Type: text/plain;charset=UTF-8 → express.json() no lo lee → req.body queda vacío
  const plano = await fetch(`${base}/sesion/cierre`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: cuerpo });
  assert.equal(plano.status, 401);
  assert.equal((await fila(s)).fecha_fin, null, 'la sesión no debe cerrarse con un cuerpo que el servidor no entiende');
  // sendBeacon(url, new Blob([cadena], { type: 'application/json' })) sí llega: es lo que manda cierre_simulador.js
  const json = await fetch(`${base}/sesion/cierre`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: cuerpo });
  assert.equal(json.status, 200);
  assert.ok((await fila(s)).fecha_fin, 'con application/json la sesión sí se cierra');
});

