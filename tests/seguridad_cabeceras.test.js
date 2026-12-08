// Seguridad (reporte de testers, 2 dic 2026): fix 5 (cabeceras y /api/health) y fix 6 (mapas de código).
//   · Unitarias (siempre corren): server/seguridad.js y vite.config.js.
//   · Con la base temporal: arranca el server/index.js REAL en un puerto libre y hace GET como lo haría curl.
//
//   cd <directorio sin .env>
//   STEAM_TEST_PG_SOCKET=/var/tmp/steam_pg_f2/sock node --test /ruta/al/proyecto/tests/seguridad_cabeceras.test.js
//   STEAM_TEST_BUILD=1 ...   además compila (vite build) en un directorio temporal y busca archivos .map (tarda ~1 min)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOCKET = process.env.STEAM_TEST_PG_SOCKET;
const OMITIR_PG = SOCKET ? false : 'define STEAM_TEST_PG_SOCKET para arrancar el servidor real con la base temporal';
const OMITIR_BUILD = process.env.STEAM_TEST_BUILD ? false : 'define STEAM_TEST_BUILD=1 para compilar y buscar .map (lento)';
const SOCKET_AUTORIZADO = '/var/tmp/steam_pg_f2/sock';

/* ═════════════ FIX 5 · server/seguridad.js (unitarias) ═════════════ */
test('FIX 5 · server/seguridad.js exporta cabeceras: CSP con default-src \'self\', X-Frame-Options DENY y nosniff', async () => {
  const m = await import('../server/seguridad.js');
  const h = m.CABECERAS_SEGURIDAD;
  assert.match(h['Content-Security-Policy'], /(^|;\s*)default-src 'self'(;|$)/);
  assert.match(h['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
});

test('FIX 5 · la CSP de las páginas es estricta con scripts (sin comodín ni esquemas abiertos) y permite lo que la plataforma usa', async () => {
  const { CSP_PAGINAS } = await import('../server/seguridad.js');
  const dir = Object.fromEntries(CSP_PAGINAS.split(';').map(s => s.trim()).filter(Boolean).map(s => { const [k, ...v] = s.split(/\s+/); return [k, v]; }));
  assert.deepEqual(dir['default-src'], ["'self'"]);
  assert.ok(dir['script-src'].includes("'self'") && dir['script-src'].includes('https://accounts.google.com'));
  assert.ok(!dir['script-src'].some(v => v === '*' || v === 'https:' || v === 'http:' || v === 'data:'), 'script-src sin comodines');
  assert.deepEqual(dir['frame-ancestors'], ["'none'"]);
  assert.deepEqual(dir['object-src'], ["'none'"]);
  assert.deepEqual(dir['base-uri'], ["'self'"]);
});

test('FIX 5 · middleware: pone las cabeceras en la respuesta y oculta X-Powered-By', async () => {
  const { cabecerasSeguridad, CABECERAS_SEGURIDAD } = await import('../server/seguridad.js');
  const puestas = {}; const quitadas = [];
  const res = { setHeader: (k, v) => { puestas[k] = v; }, removeHeader: k => quitadas.push(k) };
  let siguio = false;
  cabecerasSeguridad({}, res, () => { siguio = true; });
  assert.equal(siguio, true);
  for (const [k, v] of Object.entries(CABECERAS_SEGURIDAD)) assert.equal(puestas[k], v);
  assert.ok(quitadas.includes('X-Powered-By'));
});

test('FIX 5 · /api/health: responde solo {status:"ok"} (sin hora de la base) y, si la base falla, 503 sin el mensaje de error', async () => {
  const { manejadorHealth } = await import('../server/seguridad.js');
  const capturar = () => { const r = { codigo: 200 }; r.status = c => { r.codigo = c; return r; }; r.json = o => { r.cuerpo = o; return r; }; return r; };

  const ok = capturar();
  await manejadorHealth({ query: async () => ({ rows: [{ time: new Date() }] }) })({}, ok);
  assert.equal(ok.codigo, 200);
  assert.deepEqual(ok.cuerpo, { status: 'ok' });

  const mal = capturar();
  const consola = console.error; console.error = () => {};            // el error se registra en el servidor, no se devuelve
  try { await manejadorHealth({ query: async () => { throw new Error('password authentication failed for user "postgres" at 10.0.0.5'); } })({}, mal); }
  finally { console.error = consola; }
  assert.equal(mal.codigo, 503);
  assert.deepEqual(mal.cuerpo, { status: 'error' });
  assert.ok(!JSON.stringify(mal.cuerpo).includes('password'));
});

/* ═════════════ FIX 5 · el servidor real (GET como curl) ═════════════ */
let hijo, base, salida = '';
const puertoLibre = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });

