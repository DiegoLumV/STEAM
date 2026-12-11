import { defineConfig, transformWithEsbuild } from 'vite';
import { CABECERAS_DESARROLLO, CABECERAS_PAGINAS } from './server/seguridad.js';

// Los <script> y <style> EN LÍNEA de las páginas (learn.html lleva ~90 KB de JavaScript) no pasan por el minificador de assets de Vite.
// Este plugin los minifica en la SALIDA del build (src/ no se toca). Solo quita espacios, comentarios y simplifica la sintaxis:
// NO renombra identificadores, porque los onclick="…" y las pruebas llaman a funciones globales por su nombre.
// Si algún bloque no se pudiera procesar se deja tal cual (la página sigue funcionando, solo pesa más).
const SCRIPT_EN_LINEA = /<script(?![^>]*\bsrc=)(?![^>]*\btype=["']?(?:module|application\/json|importmap)["']?)([^>]*)>([\s\S]*?)<\/script>/g;
const STYLE_EN_LINEA = /<style([^>]*)>([\s\S]*?)<\/style>/g;

async function reemplazarAsync(texto, expresion, fn) {
  const trozos = [];
  let ultimo = 0;
  for (const m of texto.matchAll(expresion)) {
    trozos.push(texto.slice(ultimo, m.index), await fn(m));
    ultimo = m.index + m[0].length;
  }
  trozos.push(texto.slice(ultimo));
  return trozos.join('');
}

function minificarEnLinea() {
  return {
    name: 'steam-minificar-en-linea',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        const pagina = ctx?.filename || 'página';
        html = await reemplazarAsync(html, SCRIPT_EN_LINEA, async (m) => {
          if (!m[2].trim()) return m[0];
          try {
            const r = await transformWithEsbuild(m[2], 'en-linea.js', { loader: 'js', target: 'es2020', minifyWhitespace: true, minifySyntax: true });
            return `<script${m[1]}>${r.code.trim()}</script>`;
          } catch (e) {
            console.warn(`[minificar-en-linea] ${pagina}: <script> sin minificar (${e.message.split('\n')[0]})`);
            return m[0];
          }
        });
        html = await reemplazarAsync(html, STYLE_EN_LINEA, async (m) => {
          if (!m[2].trim()) return m[0];
          try {
            const r = await transformWithEsbuild(m[2], 'en-linea.css', { loader: 'css', minify: true });
            return `<style${m[1]}>${r.code.trim()}</style>`;
          } catch (e) {
            console.warn(`[minificar-en-linea] ${pagina}: <style> sin minificar (${e.message.split('\n')[0]})`);
            return m[0];
          }
        });
        return html;
      },
    },
  };
}

export default defineConfig({
  root: 'src',
  plugins: [minificarEnLinea()],
  server: {
    port: 3000,
    open: true,
    headers: CABECERAS_DESARROLLO,   // X-Frame-Options, nosniff, Referrer-Policy (sin CSP: Vite dev usa websocket para HMR)
    // Proxy de las llamadas /api al backend Express
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  // npm run preview sirve el build con las cabeceras completas (CSP incluida). En producción con nginx: docs/SEGURIDAD.md
  preview: { headers: CABECERAS_PAGINAS },
  build: {
    minify: 'esbuild',      // JS minificado (explícito: no depende del valor por defecto de Vite)
    cssMinify: 'esbuild',   // CSS minificado
    sourcemap: false,   // sin mapas de código en producción: no se publica el fuente original
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main:    'src/index.html',
        learn:   'src/learn.html',
        sandbox: 'src/sandbox.html',
        proyectos: 'src/proyectos.html',
        alumno:  'src/alumno.html',
        maestro: 'src/maestro.html',
        misCalificaciones: 'src/mis-calificaciones.html',
        cuestionario: 'src/cuestionario.html',
        panelAdmin: 'src/PanelAdministrativo.html',
      },
      output: {
        manualChunks: {
          babylon: ['@babylonjs/core', '@babylonjs/loaders'],
        },
      },
    },
  },
});