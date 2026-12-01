// Panel Administrativo · pestaña "Estadísticas": resumen y reporte interactivos.
// - Resumen: cuatro tarjetas con números que cuentan; cada una lleva a lo que resume.
// - Reporte de alumnos: búsqueda, filtro por entrega, filtro por curso (al hacer clic en la gráfica de
//   inscripciones), columnas ordenables, estados en español y calificación con barra. Todo escapado.
// No pide datos: los recibe de administracion.js (eventos steam:estadisticas, steam:reporte y
// steam:filtrar-curso; o window.steamEstadisticas si llegaron antes). El CSV lo sigue exportando administracion.js.
// Estilos en Css/panel-estadisticas.css.
import { normalizar } from './busqueda-difusa.js';

const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const iniciales = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const fecha = (f) => new Date(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
const ESTADOS = { en_progreso: 'En progreso', completado: 'Completado', no_iniciado: 'Sin iniciar' };
const estadoLegible = (e) => ESTADOS[e] || (e ? String(e).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'En progreso');
const NOMBRES_TIPO = { login: 'Inicios de sesión', entrega_casa: 'Entregas de casa', reinicio_casa: 'Reinicios de casa', pregunta_creada: 'Preguntas del foro', calificacion_asignada: 'Calificaciones asignadas', login_google: 'Inicios con Google', registro_google: 'Registros con Google' };

const estado = {
  stats: null, cursos: [], errorStats: false,
  alumnos: null, errorReporte: false,
  texto: '', filtro: 'todos', curso: null, orden: { col: 'nombre', dir: 1 },
};

/* ── Resumen ── */
function contar(el, final) {
  const decimales = Number.isInteger(final) ? 0 : 1;
  if (reducirMovimiento.matches) { el.textContent = final.toFixed(decimales); return; }
  const inicio = performance.now();
  const paso = (ahora) => {
    const t = Math.min((ahora - inicio) / 900, 1);
    el.textContent = (final * (1 - (1 - t) ** 3)).toFixed(decimales);
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

function pintarResumen() {
  const caja = $('estResumen');
  if (!caja) return;
  if (estado.errorStats) { caja.innerHTML = '<div class="es-aviso">No se pudieron cargar las estadísticas. Recarga la página para intentarlo de nuevo.</div>'; return; }
  if (!estado.stats) { caja.innerHTML = '<div class="es-tarjeta cargando"></div>'.repeat(4); return; }
  const s = estado.stats;
  const tipos = (s.actividad_por_tipo || []).map((t) => ({ ...t, cantidad: Number(t.cantidad) || 0 }));
  const eventos = tipos.reduce((n, t) => n + t.cantidad, 0);
  const masComun = tipos.slice().sort((a, b) => b.cantidad - a.cantidad)[0];
  const inscritos = estado.cursos.reduce((n, c) => n + (Number(c.total_alumnos) || 0), 0);
  const entregas = Number(s.total_entregas) || 0;
  const promedio = Number(s.promedio_general) || 0;
  const conEntrega = estado.alumnos ? estado.alumnos.filter((a) => a.entregado_en).length : null;
  const tarjetas = [
    { id: 'eventos', valor: eventos, titulo: 'Eventos registrados', sub: masComun ? `Lo más común: ${NOMBRES_TIPO[masComun.tipo_accion] || masComun.tipo_accion.replace(/_/g, ' ')}` : 'Aún no hay actividad', color: 'azul', icono: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', pista: 'Ver actividad' },
    { id: 'entregas', valor: entregas, titulo: 'Entregas de casa', sub: conEntrega != null && estado.alumnos.length ? `${conEntrega} de ${estado.alumnos.length} alumnos del reporte` : 'Exámenes 3D entregados', color: 'dorado', icono: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>', pista: 'Ver quién entregó' },
    { id: 'promedio', valor: promedio, sufijo: '/100', titulo: 'Promedio general', sub: promedio ? 'De las calificaciones asignadas' : 'Aún no hay calificaciones', color: 'verde', icono: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>', pista: 'Ver calificados', anillo: promedio },
    { id: 'inscritos', valor: inscritos, titulo: 'Alumnos inscritos', sub: `En ${estado.cursos.length} ${estado.cursos.length === 1 ? 'curso' : 'cursos'}`, color: 'morado', icono: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>', pista: 'Ir al reporte' },
  ];
  caja.innerHTML = tarjetas.map((t, i) => `
    <button type="button" class="es-tarjeta c-${t.color}" data-ir="${t.id}" style="--i:${i}">
      <span class="es-icono"><svg viewBox="0 0 24 24" aria-hidden="true">${t.icono}</svg></span>
      ${t.anillo != null ? `<svg class="es-anillo" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" pathLength="100"/><circle cx="18" cy="18" r="15" pathLength="100" stroke-dasharray="${Math.min(t.anillo, 100)} 100"/></svg>` : ''}
      <span class="es-valor"><span class="es-num" data-valor="${t.valor}">0</span>${t.sufijo ? `<small>${esc(t.sufijo)}</small>` : ''}</span>
      <span class="es-titulo">${esc(t.titulo)}</span>
      <span class="es-sub">${esc(t.sub)}</span>
      <span class="es-pista" aria-hidden="true">${esc(t.pista)} →</span>
    </button>`).join('');
  caja.querySelectorAll('.es-num').forEach((el) => contar(el, Number(el.dataset.valor)));
}

/* ── Reporte ── */
const VALOR_ORDEN = {
  nombre: (a) => normalizar(a.nombre_completo),
  email: (a) => normalizar(a.email),
  curso: (a) => normalizar(a.curso),
  estado: (a) => normalizar(estadoLegible(a.estado_general)),
  entrega: (a) => (a.entregado_en ? new Date(a.entregado_en).getTime() : -Infinity),
  nota: (a) => (a.calificacion_final != null ? Number(a.calificacion_final) : -Infinity),
};
const FILTROS = {
  todos: { nombre: 'Todos', ok: () => true },
  entregados: { nombre: 'Entregaron', ok: (a) => !!a.entregado_en },
  pendientes: { nombre: 'Sin entregar', ok: (a) => !a.entregado_en },
  calificados: { nombre: 'Calificados', ok: (a) => a.calificacion_final != null },
};

function visibles({ sinFiltro = false } = {}) {
  const q = normalizar(estado.texto);
  return (estado.alumnos || []).filter((a) =>
    (!q || q.split(/\s+/).every((p) => normalizar(`${a.nombre_completo} ${a.email} ${a.curso}`).includes(p)))
    && (!estado.curso || a.curso_id === estado.curso.id)
    && (sinFiltro || FILTROS[estado.filtro].ok(a)));
}

// Varios docentes tienen un curso con el mismo nombre: los repetidos llevan su número (como en la gráfica)
function nombreCurso(id, nombre) {
  const iguales = estado.cursos.filter((c) => c.titulo === nombre).length;
  return iguales > 1 ? `${nombre} · #${id}` : nombre;
}

function notaHTML(n) {
  if (n == null) return '<span class="es-sin-nota">Sin calificar</span>';
  const v = Number(n);
  const nivel = v >= 80 ? 'alta' : v >= 60 ? 'media' : 'baja';
  return `<span class="es-nota ${nivel}"><span class="es-nota-barra"><span style="width:${Math.max(0, Math.min(v, 100))}%"></span></span><strong>${esc(v)}</strong>/100</span>`;
}

function pintarReporte(animar = true) {
  const tbody = $('reportTableBody');
  if (!tbody) return;
  const segmentos = $('repEstado');
  const base = visibles({ sinFiltro: true });
  if (segmentos) {
    segmentos.innerHTML = Object.entries(FILTROS).map(([clave, f]) => `
      <button type="button" class="es-segmento${estado.filtro === clave ? ' activo' : ''}" data-filtro="${clave}" aria-pressed="${estado.filtro === clave}">
        ${esc(f.nombre)} <span>${base.filter(f.ok).length}</span></button>`).join('');
  }
  const chip = $('repCurso');
  if (chip) {
    chip.hidden = !estado.curso;
    chip.innerHTML = estado.curso ? `Curso: <b>${esc(estado.curso.nombre)}</b> <button type="button" class="es-quitar-curso" aria-label="Quitar filtro de curso">✕</button>` : '';
  }
  document.querySelectorAll('#estReporte .es-orden').forEach((b) => {
    const activo = b.dataset.col === estado.orden.col;
    b.classList.toggle('activo', activo);
    b.dataset.dir = activo ? (estado.orden.dir > 0 ? 'asc' : 'desc') : '';
    b.closest('th')?.setAttribute('aria-sort', activo ? (estado.orden.dir > 0 ? 'ascending' : 'descending') : 'none');
  });

  if (estado.errorReporte) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty">No se pudo cargar el reporte. Recarga la página para intentarlo de nuevo.</td></tr>';
    return;
  }
  if (!estado.alumnos) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty">Cargando datos del reporte…</td></tr>';
    return;
  }
  const filas = visibles();
  const { col, dir } = estado.orden;
  filas.sort((a, b) => {
    const va = VALOR_ORDEN[col](a);
    const vb = VALOR_ORDEN[col](b);
    return (va > vb ? 1 : va < vb ? -1 : 0) * dir;
  });
  const cuenta = $('repCuenta');
  if (cuenta) cuenta.textContent = `${filas.length} de ${estado.alumnos.length} ${estado.alumnos.length === 1 ? 'alumno' : 'alumnos'}`;

  if (!filas.length) {
    tbody.innerHTML = estado.alumnos.length
      ? '<tr><td colspan="6"><div class="es-vacio"><strong>Nadie coincide con los filtros</strong><button type="button" class="es-limpiar">Quitar filtros</button></div></td></tr>'
      : '<tr><td colspan="6" class="table-empty">Sin registros de alumnos para reporte.</td></tr>';
    return;
  }
  tbody.classList.toggle('es-animar', animar);
  tbody.innerHTML = filas.map((a, i) => `
    <tr style="--i:${Math.min(i, 15)}">
      <td class="cell-name"><span class="es-alumno"><span class="es-avatar">${esc(iniciales(a.nombre_completo))}</span>${esc(a.nombre_completo)}</span></td>
      <td class="cell-email">${esc(a.email)}</td>
      <td><button type="button" class="es-curso" data-curso="${esc(a.curso_id)}" data-nombre="${esc(nombreCurso(a.curso_id, a.curso))}" title="Filtrar por este curso">${esc(nombreCurso(a.curso_id, a.curso))}</button></td>
      <td><span class="es-estado e-${esc(a.estado_general || 'en_progreso')}">${esc(estadoLegible(a.estado_general))}</span></td>
      <td>${a.entregado_en
        ? `<span class="status-pill status-entregado">Entregada · ${esc(fecha(a.entregado_en))}</span>`
        : '<span class="status-pill status-pendiente">Pendiente</span>'}</td>
      <td>${notaHTML(a.calificacion_final)}</td>
    </tr>`).join('');
}

function irAlReporte() {
  $('estReporte')?.scrollIntoView({ behavior: reducirMovimiento.matches ? 'auto' : 'smooth', block: 'start' });
  const tarjeta = $('estReporte');
  if (!tarjeta) return;
  tarjeta.classList.remove('es-resaltado');
  void tarjeta.offsetWidth;
  tarjeta.classList.add('es-resaltado');
}

/* ── Arranque ── */
function recibirEstadisticas(d) {
  if (d?.error) estado.errorStats = true;
  else Object.assign(estado, { stats: d.stats, cursos: d.cursos || [], errorStats: false });
  pintarResumen();
}
function recibirReporte(d) {
  if (d?.error) estado.errorReporte = true;
  else Object.assign(estado, { alumnos: d.alumnos || [], errorReporte: false });
  pintarReporte();
  if (estado.stats) pintarResumen(); // la tarjeta de entregas usa el reporte
}

function iniciar() {
  if (!$('estResumen')) return;
  document.addEventListener('steam:estadisticas', (e) => recibirEstadisticas(e.detail));
  document.addEventListener('steam:reporte', (e) => recibirReporte(e.detail));
  document.addEventListener('steam:filtrar-curso', (e) => {
    estado.curso = { id: e.detail.id, nombre: e.detail.nombre };
    pintarReporte();
    irAlReporte();
  });
  // Si los datos llegaron antes de que este archivo cargara
  const previo = window.steamEstadisticas || {};
  if (previo['steam:estadisticas']) recibirEstadisticas(previo['steam:estadisticas']); else pintarResumen();
  if (previo['steam:reporte']) recibirReporte(previo['steam:reporte']); else pintarReporte();

  $('estResumen').addEventListener('click', (e) => {
    const destino = e.target.closest('.es-tarjeta')?.dataset.ir;
    if (!destino) return;
    if (destino === 'eventos') { window.switchTab?.('tab-actividad'); return; }
    if (destino === 'entregas') estado.filtro = 'entregados';
    if (destino === 'promedio') estado.filtro = 'calificados';
    if (destino === 'inscritos') estado.filtro = 'todos';
    pintarReporte();
    irAlReporte();
  });
  let espera = 0;
  $('repBuscar')?.addEventListener('input', (e) => {
    clearTimeout(espera);
    espera = setTimeout(() => { estado.texto = e.target.value; pintarReporte(false); }, 120);
  });
  $('repEstado')?.addEventListener('click', (e) => {
    const b = e.target.closest('.es-segmento');
    if (!b) return;
    estado.filtro = b.dataset.filtro;
    pintarReporte();
  });
  $('repCurso')?.addEventListener('click', (e) => {
    if (!e.target.closest('.es-quitar-curso')) return;
    estado.curso = null;
    pintarReporte();
  });
  $('estReporte')?.addEventListener('click', (e) => {
    const orden = e.target.closest('.es-orden');
    if (orden) {
      const col = orden.dataset.col;
      estado.orden = { col, dir: estado.orden.col === col ? -estado.orden.dir : (col === 'nota' || col === 'entrega' ? -1 : 1) };
      pintarReporte(false);
      return;
    }
    const curso = e.target.closest('.es-curso');
    if (curso) {
      estado.curso = { id: Number(curso.dataset.curso), nombre: curso.dataset.nombre };
      pintarReporte();
      return;
    }
    if (e.target.closest('.es-limpiar')) {
      Object.assign(estado, { texto: '', filtro: 'todos', curso: null });
      if ($('repBuscar')) $('repBuscar').value = '';
      pintarReporte();
    }
  });
}

iniciar();
