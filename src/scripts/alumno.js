import { Chart, registerables } from 'chart.js';
import { icono } from './iconos.js';
import { leerToken } from './sesion.js';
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
  agregado_a_curso: 'Tu maestro te agregó a un curso',
};

// Texto de un evento de actividad. «agregado_a_curso» (act. 10, 14 dic) dice a qué proyecto o curso lo agregó el maestro;
// el servidor entrega solo { curso, proyecto_id, ruta_id }. El resto de los eventos usa su etiqueta fija.
function textoAccion(e) {
  if (e.tipo_accion === 'agregado_a_curso' && typeof e.detalle?.curso === 'string' && e.detalle.curso) {
    return `Tu maestro te agregó ${accesoProyectoId(e) ? 'al proyecto' : 'al curso'} «${e.detalle.curso}»`;
  }
  return ACCION[e.tipo_accion] || e.tipo_accion;
}
// id del proyecto al que da acceso el aviso, o null (solo enteros positivos: nada raro llega a un enlace)
function accesoProyectoId(e) {
  if (e.tipo_accion !== 'agregado_a_curso') return null;
  const id = e.detalle?.proyecto_id;
  return Number.isInteger(id) && id > 0 ? id : null;
}
// Botón del aviso para entrar al proyecto (el mismo destino que «Entrar» en las tarjetas de proyecto)
function enlaceAviso(e) {
  const id = accesoProyectoId(e);
  return id ? `<a class="notification-link" href="learn.html?proyecto=${encodeURIComponent(id)}">Entrar al proyecto →</a>` : '';
}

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
// El logo del menú lleva al mismo lugar que «Inicio» (antes llevaba a la portada pública, index.html)
document.getElementById('logoInicio')?.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  window.switchTab('tab-inicio');
  document.querySelector('.classroom-main')?.scrollTo({ top: 0, behavior: 'smooth' });
});

