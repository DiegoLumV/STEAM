// Vistas de cámara (18 dic): zoom de la rueda hacia el puntero, enfocar una pieza, «Ver todo» y vistas fijas.
// La API se simula (tests/helpers.js). La cámara se lee con window.__steamTest.camara().
// En un equipo sin GPU el simulador corre a ~1,5 FPS: las esperas son por condición y con márgenes amplios.
import { test, expect } from '@playwright/test';
import { abrirSimulador, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const cam = page => page.evaluate(() => window.__steamTest.camara());
const fijar = (page, pose) => page.evaluate(p => window.__steamTest.fijarCamara(p), pose);
const aPantalla = (page, p) => page.evaluate(({ x, y, z }) => window.__steamTest.aPantalla(x, y, z), p);
const limites = (page, id) => page.evaluate(i => window.__steamTest.limitesObjeto(i), id);
const seleccionado = page => page.evaluate(() => window.__steamTest.seleccionado());
const centro = b => ({ x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const quieta = page =>
  page.waitForFunction(() => !window.__steamTest.camara().enMovimiento, null, { timeout: 150_000, polling: 300 });
const cuadros = (page, n = 4) => page.evaluate(k => new Promise(r => {
  let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f);
}), n);
const casaMuros = () => leerCasa('muros_puerta_ventana');
const ir = async (page, vista) => { await page.click(`#cam-dock [data-vista="${vista}"]`); await quieta(page); };
const cruzan = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function centroCanvas(page) {
  const r = await page.locator('#c').boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
}

test('V1 la barra «Cámaras» muestra enfocar, ver todo y las seis vistas, sin abrir nada', async ({ page }) => {
  const reg = await abrirSimulador(page);
  await expect(page.locator('#cam-dock')).toBeVisible();
  expect(await page.locator('#cam-dock [data-vista]').evaluateAll(b => b.map(x => x.dataset.vista)))
    .toEqual(['enfocar', 'todo', 'planta', 'frente', 'atras', 'izquierda', 'derecha', 'isometrica']);
  expect(await page.locator('#cam-dock [data-vista]').evaluateAll(b => b.map(x => x.textContent)))
    .toEqual(['Enfocar', 'Ver todo', 'Planta', 'Frente', 'Atrás', 'Izq.', 'Der.', '3D']);
  expect(reg.errores).toEqual([]);
});

test('V2 la barra no tapa el catálogo, la lista de piezas, el selector de color, el mensaje inferior ni los botones de guardar', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await page.locator('#obj-items .obj-item[onclick="selectFromList(7)"]').click();   // una pared: abre el selector de color
  await expect(page.locator('#color-picker-popup')).toBeVisible();
  const dock = await page.locator('#cam-dock').boundingBox();
  for (const sel of ['#catalog', '#objlist', '#color-picker-popup', '#tip', '#reset-fab-group', '#btnPlano', '#topbar', '#objetivo-badge']) {
    const caja = await page.locator(sel).first().boundingBox();
    if (caja) expect(cruzan(dock, caja), `se cruza con ${sel}`).toBe(false);
  }
});

test('V3 vistas fijas: planta, frente, atrás, izquierda, derecha e isométrica (sin piezas: centradas en el origen)', async ({ page }) => {
  const reg = await abrirSimulador(page);
  const esperadas = {
    planta: { alpha: -Math.PI / 2, beta: 0.18 },
    frente: { alpha: -Math.PI / 2, beta: 1.25 },
    atras: { alpha: Math.PI / 2, beta: 1.25 },
    izquierda: { alpha: Math.PI, beta: 1.25 },
    derecha: { alpha: 0, beta: 1.25 },
    isometrica: { alpha: -Math.PI / 4, beta: 1.0 },
  };
  for (const [vista, e] of Object.entries(esperadas)) {
    await ir(page, vista);
    const c = await cam(page);
    // alpha módulo 2π (el viaje toma el camino corto y puede dejar ±π)
    const da = Math.atan2(Math.sin(c.alpha - e.alpha), Math.cos(c.alpha - e.alpha));
    expect(Math.abs(da), `${vista} alpha`).toBeLessThan(1e-6);
    expect(c.beta, `${vista} beta`).toBeCloseTo(e.beta, 6);
    expect(c.target.x, vista).toBeCloseTo(0, 5);
    expect(c.target.z, vista).toBeCloseTo(0, 5);
  }
  expect(reg.errores).toEqual([]);
});

test('V4 «Ver todo» encuadra la casa entera en pantalla desde la vista actual', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  // Cámara lejos y descentrada: ninguna pieza queda a la vista.
  await fijar(page, { target: { x: 20, y: 0, z: 20 }, alpha: -Math.PI / 2, beta: 0.9, radius: 10 });
  await cuadros(page, 2);
  await ir(page, 'todo');
  const { w, h, x: cx, y: cy } = await centroCanvas(page);
  const ids = [1, 2, 3, 4, 5, 6, 7];
  for (const id of ids) {
    const c = centro(await limites(page, id));
    const p = await aPantalla(page, c);
    expect(Math.abs(p.x - cx), `pieza ${id} en x`).toBeLessThan(w / 2);
    expect(Math.abs(p.y - cy), `pieza ${id} en y`).toBeLessThan(h / 2);
  }
});

