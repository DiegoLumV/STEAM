/* Ajustes de cuenta compartidos por alumno.html, maestro.html y PanelAdministrativo.html.
 *
 * Añade un botón «Ajustes de cuenta» en el pie de la barra lateral (antes de «Cerrar sesión») que abre un modal con tres secciones:
 *   · Datos personales  → nombre, edad, género y carrera (y, solo para el alumno, el consentimiento para compartir datos)
 *   · Cuenta            → correo electrónico y contraseña
 *   · Foto de perfil    → subir (se recorta y achica a 200×200 en el navegador, máximo 1 MB de origen) o eliminar
 * Ya no hay un botón por campo: al cambiar algo aparece abajo la barra flotante «Guardar cambios», que valida todo primero y luego
 * guarda en un envío los datos de perfil (PUT /me), y después el correo y la contraseña si cambiaron. La foto se sigue guardando al
 * subirla o eliminarla. Nombre y foto se reflejan al instante en la barra lateral y en la superior, sin recargar.
 *
 * Endpoints (server/routes/auth.js): GET/PUT /api/auth/me · PUT /api/auth/email · PUT /api/auth/password · PUT/DELETE /api/auth/foto.
 * Limitación conocida: el correo cambia de inmediato, sin mensaje de confirmación (así se decidió; el aviso está en el modal).
 * No toca el simulador ni sus scripts. No depende de nada más que de STEAMSeguridad (global de public/seguridad.js, opcional). */

const API = '/api/auth';
const FOTO_LADO = 200;                              // la foto se guarda de 200×200
const FOTO_MAX_BYTES = 1024 * 1024;                 // 1 MB de archivo de origen
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
const ESPERA_MS = 15_000;
const SIN_RED = 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.';
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CARRERAS = [
  'Ingeniería en Tecnologías de la Información',
  'Ingeniería Mecatrónica',
  'Ingeniería en Sistemas Computacionales',
  'Ingeniería Industrial',
  'Ingeniería Biomédica',
  'Licenciatura en Administración y Gestión',
];

const seg = () => window.STEAMSeguridad || null;
const token = () => { try { return localStorage.getItem('token') || ''; } catch (_) { return ''; } };
const payload = () => { const t = token(); return t && seg() ? seg().decodificarJwt(t) : null; };
const visible = (v, respaldo) => (seg() ? seg().nombreVisible(v, respaldo) : (String(v ?? '').trim() || respaldo || 'Usuario'));
const $ = id => document.getElementById(id);

const sesion = payload();
const ROL = sesion?.rol_nombre === 'maestro' || sesion?.rol_nombre === 'admin' ? sesion.rol_nombre : 'alumno';
const INICIAL_POR_DEFECTO = { alumno: 'A', maestro: 'M', admin: 'A' }[ROL];

/* ───────── estado ───────── */
let nombreActual = sesion?.nombre_completo || '';
let emailActual = sesion?.email || '';
let fotoActual = null;                    // data URL, URL https o null
let fotoRota = null;                      // una URL https que no cargó: se muestran las iniciales en su lugar
let disparador = null;                    // quien abrió el modal, para devolverle el foco al cerrarlo

const iniciales = () => {
  const n = visible(nombreActual, '');
  return n ? n.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase() : INICIAL_POR_DEFECTO;
};
const hayFoto = () => !!fotoActual && fotoActual !== fotoRota;

/* ───────── avatares (barra lateral, barra superior y vista previa del modal) ───────── */
function pintarAvatar(el) {
  if (!el) return;
  const img = el.querySelector('img.ajm-foto');
  if (hayFoto()) {
    if (img && img.getAttribute('src') === fotoActual) return;           // ya está: nada que hacer (evita bucles con el observador)
    el.textContent = '';
    const nueva = document.createElement('img');
    nueva.className = 'ajm-foto';
    nueva.alt = '';
    nueva.addEventListener('error', () => { fotoRota = fotoActual; pintarAvatares(); });
    nueva.src = fotoActual;
    el.appendChild(nueva);
  } else if (img) {
    el.textContent = iniciales();
  }
}
function pintarAvatares() {
  pintarAvatar($('sidebarAvatar'));
  pintarAvatar($('topbarAvatar'));
  const prev = $('ajmFotoPrev');
  if (prev) {
    if (hayFoto()) pintarAvatar(prev);
    else { prev.textContent = iniciales(); }
  }
  const borrar = $('ajmEliminarFoto');
  if (borrar) borrar.disabled = !hayFoto();
}
function pintarIniciales() {
  if (hayFoto()) return;
  for (const id of ['sidebarAvatar', 'topbarAvatar']) { const el = $(id); if (el) el.textContent = iniciales(); }
  const prev = $('ajmFotoPrev');
  if (prev) prev.textContent = iniciales();
}
// Otros scripts de la página escriben las iniciales con textContent (p. ej. la pestaña Ajustes del alumno al guardar el nombre):
// si había foto, se vuelve a poner.
const observador = new MutationObserver(() => { if (hayFoto()) { pintarAvatar($('sidebarAvatar')); pintarAvatar($('topbarAvatar')); } });
for (const id of ['sidebarAvatar', 'topbarAvatar']) { const el = $(id); if (el) observador.observe(el, { childList: true, characterData: true, subtree: true }); }

function pintarNombre(nombre) {
  nombreActual = nombre;
  const v = visible(nombre);
  const lateral = document.querySelector('#sidebar-user strong, #sidebar-user-learn strong');
  if (lateral) lateral.textContent = v;
  const barra = $('topbarUserName');
  if (barra) barra.textContent = visible(nombre, { alumno: 'Alumno', maestro: 'Maestro', admin: 'Administrador' }[ROL]);
  const saludo = $('saludo');
  if (saludo) saludo.textContent = `¡Hola, ${v.split(/\s+/)[0]}!`;
  pintarIniciales();
}

