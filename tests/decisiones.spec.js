// Decisiones 2, 3 y 4 (navegador). La API se simula (sin base de datos); el servidor real se prueba en cierre_sesion.test.js y ajustes.test.js.
//
//  D2 · El panel de soporte (Ayuda) cerrado seguía ocupando la esquina inferior derecha con opacity:0 y se tragaba los clics:
//       src/Css/soporte.css  →  .sp-panel[hidden]{display:none}
//       Se prueba con CLIC REAL (sin dispatchEvent) en el modal de tiempo del maestro, en el detalle de usuario del admin y en el
//       modal de Ajustes de cuenta, en una ventana de 1100 px donde el panel cubría la tabla y la mitad derecha de los modales.
//  D3 · Las fotos subidas (data:image/...;base64) no se veían en «Mi perfil» del alumno ni en Configuración del admin porque solo
//       se pintaban las https. Ahora se pintan las dos; cualquier otra cosa (data:text/html, javascript:...) sigue sin pintarse.
//       El maestro no tiene pantalla «Mi perfil»: su foto se ve en las barras lateral y superior (D3c).
//  D4 · En la pestaña Ajustes del alumno el texto «El correo … no se cambia desde aquí» ya no es cierto: ahora se puede cambiar
//       (texto corregido el 9 dic: manda al botón «Ajustes de cuenta» del engranaje, no al «icono de usuario»)
//       desde el modal de Ajustes de cuenta.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const tokenDe = rol => `x.${b64({ id: 7, nombre_completo: 'Prueba Usuario', rol_nombre: rol, email: 'prueba@example.test' })}.y`;
const TIEMPO_OK = {
  teoria_segundos: 8100, simulador_segundos: 3600, total_segundos: 11700,
  teoria_formato: '2h 15min', simulador_formato: '1h 0min', total_formato: '3h 15min',
};
const FOTO_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const GENERICAS = {
  '/api/progreso-modulos': { completed: { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] } },
  '/api/entrega': { entregado: false },
  '/api/alumno/dashboard': { resumen: { total: 0, completados: 0 }, proyectos: [], actividad: [] },
  '/api/alumno/calificaciones': { calificaciones: [] },
  '/api/maestro/cursos': { cursos: [{ id: 1, titulo: 'Construcción de casa habitación', total_alumnos: 2 }] },
  '/api/maestro/alumnos': {
    alumnos: [
      { id: 11, nombre_completo: 'Ana Núñez', email: 'ana@x.test', curso: 'Construcción de casa habitación', curso_id: 1, entregado_en: '2026-12-02T10:00:00Z', calificacion_final: null, estado_general: 'en_progreso', progreso: { buildPhase: 3 } },
      { id: 12, nombre_completo: 'Luis Pérez', email: 'luis@x.test', curso: 'Construcción de casa habitación', curso_id: 1, entregado_en: null, estado_general: 'en_progreso' },
    ],
  },
  '/api/admin/stats': { total_usuarios: 3, total_alumnos: 1, total_maestros: 1, total_rutas: 1, promedio_general: 88 },
  '/api/admin/users': {
    users: [
      { id: 7, nombre_completo: 'Prueba Usuario', email: 'prueba@example.test', rol: 'admin', creado_en: '2026-01-01T00:00:00Z' },
      { id: 11, nombre_completo: 'Ana Núñez', email: 'ana@x.test', rol: 'alumno', creado_en: '2026-02-01T00:00:00Z' },
      { id: 12, nombre_completo: 'Mario Docente', email: 'mario@x.test', rol: 'maestro', creado_en: '2026-03-01T00:00:00Z' },
    ],
  },
  '/api/admin/proyectos': { proyectos: [] },
  '/api/admin/actividad': { eventos: [] },
  '/api/maestro/actividad': { actividad: [] },
};

