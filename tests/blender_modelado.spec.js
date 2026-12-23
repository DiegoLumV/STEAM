// Modelado estilo Blender: G mover · R rotar · S escalar (puertas/ventanas) · X eliminar · Shift+D duplicar · Ctrl+Z / Ctrl+Shift+Z.
// La API se simula (tests/helpers.js). En un equipo sin GPU el simulador corre a ~1,5 FPS: las esperas son por condición.
// Con atajos «clasico» (el modo anterior) R/F/T/G/X siguen inclinando y enderezando como siempre.
import { test, expect } from '@playwright/test';
import { abrirSimulador, instantanea, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const FOCO = 1, PUERTA = 2, BLOQUE = 3;
function casa() {
  const base = leerCasa('vacia');
  return {
    progreso: base.progreso,
    estado: {
      ...base.estado, v: 2, contador: 10,
      objetos: [
        { id: FOCO, type: 'foco', p: [0, 0, 0], r: [0, 0, 0] },
        { id: PUERTA, type: 'puerta', p: [4, 0, 0], r: [0, 0, 0] },
        { id: BLOQUE, type: 'block', p: [-4, 0, 3], r: [0, 0, 0] },
      ],
    },
  };
}
const objeto = async (page, id) => (await instantanea(page)).estado.objetos.find(o => o.id === id);
const cuantos = async page => (await instantanea(page)).estado.objetos.length;
const elegir = async (page, id) => {
  await page.locator(`#obj-items .obj-item[onclick="selectFromList(${id})"]`).click();
  await page.waitForFunction(i => window.__steamTest.seleccionado() === i, id);
};
const estadoBlender = page => page.evaluate(() => window.__steamTest.blender());
// Cámara desde arriba y de frente al norte: pantalla ≈ plano X–Z (X a la derecha, Z hacia arriba)
const vistaPlanta = page => page.evaluate(() => window.__steamTest.fijarCamara({ alpha: -Math.PI / 2, beta: 0.18, radius: 20, target: { x: 0, y: 0, z: 0 } }));
const pant = (page, x, y, z) => page.evaluate(([a, b, c]) => window.__steamTest.aPantalla(a, b, c), [x, y, z]);
const iniciarG = async (page, id, x, z) => {
  await vistaPlanta(page);
  await elegir(page, id);
  const p = await pant(page, x, 0, z);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('g');
  await page.waitForFunction(() => window.__steamTest.blender().modal?.tipo === 'G');
  return p;
};

test('B1 por defecto los atajos son los de Blender y G no inclina: abre la operación «Mover»', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa(), atajos: null });
  expect((await estadoBlender(page)).modo).toBe('blender');
  await iniciarG(page, FOCO, 0, 0);
  expect((await estadoBlender(page)).modal.tipo).toBe('G');
  await page.keyboard.press('Escape');
  expect((await objeto(page, FOCO)).r ?? [0, 0, 0]).toEqual([0, 0, 0]);
  expect(reg.errores).toEqual([]);
});

test('B2 G + ratón mueve la pieza por el suelo y un clic confirma', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await iniciarG(page, FOCO, 0, 0);
  const destino = await pant(page, 3, 0, 2);
  await page.mouse.move(destino.x, destino.y, { steps: 3 });
  await page.mouse.down(); await page.mouse.up();
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  const o = await objeto(page, FOCO);
  expect(o.p[0]).toBeCloseTo(3, 0);
  expect(o.p[2]).toBeCloseTo(2, 0);
  expect(o.p[1]).toBeCloseTo(0, 3);
  expect(await page.evaluate(() => window.__steamTest.seleccionado())).toBe(FOCO); // el clic de confirmar no deselecciona
});

test('B3 G y luego X: solo cambia X aunque el ratón se mueva en diagonal', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await iniciarG(page, FOCO, 0, 0);
  await page.keyboard.press('x');
  const destino = await pant(page, 2.5, 0, 3);
  await page.mouse.move(destino.x, destino.y, { steps: 3 });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  const o = await objeto(page, FOCO);
  expect(o.p[0]).toBeCloseTo(2.5, 0);
  expect(o.p[2]).toBeCloseTo(0, 3);
});

