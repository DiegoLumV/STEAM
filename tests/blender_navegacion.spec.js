// Navegación y panel N estilo Blender: botón central orbita (Mayús desplaza, Ctrl acerca), teclado numérico para las vistas, y el panel N
// con Ubicación / Rotación / Dimensiones editables (con Ctrl+Z). Con los atajos «clásicos» todo sigue como antes.
import { test, expect } from '@playwright/test';
import { abrirSimulador, instantanea, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const FOCO = 1, BLOQUE = 3;
function casa() {
  const base = leerCasa('vacia');
  return {
    progreso: base.progreso,
    estado: { ...base.estado, v: 2, contador: 10, objetos: [
      { id: FOCO, type: 'foco', p: [2, 0, 1], r: [0, 0, 0] },
      { id: BLOQUE, type: 'block', p: [-4, 0, 3], r: [0, 0, 0] },
    ] },
  };
}
const objeto = async (page, id) => (await instantanea(page)).estado.objetos.find(o => o.id === id);
const elegir = async (page, id) => {
  await page.locator(`#obj-items .obj-item[onclick="selectFromList(${id})"]`).click();
  await page.waitForFunction(i => window.__steamTest.seleccionado() === i, id);
};
const cam = page => page.evaluate(() => window.__steamTest.camara());
const panel = page => page.evaluate(() => window.__steamTest.panelN());
const campo = (page, c) => page.locator(`#bl-npanel input[data-campo="${c}"]`);
const fijar = page => page.evaluate(() => window.__steamTest.fijarCamara({ alpha: -Math.PI / 2, beta: 0.9, radius: 14, target: { x: 0, y: 0, z: 0 } }));
const casiIgual = (a, b, tol = 0.06) => Math.abs(a - b) < tol;
// Espera a que la cámara deje de moverse (la inercia de Babylon sigue unos fotogramas después de soltar el ratón; sin GPU son lentos)
const quieta = async page => {
  let previa = JSON.stringify(await cam(page));
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(800);
    const ahora = JSON.stringify(await cam(page));
    if (ahora === previa) return;
    previa = ahora;
  }
};

test('N1 la tecla N abre y cierra el panel «Transformar» con ubicación, rotación y dimensiones de la pieza', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, FOCO);
  await page.keyboard.press('n');
  await expect(page.locator('#bl-npanel')).toBeVisible();
  await page.waitForFunction(() => window.__steamTest.panelN().campos.px === '2.000');
  const p = await panel(page);
  expect(p.campos).toMatchObject({ px: '2.000', py: '0.000', pz: '1.000', rx: '0.0', ry: '0.0', rz: '0.0' });
  expect(p.dimensiones).toMatch(/× .* × .* m$/);
  await page.keyboard.press('n');
  await expect(page.locator('#bl-npanel')).toBeHidden();
  expect(reg.errores).toEqual([]);
});

test('N2 escribir una ubicación (con coma) mueve la pieza y Ctrl+Z la devuelve', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, FOCO);
  await page.keyboard.press('n');
  await campo(page, 'px').fill('3,5');
  await campo(page, 'px').press('Enter');
  await expect.poll(async () => (await objeto(page, FOCO)).p[0]).toBeCloseTo(3.5, 3);
  expect((await objeto(page, FOCO)).p[2]).toBeCloseTo(1, 3);
  expect((await panel(page)).campos.px).toBe('3.500');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await objeto(page, FOCO)).p[0]).toBeCloseTo(2, 3);
  expect((await panel(page)).campos.px).toBe('2.000');
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => (await objeto(page, FOCO)).p[0]).toBeCloseTo(3.5, 3);
});

test('N3 el giro Y se escribe en grados con el signo de la R de Blender (positivo = contra las manecillas)', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, BLOQUE);
  await page.keyboard.press('n');
  await campo(page, 'ry').fill('90');
  await campo(page, 'ry').press('Enter');
  await expect.poll(async () => (await objeto(page, BLOQUE)).r?.[1] ?? 0).toBeCloseTo(-Math.PI / 2, 3);
  await expect.poll(async () => (await panel(page)).campos.ry).toBe('90.0');
});

