// Tutorial del simulador: la flecha amarilla que señala lo que se explica era muy pequeña y se pasaba por alto.
// Se comprueba, en cada paso que tiene un elemento señalado, que la flecha es grande, está dentro de la pantalla,
// centrada sobre el elemento, pegada a él y sin taparse con el cuadro de texto. La API se simula (tests/helpers.js).
import { test, expect } from '@playwright/test';
import { abrirSimulador } from './helpers.js';

test.describe.configure({ timeout: 120_000 });

// Mismos elementos señalados que steps[] de src/scripts/tutorial.js (el paso 2 señala todo el lienzo: no lleva flecha útil).
const OBJETIVOS = [null, 'c', 'cat-header', 'btnWall', 'cat-puerta', 'tip', 'btnEntregar'];

const medir = (page, idObjetivo) => page.evaluate(id => {
  const r = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const a = document.getElementById('tut-arrow');
  const o = id ? document.getElementById(id) : null;
  return {
    visible: !!a && getComputedStyle(a).display !== 'none',
    flecha: a ? r(a) : null,
    objetivo: o ? r(o) : null,
    caja: r(document.getElementById('tut-box')),
    ventana: { w: innerWidth, h: innerHeight },
  };
}, idObjetivo);

test('T1 · la flecha del tutorial es grande, visible, centrada y pegada al elemento señalado en cada paso', async ({ page }) => {
  const reg = await abrirSimulador(page);
  await page.evaluate(() => window.startTutorial());                 // lo mismo que hace el botón «Ayuda»
  await expect(page.locator('#tut-box')).toBeVisible();
  let conFlecha = 0;
  for (let paso = 0; paso < OBJETIVOS.length; paso++) {
    await expect(page.locator('#tut-box')).toContainText(`Paso ${paso + 1} de ${OBJETIVOS.length}`);
    await page.waitForTimeout(450);                                   // la flecha se anima 0,3 s al cambiar de posición
    const id = OBJETIVOS[paso];
    if (id && id !== 'c') {
      const m = await medir(page, id);
      if (m.objetivo && m.visible) {
        conFlecha++;
        const f = m.flecha, o = m.objetivo, msg = `paso ${paso + 1} (${id})`;
        expect(f.h, msg + ' alto').toBeGreaterThanOrEqual(60);        // antes: glifo de 40 px (~46 px de alto)
        expect(f.w, msg + ' ancho').toBeGreaterThanOrEqual(44);
        expect(f.l, msg + ' dentro').toBeGreaterThanOrEqual(0);
        expect(f.t, msg + ' dentro').toBeGreaterThanOrEqual(0);
        expect(f.r, msg + ' dentro').toBeLessThanOrEqual(m.ventana.w);
        expect(f.b, msg + ' dentro').toBeLessThanOrEqual(m.ventana.h);
        expect(Math.abs((f.l + f.r) / 2 - (o.l + o.r) / 2), msg + ' centrada').toBeLessThanOrEqual(3);
        const hueco = f.t >= o.b ? f.t - o.b : o.t - f.b;             // flecha debajo (⬆) o encima (⬇) del elemento
        expect(hueco, msg + ' pegada').toBeGreaterThanOrEqual(0);
        expect(hueco, msg + ' pegada').toBeLessThanOrEqual(24);
        const c = m.caja, solapa = f.l < c.r && f.r > c.l && f.t < c.b && f.b > c.t;
        expect(solapa, msg + ' no tapa el cuadro de texto').toBe(false);
      }
    }
    if (paso < OBJETIVOS.length - 1) await page.click('#tut-next');
  }
  expect(conFlecha, 'pasos con flecha comprobados').toBeGreaterThanOrEqual(4);
  expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
});

