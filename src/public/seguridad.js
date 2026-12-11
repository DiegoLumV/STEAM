/* seguridad.js — módulo común de seguridad de la PLATAFORMA (no del simulador).
 *
 * Es un script CLÁSICO (no módulo) y se carga en el <head> antes que cualquier otro, para que:
 *   · escaparHtml() exista cuando corren los <script> en línea y los módulos de cada página;
 *   · el interceptor de fetch esté instalado antes de la primera llamada a la API;
 *   · la página protegida se oculte antes de pintarse (sin parpadeo del panel).
 * Vive en src/public/ para que Vite lo sirva tal cual en desarrollo y lo copie a dist/ al compilar.
 *
 * 1) escaparHtml(texto)   Fix 1 (XSS)   — todo dato que no sea nuestro y vaya a innerHTML pasa por aquí.
 * 2) Interceptor de fetch  Fix 7         — un 401 de la API (sesión vencida) borra la sesión y manda al inicio.
 *                                          Los 401 de login / registro / Google NO cuentan (son «credenciales incorrectas»).
 * 3) Guardia de rol        Fix 2         — <script src="/seguridad.js" data-roles="admin"> pregunta al SERVIDOR
 *                                          (/api/auth/me) y solo muestra la página si el rol real está permitido.
 *                                          El rol que traiga el token o el localStorage se ignora.
 * 4) ?proyecto= / ?curso=  Bug 12        — si no son un entero positivo se corrige la URL antes de que la página llame a la API.
 * 5) decodificarJwt(token) Bug 18        — lee el payload del token como UTF-8 y base64url («José» ya no sale «JosÃ©»).
 * 6) cargarJson(url, ...)   Bug 29        — fetch + JSON con 5 s de espera máxima: nada se queda en «Cargando…» para siempre.
 * 7) confirmar({...})      Bugs 41 y 42  — aviso «¿Seguro?» con [Cancelar] [Confirmar]; devuelve una promesa con true / false.
 * 8) nombreVisible(valor)  Bug 21        — nombre para mostrar en barras laterales; sin nombre en el token → «Usuario», nunca «undefined».
 */
