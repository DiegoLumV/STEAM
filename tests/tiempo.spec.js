// Tiempo en teoría y en simulador (navegador):
//   · learn.html abre una sesión de teoría, avisa cada 30 s SOLO con la pestaña visible y avisa el cierre con sendBeacon
//   · el MAESTRO ve el tiempo (teoría, simulación y total, por separado) en el modal de calificación del alumno
//   · el ADMIN lo ve en el modal de detalle del usuario
//   · las tablas principales NO tienen columnas de tiempo y el alumno nunca ve ni pide su tiempo
// Los clics de las tablas usan dispatchEvent: el panel de soporte cerrado (.sp-panel, opacity 0 pero display:flex) cubre la mitad derecha de la página y se traga los clics reales.
// La API se simula (sin base de datos ni backend; el servidor real se prueba en tiempo.test.js). Nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const tokenDe = (rol, id = 7) => `x.${b64({ id, nombre_completo: 'Prueba Usuario', rol_nombre: rol, email: 'prueba@example.test' })}.y`;
const TIEMPO_OK = {
  teoria_segundos: 8100, simulador_segundos: 3600, total_segundos: 11700,
  teoria_formato: '2h 15min', simulador_formato: '1h 0min', total_formato: '3h 15min',
};
const GENERICAS = {
  '/api/progreso-modulos': { completed: { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] } },
  '/api/entrega': { entregado: false },
  '/api/alumno/dashboard': { resumen: { total: 0, completados: 0 }, proyectos: [], actividad: [] },
  '/api/alumno/calificaciones': { calificaciones: [] },
  '/api/maestro/cursos': { cursos: [{ id: 1, titulo: 'Construcción de casa habitación', total_alumnos: 2 }] },
  '/api/maestro/alumnos': {
    alumnos: [
      { id: 11, nombre_completo: 'Ana Núñez', email: 'ana@x.test', curso: 'Construcción de casa habitación', curso_id: 1, entregado_en: '2026-12-02T10:00:00Z', calificacion_final: null, estado_general: 'en_progreso', progreso: { buildPhase: 3 } },
      { id: 12, nombre_completo: 'Luis Pérez', email: 'luis@x.test', curso: 'Construcción de casa habitación', curso_id: 1, entregado_en: null, estado_general: 'en_progreso' },
    ],
  },
  '/api/admin/stats': { total_usuarios: 3, total_alumnos: 1, total_maestros: 1, total_rutas: 1, promedio_general: 88 },
  '/api/admin/users': {
    users: [
      { id: 7, nombre_completo: 'Prueba Usuario', email: 'prueba@example.test', rol: 'admin', creado_en: '2026-01-01T00:00:00Z' },
      { id: 11, nombre_completo: 'Ana Núñez', email: 'ana@x.test', rol: 'alumno', creado_en: '2026-02-01T00:00:00Z' },
      { id: 12, nombre_completo: 'Mario Docente', email: 'mario@x.test', rol: 'maestro', creado_en: '2026-03-01T00:00:00Z' },
    ],
  },
  '/api/admin/proyectos': { proyectos: [] },
  '/api/admin/actividad': { eventos: [] },
  '/api/maestro/actividad': { actividad: [] },
};

