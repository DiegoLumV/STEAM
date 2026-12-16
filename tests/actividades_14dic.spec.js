// Actividades del 14 dic (Lote 1 · Plano): lote máx. 20×20, «Ajustar vista», creación limitada al lote, puerta/ventana
// bloqueadas sin habitación y fuera Materializar (solo queda la zanja). La API se simula (tests/helpers.js).
import { test, expect } from '@playwright/test';
import { abrirSimulador } from './helpers.js';

test.describe.configure({ timeout: 300_000 });

const PROGRESO = {
  buildPhase: 4, concretoUnlocked: true, matematicasValidadas: true,
  puertas_colocadas: 0, ventanas_colocadas: 0, progSequence: [], focoState: 'off',
};
const casa = (objetos, extra = {}) => {
  const progreso = { ...PROGRESO, ...extra };
  return { estado: { v: 2, objetos, contador: objetos.length + 1, progreso, terreno: { excavacion: extra.excavacion ?? null }, hitos: {} }, progreso };
};

const plano = page => page.evaluate(() => window.__steamTest.plano());
const pantalla = (page, x, z) => page.evaluate(([a, b]) => window.__steamTest.planoAPantalla(a, b), [x, z]);
const overlay = page => page.locator('#plano-overlay');

async function abrir(page, opciones = {}) {
  const reg = await abrirSimulador(page, opciones);
  await page.waitForFunction(() => !!window.__steamTest, null, { timeout: 120_000 });
  return reg;
}
async function abrirEditor(page) {
  await page.click('#btnPlano');
  await expect(overlay(page)).toHaveClass(/open/);
  await expect.poll(async () => (await plano(page)).abierto).toBe(true);
}
/** 14 dic (act. 7): sin suelo elegido no se dibuja; las pruebas de dibujo eligen uno primero (A7 comprueba el bloqueo). */
async function elegirSuelo(page, suelo = 'tierra_vegetal') {
  if ((await page.locator('#plano-suelo').inputValue()) === '') await page.selectOption('#plano-suelo', suelo);
}
async function clic(page, x, z) {
  const p = await pantalla(page, x, z);
  await page.mouse.click(p.x, p.y);
}
async function rejilla(page, paso = 0.5) {
  const caja = page.locator('#plano-rejilla-visible');
  if (!(await caja.isChecked())) await caja.check();
  await page.selectOption('#plano-rejilla-paso', String(paso));
}
async function ponerLote(page, ancho, largo) {
  await page.fill('#plano-lote-ancho', String(ancho));
  await page.fill('#plano-lote-largo', String(largo));
  await page.locator('#plano-lote-largo').press('Tab');
}
/** Dibuja una habitación con la herramienta H (dos clics en esquinas opuestas). */
async function dibujarHabitacion(page, a, b) {
  await page.click('[data-herr="habitacion"]');
  await clic(page, a[0], a[1]);
  await clic(page, b[0], b[1]);
}

// ── Act. 3 · el lote mide como máximo 20 × 20 m ──────────────────────────────
test('A3 · el lote admite hasta 20 × 20 m: los campos tienen max=20, 20 se acepta y 25 se rechaza con aviso', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await expect(page.locator('#plano-lote-ancho')).toHaveAttribute('max', '20');
  await expect(page.locator('#plano-lote-largo')).toHaveAttribute('max', '20');
  await ponerLote(page, 20, 20);
  expect((await plano(page)).trabajo.lote).toEqual({ ancho: 20, largo: 20 });
  await ponerLote(page, 25, 20);
  expect((await plano(page)).trabajo.lote).toEqual({ ancho: 20, largo: 20 });          // 25 no se aplica
  await expect(page.locator('#plano-tip')).toContainText('20');
  await expect(page.locator('#plano-lote-ancho')).toHaveValue('20');                   // el campo vuelve al valor válido
  expect(reg.errores).toEqual([]);
});

// ── Act. 4 · «Encuadrar» pasa a llamarse «Ajustar vista» ──────────────────────
test('A4 · el botón de vista se llama «Ajustar vista» y sigue devolviendo el zoom a 1×', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  const b = page.locator('#plano-encuadrar');
  await expect(b).toHaveText('Ajustar vista');
  await expect(b).toHaveAttribute('title', /Ajustar la vista/i);
  await expect(overlay(page)).not.toContainText('Encuadrar');
  const svg = page.locator('#plano-svg');
  const caja = await svg.boundingBox();
  await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
  await page.mouse.wheel(0, -400);
  await expect.poll(async () => (await plano(page)).vista.zoom).toBeGreaterThan(1);
  await b.click();
  expect((await plano(page)).vista.zoom).toBe(1);
  expect(reg.errores).toEqual([]);
});

