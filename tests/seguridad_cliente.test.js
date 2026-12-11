// Módulo común del navegador (src/public/seguridad.js), probado sin navegador: se ejecuta en un contexto aislado de Node
// con un window/document/localStorage/fetch falsos. La integración real con páginas está en seguridad_front.spec.js.
//   · escaparHtml (fix 1)   · interceptor de fetch para sesión vencida (fix 7)   · validación de ?proyecto= / ?curso= (bug 12)
//   · decodificarJwt: payload en UTF-8 y base64url (bug 18)   · cargarJson: 5 s de espera máxima (bug 29)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import jwt from 'jsonwebtoken';

const CODIGO = fs.readFileSync(new URL('../src/public/seguridad.js', import.meta.url), 'utf8');

/** Carga seguridad.js en un contexto aislado. `respuestas`: { '/ruta': status } para el fetch falso. */
function cargar({ pathname = '/alumno.html', search = '', respuestas = {}, almacen = { token: 't', user: '{}', rol: 'x', tutorial_completado_1: '1' } } = {}) {
  const log = { redirecciones: [], temporizadores: [], cancelados: [], avisos: [], llamadas: [], paradas: 0 };
  const localStorage = {
    getItem: k => (k in almacen ? almacen[k] : null),
    removeItem: k => { delete almacen[k]; },
    setItem: (k, v) => { almacen[k] = String(v); },
  };
  const document = {
    currentScript: null, body: { appendChild: el => log.avisos.push(el.textContent) },
    documentElement: { style: { visibility: '', removeProperty() {} } },
    getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {} }), addEventListener() {},
  };
  const location = { href: `http://localhost:3000${pathname}${search}`, origin: 'http://localhost:3000', pathname, replace: u => log.redirecciones.push(u) };
  const fetchFalso = async (entrada) => {
    const url = new URL(typeof entrada === 'string' ? entrada : entrada.url, location.href);
    log.llamadas.push(url.pathname);
    return { status: respuestas[url.pathname] ?? 200, ok: (respuestas[url.pathname] ?? 200) < 400, json: async () => ({}) };
  };
  const ventana = { fetch: fetchFalso, localStorage, stop: () => { log.paradas++; } };
  const contexto = {
    window: ventana, document, localStorage, location, URL, String, Array, Object, Error, atob,
    setTimeout: (fn, ms) => { log.temporizadores.push({ fn, ms }); return log.temporizadores.length; },
    clearTimeout: id => { log.cancelados.push(id); },
    AbortController,
    console,
  };
  ventana.window = ventana;
  vm.createContext(contexto);
  vm.runInContext(CODIGO, Object.assign(contexto, { fetch: fetchFalso }));
  return { ventana, log, almacen, seg: ventana.STEAMSeguridad };
}