/** Simula la API con la sesión del rol dado. ctx guarda lo que la página pidió. */
async function simular(page, { rol, tiempoStatus = 200, rutas = {} } = {}) {
  const ctx = { errores: [], inicios: [], latidos: [], tiempoPedidos: [], calificaciones: [] };
  page.on('pageerror', e => ctx.errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(t => {
    if (sessionStorage.getItem('__sembrado')) return;
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
    // sendBeacon no se puede espiar en la red: se registra aquí
    window.__beacons = [];
    navigator.sendBeacon = (url, datos) => { window.__beacons.push({ url, datos }); return true; };
  }, tokenDe(rol));
  await page.route('**/api/**', async route => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/tiempo/inicio' && req.method() === 'POST') {
      ctx.inicios.push(JSON.parse(req.postData() || '{}'));
      return json(route, { sesion_id: 55 }, 201);
    }
    if (p === '/api/tiempo/heartbeat' && req.method() === 'POST') {
      ctx.latidos.push(JSON.parse(req.postData() || '{}'));
      return json(route, { duracion_segundos: ctx.latidos.length * 30 });
    }
    if (p === '/api/auth/me' && req.method() === 'GET') {
      return json(route, { user: { id: 7, nombre_completo: 'Prueba Usuario', email: 'prueba@example.test', rol_nombre: rol, creado_en: '2026-01-01T00:00:00Z' } });
    }
    const alumno = p.match(/^\/api\/tiempo\/alumno\/(\d+)$/);
    if (alumno) {
      ctx.tiempoPedidos.push(Number(alumno[1]));
      return tiempoStatus === 200 ? json(route, TIEMPO_OK) : json(route, { error: 'No' }, tiempoStatus);
    }
    const califica = p.match(/^\/api\/maestro\/calificaciones\/(\d+)$/);
    if (califica && req.method() === 'PUT') {
      ctx.calificaciones.push({ alumno: Number(califica[1]), ...JSON.parse(req.postData() || '{}') });
      return json(route, { message: 'Calificación guardada' });
    }
    return json(route, { ...GENERICAS, ...rutas }[p] ?? {});
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  return ctx;
}
async function captura(page, nombre) {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.waitForTimeout(900);           // los modales entran con animación: se espera a que termine (algunas animaciones de la página no acaban nunca, por eso no se espera a todas)
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
}
const ocultarPestana = page => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
});
const mostrarPestana = page => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
});

/* ═════════════ TEORÍA · learn.html ═════════════ */

async function abrirTeoria(page, query = '') {
  const ctx = await simular(page, { rol: 'alumno' });
  await page.clock.install();
  await page.goto('/learn.html' + query);
  await expect.poll(() => ctx.inicios.length).toBe(1);   // la sesión ya existe
  await page.waitForTimeout(300);                          // y su temporizador ya está armado
  return ctx;
}

test('T1 · entrar a learn.html abre UNA sesión de teoría con el proyecto', async ({ page }) => {
  const ctx = await abrirTeoria(page);
  expect(ctx.inicios).toEqual([{ proyecto_id: 1 }]);
  expect(ctx.errores).toEqual([]);
});

test('T1b · el proyecto de la URL viaja en el inicio; uno inválido cae al proyecto 1', async ({ page }) => {
  const ctx = await abrirTeoria(page, '?proyecto=3');
  expect(ctx.inicios).toEqual([{ proyecto_id: 3 }]);
  const otra = await page.context().newPage();
  const ctx2 = await simular(otra, { rol: 'alumno' });
  await otra.goto('/learn.html?proyecto=1abc');
  await expect.poll(() => ctx2.inicios.length).toBe(1);
  expect(ctx2.inicios).toEqual([{ proyecto_id: 1 }]);
});

test('T2 · con la pestaña visible, cada 30 s manda un heartbeat de 30 s', async ({ page }) => {
  const ctx = await abrirTeoria(page);
  expect(ctx.latidos).toHaveLength(0);
  await page.clock.runFor(29_000);
  expect(ctx.latidos, 'a los 29 s todavía no').toHaveLength(0);
  await page.clock.runFor(1_000);
  await expect.poll(() => ctx.latidos.length).toBe(1);
  await page.clock.runFor(30_000);
  await expect.poll(() => ctx.latidos.length).toBe(2);
  expect(ctx.latidos[0]).toEqual({ sesion_id: 55, segundos: 30 });
});

test('T3 · con la pestaña OCULTA no se suma nada; al volver, retoma', async ({ page }) => {
  const ctx = await abrirTeoria(page);
  await ocultarPestana(page);
  await page.clock.runFor(30_000);
  await page.clock.runFor(30_000);
  await page.clock.runFor(30_000);
  await page.waitForTimeout(300);
  expect(ctx.latidos, 'oculta: ningún heartbeat').toHaveLength(0);
  await mostrarPestana(page);
  await page.clock.runFor(30_000);
  await expect.poll(() => ctx.latidos.length).toBe(1);
});