// ── Act. 5 · lo que se crea queda dentro del lote ────────────────────────────
test('A5 · punto, línea, rectángulo y habitación creados con clics fuera del lote quedan recortados al lote (10×10 → ±5 m)', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await elegirSuelo(page);
  await rejilla(page, 0.5);
  await page.click('[data-herr="punto"]');
  await clic(page, 6, 6);                                                              // fuera del lote (la mitad es 5 m; 6 aún se ve en pantalla)
  await page.click('[data-herr="linea"]');
  await clic(page, -6, -6); await clic(page, 6, -6);
  await page.click('[data-herr="rectangulo"]');
  await clic(page, 2, 2); await clic(page, 6, 6);
  await dibujarHabitacion(page, [-6, -6], [-2, -2]);
  const t = (await plano(page)).trabajo;
  const punto = t.elementos.find(e => e.tipo === 'punto'), linea = t.elementos.find(e => e.tipo === 'linea'), rect = t.elementos.find(e => e.tipo === 'rectangulo');
  expect(punto).toMatchObject({ x: 5, z: 5 });
  expect(linea).toMatchObject({ x1: -5, z1: -5, x2: 5, z2: -5 });
  expect(rect.x + rect.ancho).toBeLessThanOrEqual(5);
  expect(rect.z + rect.largo).toBeLessThanOrEqual(5);
  const h = (await plano(page)).habitaciones[0];
  expect(h.x).toBeGreaterThanOrEqual(-5);
  expect(h.z).toBeGreaterThanOrEqual(-5);
  expect(reg.errores).toEqual([]);
});

test('A5b · un elemento no se puede arrastrar fuera del lote y una habitación no se puede agrandar más allá del lote', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await elegirSuelo(page);
  await rejilla(page, 0.5);
  await dibujarHabitacion(page, [1, 1], [4, 4]);
  await page.click('[data-herr="select"]');
  const de = await pantalla(page, 2.5, 2.5), a = await pantalla(page, 6, 6);
  await page.mouse.move(de.x, de.y);
  await page.mouse.down();
  await page.mouse.move((de.x + a.x) / 2, (de.y + a.y) / 2, { steps: 3 });
  await page.mouse.move(a.x, a.y, { steps: 3 });
  await page.mouse.up();
  const h = (await plano(page)).habitaciones[0];
  expect(h.x + h.ancho).toBeLessThanOrEqual(5.0001);
  expect(h.z + h.largo).toBeLessThanOrEqual(5.0001);
  await page.fill('#plano-hab-ancho', '30');
  await page.locator('#plano-hab-ancho').press('Tab');
  const h2 = (await plano(page)).habitaciones[0];
  expect(h2.x + h2.ancho).toBeLessThanOrEqual(5.0001);
  expect(reg.errores).toEqual([]);
});

test('A5c · el lote no se puede achicar por debajo de lo ya dibujado', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await elegirSuelo(page);
  await rejilla(page, 0.5);
  await dibujarHabitacion(page, [-4, -4], [4, 4]);
  await ponerLote(page, 6, 6);
  expect((await plano(page)).trabajo.lote).toEqual({ ancho: 10, largo: 10 });
  await expect(page.locator('#plano-tip')).toBeVisible();
  await ponerLote(page, 9, 9);                                                         // 8×8 de habitación cabe en 9×9
  expect((await plano(page)).trabajo.lote).toEqual({ ancho: 9, largo: 9 });
  expect(reg.errores).toEqual([]);
});

// ── Act. 6 · puerta y ventana solo existen cuando hay una habitación ─────────
test('A6 · sin habitaciones Puerta y Ventana están deshabilitadas (también con D y N); al crear una habitación se habilitan y al borrarla se vuelven a bloquear', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await elegirSuelo(page);
  const puerta = page.locator('[data-herr="puerta"]'), ventana = page.locator('[data-herr="ventana"]');
  await expect(puerta).toBeDisabled();
  await expect(ventana).toBeDisabled();
  await page.keyboard.press('KeyD');
  expect((await plano(page)).herramienta).toBe('select');
  await page.keyboard.press('KeyN');
  expect((await plano(page)).herramienta).toBe('select');
  await rejilla(page, 0.5);
  await dibujarHabitacion(page, [-2, -2], [2, 2]);
  await expect(puerta).toBeEnabled();
  await expect(ventana).toBeEnabled();
  await page.keyboard.press('KeyD');
  expect((await plano(page)).herramienta).toBe('puerta');
  await page.click('[data-herr="select"]');
  await clic(page, 0, 0);                                                              // selecciona la habitación
  await page.click('#plano-borrar');
  await expect.poll(async () => (await plano(page)).habitaciones.length).toBe(0);
  await expect(puerta).toBeDisabled();
  await expect(ventana).toBeDisabled();
  expect(reg.errores).toEqual([]);
});

test('A6b · si se activa Puerta y luego se borra la última habitación, la herramienta vuelve a Seleccionar', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await elegirSuelo(page);
  await rejilla(page, 0.5);
  await dibujarHabitacion(page, [-2, -2], [2, 2]);
  await page.click('[data-herr="puerta"]');
  expect((await plano(page)).herramienta).toBe('puerta');
  await page.click('[data-herr="select"]');
  await clic(page, 0, 0);
  await page.click('[data-herr="puerta"]');
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await plano(page)).habitaciones.length).toBe(0);
  expect((await plano(page)).herramienta).toBe('select');
  expect(reg.errores).toEqual([]);
});

// ── Act. 8 · el plano no genera nada en 3D, salvo la zanja ───────────────────
test('A8 · el editor ya no tiene Materializar, Desmaterializar ni Añadir cubierta; sí conserva Excavar zanjas', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await expect(page.locator('#plano-materializar')).toHaveCount(0);
  await expect(page.locator('#plano-desmaterializar')).toHaveCount(0);
  await expect(page.locator('#plano-cubierta')).toHaveCount(0);
  await expect(overlay(page)).not.toContainText(/materializ/i);
  await expect(page.locator('#plano-zanjas')).toBeVisible();
  await expect(page.locator('#plano-replantear')).toBeVisible();
  expect(reg.errores).toEqual([]);
});

