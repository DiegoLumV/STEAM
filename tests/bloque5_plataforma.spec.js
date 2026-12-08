// Bloque 5 del PDF de testers (4 dic 2026) y Bloque final (7 dic 2026), lado navegador:
//   Bug 21  Token sin nombre_completo → el sidebar decía «undefined» (o dejaba el nombre vacío): ahora «Usuario»
//   Bug 22  learn.html: el chip decía «0 / 6 completadas» (escrito en el HTML) hasta que respondía el servidor
//   Bug 33  maestro.html: el nombre de un alumno en el <select> de «Asignar alumno» no se interpreta como HTML
//   Bug 34  maestro.html: el tipo de acción (y demás datos) del feed de actividad no se interpretan como HTML
//   Fix B   maestro.html: el feed de la campana pide /api/maestro/actividad (maestro o admin), no el endpoint solo-admin
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const CLIC = { force: true };

/** Simula la API con una sesión sembrada. `payload` es lo que lleva el token (se puede omitir nombre_completo). */
async function simular(page, { rol = 'alumno', payload, rutas = {} } = {}) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const cuerpo = payload ?? { id: 7, nombre_completo: 'Ana Prueba', rol_nombre: rol, email: 'e@x.test' };
  const token = `x.${b64(cuerpo)}.y`;
  await page.addInitScript(t => {
    if (sessionStorage.getItem('__sembrado')) return;
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
  }, token);
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === '/api/auth/me') {
      const { nombre_completo, ...sinNombre } = { id: 7, nombre_completo: cuerpo.nombre_completo, email: 'e@x.test', rol_nombre: rol, creado_en: '2026-01-01T00:00:00Z' };
      return json(route, { user: nombre_completo === undefined ? sinNombre : { nombre_completo, ...sinNombre } });
    }
    if (p in rutas) {
      const v = typeof rutas[p] === 'function' ? await rutas[p](url, route.request()) : rutas[p];
      if (v && v.__abortar) return route.abort('failed');
      if (v && v.__status) { const { __status, ...resto } = v; return json(route, resto, __status); }
      return json(route, v);
    }
    return json(route, {});
  });
  return { errores };
}

/* ═════════════ BUG 21 · «Usuario» en vez de «undefined» ═════════════ */
const PAGINAS_SIDEBAR = [
  { pagina: 'alumno.html', rol: 'alumno', sel: '#sidebar-user-learn', rolTexto: 'Alumno STEAM' },
  { pagina: 'mis-calificaciones.html', rol: 'alumno', sel: '#sidebar-user-learn', rolTexto: 'Alumno' },
  { pagina: 'maestro.html', rol: 'maestro', sel: '#sidebar-user', rolTexto: 'Docente' },
  { pagina: 'PanelAdministrativo.html', rol: 'admin', sel: '#sidebar-user', rolTexto: 'Administrador' },
  { pagina: 'learn.html', rol: 'alumno', sel: '#sidebar-user-learn', rolTexto: 'Alumno' },
  { pagina: 'cuestionario.html', rol: 'alumno', sel: '#sidebar-user-learn', rolTexto: '' },
];
const SIN_NOMBRE = rol => ({ id: 7, rol_nombre: rol, email: 'e@x.test' });
const textoSidebar = (page, sel) => page.locator(sel).evaluate(el => el.innerText.replace(/\s+/g, ' ').trim());