/* ═════════ escaparHtml ═════════ */
test('escaparHtml: escapa & < > " \' y ` (un <img onerror> deja de ser etiqueta)', () => {
  const { seg, ventana } = cargar();
  assert.equal(seg.escaparHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(seg.escaparHtml(`a&b<c>d"e'f\`g`), 'a&amp;b&lt;c&gt;d&quot;e&#39;f&#96;g');
  assert.equal(ventana.escaparHtml, seg.escaparHtml, 'también queda como global para los scripts en línea');
});

test('escaparHtml: null, undefined y números no rompen (texto vacío o cifra)', () => {
  const { seg } = cargar();
  assert.equal(seg.escaparHtml(null), '');
  assert.equal(seg.escaparHtml(undefined), '');
  assert.equal(seg.escaparHtml(0), '0');
  assert.equal(seg.escaparHtml(12.5), '12.5');
  assert.equal(seg.escaparHtml({ toString: () => '<x>' }), '&lt;x&gt;');
});

test('escaparHtml: el resultado nunca contiene < > " \' sin escapar, sea cual sea la entrada', () => {
  const { seg } = cargar();
  const basura = ['<script>alert(1)</script>', '"><svg/onload=alert(1)>', "' onmouseover='alert(1)", '`${alert(1)}`', '&lt;ya escapado&gt;', '\u0000<b>'];
  for (const b of basura) assert.ok(!/[<>"'`]/.test(seg.escaparHtml(b)), b);
});

/* ═════════ interceptor de sesión vencida ═════════ */
test('interceptor: 401 en una llamada de la API borra token/user/rol y programa la redirección al inicio (sin tocar otras preferencias)', async () => {
  const { ventana, log, almacen } = cargar({ respuestas: { '/api/alumno/dashboard': 401 } });
  const r = await ventana.fetch('/api/alumno/dashboard');
  assert.equal(r.status, 401, 'la respuesta se entrega igual al código de la página');
  assert.equal(almacen.token, undefined);
  assert.equal(almacen.user, undefined);
  assert.equal(almacen.rol, undefined);
  assert.equal(almacen.tutorial_completado_1, '1', 'las preferencias que no son de sesión se conservan');
  assert.equal(log.temporizadores.length, 1);
  assert.ok(log.temporizadores[0].ms >= 500 && log.temporizadores[0].ms <= 3000);
  assert.equal(log.redirecciones.length, 0, 'aún no: primero se lee el aviso');
  log.temporizadores[0].fn();
  assert.deepEqual(log.redirecciones, ['http://localhost:3000/index.html']);
});

test('interceptor: 401 de login, registro y Google NO es sesión vencida (son credenciales incorrectas)', async () => {
  const rutas = ['/api/auth/login', '/api/auth/register', '/api/auth/google', '/api/auth/google/completar-registro'];
  for (const ruta of rutas) {
    const { ventana, log, almacen } = cargar({ respuestas: { [ruta]: 401 } });
    await ventana.fetch(ruta, { method: 'POST' });
    assert.equal(almacen.token, 't', ruta);
    assert.equal(log.temporizadores.length, 0, ruta);
  }
});

test('interceptor: /api/auth/me con 401 sí es sesión vencida; otros códigos (403, 500, 200) no', async () => {
  let c = cargar({ respuestas: { '/api/auth/me': 401 } });
  await c.ventana.fetch('/api/auth/me');
  assert.equal(c.almacen.token, undefined);
  for (const status of [200, 400, 403, 404, 500]) {
    c = cargar({ respuestas: { '/api/x': status } });
    await c.ventana.fetch('/api/x');
    assert.equal(c.almacen.token, 't', `status ${status}`);
    assert.equal(c.log.temporizadores.length, 0);
  }
});

test('interceptor: solo cuenta la API de este mismo origen (otro dominio o rutas que no son /api/ se ignoran)', async () => {
  const c = cargar({ respuestas: { '/otra/cosa': 401, '/api/x': 401 } });
  await c.ventana.fetch('/otra/cosa');
  assert.equal(c.almacen.token, 't');
  await c.ventana.fetch('https://otro-dominio.test/api/x');
  assert.equal(c.almacen.token, 't', 'otro origen: no es nuestra sesión');
});

test('interceptor: en la página de inicio borra la sesión pero NO recarga (ya está en el login)', async () => {
  for (const pathname of ['/index.html', '/']) {
    const { ventana, log, almacen } = cargar({ pathname, respuestas: { '/api/auth/me': 401 } });
    await ventana.fetch('/api/auth/me');
    assert.equal(almacen.token, undefined);
    assert.equal(log.temporizadores.length, 0, pathname);
    assert.deepEqual(log.redirecciones, []);
  }
});

test('interceptor: varios 401 seguidos programan UNA sola redirección', async () => {
  const { ventana, log } = cargar({ respuestas: { '/api/a': 401, '/api/b': 401, '/api/c': 401 } });
  await Promise.all([ventana.fetch('/api/a'), ventana.fetch('/api/b'), ventana.fetch('/api/c')]);
  assert.equal(log.temporizadores.length, 1);
  assert.equal(log.avisos.filter(t => /Sesión vencida/.test(t)).length, 1);
});

test('mensaje de sesión vencida: el texto exacto que piden las tarjetas', () => {
  assert.equal(cargar().seg.MENSAJE_SESION_VENCIDA, 'Sesión vencida, vuelve a iniciar');
});

/* ═════════ Bug 12 · ?proyecto= y ?curso= ═════════ */
test('esIdValido: solo enteros positivos de hasta 2147483647 (el INTEGER de la base de datos)', () => {
  const { seg } = cargar();
  for (const bueno of ['1', '5', '42', '2147483647']) assert.equal(seg.esIdValido(bueno), true, bueno);
  for (const malo of ['', '0', '-1', 'abc', '5abc', '1.5', '1e3', ' 5', '5 ', '+5', '2147483648', '99999999999', '٣', null, undefined, 5]) {
    assert.equal(seg.esIdValido(malo), false, String(malo));
  }
});

test('urlCorregida: learn y cuestionario vuelven al proyecto 1; las demás páginas quitan el parámetro (vista general)', () => {
  const { seg } = cargar();
  const base = 'http://localhost:3000';
  assert.equal(seg.urlCorregida(`${base}/learn.html?proyecto=abc`), `${base}/learn.html?proyecto=1`);
  assert.equal(seg.urlCorregida(`${base}/cuestionario.html?proyecto=-1`), `${base}/cuestionario.html?proyecto=1`);
  assert.equal(seg.urlCorregida(`${base}/alumno.html?proyecto=5abc`), `${base}/alumno.html`);
  assert.equal(seg.urlCorregida(`${base}/mis-calificaciones.html?proyecto=0`), `${base}/mis-calificaciones.html`);
  assert.equal(seg.urlCorregida(`${base}/maestro.html?curso=abc`), `${base}/maestro.html`);
  assert.equal(seg.urlCorregida(`${base}/PanelAdministrativo.html?proyecto=99999999999`), `${base}/PanelAdministrativo.html`);
});

test('urlCorregida: lo válido no se toca; lo demás de la URL (otros parámetros y el ancla) se conserva; un valor repetido inválido también se corrige', () => {
  const { seg } = cargar();
  const base = 'http://localhost:3000';
  assert.equal(seg.urlCorregida(`${base}/learn.html?proyecto=5`), null);
  assert.equal(seg.urlCorregida(`${base}/alumno.html`), null);
  assert.equal(seg.urlCorregida(`${base}/maestro.html?curso=12&otro=x`), null);
  assert.equal(seg.urlCorregida(`${base}/alumno.html?proyecto=abc&alumno=3#notas`), `${base}/alumno.html?alumno=3#notas`);
  assert.equal(seg.urlCorregida(`${base}/learn.html?proyecto=1&proyecto=abc`), `${base}/learn.html?proyecto=1`);
  assert.equal(seg.urlCorregida('no es una url'), null);
});

test('al cargar con ?proyecto= inválido: detiene el resto de la página y redirige a la URL corregida; con uno válido no hace nada', () => {
  const malo = cargar({ pathname: '/learn.html', search: '?proyecto=abc' });
  assert.deepEqual(malo.log.redirecciones, ['http://localhost:3000/learn.html?proyecto=1']);
  assert.equal(malo.log.paradas, 1, 'window.stop() evita que corran los scripts siguientes (y sus llamadas a la API)');
  const bueno = cargar({ pathname: '/learn.html', search: '?proyecto=5' });
  assert.deepEqual(bueno.log.redirecciones, []);
  assert.equal(bueno.log.paradas, 0);
});

/* ═════════ decodificarJwt (Bug 18) ═════════ */
const NOMBRE_ACENTOS = 'José Pérez Muñoz';
const tokenConPayload = (obj, { url = false, relleno = true } = {}) => {
  let p = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
  if (url) p = p.replace(/\+/g, '-').replace(/\//g, '_');
  if (!relleno) p = p.replace(/=+$/, '');
  return `cabecera.${p}.firma`;
};

test('decodificarJwt: un nombre con acentos y ñ vuelve idéntico (antes salía «JosÃ© PÃ©rez MuÃ±oz»)', () => {
  const { seg } = cargar();
  assert.equal(seg.decodificarJwt(tokenConPayload({ nombre_completo: NOMBRE_ACENTOS })).nombre_completo, NOMBRE_ACENTOS);
});

test('decodificarJwt: lee base64url (con «-» y «_», sin «=») que atob() por sí solo no acepta', () => {
  const { seg } = cargar();
  const payload = { nombre_completo: NOMBRE_ACENTOS, x: '???>>>???>>>' };
  const token = tokenConPayload(payload, { url: true, relleno: false });
  assert.match(token.split('.')[1], /[-_]/, 'el token de la prueba sí lleva «-» o «_»');
  assert.throws(() => JSON.parse(atob(token.split('.')[1])), 'el código anterior fallaba con este token');
  assert.deepEqual({ ...seg.decodificarJwt(token) }, payload);
});

test('decodificarJwt: lee un token REAL firmado por jsonwebtoken (el que emite server/routes/auth.js) con acentos, ñ, emoji y CJK', () => {
  const { seg } = cargar();
  for (const nombre of [NOMBRE_ACENTOS, 'Ángel Núñez-Ibáñez', 'Zoë 🎓 李雷', "O'Brien & <b>Hijos</b>"]) {
    const token = jwt.sign({ id: 7, nombre_completo: nombre, rol_nombre: 'alumno' }, 'secreto-de-prueba', { expiresIn: '1h' });
    assert.equal(seg.decodificarJwt(token).nombre_completo, nombre);
  }
});

test('decodificarJwt: un token inválido devuelve null (no lanza): sin partes, base64 roto, JSON roto, no-objeto, vacío o no-texto', () => {
  const { seg } = cargar();
  for (const malo of ['', 'solo-una-parte', 'a..c', 'a.%%%.c', 'a.' + Buffer.from('no es json').toString('base64') + '.c',
    'a.' + Buffer.from('123').toString('base64') + '.c', 'a.' + Buffer.from('null').toString('base64') + '.c', null, undefined, 42]) {
    assert.equal(seg.decodificarJwt(malo), null, `token ${JSON.stringify(malo)}`);
  }
});

/* ═════════ cargarJson (Bug 29) ═════════ */
const respuestaJson = (cuerpo, status = 200) => ({ status, ok: status < 400, json: async () => cuerpo });

test('cargarJson: devuelve el JSON, pide 5 s de espera máxima y cancela el temporizador al terminar', async () => {
  const { seg, ventana, log } = cargar();
  ventana.fetch = async () => respuestaJson({ calificaciones: [1, 2] });
  assert.equal(seg.TIEMPO_ESPERA_MS, 5000);
  const datos = await seg.cargarJson('/api/x', { headers: { A: 'b' } });
  assert.deepEqual({ ...datos, calificaciones: [...datos.calificaciones] }, { calificaciones: [1, 2] });
  assert.equal(log.temporizadores.at(-1).ms, 5000);
  assert.equal(log.cancelados.length, 1, 'el temporizador se cancela (nada aborta después)');
});

test('cargarJson: un error HTTP rechaza con el código («401», «500») y no queda esperando', async () => {
  const { seg, ventana, log } = cargar();
  for (const status of [401, 500, 503]) {
    ventana.fetch = async () => respuestaJson({}, status);
    await assert.rejects(seg.cargarJson('/api/x'), e => e.message === String(status));
  }
  assert.equal(log.cancelados.length, 3);
});

test('cargarJson: un fallo de red (fetch rechaza) rechaza con ese error, no con «tiempo-agotado»', async () => {
  const { seg, ventana } = cargar();
  ventana.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(seg.cargarJson('/api/x'), e => e instanceof TypeError && e.message === 'Failed to fetch');
});

test('cargarJson: si el servidor no responde, al cumplirse el tiempo aborta y rechaza con «tiempo-agotado»', async () => {
  const { seg, ventana, log } = cargar();
  let senal = null;
  ventana.fetch = (url, o) => new Promise((_, rechazar) => {
    senal = o.signal;
    o.signal.addEventListener('abort', () => rechazar(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const promesa = seg.cargarJson('/api/x', {}, 1234);
  assert.equal(log.temporizadores.at(-1).ms, 1234, 'respeta el tiempo pedido');
  assert.equal(senal.aborted, false, 'todavía no se rinde');
  log.temporizadores.at(-1).fn();                          // «pasan» los 5 s
  await assert.rejects(promesa, e => e.message === 'tiempo-agotado');
  assert.equal(senal.aborted, true);
});

test('cargarJson: respuesta que no es JSON válido rechaza (la página lo trata como «No se pudo cargar»)', async () => {
  const { seg, ventana } = cargar();
  ventana.fetch = async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  await assert.rejects(seg.cargarJson('/api/x'), SyntaxError);
});


/* ═════════ nombreVisible (Bug 21) ═════════ */
test('nombreVisible: un nombre normal vuelve igual, sin espacios sobrantes y con acentos intactos', () => {
  const { seg } = cargar();
  assert.equal(seg.nombreVisible('José Pérez Muñoz'), 'José Pérez Muñoz');
  assert.equal(seg.nombreVisible('  Ana  '), 'Ana');
});

test('nombreVisible: sin nombre (undefined, null, vacío, espacios) → «Usuario», nunca «undefined»', () => {
  const { seg } = cargar();
  for (const v of [undefined, null, '', '   ', '\n\t']) assert.equal(seg.nombreVisible(v), 'Usuario', JSON.stringify(v));
});

test('nombreVisible: lo que no es texto (número, objeto, lista, booleano) tampoco se muestra: «Usuario»', () => {
  const { seg } = cargar();
  for (const v of [12345, { x: 1 }, ['Ana'], true, NaN]) assert.equal(seg.nombreVisible(v), 'Usuario', String(v));
});

test('nombreVisible: el respaldo se puede cambiar (p. ej. vacío para decidir después qué mostrar)', () => {
  const { seg } = cargar();
  assert.equal(seg.nombreVisible(undefined, ''), '');
  assert.equal(seg.nombreVisible(null, 'Maestro'), 'Maestro');
  assert.equal(seg.nombreVisible('Luis', 'Maestro'), 'Luis');
});