test('A8b · una casa guardada con paredes materializadas y cubierta carga SIN paredes, cubierta, pisos ni vanos 3D', async ({ page }) => {
  const h1 = { id: 'h1', tipo: 'habitacion', x: -3, z: -2, ancho: 4, largo: 3, nombre: 'Sala', vanos: [{ id: 'v1', tipo: 'puerta', lado: 'sur', offset: 1, ancho: 0.8, alto: 2.1 }] };
  const materializado = { v: 1, altura: 2.8, grosor: 0.15, alfeizar: 1, habitaciones: [['h1', -3, -2, 4, 3, [['puerta', 'sur', 1, 0.8, 2.1]]]] };
  const plano0 = { v: 1, lote: { ancho: 10, largo: 10 }, rejilla: { visible: false, paso: 0.5 }, elementos: [], contador: 1, habitaciones: [h1], materializado, cubierta: { bbox: { minX: -3, maxX: 1, minZ: -2, maxZ: 1 } } };
  const reg = await abrir(page, casa([], { plano: plano0 }));
  await page.waitForFunction(() => window.__steamTest.plano().guardado !== null, null, { timeout: 120_000 });
  await page.waitForTimeout(2000);
  const esc = await page.evaluate(() => window.__steamTest.resumenEscena());
  expect(esc.objetos.map(o => o.type)).not.toContain('paredes_plano');
  expect(esc.mallas.map(m => m.name).filter(n => /pared_plano|piso_hab|vanos_3d|cubierta/i.test(n))).toEqual([]);
  expect(reg.errores).toEqual([]);
});

test('A8c · al guardar, un plano antiguo con «materializado» y «cubierta» los pierde: el PUT ya no los lleva (ni en progreso ni en estado)', async ({ page }) => {
  const h1 = { id: 'h1', tipo: 'habitacion', x: -3, z: -2, ancho: 4, largo: 3, nombre: 'Sala' };
  const materializado = { v: 1, altura: 2.8, grosor: 0.15, alfeizar: 1, habitaciones: [['h1', -3, -2, 4, 3, []]] };
  const plano0 = { v: 1, lote: { ancho: 10, largo: 10 }, rejilla: { visible: false, paso: 0.5 }, elementos: [], contador: 1, habitaciones: [h1], materializado, cubierta: { bbox: { minX: -3, maxX: 1, minZ: -2, maxZ: 1 } } };
  const reg = await abrir(page, casa([], { plano: plano0 }));
  await page.waitForFunction(() => window.__steamTest.plano().guardado !== null, null, { timeout: 120_000 });
  await abrirEditor(page);
  await elegirSuelo(page);
  await rejilla(page, 0.5);
  await page.click('[data-herr="punto"]');
  await clic(page, 1, 1);
  await page.click('#plano-guardar');
  await expect.poll(() => reg.puts.filter(p => p.progreso?.plano).length, { timeout: 90_000, intervals: [500] }).toBeGreaterThan(0);
  const put = reg.puts.filter(p => p.progreso?.plano).at(-1);
  expect(put.progreso.plano.habitaciones).toHaveLength(1);                              // lo demás del plano se conserva
  expect(put.progreso.plano.elementos).toHaveLength(1);
  expect(put.progreso.plano).not.toHaveProperty('materializado');
  expect(put.progreso.plano).not.toHaveProperty('cubierta');
  expect(put.estado.progreso.plano).not.toHaveProperty('materializado');
  expect(reg.errores).toEqual([]);
});

