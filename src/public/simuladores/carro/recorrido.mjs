/**
 * recorrido.mjs — v7.8: ordena la experiencia en 3 etapas y deja la pantalla limpia para apreciar el Camaro.
 *
 *   1) ESCUELA   — la maneja escuela.js (bloquea todo hasta aprobar el examen).
 *   2) MISIONES  — con la escuela aprobada, el carro se ve en exhibición (sin menús técnicos) y un botón grande lleva a
 *                  las 5 Misiones STEAM (juego.html). «Manejar» y el panel técnico esperan a que se terminen las 5.
 *   3) LIBRE     — misiones completas: carro al 100 %, Manejar y panel técnico.
 *
 * En todas las etapas hay una BARRA RÁPIDA abajo al centro con cámaras de un toque (General, Primera persona, Lateral,
 * Trasera, Ruedas). Al manejar, la barra cambia a las cámaras de conducción (Persecución, Primera persona, Capó, TV, Dron).
 *
 * Se salta solo con ?libre en la URL (el «Modo profesor» de las misiones no la salta: cualquiera puede tocarlo). No toca física, 3D ni pruebas: solo DOM y CSS,
 * y revisa la etapa una vez por segundo (leer dos claves de localStorage).
 */
const ESCUELA = 'cdc_escuela_v1', MISIONES = 'camaro_juego_v1', AVISO = 'cdc_recorrido_v1';
const IDS_MISIONES = ['C', 'T', 'I', 'A', 'M'];   // ids internos de juego.js (en pantalla: S T E A M)
const leer = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } };

/** Etapa actual a partir del avance guardado (función pura: se puede probar sin navegador). */
export function calcularEtapa(escuela = {}, misiones = {}, url = '') {
  const estrellas = misiones.stars || {}, hechas = IDS_MISIONES.filter((k) => estrellas[k]).length;
  // calificación sobre 10, igual que en juego.js: 3⭐ = 10 · 2⭐ = 8.7 · 1⭐ = 7.3; promedio de las misiones hechas
  const cal = (st) => Math.round((6 + st / 3 * 4) * 10) / 10;
  const calif = hechas ? Math.round(IDS_MISIONES.filter((k) => estrellas[k]).reduce((a, k) => a + cal(estrellas[k]), 0) / hechas * 10) / 10 : null;
  if (/[?&]libre\b/.test(url)) return { etapa: 'libre', hechas: 5, calif };
  if (!escuela.aprobado) return { etapa: 'escuela', hechas, calif };
  // v7.8: el «Modo profesor» de juego.html es un botón que cualquiera puede tocar: NO cuenta como misiones hechas
  // (antes saltaba la etapa). Para revisar sin jugar se usa ?libre en la URL.
  if (hechas < IDS_MISIONES.length) return { etapa: 'misiones', hechas, calif };
  return { etapa: 'libre', hechas, calif };
}

const CAM_TALLER = [['hero', '🚗', 'General'], ['interior', '👤', 'Primera persona'], ['side', '↔️', 'Lateral'], ['rear', '🔙', 'Trasera'], ['wheels', '🛞', 'Ruedas']];
const CAM_MANEJO = [['chase', '🎥', 'Persecución'], ['cockpit', '👤', 'Primera persona'], ['hood', '🚘', 'Capó'], ['tv', '📺', 'TV'], ['top', '🚁', 'Dron']];