/* ───────── red ───────── */
async function enviar(metodo, ruta, cuerpo) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), ESPERA_MS);
  try {
    const cabeceras = { Authorization: `Bearer ${token()}` };
    if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
    const res = await fetch(`${API}${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), signal: control.signal });
    const datos = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, datos };
  } finally {
    clearTimeout(temporizador);
  }
}
/** Guarda el token nuevo que devuelve el servidor (nombre o correo cambiaron) y el usuario guardado, si lo hay. */
function guardarSesion(datos) {
  if (!datos || !datos.token) return;
  try { localStorage.setItem('token', datos.token); } catch (_) { /* sin almacenamiento: la sesión sigue con el token anterior */ }
  try {
    const guardado = JSON.parse(localStorage.getItem('user') || 'null');
    if (guardado && typeof guardado === 'object' && datos.user) {
      guardado.nombre_completo = datos.user.nombre_completo; guardado.email = datos.user.email;
      localStorage.setItem('user', JSON.stringify(guardado));
    }
  } catch (_) { /* el usuario guardado no era JSON: se deja como está */ }
}

/* ───────── iconos SVG (trazo 24×24, toman currentColor) ───────── */
const ICO = {
  ajustes: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7"/><circle cx="18" cy="17" r="2.2"/><path d="M18 13.6v1.2M18 19.2v1.2M21.4 17h-1.2M15.8 17h-1.2M20.4 14.6l-.8.8M16.4 18.6l-.8.8M20.4 19.4l-.8-.8M16.4 15.4l-.8-.8"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  escudo: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>',
  camara: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pastel: '<path d="M4 21h16v-8H4z"/><path d="M4 16c2 1.5 4-1.5 6 0s4-1.5 6 0 4-1.5 4 0"/><path d="M12 13V9"/><path d="M12 5.5c.8.8.8 2 0 2.5-.8-.5-.8-1.7 0-2.5z"/>',
  personas: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/>',
  birrete: '<path d="M2 9l10-5 10 5-10 5-10-5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v6"/>',
  correo: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  candado: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="16" r="1.3"/>',
  llave: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  ojo: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  ojoNo: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  guardar: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3"/><rect x="8" y="13" width="8" height="5" rx="1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  subir: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  basura: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5h.01"/>',
  flecha: '<path d="M6 9l6 6 6-6"/>',
};
const GENEROS = ['Femenino', 'Masculino', 'No binario', 'Prefiero no decirlo'];
const svgIco = (n, clase = '') => `<svg class="ajm-ico ${clase}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICO[n] || ''}</svg>`;
/** Contenido de un botón de guardado: icono + texto + giro de carga + palomita de listo. */
const contenidoBoton = (texto, icono = 'guardar') =>
  `${svgIco(icono, 'ajm-b-ico')}<span class="ajm-b-txt">${texto}</span><span class="ajm-giro" aria-hidden="true"></span>${svgIco('check', 'ajm-b-ok')}`;

/* ───────── modal ───────── */
const esAlumno = ROL === 'alumno';

function filaCampo({ campo, etiqueta, control, icono = 'usuario', opcional = false, extra = '' }) {
  return `
    <form class="ajm-fila" data-campo="${campo}" novalidate>
      <label class="ajm-etiqueta" for="${control.id}">${etiqueta}${opcional ? ' <span class="ajm-opcional">(opcional)</span>' : ''}</label>
      <div class="ajm-entrada"><span class="ajm-control">${svgIco(icono, 'ajm-c-ico')}${control.html}</span></div>
      ${extra}
      <p class="ajm-msg" id="ajmMsg${campo}" role="status" aria-live="polite"></p>
    </form>`;
}

function construirModal() {
  const opcionesCarrera = CARRERAS.map(c => `<option value="${c}">${c}</option>`).join('');
  const datosAlumno = `
    ${filaCampo({ campo: 'Edad', etiqueta: 'Edad', opcional: true, icono: 'pastel',
      control: { id: 'ajmEdad', html: '<input type="number" id="ajmEdad" inputmode="numeric" min="5" max="120" autocomplete="off">' } })}
    ${filaCampo({ campo: 'Genero', etiqueta: 'Género', opcional: true, icono: 'personas',
      // Lista propia en lugar de <datalist> (el menú nativo no se puede estilizar). Se puede elegir o escribir libremente.
      control: { id: 'ajmGenero', html: `<input type="text" id="ajmGenero" maxlength="50" autocomplete="off" placeholder="Elige una opción o escríbela"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ajmGeneroLista">
        <button type="button" class="ajm-desplegar" id="ajmGeneroAbrir" tabindex="-1" aria-label="Ver opciones de género">${svgIco('flecha')}</button>
        <ul class="ajm-lista" id="ajmGeneroLista" role="listbox" aria-label="Opciones de género" hidden></ul>` } })}
    ${filaCampo({ campo: 'Carrera', etiqueta: 'Carrera / Especialidad', opcional: true, icono: 'birrete',
      control: { id: 'ajmCarrera', html: `<select id="ajmCarrera"><option value="">Prefiero no indicarla</option>${opcionesCarrera}<option value="otra">Otra (especificar)</option></select>` },
      extra: '<input type="text" id="ajmCarreraOtra" class="ajm-otra" maxlength="150" placeholder="Escribe el nombre" aria-label="Otra carrera o especialidad" hidden>' })}`;
  const consentimiento = esAlumno ? `
    <form class="ajm-fila" data-campo="Consentimiento" novalidate>
      <div class="ajm-entrada">
        <label class="ajm-casilla" for="ajmConsentimiento"><input type="checkbox" id="ajmConsentimiento"><span class="ajm-interruptor" aria-hidden="true"></span> Autorizo compartir mis datos de uso con mi docente</label>
      </div>
      <p class="ajm-msg" id="ajmMsgConsentimiento" role="status" aria-live="polite"></p>
    </form>` : '';

  const modal = document.createElement('div');
  modal.id = 'modalAjustesCuenta';
  modal.className = 'ajm-overlay';
  modal.hidden = true;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'ajmTitulo');
  modal.innerHTML = `
    <div class="ajm-modal">
      <header class="ajm-cabecera">
        <span class="ajm-cab-ico">${svgIco('ajustes')}</span>
        <div class="ajm-cab-txt">
          <h2 id="ajmTitulo">Ajustes de cuenta</h2>
          <p>Tu perfil, el acceso a tu cuenta y tu foto. Al cambiar algo, guárdalo con «Guardar cambios».</p>
        </div>
        <button type="button" class="ajm-cerrar" id="ajmCerrar" aria-label="Cerrar ajustes">${svgIco('cerrar')}</button>
      </header>
      <nav class="ajm-nav" aria-label="Secciones de ajustes">
        <button type="button" class="ajm-nav-btn activo" data-ir="ajmSecDatos">${svgIco('usuario')}<span>Datos</span></button>
        <button type="button" class="ajm-nav-btn" data-ir="ajmSecCuenta">${svgIco('escudo')}<span>Cuenta</span></button>
        <button type="button" class="ajm-nav-btn" data-ir="ajmSecFoto">${svgIco('camara')}<span>Foto</span></button>
        <span class="ajm-nav-marca" aria-hidden="true"></span>
      </nav>
      <div class="ajm-cuerpo">
        <section class="ajm-seccion" id="ajmSecDatos" aria-labelledby="ajmTDatos">
          <h3 id="ajmTDatos"><span class="ajm-h-ico">${svgIco('usuario')}</span>Datos personales</h3>
          ${filaCampo({ campo: 'Nombre', etiqueta: 'Nombre completo',
            control: { id: 'ajmNombre', html: '<input type="text" id="ajmNombre" maxlength="100" autocomplete="name">' } })}
          ${datosAlumno}
          ${consentimiento}
        </section>

        <section class="ajm-seccion" id="ajmSecCuenta" aria-labelledby="ajmTCuenta">
          <h3 id="ajmTCuenta"><span class="ajm-h-ico">${svgIco('escudo')}</span>Cuenta</h3>
          ${filaCampo({ campo: 'Email', etiqueta: 'Correo electrónico', icono: 'correo',
            control: { id: 'ajmEmail', html: '<input type="email" id="ajmEmail" maxlength="254" autocomplete="email">' },
            extra: '<p class="ajm-ayuda">' + svgIco('info') + 'El correo cambia de inmediato; no enviamos un mensaje de confirmación. Es el que usas para iniciar sesión.</p>' })}
          <form class="ajm-fila ajm-fila--tarjeta" data-campo="Pass" novalidate>
            <div class="ajm-tarjeta-cab">
              <span class="ajm-tarjeta-ico">${svgIco('candado')}</span>
              <div><b>Cambiar contraseña</b><small>Si el administrador te dio una contraseña temporal, escríbela como «actual» y elige una nueva.</small></div>
            </div>
            <label class="ajm-etiqueta" for="ajmPassActual">Contraseña actual</label>
            <span class="ajm-control ajm-control--pass">${svgIco('candado', 'ajm-c-ico')}<input type="password" id="ajmPassActual" autocomplete="current-password"><button type="button" class="ajm-ojo" data-ojo="ajmPassActual" aria-label="Mostrar contraseña" aria-pressed="false">${svgIco('ojo', 'ver')}${svgIco('ojoNo', 'ocultar')}</button></span>
            <label class="ajm-etiqueta" for="ajmPassNueva">Contraseña nueva</label>
            <span class="ajm-control ajm-control--pass">${svgIco('llave', 'ajm-c-ico')}<input type="password" id="ajmPassNueva" autocomplete="new-password"><button type="button" class="ajm-ojo" data-ojo="ajmPassNueva" aria-label="Mostrar contraseña" aria-pressed="false">${svgIco('ojo', 'ver')}${svgIco('ojoNo', 'ocultar')}</button></span>
            <div class="ajm-fuerza" id="ajmFuerza" data-nivel="0" aria-live="polite"><span class="ajm-fuerza-barras"><i></i><i></i><i></i><i></i></span><span class="ajm-fuerza-txt"></span></div>
            <label class="ajm-etiqueta" for="ajmPassConfirmar">Confirmar contraseña nueva</label>
            <span class="ajm-control ajm-control--pass" id="ajmConfirmarCaja">${svgIco('llave', 'ajm-c-ico')}<input type="password" id="ajmPassConfirmar" autocomplete="new-password"><button type="button" class="ajm-ojo" data-ojo="ajmPassConfirmar" aria-label="Mostrar contraseña" aria-pressed="false">${svgIco('ojo', 'ver')}${svgIco('ojoNo', 'ocultar')}</button><span class="ajm-coincide" aria-hidden="true">${svgIco('check')}</span></span>
            <p class="ajm-mayus" id="ajmMayus" hidden>${svgIco('info')}Bloq Mayús está activado</p>
            <ul class="ajm-requisitos" id="ajmRequisitos" aria-label="Requisitos de la contraseña nueva">
              <li data-req="largo">${svgIco('check')}Al menos 8 caracteres</li>
              <li data-req="distinta">${svgIco('check')}Distinta de la actual</li>
              <li data-req="coincide">${svgIco('check')}Las dos coinciden</li>
            </ul>
            <p class="ajm-msg" id="ajmMsgPass" role="status" aria-live="polite"></p>
          </form>
        </section>

        <section class="ajm-seccion" id="ajmSecFoto" aria-labelledby="ajmTFoto">
          <h3 id="ajmTFoto"><span class="ajm-h-ico">${svgIco('camara')}</span>Foto de perfil</h3>
          <div class="ajm-foto-fila" id="ajmFotoZona">
            <div class="ajm-foto-prev" id="ajmFotoPrev" aria-hidden="true"></div>
            <div class="ajm-foto-acciones">
              <input type="file" id="ajmFotoArchivo" accept="image/jpeg,image/png,image/webp" hidden>
              <button type="button" class="ajm-boton" id="ajmSubirFoto">${contenidoBoton('Subir foto', 'subir')}</button>
              <button type="button" class="ajm-boton ajm-boton--suave" id="ajmEliminarFoto">${contenidoBoton('Eliminar foto', 'basura')}</button>
              <p class="ajm-ayuda">${svgIco('info')}JPG, PNG o WebP de hasta 1 MB. Se recorta al centro y se guarda de 200×200. También puedes arrastrarla sobre el círculo.</p>
            </div>
          </div>
          <p class="ajm-msg" id="ajmMsgFoto" role="status" aria-live="polite"></p>
        </section>
      </div>
      <!-- Barra flotante: aparece solo cuando hay cambios sin guardar (ver actualizarBarra / guardarTodo) -->
      <div class="ajm-barra" id="ajmBarra" aria-hidden="true">
        <p class="ajm-barra-txt" id="ajmBarraTxt" role="status" aria-live="polite"></p>
        <button type="button" class="ajm-boton" id="ajmGuardarCambios" tabindex="-1">${contenidoBoton('Guardar cambios')}</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  conectar(modal);
  conectarExtras(modal);
  return modal;
}

function mostrar(id, texto, tipo) {
  const el = $(id);
  if (!el) return;
  el.textContent = texto || '';
  el.className = `ajm-msg${tipo ? ` ajm-msg--${tipo}` : ''}${texto ? ' ajm-msg--ver' : ''}`;
  if (tipo === 'ok') el.closest('.ajm-fila, .ajm-seccion')?.classList.remove('editado');
}

/** Corre una acción de guardado: bloquea el botón mientras dura, muestra «Guardando…» y traduce los fallos de red. */
async function guardar({ boton, mensaje, accion }) {
  const b = $(boton);
  if (!b || b.disabled) return;
  b.disabled = true;
  b.classList.remove('hecho');
  b.classList.add('cargando');
  mostrar(mensaje, 'Guardando…');
  try {
    await accion();
  } catch (_) {
    mostrar(mensaje, SIN_RED, 'error');
  } finally {
    b.disabled = false;
    b.classList.remove('cargando');
    const msg = $(mensaje);
    if (msg && msg.classList.contains('ajm-msg--ok')) {           // palomita breve en el botón cuando se guardó bien
      b.classList.add('hecho');
      clearTimeout(b._hecho);
      b._hecho = setTimeout(() => b.classList.remove('hecho'), 1600);
    } else if (msg && msg.classList.contains('ajm-msg--error')) {
      b.closest('.ajm-fila, .ajm-seccion')?.classList.add('sacudir');
      setTimeout(() => b.closest('.ajm-fila, .ajm-seccion')?.classList.remove('sacudir'), 450);
    }
  }
}

/** Lista desplegable del género: filtra al escribir, flechas/Enter/Escape, palomita en la opción actual. */
function conectarListaGenero(modal) {
  const input = $('ajmGenero'), lista = $('ajmGeneroLista'), caja = input.closest('.ajm-control');
  const sinAcentos = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let visibles = [], activo = -1;

  const pintar = (filtrar) => {
    const v = input.value.trim(), q = sinAcentos(v);
    visibles = filtrar && q && !GENEROS.some(g => sinAcentos(g) === q) ? GENEROS.filter(g => sinAcentos(g).includes(q)) : GENEROS.slice();
    activo = Math.max(0, visibles.findIndex(g => sinAcentos(g) === q));
    lista.innerHTML = visibles.length
      ? visibles.map((g, i) => `<li class="ajm-opcion${i === activo ? ' activa' : ''}${sinAcentos(g) === q ? ' elegida' : ''}" role="option" id="ajmGeneroOp${i}" data-i="${i}" aria-selected="${sinAcentos(g) === q}">
          <span>${g}</span>${svgIco('check', 'ajm-op-ok')}</li>`).join('')
      : `<li class="ajm-opcion-vacia">Se guardará tal como lo escribiste</li>`;
    abrirLista(true);
  };
  const abrirLista = (si) => {
    lista.hidden = !si;
    caja.classList.toggle('abierto', si);
    input.setAttribute('aria-expanded', String(si));
    if (si && visibles.length) input.setAttribute('aria-activedescendant', `ajmGeneroOp${activo}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const marcar = (n) => {
    const ops = lista.querySelectorAll('.ajm-opcion');
    if (!ops.length) return;
    activo = (n + ops.length) % ops.length;
    ops.forEach((li, i) => li.classList.toggle('activa', i === activo));
    ops[activo].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', `ajmGeneroOp${activo}`);
  };
  const elegir = (g) => {
    if (g === undefined) return;
    if (input.value !== g) { input.value = g; input.dispatchEvent(new Event('input', { bubbles: true })); }
    abrirLista(false);
  };

  input.addEventListener('focus', () => pintar(false));
  input.addEventListener('click', () => { if (lista.hidden) pintar(false); });
  input.addEventListener('input', e => { if (e.isTrusted) pintar(true); });
  input.addEventListener('blur', () => setTimeout(() => abrirLista(false), 120));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (lista.hidden) return pintar(false);
      marcar(activo + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter' && !lista.hidden && visibles[activo] !== undefined) {
      e.preventDefault();                                  // elige la opción; un segundo Enter ya guarda
      elegir(visibles[activo]);
    } else if (e.key === 'Escape' && !lista.hidden) {
      e.preventDefault(); e.stopPropagation();             // cierra solo la lista, no el modal
      abrirLista(false);
    } else if (e.key === 'Tab') abrirLista(false);
  });
  lista.addEventListener('mousedown', e => {
    const li = e.target.closest('.ajm-opcion');
    if (!li) return;
    e.preventDefault();                                    // no pierde el foco del campo
    elegir(visibles[Number(li.dataset.i)]);
  });
  $('ajmGeneroAbrir').addEventListener('mousedown', e => {
    e.preventDefault();
    if (lista.hidden) { input.focus(); pintar(false); } else abrirLista(false);
  });
  modal.addEventListener('ajm:limpiar', () => abrirLista(false));
}