// ── Act. 16 · el maestro puede salir de la vista del alumno ─────────────────
test('A16 · en la vista del maestro (?alumno=) hay un botón «Salir de la vista del alumno»: intenta cerrar la pestaña y, si no puede, vuelve al panel del maestro', async ({ page }) => {
  const errores = [];
  let cierres = 0;
  page.on('pageerror', e => errores.push(String(e.message || e)));
  await page.exposeFunction('registrarCierre', () => { cierres++; });     // sobrevive a la navegación de respaldo
  await page.addInitScript(() => {
    localStorage.setItem('token', 'token-de-prueba');
    localStorage.setItem('tutorial_completado_anon', 'true');
    window.close = () => { window.registrarCierre(); };                 // el navegador no deja cerrar una pestaña que no abrió un script
  });
  await page.route('**/api/**', route => {
    const u = new URL(route.request().url());
    if (u.pathname === '/api/guardado' && route.request().method() === 'GET') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"Sin guardado previo"}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.route('**/maestro.html', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>panel del maestro</body></html>' }));
  await page.goto('/sandbox.html?proyecto=1&alumno=5&steamTest=1');
  await page.waitForFunction(() => {
    const l = document.getElementById('loading');
    return l && getComputedStyle(l).display === 'none';
  }, null, { timeout: 90_000 });
  const b = page.locator('#btnBack');
  await expect(b).toContainText('Salir de la vista del alumno');
  await expect(b).toHaveCSS('pointer-events', 'auto');
  await b.click();
  await expect(page).toHaveURL(/\/maestro\.html$/);                      // la pestaña no se cerró: vuelve al panel
  expect(cierres).toBe(1);                                                // intentó cerrar la pestaña una sola vez
  expect(errores).toEqual([]);
});

test('A16b · en la vista del ALUMNO (sin ?alumno=) el botón «Curso» sigue igual y vuelve atrás', async ({ page }) => {
  await abrir(page);
  const b = page.locator('#btnBack');
  await expect(b).toContainText('Curso');
  await expect(b).not.toContainText('Salir de la vista');
});

// ── Act. 15 · bloques en aparejo trabado (no en pila) ────────────────────────
const bloquesPared = (page, id) => page.evaluate(i => window.__steamTest.bloquesPared(i), id);
const centrosFila = (bl, fila) => bl.filter(b => Math.round((b.y - 0.35) / 0.7) === fila).map(b => +b.x.toFixed(3)).sort((a, b) => a - b);
const anchosFila = (bl, fila) => bl.filter(b => Math.round((b.y - 0.35) / 0.7) === fila).map(b => +b.ancho.toFixed(2)).sort((a, b) => a - b);
async function construirPared(page, { mat = 'block', modo = 'simple', w = 4, h = 4 } = {}) {
  return page.evaluate(({ mat, modo, w, h }) => {
    document.querySelector(`#wb-mat-options .wb-opt[data-mat="${mat}"]`).click();
    window.wbSelectMode(modo);
    document.getElementById('wb-width').value = w;
    document.getElementById('wb-height').value = h;
    window.wbUpdate();
    const antes = window.__steamTest.resumenEscena().objetos.length;
    window.buildWall();
    const objs = window.__steamTest.resumenEscena().objetos;
    return objs.length > antes ? objs.filter(o => o.type.startsWith('wall_')).pop().id : null;
  }, { mat, modo, w, h });
}

test('A15 · una pared de block 4×4 se construye en aparejo trabado: la fila impar se desplaza media pieza', async ({ page }) => {
  const reg = await abrir(page, casa([]));
  const id = await construirPared(page, { w: 4, h: 4 });
  expect(id).not.toBeNull();
  const bl = await bloquesPared(page, id);
  expect(centrosFila(bl, 0)).toEqual([-1.5, -0.5, 0.5, 1.5]);                          // fila par: 4 bloques enteros
  expect(centrosFila(bl, 1)).toEqual([-1.75, -1, 0, 1, 1.75]);                          // fila impar: media pieza en cada extremo
  expect(anchosFila(bl, 1)).toEqual([0.46, 0.46, 0.96, 0.96, 0.96]);                    // las dos medias piezas miden 0,5 − 0,04
  expect(centrosFila(bl, 2)).toEqual(centrosFila(bl, 0));
  expect(centrosFila(bl, 3)).toEqual(centrosFila(bl, 1));
  expect(reg.errores).toEqual([]);
});

test('A15b · la madera y la lámina siguen en pila (solo el block se traba)', async ({ page }) => {
  const reg = await abrir(page, casa([]));
  for (const mat of ['madera', 'lamina']) {
    const id = await construirPared(page, { mat, w: 4, h: 4 });
    expect(id, mat).not.toBeNull();
    const bl = await bloquesPared(page, id);
    const bH = mat === 'madera' ? 0.2 : 0.5;
    const fila = f => bl.filter(b => Math.round((b.y - bH / 2) / bH) === f).map(b => +b.x.toFixed(3)).sort((a, b) => a - b);
    expect(fila(0), mat).toEqual([-1.5, -0.5, 0.5, 1.5]);
    expect(fila(1), mat).toEqual([-1.5, -0.5, 0.5, 1.5]);
  }
  expect(reg.errores).toEqual([]);
});

test('A15c · pared de block con puerta: el hueco queda libre en todas sus filas y los bloques vecinos se cortan contra él', async ({ page }) => {
  const reg = await abrir(page, casa([]));
  const id = await construirPared(page, { modo: 'puerta', w: 5, h: 5 });
  expect(id).not.toBeNull();
  const bl = await bloquesPared(page, id);
  // pared de 5 columnas: x local de −2,5 a 2,5; la puerta ocupa la columna 2 → x de −0,5 a 0,5 en las filas 0 a 3
  for (let f = 0; f < 4; f++) {
    for (const b of bl.filter(q => Math.round((q.y - 0.35) / 0.7) === f)) {
      const a = b.x - b.ancho / 2, z = b.x + b.ancho / 2;
      expect(z <= -0.5 + 1e-6 || a >= 0.5 - 1e-6, `fila ${f}: el bloque x=${b.x} invade el hueco`).toBe(true);
    }
  }
  expect(centrosFila(bl, 1)).toEqual([-2.25, -1.5, -0.75, 0.75, 1.5, 2.25]);          // fila impar: trabado y cortado a media pieza junto a la puerta
  expect(centrosFila(bl, 4)).toEqual([-2, -1, 0, 1, 2]);                      // sobre el dintel (fila 4, par) la fila es completa
  expect(reg.errores).toEqual([]);
});

test('A15d · al restaurar el guardado la pared de block vuelve en aparejo trabado, igual que al construirla', async ({ page }) => {
  const reg = await abrir(page, casa([{ id: 1, type: 'wall_block', p: [0, 0, 0], r: [0, 0, 0], w: 4, d: 4, wallMode: 'simple' }]));
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length))).toBe(1);
  const bl = await bloquesPared(page, 1);
  expect(centrosFila(bl, 0)).toEqual([-1.5, -0.5, 0.5, 1.5]);
  expect(centrosFila(bl, 1)).toEqual([-1.75, -1, 0, 1, 1.75]);
  expect(reg.errores).toEqual([]);
});