test('T3b · al cerrar o recargar avisa UNA vez con sendBeacon (JSON, con sesion_id y token porque no hay cabeceras)', async ({ page }) => {
  await abrirTeoria(page);
  await page.evaluate(() => { window.dispatchEvent(new Event('beforeunload')); window.dispatchEvent(new Event('pagehide')); });
  const avisos = await page.evaluate(async () => Promise.all(window.__beacons
    .filter(b => b.url.includes('/api/tiempo/fin'))
    .map(async b => ({ url: b.url, tipo: b.datos.type, cuerpo: JSON.parse(await b.datos.text()) }))));
  expect(avisos, 'beforeunload y pagehide juntos mandan un solo aviso').toHaveLength(1);
  expect(avisos[0].url).toBe('/api/tiempo/fin');
  expect(avisos[0].tipo).toBe('application/json');
  expect(avisos[0].cuerpo.sesion_id).toBe(55);
  expect(avisos[0].cuerpo.token).toMatch(/^x\./);
});

/* ═════════════ MAESTRO · modal de calificación ═════════════ */

async function abrirModalMaestro(page, id = 11, opciones) {
  const ctx = await simular(page, { rol: 'maestro', ...opciones });
  await page.goto('/maestro.html');
  await page.evaluate(() => window.switchTab('tab-alumnos'));
  await page.locator(`#alumnosTableBody [data-accion="detalle-alumno"][data-id="${id}"]`).dispatchEvent('click');
  return ctx;
}

test('T4 · el maestro abre el modal de un alumno y ve teoría, simulación y total POR SEPARADO', async ({ page }) => {
  const ctx = await abrirModalMaestro(page, 11);
  const modal = page.locator('#modalAlumno');
  await expect(modal).toHaveClass(/visible/);
  await expect(modal.locator('#alNombre')).toHaveText('Ana Núñez');
  await expect(modal.locator('#alCurso')).toContainText('Construcción de casa habitación');
  await expect(modal.locator('#alAvance')).toContainText('%');
  await expect(modal.locator('#alEntrega')).toContainText('Entregado');
  await expect(modal).toContainText('Tiempo del alumno');
  await expect(modal.locator('.tm-item[data-campo="teoria"] .tm-valor')).toHaveText('2h 15min');
  await expect(modal.locator('.tm-item[data-campo="simulador"] .tm-valor')).toHaveText('1h 0min');
  await expect(modal.locator('.tm-item[data-campo="total"] .tm-valor')).toHaveText('3h 15min');
  expect(ctx.tiempoPedidos).toEqual([11]);
  await captura(page, 'tiempo_modal_maestro');
});

test('T4b · Cancelar cierra el modal sin guardar; Guardar manda la nota y cierra', async ({ page }) => {
  const ctx = await abrirModalMaestro(page, 11);
  const modal = page.locator('#modalAlumno');
  await modal.locator('#alNota').fill('85');
  await modal.locator('#btnCancelarAlumno').click();
  await expect(modal).not.toHaveClass(/visible/);
  expect(ctx.calificaciones).toEqual([]);

  await page.locator('#alumnosTableBody [data-accion="detalle-alumno"][data-id="11"]').dispatchEvent('click');
  await modal.locator('#alNota').fill('85');
  await modal.locator('#btnGuardarAlumno').click();
  await expect.poll(() => ctx.calificaciones.length).toBe(1);
  expect(ctx.calificaciones[0]).toEqual({ alumno: 11, calificacion_final: 85 });
  await expect(modal).not.toHaveClass(/visible/);
});

test('T4c · una nota fuera de 0-100 o vacía no se envía; un alumno sin entrega no se puede calificar pero sí ver su tiempo', async ({ page }) => {
  const ctx = await abrirModalMaestro(page, 11);
  const modal = page.locator('#modalAlumno');
  await modal.locator('#alNota').fill('150');
  await modal.locator('#btnGuardarAlumno').click();
  await expect(modal.locator('#alError')).toContainText('0 y 100');
  await modal.locator('#alNota').fill('');
  await modal.locator('#btnGuardarAlumno').click();
  expect(ctx.calificaciones).toEqual([]);

  await modal.locator('#btnCancelarAlumno').click();
  await page.locator('#alumnosTableBody [data-accion="detalle-alumno"][data-id="12"]').dispatchEvent('click');
  await expect(modal.locator('#alNombre')).toHaveText('Luis Pérez');
  await expect(modal.locator('#alNota')).toBeDisabled();
  await expect(modal.locator('#btnGuardarAlumno')).toBeDisabled();
  await expect(modal.locator('.tm-item[data-campo="total"] .tm-valor')).toHaveText('3h 15min');
  expect(ctx.tiempoPedidos).toEqual([11, 12]);
});

