// Bloque C · Bug 31, prueba de humo del build MINIFICADO: se hace un build real en una carpeta temporal, se sirve con un servidor
// estático mínimo (no es Vite) y se comprueba en el navegador que las páginas con JavaScript en línea siguen funcionando.
// Complementa tests/bloqueC_build.test.js (que mide tamaños y nombres). La API se simula; nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });

let carpeta, servidor, BASE;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  test.setTimeout(240000);
  carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'steam_build_humo_'));
  const vite = path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js');
  const r = spawnSync(process.execPath, [vite, 'build', '--outDir', carpeta, '--emptyOutDir', '--logLevel', 'warn'], { cwd: RAIZ, encoding: 'utf8', timeout: 220000 });
  if (r.status !== 0) throw new Error('El build falló: ' + ((r.stdout || '') + (r.stderr || '')).slice(-600));
  servidor = http.createServer((req, res) => {
    let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (ruta === '/') ruta = '/index.html';
    const f = path.join(carpeta, path.normalize(ruta).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(carpeta) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('no encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  BASE = `http://127.0.0.1:${servidor.address().port}`;
});

test.afterAll(async () => {
  if (servidor) await new Promise(ok => { servidor.closeAllConnections?.(); servidor.close(ok); });
  if (carpeta) fs.rmSync(carpeta, { recursive: true, force: true });
});

async function sembrar(page, rutas = {}) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const token = `x.${b64({ id: 7, nombre_completo: 'Ana Prueba', rol_nombre: 'alumno', email: 'e@x.test' })}.y`;
  await page.addInitScript(t => { if (!sessionStorage.getItem('__s')) { sessionStorage.setItem('__s', '1'); localStorage.setItem('token', t); } }, token);
  await page.route('**/api/**', async route => {
    const p = new URL(route.request().url()).pathname;
    if (p in rutas) return json(route, rutas[p]);
    if (p === '/api/progreso-modulos') return json(route, route.request().method() === 'PUT' ? { message: 'ok' } : { completed: { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] } });
    if (p === '/api/entrega') return json(route, { entregado: false });
    if (p === '/api/auth/me') return json(route, { user: { id: 7, nombre_completo: 'Ana Prueba', email: 'e@x.test', rol_nombre: 'alumno' } });
    return json(route, {});
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  return errores;
}

test('B31 · build minificado: learn.html carga, abre una lección con un clic y muestra sus referencias, sin errores de JavaScript', async ({ page }) => {
  const errores = await sembrar(page);
  await page.goto(`${BASE}/learn.html`);
  await page.waitForFunction(() => typeof progresoListo === 'undefined' || progresoListo === true, null, { timeout: 15000 });
  const cubo = page.locator('.lesson-cube[data-module="intro"][data-lesson="1"]');
  await expect(cubo).toBeVisible();
  await cubo.click({ force: true });
  await expect(page.locator('#modalBody h1')).toContainText('Definición de Necesidades');
  await expect(page.locator('#modalBody section.lesson-referencias li').first()).toBeAttached();
  // los botones con onclick="…" siguen llamando a funciones globales con el mismo nombre
  await page.locator('#modalBody .btn-secondary').first().click({ force: true });
  await expect(page.locator('#lessonModal')).toBeHidden();
  expect(errores).toEqual([]);
});

test('B31 · build minificado: el modal de registro de index.html se abre y envía el formulario', async ({ page }) => {
  const errores = await sembrar(page);
  let cuerpo = null;
  await page.route('**/api/auth/register', async route => { cuerpo = route.request().postData(); return json(route, { error: 'prueba: no se crea nada' }, 400); });
  await page.route('**/api/auth/me', route => json(route, { error: 'No autenticado' }, 401));
  await page.goto(`${BASE}/index.html`);
  await page.locator('#btnOpenLogin').click({ force: true });
  await page.locator('#btnSwitchToRegister').click({ force: true });
  await expect(page.locator('#modalRegister')).toHaveClass(/visible/);
  await page.locator('#regName').fill('Ana Prueba');
  await page.locator('#regEmail').fill('ana@example.test');
  await page.locator('#regPassword').fill('Clave-segura-1');
  await page.locator('#regEdad').fill('21');
  await page.locator('#btnRegister').click({ force: true });
  await expect.poll(() => cuerpo).not.toBeNull();
  expect(JSON.parse(cuerpo).edad).toBe(21);
  await expect(page.locator('#regError')).toContainText('prueba: no se crea nada');
  expect(errores).toEqual([]);
});

test('B31 · build minificado: cuestionario.html (con JavaScript y CSS en línea) carga sin errores', async ({ page }) => {
  const errores = await sembrar(page, { '/api/preguntas': { preguntas: [] }, '/api/entrega': { entregado: true } });
  await page.goto(`${BASE}/cuestionario.html?proyecto=1`);
  await expect(page.locator('#listaPreguntas')).toContainText('Nadie ha publicado preguntas todavía');
  expect(errores).toEqual([]);
});