// ── Act. 17 · casa de dos pisos: otra pared de 20 de ancho debe poder ir encima ──
const posParedes = page => page.evaluate(() => window.__steamTest.snapshot().estado.objetos.filter(o => o.type.startsWith('wall_')).map(o => ({ id: o.id, p: o.p, r: o.r })));
// Perímetro de planta baja que llena la zona de 20 × 20 m: dos muros de 20 y dos de 19 (giro 90°), todos de 4 filas (2,8 m).
const PERIMETRO = [
  { id: 1, type: 'wall_block', p: [0, 0, -9.75], r: [0, 0, 0], w: 20, d: 4, wallMode: 'simple' },
  { id: 2, type: 'wall_block', p: [0, 0, 9.75], r: [0, 0, 0], w: 20, d: 4, wallMode: 'simple' },
  { id: 3, type: 'wall_block', p: [-9.75, 0, 0], r: [0, Math.PI / 2, 0], w: 19, d: 4, wallMode: 'simple' },
  { id: 4, type: 'wall_block', p: [9.75, 0, 0], r: [0, Math.PI / 2, 0], w: 19, d: 4, wallMode: 'simple' },
];

test('A17 · con la planta baja llena (muros de 20 y 19 m) una pared de 20×4 se coloca encima, no da «no hay espacio»', async ({ page }) => {
  const reg = await abrir(page, casa(PERIMETRO));
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length))).toBe(4);
  const id = await construirPared(page, { w: 20, h: 4 });
  expect(id, 'la pared de 20 m debe construirse').not.toBeNull();
  const nueva = (await posParedes(page)).find(o => o.id === id);
  expect(nueva.p[1]).toBeCloseTo(2.8, 1);                                              // apoyada sobre el tope de un muro de 4 filas
  await expect(page.locator('#tip')).not.toContainText('No hay espacio');
  expect(reg.errores).toEqual([]);
});

test('A17b · con la planta baja llena se pueden construir seguidas una pared de 20×4 y otra de 19×4', async ({ page }) => {
  const reg = await abrir(page, casa(PERIMETRO));
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length))).toBe(4);
  const a = await construirPared(page, { w: 20, h: 4 });
  const b = await construirPared(page, { w: 19, h: 4 });
  expect(a).not.toBeNull();
  expect(b, 'la de 19 m no debe quedarse sin sitio').not.toBeNull();
  expect(reg.errores).toEqual([]);
});

test('A17c · el suelo sigue teniendo prioridad: si hay sitio en planta baja la pared nace en el suelo (y=0)', async ({ page }) => {
  const reg = await abrir(page, casa([PERIMETRO[0]]));
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length))).toBe(1);
  const id = await construirPared(page, { w: 4, h: 4 });
  expect(id).not.toBeNull();
  const nueva = (await posParedes(page)).find(o => o.id === id);
  expect(nueva.p[1]).toBe(0);
  expect(reg.errores).toEqual([]);
});

test('A15e · duplicar una pared de block trabada conserva el mismo aparejo (mismas piezas en las mismas posiciones)', async ({ page }) => {
  const reg = await abrir(page, casa([{ id: 1, type: 'wall_block', p: [0, 0, 0], r: [0, 0, 0], w: 4, d: 4, wallMode: 'simple' }]));
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length))).toBe(1);
  const copia = await page.evaluate(() => {
    const antes = window.__steamTest.resumenEscena().objetos.length;
    window.cloneObj(1);
    const objs = window.__steamTest.resumenEscena().objetos;
    return objs.length > antes ? objs[objs.length - 1].id : null;
  });
  expect(copia, 'la copia debe crearse').not.toBeNull();
  const orig = await bloquesPared(page, 1), cl = await bloquesPared(page, copia);
  expect(cl.length).toBe(orig.length);
  expect(centrosFila(cl, 0)).toEqual(centrosFila(orig, 0));
  expect(centrosFila(cl, 1)).toEqual(centrosFila(orig, 1));
  expect(anchosFila(cl, 1)).toEqual(anchosFila(orig, 1));
  expect(reg.errores).toEqual([]);
});

// ── Act. 12 · quitar bloques sueltos de una pared hecha con «Construir» ──────
const PARED_4x4 = (extra = {}) => ({ id: 1, type: 'wall_block', p: [0, 0, 0], r: [0, 0, 0], w: 4, d: 4, wallMode: 'simple', ...extra });
const activos = bl => bl.filter(b => b.activo);
async function clicBloque(page, x, y) {                                 // x, y: posición local del bloque (pared en el origen, sin giro)
  const p = await page.evaluate(([a, b]) => window.__steamTest.aPantalla(a, b, 0), [x, y]);
  await page.mouse.click(p.x, p.y);
}
async function esperarEscena(page, n) {
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.resumenEscena().objetos.length))).toBe(n);
}
async function seleccionarPared(page) {
  await clicBloque(page, -1, 1.05);                                      // fila 1: bloque entero de la izquierda (en esa fila los centros enteros son −1, 0 y 1)
  await expect.poll(async () => page.evaluate(() => window.__steamTest.seleccionado())).toBe(1);
}

