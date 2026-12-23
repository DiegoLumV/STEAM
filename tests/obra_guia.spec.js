// tests/obra_guia.spec.js
// Guía de obra con navegador: ventana de suelo, toma de medidas, plano bloqueado hasta medir, saltar etapas, materiales exactos,
// guardado y cierre con recorrido. La guía solo se enciende con ?steamTest=1&guia=1 (abrirSimulador(page, { guia: true })).
import { test, expect } from '@playwright/test';
import { abrirSimulador, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 240_000 });

const obra = page => page.evaluate(() => window.__steamTest.obra());
const esperarObra = (page, fn, arg) => page.waitForFunction(([f, a]) => { const o = window.__steamTest.obra(); return new Function('o', 'a', `return (${f})(o, a)`)(o, a); }, [fn.toString(), arg], { timeout: 60_000 });
const habsDos = () => [
  { id: 'h1', tipo: 'habitacion', x: -4.5, z: -2, ancho: 5, largo: 4, nombre: 'Sala', vanos: [
    { id: 'v1', tipo: 'puerta', lado: 'sur', offset: 1, ancho: 0.8, alto: 2.1 },
    { id: 'v2', tipo: 'ventana', lado: 'norte', offset: 1, ancho: 1, alto: 1.2 }] },
  { id: 'h2', tipo: 'habitacion', x: 0.5, z: -2, ancho: 4, largo: 4, nombre: 'Dormitorio' },
];
const planoCon = (extra = {}) => ({ v: 1, lote: { ancho: 12, largo: 9 }, rejilla: { visible: false, paso: 0.5 }, elementos: [], habitaciones: habsDos(), contador: 1, suelo: 'tierra_franca', ...extra });
const vacia = () => leerCasa('vacia');

test('G1 · proyecto nuevo: antes de todo aparece la ventana de suelo con los 9 suelos y la etapa actual es Suelo', async ({ page }) => {
  await abrirSimulador(page, { guia: true });
  await esperarObra(page, o => o.suelosVisibles);
  const o = await obra(page);
  expect(o.etapaActual).toBe('suelo');
  expect(o.etapas.map(e => e.id)).toEqual(['suelo', 'medidas', 'plano', 'materiales', 'construccion', 'cierre']);
  await expect(page.locator('#ob-suelo .ob-suelo-card')).toHaveCount(9);
  await expect(page.locator('#ob-suelo')).toBeVisible();
  await page.screenshot({ path: '/tmp/obra_g1_suelo.png' });
});

test('G2 · elegir un suelo lo guarda en el plano, cambia el terreno y pasa a las medidas', async ({ page }) => {
  const reg = await abrirSimulador(page, { guia: true });
  await esperarObra(page, o => o.suelosVisibles);
  await page.locator('[data-suelo="terrenos_sueltos_sin_cohesion"]').click();
  await expect(page.locator('.ob-suelo-detalle h3')).toContainText('Terrenos sueltos');
  await expect(page.locator('.ob-suelo-detalle')).toContainText('0.70 m');
  await page.getByRole('button', { name: 'Construir sobre este suelo' }).click();
  await esperarObra(page, o => o.medidasVisibles);
  const o = await obra(page);
  expect(o.suelo).toBe('terrenos_sueltos_sin_cohesion');
  expect(o.texturaSuelo).toBe(true);
  expect(o.etapaActual).toBe('medidas');
  expect(o.suelosVisibles).toBe(false);
  const snap = await page.evaluate(() => window.__steamTest.snapshot());
  expect(snap.progreso.plano.suelo).toBe('terrenos_sueltos_sin_cohesion');
  expect(reg.errores).toEqual([]);
  await page.screenshot({ path: '/tmp/obra_g2_medidas.png' });
});