(function () {
  'use strict';

  var MENSAJE_SESION_VENCIDA = 'Sesión vencida, vuelve a iniciar';
  var RETARDO_REDIRECCION_MS = 1500;                 // deja leer el aviso antes de ir al inicio
  var CLAVES_SESION = ['token', 'user', 'rol'];      // solo lo de la sesión: no se borran otras preferencias (p. ej. tutorial)
  var AUTH_PUBLICAS = /^\/api\/auth\/(login|register|google)(\/|$)/;
  var ES_INICIO = /(^\/$|\/index\.html$)/;

  /* ── 1) Escape de HTML ── */
  var ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
  function escaparHtml(texto) {
    return String(texto === null || texto === undefined ? '' : texto).replace(/[&<>"'`]/g, function (c) { return ENTIDADES[c]; });
  }

  /* ── Sesión ── */
  function limpiarSesion() {
    CLAVES_SESION.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) { /* almacenamiento bloqueado */ } });
  }
  function urlInicio() { return new URL('index.html', location.href).href; }
  function irAlInicio() { location.replace(urlInicio()); }

  var vencida = false;
  function mostrarAviso() {
    var poner = function () {
      if (document.getElementById('steam-sesion-vencida')) return;
      var aviso = document.createElement('div');
      aviso.id = 'steam-sesion-vencida';
      aviso.setAttribute('role', 'alert');
      aviso.textContent = MENSAJE_SESION_VENCIDA;
      aviso.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:10px 16px;text-align:center;' +
        'background:#7a1f1f;color:#fff;font:600 14px system-ui,sans-serif;visibility:visible';
      document.body.appendChild(aviso);
    };
    if (document.body) poner(); else document.addEventListener('DOMContentLoaded', poner);
  }
  /* Sesión vencida: borra la sesión YA; el aviso y la redirección (si no estamos en el inicio) vienen después. */
  function sesionVencida() {
    if (vencida) return;
    vencida = true;
    limpiarSesion();
    if (ES_INICIO.test(location.pathname)) return;   // en el inicio ya se está en el login: no se recarga
    mostrarAviso();
    setTimeout(irAlInicio, RETARDO_REDIRECCION_MS);
  }
  function esSesionVencida(respuesta) { return !!respuesta && respuesta.status === 401; }

  /* ── 2) Interceptor global de fetch ── */
  var fetchOriginal = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  function esLlamadaApiDeSesion(entrada) {
    try {
      var u = new URL(typeof entrada === 'string' ? entrada : (entrada && entrada.url) || '', location.href);
      return u.origin === location.origin && u.pathname.indexOf('/api/') === 0 && !AUTH_PUBLICAS.test(u.pathname);
    } catch (e) { return false; }
  }
  if (fetchOriginal) {
    window.fetch = function (entrada, init) {
      return fetchOriginal(entrada, init).then(function (respuesta) {
        if (esSesionVencida(respuesta) && esLlamadaApiDeSesion(entrada)) sesionVencida();
        return respuesta;
      });
    };
  }

  /* ── 3) Guardia de rol (el servidor decide) ── */
  function protegerPagina(rolesPermitidos) {
    var raiz = document.documentElement;
    raiz.style.visibility = 'hidden';                // nada del panel se ve hasta que el servidor confirme el rol
    var token = null;
    try { token = localStorage.getItem('token'); } catch (e) { /* sin acceso */ }
    if (!token || !fetchOriginal) { irAlInicio(); return; }
    fetchOriginal('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) { limpiarSesion(); irAlInicio(); return null; }   // token inválido o vencido
        if (!r.ok) throw new Error('me ' + r.status);
        return r.json();
      })
      .then(function (d) {
        if (d === null) return;
        var rol = d && d.user && d.user.rol_nombre;
        if (rolesPermitidos.indexOf(rol) === -1) { irAlInicio(); return; }   // sesión válida pero sin permiso: se conserva
        raiz.style.removeProperty('visibility');
      })
      .catch(function () { irAlInicio(); });         // sin respuesta fiable del servidor: no se muestra el panel
  }

  /* ── 4) ?proyecto= y ?curso= (Bug 12): deben ser un entero positivo ──
   * Si no lo son se corrige la URL ANTES de que corra el resto de la página, para que nada llame a la API con «abc».
   * learn y cuestionario toman «proyecto 1» cuando falta el parámetro: lo inválido vuelve a 1.
   * En las demás páginas ausente = vista general: lo inválido se quita y se muestra la vista general. */
  var PARAMS_ID = ['proyecto', 'curso'];
  var ID_MAX = 2147483647;                           // igual que el servidor (INTEGER de PostgreSQL)
  var PAGINAS_CON_PROYECTO_1 = /\/(learn|cuestionario)\.html$/;
  function esIdValido(texto) {
    if (typeof texto !== 'string' || !/^[0-9]{1,10}$/.test(texto)) return false;
    var n = Number(texto);
    return n >= 1 && n <= ID_MAX;
  }
  /* Devuelve la URL corregida, o null si no hay nada que corregir. */
  function urlCorregida(href) {
    var u;
    try { u = new URL(href); } catch (e) { return null; }
    var cambio = false;
    PARAMS_ID.forEach(function (p) {
      if (!u.searchParams.has(p)) return;
      if (u.searchParams.getAll(p).every(esIdValido)) return;
      cambio = true;
      if (p === 'proyecto' && PAGINAS_CON_PROYECTO_1.test(u.pathname)) u.searchParams.set(p, '1');
      else u.searchParams.delete(p);
    });
    return cambio ? u.href : null;
  }
  var corregida = urlCorregida(location.href);
  if (corregida) {
    try { window.stop(); } catch (e) { /* no pasa nada: la redirección sigue */ }   // el resto del HTML no llega a ejecutarse
    location.replace(corregida);
  }

  /* ── 5) Payload del JWT (Bug 18) ──
   * Solo sirve para MOSTRAR el nombre: las decisiones de rol las toma el servidor (sección 3).
   * Un JWT va en base64url (usa «-» y «_», sin «=») y su JSON está en UTF-8. atob() solo entiende base64 clásico y devuelve
   * un carácter por byte, así que «é» (C3 A9) se veía «Ã©» y un nombre con «-»/«_» en el token hacía fallar la página.
   * Devuelve el objeto del payload, o null si el token no es válido. */
  function decodificarJwt(token) {
    try {
      var parte = String(token).split('.')[1];
      if (!parte) return null;
      var b64 = parte.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var binario = atob(b64);
      var bytes = '';
      for (var i = 0; i < binario.length; i++) bytes += '%' + ('0' + binario.charCodeAt(i).toString(16)).slice(-2);
      var obj = JSON.parse(decodeURIComponent(bytes));
      return obj && typeof obj === 'object' ? obj : null;
    } catch (e) { return null; }
  }

  /* ── 8) Nombre para mostrar (Bug 21) ──
   * Un token sin nombre_completo (o con un valor que no es texto) hacía escribir «undefined» pegado al rol en la barra lateral.
   * nombreVisible(valor[, respaldo]) devuelve el texto sin espacios sobrantes, o el respaldo («Usuario» si no se da otro)
   * cuando no hay texto utilizable. Solo texto cuenta: un número u objeto no es un nombre. */
  function nombreVisible(valor, respaldo) {
    var texto = typeof valor === 'string' ? valor.trim() : '';
    if (texto) return texto;
    return respaldo === undefined ? 'Usuario' : respaldo;
  }

  /* ── 6) Carga con tiempo límite (Bug 29) ──
   * cargarJson(url, opciones, ms): fetch + JSON con un máximo de espera (5 s) que cubre también la lectura del cuerpo.
   * Rechaza con Error('tiempo-agotado') si el servidor no responde, o con Error('<status>') si responde con error HTTP (p. ej. '401').
   * Quien llama muestra «No se pudo cargar. Reintentar» en vez de dejar la zona en «Cargando…».
   * Usa window.fetch en el momento de la llamada, así el interceptor del 401 (sección 2) sigue funcionando. */
  var TIEMPO_ESPERA_MS = 5000;
  function cargarJson(url, opciones, ms) {
    var control = new AbortController();
    var agotado = false;
    var temporizador = setTimeout(function () { agotado = true; control.abort(); }, ms || TIEMPO_ESPERA_MS);
    var o = {};
    for (var k in (opciones || {})) o[k] = opciones[k];
    o.signal = control.signal;
    return window.fetch(url, o)
      .then(function (r) {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then(function (datos) { clearTimeout(temporizador); return datos; },
        function (e) { clearTimeout(temporizador); throw agotado ? new Error('tiempo-agotado') : e; });
  }

  /* ── 7) Aviso de confirmación (Bugs 41 y 42) ──
   * confirmar({ titulo, mensaje, textoConfirmar, textoCancelar, peligro, exigirTexto }) → Promise<boolean>
   *   · true solo si pulsa el botón de confirmar (o Enter dentro del campo, cuando ya escribió el texto exigido);
   *   · false con «Cancelar», Esc o un clic fuera del aviso. El foco empieza en «Cancelar» (la opción segura).
   *   · exigirTexto: palabra que hay que escribir tal cual (p. ej. «CONFIRMAR») para habilitar el botón de confirmar.
   *   · titulo y mensaje se pintan con textContent: un nombre de usuario con < o & no se interpreta como HTML.
   * Un solo aviso a la vez: si ya hay uno abierto, el segundo resuelve false sin apilarse. Estilos propios (CSP permite style inline). */
  var ESTILOS_CONFIRMAR = [
    '.steam-confirmar-fondo{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(20,30,26,.55);font-family:system-ui,-apple-system,"Segoe UI",sans-serif}',
    '.steam-confirmar-caja{box-sizing:border-box;width:min(100%,420px);max-height:calc(100vh - 32px);overflow:auto;background:#fff;color:#1c2b25;border-radius:14px;padding:22px 22px 18px;box-shadow:0 18px 50px rgba(0,0,0,.28)}',
    '.steam-confirmar-caja h2{margin:0 0 8px;font-size:1.15rem;line-height:1.3;font-weight:700}',
    '.steam-confirmar-caja p{margin:0 0 14px;font-size:.93rem;line-height:1.45;color:#44574f;overflow-wrap:anywhere}',
    '.steam-confirmar-caja label{display:block;margin:0 0 6px;font-size:.85rem;font-weight:600}',
    '.steam-confirmar-caja input{box-sizing:border-box;width:100%;margin:0 0 14px;padding:10px 12px;font:inherit;border:1.5px solid #b9c6c0;border-radius:9px}',
    '.steam-confirmar-caja input:focus{outline:2px solid #2f8f5b;outline-offset:1px}',
    '.steam-confirmar-botones{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}',
    '.steam-confirmar-botones button{min-height:42px;padding:0 18px;font:600 .92rem system-ui,sans-serif;border-radius:9px;cursor:pointer;border:1.5px solid transparent}',
    '.steam-confirmar-cancelar{background:#fff;color:#1c2b25;border-color:#b9c6c0!important}',
    '.steam-confirmar-cancelar:hover{background:#f1f5f3}',
    '.steam-confirmar-aceptar{background:#2f8f5b;color:#fff}',
    '.steam-confirmar-aceptar.steam-peligro{background:#b3261e}',
    '.steam-confirmar-aceptar:disabled{opacity:.45;cursor:not-allowed}',
    '.steam-confirmar-botones button:focus-visible{outline:3px solid #1b6b8f;outline-offset:2px}'
  ].join('');

  function confirmar(opciones) {
    var o = opciones || {};
    return new Promise(function (resolve) {
      if (document.querySelector('[data-steam-confirmar]')) { resolve(false); return; }
      var previo = document.activeElement;
      if (!document.getElementById('steam-confirmar-estilos')) {
        var estilos = document.createElement('style');
        estilos.id = 'steam-confirmar-estilos';
        estilos.textContent = ESTILOS_CONFIRMAR;
        document.head.appendChild(estilos);
      }
      var id = 'steam-confirmar-' + Date.now();
      var fondo = document.createElement('div');
      fondo.className = 'steam-confirmar-fondo';
      fondo.setAttribute('data-steam-confirmar', '');
      var caja = document.createElement('div');
      caja.className = 'steam-confirmar-caja';
      caja.setAttribute('role', 'dialog');
      caja.setAttribute('aria-modal', 'true');
      caja.setAttribute('aria-labelledby', id + '-t');
      caja.setAttribute('aria-describedby', id + '-m');
      var h = document.createElement('h2');
      h.id = id + '-t';
      h.textContent = o.titulo || '¿Seguro?';
      var p = document.createElement('p');
      p.id = id + '-m';
      p.textContent = o.mensaje || '';
      caja.appendChild(h);
      caja.appendChild(p);

      var campo = null;
      if (o.exigirTexto) {
        var etiqueta = document.createElement('label');
        etiqueta.setAttribute('for', id + '-i');
        etiqueta.textContent = 'Escribe ' + o.exigirTexto + ' para continuar';
        campo = document.createElement('input');
        campo.type = 'text';
        campo.id = id + '-i';
        campo.autocomplete = 'off';
        campo.spellcheck = false;
        caja.appendChild(etiqueta);
        caja.appendChild(campo);
      }

      var botones = document.createElement('div');
      botones.className = 'steam-confirmar-botones';
      var cancelar = document.createElement('button');
      cancelar.type = 'button';
      cancelar.className = 'steam-confirmar-cancelar';
      cancelar.textContent = o.textoCancelar || 'Cancelar';
      var aceptar = document.createElement('button');
      aceptar.type = 'button';
      aceptar.className = 'steam-confirmar-aceptar' + (o.peligro ? ' steam-peligro' : '');
      aceptar.textContent = o.textoConfirmar || 'Confirmar';
      if (campo) aceptar.disabled = true;
      botones.appendChild(cancelar);
      botones.appendChild(aceptar);
      caja.appendChild(botones);
      fondo.appendChild(caja);

      function cerrar(valor) {
        document.removeEventListener('keydown', teclado, true);
        if (fondo.parentNode) fondo.parentNode.removeChild(fondo);
        if (previo && previo.focus) { try { previo.focus({ preventScroll: true }); } catch (e) { /* el elemento ya no existe */ } }
        resolve(valor);
      }
      function puedeConfirmar() { return !campo || campo.value === o.exigirTexto; }
      function teclado(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); return; }
        if (e.key === 'Enter' && campo && e.target === campo) { e.preventDefault(); if (puedeConfirmar()) cerrar(true); return; }
        if (e.key === 'Tab') {                                      // el foco no se escapa a la página de atrás
          var foco = [campo, cancelar, aceptar].filter(function (el) { return el && !el.disabled; });
          var i = foco.indexOf(document.activeElement);
          var siguiente = e.shiftKey ? (i <= 0 ? foco.length - 1 : i - 1) : (i === foco.length - 1 ? 0 : i + 1);
          e.preventDefault();
          foco[siguiente].focus();
        }
      }
      cancelar.addEventListener('click', function () { cerrar(false); });
      aceptar.addEventListener('click', function () { if (puedeConfirmar()) cerrar(true); });
      if (campo) campo.addEventListener('input', function () { aceptar.disabled = !puedeConfirmar(); });
      fondo.addEventListener('mousedown', function (e) { if (e.target === fondo) cerrar(false); });
      document.addEventListener('keydown', teclado, true);
      document.body.appendChild(fondo);
      (campo || cancelar).focus();                                  // sin texto que escribir, el foco empieza en la opción segura
    });
  }

  window.escaparHtml = escaparHtml;
  window.STEAMSeguridad = {
    confirmar: confirmar,
    cargarJson: cargarJson,
    TIEMPO_ESPERA_MS: TIEMPO_ESPERA_MS,
    decodificarJwt: decodificarJwt,
    nombreVisible: nombreVisible,
    esIdValido: esIdValido,
    urlCorregida: urlCorregida,
    escaparHtml: escaparHtml,
    MENSAJE_SESION_VENCIDA: MENSAJE_SESION_VENCIDA,
    esSesionVencida: esSesionVencida,
    sesionVencida: sesionVencida,
    limpiarSesion: limpiarSesion,
    protegerPagina: protegerPagina,
  };

  var propio = document.currentScript;
  var roles = propio && propio.getAttribute('data-roles');
  if (roles) protegerPagina(roles.split(',').map(function (r) { return r.trim(); }).filter(Boolean));
})();
