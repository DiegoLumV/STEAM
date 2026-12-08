// Bloque 4 del PDF de testers (4 dic 2026): Google, lecciones y confirmaciones.
//   Bug 13  Registro con Google: Edad y Género nunca se llenaban (Google no los manda con permisos básicos) → ahora se escriben a mano
//   Bug 14  El selector Alumno/Maestro del registro tiene que viajar al servidor (también en el registro con Google)
//   Bug 25  Mis Calificaciones decía «no tienes» cuando en realidad había un error de red/servidor
//   Bug 26  Repasar una lección ya completada anunciaba «Lección X desbloqueada» otra vez
//   Bug 27  Repasar la última lección de un módulo terminado anunciaba «Módulo completado» cada vez
//   Bug 41  Cerrar sesión sin confirmación (alumno y maestro)
//   Bug 42  Cambiar el rol de un usuario sin confirmación (panel de administración)
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Solo para generar las capturas que acompañan la entrega: CAPTURAS_DIR=/ruta npx playwright test ...
const CAPTURAS = process.env.CAPTURAS_DIR || '';
const guardarCaptura = async (page, nombre, opciones = {}) => {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, nombre + '.png'), ...opciones });
};

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const CLIC = { force: true };           // los elementos con animación de entrada no se consideran «estables» para Playwright

/** Simula la API con sesión sembrada. `rutas` = { '/api/ruta': objeto | (url, req)=>objeto | {__abortar}|{__colgar}|{__status,...} }. */
async function simular(page, { rol = 'alumno', nombre = 'Ana Prueba', rutas = {}, extraLocal = {}, sesion = true } = {}) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const payload = { id: 7, nombre_completo: nombre, rol_nombre: rol, email: 'e@x.test' };
  const token = `x.${b64(payload)}.y`;
  if (sesion) {
    await page.addInitScript(([t, extra]) => {
      if (sessionStorage.getItem('__sembrado')) return;
      sessionStorage.setItem('__sembrado', '1');
      localStorage.setItem('token', t);
      localStorage.setItem('user', JSON.stringify({ nombre_completo: 'Ana Prueba' }));
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    }, [token, extraLocal]);
  }
  const peticiones = [];
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    peticiones.push({ metodo: route.request().method(), ruta: p, cuerpo: route.request().postData() });
    if (p === '/api/auth/me') {
      if (!sesion) return json(route, { error: 'No autenticado' }, 401);
      return json(route, { user: { id: 7, nombre_completo: nombre, email: 'e@x.test', rol_nombre: rol, creado_en: '2026-01-01T00:00:00Z' } });
    }
    if (p in rutas) {
      const v = typeof rutas[p] === 'function' ? rutas[p](url, route.request()) : rutas[p];
      if (v && v.__abortar) return route.abort('failed');
      if (v && v.__colgar) return new Promise(() => {});
      if (v && v.__status) { const { __status, ...cuerpo } = v; return json(route, cuerpo, __status); }
      return json(route, v);
    }
    return json(route, {});
  });
  return { token, errores, peticiones };
}

/* ═════════════ BUG 13 · Google no trae edad/género: se escriben a mano ═════════════ */
const GSI_FALSO = `window.google = { accounts: { oauth2: { initCodeClient: function (cfg) {
  return { requestCode: function () { setTimeout(function () { cfg.callback({ code: 'codigo-falso' }); }, 10); } };
} } } };`;

/** Abre index.html y pulsa «Continuar con Google» como usuario NUEVO. `google` = lo que Google devuelve (edad/género casi siempre vacíos). */
async function entrarConGoogle(page, { google = {}, completar = { __status: 201, token: 'x.' + b64({ id: 9 }) + '.y', user: { rol_nombre: 'alumno' } }, desde = 'login' } = {}) {
  const ctx = await simular(page, {
    sesion: false,
    rutas: {
      '/api/config': { googleClientId: 'falso.apps.googleusercontent.com' },
      '/api/auth/google': { status: 'needs_registration', isNewUser: true, registroToken: 'registro-falso', google: { email: 'ana@example.test', name: 'Ana Prueba', picture: null, gender: null, edad: null, fechaNacimiento: null, ...google } },
      '/api/auth/google/completar-registro': completar,
    },
  });
  await page.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: GSI_FALSO }));
  await page.route('**/alumno.html', r => r.fulfill({ contentType: 'text/html', body: '<title>alumno</title>' }));
  await page.route('**/maestro.html', r => r.fulfill({ contentType: 'text/html', body: '<title>maestro</title>' }));
  await page.goto('/index.html');
  await page.waitForFunction(() => document.querySelector('#btnGoogleLogin')?.onclick, null, { timeout: 15000 });
  await page.locator('#btnOpenLogin').click(CLIC);
  if (desde === 'registro') {
    await page.locator('#btnSwitchToRegister').click(CLIC);
    await expect(page.locator('#modalRegister')).toHaveClass(/visible/);
    await page.locator('.role-option:has(input[value="maestro"])').click(CLIC);
    await page.locator('#btnGoogleRegister').click(CLIC);
  } else {
    await expect(page.locator('#modalLogin')).toHaveClass(/visible/);
    await page.locator('#btnGoogleLogin').click(CLIC);
  }
  await expect(page.locator('#modalGoogleComplete')).toHaveClass(/visible/);
  return ctx;
}

