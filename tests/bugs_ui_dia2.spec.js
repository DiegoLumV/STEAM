// Día 2 · cuatro errores de interfaz (tarea 3 del 1-dic-2026)
//  U1 · el botón «Plano» se encimaba con el título «Colocados» (ambos fijos arriba a la derecha)
//  U2 · el aviso de Programar decía «Te faltan 0 pared(es)» cuando ya hay 4 o más paredes
//  U3 · los campos de «Calcular Área» aceptaban «e», «+», «-» (type=number lo permite por defecto)
//  U4 · el mango de la «lupa» de cada lección del mapa pasaba por encima del título de la lección
//  U5 · el texto del objetivo (badge morado) se partía en una columna de 77 px, y luego chocaba con el aviso de posición
//  U6 · el botón «Crear Concreto» se llamaba btnStorm (parecía una tormenta): ahora es btnConcreto
//  U7 · los campos de «Crear Concreto» (cemento, arena, grava, agua) aceptaban «e», «+», «-» igual que «Calcular Área» antes del Día 2
// La API se simula (helpers.js); la página de lecciones exige un token en localStorage.
import { test, expect } from '@playwright/test';
import { leerCasa, abrirSimulador } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const errores = reg => reg.errores.filter(e => !/WebSocket connection to 'ws:\/\/localhost/.test(e));
const abrir = async (page, casa, progresoExtra = {}) => {
  const c = leerCasa(casa);
  return abrirSimulador(page, { estado: c.estado, progreso: { ...c.progreso, ...progresoExtra } });
};

// ───────────────────────────── U1 · «Plano» vs «Colocados» ─────────────────────────────
for (const [ancho, alto] of [[1280, 720], [1024, 768], [800, 600]]) {
  test(`U1 · «Plano» no tapa el título «Colocados» ni el panel (${ancho}×${alto})`, async ({ page }) => {
    const reg = await abrir(page, 'bloques_con_cortes');
    await page.setViewportSize({ width: ancho, height: alto });
    await expect(page.locator('#objlist')).toBeVisible();
    await expect(page.locator('#btnPlano')).toBeVisible();
    await page.waitForTimeout(300);

    const g = await page.evaluate(() => {
      const caja = sel => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
      const cab = document.getElementById('obj-header');
      const cb = cab.getBoundingClientRect();
      const arriba = document.elementFromPoint(cb.left + cb.width / 2, cb.top + cb.height / 2);
      return {
        plano: caja('#btnPlano'), lista: caja('#objlist'), cab: caja('#obj-header'), cat: caja('#catalog'), barra: caja('#topbar'),
        tituloALaVista: !!arriba && cab.contains(arriba), vw: innerWidth, vh: innerHeight,
      };
    });
    const choca = (a, b) => !(a.r <= b.x || a.x >= b.r || a.b <= b.y || a.y >= b.b);

    expect(choca(g.plano, g.cab), 'el botón Plano no debe tocar la cabecera «Colocados»').toBe(false);
    expect(choca(g.plano, g.lista), 'el botón Plano no debe tocar el panel «Colocados»').toBe(false);
    expect(g.tituloALaVista, 'en el centro de «Colocados» lo que se ve es el propio título').toBe(true);
    expect(choca(g.plano, g.cat), 'el botón Plano no debe tocar el catálogo').toBe(false);
    expect(choca(g.plano, g.barra), 'el botón Plano no debe tocar la barra superior').toBe(false);
    expect(g.plano.x).toBeGreaterThanOrEqual(0);
    expect(g.plano.r).toBeLessThanOrEqual(g.vw);
    expect(g.plano.y).toBeGreaterThanOrEqual(0);
    expect(g.plano.b).toBeLessThanOrEqual(g.vh);
    expect(errores(reg)).toEqual([]);
  });
}

test('U1 · el botón «Plano» sigue abriendo el editor de plano', async ({ page }) => {
  const reg = await abrir(page, 'bloques_con_cortes');
  await page.locator('#btnPlano').click();
  await expect(page.locator('#plano-overlay')).toBeVisible();
  expect(errores(reg)).toEqual([]);
});

// ───────────────────────────── U2 · «Te faltan 0 pared(es)» ─────────────────────────────
const avisoTexto = page => page.evaluate(() => document.getElementById('locked-toast')?.textContent || '');
const limpiarAviso = page => page.evaluate(() => { const t = document.getElementById('locked-toast'); if (t) t.textContent = ''; });

test('U2 · con 4 paredes (fase aún sin actualizar) nunca dice «Te faltan 0» y Programar se abre', async ({ page }) => {
  const reg = await abrir(page, 'muros_puerta_ventana', { buildPhase: 2 });   // 4 paredes, pero la fase guardada es 2
  expect(await page.evaluate(() => window.__steamTest.resumenEscena().objetos.filter(o => /^wall_/.test(o.type)).length)).toBe(4);
  await limpiarAviso(page);
  await page.evaluate(() => window.openProgramar());
  const aviso = await avisoTexto(page);
  expect(aviso).not.toMatch(/Te faltan\s+0\b/);
  expect(aviso).not.toMatch(/Te faltan\s+-/);
  await expect(page.locator('#prog-overlay')).toHaveClass(/open/);
  expect(errores(reg)).toEqual([]);
});

for (const [casa, paredes, faltan] of [['vacia', 0, 4], ['excavacion_con_casa', 1, 3]]) {
  test(`U2 · con ${paredes} pared(es) el aviso sigue diciendo «Te faltan ${faltan} pared(es)»`, async ({ page }) => {
    const reg = await abrir(page, casa, { buildPhase: 2, concretoUnlocked: true, matematicasValidadas: true });
    expect(await page.evaluate(() => window.__steamTest.resumenEscena().objetos.filter(o => /^wall_/.test(o.type)).length)).toBe(paredes);
    await limpiarAviso(page);
    await page.evaluate(() => window.openProgramar());
    expect(await avisoTexto(page)).toContain(`Te faltan ${faltan} pared(es)`);
    await expect(page.locator('#prog-overlay')).not.toHaveClass(/open/);
    expect(errores(reg)).toEqual([]);
  });
}

// Flujo completo del Fix 2 (Día 3): 0 → «Te faltan 4», 2 → «Te faltan 2», 4 y 5 → sin aviso, Programar se abre y la fase se pone al día.
// Las casas parten de la fase guardada 2 (la de después de crear el concreto), que es justo la que se quedaba atrasada.
const casaConParedes = n => {
  if (n === 0) { const c = leerCasa('vacia'); return { estado: c.estado, progreso: { ...c.progreso, buildPhase: 2, concretoUnlocked: true, matematicasValidadas: true } }; }
  const c = leerCasa('muros_puerta_ventana');
  const quitar = n === 2 ? [3, 4, 5, 6] : [];                              // 2 paredes: se quitan la de madera (con sus 2 ventanas) y la de lámina
  const objetos = c.estado.objetos.filter(o => !quitar.includes(o.id));
  if (n === 5) objetos.push({ id: 8, type: 'wall_block', p: [6, 0, 3], r: [0, 1.5708, 0], w: 5, d: 4, wallMode: 'simple' });
  return {
    estado: { ...c.estado, objetos, contador: 9 },
    progreso: { ...c.progreso, buildPhase: 2, ventanas_colocadas: n === 2 ? 0 : c.progreso.ventanas_colocadas },
  };
};

test('U2 · flujo completo: 0 y 2 paredes dicen cuántas faltan; con 4 y 5 no hay aviso, Programar se abre y la fase pasa a 4', async ({ context }) => {
  const casos = [
    { paredes: 0, aviso: 'Te faltan 4 pared(es)', abre: false, fase: 2 },
    { paredes: 2, aviso: 'Te faltan 2 pared(es)', abre: false, fase: 2 },
    { paredes: 4, aviso: null, abre: true, fase: 4 },
    { paredes: 5, aviso: null, abre: true, fase: 4 },
  ];
  for (const caso of casos) {
    const page = await context.newPage();
    const c = casaConParedes(caso.paredes);
    const reg = await abrirSimulador(page, { estado: c.estado, progreso: c.progreso });
    const et = `${caso.paredes} paredes`;
    expect(await page.evaluate(() => window.__steamTest.resumenEscena().paredes), `${et}: paredes en la escena`).toBe(caso.paredes);
    expect(await page.evaluate(() => window.__steamTest.snapshot().progreso.buildPhase), `${et}: fase antes de abrir Programar`).toBe(2);

    await limpiarAviso(page);
    await page.evaluate(() => window.openProgramar());
    const aviso = await avisoTexto(page);
    if (caso.aviso) {
      expect(aviso, `${et}: aviso`).toContain(caso.aviso);
    } else {
      expect(aviso, `${et}: sin aviso de bloqueo`).not.toMatch(/Te faltan|Necesitas construir/);
    }
    if (caso.abre) await expect(page.locator('#prog-overlay'), `${et}: Programar abierto`).toHaveClass(/open/);
    else await expect(page.locator('#prog-overlay'), `${et}: Programar sigue cerrado`).not.toHaveClass(/open/);
    expect(await page.evaluate(() => window.__steamTest.snapshot().progreso.buildPhase), `${et}: fase después de abrir Programar`).toBe(caso.fase);
    expect(errores(reg), `${et}: errores de página`).toEqual([]);
    await page.close();
  }
});

// ───────────────────────────── U3 · «Calcular Área»: solo dígitos y punto ─────────────────────────────
const CAMPOS = ['mat-perimetro', 'mat-area', 'mat-volumen'];
const lectura = (page, id) => page.evaluate(i => { const el = document.getElementById(i); return { valor: el.value, ilegible: el.validity.badInput }; }, id);

for (const id of CAMPOS) {
  test(`U3 · #${id} rechaza «e», «E», «+», «-» y letras; acepta dígitos y punto decimal`, async ({ page }) => {
    const reg = await abrir(page, 'vacia');
    await page.evaluate(() => window.openMatematicasModal());
    const campo = page.locator('#' + id);
    await expect(campo).toBeVisible();

    for (const tecla of ['e', 'E', '+', '-', 'a', 'z', ',']) {
      await campo.fill('');
      await campo.focus();
      await campo.pressSequentially(tecla);
      const l = await lectura(page, id);
      expect(l, `tecla «${tecla}» no debe quedar escrita`).toEqual({ valor: '', ilegible: false });
    }

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('1e5');                       // el 1 y el 5 sí, la «e» no
    expect(await lectura(page, id)).toEqual({ valor: '15', ilegible: false });

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('1.5');
    expect(await lectura(page, id)).toEqual({ valor: '1.5', ilegible: false });

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('1.5.3');                     // un segundo punto no entra
    expect(await lectura(page, id)).toEqual({ valor: '1.53', ilegible: false });

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('400');
    expect(await lectura(page, id)).toEqual({ valor: '400', ilegible: false });
    expect(errores(reg)).toEqual([]);
  });
}

test('U3 · insertar texto de golpe (pegar, arrastrar, IME) «1e5», «-3», «+7» no deja basura; «2.5» sí', async ({ page }) => {
  const reg = await abrir(page, 'vacia');
  await page.evaluate(() => window.openMatematicasModal());
  const campo = page.locator('#mat-area');
  const insertar = async texto => {
    await campo.fill('');
    await campo.focus();
    await page.keyboard.insertText(texto);                      // llega al campo como beforeinput/input de texto, igual que un pegado
  };
  for (const malo of ['1e5', '-3', '+7', 'abc']) {
    await insertar(malo);
    expect(await lectura(page, 'mat-area'), `insertar «${malo}»`).toEqual({ valor: '', ilegible: false });
  }
  await insertar('2.5');
  expect(await lectura(page, 'mat-area')).toEqual({ valor: '2.5', ilegible: false });
  expect(errores(reg)).toEqual([]);
});

test('U3 · la validación de Calcular Área sigue aceptando 80 / 400 / 6000', async ({ page }) => {
  const reg = await abrir(page, 'vacia');
  await page.evaluate(() => window.openMatematicasModal());
  for (const [id, v, u] of [['mat-perimetro', '80', 'm'], ['mat-area', '400', 'm2'], ['mat-volumen', '6000', 'm3']]) {
    await page.locator('#' + id).focus();
    await page.locator('#' + id).pressSequentially(v);
    await page.locator(`#${id}-unit`).selectOption(u);
  }
  await page.locator('#btn-validar-mat').click();
  await expect(page.locator('#mat-error')).toBeHidden();
  await expect(page.locator('#btnConcreto')).toBeEnabled();    // «Crear Concreto» ya no depende de esta validación (14 dic, act. 2): está disponible siempre
  expect(errores(reg)).toEqual([]);
});

// ───────────────────────────── U4 · mango de la «lupa» vs títulos del mapa de lecciones ─────────────────────────────
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const TOKEN = `x.${b64({ nombre_completo: 'Tester', rol_nombre: 'alumno', id: 1 })}.y`;

for (const [ancho, alto] of [[1280, 720], [768, 900], [1920, 1080]]) {
  test(`U4 · el mango de cada lupa no pasa por encima del título de su lección (${ancho}×${alto})`, async ({ page }) => {
    const fallos = [];
    page.on('pageerror', e => fallos.push(e.message));
    await page.setViewportSize({ width: ancho, height: alto });
    await page.addInitScript(t => localStorage.setItem('token', t), TOKEN);
    await page.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.goto('/learn.html');
    await expect(page.locator('.node-col').first()).toBeVisible();
    await page.waitForTimeout(800);

    const nodos = await page.evaluate(() => {
      const salida = [];
      document.querySelectorAll('.node-col').forEach((col, idx) => {
        const cs = getComputedStyle(col, '::before');
        if (cs.display === 'none') return;                                  // el último nodo no lleva mango
        const cr = col.getBoundingClientRect();
        const cubo = col.querySelector('.lesson-cube').getBoundingClientRect();
        const radio = cubo.width / 2, cx = cubo.left + radio, cy = cubo.top + radio;
        const w = parseFloat(cs.width), h = parseFloat(cs.height), arriba = parseFloat(cs.top), mi = parseFloat(cs.marginLeft);
        const m = new DOMMatrix(cs.transform);
        const px = cr.left + cr.width * 0.5 + mi + w / 2, py = cr.top + arriba;   // origen de giro: arriba al centro del mango
        const textos = [];
        col.querySelectorAll('.sub-line, .sub-title').forEach(el => {
          const r = document.createRange(); r.selectNodeContents(el);
          for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) textos.push({ x: q.left, y: q.top, r: q.right, b: q.bottom });
        });
        let solapes = 0, lejos = 0;
        for (let u = -w / 2; u <= w / 2; u += 1) {
          for (let v = 0; v <= h; v += 1) {
            const X = px + m.a * u + m.c * v, Y = py + m.b * u + m.d * v;
            lejos = Math.max(lejos, Math.hypot(X - cx, Y - cy) - radio);
            if (textos.some(t => X >= t.x && X <= t.r && Y >= t.y && Y <= t.b)) solapes++;
          }
        }
        salida.push({ nodo: idx + 1, modulo: col.closest('section')?.id || '', titulo: col.querySelector('.sub-title')?.textContent.trim() || '', solapes, sobresale: Math.round(lejos) });
      });
      return salida;
    });

    expect(nodos.length, 'hay nodos con mango en el mapa').toBeGreaterThan(10);
    const conSolape = nodos.filter(n => n.solapes > 0);
    expect(conSolape, 'mangos que pisan el título de su lección').toEqual([]);
    const sinMango = nodos.filter(n => n.sobresale < 20);
    expect(sinMango, 'el mango debe seguir viéndose (≥ 20 px fuera del círculo)').toEqual([]);
    expect(fallos).toEqual([]);
  });
}