function conectar(modal) {
  modal.addEventListener('click', e => { if (e.target === modal) cerrar(); });
  $('ajmCerrar').addEventListener('click', cerrar);
  modal.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); return; }
    if (e.key !== 'Tab') return;
    const foco = [...modal.querySelectorAll('button, input, select, textarea, [href]')].filter(el => !el.disabled && !el.hidden && el.tabIndex >= 0 && el.offsetParent !== null);
    if (!foco.length) return;
    const primero = foco[0], ultimo = foco[foco.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  });

  if ($('ajmGenero')) conectarListaGenero(modal);
  $('ajmCarrera')?.addEventListener('change', () => {
    const otra = $('ajmCarrera').value === 'otra';
    $('ajmCarreraOtra').hidden = !otra;
    if (otra) $('ajmCarreraOtra').focus();
  });

  // Cualquier cambio en un campo muestra u oculta la barra «Guardar cambios»; Enter en un campo también guarda todo.
  modal.addEventListener('input', e => { if (!e.target.closest('.ajm-foto-fila')) actualizarBarra(); });
  modal.addEventListener('change', e => { if (e.target.matches('select, input[type="checkbox"]')) actualizarBarra(); });
  // (Un form con varios campos y sin botón no se envía con Enter: por eso se escucha la tecla y no el «submit».)
  modal.querySelectorAll('form.ajm-fila').forEach(f => f.addEventListener('submit', e => e.preventDefault()));
  modal.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing) return;   // el género usa Enter para elegir opción
    if (!e.target.matches('.ajm-fila input:not([type="checkbox"]):not([type="file"])')) return;
    e.preventDefault();
    guardarTodo();
  });
  $('ajmGuardarCambios').addEventListener('click', guardarTodo);

  /* foto */
  $('ajmSubirFoto').addEventListener('click', () => $('ajmFotoArchivo').click());
  $('ajmFotoArchivo').addEventListener('change', e => {
    const archivo = e.target.files && e.target.files[0];
    e.target.value = '';                                   // permite volver a elegir el mismo archivo
    if (archivo) procesarFoto(archivo);
  });
  // Arrastrar una imagen sobre la zona de la foto, o hacer clic en el círculo
  const zona = $('ajmFotoZona');
  $('ajmFotoPrev').addEventListener('click', () => $('ajmFotoArchivo').click());
  ['dragenter', 'dragover'].forEach(t => zona.addEventListener(t, e => { e.preventDefault(); zona.classList.add('soltar'); }));
  ['dragleave', 'drop'].forEach(t => zona.addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || !zona.contains(e.relatedTarget)) zona.classList.remove('soltar'); }));
  zona.addEventListener('drop', e => { const f = e.dataTransfer?.files?.[0]; if (f) procesarFoto(f); });
  async function procesarFoto(archivo) {
    if (!TIPOS_FOTO.includes(archivo.type)) return mostrar('ajmMsgFoto', 'Formato no permitido: usa JPG, PNG o WebP.', 'error');
    if (archivo.size > FOTO_MAX_BYTES) return mostrar('ajmMsgFoto', 'La foto es demasiado grande (máximo 1 MB).', 'error');
    let dataUrl;
    try { dataUrl = await achicar(archivo); }
    catch (_) { return mostrar('ajmMsgFoto', 'No se pudo leer la imagen. Elige otra foto.', 'error'); }
    await guardar({ boton: 'ajmSubirFoto', mensaje: 'ajmMsgFoto', accion: async () => {
      const { ok, datos } = await enviar('PUT', '/foto', { foto_base64: dataUrl });
      if (!ok) return mostrar('ajmMsgFoto', datos.error || 'No se pudo guardar la foto.', 'error');
      fotoActual = dataUrl; fotoRota = null;
      pintarAvatares();
      window.dispatchEvent(new CustomEvent('steam:foto-actualizada'));      // «Mi perfil» (alumno) y Configuración (admin) se vuelven a pintar
      mostrar('ajmMsgFoto', 'Foto actualizada', 'ok');
    } });
  }
  $('ajmEliminarFoto').addEventListener('click', async () => {
    await guardar({ boton: 'ajmEliminarFoto', mensaje: 'ajmMsgFoto', accion: async () => {
      const { ok, datos } = await enviar('DELETE', '/foto');
      if (!ok) return mostrar('ajmMsgFoto', datos.error || 'No se pudo eliminar la foto.', 'error');
      fotoActual = null; fotoRota = null;
      for (const id of ['sidebarAvatar', 'topbarAvatar']) { const el = $(id); if (el) el.textContent = iniciales(); }
      pintarAvatares();
      window.dispatchEvent(new CustomEvent('steam:foto-actualizada'));
      mostrar('ajmMsgFoto', 'Foto eliminada', 'ok');
    } });
    $('ajmEliminarFoto').disabled = !hayFoto();            // guardar() lo vuelve a habilitar al terminar
  });
}