/** Simula la API con la sesión del rol dado. ctx guarda lo que la página mandó y el «usuario» que el servidor tendría. */
async function simular(page, rol, { foto = null, ancho = 1280 } = {}) {
  const ctx = {
    errores: [], me: [], fotos: [], calificaciones: [], tiempoPedidos: [],
    usuario: { id: 7, nombre_completo: 'Prueba Usuario', email: 'prueba@example.test', rol_nombre: rol, edad: null, genero: null, carrera: null, autoriza_compartir_datos: false, foto_perfil: foto, creado_en: '2026-01-01T00:00:00Z' },
  };
  page.on('pageerror', e => ctx.errores.push(e.message));
  page.on('dialog', d => d.dismiss());
  await page.addInitScript(t => { if (!sessionStorage.getItem('__sembrado')) { sessionStorage.setItem('__sembrado', '1'); localStorage.setItem('token', t); } }, tokenDe(rol));
  await page.route('https://lh3.googleusercontent.com/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(FOTO_PNG.split(',')[1], 'base64') }));
  await page.route('**/api/**', async route => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const cuerpo = () => JSON.parse(req.postData() || '{}');
    if (p === '/api/auth/me' && req.method() === 'GET') return json(route, { user: ctx.usuario });
    if (p === '/api/auth/me' && req.method() === 'PUT') {
      const c = cuerpo(); ctx.me.push(c); Object.assign(ctx.usuario, c);
      return json(route, { message: 'Perfil actualizado', token: tokenDe(rol), user: ctx.usuario });
    }
    if (p === '/api/auth/foto' && req.method() === 'PUT') { const c = cuerpo(); ctx.fotos.push(c); ctx.usuario.foto_perfil = c.foto_base64; return json(route, { message: 'Foto actualizada' }); }
    if (p === '/api/auth/foto' && req.method() === 'DELETE') { ctx.usuario.foto_perfil = null; return json(route, { message: 'Foto eliminada' }); }
    const alumno = p.match(/^\/api\/tiempo\/alumno\/(\d+)$/);
    if (alumno) { ctx.tiempoPedidos.push(Number(alumno[1])); return json(route, TIEMPO_OK); }
    const califica = p.match(/^\/api\/maestro\/calificaciones\/(\d+)$/);
    if (califica && req.method() === 'PUT') { ctx.calificaciones.push({ alumno: Number(califica[1]), ...cuerpo() }); return json(route, { message: 'Calificación guardada' }); }
    return json(route, GENERICAS[p] ?? {});
  });
  await page.setViewportSize({ width: ancho, height: 800 });
  return ctx;
}
const PAGINA = { alumno: '/alumno.html', maestro: '/maestro.html', admin: '/PanelAdministrativo.html' };
async function abrir(page, rol, opciones) {
  const ctx = await simular(page, rol, opciones);
  await page.goto(PAGINA[rol]);
  await expect(page.locator('#btnAjustesCuenta')).toBeVisible();
  return ctx;
}
async function captura(page, nombre, alto = 800) {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: alto });
  await page.waitForTimeout(900);           // los modales entran con animación; algunas animaciones de la página no acaban nunca, por eso no se espera a todas
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
}
/** Una imagen reconocible (degradado + silueta) para las capturas; en las pruebas da igual cuál sea. */
async function fotoBuffer(page, ancho = 400, alto = 300) {
  const url = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#f2994a'); g.addColorStop(1, '#2d6a4f');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fdf6e3'; x.beginPath(); x.arc(w / 2, h * 0.38, h * 0.2, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(w / 2, h * 0.92, h * 0.38, h * 0.34, 0, Math.PI, 0); x.fill();
    return c.toDataURL('image/png');
  }, [ancho, alto]);
  return Buffer.from(url.split(',')[1], 'base64');
}
const subirFoto = async (page) => {
  await page.locator('#btnAjustesCuenta').click();
  await expect(page.locator('#modalAjustesCuenta')).toBeVisible();
  await page.locator('#ajmFotoArchivo').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: await fotoBuffer(page) });
  await expect(page.locator('#ajmMsgFoto')).toContainText('Foto actualizada');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalAjustesCuenta')).toBeHidden();
};
const imagenCargada = img => img.evaluate(i => i.complete && i.naturalWidth > 0);

/* ═════════════ D2 · el panel de soporte cerrado ya no se traga los clics ═════════════ */

test('D2 · cerrado, el panel de soporte no ocupa lugar ni recibe clics: ni el puntero ni el árbol de accesibilidad lo ven', async ({ page }) => {
  await abrir(page, 'maestro', { ancho: 1100 });
  const panel = page.locator('#soportePanel');
  await expect(panel).toBeHidden();
  expect(await panel.evaluate(el => getComputedStyle(el).display)).toBe('none');
  // el punto donde estaba el panel (esquina inferior derecha) ya es del contenido de la página
  const encima = await page.evaluate(() => document.elementFromPoint(1000, 450)?.closest('.sp-panel') ? 'soporte' : 'pagina');
  expect(encima).toBe('pagina');
  await expect(page.getByRole('dialog')).toHaveCount(0);            // y un panel cerrado no cuenta como diálogo abierto
});