// ───────────────────────────── U5 · badge del objetivo: legible y sin chocar con el aviso de posición ─────────────────────────────
// El badge flota bajo la barra superior (la barra desborda y dentro de ella el texto se partía en una columna de 77 px).
// Con un objeto seleccionado aparece #xinfo («X: Z: Y: Rot:») arriba al centro, así que el badge queda 40 px más abajo.
// Límite conocido (docs/LIMITACIONES.md): por debajo de 700 px de ancho el badge no está verificado y puede desbordar.
const FRASE_OBJETIVO = 'Diseña una vivienda para un habitante tranquilo que prioriza su salud emocional';
const se_tocan = (a, b) => !(a.r <= b.x || a.x >= b.r || a.b <= b.y || a.y >= b.b);

const medirBadge = page => page.evaluate(() => {
  const badge = document.getElementById('objetivo-badge');
  const caja = el => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
  const rango = document.createRange(); rango.selectNodeContents(badge);
  // líneas = alturas distintas de los renglones del texto (cuenta también los que un recorte con «…» dejaría ocultos)
  const lineas = new Set([...rango.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size;
  // palabra cortada a media palabra: sus rectángulos caerían en dos alturas distintas
  const partidas = [];
  const it = document.createTreeWalker(badge, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    for (const m of n.textContent.matchAll(/\S+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      if (new Set([...r.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size > 1) partidas.push(m[0]);
    }
  }
  const b = badge.getBoundingClientRect();
  return {
    ancho: b.width, lineas, partidas,
    recortado: badge.scrollHeight > badge.clientHeight + 1 || badge.scrollWidth > badge.clientWidth + 1,
    texto: badge.innerText.replace(/\s+/g, ' ').trim(),
    badge: caja(badge), plano: caja(document.getElementById('btnPlano')), catalogo: caja(document.getElementById('catalog')),
    lista: caja(document.getElementById('objlist')), barra: caja(document.getElementById('topbar')), vw: innerWidth, vh: innerHeight,
  };
});

// [ancho, alto, ancho mínimo del badge, máximo de líneas]
for (const [ancho, alto, anchoMin, lineasMax] of [[1280, 720, 400, 2], [1024, 768, 400, 2], [800, 600, 300, 3]]) {
  test(`U5 · el texto del objetivo se lee entero: ≥ ${anchoMin} px de ancho, ≤ ${lineasMax} líneas y sin palabras cortadas (${ancho}×${alto})`, async ({ page }) => {
    const reg = await abrir(page, 'bloques_con_cortes');
    await page.setViewportSize({ width: ancho, height: alto });
    await expect(page.locator('#objetivo-badge')).toBeVisible();
    await page.waitForTimeout(400);
    const m = await medirBadge(page);

    expect(m.ancho, `el badge no es una columna angosta (≥ ${anchoMin} px)`).toBeGreaterThanOrEqual(anchoMin);
    expect(m.lineas, `a lo sumo ${lineasMax} líneas`).toBeLessThanOrEqual(lineasMax);
    expect(m.partidas, 'ninguna palabra se corta a media palabra').toEqual([]);
    expect(m.recortado, 'el texto no se recorta ni desborda su caja').toBe(false);
    expect(m.texto, 'la frase del objetivo se muestra completa').toContain(FRASE_OBJETIVO);
    expect(m.badge.x).toBeGreaterThanOrEqual(0);
    expect(m.badge.r).toBeLessThanOrEqual(m.vw);
    expect(m.badge.b).toBeLessThanOrEqual(m.vh);
    expect(m.badge.y, 'va debajo de la barra superior').toBeGreaterThanOrEqual(m.barra.b - 1);
    for (const [nombre, otra] of [['botón Plano', m.plano], ['catálogo', m.catalogo], ['panel Colocados', m.lista]]) {
      expect(se_tocan(m.badge, otra), `el badge no toca el ${nombre}`).toBe(false);
    }
    expect(errores(reg)).toEqual([]);
  });

  test(`U5 · con un objeto seleccionado el aviso de posición no se superpone al badge del objetivo (${ancho}×${alto})`, async ({ page }) => {
    const reg = await abrir(page, 'bloques_con_cortes');
    await page.setViewportSize({ width: ancho, height: alto });
    await expect(page.locator('#objetivo-badge')).toBeVisible();
    await expect(page.locator('#xinfo'), 'sin objeto seleccionado no hay aviso de posición').toBeHidden();
    await page.locator('#obj-items .obj-item').first().click();   // seleccionar desde «Colocados»
    await expect(page.locator('#xinfo')).toBeVisible();
    await page.waitForTimeout(400);                               // deja que el aviso escriba su texto y se asiente

    const g = await page.evaluate(() => {
      const caja = id => { const b = document.getElementById(id).getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
      return { aviso: caja('xinfo'), badge: caja('objetivo-badge'), texto: document.getElementById('xinfo').textContent };
    });
    expect(g.texto, 'el aviso muestra posición y giro').toMatch(/X:.*Z:.*Y:.*Rot:/);
    expect(se_tocan(g.aviso, g.badge), 'el aviso de posición no tapa el badge').toBe(false);
    expect(g.badge.y, 'el badge queda por debajo del aviso').toBeGreaterThanOrEqual(g.aviso.b);
    expect(errores(reg)).toEqual([]);
  });
}

// ───────────────────────────── U6 · el botón «Crear Concreto» es #btnConcreto ─────────────────────────────
// Matemáticas ya validadas y sin losa: es el estado en que el botón está activo (como en tests/12_concreto_libre.spec.js).
const PROGRESO_CONCRETO = { buildPhase: 1, concretoUnlocked: false, matematicasValidadas: true };

test('U6 · el botón #btnConcreto abre «Crear Concreto» y el nombre viejo #btnStorm ya no existe', async ({ page }) => {
  const reg = await abrir(page, 'vacia', PROGRESO_CONCRETO);
  await expect(page.locator('#btnStorm'), 'el id viejo ya no está en la página').toHaveCount(0);
  const boton = page.locator('#btnConcreto');
  await expect(boton).toHaveCount(1);
  await expect(boton).toContainText('Crear Concreto');
  await expect(boton).toBeEnabled();
  await expect(page.locator('#concreto-overlay')).not.toHaveClass(/open/);
  await boton.click();
  await expect(page.locator('#concreto-overlay')).toHaveClass(/open/);
  await expect(page.locator('#concreto-modal')).toBeVisible();
  await expect(page.locator('#concreto-header')).toContainText('Crear Concreto');
  expect(errores(reg)).toEqual([]);
});

// ───────────────────────────── U7 · «Crear Concreto»: solo dígitos y punto ─────────────────────────────
const CAMPOS_CONCRETO = ['inp-cemento', 'inp-arena', 'inp-grava', 'inp-agua'];
const abrirConcreto = async (page, casa = 'vacia') => {
  const reg = await abrir(page, casa, PROGRESO_CONCRETO);
  await page.evaluate(() => window.openConcretoModal());
  await expect(page.locator('#concreto-modal')).toBeVisible();
  return reg;
};

for (const id of CAMPOS_CONCRETO) {
  test(`U7 · #${id} rechaza «e», «E», «+», «-» y letras; acepta «1.5»`, async ({ page }) => {
    const reg = await abrirConcreto(page);
    const campo = page.locator('#' + id);
    await expect(campo).toBeVisible();

    for (const tecla of ['e', 'E', '+', '-', 'a', 'z', ',']) {
      await campo.fill('');
      await campo.focus();
      await campo.pressSequentially(tecla);
      expect(await lectura(page, id), `tecla «${tecla}» no debe quedar escrita`).toEqual({ valor: '', ilegible: false });
    }

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('1e5');                       // el 1 y el 5 sí, la «e» no
    expect(await lectura(page, id)).toEqual({ valor: '15', ilegible: false });

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('1.5');
    expect(await lectura(page, id)).toEqual({ valor: '1.5', ilegible: false });

    await campo.fill('');
    await campo.focus();
    await campo.pressSequentially('1.5.3');                     // un segundo punto no entra
    expect(await lectura(page, id)).toEqual({ valor: '1.53', ilegible: false });
    expect(errores(reg)).toEqual([]);
  });
}

test('U7 · insertar texto de golpe (pegar, arrastrar, IME) «1e5», «-3», «+7» en Crear Concreto no deja basura; «2.5» sí', async ({ page }) => {
  const reg = await abrirConcreto(page);
  for (const id of CAMPOS_CONCRETO) {
    const campo = page.locator('#' + id);
    for (const malo of ['1e5', '-3', '+7', 'abc']) {
      await campo.fill('');
      await campo.focus();
      await page.keyboard.insertText(malo);
      expect(await lectura(page, id), `#${id}: insertar «${malo}»`).toEqual({ valor: '', ilegible: false });
    }
    await campo.fill('');
    await campo.focus();
    await page.keyboard.insertText('2.5');
    expect(await lectura(page, id), `#${id}: insertar «2.5»`).toEqual({ valor: '2.5', ilegible: false });
  }
  expect(errores(reg)).toEqual([]);
});

test('U7 · la mezcla correcta de la losa 20 × 20 × 0.2 (13.33 / 26.67 / 40 / 8) sigue funcionando: la barra se actualiza y se crea la losa', async ({ page }) => {
  const reg = await abrirConcreto(page);
  const total = () => page.locator('#cmat-total-val').innerText();
  for (const [id, v] of [['inp-cemento', '13.33'], ['inp-arena', '26.67'], ['inp-grava', '40'], ['inp-agua', '8']]) {
    await page.locator('#' + id).focus();
    await page.locator('#' + id).pressSequentially(v);
  }
  expect(await total(), 'la suma se actualiza al escribir').toBe('88');
  await page.locator('#btn-mezclar').click();
  await expect(page.locator('#cmat-error')).toBeHidden();
  const losas = await page.evaluate(() => window.__steamTest.resumenEscena().objetos.filter(o => o.type === 'concreto_slab_20').length);
  expect(losas, 'se creó una sola losa de concreto').toBe(1);
  expect(errores(reg)).toEqual([]);
});
