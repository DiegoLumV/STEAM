// Tutorial del simulador: la flecha amarilla que señala lo que se explica era muy pequeña y se pasaba por alto.
// Se comprueba, en cada paso que tiene un elemento señalado, que la flecha es grande, está dentro de la pantalla,
// centrada sobre el elemento, pegada a él y sin taparse con el cuadro de texto. La API se simula (tests/helpers.js).
import { test, expect } from '@playwright/test';
import { abrirSimulador } from './helpers.js';

test.describe.configure({ timeout: 120_000 });

// Mismos elementos señalados que steps[] de src/scripts/tutorial.js (el paso 2 señala todo el lienzo: no lleva flecha útil).
const OBJETIVOS = [null, 'c', 'cat-header', 'btnWall', 'cat-puerta', 'tip', 'btnEntregar'];

const medir = (page, idObjetivo) => page.evaluate(id => {
  const r = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const a = document.getElementById('tut-arrow');
  const o = id ? document.getElementById(id) : null;
  return {
    visible: !!a && getComputedStyle(a).display !== 'none',
    flecha: a ? r(a) : null,
    objetivo: o ? r(o) : null,
    caja: r(document.getElementById('tut-box')),
    ventana: { w: innerWidth, h: innerHeight },
  };
}, idObjetivo);

test('T1 · la flecha del tutorial es grande, visible, centrada y pegada al elemento señalado en cada paso', async ({ page }) => {
  const reg = await abrirSimulador(page);
  await page.evaluate(() => window.startTutorial());                 // lo mismo que hace el botón «Ayuda»
  await expect(page.locator('#tut-box')).toBeVisible();
  let conFlecha = 0;
  for (let paso = 0; paso < OBJETIVOS.length; paso++) {
    await expect(page.locator('#tut-box')).toContainText(`Paso ${paso + 1} de ${OBJETIVOS.length}`);
    await page.waitForTimeout(450);                                   // la flecha se anima 0,3 s al cambiar de posición
    const id = OBJETIVOS[paso];
    if (id && id !== 'c') {
      const m = await medir(page, id);
      if (m.objetivo && m.visible) {
        conFlecha++;
        const f = m.flecha, o = m.objetivo, msg = `paso ${paso + 1} (${id})`;
        expect(f.h, msg + ' alto').toBeGreaterThanOrEqual(60);        // antes: glifo de 40 px (~46 px de alto)
        expect(f.w, msg + ' ancho').toBeGreaterThanOrEqual(44);
        expect(f.l, msg + ' dentro').toBeGreaterThanOrEqual(0);
        expect(f.t, msg + ' dentro').toBeGreaterThanOrEqual(0);
        expect(f.r, msg + ' dentro').toBeLessThanOrEqual(m.ventana.w);
        expect(f.b, msg + ' dentro').toBeLessThanOrEqual(m.ventana.h);
        expect(Math.abs((f.l + f.r) / 2 - (o.l + o.r) / 2), msg + ' centrada').toBeLessThanOrEqual(3);
        const hueco = f.t >= o.b ? f.t - o.b : o.t - f.b;             // flecha debajo (⬆) o encima (⬇) del elemento
        expect(hueco, msg + ' pegada').toBeGreaterThanOrEqual(0);
        expect(hueco, msg + ' pegada').toBeLessThanOrEqual(24);
        const c = m.caja, solapa = f.l < c.r && f.r > c.l && f.t < c.b && f.b > c.t;
        expect(solapa, msg + ' no tapa el cuadro de texto').toBe(false);
      }
    }
    if (paso < OBJETIVOS.length - 1) await page.click('#tut-next');
  }
  expect(conFlecha, 'pasos con flecha comprobados').toBeGreaterThanOrEqual(4);
  expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
});

test('T2 · el tutorial sigue funcionando: Anterior/Siguiente/Omitir y se marca como completado', async ({ page }) => {
  const reg = await abrirSimulador(page);
  await page.evaluate(() => window.startTutorial());                 // lo mismo que hace el botón «Ayuda»
  await expect(page.locator('#tut-box')).toContainText('Paso 1 de 7');
  await page.click('#tut-next'); await page.click('#tut-next');
  await expect(page.locator('#tut-box')).toContainText('Paso 3 de 7');
  await page.click('#tut-prev');
  await expect(page.locator('#tut-box')).toContainText('Paso 2 de 7');
  await page.click('#tut-skip');
  await expect(page.locator('#tut-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('tutorial_completado_anon'))).toBe('true');
  expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
});