test('D2b · el botón Ayuda sigue abriendo y cerrando el panel de soporte', async ({ page }) => {
  await abrir(page, 'maestro', { ancho: 1100 });
  const panel = page.locator('#soportePanel');
  await page.locator('.sp-lanzador').click();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveClass(/abierto/);
  await expect.poll(() => panel.evaluate(el => Number(getComputedStyle(el).opacity))).toBe(1);   // la transición dura 0,2 s
  await page.locator('.sp-lanzador').click();
  await expect(panel).toBeHidden();
});

test('D2c · modal de tiempo del MAESTRO con clic real: abre desde la tabla, muestra los 3 tiempos y sus botones responden', async ({ page }) => {
  const ctx = await abrir(page, 'maestro', { ancho: 1100 });
  await page.evaluate(() => window.switchTab('tab-alumnos'));
  const boton = page.locator('#alumnosTableBody [data-accion="detalle-alumno"][data-id="11"]');
  const modal = page.locator('#modalAlumno');

  await boton.click();                                               // clic REAL (antes lo tapaba el panel de soporte)
  await expect(modal).toHaveClass(/visible/);
  await expect(modal.locator('.tm-item[data-campo="teoria"] .tm-valor')).toHaveText('2h 15min');
  await expect(modal.locator('.tm-item[data-campo="simulador"] .tm-valor')).toHaveText('1h 0min');
  await expect(modal.locator('.tm-item[data-campo="total"] .tm-valor')).toHaveText('3h 15min');

  await modal.locator('#btnCancelarAlumno').click();
  await expect(modal).not.toHaveClass(/visible/);

  await boton.click();
  await modal.locator('#alNota').fill('90');
  await modal.locator('#btnGuardarAlumno').click();
  await expect.poll(() => ctx.calificaciones).toEqual([{ alumno: 11, calificacion_final: 90 }]);

  await boton.click();
  await modal.locator('#btnCloseAlumno').click();
  await expect(modal).not.toHaveClass(/visible/);
  expect(ctx.tiempoPedidos.length).toBeGreaterThanOrEqual(3);
  expect(ctx.errores).toEqual([]);
});

test('D2c2 · captura: el modal de tiempo del maestro abierto con clic real', async ({ page }) => {
  await abrir(page, 'maestro');
  await page.evaluate(() => window.switchTab('tab-alumnos'));
  await page.locator('#alumnosTableBody [data-accion="detalle-alumno"][data-id="11"]').click();
  await expect(page.locator('#modalAlumno')).toHaveClass(/visible/);
  await expect(page.locator('#modalAlumno .tm-item[data-campo="total"] .tm-valor')).toHaveText('3h 15min');
  await captura(page, 'decision2_modal_tiempo_clic_real');
});

test('D2d · detalle de usuario del ADMIN con clic real: abre desde la tabla, muestra los 3 tiempos y se cierra', async ({ page }) => {
  const ctx = await abrir(page, 'admin');
  await page.evaluate(() => window.switchTab('tab-usuarios'));
  const modal = page.locator('#modalUsuarioDetalle');
  await page.locator('#usersTableBody .btn-detalle[data-id="11"]').click();
  await expect(modal).toHaveClass(/visible/);
  await expect(modal.locator('.tm-item[data-campo="total"] .tm-valor')).toHaveText('3h 15min');
  await modal.locator('#btnCerrarUsuarioDetalle').click();
  await expect(modal).not.toHaveClass(/visible/);
  expect(ctx.tiempoPedidos).toEqual([11]);
});

for (const rol of ['alumno', 'maestro', 'admin']) {
  test(`D2e · ${rol}: el modal de Ajustes de cuenta responde a clics reales en sus botones (ventana de 1100 px)`, async ({ page }) => {
    const ctx = await abrir(page, rol, { ancho: 1100 });
    await page.locator('#btnAjustesCuenta').click();
    await expect(page.locator('#modalAjustesCuenta')).toBeVisible();
    await page.locator('#ajmNombre').fill('Nombre Nuevo');
    await page.locator('#ajmGuardarNombre').click();
    await expect(page.locator('#ajmMsgNombre')).toContainText('Nombre guardado');
    expect(ctx.me).toEqual([{ nombre_completo: 'Nombre Nuevo' }]);
    await page.locator('#ajmEmail').fill('abc');
    await page.locator('#ajmGuardarEmail').click();
    await expect(page.locator('#ajmMsgEmail')).toContainText('formato');
    await page.locator('#ajmSubirFoto').hover();
    await page.locator('#ajmCerrar').click();
    await expect(page.locator('#modalAjustesCuenta')).toBeHidden();
  });
}