for (const p of PAGINAS_SIDEBAR) {
  test(`B21 · ${p.pagina}: token SIN nombre_completo → el sidebar dice «Usuario» (no «undefined» ni vacío)`, async ({ page }) => {
    const { errores } = await simular(page, { rol: p.rol, payload: SIN_NOMBRE(p.rol), rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': { preguntas: [] } } });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/' + p.pagina);
    await expect(page.locator(p.sel)).toContainText('Usuario', { timeout: 15000 });
    const texto = await textoSidebar(page, p.sel);
    expect(texto).not.toMatch(/undefined|null|NaN/);
    expect(texto.startsWith('Usuario')).toBe(true);
    if (p.rolTexto) expect(texto).toContain(p.rolTexto);
    expect(await page.locator('body').innerText()).not.toMatch(/\bundefined\b/);
    expect(errores, 'errores de la página').toEqual([]);
  });
}

for (const [etiqueta, valor] of [['vacío', ''], ['solo espacios', '   '], ['null', null], ['un número', 12345], ['un objeto', { x: 1 }]]) {
  test(`B21 · alumno.html: nombre_completo ${etiqueta} también cae a «Usuario»`, async ({ page }) => {
    const { errores } = await simular(page, { payload: { id: 7, nombre_completo: valor, rol_nombre: 'alumno', email: 'e@x.test' } });
    await page.goto('/alumno.html');
    await expect(page.locator('#sidebar-user-learn')).toContainText('Usuario', { timeout: 15000 });
    expect(await textoSidebar(page, '#sidebar-user-learn')).not.toMatch(/undefined|null|NaN|\[object/);
    expect(errores).toEqual([]);
  });
}

test('B21 · alumno.html sin nombre: el saludo tampoco dice «undefined» y la página no se rompe', async ({ page }) => {
  const { errores } = await simular(page, { payload: SIN_NOMBRE('alumno') });
  await page.goto('/alumno.html');
  await expect(page.locator('#saludo')).toContainText('Usuario', { timeout: 15000 });
  expect(await page.locator('#saludo').innerText()).not.toMatch(/undefined/);
  expect(errores).toEqual([]);
});

test('B21 · con nombre normal el sidebar sigue mostrando el nombre (con acentos y sin recortar)', async ({ page }) => {
  await simular(page, { payload: { id: 7, nombre_completo: 'José Pérez Muñoz', rol_nombre: 'alumno', email: 'e@x.test' } });
  await page.goto('/alumno.html');
  await expect(page.locator('#sidebar-user-learn')).toContainText('José Pérez Muñoz', { timeout: 15000 });
  await expect(page.locator('#saludo')).toContainText('¡Hola, José!');
  expect(await textoSidebar(page, '#sidebar-user-learn')).not.toContain('Usuario');
});

test('B21 · un nombre con HTML se muestra como texto, no se interpreta', async ({ page }) => {
  await simular(page, { payload: { id: 7, nombre_completo: '<img src=x onerror=window.__xss=1>', rol_nombre: 'alumno', email: 'e@x.test' } });
  await page.goto('/alumno.html');
  await expect(page.locator('#sidebar-user-learn')).toContainText('<img src=x onerror=window.__xss=1>', { timeout: 15000 });
  await expect(page.locator('#sidebar-user-learn img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

/* ═════════════ BUG 22 · chip de progreso en learn.html ═════════════ */
const MODULOS = ['intro', 'math', 'science', 'engineering', 'tech', 'arts'];
const VACIO = () => ({ intro: [], math: [], science: [], engineering: [], tech: [], arts: [] });
const chips = page => page.evaluate(ms => ms.map(m => document.getElementById('prog-' + m).textContent.trim()), MODULOS);

async function abrirLearnCon(page, respuestaGet, { demoraMs = 0 } = {}) {
  await simular(page, { rutas: {
    '/api/progreso-modulos': async (url, req) => {
      if (req.method() === 'PUT') return { message: 'ok' };
      if (demoraMs) await new Promise(r => setTimeout(r, demoraMs));
      return typeof respuestaGet === 'function' ? respuestaGet() : respuestaGet;
    },
    '/api/entrega': { entregado: false },
  } });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/learn.html', { waitUntil: 'domcontentloaded' });
}

test('B22 · mientras el servidor tarda, los 6 chips dicen «Cargando...» (no «0 / 6 completadas»)', async ({ page }) => {
  await abrirLearnCon(page, { completed: { ...VACIO(), intro: [1, 2, 3] } }, { demoraMs: 3000 });
  await page.waitForTimeout(900);                                                  // bien dentro de la espera
  const durante = await chips(page);
  expect(durante).toEqual(MODULOS.map(() => 'Cargando...'));
  for (const t of durante) expect(t).not.toMatch(/\d+ \/ 6/);
});

test('B22 · cuando llega la respuesta aparece el contador real de cada módulo', async ({ page }) => {
  await abrirLearnCon(page, { completed: { ...VACIO(), intro: [1, 2, 3], math: [1] } }, { demoraMs: 1500 });
  await page.waitForFunction(() => document.getElementById('prog-intro').textContent.includes('/ 6'), null, { timeout: 15000 });
  expect(await chips(page)).toEqual(['3 / 6 completadas', '1 / 6 completadas', '0 / 6 completadas', '0 / 6 completadas', '0 / 6 completadas', '0 / 6 completadas']);
});

test('B22 · si no hay nada guardado (200) el contador es 0 / 6, pero solo DESPUÉS de la respuesta', async ({ page }) => {
  await abrirLearnCon(page, { completed: null }, { demoraMs: 1200 });
  await page.waitForTimeout(400);
  expect((await chips(page))[0]).toBe('Cargando...');
  await page.waitForFunction(() => document.getElementById('prog-intro').textContent.includes('/ 6'), null, { timeout: 15000 });
  expect((await chips(page))[0]).toBe('0 / 6 completadas');
});

test('B22 · si el servidor responde con error (500) los chips dicen «Error al cargar»', async ({ page }) => {
  await abrirLearnCon(page, { __status: 500, error: 'No se pudo cargar tu progreso' });
  await page.waitForFunction(() => document.getElementById('prog-intro').textContent !== 'Cargando...', null, { timeout: 15000 });
  expect(await chips(page)).toEqual(MODULOS.map(() => 'Error al cargar'));
});

test('B22 · con la red caída los chips dicen «Error al cargar» (nunca «0 / 6»)', async ({ page }) => {
  await simular(page, { rutas: { '/api/progreso-modulos': { __abortar: true }, '/api/entrega': { entregado: false } } });
  await page.goto('/learn.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('prog-intro').textContent !== 'Cargando...', null, { timeout: 15000 });
  expect(await chips(page)).toEqual(MODULOS.map(() => 'Error al cargar'));
});

test('B22 · el HTML ya NO trae «0 / 6 completadas» escrito: sale «Cargando...» desde el primer momento', async ({ page }) => {
  const html = await (await page.request.get('/learn.html')).text();
  for (const m of MODULOS) expect(html).toMatch(new RegExp(`id="prog-${m}">Cargando\\.\\.\\.<`));
  expect(html).not.toMatch(/id="prog-\w+">0 \/ 6 completadas</);
});

test('B22 · en la ventana de una lección abierta mientras carga también dice «Cargando...», y se actualiza al llegar', async ({ page }) => {
  await abrirLearnCon(page, { completed: { ...VACIO(), intro: [1, 2, 3] } }, { demoraMs: 2500 });
  await page.waitForTimeout(500);
  await page.locator('.lesson-cube[data-module="intro"][data-lesson="1"]').click(CLIC);
  await expect(page.locator('#modalBody .hero-badge')).toContainText('Lección 01');
  await expect(page.locator('#contadorLeccion')).toHaveText('Cargando...');
  await expect(page.locator('#modalBody')).not.toContainText('0 / 6');
  await expect(page.locator('#contadorLeccion')).toHaveText('3 / 6 completadas', { timeout: 15000 });
});

test('B22 · completar una lección actualiza el chip (el contador sigue funcionando después de cargar)', async ({ page }) => {
  await abrirLearnCon(page, { completed: VACIO() });
  await page.waitForFunction(() => typeof progresoListo === 'undefined' || progresoListo === true, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  expect((await chips(page))[0]).toBe('0 / 6 completadas');
  await page.locator('.lesson-cube[data-module="intro"][data-lesson="1"]').click(CLIC);
  await expect(page.locator('#modalBody .hero-badge')).toContainText('Lección 01');
  await page.evaluate(() => { const mc = document.querySelector('#lessonModal .modal-content'); mc.scrollTop = mc.scrollHeight; });
  await expect(page.locator('#chkLeccion')).toBeEnabled();
  await page.locator('#chkLeccion').check();
  await expect(page.locator('#prog-intro')).toHaveText('1 / 6 completadas');
});

/* ═════════════ BUGS 33 y 34 · maestro.html no interpreta datos como HTML ═════════════ */
const NOMBRE_MALICIOSO = '<option value="9999">Intruso</option><script>window.__xss=1</script>';

test('B33 · «Asignar alumno»: un alumno llamado «<option…>» aparece como texto literal y no rompe el select', async ({ page }) => {
  const { errores } = await simular(page, { rol: 'maestro', rutas: {
    '/api/maestro/alumnos-disponibles': { alumnos: [
      { id: 11, nombre_completo: NOMBRE_MALICIOSO, email: 'mal@example.test' },
      { id: 12, nombre_completo: 'Beatriz Normal', email: 'bea@example.test' },
    ] },
  } });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/maestro.html');
  await page.locator('#btnAddUser').click(CLIC);
  await expect(page.locator('#modalAddUser')).toHaveClass(/visible/);
  const opciones = page.locator('#addAlumnoSelect option');
  await expect(opciones).toHaveCount(3);                                           // «Selecciona…» + los 2 alumnos: ninguna opción «fantasma»
  const valores = await opciones.evaluateAll(os => os.map(o => o.value));
  expect(valores).toEqual(['', '11', '12']);
  expect(valores).not.toContain('9999');
  await expect(opciones.nth(1)).toHaveText('<option value="9999">Intruso</option><script>window.__xss=1</script> <mal@example.test>');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('#addAlumnoSelect script').count()).toBe(0);
  expect(errores).toEqual([]);
});

test('B33 · el buscador de alumnos filtra con ese nombre literal y sigue seleccionando al alumno correcto', async ({ page }) => {
  await simular(page, { rol: 'maestro', rutas: {
    '/api/maestro/alumnos-disponibles': { alumnos: [
      { id: 11, nombre_completo: NOMBRE_MALICIOSO, email: 'mal@example.test' },
      { id: 12, nombre_completo: 'Beatriz Normal', email: 'bea@example.test' },
    ] },
  } });
  await page.goto('/maestro.html');
  await page.locator('#btnAddUser').click(CLIC);
  await expect(page.locator('#addAlumnoSelect option')).toHaveCount(3);
  await page.locator('#addSearch').fill('<option');
  await expect(page.locator('#addAlumnoSelect option')).toHaveCount(2);
  await page.locator('#addAlumnoSelect').selectOption('11');
  expect(await page.locator('#addAlumnoSelect').inputValue()).toBe('11');
  await page.locator('#addSearch').fill('beatriz');
  await expect(page.locator('#addAlumnoSelect option')).toHaveCount(2);
  await expect(page.locator('#addAlumnoSelect option').nth(1)).toContainText('Beatriz Normal');
});

test('B33 · el correo con HTML tampoco se interpreta en el select', async ({ page }) => {
  await simular(page, { rol: 'maestro', rutas: {
    '/api/maestro/alumnos-disponibles': { alumnos: [{ id: 13, nombre_completo: 'Carlos', email: '"><img src=x onerror=window.__xss=1>@x.test' }] },
  } });
  await page.goto('/maestro.html');
  await page.locator('#btnAddUser').click(CLIC);
  await expect(page.locator('#addAlumnoSelect option')).toHaveCount(2);
  await expect(page.locator('#addAlumnoSelect option').nth(1)).toContainText('<img src=x onerror=window.__xss=1>');
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
});

test('B34 · feed de actividad: un tipo de acción malicioso y un usuario malicioso salen como texto literal', async ({ page }) => {
  const { errores } = await simular(page, { rol: 'maestro', rutas: {
    '/api/maestro/actividad': { actividad: [
      { usuario: '<img src=x onerror=window.__xss=1>', tipo_accion: '<script>window.xss2=2</script>_login', creado_en: '2026-12-01T10:00:00Z' },
      { usuario: 'Normal', tipo_accion: 'login_google', creado_en: '2026-12-01T11:00:00Z' },
    ] },
  } });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/maestro.html');
  const feed = page.locator('#notifList');
  await expect(feed.locator('.notification-item')).toHaveCount(2, { timeout: 15000 });
  await expect(feed).toContainText('<script>window.xss2=2</script> login');
  await expect(feed).toContainText('<img src=x onerror=window.__xss=1>');
  expect(await feed.locator('img, script').count()).toBe(0);
  expect(await page.evaluate(() => window.xss2)).toBeUndefined();
  await expect(feed.locator('.notification-item').nth(1)).toContainText('login google');   // lo normal sigue leyéndose igual
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(errores).toEqual([]);
});

test('B34 · feed de actividad: una fecha rara y un tipo vacío no rompen ni inyectan nada', async ({ page }) => {
  const { errores } = await simular(page, { rol: 'maestro', rutas: {
    '/api/maestro/actividad': { actividad: [{ usuario: null, tipo_accion: null, creado_en: '<b>ayer</b>' }] },
  } });
  await page.goto('/maestro.html');
  await expect(page.locator('#notifList .notification-item')).toHaveCount(1, { timeout: 15000 });
  expect(await page.locator('#notifList b').count()).toBe(0);
  await expect(page.locator('#notifList')).toContainText('Estudiante');
  expect(errores).toEqual([]);
});

/* ═════════════ FIX B · el feed de maestro.html usa el endpoint del maestro ═════════════ */
const ACTIVIDAD = [
  { usuario: 'Luis Alumno', tipo_accion: 'entrega_casa', creado_en: '2026-12-01T10:00:00Z' },
  { usuario: 'Prof. Ana', tipo_accion: 'calificacion_asignada', creado_en: '2026-12-01T11:00:00Z' },
];

for (const rol of ['maestro', 'admin']) {
  test(`FIX B · ${rol} en maestro.html: el feed pide /api/maestro/actividad (nunca /api/admin/actividad) y muestra su actividad`, async ({ page }) => {
    const pedidas = [];
    const { errores } = await simular(page, { rol, rutas: {
      '/api/maestro/actividad': url => { pedidas.push(url.pathname + url.search); return { actividad: ACTIVIDAD }; },
      // el endpoint solo-admin responde 403 a un maestro: si el feed lo siguiera usando, saldría «Sin actividad registrada.»
      '/api/admin/actividad': url => { pedidas.push(url.pathname + url.search); return { __status: 403, error: 'Acceso denegado' }; },
    } });
    await page.goto('/maestro.html');
    const feed = page.locator('#notifList');
    await expect(feed.locator('.notification-item')).toHaveCount(2, { timeout: 15000 });
    await expect(feed).toContainText('Luis Alumno');
    await expect(feed).toContainText('entrega casa');
    await expect(feed).not.toContainText('Sin actividad registrada');
    expect(pedidas).toContain('/api/maestro/actividad?limit=8');
    expect(pedidas.filter(u => u.startsWith('/api/admin/actividad'))).toEqual([]);
    expect(errores).toEqual([]);
  });
}

test('FIX B · si el feed del maestro falla (403, 500 o red caída) la campana dice «Sin actividad registrada.» y la página sigue viva', async ({ page }) => {
  for (const falla of [{ __status: 403, error: 'x' }, { __status: 500, error: 'x' }, { __abortar: true }]) {
    const { errores } = await simular(page, { rol: 'maestro', rutas: { '/api/maestro/actividad': falla } });
    await page.goto('/maestro.html');
    await expect(page.locator('#notifList')).toContainText('Sin actividad registrada', { timeout: 15000 });
    await expect(page.locator('#sidebar-user')).toContainText('Docente');
    expect(errores).toEqual([]);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.evaluate(() => sessionStorage.clear());
  }
});
