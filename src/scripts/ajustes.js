/* Ajustes de cuenta compartidos por alumno.html, maestro.html y PanelAdministrativo.html.
 *
 * Añade un botón «Ajustes de cuenta» en el pie de la barra lateral (antes de «Cerrar sesión») que abre un modal con tres secciones:
 *   · Datos personales  → nombre, edad, género y carrera (y, solo para el alumno, el consentimiento para compartir datos)
 *   · Cuenta            → correo electrónico y contraseña
 *   · Foto de perfil    → subir (se recorta y achica a 200×200 en el navegador, máximo 1 MB de origen) o eliminar
 * Cada campo se guarda con su propio botón; no hay «Guardar todo». Nombre y foto se reflejan al instante en la barra lateral y
 * en la superior, sin recargar.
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

/* ───────── modal ───────── */
const esAlumno = ROL === 'alumno';

function filaCampo({ campo, etiqueta, control, boton, opcional = false, extra = '' }) {
  return `
    <form class="ajm-fila" data-campo="${campo}" novalidate>
      <label class="ajm-etiqueta" for="${control.id}">${etiqueta}${opcional ? ' <span class="ajm-opcional">(opcional)</span>' : ''}</label>
      <div class="ajm-entrada">${control.html}<button type="submit" class="ajm-boton" id="${boton.id}">${boton.texto}</button></div>
      ${extra}
      <p class="ajm-msg" id="ajmMsg${campo}" role="status" aria-live="polite"></p>
    </form>`;
}

function construirModal() {
  const opcionesCarrera = CARRERAS.map(c => `<option value="${c}">${c}</option>`).join('');
  const datosAlumno = `
    ${filaCampo({ campo: 'Edad', etiqueta: 'Edad', opcional: true,
      control: { id: 'ajmEdad', html: '<input type="number" id="ajmEdad" inputmode="numeric" min="5" max="120" autocomplete="off">' },
      boton: { id: 'ajmGuardarEdad', texto: 'Guardar edad' } })}
    ${filaCampo({ campo: 'Genero', etiqueta: 'Género', opcional: true,
      control: { id: 'ajmGenero', html: `<input type="text" id="ajmGenero" list="ajmGeneroOpciones" maxlength="50" autocomplete="off">
        <datalist id="ajmGeneroOpciones"><option value="Femenino"></option><option value="Masculino"></option><option value="No binario"></option><option value="Prefiero no decirlo"></option></datalist>` },
      boton: { id: 'ajmGuardarGenero', texto: 'Guardar género' } })}
    ${filaCampo({ campo: 'Carrera', etiqueta: 'Carrera / Especialidad', opcional: true,
      control: { id: 'ajmCarrera', html: `<select id="ajmCarrera"><option value="">Prefiero no indicarla</option>${opcionesCarrera}<option value="otra">Otra (especificar)</option></select>` },
      boton: { id: 'ajmGuardarCarrera', texto: 'Guardar carrera' },
      extra: '<input type="text" id="ajmCarreraOtra" class="ajm-otra" maxlength="150" placeholder="Escribe el nombre" aria-label="Otra carrera o especialidad" hidden>' })}`;
  const consentimiento = esAlumno ? `
    <form class="ajm-fila" data-campo="Consentimiento" novalidate>
      <div class="ajm-entrada">
        <label class="ajm-casilla" for="ajmConsentimiento"><input type="checkbox" id="ajmConsentimiento"> Autorizo compartir mis datos de uso con mi docente</label>
        <button type="submit" class="ajm-boton" id="ajmGuardarConsentimiento">Guardar preferencia</button>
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
        <h2 id="ajmTitulo">Ajustes de cuenta</h2>
        <button type="button" class="ajm-cerrar" id="ajmCerrar" aria-label="Cerrar ajustes">×</button>
      </header>
      <div class="ajm-cuerpo">
        <section class="ajm-seccion" aria-labelledby="ajmTDatos">
          <h3 id="ajmTDatos">Datos personales</h3>
          ${filaCampo({ campo: 'Nombre', etiqueta: 'Nombre completo',
            control: { id: 'ajmNombre', html: '<input type="text" id="ajmNombre" maxlength="100" autocomplete="name">' },
            boton: { id: 'ajmGuardarNombre', texto: 'Guardar nombre' } })}
          ${datosAlumno}
          ${consentimiento}
        </section>

        <section class="ajm-seccion" aria-labelledby="ajmTCuenta">
          <h3 id="ajmTCuenta">Cuenta</h3>
          ${filaCampo({ campo: 'Email', etiqueta: 'Correo electrónico',
            control: { id: 'ajmEmail', html: '<input type="email" id="ajmEmail" maxlength="254" autocomplete="email">' },
            boton: { id: 'ajmGuardarEmail', texto: 'Cambiar email' },
            extra: '<p class="ajm-ayuda">El correo cambia de inmediato; no enviamos un mensaje de confirmación. Es el que usas para iniciar sesión.</p>' })}
          <form class="ajm-fila" data-campo="Pass" novalidate>
            <label class="ajm-etiqueta" for="ajmPassActual">Contraseña actual</label>
            <input type="password" id="ajmPassActual" autocomplete="current-password">
            <label class="ajm-etiqueta" for="ajmPassNueva">Contraseña nueva <span class="ajm-opcional">(mínimo 8 caracteres)</span></label>
            <input type="password" id="ajmPassNueva" autocomplete="new-password">
            <label class="ajm-etiqueta" for="ajmPassConfirmar">Confirmar contraseña nueva</label>
            <input type="password" id="ajmPassConfirmar" autocomplete="new-password">
            <div class="ajm-entrada ajm-entrada--derecha"><button type="submit" class="ajm-boton" id="ajmGuardarPass">Cambiar contraseña</button></div>
            <p class="ajm-msg" id="ajmMsgPass" role="status" aria-live="polite"></p>
          </form>
        </section>

        <section class="ajm-seccion" aria-labelledby="ajmTFoto">
          <h3 id="ajmTFoto">Foto de perfil</h3>
          <div class="ajm-foto-fila">
            <div class="ajm-foto-prev" id="ajmFotoPrev" aria-hidden="true"></div>
            <div class="ajm-foto-acciones">
              <input type="file" id="ajmFotoArchivo" accept="image/jpeg,image/png,image/webp" hidden>
              <button type="button" class="ajm-boton" id="ajmSubirFoto">Subir foto</button>
              <button type="button" class="ajm-boton ajm-boton--suave" id="ajmEliminarFoto">Eliminar foto</button>
              <p class="ajm-ayuda">JPG, PNG o WebP de hasta 1 MB. Se recorta al centro y se guarda de 200×200.</p>
            </div>
          </div>
          <p class="ajm-msg" id="ajmMsgFoto" role="status" aria-live="polite"></p>
        </section>
      </div>
    </div>`;
  document.body.appendChild(modal);
  conectar(modal);
  return modal;
}

