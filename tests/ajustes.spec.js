// Ajustes de la cuenta (navegador) · alumno, maestro y admin comparten el mismo modal «Ajustes de cuenta» (scripts/ajustes.js):
//   · se abre desde la barra lateral y tiene tres secciones: Datos personales, Cuenta (correo y contraseña) y Foto de perfil
//   · no hay un botón por campo: al cambiar algo aparece la barra flotante «Guardar cambios», que guarda todo junto
//     (si un campo está mal no se manda nada); la foto se guarda al momento, como antes
//   · el nombre y la foto se reflejan al instante en la barra lateral y en la superior, sin recargar
//   · una contraseña actual incorrecta NO cierra la sesión (el servidor responde 400, nunca 401)
//   · la foto se achica a 200×200 en el navegador y no se acepta un archivo de más de 1 MB
// La API se simula (sin base de datos); el servidor real se prueba en ajustes.test.js.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const tokenDe = (rol, nombre = 'Prueba Usuario', email = 'prueba@example.test') => `x.${b64({ id: 7, nombre_completo: nombre, rol_nombre: rol, email })}.y`;
const nombreDelToken = t => JSON.parse(Buffer.from(t.split('.')[1], 'base64').toString('utf8')).nombre_completo;
const emailDelToken = t => JSON.parse(Buffer.from(t.split('.')[1], 'base64').toString('utf8')).email;
const CLAVE_ACTUAL = 'Clave-actual-1';
const FOTO_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';   // PNG real de 1×1: tiene que poder decodificarse o el navegador la da por rota
const PAGINA = { alumno: '/alumno.html', maestro: '/maestro.html', admin: '/PanelAdministrativo.html' };
const GENERICAS = {
  '/api/progreso-modulos': { completed: { intro: [], math: [], science: [], engineering: [], tech: [], arts: [] } },
  '/api/entrega': { entregado: false },
  '/api/alumno/dashboard': { resumen: { total: 0, completados: 0 }, proyectos: [], actividad: [] },
  '/api/alumno/calificaciones': { calificaciones: [] },
  '/api/maestro/cursos': { cursos: [] },
  '/api/maestro/alumnos': { alumnos: [] },
  '/api/admin/stats': { total_usuarios: 1, total_alumnos: 0, total_maestros: 0, total_rutas: 0, promedio_general: 0 },
  '/api/admin/users': { users: [] },
  '/api/admin/proyectos': { proyectos: [] },
  '/api/admin/actividad': { eventos: [] },
  '/api/maestro/actividad': { actividad: [] },
};

/** Simula la API con la sesión del rol dado. ctx guarda lo que la página mandó y el «usuario» que el servidor tendría. */
async function simular(page, rol, { foto = null } = {}) {
  const ctx = {
    errores: [], me: [], email: [], password: [], foto: [], borrados: 0,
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
    const nuevoToken = () => tokenDe(rol, ctx.usuario.nombre_completo, ctx.usuario.email);
    if (p === '/api/auth/me' && req.method() === 'GET') return json(route, { user: ctx.usuario });
    if (p === '/api/auth/me' && req.method() === 'PUT') {
      const c = cuerpo(); ctx.me.push(c);
      Object.assign(ctx.usuario, c);
      return json(route, { message: 'Perfil actualizado', token: nuevoToken(), user: ctx.usuario });
    }
    if (p === '/api/auth/email' && req.method() === 'PUT') {
      const c = cuerpo(); ctx.email.push(c);
      if (c.nuevo_email === 'ocupado@example.test') return json(route, { error: 'Email ya registrado' }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(c.nuevo_email))) return json(route, { error: 'El correo no tiene un formato válido' }, 400);
      ctx.usuario.email = c.nuevo_email;
      return json(route, { message: 'Correo actualizado', token: nuevoToken(), user: ctx.usuario });
    }
    if (p === '/api/auth/password' && req.method() === 'PUT') {
      const c = cuerpo(); ctx.password.push(c);
      if (c.password_actual !== CLAVE_ACTUAL) return json(route, { error: 'La contraseña actual no es correcta' }, 400);
      return json(route, { message: 'Contraseña actualizada' });
    }
    if (p === '/api/auth/foto' && req.method() === 'PUT') {
      const c = cuerpo(); ctx.foto.push(c);
      ctx.usuario.foto_perfil = c.foto_base64;
      return json(route, { message: 'Foto actualizada' });
    }
    if (p === '/api/auth/foto' && req.method() === 'DELETE') {
      ctx.borrados++; ctx.usuario.foto_perfil = null;
      return json(route, { message: 'Foto eliminada' });
    }
    return json(route, GENERICAS[p] ?? {});
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  return ctx;
}
async function abrirPagina(page, rol, opciones) {
  const ctx = await simular(page, rol, opciones);
  await page.goto(PAGINA[rol]);
  await expect(page.locator('#btnAjustesCuenta')).toBeVisible();
  return ctx;
}
async function abrirModal(page) {
  await page.locator('#btnAjustesCuenta').click();            // clic REAL: el modal tiene que quedar por encima del panel de soporte
  await expect(page.locator('#modalAjustesCuenta')).toBeVisible();
}
async function captura(page, nombre, alto = 800) {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: alto });
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());   // sin anillo de foco en la imagen
  await page.screenshot({ path: path.join(CAPTURAS, `${nombre}.png`) });
}
async function pngBuffer(page, ancho = 400, alto = 300) {
  const url = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    x.fillStyle = '#d9534f'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#3b82f6'; x.fillRect(w / 2, 0, w / 2, h);
    return c.toDataURL('image/png');
  }, [ancho, alto]);
  return Buffer.from(url.split(',')[1], 'base64');
}
const mensaje = (page, id) => page.locator(`#${id}`);
const barra = page => page.locator('#ajmBarra');
const guardarCambios = page => page.locator('#ajmGuardarCambios').click();

