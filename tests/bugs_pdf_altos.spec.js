// Bugs ALTOS del PDF de testers (2 dic 2026), solo plataforma (learn.html y páginas con ?proyecto=). Nunca toca el simulador.
//   Bug 9   Lecciones con candado: el clic no debe abrirlas (sí las desbloqueadas).
//   Bug 10  «Continuar» solo avanza si la lección actual está completada (check); se completa tras llegar al final de la lección.
//   Bug 11  No se puede completar una lección hasta que termine de cargar el progreso guardado (si no, se manda el avance vacío).
//   Bug 12  ?proyecto= / ?curso= deben ser un entero positivo: si no, se corrige la URL y NO se manda a la API.
// La API se simula (sin base de datos ni backend).
import { test, expect } from '@playwright/test';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const tokenDe = (rol = 'alumno') => `x.${b64({ id: 7, nombre_completo: 'Persona Prueba', rol_nombre: rol, email: 'e@x.test' })}.y`;
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
const VACIO = () => ({ intro: [], math: [], science: [], engineering: [], tech: [], arts: [] });

const CONTINUAR = '#lessonModal .lesson-nav-footer .btn-primary';     // el botón «Siguiente lección →» / «✓ Completar módulo»
const modal = page => page.locator('#lessonModal');
const insignia = page => page.locator('#modalBody .hero-badge');
const alFinal = page => page.evaluate(() => { const mc = document.querySelector('#lessonModal .modal-content'); mc.scrollTop = mc.scrollHeight; });
// El cubo «siguiente» tiene una animación continua: Playwright nunca lo ve «estable». Con force el clic sigue siendo un clic real del ratón.
const CLIC = { force: true };
const cubo = (page, m, n) => page.locator(`[data-module="${m}"][data-lesson="${n}"]`);
const completadas = (page, m = 'intro') => page.evaluate(k => completed[k].slice().sort((a, b) => a - b).join(','), m);

/** learn.html con la API simulada. `guardado` = avance en el servidor; `demoraGetMs`/`estadoGet` simulan un GET lento o fallido. */
async function prepararLearn(page, { guardado = VACIO(), demoraGetMs = 0, estadoGet = 200 } = {}) {
  const puts = [];
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(t => localStorage.setItem('token', t), tokenDe());
  await page.route('**/api/**', r => json(r, {}));                                   // Playwright da prioridad a la ruta registrada al final
  await page.route('**/api/entrega**', r => json(r, { entregado: false }));
  await page.route('**/api/progreso-modulos', async route => {
    const req = route.request();
    if (req.method() === 'PUT') { const cuerpo = req.postDataJSON(); puts.push(cuerpo); return json(route, { message: 'ok', completed: cuerpo.completed }); }
    if (demoraGetMs) await new Promise(r => setTimeout(r, demoraGetMs));
    return estadoGet === 200 ? json(route, { completed: guardado }) : json(route, { error: 'fallo' }, estadoGet);
  });
  return { puts, errores };
}
const esperarProgreso = async page => {
  await page.waitForFunction(() => typeof progresoListo === 'undefined' || progresoListo === true, null, { timeout: 15000 });
  await page.waitForTimeout(300);
};

/* ═════════════ BUG 9 · candado ═════════════ */
test('B9 · lección con candado: el clic NO la abre; la desbloqueada y la completada sí', async ({ page }) => {
  const { errores } = await prepararLearn(page, { guardado: { ...VACIO(), intro: [1] } });
  await page.goto('/learn.html');
  await page.waitForFunction(() => completed.intro.length === 1);
  await expect(cubo(page, 'intro', 3)).toHaveClass(/locked/);

  await cubo(page, 'intro', 3).click(CLIC);                                               // con candado: no abre
  await page.waitForTimeout(600);
  await expect(modal(page)).toBeHidden();
  await expect(page.locator('#toastMsg')).toContainText('Completa la lección anterior primero');

  await cubo(page, 'intro', 5).click(CLIC);                                               // otra con candado, más lejos
  await page.waitForTimeout(400);
  await expect(modal(page)).toBeHidden();

  await cubo(page, 'intro', 2).click(CLIC);                                               // la siguiente (desbloqueada) sí abre
  await expect(modal(page)).toBeVisible();
  await expect(insignia(page)).toContainText('Lección 02');
  await page.keyboard.press('Escape');
  await expect(modal(page)).toBeHidden();

  await cubo(page, 'intro', 1).click(CLIC);                                               // y una ya completada también
  await expect(insignia(page)).toContainText('Lección 01');
  expect(errores).toEqual([]);
});

