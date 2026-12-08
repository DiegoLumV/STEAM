// Bloque C · «Foro de preguntas funcional» (navegador): src/cuestionario.html
//   · límites y contadores de texto, sin alert(): todos los avisos van dentro de la página
//   · sin doble envío (botón bloqueado + una sola petición), mensajes claros si el servidor o la red fallan
//   · editar y borrar lo propio (con confirmación); un maestro / admin puede borrar lo ajeno
//   · si la comprobación de la entrega falla, NO se echa al usuario de la página
// La API se simula con estado (sin base de datos ni backend). Nunca toca el simulador.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const CAPTURAS = process.env.CAPTURAS_DIR || '';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
const json = (route, obj, status = 200) => route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(obj) });
const YO = 7;
const tokenDe = (rol = 'alumno') => `x.${b64({ id: YO, nombre_completo: 'Ana Prueba', rol_nombre: rol, email: 'ana@example.test' })}.y`;
const ahora = () => new Date().toISOString();

/**
 * Simula la API del foro con estado.
 *  opciones.rol        rol del token (alumno / maestro / admin)
 *  opciones.preguntas  [{ id, titulo, cuerpo, autor, autorId, respuestas: [{ id, cuerpo, autor, autorId }] }]
 *  opciones.entrega    cuerpo de GET /api/entrega, 'error500' o 'caida'
 *  opciones.fallos     { 'POST /api/preguntas': { status, cuerpo } | 'caida', ... }
 *  opciones.retener    ['POST /api/preguntas', ...] → esas peticiones esperan a ctx.liberar()
 *  opciones.total      total que dice la lista (para el aviso de «más recientes»)
 */
