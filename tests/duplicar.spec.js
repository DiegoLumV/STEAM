// «Colocados» → botón ⧉ (duplicar). Reporte: «hay elementos que sí permiten duplicarse y otros no».
// Revisión: se duplican block, madera, lámina, foco, puerta, ventana, vitropiso, techo y paredes sin hueco. NO se duplican, por regla o
// por límite técnico: la lámpara (solo se permite una), las paredes con hueco de puerta/ventana (la copia reconstruye la cuadrícula
// completa y no reproduce el hueco) y el concreto 20×20 (tiene su propio botón de eliminar). Antes esos casos no mostraban nada y no
// explicaban por qué; ahora el botón aparece atenuado con el motivo y, al pulsarlo, el aviso lo explica. La API se simula.
import { test, expect } from '@playwright/test';
import { leerCasa, abrirSimulador } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const errores = reg => reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e));
const abrir = async (page, casa) => { const c = leerCasa(casa); return abrirSimulador(page, { estado: c.estado, progreso: c.progreso }); };
const cuantos = page => page.evaluate(() => window.__steamTest.resumenEscena().objetos.length);
const lamparas = page => page.evaluate(() => window.__steamTest.resumenEscena().objetos.filter(o => o.type === 'lampara').length);
const fila = (page, id) => page.locator(`.obj-item[onclick="selectFromList(${id})"]`);
const boton = (page, id) => fila(page, id).locator('.obj-clone-hint');
const avisoTexto = page => page.evaluate(() => document.getElementById('locked-toast')?.textContent || '');
const limpiarAviso = page => page.evaluate(() => { const t = document.getElementById('locked-toast'); if (t) t.textContent = ''; });
const pulsar = async (page, id) => { await fila(page, id).hover(); await boton(page, id).click(); await page.waitForTimeout(150); };
const tipos = page => page.evaluate(() => window.__steamTest.resumenEscena().objetos);

test('D1 · lo que SÍ se duplica: block, madera, lámina, vitropiso, techo, puerta, ventana y pared sin hueco', async ({ page }) => {
  const reg = await abrir(page, 'bloques_con_cortes');
  for (const t of await tipos(page)) {
    await expect(boton(page, t.id), t.type).toHaveText('⧉');
    await expect(boton(page, t.id), t.type).not.toHaveClass(/obj-clone-off/);
    const antes = await cuantos(page); await pulsar(page, t.id);
    expect(await cuantos(page), t.type).toBe(antes + 1);
  }
  for (const casa of ['pisos_vitropiso', 'techos_cuatro_formas']) {
    await abrir(page, casa);
    const t = (await tipos(page))[0];
    await expect(boton(page, t.id), t.type).not.toHaveClass(/obj-clone-off/);
    const antes = await cuantos(page); await pulsar(page, t.id);
    expect(await cuantos(page), t.type).toBe(antes + 1);
  }
  await abrir(page, 'muros_puerta_ventana');
  for (const t of (await tipos(page)).filter(x => ['puerta', 'ventana', 'wall_lamina'].includes(x.type) || x.id === 7)) {
    await expect(boton(page, t.id), t.type).not.toHaveClass(/obj-clone-off/);
    const antes = await cuantos(page); await pulsar(page, t.id);
    expect(await cuantos(page), t.type).toBe(antes + 1);
  }
  expect(errores(reg)).toEqual([]);
});

test('D2 · pared con hueco de puerta o de ventana: el botón se ve atenuado, dice por qué y no duplica', async ({ page }) => {
  const reg = await abrir(page, 'muros_puerta_ventana');
  const antes = await cuantos(page);
  for (const [id, motivo] of [[1, /puerta/i], [3, /ventana/i]]) {
    await expect(boton(page, id)).toHaveCount(1);
    await expect(boton(page, id)).toHaveClass(/obj-clone-off/);
    const titulo = await boton(page, id).getAttribute('title');
    expect(titulo).toMatch(/no se puede duplicar/i);
    expect(titulo).toMatch(motivo);
    await limpiarAviso(page); await pulsar(page, id);
    expect(await avisoTexto(page)).toMatch(/no se pueden duplicar/i);
    expect(await cuantos(page)).toBe(antes);
  }
  expect(errores(reg)).toEqual([]);
});

test('D3 · lámpara: solo se permite una; el botón se ve atenuado con el motivo y ni por el botón ni por código se crea una segunda', async ({ page }) => {
  const reg = await abrir(page, 'lampara_exterior');
  const id = (await tipos(page)).find(x => x.type === 'lampara').id;
  await expect(boton(page, id)).toHaveClass(/obj-clone-off/);
  const titulo = await boton(page, id).getAttribute('title');
  expect(titulo).toMatch(/no se puede duplicar/i);
  expect(titulo).toMatch(/una l[aá]mpara/i);
  await limpiarAviso(page); await pulsar(page, id);
  expect(await avisoTexto(page)).toMatch(/solo se permite una l[aá]mpara/i);
  expect(await lamparas(page)).toBe(1);
  await page.evaluate(i => window.cloneObj(i), id);                                  // también directo: sin segunda lámpara
  expect(await lamparas(page)).toBe(1);
  await page.evaluate(() => window.addObjIfAllowed('lampara'));                      // y desde el catálogo (comportamiento existente)
  expect(await lamparas(page)).toBe(1);
  expect(errores(reg)).toEqual([]);
});

test('D4 · concreto 20×20 conserva su botón de eliminar (no se duplica) y no muestra ⧉', async ({ page }) => {
  const reg = await abrir(page, 'sin_excavacion_antigua');
  const id = (await tipos(page)).find(x => x.type === 'concreto_slab_20').id;
  await expect(boton(page, id)).toHaveText('🗑');
  await expect(boton(page, id)).toHaveAttribute('title', /Eliminar concreto/);
  expect(errores(reg)).toEqual([]);
});

test('D5 · foco desde el catálogo se duplica y se puede duplicar varias veces', async ({ page }) => {
  const reg = await abrir(page, 'vacia');
  await page.evaluate(() => window.addObjIfAllowed('foco'));
  const id = (await tipos(page))[0].id;
  await expect(boton(page, id)).not.toHaveClass(/obj-clone-off/);
  await pulsar(page, id); await pulsar(page, id);
  expect(await cuantos(page)).toBe(3);
  expect(errores(reg)).toEqual([]);
});