/* ═════════════ A1–A3 · el modal existe en los tres roles ═════════════ */

for (const [clave, rol, id] of [['A1', 'alumno', 'alumno'], ['A2', 'maestro', 'maestro'], ['A3', 'admin', 'admin']]) {
  test(`${clave} · ${rol}: «Ajustes de cuenta» abre el modal con Datos personales, Cuenta y Foto de perfil`, async ({ page }) => {
    const ctx = await abrirPagina(page, rol);
    await abrirModal(page);
    const modal = page.locator('#modalAjustesCuenta');
    await expect(modal).toHaveAttribute('role', 'dialog');
    await expect(modal.getByRole('heading', { name: 'Datos personales', exact: true })).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Cuenta', exact: true })).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Foto de perfil', exact: true })).toBeVisible();
    // se rellena con lo que el servidor tiene
    await expect(page.locator('#ajmNombre')).toHaveValue('Prueba Usuario');
    await expect(page.locator('#ajmEmail')).toHaveValue('prueba@example.test');
    // ya no hay botón por campo; la barra «Guardar cambios» solo aparece cuando algo cambió
    for (const b of ['ajmGuardarNombre', 'ajmGuardarEmail', 'ajmGuardarPass']) await expect(page.locator(`#${b}`)).toHaveCount(0);
    await expect(page.locator('#ajmSubirFoto')).toBeVisible();
    await expect(barra(page)).not.toHaveClass(/visible/);
    await page.locator('#ajmNombre').fill('Otro Nombre');
    await expect(barra(page)).toHaveClass(/visible/);
    await expect(page.locator('#ajmBarraTxt')).toContainText('1 cambio');
    await page.locator('#ajmNombre').fill('Prueba Usuario');           // volver al valor original quita el cambio
    await expect(barra(page)).not.toHaveClass(/visible/);
    // el consentimiento para compartir datos es solo del alumno
    await expect(page.locator('#ajmConsentimiento')).toHaveCount(rol === 'alumno' ? 1 : 0);
    expect(ctx.errores).toEqual([]);
    await captura(page, `ajustes_modal_${id}`, 1300);
  });
}