async function simular(page, { rol = 'alumno', preguntas, entrega = { entregado: true }, fallos = {}, retener = [], total } = {}) {
  const ctx = {
    llamadas: [], dialogos: [], errores: [], liberar: null,
    estado: (preguntas || [
      { id: '1', titulo: '¿Por qué cimentaste así?', cuerpo: 'Contexto A', autor: 'Ana Prueba', autorId: YO, respuestas: [{ id: '10', cuerpo: 'Porque el suelo era blando', autor: 'Ana Prueba', autorId: YO }, { id: '11', cuerpo: 'Respuesta de otra persona', autor: 'Luis Otro', autorId: 99 }] },
      { id: '2', titulo: '¿Pregunta de otro alumno?', cuerpo: 'Contexto B', autor: 'Luis Otro', autorId: 99, respuestas: [{ id: '12', cuerpo: 'Mi respuesta en su pregunta', autor: 'Ana Prueba', autorId: YO }] },
    ]).map(p => ({ creado_en: ahora(), ...p, respuestas: p.respuestas.map(r => ({ creado_en: ahora(), ...r })) })),
    sigId: 100,
  };
  page.on('pageerror', e => ctx.errores.push(e.message));
  page.on('dialog', d => { ctx.dialogos.push(d.message()); d.dismiss(); });
  await page.addInitScript(t => {
    if (sessionStorage.getItem('__sembrado')) return;
    sessionStorage.setItem('__sembrado', '1');
    localStorage.setItem('token', t);
    localStorage.setItem('user', JSON.stringify({ nombre_completo: 'Ana Prueba' }));
  }, tokenDe(rol));
  const frenado = new Promise(ok => { ctx.liberar = ok; });
  const moderador = rol === 'maestro' || rol === 'admin';
  const permisos = x => ({ es_mio: x.autorId === YO, puede_borrar: x.autorId === YO || moderador });
  const vistaPregunta = p => ({ id: p.id, titulo: p.titulo, cuerpo: p.cuerpo, creado_en: p.creado_en, autor: p.autor, ...permisos(p) });
  const vistaRespuesta = r => ({ id: r.id, cuerpo: r.cuerpo, creado_en: r.creado_en, autor: r.autor, ...permisos(r) });

  await page.route('**/api/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const clave = `${req.method()} ${url.pathname}`;
    const cuerpo = req.postData() ? JSON.parse(req.postData()) : undefined;
    ctx.llamadas.push({ metodo: req.method(), ruta: url.pathname, consulta: url.search, cuerpo });
    const patron = clave.replace(/\/\d+/g, '/:id');
    if (retener.includes(patron)) await frenado;
    const fallo = fallos[patron];
    if (fallo === 'caida') return route.abort('failed');
    if (fallo) return json(route, fallo.cuerpo, fallo.status);

    if (clave === 'GET /api/entrega') {
      if (entrega === 'caida') return route.abort('failed');
      if (entrega === 'error500') return json(route, { error: 'No se pudo consultar la entrega' }, 500);
      return json(route, entrega);
    }
    if (clave === 'GET /api/preguntas') {
      const lista = ctx.estado.slice().reverse().map(p => ({ id: p.id, titulo: p.titulo, cuerpo: p.cuerpo, creado_en: p.creado_en, autor: p.autor, total_respuestas: String(p.respuestas.length) }));
      return json(route, { preguntas: lista, total: total ?? lista.length });
    }
    if (clave === 'POST /api/preguntas') {
      const p = { id: String(++ctx.sigId), titulo: cuerpo.titulo, cuerpo: cuerpo.cuerpo, autor: 'Ana Prueba', autorId: YO, creado_en: ahora(), respuestas: [] };
      ctx.estado.push(p);
      return json(route, { id: p.id, creado_en: p.creado_en }, 201);
    }
    let m = url.pathname.match(/^\/api\/preguntas\/(\d+)$/);
    if (m) {
      const p = ctx.estado.find(x => x.id === m[1]);
      if (!p) return json(route, { error: 'Pregunta no encontrada' }, 404);
      if (req.method() === 'GET') return json(route, { pregunta: vistaPregunta(p), respuestas: p.respuestas.map(vistaRespuesta) });
      if (req.method() === 'PUT') { Object.assign(p, cuerpo); return json(route, { message: 'Pregunta actualizada', pregunta: vistaPregunta(p) }); }
      if (req.method() === 'DELETE') { ctx.estado = ctx.estado.filter(x => x !== p); return json(route, { message: 'Pregunta eliminada' }); }
    }
    m = url.pathname.match(/^\/api\/preguntas\/(\d+)\/respuestas$/);
    if (m && req.method() === 'POST') {
      const p = ctx.estado.find(x => x.id === m[1]);
      if (!p) return json(route, { error: 'Pregunta no encontrada' }, 404);
      const r = { id: String(++ctx.sigId), cuerpo: cuerpo.cuerpo, autor: 'Ana Prueba', autorId: YO, creado_en: ahora() };
      p.respuestas.push(r);
      return json(route, { id: r.id, creado_en: r.creado_en }, 201);
    }
    m = url.pathname.match(/^\/api\/respuestas\/(\d+)$/);
    if (m) {
      const p = ctx.estado.find(x => x.respuestas.some(r => r.id === m[1]));
      if (!p) return json(route, { error: 'Respuesta no encontrada' }, 404);
      const r = p.respuestas.find(x => x.id === m[1]);
      if (req.method() === 'PUT') { r.cuerpo = cuerpo.cuerpo; return json(route, { message: 'Respuesta actualizada', respuesta: { id: r.id, cuerpo: r.cuerpo } }); }
      if (req.method() === 'DELETE') { p.respuestas = p.respuestas.filter(x => x !== r); return json(route, { message: 'Respuesta eliminada' }); }
    }
    return json(route, {});
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  return ctx;
}
const abrir = async (page, opciones) => {
  const ctx = await simular(page, opciones);
  await page.goto('/cuestionario.html?proyecto=1');
  return ctx;
};
const abrirPregunta = async (page, titulo) => {
  await page.locator('.q-card', { hasText: titulo }).click();
  await expect(page.locator('#mqOverlay')).toHaveClass(/open/);
  await expect(page.locator('#mqTitulo')).toHaveText(titulo);
};
const de = (ctx, metodo, ruta) => ctx.llamadas.filter(l => l.metodo === metodo && l.ruta === ruta);
const captura = async (page, nombre) => { if (CAPTURAS) { fs.mkdirSync(CAPTURAS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: path.join(CAPTURAS, nombre + '.png'), fullPage: false }); } };
const abrirFormulario = async page => { await page.locator('#newQPlaceholder').click(); await expect(page.locator('#qForm')).toBeVisible(); };

/* ═════════════ Límites y contadores ═════════════ */
test('F · los campos tienen límite (200 / 2000 / 1000) y un contador que cuenta mientras se escribe', async ({ page }) => {
  const ctx = await abrir(page);
  await expect(page.locator('.q-card')).toHaveCount(2);
  await abrirFormulario(page);
  await expect(page.locator('#qTitulo')).toHaveAttribute('maxlength', '200');
  await expect(page.locator('#qCuerpo')).toHaveAttribute('maxlength', '2000');
  await expect(page.locator('#qTituloContador')).toHaveText('0/200');
  await page.locator('#qTitulo').fill('Hola');
  await page.locator('#qCuerpo').fill('12345');
  await expect(page.locator('#qTituloContador')).toHaveText('4/200');
  await expect(page.locator('#qCuerpoContador')).toHaveText('5/2000');
  await abrirPregunta(page, '¿Pregunta de otro alumno?');
  await expect(page.locator('#mqInput')).toHaveAttribute('maxlength', '1000');
  await page.locator('#mqInput').fill('abc');
  await expect(page.locator('#mqContador')).toHaveText('3/1000');
  expect(ctx.dialogos).toEqual([]);
  expect(ctx.errores).toEqual([]);
});