// Atajo: el nombre de la barra superior y la tarjeta del pie del menú llevan a «Mi perfil» (clic, Enter o espacio)
['topbarUserChip', 'sidebarPerfil'].forEach(id => {
  const atajo = document.getElementById(id);
  if (!atajo) return;
  atajo.classList.add('atajo-perfil');
  atajo.tabIndex = 0;
  atajo.setAttribute('role', 'button');
  atajo.setAttribute('aria-label', 'Ir a Mi perfil');
  atajo.title = 'Ir a Mi perfil';
  const ir = () => {
    window.switchTab('tab-perfil');
    document.querySelector('.classroom-main')?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  atajo.addEventListener('click', ir);
  atajo.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); }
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

/* ── Etiquetas de «Herramientas del Proyecto Activo» y aviso de error ── */
const INSIGNIAS = ['badgeEntrega', 'badgeCalif', 'badgeCuestionario'];

// estado: cargando | entregado | progreso | pendiente | error. El texto siempre es fijo o numérico (nunca viene del servidor).
function ponerInsignia(id, texto, estado, titulo = '') {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = (estado === 'error' ? icono('alerta') + ' ' : '') + texto;
  el.className = `status-pill status-${estado}`;
  el.title = titulo;
}

// Explica por qué no cargó el panel. get() lanza Error(código HTTP); fetch lanza TypeError si no hay conexión.
function motivoError(err) {
  const codigo = Number(err?.message);
  if (codigo === 401) return { corto: 'Sesión expirada', largo: 'Tu sesión venció. Cierra sesión y vuelve a entrar.' };
  if (codigo === 403) return { corto: 'Sin permiso', largo: 'Tu sesión no tiene permiso de alumno. Cierra sesión y vuelve a entrar.' };
  if (codigo >= 500) return { corto: 'Error del servidor', largo: 'El servidor no pudo cargar tus datos. Intenta de nuevo en unos minutos.' };
  if (codigo) return { corto: 'No disponible', largo: `El servidor rechazó la solicitud (error ${codigo}).` };
  if (err instanceof TypeError && /fetch|network/i.test(err.message)) return { corto: 'Sin conexión', largo: 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.' };
  return { corto: 'No disponible', largo: 'Ocurrió un error al mostrar tus datos. Recarga la página.' };
}

function mostrarAvisoDashboard(texto) {
  const aviso = document.getElementById('dashError');
  if (!aviso) return;
  document.getElementById('dashAvisoTexto').textContent = texto;
  aviso.hidden = !texto;
}

/* ── Mensaje dentro de una gráfica (cargando, error o sin datos) en lugar de una caja en blanco ── */
const GRAFICAS = ['chartAlumnoEstado', 'chartAlumnoObjetivos'];
const mensajeVacio = (ico, titulo, texto = '', extra = '') =>
  `${icono(ico)}<strong>${titulo}</strong>${texto ? `<p>${texto}</p>` : ''}${extra}`;

// html vacío = quitar el mensaje y volver a mostrar la gráfica. tipo: '' | 'cargando' | 'error'
function mensajeGrafica(canvasId, html, tipo = '') {
  const caja = document.getElementById(canvasId)?.parentElement;
  if (!caja) return;
  let msg = caja.querySelector('.chart-vacio');
  caja.classList.toggle('con-mensaje', !!html);
  if (!html) { msg?.remove(); return; }
  if (!msg) { msg = document.createElement('div'); caja.appendChild(msg); }
  msg.className = `chart-vacio ${tipo}`.trim();
  msg.innerHTML = html;   // textos fijos del panel (o el motivo de motivoError), nunca datos del servidor
}

/* ── CHARTS INSTANCES ── */
let chartProgresoInstance = null;
let chartObjetivosInstance = null;

function renderStudentCharts(proyectos, calificaciones, objetivos) {
  // Sin proyectos no hay nada que graficar: se explica en lugar de dibujar una dona falsa ni barras en cero.
  if (!proyectos.length) {
    chartProgresoInstance?.destroy(); chartProgresoInstance = null;
    chartObjetivosInstance?.destroy(); chartObjetivosInstance = null;
    mensajeGrafica('chartAlumnoEstado', mensajeVacio('caja', 'Aún no tienes proyectos',
      'Cuando te inscribas en uno, aquí verás cuántos llevas entregados, en curso y sin iniciar.',
      '<a href="proyectos.html">Explorar proyectos</a>'));
    mensajeGrafica('chartAlumnoObjetivos', mensajeVacio('ladrillo', 'Sin construcciones todavía',
      'Aquí verás las paredes, puertas y ventanas que coloques frente a las requeridas.'));
    return;
  }
  GRAFICAS.forEach(id => mensajeGrafica(id, ''));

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

/* ── Bug 29: si algo no carga (red caída, servidor lento o fallo) nada se queda en «Cargando…»: se avisa y se puede reintentar ──
   Tarjetas, gráficas y aviso con «Reintentar»: ver ponerInsignia / mensajeGrafica / mostrarAvisoDashboard. Aquí, las zonas que empiezan en «Cargando…». */
const ZONAS_CARGANDO = ['alumnoProyectosCards', 'calificacionesTableBody', 'alumnoActividadTableBody', 'notifList'];
const antesDelError = new Map();       // lo que había en cada zona (el «Cargando…»), para restaurarlo al reintentar

function zonasSinCargando() {
  for (const id of ZONAS_CARGANDO) {
    const el = document.getElementById(id);
    if (!el || !el.textContent.includes('Cargando')) continue;
    if (!antesDelError.has(el)) antesDelError.set(el, { html: el.innerHTML, clase: el.className });
    el.innerHTML = el.tagName === 'TBODY'
      ? `<tr><td colspan="4" class="table-empty">${id === 'calificacionesTableBody' ? 'No se pudieron cargar las calificaciones.' : 'No se pudo cargar.'}</td></tr>`
      : '<div class="table-empty" style="grid-column: 1/-1;">No se pudo cargar.</div>';
  }
}

function restaurarCargando() {
  antesDelError.forEach((previo, el) => { el.innerHTML = previo.html; el.className = previo.clase; });   // vuelve el «Cargando…»
  antesDelError.clear();
}

async function inicializarDashboard() {
  mostrarAvisoDashboard('');
  restaurarCargando();
  INSIGNIAS.forEach(id => ponerInsignia(id, 'Cargando…', 'cargando'));
  GRAFICAS.forEach(id => mensajeGrafica(id, mensajeVacio('reloj-arena', 'Cargando…'), 'cargando'));
  // Si las calificaciones no cargan, el resto del panel sigue; el error se guarda para mostrarlo en su tabla
  let errorCalifs = null;
  const califsPromise = get('/api/alumno/calificaciones').then(d => d.calificaciones || []).catch(e => { errorCalifs = e; return []; });
  try {

    // Panel general (antes, con ?proyecto=ID había otro «modo proyecto» que cambiaba Inicio y el menú).
    const [d, califs] = await Promise.all([
      get('/api/alumno/dashboard'),
      califsPromise,
    ]);

    // KPIs
    document.getElementById('statAlumnoProyectos').textContent = d.resumen.total;
    document.getElementById('statAlumnoObjetivos').textContent = `${d.resumen.completados}/${d.resumen.total}`;
    document.getElementById('statAlumnoEstadoExamen').textContent = d.resumen.completados > 0 ? `${d.resumen.completados} ${d.resumen.completados === 1 ? 'entregado' : 'entregados'}` : 'En progreso';

    const primeraNota = califs.find(c => c.calificacion_final != null);
    document.getElementById('statAlumnoCalif').textContent = primeraNota ? `${parseFloat(primeraNota.calificacion_final)}/100` : 'Pendiente';

    // Etiquetas de las tarjetas (en este modo antes no se actualizaban y se quedaban en «Cargando…»)
    const { total, completados } = d.resumen;
    if (!total) {
      ['badgeEntrega', 'badgeCuestionario'].forEach(id => ponerInsignia(id, 'Sin proyectos', 'pendiente', 'Aún no estás inscrito en ningún proyecto'));
    } else {
      ponerInsignia('badgeEntrega',
        completados === total ? 'Entregado' : completados ? `${completados} de ${total} entregados` : 'Sin entregar',
        completados === total ? 'entregado' : completados ? 'progreso' : 'pendiente');
      ponerInsignia('badgeCuestionario', completados ? 'Disponible' : 'Entrega para desbloquear', completados ? 'entregado' : 'pendiente');
    }
    ponerInsignia('badgeCalif',
      primeraNota ? `${parseFloat(primeraNota.calificacion_final)}/100` : completados ? 'Por calificar' : 'Pendiente',
      primeraNota ? 'entregado' : completados ? 'progreso' : 'pendiente');

    // Renderizar lista de proyectos
    renderProyectosAlumno(d.proyectos || []);

    // Renderizar calificaciones
    renderCalificacionesTabla(califs, errorCalifs);

    // Renderizar actividad
    renderActividadAlumno(d.actividad || []);

    // Gráficas
    renderStudentCharts(d.proyectos || [], califs, null);

    // Pendientes: avance real (paredes, puertas, ventanas) del proyecto elegido o del último guardado
    cargarMetasDelProyecto(d.proyectos || []);

    // Si solo fallaron las calificaciones el panel sigue, pero la tarjeta y el aviso lo dicen (no «Pendiente» ni «Aún no tienes calificaciones»)
    if (errorCalifs && Number(errorCalifs.message) !== 401) {
      const motivoCalifs = motivoError(errorCalifs);
      ponerInsignia('badgeCalif', 'No se pudo cargar', 'error', motivoCalifs.largo);
      mostrarAvisoDashboard(`No se pudieron cargar tus calificaciones. ${motivoCalifs.largo}`);
    }
  } catch (err) {
    console.error('Error inicializando dashboard alumno:', err);
    const motivo = motivoError(err);
    if (err && err.message === '401') {
      // Sesión vencida: seguridad.js ya borró la sesión y redirige; las tarjetas no se quedan en «Cargando…» ni ofrecen «Reintentar»
      INSIGNIAS.forEach(id => ponerInsignia(id, STEAMSeguridad.MENSAJE_SESION_VENCIDA, 'pendiente', motivo.largo));
      GRAFICAS.forEach(id => mensajeGrafica(id, mensajeVacio('alerta', STEAMSeguridad.MENSAJE_SESION_VENCIDA), 'error'));
    } else {
      // Red caída, servidor lento (5 s) o error del servidor: «No se pudo cargar» + «Reintentar»
      INSIGNIAS.forEach(id => ponerInsignia(id, 'No se pudo cargar', 'error', motivo.largo));
      GRAFICAS.forEach(id => mensajeGrafica(id, mensajeVacio('alerta', 'No se pudo cargar', motivo.largo), 'error'));
      notifError(motivo.largo);
      mostrarAvisoDashboard(`No se pudo cargar el panel. ${motivo.largo}`);
    }
    zonasSinCargando();
    califsPromise.then(c => renderCalificacionesTabla(c, errorCalifs));   // el historial no depende del resto del panel
  }
}
document.getElementById('btnReintentarDash')?.addEventListener('click', () => inicializarDashboard());

/* ── PENDIENTES: resumen con anillo de avance y una tarjeta por meta ──
   objetivos: los de /api/alumno/proyectos/:id/dashboard ({ clave, label, actual, requerido, completo }),
   o null en el panel general (ahí no hay avance de un proyecto: se muestran las metas sin conteo).
   Estilos en Css/alumno-animaciones.css (sección "Pendientes"); la inclinación, en scripts/alumno-animaciones.js. */
const METAS = {
  paredes:  { titulo: 'Muros y Paredes',   texto: 'Construye al menos 5 paredes de block, madera o lámina en tu escena 3D', icono: 'ladrillo' },
  puertas:  { titulo: 'Puertas de Acceso', texto: 'Instala 2 puertas conectadas a la estructura', icono: 'puerta' },
  ventanas: { titulo: 'Ventanas',          texto: 'Coloca 3 ventanas para ventilación e iluminación natural', icono: 'ventana' },
};
// Las mismas metas que calcula el servidor (server/routes/alumno.js, calcularObjetivos), para el panel general
const METAS_BASE = [{ clave: 'paredes', requerido: 5 }, { clave: 'puertas', requerido: 2 }, { clave: 'ventanas', requerido: 3 }];

// proyecto: { id, nombre } cuyo avance se muestra (para abrir el simulador en ese mismo proyecto)
function renderMetas(objetivos = null, proyecto = null) {
  const lista = document.getElementById('objetivosListaContainer');
  const resumen = document.getElementById('metasResumen');
  if (!lista) return;
  const conAvance = Array.isArray(objetivos);
  const metas = conAvance ? objetivos : METAS_BASE;

  lista.innerHTML = metas.map((o, i) => {
    const m = METAS[o.clave] || { titulo: o.label, texto: `Se requieren ${o.requerido} elementos colocados`, icono: 'caja' };
    const requerido = Math.max(Number(o.requerido) || 0, 0);
    const actual = conAvance ? Math.max(Number(o.actual) || 0, 0) : 0;
    const pct = requerido ? Math.min(Math.round((actual / requerido) * 100), 100) : 0;
    const estado = !conAvance ? 'base' : o.completo ? 'completa' : actual > 0 ? 'progreso' : 'sin-empezar';
    const chip = {
      base: `Requerido: ${requerido}`,
      completa: `${icono('check')} Completada`,
      progreso: 'En progreso',
      'sin-empezar': 'Sin empezar',
    }[estado];
    // Una pieza por elemento requerido (máx. 12 dibujadas); las colocadas se pintan
    const piezas = Array.from({ length: Math.min(requerido, 12) }, (_, k) =>
      `<span class="mt-pieza${k < actual ? ' puesta' : ''}" style="--k:${k}"></span>`).join('');
    return `
      <article class="mt-meta mt-${esc(o.clave)} ${estado}" style="--i:${i};--avance:${pct}">
        <div class="mt-cabeza">
          <span class="mt-icono">${icono(m.icono)}</span>
          <span class="mt-estado">${chip}</span>
        </div>
        <strong class="mt-titulo">${esc(m.titulo)}</strong>
        <small class="mt-texto">${esc(m.texto)}</small>
        <div class="mt-piezas" aria-hidden="true">${piezas}</div>
        ${conAvance ? `
        <div class="mt-barra" role="progressbar" aria-valuemin="0" aria-valuemax="${requerido}" aria-valuenow="${Math.min(actual, requerido)}" aria-label="${esc(m.titulo)}"><span></span></div>
        <div class="mt-pie"><span>${actual} de ${requerido} colocadas</span><strong>${pct}%</strong></div>` : ''}
      </article>`;
  }).join('');

  if (!resumen) return;
  if (!conAvance) {
    resumen.innerHTML = `
      <div class="mt-invita">
        <span class="mt-invita-icono">${icono('casa')}</span>
        <div><strong>¿Cuánto llevas?</strong><span>Inscríbete en un proyecto para ver aquí tu avance en cada meta.</span></div>
        <button type="button" class="mt-invita-btn" onclick="window.switchTab('tab-explorar')">Explorar proyectos →</button>
      </div>`;
    return;
  }
  const completas = metas.filter(o => o.completo).length;
  const total = metas.length;
  const pctTotal = total ? Math.round((completas / total) * 100) : 0;
  const listo = total > 0 && completas === total;
  resumen.innerHTML = `
    <div class="mt-anillo${listo ? ' listo' : ''}" style="--avance:${pctTotal}">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="26" pathLength="100" class="mt-anillo-fondo"/>
        <circle cx="32" cy="32" r="26" pathLength="100" class="mt-anillo-avance" stroke-dasharray="${pctTotal} 100"/>
      </svg>
      <span class="mt-anillo-cifra">${completas}/${total}</span>
    </div>
    <div class="mt-resumen-texto">
      <strong>${listo ? '¡Lista para entregar!' : `${completas} de ${total} metas completas`}</strong>
      <span>${listo ? 'Cumpliste todas las metas de tu casa.' : 'Sigue construyendo en el simulador.'}</span>
    </div>`;
  // El simulador se abre en el proyecto cuyo avance se ve
  const simulador = document.getElementById('metasSimulador');
  if (simulador && proyecto) simulador.href = `sandbox.html?proyecto=${encodeURIComponent(proyecto.id)}`;
}

/* ── Pendientes con el avance real de un proyecto ──
   Antes, ver el avance de un proyecto abría alumno.html?proyecto=ID en otro «modo» del panel: Inicio mostraba el
   nombre del proyecto y el menú «← Panel General». Ahora el panel es siempre el mismo y «Pendientes» muestra el
   avance del proyecto elegido: el de ?proyecto=ID (p. ej. al volver de las lecciones), el de «Ver mi progreso» o,
   si no, el último guardado. Con varios proyectos se cambia con los botones de arriba. */
let proyectoDeMetas = Number.isInteger(pid) ? pid : null;
let proyectosDelAlumno = [];

function pintarSelectorMetas() {
  const caja = document.getElementById('metasProyectos');
  if (!caja) return;
  caja.hidden = !proyectosDelAlumno.length;
  caja.innerHTML = proyectosDelAlumno.length
    ? `<span>Avance de:</span>${proyectosDelAlumno.map(p => `<button type="button" class="mt-proyecto${p.id === proyectoDeMetas ? ' activo' : ''}" data-proyecto="${esc(p.id)}" aria-pressed="${p.id === proyectoDeMetas}">${esc(p.nombre)}</button>`).join('')}`
    : '';
}

async function cargarMetasDelProyecto(proyectos = proyectosDelAlumno) {
  proyectosDelAlumno = proyectos;
  if (!proyectos.length) { renderMetas(); pintarSelectorMetas(); return; }
  const elegido = proyectos.find(p => p.id === proyectoDeMetas)
    || [...proyectos].sort((a, b) => (Date.parse(b.ultimo_guardado) || 0) - (Date.parse(a.ultimo_guardado) || 0))[0];
  proyectoDeMetas = elegido.id;
  pintarSelectorMetas();
  try {
    const d = await get(`/api/alumno/proyectos/${encodeURIComponent(elegido.id)}/dashboard`);
    if (proyectoDeMetas !== elegido.id) return;   // se eligió otro proyecto mientras cargaba
    renderMetas(d.objetivos || null, { id: elegido.id, nombre: d.proyecto?.nombre || elegido.nombre });
  } catch {
    renderMetas();
  }
}

document.getElementById('metasProyectos')?.addEventListener('click', e => {
  const boton = e.target.closest('.mt-proyecto');
  if (!boton) return;
  proyectoDeMetas = Number(boton.dataset.proyecto);
  cargarMetasDelProyecto();
});

// «Ver mi progreso», «Ver mi entrega» y «Detalles →» (enlaces alumno.html?proyecto=ID dentro del panel):
// sin recargar la página, abren «Pendientes» con el avance de ese proyecto. Ctrl+clic sigue abriendo aparte.
document.addEventListener('click', e => {
  const enlace = e.target.closest('a[href^="alumno.html?proyecto="]');
  if (!enlace || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  const id = parseInt(new URL(enlace.href, location.href).searchParams.get('proyecto'), 10);
  if (!Number.isInteger(id)) return;
  e.preventDefault();
  proyectoDeMetas = id;
  if (proyectosDelAlumno.length) cargarMetasDelProyecto();
  window.switchTab('tab-pendientes');
  document.querySelector('.classroom-main')?.scrollTo({ top: 0, behavior: 'smooth' });
});

// Al llegar con ?proyecto=ID (p. ej. desde las lecciones o el foro) se muestra el panel normal y se quita de la
// dirección, para que recargar no confunda; ese proyecto queda elegido en «Pendientes».
if (Number.isInteger(pid)) history.replaceState(null, '', `alumno.html${location.hash}`);

function renderProyectosAlumno(proyectos) {
  const container = document.getElementById('alumnoProyectosCards');
  if (!container) return;

  if (!proyectos.length) {
    // Terreno animado con grúa (plantilla #tplProyectosVacio en alumno.html); si faltara, el aviso sencillo de antes
    const plantilla = document.getElementById('tplProyectosVacio');
    if (plantilla) {
      container.replaceChildren(plantilla.content.cloneNode(true));
      return;
    }
    container.innerHTML = `
      <div class="empty-state-box" style="grid-column: 1/-1;">
        <div class="empty-state-icon"><i class="ic ic-libro" aria-hidden="true"></i></div>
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
              <a href="alumno.html?proyecto=${encodeURIComponent(p.id)}" class="btn-card-action">Ver mi progreso →</a>
              <a href="learn.html?proyecto=${encodeURIComponent(p.id)}" class="btn-classroom-primary" style="padding:4px 10px;font-size:11px;">Entrar</a>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderCalificacionesTabla(calificaciones, error = null) {
  const tbody = document.getElementById('calificacionesTableBody');
  if (!tbody) return;

  // Sin calificaciones: en lugar de la tabla vacía se muestra la boleta animada
  const vacio = !error && !calificaciones.length;
  const tabla = document.getElementById('calificacionesTabla');
  const ilustracion = document.getElementById('califVacio');
  if (tabla) tabla.hidden = vacio;
  if (ilustracion) ilustracion.hidden = !vacio;

  if (error) {
    tbody.innerHTML = `<tr><td colspan="4" class="table-empty" style="color:#b91c1c">${icono('alerta')} No se pudieron cargar tus calificaciones. ${motivoError(error).largo}</td></tr>`;
    return;
  }
  if (vacio) {
    prepararEscenaVacia();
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

/* Boleta del historial vacío (alumno.html, #califEscena):
   - al mover el cursor, las capas del SVG se desplazan a distinto ritmo (profundidad);
   - al pasar el cursor o tocarla, el lápiz escribe la palomita en el sello;
   - al hacer clic, los destellos estallan. Con «reducir movimiento» no hay desplazamiento. */
function prepararEscenaVacia() {
  const escena = document.getElementById('califEscena');
  if (!escena || escena.dataset.lista) return;
  escena.dataset.lista = '1';
  const reducir = matchMedia('(prefers-reduced-motion: reduce)').matches;

  escena.addEventListener('pointermove', e => {
    if (reducir) return;
    const r = escena.getBoundingClientRect();
    escena.style.setProperty('--mx', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    escena.style.setProperty('--my', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  });
  escena.addEventListener('pointerenter', () => escena.classList.add('escribiendo'));
  escena.addEventListener('pointerleave', () => {
    escena.classList.remove('escribiendo');
    escena.style.setProperty('--mx', 0);
    escena.style.setProperty('--my', 0);
  });
  escena.addEventListener('click', () => {
    escena.classList.add('escribiendo');
    escena.classList.remove('festejo');
    void escena.offsetWidth;   // reinicia la animación si se hace clic varias veces
    escena.classList.add('festejo');
  });
  escena.addEventListener('animationend', e => { if (e.animationName === 'cv-festejo') escena.classList.remove('festejo'); });
}

/* ── Popover de notificaciones ── */
// Sin actividad: la campana dormida animada (plantilla #tplNotifVacia en alumno.html) en lugar de una línea de texto.
function notifVacia(lista) {
  const plantilla = document.getElementById('tplNotifVacia');
  if (plantilla) lista.replaceChildren(plantilla.content.cloneNode(true));
  else lista.innerHTML = '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text-light);">Sin notificaciones recientes</div>';
}

// Si el panel no cargó, el popover lo dice (antes se quedaba en «Cargando actividad…»). motivo: texto fijo de motivoError.
function notifError(motivo) {
  const lista = document.getElementById('notifList');
  if (!lista || lista.dataset.listo) return;   // si la actividad ya se mostró, se respeta
  lista.innerHTML = `<div class="nv-vacio error">${icono('alerta')}<strong class="nv-titulo">No se pudo cargar tu actividad</strong><p class="nv-texto">${motivo}</p></div>`;
  marcarCampana(0);
}

// El punto rojo de la campana solo aparece cuando hay actividad que ver.
function marcarCampana(total) {
  const punto = document.getElementById('notifBadge');
  if (punto) punto.hidden = !total;
  document.getElementById('btnNotifications')?.setAttribute('title', total ? 'Actividad y notificaciones' : 'Sin actividad por ahora');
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
          <td class="cell-name"><strong>${esc(textoAccion(e))}</strong></td>
          <td style="font-size:12px;color:var(--text-light);">Acción registrada en la plataforma</td>
        </tr>
      `).join('');
    }
  }

  marcarCampana(eventos.length);
  if (notifList) {
    notifList.dataset.listo = '1';
    if (!eventos.length) {
      notifVacia(notifList);
    } else {
      notifList.innerHTML = eventos.slice(0, 5).map(e => `
        <div class="notification-item">
          <span class="notification-dot"></span>
          <div class="notification-text">
            <strong>${esc(textoAccion(e))}</strong>
            <div class="notification-time">${fecha(e.creado_en)}</div>
            ${enlaceAviso(e)}
          </div>
        </div>
      `).join('');
    }
  }
}

/* ── MI PERFIL: cabecera con avatar y tarjetas de datos interactivas ──
   Estilos y animaciones en Css/alumno-animaciones.css (sección "Mi perfil"); la inclinación de las
   tarjetas y el giro del avatar, en scripts/alumno-animaciones.js. Solo muestra datos de /api/auth/me. */

// Íconos de trazo (estilo Lucide) con partes que se animan por separado al pasar el cursor
const ESCUDO = '<path class="pf-escudo" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>';
const ICONO_PERFIL = {
  correo: '<rect x="2" y="4" width="20" height="16" rx="2"/><path class="pf-solapa" d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  carrera: '<path class="pf-birrete" d="M21.42 10.92a1 1 0 0 0-.02-1.84L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.57 3.91a2 2 0 0 0 1.66 0z"/><path class="pf-borla" d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
  registro: '<path class="pf-anillas" d="M8 2v4M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/><path class="pf-dias" d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  edad: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3M12 8v3M17 8v3"/><path class="pf-llama" d="M7 4h.01"/><path class="pf-llama" d="M12 4h.01"/><path class="pf-llama" d="M17 4h.01"/>',
  genero: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  privacidadSi: `${ESCUDO}<path class="pf-marca" d="m9 12 2 2 4-4"/>`,
  privacidadNo: `${ESCUDO}<path class="pf-marca" d="m14.5 9.5-5 5M9.5 9.5l5 5"/>`,
};
const svgPerfil = nombre => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONO_PERFIL[nombre]}</svg>`;

const fechaLarga = f => new Date(f).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
const inicialesDe = nombre => String(nombre || '').split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase() || 'A';

// «Te uniste hoy», «Hace 5 días», «Hace 2 meses»…
function tiempoDesde(f) {
  const dias = Math.floor((Date.now() - new Date(f).getTime()) / 86400000);
  if (!Number.isFinite(dias)) return '';
  if (dias < 1) return 'Te uniste hoy';
  if (dias === 1) return 'Te uniste ayer';
  if (dias < 30) return `Hace ${dias} días`;
  const meses = Math.floor(dias / 30.44);
  if (meses < 12) return meses === 1 ? 'Hace 1 mes' : `Hace ${meses} meses`;
  const anios = Math.floor(dias / 365.25);
  return anios === 1 ? 'Hace 1 año' : `Hace ${anios} años`;
}

// Una tarjeta de dato. valor y sub ya vienen escapados (o son textos fijos del panel).
const datoPerfil = ({ clase, icono: ico, etiqueta, valor, sub = '', vacio = false, extra = '' }, i) => `
  <article class="pf-dato ${clase}" style="--i:${i}">
    <span class="pf-icono">${svgPerfil(ico)}</span>
    <div class="pf-texto">
      <span class="pf-etiqueta">${etiqueta}</span>
      <strong class="pf-valor${vacio ? ' vacio' : ''}">${valor}</strong>
      ${sub ? `<span class="pf-sub">${sub}</span>` : ''}
      ${extra}
    </div>
  </article>`;

function perfilHTML(u) {
  // Foto de Google (https) o la que subió el usuario (data:image base64) si existe; si no carga, quedan las iniciales que están debajo
  const foto = /^(https:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(u.foto_perfil || '') ? `<img src="${esc(u.foto_perfil)}" alt="" referrerpolicy="no-referrer">` : '';
  const edad = Number(u.edad);
  const datos = [
    {
      clase: 'pf-correo', icono: 'correo', etiqueta: 'Correo', valor: esc(u.email),
      extra: `<button type="button" class="pf-copiar" data-copiar="${esc(u.email)}" aria-label="Copiar correo">${icono('copiar')}<span aria-live="polite">Copiar</span></button>`,
    },
    { clase: 'pf-carrera', icono: 'carrera', etiqueta: 'Carrera / Especialidad', valor: u.carrera ? esc(u.carrera) : 'Sin registrar', vacio: !u.carrera },
    { clase: 'pf-registro', icono: 'registro', etiqueta: 'Miembro desde', valor: u.creado_en ? fechaLarga(u.creado_en) : '—', sub: u.creado_en ? tiempoDesde(u.creado_en) : '' },
  ];
  if (Number.isInteger(edad) && edad > 0) datos.push({ clase: 'pf-edad', icono: 'edad', etiqueta: 'Edad', valor: `${edad} años` });
  if (u.genero) datos.push({ clase: 'pf-genero', icono: 'genero', etiqueta: 'Género', valor: esc(u.genero) });
  // Mismas palabras que la autorización del registro (index.html)
  if (typeof u.autoriza_compartir_datos === 'boolean') {
    datos.push(u.autoriza_compartir_datos
      ? { clase: 'pf-privacidad', icono: 'privacidadSi', etiqueta: 'Privacidad', valor: 'Compartes tu información', sub: 'Autorizaste compartirla solo con tus docentes, con fines académicos' }
      : { clase: 'pf-privacidad no', icono: 'privacidadNo', etiqueta: 'Privacidad', valor: 'No compartes tu información', sub: 'No autorizaste compartirla; solo se usa para el funcionamiento de tu cuenta' });
  }
  return `
    <div class="pf-cabecera">
      <div class="pf-avatar" title="¡Hola!">
        <span class="pf-iniciales">${esc(inicialesDe(u.nombre_completo))}</span>${foto}
        <span class="pf-estado" aria-hidden="true"></span>
      </div>
      <div class="pf-identidad">
        <h3 class="pf-nombre">${esc(u.nombre_completo || 'Alumno')}</h3>
        <div class="pf-chips">
          <span class="pf-chip activo"><span class="pf-pulso" aria-hidden="true"></span>Alumno activo</span>
        </div>
      </div>
    </div>
    <div class="pf-datos">${datos.map(datoPerfil).join('')}</div>
    <div style="margin-top:14px;"><button type="button" class="btn-classroom-ghost" onclick="window.switchTab('tab-ajustes')">Editar mis datos en Ajustes</button></div>`;
}

// Copiar el correo y reintentar si falló la carga (se escucha una sola vez en el contenedor)
let perfilEsqueleto = null;
function prepararPerfil(container) {
  perfilEsqueleto ??= container.innerHTML;
  if (container.dataset.listo) return;
  container.dataset.listo = '1';
  container.addEventListener('click', async (e) => {
    if (e.target.closest('.pf-reintentar')) {
      cargarPerfilAlumno();
      return;
    }
    const boton = e.target.closest('.pf-copiar');
    if (!boton) return;
    let ok = true;
    try { await navigator.clipboard.writeText(boton.dataset.copiar); } catch { ok = false; }
    const texto = boton.querySelector('span');
    const ico = boton.querySelector('.ic');
    boton.classList.remove('copiado', 'fallo');
    void boton.offsetWidth;   // reinicia la animación si se hace clic varias veces
    boton.classList.add(ok ? 'copiado' : 'fallo');
    texto.textContent = ok ? '¡Copiado!' : 'No se pudo';
    ico.className = `ic ic-${ok ? 'check' : 'x'}`;
    clearTimeout(boton._regreso);
    boton._regreso = setTimeout(() => {
      boton.classList.remove('copiado', 'fallo');
      texto.textContent = 'Copiar';
      ico.className = 'ic ic-copiar';
    }, 1800);
  });
}

async function cargarPerfilAlumno() {
  const container = document.getElementById('alumnoProfileDetails');
  if (!container) return;
  prepararPerfil(container);
  if (!container.querySelector('.pf-cargando')) container.innerHTML = perfilEsqueleto;
  try {
    const res = await get('/api/auth/me');
    if (!res.user) throw new Error('sin usuario');
    container.innerHTML = perfilHTML(res.user);
    container.querySelector('.pf-avatar img')?.addEventListener('error', (e) => e.currentTarget.remove());
  } catch (e) {
    container.innerHTML = `
      <div class="pf-error" role="alert">
        ${icono('alerta')}
        <div><strong>No se pudo cargar tu perfil</strong><p>${motivoError(e).largo}</p></div>
        <button type="button" class="pf-reintentar">Reintentar</button>
      </div>`;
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
window.addEventListener('steam:foto-actualizada', () => cargarPerfilAlumno());   // la foto cambió desde el modal de Ajustes de cuenta (scripts/ajustes.js)
cargarAjustes();
renderMetas();   // metas sin conteo de inmediato; inicializarDashboard las repinta con el avance del proyecto
inicializarDashboard();
