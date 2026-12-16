// Portada (index.html): refleja los «Ajustes de la plataforma» del admin (GET /api/config, público).
// - Mantenimiento: franja arriba de la página y aviso dentro de «Iniciar sesión» (solo los administradores entran).
// - Registro cerrado: el modal «Crear cuenta» lo explica y desactiva su botón (el servidor también lo rechaza).
// - Institución: su nombre debajo del logo de la barra superior.
// Los botones de Google ya los oculta scripts/autenticacion.js cuando /api/config no manda el Client ID.
// No cambia el inicio de sesión ni el registro: solo agrega avisos. Estilos en Css/aviso-general.css.
const $ = (id) => document.getElementById(id);

function nota(id, padre, antesDe, clase, html) {
  if (!padre) return;
  let el = $(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    padre.insertBefore(el, antesDe || null);
  }
  el.className = `aviso-general-franja ${clase} portada`;
  el.innerHTML = html;
}

async function aplicar() {
  let cfg;
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    if (!r.ok) return;
    cfg = await r.json();
  } catch { return; }

  // Institución bajo el logo
  const logo = document.querySelector('.home-nav .steam-wordmark');
  if (logo && cfg.institucion) {
    let el = document.querySelector('.home-nav .brand-institucion');
    if (!el) {
      // Logo e institución en una columna para que la barra (flex) no los separe
      const marca = document.createElement('div');
      marca.className = 'portada-marca';
      logo.insertAdjacentElement('beforebegin', marca);
      marca.append(logo);
      el = document.createElement('span');
      el.className = 'brand-institucion portada';
      marca.append(el);
    }
    el.textContent = cfg.institucion;
    el.title = cfg.institucion;
  }

  const texto = (s) => { const d = document.createElement('span'); d.textContent = s; return d.innerHTML; };

  // Mantenimiento
  if (cfg.mantenimiento) {
    nota('portadaMantenimiento', document.body, document.body.firstElementChild, 't-mantenimiento fija',
      `<b>Mantenimiento</b><span>${texto(cfg.mensajeMantenimiento || 'La plataforma está en mantenimiento.')}</span>`);
    const formLogin = $('formLogin');
    nota('loginMantenimiento', formLogin?.parentNode, formLogin, 't-mantenimiento',
      '<b>Mantenimiento</b><span>Por ahora solo pueden entrar los administradores.</span>');
  }

  // Registro cerrado
  if (cfg.registroAbierto === false) {
    const formReg = $('formRegister');
    nota('registroCerrado', formReg?.parentNode, formReg, 't-aviso',
      '<b>Registro cerrado</b><span>Por ahora no se pueden crear cuentas desde aquí. Pide a tu docente o al administrador que te cree una.</span>');
    const boton = $('btnRegister');
    if (boton) { boton.disabled = true; boton.title = 'El registro está cerrado'; }
    formReg?.classList.add('registro-cerrado');
  }
}

aplicar();