/* ───────── cambios pendientes y botón flotante «Guardar cambios» ───────── */
const OTRA_VACIA = '\u0000otra';         // «Otra (especificar)» sin texto: cuenta como cambio y avisa al guardar
const FILA_DE = { nombre: 'Nombre', edad: 'Edad', genero: 'Genero', carrera: 'Carrera', consentimiento: 'Consentimiento', email: 'Email' };
let original = {};                       // lo último guardado o cargado de cada campo, para saber qué cambió
let guardando = false;
let exitoTimer = null;

/** Lo que hay escrito ahora en cada campo (mismo formato que `original`). */
function leer() {
  const v = { nombre: $('ajmNombre').value.trim(), email: $('ajmEmail').value.trim() };
  if ($('ajmEdad')) {
    v.edad = $('ajmEdad').value.trim();
    v.genero = $('ajmGenero').value.trim();
    v.carrera = $('ajmCarrera').value === 'otra' ? ($('ajmCarreraOtra').value.trim() || OTRA_VACIA) : $('ajmCarrera').value;
  }
  if ($('ajmConsentimiento')) v.consentimiento = $('ajmConsentimiento').checked;
  return v;
}
const hayPass = () => ['ajmPassActual', 'ajmPassNueva', 'ajmPassConfirmar'].some(id => $(id)?.value);
const cambiados = () => { const v = leer(); return Object.keys(v).filter(k => v[k] !== original[k]); };
function fijarOriginal() { original = leer(); }

