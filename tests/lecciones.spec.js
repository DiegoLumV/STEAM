// Módulos teóricos (learn.html): reportes de testers
//  · ortografía: «Yeso y Morter» → «Yeso y Mortero»
//  · etiqueta del encabezado: «Módulo 01 · … · Lección 3» → cifras con el mismo formato («01» y «03»)
//  · scroll: al llegar al final de la lección o con el cursor sobre el fondo, la rueda desplazaba la página de atrás
// La API se simula (la página exige un token en localStorage).
import { test, expect } from '@playwright/test';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const TOKEN = `x.${b64({ nombre_completo: 'Tester', rol_nombre: 'alumno', id: 1 })}.y`;

const abrirLecciones = async page => {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(t => localStorage.setItem('token', t), TOKEN);
  await page.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('/learn.html');
  await expect(page.locator('#lessonModal')).toBeHidden();
  return errores;
};
const abrirLeccion = async (page, modulo, n) => {
  await page.evaluate(([m, l]) => window.openLesson(m, l), [modulo, n]);
  await expect(page.locator('#lessonModal')).toBeVisible();
  await expect(page.locator('#modalBody .hero-badge')).toBeVisible();
  await page.waitForTimeout(500);
};
const estado = page => page.evaluate(() => {
  const mc = document.querySelector('#lessonModal .modal-content');
  return { modal: Math.round(mc.scrollTop), max: mc.scrollHeight - mc.clientHeight, pagina: Math.round(window.scrollY), main: Math.round(document.getElementById('mainScroll').scrollTop) };
});
const rueda = async (page, veces, dy) => { for (let i = 0; i < veces; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(100); } await page.waitForTimeout(500); };

test('L1 · ortografía: la tarjeta dice «Yeso y Mortero» (no «Morter»)', async ({ page }) => {
  const errores = await abrirLecciones(page);
  await abrirLeccion(page, 'intro', 1);
  const etiquetas = await page.locator('#modalBody .concept-card .label').allTextContents();
  expect(etiquetas.map(t => t.trim())).toContain('Yeso y Mortero');
  expect(etiquetas.map(t => t.trim())).not.toContain('Yeso y Morter');
  expect(errores).toEqual([]);
});

test('L2 · etiqueta del encabezado: módulo y lección con el mismo formato («01» y «03»), en todos los módulos', async ({ page }) => {
  const errores = await abrirLecciones(page);
  await abrirLeccion(page, 'intro', 3);
  await expect(page.locator('#modalBody .hero-badge')).toHaveText('Módulo 01 · Fundamentos y Preparación · Lección 03');
  await page.evaluate(() => window.openLesson('intro', 1));
  await expect(page.locator('#modalBody .hero-badge')).toHaveText('Módulo 01 · Fundamentos y Preparación · Lección 01');
  await page.evaluate(() => window.openLesson('intro', 6));
  await expect(page.locator('#modalBody .hero-badge')).toHaveText('Módulo 01 · Fundamentos y Preparación · Lección 06');
  for (const [m, n] of [['math', 2], ['science', 4], ['arts', 5]]) {                                      // otros módulos: mismo formato
    await page.evaluate(([mm, nn]) => window.openLesson(mm, nn), [m, n]);
    await expect(page.locator('#modalBody .hero-badge')).toHaveText(new RegExp(`^Módulo 0[1-6] · .+ · Lección 0${n}$`));
  }
  expect(errores).toEqual([]);
});

test('L3 · scroll: la rueda mueve la lección y no la página de atrás, ni al llegar al final ni sobre el fondo oscuro', async ({ page }) => {
  const errores = await abrirLecciones(page);
  await page.evaluate(() => window.scrollTo(0, 300));                                    // la página de atrás ya estaba desplazada
  await page.waitForTimeout(800);
  const antes = await estado(page);
  await abrirLeccion(page, 'intro', 1);
  const r = await page.evaluate(() => { const b = document.querySelector('#lessonModal .modal-content').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; });
  await page.mouse.move((r[0] + r[2]) / 2, (r[1] + r[3]) / 2);

  await rueda(page, 6, 300);                                                             // baja hasta el final de la lección
  let e = await estado(page);
  expect(e.modal).toBe(e.max);
  expect(e.pagina).toBe(antes.pagina);                                                   // la página de atrás no se movió
  await rueda(page, 10, 400);                                                            // sigue girando la rueda ya en el final
  e = await estado(page);
  expect(e.modal).toBe(e.max);
  expect(e.pagina).toBe(antes.pagina);                                                   // antes: se desplazaba (hasta miles de px)
  expect(e.main).toBe(antes.main);

  await rueda(page, Math.ceil(e.max / 300), -300);                                       // subir responde de inmediato (las vueltas necesarias según lo larga que sea la lección: Bug 3 añadió «Referencias y fuentes»)
  e = await estado(page);
  expect(e.modal).toBe(0);
  expect(e.pagina).toBe(antes.pagina);

  await page.mouse.move(40, 500);                                                        // cursor sobre el fondo oscuro
  await rueda(page, 4, 300);
  e = await estado(page);
  expect(e.pagina).toBe(antes.pagina);                                                   // antes: movía la página de atrás
  expect(e.modal).toBe(0);

  await page.keyboard.press('Escape');                                                   // al cerrar, la página sigue donde estaba
  await expect(page.locator('#lessonModal')).toBeHidden();
  expect((await estado(page)).pagina).toBe(antes.pagina);
  expect(errores).toEqual([]);
});

test('L3b · scroll: aunque el navegador no contenga el desplazamiento del fondo (regla CSS anulada), la rueda sobre el fondo oscuro no mueve la página', async ({ page }) => {
  const errores = await abrirLecciones(page);
  // Algunos Chromium (p. ej. el que trae Playwright en Windows) no contienen con overflow/overscroll-behavior el scroll del fondo del modal.
  await page.addStyleTag({ content: '#lessonModal { overflow: visible !important; overscroll-behavior: auto !important; }' });
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(800);
  const antes = await estado(page);
  await abrirLeccion(page, 'intro', 1);
  expect(await page.evaluate(() => document.elementFromPoint(40, 500)?.id)).toBe('lessonModal');   // el cursor está sobre el fondo oscuro
  await page.mouse.move(40, 500);
  await rueda(page, 4, 300);
  const e = await estado(page);
  expect(e.pagina).toBe(antes.pagina);
  expect(e.main).toBe(antes.main);
  expect(e.modal).toBe(0);
  expect(errores).toEqual([]);
});

test('L4 · tipografía: los títulos de módulo (p. ej. «Fundamentos y Preparación») usan la fuente de lectura, no la extendida', async ({ page }) => {
  const errores = await abrirLecciones(page);
  const t = await page.evaluate(() => [...document.querySelectorAll('.module-title')].map(h => {
    const s = getComputedStyle(h);
    return { texto: h.textContent.trim(), familia: s.fontFamily, peso: s.fontWeight };
  }));
  expect(t.length).toBe(6);
  expect(t[0].texto).toBe('Fundamentos y Preparación.');
  for (const x of t) {
    expect(x.familia, x.texto).not.toMatch(/Syne/i);          // Syne ExtraBold es muy ancha y confunde las letras
    expect(x.familia, x.texto).toMatch(/^"?Inter"?/);         // la misma fuente que el resto del texto de lectura
    expect(Number(x.peso), x.texto).toBeLessThanOrEqual(600); // con peso 800 Inter no tiene cara cargada
  }
  expect(new Set(t.map(x => x.familia + x.peso)).size).toBe(1); // los seis títulos iguales entre sí
  expect(errores).toEqual([]);
});
