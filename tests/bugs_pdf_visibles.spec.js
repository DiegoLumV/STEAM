// Bugs visibles del PDF de testers (3 dic 2026):
//   Bug 18  Nombres con acentos se veían como «JosÃ© PÃ©rez»: el token (JWT) se decodificaba con atob() sin tratar los bytes como UTF-8
//   Bug 19  En celular (375×667 y 360×740) se veían «cosas raras»: desbordes horizontales, elementos fuera de la pantalla, botones pequeños
//   Bug 28  Los nodos de lección solo respondían al ratón: ahora se alcanzan con Tab y se abren con Enter o Espacio
//   Bug 29  Examen Final, Mis Calificaciones y Foro se quedaban en «Cargando» para siempre si la red fallaba
// La API se simula (sin base de datos ni backend). Nunca toca el simulador (sandbox.html se mide pero no se modifica).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Solo para generar las capturas antes/después que acompañan la entrega: CAPTURAS_DIR=/ruta npx playwright test ...
const CAPTURAS = process.env.CAPTURAS_DIR || '';
const guardarCaptura = async (page, nombre, opciones = {}) => {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(CAPTURAS, nombre + '.png'), ...opciones });
};

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const b64url = o => b64(o).replace(/\+/g, '-').replace(/\//g, '_');          // así los emite jsonwebtoken (RFC 7515)
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });

const NOMBRE = 'José Pérez Muñoz';
// Dos letras de relleno que obligan a que el base64 lleve «+» y «/»: en base64url son «-» y «_» (atob() no las acepta).
const RELLENO = '???>>>???>>>';

/** Simula la API. `rutas` = { '/api/ruta': objeto | (url)=>objeto | {__status,...} | (url,req)=>route-handler no usado }. */
async function simular(page, { rol, nombre = NOMBRE, urlSegura = false, rutas = {}, extraLocal = {} }) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  const payload = { id: 7, nombre_completo: nombre, rol_nombre: rol, email: 'e@x.test', relleno: RELLENO };
  const token = `x.${(urlSegura ? b64url : b64)(payload)}.y`;
  await page.addInitScript(([t, extra]) => {
    if (sessionStorage.getItem('__sembrado')) return;
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
  }, [token, extraLocal]);
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === '/api/auth/me') return json(route, { user: { id: 7, nombre_completo: nombre, email: 'e@x.test', rol_nombre: rol, creado_en: '2026-01-01T00:00:00Z' } });
    if (p in rutas) {
      const v = typeof rutas[p] === 'function' ? rutas[p](url, route.request()) : rutas[p];
      if (v && v.__abortar) return route.abort('failed');
      if (v && v.__colgar) return new Promise(() => {});              // la petición nunca responde
      if (v && v.__status) { const { __status, ...cuerpo } = v; return json(route, cuerpo, __status); }
      return json(route, v);
    }
    return json(route, {});
  });
  return { token, errores };
}
const esperarCalma = page => page.waitForTimeout(900);

