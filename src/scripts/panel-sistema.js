// Panel Administrativo · pestaña "Configuración": bloques del sistema (se suman a scripts/panel-configuracion.js).
// - Datos de la plataforma (GET /api/admin/sistema, solo lectura): conteos, base de datos y servidor.
// Estilos en Css/panel-sistema.css. Los permisos los valida el servidor (solo admin).

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const token = () => localStorage.getItem('token');
const svg = (trazos) => `<svg viewBox="0 0 24 24" aria-hidden="true">${trazos}</svg>`;
const numero = (n) => Number(n || 0).toLocaleString('es-MX');

/** Petición con 15 s de espera. Nunca lanza: { ok, status, datos }; status 0 si no hubo red. */
async function pedir(url, opciones = {}) {
  try {
    const res = await fetch(url, {
      ...opciones,
      headers: { Authorization: `Bearer ${token()}`, ...(opciones.body ? { 'Content-Type': 'application/json' } : {}), ...(opciones.headers || {}) },
      signal: AbortSignal.timeout(15000),
    });
    let datos = null;
    try { datos = await res.json(); } catch { /* sin cuerpo JSON */ }
    return { ok: res.ok, status: res.status, datos };
  } catch {
    return { ok: false, status: 0, datos: null };
  }
}
const motivo = (r, accion) => r.status === 0 ? `No se pudo ${accion}: revisa tu conexión.`
  : r.status === 404 ? `No se pudo ${accion}: reinicia el servidor para activar esta función.`
  : (r.datos?.error || `No se pudo ${accion} (error ${r.status}).`);