function textoBarra(texto, tipo = '') {
  const t = $('ajmBarraTxt');
  t.textContent = texto;
  t.className = `ajm-barra-txt${tipo ? ` ajm-barra-txt--${tipo}` : ''}`;
}
function verBarra(si) {
  const barra = $('ajmBarra'), modal = $('modalAjustesCuenta');
  barra.classList.toggle('visible', si);
  barra.setAttribute('aria-hidden', String(!si));
  $('ajmGuardarCambios').tabIndex = si ? 0 : -1;
  modal.querySelector('.ajm-modal').classList.toggle('con-cambios', si);
}

/** Marca las filas con cambios y muestra la barra con cuántos hay; si ya no queda ninguno, la oculta. */
function actualizarBarra() {
  const modal = $('modalAjustesCuenta');
  if (!modal || guardando) return;
  const lista = cambiados(), pass = hayPass();
  modal.querySelectorAll('.ajm-fila[data-campo]').forEach(f => f.classList.toggle('editado',
    f.dataset.campo === 'Pass' ? pass : lista.some(k => FILA_DE[k] === f.dataset.campo)));
  const n = lista.length + (pass ? 1 : 0);
  if (n) {
    clearTimeout(exitoTimer);
    $('ajmGuardarCambios').classList.remove('hecho');
    textoBarra(n === 1 ? 'Tienes 1 cambio sin guardar' : `Tienes ${n} cambios sin guardar`);
    verBarra(true);
  } else if (!$('ajmGuardarCambios').classList.contains('hecho')) {
    verBarra(false);
  }
}