/* ═════════════ BUG 18 · UTF-8 ═════════════ */
const PAGINAS_NOMBRE = [
  { pagina: 'alumno.html', rol: 'alumno', sel: '#sidebar-user-learn' },
  { pagina: 'learn.html', rol: 'alumno', sel: '#sidebar-user-learn' },
  { pagina: 'cuestionario.html', rol: 'alumno', sel: '#sidebar-user-learn', rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': { preguntas: [] } } },
  { pagina: 'mis-calificaciones.html', rol: 'alumno', sel: '#sidebar-user-learn' },
  { pagina: 'maestro.html', rol: 'maestro', sel: 'body' },
  { pagina: 'PanelAdministrativo.html', rol: 'admin', sel: 'body' },
];
for (const { pagina, rol, sel, rutas } of PAGINAS_NOMBRE) {
  for (const urlSegura of [false, true]) {
    test(`B18 · ${pagina}: «${NOMBRE}» se ve con sus acentos${urlSegura ? ' (token en base64url con «-» y «_»)' : ''}`, async ({ page }) => {
      const { token } = await simular(page, { rol, urlSegura, rutas });
      if (urlSegura) expect(token.split('.')[1], 'el token de la prueba lleva «-» o «_»').toMatch(/[-_]/);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto('/' + pagina);
      await esperarCalma(page);
      if (!urlSegura) await guardarCaptura(page, `b18_${pagina.replace('.html', '')}`, { clip: { x: 0, y: 0, width: 1280, height: 330 } });
      expect(page.url(), 'el token válido no debe mandar al inicio').toContain(pagina);
      const texto = await page.locator(sel).first().innerText();
      expect(texto).toContain(NOMBRE);
      expect(texto, 'sin mojibake («Ã©», «Ã±»…)').not.toMatch(/[ÃÂ][\u0080-¿©±³¡]/);
    });
  }
}

/* ═════════════ BUG 19 · Responsive en celular ═════════════ */
const MOVILES = [{ nombre: 'iPhone SE', width: 375, height: 667 }, { nombre: 'Galaxy', width: 360, height: 740 }];
const LARGO = 'Maximiliano Hernández-Valdivia de la Cruz y Pérez';          // nombres largos: lo que rompe celdas y tarjetas
const DATOS = {
  alumno: {
    '/api/alumno/dashboard': {
      resumen: { total: 2, completados: 1 },
      proyectos: [
        { id: 1, nombre: 'Casa de interés social', descripcion: 'Construye una casa de una planta', objetivos_total: 5, objetivos_completos: 3, examen: 'entregado' },
        { id: 2, nombre: 'Casa de dos niveles con jardín', descripcion: 'Dos plantas', objetivos_total: 8, objetivos_completos: 1, examen: 'en_progreso' },
      ],
      actividad: [{ tipo_accion: 'login', creado_en: '2026-12-01T10:00:00Z' }, { tipo_accion: 'entrega_casa', creado_en: '2026-12-02T10:00:00Z' }],
    },
    '/api/alumno/calificaciones': { calificaciones: [{ practica: 'Examen final de construcción', ruta: 'Casa de interés social', fecha_realizacion: '2026-12-02T10:00:00Z', calificacion_final: 92 }] },
  },
  maestro: {
    '/api/maestro/cursos': { cursos: [{ id: 1, titulo: 'Construcción de casa habitación', total_alumnos: 3 }, { id: 2, titulo: 'Diseño estructural básico', total_alumnos: 2 }] },
    '/api/maestro/alumnos': {
      alumnos: [
        { id: 11, nombre_completo: LARGO, email: 'maximiliano.hernandez.valdivia@universidad.example.edu.mx', curso: 'Construcción de casa habitación', entregado_en: '2026-12-02T10:00:00Z', calificacion_final: 90, estado_general: 'entregado' },
        { id: 12, nombre_completo: 'Ana Núñez', email: 'ana@x.test', curso: 'Construcción de casa habitación', entregado_en: null, estado_general: 'en_progreso' },
        { id: 13, nombre_completo: NOMBRE, email: 'jose@x.test', curso: 'Diseño estructural básico', entregado_en: null, estado_general: 'en_progreso' },
      ],
    },
    '/api/admin/actividad': { eventos: [] },
  },
  admin: {
    '/api/admin/stats': { total_usuarios: 12, total_alumnos: 8, total_maestros: 3, total_rutas: 2, promedio_general: 88 },
    '/api/maestro/cursos': { cursos: [{ id: 1, titulo: 'Construcción de casa habitación', total_alumnos: 3 }] },
    '/api/admin/users': {
      users: [
        { id: 7, nombre_completo: NOMBRE, email: 'e@x.test', rol: 'admin', creado_en: '2026-01-01T00:00:00Z' },
        { id: 11, nombre_completo: LARGO, email: 'maximiliano.hernandez.valdivia@universidad.example.edu.mx', rol: 'alumno', creado_en: '2026-02-01T00:00:00Z' },
        { id: 12, nombre_completo: 'Ana Núñez', email: 'ana@x.test', rol: 'maestro', creado_en: '2026-03-01T00:00:00Z' },
      ],
    },
    '/api/admin/proyectos': { proyectos: [] },
    '/api/admin/actividad': { eventos: [] },
  },
};
const PAGINAS_MOVIL = [
  { id: 'index', ruta: '/index.html', rol: null, espera: 2800 },                // las animaciones de entrada del inicio terminan hacia los 2.4 s
  { id: 'index-login', ruta: '/index.html', rol: null, espera: 2800, antes: async p => { await p.click('#btnOpenLogin'); } },
  { id: 'index-registro', ruta: '/index.html', rol: null, espera: 2800, antes: async p => { await p.click('#btnOpenLogin'); await p.click('#btnSwitchToRegister'); } },
  { id: 'alumno', ruta: '/alumno.html', rol: 'alumno', rutas: DATOS.alumno },
  { id: 'learn', ruta: '/learn.html', rol: 'alumno', rutas: { '/api/progreso-modulos': { progreso: [] } } },
  { id: 'maestro', ruta: '/maestro.html', rol: 'maestro', rutas: DATOS.maestro },
  { id: 'PanelAdministrativo', ruta: '/PanelAdministrativo.html', rol: 'admin', rutas: DATOS.admin },
];

/** Corre dentro de la página: qué se sale de la pantalla, qué tiene scroll horizontal y qué botones son demasiado chicos. */
function medirEnPagina(minToque) {
  const vw = window.innerWidth;
  const sel = el => {
    const id = el.id ? '#' + el.id : '';
    const cl = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cl;
  };
  const visible = el => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  /* Un desborde queda «contenido» si un ancestro (que no sea body/html) con scroll propio cabe en la pantalla. */
  const contenido = el => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) {
        const r = p.getBoundingClientRect();
        if (r.right <= vw + 1 && r.left >= -1) return true;
      }
    }
    return false;
  };
  const todos = [...document.body.querySelectorAll('*')].filter(el => !/^(SCRIPT|STYLE|LINK|META|BR|PATH|DEFS|G|CIRCLE|RECT|LINE|POLYLINE|POLYGON)$/i.test(el.tagName) && visible(el));
  const fuera = [];
  const conjunto = new Set();
  for (const el of todos) {
    const r = el.getBoundingClientRect();
    const sale = r.right > vw + 1 || (r.left < -1 && r.right > 1);
    if (!sale || contenido(el)) continue;
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
    conjunto.add(el);
    if (el.parentElement && conjunto.has(el.parentElement)) continue;           // solo el más externo de cada cadena
    fuera.push({ el: sel(el), izq: Math.round(r.left), der: Math.round(r.right), ancho: Math.round(r.width) });
  }
  /* Un elemento que se sale de SU tarjeta (la caja con fondo, borde o recorte más cercana): se ve pegado o cortado aunque quepa en la pantalla. */
  const caja = el => {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if ((s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') || parseFloat(s.borderRightWidth) > 0 || /(auto|scroll|hidden|clip)/.test(s.overflowX)) return p;
    }
    return null;
  };
  const salen = [];
  const marcados = new Set();
  for (const el of todos) {
    if (el.closest('svg, canvas') || /^(svg|canvas)$/i.test(el.tagName)) continue;
    const pos = getComputedStyle(el).position;
    if (pos === 'absolute' || pos === 'fixed') continue;
    const c = caja(el);
    if (!c || /(auto|scroll)/.test(getComputedStyle(c).overflowX)) continue;       // un contenedor con scroll propio sí puede ser más ancho
    const r = el.getBoundingClientRect(); const rc = c.getBoundingClientRect();
    if (r.right <= rc.right + 1 && r.left >= rc.left - 1) continue;
    marcados.add(el);
    if (el.parentElement && marcados.has(el.parentElement)) continue;
    salen.push({ el: sel(el), en: sel(c), derEl: Math.round(r.right), derCaja: Math.round(rc.right) });
  }
  const chicos = [];
  for (const el of document.body.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, [role=button]')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right < 0 || r.left > vw) continue;
    if (Math.min(r.width, r.height) < minToque) chicos.push({ el: sel(el), texto: (el.textContent || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 24), ancho: Math.round(r.width), alto: Math.round(r.height) });
  }
  return {
    vw,
    scrollDoc: document.documentElement.scrollWidth,
    scrollBody: document.body.scrollWidth,
    fuera: fuera.slice(0, 25),
    salen: salen.slice(0, 25),
    chicos: chicos.slice(0, 40),
    nChicos: chicos.length,
  };
}
const MIN_TOQUE = 32;     // px CSS: mínimo para botones y enlaces en celular (WCAG 2.5.8 pide 24; Apple/Google recomiendan 44)

