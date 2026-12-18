// Tamaño de puertas y ventanas (18 dic): el panel «Tamaño» del popup de color cambia ancho y alto de las piezas sueltas.
// La API se simula (tests/helpers.js). El tamaño se guarda como escala X/Y del nodo (campo «s» ya existente del guardado).
// En un equipo sin GPU el simulador corre a ~1,5 FPS: las esperas son por condición.
import { test, expect } from '@playwright/test';
import { abrirSimulador, instantanea, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const PUERTA = 1, VENTANA = 2;
function casaConVanos() {
  const base = leerCasa('vacia');
  return {
    progreso: base.progreso,
    estado: {
      ...base.estado,
      v: 2,
      contador: 10,
      objetos: [
        { id: PUERTA, type: 'puerta', p: [0, 0, 0], r: [0, 0, 0] },
        { id: VENTANA, type: 'ventana', p: [5, 0, 0], r: [0, 0, 0] },
      ],
    },
  };
}
const casaMuros = () => leerCasa('muros_puerta_ventana');

const limites = (page, id) => page.evaluate(i => window.__steamTest.limitesObjeto(i), id);
const medidas = async (page, id) => {
  const b = await limites(page, id);
  return { ancho: b.max.x - b.min.x, alto: b.max.y - b.min.y, fondo: b.max.z - b.min.z, base: b.min.y, x: (b.min.x + b.max.x) / 2 };
};
const elegir = async (page, id) => {
  await page.locator(`#obj-items .obj-item[onclick="selectFromList(${id})"]`).click();
  await expect(page.locator('#color-picker-popup')).toBeVisible();
};
const objeto = async (page, id) => (await instantanea(page)).estado.objetos.find(o => o.id === id);
const escribir = async (page, campo, valor) => {
  const c = page.locator(`#tamano-${campo}`);
  await c.fill(String(valor));
  await c.press('Enter');
};
const cruzan = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('T1 una puerta suelta muestra el panel «Tamaño» con sus medidas de origen (1,00 × 2,50 m)', async ({ page }) => {
  const reg = await abrirSimulador(page, casaConVanos());
  await elegir(page, PUERTA);
  await expect(page.locator('#tamano-vano')).toBeVisible();
  await expect(page.locator('#tamano-ancho')).toHaveValue('1.00');
  await expect(page.locator('#tamano-alto')).toHaveValue('2.50');
  await expect(page.locator('#tamano-reset')).toBeDisabled();
  expect(reg.errores).toEqual([]);
});

test('T2 una ventana suelta muestra 1,20 × 1,40 m y el panel se oculta al elegir una pieza que no es puerta ni ventana', async ({ page }) => {
  const base = casaConVanos();
  base.estado.objetos.push({ id: 3, type: 'block', p: [-5, 0, 0], r: [0, 0, 0] });
  await abrirSimulador(page, base);
  await elegir(page, VENTANA);
  await expect(page.locator('#tamano-ancho')).toHaveValue('1.20');
  await expect(page.locator('#tamano-alto')).toHaveValue('1.40');
  await elegir(page, 3);
  await expect(page.locator('#tamano-vano')).toBeHidden();
  await expect(page.locator('#color-picker-input')).toBeVisible(); // el selector de color sigue igual
});

test('T3 cambiar el ancho de la puerta la ensancha sin cambiar su alto, su grosor ni su base', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  const antes = await medidas(page, PUERTA);
  await elegir(page, PUERTA);
  await escribir(page, 'ancho', 1.4);
  const despues = await medidas(page, PUERTA);
  expect(despues.ancho / antes.ancho).toBeCloseTo(1.4, 2);
  expect(despues.alto).toBeCloseTo(antes.alto, 3);
  expect(despues.fondo).toBeCloseTo(antes.fondo, 3);
  expect(despues.base).toBeCloseTo(antes.base, 3);
  expect(despues.x).toBeCloseTo(antes.x, 3);
  await expect(page.locator('#tamano-reset')).toBeEnabled();
});

