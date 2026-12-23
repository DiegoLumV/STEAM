// Constructor de paredes: cualquier cantidad de puertas y ventanas, antepecho ajustable y medidas libres.
import { test, expect } from '@playwright/test';
import { abrirSimulador, resumen, instantanea, contarPorTipo } from './helpers.js';

const abrir = (page, opciones = {}) => abrirSimulador(page, { libre: null, ...opciones });
const preparar = (page, { modo, ancho, alto }) => page.evaluate(o => {
  openWallBuilder(); wbSelectMode(o.modo);
  document.getElementById('wb-width').value = o.ancho;
  document.getElementById('wb-height').value = o.alto;
  wbUpdate();
}, { modo, ancho, alto });
const huecosVisibles = page => page.evaluate(() => window.__steamTest.snapshot().estado.objetos.filter(o => o.type === 'wall_block').map(o => ({ vanos: o.vanos, w: o.w, d: o.d })));

test('V1 20 columnas con 6 puertas y 9 ventanas: se construye, se cuenta y se recupera igual', async ({ page }) => {
  const reg = await abrir(page);
  await preparar(page, { modo: 'puerta', ancho: 20, alto: 5 });
  await page.locator('#wb-n-puertas').fill('6');
  await page.locator('#wb-n-ventanas').fill('9');
  await expect(page.locator('#wb-total')).toHaveText('58 piezas'); // 100 − 6×4 − 9×2
  await page.locator('#wb-build-btn').click();
  const c = contarPorTipo((await resumen(page)).objetos);
  expect([c.wall_block, c.puerta, c.ventana]).toEqual([1, 6, 9]);
  await expect(page.locator('#obj-items')).toContainText('+ 6 Puertas + 9 Ventana(s)');
  const antes = await huecosVisibles(page);
  const snap = await instantanea(page);
  const otra = await page.context().newPage();
  await abrir(otra, { estado: snap.estado, progreso: snap.progreso });
  await expect.poll(async () => contarPorTipo((await resumen(otra)).objetos).ventana).toBe(9);
  expect(await huecosVisibles(otra)).toEqual(antes);
  await expect(otra.locator('#obj-items')).toContainText('+ 6 Puertas + 9 Ventana(s)');
  expect(reg.errores).toEqual([]);
});

test('V2 avisa cuando la ventana queda muy alta y deja bajar el antepecho', async ({ page }) => {
  await abrir(page);
  await preparar(page, { modo: 'ventana', ancho: 5, alto: 5 });
  await expect(page.locator('#wb-antepecho-aviso')).toContainText('1.4 m');
  await page.locator('#wb-antepecho').fill('1');
  await expect(page.locator('#wb-antepecho-aviso')).toBeHidden();
  await page.locator('#wb-build-btn').click();
  expect((await huecosVisibles(page))[0].vanos).toEqual({ p: [], v: [2], s: 1 });
});

test('V3 si no caben se explica; una pared de 1 × 1 sí se puede', async ({ page }) => {
  await abrir(page);
  await preparar(page, { modo: 'ventana', ancho: 6, alto: 5 });
  await page.locator('#wb-n-ventanas').fill('8');
  await expect(page.locator('#wb-preview-warn')).toContainText('al menos 10 columnas');
  await expect(page.locator('#wb-build-btn')).toBeDisabled();
  await preparar(page, { modo: 'simple', ancho: 1, alto: 1 });
  await expect(page.locator('#wb-total')).toHaveText('1 piezas');
  await page.locator('#wb-build-btn').click();
  expect((await huecosVisibles(page)).map(x => [x.w, x.d])).toEqual([[1, 1]]);
});

test('V4 una pared de lámina con ventana no se duplica sin su hueco', async ({ page }) => {
  await abrir(page);
  await preparar(page, { modo: 'ventana', ancho: 5, alto: 5 });
  await page.evaluate(() => wbSelectMat(document.querySelector('#wb-mat-options .wb-opt[data-mat="lamina"]')));
  await page.locator('#wb-build-btn').click();
  const id = await page.evaluate(() => window.__steamTest.snapshot().estado.objetos.find(o => o.type === 'wall_lamina').id);
  await page.evaluate(i => cloneObj(i), id);
  expect(contarPorTipo((await resumen(page)).objetos).wall_lamina).toBe(1);
});
