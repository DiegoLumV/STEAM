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
  if (me.rol_nombre !== 'admin') {
    window.location.href = 'proyectos.html';
  }
} catch (e) {
  window.location.href = 'index.html';
}

// Iniciales del usuario
// Bug 21: sin nombre_completo en el token el sidebar dice «Usuario», nunca «undefined».
const nombreAdmin = STEAMSeguridad.nombreVisible(me?.nombre_completo);
const userInitials = STEAMSeguridad.nombreVisible(me?.nombre_completo, '') ? nombreAdmin.split(/\s+/).map(n => n[0]).slice(0, 2).join('').toUpperCase() : 'A';
const sidebarAvatar = document.getElementById('sidebarAvatar');
if (sidebarAvatar) sidebarAvatar.textContent = userInitials;
const topbarAvatar = document.getElementById('topbarAvatar');
if (topbarAvatar) topbarAvatar.textContent = userInitials;

const topbarUserName = document.getElementById('topbarUserName');
if (topbarUserName) topbarUserName.textContent = STEAMSeguridad.nombreVisible(me?.nombre_completo, 'Administrador');

const sidebarUser = document.getElementById('sidebar-user');
if (sidebarUser) {
  sidebarUser.innerHTML = `<strong>${escaparHtml(nombreAdmin)}</strong>Administrador`;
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
  'Authorization': `Bearer ${token}`,
  'Content-Type': 'application/json',
});

// Toast
let toastTimer;
function showToast(msg, type = 'green') {
  clearTimeout(toastTimer);
  const dot = document.getElementById('toastDot');
  const msgEl = document.getElementById('toastMsg');
  const t = document.getElementById('toast');
  if (dot) dot.className = `toast-dot ${type}`;
  if (msgEl) msgEl.textContent = msg;
  if (t) {
    t.classList.add('show');
    toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
  }
}

function rolBadge(rol) {
  const map = { admin: 'badge-admin', alumno: 'badge-alumno', maestro: 'badge-maestro' };
  return `<span class="badge-rol ${map[rol] || 'badge-alumno'}"><span class="badge-punto" aria-hidden="true"></span>${escaparHtml(rol)}</span>`;
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
}

