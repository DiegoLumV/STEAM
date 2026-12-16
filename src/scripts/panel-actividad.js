// Panel Administrativo · pestaña "Actividad y Logs".
// - Resumen arriba (eventos de hoy, inicios de sesión, personas activas, último evento) y barras de 14 días
//   (clic en una barra = solo ese día).
// - Lista compacta tipo bitácora agrupada por día: hora, icono de la acción, frase legible y un resumen
//   del detalle ("Mantenimiento, Aviso general", "usuarios · 7 filas"…).
// - Eventos repetidos seguidos (misma persona y acción, con menos de 30 min entre ellos) se juntan en
//   una sola fila "×N"; al abrirla se ve cada uno.
// - Filtros: texto, rol, tipo de acción (lo filtra el servidor; administracion.js también usa #acTipo) y día.
// - "En vivo": mientras la pestaña está a la vista, se actualiza cada 30 s y lo nuevo se ilumina.
// Solo lee GET /api/admin/actividad. Estilos en Css/panel-actividad.css.
import { normalizar } from './busqueda-difusa.js';

const API = '/api/admin/actividad';
const POR_PAGINA = 100;
const CADA = 30000;            // ms entre actualizaciones "en vivo"
const JUNTAR_MS = 30 * 60000;  // eventos iguales seguidos a menos de esto se juntan

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

