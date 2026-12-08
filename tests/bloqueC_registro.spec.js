// Bloque C · Bug 7 (7 dic 2026): el formulario de registro NORMAL (no el de Google) pide edad, género y carrera, los tres OPCIONALES.
// Antes solo mandaba nombre, correo, contraseña y rol, y esos datos quedaban vacíos en la base para quien no entraba con Google.
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const CLIC = { force: true };           // los elementos con animación de entrada no se consideran «estables» para Playwright

async function abrirRegistro(page, { respuesta = { __status: 201, token: 'x.' + b64({ id: 9 }) + '.y', user: { rol_nombre: 'alumno' } } } = {}) {
  const peticiones = [];
  page.on('dialog', d => d.dismiss());
  await page.route('**/api/**', async route => {
    const p = new URL(route.request().url()).pathname;
    peticiones.push({ ruta: p, cuerpo: route.request().postData() });
    if (p === '/api/auth/register') { const { __status, ...cuerpo } = respuesta; return json(route, cuerpo, __status); }
    if (p === '/api/auth/me') return json(route, { error: 'No autenticado' }, 401);
    return json(route, {});
  });
  await page.route('**/alumno.html', r => r.fulfill({ contentType: 'text/html', body: '<title>alumno</title>' }));
  await page.goto('/index.html');
  await page.locator('#btnOpenLogin').click(CLIC);
  await page.locator('#btnSwitchToRegister').click(CLIC);
  await expect(page.locator('#modalRegister')).toHaveClass(/visible/);
  return peticiones;
}
const registro = peticiones => peticiones.find(p => p.ruta === '/api/auth/register');
async function llenarBasico(page) {
  await page.locator('#regName').fill('Ana Prueba');
  await page.locator('#regEmail').fill('ana@example.test');
  await page.locator('#regPassword').fill('Clave-segura-1');
}

test('B7 · el formulario de registro tiene edad, género y carrera, los tres marcados como opcionales', async ({ page }) => {
  await abrirRegistro(page);
  const edad = page.locator('#regEdad'), genero = page.locator('#regGenero'), carrera = page.locator('#regCarrera');
  await expect(edad).toBeVisible();
  await expect(genero).toBeVisible();
  await expect(carrera).toBeVisible();
  for (const c of [edad, genero, carrera]) expect(await c.evaluate(e => e.required), 'no son obligatorios').toBe(false);
  for (const id of ['regEdad', 'regGenero', 'regCarrera']) {
    await expect(page.locator(`label[for="${id}"]`)).toContainText(/opcional/i);
  }
  expect(await edad.getAttribute('type')).toBe('number');
  expect(await genero.getAttribute('maxlength')).toBe('50');
  expect(await page.locator('#regCarreraOtra').getAttribute('maxlength')).toBe('150');
});

test('B7 · lo que se escribe viaja en el POST /api/auth/register (edad como número)', async ({ page }) => {
  const peticiones = await abrirRegistro(page);
  await llenarBasico(page);
  await page.locator('#regEdad').fill('21');
  await page.locator('#regGenero').fill('Femenino');
  await page.locator('#regCarrera').selectOption('Ingeniería Mecatrónica');
  if (CAPTURAS) { fs.mkdirSync(CAPTURAS, { recursive: true }); await page.setViewportSize({ width: 1280, height: 1150 }); await page.waitForTimeout(900); await page.locator('#modalRegister .auth-modal').screenshot({ path: path.join(CAPTURAS, 'bug7_registro.png') }); }
  await page.locator('#btnRegister').click(CLIC);
  await expect.poll(() => !!registro(peticiones)).toBe(true);
  const cuerpo = JSON.parse(registro(peticiones).cuerpo);
  expect(cuerpo.edad).toBe(21);
  expect(cuerpo.genero).toBe('Femenino');
  expect(cuerpo.carrera).toBe('Ingeniería Mecatrónica');
  expect(cuerpo.rol).toBe('alumno');
});

test('B7 · «Otra carrera» muestra un campo de texto y se envía lo que escribió', async ({ page }) => {
  const peticiones = await abrirRegistro(page);
  await llenarBasico(page);
  await expect(page.locator('#regCarreraOtra')).toBeHidden();
  await page.locator('#regCarrera').selectOption('otra');
  await expect(page.locator('#regCarreraOtra')).toBeVisible();
  await page.locator('#regCarreraOtra').fill('Arquitectura');
  await page.locator('#btnRegister').click(CLIC);
  await expect.poll(() => !!registro(peticiones)).toBe(true);
  expect(JSON.parse(registro(peticiones).cuerpo).carrera).toBe('Arquitectura');
});

test('B7 · sin llenar los opcionales el registro sigue funcionando y no manda datos vacíos', async ({ page }) => {
  const peticiones = await abrirRegistro(page);
  await llenarBasico(page);
  await page.locator('#btnRegister').click(CLIC);
  await expect.poll(() => !!registro(peticiones)).toBe(true);
  const cuerpo = JSON.parse(registro(peticiones).cuerpo);
  expect(cuerpo.edad ?? null).toBeNull();
  expect(cuerpo.genero ?? null).toBeNull();
  expect(cuerpo.carrera ?? null).toBeNull();
  await expect(page.locator('#regError')).toBeHidden();
});

test('B7 · una edad imposible se rechaza en el formulario con un mensaje claro y no se envía nada', async ({ page }) => {
  const peticiones = await abrirRegistro(page);
  await llenarBasico(page);
  await page.locator('#regEdad').fill('250');
  await page.locator('#btnRegister').click(CLIC);
  await expect(page.locator('#regError')).toBeVisible();
  await expect(page.locator('#regError')).toContainText('edad');
  expect(registro(peticiones)).toBeUndefined();
});