test('T2 · el tutorial sigue funcionando: Anterior/Siguiente/Omitir y se marca como completado', async ({ page }) => {
  const reg = await abrirSimulador(page);
  await page.evaluate(() => window.startTutorial());                 // lo mismo que hace el botón «Ayuda»
  await expect(page.locator('#tut-box')).toContainText('Paso 1 de 7');
  await page.click('#tut-next'); await page.click('#tut-next');
  await expect(page.locator('#tut-box')).toContainText('Paso 3 de 7');
  await page.click('#tut-prev');
  await expect(page.locator('#tut-box')).toContainText('Paso 2 de 7');
  await page.click('#tut-skip');
  await expect(page.locator('#tut-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('tutorial_completado_anon'))).toBe('true');
  expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
});

// T3 · el paso 2 («Cámara») señala todo el lienzo: su flecha se dibujaba debajo de él, fuera de la pantalla. En 3 tamaños de ventana,
// la flecha del paso 2 debe verse y quedar dentro de la ventana sin taparse con el cuadro de texto, y la de cualquier otro paso no debe salirse.
// (Que la flecha no tape el cuadro en ningún paso, a los 3 tamaños, lo comprueba T4; el paso 4 a 800 px, T5.)
const OBJETIVOS_T3 = [null, 'c', 'cat-header', 'btnWall', 'cat-puerta', 'tip', 'btnEntregar'];
for (const [ancho, alto] of [[1280, 720], [1024, 768], [800, 600]]) {
  test(`T3 · la flecha del paso 2 (Cámara) se ve dentro de la pantalla y ninguna otra se sale (${ancho}×${alto})`, async ({ page }) => {
    const reg = await abrirSimulador(page);
    await page.setViewportSize({ width: ancho, height: alto });
    await page.evaluate(() => window.startTutorial());
    await expect(page.locator('#tut-box')).toBeVisible();
    for (let paso = 0; paso < OBJETIVOS_T3.length; paso++) {
      await expect(page.locator('#tut-box')).toContainText(`Paso ${paso + 1} de ${OBJETIVOS_T3.length}`);
      await page.waitForTimeout(450);                                 // la flecha se anima 0,3 s al cambiar de posición
      const m = await medir(page, OBJETIVOS_T3[paso]);
      const msg = `paso ${paso + 1} (${OBJETIVOS_T3[paso]}) a ${ancho}×${alto}`;
      if (paso === 1) {
        expect(m.visible, msg + ': la flecha del paso 2 se ve').toBe(true);
        expect(m.flecha.h, msg + ' alto').toBeGreaterThanOrEqual(60);
        expect(m.flecha.w, msg + ' ancho').toBeGreaterThanOrEqual(44);
      }
      if (m.visible) {
        const f = m.flecha, c = m.caja;
        expect(f.l, msg + ': dentro (izquierda)').toBeGreaterThanOrEqual(0);
        expect(f.t, msg + ': dentro (arriba)').toBeGreaterThanOrEqual(0);
        expect(f.r, msg + ': dentro (derecha)').toBeLessThanOrEqual(m.ventana.w);
        expect(f.b, msg + ': dentro (abajo)').toBeLessThanOrEqual(m.ventana.h);
        if (paso === 1) expect(f.l < c.r && f.r > c.l && f.t < c.b && f.b > c.t, msg + ': no tapa el cuadro de texto').toBe(false);
      }
      if (paso < OBJETIVOS_T3.length - 1) await page.click('#tut-next');
    }
    expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
  });
}

// T4 · en NINGÚN paso la flecha tapa el cuadro de texto ni se sale de la ventana, y el cuadro tampoco se sale. A 800×600 el paso 6 («Edición») dejaba
// la flecha 35 px encima del cuadro, que va centrado: ahora el cuadro se aparta de la flecha cuando se tocarían.
for (const [ancho, alto] of [[1280, 720], [1024, 768], [800, 600]]) {
  test(`T4 · ninguna flecha tapa el cuadro de texto, y flecha y cuadro quedan dentro de la ventana, en los 7 pasos (${ancho}×${alto})`, async ({ page }) => {
    const reg = await abrirSimulador(page);
    await page.setViewportSize({ width: ancho, height: alto });
    await page.evaluate(() => window.startTutorial());
    await expect(page.locator('#tut-box')).toBeVisible();
    let conFlecha = 0;
    for (let paso = 0; paso < OBJETIVOS_T3.length; paso++) {
      await expect(page.locator('#tut-box')).toContainText(`Paso ${paso + 1} de ${OBJETIVOS_T3.length}`);
      await page.waitForTimeout(450);                                 // flecha y cuadro se animan 0,3 s al cambiar de posición
      const m = await medir(page, OBJETIVOS_T3[paso]);
      const msg = `paso ${paso + 1} (${OBJETIVOS_T3[paso]}) a ${ancho}×${alto}`;
      const c = m.caja;
      expect(c.l, msg + ': cuadro dentro (izquierda)').toBeGreaterThanOrEqual(0);
      expect(c.t, msg + ': cuadro dentro (arriba)').toBeGreaterThanOrEqual(0);
      expect(c.r, msg + ': cuadro dentro (derecha)').toBeLessThanOrEqual(m.ventana.w);
      expect(c.b, msg + ': cuadro dentro (abajo)').toBeLessThanOrEqual(m.ventana.h);
      if (m.visible) {
        conFlecha++;
        const f = m.flecha;
        expect(f.l, msg + ': flecha dentro (izquierda)').toBeGreaterThanOrEqual(0);
        expect(f.t, msg + ': flecha dentro (arriba)').toBeGreaterThanOrEqual(0);
        expect(f.r, msg + ': flecha dentro (derecha)').toBeLessThanOrEqual(m.ventana.w);
        expect(f.b, msg + ': flecha dentro (abajo)').toBeLessThanOrEqual(m.ventana.h);
        expect(f.l < c.r && f.r > c.l && f.t < c.b && f.b > c.t, msg + ': la flecha no tapa el cuadro de texto').toBe(false);
      }
      if (paso < OBJETIVOS_T3.length - 1) await page.click('#tut-next');
    }
    expect(conFlecha, 'pasos con flecha comprobados').toBe(6);
    expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
  });
}

// T5 · paso 4 («Construir Paredes y Pisos»). Con la ventana ancha, la flecha va pegada al botón y centrada sobre él. Si el botón #btnWall queda fuera
// de la ventana —la barra superior desborda—, no hay dónde señalarlo: la flecha se pega al borde derecho, apunta hacia él (→) a su altura, y el
// cuadro avisa de que hay que ampliar la ventana. A 800 px depende de la fuente del sistema (el cuerpo usa «Segoe UI»; en Linux cae a otra y el botón
// queda en x = 806–906, mientras que con otras fuentes cae entre 732 y 820, a veces recortado por el borde): ahí se comprueba la rama que corresponda.
// Con 1024 px o más el botón siempre cabe, y con 640 px siempre queda fuera, sea cual sea la fuente.
for (const [ancho, alto] of [[1280, 720], [1024, 768], [800, 600], [640, 600]]) {
  test(`T5 · paso 4: la flecha señala el botón «Construir Paredes», o el borde por donde queda fuera de la ventana (${ancho}×${alto})`, async ({ page }) => {
    const reg = await abrirSimulador(page);
    await page.setViewportSize({ width: ancho, height: alto });
    await page.evaluate(() => window.startTutorial());
    for (let i = 0; i < 3; i++) await page.click('#tut-next');
    await expect(page.locator('#tut-box')).toContainText('Paso 4 de 7');
    await page.waitForTimeout(450);
    const m = await medir(page, 'btnWall');
    const clase = await page.evaluate(() => document.querySelector('#tut-arrow svg')?.getAttribute('class'));
    const f = m.flecha, o = m.objetivo, c = m.caja;
    expect(m.visible, 'la flecha del paso 4 se ve').toBe(true);
    expect(f.l, 'flecha dentro (izquierda)').toBeGreaterThanOrEqual(0);
    expect(f.t, 'flecha dentro (arriba)').toBeGreaterThanOrEqual(0);
    expect(f.r, 'flecha dentro (derecha)').toBeLessThanOrEqual(m.ventana.w);
    expect(f.b, 'flecha dentro (abajo)').toBeLessThanOrEqual(m.ventana.h);
    expect(f.l < c.r && f.r > c.l && f.t < c.b && f.b > c.t, 'no tapa el cuadro de texto').toBe(false);
    const botonFuera = o.l >= m.ventana.w;
    if (ancho >= 1024) expect(botonFuera, 'con la ventana ancha el botón cabe').toBe(false);
    if (ancho <= 640) expect(botonFuera, 'con la ventana estrecha el botón queda fuera').toBe(true);
    if (!botonFuera) {
      expect(clase, 'flecha hacia arriba bajo el botón').toBe('arriba');
      const centroBoton = (o.l + o.r) / 2, centroFlecha = (f.l + f.r) / 2;
      const cabeCentrada = centroBoton + (f.r - f.l) / 2 <= m.ventana.w - 4;     // tutorial.js limita la flecha a 4 px del borde derecho
      if (cabeCentrada) {
        expect(Math.abs(centroFlecha - centroBoton), 'centrada sobre el botón').toBeLessThanOrEqual(3);
      } else {                                                                    // botón recortado por el borde: la flecha se pega al borde y señala la parte visible
        expect(m.ventana.w - f.r, 'pegada al borde derecho').toBeLessThanOrEqual(5);
        expect(f.l < Math.min(o.r, m.ventana.w) && f.r > o.l, 'señala la parte visible del botón').toBe(true);
      }
      expect(f.t - o.b, 'pegada al botón').toBeGreaterThanOrEqual(0);
      expect(f.t - o.b, 'pegada al botón').toBeLessThanOrEqual(24);
      await expect(page.locator('#tut-nota')).toHaveCount(0);
    } else {
      expect(clase, 'flecha horizontal hacia la derecha').toBe('derecha');
      expect(m.ventana.w - f.r, 'pegada al borde derecho').toBeLessThanOrEqual(16);
      const centroY = (f.t + f.b) / 2;
      expect(centroY, 'a la altura del botón').toBeGreaterThanOrEqual(o.t);
      expect(centroY, 'a la altura del botón').toBeLessThanOrEqual(o.b);
      await expect(page.locator('#tut-nota')).toContainText('fuera de la ventana');
    }
    expect(reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e))).toEqual([]);
  });
}
