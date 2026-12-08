import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

const token = localStorage.getItem('token');
if (!token) window.location.href = 'index.html';

const headers = {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${token}`,
};

let payload = null;
try {
  payload = STEAMSeguridad.decodificarJwt(token);      // UTF-8 + base64url (Bug 18)
  if (!payload) throw new Error('Token inválido');
} catch (e) {
  window.location.href = 'index.html';
}

if (payload?.rol_nombre !== 'alumno') {
  if (payload?.rol_nombre === 'maestro') window.location.href = 'maestro.html';
  else if (payload?.rol_nombre === 'admin') window.location.href = 'PanelAdministrativo.html';
}

// Iniciales y usuario
// Bug 21: sin nombre_completo en el token se muestra «Usuario», nunca «undefined».
const nombreAlumno = STEAMSeguridad.nombreVisible(payload?.nombre_completo);
const userInitials = STEAMSeguridad.nombreVisible(payload?.nombre_completo, '') ? nombreAlumno.split(/\s+/).map(n => n[0]).slice(0, 2).join('').toUpperCase() : 'A';
const sidebarAvatar = document.getElementById('sidebarAvatar');
if (sidebarAvatar) sidebarAvatar.textContent = userInitials;
const topbarAvatar = document.getElementById('topbarAvatar');
if (topbarAvatar) topbarAvatar.textContent = userInitials;

const topbarUserName = document.getElementById('topbarUserName');
if (topbarUserName) topbarUserName.textContent = STEAMSeguridad.nombreVisible(payload?.nombre_completo, 'Alumno');

const sidebarUserLearn = document.getElementById('sidebar-user-learn');
if (sidebarUserLearn) {
  sidebarUserLearn.innerHTML = `<strong style="color:var(--text-dark);display:block">${escaparHtml(nombreAlumno)}</strong>Alumno STEAM`;
}

const saludo = document.getElementById('saludo');
if (saludo) {
  saludo.textContent = `¡Hola, ${nombreAlumno.split(/\s+/)[0]}!`;
}

// Logout (el botón del sidebar y el de Ajustes hacen lo mismo)
async function pedirCerrarSesion() {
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
}
for (const id of ['btn-logout', 'btnAjustesLogout']) {
  const boton = document.getElementById(id);
  if (boton) boton.addEventListener('click', pedirCerrarSesion);
}

// Helpers
const esc = escaparHtml; // escaparHtml viene de /seguridad.js (módulo común de la plataforma)
const fecha = f => f ? new Date(f).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const EXAMEN = { no_iniciado: 'Sin iniciar', en_progreso: 'En progreso', entregado: 'Entregado' };
const ACCION = {
  login: 'Inicio de sesión',
  entrega_casa: 'Entrega del examen',
  reinicio_casa: 'Reinicio de la casa',
  pregunta_creada: 'Pregunta publicada',
  registro_google: 'Cuenta vinculada con Google',
};

/* ── NAVEGACIÓN ENTRE TABS ── */
window.switchTab = function (tabId) {
  document.querySelectorAll('.dash-view').forEach(view => view.classList.remove('active'));
  const target = document.getElementById(tabId);
  if (target) target.classList.add('active');

  document.querySelectorAll('.classroom-sidebar .nav-item-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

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

// alumno.html?tab=ajustes abre Ajustes directamente (enlace «Ajustes» de learn, mis-calificaciones y cuestionario)
if (new URLSearchParams(location.search).get('tab') === 'ajustes') window.switchTab('tab-ajustes');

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

// Notificaciones popover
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

// Bug 29: con 5 s de espera máxima (seguridad.js). Un error HTTP sigue siendo Error('<status>'), p. ej. '401'.
const get = url => STEAMSeguridad.cargarJson(url, { headers });

/* ── CHARTS INSTANCES ── */
let chartProgresoInstance = null;
let chartObjetivosInstance = null;

function renderStudentCharts(proyectos, calificaciones, objetivos) {
  // 1. Chart Estado de proyectos (Doughnut)
  const ctxProg = document.getElementById('chartAlumnoEstado')?.getContext('2d');
  if (ctxProg) {
    const entregados = proyectos.filter(p => p.examen === 'entregado').length;
    const enProgreso = proyectos.filter(p => p.examen === 'en_progreso').length;
    const sinIniciar = Math.max(proyectos.length - entregados - enProgreso, 0);

    if (chartProgresoInstance) chartProgresoInstance.destroy();
    chartProgresoInstance = new Chart(ctxProg, {
      type: 'doughnut',
      data: {
        labels: ['Entregados', 'En curso', 'Sin iniciar'],
        datasets: [{
          data: [entregados, enProgreso, sinIniciar || 1],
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

  // 2. Chart Objetivos de Construcción (Bar)
  const ctxObj = document.getElementById('chartAlumnoObjetivos')?.getContext('2d');
  if (ctxObj) {
    const objs = objetivos || [
      { label: 'Paredes', actual: 0, requerido: 5 },
      { label: 'Puertas', actual: 0, requerido: 2 },
      { label: 'Ventanas', actual: 0, requerido: 3 },
    ];

    if (chartObjetivosInstance) chartObjetivosInstance.destroy();
    chartObjetivosInstance = new Chart(ctxObj, {
      type: 'bar',
      data: {
        labels: objs.map(o => o.label),
        datasets: [
          {
            label: 'Elementos colocados',
            data: objs.map(o => o.actual),
            backgroundColor: '#234e40',
            borderRadius: 6,
          },
          {
            label: 'Meta requerida',
            data: objs.map(o => o.requerido),
            backgroundColor: 'rgba(35, 78, 64, 0.15)',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, grid: { color: 'rgba(35, 78, 64, 0.06)' }, ticks: { precision: 0 } },
          x: { grid: { display: false } },
        },
      },
    });
  }
}

/* ── CARGAR DASHBOARD ── */
const pid = parseInt(new URLSearchParams(location.search).get('proyecto'), 10);

/* ── Bug 29: si algo no carga (red caída, servidor lento o fallo) nada se queda en «Cargando…»: se avisa y se puede reintentar ── */
const TARJETAS_HERRAMIENTAS = ['badgeEntrega', 'badgeCalif', 'badgeCuestionario'];     // Examen Final · Mis Calificaciones · Foro
const ZONAS_CARGANDO = ['alumnoProyectosCards', 'calificacionesTableBody', 'alumnoActividadTableBody', 'notifList'];
const antesDelError = new Map();       // lo que había en cada zona (el «Cargando…»), para restaurarlo al reintentar

function pintarBadge(id, texto, clase) {
  const el = document.getElementById(id);
  if (el) { el.textContent = texto; el.className = 'status-pill ' + clase; }
}

function mostrarErrorCarga(soloCalificaciones) {
  const guardar = el => { if (!antesDelError.has(el)) antesDelError.set(el, { html: el.innerHTML, clase: el.className }); };
  for (const id of soloCalificaciones ? ['badgeCalif'] : TARJETAS_HERRAMIENTAS) {
    const el = document.getElementById(id);
    if (el) { guardar(el); pintarBadge(id, 'No se pudo cargar', 'status-pendiente'); }
  }
  for (const id of soloCalificaciones ? ['calificacionesTableBody'] : ZONAS_CARGANDO) {
    const el = document.getElementById(id);
    if (!el || (!soloCalificaciones && !el.textContent.includes('Cargando'))) continue;
    guardar(el);
    el.innerHTML = el.tagName === 'TBODY'
      ? `<tr><td colspan="4" class="table-empty">${id === 'calificacionesTableBody' ? 'No se pudieron cargar las calificaciones.' : 'No se pudo cargar.'}</td></tr>`
      : '<div class="table-empty" style="grid-column: 1/-1;">No se pudo cargar.</div>';
  }
  const aviso = document.getElementById('dashError');
  if (aviso) aviso.hidden = false;
}

document.getElementById('btnReintentarDash')?.addEventListener('click', () => {
  document.getElementById('dashError').hidden = true;
  antesDelError.forEach((previo, el) => { el.innerHTML = previo.html; el.className = previo.clase; });   // vuelve el «Cargando…»
  antesDelError.clear();
  inicializarDashboard();
});

async function inicializarDashboard() {
  try {
    let califsFallo = false;           // las calificaciones no frenan el panel, pero si fallan se dice (no «Aún no tienes calificaciones»)
    const califsPromise = get('/api/alumno/calificaciones').then(d => d.calificaciones || []).catch(err => { califsFallo = !(err && err.message === '401'); return []; });

    if (Number.isInteger(pid)) {
      // ── MODO PROYECTO ESPECÍFICO (?proyecto=ID) ──
      const navVolver = document.getElementById('navVolverProyecto');
      if (navVolver) navVolver.style.display = 'block';

      const [d, califs] = await Promise.all([
        get(`/api/alumno/proyectos/${pid}/dashboard`),
        califsPromise,
      ]);

      if (saludo) saludo.textContent = d.proyecto.nombre;
      const subtitulo = document.getElementById('subtitulo');
      if (subtitulo) subtitulo.textContent = d.proyecto.descripcion || 'Progreso y entregas en este proyecto STEAM';

      // Actualizar tarjetas de KPI
      document.getElementById('statAlumnoProyectos').textContent = '1';
      document.getElementById('statAlumnoObjetivos').textContent = `${d.progreso.objetivos_completos}/${d.progreso.objetivos_total}`;
      document.getElementById('statAlumnoEstadoExamen').textContent = EXAMEN[d.examen.estado] || 'Sin iniciar';

      const miCalif = califs.find(c => c.ruta === d.proyecto.nombre && c.calificacion_final != null);
      document.getElementById('statAlumnoCalif').textContent = miCalif ? `${parseFloat(miCalif.calificacion_final)}/100` : (d.examen.estado === 'entregado' ? 'En revisión' : 'Pendiente');

      // Badges
      const badgeEntrega = document.getElementById('badgeEntrega');
      const badgeCuestionario = document.getElementById('badgeCuestionario');
      const badgeCalif = document.getElementById('badgeCalif');

      if (d.examen.estado === 'entregado') {
        if (badgeEntrega) {
          badgeEntrega.textContent = 'Entregado';
          badgeEntrega.className = 'status-pill status-entregado';
        }
        if (badgeCuestionario) {
          badgeCuestionario.textContent = 'Disponible';
          badgeCuestionario.className = 'status-pill status-entregado';
        }
      } else {
        if (badgeEntrega) {
          badgeEntrega.textContent = 'Sin entregar';
          badgeEntrega.className = 'status-pill status-pendiente';
        }
        if (badgeCuestionario) {
          badgeCuestionario.textContent = 'Entrega para desbloquear';
          badgeCuestionario.className = 'status-pill status-pendiente';
        }
      }

      if (badgeCalif) {
        if (miCalif) {
          badgeCalif.textContent = `${parseFloat(miCalif.calificacion_final)}/100`;
          badgeCalif.className = 'status-pill status-entregado';
        } else if (d.examen.estado === 'entregado') {
          badgeCalif.textContent = 'Por calificar';
          badgeCalif.className = 'status-pill status-progreso';
        } else {
          badgeCalif.textContent = 'Pendiente';
          badgeCalif.className = 'status-pill status-pendiente';
        }
      }

      // Renderizar objetivos en la pestaña Pendientes
      const objetivosContainer = document.getElementById('objetivosListaContainer');
      if (objetivosContainer && d.objetivos) {
        objetivosContainer.innerHTML = d.objetivos.map(o => `
          <div class="dx-row ${o.completo ? 'ok' : ''}" style="padding:12px 0;">
            <div>
              <strong style="display:block;font-size:14px;">${esc(o.label)}</strong>
              <small style="color:var(--text-light);">${o.completo ? '¡Objetivo completado!' : `Se requieren ${escaparHtml(o.requerido)} elementos colocados`}</small>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="status-pill ${o.completo ? 'status-entregado' : 'status-pendiente'}">${escaparHtml(o.actual)}/${escaparHtml(o.requerido)}</span>
            </div>
          </div>
        `).join('');
      }

      // Renderizar calificaciones del proyecto
      renderCalificacionesTabla(califs.filter(c => c.ruta === d.proyecto.nombre));

      // Renderizar actividad
      renderActividadAlumno(d.actividad.eventos || []);

      // Gráficas
      renderStudentCharts([{ id: d.proyecto.id, examen: d.examen.estado }], califs, d.objetivos);
    } else {
      // ── MODO DASHBOARD GENERAL ──
      const [d, califs] = await Promise.all([
        get('/api/alumno/dashboard'),
        califsPromise,
      ]);

      // KPIs
      document.getElementById('statAlumnoProyectos').textContent = d.resumen.total;
      document.getElementById('statAlumnoObjetivos').textContent = `${d.resumen.completados}/${d.resumen.total}`;
      document.getElementById('statAlumnoEstadoExamen').textContent = d.resumen.completados > 0 ? `${d.resumen.completados} entregados` : 'En progreso';

      const primeraNota = califs.find(c => c.calificacion_final != null);
      document.getElementById('statAlumnoCalif').textContent = primeraNota ? `${parseFloat(primeraNota.calificacion_final)}/100` : 'Pendiente';

      // Tarjetas «Herramientas»: sin proyecto elegido resumen todos los proyectos (antes se quedaban en «Cargando…» para siempre)
      const entregados = d.resumen.completados;
      pintarBadge('badgeEntrega', entregados > 0 ? `${entregados} entregado${entregados === 1 ? '' : 's'}` : 'Sin entregar', entregados > 0 ? 'status-entregado' : 'status-pendiente');
      pintarBadge('badgeCuestionario', entregados > 0 ? 'Disponible' : 'Entrega para desbloquear', entregados > 0 ? 'status-entregado' : 'status-pendiente');
      pintarBadge('badgeCalif', primeraNota ? `${parseFloat(primeraNota.calificacion_final)}/100` : (entregados > 0 ? 'Por calificar' : 'Pendiente'),
        primeraNota ? 'status-entregado' : (entregados > 0 ? 'status-progreso' : 'status-pendiente'));

      // Renderizar lista de proyectos
      renderProyectosAlumno(d.proyectos || []);

      // Renderizar calificaciones
      renderCalificacionesTabla(califs);

      // Renderizar actividad
      renderActividadAlumno(d.actividad || []);

      // Gráficas
      renderStudentCharts(d.proyectos || [], califs, null);
    }

    if (califsFallo) mostrarErrorCarga(true);
  } catch (err) {
    console.error('Error inicializando dashboard alumno:', err);
    if (err && err.message === '401') {
      // Sesión vencida: seguridad.js ya borró la sesión y redirige; las tarjetas no se quedan en «Cargando…»
      for (const id of ['badgeEntrega', 'badgeCalif', 'badgeCuestionario']) {
        const el = document.getElementById(id);
        if (el) { el.textContent = STEAMSeguridad.MENSAJE_SESION_VENCIDA; el.className = 'status-pill status-pendiente'; }
      }
    } else {
      mostrarErrorCarga(false);        // red caída, servidor lento (5 s) o error del servidor: «No se pudo cargar. Reintentar»
    }
  }
}

function renderProyectosAlumno(proyectos) {
  const container = document.getElementById('alumnoProyectosCards');
  if (!container) return;

  if (!proyectos.length) {
    container.innerHTML = `
      <div class="empty-state-box" style="grid-column: 1/-1;">
        <div class="empty-state-icon">📚</div>
        <h4 class="empty-state-title">Aún no estás inscrito en ningún proyecto</h4>
        <p class="empty-state-desc">Explora el catálogo de proyectos o solicita a tu docente que te asigne a un curso.</p>
        <a href="proyectos.html" class="btn-classroom-dark">Explorar Proyectos →</a>
      </div>
    `;
    return;
  }

  container.innerHTML = proyectos.map((p, idx) => {
    const themes = ['theme-green', 'theme-blue', 'theme-orange', 'theme-purple'];
    const theme = themes[idx % themes.length];
    const pct = p.objetivos_total ? Math.round((p.objetivos_completos / p.objetivos_total) * 100) : (p.examen === 'entregado' ? 100 : 25);

    return `
      <div class="course-card-item">
        <div class="course-card-banner ${theme}">
          <div class="course-banner-top">
            <span class="course-category-tag">Proyecto STEAM</span>
            <span class="course-status-badge ${p.examen === 'entregado' ? 'completado' : ''}">${escaparHtml(EXAMEN[p.examen] || 'En curso')}</span>
          </div>
          <h3 class="course-card-title">${esc(p.nombre)}</h3>
        </div>
        <div class="course-card-body">
          <p class="course-desc">${esc(p.descripcion || 'Diseña una vivienda y da vida a tus ideas en un entorno 3D sustentable.')}</p>
          <div class="course-progress-block">
            <div class="course-progress-label">
              <span>Progreso de construcción</span>
              <span>${pct}%</span>
            </div>
            <div class="course-progress-bar">
              <div class="course-progress-fill" style="width:${pct}%;"></div>
            </div>
          </div>
          <div class="course-card-footer">
            <span class="course-meta-text">${p.ultimo_guardado ? `Guardado: ${new Date(p.ultimo_guardado).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}` : 'Sin guardar'}</span>
            <div style="display:flex;gap:8px;">
              <a href="alumno.html?proyecto=${encodeURIComponent(p.id)}" class="btn-card-action">Detalles →</a>
              <a href="learn.html?proyecto=${encodeURIComponent(p.id)}" class="btn-classroom-primary" style="padding:4px 10px;font-size:11px;">Entrar</a>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderCalificacionesTabla(calificaciones) {
  const tbody = document.getElementById('calificacionesTableBody');
  if (!tbody) return;

  if (!calificaciones.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="table-empty">Aún no tienes calificaciones registradas. Completa y entrega tu examen para recibir evaluación.</td></tr>';
    return;
  }

  tbody.innerHTML = calificaciones.map(c => `
    <tr>
      <td class="cell-name">${esc(c.practica)}</td>
      <td><span class="curso-pill">${esc(c.ruta)}</span></td>
      <td>${fecha(c.fecha_realizacion)}</td>
      <td>
        ${c.calificacion_final != null
          ? `<strong style="color:#16a34a;font-size:14px;">${parseFloat(c.calificacion_final)}/100</strong>`
          : '<span class="status-pill status-pendiente">Pendiente de revisión</span>'}
      </td>
    </tr>
  `).join('');
}

function renderActividadAlumno(eventos) {
  const tbody = document.getElementById('alumnoActividadTableBody');
  const notifList = document.getElementById('notifList');

  if (tbody) {
    if (!eventos.length) {
      tbody.innerHTML = '<tr><td colspan="3" class="table-empty">Sin actividad registrada todavía.</td></tr>';
    } else {
      tbody.innerHTML = eventos.map(e => `
        <tr>
          <td class="cell-date">${fecha(e.creado_en)}</td>
          <td class="cell-name"><strong>${esc(ACCION[e.tipo_accion] || e.tipo_accion)}</strong></td>
          <td style="font-size:12px;color:var(--text-light);">Acción registrada en la plataforma</td>
        </tr>
      `).join('');
    }
  }

  if (notifList) {
    if (!eventos.length) {
      notifList.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">Sin notificaciones recientes</div>';
    } else {
      notifList.innerHTML = eventos.slice(0, 5).map(e => `
        <div class="notification-item">
          <span class="notification-dot"></span>
          <div class="notification-text">
            <strong>${esc(ACCION[e.tipo_accion] || e.tipo_accion)}</strong>
            <div class="notification-time">${fecha(e.creado_en)}</div>
          </div>
        </div>
      `).join('');
    }
  }
}

async function cargarPerfilAlumno() {
  const container = document.getElementById('alumnoProfileDetails');
  if (!container) return;
  try {
    const res = await get('/api/auth/me');
    if (res.user) {
      container.innerHTML = `
        <div><strong>Nombre completo:</strong> ${esc(res.user.nombre_completo)}</div>
        <div><strong>Correo:</strong> ${esc(res.user.email)}</div>
        <div><strong>Rol educativo:</strong> Alumno activo</div>
        <div><strong>Edad:</strong> ${esc(res.user.edad ?? 'No especificada')}</div>
        <div><strong>Género:</strong> ${esc(res.user.genero || 'No especificado')}</div>
        <div><strong>Carrera / Especialidad:</strong> ${esc(res.user.carrera || 'No especificada')}</div>
        <div><strong>Compartir mis datos con docentes:</strong> ${res.user.autoriza_compartir_datos === true ? 'Autorizado' : res.user.autoriza_compartir_datos === false ? 'No autorizado' : 'Sin decidir'}</div>
        <div><strong>Fecha de registro:</strong> ${new Date(res.user.creado_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
        <div style="margin-top:14px;"><button type="button" class="btn-classroom-ghost" onclick="window.switchTab('tab-ajustes')">Editar mis datos en Ajustes</button></div>
      `;
    }
  } catch (e) {
    container.textContent = 'No se pudo cargar la información del perfil.';
  }
}


/* ── AJUSTES DEL PERFIL (Bug 12) ──────────────────────────────────────────────────────────────────────────────────
   Editar nombre, edad, género, carrera y consentimiento (PUT /api/auth/me) y cambiar la contraseña (PUT /api/auth/password).
   Los datos se cargan aparte del dashboard: si el dashboard falla, Ajustes sigue funcionando. */
const aj = id => document.getElementById(id);
const MENSAJE_SIN_RED = 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.';
const ESPERA_AJUSTES_MS = 15000;

function ajMensaje(el, texto, tipo) {
  if (!el) return;
  el.textContent = texto || '';
  el.className = 'aj-msg' + (tipo ? ' ' + tipo : '');
}

function rellenarAjustes(u) {
  aj('ajNombre').value = u.nombre_completo || '';
  aj('ajCorreo').textContent = u.email || '—';
  aj('ajEdad').value = u.edad ?? '';
  aj('ajGenero').value = u.genero || '';
  const selCarrera = aj('ajCarrera');
  const otra = aj('ajCarreraOtra');
  const conocidas = [...selCarrera.options].map(o => o.value).filter(v => v && v !== 'otra');
  const carrera = u.carrera || '';
  if (carrera && conocidas.includes(carrera)) { selCarrera.value = carrera; otra.style.display = 'none'; otra.value = ''; }
  else if (carrera) { selCarrera.value = 'otra'; otra.style.display = 'block'; otra.value = carrera; }
  else { selCarrera.value = ''; otra.style.display = 'none'; otra.value = ''; }
  aj('ajConsentimiento').checked = u.autoriza_compartir_datos === true;
}

// Tras guardar el nombre: sidebar, barra superior, saludo e iniciales se ponen al día sin recargar.
function pintarNombreNuevo(nombre) {
  const visible = STEAMSeguridad.nombreVisible(nombre);
  const iniciales = visible.split(/\s+/).map(n => n[0]).slice(0, 2).join('').toUpperCase() || 'A';
  for (const id of ['sidebarAvatar', 'topbarAvatar']) { const el = aj(id); if (el) el.textContent = iniciales; }
  const barra = aj('topbarUserName');
  if (barra) barra.textContent = STEAMSeguridad.nombreVisible(nombre, 'Alumno');
  const lateral = aj('sidebar-user-learn');
  if (lateral) lateral.innerHTML = `<strong style="color:var(--text-dark);display:block">${escaparHtml(visible)}</strong>Alumno STEAM`;
  const hola = aj('saludo');
  if (hola) hola.textContent = `¡Hola, ${visible.split(/\s+/)[0]}!`;
}

/** PUT con JSON y tiempo máximo. Devuelve { ok, datos }; si no hay respuesta (red caída o más de 15 s) lanza. */
async function enviarAjuste(url, cuerpo) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), ESPERA_AJUSTES_MS);
  try {
    const res = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(cuerpo), signal: control.signal });
    const datos = await res.json().catch(() => ({}));
    return { ok: res.ok, datos };
  } finally {
    clearTimeout(temporizador);
  }
}

