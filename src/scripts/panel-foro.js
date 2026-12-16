// Panel del maestro y del administrador · vista "Foro de preguntas" (#tab-foro) dentro del panel.
// Antes el menú llevaba a cuestionario.html y se perdía el menú del panel. Ahora el foro se pinta aquí mismo,
// con la MISMA API que usa cuestionario.html (server/routes/cuestionario.js), que valida los permisos:
//   GET/POST /api/preguntas · GET/PUT/DELETE /api/preguntas/:id · POST /api/preguntas/:id/respuestas · PUT/DELETE /api/respuestas/:id
// (No se usa un iframe: el servidor manda X-Frame-Options DENY y frame-ancestors 'none', y así debe seguir.)
// Extras de la vista: elegir el proyecto (GET /api/proyectos), buscar, filtrar "Sin responder" y moderar.
// cuestionario.html no cambia: los alumnos lo siguen usando igual. Estilos en Css/panel-foro.css.
// Usa escaparHtml y STEAMSeguridad de /seguridad.js (ya cargado por la página).
const vista = document.getElementById('tab-foro');
const $ = (id) => document.getElementById(id);
const esc = (s) => escaparHtml(s);
const token = () => localStorage.getItem('token');
const CLAVE_PROYECTO = 'steam_foro_panel_proyecto';

