// Catálogo de proyectos para la pestaña de catálogo de los paneles (scripts/catalogo-panel.js).
// Es la MISMA lógica de scripts/proyectos.js (proyectos.html), que no puede importarla porque su prueba
// (tests/proyectos.test.js) lo ejecuta como script clásico. Si cambias estados o enlaces, cámbialos en los dos.
// Funciones puras: no hacen peticiones ni tocan la página.

export const ILUSTRACION_CASA = `<svg viewBox="0 0 440 300" role="img" aria-label="Ilustración de una casa sobre un plano de construcción"><defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#bdcbb0" stroke-width=".7"/></pattern></defs><rect width="440" height="300" fill="url(#grid)"/><ellipse cx="224" cy="245" rx="156" ry="28" fill="#cad4bd"/><path d="M100 142L241 98L345 155L205 203Z" fill="#e9ddc1"/><path d="M100 142V221L205 274V203Z" fill="#e9ddc1"/><path d="M205 203V274L345 224V155Z" fill="#c7bea3"/><path d="M79 145L144 57L259 106L206 210Z" fill="#bd6d46"/><path d="M144 57L287 23L365 151L259 106Z" fill="#d68a5e"/><path d="M206 210L259 106L365 151Z" fill="#f6edd6"/><path d="M233 264V216L264 205V253" fill="#416552"/><path d="M289 201L319 191V221L289 232Z" fill="#87a9a2" stroke="#f9f3e3" stroke-width="5"/><path d="M124 174L155 190V217L124 201Z" fill="#87a9a2" stroke="#f9f3e3" stroke-width="5"/><path d="M65 255L144 294M354 253L395 238" stroke="#7c9071" stroke-width="2" stroke-dasharray="4 4"/></svg>`;

export const DESCRIPCION_CASA = 'Diseña una vivienda y da vida a tus ideas en un entorno 3D. Conecta la geometría, los materiales y la programación mientras construyes.';
export const ETIQUETAS_CASA = ['Geometría', 'Materiales', 'Diseño 3D', 'Programación'];

// Los enlaces al simulador deben quedarse en este mismo sitio.
export function entradaSegura(project) {
  try {
    const url = new URL(project.url_simulador || 'learn.html', location.href);
    if (url.origin !== location.origin || !['http:', 'https:'].includes(url.protocol)) return null;
    url.searchParams.set('proyecto', project.id);
    return url.pathname + url.search;
  } catch { return null; }
}

// Lecciones completadas (únicas, del 1 al 6) en los seis módulos de learn.html
export const leccionesCompletas = completed => ['intro', 'math', 'science', 'engineering', 'tech', 'arts'].reduce((n, key) => n + new Set((Array.isArray(completed?.[key]) ? completed[key] : []).filter(v => Number.isInteger(v) && v >= 1 && v <= 6)).size, 0);

// Estado, enlace, texto del botón y detalles de un proyecto.
// alumno: si quien mira es alumno · progresoOK: si cargó /api/alumno/dashboard · progreso: sus proyectos ·
// lecciones: lecciones completadas (o null si no se pudo saber)
export function describirProyecto(project, { alumno, progresoOK, progreso = [], lecciones = null }) {
  const casa = project.nombre === 'Constructor de Casa';
  const guardado = progreso.find(p => String(p.id) === String(project.id));
  const entregado = guardado?.examen === 'entregado';
  const construyendo = guardado?.examen === 'en_progreso';
  const iniciado = construyendo || (casa && lecciones > 0);
  const conocido = progresoOK && (!casa || lecciones !== null);
  const estado = !alumno ? 'Disponible' : entregado ? 'Entregado' : iniciado ? 'En curso' : conocido ? 'Sin iniciar' : 'Progreso no disponible';
  const href = entregado ? `alumno.html?proyecto=${encodeURIComponent(project.id)}` : casa ? `${construyendo ? 'sandbox' : 'learn'}.html?proyecto=${encodeURIComponent(project.id)}` : entradaSegura(project);
  const accion = !alumno ? 'Explorar proyecto' : entregado ? 'Ver mi entrega' : iniciado ? 'Continuar proyecto' : conocido ? 'Comenzar proyecto' : 'Abrir proyecto';
  const detalles = [];
  if (alumno && casa && lecciones !== null) detalles.push(`${lecciones} lecciones completadas`);
  if (guardado) detalles.push(`${guardado.objetivos_completos} de ${guardado.objetivos_total} objetivos de construcción`);
  if (guardado?.ultimo_guardado) detalles.push(`Último guardado: ${new Date(guardado.ultimo_guardado).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}`);
  if (alumno && !conocido) detalles.push('No pudimos recuperar todo tu avance. Puedes entrar al proyecto o volver a intentar.');
  return { casa, guardado, entregado, iniciado, conocido, estado, href, accion, detalles };
}
