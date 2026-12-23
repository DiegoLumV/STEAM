// Interfaz del simulador (sandbox.html): mejoras de presentación que SOLO LEEN el estado de casa.js.
// No cambian la lógica, el guardado ni Babylon.js. Estilos en Css/casa-vista.css.
//
// 1) Barra de etapas: los botones de la barra superior (Excavación → Crear Concreto → Construir →
//    Programar) muestran su número, un ✓ al completarse y resaltan la etapa que sigue. El avance se lee de
//    window.steamEtapas() (casa.js), que devuelve una copia de solo lectura. Excavación es opcional (construcción libre).
// 2) Ficha de cada material: al pasar el mouse por el panel «Materiales» aparece una tarjeta con su medida en el
//    simulador, para qué sirve, cómo colocarlo y su resistencia. Las medidas son las de BUILDERS (casa.js) y la
//    resistencia la de materiales.js; si cambian allá, hay que actualizar FICHAS aquí.
import { MATERIALES } from './materiales.js';

// 14 dic: Calcular Área salió de la ruta (ahora es opcional y se abre desde el Plano), así que la ruta tiene 4 etapas.
const ETAPAS = [
  { id: 'btnExcavacion', n: 1, nombre: 'Excavación', hecho: e => e.excavacion, opcional: true },
  { id: 'btnStorm', n: 2, nombre: 'Crear concreto', hecho: e => e.concreto },
  { id: 'btnWall', n: 3, nombre: 'Construir', hecho: e => e.paredes >= 4, avance: e => e.libre ? `${e.paredes} ${e.paredes === 1 ? 'pared' : 'paredes'}` : `${Math.min(e.paredes, 4)} de 4 paredes` },
  { id: 'btnProgramar', n: 4, nombre: 'Programar', hecho: e => e.programa },
];

let ultimaFirma = '';

function pintarEtapas() {
  if (typeof window.steamEtapas !== 'function') return;
  let e;
  try { e = window.steamEtapas(); } catch { return; }   // casa.js aún no termina de cargar
  // La etapa actual es la primera obligatoria sin terminar (Excavación es opcional y nunca se marca como actual)
  const actual = ETAPAS.find(et => !et.opcional && !et.hecho(e));
  const firma = JSON.stringify(e) + (actual?.id || '');
  if (firma === ultimaFirma) return;
  ultimaFirma = firma;

  ETAPAS.forEach(et => {
    const btn = document.getElementById(et.id);
    if (!btn) return;
    const hecho = et.hecho(e);
    btn.classList.add('etapa');
    btn.dataset.etapa = et.n;
    btn.classList.toggle('etapa-hecha', hecho);
    btn.classList.toggle('etapa-opcional', !!et.opcional);
    const esActual = et === actual;
    btn.classList.toggle('etapa-actual', esActual);
    if (esActual) btn.setAttribute('aria-current', 'step'); else btn.removeAttribute('aria-current');
    // Texto para lectores de pantalla (el número y el ✓ son decorativos)
    const estado = hecho ? 'completada' : esActual ? 'etapa actual' : et.opcional ? 'opcional' : 'pendiente';
    const extra = et.avance && !hecho ? `, ${et.avance(e)}` : '';
    btn.setAttribute('aria-label', `Paso ${et.n}: ${et.nombre} (${estado}${extra})`);
  });
}