test('A3b · el modal se cierra con la X y con Esc, y el foco vuelve al botón que lo abrió', async ({ page }) => {
  await abrirPagina(page, 'maestro');
  await abrirModal(page);
  await page.locator('#ajmCerrar').click();
  await expect(page.locator('#modalAjustesCuenta')).toBeHidden();
  await expect(page.locator('#btnAjustesCuenta')).toBeFocused();
  await abrirModal(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#modalAjustesCuenta')).toBeHidden();
  await expect(page.locator('#btnAjustesCuenta')).toBeFocused();
});

/* ═════════════ A4 · datos personales: un solo «Guardar cambios» ═════════════ */

for (const rol of ['alumno', 'maestro', 'admin']) {
  test(`A4 · ${rol}: guardar el nombre manda SOLO el nombre y barra lateral, barra superior y token se ponen al día sin recargar`, async ({ page }) => {
    const ctx = await abrirPagina(page, rol);
    await abrirModal(page);
    await page.locator('#ajmNombre').fill('  Ana María Núñez  ');
    await guardarCambios(page);
    await expect(page.locator('#ajmBarraTxt')).toContainText('Cambios guardados');
    expect(ctx.me).toEqual([{ nombre_completo: 'Ana María Núñez' }]);
    await expect(page.locator('.sidebar-footer .user-name-text, .sidebar-footer .user-details strong').first()).toHaveText('Ana María Núñez');
    await expect(page.locator('#topbarUserName')).toHaveText('Ana María Núñez');
    await expect(page.locator('#sidebarAvatar')).toHaveText('AM');
    await expect(page.locator('#topbarAvatar')).toHaveText('AM');
    expect(nombreDelToken(await page.evaluate(() => localStorage.getItem('token')))).toBe('Ana María Núñez');
    expect(ctx.errores).toEqual([]);
  });
}

test('A4b · un nombre vacío o una edad fuera de rango no se mandan; edad, género, carrera y consentimiento (alumno) se guardan juntos', async ({ page }) => {
  const ctx = await abrirPagina(page, 'alumno');
  await abrirModal(page);
  await page.locator('#ajmNombre').fill('   ');
  await guardarCambios(page);
  await expect(mensaje(page, 'ajmMsgNombre')).toContainText('Escribe tu nombre');
  expect(ctx.me).toEqual([]);
  await page.locator('#ajmNombre').fill('Prueba Usuario');

  await page.locator('#ajmEdad').fill('4');
  await guardarCambios(page);
  await expect(mensaje(page, 'ajmMsgEdad')).toContainText('entre 5 y 120');
  expect(ctx.me).toEqual([]);

  await page.locator('#ajmEdad').fill('20');
  await page.locator('#ajmGenero').fill('No binario');
  await page.locator('#ajmCarrera').selectOption('otra');
  await page.locator('#ajmCarreraOtra').fill('Arquitectura');
  await page.locator('#ajmConsentimiento').check();
  await expect(page.locator('#ajmBarraTxt')).toContainText('4 cambios');
  await guardarCambios(page);
  await expect(page.locator('#ajmBarraTxt')).toContainText('Cambios guardados');

  expect(ctx.me).toEqual([{ edad: 20, genero: 'No binario', carrera: 'Arquitectura', autoriza_compartir_datos: true }]);
});

test('A4c · si un campo está mal no se manda NADA, aunque otros estén bien', async ({ page }) => {
  const ctx = await abrirPagina(page, 'maestro');
  await abrirModal(page);
  await page.locator('#ajmNombre').fill('');
  await page.locator('#ajmEmail').fill('nuevo@example.test');
  await expect(page.locator('#ajmBarraTxt')).toContainText('2 cambios');
  await guardarCambios(page);
  await expect(mensaje(page, 'ajmMsgNombre')).toContainText('Escribe tu nombre');
  await expect(page.locator('#ajmBarraTxt')).toContainText('Revisa el campo marcado');
  expect(ctx.me).toEqual([]);
  expect(ctx.email).toEqual([]);
});

test('A4d · Enter dentro de un campo guarda los cambios (igual que el botón)', async ({ page }) => {
  const ctx = await abrirPagina(page, 'admin');
  await abrirModal(page);
  await page.locator('#ajmNombre').fill('Ana Admin');
  await page.locator('#ajmNombre').press('Enter');
  await expect(page.locator('#ajmBarraTxt')).toContainText('Cambios guardados');
  expect(ctx.me).toEqual([{ nombre_completo: 'Ana Admin' }]);
});

/* ═════════════ A5–A7 · correo ═════════════ */

test('A5 · cambiar el correo manda el correo nuevo, avisa «Correo actualizado» y guarda el token nuevo', async ({ page }) => {
  const ctx = await abrirPagina(page, 'maestro');
  await abrirModal(page);
  await page.locator('#ajmEmail').fill('  Nuevo.Correo@Example.test ');
  await guardarCambios(page);
  await expect(page.locator('#ajmBarraTxt')).toContainText('Cambios guardados');
  expect(ctx.email).toEqual([{ nuevo_email: 'Nuevo.Correo@Example.test' }]);
  expect(emailDelToken(await page.evaluate(() => localStorage.getItem('token')))).toBe('Nuevo.Correo@Example.test');
  await expect(page).toHaveURL(/maestro\.html/);                // no se cerró la sesión
});

test('A6 · un correo que ya usa otra persona muestra el aviso del servidor y no cambia el token', async ({ page }) => {
  const ctx = await abrirPagina(page, 'alumno');
  const antes = await page.evaluate(() => localStorage.getItem('token'));
  await abrirModal(page);
  await page.locator('#ajmEmail').fill('ocupado@example.test');
  await guardarCambios(page);
  await expect(mensaje(page, 'ajmMsgEmail')).toContainText('Email ya registrado');
  expect(ctx.email.length).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBe(antes);
  await expect(page).toHaveURL(/alumno\.html/);
});

test('A7 · un correo sin formato válido, vacío o igual al actual NO se manda al servidor', async ({ page }) => {
  const ctx = await abrirPagina(page, 'admin');
  await abrirModal(page);
  for (const malo of ['abc', 'a@b', 'a b@c.com', '']) {
    await page.locator('#ajmEmail').fill(malo);
    await guardarCambios(page);
    await expect(mensaje(page, 'ajmMsgEmail')).toContainText(/correo/i);
  }
  await page.locator('#ajmEmail').fill('prueba@example.test');     // el mismo que ya tiene: no cuenta como cambio
  await expect(barra(page)).not.toHaveClass(/visible/);
  expect(ctx.email).toEqual([]);
});

/* ═════════════ A8–A9 · contraseña ═════════════ */

test('A8 · cambiar la contraseña con la actual correcta → «Contraseña actualizada» y los tres campos se vacían', async ({ page }) => {
  const ctx = await abrirPagina(page, 'maestro');
  await abrirModal(page);
  await page.locator('#ajmPassActual').fill(CLAVE_ACTUAL);
  await page.locator('#ajmPassNueva').fill('Otra-clave-99');
  await page.locator('#ajmPassConfirmar').fill('Otra-clave-99');
  await guardarCambios(page);
  await expect(page.locator('#ajmBarraTxt')).toContainText('Cambios guardados');
  expect(ctx.password).toEqual([{ password_actual: CLAVE_ACTUAL, password_nuevo: 'Otra-clave-99' }]);
  for (const id of ['ajmPassActual', 'ajmPassNueva', 'ajmPassConfirmar']) await expect(page.locator(`#${id}`)).toHaveValue('');
});

test('A9 · contraseña actual incorrecta → «Contraseña actual incorrecta» y la sesión SIGUE abierta', async ({ page }) => {
  const ctx = await abrirPagina(page, 'alumno');
  const antes = await page.evaluate(() => localStorage.getItem('token'));
  await abrirModal(page);
  await page.locator('#ajmPassActual').fill('incorrecta-123');
  await page.locator('#ajmPassNueva').fill('Otra-clave-99');
  await page.locator('#ajmPassConfirmar').fill('Otra-clave-99');
  await guardarCambios(page);
  await expect(mensaje(page, 'ajmMsgPass')).toContainText('Contraseña actual incorrecta');
  expect(ctx.password.length).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('token'))).toBe(antes);
  await expect(page).toHaveURL(/alumno\.html/);
  await expect(page.locator('#modalAjustesCuenta')).toBeVisible();
});

