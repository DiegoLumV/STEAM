// Instalación eléctrica: centro de carga, apagador, bornes, cables con color y ruta, modo Probar y luces gobernadas por el circuito.
// La API se simula (tests/helpers.js). Sin GPU el simulador corre a ~1,5 FPS: las esperas son por condición, no por tiempo.
import { test, expect } from '@playwright/test';
import { abrirSimulador, instantanea, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const CENTRO = 1, APAGADOR = 2, FOCO = 3, FOCO_SOLO = 4;
const BR = () => [0, 1, 2, 3].map(() => ({ on: true, disparado: false }));
const CABLES_OK = [
  { id: 'c1', a: '1:c1', b: '2:a', color: 'negro', ruta: 'auto' },   // fase → apagador
  { id: 'c2', a: '2:b', b: '3:f', color: 'rojo', ruta: 'auto' },     // apagador → foco
  { id: 'c3', a: '3:n', b: '1:n', color: 'blanco', ruta: 'ducto' },  // foco → neutro
];
function casa({ cables = [], estados = {}, soloObjetos = false } = {}) {
  const base = leerCasa('vacia');
  return {
    progreso: soloObjetos || (!cables.length && !Object.keys(estados).length)
      ? base.progreso
      : { ...base.progreso, electricidad: { v: 1, contador: cables.length + 1, cables, estados } },
    estado: {
      ...base.estado, v: 2, contador: 10,
      objetos: [
        { id: CENTRO, type: 'centro_carga', p: [0, 0, 0], r: [0, 0, 0] },
        { id: APAGADOR, type: 'apagador', p: [3, 0, 0], r: [0, 0, 0] },
        { id: FOCO, type: 'foco', p: [-3, 0, 0], r: [0, 0, 0] },
        { id: FOCO_SOLO, type: 'foco', p: [-3, 0, 4], r: [0, 0, 0] },
      ],
    },
  };
}
const estadosOk = (extra = {}) => ({ [CENTRO]: { principal: false, br: BR() }, [APAGADOR]: { cerrado: false }, ...extra });
const el = page => page.evaluate(() => window.__steamTest.electricidad());
const vistaPlanta = page => page.evaluate(() => window.__steamTest.fijarCamara({ alpha: -Math.PI / 2, beta: 0.4, radius: 14, target: { x: 0, y: 0, z: 1 } }));
// Posición en pantalla de una terminal (la esfera ya existe aunque esté oculta: el hook calcula su punto en el mundo)
const pantTerminal = (page, clave) => page.evaluate(c => {
  const p = window.__steamTest.posTerminal(c);
  return window.__steamTest.aPantalla(p[0], p[1], p[2]);
}, clave);
const clicTerminal = async (page, clave) => {
  const p = await pantTerminal(page, clave);
  await page.mouse.move(p.x, p.y, { steps: 2 });
  await page.mouse.down(); await page.mouse.up();
};
const abrirModo = async (page, modo) => {
  if ((await el(page)).modo === 'off') await page.locator('#cat-electricidad').click();
  if (modo === 'probar') await page.locator('#el-panel [data-modo="probar"]').click();
  await page.waitForFunction(m => window.__steamTest.electricidad().modo === m, modo);
};
const luzFoco = async (page, id) => (await el(page)).luz[id];
const progresoGuardado = page => page.evaluate(() => window.__steamTest.snapshot().progreso.electricidad ?? null);

test('E1 el catálogo trae Cableado, Centro de carga, Apagador y Bornes, y las piezas se colocan con sus terminales', async ({ page }) => {
  const reg = await abrirSimulador(page, { estado: { ...leerCasa('vacia').estado, v: 2, contador: 10, objetos: [] }, progreso: leerCasa('vacia').progreso });
  await expect(page.locator('#cat-elec .cat-item')).toHaveText([/Cableado/, /Centro de carga/, /Apagador/, /Bornes/]);
  await page.locator('#cat-centro_carga').click();
  await page.locator('#cat-apagador').click();
  await page.locator('#cat-bloque_terminales').click();
  await page.waitForFunction(() => window.__steamTest.electricidad().terminales.length === 6 + 2 + 4);
  const e = await el(page);
  expect(e.terminales.sort()).toEqual(expect.arrayContaining(['10:c1', '10:n', '10:t', '11:a', '11:b', '12:1', '12:4']));
  expect(e.terminalesVisibles).toBe(0);                      // fuera del modo Cableado no se ven
  expect(reg.errores).toEqual([]);
});

test('E2 «Cableado» muestra las terminales y el panel «Nuevos cables» con colores 1–7 y ruta Auto/Ducto; Esc sale', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa() });
  await page.locator('#cat-electricidad').click();
  await page.waitForFunction(() => window.__steamTest.electricidad().modo === 'instalar');
  const e = await el(page);
  expect(e.terminalesVisibles).toBe(6 + 2 + 2 + 2);          // centro 6, apagador 2, dos focos 2 + 2
  await expect(page.locator('#el-panel')).toBeVisible();
  await expect(page.locator('#el-panel .el-tit').first()).toHaveText('Nuevos cables');
  await expect(page.locator('#el-colores button')).toHaveCount(7);
  await expect(page.locator('#el-ruta button')).toHaveText(['Auto', 'Ducto']);
  await expect(page.locator('#tip')).toContainText('Instalar');
  await page.keyboard.press('Digit3');
  expect((await el(page)).color).toBe('azul');
  await page.locator('#el-ruta [data-ruta="ducto"]').click();
  expect((await el(page)).ruta).toBe('ducto');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__steamTest.electricidad().modo === 'off');
  expect((await el(page)).terminalesVisibles).toBe(0);
  await expect(page.locator('#el-panel')).toBeHidden();
  expect(reg.errores).toEqual([]);
});