before(async () => {
  if (OMITIR_PG) return;
  if (SOCKET !== SOCKET_AUTORIZADO) throw new Error(`Socket no autorizado: ${SOCKET}`);
  if (fs.existsSync(path.join(process.cwd(), '.env'))) throw new Error('Hay un .env en el directorio de trabajo: ejecuta desde un directorio sin .env');
  const puerto = await puertoLibre();
  const env = { ...process.env, PORT: String(puerto), DB_HOST: SOCKET, DB_PORT: '54329', DB_NAME: 'steam_tmp_fase2', DB_USER: 'postgres', JWT_SECRET: randomBytes(32).toString('hex') };
  delete env.DB_PASSWORD;
  hijo = spawn(process.execPath, [path.join(RAIZ, 'server/index.js')], { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'] });
  hijo.stdout.on('data', d => { salida += d; });
  hijo.stderr.on('data', d => { salida += d; });
  base = `http://127.0.0.1:${puerto}`;
  const limite = Date.now() + 20000;
  for (;;) {
    try { await fetch(base + '/api/config'); break; } catch { /* aún no escucha */ }
    if (hijo.exitCode !== null) throw new Error('El servidor terminó al arrancar:\n' + salida.slice(-800));
    if (Date.now() > limite) throw new Error('El servidor no arrancó a tiempo:\n' + salida.slice(-800));
    await new Promise(r => setTimeout(r, 150));
  }
});
after(async () => { if (hijo && hijo.exitCode === null) { hijo.kill(); await new Promise(r => hijo.once('exit', r)); } });

const pedir = async ruta => { const r = await fetch(base + ruta); const t = await r.text(); return { r, t }; };
const exigirCabeceras = r => {
  assert.match(r.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null, 'no debe anunciar Express');
};

test('FIX 5 · GET / (como curl -I): CSP, X-Frame-Options DENY y nosniff, sin X-Powered-By', { skip: OMITIR_PG }, async () => {
  const { r } = await pedir('/');
  exigirCabeceras(r);
});

test('FIX 5 · las cabeceras también salen en /api/health, /api/config, en un 404 y en un 401', { skip: OMITIR_PG }, async () => {
  for (const ruta of ['/api/health', '/api/config', '/api/no-existe', '/api/guardado']) {
    const { r } = await pedir(ruta);
    exigirCabeceras(r);
  }
  assert.equal((await pedir('/api/guardado')).r.status, 401);
});

test('FIX 5 · GET / responde un 404 JSON propio (no la página de Express «Cannot GET /» que cambia la CSP)', { skip: OMITIR_PG }, async () => {
  const { r, t } = await pedir('/');
  assert.equal(r.status, 404);
  assert.match(r.headers.get('content-type') || '', /application\/json/);
  assert.deepEqual(JSON.parse(t), { error: 'No encontrado' });
});

test('FIX 5 · JSON mal formado → 400 JSON genérico, con cabeceras y SIN stack trace ni rutas del servidor', { skip: OMITIR_PG }, async () => {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email": ' });
  const t = await r.text();
  assert.equal(r.status, 400);
  assert.match(r.headers.get('content-type') || '', /application\/json/);
  exigirCabeceras(r);
  assert.ok(!/node_modules|\bat \w|\.js:\d+|SyntaxError/.test(t), 'no debe filtrar el stack: ' + t.slice(0, 200));
});

test('FIX 5 · manejadorErrores: 4xx → mensaje genérico; error interno → 500 genérico (sin el mensaje original)', async () => {
  const { manejadorErrores } = await import('../server/seguridad.js');
  const capturar = () => { const r = { codigo: 200, headersSent: false }; r.status = c => { r.codigo = c; return r; }; r.json = o => { r.cuerpo = o; return r; }; return r; };
  const a = capturar(); manejadorErrores(Object.assign(new Error('Unexpected token en /srv/app/x.js:10'), { status: 400 }), {}, a, () => {});
  assert.equal(a.codigo, 400); assert.ok(!JSON.stringify(a.cuerpo).includes('/srv'));
  const consola = console.error; console.error = () => {};
  const b = capturar();
  try { manejadorErrores(new Error('ECONNREFUSED 10.0.0.5:5432'), {}, b, () => {}); } finally { console.error = consola; }
  assert.equal(b.codigo, 500); assert.deepEqual(b.cuerpo, { error: 'Error interno del servidor' });
});

test('FIX 5 · /api/health real: solo {status:"ok"}, sin hora ni detalles de la base', { skip: OMITIR_PG }, async () => {
  const { r, t } = await pedir('/api/health');
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(t), { status: 'ok' });
  assert.ok(!/db_time|time|version|postgres/i.test(t));
});

/* ═════════════ FIX 6 · mapas de código ═════════════ */
test('FIX 6 · vite.config.js: build.sourcemap está en false de forma explícita', async () => {
  const { default: cfg } = await import('../vite.config.js');
  assert.strictEqual(cfg.build.sourcemap, false);
});

test('FIX 6 · vite build no genera archivos .map ni referencias //# sourceMappingURL', { skip: OMITIR_BUILD }, () => {
  const salidaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'steam-build-'));
  try {
    const vite = path.join(RAIZ, 'node_modules/.bin/vite');
    const r = spawnSync(vite, ['build', '--outDir', salidaDir, '--emptyOutDir'], { cwd: RAIZ, encoding: 'utf8', timeout: 280000 });
    assert.equal(r.status, 0, 'vite build falló:\n' + (r.stderr || r.stdout).slice(-1500));
    const archivos = [];
    (function recorrer(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? recorrer(p) : archivos.push(p); } })(salidaDir);
    assert.ok(archivos.some(f => f.endsWith('.js')), 'la compilación debe producir JS');
    assert.deepEqual(archivos.filter(f => f.endsWith('.map')), []);
    const conReferencia = archivos.filter(f => /\.(js|css)$/.test(f) && /sourceMappingURL/.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(conReferencia, []);
    assert.ok(archivos.some(f => path.basename(f) === 'seguridad.js'), 'public/seguridad.js debe copiarse al build');
  } finally { fs.rmSync(salidaDir, { recursive: true, force: true }); }
});

