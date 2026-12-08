// Bloque A del PDF de testers (7 dic 2026): 4 bugs visuales rápidos.
//   Bug 2   Panel superior del objetivo (cuadro rosa/morado) con el texto apretado contra los bordes
//   Bug 13  Mapa de lecciones: el número del círculo se confundía (poco contraste en completada / en curso / bloqueada)
//   Bug 23  «Topografía : Planos e inclinaciones» (espacio antes de los dos puntos)
//   Bug 24  Aviso «Lección N desbloqueada» con dos candados
// La API se simula (sin base de datos ni backend). No toca la lógica del simulador (F0–F6a): solo mide estilos y textos.
// Con CAPTURAS_DIR=/ruta guarda capturas (antes/después) de cada bug.
import { test, expect } from '@playwright/test';
import { leerCasa, abrirSimulador } from './helpers.js';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const captura = async (page, nombre, opciones = {}) => { if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${nombre}.png`, ...opciones }); };

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });

/** learn.html con sesión sembrada y progreso simulado (`completed`: lecciones completadas por módulo). */
async function abrirLearn(page, completed = { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] }) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const token = `x.${b64({ id: 7, nombre_completo: 'Ana Prueba', rol_nombre: 'alumno', email: 'e@x.test' })}.y`;
  await page.addInitScript(t => { if (!sessionStorage.getItem('__s')) { sessionStorage.setItem('__s', '1'); localStorage.setItem('token', t); } }, token);
  await page.route('**/api/**', async route => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/progreso-modulos') return json(route, route.request().method() === 'PUT' ? { message: 'ok' } : { completed });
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

/* ═════════════════ BUG 2 · panel superior (objetivo) con espacio uniforme ═════════════════ */
const medirPanel = page => page.evaluate(() => {
  const badge = document.getElementById('objetivo-badge');
  const cs = getComputedStyle(badge);
  const b = badge.getBoundingClientRect();
  const rango = document.createRange(); rango.selectNodeContents(badge);
  const rs = [...rango.getClientRects()].filter(q => q.width > 0);
  const izq = Math.min(...rs.map(q => q.left)), der = Math.max(...rs.map(q => q.right));
  const arr = Math.min(...rs.map(q => q.top)), aba = Math.max(...rs.map(q => q.bottom));
  return {
    padArriba: parseFloat(cs.paddingTop), padAbajo: parseFloat(cs.paddingBottom), padIzq: parseFloat(cs.paddingLeft), padDer: parseFloat(cs.paddingRight),
    alineacion: cs.textAlign,
    huecoIzq: izq - b.left, huecoDer: b.right - der, huecoArr: arr - b.top, huecoAba: b.bottom - aba,
    recortado: badge.scrollHeight > badge.clientHeight + 1 || badge.scrollWidth > badge.clientWidth + 1,
    ancho: b.width,
  };
});

for (const [ancho, alto] of [[1280, 720], [1024, 768]]) {
  test(`A2 · el texto del objetivo tiene espacio uniforme, no toca los bordes y está centrado (${ancho}×${alto})`, async ({ page }) => {
    const c = leerCasa('bloques_con_cortes');
    await abrirSimulador(page, { estado: c.estado, progreso: c.progreso });
    await page.setViewportSize({ width: ancho, height: alto });
    await expect(page.locator('#objetivo-badge')).toBeVisible();
    await page.waitForTimeout(400);
    const m = await medirPanel(page);
    if (ancho === 1280) await captura(page, 'A2_panel_objetivo', { clip: { x: 0, y: 0, width: 1280, height: 160 } });

    expect(m.padArriba, 'relleno superior ≥ 8 px').toBeGreaterThanOrEqual(8);
    expect(m.padAbajo, 'relleno inferior ≥ 8 px').toBeGreaterThanOrEqual(8);
    expect(m.padIzq, 'relleno izquierdo ≥ 16 px').toBeGreaterThanOrEqual(16);
    expect(m.padDer, 'relleno derecho ≥ 16 px').toBeGreaterThanOrEqual(16);
    expect(m.alineacion, 'texto centrado').toBe('center');
    expect(m.huecoArr, 'el texto no toca el borde de arriba').toBeGreaterThanOrEqual(7);
    expect(m.huecoAba, 'el texto no toca el borde de abajo').toBeGreaterThanOrEqual(7);
    expect(m.huecoIzq, 'el texto no toca el borde izquierdo').toBeGreaterThanOrEqual(15);
    expect(m.huecoDer, 'el texto no toca el borde derecho').toBeGreaterThanOrEqual(15);
    expect(Math.abs(m.huecoIzq - m.huecoDer), 'centrado horizontal (±6 px)').toBeLessThanOrEqual(6);
    expect(Math.abs(m.huecoArr - m.huecoAba), 'centrado vertical (±3 px)').toBeLessThanOrEqual(3);
    expect(m.recortado, 'el texto no queda recortado').toBe(false);
  });
}

/* ═════════════════ BUG 13 · números del mapa de lecciones legibles (contraste) ═════════════════ */
const MODULOS = ['intro', 'math', 'science', 'engineering', 'tech', 'arts'];
// Fórmula WCAG 2.x
const luminancia = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number);

test('A13 · el número y la etiqueta de cada círculo tienen contraste ≥ 4.5:1 en los 3 estados (completada, en curso, bloqueada) de los 6 módulos', async ({ page }) => {
  // lección 1 completada → la 2 queda «en curso» (next-up) y de la 3 en adelante «bloqueadas»
  await abrirLearn(page, Object.fromEntries(MODULOS.map(m => [m, [1]])));
  const lecturas = await page.evaluate(() => {
    const salida = [];
    for (const modulo of ['intro', 'math', 'science', 'engineering', 'tech', 'arts']) {
      for (const [lec, estado] of [[1, 'completada'], [2, 'en curso'], [3, 'bloqueada'], [6, 'bloqueada']]) {
        const cubo = document.querySelector(`.lesson-cube[data-module="${modulo}"][data-lesson="${lec}"]`);
        const num = cubo.querySelector('.lesson-num');
        const etiqueta = cubo.querySelector('.lesson-label');
        salida.push({
          modulo, lec, estado, clases: cubo.className,
          fondo: getComputedStyle(cubo).backgroundColor,
          numero: getComputedStyle(num).color,
          etiqueta: etiqueta ? getComputedStyle(etiqueta).color : null,
        });
      }
    }
    return salida;
  });
  await captura(page, 'A13_mapa_estados', { clip: { x: 0, y: 130, width: 1440, height: 560 } });

  const fallos = [];
  for (const l of lecturas) {
    const cn = contraste(rgb(l.numero), rgb(l.fondo));
    if (cn < 4.5) fallos.push(`${l.modulo} lección ${l.lec} (${l.estado}): número ${l.numero} sobre ${l.fondo} = ${cn.toFixed(2)}:1`);
    if (l.etiqueta) {
      const ce = contraste(rgb(l.etiqueta), rgb(l.fondo));
      if (ce < 4.5) fallos.push(`${l.modulo} lección ${l.lec} (${l.estado}): etiqueta ${l.etiqueta} sobre ${l.fondo} = ${ce.toFixed(2)}:1`);
    }
  }
  expect(fallos, 'combinaciones con poco contraste').toEqual([]);
  // los 3 estados se distinguen entre sí por el fondo del círculo (no solo por el color del número)
  const fondos = new Set(lecturas.filter(l => l.modulo === 'math' && l.lec <= 3).map(l => l.fondo));
  expect(fondos.size, 'completada, en curso y bloqueada no se ven igual').toBe(3);
});

/* ═════════════════ BUG 23 · «Topografía: Planos e inclinaciones» ═════════════════ */
test('A23 · el título de la lección 4 del módulo 1 dice «Topografía: Planos e inclinaciones» (sin espacio antes de los dos puntos)', async ({ page }) => {
  await abrirLearn(page, { intro: [1, 2, 3], math: [], science: [], engineering: [], tech: [], arts: [] });
  const subtitulo = page.locator('.lesson-cube[data-module="intro"][data-lesson="4"]').locator('xpath=following-sibling::*[1]').locator('.sub-title');
  await subtitulo.scrollIntoViewIfNeeded();
  await captura(page, 'A23_titulo_leccion');
  await expect(subtitulo).toHaveText('Topografía: Planos e inclinaciones');
  const fuente = await (await page.request.get('/learn.html')).text();
  expect(fuente, 'el HTML ya no trae «Topografía :» ni «Topografia :»').not.toMatch(/Topograf[ií]a\s+:/);

  await page.locator('.lesson-cube[data-module="intro"][data-lesson="4"]').click({ force: true });
  await expect(page.locator('#modalBody')).toContainText('Topografía: Planos e inclinaciones');
  const modal = await page.locator('#lessonModal').innerText();
  expect(modal).not.toMatch(/Topograf[ií]a\s+:/);
});

/* ═════════════════ BUG 24 · un solo candado en el aviso de lección ═════════════════ */
const CANDADOS = /[\u{1F512}\u{1F513}\u{1F510}\u{1F511}]/gu;   // 🔒 🔓 🔐 🔑
const candadosEnAviso = page => page.locator('#unlockToast').evaluate(el => el.innerText);

test('A24 · al completar una lección, el aviso «Lección 2 desbloqueada» muestra un solo candado', async ({ page }) => {
  await abrirLearn(page);
  await page.locator('.lesson-cube[data-module="intro"][data-lesson="1"]').click({ force: true });
  await expect(page.locator('#modalBody .hero-badge')).toContainText('Lección 01');
  await page.evaluate(() => { const mc = document.querySelector('#lessonModal .modal-content'); mc.scrollTop = mc.scrollHeight; });
  await expect(page.locator('#chkLeccion')).toBeEnabled();
  await page.locator('#chkLeccion').check();
  await expect(page.locator('#unlockToast')).toHaveClass(/show/);
  await expect(page.locator('#toastMsg')).toContainText('Lección 2 desbloqueada');
  await page.waitForTimeout(500);   // que termine la animación de entrada
  const texto = await candadosEnAviso(page);
  await captura(page, 'A24_aviso_desbloqueada', { clip: { x: 0, y: 0, width: 1440, height: 900 } });
  expect((texto.match(CANDADOS) || []).length, `un solo candado en «${texto.replace(/\s+/g, ' ')}»`).toBe(1);
});

test('A24 · al pulsar una lección con candado, el aviso «Completa la lección anterior primero» muestra un solo candado', async ({ page }) => {
  await abrirLearn(page);
  await page.locator('.lesson-cube[data-module="intro"][data-lesson="3"]').click({ force: true });
  await expect(page.locator('#unlockToast')).toHaveClass(/show/);
  await expect(page.locator('#toastMsg')).toContainText('Completa la lección anterior primero');
  const texto = await candadosEnAviso(page);
  expect((texto.match(CANDADOS) || []).length, `un solo candado en «${texto.replace(/\s+/g, ' ')}»`).toBe(1);
});