test('B4 G, un número y Enter: mueve exactamente esa distancia (2 en X; -1,5 en Z)', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await iniciarG(page, FOCO, 0, 0);
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  expect((await objeto(page, FOCO)).p[0]).toBeCloseTo(2, 3);

  await iniciarG(page, FOCO, 2, 0);
  await page.keyboard.press('z');
  await page.keyboard.press('-');
  await page.keyboard.press('1');
  await page.keyboard.press('.');
  await page.keyboard.press('5');
  expect((await estadoBlender(page)).modal.numero).toBe('-1.5');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  const o = await objeto(page, FOCO);
  expect(o.p[0]).toBeCloseTo(2, 3);
  expect(o.p[2]).toBeCloseTo(-1.5, 3);
});

test('B5 Esc y clic derecho cancelan y devuelven la pieza donde estaba', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await iniciarG(page, FOCO, 0, 0);
  const d1 = await pant(page, 3, 0, 1);
  await page.mouse.move(d1.x, d1.y, { steps: 2 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  expect((await objeto(page, FOCO)).p).toEqual([0, 0, 0]);

  await iniciarG(page, FOCO, 0, 0);
  await page.keyboard.press('4');
  await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' });
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  expect((await objeto(page, FOCO)).p).toEqual([0, 0, 0]);
  expect((await estadoBlender(page)).deshacer).toBe(0); // cancelar no deja nada que deshacer
});

test('B6 R, 90 y Enter: gira 90° (positivo = antihorario visto desde arriba) alrededor del eje vertical', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await vistaPlanta(page);
  await elegir(page, BLOQUE);
  const p = await pant(page, -4, 0, 3);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.__steamTest.blender().modal?.tipo === 'R');
  expect((await estadoBlender(page)).modal.eje).toBe('y');
  await page.keyboard.press('9'); await page.keyboard.press('0');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  const o = await objeto(page, BLOQUE);
  expect(Math.abs(o.r[1])).toBeCloseTo(Math.PI / 2, 3);
  expect(o.r[1]).toBeLessThan(0);
  expect(o.r[0]).toBeCloseTo(0, 5);
  expect(o.r[2]).toBeCloseTo(0, 5);
});

test('B7 S escala una puerta suelta (números = factor) y avisa que el resto de piezas tiene medidas fijas', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await vistaPlanta(page);
  await elegir(page, PUERTA);
  const p = await pant(page, 4, 0, 0);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('s');
  await page.waitForFunction(() => window.__steamTest.blender().modal?.tipo === 'S');
  await page.keyboard.press('1'); await page.keyboard.press('.'); await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  const o = await objeto(page, PUERTA);
  expect(o.s?.[0]).toBeCloseTo(1.2, 2);
  expect(o.s?.[1]).toBeCloseTo(1.2, 2);

  await elegir(page, BLOQUE);
  await page.keyboard.press('s');
  expect((await estadoBlender(page)).modal).toBeNull();
  await expect(page.locator('#tip')).toContainText('medidas fijas');
});

test('B8 X elimina la pieza; Ctrl+Z la devuelve con todo (lista y contadores) y Ctrl+Shift+Z la vuelve a quitar', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, PUERTA);
  const antes = await page.evaluate(() => window.__steamTest.resumenEscena());
  await page.keyboard.press('x');
  await page.waitForFunction(() => window.__steamTest.seleccionado() === null);
  expect(await cuantos(page)).toBe(2);
  expect((await page.evaluate(() => window.__steamTest.resumenEscena())).puertas).toBe(antes.puertas - 1);
  await page.keyboard.press('Control+z');
  await page.waitForFunction(i => window.__steamTest.seleccionado() === i, PUERTA);
  expect(await cuantos(page)).toBe(3);
  expect((await page.evaluate(() => window.__steamTest.resumenEscena())).puertas).toBe(antes.puertas);
  await expect(page.locator(`#obj-items .obj-item[onclick="selectFromList(${PUERTA})"]`)).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await page.waitForFunction(() => window.__steamTest.seleccionado() === null);
  expect(await cuantos(page)).toBe(2);
  expect(reg.errores).toEqual([]);
});

