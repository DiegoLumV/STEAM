// Bloque B (7 dic 2026) · Bug 68 y la causa de los Bugs 28/29: lo que RESPONDE el servidor.
// Antes, /robots.txt y /sitemap.xml devolvían el index.html de la SPA: un buscador veía «dos» páginas con el mismo
// título («STEAM · Conecta ideas, crea soluciones») y la misma metadescripción. Ahora son archivos reales.
import { test, expect } from '@playwright/test';

const HOST = 'https://homelab.tail626100.ts.net';

test('B68 · GET /robots.txt devuelve texto plano, no HTML', async ({ request }) => {
  const r = await request.get('/robots.txt');
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type'] || '').toMatch(/^text\/plain/);
  const t = await r.text();
  expect(t.trimStart().startsWith('<'), 'no empieza como HTML').toBe(false);
  expect(t).not.toMatch(/<title|<html|<body|<meta/i);
  expect(t).toMatch(/^User-agent: \*$/m);
  expect(t).toMatch(/^Allow: \/$/m);
  expect(t).toContain(`Sitemap: ${HOST}/sitemap.xml`);
});

test('B68 · GET /sitemap.xml devuelve XML, no HTML', async ({ request }) => {
  const r = await request.get('/sitemap.xml');
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type'] || '').toMatch(/xml/);
  const t = await r.text();
  expect(t.startsWith('<?xml')).toBe(true);
  expect(t).toContain('<urlset');
  expect(t).toContain(`<loc>${HOST}/</loc>`);
  expect(t).not.toMatch(/<title|<html|<body|<meta/i);
});

test('B28/B29 · robots.txt y sitemap.xml ya no repiten el título ni la metadescripción de la portada', async ({ request }) => {
  const portada = await (await request.get('/index.html')).text();
  const titulo = portada.match(/<title>([^<]*)<\/title>/)[1];
  const descripcion = portada.match(/<meta name="description" content="([^"]*)"/)[1];
  for (const ruta of ['/robots.txt', '/sitemap.xml']) {
    const t = await (await request.get(ruta)).text();
    expect(t, `${ruta} no contiene el título de la portada`).not.toContain(titulo);
    expect(t, `${ruta} no contiene la metadescripción de la portada`).not.toContain(descripcion);
    expect(t, `${ruta} no es el HTML de la portada`).not.toBe(portada);
  }
});

test('B28/B29 · la portada sigue sirviéndose con un solo título, una sola metadescripción y su canonical', async ({ request }) => {
  for (const ruta of ['/', '/index.html']) {
    const t = await (await request.get(ruta)).text();
    expect(t.match(/<title>/g)).toHaveLength(1);
    expect(t.match(/<meta name="description"/g)).toHaveLength(1);
    expect(t).toContain(`<link rel="canonical" href="${HOST}/">`);
  }
});
