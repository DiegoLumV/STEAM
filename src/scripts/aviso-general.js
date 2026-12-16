// Paneles de alumno, maestro y administrador: franja con el AVISO GENERAL y el nombre de la INSTITUCIÓN,
// tal como los dejó el admin en Configuración → «Ajustes de la plataforma» (GET /api/config, público y sin secretos).
// - La franja va justo debajo de la barra superior (.classroom-topbar). Se puede cerrar: no vuelve en esta sesión
//   del navegador mientras el texto sea el mismo (si el admin cambia el aviso, aparece de nuevo).
// - Con el modo mantenimiento activo, el administrador ve una franja roja que se lo recuerda.
// - Se vuelve a consultar cada 2 minutos y al guardar los ajustes (evento "steam:ajustes-sistema").
// Estilos en Css/aviso-general.css. No toca nada más de la página.
const CADA_MS = 120000;
const ETIQUETA = { info: 'Aviso', aviso: 'Importante', urgente: 'Urgente' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const huella = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };
const cerrado = (k) => { try { return sessionStorage.getItem(`steam_aviso_${k}`) === '1'; } catch { return false; } };
const cerrar = (k) => { try { sessionStorage.setItem(`steam_aviso_${k}`, '1'); } catch { /* sin almacenamiento */ } };
// Solo para decidir si se muestra la franja de mantenimiento (el servidor es quien valida los permisos)
const esAdmin = () => {
  try { return window.STEAMSeguridad?.decodificarJwt(localStorage.getItem('token'))?.rol_nombre === 'admin'; } catch { return false; }
};

function contenedor() {
  let caja = document.getElementById('avisoGeneral');
  if (caja) return caja;
  const barra = document.querySelector('.classroom-topbar');
  if (!barra) return null;
  caja = document.createElement('div');
  caja.id = 'avisoGeneral';
  caja.className = 'aviso-general';
  barra.insertAdjacentElement('afterend', caja);
  caja.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cerrar-aviso]');
    if (!b) return;
    cerrar(b.dataset.cerrarAviso);
    b.closest('.aviso-general-franja')?.remove();
  });
  return caja;
}

function pintarInstitucion(nombre) {
  document.querySelectorAll('.brand-text-block').forEach((bloque) => {
    let el = bloque.querySelector('.brand-institucion');
    if (!nombre) { el?.remove(); return; }
    if (!el) { el = document.createElement('span'); el.className = 'brand-institucion'; bloque.appendChild(el); }
    el.textContent = nombre;
    el.title = nombre;
  });
}

async function actualizar() {
  let cfg;
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    if (!r.ok) return;
    cfg = await r.json();
  } catch { return; }   // sin red: se queda lo que había
  pintarInstitucion(cfg.institucion || '');
  const caja = contenedor();
  if (!caja) return;
  const franjas = [];
  if (cfg.mantenimiento && esAdmin()) {
    franjas.push(`<div class="aviso-general-franja t-mantenimiento" role="status">
      <b>Mantenimiento</b><span>Está activo: solo los administradores pueden entrar. Apágalo en Configuración → Ajustes de la plataforma.</span></div>`);
  }
  const aviso = cfg.aviso && typeof cfg.aviso.texto === 'string' ? cfg.aviso : null;
  if (aviso) {
    const tipo = ETIQUETA[aviso.tipo] ? aviso.tipo : 'info';
    const clave = huella(`${tipo}|${aviso.texto}`);
    if (!cerrado(clave)) {
      franjas.push(`<div class="aviso-general-franja t-${tipo}" role="${tipo === 'urgente' ? 'alert' : 'status'}">
        <b>${ETIQUETA[tipo]}</b><span>${esc(aviso.texto)}</span>
        <button type="button" class="aviso-general-cerrar" data-cerrar-aviso="${clave}" aria-label="Cerrar aviso">×</button></div>`);
    }
  }
  caja.innerHTML = franjas.join('');
  caja.hidden = !franjas.length;
}

actualizar();
setInterval(() => { if (!document.hidden) actualizar(); }, CADA_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizar(); });
window.addEventListener('steam:ajustes-sistema', actualizar);