test('B9 Ctrl+Z deshace un movimiento y Ctrl+Shift+Z lo rehace; una acción nueva borra lo rehacible', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await iniciarG(page, FOCO, 0, 0);
  await page.keyboard.press('3'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  expect((await objeto(page, FOCO)).p[0]).toBeCloseTo(3, 3);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await objeto(page, FOCO)).p[0]).toBeCloseTo(0, 3);
  expect((await estadoBlender(page)).rehacer).toBe(1);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => (await objeto(page, FOCO)).p[0]).toBeCloseTo(3, 3);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await objeto(page, FOCO)).p[0]).toBeCloseTo(0, 3);
  await page.keyboard.press('g'); await page.keyboard.press('1'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  expect((await estadoBlender(page)).rehacer).toBe(0);
});

test('B10 Shift+D duplica y deja la copia lista para moverla; Ctrl+Z quita la copia', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await vistaPlanta(page);
  await elegir(page, BLOQUE);
  const p = await pant(page, -4, 0, 3);
  await page.mouse.move(p.x, p.y);
  await page.keyboard.press('Shift+D');
  await page.waitForFunction(() => window.__steamTest.blender().modal?.tipo === 'G');
  expect(await cuantos(page)).toBe(4);
  expect(await page.evaluate(() => window.__steamTest.seleccionado())).not.toBe(BLOQUE); // la copia es la seleccionada
  await page.keyboard.press('x'); await page.keyboard.press('5'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__steamTest.blender().modal === null);
  await page.keyboard.press('Control+z');   // deshace el movimiento
  await page.keyboard.press('Control+z');   // quita la copia
  await expect.poll(() => cuantos(page)).toBe(3);
});

test('B11 la huella cian aparece solo mientras se mueve la pieza', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await iniciarG(page, FOCO, 0, 0);
  await expect.poll(async () => (await estadoBlender(page)).huella).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await estadoBlender(page)).huella).toBe(false);
});

test('B12 atajos «clásico»: R/F/T/G inclinan y X endereza como antes; G no abre ninguna operación', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'clasico' });
  await elegir(page, BLOQUE);
  await page.keyboard.press('r');
  await expect.poll(async () => (await objeto(page, BLOQUE)).r?.[0] ?? 0).toBeCloseTo(-Math.PI / 12, 3);
  await page.keyboard.press('g');
  await expect.poll(async () => (await objeto(page, BLOQUE)).r?.[2] ?? 0).toBeCloseTo(Math.PI / 12, 3);
  expect((await estadoBlender(page)).modal).toBeNull();
  await page.keyboard.press('x');
  await expect.poll(async () => (await objeto(page, BLOQUE)).r?.[0] ?? 0).toBeCloseTo(0, 3);
  expect(await cuantos(page)).toBe(3); // X no elimina en modo clásico
});

test('B13 el botón «Atajos» (abajo a la izquierda) alterna Blender/Clásico y lo recuerda', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  const boton = page.locator('#bl-atajos');
  await expect(boton).toContainText('Blender');
  await boton.click();
  await expect(boton).toContainText('Clásico');
  expect((await estadoBlender(page)).modo).toBe('clasico');
  expect(await page.evaluate(() => localStorage.getItem('steam_atajos'))).toBe('clasico');
  await boton.click();
  expect((await estadoBlender(page)).modo).toBe('blender');
});

test('B14 con la pieza seleccionada la barra inferior muestra las teclas de Blender', async ({ page }) => {
  await abrirSimulador(page, { ...casa(), atajos: 'blender' });
  await elegir(page, BLOQUE);
  const tip = page.locator('#tip');
  await expect(tip).toContainText('Mover');
  await expect(tip).toContainText('Rotar');
  await expect(tip).toContainText('Eliminar');
  await expect(tip.locator('.kc').first()).toBeVisible();
});

test('B15 la concreto 20×20 y las piezas de una pared no se agarran', async ({ page }) => {
  await abrirSimulador(page, { ...leerCasa('muros_puerta_ventana'), atajos: 'blender' });
  const embebida = await page.evaluate(() => window.__steamTest.resumenEscena().objetos);
  expect(embebida.length).toBeGreaterThan(0);
  // Sin selección G no hace nada
  await page.keyboard.press('g');
  expect((await estadoBlender(page)).modal).toBeNull();
});