const completarPeticion = ctx => ctx.peticiones.find(p => p.ruta === '/api/auth/google/completar-registro');
async function terminarRegistroGoogle(page) {
  await page.locator('#googleRegCarrera').selectOption({ index: 1 });
  await page.locator('#cardAutorizar').click(CLIC);
  await page.locator('#btnSubmitGoogleComplete').click(CLIC);
}

test('B13 · el modal de Google tiene Edad y Género editables, con el texto «No compartido por Google» cuando Google no los manda', async ({ page }) => {
  await entrarConGoogle(page);
  const edad = page.locator('#googleRegEdad');
  const genero = page.locator('#googleRegGenero');
  await expect(edad).toBeEditable();
  await expect(genero).toBeEditable();
  await expect(edad).toHaveAttribute('placeholder', 'No compartido por Google');
  await expect(genero).toHaveAttribute('placeholder', 'No compartido por Google');
  await expect(edad).toHaveValue('');
  await expect(genero).toHaveValue('');
  await page.waitForTimeout(1500);                                          // termina la animación de entrada del modal (solo importa para la captura)
  await guardarCaptura(page, 'bug13_modal_google_edad_genero');
  await edad.fill('21');
  await genero.fill('Femenino');
  await guardarCaptura(page, 'bug13_modal_google_escrito_a_mano');
});

test('B13 · se puede escribir edad y género sin que aparezca ningún error', async ({ page }) => {
  await entrarConGoogle(page);
  await page.locator('#googleRegEdad').fill('21');
  await page.locator('#googleRegGenero').fill('Femenino');
  await expect(page.locator('#googleRegEdad')).toHaveValue('21');
  await expect(page.locator('#googleRegGenero')).toHaveValue('Femenino');
  await expect(page.locator('#googleRegError')).toBeHidden();
});

test('B13 · lo escrito a mano viaja al servidor junto con la carrera y el consentimiento', async ({ page }) => {
  const ctx = await entrarConGoogle(page);
  await page.locator('#googleRegEdad').fill('21');
  await page.locator('#googleRegGenero').fill('Femenino');
  await terminarRegistroGoogle(page);
  await expect.poll(() => !!completarPeticion(ctx)).toBe(true);
  const cuerpo = JSON.parse(completarPeticion(ctx).cuerpo);
  expect(cuerpo.edad).toBe(21);
  expect(cuerpo.genero).toBe('Femenino');
  expect(cuerpo.registroToken).toBe('registro-falso');
  expect(cuerpo.autoriza_compartir_datos).toBe(true);
});

test('B13 · edad y género son opcionales: sin escribirlos el registro sigue funcionando', async ({ page }) => {
  const ctx = await entrarConGoogle(page);
  await terminarRegistroGoogle(page);
  await expect.poll(() => !!completarPeticion(ctx)).toBe(true);
  const cuerpo = JSON.parse(completarPeticion(ctx).cuerpo);
  expect(cuerpo.edad ?? null).toBeNull();
  expect(cuerpo.genero ?? null).toBeNull();
  await expect(page.locator('#googleRegError')).toBeHidden();
});

test('B13 · si Google SÍ manda edad y género aparecen ya escritos, pero se pueden corregir', async ({ page }) => {
  const ctx = await entrarConGoogle(page, { google: { edad: 30, gender: 'female' } });
  await expect(page.locator('#googleRegEdad')).toHaveValue('30');
  await expect(page.locator('#googleRegGenero')).toHaveValue('Femenino');
  await page.locator('#googleRegEdad').fill('31');
  await terminarRegistroGoogle(page);
  await expect.poll(() => !!completarPeticion(ctx)).toBe(true);
  expect(JSON.parse(completarPeticion(ctx).cuerpo).edad).toBe(31);
});