test('V5 «Enfocar» lleva el objetivo de la cámara a la pieza seleccionada y la acerca; sin selección avisa', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await fijar(page, { target: { x: 0, y: 0, z: 0 }, alpha: -Math.PI / 2, beta: 0.95, radius: 30 });
  await cuadros(page, 2);
  await page.click('#cam-dock [data-vista="enfocar"]');                        // sin selección: no se mueve y avisa
  await expect(page.locator('#tip')).toContainText('Selecciona una pieza');
  expect((await cam(page)).radius).toBeCloseTo(30, 5);

  await page.locator('#obj-items .obj-item[onclick="selectFromList(7)"]').click();
  await expect.poll(() => seleccionado(page)).toBe(7);
  await ir(page, 'enfocar');
  const c = await cam(page);
  const objeto = centro(await limites(page, 7));
  expect(dist(c.target, objeto)).toBeLessThan(0.05);
  expect(c.radius).toBeLessThan(12);
  expect(c.radius).toBeGreaterThanOrEqual(2.4);
  // Desde dónde se mira no cambia
  expect(c.alpha).toBeCloseTo(-Math.PI / 2, 5);
  expect(c.beta).toBeCloseTo(0.95, 5);
});

test('V6 tecla C: enfoca la pieza seleccionada (antes solo centraba el objetivo)', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await fijar(page, { target: { x: 0, y: 0, z: 0 }, alpha: -Math.PI / 2, beta: 0.95, radius: 30 });
  await cuadros(page, 2);
  await page.locator('#obj-items .obj-item[onclick="selectFromList(7)"]').click();
  await expect.poll(() => seleccionado(page)).toBe(7);
  await page.keyboard.press('c');
  await quieta(page);
  const c = await cam(page);
  expect(dist(c.target, centro(await limites(page, 7)))).toBeLessThan(0.05);
  expect(c.radius).toBeLessThan(12);
});

test('V7 doble clic en la lista «Colocados» selecciona y enfoca; el clic simple solo selecciona', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await fijar(page, { target: { x: 0, y: 0, z: 0 }, alpha: -Math.PI / 2, beta: 0.95, radius: 30 });
  await cuadros(page, 2);
  await page.locator('#obj-items .obj-item[onclick="selectFromList(7)"]').click();
  await expect.poll(() => seleccionado(page)).toBe(7);
  await cuadros(page, 3);
  expect((await cam(page)).radius).toBeCloseTo(30, 5);                         // el clic simple no mueve la cámara
  await page.locator('#obj-items .obj-item[onclick="selectFromList(7)"]').dblclick();
  await quieta(page);
  const c = await cam(page);
  expect(dist(c.target, centro(await limites(page, 7)))).toBeLessThan(0.05);
  expect(c.radius).toBeLessThan(12);
});

test('V8 doble clic sobre la pieza en la escena la enfoca', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  const b = await limites(page, 7);
  await fijar(page, { target: centro(b), alpha: Math.PI, beta: 1.1, radius: 14 });
  await cuadros(page, 2);
  const p = await aPantalla(page, centro(b));
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => seleccionado(page), { timeout: 60_000 }).toBe(7);
  await fijar(page, { target: { x: centro(b).x + 3, y: 1, z: centro(b).z }, radius: 16 });  // se desplaza el objetivo; la pieza sigue a la vista
  await cuadros(page, 2);
  const p2 = await aPantalla(page, centro(b));
  await page.mouse.dblclick(p2.x, p2.y);
  await quieta(page);
  const c = await cam(page);
  expect(dist(c.target, centro(b))).toBeLessThan(0.1);
  expect(c.radius).toBeLessThan(12);
});

test('V9 con una pieza seleccionada las vistas fijas se centran en ella', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await page.locator('#obj-items .obj-item[onclick="selectFromList(7)"]').click();
  await expect.poll(() => seleccionado(page)).toBe(7);
  await ir(page, 'derecha');
  const c = await cam(page);
  expect(dist(c.target, centro(await limites(page, 7)))).toBeLessThan(0.05);
  expect(c.radius).toBeGreaterThanOrEqual(6);
  expect(Math.abs(Math.atan2(Math.sin(c.alpha), Math.cos(c.alpha)))).toBeLessThan(1e-6);
});