/** Valida TODO lo que cambió (si algo está mal no se envía nada) y luego guarda: perfil → correo → contraseña. */
async function guardarTodo() {
  const modal = $('modalAjustesCuenta');
  if (!modal || guardando) return;
  const v = leer(), lista = cambiados(), pass = hayPass();
  if (!lista.length && !pass) return;
  modal.querySelectorAll('.ajm-fila .ajm-msg').forEach(m => mostrar(m.id, ''));

  // 1) Validar
  const errores = [];
  const perfil = {};
  if (lista.includes('nombre')) { if (v.nombre) perfil.nombre_completo = v.nombre; else errores.push(['ajmMsgNombre', 'Escribe tu nombre.']); }
  if (lista.includes('edad')) {
    const n = Number(v.edad);
    if (v.edad === '') perfil.edad = null;
    else if (Number.isInteger(n) && n >= 5 && n <= 120) perfil.edad = n;
    else errores.push(['ajmMsgEdad', 'La edad debe ser un número entero entre 5 y 120']);
  }
  if (lista.includes('genero')) perfil.genero = v.genero || null;
  if (lista.includes('carrera')) { if (v.carrera === OTRA_VACIA) errores.push(['ajmMsgCarrera', 'Escribe el nombre de tu carrera.']); else perfil.carrera = v.carrera || null; }
  if (lista.includes('consentimiento')) perfil.autoriza_compartir_datos = v.consentimiento;
  const cambiaEmail = lista.includes('email');
  if (cambiaEmail) {
    if (!v.email) errores.push(['ajmMsgEmail', 'Escribe el correo nuevo.']);
    else if (v.email.length > 254 || !RE_EMAIL.test(v.email)) errores.push(['ajmMsgEmail', 'El correo no tiene un formato válido.']);
    else if (v.email.toLowerCase() === String(emailActual).toLowerCase()) errores.push(['ajmMsgEmail', 'Ese ya es tu correo actual.']);
  }
  const actual = $('ajmPassActual').value, nueva = $('ajmPassNueva').value, confirmar = $('ajmPassConfirmar').value;
  if (pass) {
    const e = !actual ? 'Escribe tu contraseña actual.'
      : nueva.length < 8 ? 'La contraseña nueva debe tener al menos 8 caracteres.'
      : nueva !== confirmar ? 'Las contraseñas nuevas no coinciden.'
      : nueva === actual ? 'La contraseña nueva debe ser distinta de la actual.' : '';
    if (e) errores.push(['ajmMsgPass', e]);
  }
  if (errores.length) {
    errores.forEach(([id, t]) => mostrar(id, t, 'error'));
    const fila = $(errores[0][0]).closest('.ajm-fila');
    fila.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    errores.forEach(([id]) => { const f = $(id).closest('.ajm-fila'); f.classList.add('sacudir'); setTimeout(() => f.classList.remove('sacudir'), 450); });
    textoBarra(errores.length === 1 ? 'Revisa el campo marcado' : 'Revisa los campos marcados', 'error');
    return;
  }

  // 2) Guardar
  const boton = $('ajmGuardarCambios');
  guardando = true;
  boton.disabled = true;
  boton.classList.add('cargando');
  textoBarra('Guardando…');
  let fallo = '';
  try {
    if (Object.keys(perfil).length) {
      const { ok, datos } = await enviar('PUT', '/me', perfil);
      if (!ok) fallo = datos.error || 'No se pudieron guardar tus datos.';
      else {
        guardarSesion(datos);
        if ('nombre_completo' in perfil) { const n = datos.user?.nombre_completo ?? v.nombre; $('ajmNombre').value = n; pintarNombre(n); }
        const ahora = leer();
        for (const k of lista) if (k !== 'email') original[k] = ahora[k];
      }
    }
    if (!fallo && cambiaEmail) {
      const { ok, datos } = await enviar('PUT', '/email', { nuevo_email: v.email });
      if (!ok) { fallo = datos.error || 'No se pudo cambiar el correo.'; mostrar('ajmMsgEmail', fallo, 'error'); }
      else {
        guardarSesion(datos);
        emailActual = datos.user?.email ?? v.email;
        $('ajmEmail').value = emailActual;
        original.email = emailActual;
      }
    }
    if (!fallo && pass) {
      const { ok, datos } = await enviar('PUT', '/password', { password_actual: actual, password_nuevo: nueva });
      if (!ok) {
        // El servidor responde 400 (no 401) cuando la actual no coincide: así el navegador no lo toma por una sesión vencida.
        fallo = /actual no es correcta/i.test(datos.error || '') ? 'Contraseña actual incorrecta' : (datos.error || 'No se pudo cambiar la contraseña.');
        mostrar('ajmMsgPass', fallo, 'error');
      } else {
        limpiarPass();                                     // vacía y vuelve a ocultar los tres campos
        modal.dispatchEvent(new Event('ajm:limpiar'));
      }
    }
  } catch (_) {
    fallo = SIN_RED;
  } finally {
    guardando = false;
    boton.disabled = false;
    boton.classList.remove('cargando');
  }

  if (fallo) {
    actualizarBarra();                                     // lo que sí se guardó deja de contar como pendiente
    textoBarra(fallo, 'error');
    const barra = $('ajmBarra');
    barra.classList.add('sacudir');
    setTimeout(() => barra.classList.remove('sacudir'), 450);
    return;
  }
  modal.querySelectorAll('.ajm-fila.editado').forEach(f => f.classList.remove('editado'));
  boton.classList.add('hecho');
  textoBarra('Cambios guardados', 'ok');
  clearTimeout(exitoTimer);
  exitoTimer = setTimeout(() => { boton.classList.remove('hecho'); actualizarBarra(); }, 1600);
}