/* ═════════════ D3 · las fotos base64 se ven en Mi perfil y en Configuración ═════════════ */

test('D3 · ALUMNO: sube una foto desde Ajustes de cuenta y se ve en «Mi perfil» sin recargar; sigue viéndose al recargar', async ({ page }) => {
  const ctx = await abrir(page, 'alumno');
  await subirFoto(page);
  expect(ctx.fotos).toHaveLength(1);
  const subida = ctx.fotos[0].foto_base64;
  expect(subida).toMatch(/^data:image\/jpeg;base64,/);

  await page.locator('#nav-perfil').click();
  const img = page.locator('#tab-perfil .pf-avatar img');
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('src', subida);
  expect(await imagenCargada(img)).toBe(true);

  await page.reload();
  await page.locator('#nav-perfil').click();
  await expect(page.locator('#tab-perfil .pf-avatar img')).toHaveAttribute('src', subida);
  expect(ctx.errores).toEqual([]);
  await captura(page, 'decision3_mi_perfil_foto_base64');
});

test('D3b · ADMIN: sube una foto y se ve en Configuración sin recargar; sigue viéndose al recargar', async ({ page }) => {
  const ctx = await abrir(page, 'admin');
  await subirFoto(page);
  const subida = ctx.fotos[0].foto_base64;

  await page.locator('#nav-configuracion').click();
  const img = page.locator('#cfPerfil .cf-avatar img');
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('src', subida);
  expect(await imagenCargada(img)).toBe(true);

  await page.reload();
  await page.locator('#nav-configuracion').click();
  await expect(page.locator('#cfPerfil .cf-avatar img')).toHaveAttribute('src', subida);
  expect(ctx.errores).toEqual([]);
});

test('D3c · MAESTRO (no tiene «Mi perfil»): sube una foto y se ve en las barras lateral y superior, también al recargar', async ({ page }) => {
  const ctx = await abrir(page, 'maestro');
  await subirFoto(page);
  const subida = ctx.fotos[0].foto_base64;
  for (const id of ['sidebarAvatar', 'topbarAvatar']) await expect(page.locator(`#${id} img`)).toHaveAttribute('src', subida);
  await page.reload();
  for (const id of ['sidebarAvatar', 'topbarAvatar']) await expect(page.locator(`#${id} img`)).toHaveAttribute('src', subida);
  expect(await page.locator('#maestro-perfil, #tab-perfil').count()).toBe(0);     // confirma que ese rol no tiene pantalla de perfil
});

test('D3d · la foto https (la de Google) se sigue viendo igual en Mi perfil y en Configuración', async ({ page }) => {
  const foto = 'https://lh3.googleusercontent.com/a/foto-de-prueba';
  await abrir(page, 'alumno', { foto });
  await page.locator('#nav-perfil').click();
  const a = page.locator('#tab-perfil .pf-avatar img');
  await expect(a).toHaveAttribute('src', foto);
  expect(await imagenCargada(a)).toBe(true);

  const otra = await page.context().newPage();
  await abrir(otra, 'admin', { foto });
  await otra.locator('#nav-configuracion').click();
  await expect(otra.locator('#cfPerfil .cf-avatar img')).toHaveAttribute('src', foto);
});

