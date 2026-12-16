// Panel Administrativo · pestaña "Configuración": perfil, estado del sistema, entorno y atajos.
// - Perfil (GET /api/auth/me): avatar (foto de Google o iniciales; al hacer clic abre "Cambiar foto" del modal
//   de Ajustes de cuenta), botones "Editar mi cuenta" / "Cambiar foto", correo con botón para copiarlo, rol,
//   antigüedad de la cuenta y cuánto le queda a la sesión (del propio token, con cuenta regresiva en vivo).
// - Estado del sistema (GET /api/health, ya existente): un resumen en lenguaje claro, servidor y base de datos,
//   métricas (promedio, más rápida, más lenta, disponibilidad) e historial. Se comprueba al abrir la pestaña,
//   cada 30 s mientras está a la vista (interruptor "Automático", recordado en localStorage) y con "Comprobar ahora".
// - Entorno educativo (tarjetas que se abren para explicar para qué sirve cada pieza) y atajos del panel.
// Solo lee datos; no cambia nada del servidor. Estilos en Css/panel-configuracion.css.
import { leerToken } from './sesion.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = () => localStorage.getItem('token');
const CADA = 30000;
const MAX_HISTORIAL = 16;
const CLAVE_AUTO = 'steam_cf_auto';
const svg = (trazos) => `<svg viewBox="0 0 24 24" aria-hidden="true">${trazos}</svg>`;
const horaCorta = (d) => d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit' });

/* ── Tiempo ── */
function duracion(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ${min % 60 ? `${min % 60} min` : ''}`.trim() : `${Math.floor(h / 24)} d`;
}
/** Como duracion(), pero con segundos cuando queda poco (para la cuenta regresiva de la sesión). */
function duracionFina(ms) {
  if (ms >= 10 * 60000) return duracion(ms);
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}
function antiguedad(f) {
  const dias = Math.floor((Date.now() - new Date(f).getTime()) / 86400000);
  if (!Number.isFinite(dias)) return '';
  if (dias < 1) return 'Creada hoy';
  if (dias < 30) return `Hace ${dias} ${dias === 1 ? 'día' : 'días'}`;
  const meses = Math.floor(dias / 30.44);
  if (meses < 12) return `Hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;
  const anios = Math.floor(dias / 365.25);
  return `Hace ${anios} ${anios === 1 ? 'año' : 'años'}`;
}

/* ── Perfil ── */
const ICONOS = {
  correo: '<rect x="2" y="4" width="20" height="16" rx="2"/><path class="cf-solapa" d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  rol: '<path class="cf-escudo" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path class="cf-marca" d="m9 12 2 2 4-4"/>',
  cuenta: '<path class="cf-anillas" d="M8 2v4M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/>',
  sesion: '<circle cx="12" cy="13" r="8"/><path class="cf-aguja" d="M12 9v4l2 2"/><path d="M10 2h4"/>',
  camara: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  lapiz: '<path d="M12 20h9"/><path d="M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.86.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.86z"/>',
};

/** Datos de la sesión leídos del token: cuánto queda, % restante y desde cuándo. null si no se puede leer. */
function sesionInfo() {
  try {
    const p = leerToken(token());
    if (!p?.exp || !p?.iat) return null;
    const resta = p.exp * 1000 - Date.now();
    return { resta, pct: Math.max(0, Math.min(100, Math.round((resta / ((p.exp - p.iat) * 1000)) * 100))), inicio: Date.now() - p.iat * 1000 };
  } catch { return null; }   // sin token legible: no se muestra la tarjeta de sesión
}