/* ═════════════ Publicar ═════════════ */
test('F · publicar con el título vacío avisa DENTRO de la página (sin alert) y no manda nada', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirFormulario(page);
  await page.locator('#btnPublicar').click();
  await expect(page.locator('#qError')).toBeVisible();
  await expect(page.locator('#qError')).toContainText('Escribe una pregunta antes de publicar');
  expect(de(ctx, 'POST', '/api/preguntas')).toHaveLength(0);
  expect(ctx.dialogos).toEqual([]);
  await page.locator('#qTitulo').fill('x');                       // al escribir, el aviso se va
  await expect(page.locator('#qError')).toBeHidden();
});

test('F · publicar manda título y contexto, cierra el formulario y la pregunta aparece en la lista', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirFormulario(page);
  await page.locator('#qTitulo').fill('  ¿Cómo se calcula el concreto?  ');
  await page.locator('#qCuerpo').fill('Usé 1:2:3');
  await page.locator('#btnPublicar').click();
  await expect(page.locator('.q-card', { hasText: '¿Cómo se calcula el concreto?' })).toBeVisible();
  await expect(page.locator('#qForm')).toBeHidden();
  const [peticion] = de(ctx, 'POST', '/api/preguntas');
  expect(peticion.cuerpo).toEqual({ proyecto_id: 1, titulo: '¿Cómo se calcula el concreto?', cuerpo: 'Usé 1:2:3' });
  expect(ctx.dialogos).toEqual([]);
});

test('F · mientras se publica el botón se bloquea («Publicando…»): un doble clic manda UNA sola petición', async ({ page }) => {
  const ctx = await abrir(page, { retener: ['POST /api/preguntas'] });
  await abrirFormulario(page);
  await page.locator('#qTitulo').fill('¿Una sola vez?');
  await page.locator('#btnPublicar').evaluate(b => { b.click(); b.click(); });   // dos clics seguidos, antes de que responda el servidor
  await expect(page.locator('#btnPublicar')).toBeDisabled();
  await expect(page.locator('#btnPublicar')).toContainText('Publicando');
  await page.waitForTimeout(200);
  expect(de(ctx, 'POST', '/api/preguntas')).toHaveLength(1);
  ctx.liberar();
  await expect(page.locator('.q-card', { hasText: '¿Una sola vez?' })).toBeVisible();
  expect(de(ctx, 'POST', '/api/preguntas')).toHaveLength(1);
});

test('F · si el servidor rechaza la pregunta se muestra SU mensaje, se conserva lo escrito y el botón vuelve a servir', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'POST /api/preguntas': { status: 400, cuerpo: { error: 'El contexto es demasiado largo (máximo 2000 caracteres)' } } } });
  await abrirFormulario(page);
  await page.locator('#qTitulo').fill('¿Se pierde lo escrito?');
  await page.locator('#qCuerpo').fill('contexto');
  await page.locator('#btnPublicar').click();
  await expect(page.locator('#qError')).toContainText('El contexto es demasiado largo');
  await expect(page.locator('#qTitulo')).toHaveValue('¿Se pierde lo escrito?');
  await expect(page.locator('#qCuerpo')).toHaveValue('contexto');
  await expect(page.locator('#btnPublicar')).toBeEnabled();
  await expect(page.locator('#btnPublicar')).toHaveText('Publicar');
  expect(ctx.dialogos).toEqual([]);
});

test('F · si se cae la red al publicar se avisa con claridad y se puede reintentar', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'POST /api/preguntas': 'caida' } });
  await abrirFormulario(page);
  await page.locator('#qTitulo').fill('¿Y sin red?');
  await page.locator('#btnPublicar').click();
  await expect(page.locator('#qError')).toContainText('No se pudo publicar. Revisa tu conexión e inténtalo de nuevo.');
  await expect(page.locator('#btnPublicar')).toBeEnabled();
  await expect(page.locator('#qTitulo')).toHaveValue('¿Y sin red?');
  expect(ctx.dialogos).toEqual([]);
});

/* ═════════════ Lista ═════════════ */
test('F · la lista dice «1 respuesta» / «2 respuestas» y la vista previa no corta un símbolo a la mitad', async ({ page }) => {
  await abrir(page, { preguntas: [
    { id: '1', titulo: 'Una', cuerpo: 'a'.repeat(139) + '&' + 'zzzz', autor: 'Ana', autorId: YO, respuestas: [{ id: '5', cuerpo: 'x', autor: 'Luis', autorId: 99 }] },
    { id: '2', titulo: 'Dos', cuerpo: '', autor: 'Ana', autorId: YO, respuestas: [{ id: '6', cuerpo: 'x', autor: 'Luis', autorId: 99 }, { id: '7', cuerpo: 'y', autor: 'Luis', autorId: 99 }] },
    { id: '3', titulo: 'Cero', cuerpo: '', autor: 'Ana', autorId: YO, respuestas: [] },
  ] });
  await expect(page.locator('.q-card', { hasText: 'Una' }).locator('.meta')).toContainText('1 respuesta');
  await expect(page.locator('.q-card', { hasText: 'Una' }).locator('.meta')).not.toContainText('1 respuestas');
  await expect(page.locator('.q-card', { hasText: 'Dos' }).locator('.meta')).toContainText('2 respuestas');
  await expect(page.locator('.q-card', { hasText: 'Cero' }).locator('.meta')).toContainText('0 respuestas');
  await expect(page.locator('.q-card', { hasText: 'Una' }).locator('.body-preview')).toHaveText('a'.repeat(139) + '&…');
});