test('B13 · una edad imposible se rechaza en el modal con un mensaje claro y no se envía nada', async ({ page }) => {
  const ctx = await entrarConGoogle(page);
  await page.locator('#googleRegEdad').fill('250');
  await terminarRegistroGoogle(page);
  await expect(page.locator('#googleRegError')).toBeVisible();
  await expect(page.locator('#googleRegError')).toContainText('edad');
  expect(completarPeticion(ctx)).toBeUndefined();
});

/* ═════════════ BUG 14 · el rol elegido en el registro viaja al servidor ═════════════ */
async function abrirRegistro(page, { rutas = {} } = {}) {
  const ctx = await simular(page, { sesion: false, rutas: { '/api/config': {}, ...rutas } });
  await page.route('**/maestro.html', r => r.fulfill({ contentType: 'text/html', body: '<title>maestro</title>' }));
  await page.route('**/alumno.html', r => r.fulfill({ contentType: 'text/html', body: '<title>alumno</title>' }));
  await page.goto('/index.html');
  await page.locator('#btnOpenLogin').click(CLIC);
  await page.locator('#btnSwitchToRegister').click(CLIC);
  await expect(page.locator('#modalRegister')).toHaveClass(/visible/);
  return ctx;
}
const registroPeticion = ctx => ctx.peticiones.find(p => p.ruta === '/api/auth/register');
async function llenarRegistro(page) {
  await page.locator('#regName').fill('Profe Prueba');
  await page.locator('#regEmail').fill('profe@example.test');
  await page.locator('#regPassword').fill('Clave-segura-1');
}

for (const rol of ['maestro', 'alumno']) {
  test(`B14 · al registrarse como «${rol}» el POST /api/auth/register lleva rol: "${rol}"`, async ({ page }) => {
    const ctx = await abrirRegistro(page, { rutas: { '/api/auth/register': { __status: 201, token: 'x.' + b64({ id: 9 }) + '.y', user: { rol_nombre: rol } } } });
    await page.locator(`.role-option:has(input[value="${rol}"])`).click(CLIC);
    await llenarRegistro(page);
    await page.locator('#btnRegister').click(CLIC);
    await expect.poll(() => !!registroPeticion(ctx)).toBe(true);
    expect(JSON.parse(registroPeticion(ctx).cuerpo).rol).toBe(rol);
  });
}

test('B14 · sin tocar el selector, el rol por defecto que se envía es «alumno»', async ({ page }) => {
  const ctx = await abrirRegistro(page, { rutas: { '/api/auth/register': { __status: 201, token: 'x.' + b64({ id: 9 }) + '.y', user: { rol_nombre: 'alumno' } } } });
  await llenarRegistro(page);
  await page.locator('#btnRegister').click(CLIC);
  await expect.poll(() => !!registroPeticion(ctx)).toBe(true);
  expect(JSON.parse(registroPeticion(ctx).cuerpo).rol).toBe('alumno');
});

test('B14 · un maestro que se registra va a su panel (maestro.html)', async ({ page }) => {
  const ctx = await abrirRegistro(page, { rutas: { '/api/auth/register': { __status: 201, token: 'x.' + b64({ id: 9 }) + '.y', user: { rol_nombre: 'maestro' } } } });
  await page.locator('.role-option:has(input[value="maestro"])').click(CLIC);
  await llenarRegistro(page);
  await page.locator('#btnRegister').click(CLIC);
  await page.waitForURL('**/maestro.html');
  expect(registroPeticion(ctx)).toBeTruthy();
});

test('B14 · el rol elegido también viaja cuando el registro se completa con Google (antes siempre caía como alumno)', async ({ page }) => {
  const ctx = await entrarConGoogle(page, { desde: 'registro' });
  await terminarRegistroGoogle(page);
  await expect.poll(() => !!completarPeticion(ctx)).toBe(true);
  expect(JSON.parse(completarPeticion(ctx).cuerpo).rol).toBe('maestro');
});

test('B14 · si entra con Google desde «Iniciar sesión» (sin elegir rol) se manda «alumno»', async ({ page }) => {
  const ctx = await entrarConGoogle(page, { desde: 'login' });
  await terminarRegistroGoogle(page);
  await expect.poll(() => !!completarPeticion(ctx)).toBe(true);
  expect(JSON.parse(completarPeticion(ctx).cuerpo).rol).toBe('alumno');
});

