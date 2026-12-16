// Panel Administrativo · pestaña "Estadísticas": resumen y reporte interactivos.
// - Resumen: cuatro indicadores (inscripciones, entregas, por calificar, promedio); cada uno filtra el reporte.
// - Paneles en HTML (sustituyen a las gráficas de Chart.js): avance de los alumnos (entregas y notas),
//   cursos (clic = filtrar el reporte) y tipos de actividad (clic = abrir Actividad filtrada).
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
// Nombre legible y color de cada tipo de actividad (mismos colores que la pestaña Actividad)
const TIPOS = {
  login: ['Inicios de sesión', 'verde'], login_google: ['Inicios con Google', 'azul'], registro_google: ['Registros con Google', 'morado'],
  entrega_casa: ['Entregas de casa', 'dorado'], reinicio_casa: ['Reinicios de casa', 'rojo'], pregunta_creada: ['Preguntas del foro', 'azul'],
  calificacion_asignada: ['Calificaciones asignadas', 'dorado'], alumno_asignado_por_maestro: ['Alumnos asignados', 'verde'],
  alumno_desasignado_por_maestro: ['Alumnos quitados', 'rojo'], password_temporal: ['Contraseñas temporales', 'dorado'],
  exportacion: ['Exportaciones CSV', 'azul'], ajustes_sistema: ['Ajustes de la plataforma', 'morado'], soporte_reporte: ['Reportes a soporte', 'rojo'],
};
const nombreTipo = (t) => TIPOS[t]?.[0] || String(t || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const colorTipo = (t) => TIPOS[t]?.[1] || 'gris';
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONOS = {
  alumnos: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  entrega: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  revisar: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  nota: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
  curso: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
};
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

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

// Cuentas del examen final a partir del reporte (una fila por inscripción alumno↔curso)
function cuentas() {
  const al = estado.alumnos || [];
  const entregados = al.filter((a) => a.entregado_en);
  const calificados = al.filter((a) => a.calificacion_final != null);
  const notas = calificados.map((a) => Number(a.calificacion_final));
  return {
    total: al.length,
    entregados: entregados.length,
    porCalificar: entregados.filter((a) => a.calificacion_final == null).length,
    calificados: calificados.length,
    sinEntregar: al.length - entregados.length,
    promedio: notas.length ? notas.reduce((s, n) => s + n, 0) / notas.length : null,
    alta: notas.filter((n) => n >= 80).length,
    media: notas.filter((n) => n >= 60 && n < 80).length,
    baja: notas.filter((n) => n < 60).length,
  };
}

function pintarResumen() {
  const caja = $('estResumen');
  if (!caja) return;
  if (estado.errorStats && estado.errorReporte) { caja.innerHTML = '<div class="es-aviso">No se pudieron cargar las estadísticas. Recarga la página para intentarlo de nuevo.</div>'; return; }
  if (!estado.alumnos && !estado.errorReporte) { caja.innerHTML = '<div class="es-kpi cargando"></div>'.repeat(4); return; }
  const c = cuentas();
  const nCursos = estado.cursos.length;
  const prom = c.promedio;
  const tarjetas = [
    { id: 'todos', color: 'morado', icono: 'alumnos', valor: c.total, titulo: 'Inscripciones', sub: `en ${nCursos} ${nCursos === 1 ? 'curso' : 'cursos'}` },
    { id: 'entregados', color: 'dorado', icono: 'entrega', valor: c.entregados, de: c.total, titulo: 'Entregaron su casa', barra: pct(c.entregados, c.total) },
    { id: 'porCalificar', color: 'azul', icono: 'revisar', valor: c.porCalificar, titulo: 'Por calificar', sub: c.porCalificar ? 'entregas esperando nota' : 'todo al día' },
    { id: 'calificados', color: 'verde', icono: 'nota', valor: prom, sufijo: '/100', titulo: 'Promedio', sub: prom == null ? 'aún no hay calificaciones' : `de ${c.calificados} ${c.calificados === 1 ? 'calificación' : 'calificaciones'}`, barra: prom == null ? null : Math.round(prom) },
  ];
  caja.innerHTML = tarjetas.map((t) => `
    <button type="button" class="es-kpi c-${t.color}" data-ir="${t.id}">
      <span class="es-kpi-ico">${svg(ICONOS[t.icono])}</span>
      <span class="es-kpi-txt">
        <span class="es-kpi-valor">${t.valor == null ? '—' : `<span class="es-num" data-valor="${t.valor}">0</span>`}${t.de != null ? `<small> de ${t.de}</small>` : ''}${t.valor != null && t.sufijo ? `<small>${esc(t.sufijo)}</small>` : ''}</span>
        <span class="es-kpi-titulo">${esc(t.titulo)}${t.sub ? `<em>${esc(t.sub)}</em>` : ''}</span>
        ${t.barra != null ? `<span class="es-kpi-barra"><span style="width:${t.barra}%"></span></span>` : ''}
      </span>
    </button>`).join('');
  caja.querySelectorAll('.es-num').forEach((el) => contar(el, Math.round(Number(el.dataset.valor) * 10) / 10));
}

/* ── Avance de los alumnos ── */
function pintarAvance() {
  const caja = $('estAvance');
  if (!caja) return;
  if (estado.errorReporte) { caja.innerHTML = '<p class="es-panel-vacio">No se pudo cargar el reporte.</p>'; return; }
  if (!estado.alumnos) { caja.innerHTML = '<div class="es-panel-cargando"></div>'; return; }
  const c = cuentas();
  if (!c.total) { caja.innerHTML = '<p class="es-panel-vacio">Aún no hay alumnos inscritos en ningún curso.</p>'; return; }
  const partes = [
    { id: 'pendientes', n: c.sinEntregar, nombre: 'Sin entregar', color: 'gris' },
    { id: 'porCalificar', n: c.porCalificar, nombre: 'Entregada, por calificar', color: 'dorado' },
    { id: 'calificados', n: c.calificados, nombre: 'Calificada', color: 'verde' },
  ];
  const notas = [
    { n: c.alta, nombre: '80 – 100', color: 'verde' },
    { n: c.media, nombre: '60 – 79', color: 'dorado' },
    { n: c.baja, nombre: 'Menos de 60', color: 'rojo' },
  ];
  const maxNota = Math.max(1, ...notas.map((x) => x.n));
  caja.innerHTML = `
    <div class="es-pila" role="img" aria-label="${esc(partes.map((p) => `${p.nombre}: ${p.n}`).join(', '))}">
      ${partes.filter((p) => p.n).map((p) => `<span class="c-${p.color}" style="flex:${p.n}" title="${esc(p.nombre)}: ${p.n}"></span>`).join('')}
    </div>
    <ul class="es-leyenda">
      ${partes.map((p) => `
        <li><button type="button" class="c-${p.color}" data-filtro="${p.id}">
          <i></i><span>${esc(p.nombre)}</span><b>${p.n}</b><small>${pct(p.n, c.total)}%</small>
        </button></li>`).join('')}
    </ul>
    <div class="es-sub-titulo">Calificaciones</div>
    ${c.calificados ? `<ul class="es-notas">
      ${notas.map((x) => `<li class="c-${x.color}"><span>${esc(x.nombre)}</span>
        <span class="es-barra"><span style="width:${pct(x.n, maxNota)}%"></span></span><b>${x.n}</b></li>`).join('')}
    </ul>` : '<p class="es-panel-vacio pequeno">Aún no hay calificaciones asignadas.</p>'}`;
}

/* ── Cursos ── */
function pintarCursos() {
  const caja = $('estCursos');
  if (!caja) return;
  if (estado.errorStats) { caja.innerHTML = '<p class="es-panel-vacio">No se pudieron cargar los cursos.</p>'; return; }
  if (!estado.stats) { caja.innerHTML = '<div class="es-panel-cargando"></div>'; return; }
  if (!estado.cursos.length) { caja.innerHTML = '<p class="es-panel-vacio">Todavía no hay cursos.</p>'; return; }
  const al = estado.alumnos || [];
  caja.innerHTML = `<ul class="es-cursos">${estado.cursos.map((cu) => {
    const nombre = nombreCurso(cu.id, cu.titulo);
    const inscritos = Number(cu.total_alumnos) || 0;
    const entregas = al.filter((a) => a.curso_id === cu.id && a.entregado_en).length;
    const activo = estado.curso?.id === cu.id;
    return `<li><button type="button" class="es-curso-fila${activo ? ' activo' : ''}" data-curso="${esc(cu.id)}" data-nombre="${esc(nombre)}" aria-pressed="${activo}">
      <span class="es-curso-ico">${svg(ICONOS.curso)}</span>
      <span class="es-curso-txt"><strong>${esc(cu.titulo)}</strong><small>Curso #${esc(cu.id)} · ${inscritos} ${inscritos === 1 ? 'alumno' : 'alumnos'}</small></span>
      <span class="es-curso-avance" title="${entregas} de ${inscritos} entregaron">
        <span class="es-barra c-dorado"><span style="width:${pct(entregas, inscritos)}%"></span></span>
        <small>${entregas}/${inscritos} entregas</small>
      </span>
    </button></li>`;
  }).join('')}</ul>`;
}

/* ── Actividad ── */
function abrirActividad(tipo) {
  const filtro = $('acTipo');
  if (filtro && tipo && [...filtro.options].some((o) => o.value === tipo)) {
    filtro.value = tipo;
    filtro.dispatchEvent(new Event('change'));
  }
  window.switchTab?.('tab-actividad');
}
function pintarActividad() {
  const caja = $('estActividad');
  if (!caja) return;
  if (estado.errorStats) { caja.innerHTML = '<p class="es-panel-vacio">No se pudo cargar la actividad.</p>'; return; }
  if (!estado.stats) { caja.innerHTML = '<div class="es-panel-cargando"></div>'; return; }
  const tipos = (estado.stats.actividad_por_tipo || []).map((t) => ({ tipo: t.tipo_accion, n: Number(t.cantidad) || 0 })).sort((a, b) => b.n - a.n);
  if (!tipos.length) { caja.innerHTML = '<p class="es-panel-vacio">Aún no hay actividad registrada.</p>'; return; }
  const total = tipos.reduce((s, t) => s + t.n, 0);
  const max = tipos[0].n || 1;
  caja.innerHTML = `
    <ul class="es-tipos">${tipos.map((t) => `
      <li><button type="button" class="es-tipo c-${colorTipo(t.tipo)}" data-tipo="${esc(t.tipo)}" title="Ver en Actividad">
        <span class="es-tipo-nombre"><i></i>${esc(nombreTipo(t.tipo))}</span>
        <span class="es-barra"><span style="width:${Math.max(2, pct(t.n, max))}%"></span></span>
        <b>${t.n}</b><small>${pct(t.n, total)}%</small>
      </button></li>`).join('')}
    </ul>
    <button type="button" class="es-ver-todo" data-tipo="">Ver toda la actividad →</button>`;
}

function pintarPaneles() {
  pintarResumen();
  pintarAvance();
  pintarCursos();
  pintarActividad();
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
  porCalificar: { nombre: 'Por calificar', ok: (a) => !!a.entregado_en && a.calificacion_final == null },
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
  pintarCursos(); // marca el curso filtrado en el panel "Cursos"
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
  if (estado.alumnos) pintarReporte(false); // los nombres de curso repetidos llevan su número
  pintarPaneles();
}
function recibirReporte(d) {
  if (d?.error) estado.errorReporte = true;
  else Object.assign(estado, { alumnos: d.alumnos || [], errorReporte: false });
  pintarReporte();
  pintarPaneles(); // indicadores, avance y cursos salen del reporte
}
// Filtra el reporte (por estado de entrega y/o curso) y lo muestra
function filtrarReporte({ filtro, curso } = {}) {
  if (filtro) estado.filtro = filtro;
  if (curso !== undefined) estado.curso = curso;
  pintarReporte();
  irAlReporte();
}

function iniciar() {
  if (!$('estResumen')) return;
  document.addEventListener('steam:estadisticas', (e) => recibirEstadisticas(e.detail));
  document.addEventListener('steam:reporte', (e) => recibirReporte(e.detail));
  document.addEventListener('steam:filtrar-curso', (e) => filtrarReporte({ curso: { id: e.detail.id, nombre: e.detail.nombre } }));
  // Si los datos llegaron antes de que este archivo cargara
  const previo = window.steamEstadisticas || {};
  if (previo['steam:estadisticas']) recibirEstadisticas(previo['steam:estadisticas']); else pintarPaneles();
  if (previo['steam:reporte']) recibirReporte(previo['steam:reporte']); else pintarReporte();

  $('estResumen').addEventListener('click', (e) => {
    const destino = e.target.closest('.es-kpi')?.dataset.ir;
    if (destino) filtrarReporte({ filtro: destino });
  });
  $('estAvance')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filtro]');
    if (b) filtrarReporte({ filtro: b.dataset.filtro });
  });
  $('estCursos')?.addEventListener('click', (e) => {
    const b = e.target.closest('.es-curso-fila');
    if (!b) return;
    const id = Number(b.dataset.curso);
    filtrarReporte({ curso: estado.curso?.id === id ? null : { id, nombre: b.dataset.nombre } });
  });
  $('estActividad')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tipo]');
    if (b) abrirActividad(b.dataset.tipo);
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