test('F · si hay más preguntas que las mostradas, la lista lo dice', async ({ page }) => {
  await abrir(page, { total: 105 });
  await expect(page.locator('#listaNota')).toBeVisible();
  await expect(page.locator('#listaNota')).toContainText('2 más recientes de 105');
});

test('F · sin preguntas se invita a publicar la primera', async ({ page }) => {
  await abrir(page, { preguntas: [] });
  await expect(page.locator('#listaPreguntas')).toContainText('Nadie ha publicado preguntas todavía');
});

test('F · las tarjetas se abren con el teclado (Tab, Enter / Espacio) y Escape cierra el detalle', async ({ page }) => {
  await abrir(page);
  const tarjeta = page.locator('.q-card').first();
  await expect(tarjeta).toHaveAttribute('role', 'button');
  await expect(tarjeta).toHaveAttribute('tabindex', '0');
  await tarjeta.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#mqOverlay')).toHaveClass(/open/);
  await expect(page.locator('#mqOverlay [role="dialog"]')).toHaveAttribute('aria-modal', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mqOverlay')).not.toHaveClass(/open/);
  await page.locator('.q-card').nth(1).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#mqOverlay')).toHaveClass(/open/);
});

test('F · texto con <etiquetas> o comillas se ve como texto (nunca como HTML) en lista, detalle y al editar', async ({ page }) => {
  const feo = '<img src=x onerror="window.__xss=1"> & "comillas"';
  const ctx = await abrir(page, { preguntas: [{ id: '1', titulo: feo, cuerpo: feo, autor: feo, autorId: YO, respuestas: [{ id: '5', cuerpo: feo, autor: feo, autorId: YO }] }] });
  await expect(page.locator('.q-card h3')).toHaveText(feo);
  await page.locator('.q-card').click();
  await expect(page.locator('#mqTitulo')).toHaveText(feo);
  await expect(page.locator('#mqRespuestas .mq-r-item')).toContainText(feo);
  await page.locator('#btnEditarPregunta').click();
  await expect(page.locator('#mqEditTitulo')).toHaveValue(feo);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(ctx.errores).toEqual([]);
});

test('F · el detalle respeta los saltos de línea del contexto y de las respuestas', async ({ page }) => {
  await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  expect(await page.locator('#mqCuerpo').evaluate(e => getComputedStyle(e).whiteSpace)).toBe('pre-wrap');
  expect(await page.locator('#mqRespuestas .mq-r-texto').first().evaluate(e => getComputedStyle(e).whiteSpace)).toBe('pre-wrap');
});

test('F · si el detalle no abre (error del servidor) se avisa en la página; si la pregunta ya no existe, se avisa y se refresca la lista', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'GET /api/preguntas/:id': { status: 500, cuerpo: { error: 'x' } } } });
  await page.locator('.q-card').first().click();
  await expect(page.locator('#foroAviso')).toBeVisible();
  await expect(page.locator('#foroAviso')).toContainText('No se pudo abrir la pregunta');
  await expect(page.locator('#mqOverlay')).not.toHaveClass(/open/);
  expect(ctx.dialogos).toEqual([]);
});

test('F · pregunta borrada por otra persona: «Esa pregunta ya no existe» y la lista se vuelve a pedir', async ({ page }) => {
  const ctx = await abrir(page);
  await expect(page.locator('.q-card')).toHaveCount(2);
  ctx.estado = ctx.estado.filter(p => p.id !== '2');            // alguien la borró mientras tanto
  const antes = de(ctx, 'GET', '/api/preguntas').length;
  await page.locator('.q-card', { hasText: '¿Pregunta de otro alumno?' }).click();
  await expect(page.locator('#foroAviso')).toContainText('Esa pregunta ya no existe');
  await expect(page.locator('.q-card')).toHaveCount(1);
  expect(de(ctx, 'GET', '/api/preguntas').length).toBeGreaterThan(antes);
});

