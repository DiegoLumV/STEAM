// Seguridad de la plataforma (reporte de testers, 2 dic 2026): fixes 1, 2, 3 (parte del formulario), 7 y 8 (parte del cliente).
//   Fix 1  XSS: nombres/textos con HTML se muestran literales y NUNCA se ejecutan (alumno, learn, maestro, admin, mis-calificaciones, cuestionario)
//   Fix 2  Escalada de privilegios: el rol lo decide el SERVIDOR (/api/auth/me), no el token/localStorage del navegador
//   Fix 3  El formulario de registro envía el rol elegido y pide 8 caracteres como mínimo
//   Fix 7  Sesión vencida (401): limpia la sesión, redirige al inicio y las tarjetas dicen «Sesión vencida, vuelve a iniciar»
//   Fix 8  Si el servidor rechaza el progreso (400), learn.html se resincroniza con el avance real
// La API se simula (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
// Carga útil: texto con HTML + salida de atributo + <img onerror>. Si algo la ejecuta, window.__xss se define / aparece <img src="x">.
const X = '<b>test</b>"><img src=x onerror="window.__xss=(window.__xss||0)+1">';
const tokenDe = (rol, nombre = X, id = 7) => `x.${b64({ id, nombre_completo: nombre, rol_nombre: rol, email: 'e@x.test' })}.y`;
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });

/** Simula la API. `rutas` = { '/api/ruta': objeto | (url)=>objeto | {__status:401,...} }. `rolServidor` = lo que dice /api/auth/me. */
async function simular(page, { rol, rolServidor = rol, nombre = X, rutas = {}, demoraMe = 0, extraLocal = {} }) {
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(([t, extra]) => {
    if (sessionStorage.getItem('__sembrado')) return;           // solo en la primera carga: tras una redirección la sesión debe seguir borrada
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
    for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
  }, [tokenDe(rol, nombre), extraLocal]);
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === '/api/auth/me') {
      if (demoraMe) await new Promise(r => setTimeout(r, demoraMe));
      return json(route, { user: { id: 7, nombre_completo: nombre, email: 'e@x.test', rol_nombre: rolServidor, carrera: X, creado_en: '2026-01-01T00:00:00Z' } });
    }
    if (p in rutas) {
      const v = typeof rutas[p] === 'function' ? rutas[p](url, route.request()) : rutas[p];
      if (v && v.__status) { const { __status, ...cuerpo } = v; return json(route, cuerpo, __status); }
      return json(route, v);
    }
    return json(route, {});
  });
  return errores;
}
const esperarCalma = page => page.waitForTimeout(900);
async function sinEjecucion(page) {
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.evaluate(() => document.querySelectorAll('img[src="x"]').length)).toBe(0);
}
const literal = async (page, selector) => {
  const el = page.locator(selector).first();
  await expect(el).toContainText('<b>test</b>');   // el HTML se ve como texto
};

/* ═════════════ FIX 1 · XSS ═════════════ */
test('S1-a · alumno.html: nombre, proyectos, calificaciones y actividad con HTML se muestran literales', async ({ page }) => {
  await simular(page, {
    rol: 'alumno', rutas: {
      '/api/alumno/dashboard': { resumen: { total: 1, completados: 0 }, proyectos: [{ id: 1, nombre: X, descripcion: X, examen: 'en_progreso', objetivos_total: 2, objetivos_completos: 1 }], actividad: [{ tipo_accion: X, creado_en: '2026-01-01T00:00:00Z' }] },
      '/api/alumno/calificaciones': { calificaciones: [{ practica: X, ruta: X, fecha_realizacion: '2026-01-01T00:00:00Z', calificacion_final: 90 }] },
    },
  });
  await page.goto('/alumno.html');
  await esperarCalma(page);
  await literal(page, '#sidebar-user-learn');
  await expect(page.locator('#sidebar-user-learn b')).toHaveCount(0);
  await literal(page, '#alumnoProyectosCards');
  await literal(page, '#calificacionesTableBody');
  await sinEjecucion(page);
});

test('S1-b · alumno.html (modo proyecto): objetivos y datos del proyecto con HTML no se ejecutan', async ({ page }) => {
  await simular(page, {
    rol: 'alumno', rutas: {
      '/api/alumno/proyectos/1/dashboard': { proyecto: { id: 1, nombre: X, descripcion: X }, progreso: { objetivos_completos: 0, objetivos_total: 1 }, examen: { estado: 'no_iniciado' }, objetivos: [{ label: X, completo: false, requerido: 2, actual: 0 }], actividad: { eventos: [{ tipo_accion: X, creado_en: '2026-01-01T00:00:00Z' }] } },
      '/api/alumno/calificaciones': { calificaciones: [] },
    },
  });
  await page.goto('/alumno.html?proyecto=1');
  await esperarCalma(page);
  await literal(page, '#objetivosListaContainer');
  await sinEjecucion(page);
});

