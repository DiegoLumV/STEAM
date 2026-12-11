// Tutorial guiado del simulador (sandbox.html). Estilos en Css/tutorial.css.
// - Ilumina el elemento de cada paso (foco) y coloca la tarjeta junto a él, con una ilustración SVG animada.
// - Pasos «Pruébalo» (cámara y materiales): el área iluminada deja pasar el mouse y se marca ✓ al intentarlo.
//   No obliga a nada: «Siguiente» siempre está disponible. Durante el tutorial no se agregan piezas por accidente.
// - Solo lee la interfaz: no cambia la construcción ni el guardado. Se recuerda como antes con
//   localStorage 'tutorial_completado_<id>' (las pruebas e2e lo ponen en 'true' para que no aparezca).
// - Enter avanza, Esc lo cierra; se repite con el botón «Ayuda» (window.startTutorial).
import { leerToken } from './sesion.js';

// Iconos del sistema (Css/iconos.css), en lugar de emojis
const ICONO_RETO = '<i class="ic ic-destellos"></i>';
const ICONO_HECHO = '<i class="ic ic-check"></i>';

// ═════════ Ilustraciones (SVG animadas con Css/tutorial.css) ═════════
const AZUL = '#6ea2ff', VERDE = '#34c77b', AMBAR = '#ffb454', CLARO = '#a9c6ff', TENUE = 'rgba(160,190,255,.35)';

