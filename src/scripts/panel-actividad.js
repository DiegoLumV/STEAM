// Panel Administrativo · pestaña "Actividad y Logs": línea de tiempo interactiva.
// - Eventos agrupados por día ("Hoy", "Ayer"…), con frases legibles ("inició sesión", "entregó su casa"),
//   avatar por rol, hora relativa y detalle que se despliega al hacer clic (en lugar del JSON crudo).
// - Filtros: texto (usuario, acción o detalle), tipo de acción (lo filtra el servidor), rol y día
//   (barras de los últimos 14 días; clic en una barra = solo ese día).
// - "En vivo": mientras la pestaña está a la vista, se actualiza cada 30 s y lo nuevo se ilumina.
// Solo lee GET /api/admin/actividad (la misma ruta de antes). administracion.js sigue llenando la campana.
// Estilos en Css/panel-actividad.css.
import { normalizar } from './busqueda-difusa.js';

const API = '/api/admin/actividad';
const POR_PAGINA = 50;
const CADA = 30000; // ms entre actualizaciones "en vivo"

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ── Cómo se cuenta cada acción ── */
const ICONOS = {
  entrar: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
  google: '<circle cx="12" cy="12" r="9"/><path d="M12 12h8"/><path d="M12 3a9 9 0 0 1 6.36 2.64"/>',
  nuevo: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6"/><path d="M22 11h-6"/>',
  quitar: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 11h-6"/>',
  entrega: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  reinicio: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  pregunta: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  nota: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
  otro: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const ACCIONES = {
  login:                          { frase: 'inició sesión',                    icono: 'entrar',   color: 'verde' },
  login_google:                   { frase: 'inició sesión con Google',         icono: 'google',   color: 'azul' },
  registro_google:                { frase: 'se registró con Google',           icono: 'nuevo',    color: 'morado' },
  entrega_casa:                   { frase: 'entregó su casa',                  icono: 'entrega',  color: 'dorado' },
  reinicio_casa:                  { frase: 'reinició su casa',                 icono: 'reinicio', color: 'rojo' },
  pregunta_creada:                { frase: 'publicó una pregunta en el foro',  icono: 'pregunta', color: 'azul' },
  calificacion_asignada:          { frase: 'asignó una calificación',          icono: 'nota',     color: 'dorado' },
  alumno_asignado_por_maestro:    { frase: 'asignó un alumno a su grupo',      icono: 'nuevo',    color: 'verde' },
  alumno_desasignado_por_maestro: { frase: 'quitó un alumno de su grupo',      icono: 'quitar',   color: 'rojo' },
};
const accionDe = (tipo) => ACCIONES[tipo] || { frase: String(tipo || 'acción').replace(/_/g, ' '), icono: 'otro', color: 'gris' };
const ROLES = { admin: 'Administrador', maestro: 'Docente', alumno: 'Alumno' };
const ROLES_PLURAL = { '': 'Todos', admin: 'Administradores', maestro: 'Docentes', alumno: 'Alumnos' };

/* ── Fechas ── */
const claveDia = (f) => new Date(f).toLocaleDateString('en-CA'); // AAAA-MM-DD en hora local
function nombreDia(clave) {
  const hoy = new Date();
  const ayer = new Date(Date.now() - 86400000);
  if (clave === claveDia(hoy)) return 'Hoy';
  if (clave === claveDia(ayer)) return 'Ayer';
  const [a, m, d] = clave.split('-').map(Number);
  const texto = new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
function haceCuanto(f) {
  const min = Math.floor((Date.now() - new Date(f).getTime()) / 60000);
  if (min < 1) return 'justo ahora';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  return new Date(f).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
}
const fechaCompleta = (f) => new Date(f).toLocaleString('es-MX', { dateStyle: 'full', timeStyle: 'medium' });
const iniciales = (n) => (n || 'S').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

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
const textoDeEvento = (e) => normalizar([e.usuario, ROLES[e.rol], accionDe(e.tipo_accion).frase, e.tipo_accion, JSON.stringify(e.detalle || {})].join(' '));
function filtrar({ sinRol = false, sinDia = false } = {}) {
  const q = normalizar(estado.texto);
  return estado.items.filter((e) =>
    (!q || q.split(/\s+/).every((p) => textoDeEvento(e).includes(p)))
    && (sinRol || !estado.rol || (e.rol || 'admin') === estado.rol)
    && (sinDia || !estado.dia || claveDia(e.creado_en) === estado.dia));
}

/* ── Pintado ── */
function pintarRoles() {
  const caja = $('acRoles');
  if (!caja) return;
  const base = filtrar({ sinRol: true });
  caja.innerHTML = Object.entries(ROLES_PLURAL).map(([rol, nombre]) => {
    const n = rol ? base.filter((e) => (e.rol || 'admin') === rol).length : base.length;
    return `<button type="button" class="ac-chip rol-${rol || 'todos'}${estado.rol === rol ? ' activo' : ''}" data-rol="${rol}" aria-pressed="${estado.rol === rol}">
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
  caja.innerHTML = `
    <div class="ac-dias-titulo">Últimos 14 días <span>· de los eventos cargados${estado.dia ? ' · <button type="button" class="ac-quitar-dia">quitar filtro de día ✕</button>' : ''}</span></div>
    <div class="ac-barras">${dias.map((d, i) => {
      const etiqueta = `${d.f.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.n} ${d.n === 1 ? 'evento' : 'eventos'}`;
      return `<button type="button" class="ac-barra${estado.dia === d.clave ? ' activa' : ''}${d.n ? '' : ' vacia'}" data-dia="${d.clave}"
        style="--alto:${Math.round((d.n / max) * 100)};--i:${i}" data-tip="${esc(etiqueta)}" aria-label="${esc(etiqueta)}" aria-pressed="${estado.dia === d.clave}"><span></span></button>`;
    }).join('')}</div>`;
}

function detalleHTML(e) {
  const datos = e.detalle && typeof e.detalle === 'object' ? Object.entries(e.detalle) : [];
  const chips = datos.map(([k, v]) => `<span class="ac-dato"><b>${esc(k.replace(/_/g, ' '))}</b> ${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</span>`).join('');
  return `
    <div class="ac-detalle"><div class="ac-detalle-dentro">
      <div class="ac-datos">${chips || '<span class="ac-dato vacio">Sin detalles adicionales</span>'}</div>
      <div class="ac-meta"><span>${esc(fechaCompleta(e.creado_en))}</span><span>Tipo: <code>${esc(e.tipo_accion)}</code></span><span>Evento #${esc(e.id)}</span></div>
    </div></div>`;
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
    lista.innerHTML = `<div class="ac-vacio"><span class="ac-vacio-icono"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS.otro}</svg></span>
      <strong>${hayFiltros ? 'Nada coincide con los filtros' : 'Sin eventos registrados aún'}</strong>
      ${hayFiltros ? '<button type="button" class="ac-limpiar">Quitar filtros</button>' : ''}</div>`;
    return;
  }
  const grupos = new Map();
  eventos.forEach((e) => {
    const clave = claveDia(e.creado_en);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(e);
  });
  let n = 0;
  lista.innerHTML = [...grupos].map(([clave, del]) => `
    <section class="ac-dia">
      <h3 class="ac-dia-nombre">${esc(nombreDia(clave))} <span>${del.length} ${del.length === 1 ? 'evento' : 'eventos'}</span></h3>
      ${del.map((e) => {
        const a = accionDe(e.tipo_accion);
        const rol = e.rol || 'admin';
        const abierto = estado.abiertos.has(e.id);
        return `
        <article class="ac-evento c-${a.color}${estado.nuevos.has(e.id) ? ' nuevo' : ''}${abierto ? ' abierto' : ''}" data-id="${esc(e.id)}" style="--i:${Math.min(n++, 15)}">
          <button type="button" class="ac-fila" aria-expanded="${abierto}">
            <span class="ac-avatar rol-${esc(rol)}">${esc(iniciales(e.usuario))}<span class="ac-icono"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONOS[a.icono]}</svg></span></span>
            <span class="ac-texto"><strong>${esc(e.usuario || 'Sistema')}</strong> ${esc(a.frase)}</span>
            <span class="ac-rol rol-${esc(rol)}">${esc(ROLES[rol] || rol)}</span>
            <time class="ac-hora" datetime="${esc(e.creado_en)}" title="${esc(fechaCompleta(e.creado_en))}">${esc(haceCuanto(e.creado_en))}</time>
            <span class="ac-flecha" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></span>
          </button>
          ${detalleHTML(e)}
        </article>`;
      }).join('')}
    </section>`).join('');
}

function pintar(animar = true) {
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
    const chip = e.target.closest('.ac-chip');
    if (!chip) return;
    estado.rol = chip.dataset.rol;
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
    if (pestanaVisible()) document.querySelectorAll('#acLista .ac-hora').forEach((t) => { t.textContent = haceCuanto(t.getAttribute('datetime')); });
  }, CADA);

  cargar();
}

iniciar();