test('G3 · tomar medidas: la cinta recorre el terreno, se guardan en el plano y en progreso.obra y pasa al Plano', async ({ page }) => {
  await abrirSimulador(page, { guia: true });
  await esperarObra(page, o => o.suelosVisibles);
  await page.locator('[data-suelo="tierra_franca"]').click();
  await page.getByRole('button', { name: 'Construir sobre este suelo' }).click();
  await esperarObra(page, o => o.medidasVisibles);
  await page.fill('#ob-med-ancho', '12');
  await page.fill('#ob-med-largo', '9');
  await esperarObra(page, o => o.huella && o.huella.ancho === 12 && o.huella.largo === 9);
  await page.click('#ob-med-tomar');
  await esperarObra(page, o => o.obra.medidas !== null);
  const o = await obra(page);
  expect(o.obra.medidas).toEqual({ ancho: 12, largo: 9 });
  expect(o.lote).toEqual({ ancho: 12, largo: 9 });
  expect(o.huella.t).toBe(1);
  expect(o.etapaActual).toBe('plano');
  const snap = await page.evaluate(() => window.__steamTest.snapshot());
  expect(snap.progreso.plano.lote).toEqual({ ancho: 12, largo: 9 });
  expect(snap.progreso.obra.medidas).toEqual({ ancho: 12, largo: 9 });
  await expect(page.locator('#ob-med-plano')).toBeVisible();
  await page.screenshot({ path: '/tmp/obra_g3_medido.png' });
});

test('G4 · sin medidas el plano es un fondo vacío y sin herramientas; «Continuar sin medir» lo desbloquea tras avisar', async ({ page }) => {
  await abrirSimulador(page, { guia: true, estado: vacia().estado, progreso: { plano: { v: 1, lote: { ancho: 10, largo: 10 }, rejilla: { visible: false, paso: 0.5 }, elementos: [], habitaciones: [], contador: 1, suelo: 'tierra_franca' } } });
  await esperarObra(page, o => o.guiaActiva);
  expect((await obra(page)).suelosVisibles).toBe(false);          // ya tiene suelo: no se vuelve a preguntar
  await page.evaluate(() => window.openPlanoEditor());
  await expect(page.locator('#ob-plano-aviso')).toBeVisible();
  await expect(page.locator('#plano-svg [data-lote]')).toHaveCount(0);
  expect((await obra(page)).bloqueado).toBe(true);
  expect(await page.locator('#plano-barra .plano-grupo[inert]').count()).toBeGreaterThan(3);
  await page.screenshot({ path: '/tmp/obra_g4_bloqueado.png' });
  await page.click('#ob-plano-saltar');
  await page.click('#confirma-si');
  await expect(page.locator('#ob-plano-aviso')).toBeHidden();
  await expect(page.locator('#plano-svg [data-lote]')).toHaveCount(1);
  const o = await obra(page);
  expect(o.bloqueado).toBe(false);
  expect(o.obra.saltadas).toContain('medidas');
  expect(await page.locator('#plano-barra .plano-grupo[inert]').count()).toBe(0);
});

test('G5 · con las medidas tomadas el plano muestra el terreno y no se bloquea', async ({ page }) => {
  await abrirSimulador(page, { guia: true, estado: vacia().estado, progreso: { plano: planoCon({ habitaciones: [] }), obra: { v: 1, medidas: { ancho: 12, largo: 9 } } } });
  await esperarObra(page, o => o.guiaActiva);
  await page.evaluate(() => window.openPlanoEditor());
  await expect(page.locator('#plano-svg [data-lote]')).toHaveCount(1);
  await expect(page.locator('#ob-plano-aviso')).toBeHidden();
  expect((await obra(page)).bloqueado).toBe(false);
});

test('G6 · saltar: ir al Plano sin suelo ni medidas avisa, marca ambas como saltadas y el cierre las lista', async ({ page }) => {
  await abrirSimulador(page, { guia: true });
  await esperarObra(page, o => o.suelosVisibles);
  await page.getByRole('button', { name: 'Decidir después' }).click();
  await page.click('#confirma-si');                                // aviso de qué pasa si se salta
  await esperarObra(page, o => !o.suelosVisibles && o.medidasVisibles);
  let o = await obra(page);
  expect(o.obra.sueloDefecto).toBe(true);
  expect(o.suelo).toBe('tierra_vegetal');
  expect(o.etapas.find(e => e.id === 'suelo').estado).toBe('saltada');
  await page.locator('#ob-card .ob-btn.fantasma', { hasText: 'Saltar etapa' }).click();
  await page.click('#confirma-si');
  await esperarObra(page, o => o.obra.saltadas.includes('medidas'));
  o = await obra(page);
  expect(o.etapas.find(e => e.id === 'medidas').estado).toBe('saltada');
  expect(o.etapaActual).toBe('plano');
  await expect(page.locator('.ob-paso[data-etapa="suelo"]')).toHaveAttribute('data-estado', 'saltada');
  await page.screenshot({ path: '/tmp/obra_g6_saltadas.png' });
});