/* ═════════════ Responder ═════════════ */
test('F · responder: vacío avisa dentro de la página; con texto se manda, se limpia el campo y aparece la respuesta', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirPregunta(page, '¿Pregunta de otro alumno?');
  await page.locator('#btnEnviarRespuesta').click();
  await expect(page.locator('#mqError')).toContainText('Escribe una respuesta');
  expect(de(ctx, 'POST', '/api/preguntas/2/respuestas')).toHaveLength(0);
  await page.locator('#mqInput').fill('  Mi nueva respuesta  ');
  await page.locator('#btnEnviarRespuesta').click();
  await expect(page.locator('#mqRespuestas')).toContainText('Mi nueva respuesta');
  await expect(page.locator('#mqInput')).toHaveValue('');
  await expect(page.locator('#mqError')).toBeHidden();
  expect(de(ctx, 'POST', '/api/preguntas/2/respuestas')[0].cuerpo).toEqual({ cuerpo: 'Mi nueva respuesta' });
  await expect(page.locator('.q-card', { hasText: '¿Pregunta de otro alumno?' }).locator('.meta')).toContainText('2 respuestas');
  expect(ctx.dialogos).toEqual([]);
});

test('F · responder: Enter dos veces seguidas o un doble clic mandan UNA sola respuesta y el botón se bloquea', async ({ page }) => {
  const ctx = await abrir(page, { retener: ['POST /api/preguntas/:id/respuestas'] });
  await abrirPregunta(page, '¿Pregunta de otro alumno?');
  await page.locator('#mqInput').fill('Solo una vez');
  await page.locator('#mqInput').press('Enter');
  await page.locator('#mqInput').press('Enter');
  await page.locator('#btnEnviarRespuesta').evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#btnEnviarRespuesta')).toBeDisabled();
  await page.waitForTimeout(200);
  expect(de(ctx, 'POST', '/api/preguntas/2/respuestas')).toHaveLength(1);
  ctx.liberar();
  await expect(page.locator('#mqRespuestas')).toContainText('Solo una vez');
  await expect(page.locator('#btnEnviarRespuesta')).toBeEnabled();
  expect(de(ctx, 'POST', '/api/preguntas/2/respuestas')).toHaveLength(1);
});

test('F · responder: error del servidor → su mensaje dentro del detalle (sin alert) y lo escrito se conserva; red caída → mensaje claro', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'POST /api/preguntas/:id/respuestas': { status: 400, cuerpo: { error: 'La respuesta es demasiado larga (máximo 1000 caracteres)' } } } });
  await abrirPregunta(page, '¿Pregunta de otro alumno?');
  await page.locator('#mqInput').fill('texto');
  await page.locator('#btnEnviarRespuesta').click();
  await expect(page.locator('#mqError')).toContainText('La respuesta es demasiado larga');
  await expect(page.locator('#mqInput')).toHaveValue('texto');
  await expect(page.locator('#btnEnviarRespuesta')).toBeEnabled();
  expect(ctx.dialogos).toEqual([]);
});

test('F · responder: con la red caída se avisa con claridad y se puede reintentar', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'POST /api/preguntas/:id/respuestas': 'caida' } });
  await abrirPregunta(page, '¿Pregunta de otro alumno?');
  await page.locator('#mqInput').fill('texto');
  await page.locator('#btnEnviarRespuesta').click();
  await expect(page.locator('#mqError')).toContainText('No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.');
  await expect(page.locator('#btnEnviarRespuesta')).toBeEnabled();
  expect(ctx.dialogos).toEqual([]);
});