test('A9b · faltan campos, la nueva es corta, no coincide o es igual a la actual → no se manda nada', async ({ page }) => {
  const ctx = await abrirPagina(page, 'admin');
  await abrirModal(page);
  const probar = async (actual, nueva, conf, texto) => {
    await page.locator('#ajmPassActual').fill(actual);
    await page.locator('#ajmPassNueva').fill(nueva);
    await page.locator('#ajmPassConfirmar').fill(conf);
    await guardarCambios(page);
    await expect(mensaje(page, 'ajmMsgPass')).toContainText(texto);
  };
  await probar('', 'Otra-clave-99', 'Otra-clave-99', 'contraseña actual');
  await probar(CLAVE_ACTUAL, 'corta', 'corta', 'al menos 8');
  await probar(CLAVE_ACTUAL, 'Otra-clave-99', 'Distinta-clave-1', 'no coinciden');
  await probar(CLAVE_ACTUAL, CLAVE_ACTUAL, CLAVE_ACTUAL, 'distinta');
  expect(ctx.password).toEqual([]);
});

/* ═════════════ A10–A12 · foto ═════════════ */

test('A10 · subir una foto la manda en 200×200 JPEG y la pone en las dos barras (redonda, 40×40 en la lateral) sin recargar', async ({ page }) => {
  const ctx = await abrirPagina(page, 'alumno');
  await abrirModal(page);
  await page.locator('#ajmFotoArchivo').setInputFiles({ name: 'yo.png', mimeType: 'image/png', buffer: await pngBuffer(page, 400, 300) });
  await expect(mensaje(page, 'ajmMsgFoto')).toContainText('Foto actualizada');
  expect(ctx.foto.length).toBe(1);
  const enviada = ctx.foto[0].foto_base64;
  expect(enviada).toMatch(/^data:image\/jpeg;base64,/);
  expect(Buffer.from(enviada.split(',')[1], 'base64').length).toBeLessThan(1024 * 1024);
  const medidas = await page.evaluate(src => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.src = src; }), enviada);
  expect(medidas).toEqual([200, 200]);
  // las dos barras y la vista previa muestran la foto, y ya no las iniciales
  for (const id of ['sidebarAvatar', 'topbarAvatar']) {
    await expect(page.locator(`#${id} img`)).toHaveAttribute('src', enviada);
    expect((await page.locator(`#${id}`).innerText()).trim()).toBe('');
  }
  await expect(page.locator('#ajmFotoPrev img')).toHaveAttribute('src', enviada);
  const caja = await page.locator('#sidebarAvatar').boundingBox();
  expect([Math.round(caja.width), Math.round(caja.height)]).toEqual([40, 40]);
  expect(await page.locator('#sidebarAvatar').evaluate(el => getComputedStyle(el).borderRadius)).toBe('50%');
  expect(ctx.errores).toEqual([]);
  await page.keyboard.press('Escape');
  await captura(page, 'ajustes_sidebar_foto');
});