/* ═════════════ BUG 25 · Mis Calificaciones: error ≠ «no tienes» ═════════════ */
const CALIFS = { calificaciones: [{ practica: 'Examen final', ruta: 'Casa STEAM', fecha_realizacion: '2026-12-01T10:00:00Z', calificacion_final: 88 }] };
const abrirCalifs = async (page, respuesta) => {
  const ctx = await simular(page, { rol: 'alumno', rutas: { '/api/alumno/calificaciones': respuesta } });
  await page.goto('/mis-calificaciones.html');
  return ctx;
};
const lista = page => page.locator('#listaCalif');
const NO_TIENES = /Todavía no tienes calificaciones/;

for (const [nombre, respuesta] of [['un error 500 del servidor', { __status: 500, error: 'Error obteniendo calificaciones' }], ['la red caída', { __abortar: true }], ['una respuesta 200 que no es una lista', { calificaciones: 'oops' }]]) {
  test(`B25 · con ${nombre}: «No se pudieron cargar» + botón «Reintentar», y NUNCA «Todavía no tienes»`, async ({ page }) => {
    await abrirCalifs(page, respuesta);
    await expect(lista(page)).toContainText('No se pudieron cargar');
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(lista(page)).not.toContainText('Todavía no tienes');
    await expect(lista(page)).not.toContainText('Cargando');
    if (nombre.startsWith('un error 500')) await guardarCaptura(page, 'bug25_error_500_reintentar', { fullPage: false });
  });
}

test('B25 · «Reintentar» después de un 500 vuelve a pedir las calificaciones y las muestra', async ({ page }) => {
  let intento = 0;
  await abrirCalifs(page, () => (++intento === 1 ? { __status: 500, error: 'x' } : CALIFS));
  await page.getByRole('button', { name: 'Reintentar' }).click(CLIC);
  await expect(lista(page)).toContainText('Examen final');
  await expect(lista(page)).toContainText('88/100');
  expect(intento).toBe(2);
});

test('B25 · una lista vacía (200) sí dice «Todavía no tienes calificaciones», sin botón de reintentar', async ({ page }) => {
  await abrirCalifs(page, { calificaciones: [] });
  await expect(lista(page)).toContainText('Todavía no tienes calificaciones');
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
});

test('B25 · un 200 sin la clave «calificaciones» también cuenta como «Todavía no tienes»', async ({ page }) => {
  await abrirCalifs(page, {});
  await expect(lista(page)).toContainText('Todavía no tienes calificaciones');
});

test('B25 · con calificaciones (200) se muestran las tarjetas y ningún aviso de error', async ({ page }) => {
  await abrirCalifs(page, CALIFS);
  await expect(lista(page)).toContainText('88/100');
  await expect(lista(page)).not.toContainText('No se pudieron cargar');
  await expect(lista(page)).not.toContainText('Todavía no tienes');
});

test('B25 · con 401 sale el aviso de sesión vencida del Fix 7, sin «Reintentar» ni «Todavía no tienes»', async ({ page }) => {
  await abrirCalifs(page, { __status: 401, error: 'Token inválido' });
  await expect(lista(page)).toContainText('Sesión vencida');
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
  await expect(lista(page)).not.toContainText('Todavía no tienes');
});

test('B25 · en el panel del alumno, si fallan las calificaciones la tabla dice que no se pudieron cargar (no «Aún no tienes»)', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/alumno/calificaciones': { __status: 500, error: 'x' }, '/api/alumno/dashboard': { proyectos: [], actividad: [] } } });
  await page.goto('/alumno.html');
  const tabla = page.locator('#calificacionesTableBody');
  await expect(tabla).toContainText('No se pudieron cargar');
  await expect(tabla).not.toContainText('Aún no tienes');
});

/* ═════════════ BUGS 26 y 27 · avisos de lección desbloqueada / módulo completado ═════════════ */
const VACIO_MODULOS = () => ({ intro: [], math: [], science: [], engineering: [], tech: [], arts: [] });
const CONTINUAR = '#lessonModal .lesson-nav-footer .btn-primary';          // «Siguiente lección →» / «✓ Completar módulo»
const ANTERIOR = '#lessonModal .lesson-nav-footer .btn-secondary';           // «← Lección anterior»
const cubo = (page, m, n) => page.locator(`.lesson-cube[data-module="${m}"][data-lesson="${n}"]`);
const insignia = page => page.locator('#modalBody .hero-badge');
const toast = page => page.locator('#unlockToast');
const alFinal = page => page.evaluate(() => { const mc = document.querySelector('#lessonModal .modal-content'); mc.scrollTop = mc.scrollHeight; });