/* ═════════════ Permisos en pantalla ═════════════ */
test('F · el alumno ve Editar / Eliminar solo en lo suyo', async ({ page }) => {
  await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');                     // pregunta mía, con una respuesta mía y una ajena
  await expect(page.locator('#btnEditarPregunta')).toBeVisible();
  await expect(page.locator('#btnBorrarPregunta')).toBeVisible();
  const mia = page.locator('.mq-r-item[data-respuesta-id="10"]'), ajena = page.locator('.mq-r-item[data-respuesta-id="11"]');
  await expect(mia.locator('.btn-editar-resp')).toBeVisible();
  await expect(mia.locator('.btn-borrar-resp')).toBeVisible();
  await expect(ajena.locator('.btn-editar-resp')).toHaveCount(0);
  await expect(ajena.locator('.btn-borrar-resp')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await abrirPregunta(page, '¿Pregunta de otro alumno?');                    // pregunta ajena: nada que editar ni borrar en ella
  await expect(page.locator('#btnEditarPregunta')).toBeHidden();
  await expect(page.locator('#btnBorrarPregunta')).toBeHidden();
  await expect(page.locator('.mq-r-item[data-respuesta-id="12"] .btn-borrar-resp')).toBeVisible();   // mi respuesta en pregunta ajena
});

for (const rol of ['maestro', 'admin']) {
  test(`F · ${rol}: puede borrar CUALQUIER pregunta y respuesta, pero no editar las ajenas; y no se le pide haber entregado`, async ({ page }) => {
    const ctx = await abrir(page, { rol, entrega: { entregado: false } });
    await expect(page.locator('.q-card')).toHaveCount(2);                    // no lo mandó a alumno.html
    expect(page.url()).toContain('cuestionario.html');
    expect(de(ctx, 'GET', '/api/entrega')).toHaveLength(0);
    await abrirPregunta(page, '¿Pregunta de otro alumno?');
    await expect(page.locator('#btnBorrarPregunta')).toBeVisible();
    await expect(page.locator('#btnEditarPregunta')).toBeHidden();
    await expect(page.locator('.mq-r-item[data-respuesta-id="12"] .btn-borrar-resp')).toBeVisible();
    await expect(page.locator('.mq-r-item[data-respuesta-id="12"] .btn-editar-resp')).toBeVisible();   // la de «Ana» (id 7 = yo) sí es suya
    await page.keyboard.press('Escape');
    await abrirPregunta(page, '¿Por qué cimentaste así?');
    await expect(page.locator('.mq-r-item[data-respuesta-id="11"] .btn-borrar-resp')).toBeVisible();   // respuesta ajena: borrar sí
    await expect(page.locator('.mq-r-item[data-respuesta-id="11"] .btn-editar-resp')).toHaveCount(0);  // editar no
  });
}

/* ═════════════ Editar pregunta ═════════════ */
test('F · editar mi pregunta: el formulario viene con lo actual, se guarda con PUT y el detalle y la lista se actualizan', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await page.locator('#btnEditarPregunta').click();
  await expect(page.locator('#mqEditTitulo')).toHaveValue('¿Por qué cimentaste así?');
  await expect(page.locator('#mqEditCuerpo')).toHaveValue('Contexto A');
  await expect(page.locator('#mqEditTitulo')).toHaveAttribute('maxlength', '200');
  await expect(page.locator('#mqEditCuerpo')).toHaveAttribute('maxlength', '2000');
  await page.locator('#mqEditTitulo').fill('  ¿Título corregido?  ');
  await page.locator('#mqEditCuerpo').fill('Contexto corregido');
  await page.locator('#btnGuardarPregunta').click();
  await expect(page.locator('#mqTitulo')).toHaveText('¿Título corregido?');
  await expect(page.locator('#mqCuerpo')).toHaveText('Contexto corregido');
  await expect(page.locator('#mqEditForm')).toBeHidden();
  await expect(page.locator('.q-card', { hasText: '¿Título corregido?' })).toBeVisible();
  expect(de(ctx, 'PUT', '/api/preguntas/1')[0].cuerpo).toEqual({ titulo: '¿Título corregido?', cuerpo: 'Contexto corregido' });
  expect(ctx.dialogos).toEqual([]);
});

test('F · editar pregunta: título vacío avisa dentro del detalle sin mandar nada; Cancelar descarta; doble clic en Guardar = una petición', async ({ page }) => {
  const ctx = await abrir(page, { retener: ['PUT /api/preguntas/:id'] });
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await page.locator('#btnEditarPregunta').click();
  await page.locator('#mqEditTitulo').fill('   ');
  await page.locator('#btnGuardarPregunta').click();
  await expect(page.locator('#mqError')).toContainText('El título no puede estar vacío');
  expect(de(ctx, 'PUT', '/api/preguntas/1')).toHaveLength(0);
  await page.locator('#btnCancelarEdicion').click();
  await expect(page.locator('#mqEditForm')).toBeHidden();
  await expect(page.locator('#mqTitulo')).toHaveText('¿Por qué cimentaste así?');
  await expect(page.locator('#mqError')).toBeHidden();
  await page.locator('#btnEditarPregunta').click();
  await page.locator('#mqEditTitulo').fill('Nuevo título');
  await page.locator('#btnGuardarPregunta').evaluate(b => { b.click(); b.click(); });
  await expect(page.locator('#btnGuardarPregunta')).toBeDisabled();
  await page.waitForTimeout(200);
  expect(de(ctx, 'PUT', '/api/preguntas/1')).toHaveLength(1);
  ctx.liberar();
  await expect(page.locator('#mqTitulo')).toHaveText('Nuevo título');
});

test('F · editar pregunta: si el servidor la rechaza se muestra su mensaje y el formulario sigue abierto con lo escrito', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'PUT /api/preguntas/:id': { status: 403, cuerpo: { error: 'Solo el autor puede editar su pregunta' } } } });
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await page.locator('#btnEditarPregunta').click();
  await page.locator('#mqEditTitulo').fill('Cambio');
  await page.locator('#btnGuardarPregunta').click();
  await expect(page.locator('#mqError')).toContainText('Solo el autor puede editar su pregunta');
  await expect(page.locator('#mqEditForm')).toBeVisible();
  await expect(page.locator('#mqEditTitulo')).toHaveValue('Cambio');
  await expect(page.locator('#btnGuardarPregunta')).toBeEnabled();
  expect(ctx.dialogos).toEqual([]);
});