test('S1-c · learn.html: el nombre del usuario con HTML se muestra literal en la barra lateral', async ({ page }) => {
  await simular(page, { rol: 'alumno' });
  await page.goto('/learn.html');
  await esperarCalma(page);
  await literal(page, '#sidebar-user-learn');
  await expect(page.locator('#sidebar-user-learn b')).toHaveCount(0);
  await sinEjecucion(page);
});

test('S1-d · maestro.html: nombre, alumnos, cursos y actividad con HTML son literales; el nombre en «Desasignar» no inyecta código', async ({ page }) => {
  const MAL = "a');window.__xss=99;//";
  await simular(page, {
    rol: 'maestro', rutas: {
      '/api/maestro/cursos': { cursos: [{ id: 1, titulo: X, descripcion: X, total_alumnos: 2, orden_secuencia: 1 }] },
      '/api/maestro/alumnos': {
        alumnos: [
          { id: 5, nombre_completo: X, email: X, curso: X, curso_id: 1, estado_general: X, entregado_en: '2026-01-01T00:00:00Z', calificacion_final: null, progreso: {}, ultimo_guardado: null },
          { id: 6, nombre_completo: MAL, email: 'm@x.test', curso: 'C', curso_id: 1, estado_general: 'en_progreso', entregado_en: null, calificacion_final: null, progreso: {}, ultimo_guardado: null },
        ],
      },
      '/api/maestro/actividad': { actividad: [{ usuario: X, tipo_accion: 'login', creado_en: '2026-01-01T00:00:00Z' }] },   // Fix B: el feed del maestro ya no usa /api/admin
    },
  });
  await page.goto('/maestro.html');
  await esperarCalma(page);
  await literal(page, '#sidebar-user');
  await expect(page.locator('#sidebar-user b')).toHaveCount(0);
  await literal(page, '#alumnosTableBody');
  await literal(page, '#cursosRow');
  await literal(page, '#notifList');
  await page.evaluate(() => document.querySelector('#alumnosTableBody .btn-classroom-ghost').click());   // abre confirm() (se descarta); aquí se ejecutaba el código del nombre
  await esperarCalma(page);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await sinEjecucion(page);
});

test('S1-e · PanelAdministrativo.html: usuarios, proyectos, reportes y actividad con HTML son literales', async ({ page }) => {
  await simular(page, {
    rol: 'admin', rutas: {
      '/api/admin/stats': { total_usuarios: 1, actividad_por_tipo: [], usuarios_por_rol: [] },
      '/api/admin/users': { users: [{ id: 1, nombre_completo: X, email: X, rol: 'alumno', creado_en: '2026-01-01T00:00:00Z' }] },
      '/api/admin/proyectos': { proyectos: [{ id: 1, nombre: X, descripcion: X, activo: true, usos: 1, url_simulador: X }] },
      '/api/maestro/alumnos': { alumnos: [{ id: 5, nombre_completo: X, email: X, curso: X, estado_general: X, entregado_en: null, calificacion_final: null }] },
      '/api/admin/actividad': { actividad: [{ usuario: X, rol: 'admin', tipo_accion: 'login', creado_en: '2026-01-01T00:00:00Z', detalle: { n: X } }] },
    },
  });
  await page.goto('/PanelAdministrativo.html');
  await esperarCalma(page);
  await literal(page, '#sidebar-user');
  await expect(page.locator('#sidebar-user b')).toHaveCount(0);
  await literal(page, '#usersTableBody');
  await literal(page, '#reportTableBody');
  await literal(page, '#adminProfileDetails');
  await sinEjecucion(page);
});

test('S1-f · mis-calificaciones.html: nombre y calificaciones con HTML son literales', async ({ page }) => {
  await simular(page, {
    rol: 'alumno', rutas: { '/api/alumno/calificaciones': { calificaciones: [{ practica: X, ruta: X, fecha_realizacion: '2026-01-01T00:00:00Z', calificacion_final: 80 }] } },
  });
  await page.goto('/mis-calificaciones.html');
  await esperarCalma(page);
  await literal(page, '#sidebar-user-learn');
  await expect(page.locator('#sidebar-user-learn b')).toHaveCount(0);
  await literal(page, '#listaCalif');
  await sinEjecucion(page);
});