async function abrirLearn(page, guardado = VACIO_MODULOS()) {
  const { errores, peticiones } = await simular(page, { rol: 'alumno', rutas: {
    '/api/progreso-modulos': (url, req) => (req.method() === 'PUT' ? { message: 'ok', completed: JSON.parse(req.postData()).completed } : { completed: guardado }),
    '/api/entrega': { entregado: false },
  } });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/learn.html');
  await page.waitForFunction(() => typeof progresoListo === 'undefined' || progresoListo === true, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  return { errores, peticiones };
}
/** Abre la lección, baja hasta el final y marca el check «lección completada». */
async function completarLeccion(page, m, n) {
  await cubo(page, m, n).click(CLIC);
  await expect(insignia(page)).toContainText(`Lección 0${n}`);
  await alFinal(page);
  await expect(page.locator('#chkLeccion')).toBeEnabled();
  await page.locator('#chkLeccion').check();
  await expect(cubo(page, m, n)).toHaveClass(/completed/);
}
const toastVisible = page => toast(page).evaluate(el => el.classList.contains('show'));
const toastTexto = page => page.locator('#toastMsg').textContent();
/** Espera a que desaparezca el aviso (se oculta a los 3 s). */
const esperarSinAviso = page => expect(toast(page)).not.toHaveClass(/show/, { timeout: 6000 });
/** Durante `ms` ningún aviso con ese texto aparece. */
async function sinAvisoDurante(page, patron, ms = 900) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (await toastVisible(page)) expect(await toastTexto(page)).not.toMatch(patron);
    await page.waitForTimeout(60);
  }
}

test('B26 · completar la lección 1 por primera vez SÍ avisa «Lección 2 desbloqueada»', async ({ page }) => {
  await abrirLearn(page);
  await completarLeccion(page, 'intro', 1);
  await expect(toast(page)).toHaveClass(/show/);
  await expect(page.locator('#toastMsg')).toContainText('Lección 2 desbloqueada');
});

test('B26 · repasar la lección 1 ya completada y pulsar «Siguiente»: avanza a la 2 SIN aviso de desbloqueo', async ({ page }) => {
  await abrirLearn(page);
  await completarLeccion(page, 'intro', 1);                                       // aquí sí avisó (la primera vez)
  await esperarSinAviso(page);
  await page.click(CONTINUAR);                                                   // pasa a la lección 2
  await expect(insignia(page)).toContainText('Lección 02');
  await page.click(ANTERIOR);                                                    // repasa la 1 (completada)
  await expect(insignia(page)).toContainText('Lección 01');
  await expect(page.locator('#chkLeccion')).toBeChecked();
  await page.click(CONTINUAR);
  await expect(insignia(page)).toContainText('Lección 02');
  await sinAvisoDurante(page, /desbloqueada/);
});

test('B26 · con las lecciones 1 y 2 ya completadas (al volver otro día), «Siguiente» desde la 1 no avisa nada', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1, 2] });
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');
  await page.click(CONTINUAR);
  await expect(insignia(page)).toContainText('Lección 02');
  await sinAvisoDurante(page, /desbloqueada/);
});

test('B26 · si la lección siguiente ya figuraba como completada, completar la actual no anuncia que se «desbloqueó»', async ({ page }) => {
  await abrirLearn(page);
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');
  await alFinal(page);
  await expect(page.locator('#chkLeccion')).toBeEnabled();
  // La 2 ya estaba completada (p. ej. avance sincronizado desde otro dispositivo mientras la 1 seguía abierta)
  await page.evaluate(() => { completed.intro.push(2); });
  await page.locator('#chkLeccion').check();
  await expect(cubo(page, 'intro', 1)).toHaveClass(/completed/);
  await sinAvisoDurante(page, /desbloqueada/);
});

test('B27 · terminar el módulo por primera vez SÍ muestra «¡Módulo completado!»', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1, 2, 3, 4, 5] });
  await completarLeccion(page, 'intro', 6);
  await page.click(CONTINUAR);
  await expect(page.locator('#lessonModal')).toBeHidden();
  await expect(toast(page)).toHaveClass(/show/);
  await expect(page.locator('#toastMsg')).toContainText('Módulo completado');
});

test('B27 · módulo ya completo: volver a la última lección y pulsar «Completar módulo» cierra SIN anunciar «Módulo completado»', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1, 2, 3, 4, 5, 6] });
  await cubo(page, 'intro', 6).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 06');
  await expect(page.locator('#chkLeccion')).toBeChecked();
  await page.click(CONTINUAR);
  await expect(page.locator('#lessonModal')).toBeHidden();
  await sinAvisoDurante(page, /Módulo completado/, 1200);
});