/* ═════════════ BUG 10 · «Continuar» ═════════════ */
test('B10 · «Continuar» sin completar la lección no avanza ni guarda nada', async ({ page }) => {
  const { puts, errores } = await prepararLearn(page);
  await page.goto('/learn.html');
  await esperarProgreso(page);
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');

  await page.click(CONTINUAR, { force: true });                                       // pulsar sin leer
  await page.waitForTimeout(900);                                                     // (antes: a los 300 ms ya abría la lección 2)
  await expect(insignia(page)).toContainText('Lección 01');
  expect(await completadas(page)).toBe('');
  expect(puts).toEqual([]);
  await expect(cubo(page, 'intro', 2)).toHaveClass(/locked/);
  await expect(page.locator('#toastMsg')).toContainText('Completa esta lección primero');
  expect(errores).toEqual([]);
});

test('B10 · completar paso a paso: llegar al final → marcar el check → «Continuar» abre la siguiente', async ({ page }) => {
  const { puts } = await prepararLearn(page);
  await page.goto('/learn.html');
  await esperarProgreso(page);
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');

  const chk = page.locator('#chkLeccion');
  await expect(chk).toBeDisabled();                                                   // todavía no llegó al final de la lección
  await expect(page.locator('#leccionHint')).toContainText(/final/i);
  await alFinal(page);
  await expect(chk).toBeEnabled();
  await chk.check();
  await expect(chk).toBeChecked();
  await expect(cubo(page, 'intro', 1)).toHaveClass(/completed/);
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].completed.intro).toEqual([1]);

  await page.click(CONTINUAR);                                                        // ahora sí avanza
  await expect(insignia(page)).toContainText('Lección 02');
});

test('B10 · una lección ya completada se puede repasar y «Continuar» está habilitado sin volver a marcarla', async ({ page }) => {
  const { puts } = await prepararLearn(page, { guardado: { ...VACIO(), intro: [1, 2] } });
  await page.goto('/learn.html');
  await page.waitForFunction(() => completed.intro.length === 2);
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');
  await expect(page.locator('#chkLeccion')).toBeChecked();
  await expect(page.locator('#chkLeccion')).toBeDisabled();
  await page.click(CONTINUAR);
  await expect(insignia(page)).toContainText('Lección 02');
  expect(puts).toEqual([]);                                                           // repasar no guarda nada
});

test('B10 · última lección: «✓ Completar módulo» también exige completarla', async ({ page }) => {
  const { puts } = await prepararLearn(page, { guardado: { ...VACIO(), intro: [1, 2, 3, 4, 5] } });
  await page.goto('/learn.html');
  await page.waitForFunction(() => completed.intro.length === 5);
  await cubo(page, 'intro', 6).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 06');
  await expect(page.locator(CONTINUAR)).toContainText('Completar módulo');
  await page.click(CONTINUAR, { force: true });
  await page.waitForTimeout(600);
  await expect(modal(page)).toBeVisible();                                            // no cerró ni completó
  expect(await completadas(page)).toBe('1,2,3,4,5');
  expect(puts).toEqual([]);

  await alFinal(page);
  await page.locator('#chkLeccion').check();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].completed.intro).toEqual([1, 2, 3, 4, 5, 6]);
  await page.click(CONTINUAR);
  await expect(modal(page)).toBeHidden();
  await expect(page.locator('#toastMsg')).toContainText('Módulo completado');
});

/* ═════════════ BUG 11 · carga del progreso ═════════════ */
test('B11 · con el progreso aún cargando no se puede completar ni se manda el avance vacío; luego conserva lo guardado', async ({ page }) => {
  const real = { ...VACIO(), intro: [1, 2, 3] };
  const { puts } = await prepararLearn(page, { guardado: real, demoraGetMs: 3000 });
  await page.goto('/learn.html');                                                     // el GET /api/progreso-modulos tarda 3 s
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');
  await alFinal(page);
  const chk = page.locator('#chkLeccion');
  if (await chk.count()) {
    await expect(chk).toBeDisabled();
    await expect(page.locator('#leccionHint')).toContainText(/Cargando/i);
  }
  await page.click(CONTINUAR, { force: true });                                       // intento de completar mientras carga
  await page.evaluate(() => { try { window.completeLesson('intro', 1); } catch (e) { /* bloqueado */ } });   // y por programa
  await page.waitForTimeout(800);
  expect(puts).toEqual([]);                                                           // antes: se mandaba {intro:[1]} y borraba el avance real

  await expect.poll(() => completadas(page), { timeout: 10000 }).toBe('1,2,3');       // termina la carga: aparece el avance real
  await page.keyboard.press('Escape');
  await expect(modal(page)).toBeHidden();
  await cubo(page, 'intro', 4).click(CLIC);                                               // la siguiente real
  await expect(insignia(page)).toContainText('Lección 04');
  await alFinal(page);
  await page.locator('#chkLeccion').check();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts[0].completed.intro).toEqual([1, 2, 3, 4]);                              // lo guardado + la nueva: nada se borra
  for (const m of ['math', 'science', 'engineering', 'tech', 'arts']) expect(puts[0].completed[m]).toEqual([]);
});