for (const mv of MOVILES) {
  for (const pg of PAGINAS_MOVIL) {
    test(`B19 · ${mv.nombre} ${mv.width}×${mv.height} · ${pg.id}: sin scroll horizontal ni elementos fuera de pantalla`, async ({ page }) => {
      if (pg.rol) await simular(page, { rol: pg.rol, rutas: pg.rutas || {} });
      await page.setViewportSize({ width: mv.width, height: process.env.ALTO_MOVIL ? Number(process.env.ALTO_MOVIL) : mv.height });   // ALTO_MOVIL: solo para revisar la página entera
      await page.goto(pg.ruta);
      await page.waitForTimeout(pg.espera || 900);
      if (pg.antes) { await pg.antes(page); await page.waitForTimeout(500); }
      const m = await page.evaluate(medirEnPagina, MIN_TOQUE);
      await guardarCaptura(page, `b19_${mv.width}x${mv.height}_${pg.id}`, process.env.CAPTURA_COMPLETA ? { fullPage: true } : {});
      if (process.env.MEDIR) console.log('MEDIDA ' + JSON.stringify({ pagina: pg.id, viewport: mv.width, ...m }));
      expect(m.scrollDoc, `scroll horizontal del documento (${m.scrollDoc}px > ${m.vw}px)`).toBeLessThanOrEqual(m.vw);
      expect(m.scrollBody, `scroll horizontal del body (${m.scrollBody}px > ${m.vw}px)`).toBeLessThanOrEqual(m.vw);
      expect(m.fuera, 'elementos que se salen de la pantalla').toEqual([]);
      expect(m.salen, 'elementos que se salen de su tarjeta').toEqual([]);
    });

    test(`B19 · ${mv.nombre} ${mv.width}×${mv.height} · ${pg.id}: botones y enlaces táctiles de al menos ${MIN_TOQUE} px`, async ({ page }) => {
      if (pg.rol) await simular(page, { rol: pg.rol, rutas: pg.rutas || {} });
      await page.setViewportSize({ width: mv.width, height: mv.height });
      await page.goto(pg.ruta);
      await page.waitForTimeout(pg.espera || 900);
      if (pg.antes) { await pg.antes(page); await page.waitForTimeout(500); }
      const m = await page.evaluate(medirEnPagina, MIN_TOQUE);
      expect(m.chicos, `controles menores a ${MIN_TOQUE} px (ancho × alto)`).toEqual([]);
    });
  }

  for (const { pagina, rol, rutas } of [{ pagina: 'alumno.html', rol: 'alumno', rutas: DATOS.alumno }, { pagina: 'maestro.html', rol: 'maestro', rutas: DATOS.maestro }]) {
    test(`B19 · ${mv.nombre} ${mv.width}×${mv.height} · ${pagina}: la barra superior no parte el nombre en tres líneas (el chip de usuario mide ≤ 48 px)`, async ({ page }) => {
      await simular(page, { rol, nombre: LARGO, rutas });
      await page.setViewportSize({ width: mv.width, height: mv.height });
      await page.goto('/' + pagina);
      await esperarCalma(page);
      const alto = await page.evaluate(() => Math.round(document.querySelector('.topbar-user-chip').getBoundingClientRect().height));
      expect(alto, 'alto del chip de usuario (px)').toBeLessThanOrEqual(48);
    });
  }

  // learn, cuestionario y mis-calificaciones comparten la barra lateral .sidebar (210 px fijos): en celular dejaba ~165 px al contenido.
  for (const { pagina, rutas } of [
    { pagina: 'learn.html', rutas: { '/api/progreso-modulos': { progreso: [] } } },
    { pagina: 'cuestionario.html', rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': { preguntas: [] } } },
    { pagina: 'mis-calificaciones.html', rutas: {} },
  ]) {
    test(`B19 · ${mv.nombre} ${mv.width}×${mv.height} · ${pagina}: la barra lateral no aplasta el contenido (ocupa casi todo el ancho)`, async ({ page }) => {
      await simular(page, { rol: 'alumno', rutas });
      await page.setViewportSize({ width: mv.width, height: mv.height });
      await page.goto('/' + pagina);
      await esperarCalma(page);
      await guardarCaptura(page, `b19_${mv.width}x${mv.height}_${pagina.replace('.html', '')}_barra`);
      const ancho = await page.evaluate(() => document.querySelector('.main').getBoundingClientRect().width / window.innerWidth);
      expect(ancho, 'ancho del contenido principal / ancho de la pantalla').toBeGreaterThanOrEqual(0.9);
      const sidebar = await page.evaluate(() => { const r = document.querySelector('.sidebar').getBoundingClientRect(); return { alto: r.height, vh: window.innerHeight }; });
      expect(sidebar.alto, 'la barra de navegación no debe comerse la pantalla').toBeLessThanOrEqual(sidebar.vh * 0.25);
    });
  }
}

/* El simulador (sandbox.html, etapas F0–F6a) NO se modifica en este cambio: aquí solo se mide y se deja constancia (no falla). */
for (const mv of MOVILES) {
  test(`B19 · ${mv.nombre} ${mv.width}×${mv.height} · sandbox (solo medición, sin cambios)`, async ({ page }) => {
    await simular(page, { rol: 'alumno', rutas: {} });
    await page.setViewportSize({ width: mv.width, height: mv.height });
    await page.goto('/sandbox.html?proyecto=1');
    await page.waitForTimeout(3500);
    const m = await page.evaluate(medirEnPagina, MIN_TOQUE);
    await guardarCaptura(page, `b19_${mv.width}x${mv.height}_sandbox`);
    const resumen = { pagina: 'sandbox', viewport: mv.width, url: page.url().replace(/^https?:\/\/[^/]+/, ''), scrollDoc: m.scrollDoc, fuera: m.fuera, salen: m.salen, nChicos: m.nChicos, chicos: m.chicos.slice(0, 12) };
    test.info().annotations.push({ type: 'medicion-sandbox', description: JSON.stringify(resumen) });
    console.log('SANDBOX ' + JSON.stringify(resumen));
  });
}

/* ═════════════ BUG 28 · Lecciones accesibles con teclado ═════════════ */
const VACIO_MODULOS = () => ({ intro: [], math: [], science: [], engineering: [], tech: [], arts: [] });
async function abrirLearn(page, guardado = VACIO_MODULOS()) {
  const { errores } = await simular(page, { rol: 'alumno', rutas: { '/api/progreso-modulos': { completed: guardado }, '/api/entrega': { entregado: false } } });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/learn.html');
  await page.waitForFunction(() => typeof progresoListo === 'undefined' || progresoListo === true, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return errores;
}
const nodo = (page, m, n) => page.locator(`.lesson-cube[data-module="${m}"][data-lesson="${n}"]`);

test('B28 · los 36 nodos de lección son botones de teclado: tabindex=0, role=button y aria-label con el nombre de la lección', async ({ page }) => {
  await abrirLearn(page);
  const nodos = await page.evaluate(() => [...document.querySelectorAll('.lesson-cube')].map(n => ({
    tabindex: n.getAttribute('tabindex'), role: n.getAttribute('role'), etiqueta: n.getAttribute('aria-label') || '',
    titulo: n.closest('.node-col').querySelector('.sub-title').textContent.trim(), num: n.dataset.lesson,
    deshabilitado: n.getAttribute('aria-disabled'), bloqueado: n.classList.contains('locked'),
  })));
  expect(nodos).toHaveLength(36);
  for (const n of nodos) {
    expect(n.tabindex, `tabindex de «${n.titulo}»`).toBe('0');
    expect(n.role, `role de «${n.titulo}»`).toBe('button');
    expect(n.etiqueta, 'aria-label con el número y el nombre de la lección').toContain(n.titulo);
    expect(n.etiqueta).toContain(`Lección ${n.num}`);
    expect(n.deshabilitado === 'true', `aria-disabled de «${n.titulo}»`).toBe(n.bloqueado);
  }
});

test('B28 · con la tecla Tab se llega a una lección', async ({ page }) => {
  await abrirLearn(page);
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
  let llegada = null;
  for (let i = 0; i < 60 && !llegada; i++) {
    await page.keyboard.press('Tab');
    llegada = await page.evaluate(() => { const a = document.activeElement; return a && a.classList.contains('lesson-cube') ? `${a.dataset.module}:${a.dataset.lesson}` : null; });
  }
  expect(llegada, 'el primer nodo de lección que recibe el foco con Tab').toBe('intro:1');
});

for (const [tecla, nombre] of [['Enter', 'Enter'], [' ', 'Espacio']]) {
  test(`B28 · ${nombre} sobre una lección disponible la abre igual que el clic, sin desplazar la página, y al cerrar el foco vuelve al nodo`, async ({ page }) => {
    const errores = await abrirLearn(page);
    await nodo(page, 'intro', 1).focus();
    const antes = await page.evaluate(() => window.scrollY);
    await page.keyboard.press(tecla);
    await expect(page.locator('#lessonModal')).toBeVisible();
    await expect(page.locator('#modalBody .hero-badge')).toContainText('Lección 01');
    expect(await page.evaluate(() => window.scrollY), 'la página de atrás no se desplaza').toBe(antes);
    await page.keyboard.press('Escape');
    await expect(page.locator('#lessonModal')).toBeHidden();
    await expect.poll(() => page.evaluate(() => { const a = document.activeElement; return a && `${a.dataset.module}:${a.dataset.lesson}`; }), 'el foco vuelve al nodo que abrió la lección').toBe('intro:1');
    expect(errores).toEqual([]);
  });
}

test('B28 · Enter sobre una lección con candado NO la abre, avisa, y el nodo lo anuncia con aria-disabled', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1] });
  const bloqueado = nodo(page, 'intro', 4);
  await expect(bloqueado).toHaveAttribute('aria-disabled', 'true');
  await bloqueado.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await expect(page.locator('#lessonModal')).toBeHidden();
  await expect(page.locator('#toastMsg')).toContainText('Completa la lección anterior primero');
});

