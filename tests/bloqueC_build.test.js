// Bloque C · Bug 31 (7 dic 2026): JS y CSS sin comprimir en el build.
// Los assets de Vite ya salían minificados por defecto, pero (1) la configuración no lo decía (dependía del valor por defecto)
// y (2) los <script> y <style> EN LÍNEA de las páginas (learn.html: 91 KB de JavaScript legible) salían tal cual.
//
//   node --test tests/bloqueC_build.test.js        (no necesita base de datos; hace UN build real en una carpeta temporal, ~15 s)
//
// No escribe en dist/ ni en src/: el build va a una carpeta temporal del sistema que se borra al terminar.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(RAIZ, 'src');
let SALIDA;
let build = { status: null, salida: '' };

const SCRIPT_EN_LINEA = /<script(?![^>]*\bsrc=)(?![^>]*\btype=["']?(?:module|application\/json|importmap)["']?)([^>]*)>([\s\S]*?)<\/script>/g;
const STYLE_EN_LINEA = /<style[^>]*>([\s\S]*?)<\/style>/g;
const enLinea = (html, re) => [...html.matchAll(re)].map(m => m[m.length - 1]);
const bytes = textos => textos.reduce((a, t) => a + Buffer.byteLength(t), 0);
const paginas = () => fs.readdirSync(SRC).filter(f => f.endsWith('.html'));
const archivos = (dir, ext) => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(ext)).map(f => path.join(dir, f)) : [];

before(() => {
  SALIDA = fs.mkdtempSync(path.join(os.tmpdir(), 'steam_build_c31_'));
  const vite = path.join(RAIZ, 'node_modules', 'vite', 'bin', 'vite.js');
  const r = spawnSync(process.execPath, [vite, 'build', '--outDir', SALIDA, '--emptyOutDir', '--logLevel', 'warn'], { cwd: RAIZ, encoding: 'utf8', timeout: 240000 });
  build = { status: r.status, salida: (r.stdout || '') + (r.stderr || '') };
});

after(() => { if (SALIDA) fs.rmSync(SALIDA, { recursive: true, force: true }); });

test('B31 · vite.config.js pide la minificación de JS y CSS de forma explícita (no depende del valor por defecto)', async () => {
  const cfg = (await import('../vite.config.js')).default;
  assert.equal(cfg.build.minify, 'esbuild', 'build.minify debe ser «esbuild»');
  assert.equal(cfg.build.cssMinify, 'esbuild', 'build.cssMinify debe ser «esbuild»');
  assert.equal(cfg.build.sourcemap, false, 'sigue sin publicarse el código fuente (mapas)');
});

test('B31 · el build termina bien y genera las páginas', () => {
  assert.equal(build.status, 0, build.salida.slice(-800));
  for (const p of paginas()) assert.ok(fs.existsSync(path.join(SALIDA, p)), `falta ${p} en el build`);
});

test('B31 · los assets JS y CSS salen minificados y sin mapas de código', () => {
  const dir = path.join(SALIDA, 'assets');
  const js = archivos(dir, '.js'), css = archivos(dir, '.css');
  assert.ok(js.length > 0 && css.length > 0, 'hay assets JS y CSS');
  assert.deepEqual(archivos(dir, '.map'), [], 'no se publican mapas de código');
  for (const f of [...js, ...css]) {
    const t = fs.readFileSync(f, 'utf8');
    assert.ok(!/sourceMappingURL/.test(t), `${path.basename(f)} apunta a un mapa`);
    if (t.length < 5000) continue;
    const lineas = t.split('\n').length;
    assert.ok(t.length / lineas > 120, `${path.basename(f)} parece sin minificar (${Math.round(t.length / lineas)} caracteres por línea)`);
  }
});

test('B31 · los scripts EN LÍNEA de cada página salen más cortos que en el código fuente (learn.html ≥ 15 %)', () => {
  const resultados = [];
  for (const p of paginas()) {
    const fuente = enLinea(fs.readFileSync(path.join(SRC, p), 'utf8'), SCRIPT_EN_LINEA);
    const salida = enLinea(fs.readFileSync(path.join(SALIDA, p), 'utf8'), SCRIPT_EN_LINEA);
    const antes = bytes(fuente), despues = bytes(salida);
    if (antes < 2000) continue;           // los de unas decenas de bytes no ganan nada
    resultados.push(`${p}: ${antes} → ${despues} B`);
    const minimo = p === 'learn.html' ? 0.15 : 0.05;
    assert.ok(despues <= antes * (1 - minimo), `${p}: el JavaScript en línea no se minificó (${antes} → ${despues} B). Resultados: ${resultados.join('; ')}`);
  }
  assert.ok(resultados.some(r => r.startsWith('learn.html')), 'learn.html entra en la comparación');
});

test('B31 · los <style> EN LÍNEA también salen más cortos', () => {
  for (const p of paginas()) {
    const antes = bytes(enLinea(fs.readFileSync(path.join(SRC, p), 'utf8'), STYLE_EN_LINEA));
    if (antes < 2000) continue;
    const despues = bytes(enLinea(fs.readFileSync(path.join(SALIDA, p), 'utf8'), STYLE_EN_LINEA));
    assert.ok(despues <= antes * 0.9, `${p}: el CSS en línea no se minificó (${antes} → ${despues} B)`);
  }
});

test('B31 · el JavaScript en línea minificado sigue siendo válido y conserva los nombres que usan los onclick="…"', () => {
  for (const p of paginas()) {
    const fuenteHtml = fs.readFileSync(path.join(SRC, p), 'utf8');
    const salidaHtml = fs.readFileSync(path.join(SALIDA, p), 'utf8');
    const salida = enLinea(salidaHtml, SCRIPT_EN_LINEA).join('\n');
    if (salida.trim()) assert.doesNotThrow(() => new vm.Script(salida), `${p}: el script en línea ya no es JavaScript válido`);
    const fuente = enLinea(fuenteHtml, SCRIPT_EN_LINEA).join('\n');
    const usados = new Set([...fuenteHtml.matchAll(/\bon(?:click|change|input|submit|keydown|keyup)="\s*([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]));
    for (const nombre of usados) {
      if (!new RegExp(`function\\s+${nombre.replace(/\$/g, '\\$')}\\s*\\(`).test(fuente)) continue;   // lo define otro archivo
      assert.ok(new RegExp(`function\\s+${nombre.replace(/\$/g, '\\$')}\\s*\\(`).test(salida), `${p}: el onclick usa «${nombre}» y el build ya no la define con ese nombre`);
    }
  }
});

test('B31 · el código fuente NO se toca: src/learn.html sigue legible (se minifica solo la salida del build)', () => {
  const t = fs.readFileSync(path.join(SRC, 'learn.html'), 'utf8');
  assert.ok(t.split('\n').length > 1500, 'src/learn.html debe seguir con sus saltos de línea e indentación');
  assert.ok(/\n {4}function openLesson\(/.test(t), 'src/learn.html conserva la indentación original');
});