/* ═════════════ Editar respuesta ═════════════ */
test('F · editar mi respuesta: aparece un cuadro con el texto actual, se guarda con PUT y se ve el cambio', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  const item = page.locator('.mq-r-item[data-respuesta-id="10"]');
  await item.locator('.btn-editar-resp').click();
  const caja = item.locator('.mq-r-editar');
  await expect(caja).toHaveValue('Porque el suelo era blando');
  await expect(caja).toHaveAttribute('maxlength', '1000');
  await caja.fill('  Porque el suelo era arcilloso  ');
  await item.locator('.btn-guardar-resp').click();
  await expect(page.locator('.mq-r-item[data-respuesta-id="10"] .mq-r-texto')).toHaveText('Porque el suelo era arcilloso');
  expect(de(ctx, 'PUT', '/api/respuestas/10')[0].cuerpo).toEqual({ cuerpo: 'Porque el suelo era arcilloso' });
  expect(ctx.dialogos).toEqual([]);
});

test('F · editar respuesta: vacía avisa sin mandar nada; Cancelar descarta; el error del servidor se muestra y no se pierde el texto', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'PUT /api/respuestas/:id': { status: 400, cuerpo: { error: 'La respuesta es demasiado larga (máximo 1000 caracteres)' } } } });
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  const item = page.locator('.mq-r-item[data-respuesta-id="10"]');
  await item.locator('.btn-editar-resp').click();
  await item.locator('.mq-r-editar').fill('  ');
  await item.locator('.btn-guardar-resp').click();
  await expect(page.locator('#mqError')).toContainText('La respuesta no puede estar vacía');
  expect(de(ctx, 'PUT', '/api/respuestas/10')).toHaveLength(0);
  await item.locator('.btn-cancelar-resp').click();
  await expect(page.locator('.mq-r-item[data-respuesta-id="10"] .mq-r-texto')).toHaveText('Porque el suelo era blando');
  await item.locator('.btn-editar-resp').click();
  await item.locator('.mq-r-editar').fill('Otro texto');
  await item.locator('.btn-guardar-resp').click();
  await expect(page.locator('#mqError')).toContainText('La respuesta es demasiado larga');
  await expect(item.locator('.mq-r-editar')).toHaveValue('Otro texto');
  expect(ctx.dialogos).toEqual([]);
});

/* ═════════════ Borrar ═════════════ */
test('F · borrar mi pregunta pide confirmación: «Cancelar» no borra; «Eliminar» borra, cierra el detalle y la quita de la lista', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await page.locator('#btnBorrarPregunta').click();
  await expect(page.locator('[data-steam-confirmar]')).toBeVisible();
  await page.locator('.steam-confirmar-cancelar').click();
  expect(de(ctx, 'DELETE', '/api/preguntas/1')).toHaveLength(0);
  await expect(page.locator('#mqOverlay')).toHaveClass(/open/);
  await page.locator('#btnBorrarPregunta').click();
  await page.locator('.steam-confirmar-aceptar').click();
  await expect(page.locator('#mqOverlay')).not.toHaveClass(/open/);
  await expect(page.locator('.q-card', { hasText: '¿Por qué cimentaste así?' })).toHaveCount(0);
  await expect(page.locator('.q-card')).toHaveCount(1);
  expect(de(ctx, 'DELETE', '/api/preguntas/1')).toHaveLength(1);
  expect(ctx.dialogos).toEqual([]);
});

test('F · borrar pregunta: si el servidor falla se avisa dentro del detalle y la pregunta sigue', async ({ page }) => {
  const ctx = await abrir(page, { fallos: { 'DELETE /api/preguntas/:id': { status: 500, cuerpo: { error: 'No se pudo borrar la pregunta' } } } });
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await page.locator('#btnBorrarPregunta').click();
  await page.locator('.steam-confirmar-aceptar').click();
  await expect(page.locator('#mqError')).toContainText('No se pudo borrar la pregunta');
  await expect(page.locator('#mqOverlay')).toHaveClass(/open/);
  await expect(page.locator('.q-card')).toHaveCount(2);
  expect(ctx.dialogos).toEqual([]);
});