// ═════════ 2) Ficha de cada material ═════════
// clave = id del elemento del catálogo sin «cat-»; mat = clave en MATERIALES (para la resistencia)
const FICHAS = {
  excavacion: { nombre: 'Excavación', icono: 'pala', medida: 'Tú eliges largo, ancho y profundidad',
    uso: 'Prepara el terreno: retira tierra para la cimentación de la casa.', como: 'Abre el panel de excavación y escribe las medidas.' },
  block: { mat: 'block', medida: '1.0 × 0.7 × 0.5 m (ancho × alto × fondo)',
    uso: 'Muros firmes y resistentes. Es el material más usado para las paredes.', como: 'Muévelo con las flechas de colores · Q/E para girarlo.' },
  madera: { mat: 'madera', medida: '1.0 × 0.2 × 0.2 m (viga)',
    uso: 'Vigas, marcos y estructuras ligeras. Pesa poco, pero resiste menos.', como: 'Muévela con las flechas · R/F para inclinarla.' },
  lamina: { mat: 'lamina', medida: '1.0 × 1.0 m, 5 cm de grosor',
    uso: 'Techos y cubiertas: protege de la lluvia y el sol.', como: 'Súbela sobre las paredes · R/F para inclinarla.' },
  foco: { mat: 'foco', medida: 'Ilumina hasta 8 m a su alrededor',
    uso: 'Luz interior. Se puede encender y apagar con «Programar».', como: 'Colócalo dentro de la casa, cerca del techo.' },
  puerta: { mat: 'puerta', medida: '1.0 × 2.5 m (marco) · hoja de 0.9 × 2.3 m',
    uso: 'Entrada y paso entre cuartos.', como: 'Ponla en un hueco de la pared · Q/E para girarla.' },
  ventana: { mat: 'ventana', medida: '1.2 × 1.4 m (marco) · vidrio de 1.0 × 1.2 m',
    uso: 'Deja pasar luz natural y aire a los cuartos.', como: 'Ponla en un hueco de la pared · Q/E para girarla.' },
  vitropiso: { mat: 'vitropiso', medida: '1.0 × 1.0 m, 4 cm de grosor',
    uso: 'Piso de acabado: limpio y fácil de lavar.', como: 'Colócalo sobre la losa de concreto.' },
  lampara: { mat: 'lampara', medida: 'Poste de unos 2.2 m de alto',
    uso: 'Luz exterior para el patio o la entrada. Solo hay una.', como: 'Puede ir en cualquier parte del terreno.' },
  concreto: { mat: 'concreto', medida: '1.0 × 1.0 m, 20 cm de espesor',
    uso: 'Losas y bases firmes sobre las que se construye.', como: 'Colócalo sobre el terreno o la excavación.' },
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function crearFicha() {
  const ficha = document.createElement('div');
  ficha.id = 'mat-ficha';
  ficha.setAttribute('role', 'tooltip');
  ficha.hidden = true;
  document.body.appendChild(ficha);
  return ficha;
}

function iniciarFichas() {
  const lista = document.getElementById('cat-list');
  const catalogo = document.getElementById('catalog');
  if (!lista || !catalogo) return;
  const ficha = crearFicha();
  let temporizador = 0, actual = null;

  const ocultar = () => { clearTimeout(temporizador); actual = null; ficha.classList.remove('visible'); ficha.hidden = true; };
  const mostrar = (item) => {
    const clave = item.id.replace(/^cat-/, '');
    const f = FICHAS[clave];
    if (!f) return;
    const m = f.mat ? MATERIALES[f.mat] : null;
    const nombre = f.nombre || m?.label || clave;
    const icono = f.icono || m?.icono || 'caja';
    const resistencia = m && typeof m.resistencia === 'number' ? Math.round(m.resistencia * 100) : null;
    ficha.innerHTML = `
      <div class="mf-cab"><span class="mf-ico"><i class="ic ic-${esc(icono)}" aria-hidden="true"></i></span><b>${esc(nombre)}</b></div>
      <div class="mf-fila"><i class="ic ic-regla" aria-hidden="true"></i><span>${esc(f.medida)}</span></div>
      <p class="mf-uso">${esc(f.uso)}</p>
      ${resistencia !== null ? `<div class="mf-res"><span>Resistencia</span><span class="mf-barra"><span style="width:${resistencia}%"></span></span><b>${resistencia}%</b></div>` : ''}
      <div class="mf-como"><i class="ic ic-info" aria-hidden="true"></i><span>${esc(f.como)}</span></div>`;
    // A la derecha del panel, a la altura del material (sin salirse por abajo)
    const r = item.getBoundingClientRect(), c = catalogo.getBoundingClientRect();
    ficha.hidden = false;
    const alto = ficha.offsetHeight;
    const centro = r.top + r.height / 2;
    const arriba = Math.round(Math.max(64, Math.min(centro - alto / 2, innerHeight - alto - 12)));
    ficha.style.left = `${Math.round(c.right + 10)}px`;
    ficha.style.top = `${arriba}px`;
    // La flechita sigue apuntando al material aunque la ficha se haya recorrido para caber en pantalla
    ficha.style.setProperty('--flecha', `${Math.round(Math.max(16, Math.min(centro - arriba, alto - 16)))}px`);
    item.setAttribute('aria-describedby', 'mat-ficha');
    requestAnimationFrame(() => ficha.classList.add('visible'));
  };

  lista.addEventListener('mouseover', (ev) => {
    const item = ev.target.closest('.cat-item');
    if (!item || item === actual) return;
    actual = item;
    clearTimeout(temporizador);
    // Si ya hay una ficha abierta se cambia al momento; la primera espera un poco para no estorbar al pasar de largo
    temporizador = setTimeout(() => mostrar(item), ficha.hidden ? 280 : 0);
  });
  lista.addEventListener('mouseleave', ocultar);
  lista.addEventListener('click', ocultar);           // al elegir el material la ficha se quita
  document.getElementById('cat-header')?.addEventListener('click', ocultar);
}

// ═════════ 3) Panel de atajos (tecla ? o botón «?» abajo a la izquierda) ═════════
// Solo las teclas que de verdad atiende casa.js (setupGizmos, Apoyar F2.4c y Desapoyar F2.4d). El panel usa el patrón
// de modal del simulador (id «…-overlay» con clase .open), así casa.js no ejecuta A / Shift+A / Ctrl+Z mientras está abierto.
// [teclas, qué hace, separador]: '+' = se pulsan juntas, 'o' = una u otra, '' = sueltas (flechas)
const ATAJOS = [
  ['Cámara', [
    [['Rueda del mouse'], 'Acercar y alejar'],
    [['Arrastrar'], 'Girar alrededor de la casa'],
    [['←', '→', '↑', '↓'], 'Girar la cámara con el teclado', ''],
    [['Shift'], 'Mantener para girar más rápido'],
    [['C'], 'Centrar la cámara en la pieza seleccionada'],
  ]],
  ['Pieza seleccionada', [
    [['Q', 'E'], 'Girar a la izquierda / derecha', 'o'],
    [['R', 'F'], 'Inclinar hacia adelante / atrás', 'o'],
    [['T', 'G'], 'Inclinar hacia los lados', 'o'],
    [['X'], 'Enderezar (quitar inclinaciones)'],
    [['A'], 'Apoyar: bajarla hasta lo que tenga debajo'],
    [['Shift', 'A'], 'Desapoyar: subirla 50 cm', '+'],
    [['Ctrl', 'Z'], 'Deshacer el último Apoyar / Desapoyar', '+'],
  ]],
  ['General', [
    [['?'], 'Abrir o cerrar este panel'],
    [['Esc'], 'Cerrar ventanas y avisos'],
  ]],
];

function iniciarAtajos() {
  const overlay = document.createElement('div');
  overlay.id = 'atajos-overlay';
  overlay.innerHTML = `
    <div id="atajos-panel" role="dialog" aria-modal="true" aria-labelledby="atajos-titulo" tabindex="-1">
      <div class="at-cab">
        <h2 id="atajos-titulo">Atajos del simulador</h2>
        <button type="button" class="at-cerrar" aria-label="Cerrar"><i class="ic ic-x" aria-hidden="true"></i></button>
      </div>
      <div class="at-grupos">
        ${ATAJOS.map(([grupo, filas]) => `
          <section>
            <h3>${esc(grupo)}</h3>
            <ul>${filas.map(([teclas, que, sep = '']) => `
              <li><span class="at-teclas">${teclas.map(t => `<kbd>${esc(t)}</kbd>`).join(sep ? `<span class="at-sep">${sep}</span>` : '')}</span><span>${esc(que)}</span></li>`).join('')}
            </ul>
          </section>`).join('')}
      </div>
      <p class="at-pie">Los atajos de la pieza necesitan una pieza seleccionada y no actúan mientras escribes en un campo.</p>
    </div>`;
  document.body.appendChild(overlay);

  const boton = document.createElement('button');
  boton.type = 'button';
  boton.id = 'btnAtajos';
  boton.title = 'Atajos de teclado (?)';
  boton.setAttribute('aria-label', 'Ver atajos de teclado');
  boton.setAttribute('aria-haspopup', 'dialog');
  boton.textContent = '?';
  document.body.appendChild(boton);

  const panel = overlay.querySelector('#atajos-panel');
  let antes = null;
  const abierto = () => overlay.classList.contains('open');
  const abrir = () => { antes = document.activeElement; overlay.classList.add('open'); panel.focus({ preventScroll: true }); };
  const cerrar = () => { overlay.classList.remove('open'); if (antes && antes.focus) antes.focus({ preventScroll: true }); };

  boton.addEventListener('click', () => (abierto() ? cerrar() : abrir()));
  overlay.querySelector('.at-cerrar').addEventListener('click', cerrar);
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) cerrar(); });
  document.addEventListener('keydown', e => {
    if (abierto() && e.key === 'Escape') { e.preventDefault(); cerrar(); return; }
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    // No se abre encima de otra ventana del simulador (excavación, concreto, plano…)
    if (!abierto() && document.querySelector('[id$="-overlay"].open:not(#atajos-overlay)')) return;
    e.preventDefault();
    abierto() ? cerrar() : abrir();
  });
}

