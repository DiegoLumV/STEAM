// Bloque C · Bug 12 y «Configuración del usuario editable» (navegador): pestaña «Ajustes» del alumno.
//   · «Ajustes» en el sidebar de alumno.html y un enlace «Ajustes» en learn, mis-calificaciones y cuestionario
//   · editar nombre, edad, género, carrera y consentimiento (PUT /api/auth/me)
//   · cambiar la contraseña pidiendo la actual (PUT /api/auth/password)
//   · cerrar sesión desde Ajustes (con la misma confirmación de siempre)
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const CLIC = { force: true };
const DIALOGO = page => page.getByRole('dialog');
const ME = { id: 7, nombre_completo: 'Ana Prueba', email: 'ana@example.test', rol_nombre: 'alumno', edad: 21, genero: 'Femenino', carrera: 'Ingeniería Mecatrónica', autoriza_compartir_datos: false, creado_en: '2026-01-01T00:00:00Z' };
const tokenDe = nombre => `x.${b64({ id: 7, nombre_completo: nombre, rol_nombre: 'alumno', email: ME.email })}.y`;

/** Simula la API con sesión de alumno. `ctx.perfil` / `ctx.clave` guardan las peticiones PUT; `ctx.respuestaPerfil` / `ctx.respuestaClave` las cambian. */
async function simular(page, { me = ME, respuestaPerfil, respuestaClave, retener = false } = {}) {
  const ctx = { errores: [], perfil: [], clave: [], liberar: null, me: { ...me } };
  page.on('pageerror', e => ctx.errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(t => {
    if (sessionStorage.getItem('__sembrado')) return;
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
    localStorage.setItem('user', JSON.stringify({ nombre_completo: 'Ana Prueba' }));
  }, tokenDe(me.nombre_completo));
  const frenado = new Promise(ok => { ctx.liberar = ok; });
  await page.route('**/api/**', async route => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/auth/me' && req.method() === 'GET') return json(route, { user: ctx.me });
    if (p === '/api/auth/me' && req.method() === 'PUT') {
      const cuerpo = JSON.parse(req.postData() || '{}');
      ctx.perfil.push(cuerpo);
      if (retener) await frenado;
      if (respuestaPerfil === 'caida') return route.abort('failed');
      if (respuestaPerfil) return json(route, respuestaPerfil.cuerpo, respuestaPerfil.status);
      ctx.me = { ...ctx.me, ...cuerpo, nombre_completo: (cuerpo.nombre_completo ?? ctx.me.nombre_completo).trim() };
      return json(route, { message: 'Perfil actualizado', token: tokenDe(ctx.me.nombre_completo), user: ctx.me });
    }
    if (p === '/api/auth/password' && req.method() === 'PUT') {
      ctx.clave.push(JSON.parse(req.postData() || '{}'));
      if (respuestaClave) return json(route, respuestaClave.cuerpo, respuestaClave.status);
      return json(route, { message: 'Contraseña actualizada' });
    }
    if (p === '/api/progreso-modulos') return json(route, { completed: { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] } });
    if (p === '/api/alumno/dashboard') return json(route, { resumen: { total: 0, completados: 0 }, proyectos: [], actividad: [] });
    if (p === '/api/alumno/calificaciones') return json(route, { calificaciones: [] });
    if (p === '/api/entrega') return json(route, { entregado: true });
    if (p === '/api/preguntas') return json(route, { preguntas: [] });
    return json(route, {});
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  return ctx;
}
async function abrirAjustes(page, opciones) {
  const ctx = await simular(page, opciones);
  await page.goto('/alumno.html');
  await page.locator('#nav-ajustes').click(CLIC);
  await expect(page.locator('#tab-ajustes')).toBeVisible();
  await expect(page.locator('#ajNombre')).toHaveValue(/\S/);        // los datos ya llegaron
  return ctx;
}
const captura = async (page, nombre) => { if (CAPTURAS) { fs.mkdirSync(CAPTURAS, { recursive: true }); await page.waitForTimeout(900); await page.screenshot({ path: path.join(CAPTURAS, nombre + '.png'), fullPage: true }); } };

/* ═════════════ Bug 12 · llegar a Ajustes ═════════════ */
test('B12 · alumno.html tiene «Ajustes» en el sidebar y al pulsarlo se abre la pestaña con sus datos ya escritos', async ({ page }) => {
  const ctx = await simular(page);
  await page.goto('/alumno.html');
  await expect(page.locator('#nav-ajustes')).toContainText('Ajustes');
  await expect(page.locator('#tab-ajustes')).toBeHidden();
  await page.locator('#nav-ajustes').click(CLIC);
  await expect(page.locator('#tab-ajustes')).toBeVisible();
  await expect(page.locator('#ajNombre')).toHaveValue('Ana Prueba');
  await expect(page.locator('#ajEdad')).toHaveValue('21');
  await expect(page.locator('#ajGenero')).toHaveValue('Femenino');
  await expect(page.locator('#ajCarrera')).toHaveValue('Ingeniería Mecatrónica');
  await expect(page.locator('#ajConsentimiento')).not.toBeChecked();
  await expect(page.locator('#ajCorreo')).toContainText('ana@example.test');
  await captura(page, 'bug12_ajustes');
  expect(ctx.errores).toEqual([]);
});

test('B12 · alumno.html?tab=ajustes abre Ajustes directamente (así llegan los enlaces de las demás páginas)', async ({ page }) => {
  await simular(page);
  await page.goto('/alumno.html?tab=ajustes');
  await expect(page.locator('#tab-ajustes')).toBeVisible();
  await expect(page.locator('#nav-ajustes')).toHaveClass(/active/);
});

// learn.html y mis-calificaciones.html ya no tienen enlace «Ajustes» (se quitó a petición).
for (const pagina of ['learn.html', 'mis-calificaciones.html']) {
  test(`B12 · ${pagina} ya no muestra el enlace «Ajustes»`, async ({ page }) => {
    await simular(page);
    await page.goto('/' + pagina);
    await expect(page.locator('a[href="alumno.html?tab=ajustes"]')).toHaveCount(0);
  });
}

for (const pagina of ['cuestionario.html?proyecto=1']) {
  test(`B12 · desde ${pagina.split('?')[0]}: un clic en «Ajustes» lleva a la pestaña de ajustes`, async ({ page }) => {
    await simular(page);
    await page.goto('/' + pagina);
    const enlace = page.locator('a[href="alumno.html?tab=ajustes"]');
    await expect(enlace).toBeVisible();
    await expect(enlace).toContainText('Ajustes');
    await enlace.click(CLIC);
    await page.waitForURL('**/alumno.html?tab=ajustes');
    await expect(page.locator('#tab-ajustes')).toBeVisible();
  });
}

test('B12 · «Mi perfil» ya muestra edad, género, carrera y la decisión de compartir datos (antes solo nombre y carrera)', async ({ page }) => {
  await simular(page, { me: { ...ME, autoriza_compartir_datos: true } });
  await page.goto('/alumno.html');
  await page.locator('#nav-perfil').click(CLIC);
  const det = page.locator('#alumnoProfileDetails');
  await expect(det).toContainText('21');
  await expect(det).toContainText('Femenino');
  await expect(det).toContainText('Ingeniería Mecatrónica');
  await expect(det).toContainText(/comparto|autoriz/i);
});

/* ═════════════ Editar el perfil ═════════════ */
test('B12 · editar nombre, edad, género, carrera y consentimiento manda un PUT /api/auth/me con esos datos y los refleja en pantalla', async ({ page }) => {
  const ctx = await abrirAjustes(page);
  await page.locator('#ajNombre').fill('Ana María Pérez');
  await page.locator('#ajEdad').fill('22');
  await page.locator('#ajGenero').fill('No binario');
  await page.locator('#ajCarrera').selectOption('Ingeniería Industrial');
  await page.locator('#ajConsentimiento').check();
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText('Cambios guardados');
  expect(ctx.perfil).toHaveLength(1);
  expect(ctx.perfil[0]).toEqual({ nombre_completo: 'Ana María Pérez', edad: 22, genero: 'No binario', carrera: 'Ingeniería Industrial', autoriza_compartir_datos: true });
  // el nombre nuevo se ve en el sidebar y en el saludo, y el token nuevo reemplaza al anterior
  await expect(page.locator('#sidebar-user-learn')).toContainText('Ana María Pérez');
  await expect(page.locator('#saludo')).toContainText('Ana');
  const guardado = await page.evaluate(() => ({ token: localStorage.getItem('token'), user: localStorage.getItem('user') }));
  expect(guardado.token).toBe(tokenDe('Ana María Pérez'));
  expect(JSON.parse(guardado.user).nombre_completo).toBe('Ana María Pérez');
  expect(ctx.errores).toEqual([]);
});

test('B12 · «Otra carrera»: se escribe a mano; y si la carrera guardada no está en la lista aparece ya escrita', async ({ page }) => {
  const ctx = await abrirAjustes(page, { me: { ...ME, carrera: 'Arquitectura' } });
  await expect(page.locator('#ajCarrera')).toHaveValue('otra');
  await expect(page.locator('#ajCarreraOtra')).toBeVisible();
  await expect(page.locator('#ajCarreraOtra')).toHaveValue('Arquitectura');
  await page.locator('#ajCarreraOtra').fill('Diseño industrial');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText('Cambios guardados');
  expect(ctx.perfil[0].carrera).toBe('Diseño industrial');
});

test('B12 · edad, género y carrera se pueden dejar vacíos: se manda null para borrarlos', async ({ page }) => {
  const ctx = await abrirAjustes(page);
  await page.locator('#ajEdad').fill('');
  await page.locator('#ajGenero').fill('');
  await page.locator('#ajCarrera').selectOption('');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText('Cambios guardados');
  expect(ctx.perfil[0].edad).toBeNull();
  expect(ctx.perfil[0].genero).toBeNull();
  expect(ctx.perfil[0].carrera).toBeNull();
});

test('B12 · nombre vacío o edad imposible se rechazan en el formulario con un mensaje claro y no se envía nada', async ({ page }) => {
  const ctx = await abrirAjustes(page);
  await page.locator('#ajNombre').fill('   ');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText('nombre');
  await page.locator('#ajNombre').fill('Ana');
  await page.locator('#ajEdad').fill('250');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText('edad');
  expect(ctx.perfil).toHaveLength(0);
});

test('B12 · mientras se guarda el botón se bloquea: un doble clic manda UNA sola petición', async ({ page }) => {
  const ctx = await abrirAjustes(page, { retener: true });
  await page.locator('#ajGenero').fill('Otro');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#btnGuardarPerfil')).toBeDisabled();
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await page.locator('#formAjustesPerfil').evaluate(f => f.requestSubmit());
  ctx.liberar();
  await expect(page.locator('#ajPerfilMsg')).toContainText('Cambios guardados');
  await expect(page.locator('#btnGuardarPerfil')).toBeEnabled();
  expect(ctx.perfil).toHaveLength(1);
});

test('B12 · si el servidor rechaza los datos se muestra SU mensaje y el botón vuelve a estar disponible', async ({ page }) => {
  const ctx = await abrirAjustes(page, { respuestaPerfil: { status: 400, cuerpo: { error: 'La edad debe ser un número entero entre 5 y 120' } } });
  await page.locator('#ajGenero').fill('Otro');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText('entre 5 y 120');
  await expect(page.locator('#btnGuardarPerfil')).toBeEnabled();
  expect(new URL(page.url()).pathname).toBe('/alumno.html');           // un 400 NO se toma por sesión vencida
  expect(ctx.errores).toEqual([]);
});

test('B12 · si se cae la red se avisa con un mensaje claro y se puede reintentar', async ({ page }) => {
  await abrirAjustes(page, { respuestaPerfil: 'caida' });
  await page.locator('#ajGenero').fill('Otro');
  await page.locator('#btnGuardarPerfil').click(CLIC);
  await expect(page.locator('#ajPerfilMsg')).toContainText(/No se pudo guardar/);
  await expect(page.locator('#btnGuardarPerfil')).toBeEnabled();
});

/* ═════════════ Cambiar la contraseña ═════════════ */
test('B12 · cambiar la contraseña manda actual y nueva, limpia los campos y confirma', async ({ page }) => {
  const ctx = await abrirAjustes(page);
  await page.locator('#ajPassActual').fill('Clave-actual-1');
  await page.locator('#ajPassNueva').fill('Clave-nueva-2');
  await page.locator('#ajPassConfirmar').fill('Clave-nueva-2');
  await page.locator('#btnCambiarPassword').click(CLIC);
  await expect(page.locator('#ajPasswordMsg')).toContainText('Contraseña actualizada');
  expect(ctx.clave).toEqual([{ password_actual: 'Clave-actual-1', password_nuevo: 'Clave-nueva-2' }]);
  for (const id of ['#ajPassActual', '#ajPassNueva', '#ajPassConfirmar']) await expect(page.locator(id)).toHaveValue('');
  expect(await page.locator('#ajPassActual').getAttribute('type')).toBe('password');
});

test('B12 · contraseña: confirmación distinta, muy corta o igual a la actual se rechazan en el formulario sin enviar nada', async ({ page }) => {
  const ctx = await abrirAjustes(page);
  await page.locator('#ajPassActual').fill('Clave-actual-1');
  await page.locator('#ajPassNueva').fill('Clave-nueva-2');
  await page.locator('#ajPassConfirmar').fill('otra-cosa-3');
  await page.locator('#btnCambiarPassword').click(CLIC);
  await expect(page.locator('#ajPasswordMsg')).toContainText('no coinciden');
  await page.locator('#ajPassNueva').fill('corta1');
  await page.locator('#ajPassConfirmar').fill('corta1');
  await page.locator('#btnCambiarPassword').click(CLIC);
  await expect(page.locator('#ajPasswordMsg')).toContainText('al menos 8');
  await page.locator('#ajPassNueva').fill('Clave-actual-1');
  await page.locator('#ajPassConfirmar').fill('Clave-actual-1');
  await page.locator('#btnCambiarPassword').click(CLIC);
  await expect(page.locator('#ajPasswordMsg')).toContainText('distinta');
  expect(ctx.clave).toHaveLength(0);
});

test('B12 · contraseña actual incorrecta: se muestra el mensaje del servidor y la sesión sigue abierta', async ({ page }) => {
  await abrirAjustes(page, { respuestaClave: { status: 400, cuerpo: { error: 'La contraseña actual no es correcta' } } });
  await page.locator('#ajPassActual').fill('mala-contra-1');
  await page.locator('#ajPassNueva').fill('Clave-nueva-2');
  await page.locator('#ajPassConfirmar').fill('Clave-nueva-2');
  await page.locator('#btnCambiarPassword').click(CLIC);
  await expect(page.locator('#ajPasswordMsg')).toContainText('La contraseña actual no es correcta');
  await expect(page.locator('#btnCambiarPassword')).toBeEnabled();
  expect(new URL(page.url()).pathname).toBe('/alumno.html');
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeTruthy();
});

/* ═════════════ Cerrar sesión desde Ajustes ═════════════ */
test('B12 · «Cerrar sesión» de Ajustes pide confirmación (igual que el del sidebar) y solo con «Cerrar sesión» sale', async ({ page }) => {
  await abrirAjustes(page);
  await page.locator('#btnAjustesLogout').click(CLIC);
  await expect(DIALOGO(page)).toBeVisible();
  await DIALOGO(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(DIALOGO(page)).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeTruthy();
  await page.locator('#btnAjustesLogout').click(CLIC);
  await DIALOGO(page).getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.waitForURL('**/index.html');
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
});