test('G7 · materiales exactos: 7 paredes, vanos descontados, totales del plano y se recalculan al cambiar el mampuesto', async ({ page }) => {
  await abrirSimulador(page, { guia: true, estado: vacia().estado, progreso: { plano: planoCon(), obra: { v: 1, medidas: { ancho: 12, largo: 9 } } } });
  await esperarObra(page, o => o.guiaActiva && o.materiales);
  const o = await obra(page);
  expect(o.materiales.paredes).toBe(7);
  expect(o.materiales.puertas).toBe(1);
  expect(o.materiales.ventanas).toBe(1);
  await page.locator('.ob-paso[data-etapa="materiales"]').click();
  await expect(page.locator('#ob-mat')).toBeVisible();
  await expect(page.locator('#ob-tabla-paredes tbody tr')).toHaveCount(7);
  const fila = page.locator('#ob-tabla-paredes tbody tr', { hasText: 'Pared Sur de Sala' });
  await expect(fila).toContainText('Puerta 0.80×2.10');
  await expect(fila).toContainText('284');                         // ceil((5 × 2.8 − 0.8 × 2.1) × 23)
  await expect(page.locator('#ob-tabla-paredes tfoot')).toContainText('1,');
  await expect(page.locator('#ob-mat')).toContainText('Mortero de pega 1:4');
  await expect(page.locator('#ob-mat')).toContainText('4 barras Nº 3');
  await page.selectOption('#ob-sel-mamp', 'ladrillo_comun:soga');
  await expect(fila).toContainText('555');                         // ceil(12.32 × 45 = 554.4)
  const op = (await obra(page)).obra.opciones;
  expect(op.mampuesto).toBe('ladrillo_comun:soga');
  await page.screenshot({ path: '/tmp/obra_g7_materiales.png' });
  await page.click('#ob-mat-visto');
  await esperarObra(page, o => o.obra.materialesVistos);
  expect((await obra(page)).etapas.find(e => e.id === 'materiales').estado).toBe('hecha');
});

test('G8 · el material cambia con el plano: con el editor abierto la lista va plegada a los totales, no tapa el dibujo y sigue lo que se dibuja', async ({ page }) => {
  await abrirSimulador(page, { guia: true, estado: vacia().estado, progreso: { plano: planoCon(), obra: { v: 1, medidas: { ancho: 12, largo: 9 } } } });
  await esperarObra(page, o => o.guiaActiva);
  await page.evaluate(() => window.openPlanoEditor());
  await page.click('#plano-materiales');
  await expect(page.locator('#ob-mat')).toBeVisible();
  await expect(page.locator('#ob-mat')).toHaveClass(/ob-plegado/);
  await expect(page.locator('#ob-tabla-paredes')).toBeHidden();
  await expect(page.locator('#ob-mat .ob-chipdato').first()).toBeVisible();
  const caja = await page.locator('#ob-mat').boundingBox();
  expect(caja.height).toBeLessThan(330);                           // solo los totales
  await expect(page.locator('#ob-tabla-paredes tbody tr')).toHaveCount(7);
  await page.screenshot({ path: '/tmp/obra_g8_plegado.png' });
  const hab = await page.locator('#plano-svg [data-hab-id="h2"]').boundingBox();   // el dormitorio se puede tocar: la lista plegada no lo tapa
  expect(hab.x + hab.width).toBeLessThan(caja.x);
  await page.mouse.click(hab.x + hab.width / 2, hab.y + hab.height / 2);
  await page.keyboard.press('Delete');
  await expect(page.locator('#ob-tabla-paredes tbody tr')).toHaveCount(4);
  await expect(page.locator('#ob-mat')).toContainText('Mostrando el plano que estás dibujando');
  await page.click('#ob-mat-plegar');                              // desplegar el detalle por pared
  await expect(page.locator('#ob-tabla-paredes')).toBeVisible();
  await expect(page.locator('#ob-mat')).not.toHaveClass(/ob-plegado/);
});

