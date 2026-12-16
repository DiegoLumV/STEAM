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
  /* Rediseño: icono, entrada animada y tema oscuro (html[data-tema="oscuro"]). Los selectores llevan
   * .steam-confirmar-fondo delante para que los estilos de cada página (h2, p, button) no los pisen. */
  var ESTILOS_CONFIRMAR = [
    '.steam-confirmar-fondo{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(12,20,17,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);font-family:inherit;animation:steamConfFondo .18s ease-out}',
    '.steam-confirmar-fondo .steam-confirmar-caja{--sc-fondo:#fff;--sc-texto:#14231d;--sc-texto-2:#4b5f57;--sc-borde:#d5dfda;--sc-suave:#f1f6f3;--sc-acento:#2f8f5b;--sc-acento-rgb:47,143,91;position:relative;box-sizing:border-box;width:min(100%,420px);max-height:calc(100vh - 32px);overflow:auto;background:var(--sc-fondo);color:var(--sc-texto);border:1px solid var(--sc-borde);border-radius:18px;padding:26px 24px 20px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.32);animation:steamConfCaja .26s cubic-bezier(.2,.9,.3,1.25)}',
    '.steam-confirmar-fondo .steam-confirmar-caja.steam-peligro{--sc-acento:#c0392b;--sc-acento-rgb:192,57,43}',
    'html[data-tema="oscuro"] .steam-confirmar-fondo .steam-confirmar-caja{--sc-fondo:#18231f;--sc-texto:#eef5f1;--sc-texto-2:#a9bbb3;--sc-borde:#2c3b35;--sc-suave:#22302a;--sc-acento:#3fb27a;--sc-acento-rgb:63,178,122;box-shadow:0 24px 60px rgba(0,0,0,.6)}',
    'html[data-tema="oscuro"] .steam-confirmar-fondo .steam-confirmar-caja.steam-peligro{--sc-acento:#ef6b5f;--sc-acento-rgb:239,107,95}',
    '.steam-confirmar-fondo .steam-confirmar-icono{display:flex;align-items:center;justify-content:center;width:56px;height:56px;margin:0 auto 14px;border-radius:50%;color:var(--sc-acento);background:rgba(var(--sc-acento-rgb),.12);box-shadow:0 0 0 8px rgba(var(--sc-acento-rgb),.06);animation:steamConfIcono .5s .08s ease-out both}',
    '.steam-confirmar-fondo .steam-confirmar-icono svg{width:28px;height:28px}',
    '.steam-confirmar-fondo .steam-confirmar-caja h2{margin:0 0 8px;font-family:inherit;font-size:1.2rem;line-height:1.3;font-weight:700;color:var(--sc-texto);background:none;-webkit-text-fill-color:currentColor;text-shadow:none}',
    '.steam-confirmar-fondo .steam-confirmar-caja p{margin:0 0 20px;font-size:.94rem;line-height:1.5;color:var(--sc-texto-2);overflow-wrap:anywhere}',
    '.steam-confirmar-fondo .steam-confirmar-caja label{display:block;margin:0 0 6px;font-size:.85rem;font-weight:600;text-align:left;color:var(--sc-texto)}',
    '.steam-confirmar-fondo .steam-confirmar-caja input{box-sizing:border-box;width:100%;margin:0 0 16px;padding:10px 12px;font:inherit;color:var(--sc-texto);background:var(--sc-suave);border:1.5px solid var(--sc-borde);border-radius:10px}',
    '.steam-confirmar-fondo .steam-confirmar-caja input:focus{outline:none;border-color:var(--sc-acento);box-shadow:0 0 0 3px rgba(var(--sc-acento-rgb),.2)}',
    '.steam-confirmar-fondo .steam-confirmar-botones{display:flex;gap:10px;flex-wrap:wrap}',
    '.steam-confirmar-fondo .steam-confirmar-botones button{flex:1 1 140px;min-height:44px;margin:0;padding:0 18px;font-family:inherit;font-size:.93rem;font-weight:600;line-height:1;border-radius:11px;cursor:pointer;border:1.5px solid transparent;box-shadow:none;transition:background-color .15s,border-color .15s,transform .12s,box-shadow .15s}',
    '.steam-confirmar-fondo .steam-confirmar-botones button:active:not(:disabled){transform:scale(.97)}',
    '.steam-confirmar-fondo .steam-confirmar-botones .steam-confirmar-cancelar{background:var(--sc-fondo);color:var(--sc-texto);border-color:var(--sc-borde);box-shadow:inset 0 0 0 1px var(--sc-borde)}',
    '.steam-confirmar-fondo .steam-confirmar-botones .steam-confirmar-cancelar:hover{background:var(--sc-suave)}',
    '.steam-confirmar-fondo .steam-confirmar-botones .steam-confirmar-aceptar{background:var(--sc-acento);color:#fff;box-shadow:0 6px 16px rgba(var(--sc-acento-rgb),.3)}',
    '.steam-confirmar-fondo .steam-confirmar-botones .steam-confirmar-aceptar:hover:not(:disabled){filter:brightness(1.07);box-shadow:0 8px 20px rgba(var(--sc-acento-rgb),.38)}',
    '.steam-confirmar-fondo .steam-confirmar-botones .steam-confirmar-aceptar:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}',
    '.steam-confirmar-fondo .steam-confirmar-botones button:focus-visible{outline:3px solid rgba(var(--sc-acento-rgb),.45);outline-offset:2px}',
    '.steam-confirmar-fondo .steam-confirmar-botones .steam-confirmar-cancelar:focus-visible{outline-color:var(--sc-borde);border-color:var(--sc-texto-2)}',
    '@keyframes steamConfFondo{from{opacity:0}}',
    '@keyframes steamConfCaja{from{opacity:0;transform:translateY(14px) scale(.94)}}',
    '@keyframes steamConfIcono{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.12)}}',
    '@media (prefers-reduced-motion:reduce){.steam-confirmar-fondo,.steam-confirmar-fondo *{animation:none!important;transition:none!important}}'
  ].join('');
  // Iconos fijos (no llevan datos del usuario): advertencia para acciones de riesgo, interrogación para el resto.
  var ICONO_PELIGRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
  var ICONO_PREGUNTA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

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
      if (o.peligro) caja.className += ' steam-peligro';
      var icono = document.createElement('div');
      icono.className = 'steam-confirmar-icono';
      icono.innerHTML = o.peligro ? ICONO_PELIGRO : ICONO_PREGUNTA;
      caja.appendChild(icono);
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