test('D3e · lo que no es una imagen base64 (data:text/html, javascript:, http) NO se pinta como foto de perfil', async ({ page }) => {
  for (const malo of ['data:text/html;base64,PGgxPmhvbGE8L2gxPg==', 'javascript:alert(1)', 'http://example.test/foto.png', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=']) {
    const p = await page.context().newPage();
    const ctx = await abrir(p, 'alumno', { foto: malo });
    await p.locator('#nav-perfil').click();
    await expect(p.locator('#tab-perfil .pf-avatar .pf-iniciales')).toBeVisible();
    await expect(p.locator('#tab-perfil .pf-avatar img')).toHaveCount(0);
    expect(ctx.errores).toEqual([]);
    await p.close();
  }
  const a = await page.context().newPage();
  await abrir(a, 'admin', { foto: 'data:text/html;base64,PGgxPmhvbGE8L2gxPg==' });
  await a.locator('#nav-configuracion').click();
  await expect(a.locator('#cfPerfil .cf-avatar img')).toHaveCount(0);
});

/* ═════════════ D4 · texto de Ajustes del alumno ═════════════ */

test('D4 · la pestaña Ajustes del alumno ya no dice que el correo no se cambia: manda al modal de Ajustes', async ({ page }) => {
  await abrir(page, 'alumno');
  await page.locator('#nav-ajustes').click();
  const tab = page.locator('#tab-ajustes');
  await expect(tab.locator('small.aj-pista', { hasText: 'correo' })).toHaveText('Para cambiar el correo, usa «Ajustes de cuenta» (botón del engranaje, abajo en el menú lateral).');
  await expect(tab.getByText('no se cambia desde aquí')).toHaveCount(0);
  await expect(tab.getByText('El correo es tu usuario')).toHaveCount(0);
  await expect(tab.getByText('icono de usuario')).toHaveCount(0);              // la versión anterior mandaba al «icono de usuario», que abre «Mi perfil», no los ajustes
  // y el botón que nombra el texto existe, está en el menú lateral y abre el modal donde se cambia el correo
  const boton = page.locator('#btnAjustesCuenta');
  await expect(boton).toContainText('Ajustes de cuenta');
  await expect(boton.locator('svg').first()).toBeVisible();
  await boton.click();
  await expect(page.locator('#ajmEmail')).toBeVisible();
});

/* ═════════════ D5 · el modal de Ajustes de cuenta no altera el diseño de la pestaña Ajustes del alumno ═════════════
   Las clases del modal se llamaban .aj-fila, .aj-msg, .aj-ayuda… igual que las de la pestaña (alumno.html, <style>) y la sobrescribían. */

test('D5 · la pestaña Ajustes del alumno conserva su diseño: filas de 2 columnas, ayuda y mensajes con sus márgenes', async ({ page }) => {
  await abrir(page, 'alumno');
  await page.locator('#nav-ajustes').click();
  const estilo = (selector, propiedades) => page.locator(selector).first().evaluate((el, props) => {
    const c = getComputedStyle(el); return Object.fromEntries(props.map(p => [p, c[p]]));
  }, propiedades);
  const fila = await estilo('#tab-ajustes .aj-fila', ['display', 'gridTemplateColumns']);
  expect(fila.display).toBe('grid');
  expect(fila.gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);        // Edad y Género, una al lado de la otra
  expect(await estilo('#tab-ajustes .aj-ayuda', ['fontSize', 'marginBottom'])).toEqual({ fontSize: '13px', marginBottom: '22px' });
  expect(await estilo('#tab-ajustes .aj-msg', ['marginBottom', 'fontSize'])).toEqual({ marginBottom: '12px', fontSize: '13px' });
  expect((await estilo('#tab-ajustes .aj-casilla', ['flexGrow'])).flexGrow).toBe('0');
  await captura(page, 'decision5_pestana_ajustes_alumno');
});

/* ═════════════ D2 (documentación) · docs/LIMITACIONES.md cuenta el efecto secundario de la regla .sp-panel[hidden] ═════════════ */

test('D2-doc · docs/LIMITACIONES.md documenta que el panel de soporte aparece sin fade-in (sin arreglarlo)', async () => {
  const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const doc = fs.readFileSync(path.join(raiz, 'docs', 'LIMITACIONES.md'), 'utf8');
  expect(doc).toContain('Panel de soporte: la regla .sp-panel[hidden]{display:none} aplicada en la Decisión 2 hace que el panel aparezca sin animación de fade-in.');
  expect(doc).toContain('Es cosmético; la animación de cierre sigue funcionando.');
  expect(doc).toContain("'void panel.offsetWidth;' antes del requestAnimationFrame en soporte.js (fuera del alcance de esta entrega)");
  // No se arregló: soporte.js sigue sin el reflujo forzado antes del requestAnimationFrame
  const js = fs.readFileSync(path.join(raiz, 'src', 'scripts', 'soporte.js'), 'utf8');
  expect(js).not.toMatch(/offsetWidth;\s*\n?\s*requestAnimationFrame\(\(\) => panel\.classList\.add\('abierto'\)\)/);
  expect(js).toContain("requestAnimationFrame(() => panel.classList.add('abierto'))");
});
