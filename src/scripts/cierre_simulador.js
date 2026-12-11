// Cierre de la sesión del simulador (Decisión 1, conectada al navegador).
//
// Al salir de sandbox.html (cerrar la pestaña, recargar, volver atrás, ir a otra página) avisa al servidor con
// POST /api/sesion/cierre para que ponga fecha_fin = NOW() a la última sesión del usuario que siga abierta.
// No necesita saber el id de la sesión: el servidor busca la última abierta del dueño del token.
//
// · navigator.sendBeacon es lo único que sale de forma fiable mientras la página se descarga: el cierre propio de telemetria.js
//   (flush de eventos y luego fetch PUT /sesion/:id/fin) se pierde si hay eventos pendientes de enviar.
// · sendBeacon no puede mandar la cabecera Authorization: el token va dentro del cuerpo, como en guardado.js y tiempo_teoria.js.
// · El cuerpo va como Blob application/json. Con una cadena suelta sendBeacon manda text/plain, el servidor no lo lee como JSON
//   y contesta 401.
// · Se escucha «pagehide» (la página se va de verdad) y no «beforeunload»: este último también se dispara cuando la persona
//   cancela el aviso de «¿Salir del sitio?» de guardado.js y se queda trabajando; cerrarle la sesión en ese momento le recortaría el tiempo.
// Si no hay sesión abierta el servidor responde 200 sin hacer nada, así que enviarlo siempre es seguro.

const URL_CIERRE = '/api/sesion/cierre';

function avisarCierre() {
  const token = localStorage.getItem('token');
  if (!token) return;                                   // sin token no hay a quién cerrarle la sesión
  const cuerpo = new Blob([JSON.stringify({ token })], { type: 'application/json' });
  try { navigator.sendBeacon(URL_CIERRE, cuerpo); } catch { /* al irse de la página no hay nada más que hacer */ }
}

window.addEventListener('pagehide', avisarCierre);