test('B28 · el aria-label sigue el progreso: completada, disponible o bloqueada', async ({ page }) => {
  await abrirLearn(page, { ...VACIO_MODULOS(), intro: [1, 2] });
  await expect(nodo(page, 'intro', 1)).toHaveAttribute('aria-label', /completada/);
  await expect(nodo(page, 'intro', 3)).toHaveAttribute('aria-label', /disponible/);
  await expect(nodo(page, 'intro', 4)).toHaveAttribute('aria-label', /bloqueada/);
  await expect(nodo(page, 'intro', 3)).not.toHaveAttribute('aria-disabled', 'true');
});

test('B28 · el botón ✕ de la lección tiene nombre accesible y el foco se ve (outline) al llegar con Tab a un nodo', async ({ page }) => {
  await abrirLearn(page);
  await expect(page.locator('#closeModalBtn')).toHaveAttribute('aria-label', 'Cerrar lección');
  await nodo(page, 'intro', 1).focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');                 // foco por teclado → :focus-visible
  const contorno = await nodo(page, 'intro', 1).evaluate(n => { const c = getComputedStyle(n); return { estilo: c.outlineStyle, ancho: parseFloat(c.outlineWidth) }; });
  expect(contorno.estilo).not.toBe('none');
  expect(contorno.ancho).toBeGreaterThanOrEqual(2);
});

