// Tiempo en la TEORÍA (learn.html): cuenta solo el tiempo con la pestaña visible. Servidor: server/routes/tiempo.js
//   · Al cargar la página abre una sesión (POST /api/tiempo/inicio) y recibe su sesion_id.
//   · Cada 30 s, si la pestaña está visible, avisa con POST /api/tiempo/heartbeat (el servidor suma 30 s). Oculta: no avisa.
//   · Al cerrar o recargar manda un aviso de cierre con navigator.sendBeacon (POST /api/tiempo/fin).
// sendBeacon no puede mandar la cabecera Authorization: por eso el aviso va como JSON con el token dentro del cuerpo
// (mismo patrón que scripts/guardado.js → /api/guardado/beacon). El alumno no ve este tiempo: lo ven su maestro y el admin.
// Se incluye en la página con: <script type="module" src="./scripts/tiempo_teoria.js"></script>
const API = '/api/tiempo';
const CADA_MS = 30_000;

let sesionId = null;
let timer = null;
let cerrada = false;

const token = () => localStorage.getItem('token');
const visible = () => document.visibilityState === 'visible';
const cabeceras = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` });
// Mismo criterio que idProyecto() de learn.html: entero positivo de la URL; si no, el proyecto 1
const proyectoId = () => {
  const v = new URLSearchParams(location.search).get('proyecto');
  return /^[1-9]\d{0,8}$/.test(v || '') ? Number(v) : 1;
};

function detener() { clearInterval(timer); timer = null; }

async function iniciar() {
  if (sesionId || !token()) return;
  cerrada = false;
  try {
    const r = await fetch(`${API}/inicio`, { method: 'POST', headers: cabeceras(), body: JSON.stringify({ proyecto_id: proyectoId() }) });
    if (!r.ok) return;                       // sin sesión de tiempo la teoría sigue funcionando igual
    const d = await r.json();
    if (!Number.isInteger(d?.sesion_id)) return;
    sesionId = d.sesion_id;
    if (!timer) timer = setInterval(latido, CADA_MS);
  } catch { /* sin red: la teoría no se interrumpe */ }
}

async function latido() {
  if (!sesionId || cerrada || !visible()) return;   // pestaña oculta: pausa, no suma
  try {
    const r = await fetch(`${API}/heartbeat`, { method: 'POST', headers: cabeceras(), body: JSON.stringify({ sesion_id: sesionId, segundos: CADA_MS / 1000 }) });
    if (r.status === 401) { detener(); return; }
    if (r.status === 404) { sesionId = null; detener(); iniciar(); }   // el servidor ya la cerró: se abre una nueva
  } catch { /* se reintenta en el siguiente latido */ }
}

function cerrar() {
  if (!sesionId || cerrada) return;
  cerrada = true;
  detener();
  const cuerpo = new Blob([JSON.stringify({ sesion_id: sesionId, token: token() })], { type: 'application/json' });
  try { navigator.sendBeacon(`${API}/fin`, cuerpo); } catch { /* al cerrar no hay nada más que hacer */ }
}

window.addEventListener('beforeunload', cerrar);
window.addEventListener('pagehide', cerrar);           // móviles y «Atrás»: beforeunload no siempre se dispara
window.addEventListener('pageshow', (e) => { if (e.persisted) { sesionId = null; iniciar(); } });   // volvió desde la caché con «Atrás»

iniciar();
