/**
 * ui_paneles.mjs — Ocultar y desplegar los menus (v7.5.1). No toca la fisica ni el auto.
 *  - Cada menu (encabezado, panel izquierdo, panel derecho, barra inferior) tiene un boton para plegarlo.
 *  - Boton «Ocultar menús» (ojo) para ver solo el auto; otro toque los regresa.
 *  - El estado se recuerda en este navegador. En pantallas chicas los paneles laterales empiezan plegados.
 */
const K = 'cdc_paneles_v1';
const leer = () => { try { return JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) { return null; } };
const guardar = (s) => { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) { /* sin almacenamiento */ } };

export function montarPaneles(alCambiar = () => {}) {
  if (typeof document === 'undefined') return null;
  const movil = matchMedia('(max-width: 900px)').matches;
  const zonas = [
    { id: 'encabezado', el: document.querySelector('.top-header'), nombre: 'encabezado' },
    { id: 'izquierdo', el: document.querySelector('aside.e3'), nombre: 'panel de carrocería y conducción' },
    { id: 'derecho', el: document.querySelector('aside.e31'), nombre: 'panel de instrumentos' },
    { id: 'inferior', el: document.querySelector('.bottom-toolbar'), nombre: 'barra de desensamble' },
  ].filter((z) => z.el);
  const est = leer() || { encabezado: movil, izquierdo: movil, derecho: movil, inferior: movil, todo: false };
  const css = document.createElement('style');
  css.textContent = `
.plegable{position:relative}
.ui-layer > .plegado{height:auto !important;min-height:0 !important;align-self:start}
.ui-layer > .bottom-toolbar.plegado{align-self:end}
#ps-panel{z-index:61 !important}
.plegar-btn{position:absolute;top:6px;right:6px;z-index:5;width:26px;height:26px;border-radius:6px;border:1px solid rgba(255,255,255,.18);background:rgba(10,14,22,.85);color:#e8edf4;font:700 14px/1 system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.plegar-btn:hover,.plegar-btn:focus-visible{border-color:#f4a228;color:#f4a228;outline:none}
.top-header.plegado .stats-badges,.top-header.plegado .brand-subtitle{display:none}
.top-header.plegado{padding-top:6px;padding-bottom:6px}
aside.plegado .panel-body,aside.plegado > :not(.tab-nav):not(.plegar-btn){display:none !important}
aside.plegado{align-self:start;height:auto !important;max-height:none !important}
aside.plegado .tab-nav{padding-right:34px}
aside .tab-nav{padding-right:34px}
.bottom-toolbar.plegado > :not(.plegar-btn){display:none !important}
.bottom-toolbar.plegado{min-height:38px;justify-self:end;width:auto;padding:4px 40px 4px 12px}
.bottom-toolbar.plegado::before{content:"Desensamble 3D";font-size:12px;color:#9fb3cc;line-height:30px}
body.ui-oculta .ui-layer > .interactive,body.ui-oculta #ps-panel,body.ui-oculta #telemetria{display:none !important}
#ui-ojo{position:fixed;right:12px;bottom:12px;z-index:60;border-radius:20px;border:1px solid #f4a228;background:rgba(16,22,32,.92);color:#f4a228;font:600 12px Inter,system-ui,sans-serif;padding:7px 12px;cursor:pointer}
#ui-ojo:hover{background:#1f2c40}
body.jb-on #ui-ojo{bottom:auto;top:12px}
/* v7.6.1: el boton del ojo ya no tapa nada: la barra inferior le deja su hueco a la derecha y su boton de plegar se recorre */
@media (min-width: 901px){
  .bottom-toolbar:not(.plegado){padding-right:170px !important}
  .bottom-toolbar > .plegar-btn{right:148px}
  .bottom-toolbar.plegado{padding-right:180px}
  body.ui-oculta #ui-ojo{right:12px}
}
#fps-resultado{font-size:11px;color:#8fa3b8;margin-left:6px}
@media (max-width: 900px){
  .ui-layer{padding:8px;gap:8px}
  .top-header{flex-wrap:wrap}
  .stats-badges{flex-wrap:wrap;gap:6px}
  .stats-badges .badge{font-size:11px}
  #ui-ojo{right:auto;left:8px;bottom:8px;padding:6px 10px}
  .bottom-toolbar:not(.plegado){padding-bottom:44px}
  .top-header.plegado .stats-badges{display:flex !important}
  .top-header.plegado .stats-badges > :not(#btn-manejar):not(#ps-boton):not(#btn-misiones){display:none !important}
  .top-header.plegado .brand-badge{display:none}
  .top-header.plegado .brand-title{font-size:15px;padding-right:30px}
  body.ui-oculta .drv-panel{display:none !important}
}
body.ui-oculta .drv-panel{display:none !important}
@media (max-width: 900px){ .drv-panel{top:auto !important;bottom:52px !important;left:8px !important;right:auto !important;max-width:calc(100vw - 16px)} }`;
  document.head.appendChild(css);
  const aplicar = () => {
    for (const z of zonas) { const p = !!est[z.id]; z.el.classList.toggle('plegado', p); z.b.textContent = p ? '▸' : '▾'; z.b.setAttribute('aria-expanded', String(!p)); z.b.title = (p ? 'Mostrar ' : 'Ocultar ') + z.nombre; z.b.setAttribute('aria-label', z.b.title); }
    document.body.classList.toggle('ui-oculta', !!est.todo); ojo.textContent = est.todo ? '👁 Mostrar menús' : '🙈 Ocultar menús';
    guardar(est); try { alCambiar(est); } catch (e) { /* */ } try { dispatchEvent(new Event('resize')); } catch (e) { /* */ }
  };
  for (const z of zonas) {
    z.el.classList.add('plegable');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'plegar-btn'; z.b = b;
    b.addEventListener('click', (e) => { e.stopPropagation(); est[z.id] = !est[z.id]; aplicar(); });
    z.el.appendChild(b);
  }
  const ojo = document.createElement('button'); ojo.id = 'ui-ojo'; ojo.type = 'button';
  ojo.addEventListener('click', () => { est.todo = !est.todo; aplicar(); });
  document.body.appendChild(ojo);
  addEventListener('keydown', (e) => { if (e.key === 'h' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !document.body.classList.contains('jb-on')) { est.todo = !est.todo; aplicar(); } });
  aplicar();
  return { estado: est, aplicar };
}