// ═════════ 4) Validación en vivo de campos ═════════
// Solo marca DATOS INVÁLIDOS mientras se escribe (no números, negativos, vacíos, unidad sin elegir). Nunca dice si la
// respuesta es correcta (eso lo decide casa.js al pulsar «Verificar») ni bloquea botones: es solo un aviso bajo el campo.
// Excavación y plano ya tienen su propia validación en casa.js; aquí van Crear Concreto y Calcular Área.
const CAMPOS = [
  { id: 'inp-cemento', fila: '.cmat-row' },
  { id: 'inp-arena', fila: '.cmat-row' },
  { id: 'inp-grava', fila: '.cmat-row' },
  { id: 'inp-agua', fila: '.cmat-row' },
  { id: 'mat-perimetro', fila: '.mat-input-row', unidad: 'mat-perimetro-unit' },
  { id: 'mat-area', fila: '.mat-input-row', unidad: 'mat-area-unit' },
  { id: 'mat-volumen', fila: '.mat-input-row', unidad: 'mat-volumen-unit' },
];

function revisarCampo(c, alSalir) {
  const inp = document.getElementById(c.id);
  if (!inp || !c.aviso) return;
  const v = inp.value.trim();
  const unidad = c.unidad ? document.getElementById(c.unidad) : null;
  let msg = '', tipo = 'error';
  if (inp.validity && inp.validity.badInput) msg = 'Escribe solo números (usa punto para los decimales).';
  else if (v !== '' && !Number.isFinite(Number(v))) msg = 'Escribe solo números (usa punto para los decimales).';
  else if (v !== '' && Number(v) < 0) msg = 'No puede ser negativo.';
  else if (alSalir && v === '') { msg = 'Falta este dato.'; tipo = 'falta'; }
  else if (alSalir && unidad && v !== '' && !unidad.value) { msg = 'Elige la unidad: m, m² o m³.'; tipo = 'falta'; }
  c.aviso.textContent = msg;
  c.aviso.dataset.tipo = tipo;
  c.aviso.hidden = !msg;
  if (msg && tipo === 'error') inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
  inp.classList.toggle('campo-invalido', !!msg && tipo === 'error');
  inp.classList.toggle('campo-falta', !!msg && tipo === 'falta');
}