/* ═════════════ BUG 29 · «Cargando…» perpetuo ═════════════ */
const REINTENTAR = page => page.getByRole('button', { name: 'Reintentar' });
const TARJETAS = ['#badgeEntrega', '#badgeCalif', '#badgeCuestionario'];             // Examen Final · Mis Calificaciones · Foro
const PROYECTOS_OK = DATOS.alumno['/api/alumno/dashboard'];
/** Un servicio que falla (red caída) o no responde, y que luego «se recupera»: estado.modo = 'abortar' | 'colgar' | 'ok'. */
const servicio = (estado, ok) => () => (estado.modo === 'abortar' ? { __abortar: true } : estado.modo === 'colgar' ? { __colgar: true } : ok);
const sinCargando = async (page, sel) => { for (const t of sel) await expect(page.locator(t)).not.toContainText('Cargando'); };

test('B29 · panel del alumno OK: Examen Final, Mis Calificaciones y Foro ya no se quedan en «Cargando…»', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: DATOS.alumno });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/alumno.html');
  await expect(page.locator('#statAlumnoProyectos')).toHaveText('2');
  await sinCargando(page, TARJETAS);
  await expect(page.locator('#badgeCalif')).toContainText('92/100');
  await expect(REINTENTAR(page)).toBeHidden();
});