const CSS = `
#rq-barra{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:58;display:flex;align-items:center;gap:6px;padding:7px 9px;border-radius:18px;
  background:linear-gradient(90deg,#ff2d3d,#ffb300,#19d3ff) top/100% 2px no-repeat,rgba(9,11,15,.88);border:1px solid rgba(255,255,255,.1);
  box-shadow:0 10px 28px rgba(0,0,0,.6),0 0 22px -8px rgba(255,45,61,.5);backdrop-filter:blur(10px);font:700 13px Inter,system-ui,sans-serif;max-width:calc(100vw - 20px);overflow-x:auto;scrollbar-width:none}
#rq-barra::-webkit-scrollbar{display:none}
#rq-barra button{flex:none;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:64px;padding:6px 8px;border-radius:12px;border:1px solid transparent;background:transparent;color:#dfe7ef;font:inherit;font-size:11px;cursor:pointer;transition:background .15s,border-color .15s,box-shadow .15s}
#rq-barra button span{font-size:22px;line-height:1}
#rq-barra button:hover{background:rgba(255,255,255,.07);border-color:rgba(255,45,61,.6);box-shadow:0 0 14px -4px rgba(255,45,61,.8)}
#rq-barra button.on{background:rgba(255,179,0,.14);border-color:#ffb300;color:#ffc640}
#rq-barra .sep{flex:none;width:1px;align-self:stretch;margin:4px 3px;background:rgba(255,255,255,.14)}
#rq-barra button.cta{flex-direction:row;gap:8px;min-width:0;padding:10px 16px;font-size:15px;font-weight:900;color:#1a0d00;background:linear-gradient(180deg,#ffc93a,#ffb300 45%,#ff8a00);border-color:#ffd35a;box-shadow:0 0 18px -2px rgba(255,179,0,.8);animation:rq-late 1.6s ease-in-out infinite}
#rq-barra button.cta span{font-size:20px}
#rq-barra button.cta small{font-size:12px;font-weight:800;background:#0002;border-radius:8px;padding:1px 7px}
#rq-barra button.cta.azul{color:#fff;background:linear-gradient(180deg,#2a80ea,#123f7a);border-color:#19d3ff;box-shadow:0 0 16px -3px rgba(25,211,255,.8);animation:none}
@keyframes rq-late{50%{transform:scale(1.05)}}
#rq-aviso{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:70;max-width:min(620px,92vw);padding:14px 20px;border-radius:16px;background:rgba(9,11,15,.94);
  border:1px solid #ffb300;box-shadow:0 0 24px -6px rgba(255,179,0,.8);color:#f0f6fc;font:600 15px/1.45 Inter,system-ui,sans-serif;text-align:center;cursor:pointer}
#rq-aviso b{color:#ffc640}
/* etapa MISIONES: exhibición limpia (sin menús técnicos ni Manejar) */
body.rq-misiones .ui-layer > .interactive,body.rq-misiones #ui-ojo,body.rq-misiones #ps-boton,body.rq-misiones #ps-panel,body.rq-misiones .drv-panel,body.rq-misiones #telemetria{display:none !important}
body.rq-escuela #rq-barra{display:none}
/* el botón del ojo convive con la barra: en pantallas chicas la barra sube un poco */
@media (max-width:900px){#rq-barra{bottom:52px}#rq-barra button{min-width:54px}}
@media (prefers-reduced-motion:reduce){#rq-barra button.cta{animation:none}}`;