function iniciarValidacion() {
  CAMPOS.forEach(c => {
    const inp = document.getElementById(c.id);
    const fila = inp?.closest(c.fila);
    if (!inp || !fila) return;
    const aviso = document.createElement('div');
    aviso.className = 'campo-aviso';
    aviso.id = `${c.id}-aviso`;
    aviso.setAttribute('role', 'status');
    aviso.setAttribute('aria-live', 'polite');
    aviso.hidden = true;
    fila.insertAdjacentElement('afterend', aviso);
    inp.setAttribute('aria-describedby', [inp.getAttribute('aria-describedby'), aviso.id].filter(Boolean).join(' '));
    c.aviso = aviso;
    inp.addEventListener('input', () => revisarCampo(c, false));
    // Si el foco se va a un botón (p. ej. «Validar»), NO se muestra nada al salir: el aviso empujaría el botón hacia
    // abajo a mitad del clic (mousedown → blur → el botón se mueve → mouseup cae fuera) y el clic se perdería.
    // casa.js reporta igual el dato faltante al validar.
    inp.addEventListener('blur', e => { if (!e.relatedTarget?.closest?.('button')) revisarCampo(c, true); });
    if (c.unidad) document.getElementById(c.unidad)?.addEventListener('change', () => revisarCampo(c, true));
  });
  // Al abrir de nuevo la ventana, los avisos viejos se limpian (casa.js puede haber vaciado o rellenado los campos)
  const limpiar = () => CAMPOS.forEach(c => {
    if (!c.aviso) return;
    c.aviso.hidden = true;
    const inp = document.getElementById(c.id);
    inp?.removeAttribute('aria-invalid');
    inp?.classList.remove('campo-invalido', 'campo-falta');
  });
  ['concreto-overlay', 'matematicas-overlay'].forEach(id => {
    const ov = document.getElementById(id);
    if (!ov) return;
    let estaba = ov.classList.contains('open');
    new MutationObserver(() => {
      const ahora = ov.classList.contains('open');
      if (ahora && !estaba) limpiar();
      estaba = ahora;
    }).observe(ov, { attributes: true, attributeFilter: ['class', 'style'] });
  });
}