async function cargarAjustes() {
  try {
    const res = await get('/api/auth/me');
    if (res.user) rellenarAjustes(res.user);
  } catch (e) {
    if (e && e.message === '401') return;            // sesión vencida: seguridad.js ya redirige
    ajMensaje(aj('ajPerfilMsg'), 'No se pudieron cargar tus datos. Recarga la página para intentarlo de nuevo.', 'error');
  }
}

const selCarreraAjustes = aj('ajCarrera');
if (selCarreraAjustes) {
  selCarreraAjustes.addEventListener('change', () => {
    const otra = selCarreraAjustes.value === 'otra';
    aj('ajCarreraOtra').style.display = otra ? 'block' : 'none';
    if (otra) aj('ajCarreraOtra').focus();
  });
}

let guardandoPerfil = false;
const formPerfil = aj('formAjustesPerfil');
if (formPerfil) {
  formPerfil.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (guardandoPerfil) return;                       // un doble clic no manda dos peticiones
    const msg = aj('ajPerfilMsg');
    const nombre = aj('ajNombre').value.trim();
    if (!nombre) return ajMensaje(msg, 'Escribe tu nombre.', 'error');
    const edadTexto = aj('ajEdad').value.trim();
    let edad = null;
    if (edadTexto !== '') {
      edad = Number(edadTexto);
      if (!Number.isInteger(edad) || edad < 5 || edad > 120) return ajMensaje(msg, 'La edad debe ser un número entero entre 5 y 120', 'error');
    }
    const genero = aj('ajGenero').value.trim() || null;
    let carrera = aj('ajCarrera').value;
    if (carrera === 'otra') carrera = aj('ajCarreraOtra').value.trim();
    carrera = carrera || null;

    const boton = aj('btnGuardarPerfil');
    guardandoPerfil = true;
    boton.disabled = true;
    ajMensaje(msg, 'Guardando…');
    try {
      const { ok, datos } = await enviarAjuste('/api/auth/me', { nombre_completo: nombre, edad, genero, carrera, autoriza_compartir_datos: aj('ajConsentimiento').checked });
      if (!ok) return ajMensaje(msg, datos.error || 'No se pudieron guardar los cambios.', 'error');
      if (datos.token) { localStorage.setItem('token', datos.token); headers.Authorization = `Bearer ${datos.token}`; }
      const nombreGuardado = datos.user?.nombre_completo ?? nombre;
      try {
        const guardado = JSON.parse(localStorage.getItem('user') || 'null');
        if (guardado && typeof guardado === 'object') { guardado.nombre_completo = nombreGuardado; localStorage.setItem('user', JSON.stringify(guardado)); }
      } catch (_) { /* el usuario guardado no era JSON: se deja como está */ }
      if (datos.user) rellenarAjustes(datos.user);
      pintarNombreNuevo(nombreGuardado);
      cargarPerfilAlumno();
      ajMensaje(msg, 'Cambios guardados', 'ok');
    } catch (err) {
      ajMensaje(msg, MENSAJE_SIN_RED, 'error');
    } finally {
      guardandoPerfil = false;
      boton.disabled = false;
    }
  });
}