/* ── Cómo se cuenta cada acción ── */
const ICONOS = {
  entrar: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
  google: '<circle cx="12" cy="12" r="9"/><path d="M12 12h8"/><path d="M12 3a9 9 0 0 1 6.36 2.64"/>',
  nuevo: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  quitar: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 11h-6"/>',
  entrega: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  bajar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  reinicio: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  pregunta: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  nota: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
  llave: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  ajustes: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
  soporte: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m4.93 19.07 4.24-4.24"/>',
  otro: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const ACCIONES = {
  login:                          { frase: 'inició sesión',                         icono: 'entrar',   color: 'verde' },
  login_google:                   { frase: 'inició sesión con Google',              icono: 'google',   color: 'azul' },
  registro_google:                { frase: 'se registró con Google',                icono: 'nuevo',    color: 'morado' },
  entrega_casa:                   { frase: 'entregó su casa',                       icono: 'entrega',  color: 'dorado' },
  reinicio_casa:                  { frase: 'reinició su casa',                      icono: 'reinicio', color: 'rojo' },
  pregunta_creada:                { frase: 'publicó una pregunta en el foro',       icono: 'pregunta', color: 'azul' },
  calificacion_asignada:          { frase: 'asignó una calificación',               icono: 'nota',     color: 'dorado' },
  alumno_asignado_por_maestro:    { frase: 'asignó un alumno a su grupo',           icono: 'nuevo',    color: 'verde' },
  alumno_desasignado_por_maestro: { frase: 'quitó un alumno de su grupo',           icono: 'quitar',   color: 'rojo' },
  password_temporal:              { frase: 'asignó una contraseña temporal',        icono: 'llave',    color: 'dorado' },
  exportacion:                    { frase: 'exportó datos a CSV',                   icono: 'bajar',    color: 'azul' },
  ajustes_sistema:                { frase: 'cambió los ajustes de la plataforma',   icono: 'ajustes',  color: 'morado' },
  soporte_reporte:                { frase: 'envió un reporte a soporte',            icono: 'soporte',  color: 'rojo' },
};
const accionDe = (tipo) => ACCIONES[tipo] || { frase: String(tipo || 'acción').replace(/_/g, ' '), icono: 'otro', color: 'gris' };
const ROLES = { admin: 'Administrador', maestro: 'Docente', alumno: 'Alumno' };
const ROLES_PLURAL = { '': 'Todos', admin: 'Admins', maestro: 'Docentes', alumno: 'Alumnos' };

/* ── Nombres legibles para el detalle ── */
const ETIQUETAS = {
  rol: 'Rol', cambios: 'Cambios', tipo: 'Tipo', filas: 'Filas', email: 'Correo', usuario_id: 'ID de usuario',
  alumno_id: 'ID de alumno', ruta_id: 'ID de curso', proyecto_id: 'Proyecto', total_objetos: 'Objetos en la casa',
  ticket_id: 'Reporte', categoria: 'Categoría', calificacion_final: 'Calificación', pregunta_id: 'Pregunta',
  titulo: 'Título', edad: 'Edad', genero: 'Género', carrera: 'Carrera', datos_auto: 'Datos de', foto_perfil: 'Foto',
  fecha_nacimiento: 'Nacimiento',
  registro_abierto: 'Registro abierto', google_habilitado: 'Entrar con Google', mantenimiento: 'Mantenimiento',
  mensaje_mantenimiento: 'Mensaje de mantenimiento', aviso_general: 'Aviso general', aviso_tipo: 'Tipo de aviso',
  institucion: 'Institución',
};
const etiqueta = (k) => ETIQUETAS[k] || k.replace(/_/g, ' ');
function valorLegible(k, v) {
  if (v === true) return 'Sí';
  if (v === false) return 'No';
  if (v === '' || v == null) return '(vacío)';
  if (k === 'rol') return ROLES[v] || v;
  if (k === 'aviso_tipo') return { info: 'Información', aviso: 'Importante', urgente: 'Urgente' }[v] || v;
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
// Lo más importante del detalle, en una línea, junto a la frase
function resumenDe(e) {
  const d = e.detalle && typeof e.detalle === 'object' ? e.detalle : {};
  switch (e.tipo_accion) {
    case 'ajustes_sistema': return Object.keys(d.cambios || {}).map(etiqueta).join(', ');
    case 'exportacion': return [d.tipo, d.filas != null ? `${d.filas} ${d.filas === 1 ? 'fila' : 'filas'}` : ''].filter(Boolean).join(' · ');
    case 'password_temporal': return d.email || '';
    case 'soporte_reporte': return [d.categoria, d.ticket_id ? `#${d.ticket_id}` : ''].filter(Boolean).join(' · ');
    case 'entrega_casa': return d.total_objetos != null ? `${d.total_objetos} objetos` : '';
    case 'pregunta_creada': return d.titulo ? `«${d.titulo}»` : '';
    case 'calificacion_asignada': return d.calificacion_final != null ? `nota ${d.calificacion_final}` : '';
    case 'registro_google': return d.carrera || '';
    default: return '';
  }
}

/* ── Fechas ── */
const claveDia = (f) => new Date(f).toLocaleDateString('en-CA'); // AAAA-MM-DD en hora local
function nombreDia(clave) {
  if (clave === claveDia(new Date())) return 'Hoy';
  if (clave === claveDia(new Date(Date.now() - 86400000))) return 'Ayer';
  const [a, m, d] = clave.split('-').map(Number);
  const texto = new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
function haceCuanto(f) {
  const min = Math.floor((Date.now() - new Date(f).getTime()) / 60000);
  if (min < 1) return 'justo ahora';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  const dias = Math.floor(min / 1440);
  return dias === 1 ? 'ayer' : `hace ${dias} días`;
}
const reloj = (f) => new Date(f).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
const relojLargo = (f) => new Date(f).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const fechaCompleta = (f) => new Date(f).toLocaleString('es-MX', { dateStyle: 'full', timeStyle: 'medium' });

/* ── Estado ── */
const estado = {
  items: [], offset: 0, hayMas: false, cargando: false, error: '',
  tipo: '', texto: '', rol: '', dia: '',
  vistos: new Set(), nuevos: new Set(), abiertos: new Set(),
  vivo: true, ultimaCarga: 0, primera: true,
};
const $ = (id) => document.getElementById(id);

/* ── Datos ── */
// silenciosa: actualización "en vivo" (sin repetir la animación de entrada de todas las filas)
async function cargar({ mas = false, silenciosa = false } = {}) {
  if (estado.cargando) return;
  estado.cargando = true;
  $('acRecargar')?.classList.add('girando');
  const offset = mas ? estado.offset : 0;
  const params = new URLSearchParams({ limit: POR_PAGINA, offset });
  if (estado.tipo) params.set('tipo', estado.tipo);
  try {
    const r = await fetch(`${API}?${params}`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
    if (!r.ok) throw new Error(r.status >= 500 ? 'El servidor no pudo leer el registro.' : `El servidor rechazó la solicitud (error ${r.status}).`);
    const lote = (await r.json()).actividad || [];
    // Lo que no estaba antes se ilumina (no en la primera carga ni al pedir eventos anteriores)
    estado.nuevos = new Set(!estado.primera && !mas ? lote.filter((e) => !estado.vistos.has(e.id)).map((e) => e.id) : []);
    lote.forEach((e) => estado.vistos.add(e.id));
    estado.items = mas ? [...estado.items, ...lote.filter((e) => !estado.items.some((x) => x.id === e.id))] : lote;
    estado.offset = offset + lote.length;
    estado.hayMas = lote.length === POR_PAGINA;
    estado.error = '';
    estado.primera = false;
    estado.ultimaCarga = Date.now();
  } catch (e) {
    estado.error = e instanceof TypeError ? 'No se pudo conectar con el servidor.' : e.message;
  } finally {
    estado.cargando = false;
    $('acRecargar')?.classList.remove('girando');
    pintar(!silenciosa);
  }
}

/* ── Filtros del lado del navegador (texto, rol, día) ── */
const textoDeEvento = (e) => normalizar([e.usuario, ROLES[e.rol], accionDe(e.tipo_accion).frase, e.tipo_accion, resumenDe(e), JSON.stringify(e.detalle || {})].join(' '));
function filtrar({ sinRol = false, sinDia = false } = {}) {
  const q = normalizar(estado.texto);
  return estado.items.filter((e) =>
    (!q || q.split(/\s+/).every((p) => textoDeEvento(e).includes(p)))
    && (sinRol || !estado.rol || (e.rol || 'admin') === estado.rol)
    && (sinDia || !estado.dia || claveDia(e.creado_en) === estado.dia));
}

// Junta eventos seguidos de la misma persona y acción (la lista ya viene del más nuevo al más viejo)
function agrupar(eventos) {
  const grupos = [];
  for (const e of eventos) {
    const g = grupos[grupos.length - 1];
    const ultimo = g?.eventos[g.eventos.length - 1];
    if (ultimo && ultimo.usuario === e.usuario && ultimo.tipo_accion === e.tipo_accion
      && claveDia(ultimo.creado_en) === claveDia(e.creado_en)
      && new Date(ultimo.creado_en) - new Date(e.creado_en) <= JUNTAR_MS) {
      g.eventos.push(e);
    } else {
      grupos.push({ id: e.id, eventos: [e] });
    }
  }
  return grupos;
}

/* ── Pintado ── */
function pintarKpis() {
  const caja = $('acKpis');
  if (!caja) return;
  const hoy = claveDia(new Date());
  const deHoy = estado.items.filter((e) => claveDia(e.creado_en) === hoy);
  // Si quedan eventos sin cargar y lo último cargado sigue siendo de hoy, la cuenta es "al menos"
  const ultimoCargado = estado.items[estado.items.length - 1];
  const mas = estado.hayMas && ultimoCargado && claveDia(ultimoCargado.creado_en) === hoy ? '+' : '';
  const logins = deHoy.filter((e) => e.tipo_accion === 'login' || e.tipo_accion === 'login_google').length;
  const personas = new Set(deHoy.map((e) => e.usuario || 'Sistema')).size;
  const reciente = estado.items[0];
  const filtro = estado.tipo ? ' <small>(con el filtro de acción)</small>' : '';
  const kpi = (icono, color, valor, texto) => `
    <div class="ac-kpi c-${color}"><span class="ac-kpi-ico">${svg(ICONOS[icono])}</span>
      <div><strong>${valor}</strong><span title="${texto.replace(/<[^>]+>/g, '')}">${texto}</span></div></div>`;
  caja.innerHTML = [
    kpi('otro', 'verde', `${deHoy.length}${mas}`, `Eventos hoy${filtro}`),
    kpi('entrar', 'azul', `${logins}${mas}`, 'Inicios de sesión hoy'),
    kpi('nuevo', 'morado', `${personas}${mas}`, 'Personas activas hoy'),
    kpi('reinicio', 'dorado', reciente ? esc(haceCuanto(reciente.creado_en)) : '—',
      reciente ? `Último: ${esc(reciente.usuario || 'Sistema')} ${esc(accionDe(reciente.tipo_accion).frase)}` : 'Sin eventos'),
  ].join('');
}

function pintarRoles() {
  const caja = $('acRoles');
  if (!caja) return;
  const base = filtrar({ sinRol: true });
  caja.innerHTML = Object.entries(ROLES_PLURAL).map(([rol, nombre]) => {
    const n = rol ? base.filter((e) => (e.rol || 'admin') === rol).length : base.length;
    return `<button type="button" class="ac-seg${estado.rol === rol ? ' activo' : ''}" data-rol="${rol}" aria-pressed="${estado.rol === rol}">
      ${esc(nombre)} <span class="ac-cuenta">${n}</span></button>`;
  }).join('');
}

function pintarDias() {
  const caja = $('acDias');
  if (!caja) return;
  const base = filtrar({ sinDia: true });
  const dias = Array.from({ length: 14 }, (_, i) => {
    const f = new Date();
    f.setDate(f.getDate() - (13 - i));
    const clave = claveDia(f);
    return { clave, n: base.filter((e) => claveDia(e.creado_en) === clave).length, f };
  });
  const max = Math.max(1, ...dias.map((d) => d.n));
  const elegido = dias.find((d) => d.clave === estado.dia);
  caja.innerHTML = `
    <div class="ac-dias-cab">
      <span>Últimos 14 días</span>
      ${elegido ? `<button type="button" class="ac-quitar-dia">${esc(nombreDia(elegido.clave))} ✕</button>` : ''}
    </div>
    <div class="ac-barras">${dias.map((d, i) => {
      const txt = `${d.f.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.n} ${d.n === 1 ? 'evento' : 'eventos'}`;
      return `<button type="button" class="ac-barra${estado.dia === d.clave ? ' activa' : ''}${d.n ? '' : ' vacia'}" data-dia="${d.clave}"
        style="--alto:${Math.round((d.n / max) * 100)};--i:${i}" data-tip="${esc(txt)}" aria-label="${esc(txt)}" aria-pressed="${estado.dia === d.clave}"><span></span></button>`;
    }).join('')}</div>
    <div class="ac-barras-eje"><span>${esc(dias[0].f.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }))}</span><span>Hoy</span></div>`;
}

function datosHTML(e) {
  const d = e.detalle && typeof e.detalle === 'object' ? e.detalle : {};
  const pares = [];
  Object.entries(d).forEach(([k, v]) => {
    // Los cambios de ajustes se muestran uno por uno ("Mantenimiento → No")
    if (k === 'cambios' && v && typeof v === 'object') {
      Object.entries(v).forEach(([k2, v2]) => pares.push(`<span class="ac-dato"><b>${esc(etiqueta(k2))}</b><span>→ ${esc(valorLegible(k2, v2))}</span></span>`));
    } else {
      pares.push(`<span class="ac-dato"><b>${esc(etiqueta(k))}</b><span>${esc(valorLegible(k, v))}</span></span>`);
    }
  });
  return pares.join('') || '<span class="ac-dato vacio">Sin detalles adicionales</span>';
}

function detalleHTML(g) {
  const uno = g.eventos.length === 1;
  const cuerpo = uno
    ? `<div class="ac-datos">${datosHTML(g.eventos[0])}</div>
       <div class="ac-meta"><span>${esc(fechaCompleta(g.eventos[0].creado_en))}</span><span>Evento #${esc(g.eventos[0].id)}</span></div>`
    : `<ol class="ac-sub">${g.eventos.map((e) => `
        <li><time datetime="${esc(e.creado_en)}" title="${esc(fechaCompleta(e.creado_en))}">${esc(relojLargo(e.creado_en))}</time>
          <div class="ac-datos">${datosHTML(e)}</div><span class="ac-sub-id">#${esc(e.id)}</span></li>`).join('')}</ol>`;
  return `<div class="ac-detalle"><div class="ac-detalle-dentro">${cuerpo}</div></div>`;
}

function filaHTML(g, n) {
  const e = g.eventos[0];
  const a = accionDe(e.tipo_accion);
  const rol = e.rol || 'admin';
  const abierto = estado.abiertos.has(g.id);
  const nuevo = g.eventos.some((x) => estado.nuevos.has(x.id));
  const veces = g.eventos.length;
  const resumen = resumenDe(e);
  const desde = veces > 1 ? ` · desde las ${reloj(g.eventos[veces - 1].creado_en)}` : '';
  return `
    <article class="ac-evento c-${a.color}${nuevo ? ' nuevo' : ''}${abierto ? ' abierto' : ''}" data-id="${esc(g.id)}" style="--i:${Math.min(n, 15)}">
      <button type="button" class="ac-fila" aria-expanded="${abierto}">
        <time class="ac-reloj" datetime="${esc(e.creado_en)}" title="${esc(fechaCompleta(e.creado_en))}">${esc(reloj(e.creado_en))}</time>
        <span class="ac-ico">${svg(ICONOS[a.icono])}</span>
        <span class="ac-texto">
          <span class="ac-frase"><strong>${esc(e.usuario || 'Sistema')}</strong> ${esc(a.frase)}${veces > 1 ? ` <span class="ac-veces" title="${veces} veces seguidas">×${veces}</span>` : ''}</span>
          ${resumen || desde ? `<span class="ac-resumen-txt">${esc(resumen)}${esc(resumen ? desde : desde.replace(/^ · /, ''))}</span>` : ''}
        </span>
        <span class="ac-rol rol-${esc(rol)}">${esc(ROLES[rol] || rol)}</span>
        <span class="ac-hace" data-f="${esc(e.creado_en)}">${esc(haceCuanto(e.creado_en))}</span>
        <span class="ac-flecha" aria-hidden="true">${svg('<path d="m9 18 6-6-6-6"/>')}</span>
      </button>
      ${detalleHTML(g)}
    </article>`;
}

function pintarLista() {
  const lista = $('acLista');
  if (!lista) return;
  if (estado.error && !estado.items.length) {
    lista.innerHTML = `<div class="ac-vacio error"><strong>No se pudo cargar el registro</strong><span>${esc(estado.error)}</span><button type="button" class="ac-reintentar">Reintentar</button></div>`;
    return;
  }
  if (estado.cargando && !estado.items.length) {
    lista.innerHTML = '<div class="ac-cargando">Cargando registro de actividad…</div>';
    return;
  }
  const eventos = filtrar();
  if (!eventos.length) {
    const hayFiltros = estado.texto || estado.rol || estado.dia || estado.tipo;
    lista.innerHTML = `<div class="ac-vacio"><span class="ac-vacio-icono">${svg(ICONOS.otro)}</span>
      <strong>${hayFiltros ? 'Nada coincide con los filtros' : 'Sin eventos registrados aún'}</strong>
      ${hayFiltros ? '<button type="button" class="ac-limpiar">Quitar filtros</button>' : ''}</div>`;
    return;
  }
  const porDia = new Map();
  eventos.forEach((e) => {
    const clave = claveDia(e.creado_en);
    if (!porDia.has(clave)) porDia.set(clave, []);
    porDia.get(clave).push(e);
  });
  let n = 0;
  lista.innerHTML = [...porDia].map(([clave, del]) => `
    <section class="ac-dia">
      <h3 class="ac-dia-nombre">${esc(nombreDia(clave))} <span>${del.length} ${del.length === 1 ? 'evento' : 'eventos'}</span></h3>
      <div class="ac-dia-filas">${agrupar(del).map((g) => filaHTML(g, n++)).join('')}</div>
    </section>`).join('');
}

function pintar(animar = true) {
  pintarKpis();
  pintarRoles();
  pintarDias();
  pintarLista();
  $('acLista')?.classList.toggle('animar', animar);
  const mas = $('acMas');
  if (mas) {
    mas.hidden = !estado.hayMas || !!estado.error;
    mas.disabled = estado.cargando;
    mas.textContent = estado.cargando ? 'Cargando…' : 'Ver eventos anteriores';
  }
}

/* ── "En vivo": se actualiza solo mientras la pestaña está a la vista ── */
function crearInterruptorVivo() {
  const controles = document.querySelector('.ac-controles');
  if (!controles) return;
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'ac-vivo activo';
  boton.setAttribute('aria-pressed', 'true');
  boton.title = 'Actualizar automáticamente cada 30 segundos';
  boton.innerHTML = '<span class="ac-punto" aria-hidden="true"></span>En vivo';
  boton.addEventListener('click', () => {
    estado.vivo = !estado.vivo;
    boton.classList.toggle('activo', estado.vivo);
    boton.setAttribute('aria-pressed', String(estado.vivo));
  });
  controles.prepend(boton);
}
const pestanaVisible = () => $('tab-actividad')?.classList.contains('active') && !document.hidden;

/* ── Arranque ── */
function iniciar() {
  if (!$('acLista')) return;
  crearInterruptorVivo();

  let espera = 0;
  $('acBuscar')?.addEventListener('input', (e) => {
    clearTimeout(espera);
    espera = setTimeout(() => { estado.texto = e.target.value; pintar(); }, 120);
  });
  $('acTipo')?.addEventListener('change', (e) => { estado.tipo = e.target.value; estado.abiertos.clear(); cargar(); });
  $('acRecargar')?.addEventListener('click', () => cargar());
  $('acMas')?.addEventListener('click', () => cargar({ mas: true }));

  $('acRoles')?.addEventListener('click', (e) => {
    const seg = e.target.closest('.ac-seg');
    if (!seg) return;
    estado.rol = seg.dataset.rol;
    pintar();
  });
  $('acDias')?.addEventListener('click', (e) => {
    if (e.target.closest('.ac-quitar-dia')) { estado.dia = ''; pintar(); return; }
    const barra = e.target.closest('.ac-barra');
    if (!barra) return;
    estado.dia = estado.dia === barra.dataset.dia ? '' : barra.dataset.dia;
    pintar();
  });
  $('acLista')?.addEventListener('click', (e) => {
    if (e.target.closest('.ac-reintentar')) { cargar(); return; }
    if (e.target.closest('.ac-limpiar')) {
      Object.assign(estado, { texto: '', rol: '', dia: '' });
      if ($('acBuscar')) $('acBuscar').value = '';
      if (estado.tipo) { estado.tipo = ''; $('acTipo').value = ''; cargar(); return; }
      pintar();
      return;
    }
    const fila = e.target.closest('.ac-fila');
    if (!fila) return;
    const evento = fila.closest('.ac-evento');
    const id = Number(evento.dataset.id);
    const abrir = !estado.abiertos.has(id);
    if (abrir) estado.abiertos.add(id); else estado.abiertos.delete(id);
    evento.classList.toggle('abierto', abrir);
    fila.setAttribute('aria-expanded', String(abrir));
  });

  // Al abrir la pestaña se actualiza si los datos tienen más de 30 s
  const vista = $('tab-actividad');
  if (vista) {
    new MutationObserver(() => {
      if (vista.classList.contains('active') && Date.now() - estado.ultimaCarga > CADA) cargar();
    }).observe(vista, { attributes: true, attributeFilter: ['class'] });
  }
  setInterval(() => {
    // (si ya se pidieron eventos anteriores no se recarga, para no perderlos)
    if (estado.vivo && pestanaVisible() && estado.offset <= POR_PAGINA) cargar({ silenciosa: true });
    // Las horas relativas ("hace 5 min") se refrescan aunque no haya datos nuevos
    else if (pestanaVisible()) {
      document.querySelectorAll('#acLista .ac-hace').forEach((t) => { t.textContent = haceCuanto(t.dataset.f); });
      pintarKpis();
    }
  }, CADA);

  cargar();
}

iniciar();