// ═════════ 5) Confirmaciones bonitas ═════════
// window.steamConfirmar({ titulo, mensaje, aceptar, cancelar, tipo, icono }) → Promise<boolean>. Reemplaza a los
// confirm() del navegador en casa.js (Entregar casa, Rellenar excavación); casa.js usa confirm() si este módulo no
// cargó. Patrón de modal del simulador («…-overlay» con .open): casa.js no ejecuta atajos mientras está abierta.
// Si ya hay una abierta, la nueva llamada responde false (evita dobles entregas por doble clic).
// Esc o clic fuera = Cancelar; Enter = el botón con foco. tipo: 'peligro' (rojo) o 'normal' (verde).
let confirmacionAbierta = false;

function steamConfirmar({ titulo = '¿Continuar?', mensaje = '', aceptar = 'Aceptar', cancelar = 'Cancelar', tipo = 'normal', icono = 'info' } = {}) {
  if (confirmacionAbierta) return Promise.resolve(false);
  confirmacionAbierta = true;
  const antes = document.activeElement;
  const ov = document.createElement('div');
  ov.id = 'confirma-overlay';
  ov.className = 'open';
  ov.dataset.tipo = tipo === 'peligro' ? 'peligro' : 'normal';
  ov.innerHTML = `
    <div id="confirma-panel" role="alertdialog" aria-modal="true" aria-labelledby="confirma-titulo" aria-describedby="confirma-mensaje">
      <span class="cf-ico"><i class="ic ic-${esc(icono)}" aria-hidden="true"></i></span>
      <h2 id="confirma-titulo">${esc(titulo)}</h2>
      <p id="confirma-mensaje">${esc(mensaje)}</p>
      <div class="cf-botones">
        <button type="button" id="confirma-no">${esc(cancelar)}</button>
        <button type="button" id="confirma-si">${esc(aceptar)}</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  return new Promise(resolve => {
    const cerrar = (respuesta) => {
      document.removeEventListener('keydown', teclas, true);
      ov.remove();
      confirmacionAbierta = false;
      if (antes && antes.focus && document.contains(antes)) antes.focus({ preventScroll: true });
      resolve(respuesta);
    };
    const teclas = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(false); }
      else if (e.key === 'Tab') {               // el foco no sale de la ventana
        const b = [ov.querySelector('#confirma-no'), ov.querySelector('#confirma-si')];
        const i = b.indexOf(document.activeElement);
        e.preventDefault();
        b[(i + (e.shiftKey ? -1 : 1) + b.length) % b.length].focus();
      } else if (!/^(Enter| )$/.test(e.key)) e.stopPropagation();   // las demás teclas no llegan al 3D
    };
    document.addEventListener('keydown', teclas, true);
    ov.querySelector('#confirma-si').addEventListener('click', () => cerrar(true));
    ov.querySelector('#confirma-no').addEventListener('click', () => cerrar(false));
    ov.addEventListener('mousedown', e => { if (e.target === ov) cerrar(false); });
    // En una acción de peligro el foco empieza en «Cancelar» (Enter no borra nada por accidente)
    ov.querySelector(tipo === 'peligro' ? '#confirma-no' : '#confirma-si').focus({ preventScroll: true });
  });
}
window.steamConfirmar = steamConfirmar;

function iniciar() {
  iniciarFichas();
  iniciarAtajos();
  iniciarValidacion();
  pintarEtapas();
  // Sondeo ligero: el avance cambia por muchas vías (construir, duplicar, cargar, eliminar…); comparar una firma
  // corta cada 700 ms es más simple y seguro que engancharse a cada función de casa.js.
  setInterval(pintarEtapas, 700);
  document.addEventListener('click', () => setTimeout(pintarEtapas, 60), true);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();