test('T4 cambiar el alto con el deslizador sube la puerta desde su base', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  const antes = await medidas(page, PUERTA);
  await elegir(page, PUERTA);
  await page.locator('#tamano-alto-rng').evaluate(el => { el.value = '2.9'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const despues = await medidas(page, PUERTA);
  expect(despues.alto / antes.alto).toBeCloseTo(2.9 / 2.5, 2);
  expect(despues.base).toBeCloseTo(antes.base, 3);
  await expect(page.locator('#tamano-alto')).toHaveValue('2.90');
});

test('T5 los límites se respetan: una ventana no pasa de 2,40 × 2,00 ni baja de 0,60 × 0,60', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  await elegir(page, VENTANA);
  await escribir(page, 'ancho', 9);
  await escribir(page, 'alto', 9);
  await expect(page.locator('#tamano-ancho')).toHaveValue('2.40');
  await expect(page.locator('#tamano-alto')).toHaveValue('2.00');
  await escribir(page, 'ancho', 0.1);
  await escribir(page, 'alto', -3);
  await expect(page.locator('#tamano-ancho')).toHaveValue('0.60');
  await expect(page.locator('#tamano-alto')).toHaveValue('0.60');
  const m = await medidas(page, VENTANA);
  expect(m.alto).toBeLessThan(0.7);
});

test('T6 «Tamaño original» devuelve la pieza a 1×1 y lo guardado ya no lleva escala', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  const antes = await medidas(page, PUERTA);
  await elegir(page, PUERTA);
  await escribir(page, 'ancho', 1.5);
  await escribir(page, 'alto', 2.0);
  expect((await objeto(page, PUERTA)).s).toBeTruthy();
  await page.click('#tamano-reset');
  const despues = await medidas(page, PUERTA);
  expect(despues.ancho).toBeCloseTo(antes.ancho, 3);
  expect(despues.alto).toBeCloseTo(antes.alto, 3);
  expect((await objeto(page, PUERTA)).s).toBeUndefined();
  await expect(page.locator('#tamano-ancho')).toHaveValue('1.00');
});

test('T7 el tamaño se guarda (campo «s») y se recupera al volver a abrir la casa', async ({ page, browser }) => {
  await abrirSimulador(page, casaConVanos());
  await elegir(page, VENTANA);
  await escribir(page, 'ancho', 1.8);
  await escribir(page, 'alto', 1.0);
  const guardado = await instantanea(page);
  const o = guardado.estado.objetos.find(x => x.id === VENTANA);
  expect(o.s[0]).toBeCloseTo(1.8 / 1.2, 2);
  expect(o.s[1]).toBeCloseTo(1.0 / 1.4, 2);
  expect(o.s[2]).toBe(1);
  const m1 = await medidas(page, VENTANA);

  const otra = await (await browser.newContext()).newPage();
  await abrirSimulador(otra, { estado: guardado.estado, progreso: guardado.progreso });
  const m2 = await medidas(otra, VENTANA);
  expect(m2.ancho).toBeCloseTo(m1.ancho, 3);
  expect(m2.alto).toBeCloseTo(m1.alto, 3);
  await elegir(otra, VENTANA);
  await expect(otra.locator('#tamano-ancho')).toHaveValue('1.80');
  await expect(otra.locator('#tamano-alto')).toHaveValue('1.00');
  await otra.context().close();
});

test('T8 duplicar una puerta redimensionada conserva su tamaño', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  await elegir(page, PUERTA);
  await escribir(page, 'ancho', 1.3);
  await escribir(page, 'alto', 2.2);
  await page.evaluate(() => window.cloneObj(1));
  await expect.poll(async () => (await instantanea(page)).estado.objetos.filter(o => o.type === 'puerta').length, { timeout: 60_000 }).toBe(2);
  const objs = (await instantanea(page)).estado.objetos.filter(o => o.type === 'puerta');
  expect(objs).toHaveLength(2);
  for (const o of objs) {
    expect(o.s[0]).toBeCloseTo(1.3, 2);
    expect(o.s[1]).toBeCloseTo(2.2 / 2.5, 2);
  }
  await expect(page.locator('#tamano-ancho')).toHaveValue('1.30'); // el panel muestra la copia, que ahora es la seleccionada
});