test('G9 · el guardado lleva progreso.obra y al recargar la guía sigue en la misma etapa', async ({ page }) => {
  const progreso = { plano: planoCon({ habitaciones: [] }), obra: { v: 1, medidas: { ancho: 12, largo: 9 }, saltadas: ['materiales'], opciones: { mortero: '1:3' } } };
  await abrirSimulador(page, { guia: true, estado: vacia().estado, progreso });
  await esperarObra(page, o => o.guiaActiva);
  const o = await obra(page);
  expect(o.obra.medidas).toEqual({ ancho: 12, largo: 9 });
  expect(o.etapaActual).toBe('plano');
  expect(o.etapas.find(e => e.id === 'materiales').estado).toBe('saltada');
  const snap = await page.evaluate(() => window.__steamTest.snapshot());
  expect(snap.progreso.obra.opciones).toEqual({ mortero: '1:3' });
  expect(snap.progreso.obra.saltadas).toEqual(['materiales']);
});

test('G10 · la excavación muestra la dificultad y la herramienta del suelo elegido', async ({ page }) => {
  await abrirSimulador(page, { guia: true, estado: vacia().estado, progreso: { plano: planoCon({ suelo: 'roca_desmontada_barrenos', habitaciones: [] }), obra: { v: 1, medidas: { ancho: 12, largo: 9 } } } });
  await esperarObra(page, o => o.guiaActiva);
  await page.evaluate(() => window.openExcavacionModal());
  await expect(page.locator('#ob-exc-suelo')).toContainText('Roca desmontada');
  await expect(page.locator('#ob-exc-suelo')).toContainText('Dificultad 5 de 5');
  await expect(page.locator('#ob-exc-suelo')).toContainText('Barrenos');
});

test('G11 · cierre: recorrido con luz dorada, criterios que se evaluaron y guardar imagen; al salir todo vuelve', async ({ page }) => {
  const casa = leerCasa('muros_puerta_ventana');
  await abrirSimulador(page, { guia: true, estado: casa.estado, progreso: { ...casa.progreso, plano: planoCon(), obra: { v: 1, medidas: { ancho: 12, largo: 9 } } } });
  await esperarObra(page, o => o.guiaActiva && o.materiales);
  await page.locator('.ob-paso[data-etapa="cierre"]').click();
  await page.click('#confirma-si');                                // salta lo que falta antes del cierre
  await expect(page.locator('#ob-cierre')).toBeVisible();
  await esperarObra(page, o => o.recorrido);
  await expect(page.locator('#ob-criterios li')).not.toHaveCount(0);
  await expect(page.locator('#ob-criterios [data-criterio="muros"]')).toBeVisible();
  await expect(page.locator('#ob-criterios [data-criterio="cimentacion"]')).toContainText('zanjas');
  await expect(page.locator('body')).toHaveClass(/ob-render/);
  await page.screenshot({ path: '/tmp/obra_g11_cierre.png' });
  const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.click('#ob-captura')]);
  expect(descarga.suggestedFilename()).toMatch(/^mi-casa-steam-\d{4}-\d{2}-\d{2}\.png$/);
  await page.click('#ob-cerrar-obra');
  await esperarObra(page, o => o.obra.cierre !== null);
  await page.locator('#ob-cierre .ob-btn.fantasma', { hasText: 'Seguir construyendo' }).click();
  await esperarObra(page, o => !o.recorrido);
  await expect(page.locator('body')).not.toHaveClass(/ob-render/);
});

test('G12 · con la guía apagada (pruebas anteriores, vista del maestro) nada de esto aparece', async ({ page }) => {
  await abrirSimulador(page);
  const o = await obra(page);
  expect(o.guiaActiva).toBe(false);
  await expect(page.locator('#ob-guia')).toHaveCount(0);
  await expect(page.locator('#ob-suelo')).toHaveCount(0);
});