test('F · borrar una respuesta (con confirmación) la quita del detalle y baja el contador de la lista', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await page.locator('.mq-r-item[data-respuesta-id="10"] .btn-borrar-resp').click();
  await page.locator('.steam-confirmar-cancelar').click();
  expect(de(ctx, 'DELETE', '/api/respuestas/10')).toHaveLength(0);
  await page.locator('.mq-r-item[data-respuesta-id="10"] .btn-borrar-resp').click();
  await page.locator('.steam-confirmar-aceptar').click();
  await expect(page.locator('.mq-r-item[data-respuesta-id="10"]')).toHaveCount(0);
  await expect(page.locator('.mq-r-item[data-respuesta-id="11"]')).toBeVisible();
  await expect(page.locator('.q-card', { hasText: '¿Por qué cimentaste así?' }).locator('.meta')).toContainText('1 respuesta');
  expect(de(ctx, 'DELETE', '/api/respuestas/10')).toHaveLength(1);
  expect(ctx.dialogos).toEqual([]);
});

test('F · un maestro borra una pregunta ajena y sale de la lista', async ({ page }) => {
  const ctx = await abrir(page, { rol: 'maestro', entrega: { entregado: false } });
  await abrirPregunta(page, '¿Pregunta de otro alumno?');
  await page.locator('#btnBorrarPregunta').click();
  await page.locator('.steam-confirmar-aceptar').click();
  await expect(page.locator('.q-card', { hasText: '¿Pregunta de otro alumno?' })).toHaveCount(0);
  expect(de(ctx, 'DELETE', '/api/preguntas/2')).toHaveLength(1);
});

/* ═════════════ Comprobación de la entrega ═════════════ */
test('F · sin entrega (entregado:false) se manda a alumno.html, como siempre', async ({ page }) => {
  await simular(page, { entrega: { entregado: false } });
  await page.goto('/cuestionario.html?proyecto=1');
  await page.waitForURL('**/alumno.html?proyecto=1');
});

test('F · con entrega se queda en el foro y no aparece ningún aviso', async ({ page }) => {
  await abrir(page, { entrega: { entregado: true } });
  await expect(page.locator('.q-card')).toHaveCount(2);
  await expect(page.locator('#foroAviso')).toBeHidden();
});

for (const fallo of ['error500', 'caida']) {
  test(`F · si falla la comprobación de la entrega (${fallo}) NO se echa al usuario: se queda en el foro con un aviso para reintentar`, async ({ page }) => {
    const ctx = await abrir(page, { entrega: fallo });
    await expect(page.locator('.q-card')).toHaveCount(2);
    await page.waitForTimeout(600);
    expect(page.url()).toContain('cuestionario.html');
    await expect(page.locator('#foroAviso')).toBeVisible();
    await expect(page.locator('#foroAviso')).toContainText('No se pudo comprobar tu entrega');
    await expect(page.locator('#foroAviso button')).toContainText('Reintentar');
    const antes = de(ctx, 'GET', '/api/entrega').length;
    await page.locator('#foroAviso button').click();
    await expect.poll(() => de(ctx, 'GET', '/api/entrega').length).toBeGreaterThan(antes);
  });
}

test('F · «Reintentar» de la comprobación: si ahora responde que no entregó, sí lo manda a alumno.html; si todo va bien, el aviso se va', async ({ page }) => {
  let intento = 0;
  await simular(page, { entrega: 'error500' });
  await page.route('**/api/entrega**', route => (++intento === 1
    ? json(route, { error: 'x' }, 500)
    : json(route, { entregado: true })));
  await page.goto('/cuestionario.html?proyecto=1');
  await expect(page.locator('#foroAviso')).toBeVisible();
  await page.locator('#foroAviso button').click();
  await expect(page.locator('#foroAviso')).toBeHidden();
  expect(page.url()).toContain('cuestionario.html');
});

/* ═════════════ Cómo llega un maestro / admin a moderar ═════════════ */
for (const [rol, pagina] of [['maestro', 'maestro.html'], ['admin', 'PanelAdministrativo.html']]) {
  test(`F · ${pagina}: el menú tiene «Foro de preguntas» y lleva al foro`, async ({ page }) => {
    await simular(page, { rol });
    await page.route('**/api/auth/me', route => json(route, { user: { id: YO, nombre_completo: 'Ana Prueba', email: 'ana@example.test', rol_nombre: rol } }));
    await page.goto('/' + pagina);
    const enlace = page.locator('a[href="cuestionario.html"]');
    await expect(enlace).toBeVisible();
    await expect(enlace).toContainText('Foro de preguntas');
    await enlace.click();
    await page.waitForURL('**/cuestionario.html');
    await expect(page.locator('.q-card')).toHaveCount(2);                    // y como moderador no lo regresa por «no entregaste»
  });
}

/* ═════════════ Captura ═════════════ */
test('F · captura del foro con el detalle abierto (mi pregunta, con Editar / Eliminar)', async ({ page }) => {
  const ctx = await abrir(page);
  await abrirPregunta(page, '¿Por qué cimentaste así?');
  await expect(page.locator('#btnEditarPregunta')).toBeVisible();
  await captura(page, 'foro_detalle');
  await page.keyboard.press('Escape');
  await captura(page, 'foro_lista');
  expect(ctx.errores).toEqual([]);
});