test('B29 · panel del alumno con la red caída: «No se pudo cargar» con botón «Reintentar»; al reintentar con red, carga', async ({ page }) => {
  const estado = { modo: 'abortar' };
  await simular(page, { rol: 'alumno', rutas: {
    '/api/alumno/dashboard': servicio(estado, PROYECTOS_OK), '/api/alumno/calificaciones': servicio(estado, DATOS.alumno['/api/alumno/calificaciones']) } });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/alumno.html');
  await expect(REINTENTAR(page)).toBeVisible({ timeout: 8000 });
  await expect(page.locator('#dashError')).toContainText('No se pudo cargar');
  await sinCargando(page, TARJETAS);
  await expect(page.locator('#badgeEntrega')).toContainText('No se pudo cargar');
  await guardarCaptura(page, 'b29_alumno_error');

  estado.modo = 'ok';                                                              // vuelve la red
  await REINTENTAR(page).click();
  await expect(page.locator('#statAlumnoProyectos')).toHaveText('2');
  await expect(REINTENTAR(page)).toBeHidden();
  await sinCargando(page, TARJETAS);
  await expect(page.locator('#badgeCalif')).toContainText('92/100');
});

test('B29 · panel del alumno con el servidor colgado: a los 5 s sale «No se pudo cargar. Reintentar» (ni antes ni nunca)', async ({ page }) => {
  test.setTimeout(40000);
  const estado = { modo: 'colgar' };
  await simular(page, { rol: 'alumno', rutas: {
    '/api/alumno/dashboard': servicio(estado, PROYECTOS_OK), '/api/alumno/calificaciones': servicio(estado, DATOS.alumno['/api/alumno/calificaciones']) } });
  await page.setViewportSize({ width: 1280, height: 720 });
  const t0 = Date.now();
  await page.goto('/alumno.html');
  await page.waitForTimeout(3000);
  await expect(page.locator('#badgeEntrega')).toContainText('Cargando');              // a los 3 s todavía espera: no se rinde antes de tiempo
  await expect(REINTENTAR(page)).toBeVisible({ timeout: 9000 });
  const seg = (Date.now() - t0) / 1000;
  expect(seg, 'segundos hasta mostrar «Reintentar»').toBeGreaterThanOrEqual(4.5);
  expect(seg).toBeLessThanOrEqual(8);
  await sinCargando(page, TARJETAS);
  estado.modo = 'ok';
  await REINTENTAR(page).click();
  await expect(page.locator('#statAlumnoProyectos')).toHaveText('2');
});