test('B11 · si el progreso guardado no se pudo cargar (500) no se deja completar: así no se pisa lo real', async ({ page }) => {
  const { puts } = await prepararLearn(page, { estadoGet: 500 });
  await page.goto('/learn.html');
  await page.waitForTimeout(1200);
  await cubo(page, 'intro', 1).click(CLIC);
  await expect(insignia(page)).toContainText('Lección 01');
  await alFinal(page);
  const chk = page.locator('#chkLeccion');
  if (await chk.count()) {
    await expect(chk).toBeDisabled();
    await expect(page.locator('#leccionHint')).toContainText(/No se pudo cargar/i);
  }
  await page.click(CONTINUAR, { force: true });
  await page.waitForTimeout(800);
  expect(puts).toEqual([]);
  await expect(insignia(page)).toContainText('Lección 01');
});

/* ═════════════ BUG 12 · ?proyecto= / ?curso= ═════════════ */
const PAGINAS = [
  { pagina: 'learn.html', param: 'proyecto', defecto: '1', rol: 'alumno' },                // ausente = proyecto 1: lo inválido vuelve a 1
  { pagina: 'cuestionario.html', param: 'proyecto', defecto: '1', rol: 'alumno' },
  { pagina: 'alumno.html', param: 'proyecto', defecto: null, rol: 'alumno' },             // ausente = panel general: lo inválido vuelve al panel general
  { pagina: 'mis-calificaciones.html', param: 'proyecto', defecto: null, rol: 'alumno' }, // no lo usa, pero el módulo común lo valida igual
  { pagina: 'maestro.html', param: 'curso', defecto: null, rol: 'maestro' },
  { pagina: 'PanelAdministrativo.html', param: 'proyecto', defecto: null, rol: 'admin' },
];
const INVALIDOS = ['abc', '5abc', '-1', '99999999999'];

async function prepararPagina(page, rol) {
  const urlsApi = [];
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  page.on('request', r => { if (r.url().includes('/api/')) urlsApi.push(decodeURIComponent(r.url())); });
  await page.addInitScript(t => localStorage.setItem('token', t), tokenDe(rol));
  await page.route('**/api/**', r => json(r, {}));
  await page.route('**/api/auth/me', r => json(r, { user: { id: 7, nombre_completo: 'Persona Prueba', email: 'e@x.test', rol_nombre: rol } }));
  await page.route('**/api/entrega**', r => json(r, { entregado: true }));
  await page.route('**/api/preguntas**', r => json(r, { preguntas: [] }));
  await page.route('**/api/maestro/cursos', r => json(r, { cursos: [] }));
  await page.route('**/api/maestro/alumnos', r => json(r, { alumnos: [] }));
  return { urlsApi, errores };
}

for (const { pagina, param, defecto, rol } of PAGINAS) {
  for (const malo of INVALIDOS) {
    test(`B12 · ${pagina}?${param}=${malo} → se corrige la URL y no se manda a la API`, async ({ page }) => {
      const { urlsApi } = await prepararPagina(page, rol);
      await page.goto(`/${pagina}?${param}=${encodeURIComponent(malo)}`);
      await expect.poll(() => new URL(page.url()).searchParams.get(param), { timeout: 8000 }).toBe(defecto);
      await page.waitForTimeout(900);
      expect(new URL(page.url()).pathname).toBe('/' + pagina);
      const sucias = urlsApi.filter(u => u.includes(malo) || /NaN|undefined|null/.test(u));
      expect(sucias, 'llamadas a la API con el valor inválido').toEqual([]);
    });
  }

  test(`B12 · ${pagina}?${param}=5 → funciona: la URL no cambia y el 5 llega a la API donde corresponde`, async ({ page }) => {
    const { urlsApi, errores } = await prepararPagina(page, rol);
    await page.goto(`/${pagina}?${param}=5`);
    await page.waitForTimeout(1200);
    expect(new URL(page.url()).searchParams.get(param)).toBe('5');
    if (pagina === 'learn.html' || pagina === 'cuestionario.html') expect(urlsApi.some(u => u.includes('proyecto_id=5'))).toBe(true);
    if (pagina === 'alumno.html') expect(urlsApi.some(u => u.includes('/api/alumno/proyectos/5/dashboard'))).toBe(true);
    if (pagina === 'learn.html') await expect(page.locator('#link-dash-alumno')).toHaveAttribute('href', 'alumno.html?proyecto=5');
    if (pagina === 'PanelAdministrativo.html') await expect(page.locator('#project-section')).toBeVisible();
    if (pagina === 'learn.html' || pagina === 'maestro.html') expect(errores).toEqual([]);
  });
}