function mostrar(id, texto, tipo) {
  const el = $(id);
  if (!el) return;
  el.textContent = texto || '';
  el.className = `ajm-msg${tipo ? ` ajm-msg--${tipo}` : ''}`;
}

/** Corre una acción de guardado: bloquea el botón mientras dura, muestra «Guardando…» y traduce los fallos de red. */
async function guardar({ boton, mensaje, accion }) {
  const b = $(boton);
  if (!b || b.disabled) return;
  b.disabled = true;
  mostrar(mensaje, 'Guardando…');
  try {
    await accion();
  } catch (_) {
    mostrar(mensaje, SIN_RED, 'error');
  } finally {
    b.disabled = false;
  }
}

function conectar(modal) {
  modal.addEventListener('click', e => { if (e.target === modal) cerrar(); });
  $('ajmCerrar').addEventListener('click', cerrar);
  modal.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); return; }
    if (e.key !== 'Tab') return;
    const foco = [...modal.querySelectorAll('button, input, select, textarea, [href]')].filter(el => !el.disabled && !el.hidden && el.offsetParent !== null);
    if (!foco.length) return;
    const primero = foco[0], ultimo = foco[foco.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  });

  /** Guarda UN campo de /api/auth/me. `valor()` devuelve { error } o { cuerpo, ok }. */
  const campoPerfil = (boton, mensaje, valor, alGuardar) => {
    $(boton).closest('form').addEventListener('submit', async e => {
      e.preventDefault();
      const v = valor();
      if (v.error) return mostrar(mensaje, v.error, 'error');
      await guardar({ boton, mensaje, accion: async () => {
        const { ok, datos } = await enviar('PUT', '/me', v.cuerpo);
        if (!ok) return mostrar(mensaje, datos.error || 'No se pudo guardar.', 'error');
        guardarSesion(datos);
        if (alGuardar) alGuardar(datos.user || {});
        mostrar(mensaje, v.ok, 'ok');
      } });
    });
  };

  campoPerfil('ajmGuardarNombre', 'ajmMsgNombre', () => {
    const nombre = $('ajmNombre').value.trim();
    return nombre ? { cuerpo: { nombre_completo: nombre }, ok: 'Nombre guardado' } : { error: 'Escribe tu nombre.' };
  }, u => { const n = u.nombre_completo ?? $('ajmNombre').value.trim(); $('ajmNombre').value = n; pintarNombre(n); });

  campoPerfil('ajmGuardarEdad', 'ajmMsgEdad', () => {
    const t = $('ajmEdad').value.trim();
    if (t === '') return { cuerpo: { edad: null }, ok: 'Edad guardada' };
    const n = Number(t);
    return Number.isInteger(n) && n >= 5 && n <= 120 ? { cuerpo: { edad: n }, ok: 'Edad guardada' } : { error: 'La edad debe ser un número entero entre 5 y 120' };
  });

  campoPerfil('ajmGuardarGenero', 'ajmMsgGenero', () => ({ cuerpo: { genero: $('ajmGenero').value.trim() || null }, ok: 'Género guardado' }));

  campoPerfil('ajmGuardarCarrera', 'ajmMsgCarrera', () => {
    let c = $('ajmCarrera').value;
    if (c === 'otra') { c = $('ajmCarreraOtra').value.trim(); if (!c) return { error: 'Escribe el nombre de tu carrera.' }; }
    return { cuerpo: { carrera: c || null }, ok: 'Carrera guardada' };
  });
  $('ajmCarrera')?.addEventListener('change', () => {
    const otra = $('ajmCarrera').value === 'otra';
    $('ajmCarreraOtra').hidden = !otra;
    if (otra) $('ajmCarreraOtra').focus();
  });

  if (esAlumno) {
    campoPerfil('ajmGuardarConsentimiento', 'ajmMsgConsentimiento',
      () => ({ cuerpo: { autoriza_compartir_datos: $('ajmConsentimiento').checked }, ok: 'Preferencia guardada' }));
  }

  /* correo */
  $('ajmGuardarEmail').closest('form').addEventListener('submit', async e => {
    e.preventDefault();
    const nuevo = $('ajmEmail').value.trim();
    if (!nuevo) return mostrar('ajmMsgEmail', 'Escribe el correo nuevo.', 'error');
    if (nuevo.length > 254 || !RE_EMAIL.test(nuevo)) return mostrar('ajmMsgEmail', 'El correo no tiene un formato válido.', 'error');
    if (nuevo.toLowerCase() === String(emailActual).toLowerCase()) return mostrar('ajmMsgEmail', 'Ese ya es tu correo actual.', 'error');
    await guardar({ boton: 'ajmGuardarEmail', mensaje: 'ajmMsgEmail', accion: async () => {
      const { ok, datos } = await enviar('PUT', '/email', { nuevo_email: nuevo });
      if (!ok) return mostrar('ajmMsgEmail', datos.error || 'No se pudo cambiar el correo.', 'error');
      guardarSesion(datos);
      emailActual = datos.user?.email ?? nuevo;
      $('ajmEmail').value = emailActual;
      mostrar('ajmMsgEmail', 'Correo actualizado', 'ok');
    } });
  });

  /* contraseña */
  $('ajmGuardarPass').closest('form').addEventListener('submit', async e => {
    e.preventDefault();
    const actual = $('ajmPassActual').value, nueva = $('ajmPassNueva').value, confirmar = $('ajmPassConfirmar').value;
    const error = !actual ? 'Escribe tu contraseña actual.'
      : nueva.length < 8 ? 'La contraseña nueva debe tener al menos 8 caracteres.'
      : nueva !== confirmar ? 'Las contraseñas nuevas no coinciden.'
      : nueva === actual ? 'La contraseña nueva debe ser distinta de la actual.' : '';
    if (error) return mostrar('ajmMsgPass', error, 'error');
    await guardar({ boton: 'ajmGuardarPass', mensaje: 'ajmMsgPass', accion: async () => {
      const { ok, datos } = await enviar('PUT', '/password', { password_actual: actual, password_nuevo: nueva });
      if (!ok) {
        // El servidor responde 400 (no 401) cuando la actual no coincide: así el navegador no lo toma por una sesión vencida.
        return mostrar('ajmMsgPass', /actual no es correcta/i.test(datos.error || '') ? 'Contraseña actual incorrecta' : (datos.error || 'No se pudo cambiar la contraseña.'), 'error');
      }
      for (const id of ['ajmPassActual', 'ajmPassNueva', 'ajmPassConfirmar']) $(id).value = '';
      mostrar('ajmMsgPass', 'Contraseña actualizada', 'ok');
    } });
  });

  /* foto */
  $('ajmSubirFoto').addEventListener('click', () => $('ajmFotoArchivo').click());
  $('ajmFotoArchivo').addEventListener('change', async e => {
    const archivo = e.target.files && e.target.files[0];
    e.target.value = '';                                   // permite volver a elegir el mismo archivo
    if (!archivo) return;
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
  });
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
  modal.hidden = false;
  // Lo que ya se conoce (token y foto de la carga de la página) se ve de inmediato; luego llega lo guardado en el servidor.
  $('ajmNombre').value = nombreActual; $('ajmEmail').value = emailActual;
  pintarAvatares();
  $('ajmNombre').focus();
  const usuario = await cargarUsuario();
  if (usuario && !modal.hidden) rellenar(usuario);
}

function cerrar() {
  const modal = $('modalAjustesCuenta');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  for (const id of ['ajmPassActual', 'ajmPassNueva', 'ajmPassConfirmar']) { const el = $(id); if (el) el.value = ''; }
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
  inyectarBoton();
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