let cambiandoClave = false;
const formClave = aj('formAjustesPassword');
if (formClave) {
  formClave.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (cambiandoClave) return;
    const msg = aj('ajPasswordMsg');
    const actual = aj('ajPassActual').value;
    const nueva = aj('ajPassNueva').value;
    const confirmar = aj('ajPassConfirmar').value;
    if (!actual) return ajMensaje(msg, 'Escribe tu contraseña actual.', 'error');
    if (nueva.length < 8) return ajMensaje(msg, 'La contraseña nueva debe tener al menos 8 caracteres.', 'error');
    if (nueva !== confirmar) return ajMensaje(msg, 'Las contraseñas nuevas no coinciden.', 'error');
    if (nueva === actual) return ajMensaje(msg, 'La contraseña nueva debe ser distinta de la actual.', 'error');

    const boton = aj('btnCambiarPassword');
    cambiandoClave = true;
    boton.disabled = true;
    ajMensaje(msg, 'Guardando…');
    try {
      const { ok, datos } = await enviarAjuste('/api/auth/password', { password_actual: actual, password_nuevo: nueva });
      if (!ok) return ajMensaje(msg, datos.error || 'No se pudo cambiar la contraseña.', 'error');
      for (const id of ['ajPassActual', 'ajPassNueva', 'ajPassConfirmar']) aj(id).value = '';
      ajMensaje(msg, 'Contraseña actualizada.', 'ok');
    } catch (err) {
      ajMensaje(msg, 'No se pudo cambiar la contraseña. Revisa tu conexión e inténtalo de nuevo.', 'error');
    } finally {
      cambiandoClave = false;
      boton.disabled = false;
    }
  });
}

cargarPerfilAlumno();     // «Mi perfil» y «Ajustes» se cargan aparte del dashboard: si el dashboard falla, siguen disponibles
cargarAjustes();
inicializarDashboard();
