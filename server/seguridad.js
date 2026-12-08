// server/seguridad.js — cabeceras de seguridad y /api/health sin detalles (reporte de testers, 2 dic 2026).
// Sin dependencias ni efectos secundarios: lo usan server/index.js (API) y vite.config.js (preview) y se prueba solo.

/* API (JSON): nada de esto debería cargar recursos, así que la política es la más cerrada que pide el reporte. */
export const CSP_API = "default-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

/* Páginas HTML (las sirve Vite preview o nginx, no Express). Qué se permite y por qué:
     · 'unsafe-inline' en script/style: las páginas tienen <script> y onclick="" en línea (sandbox, learn, cuestionario…).
       Mientras existan, la CSP NO frena un XSS por sí sola: la defensa real es escaparHtml() (public/seguridad.js).
     · accounts.google.com: botón «Continuar con Google» (script, frame y conexión). fonts.googleapis/gstatic: tipografías.
     · blob:/data: en img, connect y worker: el simulador 3D (Babylon) carga texturas y modelos así.
     · object-src 'none', base-uri, form-action y frame-ancestors 'none': cierran incrustaciones y redirecciones de formularios. */
export const CSP_PAGINAS = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' blob: data: https://accounts.google.com",
  "frame-src https://accounts.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const COMUNES = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
export const CABECERAS_SEGURIDAD = { 'Content-Security-Policy': CSP_API, ...COMUNES };
export const CABECERAS_PAGINAS = { 'Content-Security-Policy': CSP_PAGINAS, ...COMUNES };
export const CABECERAS_DESARROLLO = { ...COMUNES };   // Vite dev usa HMR por websocket: ahí no se aplica CSP

/* Middleware de Express: va PRIMERO en la cadena para que todas las respuestas (incluidos 401, 404 y errores) las lleven. */
export function cabecerasSeguridad(req, res, next) {
  for (const [nombre, valor] of Object.entries(CABECERAS_SEGURIDAD)) res.setHeader(nombre, valor);
  res.removeHeader('X-Powered-By');   // no anunciar «Express»
  next();
}

/* GET /api/health: solo dice si el servidor y la base responden. Sin hora, versión ni mensajes de error de la base. */
export function manejadorHealth(pool) {
  return async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch (err) {
      console.error('Health check: la base no responde:', err.message);   // el detalle queda en el log del servidor
      res.status(503).json({ status: 'error' });
    }
  };
}

/* 404 propio: la página por defecto de Express («Cannot GET /») REEMPLAZA la CSP por la suya y delata el framework. */
export function noEncontrado(req, res) {
  res.status(404).json({ error: 'No encontrado' });
}

/* Errores: nada de stack traces ni rutas del servidor hacia el cliente (la página por defecto de Express los imprime).
   Los 4xx (p. ej. JSON mal formado) → mensaje genérico; lo demás → 500 genérico, y el detalle queda en el log. */
export function manejadorErrores(err, req, res, next) {
  if (res.headersSent) return next(err);
  const estado = Number.isInteger(err && err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (estado === 500) console.error('Error no controlado:', err);
  res.status(estado).json({ error: estado === 500 ? 'Error interno del servidor' : 'Solicitud inválida' });
}
