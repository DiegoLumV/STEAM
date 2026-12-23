// Cantidades libres: desde que abre no hay cifra obligatoria de material ni topes de puertas, ventanas o lámparas.
// El modo guiado (compuertas y mezcla 1:2:3 fija) sigue existiendo con ?libre=0 o apagando el interruptor.
import { test, expect } from '@playwright/test';
import { abrirSimulador, resumen, instantanea, contarPorTipo } from './helpers.js';

const abrir = (page, opciones = {}) => abrirSimulador(page, { libre: null, ...opciones });
const tipos = async page => contarPorTipo((await resumen(page)).objetos);

async function pared(page, { modo = 'simple', ancho = 5, alto = 5, ventanas = 1 } = {}) {
  await page.evaluate(o => {
    openWallBuilder();
    document.getElementById('wb-width').value = o.ancho;
    document.getElementById('wb-height').value = o.alto;
    wbSelectMode(o.modo);
    if (o.modo === 'ventana') wbSetVentCount(o.ventanas);
    wbUpdate();
    buildWall();
  }, { modo, ancho, alto, ventanas });
}

test('E1 al abrir sin parámetros el modo libre está encendido y cualquier mezcla crea la losa', async ({ page }) => {
  const reg = await abrir(page);
  await expect(page.locator('#btnLibre')).toBeVisible();
  await expect(page.locator('#btnLibre')).toContainText('ON');
  await expect(page.locator('#btnWall')).toBeEnabled();
  await page.evaluate(() => openConcretoModal());
  for (const [k, v] of Object.entries({ cemento: 10, arena: 20, grava: 30, agua: 6 })) await page.locator('#inp-' + k).fill(String(v));
  await page.locator('#btn-mezclar').click();
  expect((await tipos(page)).concreto_slab_20).toBe(1);
  expect(reg.errores).toEqual([]);
});

test('E2 sin topes de puertas ni ventanas; el contador muestra lo que hay en la escena', async ({ page }) => {
  const reg = await abrir(page);
  for (let i = 0; i < 3; i++) await pared(page, { modo: 'puerta' });
  for (let i = 0; i < 2; i++) await pared(page, { modo: 'ventana', ventanas: 2 });
  const t = await tipos(page);
  expect([t.puerta, t.ventana]).toEqual([3, 4]);
  await expect(page.locator('#opening-counters span').nth(0)).toHaveText(/^\s*3\s*$/);
  await expect(page.locator('#opening-counters span').nth(1)).toHaveText(/^\s*4\s*$/);
  await expect(page.locator('#wb-mode-puerta')).not.toHaveClass(/disabled/);
  await expect(page.locator('#wb-mode-ventana')).not.toHaveClass(/disabled/);
  expect(reg.errores).toEqual([]);
});

test('E3 las puertas y ventanas del catálogo cuentan al instante, al borrar y al recargar', async ({ page }) => {
  await abrir(page);
  for (const t of ['puerta', 'puerta', 'puerta', 'ventana']) await page.evaluate(x => addObjIfAllowed(x), t);
  const contador = p => p.locator('#opening-counters').innerText().then(s => s.replace(/\s+/g, ' ').trim());
  expect(await contador(page)).toBe('3 1');
  const snap = await instantanea(page);
  const otra = await page.context().newPage();
  await abrir(otra, { estado: snap.estado, progreso: snap.progreso });
  await expect.poll(() => contador(otra)).toBe('3 1');
});

test('E4 Programar se habilita con una sola pared de lámina, sin exigir losa ni color', async ({ page }) => {
  const reg = await abrir(page);
  await expect(page.locator('#btnProgramar')).toBeDisabled();
  await page.evaluate(() => { openWallBuilder(); wbSelectMat(document.querySelector('#wb-mat-options [data-mat="lamina"]')); buildWall(); });
  await expect(page.locator('#btnProgramar')).toBeEnabled();
  expect(reg.errores).toEqual([]);
});

test('E5 se pueden poner y duplicar varias lámparas', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => { addObjIfAllowed('lampara'); addObjIfAllowed('lampara'); });
  expect((await tipos(page)).lampara).toBe(2);
  const id = (await resumen(page)).objetos.find(o => o.type === 'lampara').id;
  await page.evaluate(i => cloneObj(i), id);
  expect((await tipos(page)).lampara).toBe(3);
});

test('E6 con ?libre=0 el modo guiado sigue como antes: Construir espera la losa', async ({ page }) => {
  await abrirSimulador(page, { libre: '0' });
  await expect(page.locator('#btnLibre')).toContainText('OFF');
  await expect(page.locator('#btnWall')).toBeDisabled();
});