test('T4d · si el servidor niega el tiempo (403) el modal lo dice y la calificación sigue disponible', async ({ page }) => {
  await abrirModalMaestro(page, 11, { tiempoStatus: 403 });
  const modal = page.locator('#modalAlumno');
  await expect(modal.locator('#alTiempo')).toContainText('No tienes permiso');
  await expect(modal.locator('#alNota')).toBeEnabled();
});

/* ═════════════ ADMIN · modal de detalle del usuario ═════════════ */

test('T5 · el admin abre el detalle de un alumno y ve teoría, simulación y total POR SEPARADO', async ({ page }) => {
  const ctx = await simular(page, { rol: 'admin' });
  await page.goto('/PanelAdministrativo.html');
  await page.evaluate(() => window.switchTab('tab-usuarios'));
  await page.locator('#usersTableBody .btn-detalle[data-id="11"]').dispatchEvent('click');
  const modal = page.locator('#modalUsuarioDetalle');
  await expect(modal).toHaveClass(/visible/);
  await expect(modal.locator('#udNombre')).toHaveText('Ana Núñez');
  await expect(modal.locator('#udCorreo')).toHaveText('ana@x.test');
  await expect(modal).toContainText('Tiempo del alumno');
  await expect(modal.locator('.tm-item[data-campo="teoria"] .tm-valor')).toHaveText('2h 15min');
  await expect(modal.locator('.tm-item[data-campo="simulador"] .tm-valor')).toHaveText('1h 0min');
  await expect(modal.locator('.tm-item[data-campo="total"] .tm-valor')).toHaveText('3h 15min');
  expect(ctx.tiempoPedidos).toEqual([11]);
  await captura(page, 'tiempo_modal_admin');
  await modal.locator('#btnCerrarUsuarioDetalle').click();
  await expect(modal).not.toHaveClass(/visible/);
});

test('T5b · el detalle solo se ofrece para alumnos (maestro y admin no tienen tiempo que mostrar)', async ({ page }) => {
  await simular(page, { rol: 'admin' });
  await page.goto('/PanelAdministrativo.html');
  await page.evaluate(() => window.switchTab('tab-usuarios'));
  await expect(page.locator('#usersTableBody .btn-detalle[data-id="11"]')).toHaveCount(1);
  await expect(page.locator('#usersTableBody .btn-detalle[data-id="12"]')).toHaveCount(0);
  await expect(page.locator('#usersTableBody .btn-detalle[data-id="7"]')).toHaveCount(0);
});

/* ═════════════ Lo que NO debe pasar ═════════════ */

test('T6b · el alumno no ve ni pide su tiempo: mis-calificaciones.html y alumno.html no lo muestran ni consultan', async ({ page }) => {
  const ctx = await simular(page, { rol: 'alumno', tiempoStatus: 403 });
  for (const pagina of ['/mis-calificaciones.html', '/alumno.html']) {
    await page.goto(pagina);
    await page.waitForTimeout(600);
    const texto = await page.locator('body').innerText();
    expect(texto, pagina).not.toMatch(/Tiempo del alumno|Tiempo total|Simulaci[oó]n:\s*\d|Teor[ií]a:\s*\d/);
  }
  expect(ctx.tiempoPedidos).toEqual([]);
});

test('T7 · las tablas principales (maestro y admin) NO tienen columnas de tiempo', async ({ page }) => {
  await simular(page, { rol: 'maestro' });
  await page.goto('/maestro.html');
  await page.waitForTimeout(500);
  const cabecerasMaestro = await page.locator('table thead th').allInnerTexts();
  expect(cabecerasMaestro.length).toBeGreaterThan(3);
  for (const c of cabecerasMaestro) expect(c, 'maestro').not.toMatch(/tiempo|teor[ií]a|simulaci/i);

  const admin = await page.context().newPage();
  await simular(admin, { rol: 'admin' });
  await admin.goto('/PanelAdministrativo.html');
  await admin.waitForTimeout(500);
  const cabecerasAdmin = await admin.locator('table thead th').allInnerTexts();
  expect(cabecerasAdmin.length).toBeGreaterThan(3);
  for (const c of cabecerasAdmin) expect(c, 'admin').not.toMatch(/tiempo|teor[ií]a|simulaci/i);
});
