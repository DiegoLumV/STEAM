// Forma de los techos (18 dic): los dos faldones de «dos aguas» suben hacia la cumbrera (antes formaban una V invertida / valle)
// y las mallas sólidas de «cuatro aguas», «una agua» y los frontones tienen normales válidas (antes salían negras o borrosas).
// Se lee con el gancho de solo lectura window.__steamTest.datosMalla(prefijo).
import { test, expect } from '@playwright/test';
import { abrirSimulador, leerCasa } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const DOS_AGUAS = 2, CUATRO_AGUAS = 3, UNA_AGUA = 4;
const malla = (page, prefijo) => page.evaluate(p => window.__steamTest.datosMalla(p), prefijo);
const masAlta = esq => esq.reduce((a, b) => (b.y > a.y ? b : a));
const masBaja = esq => esq.reduce((a, b) => (b.y < a.y ? b : a));

test('R-O1 dos aguas: el faldón izquierdo sube hacia el centro y el derecho baja hacia afuera (cumbrera arriba, no valle)', async ({ page }) => {
  const reg = await abrirSimulador(page, leerCasa('techos_cuatro_formas'));
  const izq = await malla(page, `roof_sl_l_${DOS_AGUAS}`);
  const der = await malla(page, `roof_sl_r_${DOS_AGUAS}`);
  expect(izq, 'faldón izquierdo').not.toBeNull();
  expect(der, 'faldón derecho').not.toBeNull();
  // Faldón izquierdo: su esquina más alta está más cerca del centro (x mayor) que la más baja.
  expect(masAlta(izq.esquinas).x).toBeGreaterThan(masBaja(izq.esquinas).x + 0.5);
  // Faldón derecho: al revés.
  expect(masAlta(der.esquinas).x).toBeLessThan(masBaja(der.esquinas).x - 0.5);
  // Los dos faldones se juntan arriba: sus puntos más altos coinciden en x (la cumbrera) y en altura.
  expect(Math.abs(masAlta(izq.esquinas).x - masAlta(der.esquinas).x)).toBeLessThan(0.5);
  expect(Math.abs(masAlta(izq.esquinas).y - masAlta(der.esquinas).y)).toBeLessThan(0.05);
  expect(reg.errores).toEqual([]);
});

test('R-O2 cuatro aguas y una agua: las mallas sólidas tienen normales válidas (se iluminan, no salen negras)', async ({ page }) => {
  await abrirSimulador(page, leerCasa('techos_cuatro_formas'));
  const cuatro = await malla(page, `roof_hip_${CUATRO_AGUAS}`);
  expect(cuatro, 'malla de cuatro aguas').not.toBeNull();
  expect(cuatro.normales.total).toBeGreaterThan(0);
  expect(cuatro.normales.nulas).toBe(0);
  const lateral = await malla(page, `roof_sw_l_${UNA_AGUA}`);
  expect(lateral, 'lateral de una agua').not.toBeNull();
  expect(lateral.normales.nulas).toBe(0);
  for (const lado of ['f', 'b']) {
    const fronton = await malla(page, `roof_gw_${lado}_${DOS_AGUAS}`);
    expect(fronton, `frontón ${lado} de dos aguas`).not.toBeNull();
    expect(fronton.normales.nulas).toBe(0);
  }
});

test('R-O3 una agua: la losa sube hacia la pared trasera (donde está el muro alto) y tiene pendiente real', async ({ page }) => {
  await abrirSimulador(page, leerCasa('techos_cuatro_formas'));
  const losa = await malla(page, `roof_shed_${UNA_AGUA}`);
  const muro = await malla(page, `roof_sw_b_${UNA_AGUA}`);
  expect(losa, 'losa de una agua').not.toBeNull();
  expect(muro, 'muro trasero').not.toBeNull();
  const alta = masAlta(losa.esquinas), baja = masBaja(losa.esquinas);
  expect(alta.y - baja.y).toBeGreaterThan(0.8);
  const zMuro = muro.esquinas.reduce((a, c) => a + c.z, 0) / muro.esquinas.length;
  expect(Math.abs(alta.z - zMuro)).toBeLessThan(Math.abs(baja.z - zMuro)); // el lado alto de la losa es el del muro trasero
});