test('B27 · el aviso sale solo la primera vez: la segunda visita a la última lección, en la misma sesión, ya no lo repite', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1, 2, 3, 4, 5] });
  await completarLeccion(page, 'intro', 6);
  await page.click(CONTINUAR);
  await expect(page.locator('#toastMsg')).toContainText('Módulo completado');     // primera vez: sí
  await esperarSinAviso(page);
  await cubo(page, 'intro', 6).click(CLIC);                                      // repaso
  await expect(insignia(page)).toContainText('Lección 06');
  await page.click(CONTINUAR);
  await expect(page.locator('#lessonModal')).toBeHidden();
  await sinAvisoDurante(page, /Módulo completado/, 1200);
});

test('B27 · el módulo terminado en una visita anterior (recarga de la página) tampoco vuelve a anunciarse', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1, 2, 3, 4, 5, 6], math: [1, 2, 3, 4, 5, 6] });
  for (const m of ['intro', 'math']) {
    await cubo(page, m, 6).click(CLIC);
    await page.click(CONTINUAR);
    await expect(page.locator('#lessonModal')).toBeHidden();
    await sinAvisoDurante(page, /Módulo completado/, 700);
  }
});

/* ═════════════ BUG 41 · confirmar antes de cerrar sesión ═════════════ */
const PAGINAS_LOGOUT = [
  { pagina: 'alumno.html', rol: 'alumno', boton: '#btn-logout', nombre: 'panel del alumno' },
  { pagina: 'maestro.html', rol: 'maestro', boton: '#btn-logout', nombre: 'panel del maestro' },
  { pagina: 'PanelAdministrativo.html', rol: 'admin', boton: '#btn-logout', nombre: 'panel de administración' },
  { pagina: 'learn.html', rol: 'alumno', boton: '#btn-logout-learn', nombre: 'lecciones (learn)' },
  { pagina: 'proyectos.html', rol: 'alumno', boton: '#logout', nombre: 'selección de proyectos' },
];
const DIALOGO = page => page.getByRole('dialog', { name: '¿Cerrar sesión?' });
async function abrirParaLogout(page, { pagina, rol, boton }) {
  const ctx = await simular(page, { rol, rutas: { '/api/proyectos': { proyectos: [] }, '/api/entrega': { entregado: false }, '/api/progreso-modulos': { completed: VACIO_MODULOS() } } });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.route('**/index.html', r => r.fulfill({ contentType: 'text/html', body: '<title>inicio</title>' }));
  await page.goto('/' + pagina);
  await expect(page.locator(boton)).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(500);
  return ctx;
}
const sesionGuardada = page => page.evaluate(() => ({ token: localStorage.getItem('token'), user: localStorage.getItem('user') }));

