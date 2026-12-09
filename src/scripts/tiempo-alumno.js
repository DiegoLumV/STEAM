// Sección «Tiempo del alumno» de los modales del MAESTRO (maestro.js) y del ADMIN (administracion.js).
// Pide GET /api/tiempo/alumno/:id y muestra el tiempo en teoría, en simulación y el total, por separado.
// Solo los usan esas dos pantallas: el alumno nunca ve su propio tiempo (el servidor le responde 403).
// Estilos: Css/tiempo-alumno.css
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const celda = (campo, etiqueta, valor, clase = '') =>
  `<div class="tm-item ${clase}" data-campo="${campo}"><span class="tm-etiqueta">${etiqueta}</span><strong class="tm-valor">${esc(valor)}</strong></div>`;

/** Rellena `contenedor` con los 3 tiempos del alumno. Si el modal se reabre con otro alumno antes de que llegue la respuesta, la vieja se descarta. */
export async function pintarTiempoAlumno(contenedor, alumnoId) {
  if (!contenedor) return;
  const clave = String(alumnoId);
  contenedor.dataset.alumno = clave;
  contenedor.innerHTML = '<p class="tm-estado">Cargando tiempo…</p>';
  try {
    const r = await fetch(`/api/tiempo/alumno/${encodeURIComponent(alumnoId)}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
    });
    if (contenedor.dataset.alumno !== clave) return;
    if (!r.ok) {
      contenedor.innerHTML = `<p class="tm-estado">${r.status === 403
        ? 'No tienes permiso para ver el tiempo de este alumno.'
        : 'No se pudo cargar el tiempo.'}</p>`;
      return;
    }
    const d = await r.json();
    if (contenedor.dataset.alumno !== clave) return;
    contenedor.innerHTML = `<div class="tm-grid">
      ${celda('teoria', 'Teoría', d.teoria_formato)}
      ${celda('simulador', 'Simulación', d.simulador_formato)}
      ${celda('total', 'Total', d.total_formato, 'tm-total')}
    </div>`;
  } catch {
    if (contenedor.dataset.alumno === clave) contenedor.innerHTML = '<p class="tm-estado">No se pudo cargar el tiempo.</p>';
  }
}