test('E3 dos clics sobre terminales crean un cable; el panel dice «CABLE INICIADO» y Esc lo cancela', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa() });
  await vistaPlanta(page);
  await abrirModo(page, 'instalar');
  await clicTerminal(page, '1:c1');
  await page.waitForFunction(() => window.__steamTest.electricidad().inicio === '1:c1');
  await expect(page.locator('#el-estado')).toContainText('CABLE INICIADO');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__steamTest.electricidad().inicio === null);
  expect((await el(page)).modo).toBe('instalar');            // Esc con un cable iniciado solo lo cancela
  await page.keyboard.press('Digit2');                       // rojo
  await clicTerminal(page, '1:c1');
  await page.waitForFunction(() => window.__steamTest.electricidad().inicio === '1:c1');
  await clicTerminal(page, '2:a');
  await page.waitForFunction(() => window.__steamTest.electricidad().cables.length === 1);
  const e = await el(page);
  expect(e.cables[0]).toMatchObject({ a: '1:c1', b: '2:a', color: 'rojo', ruta: 'auto' });
  expect(e.inicio).toBeNull();
  await expect(page.locator('#el-lista .el-fila')).toHaveCount(1);
  expect(reg.errores).toEqual([]);
});

test('E4 el tooltip de una terminal dice pieza, terminal y «n de max cables»', async ({ page }) => {
  await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk() }) });
  await vistaPlanta(page);
  await abrirModo(page, 'instalar');
  const p = await pantTerminal(page, '1:n');
  await page.mouse.move(p.x, p.y, { steps: 2 });
  await expect(page.locator('#el-tooltip')).toBeVisible();
  await expect(page.locator('#el-tooltip')).toContainText('Centro de carga');
  await expect(page.locator('#el-tooltip')).toContainText('1 de 10 cables');   // c3 llega al neutro
});

test('E5 un circuito bien conectado: el foco enciende con el principal y el apagador cerrado, y apaga al abrirlo', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk() }) });
  await abrirModo(page, 'probar');
  expect((await el(page)).cargas[FOCO].estado).toBe('apagado');
  expect((await el(page)).cargas[FOCO].motivo).toBe('principal_apagado');
  expect(await luzFoco(page, FOCO)).toBeCloseTo(0, 2);
  await page.locator(`#el-panel [data-principal="${CENTRO}"]`).click();
  await page.locator(`#el-panel [data-apagador="${APAGADOR}"]`).click();
  await page.waitForFunction(id => window.__steamTest.electricidad().cargas[id]?.estado === 'encendido', FOCO);
  expect(await luzFoco(page, FOCO)).toBeGreaterThan(0.5);
  await page.locator(`#el-panel [data-apagador="${APAGADOR}"]`).click();
  await page.waitForFunction(id => window.__steamTest.electricidad().cargas[id]?.estado === 'apagado', FOCO);
  expect(await luzFoco(page, FOCO)).toBeCloseTo(0, 2);
  expect(reg.errores).toEqual([]);
});

test('E6 un foco sin cables sigue como antes (encendido); al cablearlo lo gobierna el circuito', async ({ page }) => {
  await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk() }) });
  await abrirModo(page, 'probar');
  expect(await luzFoco(page, FOCO_SOLO)).toBeCloseTo(0.9, 2);     // legado: el foco nace encendido
  expect(await luzFoco(page, FOCO)).toBeCloseTo(0, 2);            // el cableado manda
  await expect(page.locator('#el-cargas')).toContainText('sin cables');
});