/** Vacía los tres campos de contraseña y los deja ocultos otra vez (ojo sin pulsar). */
function limpiarPass() {
  for (const id of ['ajmPassActual', 'ajmPassNueva', 'ajmPassConfirmar']) { const el = $(id); if (el) { el.value = ''; el.type = 'password'; } }
  document.querySelectorAll('#modalAjustesCuenta .ajm-ojo').forEach(b => { b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Mostrar contraseña'); });
  const mayus = $('ajmMayus');
  if (mayus) mayus.hidden = true;
}

/** Detalles interactivos: mostrar contraseña, fuerza y coincidencia, filas editadas y navegación por secciones. */
function conectarExtras(modal) {
  modal.querySelectorAll('.ajm-ojo').forEach(b => b.addEventListener('click', () => {
    const campo = $(b.dataset.ojo), ver = campo.type === 'password';
    campo.type = ver ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(ver));
    b.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
    campo.focus();
  }));

  const fuerza = $('ajmFuerza');
  const NIVELES = ['', 'Débil', 'Regular', 'Buena', 'Fuerte'];
  const revisarPass = () => {
    const v = $('ajmPassNueva').value;
    let n = 0;
    if (v.length >= 8) n++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) n++;
    if (/\d/.test(v)) n++;
    if (/[^A-Za-z0-9]/.test(v) || v.length >= 12) n++;
    if (v && v.length < 8) n = 1;
    fuerza.dataset.nivel = v ? String(Math.max(1, n)) : '0';
    fuerza.querySelector('.ajm-fuerza-txt').textContent = v ? (v.length < 8 ? `Débil · faltan ${8 - v.length} caracteres` : NIVELES[Math.max(1, n)]) : '';
    const c = $('ajmPassConfirmar').value, caja = $('ajmConfirmarCaja');
    caja.classList.toggle('coincide', !!c && c === v);
    caja.classList.toggle('no-coincide', !!c && c !== v && c.length >= Math.min(v.length, 1));
    // Requisitos en vivo (los mismos que valida el envío y el servidor)
    const a = $('ajmPassActual').value;
    const req = { largo: v.length >= 8, distinta: !!v && v !== a, coincide: !!v && c === v };
    $('ajmRequisitos').querySelectorAll('li').forEach(li => li.classList.toggle('cumple', req[li.dataset.req]));
    $('ajmRequisitos').classList.toggle('activo', !!v);
  };
  for (const id of ['ajmPassActual', 'ajmPassNueva', 'ajmPassConfirmar']) {
    $(id).addEventListener('input', revisarPass);
    // Aviso de Bloq Mayús mientras se escribe una contraseña
    $(id).addEventListener('keyup', e => { if (e.getModifierState) $('ajmMayus').hidden = !e.getModifierState('CapsLock'); });
    $(id).addEventListener('blur', () => { $('ajmMayus').hidden = true; });
  }
  modal.addEventListener('ajm:limpiar', revisarPass);

  // Navegación: lleva a la sección y marca la que se está viendo
  const cuerpo = modal.querySelector('.ajm-cuerpo');
  const botones = [...modal.querySelectorAll('.ajm-nav-btn')];
  const marca = modal.querySelector('.ajm-nav-marca');
  const activar = b => {
    botones.forEach(x => { x.classList.toggle('activo', x === b); x.setAttribute('aria-current', x === b ? 'true' : 'false'); });
    marca.style.width = `${b.offsetWidth}px`;
    marca.style.transform = `translateX(${b.offsetLeft}px)`;
  };
  let fijado = 0;                          // tras un clic, la pestaña elegida manda mientras dura el desplazamiento
  botones.forEach(b => b.addEventListener('click', () => {
    fijado = Date.now() + 900;
    const sec = $(b.dataset.ir);
    cuerpo.scrollTo({ top: sec.offsetTop - cuerpo.offsetTop - 4, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    activar(b);
  }));
  cuerpo.addEventListener('scroll', () => {
    if (Date.now() < fijado) return;
    // Manda la sección que cruza la línea al 40 % de la vista. Al llegar al final, la última solo si ya ocupa la mitad de arriba
    // (antes se marcaba «Foto» en cuanto se tocaba el fondo, aunque lo que se veía era «Cuenta»).
    const base = cuerpo.offsetTop, linea = cuerpo.scrollTop + cuerpo.clientHeight * 0.4 + base;
    const alFinal = cuerpo.scrollTop + cuerpo.clientHeight >= cuerpo.scrollHeight - 4;
    let actual = botones[0];
    for (const b of botones) if ($(b.dataset.ir).offsetTop <= linea) actual = b;
    const ultima = botones[botones.length - 1];
    if (alFinal && $(ultima.dataset.ir).offsetTop <= cuerpo.scrollTop + cuerpo.clientHeight * 0.5 + base) actual = ultima;
    if (!actual.classList.contains('activo') || !marca.style.width) activar(actual);
  }, { passive: true });
  modal.addEventListener('ajm:abierto', () => { cuerpo.scrollTop = 0; requestAnimationFrame(() => activar(botones[0])); });
}

/** Recorta al centro (cuadrado), achica a 200×200 y devuelve un data URL JPEG. Lanza si el archivo no es una imagen legible. */
async function achicar(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((resolver, rechazar) => {
      const i = new Image();
      i.onload = () => resolver(i);
      i.onerror = () => rechazar(new Error('imagen ilegible'));
      i.src = url;
    });
    const ancho = img.naturalWidth, alto = img.naturalHeight;
    if (!ancho || !alto) throw new Error('imagen vacía');
    const lado = Math.min(ancho, alto);
    const lienzo = document.createElement('canvas');
    lienzo.width = FOTO_LADO; lienzo.height = FOTO_LADO;
    const c = lienzo.getContext('2d');
    c.fillStyle = '#ffffff';                               // un PNG con transparencia no debe quedar negro al pasar a JPEG
    c.fillRect(0, 0, FOTO_LADO, FOTO_LADO);
    c.drawImage(img, (ancho - lado) / 2, (alto - lado) / 2, lado, lado, 0, 0, FOTO_LADO, FOTO_LADO);
    return lienzo.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Pone en el modal lo que el servidor tiene guardado. */
function rellenar(u) {
  nombreActual = u.nombre_completo ?? nombreActual;
  emailActual = u.email ?? emailActual;
  $('ajmNombre').value = u.nombre_completo ?? '';
  $('ajmEmail').value = u.email ?? '';
  if ($('ajmEdad')) {
    $('ajmEdad').value = u.edad ?? '';
    $('ajmGenero').value = u.genero ?? '';
    const carrera = u.carrera ?? '';
    const sel = $('ajmCarrera');
    if (carrera && !CARRERAS.includes(carrera)) { sel.value = 'otra'; $('ajmCarreraOtra').value = carrera; $('ajmCarreraOtra').hidden = false; }
    else { sel.value = carrera; $('ajmCarreraOtra').value = ''; $('ajmCarreraOtra').hidden = true; }
  }
  if ($('ajmConsentimiento')) $('ajmConsentimiento').checked = u.autoriza_compartir_datos === true;
  fotoActual = u.foto_perfil || null;
  fotoRota = null;
  pintarAvatares();
  fijarOriginal();                                         // lo que llegó del servidor es el punto de partida (sin cambios)
  actualizarBarra();
}

async function cargarUsuario() {
  try {
    const { ok, datos } = await enviar('GET', '/me');
    if (ok && datos.user) return datos.user;
  } catch (_) { /* sin red: se queda con lo que ya hay */ }
  return null;
}

async function abrir() {
  const modal = $('modalAjustesCuenta') || construirModal();
  disparador = document.activeElement instanceof HTMLElement ? document.activeElement : $('btnAjustesCuenta');
  for (const m of modal.querySelectorAll('.ajm-msg')) mostrar(m.id, '');
  modal.querySelectorAll('.editado').forEach(f => f.classList.remove('editado'));
  modal.hidden = false;
  modal.dispatchEvent(new Event('ajm:abierto'));
  // Lo que ya se conoce (token y foto de la carga de la página) se ve de inmediato; luego llega lo guardado en el servidor.
  $('ajmNombre').value = nombreActual; $('ajmEmail').value = emailActual;
  clearTimeout(exitoTimer);
  $('ajmGuardarCambios').classList.remove('hecho');
  fijarOriginal();
  verBarra(false);
  pintarAvatares();
  $('ajmNombre').focus();
  const usuario = await cargarUsuario();
  if (usuario && !modal.hidden) rellenar(usuario);
}

function cerrar() {
  const modal = $('modalAjustesCuenta');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  limpiarPass();
  modal.dispatchEvent(new Event('ajm:limpiar'));
  const vuelta = $('btnAjustesCuenta') || disparador;
  if (vuelta) vuelta.focus();
}

/* ───────── botón en la barra lateral ───────── */
function inyectarBoton() {
  const pie = document.querySelector('.sidebar-footer');
  if (!pie || $('btnAjustesCuenta')) return;
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.id = 'btnAjustesCuenta';
  boton.className = 'btn-sidebar-ajustes';
  boton.setAttribute('aria-haspopup', 'dialog');
  boton.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg> Ajustes de cuenta';
  boton.addEventListener('click', abrir);
  const salir = $('btn-logout');
  if (salir && salir.parentNode === pie) pie.insertBefore(boton, salir); else pie.appendChild(boton);
}

if (token()) {
  // El alumno ya tiene la pestaña «Ajustes» (alumno.html, #tab-ajustes) con lo mismo: allí no se pone el botón.
  if (ROL !== 'alumno') inyectarBoton();
  // La pestaña Ajustes del alumno guarda la foto o el avatar y avisa con la foto nueva (detail.foto; null = sin foto).
  window.addEventListener('steam:foto-actualizada', e => {
    if (!e.detail || !('foto' in e.detail)) return;                    // el aviso del propio modal no trae detalle
    fotoActual = e.detail.foto || null;
    fotoRota = null;
    pintarAvatares();
  });
  // La foto guardada se ve en las barras desde que carga la página, sin abrir el modal.
  cargarUsuario().then(u => {
    if (!u) return;
    nombreActual = u.nombre_completo ?? nombreActual;
    emailActual = u.email ?? emailActual;
    fotoActual = u.foto_perfil || null;
    fotoRota = null;
    pintarAvatares();
  });
}
