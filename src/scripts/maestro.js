import { Chart, registerables } from 'chart.js';
import { leerToken } from './sesion.js';
import { pintarTiempoAlumno } from './tiempo-alumno.js';
Chart.register(...registerables);

const API = '/api';
const token = localStorage.getItem('token');

if (!token) {
  window.location.href = 'index.html';
}

let me = null;
try {
  me = STEAMSeguridad.decodificarJwt(token);           // UTF-8 + base64url (Bug 18)
  if (!me) throw new Error('Token inválido');
  if (!['maestro', 'admin'].includes(me.rol_nombre)) {
    window.location.href = 'alumno.html';
  }
} catch (e) {
  window.location.href = 'index.html';
}

// Iniciales del avatar
// Bug 21: sin nombre_completo en el token el sidebar dice «Usuario», nunca «undefined».
const nombreDocente = STEAMSeguridad.nombreVisible(me?.nombre_completo);
const userInitials = STEAMSeguridad.nombreVisible(me?.nombre_completo, '') ? nombreDocente.split(/\s+/).map(n => n[0]).slice(0, 2).join('').toUpperCase() : 'M';
const sidebarAvatar = document.getElementById('sidebarAvatar');
if (sidebarAvatar) sidebarAvatar.textContent = userInitials;
const topbarAvatar = document.getElementById('topbarAvatar');
if (topbarAvatar) topbarAvatar.textContent = userInitials;

const topbarUserName = document.getElementById('topbarUserName');
if (topbarUserName) topbarUserName.textContent = STEAMSeguridad.nombreVisible(me?.nombre_completo, 'Maestro');

const sidebarUser = document.getElementById('sidebar-user');
if (sidebarUser) {
  sidebarUser.innerHTML = `<strong>${escaparHtml(nombreDocente)}</strong>${me.rol_nombre === 'admin' ? 'Administrador' : 'Docente'}`;
}

// Logout
const btnLogout = document.getElementById('btn-logout');
if (btnLogout) {
  btnLogout.addEventListener('click', async () => {
    // Bug 41: nunca se cierra la sesión de un solo clic
    const confirmado = await STEAMSeguridad.confirmar({
      titulo: '¿Cerrar sesión?',
      mensaje: 'Tendrás que iniciar sesión de nuevo para volver a entrar.',
      textoConfirmar: 'Cerrar sesión',
      peligro: true,
    });
    if (!confirmado) return;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = 'index.html';
  });
}