test('A10b · con una foto ya guardada, las dos barras la muestran al cargar la página (sin abrir el modal); sin foto, las iniciales', async ({ page }) => {
  const foto = FOTO_PNG;
  await abrirPagina(page, 'maestro', { foto });
  await expect(page.locator('#sidebarAvatar img')).toHaveAttribute('src', foto);
  await expect(page.locator('#topbarAvatar img')).toHaveAttribute('src', foto);
});

test('A10c · una foto https (la de Google) también se muestra; si otro script reescribe las iniciales, la foto vuelve', async ({ page }) => {
  const foto = 'https://lh3.googleusercontent.com/a/foto-de-prueba';
  await abrirPagina(page, 'admin', { foto });
  await expect(page.locator('#sidebarAvatar img')).toHaveAttribute('src', foto);
  await page.evaluate(() => { document.getElementById('sidebarAvatar').textContent = 'ZZ'; });
  await expect(page.locator('#sidebarAvatar img')).toHaveAttribute('src', foto);
});

test('A11 · un archivo de más de 1 MB o que no es JPG/PNG/WebP se rechaza en el navegador y no se manda', async ({ page }) => {
  const ctx = await abrirPagina(page, 'alumno');
  await abrirModal(page);
  const grande = Buffer.concat([await pngBuffer(page), Buffer.alloc(1024 * 1024 + 5)]);
  await page.locator('#ajmFotoArchivo').setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: grande });
  await expect(mensaje(page, 'ajmMsgFoto')).toContainText('La foto es demasiado grande');
  await page.locator('#ajmFotoArchivo').setInputFiles({ name: 'notas.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await expect(mensaje(page, 'ajmMsgFoto')).toContainText('JPG, PNG o WebP');
  await page.locator('#ajmFotoArchivo').setInputFiles({ name: 'roto.png', mimeType: 'image/png', buffer: Buffer.from('no soy una imagen de verdad') });
  await expect(mensaje(page, 'ajmMsgFoto')).toContainText(/no se pudo leer|imagen válida/i);
  expect(ctx.foto).toEqual([]);
  await expect(page.locator('#sidebarAvatar img')).toHaveCount(0);
});

test('A12 · eliminar la foto la borra en el servidor y las dos barras vuelven a las iniciales', async ({ page }) => {
  const foto = FOTO_PNG;
  const ctx = await abrirPagina(page, 'maestro', { foto });
  await abrirModal(page);
  await expect(page.locator('#ajmFotoPrev img')).toHaveAttribute('src', foto);
  await page.locator('#ajmEliminarFoto').click();
  await expect(mensaje(page, 'ajmMsgFoto')).toContainText('Foto eliminada');
  expect(ctx.borrados).toBe(1);
  await expect(page.locator('#sidebarAvatar img')).toHaveCount(0);
  await expect(page.locator('#topbarAvatar img')).toHaveCount(0);
  await expect(page.locator('#sidebarAvatar')).toHaveText('PU');
  await expect(page.locator('#ajmFotoPrev img')).toHaveCount(0);
  await expect(page.locator('#ajmEliminarFoto')).toBeDisabled();       // ya no hay nada que borrar
});
