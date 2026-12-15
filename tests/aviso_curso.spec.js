// Actividad 10 (14 dic 2026), lado navegador: la campana del alumno avisa «Tu maestro te agregó al proyecto …» y da acceso para entrar.
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });

const DASH = (actividad) => ({
  alumno: { nombre: 'Ana Prueba', email: 'e@x.test' },
  proyectos: [{ id: 1, nombre: 'Constructor de Casa', descripcion: '', inscrito: true, examen: 'no_iniciado', ultimo_guardado: null, entregado_en: null, objetivos_completos: 0, objetivos_total: 3 }],
  resumen: { total: 1, completados: 0, pendientes: 1, promedio_global: 0 },
  actividad,
});

async function abrirAlumno(page, actividad) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const token = `x.${b64({ id: 7, nombre_completo: 'Ana Prueba', rol_nombre: 'alumno', email: 'e@x.test' })}.y`;
  await page.addInitScript(t => {
    if (sessionStorage.getItem('__sembrado')) return;
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
  }, token);
  await page.route('**/api/**', async route => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/auth/me') return json(route, { user: { id: 7, nombre_completo: 'Ana Prueba', email: 'e@x.test', rol_nombre: 'alumno', creado_en: '2026-01-01T00:00:00Z' } });
    if (p === '/api/alumno/dashboard') return json(route, DASH(actividad));
    if (p === '/api/alumno/calificaciones') return json(route, { calificaciones: [] });
    return json(route, {});
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/alumno.html');
  await expect(page.locator('#notifList[data-listo="1"]')).toBeAttached({ timeout: 15000 });   // ya llegó la actividad
  await page.locator('#btnNotifications').click({ force: true });                              // abre el popover de la campana
  await expect(page.locator('#notifList .notification-item').first()).toBeVisible({ timeout: 15000 });
  return errores;
}
const AVISO = (extra = {}) => ({ tipo_accion: 'agregado_a_curso', creado_en: '2026-12-14T10:00:00Z', detalle: { curso: 'Constructor de Casa', proyecto_id: 1, ruta_id: 90, ...extra } });

test('V1 · la campana dice a qué proyecto te agregó el maestro y ofrece «Entrar al proyecto» hacia ese proyecto', async ({ page }) => {
  const errores = await abrirAlumno(page, [AVISO(), { tipo_accion: 'login', creado_en: '2026-12-14T09:00:00Z' }]);
  const item = page.locator('#notifList .notification-item').first();
  await expect(item).toContainText('Tu maestro te agregó al proyecto «Constructor de Casa»');
  const enlace = item.locator('a');
  await expect(enlace).toHaveText(/Entrar al proyecto/);
  await expect(enlace).toHaveAttribute('href', 'learn.html?proyecto=1');
  await expect(page.locator('#notifList .notification-item').nth(1)).toContainText('Inicio de sesión');   // lo demás sigue igual
  await expect(page.locator('#notifList .notification-item').nth(1).locator('a')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('V2 · si el curso no tiene proyecto, el aviso nombra el curso y no ofrece un enlace roto', async ({ page }) => {
  await abrirAlumno(page, [AVISO({ curso: 'Taller de dibujo', proyecto_id: null })]);
  const item = page.locator('#notifList .notification-item').first();
  await expect(item).toContainText('Tu maestro te agregó al curso «Taller de dibujo»');
  await expect(item.locator('a')).toHaveCount(0);
});

test('V3 · un nombre de curso con HTML y un proyecto_id raro salen como texto: no se inyecta nada ni se arma un enlace peligroso', async ({ page }) => {
  const errores = await abrirAlumno(page, [AVISO({ curso: '<img src=x onerror=window.__xss=1>', proyecto_id: '1" onmouseover="window.__xss=2' })]);
  const item = page.locator('#notifList .notification-item').first();
  await expect(item).toContainText('<img src=x onerror=window.__xss=1>');
  await expect(item.locator('img')).toHaveCount(0);
  await expect(item.locator('a')).toHaveCount(0);        // un proyecto_id que no es un entero positivo no genera enlace
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(errores).toEqual([]);
});

test('V4 · el enlace «Entrar al proyecto» lleva realmente a learn.html del proyecto', async ({ page }) => {
  await abrirAlumno(page, [AVISO()]);
  await Promise.all([
    page.waitForURL(/learn\.html\?proyecto=1/, { timeout: 15000 }),
    page.locator('#notifList .notification-item a').first().click({ force: true }),
  ]);
});