function perfilHTML(u) {
  const iniciales = (u.nombre_completo || 'A').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const foto = /^(https:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(u.foto_perfil || '') ? `<img src="${esc(u.foto_perfil)}" alt="" referrerpolicy="no-referrer">` : '';
  const sesion = sesionInfo();
  const hayAjustes = !!$('btnAjustesCuenta');
  const datos = [
    { clase: 'c-azul', icono: 'correo', etiqueta: 'Correo', valor: esc(u.email), extra: `<button type="button" class="cf-copiar" data-copiar="${esc(u.email)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg><span aria-live="polite">Copiar</span></button>` },
    { clase: 'c-verde', icono: 'rol', etiqueta: 'Rol', valor: 'Administrador general', sub: 'Acceso completo al panel' },
    { clase: 'c-morado', icono: 'cuenta', etiqueta: 'Cuenta creada', valor: u.creado_en ? new Date(u.creado_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '—', sub: u.creado_en ? antiguedad(u.creado_en) : '' },
  ];
  if (sesion) {
    datos.push({
      clase: sesion.pct < 15 ? 'c-rojo' : 'c-dorado', icono: 'sesion', etiqueta: 'Tu sesión', attrs: ' data-sesion',
      valor: sesion.resta > 0 ? `Vence en ${duracionFina(sesion.resta)}` : 'Vencida',
      sub: `Iniciaste hace ${duracion(sesion.inicio)}`,
      extra: `<span class="cf-sesion-barra" title="${sesion.pct}% de la sesión restante"><span style="--avance:${sesion.pct}"></span></span>`,
    });
  }
  return `
    <div class="cf-cabecera">
      <div class="cf-avatar${hayAjustes ? ' editable' : ''}"${hayAjustes ? ' role="button" tabindex="0" aria-label="Cambiar foto de perfil" title="Cambiar foto"' : ''}>
        <span>${esc(iniciales)}</span>${foto}
        ${hayAjustes ? `<span class="cf-avatar-capa" aria-hidden="true">${svg(ICONOS.camara)}<small>Cambiar</small></span>` : ''}
        <i class="cf-en-linea" aria-hidden="true"></i>
      </div>
      <div class="cf-identidad">
        <h3>${esc(u.nombre_completo || 'Administrador')}</h3>
        <div class="cf-chips"><span class="cf-chip activo"><i aria-hidden="true"></i>Cuenta activa</span><span class="cf-chip">Administrador general</span></div>
      </div>
      ${hayAjustes ? `<div class="cf-acciones">
        <button type="button" class="cf-accion principal" data-accion="cuenta">${svg(ICONOS.lapiz)}Editar mi cuenta</button>
        <button type="button" class="cf-accion" data-accion="foto">${svg(ICONOS.camara)}Cambiar foto</button>
      </div>` : ''}
    </div>
    <div class="cf-datos">${datos.map((d, i) => `
      <article class="cf-dato ${d.clase}" style="--i:${i}"${d.attrs || ''}>
        <span class="cf-icono">${svg(ICONOS[d.icono])}</span>
        <div class="cf-texto">
          <span class="cf-etiqueta">${d.etiqueta}</span>
          <strong class="cf-valor">${d.valor}</strong>
          ${d.sub ? `<span class="cf-sub">${esc(d.sub)}</span>` : ''}
          ${d.extra || ''}
        </div>
      </article>`).join('')}</div>`;
}

/** Cuenta regresiva de la tarjeta "Tu sesión" (se llama cada segundo mientras la pestaña está a la vista). */
function actualizarSesion() {
  const tarjeta = document.querySelector('#cfPerfil .cf-dato[data-sesion]');
  const s = tarjeta && sesionInfo();
  if (!s) return;
  tarjeta.querySelector('.cf-valor').textContent = s.resta > 0 ? `Vence en ${duracionFina(s.resta)}` : 'Vencida';
  tarjeta.querySelector('.cf-sub').textContent = `Iniciaste hace ${duracion(s.inicio)}`;
  const barra = tarjeta.querySelector('.cf-sesion-barra');
  barra.title = `${s.pct}% de la sesión restante`;
  barra.firstElementChild.style.setProperty('--avance', s.pct);
  tarjeta.classList.toggle('c-rojo', s.pct < 15);
  tarjeta.classList.toggle('c-dorado', s.pct >= 15);
}

async function cargarPerfil() {
  const caja = $('cfPerfil');
  if (!caja) return;
  try {
    const r = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token()}` } });
    if (!r.ok) throw new Error(r.status);
    const { user } = await r.json();
    if (!user) throw new Error('sin usuario');
    caja.innerHTML = perfilHTML(user);
    caja.querySelector('.cf-avatar img')?.addEventListener('error', (e) => e.currentTarget.remove());
  } catch {
    caja.innerHTML = '<div class="cf-error">No se pudo cargar tu perfil. <button type="button" class="cf-boton" data-reintentar>Reintentar</button></div>';
  }
}

/** Abre el modal de Ajustes de cuenta (scripts/ajustes.js); con foto=true salta a la sección "Foto de perfil". */
function abrirAjustes(foto) {
  const boton = $('btnAjustesCuenta');
  if (!boton) return;
  boton.click();
  if (foto) setTimeout(() => document.querySelector('#modalAjustesCuenta .ajm-nav-btn[data-ir="ajmSecFoto"]')?.click(), 80);
}

/* ── Estado del sistema ── */
const historial = []; // { ms, ok, hora }
let comprobando = false;
let proxima = 0;       // cuándo toca la siguiente comprobación automática

const ICONO_RESUMEN = {
  ok: '<path d="M20 6 9 17l-5-5"/>',
  lento: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/>',
  falla: '<path d="M12 9v4M12 17h.01"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>',
};

async function comprobar() {
  if (comprobando) return;
  comprobando = true;
  $('cfComprobar')?.classList.add('girando');
  pintarCuenta();
  const inicio = performance.now();
  let api = false;
  let db = false;
  let horaDb = null;
  try {
    const r = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    api = true; // el servidor respondió (aunque la base de datos falle)
    const d = await r.json().catch(() => ({}));
    db = r.ok && d.status === 'ok';
    horaDb = d.db_time || null;
  } catch { /* sin respuesta del servidor */ }
  const ms = Math.round(performance.now() - inicio);
  historial.push({ ms, ok: api && db, hora: new Date() });
  if (historial.length > MAX_HISTORIAL) historial.shift();
  pintarEstado({ api, db, ms, horaDb });
  comprobando = false;
  proxima = Date.now() + CADA;
  $('cfComprobar')?.classList.remove('girando');
  pintarCuenta();
}

function pintarResumen({ api, db, ms }) {
  const caja = $('cfResumen');
  if (!caja) return;
  let tipo, titulo, texto;
  if (!api) { tipo = 'falla'; titulo = 'El servidor no responde'; texto = 'El panel no puede comunicarse con la API: nadie puede entrar ni guardar. Revisa que el servidor esté encendido.'; }
  else if (!db) { tipo = 'falla'; titulo = 'La base de datos no responde'; texto = 'El servidor está encendido, pero no puede leer ni guardar datos. Revisa que PostgreSQL esté en marcha.'; }
  else if (ms >= 600) { tipo = 'lento'; titulo = 'Funciona, pero responde lento'; texto = `Tardó ${ms} ms. Guardar o cargar puede sentirse lento; si sigue así, revisa la red o el servidor.`; }
  else { tipo = 'ok'; titulo = 'Todo funciona correctamente'; texto = 'Alumnos y maestros pueden entrar, construir y guardar sin problema.'; }
  caja.className = `cf-resumen ${tipo}`;
  caja.innerHTML = `<span class="cf-resumen-ico" aria-hidden="true">${svg(ICONO_RESUMEN[tipo])}</span><div><strong>${titulo}</strong><span>${esc(texto)}</span></div>`;
}

function pintarMetricas() {
  const caja = $('cfMetricas');
  if (!caja || !historial.length) return;
  const buenas = historial.filter((h) => h.ok).map((h) => h.ms);
  const disp = Math.round((buenas.length / historial.length) * 100);
  const prom = buenas.length ? Math.round(buenas.reduce((a, b) => a + b, 0) / buenas.length) : null;
  const metricas = [
    { etiqueta: 'Promedio', valor: prom == null ? '—' : `${prom} ms`, ayuda: 'Lo normal' },
    { etiqueta: 'Más rápida', valor: buenas.length ? `${Math.min(...buenas)} ms` : '—', ayuda: 'La mejor' },
    { etiqueta: 'Más lenta', valor: buenas.length ? `${Math.max(...buenas)} ms` : '—', ayuda: 'La peor' },
    { etiqueta: 'Disponibilidad', valor: `${disp}%`, ayuda: `${buenas.length} de ${historial.length} bien`, clase: disp === 100 ? 'bien' : disp >= 80 ? 'regular' : 'mal' },
  ];
  caja.innerHTML = metricas.map((m) => `
    <div class="cf-metrica${m.clase ? ` ${m.clase}` : ''}" title="${esc(m.ayuda)}">
      <span>${m.etiqueta}</span><strong>${m.valor}</strong><small>${esc(m.ayuda)}</small>
    </div>`).join('');
}

function pintarEstado({ api, db, ms, horaDb }) {
  const velocidad = ms < 150 ? 'Rápido' : ms < 600 ? 'Normal' : 'Lento';
  const servicios = [
    { nombre: 'Servidor (API)', ok: api, detalle: api ? `${velocidad} · ${ms} ms` : 'Sin respuesta', icono: '<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/>' },
    { nombre: 'Base de datos', ok: db, detalle: db ? 'PostgreSQL conectada' : api ? 'El servidor no pudo consultarla' : 'Sin datos del servidor', icono: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>' },
  ];
  $('cfServicios').innerHTML = servicios.map((s) => `
    <div class="cf-servicio ${s.ok ? 'ok' : 'falla'}">
      <span class="cf-servicio-icono">${svg(s.icono)}</span>
      <div><strong>${s.nombre}</strong><span>${esc(s.detalle)}</span></div>
      <span class="cf-semaforo"><i aria-hidden="true"></i>${s.ok ? 'En línea' : 'Con problemas'}</span>
    </div>`).join('');
  $('cfEstadoHora').textContent = `Última comprobación: ${horaCorta(new Date())}${horaDb ? ` · hora del servidor ${new Date(horaDb).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}` : ''}`;
  pintarResumen({ api, db, ms });
  pintarMetricas();
  // Las ranuras vacías dejan ver cuántas comprobaciones faltan para llenar el historial.
  const max = Math.max(1, ...historial.map((h) => h.ms)); // la barra más alta = la respuesta más lenta (el tooltip da los ms)
  const vacias = '<span class="cf-barra vacia" aria-hidden="true"></span>'.repeat(MAX_HISTORIAL - historial.length);
  $('cfBarras').innerHTML = vacias + historial.map((h, i) => {
    const tip = `${horaCorta(h.hora)} · ${h.ok ? `${h.ms} ms` : 'falló'}`;
    return `<span class="cf-barra${h.ok ? '' : ' falla'}${i === historial.length - 1 ? ' nueva' : ''}" style="--alto:${Math.round((h.ms / max) * 100)}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"></span>`;
  }).join('');
  // Las tarjetas del entorno muestran si su servicio está en línea.
  document.querySelectorAll('#cfTecnologias [data-servicio]').forEach((t) => {
    const ok = t.dataset.servicio === 'db' ? db : api;
    t.classList.toggle('en-linea', ok);
    t.classList.toggle('caido', !ok);
  });
}

function autoActivo() { return $('cfAuto')?.checked !== false; }

/** Texto junto al interruptor "Automático": cuánto falta para la siguiente comprobación. */
function pintarCuenta() {
  const caja = $('cfCuenta');
  if (!caja) return;
  if (comprobando) { caja.textContent = '· comprobando…'; return; }
  if (!autoActivo() || !proxima) { caja.textContent = ''; return; }
  caja.textContent = `· en ${Math.max(0, Math.ceil((proxima - Date.now()) / 1000))} s`;
}

/* ── Entorno educativo y atajos ── */
const TECNOLOGIAS = [
  { nombre: 'Babylon.js', version: '9.1', rol: 'Render 3D del simulador', color: 'rojo', icono: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/>', mas: 'Dibuja en 3D la casa que construye cada alumno: terreno, muros, techo y cámara. Corre dentro del navegador, sin instalar nada.' },
  { nombre: 'PostgreSQL', version: '', rol: 'Base de datos', color: 'azul', servicio: 'db', icono: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>', mas: 'Guarda usuarios, proyectos, avances y calificaciones. Si se detiene, nadie puede entrar ni guardar.' },
  { nombre: 'JWT + Google', version: '', rol: 'Inicio de sesión seguro', color: 'verde', icono: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>', mas: 'Al entrar, cada persona recibe una credencial firmada que caduca sola. También se puede entrar con la cuenta de Google.' },
  { nombre: 'Express', version: '4', rol: 'Servidor de la API', color: 'gris', servicio: 'api', icono: '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>', mas: 'Recibe las peticiones del panel y del simulador, revisa los permisos de cada rol y responde con los datos.' },
  { nombre: 'Chart.js', version: '4.5', rol: 'Gráficas del panel', color: 'dorado', icono: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9M13 17V5M8 17v-3"/>', mas: 'Dibuja las gráficas de Resumen y Estadísticas a partir de los datos del servidor.' },
  { nombre: 'Vite', version: '5', rol: 'Herramienta de desarrollo', color: 'morado', icono: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>', mas: 'Sirve las páginas mientras se desarrolla y las empaqueta, ligeras, para publicarlas.' },
];
const ATAJOS = [
  { nombre: 'Nuevo usuario', sub: 'Abre el formulario', color: 'verde', icono: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>', accion: () => document.getElementById('btnAddUser')?.click() },
  { nombre: 'Usuarios', sub: 'Directorio y roles', color: 'azul', icono: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>', accion: () => window.switchTab?.('tab-usuarios') },
  { nombre: 'Actividad y Logs', sub: 'Lo que pasa en vivo', color: 'morado', icono: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', accion: () => window.switchTab?.('tab-actividad') },
  { nombre: 'Soporte técnico', sub: 'Mensajes de usuarios', color: 'rojo', icono: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>', accion: () => window.switchTab?.('tab-soporte') },
  { nombre: 'Exportar reporte', sub: 'CSV de alumnos', color: 'dorado', icono: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>', accion: () => document.getElementById('btnExportCSV')?.click() },
];

function pintarFijos() {
  $('cfTecnologias').innerHTML = TECNOLOGIAS.map((t, i) => `
    <button type="button" class="cf-tec c-${t.color}" style="--i:${i}" data-tec="${i}" aria-expanded="false"${t.servicio ? ` data-servicio="${t.servicio}"` : ''}>
      <span class="cf-tec-fila">
        <span class="cf-tec-icono">${svg(t.icono)}</span>
        ${t.servicio ? '<span class="cf-tec-estado" title="Estado según la última comprobación"><i aria-hidden="true"></i></span>' : ''}
        <span class="cf-tec-mas-ico" aria-hidden="true">+</span>
      </span>
      <strong>${t.nombre}${t.version ? ` <small>v${t.version}</small>` : ''}</strong>
      <span class="cf-tec-rol">${t.rol}</span>
      <span class="cf-tec-mas"><span><b>¿Para qué sirve?</b> ${t.mas}</span></span>
    </button>`).join('');
  $('cfAtajos').innerHTML = ATAJOS.map((a, i) => `
    <button type="button" class="cf-atajo c-${a.color}" data-atajo="${i}" style="--i:${i}">
      <span class="cf-tec-icono">${svg(a.icono)}</span>
      <span><strong>${a.nombre}</strong><small>${a.sub}</small></span>
      <span class="cf-flecha" aria-hidden="true">→</span>
    </button>`).join('');
}

/* ── Arranque ── */
function iniciar() {
  const vista = $('tab-configuracion');
  if (!vista || !$('cfPerfil')) return;
  pintarFijos();
  cargarPerfil();
  window.addEventListener('steam:foto-actualizada', () => cargarPerfil());   // la foto cambió desde el modal de Ajustes de cuenta (scripts/ajustes.js)

  $('cfPerfil').addEventListener('click', async (e) => {
    if (e.target.closest('[data-reintentar]')) { cargarPerfil(); return; }
    const accion = e.target.closest('[data-accion]');
    if (accion) { abrirAjustes(accion.dataset.accion === 'foto'); return; }
    if (e.target.closest('.cf-avatar.editable')) { abrirAjustes(true); return; }
    const boton = e.target.closest('.cf-copiar');
    if (!boton) return;
    let ok = true;
    try { await navigator.clipboard.writeText(boton.dataset.copiar); } catch { ok = false; }
    const texto = boton.querySelector('span');
    boton.classList.remove('copiado', 'fallo');
    void boton.offsetWidth;
    boton.classList.add(ok ? 'copiado' : 'fallo');
    texto.textContent = ok ? '¡Copiado!' : 'No se pudo';
    clearTimeout(boton._regreso);
    boton._regreso = setTimeout(() => { boton.classList.remove('copiado', 'fallo'); texto.textContent = 'Copiar'; }, 1800);
  });
  $('cfPerfil').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.cf-avatar.editable')) { e.preventDefault(); abrirAjustes(true); }
  });
  $('cfComprobar')?.addEventListener('click', comprobar);
  $('cfTecnologias').addEventListener('click', (e) => {
    const tarjeta = e.target.closest('.cf-tec');
    if (!tarjeta) return;
    const abrir = tarjeta.getAttribute('aria-expanded') !== 'true';
    $('cfTecnologias').querySelectorAll('.cf-tec[aria-expanded="true"]').forEach((t) => t.setAttribute('aria-expanded', 'false'));
    tarjeta.setAttribute('aria-expanded', String(abrir));
  });
  $('cfAtajos').addEventListener('click', (e) => {
    const atajo = e.target.closest('.cf-atajo');
    if (atajo) ATAJOS[Number(atajo.dataset.atajo)]?.accion();
  });

  const auto = $('cfAuto');
  if (auto) {
    auto.checked = localStorage.getItem(CLAVE_AUTO) !== 'no';
    auto.addEventListener('change', () => {
      localStorage.setItem(CLAVE_AUTO, auto.checked ? 'si' : 'no');
      if (auto.checked) proxima = Date.now() + CADA;
      pintarCuenta();
    });
  }

  // El estado se comprueba al abrir la pestaña y, con "Automático", cada 30 s mientras está a la vista.
  const visible = () => vista.classList.contains('active') && !document.hidden;
  new MutationObserver(() => { if (visible()) comprobar(); }).observe(vista, { attributes: true, attributeFilter: ['class'] });
  setInterval(() => {
    if (!visible()) return;
    actualizarSesion();
    if (autoActivo() && proxima && Date.now() >= proxima) comprobar();
    else pintarCuenta();
  }, 1000);
  if (visible()) comprobar();
}

iniciar();
