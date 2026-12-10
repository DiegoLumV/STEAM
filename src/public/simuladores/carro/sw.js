/* sw.js — Service worker de Carro desde Cero: la SEGUNDA vez que se abre la pagina (y las siguientes), lo pesado
 * (Babylon.js de la CDN, el modelo 3D de 5.6 MB, los modulos y las fuentes) sale del propio telefono en vez de
 * descargarse otra vez. Tambien permite abrir el simulador sin internet despues de la primera visita.
 * v7.5.0: Babylon.js y PGlite ya se sirven desde vendor/ (mismo sitio), asi que tambien funciona en una red sin internet.
 *
 * Reglas (pensadas para no servir nunca una version vieja):
 *  - La pagina HTML se pide SIEMPRE a la red primero (si no hay red, se usa la copia guardada).
 *  - Lo que lleva version en la URL (?v=7.x.y en los modulos, @9.7.0 en la CDN) no cambia nunca: se toma del cache.
 *  - El modelo .glb se toma del cache y, en segundo plano, se revisa si hay uno nuevo (stale-while-revalidate).
 *  - Video y musica NO pasan por aqui (el navegador los pide por pedazos con "Range" y eso no se debe cachear asi).
 * Se desactiva con ?sinsw en la URL (lo desinstala).
 */
const VERSION = 'cdc-v7.8.2';
const CACHE = VERSION;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k.startsWith('cdc-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

const versionada = (u) => /[?&]v=\d/.test(u.search) || (u.hostname === 'cdn.jsdelivr.net' && /@\d/.test(u.pathname)) || u.pathname.includes('/vendor/');
const guardar = async (req, res) => { try { if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) { const c = await caches.open(CACHE); await c.put(req, res.clone()); } } catch (e) { /* cuota llena: no pasa nada */ } return res; };

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET' || req.headers.has('range')) return;
  const u = new URL(req.url);
  const mismo = u.origin === self.location.origin;
  if (!mismo && u.hostname !== 'cdn.jsdelivr.net') return;                       // otros sitios: el navegador normal
  if (/\.(mp4|webm|mp3|ogg|wav|m4a)$/i.test(u.pathname) || u.pathname.includes('/musica/')) return;

  if (req.mode === 'navigate' || (mismo && (u.pathname.endsWith('.html') || u.pathname.endsWith('/')))) {   // HTML: red primero
    e.respondWith(fetch(req).then((r) => guardar(req, r)).catch(async () => (await caches.match(req)) || (await caches.match('./index.html')) || Response.error()));
    return;
  }
  if (versionada(u)) {                                                            // versionado: cache primero
    e.respondWith(caches.match(req).then((c) => c || fetch(req).then((r) => guardar(req, r))));
    return;
  }
  if (/\.(glb|woff2?|png|jpg|webp)$/i.test(u.pathname)) {                          // modelo/fuentes/imagenes: cache y revisa en 2o plano
    e.respondWith(caches.match(req).then((c) => {
      const red = fetch(req).then((r) => guardar(req, r)).catch(() => c);
      if (c) { e.waitUntil(red); return c; }
      return red;
    }));
    return;
  }
  if (mismo) e.respondWith(fetch(req).then((r) => guardar(req, r)).catch(async () => (await caches.match(req)) || Response.error()));   // resto: red primero
});
