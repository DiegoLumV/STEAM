// Losa a la medida del alumno: volumen, mezcla, saldo de material y persistencia.
import { test, expect } from '@playwright/test';
import { abrirSimulador, resumen, instantanea, contarPorTipo } from './helpers.js';

const abrir = (page, opciones = {}) => abrirSimulador(page, { libre: null, ...opciones });
const modal = page => page.evaluate(() => openConcretoModal());
const llenar = async (page, v) => { for (const [k, x] of Object.entries(v)) await page.locator('#' + k).fill(String(x)); };
const losa = async page => (await instantanea(page)).estado.objetos.find(o => o.type === 'concreto_slab_20');

test('L1 la losa toma las medidas elegidas, avisa cuánto falta y se recupera al recargar', async ({ page }) => {
  const reg = await abrir(page);
  await modal(page);
  await llenar(page, { 'inp-losa-largo': 8, 'inp-losa-ancho': 6, 'inp-losa-espesor': 0.15 });
  await expect(page.locator('#losa-volumen')).toContainText('7.2 m³');
  await llenar(page, { 'inp-cemento': 1, 'inp-arena': 1, 'inp-grava': 1, 'inp-agua': 1 });
  await expect(page.locator('#cmat-saldo')).toContainText('faltan 4.2 m³');
  await page.locator('#btn-mezclar').click();
  const l = await losa(page);
  expect([l.w, l.d, l.h, l.area]).toEqual([6, 8, 0.15, 48]);
  await expect(page.locator('#obj-items')).toContainText('Concreto 6×8');
  const snap = await instantanea(page);
  const otra = await page.context().newPage();
  await abrir(otra, { estado: snap.estado, progreso: snap.progreso });
  await expect.poll(async () => (await losa(otra))?.w).toBe(6);
  const l2 = await losa(otra);
  expect([l2.w, l2.d, l2.h]).toEqual([6, 8, 0.15]);
  expect(reg.errores).toEqual([]);
});

test('L2 una medida imposible se explica y no se recorta en silencio', async ({ page }) => {
  await abrir(page);
  await modal(page);
  await llenar(page, { 'inp-losa-largo': 25, 'inp-cemento': 1, 'inp-arena': 1, 'inp-grava': 1, 'inp-agua': 1 });
  await expect(page.locator('#losa-error')).toContainText('entre 1 y 20 m');
  await page.locator('#btn-mezclar').click();
  expect(contarPorTipo((await resumen(page)).objetos).concreto_slab_20).toBeUndefined();
});

test('L3 en modo guiado la mezcla correcta cambia con la losa elegida', async ({ page }) => {
  await abrirSimulador(page);
  await modal(page);
  await llenar(page, { 'inp-losa-largo': 10, 'inp-losa-ancho': 6, 'inp-losa-espesor': 0.1 });
  await llenar(page, { 'inp-cemento': 13.33, 'inp-arena': 26.67, 'inp-grava': 40, 'inp-agua': 8 });
  await page.locator('#btn-mezclar').click();
  await expect(page.locator('#cmat-error')).toContainText('para 6 m³ de losa van 1 m³');
  await llenar(page, { 'inp-cemento': 1, 'inp-arena': 2, 'inp-grava': 3, 'inp-agua': 0.6 });
  await page.locator('#btn-mezclar').click();
  expect(contarPorTipo((await resumen(page)).objetos).concreto_slab_20).toBe(1);
});