for (const p of PAGINAS_LOGOUT) {
  test(`B41 · ${p.nombre}: «Cerrar sesión» NO cierra de inmediato, pide confirmación (Cancelar / Cerrar sesión)`, async ({ page }) => {
    await abrirParaLogout(page, p);
    await page.locator(p.boton).click(CLIC);
    await expect(DIALOGO(page)).toBeVisible();
    await expect(DIALOGO(page).getByRole('button', { name: 'Cancelar' })).toBeVisible();
    await expect(DIALOGO(page).getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(new URL(page.url()).pathname).toBe('/' + p.pagina);               // sigue en la página
    expect((await sesionGuardada(page)).token).toBeTruthy();                 // y la sesión sigue
    if (p.pagina === 'alumno.html') await guardarCaptura(page, 'bug41_modal_cerrar_sesion_alumno');
    if (p.pagina === 'maestro.html') await guardarCaptura(page, 'bug41_modal_cerrar_sesion_maestro');
  });

  test(`B41 · ${p.nombre}: «Cancelar» cierra el aviso y la sesión sigue abierta`, async ({ page }) => {
    await abrirParaLogout(page, p);
    await page.locator(p.boton).click(CLIC);
    await DIALOGO(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(DIALOGO(page)).toBeHidden();
    await page.waitForTimeout(600);
    expect(new URL(page.url()).pathname).toBe('/' + p.pagina);
    const s = await sesionGuardada(page);
    expect(s.token).toBeTruthy();
    expect(s.user).toBeTruthy();
  });

  test(`B41 · ${p.nombre}: «Cerrar sesión» en el aviso borra la sesión y lleva al inicio`, async ({ page }) => {
    await abrirParaLogout(page, p);
    await page.locator(p.boton).click(CLIC);
    await DIALOGO(page).getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('**/index.html');
    const s = await sesionGuardada(page);
    expect(s.token).toBeNull();
    expect(s.user).toBeNull();
  });
}

test('B41 · el aviso se cierra con Esc (sin cerrar sesión) y el foco empieza en «Cancelar» (la opción segura)', async ({ page }) => {
  await abrirParaLogout(page, PAGINAS_LOGOUT[0]);
  await page.locator('#btn-logout').click(CLIC);
  await expect(DIALOGO(page)).toBeVisible();
  await expect(DIALOGO(page).getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(DIALOGO(page)).toBeHidden();
  expect((await sesionGuardada(page)).token).toBeTruthy();
});

test('B41 · pulsar fuera del aviso lo cierra sin cerrar la sesión; con el aviso abierto un segundo clic no apila otro', async ({ page }) => {
  await abrirParaLogout(page, PAGINAS_LOGOUT[1]);
  await page.locator('#btn-logout').click(CLIC);
  await expect(DIALOGO(page)).toBeVisible();
  await page.locator('#btn-logout').evaluate(b => b.click());                // clic programático al botón de detrás: no debe abrir otro aviso
  await expect(page.locator('[data-steam-confirmar]')).toHaveCount(1);
  await page.mouse.click(5, 5);                                              // el fondo oscuro
  await expect(DIALOGO(page)).toBeHidden();
  expect((await sesionGuardada(page)).token).toBeTruthy();
});

/* ═════════════ BUG 42 · confirmar antes de cambiar el rol de un usuario ═════════════ */
const USUARIOS = () => [
  { id: 21, nombre_completo: 'Luis Prueba', email: 'luis@example.test', rol: 'alumno', creado_en: '2026-02-01T00:00:00Z' },
  { id: 22, nombre_completo: 'Marta Admin', email: 'marta@example.test', rol: 'admin', creado_en: '2026-02-02T00:00:00Z' },
  { id: 23, nombre_completo: 'Ana <b>Negrita</b> & Co', email: 'ana@example.test', rol: 'maestro', creado_en: '2026-02-03T00:00:00Z' },
];
async function abrirAdmin(page) {
  const usuarios = USUARIOS();
  const puts = [];
  await simular(page, { rol: 'admin', nombre: 'Admin Prueba', rutas: {
    '/api/admin/users': () => ({ users: usuarios }),
    ...Object.fromEntries(usuarios.map(u => [`/api/admin/users/${u.id}/role`, (url, req) => {
      const cuerpo = JSON.parse(req.postData());
      puts.push({ id: u.id, ...cuerpo });
      u.rol = cuerpo.rol_nombre;
      return { message: 'ok' };
    }])),
  } });
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto('/PanelAdministrativo.html');
  await page.locator('#nav-usuarios').click(CLIC);
  await expect(page.locator('#usersTableBody .btn-edit').first()).toBeVisible({ timeout: 15000 });
  return { puts, usuarios };
}
/** Abre «Cambiar rol» del usuario `id`, elige el rol y pulsa «Actualizar rol». */
async function pedirCambioDeRol(page, id, rolNuevo) {
  await page.locator(`#usersTableBody .btn-edit[data-id="${id}"]`).click(CLIC);
  await expect(page.locator('#modalChangeRole')).toHaveClass(/visible/);
  await page.locator('#changeRoleSelect').selectOption(rolNuevo);
  await page.locator('#btnSubmitRole').click(CLIC);
}
const AVISO_ROL = (page, nombre) => page.getByRole('dialog', { name: new RegExp(`¿Cambiar rol de ${nombre}`) });
const filaDe = (page, id) => page.locator('#usersTableBody tr', { has: page.locator(`.btn-edit[data-id="${id}"]`) });

test('B42 · cambiar un rol NO se aplica de inmediato: aparece «¿Cambiar rol de Luis Prueba de Alumno a Maestro?» con Cancelar / Confirmar', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'maestro');
  const aviso = AVISO_ROL(page, 'Luis Prueba');
  await expect(aviso).toBeVisible();
  await expect(aviso).toContainText('¿Cambiar rol de Luis Prueba de Alumno a Maestro?');
  await expect(aviso.getByRole('button', { name: 'Cancelar' })).toBeVisible();
  await expect(aviso.getByRole('button', { name: 'Confirmar' })).toBeEnabled();
  await expect(aviso.getByRole('textbox')).toHaveCount(0);                      // a maestro no se pide escribir nada
  await page.waitForTimeout(600);
  expect(puts).toEqual([]);                                                     // todavía no se mandó nada
  await guardarCaptura(page, 'bug42_modal_cambio_de_rol');
});

test('B42 · «Cancelar» no cambia nada: no se manda ningún cambio y el usuario conserva su rol', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'maestro');
  await AVISO_ROL(page, 'Luis Prueba').getByRole('button', { name: 'Cancelar' }).click();
  await expect(AVISO_ROL(page, 'Luis Prueba')).toBeHidden();
  await page.waitForTimeout(700);
  expect(puts).toEqual([]);
  await expect(filaDe(page, 21).locator('.badge-rol')).toHaveText('alumno');
});

