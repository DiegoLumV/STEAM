// Presencia: avisa al servidor que esta persona sigue en la página (cada 15 s), para que el panel del admin
// la muestre "En línea" en tiempo real. Al cerrar o recargar la pestaña avisa que se fue. Servidor: server/routes/presencia.js
// Se incluye en cada página con sesión: <script type="module" src="./scripts/presencia.js"></script>
const CADA_MS = 15_000;
const pestana = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^\w-]/g, '');
let timer = null;

function avisar(ruta = '/api/presencia', keepalive = false) {
  const token = localStorage.getItem('token');
  if (!token) { detener(); return; } // sin sesión no hay nada que avisar
  fetch(ruta, {
    method: 'POST',
    keepalive, // deja que el aviso de "me fui" salga aunque la pestaña se esté cerrando
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ pestana }),
  }).then(r => { if (r.status === 401) detener(); }).catch(() => {}); // sin red: se reintenta en el siguiente aviso
}

function detener() { clearInterval(timer); timer = null; }

function iniciar() {
  if (timer || !localStorage.getItem('token')) return;
  avisar();
  timer = setInterval(() => avisar(), CADA_MS);
}

// Al volver a la pestaña se avisa de inmediato (el navegador frena los temporizadores de pestañas ocultas)
document.addEventListener('visibilitychange', () => { if (!document.hidden) { detener(); iniciar(); } });
window.addEventListener('pagehide', () => { avisar('/api/presencia/salir', true); detener(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) iniciar(); }); // volvió con "Atrás" desde la caché

iniciar();
