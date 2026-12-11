// Bloque C · Bug 3 (7 dic 2026): el modo teórico (lecciones) no citaba ninguna fuente.
// Cada una de las 36 lecciones (6 módulos × 6) debe terminar con una sección «Referencias» de 2 a 4 fuentes identificables
// (norma, manual o libro), colocada después del último paso y antes del pie de navegación.
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const MODULOS = ['intro', 'math', 'science', 'engineering', 'tech', 'arts'];

async function abrirLearn(page) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const token = `x.${b64({ id: 7, nombre_completo: 'Ana Prueba', rol_nombre: 'alumno', email: 'e@x.test' })}.y`;
  await page.addInitScript(t => { if (!sessionStorage.getItem('__s')) { sessionStorage.setItem('__s', '1'); localStorage.setItem('token', t); } }, token);
  await page.route('**/api/**', async route => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/progreso-modulos') return json(route, route.request().method() === 'PUT' ? { message: 'ok' } : { completed: { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] } });
    if (p === '/api/entrega') return json(route, { entregado: false });
    if (p === '/api/auth/me') return json(route, { user: { id: 7, nombre_completo: 'Ana Prueba', email: 'e@x.test', rol_nombre: 'alumno' } });
    return json(route, {});
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/learn.html');
  await page.waitForFunction(() => typeof progresoListo === 'undefined' || progresoListo === true, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  return { errores };
}

/** Para cada lección del módulo: renderiza su HTML con la función real de la página y describe la sección de referencias. */
const inspeccionar = (page, modulo) => page.evaluate(m => {
  const salida = [];
  for (const n of Object.keys(lessons[m]).filter(k => /^\d+$/.test(k)).map(Number)) {
    const caja = document.createElement('div');
    caja.innerHTML = buildLessonHTML(m, n);
    const sec = caja.querySelector('section.lesson-referencias');
    const items = sec ? [...sec.querySelectorAll('ol > li')].map(li => li.textContent.trim()) : [];
    const hijos = [...caja.querySelector('.lesson-container').children];
    const iSec = sec ? hijos.indexOf(sec) : -1;
    const iUltimoPaso = hijos.map(h => h.classList.contains('lesson-step')).lastIndexOf(true);
    const iPie = hijos.findIndex(h => h.classList.contains('lesson-nav-footer'));
    salida.push({ n, hay: !!sec, titulo: sec?.querySelector('h2')?.textContent.trim() || '', items, despuesDelUltimoPaso: iSec > iUltimoPaso, antesDelPie: iSec !== -1 && iSec < iPie });
  }
  return salida;
}, modulo);

// Una fuente identificable: norma/código (NMX, NOM, NSR, ACI, ASTM, ISO, ANSI, ASHRAE, NTC) o autor + año/edición.
const FUENTE = /(NMX-|NOM-|NSR-10|ACI \d|ASTM [A-Z]\d|ISO(\/IEC)? \d|ANSI A\d|ASHRAE|Normas Técnicas|\b(19|20)\d{2}\b|Limusa|Cengage|INTEMAC|docs\.arduino\.cc|home-assistant\.io)/;

for (const modulo of MODULOS) {
  test(`B3 · módulo «${modulo}»: cada lección termina con «Referencias» (2 a 4 fuentes identificables)`, async ({ page }) => {
    await abrirLearn(page);
    const lecciones = await inspeccionar(page, modulo);
    expect(lecciones.map(l => l.n)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const l of lecciones) {
      const donde = `${modulo} · lección ${l.n}`;
      expect(l.hay, `${donde}: falta la sección de referencias`).toBe(true);
      expect(l.titulo, donde).toMatch(/^(Referencias|Fuentes)/);
      expect(l.items.length, `${donde}: ${l.items.length} fuentes`).toBeGreaterThanOrEqual(2);
      expect(l.items.length, `${donde}: demasiadas fuentes`).toBeLessThanOrEqual(4);
      expect(new Set(l.items).size, `${donde}: fuentes repetidas`).toBe(l.items.length);
      for (const it of l.items) {
        expect(it.length, `${donde}: «${it}» muy corta`).toBeGreaterThan(30);
        expect(it, `${donde}: «${it}» no se identifica`).toMatch(FUENTE);
        expect(it, `${donde}: texto roto`).not.toMatch(/undefined|\[object|null/);
      }
      expect(l.despuesDelUltimoPaso, `${donde}: va después del último paso`).toBe(true);
      expect(l.antesDelPie, `${donde}: va antes del pie de navegación`).toBe(true);
    }
  });
}

test('B3 · al abrir una lección en pantalla se ve «Referencias» al final, legible', async ({ page }) => {
  const { errores } = await abrirLearn(page);
  await page.evaluate(() => openLesson('intro', 1));
  const sec = page.locator('#modalBody section.lesson-referencias');
  await expect(sec).toHaveCount(1);
  await sec.scrollIntoViewIfNeeded();
  await expect(sec.locator('h2')).toBeVisible();
  expect(await sec.locator('ol > li').count()).toBeGreaterThanOrEqual(2);
  const t = await sec.locator('ol > li').first().evaluate(e => parseFloat(getComputedStyle(e).fontSize));
  expect(t, 'tamaño de letra legible (≥ 12 px)').toBeGreaterThanOrEqual(12);
  if (CAPTURAS) { fs.mkdirSync(CAPTURAS, { recursive: true }); await page.locator('.modal-content').screenshot({ path: path.join(CAPTURAS, 'bug3_referencias.png') }); }
  expect(errores).toEqual([]);
});

test('B3 · al cambiar de lección la sección corresponde a esa lección (no se arrastra la anterior)', async ({ page }) => {
  await abrirLearn(page);
  const textos = await page.evaluate(() => {
    const caja = (m, n) => { const d = document.createElement('div'); d.innerHTML = buildLessonHTML(m, n); return [...d.querySelectorAll('section.lesson-referencias li')].map(li => li.textContent.trim()).join('|'); };
    return { concreto: caja('science', 1), colado: caja('science', 4), domotica: caja('tech', 1), color: caja('arts', 2) };
  });
  expect(textos.concreto).not.toBe(textos.colado);
  expect(textos.domotica).not.toBe(textos.color);
  expect(textos.concreto).toMatch(/NMX|ACI|ASTM|Kosmatka|Neville/);
  expect(textos.domotica).toMatch(/Domótica|ISO\/IEC|KNX|Arduino|Home Assistant/);
  expect(textos.color).toMatch(/Itten|Heller|Albers/);
});