test('B29 · panel del alumno con 401: sigue el aviso de sesión vencida del Fix 7 (sin «Reintentar»)', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/alumno/dashboard': { __status: 401, error: 'Token inválido' }, '/api/alumno/calificaciones': { __status: 401 } } });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/alumno.html');
  await expect(page.locator('#badgeEntrega')).toContainText('Sesión vencida');
  await expect(REINTENTAR(page)).toBeHidden();
});

test('B29 · panel del alumno: si solo fallan las calificaciones, Mis Calificaciones lo dice (no «Aún no tienes calificaciones»)', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { ...DATOS.alumno, '/api/alumno/calificaciones': { __abortar: true } } });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/alumno.html');
  await expect(page.locator('#statAlumnoProyectos')).toHaveText('2');
  await expect(page.locator('#badgeCalif')).toContainText('No se pudo cargar');
  await expect(REINTENTAR(page)).toBeVisible();
});

/* ── Mis Calificaciones (mis-calificaciones.html) ── */
for (const modo of ['abortar', 'colgar']) {
  test(`B29 · mis-calificaciones con el servidor ${modo === 'abortar' ? 'caído' : 'colgado'}: «No se pudieron cargar» con «Reintentar»; al reintentar carga`, async ({ page }) => {
    test.setTimeout(40000);
    const estado = { modo };
    await simular(page, { rol: 'alumno', rutas: { '/api/alumno/calificaciones': servicio(estado, DATOS.alumno['/api/alumno/calificaciones']) } });
    await page.setViewportSize({ width: 1280, height: 720 });
    const t0 = Date.now();
    await page.goto('/mis-calificaciones.html');
    await expect(REINTENTAR(page)).toBeVisible({ timeout: 9000 });
    if (modo === 'colgar') expect((Date.now() - t0) / 1000, 'segundos de espera').toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('#listaCalif')).toContainText('No se pudieron cargar');    // Bug 25: plural, «calificaciones»
    await expect(page.locator('#listaCalif')).not.toContainText('Cargando');
    await guardarCaptura(page, `b29_mis-calificaciones_${modo}`);
    estado.modo = 'ok';
    await REINTENTAR(page).click();
    await expect(page.locator('#listaCalif')).toContainText('92/100');
    await expect(REINTENTAR(page)).toBeHidden();
  });
}