test('A12 · con una pared seleccionada aparece «Quitar bloques»; en ese modo cada clic quita un bloque y se guarda cuáles', async ({ page }) => {
  const reg = await abrir(page, casa([PARED_4x4()]));
  await esperarEscena(page, 1);
  await expect(page.locator('#btnQuitarBloques')).toBeHidden();
  await seleccionarPared(page);
  await expect(page.locator('#btnQuitarBloques')).toBeVisible();
  expect(activos(await bloquesPared(page, 1)).length).toBe(18);
  await page.click('#btnQuitarBloques');
  await expect(page.locator('#btnQuitarBloques')).toHaveAttribute('aria-pressed', 'true');
  await clicBloque(page, 0, 1.05);                                      // el bloque entero central de la fila 1
  await expect.poll(async () => activos(await bloquesPared(page, 1)).length).toBe(17);
  const bl = await bloquesPared(page, 1);
  const quitado = bl.filter(b => !b.activo);
  expect(quitado.length).toBe(1);
  expect(+quitado[0].x.toFixed(3)).toBe(0);
  expect(Math.round((quitado[0].y - 0.35) / 0.7)).toBe(1);
  const snap = await page.evaluate(() => window.__steamTest.snapshot().estado.objetos.find(o => o.id === 1));
  expect(snap.removidos).toEqual(['1:1.5']);                            // fila 1, pieza que empieza a 1,5 m del borde izquierdo
  expect(reg.errores).toEqual([]);
});

test('A12b · fuera del modo, un clic sobre la pared NO quita bloques', async ({ page }) => {
  const reg = await abrir(page, casa([PARED_4x4()]));
  await esperarEscena(page, 1);
  await seleccionarPared(page);
  await clicBloque(page, 0, 1.05);
  await page.waitForTimeout(400);
  expect(activos(await bloquesPared(page, 1)).length).toBe(18);
  expect(reg.errores).toEqual([]);
});

test('A12c · al cargar el guardado los bloques quitados siguen quitados', async ({ page }) => {
  const reg = await abrir(page, casa([PARED_4x4({ removidos: ['1:1.5', '0:0'] })]));
  await esperarEscena(page, 1);
  const bl = await bloquesPared(page, 1);
  expect(activos(bl).length).toBe(16);
  expect(bl.length).toBe(18);
  expect(reg.errores).toEqual([]);
});

test('A12d · «Devolver bloques» repone los quitados y borra la lista guardada', async ({ page }) => {
  const reg = await abrir(page, casa([PARED_4x4({ removidos: ['1:1.5', '0:0'] })]));
  await esperarEscena(page, 1);
  await clicBloque(page, 1, 1.05);                                      // selecciona la pared (bloque entero de la fila 1 a la derecha del centro)
  await expect.poll(async () => page.evaluate(() => window.__steamTest.seleccionado())).toBe(1);
  await expect(page.locator('#btnDevolverBloques')).toBeVisible();
  await page.click('#btnDevolverBloques');
  await expect.poll(async () => activos(await bloquesPared(page, 1)).length).toBe(18);
  const snap = await page.evaluate(() => window.__steamTest.snapshot().estado.objetos.find(o => o.id === 1));
  expect(snap.removidos).toBeUndefined();
  await expect(page.locator('#btnDevolverBloques')).toBeHidden();
  expect(reg.errores).toEqual([]);
});

test('A12e · no se puede quitar el último bloque de una pared (para eso está «Eliminar»)', async ({ page }) => {
  const reg = await abrir(page, casa([{ id: 1, type: 'wall_block', p: [0, 0, 0], r: [0, 0, 0], w: 1, d: 1, wallMode: 'simple' }]));
  await esperarEscena(page, 1);
  await clicBloque(page, 0, 0.35);
  await expect.poll(async () => page.evaluate(() => window.__steamTest.seleccionado())).toBe(1);
  await page.click('#btnQuitarBloques');
  await clicBloque(page, 0, 0.35);
  await page.waitForTimeout(400);
  expect(activos(await bloquesPared(page, 1)).length).toBe(1);
  await expect(page.locator('#tip')).toContainText('último');
  expect(reg.errores).toEqual([]);
});

test('A12f · duplicar una pared con bloques quitados copia también los huecos', async ({ page }) => {
  const reg = await abrir(page, casa([PARED_4x4({ removidos: ['1:1.5'] })]));
  await esperarEscena(page, 1);
  const copia = await page.evaluate(() => {
    const antes = window.__steamTest.resumenEscena().objetos.length;
    window.cloneObj(1);
    const objs = window.__steamTest.resumenEscena().objetos;
    return objs.length > antes ? objs[objs.length - 1].id : null;
  });
  expect(copia).not.toBeNull();
  expect(activos(await bloquesPared(page, copia)).length).toBe(17);
  const snap = await page.evaluate(id => window.__steamTest.snapshot().estado.objetos.find(o => o.id === id), copia);
  expect(snap.removidos).toEqual(['1:1.5']);
  expect(reg.errores).toEqual([]);
});