test('B42 · «Confirmar» sí cambia el rol: se manda el cambio, sale el aviso de éxito y la tabla muestra el rol nuevo', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'maestro');
  await AVISO_ROL(page, 'Luis Prueba').getByRole('button', { name: 'Confirmar' }).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toEqual({ id: 21, rol_nombre: 'maestro' });
  await expect(page.locator('#toast')).toContainText('Rol actualizado');
  await expect(filaDe(page, 21).locator('.badge-rol')).toHaveText('maestro');
  await expect(page.locator('#modalChangeRole')).not.toHaveClass(/visible/);
});

test('B42 · hacer ADMINISTRADOR a alguien exige escribir CONFIRMAR: sin el texto exacto el botón queda apagado y no se manda nada', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'admin');
  const aviso = AVISO_ROL(page, 'Luis Prueba');
  await expect(aviso).toContainText('de Alumno a Administrador');
  const confirmar = aviso.getByRole('button', { name: 'Confirmar' });
  const campo = aviso.getByRole('textbox');
  await expect(campo).toBeVisible();
  await expect(confirmar).toBeDisabled();
  await guardarCaptura(page, 'bug42_modal_cambio_a_administrador');
  for (const mal of ['confirmar', 'CONFIRMA', 'CONFIRMAR ', 'SI']) {
    await campo.fill(mal);
    await expect(confirmar).toBeDisabled();
  }
  await campo.press('Enter');                                                   // Enter con texto incorrecto tampoco confirma
  await expect(aviso).toBeVisible();
  await page.waitForTimeout(500);
  expect(puts).toEqual([]);
  await campo.fill('CONFIRMAR');
  await expect(confirmar).toBeEnabled();
  await confirmar.click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toEqual({ id: 21, rol_nombre: 'admin' });
  await expect(filaDe(page, 21).locator('.badge-rol')).toHaveText('admin');
});

test('B42 · hacer administrador y pulsar «Cancelar» (aunque ya haya escrito CONFIRMAR) no cambia nada', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'admin');
  const aviso = AVISO_ROL(page, 'Luis Prueba');
  await aviso.getByRole('textbox').fill('CONFIRMAR');
  await aviso.getByRole('button', { name: 'Cancelar' }).click();
  await expect(aviso).toBeHidden();
  await page.waitForTimeout(600);
  expect(puts).toEqual([]);
  await expect(filaDe(page, 21).locator('.badge-rol')).toHaveText('alumno');
});

test('B42 · quitarle el rol de administrador (Administrador → Alumno) pide confirmar pero no escribir CONFIRMAR', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 22, 'alumno');
  const aviso = AVISO_ROL(page, 'Marta Admin');
  await expect(aviso).toContainText('de Administrador a Alumno');
  await expect(aviso.getByRole('textbox')).toHaveCount(0);
  expect(puts).toEqual([]);
  await aviso.getByRole('button', { name: 'Confirmar' }).click();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0]).toEqual({ id: 22, rol_nombre: 'alumno' });
});

test('B42 · elegir el mismo rol que ya tiene no abre el aviso ni manda nada: dice que elija otro', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'alumno');
  await expect(page.locator('[data-steam-confirmar]')).toHaveCount(0);
  await expect(page.locator('#roleError')).toBeVisible();
  await expect(page.locator('#roleError')).toContainText('distinto');
  expect(puts).toEqual([]);
});

test('B42 · el nombre del usuario se muestra como texto (un nombre con HTML no se interpreta)', async ({ page }) => {
  await abrirAdmin(page);
  await pedirCambioDeRol(page, 23, 'alumno');
  const aviso = page.getByRole('dialog', { name: /¿Cambiar rol de Ana/ });
  await expect(aviso).toContainText('Ana <b>Negrita</b> & Co');
  await expect(aviso.locator('b')).toHaveCount(0);
});

test('B42 · Esc cancela el aviso de cambio de rol sin cambiar nada', async ({ page }) => {
  const { puts } = await abrirAdmin(page);
  await pedirCambioDeRol(page, 21, 'maestro');
  await expect(AVISO_ROL(page, 'Luis Prueba')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(AVISO_ROL(page, 'Luis Prueba')).toBeHidden();
  expect(puts).toEqual([]);
});