export function montarRecorrido() {
  if (typeof document === 'undefined' || document.getElementById('rq-barra')) return null;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const barra = document.createElement('nav'); barra.id = 'rq-barra'; barra.setAttribute('aria-label', 'Barra rápida: cámaras y siguiente paso');
  document.body.appendChild(barra);
  let firma = '', camTaller = 'hero';

  const drive = () => (window.AppState && window.AppState.drive) || null;
  const manejando = () => !!(drive() && drive().active);
  const boton = (ic, txt, fn, extra = '') => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<span aria-hidden="true">${ic}</span>${txt}`; b.title = txt; if (extra) b.className = extra; b.addEventListener('click', fn); return b; };
  const sep = () => { const s = document.createElement('i'); s.className = 'sep'; return s; };
  const aviso = (html, ms = 7000) => {
    let a = document.getElementById('rq-aviso'); if (a) a.remove();
    a = document.createElement('div'); a.id = 'rq-aviso'; a.innerHTML = html; a.addEventListener('click', () => a.remove()); document.body.appendChild(a);
    setTimeout(() => a.isConnected && a.remove(), ms);
  };
  const menusOcultos = () => document.body.classList.contains('ui-oculta');
  const alternarMenus = () => { const o = document.getElementById('ui-ojo'); if (o) o.click(); };

  function pintar(e) {
    const enManejo = manejando();
    const f = `${e.etapa}|${e.hechas}|${e.calif}|${enManejo}|${enManejo ? (drive().cam || '') : camTaller}|${menusOcultos()}`;
    if (f === firma) return; firma = f;
    for (const k of ['escuela', 'misiones', 'libre']) document.body.classList.toggle('rq-' + k, e.etapa === k);
    barra.replaceChildren();
    if (enManejo) {
      for (const [id, ic, txt] of CAM_MANEJO) barra.append(boton(ic, txt, () => { try { drive().setCamera(id); } catch (err) { /* */ } pintar(calcular()); }, drive().cam === id ? 'on' : ''));
      barra.append(sep(), boton('🅿️', 'Volver al taller', () => { const bm = document.getElementById('btn-manejar'); if (bm) bm.click(); setTimeout(() => pintar(calcular()), 50); }));
      return;
    }
    for (const [id, ic, txt] of CAM_TALLER) barra.append(boton(ic, txt, () => {
      const b = document.querySelector(`[data-cam="${id}"]`); if (b) b.click(); camTaller = id; pintar(calcular());
    }, camTaller === id ? 'on' : ''));
    barra.append(sep());
    // v7.8.2: botón para regresar a la Escuela (etapa anterior) desde Misiones o desde el carro completo
    const esc = boton('🏫', '⬅ Escuela', () => { if (typeof window.abrirEscuela === 'function') window.abrirEscuela(); });
    esc.title = 'Regresar a la Escuela del Taller: repasar lecciones, la libreta o el examen'; barra.append(esc);
    if (e.etapa === 'misiones') {
      const b = boton('🏆', `Misiones STEAM <small>${e.hechas}/5${e.calif !== null ? ' · 📝 ' + e.calif : ''}</small>`, () => { location.href = 'juego.html'; }, 'cta');
      b.title = 'Siguiente paso: las 5 Misiones STEAM. Al terminarlas se abre el carro completo y Manejar.'; barra.append(b);
    } else if (e.etapa === 'libre') {
      barra.append(boton('🏁', 'Manejar', () => { const bm = document.getElementById('btn-manejar'); if (bm) bm.click(); setTimeout(() => pintar(calcular()), 80); }, 'cta azul'));
      barra.append(boton('🏆', e.calif !== null ? `Misiones · ${e.calif}` : 'Misiones', () => { location.href = 'juego.html'; }));
      barra.append(boton(menusOcultos() ? '☰' : '✖', menusOcultos() ? 'Panel técnico' : 'Ocultar panel', () => { alternarMenus(); setTimeout(() => pintar(calcular()), 50); }));
    }
  }

  const calcular = () => calcularEtapa(leer(ESCUELA), leer(MISIONES), location.search);
  let previa = null;
  function revisar() {
    const e = calcular(), av = leer(AVISO);
    if (previa && previa !== e.etapa) firma = '';
    // avisos de una sola vez al cambiar de etapa
    if (e.etapa === 'misiones' && !av.misiones) {
      av.misiones = 1; localStorage.setItem(AVISO, JSON.stringify(av));
      if (!menusOcultos()) alternarMenus();
      aviso('🎓 ¡Escuela aprobada! Siguiente paso: las <b>5 Misiones STEAM</b> (botón dorado de abajo).<br>Al terminarlas se abre el <b>carro al 100 %</b> y podrás <b>manejarlo</b>. Mientras, mira el Camaro con las cámaras de abajo.', 9000);
    }
    if (e.etapa === 'libre' && !av.libre && !/[?&]libre\b/.test(location.search)) {
      av.libre = 1; localStorage.setItem(AVISO, JSON.stringify(av));
      if (!menusOcultos()) alternarMenus();
      aviso('🏁 ¡Terminaste las Misiones STEAM! Ya tienes el <b>carro completo</b>: toca <b>Manejar</b>, cambia a <b>Primera persona</b> o abre el <b>Panel técnico</b> para desarmarlo.', 9000);
    }
    previa = e.etapa; pintar(e);
  }
  revisar();
  setInterval(revisar, 1000);
  addEventListener('keydown', () => setTimeout(() => pintar(calcular()), 60));   // las cámaras de manejo también cambian con teclas 0-9 / V
  return { revisar };
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montarRecorrido); else montarRecorrido();
}