/* ═════════════ BLOQUE 5 · Bug 39 (versión expuesta) y Bug 40 (/api/health) ═════════════ */
test('B39 · server/index.js desactiva X-Powered-By en la aplicación (app.disable) ANTES de montar cualquier middleware', async () => {
  const fuente = fs.readFileSync(path.join(RAIZ, 'server/index.js'), 'utf8');
  const desactivar = fuente.indexOf("app.disable('x-powered-by')");
  assert.ok(desactivar > -1, "falta app.disable('x-powered-by'): Express lo anuncia por defecto");
  const primerMiddleware = fuente.indexOf('app.use(');
  assert.ok(desactivar < primerMiddleware, 'debe ir antes del primer app.use(): ninguna respuesta puede salir con la cabecera');
});

test('B39 · GET / (servidor real): sin X-Powered-By ni «Server: nginx/x.y» (ninguna cabecera delata software ni versión)', { skip: OMITIR_PG }, async () => {
  for (const ruta of ['/', '/api/health', '/api/no-existe']) {
    const { r } = await pedir(ruta);
    assert.equal(r.headers.get('x-powered-by'), null, `${ruta}: X-Powered-By`);
    assert.ok(!/nginx\/\d|express|apache/i.test(r.headers.get('server') || ''), `${ruta}: Server = ${r.headers.get('server')}`);
    assert.ok(![...r.headers.values()].some(v => /nginx\/\d|Express/i.test(v)), `${ruta}: alguna cabecera nombra el software`);
  }
});

test('B39 · docs/SEGURIDAD.md documenta «server_tokens off;» para nginx', async () => {
  const doc = fs.readFileSync(path.join(RAIZ, 'docs/SEGURIDAD.md'), 'utf8');
  assert.match(doc, /^\s*server_tokens off;/m);
  assert.match(doc, /X-Powered-By/);
});

test('B40 · GET /api/health sin autenticación: exactamente {status:"ok"} (con o sin token, con o sin parámetros)', { skip: OMITIR_PG }, async () => {
  for (const [ruta, cabeceras] of [['/api/health', {}], ['/api/health?detalle=1&verbose=true', {}], ['/api/health', { Authorization: 'Bearer cualquiera' }]]) {
    const r = await fetch(base + ruta, { headers: cabeceras });
    assert.equal(r.status, 200, ruta);
    const cuerpo = await r.json();
    assert.deepEqual(cuerpo, { status: 'ok' }, ruta);
    assert.deepEqual(Object.keys(cuerpo), ['status']);
  }
});

test('B40 · manejadorHealth no filtra db_time, versiones ni nada de lo que devuelva la base', async () => {
  const { manejadorHealth } = await import('../server/seguridad.js');
  const sucio = { query: async () => ({ rows: [{ db_time: new Date(), version: 'PostgreSQL 16.4 on x86_64', now: new Date(), current_database: 'steam' }] }) };
  const res = { codigo: 200, cuerpo: null, status(c) { this.codigo = c; return this; }, json(o) { this.cuerpo = o; return this; } };
  await manejadorHealth(sucio)({}, res);
  assert.equal(res.codigo, 200);
  assert.deepEqual(res.cuerpo, { status: 'ok' });
  assert.ok(!/db_time|PostgreSQL|version|steam/i.test(JSON.stringify(res.cuerpo)));
});