test('B29 · mis-calificaciones con 401: aviso de sesión vencida, sin «Reintentar»', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/alumno/calificaciones': { __status: 401 } } });
  await page.goto('/mis-calificaciones.html');
  await expect(page.locator('#listaCalif')).toContainText('Sesión vencida');
  await expect(REINTENTAR(page)).toBeHidden();
});

/* ── Foro de preguntas (cuestionario.html) ── */
const PREGUNTAS_OK = { preguntas: [{ id: 5, titulo: '¿Por qué elegí un techo a dos aguas?', autor: NOMBRE, creado_en: '2026-12-01T10:00:00Z', total_respuestas: 2, cuerpo: 'Duda de diseño' }] };
for (const modo of ['abortar', 'colgar']) {
  test(`B29 · foro con el servidor ${modo === 'abortar' ? 'caído' : 'colgado'}: «No se pudo cargar» con «Reintentar»; al reintentar muestra las preguntas`, async ({ page }) => {
    test.setTimeout(40000);
    const estado = { modo };
    await simular(page, { rol: 'alumno', rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': servicio(estado, PREGUNTAS_OK) } });
    await page.setViewportSize({ width: 1280, height: 720 });
    const t0 = Date.now();
    await page.goto('/cuestionario.html');
    await expect(REINTENTAR(page)).toBeVisible({ timeout: 9000 });
    if (modo === 'colgar') expect((Date.now() - t0) / 1000, 'segundos de espera').toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('#listaPreguntas')).toContainText('No se pudo cargar');
    await guardarCaptura(page, `b29_foro_${modo}`);
    estado.modo = 'ok';
    await REINTENTAR(page).click();
    await expect(page.locator('#listaPreguntas')).toContainText('techo a dos aguas');
    await expect(REINTENTAR(page)).toBeHidden();
  });
}

test('B29 · foro con 401: aviso de sesión vencida, sin «Reintentar»', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': { __status: 401 } } });
  await page.goto('/cuestionario.html');
  await expect(page.locator('#listaPreguntas')).toContainText('Sesión vencida');
  await expect(REINTENTAR(page)).toBeHidden();
});