const ILUS = {
  casa: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <path d="M36 102 H184" stroke="${TENUE}" stroke-width="2"/>
      <path class="trazo" pathLength="1" d="M62 102 V60 L110 24 L158 60 V102 Z" stroke="${AZUL}" stroke-width="3"/>
      <path class="trazo d2" pathLength="1" d="M97 102 V76 H123 V102" stroke="${AMBAR}" stroke-width="3"/>
      <path class="trazo d3" pathLength="1" d="M72 66 H89 V82 H72 Z M131 66 H148 V82 H131 Z" stroke="${CLARO}" stroke-width="2.5"/>
      <path class="destello" d="M178 26 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z" fill="#ffd28a"/>
      <path class="destello" style="animation-delay:.9s" d="M44 42 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 z" fill="#8fd0ff"/>
    </svg>`,
  camara: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <ellipse class="marcha" cx="110" cy="58" rx="76" ry="22" stroke="${AZUL}" stroke-width="2.5" stroke-dasharray="6 4"/>
      <path d="M181 50 l6 9 -11 1" stroke="${AZUL}" stroke-width="2.5"/>
      <path d="M94 70 V52 L110 40 L126 52 V70 Z" stroke="${CLARO}" stroke-width="2.5"/>
      <g class="raton">
        <rect x="100" y="84" width="20" height="30" rx="10" stroke="#fff" stroke-width="2"/>
        <path d="M110 84 V95" stroke="#fff" stroke-width="2"/>
        <rect class="rueda" x="108.5" y="88" width="3" height="6" rx="1.5" fill="${AMBAR}"/>
      </g>
    </svg>`,
  etapas: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <path d="M26 54 H194" stroke="${TENUE}" stroke-width="4"/>
      <path class="llenado" pathLength="1" d="M26 54 H194" stroke="${AZUL}" stroke-width="4"/>
      ${[26, 68, 110, 152, 194].map((x, i) => `
        <circle class="paso p${i + 1}" cx="${x}" cy="54" r="13" stroke="${i === 1 ? CLARO : AZUL}" stroke-width="2" ${i === 1 ? 'stroke-dasharray="3 3"' : ''} fill="rgba(110,162,255,.15)"/>
        <text x="${x}" y="58.5" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" stroke="none">${i + 1}</text>`).join('')}
      ${['Área', 'Excavar', 'Concreto', 'Paredes', 'Programar'].map((t, i) => `
        <text x="${26 + i * 42}" y="88" text-anchor="middle" font-size="9.5" fill="rgba(200,215,245,.8)" stroke="none">${t}</text>`).join('')}
    </svg>`,
  materiales: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <rect x="26" y="12" width="72" height="96" rx="12" stroke="${TENUE}" stroke-width="2" fill="rgba(10,18,42,.6)"/>
      ${[22, 48, 74].map((y, i) => `
        <rect x="34" y="${y}" width="18" height="18" rx="5" fill="rgba(110,162,255,.2)" stroke="${[AMBAR, AZUL, CLARO][i]}" stroke-width="1.5"/>
        <path d="M58 ${y + 9} H88" stroke="rgba(200,215,245,.55)" stroke-width="3"/>`).join('')}
      <g class="cursor"><path d="M84 26 l0 16 4 -4 3 7 3 -1.5 -3 -7 5.5 0 z" fill="#fff" stroke="#0a1230" stroke-width="1"/></g>
      <g class="ficha">
        <rect x="112" y="22" width="86" height="62" rx="10" fill="rgba(10,18,42,.95)" stroke="${AZUL}" stroke-width="1.5"/>
        <path d="M122 36 H170" stroke="#fff" stroke-width="3"/>
        <path d="M122 50 H186" stroke="rgba(200,215,245,.5)" stroke-width="2.5"/>
        <rect x="122" y="62" width="64" height="6" rx="3" fill="rgba(255,255,255,.1)"/>
        <rect x="122" y="62" width="50" height="6" rx="3" fill="${VERDE}"/>
      </g>
    </svg>`,
  paredes: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <path d="M30 104 H190" stroke="${TENUE}" stroke-width="2"/>
      ${[0, 1, 2, 3].map(fila => [0, 1, 2, 3, 4].map(col => `
        <rect class="bloque" style="animation-delay:${(fila * 0.4 + col * 0.06).toFixed(2)}s" x="${44 + col * 27 + (fila % 2 ? 13 : 0)}" y="${88 - fila * 16}" width="${fila % 2 && col === 4 ? 12 : 25}" height="14" rx="2.5"
          fill="rgba(110,162,255,${(0.22 + fila * 0.06).toFixed(2)})" stroke="${AZUL}" stroke-width="1.3"/>`).join('')).join('')}
      <rect class="aparece" style="animation-delay:1.8s" x="152" y="14" width="44" height="22" rx="11" fill="rgba(52,199,123,.18)" stroke="${VERDE}" stroke-width="1.5"/>
      <text class="aparece" style="animation-delay:1.8s" x="174" y="29" text-anchor="middle" font-size="11" font-weight="700" fill="${VERDE}" stroke="none">4/4</text>
    </svg>`,
  girar: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <g class="tecla-q"><rect x="22" y="44" width="34" height="34" rx="8" fill="rgba(255,255,255,.07)" stroke="${CLARO}" stroke-width="2"/>
        <text x="39" y="67" text-anchor="middle" font-size="16" font-weight="700" fill="#fff" stroke="none">Q</text></g>
      <g class="tecla-e"><rect x="164" y="44" width="34" height="34" rx="8" fill="rgba(255,255,255,.07)" stroke="${CLARO}" stroke-width="2"/>
        <text x="181" y="67" text-anchor="middle" font-size="16" font-weight="700" fill="#fff" stroke="none">E</text></g>
      <path d="M78 34 A40 40 0 0 1 142 34" stroke="${AMBAR}" stroke-width="2" stroke-dasharray="4 4"/>
      <path d="M137 28 l6 6 -8 2" stroke="${AMBAR}" stroke-width="2"/>
      <rect class="pieza" x="84" y="46" width="52" height="30" rx="4" fill="rgba(110,162,255,.28)" stroke="${AZUL}" stroke-width="2.5"/>
      <path d="M110 90 V114 M98 102 H122 M106 94 l4 -4 4 4 M106 110 l4 4 4 -4 M102 98 l-4 4 4 4 M118 98 l4 4 -4 4" stroke="${VERDE}" stroke-width="2"/>
    </svg>`,
  plano: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      ${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => `<path d="M${34 + i * 19} 12 V108" stroke="rgba(160,190,255,.14)" stroke-width="1"/>`).join('')}
      ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M34 ${12 + i * 19} H186" stroke="rgba(160,190,255,.14)" stroke-width="1"/>`).join('')}
      <rect class="plano-rect" pathLength="1" x="53" y="31" width="95" height="57" stroke="${AMBAR}" stroke-width="3" fill="rgba(255,180,84,.08)"/>
      <path d="M53 98 H148" stroke="${CLARO}" stroke-width="1.5"/>
      <text x="100" y="114" text-anchor="middle" font-size="10" fill="${CLARO}" stroke="none">5.0 m</text>
      <path d="M160 31 V88" stroke="${CLARO}" stroke-width="1.5"/>
      <text x="174" y="63" text-anchor="middle" font-size="10" fill="${CLARO}" stroke="none">3.0 m</text>
    </svg>`,
  entregar: `
    <svg viewBox="0 0 220 120" class="tut-svg" aria-hidden="true">
      <path d="M70 70 V96 H150 V70" stroke="${CLARO}" stroke-width="3"/>
      <g class="sube"><path d="M110 78 V30 M94 46 L110 30 L126 46" stroke="${VERDE}" stroke-width="3.5"/></g>
      <g class="ok"><circle cx="168" cy="36" r="15" fill="${VERDE}"/><path d="M161 36 l5 5 9 -10" stroke="#04210f" stroke-width="3"/></g>
      <path class="destello" d="M52 30 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 z" fill="#ffd28a"/>
    </svg>`,
};

// ═════════ Pasos ═════════
const id = s => document.getElementById(s);
// Visible = mide algo en pantalla (offsetParent no sirve: es null en los elementos position:fixed, como los paneles)
const rectDe = el => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? r : null;
};
function unir(rects) {
  const r = rects.filter(Boolean);
  if (!r.length) return null;
  const left = Math.min(...r.map(x => x.left)), top = Math.min(...r.map(x => x.top));
  const right = Math.max(...r.map(x => x.right)), bottom = Math.max(...r.map(x => x.bottom));
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}
// Zona libre de la escena para practicar con la cámara (entre los paneles, bajo el objetivo y sobre el aviso)
function zonaEscena() {
  const w = Math.min(520, innerWidth * 0.36), h = Math.min(330, innerHeight * 0.44);
  const left = innerWidth / 2 - w / 2, top = Math.max(130, innerHeight * 0.2);
  return { left, top, right: left + w, bottom: top + h, width: w, height: h };
}

const PASOS = [
  {
    etiqueta: 'Bienvenida', titulo: '¡Construyamos tu casa!', ilus: 'casa',
    html: `<p>En <b>8 pasos cortos</b> conocerás el simulador. Puedes salir cuando quieras con <kbd>Esc</kbd> y repetirlo desde el botón <b>Ayuda</b>.</p>`,
  },
  {
    etiqueta: 'Cámara', titulo: 'Mira tu terreno desde cualquier lado', ilus: 'camara', zona: zonaEscena, interactivo: true,
    html: `<p><b>Arrastra</b> con el mouse para girar alrededor, usa la <b>rueda</b> para acercar o alejar y <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> para girar con el teclado.</p>`,
    reto: { texto: 'Pruébalo: arrastra o usa la rueda dentro del recuadro.', hecho: '¡Muy bien! Ya sabes mover la cámara.', escuchar: retoCamara },
  },
  {
    etiqueta: 'Tu ruta', titulo: 'Construye en 5 etapas', ilus: 'etapas',
    zona: () => unir(['btnMatematicas', 'btnExcavacion', 'btnConcreto', 'btnWall', 'btnProgramar'].map(x => rectDe(id(x)))),
    html: `<ul class="tut-lista">
      <li><span class="tut-num">1</span><span><b>Calcular Área:</b> perímetro, área y volumen. Desbloquea el concreto.</span></li>
      <li><span class="tut-num opc">2</span><span><b>Excavación</b> (opcional): prepara el terreno.</span></li>
      <li><span class="tut-num">3</span><span><b>Crear Concreto:</b> mezcla la losa que sirve de base.</span></li>
      <li><span class="tut-num">4</span><span><b>Construir:</b> con <b>4 paredes</b> se desbloquea Programar.</span></li>
      <li><span class="tut-num">5</span><span><b>Programar:</b> enciende y apaga las luces con bloques.</span></li>
    </ul><p style="margin-top:8px">Cada etapa terminada se marca con <b style="color:#34c77b"><i class="ic ic-check-circulo" aria-label="una palomita"></i></b>.</p>`,
  },
  {
    // separacion: deja espacio para la ficha del material (sim-interfaz.js, 260 px a la derecha del panel)
    etiqueta: 'Materiales', titulo: 'Coloca piezas sueltas', ilus: 'materiales', zona: () => rectDe(id('catalog')), interactivo: true, bloquearClics: '#cat-list', separacion: 290,
    html: `<p>Haz clic en un material para ponerlo en el terreno. Pasa el mouse encima para ver su <b>ficha</b>: medida, para qué sirve y su resistencia.</p>`,
    reto: { texto: 'Pruébalo: pasa el mouse por un material.', hecho: '¡Eso es! Cada material tiene su ficha.', escuchar: retoMateriales },
  },
  {
    etiqueta: 'Paredes', titulo: 'Levanta paredes completas', ilus: 'paredes', zona: () => rectDe(id('btnWall')),
    html: `<p>Con <b>Construir</b> eliges el material, el largo y el alto, y si la pared lleva <b>puerta</b> o <b>ventanas</b>. Se desbloquea al crear el concreto.</p>`,
  },
  {
    etiqueta: 'Mover y girar', titulo: 'Acomoda cada pieza', ilus: 'girar', zona: () => rectDe(id('btnAtajos')),
    html: `<p>Haz clic en una pieza para seleccionarla y arrastra las <b>flechas de colores</b> para moverla.</p>
      <ul class="tut-lista">
        <li><kbd>Q</kbd><kbd>E</kbd><span>girar · <kbd>R</kbd><kbd>F</kbd> inclinar</span></li>
        <li><kbd>A</kbd><span>apoyarla sobre lo que tenga debajo</span></li>
      </ul>
      <p style="margin-top:8px">Pulsa <kbd>?</kbd> o este botón para ver <b>todos los atajos</b>.</p>`,
  },
  {
    etiqueta: 'Plano', titulo: 'Dibuja tu plano en 2D', ilus: 'plano', zona: () => rectDe(id('btnPlano')),
    html: `<p>En el <b>editor de plano</b> trazas habitaciones con medidas reales en metros y luego las conviertes en paredes 3D.</p>`,
  },
  {
    etiqueta: 'Entrega', titulo: 'Guarda y entrega', ilus: 'entregar', zona: () => rectDe(id('reset-fab-group')),
    html: `<p>Tu avance se <b>guarda solo</b>. Cuando termines, pulsa el botón <b style="color:#34c77b">verde</b> para entregar tu casa y desbloquear el cuestionario.</p>
      <p style="margin-top:6px">El botón <b style="color:#ff8a7a">rojo</b> borra todo y empieza de nuevo.</p>`,
    ultimo: '¡A construir!',
  },
];

// ═════════ Retos «Pruébalo» (solo escuchan; devuelven su función de limpieza) ═════════
function retoCamara(listo) {
  const c = id('c');
  if (!c) return () => {};
  let abajo = false, recorrido = 0, ultimo = null;
  const down = e => { abajo = true; recorrido = 0; ultimo = [e.clientX, e.clientY]; };
  const move = e => {
    if (!abajo || !ultimo) return;
    recorrido += Math.hypot(e.clientX - ultimo[0], e.clientY - ultimo[1]);
    ultimo = [e.clientX, e.clientY];
    if (recorrido > 40) listo();
  };
  const up = () => { abajo = false; };
  const rueda = () => listo();
  const teclas = e => { if (/^Arrow/.test(e.key)) listo(); };
  c.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  c.addEventListener('wheel', rueda, { passive: true });
  window.addEventListener('keydown', teclas);
  return () => {
    c.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    c.removeEventListener('wheel', rueda);
    window.removeEventListener('keydown', teclas);
  };
}
function retoMateriales(listo) {
  const lista = id('cat-list');
  if (!lista) return () => {};
  const over = e => { if (e.target.closest('.cat-item')) listo(); };
  lista.addEventListener('mouseover', over);
  return () => lista.removeEventListener('mouseover', over);
}

// ═════════ Tutorial ═════════
function claveUsuario() {
  let userId = 'anon';
  try {
    const t = localStorage.getItem('token');
    if (t) userId = leerToken(t).id;
  } catch (e) { /* token ilegible: se usa «anon» */ }
  return 'tutorial_completado_' + userId;
}

let activo = null;   // { cerrar } del tutorial abierto

export function startTutorial() {
  if (activo) activo.cerrar(false);
  document.getElementById('tut-overlay')?.remove();

  let paso = 0;
  let limpiarReto = () => {};
  const retosHechos = new Set();

  // «open» sigue el patrón de modales del simulador: casa.js no ejecuta A / Shift+A / Ctrl+Z ni se apilan otras ventanas
  const overlay = document.createElement('div');
  overlay.id = 'tut-overlay';
  overlay.className = 'open';
  overlay.innerHTML = `<div id="tut-foco" hidden></div><div id="tut-box" role="dialog" aria-modal="true" aria-labelledby="tut-titulo" tabindex="-1"></div>`;
  const bloqueos = ['arriba', 'abajo', 'izq', 'der'].map(() => {
    const b = document.createElement('div');
    b.className = 'tut-bloqueo';
    overlay.appendChild(b);
    return b;
  });
  document.body.appendChild(overlay);
  const foco = overlay.querySelector('#tut-foco');
  const box = overlay.querySelector('#tut-box');

  // Durante el paso de materiales un clic en la lista no agrega piezas (fase de captura: llega antes que el onclick)
  const frenarClics = e => {
    const sel = PASOS[paso].bloquearClics;
    if (sel && e.target.closest && e.target.closest(sel)) { e.stopPropagation(); e.preventDefault(); }
  };
  document.addEventListener('click', frenarClics, true);

  function posicionar() {
    const p = PASOS[paso];
    const r = p.zona ? p.zona() : null;
    const M = 8;   // margen del foco alrededor del elemento
    if (!r) {
      foco.hidden = true;
      overlay.classList.add('tut-sin-foco');
      overlay.classList.remove('tut-interactivo');
      bloqueos.forEach(b => { b.style.display = 'none'; });
      box.style.left = `${Math.round(innerWidth / 2 - box.offsetWidth / 2)}px`;
      box.style.top = `${Math.round(innerHeight / 2 - box.offsetHeight / 2)}px`;
      return;
    }
    const f = { left: r.left - M, top: r.top - M, width: r.width + 2 * M, height: r.height + 2 * M };
    f.right = f.left + f.width; f.bottom = f.top + f.height;
    overlay.classList.remove('tut-sin-foco');
    foco.hidden = false;
    Object.assign(foco.style, { left: `${f.left}px`, top: `${f.top}px`, width: `${f.width}px`, height: `${f.height}px` });

    // Pasos interactivos: la capa deja pasar el mouse SOLO dentro del foco (cuatro bloqueadores alrededor)
    overlay.classList.toggle('tut-interactivo', !!p.interactivo);
    const ver = !!p.interactivo;
    const pos = [
      { left: 0, top: 0, width: innerWidth, height: Math.max(0, f.top) },
      { left: 0, top: f.bottom, width: innerWidth, height: Math.max(0, innerHeight - f.bottom) },
      { left: 0, top: f.top, width: Math.max(0, f.left), height: f.height },
      { left: f.right, top: f.top, width: Math.max(0, innerWidth - f.right), height: f.height },
    ];
    bloqueos.forEach((b, i) => {
      b.style.display = ver ? 'block' : 'none';
      Object.assign(b.style, { left: `${pos[i].left}px`, top: `${pos[i].top}px`, width: `${pos[i].width}px`, height: `${pos[i].height}px` });
    });

    // Tarjeta: del lado con más espacio (abajo, arriba, derecha, izquierda), sin salirse de la pantalla
    const bw = box.offsetWidth, bh = box.offsetHeight, G = p.separacion || 16, P = 12;
    const lados = [
      { cabe: innerHeight - f.bottom - G >= bh, x: f.left + f.width / 2 - bw / 2, y: f.bottom + G },
      { cabe: f.top - G >= bh, x: f.left + f.width / 2 - bw / 2, y: f.top - G - bh },
      { cabe: innerWidth - f.right - G >= bw, x: f.right + G, y: f.top + f.height / 2 - bh / 2 },
      { cabe: f.left - G >= bw, x: f.left - G - bw, y: f.top + f.height / 2 - bh / 2 },
    ];
    const lado = lados.find(l => l.cabe) || { x: innerWidth - bw - P, y: innerHeight - bh - P };
    box.style.left = `${Math.round(Math.min(Math.max(P, lado.x), innerWidth - bw - P))}px`;
    box.style.top = `${Math.round(Math.min(Math.max(P, lado.y), innerHeight - bh - P))}px`;
  }

  function pintar() {
    const p = PASOS[paso];
    limpiarReto();
    limpiarReto = () => {};
    const ultimo = paso === PASOS.length - 1;
    box.innerHTML = `
      <div class="tut-entra">
        <div class="tut-ilus">${ILUS[p.ilus] || ''}</div>
        <div class="tut-cuerpo">
          <div class="tut-etiqueta">Paso ${paso + 1} de ${PASOS.length} · ${p.etiqueta}</div>
          <h3 id="tut-titulo">${p.titulo}</h3>
          ${p.html}
          ${p.reto ? `<div class="tut-reto${retosHechos.has(paso) ? ' hecho' : ''}" role="status" aria-live="polite">
            <span class="tut-reto-ico" aria-hidden="true">${retosHechos.has(paso) ? ICONO_HECHO : ICONO_RETO}</span>
            <span class="tut-reto-txt">${retosHechos.has(paso) ? p.reto.hecho : p.reto.texto}</span></div>` : ''}
        </div>
        <div class="tut-pie">
          <div class="tut-puntos" role="tablist" aria-label="Pasos del tutorial">
            ${PASOS.map((_, i) => `<button type="button" role="tab" aria-label="Ir al paso ${i + 1}" aria-selected="${i === paso}" class="${i === paso ? 'actual' : i < paso ? 'hecho' : ''}" data-ir="${i}"></button>`).join('')}
          </div>
          <div class="tut-botones">
            ${paso > 0 ? '<button type="button" id="tut-prev">Anterior</button>' : ''}
            <button type="button" id="tut-next">${ultimo ? (p.ultimo || 'Terminar') : 'Siguiente'}</button>
          </div>
        </div>
        ${ultimo ? '' : '<button type="button" id="tut-skip">Omitir tutorial</button>'}
      </div>`;
    box.querySelector('#tut-prev')?.addEventListener('click', () => ir(paso - 1));
    box.querySelector('#tut-next').addEventListener('click', () => (ultimo ? cerrar(true, true) : ir(paso + 1)));
    box.querySelector('#tut-skip')?.addEventListener('click', () => cerrar(true));
    box.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => ir(Number(b.dataset.ir))));

    if (p.reto && !retosHechos.has(paso)) {
      const esteP = paso;
      limpiarReto = p.reto.escuchar(() => {
        if (retosHechos.has(esteP) || paso !== esteP) return;
        retosHechos.add(esteP);
        const r = box.querySelector('.tut-reto');
        if (r) {
          r.classList.add('hecho');
          r.querySelector('.tut-reto-ico').innerHTML = ICONO_HECHO;
          r.querySelector('.tut-reto-txt').textContent = p.reto.hecho;
        }
        limpiarReto();
        limpiarReto = () => {};
      });
    }
    posicionar();
    box.querySelector('#tut-next').focus({ preventScroll: true });
  }

  function ir(n) {
    if (n < 0 || n >= PASOS.length || n === paso) return;
    paso = n;
    pintar();
  }

  const teclas = e => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(true); return; }
    // Enter avanza, salvo cuando el foco está en un botón (ahí Enter ya lo pulsa)
    if (e.key === 'Enter' && !(e.target && e.target.closest && e.target.closest('button'))) {
      e.preventDefault();
      paso === PASOS.length - 1 ? cerrar(true, true) : ir(paso + 1);
    }
  };
  document.addEventListener('keydown', teclas);
  const alRedimensionar = () => posicionar();
  window.addEventListener('resize', alRedimensionar);

  // completo = se llegó al último paso y se pulsó «Terminar» (o Enter); omitir o Esc no lo muestran
  function cerrar(marcar, completo = false) {
    limpiarReto();
    document.removeEventListener('click', frenarClics, true);
    document.removeEventListener('keydown', teclas);
    window.removeEventListener('resize', alRedimensionar);
    overlay.remove();
    activo = null;
    if (marcar) localStorage.setItem(claveUsuario(), 'true');
    if (completo) mostrarFin();
  }
  activo = { cerrar };
  pintar();
}

// Aviso «¡Terminaste el tutorial!»: tarjeta centrada que no bloquea la escena y se va sola a los 5 s
function mostrarFin() {
  document.getElementById('tut-fin')?.remove();
  const fin = document.createElement('div');
  fin.id = 'tut-fin';
  fin.setAttribute('role', 'status');
  fin.setAttribute('aria-live', 'polite');
  fin.innerHTML = `
    <div class="tut-fin-medalla" aria-hidden="true">${ICONO_HECHO}</div>
    <h3>¡Terminaste el tutorial!</h3>
    <p>Ya conoces el simulador. Empieza con <b>Calcular Área</b> y construye tu casa como tú quieras.</p>
    <p class="tut-fin-nota">Puedes repetirlo cuando quieras con el botón <b>Ayuda</b>.</p>
    <button type="button" class="tut-fin-ok">¡Vamos!</button>`;
  document.body.appendChild(fin);
  let temporizador = null;
  const quitar = () => {
    clearTimeout(temporizador);
    document.removeEventListener('keydown', alTeclear);
    fin.classList.add('sale');
    setTimeout(() => fin.remove(), 300);
  };
  const alTeclear = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); quitar(); } };
  fin.querySelector('.tut-fin-ok').addEventListener('click', quitar);
  document.addEventListener('keydown', alTeclear);
  temporizador = setTimeout(quitar, 5000);
  fin.querySelector('.tut-fin-ok').focus({ preventScroll: true });
}

export function checkTutorial() {
  const vistaAlumnoId = new URLSearchParams(window.location.search).get('alumno');
  if (vistaAlumnoId) return; // Si es maestro, no mostrar tutorial
  if (localStorage.getItem(claveUsuario()) !== 'true') startTutorial();
}