test('E7 fase tocando el neutro dispara la pastilla y avisa; rearmarla con el corto puesto la dispara otra vez', async ({ page }) => {
  const corto = [{ id: 'c1', a: '1:c1', b: '1:n', color: 'negro', ruta: 'auto' }];
  const reg = await abrirSimulador(page, { ...casa({ cables: corto, estados: estadosOk({ [CENTRO]: { principal: true, br: BR() } }) }) });
  await abrirModo(page, 'probar');
  await page.waitForFunction(id => window.__steamTest.electricidad().estados[id].br[0].disparado === true, CENTRO);
  await expect(page.locator('#el-centros .el-pastillas button').first()).toHaveClass(/disp/);
  await page.locator(`#el-panel [data-pastilla="${CENTRO}:0"]`).click();                  // rearmar
  await page.waitForFunction(id => window.__steamTest.electricidad().estados[id].br[0].disparado === true, CENTRO);
  await page.locator('#el-panel [data-modo="instalar"]').click();
  await page.locator('#el-lista .el-fila[data-cable="c1"]').click();
  await page.keyboard.press('x');
  await page.waitForFunction(() => window.__steamTest.electricidad().cables.length === 0);
  await page.locator('#el-panel [data-modo="probar"]').click();
  await page.locator(`#el-panel [data-pastilla="${CENTRO}:0"]`).click();                  // ya sin corto: se queda armada
  await page.waitForFunction(id => window.__steamTest.electricidad().estados[id].br[0].on === true, CENTRO);
  expect((await el(page)).estados[CENTRO].br[0].disparado).toBe(false);
  expect(reg.errores).toEqual([]);
});

test('E8 cortar un cable con X (elegido en la lista) lo quita y deja el foco sin fase', async ({ page }) => {
  await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk({ [CENTRO]: { principal: true, br: BR() }, [APAGADOR]: { cerrado: true } }) }) });
  await abrirModo(page, 'probar');
  await page.waitForFunction(id => window.__steamTest.electricidad().cargas[id]?.estado === 'encendido', FOCO);
  await page.locator('#el-panel [data-modo="instalar"]').click();
  await page.locator('#el-lista .el-fila[data-cable="c2"]').click();
  await page.keyboard.press('x');
  await page.waitForFunction(() => window.__steamTest.electricidad().cables.length === 2);
  expect((await el(page)).cables.map(c => c.id)).toEqual(['c1', 'c3']);
  expect((await el(page)).cargas[FOCO].estado).toBe('apagado');
  expect(await luzFoco(page, FOCO)).toBeCloseTo(0, 2);
});

test('E9 los cables y los interruptores se guardan en progreso.electricidad y se restauran', async ({ page }) => {
  const reg = await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk({ [CENTRO]: { principal: true, br: BR() }, [APAGADOR]: { cerrado: true } }) }) });
  await page.waitForFunction(id => window.__steamTest.electricidad().cargas[id]?.estado === 'encendido', FOCO);   // restaurado: ya enciende sin abrir ningún modo
  const g = await progresoGuardado(page);
  expect(g.v).toBe(1);
  expect(g.cables.map(c => [c.id, c.a, c.b, c.color, c.ruta])).toEqual(CABLES_OK.map(c => [c.id, c.a, c.b, c.color, c.ruta]));
  expect(g.estados[CENTRO].principal).toBe(true);
  expect(g.estados[APAGADOR].cerrado).toBe(true);
  expect(reg.errores).toEqual([]);
});

test('E10 quitar una pieza con X y devolverla con Ctrl+Z conserva sus cables', async ({ page }) => {
  await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk() }), atajos: 'blender' });
  await page.locator(`#obj-items .obj-item[onclick="selectFromList(${APAGADOR})"]`).click();
  await page.waitForFunction(i => window.__steamTest.seleccionado() === i, APAGADOR);
  await page.keyboard.press('x');
  await page.waitForFunction(() => window.__steamTest.resumenEscena().objetos.length < 4);
  expect((await el(page)).cables.length).toBe(3);                        // los cables no se pierden: Ctrl+Z puede devolver la pieza
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.__steamTest.resumenEscena().objetos.length === 4);
  const e = await el(page);
  expect(e.cables.map(c => c.id)).toEqual(['c1', 'c2', 'c3']);
  expect(e.terminales).toContain('2:a');
});

test('E11 el botón «Eliminar» destruye la pieza y se llevan sus cables; el guardado no los conserva', async ({ page }) => {
  await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk() }) });
  await page.locator(`#obj-items .obj-item[onclick="selectFromList(${APAGADOR})"]`).click();
  await page.waitForFunction(i => window.__steamTest.seleccionado() === i, APAGADOR);
  await page.evaluate(() => window.deleteSelected());
  await page.waitForFunction(() => window.__steamTest.electricidad().cables.length === 1);
  expect((await el(page)).cables.map(c => c.id)).toEqual(['c3']);
  const g = await progresoGuardado(page);
  expect(g.cables.map(c => c.id)).toEqual(['c3']);
});

test('E12 de noche el foco cableado brilla más y deja su charco de luz en el suelo', async ({ page }) => {
  await abrirSimulador(page, { ...casa({ cables: CABLES_OK, estados: estadosOk({ [CENTRO]: { principal: true, br: BR() }, [APAGADOR]: { cerrado: true } }) }) });
  await page.waitForFunction(id => window.__steamTest.electricidad().cargas[id]?.estado === 'encendido', FOCO);
  const dia = await luzFoco(page, FOCO);
  expect((await el(page)).pozas).toContain(FOCO);
  await page.evaluate(() => window.toggleNight());
  await page.waitForFunction(([id, d]) => window.__steamTest.electricidad().luz[id] > d + 0.5, [FOCO, dia]);
});