test('V10 la rueda acerca hacia el puntero: con el puntero fuera del centro, el objetivo se desplaza hacia ese punto', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await fijar(page, { target: { x: 0, y: 0, z: 0 }, alpha: -Math.PI / 2, beta: 0.95, radius: 30 });
  await cuadros(page, 2);
  const c0 = await cam(page);
  const { x, y, w } = await centroCanvas(page);
  // Punto del suelo a la derecha del centro: el objetivo debe desplazarse hacia +x
  const objetivo = await aPantalla(page, { x: 6, y: 0, z: 0 });
  expect(objetivo.x).toBeGreaterThan(x + w * 0.05);
  await page.mouse.move(objetivo.x, objetivo.y);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -1000);
  await expect.poll(async () => (await cam(page)).radius, { timeout: 150_000, intervals: [300] }).toBeLessThan(c0.radius - 5);
  await quieta(page);
  const c1 = await cam(page);
  expect(c1.target.x).toBeGreaterThan(c0.target.x + 1);
  // El punto del suelo sigue cerca del puntero (antes salía de la vista)
  const despues = await aPantalla(page, { x: 6, y: 0, z: 0 });
  expect(Math.hypot(despues.x - objetivo.x, despues.y - objetivo.y)).toBeLessThan(80);
});

test('V11 la rueda con el puntero en el centro no desplaza el objetivo (comportamiento anterior)', async ({ page }) => {
  await abrirSimulador(page);
  const c0 = await cam(page);
  const { x, y } = await centroCanvas(page);
  await page.mouse.move(x, y);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -1000);
  await expect.poll(async () => (await cam(page)).radius, { timeout: 150_000, intervals: [300] }).toBeLessThan(c0.radius - 1);
  await quieta(page);
  const c1 = await cam(page);
  expect(Math.hypot(c1.target.x - c0.target.x, c1.target.z - c0.target.z)).toBeLessThan(0.5);
});

test('V12 atajos de teclado: 1-6 vistas y 0 ver todo; no actúan al escribir ni con un modal abierto', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  await page.keyboard.press('1');
  await quieta(page);
  expect((await cam(page)).beta).toBeCloseTo(0.18, 6);
  await page.keyboard.press('2');
  await quieta(page);
  expect((await cam(page)).beta).toBeCloseTo(1.25, 6);
  await page.keyboard.press('0');
  await quieta(page);
  expect(dist((await cam(page)).target, { x: 0, y: 1.4, z: 0 })).toBeLessThan(4);

  // Modal abierto: no se mueve
  await page.evaluate(() => window.openMatematicasModal());
  await expect(page.locator('#matematicas-overlay')).toHaveClass(/open/);
  const antes = await cam(page);
  await page.keyboard.press('1');
  await cuadros(page, 4);
  expect((await cam(page)).beta).toBeCloseTo(antes.beta, 6);
  await page.evaluate(() => window.closeMatematicasModal());

  // Escribiendo en un campo: no se mueve
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'tmp-campo'; document.body.appendChild(i); i.focus(); });
  await page.keyboard.press('1');
  await cuadros(page, 4);
  expect((await cam(page)).beta).toBeCloseTo(antes.beta, 6);
});

test('V13 un gesto del usuario (clic en el lienzo) cancela el viaje de la cámara', async ({ page }) => {
  await abrirSimulador(page, casaMuros());
  // Se lanza el viaje y se cancela en el mismo instante con un pointerdown sobre el lienzo
  const quedo = await page.evaluate(() => new Promise(res => {
    document.querySelector('#cam-dock [data-vista="planta"]').click();
    const antes = window.__steamTest.camara();
    document.getElementById('c').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    requestAnimationFrame(() => requestAnimationFrame(() => res({ antes, despues: window.__steamTest.camara() })));
  }));
  expect(quedo.despues.enMovimiento).toBe(false);
  expect(quedo.despues.beta).toBeGreaterThan(0.5);                             // no llegó a la planta (beta 0.18)
});

test('V14 la selección, el arrastre del gizmo y los datos guardados no cambian por usar las cámaras', async ({ page }) => {
  const reg = await abrirSimulador(page, casaMuros());
  const antes = await page.evaluate(() => JSON.stringify(window.__steamTest.snapshot()));
  for (const v of ['planta', 'isometrica', 'todo']) await ir(page, v);
  const despues = await page.evaluate(() => JSON.stringify(window.__steamTest.snapshot()));
  expect(despues).toBe(antes);
  expect(reg.errores).toEqual([]);
});