const hdrs = () => ({
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${token}`,
});

// Toast
function toast(msg, ok = true) {
  const t = document.getElementById('toast');
  const dot = document.getElementById('toastDot');
  const msgEl = document.getElementById('toastMsg');
  if (dot) dot.className = 'toast-dot ' + (ok ? 'green' : 'red');
  if (msgEl) msgEl.textContent = msg;
  if (t) {
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2800);
  }
}

function fmt(fecha) {
  return fecha ? new Date(fecha).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

function fmtDateTime(fecha) {
  return fecha ? new Date(fecha).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

const ETIQUETA_ESTADO = { en_progreso: 'En progreso', completado: 'Completado' };

/* ── NAVEGACIÓN ENTRE SECCIONES (TABS) ── */
window.switchTab = function (tabId) {
  document.querySelectorAll('.dash-view').forEach(view => view.classList.remove('active'));
  const target = document.getElementById(tabId);
  if (target) target.classList.add('active');

  document.querySelectorAll('.classroom-sidebar .nav-item-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  // Cerrar sidebar en móvil si está abierto
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  if (sidebar) sidebar.classList.remove('open');
  if (backdrop) backdrop.classList.remove('active');
};

document.querySelectorAll('.classroom-sidebar .nav-item-btn[data-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    window.switchTab(btn.dataset.tab);
  });
});

// Responsive Sidebar
const btnToggleMenu = document.getElementById('btnToggleMenu');
const sidebar = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebarBackdrop');

if (btnToggleMenu && sidebar) {
  btnToggleMenu.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    if (sidebarBackdrop) sidebarBackdrop.classList.toggle('active');
  });
}
if (sidebarBackdrop && sidebar) {
  sidebarBackdrop.addEventListener('click', () => {
    sidebar.classList.remove('open');
    sidebarBackdrop.classList.remove('active');
  });
}

/* ── NOTIFICACIONES POPOVER ── */
const btnNotifications = document.getElementById('btnNotifications');
const popoverNotifications = document.getElementById('popoverNotifications');
const btnCloseNotif = document.getElementById('btnCloseNotif');

if (btnNotifications && popoverNotifications) {
  btnNotifications.addEventListener('click', (e) => {
    e.stopPropagation();
    popoverNotifications.classList.toggle('visible');
  });
}
if (btnCloseNotif && popoverNotifications) {
  btnCloseNotif.addEventListener('click', () => popoverNotifications.classList.remove('visible'));
}
document.addEventListener('click', (e) => {
  if (popoverNotifications && !popoverNotifications.contains(e.target) && e.target !== btnNotifications) {
    popoverNotifications.classList.remove('visible');
  }
});

/* ── VARIABLES DE DATOS ── */
let alumnos = [];
let cursos = [];
const currentCursoId = parseInt(new URLSearchParams(location.search).get('curso'), 10);

/* ── CHARTS INSTANCES ── */
let chartAvanceInstance = null;
let chartEntregasInstance = null;

function renderTeacherCharts(lista) {
  // 1. Chart Estado de Entregas (Doughnut)
  const ctxEntregas = document.getElementById('chartDocenteEntregas')?.getContext('2d');
  if (ctxEntregas) {
    const entregados = lista.filter(a => a.entregado_en).length;
    const sinEntregar = lista.length - entregados;
    const calificados = lista.filter(a => a.calificacion_final != null).length;

    if (chartEntregasInstance) chartEntregasInstance.destroy();
    chartEntregasInstance = new Chart(ctxEntregas, {
      type: 'doughnut',
      data: {
        labels: ['Calificados', 'Por calificar', 'Sin entregar'],
        datasets: [{
          data: [calificados, entregados - calificados, sinEntregar],
          backgroundColor: ['#234e40', '#3a6fa8', '#c29540'],
          borderWidth: 2,
          borderColor: '#ffffff',
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 12 } } },
        },
        cutout: '65%',
      },
    });
  }

  // 2. Chart Calificaciones de Alumnos (Bar)
  const ctxAvance = document.getElementById('chartDocenteAvance')?.getContext('2d');
  if (ctxAvance) {
    const calificados = lista.filter(a => a.calificacion_final != null);
    const labels = calificados.length ? calificados.map(a => a.nombre_completo.split(' ')[0]) : ['Sin notas aún'];
    const scores = calificados.length ? calificados.map(a => parseFloat(a.calificacion_final)) : [0];

    if (chartAvanceInstance) chartAvanceInstance.destroy();
    chartAvanceInstance = new Chart(ctxAvance, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Calificación Final (0-100)',
          data: scores,
          backgroundColor: '#234e40',
          borderRadius: 6,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, max: 100, grid: { color: 'rgba(35, 78, 64, 0.06)' } },
          x: { grid: { display: false } },
        },
        plugins: { legend: { display: false } },
      },
    });
  }
}

/* ── ACTUALIZAR ESTADÍSTICAS DEL DOCENTE ── */
function actualizarStats(lista) {
  const statTotal = document.getElementById('statTotal');
  if (statTotal) statTotal.textContent = lista.length;

  const entregados = lista.filter(a => a.entregado_en);
  const statEntregados = document.getElementById('statEntregados');
  if (statEntregados) statEntregados.textContent = entregados.length;

  const pendientes = entregados.filter(a => a.calificacion_final == null);
  const statPendientes = document.getElementById('statPendientes');
  if (statPendientes) statPendientes.textContent = pendientes.length;

  // Promedio del grupo
  const notas = lista.filter(a => a.calificacion_final != null).map(a => parseFloat(a.calificacion_final));
  const avg = notas.length ? (notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1) : '—';
  const statPromedio = document.getElementById('statPromedio');
  if (statPromedio) statPromedio.textContent = avg !== '—' ? `${avg}/100` : '—';

  // Badges en sidebar
  const badgeAlumnos = document.getElementById('badgeTeacherAlumnos');
  if (badgeAlumnos) badgeAlumnos.textContent = lista.length;
  const badgeEntregas = document.getElementById('badgeTeacherEntregas');
  if (badgeEntregas) badgeEntregas.textContent = pendientes.length ? `${pendientes.length} pend.` : entregados.length;

  // Renderizar gráficas
  renderTeacherCharts(lista);
}

/* ── RENDERIZAR TABLA DE ALUMNOS ── */
function render(lista) {
  const tbody = document.getElementById('alumnosTableBody');
  if (!tbody) return;

  if (!lista.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Sin alumnos asignados todavía. Asigna estudiantes usando el botón "+ Asignar alumno".</td></tr>';
    return;
  }

  tbody.innerHTML = lista.map(a => {
    const progresoCalc = a.entregado_en ? 100 : (a.progreso?.buildPhase ? Math.min(Math.round((a.progreso.buildPhase / 4) * 100), 90) : (a.ultimo_guardado ? 30 : 0));
    return `
      <tr>
        <td class="cell-name">
          <div style="font-weight:600;">${escaparHtml(a.nombre_completo)}</div>
          <div style="font-size:11px;color:var(--text-light);">${escaparHtml(a.email)}</div>
        </td>
        <td><span class="curso-pill">${escaparHtml(a.curso)}</span></td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="flex:1;min-width:60px;height:6px;background:var(--surface-2);border-radius:4px;overflow:hidden;">
              <div style="width:${progresoCalc}%;height:100%;background:#234e40;border-radius:4px;"></div>
            </div>
            <span style="font-size:11px;font-weight:600;">${progresoCalc}%</span>
          </div>
        </td>
        <td>${escaparHtml(ETIQUETA_ESTADO[a.estado_general] || a.estado_general || 'En progreso')}</td>
        <td>${a.entregado_en
          ? `<span class="estado-pill estado-entregado">Entregado · ${fmt(a.entregado_en)}</span>`
          : `<span class="estado-pill estado-pendiente">Sin entregar</span>`}</td>
        <td>
          ${a.entregado_en
            ? `<input type="number" min="0" max="100" class="calif-input" id="calif-${Number(a.id)}" value="${escaparHtml(a.calificacion_final ?? '')}" placeholder="—">`
            : '<span style="font-size:12px;color:var(--text-light)">Pendiente</span>'}
        </td>
        <td style="text-align:right">
          <button type="button" class="btn-mini" data-accion="detalle-alumno" data-id="${Number(a.id)}" data-curso="${Number(a.curso_id || 0)}" title="Ver el detalle y el tiempo del alumno">${a.entregado_en ? 'Calificar' : 'Detalle'}</button>
          ${a.entregado_en ? `
            <button class="btn-mini" title="Abrir escena 3D entregada en el simulador" onclick="window.open('sandbox.html?proyecto=${Number(currentCursoId || 1)}&alumno=${Number(a.id)}', '_blank')">Simulador</button>
            <button class="btn-mini" style="margin-left:4px" onclick="guardarCalificacion(${Number(a.id)})">Guardar</button>
          ` : `
            <button class="btn-classroom-ghost" style="padding:4px 8px;font-size:11px;color:#b24b32;border-color:rgba(178,75,50,0.2);" data-nombre="${escaparHtml(a.nombre_completo)}" onclick="window.desasignarAlumno(${Number(a.curso_id || 1)}, ${Number(a.id)}, this.dataset.nombre)">Desasignar</button>
          `}
        </td>
      </tr>
    `;
  }).join('');
}

/* ── RENDERIZAR TABLA DE ENTREGAS Y REVISIÓN ── */
function renderEntregas(lista) {
  const tbody = document.getElementById('entregasTableBody');
  if (!tbody) return;

  const entregados = lista.filter(a => a.entregado_en);
  if (!entregados.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty">No hay trabajos entregados pendientes de revisión.</td></tr>';
    return;
  }

  tbody.innerHTML = entregados.map(a => `
    <tr>
      <td class="cell-name">${escaparHtml(a.nombre_completo)}</td>
      <td><span class="curso-pill">${escaparHtml(a.curso)}</span></td>
      <td>${fmtDateTime(a.entregado_en)}</td>
      <td>${a.calificacion_final != null ? `<span class="status-pill status-entregado">Calificado (${escaparHtml(a.calificacion_final)}/100)</span>` : '<span class="status-pill status-pendiente">Por revisar</span>'}</td>
      <td>
        <input type="number" min="0" max="100" class="calif-input" id="calif-entrega-${Number(a.id)}" value="${escaparHtml(a.calificacion_final ?? '')}" placeholder="0-100">
      </td>
      <td style="text-align:right">
        <button type="button" class="btn-mini" data-accion="detalle-alumno" data-id="${Number(a.id)}" data-curso="${Number(a.curso_id || 0)}" title="Ver el detalle y el tiempo del alumno">Calificar</button>
        <button class="btn-mini" style="margin-left:4px" onclick="window.open('sandbox.html?proyecto=${Number(currentCursoId || 1)}&alumno=${Number(a.id)}', '_blank')">Ver Casa 3D</button>
        <button class="btn-mini" style="margin-left:4px" onclick="guardarCalificacionEntrega(${Number(a.id)})">Guardar</button>
      </td>
    </tr>
  `).join('');
}

/* ── RENDERIZAR TARJETAS DE CURSOS (ESTILO CLASSROOM) ── */
function renderCursos(lista) {
  const cont = document.getElementById('cursosRow');
  const catalogCont = document.getElementById('cursosCardsContainer');

  const html = !lista.length
    ? '<div class="table-empty" style="grid-column: 1/-1;">Sin cursos asignados todavía.</div>'
    : lista.map((c, idx) => {
      const themes = ['theme-green', 'theme-blue', 'theme-orange', 'theme-purple'];
      const theme = themes[idx % themes.length];
      // Portada del proyecto relacionado (el servidor la busca por nombre): va de fondo del encabezado (Css/proyecto-imagen.css)
      const portada = c.proyecto_id && c.imagen_v
        ? ` con-portada" style="--portada:url('${API}/proyectos/${encodeURIComponent(c.proyecto_id)}/imagen?v=${encodeURIComponent(c.imagen_v)}')`
        : '';
      return `
        <div class="course-card-item">
          <div class="course-card-banner ${theme}${portada}">
            <div class="course-banner-top">
              <span class="course-category-tag">Curso STEAM</span>
              <span class="course-status-badge">${escaparHtml(c.total_alumnos)} alumnos</span>
            </div>
            <h3 class="course-card-title">${escaparHtml(c.titulo)}</h3>
          </div>
          <div class="course-card-body">
            <p class="course-desc">${escaparHtml(c.descripcion || 'Curso interactivo de modelado y construcción de viviendas 3D.')}</p>
            <div class="course-card-footer">
              <span class="course-meta-text">Secuencia #${escaparHtml(c.orden_secuencia || 1)}</span>
              <a href="maestro.html?curso=${encodeURIComponent(c.id)}" class="btn-card-action">Ver alumnos del curso →</a>
            </div>
          </div>
        </div>
      `;
    }).join('');

  if (cont) cont.innerHTML = html;
  if (catalogCont) catalogCont.innerHTML = html;

  const select = document.getElementById('addCurso');
  if (select) {
    const elegido = select.value;
    select.innerHTML = '<option value="">Selecciona un curso…</option>' +
      lista.map(c => `<option value="${escaparHtml(c.id)}">${escaparHtml(c.titulo)}</option>`).join('');
    if (lista.some(c => String(c.id) === elegido)) select.value = elegido;
  }
  pintarCursosAsig(lista);
}

/* ── CARGAR DATOS DE CURSOS Y ALUMNOS ── */
async function cargarCursos() {
  try {
    const res = await fetch(`${API}/maestro/cursos`, { headers: hdrs() });
    const d = await res.json();
    cursos = d.cursos || [];
    renderCursos(cursos);
  } catch (e) {
    console.error('Error cargando cursos:', e);
  }
}

async function cargarAlumnos() {
  try {
    const res = await fetch(`${API}/maestro/alumnos`, { headers: hdrs() });
    const d = await res.json();
    let todosAlumnos = d.alumnos || [];

    if (Number.isInteger(currentCursoId)) {
      const cursoInfo = cursos.find(c => c.id === currentCursoId);
      if (cursoInfo) {
        const topH1 = document.querySelector('.classroom-hero-banner .hero-banner-title');
        if (topH1) topH1.textContent = cursoInfo.titulo;
        const tablaTitulo = document.getElementById('tablaTitulo');
        if (tablaTitulo) tablaTitulo.textContent = `Alumnos en ${cursoInfo.titulo}`;
        todosAlumnos = todosAlumnos.filter(a => a.curso === cursoInfo.titulo);
      }
    }

    alumnos = todosAlumnos;
    render(alumnos);
    renderEntregas(alumnos);
    actualizarStats(alumnos);
  } catch (e) {
    console.error('Error cargando alumnos:', e);
  }
}

/* ── GUARDAR CALIFICACIÓN ── */
async function guardarCalificacion(alumnoId) {
  const input = document.getElementById(`calif-${alumnoId}`);
  const val = input.value.trim();
  if (val === '') {
    toast('Escribe una calificación', false);
    return;
  }
  const res = await fetch(`${API}/maestro/calificaciones/${alumnoId}`, {
    method: 'PUT',
    headers: hdrs(),
    body: JSON.stringify({ calificacion_final: parseFloat(val) }),
  });
  const d = await res.json();
  if (!res.ok) {
    toast(d.error || 'No se pudo guardar', false);
    return;
  }
  toast('Calificación guardada');
  cargarAlumnos();
}
window.guardarCalificacion = guardarCalificacion;

async function guardarCalificacionEntrega(alumnoId) {
  const input = document.getElementById(`calif-entrega-${alumnoId}`);
  const val = input.value.trim();
  if (val === '') {
    toast('Escribe una calificación', false);
    return;
  }
  const res = await fetch(`${API}/maestro/calificaciones/${alumnoId}`, {
    method: 'PUT',
    headers: hdrs(),
    body: JSON.stringify({ calificacion_final: parseFloat(val) }),
  });
  const d = await res.json();
  if (!res.ok) {
    toast(d.error || 'No se pudo guardar', false);
    return;
  }
  toast('Calificación registrada');
  cargarAlumnos();
}
window.guardarCalificacionEntrega = guardarCalificacionEntrega;

/* ── DESASIGNAR ALUMNO ── */
window.desasignarAlumno = async function (cursoId, alumnoId, nombre) {
  if (!confirm(`¿Estás seguro de desasignar a ${nombre} de este curso?`)) return;
  try {
    const res = await fetch(`${API}/maestro/cursos/${cursoId}/alumnos/${alumnoId}`, {
      method: 'DELETE',
      headers: hdrs(),
    });
    const d = await res.json();
    if (res.ok) {
      toast('Alumno desasignado');
      cargarAlumnos();
      cargarCursos();
    } else {
      toast(d.error || 'No se pudo desasignar', false);
    }
  } catch (e) {
    toast('Error de conexión', false);
  }
};

/* ── BÚSQUEDA Y FILTRADO ── */
function aplicarFiltrosAlumnos() {
  const q = (document.getElementById('searchInput')?.value || document.getElementById('globalSearchInput')?.value || '').toLowerCase().trim();
  const filterCurso = document.getElementById('filterStudentCourse')?.value || '';
  const filterEntrega = document.getElementById('filterStudentEntrega')?.value || '';

  const filtrados = alumnos.filter(a => {
    const matchSearch = !q || a.nombre_completo.toLowerCase().includes(q) || a.email.toLowerCase().includes(q);
    const matchCurso = !filterCurso || a.curso === filterCurso;
    const matchEntrega = !filterEntrega || (filterEntrega === 'entregado' ? Boolean(a.entregado_en) : !a.entregado_en);
    return matchSearch && matchCurso && matchEntrega;
  });

  render(filtrados);
}

document.getElementById('searchInput')?.addEventListener('input', aplicarFiltrosAlumnos);
document.getElementById('globalSearchInput')?.addEventListener('input', () => {
  const globalQ = document.getElementById('globalSearchInput').value;
  const localSearch = document.getElementById('searchInput');
  if (localSearch) localSearch.value = globalQ;
  aplicarFiltrosAlumnos();
});
document.getElementById('filterStudentCourse')?.addEventListener('change', aplicarFiltrosAlumnos);
document.getElementById('filterStudentEntrega')?.addEventListener('change', aplicarFiltrosAlumnos);

/* ── MODAL: DETALLE Y CALIFICACIÓN DEL ALUMNO ──
   Se abre con «Calificar» / «Detalle» en la fila del alumno: nombre, proyecto, avance, entrega, su TIEMPO (teoría, simulación
   y total, por separado; GET /api/tiempo/alumno/:id) y la nota (PUT /api/maestro/calificaciones/:id, igual que la tabla). */
const modalAlumno = document.getElementById('modalAlumno');
const formCalifAlumno = document.getElementById('formCalifAlumno');
let alumnoAbierto = null;
const enModal = (id) => document.getElementById(id);
const avanceEstimado = (a) => a.entregado_en ? 100 : (a.progreso?.buildPhase ? Math.min(Math.round((a.progreso.buildPhase / 4) * 100), 90) : (a.ultimo_guardado ? 30 : 0));

function abrirModalAlumno(alumnoId, cursoId) {
  const a = alumnos.find(x => Number(x.id) === alumnoId && (!cursoId || Number(x.curso_id) === cursoId))
         || alumnos.find(x => Number(x.id) === alumnoId);
  if (!a || !modalAlumno) return;
  alumnoAbierto = a;
  enModal('alNombre').textContent = a.nombre_completo || 'Alumno';
  enModal('alCorreo').textContent = a.email || '';
  enModal('alCurso').textContent = a.curso || '—';
  enModal('alAvance').textContent = `${avanceEstimado(a)}%`;
  enModal('alEntrega').textContent = a.entregado_en ? `Entregado · ${fmt(a.entregado_en)}` : 'Sin entregar';
  const nota = enModal('alNota');
  nota.value = a.calificacion_final ?? '';
  nota.disabled = !a.entregado_en;
  enModal('btnGuardarAlumno').disabled = !a.entregado_en;
  enModal('alAyuda').textContent = a.entregado_en ? '' : 'Aún no entrega la casa: podrás calificarlo cuando la entregue.';
  enModal('alError').style.display = 'none';
  modalAlumno.classList.add('visible');
  pintarTiempoAlumno(enModal('alTiempo'), a.id);
  setTimeout(() => (a.entregado_en ? nota : enModal('btnCancelarAlumno')).focus(), 50);
}

function cerrarModalAlumno() {
  modalAlumno?.classList.remove('visible');
  alumnoAbierto = null;
}

document.addEventListener('click', (e) => {
  const boton = e.target.closest('[data-accion="detalle-alumno"]');
  if (boton) abrirModalAlumno(Number(boton.dataset.id), Number(boton.dataset.curso));
});
enModal('btnCloseAlumno')?.addEventListener('click', cerrarModalAlumno);
enModal('btnCancelarAlumno')?.addEventListener('click', cerrarModalAlumno);
modalAlumno?.addEventListener('click', (e) => { if (e.target === modalAlumno) cerrarModalAlumno(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modalAlumno?.classList.contains('visible')) cerrarModalAlumno(); });

formCalifAlumno?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!alumnoAbierto?.entregado_en) return;
  const error = enModal('alError');
  const boton = enModal('btnGuardarAlumno');
  const texto = enModal('alNota').value.trim();
  const nota = Number(texto);
  if (texto === '' || !Number.isFinite(nota) || nota < 0 || nota > 100) {
    error.textContent = 'Escribe una calificación entre 0 y 100.';
    error.style.display = 'block';
    return;
  }
  error.style.display = 'none';
  boton.disabled = true;
  try {
    const res = await fetch(`${API}/maestro/calificaciones/${Number(alumnoAbierto.id)}`, {
      method: 'PUT',
      headers: hdrs(),
      body: JSON.stringify({ calificacion_final: nota }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      error.textContent = d.error || 'No se pudo guardar';
      error.style.display = 'block';
      return;
    }
    toast('Calificación guardada');
    cerrarModalAlumno();
    cargarAlumnos();
  } catch (err) {
    error.textContent = 'Error de conexión. Inténtalo de nuevo.';
    error.style.display = 'block';
  } finally {
    boton.disabled = false;
  }
});

/* ── MODAL: ASIGNAR ALUMNO EXISTENTE ── */
const modalAdd = document.getElementById('modalAddUser');
const formAdd = document.getElementById('formAddUser');
const addError = document.getElementById('addError');
let alumnosDisponibles = [];

async function cargarAlumnosDisponibles() {
  try {
    const res = await fetch(`${API}/maestro/alumnos-disponibles`, { headers: hdrs() });
    const d = await res.json();
    alumnosDisponibles = d.alumnos || [];
  } catch (err) {
    alumnosDisponibles = [];
  }
  if (document.activeElement === comboInput) pintarComboAlumnos();
}

/* Combo de alumnos: un solo campo que busca (nombre o correo, sin importar acentos) y despliega la lista.
   Teclado: ↓/↑ recorren, Enter elige, Esc cierra. El id elegido queda en #addAlumnoSelect (oculto).
   Antes: buscador + <select> por separado (versión anterior en el historial de git). */
const comboInput = document.getElementById('addSearch');
const comboLista = document.getElementById('addAlumnoLista');
const comboOculto = document.getElementById('addAlumnoSelect');
const comboLimpiar = document.getElementById('addAlumnoLimpiar');
const escCombo = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinAcentos = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let comboFiltrados = [];
let comboActivo = -1;

function iniciales(nombre) {
  return String(nombre || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
}

function pintarComboAlumnos() {
  if (!comboInput || !comboLista) return;
  const q = sinAcentos(comboInput.value.trim());
  comboFiltrados = q
    ? alumnosDisponibles.filter(a => sinAcentos(a.nombre_completo).includes(q) || sinAcentos(a.email).includes(q))
    : alumnosDisponibles.slice();
  comboActivo = comboFiltrados.length ? 0 : -1;
  if (!comboFiltrados.length) {
    comboLista.innerHTML = `<li class="combo-vacio">${alumnosDisponibles.length ? 'Ningún alumno coincide con tu búsqueda' : 'No hay alumnos disponibles'}</li>`;
  } else {
    comboLista.innerHTML = comboFiltrados.slice(0, 50).map((a, i) => `
      <li class="combo-opcion${i === comboActivo ? ' activa' : ''}" role="option" id="combo-op-${i}" data-i="${i}" aria-selected="${i === comboActivo}">
        <span class="combo-avatar" aria-hidden="true">${escCombo(iniciales(a.nombre_completo))}</span>
        <span class="combo-textos"><b>${escCombo(a.nombre_completo)}</b><small>${escCombo(a.email)}</small></span>
      </li>`).join('');
  }
  abrirCombo(true);
}

function abrirCombo(abrir) {
  if (!comboLista || !comboInput) return;
  comboLista.hidden = !abrir;
  comboInput.setAttribute('aria-expanded', String(abrir));
  if (abrir && comboActivo >= 0) comboInput.setAttribute('aria-activedescendant', `combo-op-${comboActivo}`);
  else comboInput.removeAttribute('aria-activedescendant');
}

function marcarActivo(n) {
  const ops = comboLista.querySelectorAll('.combo-opcion');
  if (!ops.length) return;
  comboActivo = (n + ops.length) % ops.length;
  ops.forEach((li, i) => { li.classList.toggle('activa', i === comboActivo); li.setAttribute('aria-selected', String(i === comboActivo)); });
  ops[comboActivo].scrollIntoView({ block: 'nearest' });
  comboInput.setAttribute('aria-activedescendant', `combo-op-${comboActivo}`);
}

function elegirAlumno(a) {
  comboOculto.value = a ? String(a.id) : '';
  comboInput.value = a ? a.nombre_completo : '';
  comboInput.title = a ? a.email : '';
  document.getElementById('comboAlumno')?.classList.toggle('elegido', !!a);
  if (comboLimpiar) comboLimpiar.hidden = !a;
  abrirCombo(false);
  if (a && addError) addError.style.display = 'none';
  actualizarAsignacion();
}

/* Cursos del modal como tarjetas elegibles (radio). El valor se copia al <select id="addCurso"> oculto,
   que es lo que lee el envío. Icono según el nombre del curso; si el proyecto tiene portada, se usa de miniatura. */
const ICONOS_CURSO = {
  casa: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  carro: '<path d="M5 16H3v-4l2-1 2.5-4h8l3 4 2.5 1v4h-2"/><path d="M9 16h6"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/>',
  libro: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
};
const SVG_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const cursosAsig = document.getElementById('addCursoOpciones');
const selectCurso = document.getElementById('addCurso');

function iconoCurso(titulo) {
  const t = sinAcentos(titulo);
  if (/carro|auto|coche|camaro/.test(t)) return 'carro';
  if (/casa|vivienda|constru/.test(t)) return 'casa';
  return 'libro';
}

function pintarCursosAsig(lista) {
  if (!cursosAsig) return;
  if (!lista.length) {
    cursosAsig.innerHTML = '<div class="asig-cursos-vacio">Todavía no tienes cursos.</div>';
    return;
  }
  const actual = selectCurso?.value || '';
  cursosAsig.innerHTML = lista.map(c => {
    const portada = c.proyecto_id && c.imagen_v
      ? ` con-portada" style="--portada:url('${API}/proyectos/${encodeURIComponent(c.proyecto_id)}/imagen?v=${encodeURIComponent(c.imagen_v)}')`
      : '';
    const n = Number(c.total_alumnos) || 0;
    return `
      <label class="asig-curso">
        <input type="radio" name="asigCurso" value="${escCombo(c.id)}"${String(c.id) === actual ? ' checked' : ''}>
        <span class="asig-curso-ico${portada}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS_CURSO[iconoCurso(c.titulo)]}</svg></span>
        <span class="asig-curso-txt"><b>${escCombo(c.titulo)}</b><small>${n} ${n === 1 ? 'alumno inscrito' : 'alumnos inscritos'}</small></span>
        <span class="asig-curso-check" aria-hidden="true">${SVG_CHECK}</span>
      </label>`;
  }).join('');
  actualizarAsignacion();
}

cursosAsig?.addEventListener('change', e => {
  if (e.target.name !== 'asigCurso' || !selectCurso) return;
  selectCurso.value = e.target.value;
  if (addError) addError.style.display = 'none';
  actualizarAsignacion();
});

// Marca cada paso como hecho, muestra el resumen «X se unirá a Y» y avisa al botón cuando todo está listo
function actualizarAsignacion() {
  const tieneA = !!comboOculto?.value, tieneC = !!selectCurso?.value;
  const pasoA = document.getElementById('asigPasoAlumno'), pasoC = document.getElementById('asigPasoCurso');
  pasoA?.classList.toggle('hecho', tieneA);
  pasoC?.classList.toggle('hecho', tieneC);
  if (tieneA) pasoA?.classList.remove('falta');
  if (tieneC) pasoC?.classList.remove('falta');
  document.getElementById('btnSubmitAdd')?.classList.toggle('listo', tieneA && tieneC);
  const res = document.getElementById('asigResumen');
  if (!res) return;
  const curso = (typeof cursos !== 'undefined' ? cursos : []).find(c => String(c.id) === selectCurso?.value);
  res.hidden = !(tieneA && tieneC);
  if (tieneA && tieneC) {
    res.innerHTML = `
      <span class="asig-res-av" aria-hidden="true">${escCombo(iniciales(comboInput.value))}</span>
      <svg class="asig-res-flecha" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
      <span class="asig-res-txt"><b>${escCombo(comboInput.value)}</b> se unirá a <b>${escCombo(curso?.titulo ?? '')}</b></span>`;
  }
}

function estadoEnviar(estado) {
  const btn = document.getElementById('btnSubmitAdd');
  if (!btn) return;
  btn.classList.toggle('cargando', estado === 'cargando');
  btn.classList.toggle('hecho', estado === 'hecho');
  btn.disabled = estado !== 'normal';
  const txt = btn.querySelector('.asig-enviar-txt');
  if (txt) txt.textContent = estado === 'cargando' ? 'Asignando…' : estado === 'hecho' ? '¡Alumno asignado!' : 'Asignar alumno';
}

function errorAsig(msg, paso) {
  if (addError) {
    addError.textContent = msg;
    addError.style.display = 'block';
    addError.classList.remove('sacude'); void addError.offsetWidth; addError.classList.add('sacude');
  }
  if (paso) { paso.classList.remove('falta'); void paso.offsetWidth; paso.classList.add('falta'); }
}

comboInput?.addEventListener('focus', () => { if (!comboOculto.value) pintarComboAlumnos(); });
comboInput?.addEventListener('click', () => { if (comboLista.hidden && !comboOculto.value) pintarComboAlumnos(); });
comboInput?.addEventListener('input', () => {
  // Al escribir de nuevo se suelta el alumno elegido y se vuelve a buscar
  if (comboOculto.value) {
    comboOculto.value = '';
    document.getElementById('comboAlumno')?.classList.remove('elegido');
    if (comboLimpiar) comboLimpiar.hidden = true;
    actualizarAsignacion();
  }
  pintarComboAlumnos();
});
comboInput?.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (comboLista.hidden) { pintarComboAlumnos(); return; }
    marcarActivo(comboActivo + (e.key === 'ArrowDown' ? 1 : -1));
  } else if (e.key === 'Enter' && !comboLista.hidden) {
    e.preventDefault();               // no envía el formulario: elige el alumno resaltado
    if (comboActivo >= 0 && comboFiltrados[comboActivo]) elegirAlumno(comboFiltrados[comboActivo]);
  } else if (e.key === 'Escape' && !comboLista.hidden) {
    e.preventDefault();
    e.stopPropagation();              // cierra solo la lista, no el modal
    abrirCombo(false);
  }
});
// mousedown (no click) para elegir antes de que el campo pierda el foco
comboLista?.addEventListener('mousedown', e => {
  const li = e.target.closest('.combo-opcion');
  if (!li) return;
  e.preventDefault();
  elegirAlumno(comboFiltrados[Number(li.dataset.i)]);
});
comboInput?.addEventListener('blur', () => setTimeout(() => abrirCombo(false), 120));
comboLimpiar?.addEventListener('click', () => { elegirAlumno(null); comboInput.focus(); });

document.getElementById('btnAddUser')?.addEventListener('click', () => {
  formAdd?.reset();
  // Curso: ninguno elegido, salvo que solo haya uno (se elige solo)
  cursosAsig?.querySelectorAll('input[name="asigCurso"]').forEach(r => { r.checked = false; });
  if (selectCurso) selectCurso.value = cursos.length === 1 ? String(cursos[0].id) : '';
  const unico = cursosAsig?.querySelector('input[name="asigCurso"]');
  if (cursos.length === 1 && unico) unico.checked = true;
  document.querySelectorAll('#modalAddUser .asig-paso').forEach(p => p.classList.remove('falta'));
  estadoEnviar('normal');
  elegirAlumno(null);                 // el campo oculto no se limpia con reset(); también refresca pasos y resumen
  if (addError) addError.style.display = 'none';
  cargarAlumnosDisponibles();
  modalAdd?.classList.add('visible');
});

document.getElementById('btnCloseAdd')?.addEventListener('click', () => modalAdd?.classList.remove('visible'));
modalAdd?.addEventListener('click', (e) => {
  if (e.target === modalAdd) modalAdd?.classList.remove('visible');
});

formAdd?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (addError) addError.style.display = 'none';

  const alumnoId = document.getElementById('addAlumnoSelect')?.value;
  const rutaId = document.getElementById('addCurso')?.value;

  if (!alumnoId) {
    errorAsig('Selecciona un alumno', document.getElementById('asigPasoAlumno'));
    comboInput?.focus();
    return;
  }
  if (!rutaId) {
    errorAsig('Selecciona un curso', document.getElementById('asigPasoCurso'));
    cursosAsig?.querySelector('input[name="asigCurso"]')?.focus();
    return;
  }

  estadoEnviar('cargando');
  try {
    const res = await fetch(`${API}/maestro/alumnos`, {
      method: 'POST',
      headers: hdrs(),
      body: JSON.stringify({
        alumno_id: parseInt(alumnoId),
        ruta_id: parseInt(rutaId),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      errorAsig(d.error || 'No se pudo asignar el alumno');
      estadoEnviar('normal');
      return;
    }
    // Confirmación breve en el botón y luego se cierra
    estadoEnviar('hecho');
    cargarAlumnos();
    cargarCursos();
    setTimeout(() => {
      modalAdd?.classList.remove('visible');
      toast('Alumno asignado correctamente');
      estadoEnviar('normal');
    }, 750);
  } catch {
    errorAsig('No se pudo conectar con el servidor. Intenta de nuevo.');
    estadoEnviar('normal');
  }
});

/* ── CARGAR ACTIVIDAD DEL DOCENTE (POPOVER) ── */
// Fix B: usa el endpoint del maestro (maestro o admin). /admin/actividad es solo para admin y a un maestro le daba 403.
async function cargarActividadDocente() {
  const notifList = document.getElementById('notifList');
  if (!notifList) return;
  try {
    const res = await fetch(`${API}/maestro/actividad?limit=8`, { headers: hdrs() }).catch(() => null);
    if (!res || !res.ok) {
      notifList.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">Sin actividad registrada.</div>';
      return;
    }
    const d = await res.json();
    const items = d.actividad || [];
    if (!items.length) {
      notifList.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">Sin actividad registrada.</div>';
      return;
    }
    notifList.innerHTML = items.map(act => `
      <div class="notification-item">
        <span class="notification-dot"></span>
        <div class="notification-text">
          <strong>${escaparHtml(act.usuario || 'Estudiante')}:</strong> ${escaparHtml((act.tipo_accion || '').replace(/_/g, ' '))}
          <div class="notification-time">${fmtDateTime(act.creado_en)}</div>
        </div>
      </div>
    `).join('');
  } catch (e) {
    notifList.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">Sin notificaciones.</div>';
  }
}

/* ── INICIALIZACIÓN ── */
if (Number.isInteger(currentCursoId)) {
  const genSec = document.getElementById('general-section');
  if (genSec) genSec.style.display = 'none';
  const subLink = document.querySelector('.hero-banner-subtitle');
  if (subLink) subLink.innerHTML = '<a href="maestro.html" style="color:#ffffff;text-decoration:underline;">← Volver al Panel General del Maestro</a>';
}

cargarCursos();
cargarAlumnos();
cargarActividadDocente();