test('T9 una puerta o ventana de una pared hecha con «Construir» no se redimensiona (sigue atada a su hueco)', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await elegir(page, 2); // puerta incrustada en la pared 1
  await expect(page.locator('#tamano-vano')).toBeHidden();
  await elegir(page, 4); // ventana incrustada
  await expect(page.locator('#tamano-vano')).toBeHidden();
});

test('T10 escribir en los campos de medida no dispara atajos de cámara ni gira la pieza', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  await elegir(page, PUERTA);
  const cam0 = await page.evaluate(() => window.__steamTest.camara());
  const rot0 = (await objeto(page, PUERTA)).r;
  await page.locator('#tamano-ancho').click();
  await page.keyboard.press('Digit2');   // vista «Frente» si no se ignorara
  await page.keyboard.press('KeyQ');     // gira la pieza si no se ignorara
  await page.keyboard.press('KeyC');     // enfoca si no se ignorara
  await page.waitForTimeout(600);
  const cam1 = await page.evaluate(() => window.__steamTest.camara());
  expect(cam1.alpha).toBeCloseTo(cam0.alpha, 3);
  expect(cam1.beta).toBeCloseTo(cam0.beta, 3);
  expect(cam1.radio ?? cam1.radius).toBeCloseTo(cam0.radio ?? cam0.radius, 3);
  expect((await objeto(page, PUERTA)).r).toEqual(rot0);
});

test('T11 el panel de tamaño no se sale de la pantalla ni tapa la barra de cámaras, el catálogo ni la lista de piezas', async ({ page }) => {
  await abrirSimulador(page, casaConVanos());
  await elegir(page, PUERTA);
  const vp = page.viewportSize();
  const popup = await page.locator('#color-picker-popup').boundingBox();
  expect(popup.x).toBeGreaterThanOrEqual(0);
  expect(popup.y).toBeGreaterThanOrEqual(0);
  expect(popup.x + popup.width).toBeLessThanOrEqual(vp.width);
  expect(popup.y + popup.height).toBeLessThanOrEqual(vp.height);
  const cuerpo = await page.locator('#tamano-vano').boundingBox();
  expect(cuerpo.y).toBeGreaterThanOrEqual(popup.y);
  expect(cuerpo.y + cuerpo.height).toBeLessThanOrEqual(popup.y + popup.height + 1);
  await expect(page.locator('#aviso-panel')).toBeVisible({ timeout: 60_000 }); // el aviso de colocación de la puerta (abajo a la derecha)
  for (const sel of ['#cam-dock', '#catalog', '#objlist', '#xinfo', '#topbar', '#objetivo-badge', '#reset-fab-group', '#tip', '#aviso-panel']) {
    const caja = await page.locator(sel).first().boundingBox();
    if (caja) expect(cruzan(popup, caja), `el popup se cruza con ${sel}`).toBe(false);
  }
  // la barra de cámaras tampoco tapa el aviso de colocación ni el catálogo
  const dock = await page.locator('#cam-dock').boundingBox();
  for (const sel of ['#aviso-panel', '#catalog', '#objlist', '#reset-fab-group']) {
    const caja = await page.locator(sel).first().boundingBox();
    if (caja) expect(cruzan(dock, caja), `la barra de cámaras se cruza con ${sel}`).toBe(false);
  }
});

test('T12 redimensionar no cambia el número de piezas ni genera errores en consola', async ({ page }) => {
  const reg = await abrirSimulador(page, casaConVanos());
  const n0 = (await instantanea(page)).estado.objetos.length;
  await elegir(page, PUERTA);
  await escribir(page, 'ancho', 1.2);
  await escribir(page, 'alto', 2.7);
  await elegir(page, VENTANA);
  await escribir(page, 'ancho', 2.0);
  expect((await instantanea(page)).estado.objetos).toHaveLength(n0);
  expect(reg.errores).toEqual([]);
});