test('A12g · Esc sale del modo «Quitar bloques» y la pared sigue seleccionada', async ({ page }) => {
  const reg = await abrir(page, casa([PARED_4x4()]));
  await esperarEscena(page, 1);
  await seleccionarPared(page);
  await page.click('#btnQuitarBloques');
  await expect(page.locator('#btnQuitarBloques')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#btnQuitarBloques')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__steamTest.seleccionado())).toBe(1);
  await clicBloque(page, 0, 1.05);
  await page.waitForTimeout(300);
  expect(activos(await bloquesPared(page, 1)).length).toBe(18);
  expect(reg.errores).toEqual([]);
});

// ── Act. 7 · el tipo de suelo se elige PRIMERO, antes de dibujar la casa ──────
const HAB_PRUEBA = { id: 'h1', tipo: 'habitacion', x: -3, z: -2, ancho: 4, largo: 3, nombre: 'Sala' };
const planoConHab = (extra = {}) => ({ v: 1, lote: { ancho: 10, largo: 10 }, rejilla: { visible: false, paso: 0.5 }, elementos: [], habitaciones: [HAB_PRUEBA], contador: 1, ...extra });
const HERR_DIBUJO = ['punto', 'linea', 'rectangulo', 'habitacion'];

test('A7 · el selector de suelo es lo primero de la barra del plano y, sin suelo elegido, no se puede dibujar', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  const sel = page.locator('#plano-suelo');
  await expect(sel).toBeVisible();
  // primero en el orden del documento: antes de las herramientas de dibujo
  const antes = await page.evaluate(() => !!(document.getElementById('plano-suelo').compareDocumentPosition(document.querySelector('[data-herr="punto"]')) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(antes).toBe(true);
  await expect(sel).toHaveValue('');
  for (const h of HERR_DIBUJO) await expect(page.locator(`[data-herr="${h}"]`), h).toBeDisabled();
  await expect(page.locator('[data-herr="select"]')).toBeEnabled();
  await expect(page.locator('#plano-plantilla')).toBeDisabled();
  await page.keyboard.press('L');                                                      // el atajo de la línea tampoco funciona sin suelo
  expect((await plano(page)).herramienta).toBe('select');
  await expect(page.locator('#plano-tip')).toContainText('suelo');
  await page.selectOption('#plano-suelo', 'tierra_franca');
  for (const h of HERR_DIBUJO) await expect(page.locator(`[data-herr="${h}"]`), h).toBeEnabled();
  await expect(page.locator('#plano-plantilla')).toBeEnabled();
  expect((await plano(page)).suelo).toBe('tierra_franca');
  expect(reg.errores).toEqual([]);
});

test('A7b · los dos suelos que la fuente no da factor aparecen deshabilitados, como en la excavación', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  const info = await page.$$eval('#plano-suelo option', os => os.map(o => ({ v: o.value, d: o.disabled })));
  expect(info.length).toBe(12);                                                        // «Elige el suelo…» + 11 filas de A.1
  expect(info.filter(o => o.d && o.v).map(o => o.v).sort()).toEqual(['afirmado_bases_vias', 'material_sucio_rio_subbases']);
  expect(reg.errores).toEqual([]);
});

test('A7c · un plano que ya tiene dibujo y no traía suelo no se bloquea: usa Tierra vegetal por defecto', async ({ page }) => {
  const reg = await abrir(page, casa([], { plano: planoConHab() }));
  await abrirEditor(page);
  await expect(page.locator('#plano-suelo')).toHaveValue('tierra_vegetal');
  await expect(page.locator('[data-herr="habitacion"]')).toBeEnabled();
  expect((await plano(page)).cambios).toBe(false);                                     // el valor por defecto no cuenta como cambio sin guardar
  expect(reg.errores).toEqual([]);
});

test('A7d · elegir suelo cuenta como cambio, se guarda en progreso.plano.suelo y se recupera al volver a abrir', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await page.selectOption('#plano-suelo', 'roca_blanda_arranque_maquina');
  expect((await plano(page)).cambios).toBe(true);
  await page.click('#plano-guardar');
  await expect.poll(async () => (await page.evaluate(() => window.__steamTest.snapshot().progreso.plano))?.suelo).toBe('roca_blanda_arranque_maquina');
  expect((await plano(page)).cambios).toBe(false);
  await page.click('#plano-cerrar');
  await expect(overlay(page)).not.toHaveClass(/open/);
  await abrirEditor(page);
  await expect(page.locator('#plano-suelo')).toHaveValue('roca_blanda_arranque_maquina');
  expect(reg.errores).toEqual([]);
});

test('A7e · el suelo del plano es el de partida del modal de excavación (si aún no hay excavación guardada)', async ({ page }) => {
  const reg = await abrir(page, casa([], { plano: planoConHab({ suelo: 'tierra_franca' }) }));
  await page.evaluate(() => window.openExcavacionModal());
  await expect(page.locator('#exc-suelo')).toHaveValue('tierra_franca');
  expect(reg.errores).toEqual([]);
});

// ── Act. 9 · el plano muestra el suelo elegido y solo el lote (verde) es construible ──
const fondo = page => page.evaluate(() => {
  const l = document.getElementById('plano-lienzo');
  return { suelo: l.dataset.suelo ?? '', img: getComputedStyle(l).backgroundImage };
});

test('A9 · el fondo del plano toma el color del suelo elegido (no el negro/azul de siempre) y cambia con él', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  const sinSuelo = await fondo(page);
  expect(sinSuelo.suelo).toBe('');
  await page.selectOption('#plano-suelo', 'tierra_vegetal');
  const a = await fondo(page);
  expect(a.suelo).toBe('tierra_vegetal');
  expect(a.img).not.toBe(sinSuelo.img);
  await page.selectOption('#plano-suelo', 'roca_desmontada_barrenos');
  const b = await fondo(page);
  expect(b.suelo).toBe('roca_desmontada_barrenos');
  expect(b.img).not.toBe(a.img);
  expect(reg.errores).toEqual([]);
});

