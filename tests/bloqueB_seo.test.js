// Bloque B del PDF de testers (7 dic 2026): SEO.
//   Bug 28  Metadescripciones duplicadas       → una sola por página y distintas entre páginas
//   Bug 29  Títulos duplicados                 → un <title> por página, todos distintos
//   Bug 30  Contenido duplicado                → <link rel="canonical"> en las páginas clave; las privadas, noindex
//   Bug 68  robots.txt y sitemap.xml falsos    → archivos reales en src/public (Vite root = src → se sirven tal cual)
// Sin navegador ni base de datos: lee los HTML y los archivos estáticos. La parte HTTP (qué responde el servidor) está en tests/bloqueB_seo.spec.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(RAIZ, 'src');
const HOST = 'https://homelab.tail626100.ts.net';

const PAGINAS = fs.readdirSync(SRC).filter(f => f.endsWith('.html')).sort();
const html = f => fs.readFileSync(path.join(SRC, f), 'utf8');
// Páginas que un buscador puede ver (las demás exigen sesión y son paneles por rol)
const INDEXABLES = ['index.html', 'proyectos.html', 'learn.html', 'sandbox.html'];
const PRIVADAS = PAGINAS.filter(f => !INDEXABLES.includes(f));

const todos = (fuente, re) => [...fuente.matchAll(re)].map(m => m[1].trim());
const titulos = f => todos(html(f), /<title[^>]*>([\s\S]*?)<\/title>/gi);
const descripciones = f => todos(html(f), /<meta\s+name=["']description["']\s+content=["']([^"']*)["']/gi);
const canonicals = f => todos(html(f), /<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/gi);
const robotsMeta = f => todos(html(f), /<meta\s+name=["']robots["']\s+content=["']([^"']*)["']/gi);

test('se revisan las 9 páginas de src/', () => {
  assert.equal(PAGINAS.length, 9, PAGINAS.join(', '));
  for (const f of INDEXABLES) assert.ok(PAGINAS.includes(f), `falta ${f}`);
});

test('B29 · cada página tiene exactamente un <title> y todos son distintos', () => {
  const mapa = new Map();
  for (const f of PAGINAS) {
    const t = titulos(f);
    assert.equal(t.length, 1, `${f}: debe tener un solo <title> (tiene ${t.length})`);
    assert.ok(t[0].length >= 10 && t[0].length <= 70, `${f}: el título debe medir 10–70 caracteres: «${t[0]}»`);
    assert.ok(!mapa.has(t[0]), `título repetido en ${mapa.get(t[0])} y ${f}: «${t[0]}»`);
    mapa.set(t[0], f);
  }
});

test('B28 · ninguna página tiene dos metadescripciones', () => {
  for (const f of PAGINAS) assert.ok(descripciones(f).length <= 1, `${f}: ${descripciones(f).length} metadescripciones`);
});

test('B28 · las páginas indexables tienen UNA metadescripción de 60–170 caracteres y distinta de las demás', () => {
  const vistas = new Map();
  for (const f of INDEXABLES) {
    const d = descripciones(f);
    assert.equal(d.length, 1, `${f}: debe tener exactamente una metadescripción (tiene ${d.length})`);
    assert.ok(d[0].length >= 60 && d[0].length <= 170, `${f}: la metadescripción mide ${d[0].length} caracteres (60–170)`);
    assert.ok(!vistas.has(d[0]), `metadescripción repetida en ${vistas.get(d[0])} y ${f}`);
    vistas.set(d[0], f);
  }
});

test('B30 · las páginas clave traen UN <link rel="canonical"> absoluto, en https y con el host del sitio', () => {
  for (const f of INDEXABLES) {
    const c = canonicals(f);
    assert.equal(c.length, 1, `${f}: debe tener exactamente un canonical (tiene ${c.length})`);
    assert.ok(c[0].startsWith(HOST + '/'), `${f}: el canonical debe empezar por ${HOST}/ → ${c[0]}`);
  }
  assert.equal(canonicals('index.html')[0], HOST + '/', 'index.html se publica en «/» y en «/index.html»: el canonical es «/»');
  for (const f of INDEXABLES.filter(x => x !== 'index.html')) {
    assert.equal(canonicals(f)[0], `${HOST}/${f}`, `${f}: el canonical es su propia dirección`);
  }
});

test('B30 · los canonical de las páginas son distintos entre sí (ninguna apunta a otra página)', () => {
  const vistos = INDEXABLES.map(f => canonicals(f)[0]);
  assert.equal(new Set(vistos).size, vistos.length, vistos.join('\n'));
});

test('B30 · los paneles por rol (exigen sesión) llevan noindex, nofollow y no se anuncian en robots.txt', () => {
  assert.deepEqual(PRIVADAS.sort(), ['PanelAdministrativo.html', 'alumno.html', 'cuestionario.html', 'maestro.html', 'mis-calificaciones.html']);
  for (const f of PRIVADAS) {
    const r = robotsMeta(f);
    assert.equal(r.length, 1, `${f}: debe tener una meta robots`);
    assert.match(r[0], /noindex/i, `${f}: la meta robots debe decir noindex → «${r[0]}»`);
    assert.match(r[0], /nofollow/i, `${f}: la meta robots debe decir nofollow → «${r[0]}»`);
  }
  for (const f of INDEXABLES) assert.equal(robotsMeta(f).filter(v => /noindex/i.test(v)).length, 0, `${f}: no debe tener noindex`);
});

/* ───────────── Bug 68 · archivos reales ───────────── */
const PUBLICO = path.join(SRC, 'public');

test('B68 · src/public/robots.txt existe, es texto y apunta al sitemap real', () => {
  const p = path.join(PUBLICO, 'robots.txt');
  assert.ok(fs.existsSync(p), 'falta src/public/robots.txt');
  const t = fs.readFileSync(p, 'utf8');
  assert.ok(!/^\s*</.test(t), 'robots.txt no debe ser HTML');
  assert.ok(!/<(html|title|body)/i.test(t), 'robots.txt no debe traer etiquetas HTML');
  assert.match(t, /^User-agent:\s*\*\s*$/m);
  assert.match(t, /^Allow:\s*\/\s*$/m);
  assert.match(t, new RegExp(`^Sitemap:\\s*${HOST.replace(/[.]/g, '\\.')}/sitemap\\.xml\\s*$`, 'm'));
});

test('B68 · robots.txt no revela las rutas de los paneles privilegiados', () => {
  const t = fs.readFileSync(path.join(PUBLICO, 'robots.txt'), 'utf8');
  assert.doesNotMatch(t, /panel|admin|maestro|alumno|api/i, 'robots.txt no debe nombrar paneles ni la API (eso lo evita la meta noindex)');
});

test('B68 · src/public/sitemap.xml existe, es XML válido y solo lista páginas reales con el host del sitio', () => {
  const p = path.join(PUBLICO, 'sitemap.xml');
  assert.ok(fs.existsSync(p), 'falta src/public/sitemap.xml');
  const t = fs.readFileSync(p, 'utf8');
  assert.match(t, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(t, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.match(t, /<\/urlset>\s*$/);
  const locs = todos(t, /<loc>([^<]*)<\/loc>/g);
  assert.ok(locs.length >= 1, 'el sitemap debe listar al menos la portada');
  assert.equal(new Set(locs).size, locs.length, 'sin URLs repetidas');
  assert.ok(locs.includes(HOST + '/'), 'debe listar la portada «/»');
  for (const loc of locs) {
    assert.ok(loc.startsWith(HOST + '/'), `${loc} no usa el host del sitio`);
    const ruta = loc.slice(HOST.length + 1);
    if (ruta) assert.ok(fs.existsSync(path.join(SRC, ruta)), `${loc} no corresponde a un archivo de src/`);
    assert.ok(!PRIVADAS.includes(ruta), `${loc} es una página privada: no va en el sitemap`);
  }
  // cada URL del sitemap es indexable: su canonical es ella misma
  for (const loc of locs) {
    const f = loc === HOST + '/' ? 'index.html' : loc.slice(HOST.length + 1);
    assert.equal(canonicals(f)[0], loc, `${f}: su canonical debe coincidir con la URL del sitemap`);
  }
});