test('S1-g · cuestionario.html: el nombre del usuario con HTML se muestra literal', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': { preguntas: [] } } });
  await page.goto('/cuestionario.html');
  await esperarCalma(page);
  await literal(page, '#sidebar-user-learn');
  await expect(page.locator('#sidebar-user-learn b')).toHaveCount(0);
  await sinEjecucion(page);
});

/* ═════════════ FIX 2 · el rol lo decide el servidor ═════════════ */
const URL_INICIO = /\/index\.html$/;
for (const [pagina, permitidos, bloqueados] of [['PanelAdministrativo.html', ['admin'], ['alumno', 'maestro']], ['maestro.html', ['maestro', 'admin'], ['alumno']]]) {
  for (const rolReal of bloqueados) {
    test(`S2 · ${pagina}: token/localStorage dicen «admin» pero el servidor dice «${rolReal}» → redirige al inicio`, async ({ page }) => {
      await simular(page, { rol: 'admin', rolServidor: rolReal, extraLocal: { rol: 'admin', user: JSON.stringify({ rol_nombre: 'admin', rol: 'admin' }) } });
      await page.goto('/' + pagina);
      await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
    });
  }
  for (const rolReal of permitidos) {
    test(`S2 · ${pagina}: el servidor confirma «${rolReal}» → la página se queda y se muestra`, async ({ page }) => {
      await simular(page, { rol: rolReal, rolServidor: rolReal, nombre: 'Persona Prueba' });
      await page.goto('/' + pagina);
      await esperarCalma(page);
      await expect(page).toHaveURL(new RegExp(pagina.replace('.', '\\.') + '$'));
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).visibility)).toBe('visible');
    });
  }
  test(`S2 · ${pagina}: mientras el servidor verifica el rol, la página no se muestra (sin parpadeo del panel)`, async ({ page }) => {
    await simular(page, { rol: permitidos[0], rolServidor: permitidos[0], demoraMe: 1500, nombre: 'Persona Prueba' });
    await page.goto('/' + pagina, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).visibility)).toBe('hidden');
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).visibility), { timeout: 6000 }).toBe('visible');
  });
}

test('S2 · sin token en maestro.html o PanelAdministrativo.html → inicio', async ({ page }) => {
  await page.route('**/api/**', route => json(route, {}));
  await page.goto('/maestro.html');
  await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
  await page.goto('/PanelAdministrativo.html');
  await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
});

/* ═════════════ FIX 3 · formulario de registro ═════════════ */
test('S3 · registro: el campo pide 8 caracteres, se envía el rol elegido y la redirección sigue al rol que devuelve el servidor', async ({ page }) => {
  let cuerpo = null;
  await page.route('**/api/**', route => json(route, {}));                 // Playwright da prioridad a la ruta registrada al final
  // Tras registrarse, maestro.html pregunta al servidor quién es: el servidor confirma al maestro (con 401 la guarda lo devolvería al inicio, correctamente).
  await page.route('**/api/auth/me', route => json(route, { user: { id: 9, nombre_completo: 'Persona Prueba', email: 'p@x.test', rol_nombre: 'maestro' } }));
  await page.route('**/api/auth/register', async route => {
    cuerpo = route.request().postDataJSON();
    return json(route, { token: tokenDe('maestro', 'Persona Prueba'), user: { id: 9, nombre_completo: 'Persona Prueba', email: 'p@x.test', rol_nombre: 'maestro' } }, 201);
  });
  await page.goto('/index.html');
  await page.locator('#btnOpenLogin').click();
  await page.locator('#btnSwitchToRegister').click();
  await expect(page.locator('#regPassword')).toHaveAttribute('minlength', '8');
  await expect(page.locator('#regPassword')).toHaveAttribute('placeholder', /8/);
  await page.locator('#regName').fill('Persona Prueba');
  await page.locator('#regEmail').fill('p@x.test');
  await page.locator('#regPassword').fill('Clave-segura-1');
  await page.locator('input[name="regRole"][value="maestro"]').check({ force: true });
  await page.locator('#btnRegister').click();
  await expect(page).toHaveURL(/\/maestro\.html$/, { timeout: 8000 });
  await page.waitForTimeout(1500);                                          // la guarda ya respondió: sigue en maestro.html
  await expect(page).toHaveURL(/\/maestro\.html$/);
  expect(cuerpo.rol).toBe('maestro');
  expect(cuerpo.password).toBe('Clave-segura-1');
});