test('A9b · el lote (medidas del plano) se ve en verde sobre el suelo', async ({ page }) => {
  const reg = await abrir(page);
  await abrirEditor(page);
  await page.selectOption('#plano-suelo', 'tierra_vegetal');
  const [r, g, b] = await page.evaluate(() => {
    const m = getComputedStyle(document.querySelector('#plano-svg .plano-lote')).fill.match(/[\d.]+/g).map(Number);
    return m.slice(0, 3);
  });
  expect(g).toBeGreaterThan(r + 40);
  expect(g).toBeGreaterThan(b + 40);
  expect(reg.errores).toEqual([]);
});

// ── Act. 1 y 2 · Calcular Área: ventana compacta, dentro del Plano y ya no obligatoria ──────
const SIN_AVANCE = { buildPhase: 0, concretoUnlocked: false, matematicasValidadas: false };
async function responderMat(page, per, area, vol) {
  await page.fill('#mat-perimetro', String(per));
  await page.selectOption('#mat-perimetro-unit', 'm');
  await page.fill('#mat-area', String(area));
  await page.selectOption('#mat-area-unit', 'm2');
  await page.fill('#mat-volumen', String(vol));
  await page.selectOption('#mat-volumen-unit', 'm3');
  await page.click('#btn-validar-mat');
}
const matValidadas = page => page.evaluate(() => window.__steamTest.snapshot().progreso.matematicasValidadas === true);

test('A2 · la barra superior ya no tiene «Calcular Área»: la opción solo está dentro del Plano', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await expect(page.locator('#btnMatematicas')).toHaveCount(0);
  await expect(page.locator('#topbar')).not.toContainText('Calcular');
  await abrirEditor(page);
  await expect(page.locator('#plano-calcular')).toBeVisible();
  await expect(page.locator('#plano-overlay #plano-calcular')).toHaveCount(1);
  expect(reg.errores).toEqual([]);
});

test('A2b · Crear Concreto está disponible desde el principio, sin haber calculado el área', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await expect(page.locator('#btnConcreto')).toBeEnabled();
  await page.click('#btnConcreto');
  await expect(page.locator('#concreto-overlay')).toHaveClass(/open/);                       // se abre el modal de mezcla
  expect(await matValidadas(page)).toBe(false);                                              // y no se tuvo que validar nada
  expect(reg.errores).toEqual([]);
});

test('A1 · «Calcular área» se abre sobre el plano en una ventana compacta', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await abrirEditor(page);
  await page.click('#plano-calcular');
  await expect(page.locator('#matematicas-overlay')).toHaveClass(/open/);
  const caja = await page.locator('#matematicas-modal').boundingBox();
  expect(caja.width).toBeLessThanOrEqual(460);                                               // antes medía hasta 780 px
  expect(caja.height).toBeLessThanOrEqual(480);
  const encima = await page.evaluate(() => { const r = document.getElementById('matematicas-modal').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e.closest('#matematicas-modal'); });
  expect(encima).toBe(true);                                                                  // queda por encima del plano
  expect(reg.errores).toEqual([]);
});

test('A2c · las respuestas correctas salen del lote del plano (10×10 → 40 m, 100 m², 1500 m³) y se guarda que se validó', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await abrirEditor(page);
  await page.click('#plano-calcular');
  await responderMat(page, 80, 400, 6000);                                                    // las del 20×20 de antes: con un lote de 10×10 ya no valen
  await expect(page.locator('#mat-error')).toBeVisible();
  expect(await matValidadas(page)).toBe(false);
  await responderMat(page, 40, 100, 1500);
  await expect(page.locator('#matematicas-overlay')).not.toHaveClass(/open/);
  expect(await matValidadas(page)).toBe(true);
  expect((await plano(page)).abierto).toBe(true);                                             // el plano sigue abierto debajo
  expect(reg.errores).toEqual([]);
});

test('A2d · si cambia el lote cambian las respuestas (12 × 8 → 40 m, 96 m², 1440 m³)', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await abrirEditor(page);
  await ponerLote(page, 12, 8);
  await page.click('#plano-calcular');
  await responderMat(page, 40, 100, 1500);                                                    // las del 10×10
  await expect(page.locator('#mat-error')).toBeVisible();
  await responderMat(page, 40, 96, 1440);
  await expect(page.locator('#matematicas-overlay')).not.toHaveClass(/open/);
  expect(await matValidadas(page)).toBe(true);
  expect(reg.errores).toEqual([]);
});

test('A2e · en Calcular Área solo se escriben números (no «e», «+», «-») y Esc cierra solo esa ventana', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await abrirEditor(page);
  await page.click('#plano-calcular');
  await page.focus('#mat-perimetro');
  await page.keyboard.type('1e+-2');
  await expect(page.locator('#mat-perimetro')).toHaveValue('12');
  await page.keyboard.press('Escape');                                                        // dentro del campo no cierra nada...
  await page.locator('#matematicas-modal .mat-label').first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#matematicas-overlay')).not.toHaveClass(/open/);
  expect((await plano(page)).abierto).toBe(true);                                             // ...y el plano no se cerró
  expect(reg.errores).toEqual([]);
});

test('A2f · el modal parte en limpio cada vez que se abre', async ({ page }) => {
  const reg = await abrir(page, casa([], SIN_AVANCE));
  await abrirEditor(page);
  await page.click('#plano-calcular');
  await page.fill('#mat-perimetro', '99');
  await page.click('#matematicas-modal button[aria-label="Cerrar"]');
  await page.click('#plano-calcular');
  await expect(page.locator('#mat-perimetro')).toHaveValue('');
  expect(reg.errores).toEqual([]);
});