/* ── NAVEGACIÓN ENTRE SECCIONES (TABS) ── */
window.switchTab = function (tabId) {
  document.querySelectorAll('.dash-view').forEach(view => view.classList.remove('active'));
  const target = document.getElementById(tabId);
  if (target) target.classList.add('active');

  document.querySelectorAll('.classroom-sidebar .nav-item-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  // La dirección recuerda la pestaña (al recargar se vuelve a la misma); no aplica dentro de un proyecto
  if (target && !new URLSearchParams(location.search).has('proyecto') && location.hash !== `#${tabId}`) {
    history.replaceState(history.state, '', `#${tabId}`);
  }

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

// Mobile menu toggle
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

/* ── CHARTS INSTANCES ── */
let chartRolesInstance = null;
let chartActividadInstance = null;
let chartTiposInstance = null;
let chartProyectosInstance = null;

function renderCharts(statsData, cursosData) {
  // 1. Chart Roles (Doughnut)
  const ctxRoles = document.getElementById('chartRoles')?.getContext('2d');
  if (ctxRoles) {
    if (chartRolesInstance) chartRolesInstance.destroy();
    chartRolesInstance = new Chart(ctxRoles, {
      type: 'doughnut',
      data: {
        labels: ['Alumnos', 'Docentes', 'Administradores'],
        datasets: [{
          data: [
            statsData.total_alumnos || 0,
            statsData.total_maestros || 0,
            statsData.total_admins || 0,
          ],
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

  // 2. Chart Actividad en el tiempo (Line)
  const ctxAct = document.getElementById('chartActividad')?.getContext('2d');
  if (ctxAct) {
    const actData = statsData.actividad_reciente || [];
    const labels = actData.map(d => new Date(d.dia).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }));
    const values = actData.map(d => parseInt(d.total, 10));

    if (chartActividadInstance) chartActividadInstance.destroy();
    chartActividadInstance = new Chart(ctxAct, {
      type: 'line',
      data: {
        labels: labels.length ? labels : ['Sin datos'],
        datasets: [{
          label: 'Eventos diarios',
          data: values.length ? values : [0],
          borderColor: '#234e40',
          backgroundColor: 'rgba(35, 78, 64, 0.08)',
          tension: 0.35,
          fill: true,
          pointBackgroundColor: '#234e40',
          pointRadius: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, grid: { color: 'rgba(35, 78, 64, 0.06)' }, ticks: { precision: 0 } },
          x: { grid: { display: false } },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  // 3. Chart Tipos de actividad (barras horizontales): nombre legible y color por acción, el número al final
  //    de cada barra y clic para abrir "Actividad y Logs" filtrado por ese tipo (scripts/panel-actividad.js).
  const ctxTipos = document.getElementById('chartTiposActividad')?.getContext('2d');
  if (ctxTipos) {
    const tipos = (statsData.actividad_por_tipo || []).slice().sort((a, b) => b.cantidad - a.cantidad);
    const labels = tipos.map(t => TIPO_ACTIVIDAD[t.tipo_accion]?.nombre || t.tipo_accion.replace(/_/g, ' '));
    const counts = tipos.map(t => parseInt(t.cantidad, 10));
    const colores = tipos.map(t => TIPO_ACTIVIDAD[t.tipo_accion]?.color || '#6f8379');
    const total = counts.reduce((s, n) => s + n, 0);

    if (chartTiposInstance) chartTiposInstance.destroy();
    chartTiposInstance = new Chart(ctxTipos, {
      type: 'bar',
      data: {
        labels: labels.length ? labels : ['Sin registros'],
        datasets: [{
          label: 'Eventos',
          data: counts.length ? counts : [0],
          backgroundColor: colores.length ? colores.map(c => `${c}cc`) : ['#6f8379'],
          hoverBackgroundColor: colores.length ? colores : ['#6f8379'],
          borderRadius: 8,
          maxBarThickness: 34,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        layout: { padding: { right: 34 } },
        scales: {
          x: { beginAtZero: true, grid: { color: 'rgba(35, 78, 64, 0.06)' }, ticks: { precision: 0 } },
          y: { grid: { display: false } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (c) => ` ${c.raw} ${c.raw === 1 ? 'evento' : 'eventos'} · ${total ? Math.round((c.raw / total) * 100) : 0}% del total`,
              footer: () => (tipos.length ? 'Clic para verlos en Actividad y Logs' : ''),
            },
          },
        },
        onClick: (_e, elementos) => {
          const tipo = tipos[elementos[0]?.index]?.tipo_accion;
          if (tipo) abrirActividadDeTipo(tipo);
        },
      },
      plugins: [VALORES_EN_BARRAS],
    });
  }

  // 4. Chart Inscripciones por curso (barras horizontales). Cada docente tiene su propio curso y varios se
  //    llaman igual ("Constructor de Casa"), así que los repetidos llevan su número. Clic = filtrar el reporte.
  const ctxProy = document.getElementById('chartProyectosInscritos')?.getContext('2d');
  if (ctxProy) {
    const cursos = cursosData || [];
    const repetidos = cursos.reduce((m, c) => m.set(c.titulo, (m.get(c.titulo) || 0) + 1), new Map());
    const nombres = cursos.map(c => (repetidos.get(c.titulo) > 1 ? `${c.titulo} · curso #${c.id}` : c.titulo));
    // En la gráfica el número va en una segunda línea para que el nombre no se corte
    const labels = cursos.map(c => (repetidos.get(c.titulo) > 1 ? [c.titulo, `curso #${c.id}`] : c.titulo));
    const counts = cursos.map(c => parseInt(c.total_alumnos, 10));
    const paleta = ['#234e40', '#3a6fa8', '#c29540', '#7a5a96', '#b24b32'];

    if (chartProyectosInstance) chartProyectosInstance.destroy();
    chartProyectosInstance = new Chart(ctxProy, {
      type: 'bar',
      data: {
        labels: labels.length ? labels : ['Sin cursos'],
        datasets: [{
          label: 'Alumnos inscritos',
          data: counts.length ? counts : [0],
          backgroundColor: labels.map((_, i) => `${paleta[i % paleta.length]}cc`),
          hoverBackgroundColor: labels.map((_, i) => paleta[i % paleta.length]),
          borderRadius: 8,
          maxBarThickness: 34,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        layout: { padding: { right: 34 } },
        scales: {
          x: { beginAtZero: true, grid: { color: 'rgba(35, 78, 64, 0.06)' }, ticks: { precision: 0 } },
          y: { grid: { display: false } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (c) => ` ${c.raw} ${c.raw === 1 ? 'alumno inscrito' : 'alumnos inscritos'}`,
              footer: () => (cursos.length ? 'Clic para filtrar el reporte' : ''),
            },
          },
        },
        onClick: (_e, elementos) => {
          const curso = cursos[elementos[0]?.index];
          if (!curso) return;
          // scripts/panel-estadisticas.js filtra el reporte por este curso
          document.dispatchEvent(new CustomEvent('steam:filtrar-curso', { detail: { id: curso.id, nombre: nombres[elementos[0].index] } }));
        },
      },
      plugins: [VALORES_EN_BARRAS],
    });
  }
}

// Nombre legible y color de cada tipo de actividad (gráfica de Estadísticas)
const TIPO_ACTIVIDAD = {
  login: { nombre: 'Inicios de sesión', color: '#2f8f5b' },
  login_google: { nombre: 'Inicios con Google', color: '#3a6fa8' },
  registro_google: { nombre: 'Registros con Google', color: '#7a5a96' },
  entrega_casa: { nombre: 'Entregas de casa', color: '#c29540' },
  reinicio_casa: { nombre: 'Reinicios de casa', color: '#b24b32' },
  pregunta_creada: { nombre: 'Preguntas del foro', color: '#3a6fa8' },
  calificacion_asignada: { nombre: 'Calificaciones asignadas', color: '#c29540' },
  alumno_asignado_por_maestro: { nombre: 'Alumnos asignados', color: '#2f8f5b' },
  alumno_desasignado_por_maestro: { nombre: 'Alumnos quitados', color: '#b24b32' },
};

// Escribe el número al final de cada barra horizontal
const VALORES_EN_BARRAS = {
  id: 'valoresEnBarras',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    ctx.save();
    ctx.font = "600 12px 'Inter', system-ui, sans-serif";
    ctx.fillStyle = document.documentElement.dataset.tema === 'oscuro' ? '#e7efea' : '#203e35'; // legible en los dos temas
    ctx.textBaseline = 'middle';
    meta.data.forEach((barra, i) => {
      const valor = chart.data.datasets[0].data[i];
      if (valor) ctx.fillText(String(valor), barra.x + 8, barra.y);
    });
    ctx.restore();
  },
};

// Abre "Actividad y Logs" ya filtrado por un tipo de acción
function abrirActividadDeTipo(tipo) {
  const filtro = document.getElementById('acTipo');
  if (filtro && [...filtro.options].some(o => o.value === tipo)) {
    filtro.value = tipo;
    filtro.dispatchEvent(new Event('change'));
  }
  window.switchTab('tab-actividad');
}

// Avisa a scripts/panel-estadisticas.js que llegaron datos. También los deja en window.steamEstadisticas
// por si ese archivo termina de cargar después de que llegó la respuesta.
function avisarEstadisticas(evento, detalle) {
  window.steamEstadisticas = { ...(window.steamEstadisticas || {}), [evento]: detalle };
  document.dispatchEvent(new CustomEvent(evento, { detail: detalle }));
}

/* ── CARGA DE ESTADÍSTICAS ── */
async function loadStats() {
  try {
    const [d, cursosRes] = await Promise.all([
      fetch(`${API}/admin/stats`, { headers: hdrs() }).then(r => r.json()),
      fetch(`${API}/maestro/cursos`, { headers: hdrs() }).then(r => r.json()).catch(() => ({ cursos: [] })),
    ]);

    // IDs tradicionales
    const statTotal = document.getElementById('stat-total');
    if (statTotal) statTotal.textContent = d.total_usuarios ?? '—';
    const statAlumnos = document.getElementById('stat-alumnos');
    if (statAlumnos) statAlumnos.textContent = d.total_alumnos ?? '—';
    const statRutas = document.getElementById('stat-rutas');
    if (statRutas) statRutas.textContent = d.total_rutas ?? '—';
    const statAvg = document.getElementById('stat-avg');
    if (statAvg) statAvg.textContent = d.promedio_general ? `${d.promedio_general}/100` : '—';

    // IDs nuevos
    const statMaestros = document.getElementById('stat-maestros');
    if (statMaestros) statMaestros.textContent = d.total_maestros ?? '0';

    const badgeTotalUsers = document.getElementById('badgeTotalUsers');
    if (badgeTotalUsers) badgeTotalUsers.textContent = d.total_usuarios ?? '—';

    // Renderizar gráficas con datos reales
    renderCharts(d, cursosRes.cursos || []);
    // El resumen de la pestaña Estadísticas lo pinta scripts/panel-estadisticas.js
    avisarEstadisticas('steam:estadisticas', { stats: d, cursos: cursosRes.cursos || [] });
  } catch (e) {
    console.error('Error cargando stats:', e);
    avisarEstadisticas('steam:estadisticas', { error: true });
  }
}

/* ── GESTIÓN DE USUARIOS & PAGINACIÓN ── */
let allUsers = [];
let usersCurrentPage = 1;
const USERS_PER_PAGE = 8;

// ── Utilidades del directorio (estilos: Css/usuarios-directorio.css) ──
// Escapa texto antes de meterlo en innerHTML: un nombre como <img onerror=…> ya no se ejecuta
const escHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Minúsculas y sin acentos, carácter por carácter (mismo largo: sirve para resaltar la coincidencia)
const plano = (s) => String(s ?? '').split('').map(c => c.normalize('NFD')[0].toLowerCase()).join('');
function resaltar(texto, q) {
  const t = String(texto ?? '');
  if (!q) return escHTML(t);
  const base = plano(t);
  let html = '', i = 0, k;
  while ((k = base.indexOf(q, i)) !== -1) {
    html += escHTML(t.slice(i, k)) + `<mark>${escHTML(t.slice(k, k + q.length))}</mark>`;
    i = k + q.length;
  }
  return html + escHTML(t.slice(i));
}
const iniciales = (nombre) => String(nombre || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
const COLORES_AVATAR = ['#2e915f', '#3a70db', '#d45945', '#814eb8', '#c29540', '#1f7a8c', '#b5487a', '#5c7a2e'];
const colorAvatar = (s) => COLORES_AVATAR[[...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORES_AVATAR.length];
const ROL_UI = {
  alumno: { nombre: 'Alumno', ayuda: 'Construye casas en el simulador, toma lecciones y entrega proyectos.' },
  maestro: { nombre: 'Maestro', ayuda: 'Revisa entregas, califica y sigue el avance de sus alumnos.' },
  admin: { nombre: 'Administrador', ayuda: 'Acceso total: gestiona usuarios, roles, proyectos y estadísticas.' },
};
function fechaRelativa(iso) {
  const t = new Date(iso).getTime();
  if (!iso || Number.isNaN(t)) return '';
  const dias = Math.floor((Date.now() - t) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 30) return `hace ${dias} días`;
  const meses = Math.floor(dias / 30.4);
  if (meses < 12) return meses === 1 ? 'hace 1 mes' : `hace ${meses} meses`;
  const anios = Math.floor(meses / 12);
  return anios === 1 ? 'hace 1 año' : `hace ${anios} años`;
}
const esNuevo = (iso) => { const t = new Date(iso).getTime(); return !Number.isNaN(t) && Date.now() - t < 7 * 86400000; };

// Orden de la tabla (clic en los encabezados)
let ordenUsuarios = { campo: 'fecha', dir: 'desc' };
const ORDEN_ROL = { admin: 0, maestro: 1, alumno: 2 };
function compararUsuarios(a, b) {
  const { campo, dir } = ordenUsuarios;
  let r;
  if (campo === 'fecha') r = (new Date(a.creado_en).getTime() || 0) - (new Date(b.creado_en).getTime() || 0);
  else if (campo === 'rol') r = (ORDEN_ROL[a.rol] ?? 9) - (ORDEN_ROL[b.rol] ?? 9);
  else r = plano(campo === 'email' ? a.email : a.nombre_completo).localeCompare(plano(campo === 'email' ? b.email : b.nombre_completo), 'es');
  if (r === 0) r = plano(a.nombre_completo).localeCompare(plano(b.nombre_completo), 'es');
  return dir === 'asc' ? r : -r;
}

const qUsuarios = () => plano((document.getElementById('searchInput')?.value || document.getElementById('globalSearchInput')?.value || '').trim()).slice(0, 80);

function filaEsqueleto() {
  return Array.from({ length: 5 }, () => `<tr class="ud-esqueleto" aria-hidden="true">
    <td><div class="ud-persona"><span class="ud-avatar"></span><span class="ud-barra" style="width:60%"></span></div></td>
    <td><span class="ud-barra" style="width:75%"></span></td><td><span class="ud-barra" style="width:70px"></span></td>
    <td><span class="ud-barra" style="width:90px"></span></td><td><span class="ud-barra" style="width:140px;margin-left:auto"></span></td></tr>`).join('');
}

async function loadUsers() {
  const tbody = document.getElementById('usersTableBody');
  if (tbody) tbody.innerHTML = filaEsqueleto();
  renderSummaryUsers('cargando');

  try {
    const r = await fetch(`${API}/admin/users`, { headers: hdrs() });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    // Validación: solo registros con id, nombre y correo
    allUsers = (Array.isArray(d.users) ? d.users : []).filter(u => u && u.id != null && typeof u.email === 'string');

    pintarConteoEnLinea();
    renderUsersTable();
    renderSummaryUsers();
  } catch (e) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="5"><div class="ud-vacio ud-error">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/></svg>
      <strong>No se pudieron cargar los usuarios</strong><span>Revisa tu conexión o que el servidor esté encendido.</span>
      <button type="button" class="btn-page" data-accion="reintentar-usuarios">Reintentar</button></div></td></tr>`;
    const info = document.getElementById('userPaginationInfo');
    if (info) info.textContent = 'Sin datos';
    renderSummaryUsers('error');
  }
}

/* ── En línea ahora (tiempo real). Servidor: server/routes/presencia.js; cada página avisa con scripts/presencia.js ──
   Se pregunta cada 5 s mientras el panel está a la vista. Las filas se actualizan en su lugar (sin volver a pintar la
   tabla), así no se pierde el foco ni el hover. Estilos: Css/usuarios-directorio.css, sección "En línea". */
let enLinea = new Set();
const ETIQUETA_EN_LINEA = '<span class="ud-etiqueta ud-etiqueta-linea">En línea</span>';

function pintarConteoEnLinea() {
  const topbarSub = document.getElementById('topbar-sub');
  if (!topbarSub || !allUsers.length) return;
  const n = allUsers.filter(u => enLinea.has(Number(u.id))).length;
  topbarSub.textContent = `${allUsers.length} usuarios registrados en la plataforma · ${n} en línea ahora`;
}

function marcarFilaEnLinea(fila, on) {
  fila.querySelector('.ud-avatar')?.classList.toggle('en-linea', on);
  const nombre = fila.querySelector('.ud-nombre');
  const etiqueta = nombre?.querySelector('.ud-etiqueta-linea');
  if (on && nombre && !etiqueta) nombre.querySelector('.cell-name')?.insertAdjacentHTML('afterend', ETIQUETA_EN_LINEA);
  if (!on) etiqueta?.remove();
}

async function cargarPresencia() {
  if (document.hidden) return;
  try {
    const r = await fetch(`${API}/presencia/admin`, { headers: hdrs() });
    if (!r.ok) return;
    const d = await r.json();
    enLinea = new Set((Array.isArray(d.en_linea) ? d.en_linea : []).map(Number));
  } catch { return; } // sin conexión: se queda lo último y se reintenta en 5 s
  const idDeCorreo = new Map(allUsers.map(u => [u.email, Number(u.id)]));
  document.querySelectorAll('#usersTableBody .ud-fila[data-id]').forEach(f => marcarFilaEnLinea(f, enLinea.has(Number(f.dataset.id))));
  document.querySelectorAll('#usersSummaryTableBody .ur-fila[data-email]').forEach(f => marcarFilaEnLinea(f, enLinea.has(idDeCorreo.get(f.dataset.email))));
  pintarConteoEnLinea();
}
setInterval(cargarPresencia, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) cargarPresencia(); });
cargarPresencia();

function getFilteredUsers() {
  const q = qUsuarios();
  const roleFilter = document.getElementById('filterUserRole')?.value || '';

  return allUsers.filter(u => {
    const matchesSearch = !q || plano(u.nombre_completo).includes(q) || plano(u.email).includes(q);
    const matchesRole = !roleFilter || u.rol === roleFilter;
    return matchesSearch && matchesRole;
  }).sort(compararUsuarios);
}

// Chips de rol: cuentas, el activo y el select oculto sincronizados
function pintarChipsRol() {
  const actual = document.getElementById('filterUserRole')?.value || '';
  document.querySelectorAll('#userRoleChips .ud-chip').forEach(chip => {
    const activo = chip.dataset.rol === actual;
    chip.classList.toggle('activo', activo);
    chip.setAttribute('aria-checked', String(activo));
    chip.tabIndex = activo ? 0 : -1;
  });
  document.querySelectorAll('#userRoleChips [data-cuenta]').forEach(b => {
    const rol = b.dataset.cuenta;
    b.textContent = rol ? allUsers.filter(u => u.rol === rol).length : allUsers.length;
  });
  const q = document.getElementById('searchInput')?.value || '';
  const limpiar = document.getElementById('btnClearUserSearch');
  if (limpiar) limpiar.hidden = !q;
  document.querySelectorAll('.ud-tabla thead th[data-orden]').forEach(th => {
    const activo = th.dataset.orden === ordenUsuarios.campo;
    th.classList.toggle('ordenado', activo);
    th.dataset.dir = activo ? ordenUsuarios.dir : '';
    th.setAttribute('aria-sort', activo ? (ordenUsuarios.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  });
}

function filaUsuario(u, q) {
  const yo = u.id === me?.id;
  const rol = ROL_UI[u.rol] ? u.rol : 'alumno';
  const nombre = u.nombre_completo || '(sin nombre)';
  const fecha = new Date(u.creado_en);
  const fechaLarga = Number.isNaN(fecha.getTime()) ? '' : fecha.toLocaleString('es-MX', { dateStyle: 'full', timeStyle: 'short' });
  return `
      <tr class="ud-fila${yo ? ' ud-yo' : ''}" data-id="${escHTML(u.id)}">
        <td>
          <div class="ud-persona">
            <span class="ud-avatar${enLinea.has(Number(u.id)) ? ' en-linea' : ''}" style="--av:${colorAvatar(u.email || nombre)}" aria-hidden="true">${escHTML(iniciales(nombre))}</span>
            <span class="ud-nombre">
              <span class="cell-name">${resaltar(nombre, q)}</span>${enLinea.has(Number(u.id)) ? ETIQUETA_EN_LINEA : ''}
              ${yo ? '<span class="ud-etiqueta ud-etiqueta-yo">Tú</span>' : ''}
              ${esNuevo(u.creado_en) ? '<span class="ud-etiqueta ud-etiqueta-nuevo">Nuevo</span>' : ''}
            </span>
          </div>
        </td>
        <td class="cell-email">
          <span class="ud-correo">
            <a href="mailto:${escHTML(u.email)}">${resaltar(u.email, q)}</a>
            <button type="button" class="ud-copiar" data-email="${escHTML(u.email)}" aria-label="Copiar correo de ${escHTML(nombre)}" title="Copiar correo">
              <i class="ic ic-copiar" aria-hidden="true"></i>
            </button>
          </span>
        </td>
        <td>${rolBadge(rol)}</td>
        <td class="cell-date" title="${escHTML(fechaLarga)}">
          <span>${escHTML(fmtDate(u.creado_en))}</span>
          <small>${escHTML(fechaRelativa(u.creado_en))}</small>
        </td>
        <td class="ud-acciones">
          ${yo
            ? `<span class="ud-sesion" title="No puedes cambiar tu propio rol ni eliminar tu cuenta"><i class="ic ic-candado" aria-hidden="true"></i> Tu cuenta</span>`
            : `<div class="ud-acc" role="group" aria-label="Acciones para ${escHTML(nombre)}">
              <button type="button" class="ud-acc-btn btn-detalle" data-id="${escHTML(u.id)}" data-tip="${rol === 'alumno' ? 'Ver detalle y tiempo' : 'Ver detalle'}" aria-label="Ver detalle de ${escHTML(nombre)}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18"/><path class="ani-trazo" pathLength="1" d="m7 13 3-3 4 4 5-5"/></svg></button>
              <button type="button" class="ud-acc-btn btn-edit" data-id="${escHTML(u.id)}" data-name="${escHTML(nombre)}" data-rol="${escHTML(rol)}" data-tip="Cambiar rol" aria-label="Cambiar rol de ${escHTML(nombre)}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path class="ani-escudo" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path class="ani-trazo" pathLength="1" d="m9 12 2 2 4-4"/></svg></button>
              <button type="button" class="ud-acc-btn btn-pass-temporal" data-id="${escHTML(u.id)}" data-name="${escHTML(nombre)}" data-tip="Contraseña temporal" aria-label="Asignar contraseña temporal a ${escHTML(nombre)}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><g class="ani-llave"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></g></svg></button>
              <button type="button" class="ud-acc-btn peligro btn-delete" data-id="${escHTML(u.id)}" data-name="${escHTML(nombre)}" data-tip="Eliminar" aria-label="Eliminar a ${escHTML(nombre)}">
                <svg viewBox="0 0 24 24" aria-hidden="true"><g class="ani-tapa"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></g><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg></button>
            </div>`
          }
        </td>
      </tr>`;
}

function renderUsersTable() {
  const tbody = document.getElementById('usersTableBody');
  if (!tbody) return;

  const filtered = getFilteredUsers();
  const totalPages = Math.ceil(filtered.length / USERS_PER_PAGE) || 1;
  if (usersCurrentPage > totalPages) usersCurrentPage = totalPages;
  if (usersCurrentPage < 1) usersCurrentPage = 1;

  const start = (usersCurrentPage - 1) * USERS_PER_PAGE;
  const pageUsers = filtered.slice(start, start + USERS_PER_PAGE);
  const q = qUsuarios();
  const hayFiltros = !!(q || document.getElementById('filterUserRole')?.value);

  if (!pageUsers.length) {
    tbody.innerHTML = `<tr><td colspan="5"><div class="ud-vacio">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8.5 11h5"/></svg>
      <strong>${hayFiltros ? 'Ningún usuario coincide' : 'Aún no hay usuarios'}</strong>
      <span>${hayFiltros ? 'Prueba con otro nombre, correo o rol.' : 'Cuando alguien se registre aparecerá aquí.'}</span>
      ${hayFiltros ? '<button type="button" class="btn-page" data-accion="limpiar-filtros">Limpiar filtros</button>' : ''}
    </div></td></tr>`;
  } else {
    tbody.innerHTML = pageUsers.map(u => filaUsuario(u, q)).join('');
  }

  // Paginación
  const paginationInfo = document.getElementById('userPaginationInfo');
  if (paginationInfo) {
    paginationInfo.textContent = filtered.length
      ? `Mostrando ${start + 1} - ${Math.min(start + USERS_PER_PAGE, filtered.length)} de ${filtered.length} usuarios${hayFiltros ? ` (de ${allUsers.length} en total)` : ''}`
      : 'Sin resultados';
  }
  const currPageEl = document.getElementById('usersCurrentPage');
  if (currPageEl) currPageEl.textContent = `${usersCurrentPage} de ${totalPages}`;

  const btnPrev = document.getElementById('btnPrevUsersPage');
  if (btnPrev) btnPrev.disabled = usersCurrentPage <= 1;
  const btnNext = document.getElementById('btnNextUsersPage');
  if (btnNext) btnNext.disabled = usersCurrentPage >= totalPages;
  pintarChipsRol();
}

function limpiarFiltrosUsuarios() {
  const s = document.getElementById('searchInput');
  if (s) s.value = '';
  const g = document.getElementById('globalSearchInput');
  if (g) g.value = '';
  const f = document.getElementById('filterUserRole');
  if (f) f.value = '';
  usersCurrentPage = 1;
  renderUsersTable();
  s?.focus();
}

// Chips de rol (cambian el select oculto, que es el que leen los demás scripts)
document.getElementById('userRoleChips')?.addEventListener('click', e => {
  const chip = e.target.closest('.ud-chip');
  if (!chip) return;
  const f = document.getElementById('filterUserRole');
  if (!f) return;
  f.value = chip.dataset.rol;
  f.dispatchEvent(new Event('change'));
});
// Flechas para moverse entre chips (patrón de radiogroup)
document.getElementById('userRoleChips')?.addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const chips = [...document.querySelectorAll('#userRoleChips .ud-chip')];
  const i = chips.indexOf(document.activeElement);
  if (i < 0) return;
  const sig = chips[(i + (e.key === 'ArrowRight' ? 1 : -1) + chips.length) % chips.length];
  sig.focus();
  sig.click();
});
// Ordenar al hacer clic en un encabezado (segundo clic invierte)
document.querySelector('.ud-tabla thead')?.addEventListener('click', e => {
  const th = e.target.closest('th[data-orden]');
  if (!th) return;
  const campo = th.dataset.orden;
  ordenUsuarios = ordenUsuarios.campo === campo
    ? { campo, dir: ordenUsuarios.dir === 'asc' ? 'desc' : 'asc' }
    : { campo, dir: campo === 'fecha' ? 'desc' : 'asc' };
  usersCurrentPage = 1;
  renderUsersTable();
});
document.getElementById('btnClearUserSearch')?.addEventListener('click', limpiarFiltrosUsuarios);
// Copiar correo, reintentar y limpiar filtros (delegado en la tabla)
document.getElementById('usersTableBody')?.addEventListener('click', async e => {
  const accion = e.target.closest('[data-accion]')?.dataset.accion;
  if (accion === 'reintentar-usuarios') { loadUsers(); return; }
  if (accion === 'limpiar-filtros') { limpiarFiltrosUsuarios(); return; }
  const copiar = e.target.closest('.ud-copiar');
  if (!copiar) return;
  try {
    await navigator.clipboard.writeText(copiar.dataset.email);
    copiar.classList.add('copiado');
    setTimeout(() => copiar.classList.remove('copiado'), 1400);
    showToast('Correo copiado al portapapeles', 'green');
  } catch {
    showToast('No se pudo copiar el correo', 'red');
  }
});
// Atajos: "/" enfoca el buscador del directorio; Esc lo limpia
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!document.getElementById('tab-usuarios')?.classList.contains('active')) return;
  if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (document.querySelector('.modal-overlay.visible')) return;
  e.preventDefault();
  document.getElementById('searchInput')?.focus();
});
document.getElementById('searchInput')?.addEventListener('keydown', e => {
  if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); limpiarFiltrosUsuarios(); }
});

// ── Usuarios recientes (Inicio). Estilos: Css/usuarios-directorio.css, sección "Usuarios recientes" ──
// Los 5 registros más nuevos (ordenados por fecha aquí, sin depender del orden de la API). "Ver" abre el
// directorio filtrado por ese correo y resalta la fila.
function renderSummaryUsers(estado) {
  const tbody = document.getElementById('usersSummaryTableBody');
  const info = document.getElementById('usersSummaryInfo');
  if (!tbody) return;
  if (estado === 'cargando') { tbody.innerHTML = filaEsqueleto(); return; }
  if (estado === 'error') {
    tbody.innerHTML = `<tr><td colspan="5"><div class="ud-vacio ud-error">
      <strong>No se pudieron cargar los usuarios</strong><span>Revisa tu conexión o que el servidor esté encendido.</span>
      <button type="button" class="btn-page" data-accion="reintentar-usuarios">Reintentar</button></div></td></tr>`;
    if (info) info.textContent = 'Últimos registros en la plataforma';
    return;
  }
  const fechaDe = u => new Date(u.creado_en).getTime() || 0;
  const recents = [...allUsers].sort((a, b) => fechaDe(b) - fechaDe(a)).slice(0, 5);
  if (info) {
    const nuevos = allUsers.filter(u => esNuevo(u.creado_en)).length;
    info.textContent = allUsers.length
      ? `Últimos ${recents.length} de ${allUsers.length} registros${nuevos ? ` · ${nuevos} ${nuevos === 1 ? 'nuevo' : 'nuevos'} esta semana` : ''}`
      : 'Últimos registros en la plataforma';
  }
  if (!recents.length) {
    tbody.innerHTML = `<tr><td colspan="5"><div class="ud-vacio"><strong>Sin usuarios registrados</strong><span>Los nuevos registros aparecerán aquí.</span></div></td></tr>`;
    return;
  }
  tbody.innerHTML = recents.map(u => {
    const yo = u.id === me?.id;
    const nombre = u.nombre_completo || '(sin nombre)';
    const fecha = new Date(u.creado_en);
    const fechaLarga = Number.isNaN(fecha.getTime()) ? '' : fecha.toLocaleString('es-MX', { dateStyle: 'full', timeStyle: 'short' });
    return `
    <tr class="ur-fila${yo ? ' ud-yo' : ''}" tabindex="0" data-email="${escHTML(u.email)}" aria-label="${escHTML(nombre)}: ver en el directorio">
      <td>
        <div class="ud-persona">
          <span class="ud-avatar${enLinea.has(Number(u.id)) ? ' en-linea' : ''}" style="--av:${colorAvatar(u.email || nombre)}" aria-hidden="true">${escHTML(iniciales(nombre))}</span>
          <span class="ud-nombre">
            <span class="cell-name">${escHTML(nombre)}</span>${enLinea.has(Number(u.id)) ? ETIQUETA_EN_LINEA : ''}
            ${yo ? '<span class="ud-etiqueta ud-etiqueta-yo">Tú</span>' : ''}
            ${esNuevo(u.creado_en) ? '<span class="ud-etiqueta ud-etiqueta-nuevo">Nuevo</span>' : ''}
          </span>
        </div>
      </td>
      <td class="cell-email">
        <span class="ud-correo">
          <a href="mailto:${escHTML(u.email)}">${escHTML(u.email)}</a>
          <button type="button" class="ud-copiar" data-email="${escHTML(u.email)}" aria-label="Copiar correo de ${escHTML(nombre)}" title="Copiar correo"><i class="ic ic-copiar" aria-hidden="true"></i></button>
        </span>
      </td>
      <td>${rolBadge(ROL_UI[u.rol] ? u.rol : 'alumno')}</td>
      <td class="cell-date" title="${escHTML(fechaLarga)}">
        <span>${escHTML(fmtDate(u.creado_en))}</span>
        <small>${escHTML(fechaRelativa(u.creado_en))}</small>
      </td>
      <td class="ur-accion">
        <button type="button" class="ur-ver" data-email="${escHTML(u.email)}" tabindex="-1">
          Ver <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
        </button>
      </td>
    </tr>`;
  }).join('');
}

// Abre el directorio con ese usuario filtrado y resalta su fila
function verUsuarioEnDirectorio(email) {
  if (!email || !allUsers.some(u => u.email === email)) { window.switchTab('tab-usuarios'); return; }
  const rol = document.getElementById('filterUserRole');
  if (rol && rol.value) { rol.value = ''; rol.dispatchEvent(new Event('change')); }
  const buscador = document.getElementById('searchInput');
  if (buscador) { buscador.value = email; buscador.dispatchEvent(new Event('input')); }
  window.switchTab('tab-usuarios');
  const fila = [...document.querySelectorAll('#usersTableBody .ud-fila')]
    .find(tr => tr.querySelector('.ud-copiar')?.dataset.email === email);
  if (fila) {
    fila.classList.remove('ur-destacada');
    void fila.offsetWidth;
    fila.classList.add('ur-destacada');
    fila.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

async function copiarCorreo(boton) {
  try {
    await navigator.clipboard.writeText(boton.dataset.email);
    boton.classList.add('copiado');
    setTimeout(() => boton.classList.remove('copiado'), 1400);
    showToast('Correo copiado al portapapeles', 'green');
  } catch {
    showToast('No se pudo copiar el correo', 'red');
  }
}

{
  const tbody = document.getElementById('usersSummaryTableBody');
  tbody?.addEventListener('click', e => {
    if (e.target.closest('[data-accion="reintentar-usuarios"]')) { loadUsers(); return; }
    const copiar = e.target.closest('.ud-copiar');
    if (copiar) { copiarCorreo(copiar); return; }
    if (e.target.closest('a')) return; // el mailto sigue funcionando
    const fila = e.target.closest('.ur-fila');
    if (fila) verUsuarioEnDirectorio(fila.dataset.email);
  });
  tbody?.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ur-fila')) {
      e.preventDefault();
      verUsuarioEnDirectorio(e.target.dataset.email);
    }
  });
}

// Eventos de búsqueda y paginación
document.getElementById('searchInput')?.addEventListener('input', () => {
  usersCurrentPage = 1;
  renderUsersTable();
});
document.getElementById('globalSearchInput')?.addEventListener('input', () => {
  const globalQ = document.getElementById('globalSearchInput').value;
  const userSearch = document.getElementById('searchInput');
  if (userSearch) userSearch.value = globalQ;
  usersCurrentPage = 1;
  renderUsersTable();
});
document.getElementById('filterUserRole')?.addEventListener('change', () => {
  usersCurrentPage = 1;
  renderUsersTable();
});
document.getElementById('btnPrevUsersPage')?.addEventListener('click', () => {
  if (usersCurrentPage > 1) {
    usersCurrentPage--;
    renderUsersTable();
  }
});
document.getElementById('btnNextUsersPage')?.addEventListener('click', () => {
  usersCurrentPage++;
  renderUsersTable();
});

/* ── MODAL AGREGAR USUARIO ── */
document.getElementById('btnAddUser')?.addEventListener('click', () => {
  document.getElementById('formAddUser')?.reset();
  const err = document.getElementById('addError');
  if (err) err.style.display = 'none';
  document.getElementById('modalAddUser')?.classList.add('visible');
});

document.getElementById('btnCloseAdd')?.addEventListener('click', () => {
  document.getElementById('modalAddUser')?.classList.remove('visible');
});

document.getElementById('modalAddUser')?.addEventListener('click', e => {
  if (e.target === document.getElementById('modalAddUser')) {
    document.getElementById('modalAddUser')?.classList.remove('visible');
  }
});

document.getElementById('formAddUser')?.addEventListener('submit', async e => {
  e.preventDefault();
  const errEl = document.getElementById('addError');
  if (errEl) errEl.style.display = 'none';
  const btn = document.getElementById('btnSubmitAdd');
  btn.disabled = true;
  btn.textContent = 'Creando…';

  const body = {
    nombre_completo: document.getElementById('addName')?.value.trim(),
    email: document.getElementById('addEmail')?.value.trim(),
    password: document.getElementById('addPassword')?.value,
  };

  try {
    const r = await fetch(`${API}/auth/register`, { method: 'POST', headers: hdrs(), body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) {
      if (errEl) {
        errEl.textContent = d.error || 'Error al crear usuario';
        errEl.style.display = 'block';
      }
    } else {
      document.getElementById('modalAddUser')?.classList.remove('visible');
      showToast(`"${body.nombre_completo}" creado como alumno`, 'green');
      loadUsers();
      loadStats();
    }
  } catch (e) {
    if (errEl) {
      errEl.textContent = 'Error de conexión';
      errEl.style.display = 'block';
    }
  }
  btn.disabled = false;
  btn.textContent = 'Crear usuario';
});

/* ── MODAL ELIMINAR USUARIO ── */
let pendingDeleteId = null;
document.getElementById('usersTableBody')?.addEventListener('click', e => {
  const btn = e.target.closest('.btn-delete');
  if (!btn) return;
  pendingDeleteId = btn.dataset.id;
  const nameEl = document.getElementById('deleteUserName');
  if (nameEl) {
    nameEl.textContent = `Se eliminará a "${btn.dataset.name}". Esta acción no se puede deshacer.`;
  }
  document.getElementById('modalConfirmDelete')?.classList.add('visible');
});

document.getElementById('btnCancelDelete')?.addEventListener('click', () => {
  document.getElementById('modalConfirmDelete')?.classList.remove('visible');
  pendingDeleteId = null;
});

document.getElementById('btnConfirmDelete')?.addEventListener('click', async () => {
  if (!pendingDeleteId) return;
  // Validación: nunca la propia cuenta (el servidor también lo impide) y sin doble clic
  if (String(pendingDeleteId) === String(me?.id)) { showToast('No puedes eliminar tu propia cuenta', 'red'); return; }
  const btnBorrar = document.getElementById('btnConfirmDelete');
  if (btnBorrar.disabled) return;
  btnBorrar.disabled = true;
  try {
    const r = await fetch(`${API}/admin/users/${encodeURIComponent(pendingDeleteId)}`, { method: 'DELETE', headers: hdrs() });
    const d = await r.json();
    document.getElementById('modalConfirmDelete')?.classList.remove('visible');
    if (r.ok) {
      showToast('Usuario eliminado del sistema', 'red');
      loadUsers();
      loadStats();
    } else {
      showToast(d.error || 'Error al eliminar', 'red');
    }
  } catch (e) {
    showToast('Error de conexión', 'red');
  }
  btnBorrar.disabled = false;
  pendingDeleteId = null;
});

/* ── CONTRASEÑA TEMPORAL (POST /api/admin/users/:id/password-temporal) ──
   Confirma, el servidor genera la contraseña y aquí se muestra UNA sola vez con botón para copiarla. */
const modalPassTemporal = document.getElementById('modalPassTemporal');
function cerrarPassTemporal() {
  modalPassTemporal?.classList.remove('visible');
  const campo = document.getElementById('ptValor');
  if (campo) campo.textContent = '';                       // no se queda en la página
}
document.getElementById('usersTableBody')?.addEventListener('click', async e => {
  const btn = e.target.closest('.btn-pass-temporal');
  if (!btn || btn.disabled) return;
  if (String(btn.dataset.id) === String(me?.id)) { showToast('Tu contraseña se cambia en «Ajustes de cuenta»', 'red'); return; }
  const nombre = btn.dataset.name || 'este usuario';
  const ok = await STEAMSeguridad.confirmar({
    titulo: `¿Asignar una contraseña temporal a ${nombre}?`,
    mensaje: 'Su contraseña actual dejará de funcionar de inmediato. Verás la nueva una sola vez para entregársela.',
    textoConfirmar: 'Generar contraseña',
  });
  if (!ok) return;
  btn.disabled = true;
  try {
    const r = await fetch(`${API}/admin/users/${encodeURIComponent(btn.dataset.id)}/password-temporal`, { method: 'POST', headers: hdrs() });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.password_temporal) { showToast(d.error || 'No se pudo asignar la contraseña', 'red'); return; }
    document.getElementById('ptNombre').textContent = nombre;
    document.getElementById('ptValor').textContent = d.password_temporal;
    const copiar = document.getElementById('btnPtCopiar');
    copiar.classList.remove('copiado');
    copiar.querySelector('span').textContent = 'Copiar';
    modalPassTemporal?.classList.add('visible');
    setTimeout(() => copiar.focus(), 50);
  } catch {
    showToast('Error de conexión', 'red');
  } finally {
    btn.disabled = false;
  }
});
document.getElementById('btnPtCopiar')?.addEventListener('click', async e => {
  const boton = e.currentTarget;
  try {
    await navigator.clipboard.writeText(document.getElementById('ptValor').textContent);
    boton.classList.add('copiado');
    boton.querySelector('span').textContent = 'Copiada';
  } catch {
    showToast('No se pudo copiar: selecciónala y cópiala a mano', 'red');
  }
});
document.getElementById('btnPtListo')?.addEventListener('click', cerrarPassTemporal);
document.getElementById('btnCerrarPassTemporal')?.addEventListener('click', cerrarPassTemporal);
modalPassTemporal?.addEventListener('click', e => { if (e.target === modalPassTemporal) cerrarPassTemporal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalPassTemporal?.classList.contains('visible')) cerrarPassTemporal(); });

/* ── MODAL DETALLE DEL USUARIO (alumnos: con su TIEMPO en teoría y en simulación; GET /api/tiempo/alumno/:id) ── */
const modalUsuarioDetalle = document.getElementById('modalUsuarioDetalle');
function abrirDetalleUsuario(id) {
  const u = allUsers.find(x => String(x.id) === String(id));
  if (!u || !modalUsuarioDetalle) return;
  document.getElementById('udNombre').textContent = u.nombre_completo || '(sin nombre)';
  document.getElementById('udCorreo').textContent = u.email || '';
  document.getElementById('udRol').textContent = ROL_UI[u.rol]?.nombre || u.rol || '—';
  document.getElementById('udRegistro').textContent = fmtDate(u.creado_en);
  modalUsuarioDetalle.classList.add('visible');
  // El tiempo (teoría y simulación) solo se registra para alumnos
  const tiempo = document.getElementById('udTiempo');
  if (u.rol === 'alumno') pintarTiempoAlumno(tiempo, u.id);
  else if (tiempo) { tiempo.dataset.alumno = ''; tiempo.innerHTML = '<p class="tm-estado">El tiempo de teoría y simulación solo se registra para alumnos.</p>'; }
  setTimeout(() => document.getElementById('btnCerrarUsuarioDetalle')?.focus(), 50);
}
function cerrarDetalleUsuario() { modalUsuarioDetalle?.classList.remove('visible'); }
document.getElementById('usersTableBody')?.addEventListener('click', e => {
  const boton = e.target.closest('.btn-detalle');
  if (boton) abrirDetalleUsuario(boton.dataset.id);
});
document.getElementById('btnCerrarUsuarioDetalle')?.addEventListener('click', cerrarDetalleUsuario);
modalUsuarioDetalle?.addEventListener('click', e => { if (e.target === modalUsuarioDetalle) cerrarDetalleUsuario(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalUsuarioDetalle?.classList.contains('visible')) cerrarDetalleUsuario(); });

/* ── MODAL CAMBIAR ROL ── */
let pendingRoleUserId = null;
let pendingRoleUserName = '';
let pendingRoleActual = '';
const ROL_ETIQUETA = { alumno: 'Alumno', maestro: 'Maestro', admin: 'Administrador' };     // cómo se nombra cada rol en el aviso
document.getElementById('usersTableBody')?.addEventListener('click', e => {
  const btnEdit = e.target.closest('.btn-edit');
  if (!btnEdit) return;
  pendingRoleUserId = btnEdit.dataset.id;
  pendingRoleUserName = btnEdit.dataset.name || '';
  pendingRoleActual = btnEdit.dataset.rol || '';
  rolOriginal = btnEdit.dataset.rol;
  const titleEl = document.getElementById('roleUserName');
  if (titleEl) titleEl.textContent = `Selecciona el nuevo rol para ${btnEdit.dataset.name}.`;
  const select = document.getElementById('changeRoleSelect');
  if (select) select.value = btnEdit.dataset.rol;
  const errEl = document.getElementById('roleError');
  if (errEl) errEl.style.display = 'none';
  validarRolElegido();
  document.getElementById('modalChangeRole')?.classList.add('visible');
  setTimeout(() => select?.focus(), 50);
});

// Validación del rol elegido: debe ser distinto del actual; elegir administrador muestra un aviso
let rolOriginal = null;
function validarRolElegido() {
  const select = document.getElementById('changeRoleSelect');
  const hint = document.getElementById('roleHint');
  const btn = document.getElementById('btnSubmitRole');
  if (!select || !hint || !btn) return;
  const v = select.value;
  const igual = v === rolOriginal;
  btn.disabled = !ROL_UI[v];            // con el mismo rol sigue activo: la pista lo explica y, al pulsarlo, sale «Elige un rol distinto al actual.» (Bug 42)
  hint.className = 'ud-rol-ayuda' + (igual ? ' igual' : v === 'admin' ? ' aviso' : '');
  hint.textContent = igual
    ? `Ya tiene el rol de ${ROL_UI[v]?.nombre.toLowerCase() || v}. Elige otro para continuar.`
    : (v === 'admin' ? '⚠ ' : '') + (ROL_UI[v]?.ayuda || '');
}
document.getElementById('changeRoleSelect')?.addEventListener('change', validarRolElegido);

document.getElementById('btnCloseRole')?.addEventListener('click', () => {
  document.getElementById('modalChangeRole')?.classList.remove('visible');
  pendingRoleUserId = null;
});

document.getElementById('modalChangeRole')?.addEventListener('click', e => {
  if (e.target === document.getElementById('modalChangeRole')) {
    document.getElementById('modalChangeRole')?.classList.remove('visible');
    pendingRoleUserId = null;
  }
});

document.getElementById('formChangeRole')?.addEventListener('submit', async e => {
  e.preventDefault();
  if (!pendingRoleUserId) return;

  const rol_nombre = document.getElementById('changeRoleSelect')?.value;
  const errEl = document.getElementById('roleError');
  if (errEl) errEl.style.display = 'none';
  // Validación en el cliente (el servidor también valida): rol conocido y distinto del actual
  if (!ROL_UI[rol_nombre] || rol_nombre === rolOriginal) {
    validarRolElegido();
    if (errEl && rol_nombre === rolOriginal) {     // Bug 42: elegir el mismo rol no es un cambio: sin aviso de confirmación ni petición
      errEl.textContent = 'Elige un rol distinto al actual.';
      errEl.style.display = 'block';
    }
    return;
  }

  const btn = document.getElementById('btnSubmitRole');

  // Bug 42: el rol nunca cambia de un solo clic (el mismo rol que ya tiene ya se descartó arriba).
  const esAdmin = rol_nombre === 'admin';
  const confirmado = await STEAMSeguridad.confirmar({
    titulo: `¿Cambiar rol de ${pendingRoleUserName} de ${ROL_ETIQUETA[pendingRoleActual] || pendingRoleActual} a ${ROL_ETIQUETA[rol_nombre] || rol_nombre}?`,
    mensaje: esAdmin
      ? 'Un administrador tiene control total de la plataforma: puede cambiar roles y eliminar usuarios.'
      : 'El cambio se aplica de inmediato.',
    textoConfirmar: 'Confirmar',
    peligro: esAdmin,
    exigirTexto: esAdmin ? 'CONFIRMAR' : undefined,
  });
  if (!confirmado) return;                       // Cancelar: no se manda nada y el usuario conserva su rol

  btn.disabled = true;
  btn.textContent = 'Actualizando…';

  try {
    const r = await fetch(`${API}/admin/users/${pendingRoleUserId}/role`, {
      method: 'PUT',
      headers: hdrs(),
      body: JSON.stringify({ rol_nombre }),
    });
    const d = await r.json();

    if (!r.ok) {
      if (errEl) {
        errEl.textContent = d.error || 'Error al actualizar rol';
        errEl.style.display = 'block';
      }
    } else {
      document.getElementById('modalChangeRole')?.classList.remove('visible');
      showToast('Rol actualizado correctamente', 'green');
      loadUsers();
      loadStats();
      pendingRoleUserId = null;
    }
  } catch (err) {
    if (errEl) {
      errEl.textContent = 'Error de conexión';
      errEl.style.display = 'block';
    }
  }

  btn.disabled = false;
  btn.textContent = 'Actualizar rol';
});

/* ── GESTIÓN DE PROYECTOS ── */
let allProjects = [];
async function loadProjects() {
  const container = document.getElementById('projectsCardsContainer');
  if (!container) return;

  try {
    const res = await fetch(`${API}/admin/proyectos`, { headers: hdrs() });
    const data = await res.json();
    allProjects = data.proyectos || [];

    // Tarjetas del catálogo (estilos en Css/panel-proyectos.css). Conservan .course-card-item y
    // .course-card-title porque el buscador global (panel-buscador.js) las usa para encontrar el proyecto.
    const activos = allProjects.filter(p => p.activo).length;
    const resumen = document.getElementById('pjResumen');
    if (resumen) resumen.textContent = `${allProjects.length} ${allProjects.length === 1 ? 'proyecto' : 'proyectos'} · ${activos} ${activos === 1 ? 'activo' : 'activos'}`;
    const maxUsos = Math.max(1, ...allProjects.map(p => Number(p.usos) || 0));
    const colores = ['verde', 'dorado', 'azul', 'morado'];
    const tarjetas = allProjects.map((p, idx) => {
      const id = Number(p.id);
      const usos = Number(p.usos) || 0;
      const portada = p.imagen_v
        ? `<img class="pj-img" src="${escHTML(urlImagenProyecto(id, p.imagen_v))}" alt="" loading="lazy">`
        : `<span class="pj-sin-img" aria-hidden="true">${escHTML(iniciales(p.nombre || 'P'))}</span>`;
      return `
        <article class="course-card-item pj-card pj-${colores[idx % colores.length]}${p.activo ? '' : ' inactivo'}" data-id="${id}">
          <div class="pj-portada">
            ${portada}
            <span class="pj-num">#${id}</span>
            <span class="pj-estado ${p.activo ? 'on' : 'off'}"><i></i>${p.activo ? 'Activo' : 'Inactivo'}</span>
          </div>
          <div class="pj-cuerpo">
            <h3 class="course-card-title pj-titulo">${escHTML(p.nombre)}</h3>
            <p class="pj-desc">${escHTML(p.descripcion || 'Sin descripción.')}</p>
            <div class="pj-uso" title="${usos} ${usos === 1 ? 'sesión registrada' : 'sesiones registradas'} en el simulador">
              <div class="pj-uso-txt"><span>Sesiones en el simulador</span><b>${usos}</b></div>
              <span class="pj-barra"><span style="width:${Math.round((usos / maxUsos) * 100)}%"></span></span>
            </div>
          </div>
          <div class="pj-pie">
            <button type="button" class="pj-btn primario" data-pj="alumnos" data-id="${id}">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              Ver alumnos
            </button>
            <button type="button" class="pj-btn" data-pj="editar" data-id="${id}">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              Editar
            </button>
          </div>
        </article>`;
    }).join('');
    container.innerHTML = tarjetas + `
      <button type="button" class="pj-nuevo" data-pj="nuevo">
        <span class="pj-nuevo-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg></span>
        <strong>Nuevo proyecto</strong>
        <small>Agrega otro simulador al catálogo</small>
      </button>`;
  } catch (err) {
    container.innerHTML = '<div class="table-empty" style="grid-column: 1/-1;">Error al cargar proyectos.</div>';
  }
}

// Botones de las tarjetas de proyecto (delegado)
document.getElementById('projectsCardsContainer')?.addEventListener('click', e => {
  const b = e.target.closest('[data-pj]');
  if (!b) return;
  const id = Number(b.dataset.id);
  if (b.dataset.pj === 'alumnos') window.location.href = `PanelAdministrativo.html?proyecto=${id}`;
  else if (b.dataset.pj === 'editar') window.openEditProject(id);
  else if (b.dataset.pj === 'nuevo') abrirNuevoProyecto();
});

// Modal Proyecto (Crear / Editar)
window.openEditProject = function (id) {
  const p = allProjects.find(item => item.id === id);
  if (!p) return;
  document.getElementById('projectModalTitle').textContent = 'Editar Proyecto';
  document.getElementById('editProjectId').value = p.id;
  document.getElementById('projectNombre').value = p.nombre;
  document.getElementById('projectDescripcion').value = p.descripcion || '';
  document.getElementById('projectUrl').value = p.url_simulador || '';
  document.getElementById('projectActivo').checked = p.activo !== false;
  document.getElementById('projectError').style.display = 'none';
  reiniciarImagenProyecto(p.imagen_v ? urlImagenProyecto(p.id, p.imagen_v) : null);
  document.getElementById('modalProjectForm')?.classList.add('visible');
};

// Abre el formulario vacío (lo llama la tarjeta «Nuevo proyecto» del catálogo)
function abrirNuevoProyecto() {
  document.getElementById('projectModalTitle').textContent = 'Nuevo Proyecto';
  document.getElementById('formProject')?.reset();
  document.getElementById('editProjectId').value = '';
  document.getElementById('projectError').style.display = 'none';
  reiniciarImagenProyecto(null);
  document.getElementById('modalProjectForm')?.classList.add('visible');
}

// Cerrar el panel del proyecto: ✕, «Cancelar», clic fuera del panel o Esc
function cerrarPanelProyecto() { document.getElementById('modalProjectForm')?.classList.remove('visible'); }
document.getElementById('btnCloseProjectModal')?.addEventListener('click', cerrarPanelProyecto);
document.getElementById('btnCancelProject')?.addEventListener('click', cerrarPanelProyecto);
document.getElementById('modalProjectForm')?.addEventListener('click', e => { if (e.target === e.currentTarget) cerrarPanelProyecto(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('modalProjectForm')?.classList.contains('visible')) cerrarPanelProyecto();
});

/* ── IMAGEN DE PORTADA DEL PROYECTO ──
   Se elige (clic, arrastrar o pegar), se valida y se reduce en el navegador; se sube al guardar el proyecto.
   El servidor vuelve a validar (tipo real por bytes y tamaño): server/imagenesProyectos.js */
const urlImagenProyecto = (id, v) => `${API}/proyectos/${encodeURIComponent(id)}/imagen?v=${encodeURIComponent(v)}`;
const IMG_TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const IMG_MAX_ORIGINAL = 8 * 1024 * 1024;   // lo que puede elegir el usuario
const IMG_MAX_SUBIDA = 3 * 1024 * 1024;     // lo que acepta el servidor
const IMG_MIN = { ancho: 320, alto: 180 };
// 2400 px: el encabezado del proyecto mide ~1500 px y en pantallas de alta densidad necesita más (nitidez)
const IMG_MAX_LADO = { ancho: 2400, alto: 1600 };
const IMG_ANCHO_NITIDO = 1600;   // por debajo de esto se avisa que puede verse menos nítida
const AYUDA_IMAGEN = 'JPG, PNG o WEBP · hasta 8 MB · ideal horizontal de 1600 px o más';
// accion: null (sin cambios) · { blob } (subir) · 'quitar' (borrar la actual)
let imagenProyecto = { accion: null, urlLocal: null, habia: false };

const kb = (n) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

function pintarZonaImagen(src, ayuda, estado = '') {
  const zona = document.getElementById('projectImagenZona');
  const vista = document.getElementById('projectImagenVista');
  const ayudaEl = document.getElementById('projectImagenAyuda');
  if (!zona || !vista) return;
  zona.classList.toggle('con-imagen', !!src);
  zona.classList.remove('procesando');
  if (src) { vista.src = src; vista.hidden = false; } else { vista.removeAttribute('src'); vista.hidden = true; }
  if (ayudaEl) { ayudaEl.textContent = ayuda || AYUDA_IMAGEN; ayudaEl.className = `pi-ayuda${estado ? ` ${estado}` : ''}`; }
}

function reiniciarImagenProyecto(urlActual) {
  if (imagenProyecto.urlLocal) URL.revokeObjectURL(imagenProyecto.urlLocal);
  imagenProyecto = { accion: null, urlLocal: null, habia: !!urlActual };
  const input = document.getElementById('projectImagen');
  if (input) input.value = '';
  pintarZonaImagen(urlActual, urlActual ? 'Portada actual. Puedes cambiarla o quitarla.' : AYUDA_IMAGEN);
}

// Carga la imagen y la reduce (máx. 1600×1200) a WEBP, o JPEG si el navegador no sabe WEBP
async function prepararImagen(archivo) {
  const bitmap = await createImageBitmap(archivo).catch(() => null);
  if (!bitmap) throw new Error('No se pudo leer la imagen. ¿El archivo está dañado?');
  const { width: w0, height: h0 } = bitmap;
  if (w0 < IMG_MIN.ancho || h0 < IMG_MIN.alto) {
    bitmap.close?.();
    throw new Error(`La imagen es muy pequeña (${w0}×${h0}). Usa al menos ${IMG_MIN.ancho}×${IMG_MIN.alto} px.`);
  }
  const escala = Math.min(1, IMG_MAX_LADO.ancho / w0, IMG_MAX_LADO.alto / h0);
  const w = Math.round(w0 * escala), h = Math.round(h0 * escala);
  const lienzo = document.createElement('canvas');
  lienzo.width = w; lienzo.height = h;
  const ctx = lienzo.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const aBlob = (tipo, q) => new Promise(r => lienzo.toBlob(r, tipo, q));
  let blob = await aBlob('image/webp', 0.92);
  if (!blob || blob.type !== 'image/webp') blob = await aBlob('image/jpeg', 0.92);
  if (blob && blob.size > IMG_MAX_SUBIDA) blob = await aBlob(blob.type, 0.8);
  if (blob && blob.size > IMG_MAX_SUBIDA) blob = await aBlob(blob.type, 0.68);
  if (!blob || !IMG_TIPOS.includes(blob.type)) throw new Error('No se pudo preparar la imagen en este navegador.');
  if (blob.size > IMG_MAX_SUBIDA) throw new Error('Aun reducida, la imagen pesa más de 3 MB. Prueba con otra.');
  return { blob, w, h, w0, h0 };
}

async function elegirImagenProyecto(archivo) {
  if (!archivo) return;
  // Validaciones antes de procesar
  if (!IMG_TIPOS.includes(archivo.type)) {
    pintarZonaImagen(document.getElementById('projectImagenVista')?.getAttribute('src'), `Formato no permitido (${archivo.type || 'desconocido'}). Usa JPG, PNG o WEBP.`, 'error');
    return;
  }
  if (archivo.size > IMG_MAX_ORIGINAL) {
    pintarZonaImagen(document.getElementById('projectImagenVista')?.getAttribute('src'), `El archivo pesa ${kb(archivo.size)}; el máximo es 8 MB.`, 'error');
    return;
  }
  const zona = document.getElementById('projectImagenZona');
  zona?.classList.add('procesando');
  try {
    const { blob, w, h, w0, h0 } = await prepararImagen(archivo);
    if (imagenProyecto.urlLocal) URL.revokeObjectURL(imagenProyecto.urlLocal);
    const urlLocal = URL.createObjectURL(blob);
    imagenProyecto = { ...imagenProyecto, accion: { blob }, urlLocal };
    const reducida = w !== w0 ? ` (reducida de ${w0}×${h0})` : '';
    const proporcion = w / h;
    const aviso = w0 < IMG_ANCHO_NITIDO
      ? ` · Es algo pequeña: en el encabezado grande puede verse menos nítida (ideal ${IMG_ANCHO_NITIDO} px de ancho o más).`
      : proporcion < 1.2 ? ' · Se verá recortada: lo ideal es horizontal (16:9).' : '';
    pintarZonaImagen(urlLocal, `Lista para guardar: ${w}×${h}${reducida} · ${kb(blob.size)}${aviso}`, aviso ? 'aviso' : 'ok');
  } catch (err) {
    pintarZonaImagen(imagenProyecto.urlLocal || document.getElementById('projectImagenVista')?.getAttribute('src'), err.message, 'error');
  }
}

(function controlesImagenProyecto() {
  const zona = document.getElementById('projectImagenZona');
  const input = document.getElementById('projectImagen');
  if (!zona || !input) return;
  const abrir = () => input.click();
  zona.addEventListener('click', e => { if (!e.target.closest('.pi-boton')) abrir(); });
  zona.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === zona) { e.preventDefault(); abrir(); } });
  input.addEventListener('change', () => elegirImagenProyecto(input.files?.[0]));
  document.getElementById('btnProjectImagenCambiar')?.addEventListener('click', abrir);
  document.getElementById('btnProjectImagenQuitar')?.addEventListener('click', () => {
    if (imagenProyecto.urlLocal) URL.revokeObjectURL(imagenProyecto.urlLocal);
    imagenProyecto = { ...imagenProyecto, accion: imagenProyecto.habia ? 'quitar' : null, urlLocal: null };
    input.value = '';
    pintarZonaImagen(null, imagenProyecto.habia ? 'La portada se quitará al guardar.' : AYUDA_IMAGEN, imagenProyecto.habia ? 'aviso' : '');
  });
  // Arrastrar y soltar
  let profundidad = 0;
  zona.addEventListener('dragenter', e => { e.preventDefault(); profundidad++; zona.classList.add('arrastrando'); });
  zona.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  zona.addEventListener('dragleave', () => { if (--profundidad <= 0) { profundidad = 0; zona.classList.remove('arrastrando'); } });
  zona.addEventListener('drop', e => {
    e.preventDefault(); profundidad = 0; zona.classList.remove('arrastrando');
    const archivos = [...(e.dataTransfer?.files || [])];
    if (archivos.length > 1) showToast('Se usó solo la primera imagen', 'green');
    elegirImagenProyecto(archivos[0]);
  });
  // Pegar (Ctrl + V) con el modal abierto
  document.addEventListener('paste', e => {
    if (!document.getElementById('modalProjectForm')?.classList.contains('visible')) return;
    const archivo = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (!archivo) return;
    e.preventDefault();
    elegirImagenProyecto(archivo);
  });
})();

// Sube o quita la portada después de guardar el proyecto. Devuelve un mensaje de error o null.
async function aplicarImagenProyecto(id) {
  const accion = imagenProyecto.accion;
  if (!accion) return null;
  try {
    const r = accion === 'quitar'
      ? await fetch(`${API}/admin/proyectos/${encodeURIComponent(id)}/imagen`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
      : await fetch(`${API}/admin/proyectos/${encodeURIComponent(id)}/imagen`, {
          method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': accion.blob.type }, body: accion.blob,
        });
    const d = await r.json().catch(() => ({}));
    // 404 sin mensaje propio = el backend que está corriendo aún no tiene esta ruta (hay que reiniciarlo)
    if (r.status === 404 && !d.error) return 'el servidor no reconoce la subida de imágenes; reinicia el backend (npm run server) y vuelve a intentar';
    if (!r.ok) return d.error || `No se pudo guardar la imagen (error ${r.status})`;
    imagenProyecto.accion = null;
    imagenProyecto.habia = accion !== 'quitar';
    return null;
  } catch {
    return 'Sin conexión: la imagen no se pudo subir';
  }
}

document.getElementById('formProject')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('editProjectId')?.value;
  const isEdit = Boolean(id);
  const btn = document.getElementById('btnSubmitProject');
  const errEl = document.getElementById('projectError');
  errEl.style.display = 'none';
  btn.disabled = true;

  const payload = {
    nombre: document.getElementById('projectNombre')?.value.trim(),
    descripcion: document.getElementById('projectDescripcion')?.value.trim(),
    url_simulador: document.getElementById('projectUrl')?.value.trim(),
    activo: document.getElementById('projectActivo')?.checked,
  };

  try {
    const url = isEdit ? `${API}/admin/proyectos/${id}` : `${API}/admin/proyectos`;
    const method = isEdit ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers: hdrs(), body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || 'Error al guardar proyecto';
      errEl.style.display = 'block';
    } else {
      // Portada: se sube (o se quita) ya con el id del proyecto
      const idGuardado = isEdit ? id : data.proyecto?.id;
      const errorImagen = idGuardado ? await aplicarImagenProyecto(idGuardado) : null;
      loadProjects();
      loadStats();
      // Aviso para la vista de un proyecto (?proyecto=ID): refresca título, estado y portada
      document.dispatchEvent(new CustomEvent('steam:proyecto-guardado', { detail: { id: idGuardado } }));
      if (errorImagen) {
        // El proyecto sí se guardó: el modal queda en modo edición para reintentar solo la imagen
        document.getElementById('editProjectId').value = idGuardado;
        document.getElementById('projectModalTitle').textContent = 'Editar Proyecto';
        errEl.textContent = `El proyecto se guardó, pero la imagen no: ${errorImagen}. Pulsa Guardar para reintentar.`;
        errEl.style.display = 'block';
      } else {
        document.getElementById('modalProjectForm')?.classList.remove('visible');
        showToast(isEdit ? 'Proyecto actualizado' : 'Proyecto creado con éxito');
      }
    }
  } catch (err) {
    errEl.textContent = 'Error de conexión';
    errEl.style.display = 'block';
  }
  btn.disabled = false;
});

/* ── REPORTE ESCOLAR Y EXPORTACIÓN CSV ── */
let reportData = [];
async function loadReport() {
  const tbody = document.getElementById('reportTableBody');
  if (!tbody) return;
  try {
    const res = await fetch(`${API}/maestro/alumnos`, { headers: hdrs() });
    const d = await res.json();
    if (!res.ok) throw new Error(res.status);
    reportData = d.alumnos || [];
    // La tabla (búsqueda, filtros, orden y datos escapados) la pinta scripts/panel-estadisticas.js;
    // aquí quedan los datos para exportar el CSV.
    avisarEstadisticas('steam:reporte', { alumnos: reportData });
  } catch (e) {
    avisarEstadisticas('steam:reporte', { error: true });
  }
}

document.getElementById('btnExportCSV')?.addEventListener('click', () => {
  if (!reportData.length) {
    showToast('No hay datos disponibles para exportar', 'red');
    return;
  }
  const headers = ['Nombre', 'Correo', 'Curso', 'Estado', 'Entregado', 'Fecha Entrega', 'Calificacion'];
  const rows = reportData.map(a => [
    `"${a.nombre_completo.replace(/"/g, '""')}"`,
    `"${a.email}"`,
    `"${a.curso}"`,
    `"${a.estado_general || ''}"`,
    `"${a.entregado_en ? 'Si' : 'No'}"`,
    `"${a.entregado_en ? new Date(a.entregado_en).toISOString() : ''}"`,
    `"${a.calificacion_final ?? ''}"`,
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `reporte_steam_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Reporte CSV descargado exitosamente');
});

/* ── AUDITORÍA Y ACTIVIDAD RECIENTE ── */
// Los nombres vienen de la base de datos: se escapan para que un nombre con HTML no se ejecute en la página.
const escActividad = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// La pestaña "Actividad y Logs" ahora la pinta scripts/panel-actividad.js; aquí queda la campana de notificaciones
// (y la tabla anterior solo si existiera #activityTableBody).
async function loadActivity() {
  const tbody = document.getElementById('activityTableBody');
  const notifList = document.getElementById('notifList');
  const typeFilter = document.getElementById('filterActivityType')?.value || '';

  try {
    const url = typeFilter ? `${API}/admin/actividad?limit=50&tipo=${encodeURIComponent(typeFilter)}` : `${API}/admin/actividad?limit=50`;
    const res = await fetch(url, { headers: hdrs() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();
    const items = d.actividad || [];

    if (tbody) {
      if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="table-empty">Sin eventos registrados aún.</td></tr>';
      } else {
        tbody.innerHTML = items.map(act => `
          <tr>
            <td class="cell-date">${fmtDateTime(act.creado_en)}</td>
            <td class="cell-name">${escActividad(act.usuario || 'Sistema')}</td>
            <td>${rolBadge(act.rol || 'admin')}</td>
            <td><strong>${escaparHtml((act.tipo_accion || '').replace(/_/g, ' '))}</strong></td>
            <td style="font-family:'DM Mono',monospace;font-size:11px;color:var(--text-muted);">${escaparHtml(JSON.stringify(act.detalle || {}))}</td>
          </tr>
        `).join('');
      }
    }

    if (notifList) {
      notifEventos = items;
      pintarNotificaciones();
    }
  } catch (err) {
    if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="table-empty">Error al cargar actividad.</td></tr>';
    if (notifList) notifList.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">No se pudo cargar la actividad.</div>';
  }
}

document.getElementById('filterActivityType')?.addEventListener('change', loadActivity);

/* ── Borrar avisos de la campana ──
   Solo se quitan de la campana de este usuario en este navegador (localStorage): el registro de auditoría
   (tabla registro_actividad y pestaña «Actividad y Logs») no se toca.
   Se guardan los id quitados uno a uno y, con «Borrar todo», la fecha del aviso más reciente: lo anterior
   a esa fecha ya no aparece y los avisos nuevos sí. */
let notifEventos = [];
const claveNotifOcultas = () => `notif_ocultas_admin_${me?.id ?? 'anon'}`;
function leerNotifOcultas() {
  try {
    const g = JSON.parse(localStorage.getItem(claveNotifOcultas())) || {};
    return { ids: Array.isArray(g.ids) ? g.ids.map(String) : [], hasta: g.hasta || null };
  } catch { return { ids: [], hasta: null }; }
}
function guardarNotifOcultas(o) {
  o.ids = o.ids.slice(-200);   // tope: no crece sin límite
  localStorage.setItem(claveNotifOcultas(), JSON.stringify(o));
}
function notifVisibles() {
  const o = leerNotifOcultas();
  const hasta = o.hasta ? new Date(o.hasta).getTime() : null;
  // El id llega como texto (BIGINT de PostgreSQL): se compara siempre como texto
  return notifEventos.filter(a => !o.ids.includes(String(a.id)) && !(hasta && new Date(a.creado_en).getTime() <= hasta));
}
function pintarNotificaciones() {
  const notifList = document.getElementById('notifList');
  if (!notifList) return;
  const visibles = notifVisibles();
  const badge = document.getElementById('notifBadge');
  if (badge) badge.style.display = visibles.length ? '' : 'none';
  const btnTodo = document.getElementById('btnClearNotif');
  if (btnTodo) btnTodo.hidden = !visibles.length;
  if (!visibles.length) {
    notifList.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">Sin notificaciones recientes</div>';
    return;
  }
  notifList.innerHTML = visibles.slice(0, 7).map(act => `
    <div class="notification-item">
      <span class="notification-dot"></span>
      <div class="notification-text">
        <strong>${escActividad(act.usuario || 'Usuario')}:</strong> ${escActividad((act.tipo_accion || '').replace(/_/g, ' '))}
        <div class="notification-time">${fmtDateTime(act.creado_en)}</div>
      </div>
      <button type="button" class="notification-borrar" data-id="${escActividad(act.id)}" title="Quitar este aviso" aria-label="Quitar este aviso">×</button>
    </div>
  `).join('');
}
// stopPropagation: al volver a pintar, el botón pulsado sale del DOM y el clic «de fuera» cerraría el popover
document.getElementById('notifList')?.addEventListener('click', e => {
  const btn = e.target.closest('.notification-borrar');
  if (!btn) return;
  e.stopPropagation();
  const o = leerNotifOcultas();
  o.ids.push(String(btn.dataset.id));
  guardarNotifOcultas(o);
  pintarNotificaciones();
});
document.getElementById('btnClearNotif')?.addEventListener('click', e => {
  e.stopPropagation();
  if (!notifEventos.length) return;
  const masReciente = notifEventos.reduce((m, a) => (new Date(a.creado_en) > new Date(m) ? a.creado_en : m), notifEventos[0].creado_en);
  guardarNotifOcultas({ ids: [], hasta: masReciente });
  pintarNotificaciones();
});

/* ── PERFIL DEL ADMINISTRADOR EN CONFIGURACIÓN ── */
async function loadAdminProfile() {
  const container = document.getElementById('adminProfileDetails');
  if (!container) return;
  try {
    const res = await fetch(`${API}/auth/me`, { headers: hdrs() });
    const d = await res.json();
    if (d.user) {
      container.innerHTML = `
        <div><strong>Nombre:</strong> ${escaparHtml(d.user.nombre_completo)}</div>
        <div><strong>Correo:</strong> ${escaparHtml(d.user.email)}</div>
        <div><strong>Rol:</strong> Administrador general</div>
        <div><strong>Cuenta creada:</strong> ${fmtDate(d.user.creado_en)}</div>
      `;
    }
  } catch (e) {
    container.textContent = 'No se pudo cargar el perfil.';
  }
}

/* ── CONTEXTO DE PROYECTO PUNTUAL (?proyecto=ID) ──
   Vista de un proyecto: encabezado (con portada), números animados, tabla de alumnos con buscador, filtros,
   orden y exportación CSV. Estilos: Css/proyecto-vista.css (+ proyecto-imagen.css para la portada). */
const parametroProyecto = new URLSearchParams(location.search).get('proyecto');
// Validación: solo un entero positivo (antes "1abc" se tomaba como 1)
const currentProyectoId = /^[1-9]\d{0,9}$/.test(parametroProyecto || '') ? Number(parametroProyecto) : NaN;

if (parametroProyecto !== null) {
  document.getElementById('general-section').style.display = 'none';
  document.getElementById('project-section').style.display = 'block';

  // Portada del proyecto de fondo en el encabezado azul. Se precarga: si la imagen no existe o no carga,
  // el encabezado se queda como estaba (sin hueco ni imagen rota).
  function pintarPortadaContexto(p) {
    const banner = document.getElementById('projectContextBanner');
    if (!banner) return;
    const url = urlImagenProyecto(p.id, p.imagen_v);
    const img = new Image();
    img.onload = () => {
      banner.style.setProperty('--portada', `url("${url}")`);
      // Capas de la portada (Css/proyecto-imagen.css): fondo desenfocado + foto nítida a la derecha
      for (const clase of ['portada-fondo', 'portada-foto']) {
        if (!banner.querySelector(`.${clase}`)) {
          const capa = document.createElement('div');
          capa.className = clase;
          capa.setAttribute('aria-hidden', 'true');
          banner.prepend(capa);
        }
      }
      banner.classList.add('con-portada');
    };
    img.src = url;
  }

  // ── Estado de la vista ──
  let pvAlumnos = [];
  let pvProyecto = null;
  let pvFiltro = '';
  let pvOrden = { campo: 'nombre', dir: 'asc' };
  const $pv = (id) => document.getElementById(id);
  const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Datos de cada alumno, validados ──
  const fechaValida = (iso) => { const t = new Date(iso).getTime(); return iso && !Number.isNaN(t) ? t : null; };
  // Avance: 100 si entregó; si no, según la fase de construcción guardada (máx. 90); 30 si solo guardó (misma regla que maestro.js)
  function avanceDe(a) {
    if (fechaValida(a.entregado_en)) return 100;
    const fase = Number(a.progreso?.buildPhase);
    if (Number.isFinite(fase) && fase > 0) return Math.min(90, Math.max(0, Math.round((fase / 4) * 100)));
    return fechaValida(a.ultimo_guardado) ? 30 : 0;
  }
  // Calificación válida: número entre 0 y 100; cualquier otro valor se trata como "sin calificar"
  function calificacionDe(a) {
    if (a.calificacion_final == null || a.calificacion_final === '') return null;
    const n = Number(a.calificacion_final);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
  }
  const RUTA_UI = {
    en_progreso: { texto: 'En progreso', clase: 'progreso' },
    completado: { texto: 'Completada', clase: 'completa' }, completada: { texto: 'Completada', clase: 'completa' },
    no_iniciado: { texto: 'Sin iniciar', clase: 'inicio' }, pendiente: { texto: 'Sin iniciar', clase: 'inicio' },
  };
  function rutaDe(a) {
    const clave = String(a.estado_general || 'en_progreso').toLowerCase();
    if (RUTA_UI[clave]) return RUTA_UI[clave];
    const texto = clave.replace(/_/g, ' ');
    return { texto: texto.charAt(0).toUpperCase() + texto.slice(1), clase: 'progreso' };
  }
  const colorCalif = (n) => n >= 90 ? '#2e915f' : n >= 70 ? '#3a70db' : n >= 60 ? '#c29540' : '#d45945';

  // ── Estados de la vista (cargando, vacío, error, enlace inválido) ──
  function filaEstado(icono, titulo, texto, boton = '') {
    $pv('projectTableBody').innerHTML = `<tr><td colspan="5"><div class="ud-vacio${icono === 'alerta' ? ' ud-error' : ''}">
      ${icono === 'alerta'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M19 8v6M22 11h-6"/></svg>'}
      <strong>${escHTML(titulo)}</strong><span>${escHTML(texto)}</span>${boton}</div></td></tr>`;
  }
  function vistaInvalida(titulo, texto) {
    $pv('projectContextTitle').textContent = titulo;
    $pv('projectContextDesc').textContent = texto;
    $pv('projectStats').hidden = true;
    document.querySelector('.pv-card .pv-toolbar').hidden = true;
    filaEstado('alerta', titulo, texto, '<a class="btn-page" href="PanelAdministrativo.html">Volver al panel</a>');
    $pv('projectTableInfo').textContent = '';
  }

  // ── Números animados ──
  function contar(el, final, { sufijo = '', decimales = 0 } = {}) {
    if (!el) return;
    if (final == null) { el.textContent = '—'; return; }
    if (sinMovimiento()) { el.textContent = final.toFixed(decimales) + sufijo; return; }
    const inicio = performance.now(), dur = 900;
    const paso = (t) => {
      const p = Math.min(1, (t - inicio) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = (final * e).toFixed(decimales) + sufijo;
      if (p < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
  function pintarStats() {
    const total = pvAlumnos.length;
    const entregas = pvAlumnos.filter(a => a._entregado).length;
    const califs = pvAlumnos.map(a => a._calif).filter(n => n != null);
    const promedio = califs.length ? califs.reduce((s, n) => s + n, 0) / califs.length : null;
    const avance = total ? pvAlumnos.reduce((s, a) => s + a._avance, 0) / total : 0;
    const pct = total ? Math.round((entregas / total) * 100) : 0;
    contar(document.querySelector('[data-stat="alumnos"]'), total);
    contar(document.querySelector('[data-stat="entregas"]'), entregas);
    contar(document.querySelector('[data-stat="promedio"]'), promedio, { decimales: promedio != null && promedio % 1 ? 1 : 0 });
    contar(document.querySelector('[data-stat="avance"]'), Math.round(avance), { sufijo: '%' });
    const anillo = document.querySelector('[data-anillo="entregas"]');
    anillo.style.setProperty('--pct', pct);
    anillo.querySelector('span').textContent = `${pct}%`;
    anillo.setAttribute('aria-label', `${pct}% de los alumnos entregó su casa`);
    document.querySelector('[data-barra="avance"]').style.width = `${Math.round(avance)}%`;
    document.querySelector('[data-stat="promedio"]').title = califs.length ? `Promedio de ${califs.length} calificación(es)` : 'Aún no hay calificaciones';
  }

  // ── Tabla ──
  const PV_FILTROS = {
    entregado: a => a._entregado,
    pendiente: a => !a._entregado,
    calificado: a => a._calif != null,
  };
  function compararPv(a, b) {
    const { campo, dir } = pvOrden;
    let r = 0;
    if (campo === 'avance') r = a._avance - b._avance;
    else if (campo === 'ruta') r = a._ruta.texto.localeCompare(b._ruta.texto, 'es');
    else if (campo === 'entrega') r = (a._entregado ?? -Infinity) - (b._entregado ?? -Infinity);
    else if (campo === 'calificacion') r = (a._calif ?? -1) - (b._calif ?? -1);
    if (r === 0 || campo === 'nombre') r = r || plano(a.nombre_completo).localeCompare(plano(b.nombre_completo), 'es');
    return dir === 'asc' ? r : -r;
  }
  function pvFiltrados() {
    const q = plano(($pv('projectSearch')?.value || '').trim()).slice(0, 80);
    return {
      q,
      lista: pvAlumnos
        .filter(a => !pvFiltro || PV_FILTROS[pvFiltro](a))
        .filter(a => !q || plano(a.nombre_completo).includes(q) || plano(a.email).includes(q))
        .sort(compararPv),
    };
  }
  function filaPv(a, q) {
    const nombre = a.nombre_completo || '(sin nombre)';
    const fechaEntrega = a._entregado ? new Date(a._entregado) : null;
    return `
      <tr class="pv-fila">
        <td>
          <div class="ud-persona">
            <span class="ud-avatar" style="--av:${colorAvatar(a.email || nombre)}" aria-hidden="true">${escHTML(iniciales(nombre))}</span>
            <span class="pv-alumno">
              <span class="cell-name">${resaltar(nombre, q)}</span>
              <span class="ud-correo pv-correo">
                <a href="mailto:${escHTML(a.email)}">${resaltar(a.email, q)}</a>
                <button type="button" class="ud-copiar" data-email="${escHTML(a.email)}" aria-label="Copiar correo de ${escHTML(nombre)}" title="Copiar correo"><i class="ic ic-copiar" aria-hidden="true"></i></button>
              </span>
            </span>
          </div>
        </td>
        <td>
          <div class="pv-avance" title="${a._avance}% de avance">
            <span class="pv-avance-barra"><i style="--v:${a._avance}%"></i></span>
            <b>${a._avance}%</b>
          </div>
        </td>
        <td><span class="pv-ruta pv-ruta-${a._ruta.clase}"><span class="badge-punto" aria-hidden="true"></span>${escHTML(a._ruta.texto)}</span></td>
        <td>${fechaEntrega
          ? `<span class="status-pill status-entregado" title="${escHTML(fechaEntrega.toLocaleString('es-MX', { dateStyle: 'full', timeStyle: 'short' }))}"><i class="ic ic-check" aria-hidden="true"></i> Entregado · ${escHTML(fmtDate(a.entregado_en))}</span>
             <small class="pv-hace">${escHTML(fechaRelativa(a.entregado_en))}</small>`
          : '<span class="status-pill status-pendiente"><i class="ic ic-reloj-arena" aria-hidden="true"></i> Pendiente</span>'}</td>
        <td>${a._calif != null
          ? `<span class="pv-calif" style="--cc:${colorCalif(a._calif)};--v:${a._calif}"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="pista" cx="18" cy="18" r="15"/><circle class="valor" cx="18" cy="18" r="15"/></svg><b>${a._calif}</b><small>/100</small></span>`
          : `<span class="pv-sin-calif" title="${a._entregado ? 'Entregó pero aún no tiene calificación' : 'Aún no entrega'}">${a._entregado ? 'Por calificar' : '—'}</span>`}</td>
      </tr>`;
  }
  function pintarTablaPv() {
    const tbody = $pv('projectTableBody');
    const { q, lista } = pvFiltrados();
    // Cuentas de los filtros
    document.querySelectorAll('#projectFilters [data-cuenta]').forEach(b => {
      const f = b.dataset.cuenta;
      b.textContent = f ? pvAlumnos.filter(PV_FILTROS[f]).length : pvAlumnos.length;
    });
    document.querySelectorAll('#projectFilters .pv-filtro').forEach(b => {
      const activo = b.dataset.filtro === pvFiltro;
      b.classList.toggle('activo', activo);
      b.setAttribute('aria-checked', String(activo));
    });
    document.querySelectorAll('.pv-tabla thead th[data-orden]').forEach(th => {
      const activo = th.dataset.orden === pvOrden.campo;
      th.classList.toggle('ordenado', activo);
      th.dataset.dir = activo ? pvOrden.dir : '';
      th.setAttribute('aria-sort', activo ? (pvOrden.dir === 'asc' ? 'ascending' : 'descending') : 'none');
    });
    if (!pvAlumnos.length) {
      filaEstado('vacio', 'Sin alumnos inscritos todavía', 'Cuando un alumno se inscriba en esta ruta de aprendizaje aparecerá aquí.');
    } else if (!lista.length) {
      filaEstado('vacio', 'Ningún alumno coincide', 'Prueba con otro nombre o cambia el filtro.', '<button type="button" class="btn-page" data-accion="pv-limpiar">Limpiar filtros</button>');
    } else {
      tbody.innerHTML = lista.map(a => filaPv(a, q)).join('');
      // Las barras y anillos crecen desde cero
      requestAnimationFrame(() => tbody.classList.add('pv-animar'));
    }
    $pv('projectTableInfo').textContent = pvAlumnos.length
      ? `Mostrando ${lista.length} de ${pvAlumnos.length} alumno${pvAlumnos.length === 1 ? '' : 's'}`
      : '';
    $pv('btnProjectContextCsv').disabled = !lista.length;
  }

  // ── Exportar CSV (lo que se ve: con filtros y orden) ──
  function celdaCsv(v) {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;   // evita fórmulas al abrir el archivo en Excel
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function exportarCsvPv() {
    const { lista } = pvFiltrados();
    if (!lista.length) { showToast('No hay alumnos para exportar', 'red'); return; }
    const filas = [['Nombre', 'Correo', 'Avance (%)', 'Estado de ruta', 'Entregado', 'Calificación']]
      .concat(lista.map(a => [a.nombre_completo, a.email, a._avance, a._ruta.texto, a._entregado ? fmtDate(a.entregado_en) : 'Pendiente', a._calif ?? '']));
    const csv = '﻿' + filas.map(f => f.map(celdaCsv).join(',')).join('\r\n');
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const nombre = plano(pvProyecto?.nombre || `proyecto-${currentProyectoId}`).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'proyecto';
    enlace.download = `${nombre}-alumnos.csv`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
    showToast(`CSV con ${lista.length} alumno${lista.length === 1 ? '' : 's'} descargado`, 'green');
  }

  // ── Eventos ──
  let esperaBusquedaPv = 0;
  $pv('projectSearch')?.addEventListener('input', () => { clearTimeout(esperaBusquedaPv); esperaBusquedaPv = setTimeout(pintarTablaPv, 120); });
  $pv('projectSearch')?.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ''; pintarTablaPv(); } });
  $pv('projectFilters')?.addEventListener('click', e => {
    const b = e.target.closest('.pv-filtro');
    if (!b) return;
    pvFiltro = PV_FILTROS[b.dataset.filtro] ? b.dataset.filtro : '';
    pintarTablaPv();
  });
  document.querySelector('.pv-tabla thead')?.addEventListener('click', e => {
    const th = e.target.closest('th[data-orden]');
    if (!th) return;
    const campo = th.dataset.orden;
    pvOrden = pvOrden.campo === campo ? { campo, dir: pvOrden.dir === 'asc' ? 'desc' : 'asc' } : { campo, dir: campo === 'nombre' || campo === 'ruta' ? 'asc' : 'desc' };
    pintarTablaPv();
  });
  $pv('projectTableBody')?.addEventListener('click', async e => {
    const accion = e.target.closest('[data-accion]')?.dataset.accion;
    if (accion === 'pv-limpiar') { $pv('projectSearch').value = ''; pvFiltro = ''; pintarTablaPv(); return; }
    if (accion === 'pv-reintentar') { loadProjectContext(); return; }
    const copiar = e.target.closest('.ud-copiar');
    if (!copiar) return;
    try {
      await navigator.clipboard.writeText(copiar.dataset.email);
      copiar.classList.add('copiado');
      setTimeout(() => copiar.classList.remove('copiado'), 1400);
      showToast('Correo copiado al portapapeles', 'green');
    } catch { showToast('No se pudo copiar el correo', 'red'); }
  });
  $pv('btnProjectContextCsv')?.addEventListener('click', exportarCsvPv);
  $pv('btnProjectContextEdit')?.addEventListener('click', () => { if (pvProyecto) window.openEditProject(pvProyecto.id); });
  // Al guardar el proyecto desde el modal, la vista se actualiza (título, estado, portada)
  document.addEventListener('steam:proyecto-guardado', () => {
    if ($pv('project-section').style.display !== 'none') loadProjectContext();
  });
  // La foto de la portada se mueve un poco con el puntero (paralaje)
  const bannerPv = $pv('projectContextBanner');
  bannerPv?.addEventListener('pointermove', e => {
    if (sinMovimiento() || !bannerPv.classList.contains('con-portada')) return;
    const r = bannerPv.getBoundingClientRect();
    bannerPv.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5).toFixed(3));
    bannerPv.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5).toFixed(3));
  });
  bannerPv?.addEventListener('pointerleave', () => { bannerPv.style.setProperty('--px', 0); bannerPv.style.setProperty('--py', 0); });

  async function obtenerJson(url) {
    const r = await fetch(url, { headers: hdrs() });
    if (r.status === 401) { location.replace('index.html'); throw new Error('Sesión vencida'); }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  async function loadProjectContext() {
    // Validación del enlace antes de pedir nada
    if (!Number.isInteger(currentProyectoId)) {
      vistaInvalida('Enlace de proyecto no válido', `"${String(parametroProyecto).slice(0, 30)}" no es un número de proyecto. Vuelve al panel y elige uno de la lista.`);
      return;
    }
    $pv('projectTableBody').innerHTML = filaEsqueleto();
    $pv('projectTableBody').classList.remove('pv-animar');
    try {
      const [cursosData, alumnosData, proyectosData] = await Promise.all([
        obtenerJson(`${API}/maestro/cursos`),
        obtenerJson(`${API}/maestro/alumnos`),
        obtenerJson(`${API}/admin/proyectos`).catch(() => null),   // solo para portada y estado: opcional
      ]);

      pvProyecto = (proyectosData?.proyectos || []).find(p => Number(p.id) === currentProyectoId) || null;
      const curso = (cursosData.cursos || []).find(c => Number(c.id) === currentProyectoId) || null;
      if (!pvProyecto && !curso) {
        vistaInvalida('Proyecto no encontrado', `No existe un proyecto con el número ${currentProyectoId}. Puede que se haya eliminado.`);
        return;
      }

      // Encabezado
      const titulo = pvProyecto?.nombre || curso?.titulo || `Proyecto ${currentProyectoId}`;
      document.title = `${titulo} · Panel Administrativo · STEAM`;
      $pv('projectContextTitle').textContent = titulo;
      $pv('projectContextMiga').textContent = titulo;
      $pv('projectContextId').textContent = `Proyecto STEAM #${currentProyectoId}`;
      $pv('projectContextDesc').textContent = pvProyecto?.descripcion || curso?.descripcion || 'Seguimiento de estudiantes inscritos en esta ruta de aprendizaje.';
      const estado = $pv('projectContextEstado');
      if (pvProyecto) {
        estado.hidden = false;
        estado.textContent = pvProyecto.activo === false ? 'Inactivo' : 'Activo · visible para alumnos';
        estado.classList.toggle('inactivo', pvProyecto.activo === false);
        // El modal de edición trabaja sobre allProjects
        allProjects = proyectosData.proyectos;
        $pv('btnProjectContextEdit').hidden = false;
      }
      if (pvProyecto?.imagen_v) pintarPortadaContexto(pvProyecto);
      else $pv('projectContextBanner')?.classList.remove('con-portada');   // se quitó la portada

      // Alumnos (sin repetir y con datos validados)
      const vistos = new Set();
      pvAlumnos = (alumnosData.alumnos || [])
        .filter(a => curso && a && a.curso === curso.titulo && typeof a.email === 'string')
        .filter(a => !vistos.has(a.id) && vistos.add(a.id))
        .map(a => ({ ...a, _avance: avanceDe(a), _calif: calificacionDe(a), _ruta: rutaDe(a), _entregado: fechaValida(a.entregado_en) }));

      pintarStats();
      pintarTablaPv();
    } catch (e) {
      console.error('Error cargando el proyecto:', e);
      filaEstado('alerta', 'No se pudieron cargar los datos del proyecto', 'Revisa tu conexión o que el servidor esté encendido.',
        '<button type="button" class="btn-page" data-accion="pv-reintentar">Reintentar</button>');
      $pv('projectTableInfo').textContent = '';
    }
  }

  // ── Salir del proyecto hacia el panel general ──
  // Antes el menú lateral cambiaba de pestaña "por detrás" (la sección general estaba oculta) y parecía no
  // funcionar. Ahora cualquier navegación (menú, migas, buscador Ctrl K, tarjetas) sale de la vista del
  // proyecto y abre la sección pedida, sin recargar la página.
  const cambiarPestanaBase = window.switchTab;
  let generalCargado = false;
  function salirDelProyecto(tabId = 'tab-resumen') {
    $pv('project-section').style.display = 'none';
    $pv('general-section').style.display = '';
    history.pushState({ general: true }, '', `PanelAdministrativo.html#${tabId}`);
    document.title = 'Panel Administrativo · STEAM';
    window.switchTab = cambiarPestanaBase;
    if (!generalCargado) { generalCargado = true; cargarPanelGeneral(); }
    cambiarPestanaBase(tabId);
    window.scrollTo({ top: 0, behavior: sinMovimiento() ? 'auto' : 'smooth' });
  }
  window.switchTab = (tabId) => salirDelProyecto(tabId);
  // Miga "← Proyectos": regresa a la lista de proyectos (no al Inicio del panel)
  document.querySelector('.pv-volver')?.addEventListener('click', e => { e.preventDefault(); salirDelProyecto('tab-proyectos'); });
  // Botón "Atrás" del navegador después de salir: vuelve a la vista del proyecto
  window.addEventListener('popstate', () => {
    if (new URLSearchParams(location.search).has('proyecto')) location.reload();
  });
  // En el menú, dentro de un proyecto se marca "Proyectos" (antes quedaba marcado "Inicio")
  document.querySelectorAll('.classroom-sidebar .nav-item-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === 'tab-proyectos'));

  loadProjectContext();
  loadActivity(); // la campana también vive en la vista del proyecto (antes se quedaba en «Cargando actividad…»)
} else {
  cargarPanelGeneral();
  // Enlace directo a una pestaña: PanelAdministrativo.html#tab-usuarios (o #proyectos); también si cambia el #
  const abrirPestanaDelHash = () => {
    const pestana = location.hash === '#proyectos' ? 'tab-proyectos' : location.hash.slice(1);
    if (/^tab-[a-z-]+$/.test(pestana) && document.getElementById(pestana)?.classList.contains('dash-view')) {
      window.switchTab(pestana);
    }
  };
  abrirPestanaDelHash();
  window.addEventListener('hashchange', abrirPestanaDelHash);
}

function cargarPanelGeneral() {
  loadStats();
  loadUsers();
  loadProjects();
  loadReport();
  loadActivity();
  loadAdminProfile();
}