const ICO = {
  foro: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  recargar: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  respuesta: '<path d="m9 17-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
  enviar: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  personas: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;

let pid = Number(localStorage.getItem(CLAVE_PROYECTO)) || 1;
let preguntas = [];
let totalServidor = 0;
let filtro = 'todas';
let textoBusqueda = '';
let preguntaActualId = null;
let detalleActual = null;
let tarjetaOrigen = null;
let montado = false;

/* ── Utilidades ── */
function fmt(fecha) {
  return new Date(fecha).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function hace(fecha) {
  const min = Math.round((Date.now() - new Date(fecha).getTime()) / 60000);
  if (!Number.isFinite(min)) return '';
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d < 30 ? `hace ${d} ${d === 1 ? 'día' : 'días'}` : fmt(fecha);
}
const iniciales = (nombre) => String(nombre || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const textoRespuestas = (n) => { n = Number(n) || 0; return `${n} ${n === 1 ? 'respuesta' : 'respuestas'}`; };

/** Petición con 15 s de espera máxima. Nunca lanza: { ok, status, datos }; status 0 si no hubo red. */
async function pedir(url, metodo = 'GET', cuerpo) {
  try {
    const res = await fetch(url, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15000),
    });
    let datos = null;
    try { datos = await res.json(); } catch { /* sin cuerpo */ }
    return { ok: res.ok, status: res.status, datos };
  } catch {
    return { ok: false, status: 0, datos: null };
  }
}
function mensajeDe(r, accion) {
  if (r.status === 0) return `No se pudo ${accion}. Revisa tu conexión e inténtalo de nuevo.`;
  if (r.status === 401) return STEAMSeguridad.MENSAJE_SESION_VENCIDA;
  if (r.datos && typeof r.datos.error === 'string') return r.datos.error;
  return `No se pudo ${accion}. Inténtalo de nuevo.`;
}
function mostrarError(id, texto) { const el = $(id); el.textContent = texto; el.hidden = !texto; }
function contar(idCampo, idContador) {
  const campo = $(idCampo), cont = $(idContador);
  const pintar = () => { cont.textContent = `${campo.value.length}/${campo.maxLength}`; };
  campo.addEventListener('input', pintar);
  pintar();
  return pintar;
}

/* ── Marcado ── */
function montar() {
  // Misma estructura que las demás vistas del panel (tarjeta blanca con cabecera e icono, a todo lo ancho).
  vista.innerHTML = `
    <div class="fp-card">
      <header class="fp-cab">
        <div class="fp-cab-titulo">
          <span class="fp-cab-ico">${svg('foro')}</span>
          <div>
            <h2>Foro de preguntas</h2>
            <p>Responde las dudas de tus alumnos, publica avisos al grupo y modera lo que no corresponda.</p>
          </div>
        </div>
        <div class="fp-cab-acciones">
          <label class="fp-proyecto" id="fpProyectoCaja" hidden><span>Proyecto</span><select id="fpProyecto"></select></label>
          <button type="button" class="fp-btn primario" id="fpNuevaAbrir" aria-expanded="false" aria-controls="fpForm">${svg('mas')}Nueva publicación</button>
        </div>
      </header>

      <div class="fp-kpis" id="fpResumen" aria-live="polite"></div>

      <div class="fp-barra">
        <div class="fp-filtros" role="group" aria-label="Filtrar preguntas">
          <button type="button" class="fp-filtro activo" data-filtro="todas">Todas <b id="fpCuentaTodas">0</b></button>
          <button type="button" class="fp-filtro" data-filtro="sin">Sin responder <b id="fpCuentaSin">0</b></button>
          <button type="button" class="fp-filtro" data-filtro="con">Respondidas <b id="fpCuentaCon">0</b></button>
        </div>
        <label class="fp-buscar">${svg('buscar')}<input type="search" id="fpBuscar" placeholder="Buscar por pregunta o alumno…" aria-label="Buscar en el foro"></label>
        <button type="button" class="fp-boton" id="fpRecargar" title="Volver a cargar" aria-label="Actualizar">${svg('recargar')}</button>
      </div>

      <div class="fp-form" id="fpForm" hidden>
        <div class="fp-form-cab">${svg('mas')}<b>Nueva publicación</b><span>La verán todos los alumnos del proyecto.</span></div>
        <input type="text" id="fpTitulo" placeholder="Escribe tu pregunta o aviso…" maxlength="200" aria-label="Tu pregunta o aviso">
        <div class="fp-contador" id="fpTituloCont" aria-hidden="true">0/200</div>
        <textarea id="fpCuerpo" placeholder="Agrega detalles (opcional)" rows="3" maxlength="2000" aria-label="Detalles"></textarea>
        <div class="fp-contador" id="fpCuerpoCont" aria-hidden="true">0/2000</div>
        <div class="fp-error" id="fpError" role="alert" hidden></div>
        <div class="fp-acciones">
          <button type="button" class="fp-btn ghost" id="fpCancelar">Cancelar</button>
          <button type="button" class="fp-btn primario" id="fpPublicar">Publicar</button>
        </div>
      </div>

      <div class="fp-aviso" id="fpAviso" role="alert" hidden></div>
      <div class="fp-lista" id="fpLista"></div>
      <p class="fp-nota" id="fpNota" hidden></p>
    </div>

    <div class="fp-capa" id="fpCapa" hidden>
      <div class="fp-detalle" id="fpDetalle" role="dialog" aria-modal="true" aria-labelledby="fpDTitulo" tabindex="-1">
        <div class="fp-d-cabeza">
          <div class="fp-d-autor" id="fpDAutor"></div>
          <button type="button" class="fp-cerrar" id="fpCerrar" aria-label="Cerrar">${svg('x')}</button>
        </div>
        <h3 id="fpDTitulo"></h3>
        <p class="fp-d-cuerpo" id="fpDCuerpo"></p>
        <div class="fp-d-acciones" id="fpDAcciones" hidden>
          <button type="button" class="fp-btn mini ghost" id="fpEditar" hidden>Editar</button>
          <button type="button" class="fp-btn mini peligro" id="fpBorrar" hidden>Eliminar pregunta</button>
        </div>
        <div class="fp-edit" id="fpEdit" hidden>
          <input type="text" id="fpETitulo" maxlength="200" aria-label="Título de tu pregunta">
          <div class="fp-contador" id="fpETituloCont" aria-hidden="true">0/200</div>
          <textarea id="fpECuerpo" rows="3" maxlength="2000" aria-label="Contexto de tu pregunta"></textarea>
          <div class="fp-contador" id="fpECuerpoCont" aria-hidden="true">0/2000</div>
          <div class="fp-acciones">
            <button type="button" class="fp-btn ghost" id="fpECancelar">Cancelar</button>
            <button type="button" class="fp-btn primario" id="fpEGuardar">Guardar</button>
          </div>
        </div>
        <div class="fp-d-titulo-resp" id="fpDCuenta"></div>
        <div class="fp-respuestas" id="fpRespuestas"></div>
        <div class="fp-error" id="fpDError" role="alert" hidden></div>
        <div class="fp-responder">
          <input type="text" id="fpRespuesta" placeholder="Escribe una respuesta…" maxlength="1000" aria-label="Tu respuesta">
          <button type="button" class="fp-btn primario" id="fpEnviar">${svg('enviar')}Enviar</button>
          <div class="fp-contador" id="fpRespuestaCont" aria-hidden="true">0/1000</div>
        </div>
      </div>
    </div>`;
  conectar();
}

/* ── Proyectos ── */
async function cargarProyectos() {
  const r = await pedir('/api/proyectos');
  const lista = Array.isArray(r.datos?.proyectos) ? r.datos.proyectos : [];
  if (!lista.length) return;
  if (!lista.some((p) => Number(p.id) === pid)) pid = Number(lista[0].id);
  const sel = $('fpProyecto');
  sel.innerHTML = lista.map((p) => `<option value="${Number(p.id)}"${Number(p.id) === pid ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('');
  $('fpProyectoCaja').hidden = lista.length < 2;
}

/* ── Lista ── */
async function cargarPreguntas() {
  const cont = $('fpLista');
  if (!preguntas.length) cont.innerHTML = '<div class="fp-vacio"><i class="fp-girando"></i>Cargando preguntas…</div>';
  $('fpRecargar').classList.add('girando');
  let datos;
  try {
    datos = await STEAMSeguridad.cargarJson(`/api/preguntas?proyecto_id=${pid}`, { headers: { Authorization: `Bearer ${token()}` } });
  } catch (err) {
    $('fpRecargar').classList.remove('girando');
    if (err && err.message === '401') { cont.innerHTML = `<div class="fp-vacio">${esc(STEAMSeguridad.MENSAJE_SESION_VENCIDA)}</div>`; return; }
    cont.innerHTML = '<div class="fp-vacio">No se pudo cargar el foro. <button type="button" class="fp-btn ghost" data-reintentar>Reintentar</button></div>';
    return;
  }
  $('fpRecargar').classList.remove('girando');
  preguntas = Array.isArray(datos?.preguntas) ? datos.preguntas : [];
  totalServidor = Number.isInteger(datos?.total) ? datos.total : preguntas.length;
  pintarLista();
}

// Color estable por autor (mismo nombre → mismo color), para distinguir de un vistazo quién pregunta
const COLORES_AVATAR = ['#2c6352', '#3a6fa8', '#7a5a96', '#b0852f', '#b24b32', '#2f7d8a', '#5b7a2e'];
const colorDe = (texto) => { let h = 0; for (const c of String(texto || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return COLORES_AVATAR[h % COLORES_AVATAR.length]; };

function kpi(clase, valor, etiqueta, icono) {
  return `<div class="fp-kpi ${clase}"><span class="fp-kpi-ico">${svg(icono)}</span><div><b>${valor}</b><span>${etiqueta}</span></div></div>`;
}

function pintarLista() {
  const sin = preguntas.filter((p) => !Number(p.total_respuestas)).length;
  const con = preguntas.length - sin;
  const respuestas = preguntas.reduce((s, p) => s + (Number(p.total_respuestas) || 0), 0);
  const autores = new Set(preguntas.map((p) => p.autor)).size;
  $('fpCuentaTodas').textContent = preguntas.length;
  $('fpCuentaSin').textContent = sin;
  $('fpCuentaCon').textContent = con;
  $('fpResumen').innerHTML = [
    kpi('', preguntas.length, preguntas.length === 1 ? 'Publicación' : 'Publicaciones', 'foro'),
    kpi(sin ? 'alerta' : 'listo', sin, sin ? 'Esperan respuesta' : 'Todo respondido', 'respuesta'),
    kpi('azul', respuestas, respuestas === 1 ? 'Respuesta' : 'Respuestas', 'enviar'),
    kpi('morado', autores, autores === 1 ? 'Participante' : 'Participantes', 'personas'),
  ].join('');
  const q = textoBusqueda.toLowerCase();
  const visibles = preguntas.filter((p) => {
    const n = Number(p.total_respuestas) || 0;
    const pasaFiltro = filtro === 'todas' || (filtro === 'sin' ? !n : n > 0);
    return pasaFiltro && (!q || `${p.titulo} ${p.cuerpo || ''} ${p.autor}`.toLowerCase().includes(q));
  });
  const cont = $('fpLista');
  if (!preguntas.length) {
    cont.innerHTML = `
      <div class="fp-vacio">
        <span class="fp-vacio-ilustracion" aria-hidden="true"><span class="b1">${svg('foro')}</span><span class="b2">${svg('respuesta')}</span></span>
        <b>Todavía no hay publicaciones en este proyecto</b>
        <span>Cuando un alumno publique una duda aparecerá aquí. También puedes empezar tú con un aviso para el grupo.</span>
        <button type="button" class="fp-btn primario" data-accion="nueva">${svg('mas')}Publicar un aviso</button>
      </div>`;
  } else if (!visibles.length) {
    const todoListo = filtro === 'sin' && !q;
    cont.innerHTML = `<div class="fp-vacio compacto"><b>${todoListo ? '¡Todo respondido!' : 'Sin resultados'}</b><span>${todoListo ? 'No hay preguntas esperando respuesta.' : 'Prueba con otras palabras o cambia el filtro.'}</span></div>`;
  } else {
    cont.innerHTML = visibles.map((p, i) => {
      const letras = Array.from(String(p.cuerpo || ''));
      const vistaPrevia = letras.length > 180 ? `${letras.slice(0, 180).join('')}…` : letras.join('');
      const n = Number(p.total_respuestas) || 0;
      return `
      <article class="fp-tarjeta${n ? '' : ' sin-respuesta'}" role="button" tabindex="0" data-id="${Number(p.id)}" style="--i:${Math.min(i, 12)}">
        <span class="fp-avatar" style="--av:${colorDe(p.autor)}" aria-hidden="true">${esc(iniciales(p.autor))}</span>
        <div class="fp-t-texto">
          <div class="fp-meta"><b>${esc(p.autor)}</b><span aria-hidden="true">·</span><time title="${esc(fmt(p.creado_en))}">${esc(hace(p.creado_en))}</time></div>
          <h3>${esc(p.titulo)}</h3>
          ${vistaPrevia ? `<p>${esc(vistaPrevia)}</p>` : ''}
        </div>
        <div class="fp-t-lado">
          <span class="fp-chip${n ? '' : ' alerta'}">${n ? `${svg('respuesta')}${esc(textoRespuestas(n))}` : '<i class="fp-punto"></i>Sin responder'}</span>
          <span class="fp-t-abrir" aria-hidden="true">${n ? 'Ver conversación' : 'Responder'} →</span>
        </div>
      </article>`;
    }).join('');
  }
  const nota = $('fpNota');
  nota.hidden = !(totalServidor > preguntas.length);
  if (!nota.hidden) nota.textContent = `Mostrando las ${preguntas.length} más recientes de ${totalServidor}.`;
}

function avisar(texto) {
  const el = $('fpAviso');
  el.textContent = texto;
  el.hidden = !texto;
}

/* ── Detalle ── */
function pintarDetalle(datos) {
  detalleActual = datos;
  const { pregunta, respuestas } = datos;
  $('fpDAutor').innerHTML = `<span class="fp-avatar" style="--av:${colorDe(pregunta.autor)}" aria-hidden="true">${esc(iniciales(pregunta.autor))}</span><span><b>${esc(pregunta.autor)}</b><small>${esc(fmt(pregunta.creado_en))}</small></span>`;
  $('fpDTitulo').textContent = pregunta.titulo;
  $('fpDCuerpo').textContent = pregunta.cuerpo || '';
  $('fpDCuerpo').hidden = !pregunta.cuerpo;
  $('fpEditar').hidden = !pregunta.es_mio;
  $('fpBorrar').hidden = !pregunta.puede_borrar;
  $('fpDAcciones').hidden = !pregunta.es_mio && !pregunta.puede_borrar;
  $('fpDCuenta').textContent = textoRespuestas(respuestas.length);
  $('fpRespuestas').innerHTML = respuestas.length
    ? respuestas.map((r) => `
      <div class="fp-resp" data-respuesta-id="${Number(r.id)}">
        <span class="fp-avatar mini" style="--av:${colorDe(r.autor)}" aria-hidden="true">${esc(iniciales(r.autor))}</span>
        <div class="fp-resp-cuerpo">
          <div class="fp-meta"><b>${esc(r.autor)}</b> · ${esc(fmt(r.creado_en))}</div>
          <div class="fp-resp-texto">${esc(r.cuerpo)}</div>
          ${r.es_mio || r.puede_borrar ? `<div class="fp-resp-acciones">${r.es_mio ? '<button type="button" class="fp-btn mini ghost" data-resp="editar">Editar</button>' : ''}${r.puede_borrar ? '<button type="button" class="fp-btn mini peligro" data-resp="borrar">Eliminar</button>' : ''}</div>` : ''}
        </div>
      </div>`).join('')
    : '<div class="fp-resp-vacia">Nadie ha respondido todavía. ¡Sé el primero en ayudar!</div>';
}

let abriendo = false;
async function abrirDetalle(id, tarjeta) {
  if (abriendo) return;
  abriendo = true;
  const r = await pedir(`/api/preguntas/${id}`);
  abriendo = false;
  if (!r.ok || !r.datos?.pregunta) {
    if (r.status === 404) { avisar('Esa pregunta ya no existe. Se actualizó la lista.'); cargarPreguntas(); }
    else if (r.status !== 401) avisar('No se pudo abrir la pregunta. Inténtalo de nuevo.');
    return;
  }
  avisar('');
  preguntaActualId = id;
  tarjetaOrigen = tarjeta || null;
  pintarDetalle(r.datos);
  cancelarEdicion();
  $('fpRespuesta').value = ''; pintarContRespuesta();
  mostrarError('fpDError', '');
  $('fpCapa').hidden = false;
  requestAnimationFrame(() => $('fpCapa').classList.add('abierta'));
  $('fpRespuesta').focus();
}
async function refrescarDetalle() {
  const id = preguntaActualId;
  const r = await pedir(`/api/preguntas/${id}`);
  if (id !== preguntaActualId) return;
  if (r.ok && r.datos?.pregunta) { pintarDetalle(r.datos); return; }
  if (r.status === 404) { cerrarDetalle(); cargarPreguntas(); return; }
  mostrarError('fpDError', 'Se guardó, pero no se pudo actualizar la vista. Cierra y vuelve a abrir la pregunta.');
}
function cerrarDetalle() {
  const capa = $('fpCapa');
  if (capa.hidden) return;
  capa.classList.remove('abierta');
  capa.hidden = true;
  preguntaActualId = null; detalleActual = null;
  if (tarjetaOrigen && document.contains(tarjetaOrigen)) tarjetaOrigen.focus();
  tarjetaOrigen = null;
}
function cancelarEdicion() {
  $('fpEdit').hidden = true;
  if (detalleActual) $('fpDAcciones').hidden = !detalleActual.pregunta.es_mio && !detalleActual.pregunta.puede_borrar;
}

let borrando = false;
async function borrarConConfirmacion({ url, titulo, mensaje, despues }) {
  if (borrando) return;
  const quiere = await STEAMSeguridad.confirmar({ titulo, mensaje, textoConfirmar: 'Eliminar', textoCancelar: 'Cancelar', peligro: true });
  if (!quiere || borrando) return;
  mostrarError('fpDError', '');
  borrando = true;
  const r = await pedir(url, 'DELETE');
  borrando = false;
  if (!r.ok && r.status !== 404) { mostrarError('fpDError', mensajeDe(r, 'eliminar')); return; }   // 404: ya no estaba
  despues();
}

/* ── Eventos ── */
let pintarContRespuesta = () => {};
let abrirForm = () => {};
function conectar() {
  const pintarContTitulo = contar('fpTitulo', 'fpTituloCont');
  const pintarContCuerpo = contar('fpCuerpo', 'fpCuerpoCont');
  const pintarContETitulo = contar('fpETitulo', 'fpETituloCont');
  const pintarContECuerpo = contar('fpECuerpo', 'fpECuerpoCont');
  pintarContRespuesta = contar('fpRespuesta', 'fpRespuestaCont');

  $('fpProyecto').addEventListener('change', (e) => {
    pid = Number(e.target.value) || 1;
    localStorage.setItem(CLAVE_PROYECTO, String(pid));
    preguntas = [];
    cargarPreguntas();
  });
  $('fpRecargar').addEventListener('click', cargarPreguntas);
  vista.querySelector('.fp-filtros').addEventListener('click', (e) => {
    const b = e.target.closest('.fp-filtro');
    if (!b) return;
    filtro = b.dataset.filtro;
    vista.querySelectorAll('.fp-filtro').forEach((x) => x.classList.toggle('activo', x === b));
    pintarLista();
  });
  $('fpBuscar').addEventListener('input', (e) => { textoBusqueda = e.target.value.trim(); pintarLista(); });

  // Lista
  $('fpLista').addEventListener('click', (e) => {
    if (e.target.closest('[data-reintentar]')) { cargarPreguntas(); return; }
    if (e.target.closest('[data-accion="nueva"]')) { abrirForm(); return; }
    const t = e.target.closest('.fp-tarjeta');
    if (t) abrirDetalle(Number(t.dataset.id), t);
  });
  $('fpLista').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('fp-tarjeta')) { e.preventDefault(); abrirDetalle(Number(e.target.dataset.id), e.target); }
  });

  // Nueva pregunta
  // El botón «Nueva publicación» de la cabecera abre y cierra el formulario (queda arriba de la lista)
  abrirForm = () => {
    $('fpForm').hidden = false;
    $('fpNuevaAbrir').setAttribute('aria-expanded', 'true');
    $('fpForm').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    $('fpTitulo').focus({ preventScroll: true });
  };
  const cerrarForm = () => {
    $('fpForm').hidden = true;
    $('fpNuevaAbrir').setAttribute('aria-expanded', 'false');
    $('fpTitulo').value = ''; $('fpCuerpo').value = ''; pintarContTitulo(); pintarContCuerpo();
    mostrarError('fpError', '');
  };
  $('fpNuevaAbrir').addEventListener('click', () => ($('fpForm').hidden ? abrirForm() : cerrarForm()));
  $('fpCancelar').addEventListener('click', cerrarForm);
  ['fpTitulo', 'fpCuerpo'].forEach((id) => $(id).addEventListener('input', () => mostrarError('fpError', '')));
  let publicando = false;
  $('fpPublicar').addEventListener('click', async () => {
    if (publicando) return;
    const titulo = $('fpTitulo').value.trim();
    const cuerpo = $('fpCuerpo').value.trim();
    if (!titulo) { mostrarError('fpError', 'Escribe una pregunta antes de publicar.'); $('fpTitulo').focus(); return; }
    const boton = $('fpPublicar');
    publicando = true; boton.disabled = true; boton.textContent = 'Publicando…';
    const r = await pedir('/api/preguntas', 'POST', { proyecto_id: pid, titulo, cuerpo });
    publicando = false; boton.disabled = false; boton.textContent = 'Publicar';
    if (!r.ok) { mostrarError('fpError', mensajeDe(r, 'publicar')); if (r.status === 409) cargarPreguntas(); return; }
    cerrarForm();
    cargarPreguntas();
  });

  // Detalle
  $('fpCapa').addEventListener('click', (e) => { if (e.target === e.currentTarget) cerrarDetalle(); });
  $('fpCerrar').addEventListener('click', cerrarDetalle);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('fpCapa').hidden) return;
    if (document.querySelector('[data-steam-confirmar]')) return;   // Esc dentro del «¿Seguro?» cierra solo ese aviso
    cerrarDetalle();
  });

  // Responder
  let enviando = false;
  const enviar = async () => {
    if (enviando || !preguntaActualId) return;
    mostrarError('fpDError', '');
    const input = $('fpRespuesta');
    const cuerpo = input.value.trim();
    if (!cuerpo) { mostrarError('fpDError', 'Escribe una respuesta antes de enviar.'); input.focus(); return; }
    const id = preguntaActualId, boton = $('fpEnviar');
    enviando = true; boton.disabled = true;
    const r = await pedir(`/api/preguntas/${id}/respuestas`, 'POST', { cuerpo });
    enviando = false; boton.disabled = false;
    if (!r.ok) { mostrarError('fpDError', mensajeDe(r, 'enviar')); if (r.status === 409 && id === preguntaActualId) refrescarDetalle(); return; }
    if (id !== preguntaActualId) { cargarPreguntas(); return; }
    input.value = ''; pintarContRespuesta();
    await refrescarDetalle();
    cargarPreguntas();
  };
  $('fpEnviar').addEventListener('click', enviar);
  $('fpRespuesta').addEventListener('input', () => mostrarError('fpDError', ''));
  $('fpRespuesta').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); enviar(); } });

  // Editar / borrar mi pregunta
  $('fpEditar').addEventListener('click', () => {
    if (!detalleActual) return;
    mostrarError('fpDError', '');
    $('fpETitulo').value = detalleActual.pregunta.titulo;
    $('fpECuerpo').value = detalleActual.pregunta.cuerpo || '';
    pintarContETitulo(); pintarContECuerpo();
    $('fpEdit').hidden = false; $('fpDAcciones').hidden = true;
    $('fpETitulo').focus();
  });
  $('fpECancelar').addEventListener('click', () => { mostrarError('fpDError', ''); cancelarEdicion(); });
  let guardando = false;
  $('fpEGuardar').addEventListener('click', async () => {
    if (guardando || !preguntaActualId) return;
    mostrarError('fpDError', '');
    const titulo = $('fpETitulo').value.trim(), cuerpo = $('fpECuerpo').value.trim();
    if (!titulo) { mostrarError('fpDError', 'El título no puede estar vacío.'); $('fpETitulo').focus(); return; }
    const id = preguntaActualId, boton = $('fpEGuardar');
    guardando = true; boton.disabled = true;
    const r = await pedir(`/api/preguntas/${id}`, 'PUT', { titulo, cuerpo });
    guardando = false; boton.disabled = false;
    if (!r.ok) { mostrarError('fpDError', mensajeDe(r, 'guardar')); return; }
    if (id !== preguntaActualId) { cargarPreguntas(); return; }
    cancelarEdicion();
    await refrescarDetalle();
    cargarPreguntas();
  });
  $('fpBorrar').addEventListener('click', () => {
    const id = preguntaActualId;
    if (!id) return;
    borrarConConfirmacion({
      url: `/api/preguntas/${id}`,
      titulo: '¿Eliminar esta pregunta?',
      mensaje: 'Se borrarán también todas sus respuestas. Esta acción no se puede deshacer.',
      despues: () => { if (id === preguntaActualId) cerrarDetalle(); cargarPreguntas(); },
    });
  });

  // Respuestas: editar y borrar (delegado)
  let guardandoResp = false;
  $('fpRespuestas').addEventListener('click', (e) => {
    const item = e.target.closest('.fp-resp');
    const boton = e.target.closest('button');
    if (!item || !boton) return;
    const idResp = item.dataset.respuestaId;
    const accion = boton.dataset.resp;
    if (accion === 'editar') {
      mostrarError('fpDError', '');
      const texto = item.querySelector('.fp-resp-texto');
      const caja = document.createElement('textarea');
      caja.className = 'fp-resp-editar'; caja.maxLength = 1000; caja.rows = 3; caja.value = texto.textContent;
      caja.setAttribute('aria-label', 'Editar tu respuesta');
      texto.replaceWith(caja);
      item.querySelector('.fp-resp-acciones').innerHTML = '<button type="button" class="fp-btn mini primario" data-resp="guardar">Guardar</button><button type="button" class="fp-btn mini ghost" data-resp="cancelar">Cancelar</button>';
      caja.focus();
    } else if (accion === 'cancelar') {
      mostrarError('fpDError', '');
      pintarDetalle(detalleActual);
    } else if (accion === 'guardar') {
      if (guardandoResp) return;
      const cuerpo = item.querySelector('.fp-resp-editar').value.trim();
      if (!cuerpo) { mostrarError('fpDError', 'La respuesta no puede estar vacía.'); return; }
      const id = preguntaActualId;
      guardandoResp = true; boton.disabled = true;
      pedir(`/api/respuestas/${idResp}`, 'PUT', { cuerpo }).then(async (r) => {
        guardandoResp = false; boton.disabled = false;
        if (!r.ok) { mostrarError('fpDError', mensajeDe(r, 'guardar')); return; }
        if (id === preguntaActualId) await refrescarDetalle();
      });
    } else if (accion === 'borrar') {
      const id = preguntaActualId;
      borrarConConfirmacion({
        url: `/api/respuestas/${idResp}`,
        titulo: '¿Eliminar esta respuesta?',
        mensaje: 'Esta acción no se puede deshacer.',
        despues: async () => { if (id === preguntaActualId) await refrescarDetalle(); cargarPreguntas(); },
      });
    }
  });
}

/* ── Arranque: se monta la primera vez que se abre la vista; después, al volver, se actualiza la lista ── */
async function alAbrir() {
  if (!vista.classList.contains('active')) return;
  if (!montado) {
    montado = true;
    montar();
    await cargarProyectos();
  }
  cargarPreguntas();
}

if (vista) {
  new MutationObserver(alAbrir).observe(vista, { attributes: true, attributeFilter: ['class'] });
  if (location.hash === '#foro') window.switchTab?.('tab-foro');
  alAbrir();
}