function tamano(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let v = b / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString('es-MX', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${u[i]}`;
}
function encendido(seg) {
  const s = Number(seg) || 0;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${Math.max(m, 0)} min`;
}

/* ═════════ 1. Datos de la plataforma ═════════ */
const ICO_DATOS = {
  usuarios: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  casa: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  foro: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  soporte: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  actividad: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cubo: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5"/><path d="M12 12v10"/>',
};
let datosCargando = false;

async function cargarDatos() {
  const cuerpo = $('psDatosCuerpo');
  if (!cuerpo || datosCargando) return;
  datosCargando = true;
  $('psDatosRecargar')?.classList.add('girando');
  if (!cuerpo.children.length) cuerpo.innerHTML = '<div class="ps-esqueleto"></div>';
  const r = await pedir('/api/admin/sistema');
  datosCargando = false;
  $('psDatosRecargar')?.classList.remove('girando');
  if (!r.ok || !r.datos?.conteos) {
    $('psDatosHora').textContent = 'Sin datos';
    cuerpo.innerHTML = `<div class="ps-aviso error">${esc(motivo(r, 'cargar los datos'))}</div>`;
    return;
  }
  const { conteos: c, base_datos: bd, servidor: sv } = r.datos;
  $('psDatosHora').textContent = `Actualizado a las ${new Date().toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}`;
  const tile = (ico, valor, etiqueta, detalle, color) => `
    <div class="ps-dato c-${color}">
      <span class="ps-dato-ico">${svg(ICO_DATOS[ico])}</span>
      <div><strong>${numero(valor)}</strong><span>${etiqueta}</span>${detalle ? `<small>${detalle}</small>` : ''}</div>
    </div>`;
  const maxTabla = Math.max(1, ...bd.tablas.map((t) => t.bytes));
  cuerpo.innerHTML = `
    <div class="ps-datos">
      ${tile('usuarios', c.usuarios, 'Usuarios', `${numero(c.alumnos)} alumnos · ${numero(c.maestros)} maestros · ${numero(c.admins)} admins`, 'verde')}
      ${tile('casa', c.casas, 'Casas guardadas', `${numero(c.entregas)} entregadas · ${numero(c.proyectos)} proyectos`, 'azul')}
      ${tile('foro', c.preguntas, 'Preguntas del foro', `${numero(c.respuestas)} respuestas`, 'morado')}
      ${tile('soporte', c.tickets_abiertos, 'Tickets abiertos', `${numero(c.tickets)} en total`, c.tickets_abiertos ? 'dorado' : 'gris')}
      ${tile('cubo', c.sesiones, 'Sesiones en el simulador', '', 'rojo')}
      ${tile('actividad', c.actividad, 'Registros de actividad', '', 'gris')}
    </div>
    <div class="ps-columnas">
      <div class="ps-panel">
        <h4>Base de datos <span>PostgreSQL ${esc(bd.version)}</span></h4>
        <div class="ps-grande">${tamano(bd.bytes)}<small>en disco</small></div>
        <ul class="ps-tablas">
          ${bd.tablas.map((t) => `<li><span>${esc(t.tabla)}</span><i style="--w:${Math.max(4, Math.round((t.bytes / maxTabla) * 100))}%"></i><b>${tamano(t.bytes)}</b></li>`).join('')}
        </ul>
      </div>
      <div class="ps-panel">
        <h4>Servidor <span>${esc(sv.entorno)}</span></h4>
        <dl class="ps-servidor">
          <div><dt>Encendido desde hace</dt><dd>${encendido(sv.encendido_s)}</dd></div>
          <div><dt>Memoria en uso</dt><dd>${tamano(sv.memoria_bytes)}</dd></div>
          <div><dt>Node.js</dt><dd>${esc(sv.node)}</dd></div>
          <div><dt>Sistema</dt><dd>${esc({ win32: 'Windows', linux: 'Linux', darwin: 'macOS' }[sv.plataforma] || sv.plataforma)}</dd></div>
        </dl>
      </div>
    </div>`;
}

/* ═════════ 2. Exportar y respaldos (GET /api/admin/exportar/:tipo y el CSV de soporte que ya existía) ═════════ */
const EXPORTES = [
  { tipo: 'usuarios', nombre: 'Usuarios', sub: 'Nombre, correo, rol, carrera y registro', color: 'verde', url: '/api/admin/exportar/usuarios', icono: ICO_DATOS.usuarios },
  { tipo: 'calificaciones', nombre: 'Calificaciones', sub: 'Alumno, curso, práctica y nota', color: 'dorado', url: '/api/admin/exportar/calificaciones', icono: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>' },
  { tipo: 'entregas', nombre: 'Casas y entregas', sub: 'Último guardado y fecha de entrega', color: 'azul', url: '/api/admin/exportar/entregas', icono: ICO_DATOS.casa },
  { tipo: 'actividad', nombre: 'Registro de actividad', sub: 'Hasta los 50 000 eventos más recientes', color: 'morado', url: '/api/admin/exportar/actividad', icono: ICO_DATOS.actividad },
  { tipo: 'soporte', nombre: 'Tickets de soporte', sub: 'Folio, estado, prioridad y descripción', color: 'rojo', url: '/api/soporte/admin/exportar.csv', icono: ICO_DATOS.soporte },
];
const ICO_BAJAR = '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>';

function pintarExportes() {
  $('psExportes').innerHTML = EXPORTES.map((e, i) => `
    <button type="button" class="ps-exporte ps-c-${e.color}" data-exporte="${i}" style="--i:${i}">
      <span class="ps-icono">${svg(e.icono)}</span>
      <span class="ps-exporte-txt"><strong>${e.nombre}</strong><small>${e.sub}</small></span>
      <span class="ps-bajar">${svg(ICO_BAJAR)}</span>
    </button>`).join('');
}
/** Descarga con el token en la cabecera (un <a href> no puede mandarlo) y guarda el archivo con el nombre que da el servidor. */
async function descargar(i, boton) {
  const e = EXPORTES[i];
  if (!e || boton.classList.contains('bajando')) return;
  const msg = $('psExportarMsg');
  boton.classList.add('bajando');
  msg.className = 'ps-nota'; msg.textContent = `Preparando «${e.nombre}»…`;
  try {
    const res = await fetch(e.url, { headers: { Authorization: `Bearer ${token()}` }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) {
      let datos = null; try { datos = await res.json(); } catch { /* no era JSON */ }
      throw Object.assign(new Error('http'), { r: { status: res.status, datos } });
    }
    const blob = await res.blob();
    const nombre = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || `steam-${e.tipo}.csv`;
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    msg.className = 'ps-nota ok'; msg.textContent = `Descargado: ${nombre}`;
  } catch (err) {
    msg.className = 'ps-nota error';
    msg.textContent = motivo(err.r || { status: 0 }, `exportar «${e.nombre}»`);
  } finally {
    boton.classList.remove('bajando');
  }
}

/* ═════════ 3. Preferencias del panel (localStorage: solo este navegador) ═════════
   · Tema: usa la misma clave que scripts/tema.js ('steam-tema'); «Automático» la borra y sigue al sistema.
   · Pestaña al abrir: solo cuando la dirección no trae ya una pestaña (#tab-…) ni un proyecto.
   · Vista compacta y reducir animaciones: clases en <html> (estilos en Css/panel-sistema.css). */
const PREF = { compacta: 'steam_pref_compacta', animaciones: 'steam_pref_sin_animaciones', inicio: 'steam_pref_inicio', tema: 'steam-tema' };
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const escribir = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };
const PESTANAS = [
  ['', 'Inicio (resumen)'], ['tab-usuarios', 'Usuarios'], ['tab-proyectos', 'Proyectos'], ['tab-estadisticas', 'Estadísticas'],
  ['tab-actividad', 'Actividad y Logs'], ['tab-soporte', 'Soporte técnico'], ['tab-catalogo', 'Catálogo de proyectos'], ['tab-foro', 'Foro de preguntas'], ['tab-configuracion', 'Configuración'],
].filter(([id]) => !id || document.getElementById(id));

function aplicarClases() {
  document.documentElement.classList.toggle('panel-compacto', leer(PREF.compacta) === 'si');
  document.documentElement.classList.toggle('panel-sin-animaciones', leer(PREF.animaciones) === 'si');
}
function aplicarTema(valor) {
  escribir(PREF.tema, valor === 'auto' ? null : valor);
  const tema = valor === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro') : valor;
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'oscuro' ? '#0e1613' : '#f6f5ef');
  document.querySelectorAll('.tema-boton').forEach((b) => b.setAttribute('aria-pressed', String(tema === 'oscuro')));
  document.dispatchEvent(new CustomEvent('steam:tema', { detail: { tema } }));   // las gráficas se vuelven a pintar
}
const interruptor = (id, titulo, sub, activo) => `
  <label class="ps-pref" for="${id}">
    <span class="ps-pref-txt"><strong>${titulo}</strong><small>${sub}</small></span>
    <input type="checkbox" id="${id}"${activo ? ' checked' : ''}><span class="ps-switch" aria-hidden="true"></span>
  </label>`;

function pintarPreferencias() {
  const temaActual = leer(PREF.tema) === 'claro' || leer(PREF.tema) === 'oscuro' ? leer(PREF.tema) : 'auto';
  const inicio = leer(PREF.inicio) || '';
  $('psPrefs').innerHTML = `
    <div class="ps-pref columna">
      <span class="ps-pref-txt"><strong>Tema</strong><small>«Automático» sigue al tema de tu computadora.</small></span>
      <div class="ps-segmentos" role="radiogroup" aria-label="Tema del panel">
        ${[['claro', 'Claro'], ['oscuro', 'Oscuro'], ['auto', 'Automático']].map(([v, t]) =>
          `<button type="button" role="radio" class="ps-segmento${v === temaActual ? ' activo' : ''}" data-tema="${v}" aria-checked="${v === temaActual}">${t}</button>`).join('')}
      </div>
    </div>
    <label class="ps-pref" for="psInicio">
      <span class="ps-pref-txt"><strong>Pestaña al abrir el panel</strong><small>La que se muestra al entrar.</small></span>
      <select id="psInicio" class="ps-select">${PESTANAS.map(([id, t]) => `<option value="${id}"${id === inicio ? ' selected' : ''}>${t}</option>`).join('')}</select>
    </label>
    ${interruptor('psCompacta', 'Vista compacta', 'Tablas y tarjetas más juntas: cabe más en la pantalla.', leer(PREF.compacta) === 'si')}
    ${interruptor('psAnimaciones', 'Reducir animaciones', 'Quita movimientos y transiciones del panel.', leer(PREF.animaciones) === 'si')}
    <p class="ps-nota" id="psPrefsMsg" role="status" aria-live="polite"></p>`;
}
function conectarPreferencias() {
  const aviso = (t) => { const m = $('psPrefsMsg'); m.className = 'ps-nota ok'; m.textContent = t; clearTimeout(m._t); m._t = setTimeout(() => { m.textContent = ''; }, 2200); };
  $('psPrefs').addEventListener('click', (e) => {
    const b = e.target.closest('.ps-segmento');
    if (!b) return;
    aplicarTema(b.dataset.tema);
    $('psPrefs').querySelectorAll('.ps-segmento').forEach((x) => { x.classList.toggle('activo', x === b); x.setAttribute('aria-checked', String(x === b)); });
    aviso('Tema guardado');
  });
  $('psPrefs').addEventListener('change', (e) => {
    if (e.target.id === 'psInicio') { escribir(PREF.inicio, e.target.value || null); aviso('Pestaña de inicio guardada'); }
    if (e.target.id === 'psCompacta') { escribir(PREF.compacta, e.target.checked ? 'si' : null); aplicarClases(); aviso('Preferencia guardada'); }
    if (e.target.id === 'psAnimaciones') { escribir(PREF.animaciones, e.target.checked ? 'si' : null); aplicarClases(); aviso('Preferencia guardada'); }
  });
  // Si el tema se cambia con el botón sol/luna de arriba, la preferencia se pone al día
  document.addEventListener('steam:tema', () => {
    const v = leer(PREF.tema) === 'claro' || leer(PREF.tema) === 'oscuro' ? leer(PREF.tema) : 'auto';
    $('psPrefs').querySelectorAll('.ps-segmento').forEach((x) => { x.classList.toggle('activo', x.dataset.tema === v); x.setAttribute('aria-checked', String(x.dataset.tema === v)); });
  });
}
// Se aplican en cuanto carga la página (también si no se abre Configuración)
aplicarClases();
{
  const inicio = leer(PREF.inicio);
  if (inicio && !location.hash && !new URLSearchParams(location.search).has('proyecto') && document.getElementById(inicio)) window.switchTab?.(inicio);
}

/* ═════════ 4. Ajustes de la plataforma (GET/PUT /api/admin/ajustes · server/ajustesSistema.js) ═════════
   Los interruptores solo preparan el cambio; se aplica con «Guardar cambios». Activar el mantenimiento o cerrar
   el registro pide confirmación. El servidor valida todo y es quien los hace cumplir. */
let ajustesServidor = null;      // lo último guardado
let cambiosAjustes = {};
let ultimosCambios = [];         // quién y cuándo cambió cada ajuste (para «Deshacer» sin volver a pedirlo)

const fechaCambio = (c) => c ? `Cambiado por ${esc(c.por || 'un administrador')} · ${new Date(c.actualizado_en).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Valor de fábrica';

function pintarAjustes(datos) {
  ultimosCambios = datos.cambios || [];
  ajustesServidor = { ...datos.ajustes };
  cambiosAjustes = {};
  const cambio = Object.fromEntries((datos.cambios || []).map((c) => [c.clave, c]));
  const a = ajustesServidor;
  const sw = (clave, titulo, sub, invertido = false) => `
    <label class="ps-ajuste" for="psA_${clave}" data-clave="${clave}">
      <span class="ps-pref-txt"><strong>${titulo}</strong><small>${sub}</small><em class="ps-cambio" title="${fechaCambio(cambio[clave])}">${fechaCambio(cambio[clave])}</em></span>
      <input type="checkbox" id="psA_${clave}" data-clave="${clave}"${a[clave] ? ' checked' : ''}${invertido ? ' data-alerta="1"' : ''}><span class="ps-switch" aria-hidden="true"></span>
    </label>`;
  $('psAjustesCuerpo').innerHTML = `
    <div class="ps-estado-plataforma" id="psEstadoPlataforma"></div>
    <div class="ps-ajustes-rejilla">
      <section class="ps-ajustes-grupo">
        <h4>Acceso</h4>
        ${sw('registro_abierto', 'Registro de cuentas nuevas', 'Si lo apagas, solo tú puedes crear usuarios (Usuarios → Nuevo usuario).')}
        ${sw('google_habilitado', 'Entrar con Google', 'Si lo apagas, se ocultan los botones de Google y el servidor rechaza ese acceso.')}
        ${sw('mantenimiento', 'Modo mantenimiento', 'Solo los administradores pueden entrar y usar la plataforma.', true)}
        <label class="ps-campo" for="psA_mensaje_mantenimiento" data-dep="mantenimiento">
          <span>Mensaje durante el mantenimiento <small>(opcional)</small></span>
          <textarea id="psA_mensaje_mantenimiento" data-clave="mensaje_mantenimiento" rows="2" maxlength="300" placeholder="La plataforma está en mantenimiento. Vuelve a intentarlo más tarde.">${esc(a.mensaje_mantenimiento)}</textarea>
        </label>
      </section>
      <section class="ps-ajustes-grupo">
        <h4>Comunicación</h4>
        <label class="ps-campo" for="psA_aviso_general">
          <span>Aviso general <small>(se ve arriba en los paneles de alumnos, maestros y administradores; vacío = sin aviso)</small></span>
          <textarea id="psA_aviso_general" data-clave="aviso_general" rows="3" maxlength="300" placeholder="Ej. El viernes no habrá clases; las entregas se reciben hasta el lunes.">${esc(a.aviso_general)}</textarea>
          <span class="ps-contador" data-para="aviso_general">${a.aviso_general.length}/300</span>
        </label>
        <div class="ps-campo">
          <span>Tipo de aviso</span>
          <div class="ps-segmentos ps-tipos" role="radiogroup" aria-label="Tipo de aviso">
            ${[['info', 'Información'], ['aviso', 'Importante'], ['urgente', 'Urgente']].map(([v, t]) =>
              `<button type="button" role="radio" class="ps-segmento t-${v}${a.aviso_tipo === v ? ' activo' : ''}" data-tipo="${v}" aria-checked="${a.aviso_tipo === v}">${t}</button>`).join('')}
          </div>
        </div>
        <div class="ps-vista-aviso" id="psVistaAviso" aria-hidden="true"></div>
      </section>
    </div>
    <div class="ps-ajustes-pie">
      <p class="ps-nota" id="psAjustesMsg" role="status" aria-live="polite"></p>
      <button type="button" class="ps-btn ghost" id="psAjustesDeshacer" disabled>Deshacer</button>
      <button type="submit" class="ps-btn primario" id="psAjustesGuardar" disabled>Guardar cambios</button>
    </div>`;
  refrescarVistaAjustes();
}

/** Lo que se ve según el borrador: estado general, campos dependientes, vista previa del aviso y botones. */
function refrescarVistaAjustes() {
  const v = { ...ajustesServidor, ...cambiosAjustes };
  const hay = Object.keys(cambiosAjustes).length > 0;
  $('psAjustesGuardar').disabled = !hay;
  $('psAjustesDeshacer').disabled = !hay;
  $('psAjustesForm').classList.toggle('con-cambios', hay);
  $('psAjustesCuerpo').querySelectorAll('[data-clave]').forEach((el) => el.closest('.ps-ajuste, .ps-campo')?.classList.toggle('modificado', Object.hasOwn(cambiosAjustes, el.dataset.clave)));
  $('psAjustesCuerpo').querySelectorAll('.ps-tipos .ps-segmento').forEach((b) => { const on = b.dataset.tipo === v.aviso_tipo; b.classList.toggle('activo', on); b.setAttribute('aria-checked', String(on)); });
  $('psAjustesCuerpo').querySelector('[data-dep="mantenimiento"]').hidden = !v.mantenimiento;
  // Los chips muestran lo que está en vigor (lo guardado), no el borrador.
  const s = ajustesServidor;
  const est = [];
  if (s.mantenimiento) est.push(['rojo', 'Mantenimiento activo: solo entran administradores']);
  if (!s.registro_abierto) est.push(['dorado', 'Registro cerrado']);
  if (!s.google_habilitado) est.push(['gris', 'Google desactivado']);
  if (s.aviso_general) est.push(['azul', 'Aviso general publicado']);
  const n = Object.keys(cambiosAjustes).length;
  $('psEstadoPlataforma').innerHTML = (est.length
    ? est.map(([c, t]) => `<span class="ps-chip ps-c-${c}"><i></i>${t}</span>`).join('')
    : '<span class="ps-chip ps-c-verde"><i></i>Todo abierto y funcionando con normalidad</span>')
    + (hay ? `<span class="ps-chip ps-c-pendiente"><i></i>${n} ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}</span>` : '');
  $('psVistaAviso').innerHTML = v.aviso_general
    ? `<span class="ps-vista-titulo">Así se verá:</span><div class="aviso-general-franja t-${esc(v.aviso_tipo)} vista"><b>${{ info: 'Aviso', aviso: 'Importante', urgente: 'Urgente' }[v.aviso_tipo]}</b><span>${esc(v.aviso_general)}</span></div>`
    : '';
  const cont = $('psAjustesCuerpo').querySelector('[data-para="aviso_general"]');
  if (cont) cont.textContent = `${(v.aviso_general || '').length}/300`;
}
function marcarCambio(clave, valor) {
  if (ajustesServidor[clave] === valor) delete cambiosAjustes[clave];
  else cambiosAjustes[clave] = valor;
  refrescarVistaAjustes();
}

async function cargarAjustes() {
  const r = await pedir('/api/admin/ajustes');
  if (!r.ok || !r.datos?.ajustes) {
    $('psAjustesCuerpo').innerHTML = `<div class="ps-aviso error">${esc(motivo(r, 'cargar los ajustes'))}</div>`;
    return;
  }
  pintarAjustes(r.datos);
}

let guardandoAjustes = false;
async function guardarAjustes(e) {
  e.preventDefault();
  if (guardandoAjustes || !Object.keys(cambiosAjustes).length) return;
  const c = { ...cambiosAjustes };
  // Los cambios que dejan fuera a la gente se confirman antes
  const avisos = [];
  if (c.mantenimiento === true) avisos.push('Activarás el modo mantenimiento: alumnos y maestros no podrán entrar ni guardar hasta que lo apagues.');
  if (c.registro_abierto === false) avisos.push('Nadie podrá crear una cuenta por su cuenta; solo tú desde «Usuarios».');
  if (c.google_habilitado === false) avisos.push('Quien entra con Google tendrá que usar correo y contraseña (si no tiene, asígnale una temporal).');
  if (avisos.length && window.STEAMSeguridad?.confirmar) {
    const ok = await STEAMSeguridad.confirmar({ titulo: '¿Guardar estos ajustes?', mensaje: avisos.join(' '), textoConfirmar: 'Sí, guardar', peligro: c.mantenimiento === true });
    if (!ok) return;
  }
  guardandoAjustes = true;
  const boton = $('psAjustesGuardar');
  boton.disabled = true; boton.textContent = 'Guardando…';
  const r = await pedir('/api/admin/ajustes', { method: 'PUT', body: JSON.stringify(c) });
  guardandoAjustes = false;
  boton.textContent = 'Guardar cambios';
  const msg = () => $('psAjustesMsg');
  if (!r.ok) { msg().className = 'ps-nota error'; msg().textContent = motivo(r, 'guardar los ajustes'); refrescarVistaAjustes(); return; }
  await cargarAjustes();
  msg().className = 'ps-nota ok'; msg().textContent = 'Ajustes guardados. Ya se aplican en toda la plataforma.';
  window.dispatchEvent(new CustomEvent('steam:ajustes-sistema'));   // la franja de aviso de este panel se pone al día
}

function conectarAjustes() {
  const cuerpo = $('psAjustesCuerpo');
  cuerpo.addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' && e.target.dataset.clave) marcarCambio(e.target.dataset.clave, e.target.checked);
  });
  cuerpo.addEventListener('input', (e) => {
    const clave = e.target.dataset.clave;
    if (clave && (e.target.tagName === 'TEXTAREA' || e.target.type === 'text')) {
      const v = e.target.value.trim();
      if (ajustesServidor[clave] === v) delete cambiosAjustes[clave]; else cambiosAjustes[clave] = v;
      refrescarVistaAjustes();
    }
  });
  cuerpo.addEventListener('click', (e) => {
    const b = e.target.closest('.ps-tipos .ps-segmento');
    if (b) marcarCambio('aviso_tipo', b.dataset.tipo);
    if (e.target.id === 'psAjustesDeshacer' && ajustesServidor) {
      pintarAjustes({ ajustes: ajustesServidor, cambios: ultimosCambios });
      $('psAjustesMsg').textContent = '';
    }
  });
  $('psAjustesForm').addEventListener('submit', guardarAjustes);
}
/* ═════════ Arranque: se carga al abrir la pestaña ═════════ */
function iniciar() {
  const vista = $('tab-configuracion');
  if (!vista || !$('psDatos')) return;
  $('psDatosRecargar')?.addEventListener('click', cargarDatos);
  pintarExportes();
  pintarPreferencias();
  conectarPreferencias();
  conectarAjustes();
  $('psExportes').addEventListener('click', (e) => {
    const b = e.target.closest('.ps-exporte');
    if (b) descargar(Number(b.dataset.exporte), b);
  });
  const alAbrir = () => { if (vista.classList.contains('active')) { cargarDatos(); if (!Object.keys(cambiosAjustes).length) cargarAjustes(); } };
  new MutationObserver(alAbrir).observe(vista, { attributes: true, attributeFilter: ['class'] });
  alAbrir();
}
iniciar();