test('N4 un texto que no es número se descarta y vuelve el valor real; fuera de la zona se limita; la altura no baja de 0', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, FOCO);
  await page.keyboard.press('n');
  const antes = (await page.evaluate(() => window.__steamTest.blender())).deshacer;
  await campo(page, 'px').fill('abc');
  await campo(page, 'px').press('Enter');
  await expect.poll(async () => (await panel(page)).campos.px).toBe('2.000');
  expect((await page.evaluate(() => window.__steamTest.blender())).deshacer).toBe(antes);   // no entró nada al historial
  await campo(page, 'pz').fill('999');
  await campo(page, 'pz').press('Enter');
  await expect.poll(async () => (await objeto(page, FOCO)).p[2]).toBeGreaterThan(9.5);       // el borde de la zona (10 m) menos el radio de la pieza
  expect((await objeto(page, FOCO)).p[2]).toBeLessThanOrEqual(10);
  await campo(page, 'py').fill('-3');
  await campo(page, 'py').press('Enter');
  await expect.poll(async () => (await objeto(page, FOCO)).p[1]).toBeCloseTo(0, 3);
});

test('N5 escribir en el panel no dispara G/R/X y con los atajos clásicos la tecla N no hace nada', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, FOCO);
  await page.keyboard.press('n');
  await campo(page, 'px').click();
  await page.keyboard.type('gx');
  expect((await page.evaluate(() => window.__steamTest.blender())).modal).toBeNull();
  expect(await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length)).toBe(2);   // la X no quitó la pieza
  await campo(page, 'px').press('Escape');
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  await page.locator('#bl-atajos').click();                                       // pasa a «Clásico»
  await expect(page.locator('#bl-npanel')).toBeHidden();
  await page.keyboard.press('n');
  expect((await panel(page)).abierto).toBe(false);
});

test('N6 teclado numérico: 7 planta, 1 frente, Ctrl+1 atrás, 3 derecha, 6 orbita 15°, + acerca', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await fijar(page);
  await page.keyboard.press('Numpad7');
  await page.waitForFunction(() => window.__steamTest.camara().beta < 0.3);
  await page.keyboard.press('Numpad1');
  await page.waitForFunction(() => Math.abs(window.__steamTest.camara().beta - 1.25) < 0.05 && Math.abs(window.__steamTest.camara().alpha + Math.PI / 2) < 0.05);
  await page.keyboard.press('Control+Numpad1');
  await page.waitForFunction(() => Math.abs(window.__steamTest.camara().alpha - Math.PI / 2) < 0.05);
  await page.keyboard.press('Numpad3');
  await page.waitForFunction(() => Math.abs(window.__steamTest.camara().alpha) < 0.05);
  const a0 = (await cam(page)).alpha;
  await page.keyboard.press('Numpad6');
  await expect.poll(async () => (await cam(page)).alpha).toBeCloseTo(a0 + Math.PI / 12, 2);
  const r0 = (await cam(page)).radius;
  await page.keyboard.press('NumpadAdd');
  await expect.poll(async () => (await cam(page)).radius).toBeLessThan(r0 * 0.9);
});

test('N7 botón central orbita, Mayús + central desplaza y Ctrl + central acerca (modo Blender)', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await fijar(page);
  const c0 = await cam(page);
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(740, 300, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await page.waitForFunction(a => Math.abs(window.__steamTest.camara().alpha - a) > 0.1, c0.alpha);
  await quieta(page);
  const c1 = await cam(page);
  expect(casiIgual(c1.target.x, c0.target.x, 0.2) && casiIgual(c1.target.z, c0.target.z, 0.2)).toBe(true);   // orbitar no mueve el objetivo
  await page.keyboard.down('Shift');
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(740, 340, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.up('Shift');
  await page.waitForFunction(t => Math.hypot(window.__steamTest.camara().target.x - t.x, window.__steamTest.camara().target.z - t.z) > 0.3, c1.target);
  await quieta(page);
  const c2 = await cam(page);
  expect(casiIgual(c2.alpha, c1.alpha, 0.05)).toBe(true);                                                     // desplazar no gira
  await page.keyboard.down('Control');
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(640, 380, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.up('Control');
  await page.waitForFunction(r => window.__steamTest.camara().radius > r + 1, c2.radius);
});

test('N8 con los atajos clásicos el botón central sigue desplazando (no orbita) y el teclado numérico no cambia la vista', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'clasico' });
  await fijar(page);
  const c0 = await cam(page);
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(740, 340, { steps: 6 });
  await page.mouse.up({ button: 'middle' });
  await page.waitForFunction(t => Math.hypot(window.__steamTest.camara().target.x - t.x, window.__steamTest.camara().target.z - t.z) > 0.3, c0.target);
  expect(casiIgual((await cam(page)).alpha, c0.alpha, 0.05)).toBe(true);
  await page.keyboard.press('Numpad7');
  await page.waitForTimeout(1500);
  expect((await cam(page)).beta).toBeGreaterThan(0.5);
});
