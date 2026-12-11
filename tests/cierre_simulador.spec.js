// Decisión A (9 dic) · D1 conectado al navegador: src/scripts/cierre_simulador.js
//   Al salir de sandbox.html (pagehide) manda POST /api/sesion/cierre con el token en el cuerpo (navigator.sendBeacon no manda cabeceras).
//   El servidor real se prueba en cierre_sesion.test.js y, de punta a punta con la base temporal, en cierre_simulador_e2e.spec.js.
//   Aquí la API se simula: se comprueba QUÉ manda el navegador y CUÁNDO.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirSimulador } from './helpers.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SANDBOX = fs.readFileSync(path.join(RAIZ, 'src', 'sandbox.html'), 'utf8');

/** Anota lo que el navegador manda a /api/sesion/cierre. Solo escucha (page.on): no intercepta ni retiene la petición, que es lo que pasa al cerrar una pestaña de verdad. */
function vigilarCierre(page) {
  const llegadas = [];
  page.on('request', r => {
    if (!r.url().endsWith('/api/sesion/cierre')) return;
    llegadas.push({ metodo: r.method(), tipo: r.headers()['content-type'] || '', cuerpo: r.postData() || '', auth: r.headers()['authorization'] || null });
  });
  return llegadas;
}

test('A1 · sandbox.html carga cierre_simulador.js como módulo, al final, junto a los otros scripts (así Vite lo incluye en el build)', async () => {
  const etiquetas = [...SANDBOX.matchAll(/<script\b[^>]*\bsrc="[^"]*cierre_simulador\.js"[^>]*>\s*<\/script>/g)];
  expect(etiquetas).toHaveLength(1);
  expect(etiquetas[0][0]).toMatch(/type="module"/);
  expect(etiquetas[0][0]).toMatch(/src="\.\/scripts\/cierre_simulador\.js"/);
  expect(SANDBOX.indexOf(etiquetas[0][0])).toBeGreaterThan(SANDBOX.indexOf('./scripts/casa.js'));
  expect(SANDBOX.indexOf(etiquetas[0][0])).toBeLessThan(SANDBOX.indexOf('</body>'));
  expect(fs.existsSync(path.join(RAIZ, 'src', 'scripts', 'cierre_simulador.js'))).toBe(true);
});

test('A2 · el navegador pide el script del cierre al abrir el simulador y no manda nada todavía', async ({ page }) => {
  const pedidos = [];
  page.on('request', r => { if (/cierre_simulador/.test(r.url())) pedidos.push(r.url()); });
  await abrirSimulador(page);
  const llegadas = vigilarCierre(page);
  await page.waitForTimeout(700);
  expect(pedidos.length).toBeGreaterThan(0);
  expect(llegadas).toEqual([]);                      // abrir la página no cierra nada
});

test('A3 · al salir de la página (pagehide) manda UN POST /api/sesion/cierre en JSON con el token en el cuerpo', async ({ page }) => {
  await abrirSimulador(page);
  const llegadas = vigilarCierre(page);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
  await expect.poll(() => llegadas.length).toBe(1);
  expect(llegadas[0].metodo).toBe('POST');
  expect(llegadas[0].tipo).toMatch(/^application\/json/);            // con text/plain el servidor no lee el cuerpo y contesta 401
  expect(JSON.parse(llegadas[0].cuerpo)).toEqual({ token: 'token-de-prueba' });
  expect(llegadas[0].auth).toBeNull();                               // sendBeacon no puede mandar cabeceras
});

test('A4 · «beforeunload» solo (el usuario aún puede quedarse en la página) NO cierra la sesión', async ({ page }) => {
  await abrirSimulador(page);
  const llegadas = vigilarCierre(page);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  await page.waitForTimeout(800);
  expect(llegadas).toEqual([]);
});

test('A5 · al irse de verdad de la página (navegar a otra) llega el cierre', async ({ page }) => {
  await abrirSimulador(page);
  const llegadas = vigilarCierre(page);
  await page.goto('/index.html');
  await expect.poll(() => llegadas.length, { timeout: 8000 }).toBeGreaterThanOrEqual(1);
  expect(llegadas[0].metodo).toBe('POST');
  expect(llegadas[0].tipo).toMatch(/^application\/json/);
  // El cuerpo ya no se puede leer desde Playwright una vez que la página se fue (postData() sale vacío); su contenido se comprueba en A3 y, con el servidor real, en cierre_simulador_e2e.spec.js.
});

test('A6 · sin token guardado no manda nada (no hay a quién cerrarle la sesión)', async ({ page }) => {
  await abrirSimulador(page);
  const llegadas = vigilarCierre(page);
  await page.evaluate(() => { localStorage.removeItem('token'); window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); });
  await page.waitForTimeout(800);
  expect(llegadas).toEqual([]);
});
