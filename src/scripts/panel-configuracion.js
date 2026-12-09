// Panel Administrativo · pestaña "Configuración": perfil, estado del sistema, entorno y atajos.
// - Perfil (GET /api/auth/me): avatar (foto de Google o iniciales; da una vuelta al hacer clic), correo con
//   botón para copiarlo, rol, antigüedad de la cuenta y cuánto le queda a la sesión (del propio token).
// - Estado del sistema (GET /api/health, ya existente): servidor y base de datos con tiempo de respuesta;
//   se comprueba al abrir la pestaña, cada 30 s mientras está a la vista y con el botón "Comprobar ahora".
// - Entorno educativo (versiones de package.json) y atajos a lo más usado del panel.
// Solo lee datos; no cambia nada del servidor. Estilos en Css/panel-configuracion.css.
import { leerToken } from './sesion.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reducirMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)');
const token = () => localStorage.getItem('token');
const CADA = 30000;
const svg = (trazos) => `<svg viewBox="0 0 24 24" aria-hidden="true">${trazos}</svg>`;

/* ── Tiempo ── */
function duracion(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ${min % 60 ? `${min % 60} min` : ''}`.trim() : `${Math.floor(h / 24)} d`;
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
};

function perfilHTML(u) {
  const iniciales = (u.nombre_completo || 'A').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const foto = /^(https:\/\/|data:image\/(?:jpeg|png|webp);base64,)/i.test(u.foto_perfil || '') ? `<img src="${esc(u.foto_perfil)}" alt="" referrerpolicy="no-referrer">` : '';
  let sesion = null;
  try {
    const p = leerToken(token());
    if (p?.exp && p?.iat) {
      const resta = p.exp * 1000 - Date.now();
      sesion = { resta, pct: Math.max(0, Math.min(100, Math.round((resta / ((p.exp - p.iat) * 1000)) * 100))), inicio: Date.now() - p.iat * 1000 };
    }
  } catch { /* sin token legible: no se muestra la tarjeta de sesión */ }
  const datos = [
    { clase: 'c-azul', icono: 'correo', etiqueta: 'Correo', valor: esc(u.email), extra: `<button type="button" class="cf-copiar" data-copiar="${esc(u.email)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg><span aria-live="polite">Copiar</span></button>` },
    { clase: 'c-verde', icono: 'rol', etiqueta: 'Rol', valor: 'Administrador general', sub: 'Acceso completo al panel' },
    { clase: 'c-morado', icono: 'cuenta', etiqueta: 'Cuenta creada', valor: u.creado_en ? new Date(u.creado_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '—', sub: u.creado_en ? antiguedad(u.creado_en) : '' },
  ];
  if (sesion) {
    datos.push({
      clase: sesion.pct < 15 ? 'c-rojo' : 'c-dorado', icono: 'sesion', etiqueta: 'Tu sesión',
      valor: sesion.resta > 0 ? `Vence en ${duracion(sesion.resta)}` : 'Vencida',
      sub: `Iniciaste hace ${duracion(sesion.inicio)}`,
      extra: `<span class="cf-sesion-barra" title="${sesion.pct}% de la sesión restante"><span style="--avance:${sesion.pct}"></span></span>`,
    });
  }
  return `
    <div class="cf-cabecera">
      <div class="cf-avatar" title="¡Hola!"><span>${esc(iniciales)}</span>${foto}<i class="cf-en-linea" aria-hidden="true"></i></div>
      <div class="cf-identidad">
        <h3>${esc(u.nombre_completo || 'Administrador')}</h3>
        <div class="cf-chips"><span class="cf-chip activo"><i aria-hidden="true"></i>Cuenta activa</span><span class="cf-chip">Administrador general</span></div>
      </div>
    </div>
    <div class="cf-datos">${datos.map((d, i) => `
      <article class="cf-dato ${d.clase}" style="--i:${i}">
        <span class="cf-icono">${svg(ICONOS[d.icono])}</span>
        <div class="cf-texto">
          <span class="cf-etiqueta">${d.etiqueta}</span>
          <strong class="cf-valor">${d.valor}</strong>
          ${d.sub ? `<span class="cf-sub">${esc(d.sub)}</span>` : ''}
          ${d.extra || ''}
        </div>
      </article>`).join('')}</div>`;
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

/* ── Estado del sistema ── */
const historial = []; // { ms, ok, hora }
let comprobando = false;

async function comprobar() {
  if (comprobando) return;
  comprobando = true;
  $('cfComprobar')?.classList.add('girando');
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
  if (historial.length > 16) historial.shift();
  pintarEstado({ api, db, ms, horaDb });
  comprobando = false;
  $('cfComprobar')?.classList.remove('girando');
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
  const hora = new Date().toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  $('cfEstadoHora').textContent = `Última comprobación: ${hora}${horaDb ? ` · hora del servidor ${new Date(horaDb).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}` : ''}`;
  const max = Math.max(1, ...historial.map((h) => h.ms)); // la barra más alta = la respuesta más lenta (el tooltip da los ms)
  $('cfBarras').innerHTML = historial.map((h, i) => {
    const tip = `${h.hora.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit' })} · ${h.ok ? `${h.ms} ms` : 'falló'}`;
    return `<span class="cf-barra${h.ok ? '' : ' falla'}${i === historial.length - 1 ? ' nueva' : ''}" style="--alto:${Math.round((h.ms / max) * 100)}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"></span>`;
  }).join('');
}

/* ── Entorno educativo y atajos ── */
const TECNOLOGIAS = [
  { nombre: 'Babylon.js', version: '9.1', rol: 'Render 3D del simulador', color: 'rojo', icono: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/>' },
  { nombre: 'PostgreSQL', version: '', rol: 'Base de datos', color: 'azul', icono: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>' },
  { nombre: 'JWT + Google', version: '', rol: 'Inicio de sesión seguro', color: 'verde', icono: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>' },
  { nombre: 'Express', version: '4', rol: 'Servidor de la API', color: 'gris', icono: '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>' },
  { nombre: 'Chart.js', version: '4.5', rol: 'Gráficas del panel', color: 'dorado', icono: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9M13 17V5M8 17v-3"/>' },
  { nombre: 'Vite', version: '5', rol: 'Herramienta de desarrollo', color: 'morado', icono: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>' },
];
const ATAJOS = [
  { nombre: 'Nuevo usuario', sub: 'Abre el formulario', color: 'verde', icono: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>', accion: () => document.getElementById('btnAddUser')?.click() },
  { nombre: 'Usuarios', sub: 'Directorio y roles', color: 'azul', icono: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>', accion: () => window.switchTab?.('tab-usuarios') },
  { nombre: 'Actividad y Logs', sub: 'Lo que pasa en vivo', color: 'morado', icono: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', accion: () => window.switchTab?.('tab-actividad') },
  { nombre: 'Exportar reporte', sub: 'CSV de alumnos', color: 'dorado', icono: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>', accion: () => document.getElementById('btnExportCSV')?.click() },
];

function pintarFijos() {
  $('cfTecnologias').innerHTML = TECNOLOGIAS.map((t, i) => `
    <div class="cf-tec c-${t.color}" style="--i:${i}" tabindex="0">
      <span class="cf-tec-icono">${svg(t.icono)}</span>
      <strong>${t.nombre}${t.version ? ` <small>v${t.version}</small>` : ''}</strong>
      <span>${t.rol}</span>
    </div>`).join('');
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
    const avatar = e.target.closest('.cf-avatar');
    if (avatar && !reducirMovimiento.matches) {
      avatar.classList.remove('gira');
      void avatar.offsetWidth;
      avatar.classList.add('gira');
      return;
    }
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
  $('cfPerfil').addEventListener('animationend', (e) => { if (e.animationName === 'cf-voltea') e.target.classList.remove('gira'); });
  $('cfComprobar')?.addEventListener('click', comprobar);
  $('cfAtajos').addEventListener('click', (e) => {
    const atajo = e.target.closest('.cf-atajo');
    if (atajo) ATAJOS[Number(atajo.dataset.atajo)]?.accion();
  });

  // El estado se comprueba al abrir la pestaña y cada 30 s mientras está a la vista
  const visible = () => vista.classList.contains('active') && !document.hidden;
  new MutationObserver(() => { if (visible()) comprobar(); }).observe(vista, { attributes: true, attributeFilter: ['class'] });
  setInterval(() => { if (visible()) comprobar(); }, CADA);
  if (visible()) comprobar();
}

iniciar();
