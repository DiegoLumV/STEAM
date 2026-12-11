// Bug 18 (UTF-8): comprobaciones de lado servidor y de los HTML. Sin base de datos ni navegador.
//   · Todo HTML declara <meta charset="UTF-8"> dentro de sus primeros 1024 bytes (lo exige la especificación) y es UTF-8 válido.
//   · Ningún archivo del proyecto trae texto ya «roto» (Ã©, Ã±…).
//   · La API (express del proyecto + los manejadores de server/seguridad.js) responde JSON con charset=utf-8,
//     y un cuerpo JSON con acentos llega intacto (así viaja el registro de «José Pérez Muñoz»).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { noEncontrado, manejadorErrores, manejadorHealth } from '../server/seguridad.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOMBRE = 'José Pérez Muñoz';

const archivos = (dir, ext, salida = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.')) continue;
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) archivos(ruta, ext, salida);
    else if (ext.some(x => e.name.endsWith(x))) salida.push(ruta);
  }
  return salida;
};

test('BUG 18 · todo HTML de src/ declara <meta charset="UTF-8"> en los primeros 1024 bytes', () => {
  const html = archivos(path.join(RAIZ, 'src'), ['.html']);
  assert.ok(html.length >= 9, 'se encontraron las páginas');
  for (const f of html) {
    const inicio = fs.readFileSync(f).subarray(0, 1024).toString('latin1');
    assert.match(inicio, /<meta\s+charset=["']?utf-8["']?\s*\/?>/i, path.relative(RAIZ, f));
  }
});

test('BUG 18 · los archivos de código y texto son UTF-8 válido, sin BOM y sin texto ya roto («Ã©», «Ã±»…)', () => {
  const dec = new TextDecoder('utf-8', { fatal: true });
  for (const base of ['src', 'server', 'docs']) {
    for (const f of archivos(path.join(RAIZ, base), ['.html', '.js', '.css', '.md', '.sql', '.json'])) {
      const bytes = fs.readFileSync(f);
      const texto = dec.decode(bytes);                      // lanza si no es UTF-8 válido
      const rel = path.relative(RAIZ, f);
      assert.notEqual(texto.charCodeAt(0), 0xFEFF, `${rel} no debe llevar BOM`);
      if (rel.replace(/\\/g, '/') === 'src/public/seguridad.js') continue;   // sus comentarios citan «JosÃ©» como ejemplo del bug
      assert.doesNotMatch(texto, /Ã[©±³¡­¶º]|Â[¿¡°]/, `${rel} contiene texto con codificación rota`);
    }
  }
});

/* ── API: el express real del proyecto con sus manejadores ── */
async function conServidor(fn) {
  const app = express();
  app.use(express.json());
  app.post('/api/eco', (req, res) => res.json({ nombre_completo: req.body.nombre_completo }));
  app.get('/api/falla', () => { throw new Error('boom'); });
  app.get('/api/health', manejadorHealth({ query: async () => ({ rows: [{ ok: 1 }] }) }));
  app.use(noEncontrado);
  app.use(manejadorErrores);
  const servidor = http.createServer(app);
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  try { return await fn(`http://127.0.0.1:${servidor.address().port}`); }
  finally { await new Promise(r => servidor.close(r)); }
}

test('BUG 18 · la API responde JSON con «charset=utf-8»: respuesta normal, /api/health, 404 y error 500', async () => {
  await conServidor(async base => {
    for (const [ruta, opciones] of [
      ['/api/eco', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre_completo: NOMBRE }) }],
      ['/api/health', {}], ['/api/no-existe', {}], ['/api/falla', {}],
    ]) {
      const r = await fetch(base + ruta, opciones);
      assert.match(r.headers.get('content-type'), /^application\/json;\s*charset=utf-8$/i, `${ruta} (${r.status})`);
    }
  });
});

test('BUG 18 · un nombre con acentos y ñ enviado como JSON (UTF-8, sin charset en la cabecera) llega y vuelve intacto', async () => {
  await conServidor(async base => {
    const r = await fetch(base + '/api/eco', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },     // como lo manda autenticacion.js
      body: JSON.stringify({ nombre_completo: NOMBRE }),
    });
    const crudo = Buffer.from(await r.arrayBuffer());
    assert.equal(JSON.parse(crudo.toString('utf8')).nombre_completo, NOMBRE);
    assert.ok(crudo.includes(Buffer.from('é', 'utf8')) && crudo.includes(Buffer.from('ñ', 'utf8')), 'en el cable van los bytes UTF-8 (C3 A9, C3 B1)');
  });
});