/* ═════════════ FIX 7 · sesión vencida ═════════════ */
test('S7 · alumno.html: con 401 las tarjetas dicen «Sesión vencida, vuelve a iniciar» (no «Cargando») y luego va al inicio con la sesión borrada', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/alumno/dashboard': { __status: 401, error: 'Token inválido o expirado' }, '/api/alumno/calificaciones': { __status: 401, error: 'Token inválido o expirado' } } });
  await page.goto('/alumno.html');
  for (const id of ['badgeEntrega', 'badgeCalif', 'badgeCuestionario']) {
    await expect(page.locator('#' + id)).toHaveText(/Sesión vencida, vuelve a iniciar/, { timeout: 5000 });
  }
  await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('user'))).toBeNull();
});

test('S7 · mis-calificaciones.html: con 401 muestra «Sesión vencida, vuelve a iniciar» y redirige', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/alumno/calificaciones': { __status: 401, error: 'Token inválido o expirado' } } });
  await page.goto('/mis-calificaciones.html');
  await expect(page.locator('#listaCalif')).toContainText('Sesión vencida, vuelve a iniciar', { timeout: 5000 });
  await expect(page.locator('#listaCalif')).not.toContainText('Todavía no tienes calificaciones');
  await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
});

test('S7 · cuestionario.html (foro): con 401 muestra «Sesión vencida, vuelve a iniciar» y redirige', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/entrega': { entregado: true }, '/api/preguntas': { __status: 401, error: 'Token inválido o expirado' } } });
  await page.goto('/cuestionario.html');
  await expect(page.locator('#listaPreguntas')).toContainText('Sesión vencida, vuelve a iniciar', { timeout: 5000 });
  await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
});

test('S7 · cualquier página: un 401 en una llamada de la API (learn.html) limpia la sesión y redirige', async ({ page }) => {
  await simular(page, { rol: 'alumno', rutas: { '/api/progreso-modulos': { __status: 401, error: 'Token inválido o expirado' } } });
  await page.goto('/learn.html');
  await expect(page).toHaveURL(URL_INICIO, { timeout: 8000 });
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
});

test('S7 · un 401 de «correo o contraseña incorrectos» en el login NO se trata como sesión vencida', async ({ page }) => {
  await page.route('**/api/**', route => json(route, {}));                 // el comodín va primero: las rutas específicas ganan
  await page.route('**/api/auth/me', route => json(route, { error: 'x' }, 401));
  await page.route('**/api/auth/login', route => json(route, { error: 'Correo o contraseña incorrectos' }, 401));
  await page.goto('/index.html');
  await page.locator('#btnOpenLogin').click();
  await page.locator('#loginEmail').fill('a@x.test');
  await page.locator('#loginPassword').fill('incorrecta1');
  await page.locator('#btnLogin').click();
  await expect(page.locator('#loginError')).toContainText('Correo o contraseña incorrectos');
  await page.waitForTimeout(2200);                          // pasa el retardo del redirect de sesión vencida
  await expect(page.locator('#loginError')).toBeVisible();
  await expect(page.locator('#loginError')).toContainText('Correo o contraseña incorrectos');
});

/* ═════════════ FIX 8 · cliente de progreso ═════════════ */
test('S8 · learn.html: si el servidor rechaza el progreso (400) la pantalla vuelve al avance real', async ({ page }) => {
  let puts = 0;
  const real = { intro: [1, 2], math: [], science: [], engineering: [], tech: [], arts: [] };
  await page.setViewportSize({ width: 1920, height: 1080 });
  await simular(page, {
    rol: 'alumno', nombre: 'Persona Prueba', rutas: {
      '/api/progreso-modulos': (url, req) => {
        if (req.method() === 'PUT') { puts++; return { __status: 400, error: 'La lección 4 de intro requiere haber completado la 3', completed: real }; }
        return { completed: real };
      },
    },
  });
  await page.goto('/learn.html');
  await page.waitForFunction(() => completed.intro.length === 2);
  await page.evaluate(() => { window.openLesson = () => {}; window.completeLesson('intro', 4); });   // un cliente manipulado salta la lección 3
  await expect.poll(() => puts).toBe(1);
  await expect.poll(() => page.evaluate(() => completed.intro.slice().sort().join(','))).toBe('1,2');
  await expect(page.locator('[data-module="intro"][data-lesson="4"]')).not.toHaveClass(/completed/);
});
