// src/scripts/obra_ui.js
// Guía de obra en pantalla: ventana de suelo, toma de medidas sobre el terreno 3D, barra de etapas con su guía, panel de materiales
// exactos y cierre con recorrido y resumen técnico. La lógica está en obra_flujo.js, obra_suelos.js y obra_materiales.js (puras y probadas).
//
// Se guarda en progreso.obra (JSON aditivo, como replanteo, cimentación y electricidad): no hay tablas ni columnas nuevas. El suelo elegido
// y las medidas del terreno viven donde ya vivían: progreso.plano.suelo y progreso.plano.lote.
import { Vector3, Matrix, MeshBuilder, StandardMaterial, Color3, DynamicTexture, Tools } from '@babylonjs/core';
import {
  ETAPAS, obraVacia, sanearObra, tomarMedidas, estadoEtapas, planoBloqueado as planoBloqueadoPuro, saltarHasta, advertenciaSalto,
  resumenObra, MEDIDA_MIN, MEDIDA_MAX,
} from './obra_flujo.js';
import { IDS_SUELO, perfilSuelo, recomendacionCimentacion, avisosCimentacionSuelo, textoDificultad } from './obra_suelos.js';
import { calcularMateriales, OPCIONES_MAMPUESTO, OPCIONES_MORTERO, OPCIONES_DESPERDICIO } from './obra_materiales.js';
import { SUELO_POR_DEFECTO } from './calculos.js';

const CIAN = '#34E0F0';
let ctx = null;
let guia = false;
let obra = obraVacia();
let habiaGuardadoObra = false;
let etapaVista = null;                 // etapa que muestra la tarjeta (por defecto la actual)
let sueloSel = null;                   // suelo resaltado en la ventana de suelo
let loteAnimar = false;                // el lote del plano se dibuja con trazo animado la primera vez tras medir
let dom = {};
let huella = null;                     // { nodos, mat, ancho, largo, t }
let medidasAbierto = false;
let cierreAbierto = false;
let render = null;                     // estado guardado al entrar al recorrido
let firmaGuia = '';

// ───────────────────────────── utilidades DOM ─────────────────────────────
const el = (tag, props = {}, ...hijos) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'for') n.htmlFor = v;
    else if (['type', 'value', 'min', 'max', 'step', 'disabled', 'hidden', 'title', 'id', 'checked', 'selected', 'textContent'].includes(k)) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat(Infinity)) if (h !== null && h !== undefined && h !== false) n.append(h.nodeType ? h : document.createTextNode(String(h)));
  return n;
};
const ICONOS = {
  check: '<path d="M2.5 6.4l2.3 2.3 4.8-5" />',
  salto: '<path d="M2.5 6h7" />',
  flecha: '<path d="M3 6h6M6.5 3.5L9 6l-2.5 2.5" />',
  cerrar: '<path d="M3 3l6 6M9 3L3 9" />',
  mas: '<path d="M6 2.5v7M2.5 6h7" />',
};
const ico = (n, t = 12) => {
  const s = el('span', { class: 'ob-ico', 'aria-hidden': 'true' });
  s.innerHTML = `<svg viewBox="0 0 12 12" width="${t}" height="${t}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONOS[n] || ''}</svg>`;
  return s;
};
const f2 = n => (Number.isFinite(n) ? n : 0).toFixed(2);
const f1 = n => (Number.isFinite(n) ? n : 0).toFixed(1);
const miles = n => Math.round(n).toLocaleString('es-MX');
const pideFrame = fn => requestAnimationFrame(fn);

// ───────────────────────────── texturas del suelo ─────────────────────────────
function aleatorio(semilla) { let a = semilla >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const tono = (rgb, d) => `rgb(${rgb.map(c => Math.max(0, Math.min(255, Math.round(c + d)))).join(',')})`;

/** Pinta en un canvas 2D la textura procedural del suelo (la misma para la tarjeta, el detalle y el terreno 3D). */
export function pintarTextura(c2, n, perfil, semilla = 7) {
  const rnd = aleatorio(semilla), rgb = hexRgb(perfil.color);
  c2.fillStyle = tono(rgb, 0); c2.fillRect(0, 0, n, n);
  const k = n / 256;
  const motas = (cuantas, rMin, rMax, dMin, dMax) => {
    for (let i = 0; i < cuantas; i++) {
      c2.fillStyle = tono(rgb, dMin + rnd() * (dMax - dMin));
      const r = (rMin + rnd() * (rMax - rMin)) * k;
      c2.beginPath(); c2.ellipse(rnd() * n, rnd() * n, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, 6.3); c2.fill();
    }
  };
  switch (perfil.textura) {
    case 'arena':
      motas(2600, 0.5, 1.2, -26, 30);
      c2.strokeStyle = tono(rgb, -16); c2.lineWidth = 1 * k; c2.globalAlpha = 0.35;
      for (let i = 0; i < 7; i++) { c2.beginPath(); const y = rnd() * n; c2.moveTo(0, y); c2.bezierCurveTo(n * 0.3, y + 12 * k, n * 0.6, y - 12 * k, n, y + 4 * k); c2.stroke(); }
      c2.globalAlpha = 1; break;
    case 'arcilla':
      motas(30, 20, 46, -14, 14); motas(500, 0.6, 1.4, -18, 14);
      c2.strokeStyle = tono(rgb, -46); c2.lineWidth = 1.1 * k; c2.globalAlpha = 0.5;
      for (let i = 0; i < 9; i++) { c2.beginPath(); let x = rnd() * n, y = rnd() * n; c2.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (rnd() - 0.5) * 36 * k; y += (rnd() - 0.5) * 36 * k; c2.lineTo(x, y); } c2.stroke(); }
      c2.globalAlpha = 1; break;
    case 'grava':
      motas(900, 0.5, 1.4, -30, 30);
      for (let i = 0; i < 150; i++) {
        const g = 40 + rnd() * 110; c2.fillStyle = `rgb(${g + 14},${g + 8},${g})`; c2.strokeStyle = 'rgba(0,0,0,.35)'; c2.lineWidth = 0.8 * k;
        const r = (2 + rnd() * 5) * k; c2.beginPath(); c2.ellipse(rnd() * n, rnd() * n, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, 6.3); c2.fill(); c2.stroke();
      }
      break;
    case 'roca':
      for (let i = 0; i < 46; i++) {
        c2.fillStyle = tono(rgb, -30 + rnd() * 60); c2.strokeStyle = 'rgba(15,15,20,.55)'; c2.lineWidth = 1.2 * k;
        const cx = rnd() * n, cy = rnd() * n, r = (14 + rnd() * 24) * k;
        c2.beginPath(); for (let j = 0; j < 6; j++) { const a = j * 1.05 + rnd() * 0.6, rr = r * (0.6 + rnd() * 0.5); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (j) c2.lineTo(x, y); else c2.moveTo(x, y); } c2.closePath(); c2.fill(); c2.stroke();
      }
      motas(300, 0.5, 1.2, -30, 20); break;
    default:
      motas(900, 0.6, 1.6, -22, 26); motas(40, 5, 11, -16, 10);
  }
}

let texEscena = null;
/** Aplica el suelo elegido al terreno 3D (textura procedural; no se guarda, se regenera al cargar). */
export function aplicarSueloEscena() {
  if (!ctx || !ctx.scene) return;
  const id = ctx.getPlanoGuardado()?.suelo || null;
  const perfil = perfilSuelo(id);
  if (!perfil) return;
  try {
    if (texEscena) { texEscena.dispose(); texEscena = null; }
    const tex = new DynamicTexture('tex_suelo_obra', { width: 256, height: 256 }, ctx.scene, true);
    pintarTextura(tex.getContext(), 256, perfil, 11);
    tex.update();
    texEscena = tex;
    ctx.aplicarTexturaTerreno(tex);
    const zfm = ctx.scene.getMaterialByName('zfm');                  // la zona verde deja ver la textura del suelo
    if (zfm) zfm.alpha = 0.2;
  } catch (e) { console.warn('No se pudo aplicar el suelo al terreno:', e); }
}

// ───────────────────────────── datos que alimentan la guía ─────────────────────────────
const planoVivo = () => ctx.getPlanoVivo() || null;
const planoGuard = () => ctx.getPlanoGuardado() || null;
const habsGuardadas = () => (planoGuard()?.habitaciones) || [];
const habsVivas = () => (planoVivo()?.habitaciones) || [];
const materiales = (habs = habsGuardadas()) => calcularMateriales(habs, obra.opciones || {});

function contextoEtapas() {
  const p = planoGuard(), mat = materiales();
  const c = ctx.getConstruido();
  return {
    obra, suelo: p?.suelo || null, habitaciones: habsGuardadas(),
    construccion: { ...c, piezasNecesarias: mat.totales.piezasSimulador, puertasNecesarias: mat.totales.puertas, ventanasNecesarias: mat.totales.ventanas },
  };
}
const etapas = () => estadoEtapas(contextoEtapas());
const guardarObra = () => { habiaGuardadoObra = true; ctx.marcarSucio(); };
const cambiarObra = nueva => { obra = sanearObra(nueva); guardarObra(); refrescar(); };

// ───────────────────────────── persistencia ─────────────────────────────
export const activa = () => guia;
export function restaurar(json) { habiaGuardadoObra = json !== undefined && json !== null; obra = sanearObra(json); refrescar(); }
export const hayDatos = () => !!(obra.medidas || obra.saltadas.length || obra.materialesVistos || obra.cierre || obra.opciones || obra.sueloDefecto);
export const habiaGuardado = () => habiaGuardadoObra;
export const serializar = () => sanearObra(obra);

// ───────────────────────────── inicio ─────────────────────────────
export function iniciarObra(c) {
  ctx = c;
  guia = !!c.guiaActiva && !c.vistaAlumno;
  if (!guia) return;
  document.body.classList.add('ob-guia');
  construirGuia();
  construirSuelo();
  construirMedidas();
  construirMateriales();
  construirCierre();
  engancharFrame();
}

/** Tras cargar el guardado: aplica el suelo y, en un proyecto vacío, abre la ventana de suelo antes de todo. */
export function arrancar() {
  if (!guia) return;
  aplicarSueloEscena();
  refrescar();
  const vacio = !(ctx.getObjList().length) && !habsGuardadas().length;
  const p = planoGuard();
  if (vacio && !p?.suelo && !obra.saltadas.includes('suelo') && !obra.sueloDefecto) abrirSuelo();
  if (obra.medidas || (p?.lote && habsGuardadas().length)) pintarHuella(obra.medidas || p.lote, false);
}

export function refrescar() {
  if (!guia || !ctx) return;
  const est = etapas();
  const actual = est.find(e => e.estado === 'actual')?.id || 'cierre';
  if (!etapaVista || !est.some(e => e.id === etapaVista)) etapaVista = actual;
  const sig = JSON.stringify([est.map(e => [e.estado, e.pendientes, e.avance]), etapaVista, ctx.getConstruido(), obra.saltadas, !!dom.card?.classList.contains('colapsada')]);
  if (sig !== firmaGuia) { firmaGuia = sig; pintarGuia(est, actual); }
  if (dom.mat && !dom.mat.hidden) pintarMateriales();
  if (cierreAbierto) pintarCierre();
}
let refrescoPend = 0;
export function refrescarSuave() { if (!guia || refrescoPend) return; refrescoPend = setTimeout(() => { refrescoPend = 0; refrescar(); }, 120); }

// ───────────────────────────── barra de etapas y tarjeta de guía ─────────────────────────────
function construirGuia() {
  dom.guia = el('div', { id: 'ob-guia', role: 'navigation', 'aria-label': 'Etapas de la obra' });
  dom.pasos = el('ol', { class: 'ob-pasos' });
  dom.card = el('div', { id: 'ob-card', class: 'ob-card' });
  dom.guia.append(dom.pasos, dom.card);
  document.body.append(dom.guia);
  dom.pasos.addEventListener('click', ev => { const b = ev.target.closest('[data-etapa]'); if (b) irAEtapa(b.dataset.etapa); });
}

function pintarGuia(est, actual) {
  dom.pasos.replaceChildren(...ETAPAS.map((e, i) => {
    const s = est[i];
    const marca = s.estado === 'hecha' ? ico('check') : s.estado === 'saltada' ? ico('salto') : el('span', { class: 'ob-num' }, String(e.numero));
    const b = el('button', { type: 'button', class: 'ob-paso' + (e.id === etapaVista ? ' vista' : ''), dataset: { etapa: e.id, estado: s.estado }, 'aria-current': s.estado === 'actual' ? 'step' : null,
      title: `${e.titulo}: ${e.que}` }, marca, el('span', { class: 'ob-tit' }, e.titulo));
    return el('li', {}, b);
  }));
  const e = ETAPAS.find(x => x.id === etapaVista), s = est.find(x => x.id === etapaVista);
  const colapsada = dom.card.classList.contains('colapsada');
  const cab = el('div', { class: 'ob-card-cab' },
    el('span', { class: 'ob-card-num' }, `Etapa ${e.numero} de ${ETAPAS.length}`),
    el('strong', {}, e.titulo),
    el('span', { class: 'ob-estado', dataset: { estado: s.estado } }, { hecha: 'Hecha', saltada: 'Saltada', actual: 'En curso', pendiente: 'Pendiente' }[s.estado]),
    el('button', { type: 'button', class: 'ob-mini', title: colapsada ? 'Mostrar la guía' : 'Ocultar la guía', 'aria-label': colapsada ? 'Mostrar la guía' : 'Ocultar la guía',
      onclick: () => { dom.card.classList.toggle('colapsada'); firmaGuia = ''; refrescar(); } }, colapsada ? 'Guía' : ico('cerrar', 10)));
  const cuerpo = el('div', { class: 'ob-card-cuerpo' },
    el('p', { class: 'ob-que' }, e.que),
    el('p', { class: 'ob-porque' }, el('b', {}, 'Por qué: '), e.porque),
    el('p', { class: 'ob-evalua' }, el('b', {}, 'Qué se evalúa: '), e.evalua));
  const lista = listaDeLaEtapa(e.id, s);
  if (lista) cuerpo.append(lista);
  if (e.id === 'construccion' && s.estado !== 'hecha') cuerpo.append(el('div', { class: 'ob-barra', role: 'progressbar', 'aria-valuenow': String(Math.round((s.avance || 0) * 100)), 'aria-valuemin': '0', 'aria-valuemax': '100' },
    el('i', { style: `width:${Math.round((s.avance || 0) * 100)}%` }), el('span', {}, `${Math.round((s.avance || 0) * 100)} % de las piezas del plano`)));
  const acc = el('div', { class: 'ob-card-acciones' },
    el('button', { type: 'button', class: 'ob-btn primario', onclick: () => ejecutarAccion(e.id) }, accionTexto(e.id, s), ico('flecha', 11)));
  if (s.estado !== 'hecha' && e.id !== 'cierre') acc.append(el('button', { type: 'button', class: 'ob-btn fantasma', onclick: () => saltarEtapa(e.id) }, 'Saltar etapa'));
  if (etapaVista !== actual) acc.append(el('button', { type: 'button', class: 'ob-btn fantasma', onclick: () => { etapaVista = actual; firmaGuia = ''; refrescar(); } }, 'Volver a la etapa en curso'));
  dom.card.replaceChildren(cab, ...(colapsada ? [] : [cuerpo, acc]));
}

function accionTexto(id, s) {
  if (s.estado === 'hecha') return { suelo: 'Cambiar de suelo', medidas: 'Volver a medir', plano: 'Abrir el plano', materiales: 'Ver materiales', construccion: 'Ver avance', cierre: 'Ver el resumen' }[id];
  if (id === 'construccion') {
    const c = ctx.getConstruido();
    if (!c.excavacionHecha) return 'Abrir Excavación';
    if (!c.concretoColocado) return 'Preparar el concreto';
    return 'Ver muros del plano';
  }
  return ETAPAS.find(e => e.id === id).accion;
}

function listaDeLaEtapa(id, s) {
  const items = [];
  const marca = (hecho, texto) => el('li', { class: hecho ? 'ok' : '' }, el('span', { class: 'ob-caja' }, hecho ? ico('check', 10) : null), texto);
  if (id === 'construccion') {
    const c = contextoEtapas().construccion;
    items.push(marca(!!c.excavacionHecha, 'Excavación del terreno'));
    items.push(marca(!!c.zanjas, 'Zanjas de cimentación (opcional)'));
    items.push(marca(!!c.concretoColocado, 'Concreto base colocado'));
    items.push(marca(c.piezasNecesarias > 0 && c.piezasConstruidas >= c.piezasNecesarias, `Muros: ${c.piezasConstruidas || 0} de ${c.piezasNecesarias || 0} piezas`));
    if (c.puertasNecesarias) items.push(marca(c.puertasColocadas >= c.puertasNecesarias, `Puertas: ${c.puertasColocadas || 0} de ${c.puertasNecesarias}`));
    if (c.ventanasNecesarias) items.push(marca(c.ventanasColocadas >= c.ventanasNecesarias, `Ventanas: ${c.ventanasColocadas || 0} de ${c.ventanasNecesarias}`));
  } else if (s.pendientes.length) {
    s.pendientes.forEach(t => items.push(marca(false, t)));
  } else if (s.estado === 'hecha') {
    items.push(marca(true, { suelo: perfilSuelo(planoGuard()?.suelo)?.nombre || 'Suelo elegido', medidas: obra.medidas ? `Terreno de ${obra.medidas.ancho} × ${obra.medidas.largo} m` : 'Medidas del plano', plano: `${habsGuardadas().length} habitación(es) dibujadas`,
      materiales: 'Lista revisada', cierre: 'Obra cerrada' }[id] || 'Hecho'));
  }
  return items.length ? el('ul', { class: 'ob-lista' }, items) : null;
}

function ejecutarAccion(id) {
  const c = ctx.getConstruido();
  switch (id) {
    case 'suelo': abrirSuelo(); break;
    case 'medidas': abrirMedidas(); break;
    case 'plano': ctx.abrirPlano(); break;
    case 'materiales': abrirMateriales(); break;
    case 'construccion':
      if (!c.excavacionHecha) ctx.abrirExcavacion();
      else if (!c.concretoColocado) ctx.abrirConcreto();
      else { abrirMateriales(); ctx.setTip('Elige <b>Block</b> en el panel izquierdo y levanta cada muro con las medidas de la lista.'); }
      break;
    case 'cierre': abrirCierre(); break;
    default: break;
  }
}

async function irAEtapa(id) {
  const est = etapas();
  const s = est.find(e => e.id === id);
  if (!s) return;
  if (s.estado === 'pendiente') {                                    // guiado pero saltable: se avisa de lo que se salta
    const r = saltarHasta(obra, contextoEtapas(), id);
    if (r.saltadas.length) {
      const ok = await ctx.confirmar({
        titulo: '¿Saltar etapas?', icono: 'alerta', aceptar: 'Saltar y continuar', cancelar: 'Volver',
        mensaje: r.saltadas.map(x => `${ETAPAS.find(e => e.id === x).titulo}: ${advertenciaSalto(x)}`).join('\n\n'),
      }, '¿Saltar etapas? ' + r.saltadas.join(', '));
      if (!ok) return;
      aplicarSaltadas(r.obra, r.saltadas);
    }
  }
  etapaVista = id; firmaGuia = '';
  refrescar();
  ejecutarAccion(id);
}

function aplicarSaltadas(nueva, saltadas) {
  if (saltadas.includes('suelo') && !planoGuard()?.suelo) { ctx.setSuelo(SUELO_POR_DEFECTO); nueva = { ...nueva, sueloDefecto: true }; aplicarSueloEscena(); }
  cambiarObra(nueva);
}

async function saltarEtapa(id) {
  const ok = await ctx.confirmar({ titulo: `¿Saltar «${ETAPAS.find(e => e.id === id).titulo}»?`, icono: 'alerta', aceptar: 'Saltar etapa', cancelar: 'Volver', mensaje: advertenciaSalto(id) }, '¿Saltar la etapa?');
  if (!ok) return;
  const nueva = { ...obra, saltadas: [...new Set([...obra.saltadas, id])] };
  aplicarSaltadas(nueva, [id]);
  etapaVista = null; firmaGuia = ''; refrescar();
}

// ───────────────────────────── 1 · ventana de suelo ─────────────────────────────
function construirSuelo() {
  dom.suelo = el('div', { id: 'ob-suelo', class: 'ob-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ob-suelo-t', hidden: true });
  const lista = el('div', { class: 'ob-suelo-lista', role: 'listbox', 'aria-label': 'Tipos de suelo' });
  for (const id of IDS_SUELO) {
    const p = perfilSuelo(id);
    const cv = el('canvas', { width: 64, height: 64, class: 'ob-suelo-muestra' });
    pintarTextura(cv.getContext('2d'), 64, p, 5);
    lista.append(el('button', { type: 'button', class: 'ob-suelo-card', role: 'option', dataset: { suelo: id }, 'aria-selected': 'false' },
      cv, el('span', { class: 'ob-suelo-nombre' }, p.nombre),
      el('span', { class: 'ob-suelo-meta' }, el('span', { class: 'ob-apt', dataset: { apt: p.aptitud } }, `Aguante ${p.aptitud}`), puntos(p.dificultad))));
  }
  lista.addEventListener('click', ev => { const b = ev.target.closest('[data-suelo]'); if (b) seleccionarSuelo(b.dataset.suelo); });
  dom.sueloDetalle = el('aside', { class: 'ob-suelo-detalle', 'aria-live': 'polite' });
  dom.sueloOk = el('button', { type: 'button', class: 'ob-btn primario', onclick: confirmarSuelo }, 'Construir sobre este suelo');
  dom.suelo.append(el('div', { class: 'ob-panel' },
    el('header', { class: 'ob-cab' }, el('span', { class: 'ob-paso-txt' }, 'Etapa 1 de 6'),
      el('h2', { id: 'ob-suelo-t' }, '¿Sobre qué suelo vas a construir?'),
      el('p', {}, 'Todo lo que sigue parte de esta decisión: el suelo cambia el aspecto del terreno, cuánto debe profundizar y ensancharse la cimentación y qué tan difícil es excavar.')),
    el('div', { class: 'ob-suelo-cuerpo' }, lista, dom.sueloDetalle),
    el('footer', { class: 'ob-pie' },
      el('button', { type: 'button', class: 'ob-btn fantasma', onclick: omitirSuelo }, 'Decidir después'), dom.sueloOk)));
  document.body.append(dom.suelo);
}

function puntos(n) {
  const w = el('span', { class: 'ob-puntos', title: `Dificultad de excavar: ${n} de 5`, 'aria-label': `Dificultad de excavar ${n} de 5` });
  for (let i = 1; i <= 5; i++) w.append(el('i', { class: i <= n ? 'on' : '' }));
  return w;
}

export function abrirSuelo() {
  if (!guia) return;
  sueloSel = planoGuard()?.suelo && !obra.sueloDefecto ? planoGuard().suelo : (sueloSel || IDS_SUELO[1]);
  dom.suelo.hidden = false;
  seleccionarSuelo(sueloSel);
  dom.suelo.querySelector(`[data-suelo="${sueloSel}"]`)?.focus({ preventScroll: true });
}

function seleccionarSuelo(id) {
  const p = perfilSuelo(id);
  if (!p) return;
  sueloSel = id;
  dom.suelo.querySelectorAll('[data-suelo]').forEach(b => { const on = b.dataset.suelo === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  const cv = el('canvas', { width: 160, height: 160, class: 'ob-suelo-grande' });
  pintarTextura(cv.getContext('2d'), 160, p, 11);
  const r1 = recomendacionCimentacion(id, 1);
  const fila = (a, b, resalta) => el('div', { class: 'ob-fila' + (resalta ? ' resalta' : '') }, el('span', {}, a), el('b', {}, b));
  dom.sueloDetalle.replaceChildren(
    el('div', { class: 'ob-suelo-cab' }, cv, el('div', {}, el('h3', {}, p.nombre), el('p', {}, p.resumen))),
    el('section', {}, el('h4', {}, 'En el terreno'), el('p', {}, `El suelo de tu terreno tomará este color y textura (${{ tierra: 'tierra suelta', arcilla: 'arcilla agrietada', arena: 'arena fina', grava: 'grava', roca: 'roca' }[p.textura]}).`)),
    el('section', {}, el('h4', {}, 'En la cimentación'),
      fila('Profundidad mínima (NSR-10)', `${f2(r1.profNsrM)} m`),
      fila('Recomendada con este suelo', `${f2(r1.profRecomM)} m`, r1.profRecomM > r1.profNsrM),
      fila('Ancho de la viga, un piso (NSR-10)', `${f2(r1.anchoNsrM)} m`),
      fila('Recomendado con este suelo', `${f2(r1.anchoRecomM)} m`, r1.anchoRecomM > r1.anchoNsrM),
      el('ul', { class: 'ob-avisos' }, p.avisos.map(t => el('li', {}, t)))),
    el('section', {}, el('h4', {}, 'En la excavación'),
      el('div', { class: 'ob-fila' }, el('span', {}, 'Dificultad'), puntos(p.dificultad)),
      el('p', {}, textoDificultad(p.dificultad)),
      fila('Herramienta', p.herramienta),
      fila('Factor banco → suelto', `× ${f2(p.factor)}`),
      el('p', { class: 'ob-nota' }, `1 m³ de tierra en su sitio se convierte en ${f2(p.factor)} m³ de tierra suelta al excavarla: hay que retirar más volumen del que se abrió.`)),
    el('p', { class: 'ob-nota' }, 'Profundidades, anchos y dificultad son criterio educativo del simulador y nunca bajan de los mínimos de la NSR-10. En una obra real se necesita un estudio geotécnico (NSR-10, Título H).'));
}

function confirmarSuelo() {
  if (!sueloSel) return;
  ctx.setSuelo(sueloSel);
  const nueva = { ...obra, sueloDefecto: false, saltadas: obra.saltadas.filter(x => x !== 'suelo') };
  aplicarSueloEscena();
  dom.suelo.hidden = true;
  cambiarObra(nueva);
  etapaVista = null; firmaGuia = '';
  refrescar();
  if (!obra.medidas && !habsGuardadas().length) abrirMedidas();
  else ctx.setTip(`Suelo elegido: <b>${perfilSuelo(sueloSel).nombre}</b>.`);
}

async function omitirSuelo() {
  const ok = await ctx.confirmar({ titulo: '¿Decidir el suelo después?', icono: 'alerta', aceptar: 'Decidir después', cancelar: 'Elegir ahora', mensaje: advertenciaSalto('suelo') }, '¿Decidir el suelo después?');
  if (!ok) return;
  ctx.setSuelo(SUELO_POR_DEFECTO);
  aplicarSueloEscena();
  dom.suelo.hidden = true;
  cambiarObra({ ...obra, sueloDefecto: true, saltadas: [...new Set([...obra.saltadas, 'suelo'])] });
  etapaVista = null; firmaGuia = ''; refrescar();
  if (!obra.medidas && !habsGuardadas().length) abrirMedidas();
}

// ───────────────────────────── 2 · terreno y medidas ─────────────────────────────
function construirMedidas() {
  dom.medidas = el('aside', { id: 'ob-medidas', class: 'ob-lateral', 'aria-label': 'Toma de medidas del terreno', hidden: true });
  document.body.append(dom.medidas);
  dom.cotas = el('div', { id: 'ob-cotas', 'aria-hidden': 'true', hidden: true },
    el('span', { class: 'ob-cota', dataset: { cota: 'ancho' } }), el('span', { class: 'ob-cota', dataset: { cota: 'largo' } }), el('span', { class: 'ob-cota area', dataset: { cota: 'area' } }));
  document.body.append(dom.cotas);
}

const PRESETS = [[8, 10, 'Lote pequeño'], [10, 12, 'Lote mediano'], [15, 15, 'Lote grande']];

function dimsMedidas() {
  const a = parseFloat(dom.medAncho?.value), l = parseFloat(dom.medLargo?.value);
  return { ancho: a, largo: l, ok: a >= MEDIDA_MIN && a <= MEDIDA_MAX && l >= MEDIDA_MIN && l <= MEDIDA_MAX };
}

export function abrirMedidas() {
  if (!guia) return;
  cerrarMateriales();
  const base = obra.medidas || planoGuard()?.lote || { ancho: 10, largo: 10 };
  const ya = !!obra.medidas;
  dom.medAncho = el('input', { type: 'number', id: 'ob-med-ancho', min: String(MEDIDA_MIN), max: String(MEDIDA_MAX), step: '0.5', value: String(base.ancho), 'aria-label': 'Ancho del terreno en metros (este-oeste)', oninput: alCambiarMedidas });
  dom.medLargo = el('input', { type: 'number', id: 'ob-med-largo', min: String(MEDIDA_MIN), max: String(MEDIDA_MAX), step: '0.5', value: String(base.largo), 'aria-label': 'Largo del terreno en metros (norte-sur)', oninput: alCambiarMedidas });
  dom.medInfo = el('div', { class: 'ob-med-info', 'aria-live': 'polite' });
  dom.medErr = el('p', { class: 'ob-error', hidden: true });
  dom.medOk = el('button', { type: 'button', id: 'ob-med-tomar', class: 'ob-btn primario', onclick: tomarMedidasAhora }, ya ? 'Medir de nuevo' : 'Tomar medidas con la cinta');
  dom.medidas.replaceChildren(
    el('header', { class: 'ob-cab' }, el('span', { class: 'ob-paso-txt' }, 'Etapa 2 de 6'), el('h2', {}, 'Terreno y medidas'),
      el('button', { type: 'button', class: 'ob-mini', 'aria-label': 'Cerrar', onclick: cerrarMedidas }, ico('cerrar', 10))),
    el('p', { class: 'ob-p' }, 'Mide el ancho (este-oeste) y el largo (norte-sur) del terreno. El plano solo se puede dibujar sobre un terreno medido: de estas medidas salen el área disponible y el material que vas a necesitar.'),
    el('div', { class: 'ob-med-campos' },
      el('label', {}, 'Ancho (m)', dom.medAncho), el('span', { class: 'ob-por' }, '×'), el('label', {}, 'Largo (m)', dom.medLargo)),
    el('div', { class: 'ob-presets' }, PRESETS.map(([a, l, t]) => el('button', { type: 'button', class: 'ob-chip', onclick: () => { dom.medAncho.value = a; dom.medLargo.value = l; alCambiarMedidas(); } }, `${t} ${a} × ${l}`))),
    dom.medErr, dom.medInfo,
    el('p', { class: 'ob-nota' }, `Entre ${MEDIDA_MIN} y ${MEDIDA_MAX} m por lado. Con la cinta se marcan las cuatro esquinas con estacas y se registra la medida.`),
    el('div', { class: 'ob-card-acciones' }, dom.medOk,
      ya ? el('button', { type: 'button', class: 'ob-btn fantasma', onclick: () => { cerrarMedidas(); ctx.abrirPlano(); } }, 'Ir al plano') : el('button', { type: 'button', class: 'ob-btn fantasma', onclick: () => saltarEtapa('medidas').then(cerrarMedidas) }, 'Saltar etapa')));
  dom.medidas.hidden = false;
  medidasAbierto = true;
  dom.cotas.hidden = false;
  document.body.classList.add('ob-medidas-abierto');
  const d = dimsMedidas();
  pintarHuella(d, !ya);
  volarCamara({ alpha: -Math.PI / 2, beta: 0.85, radius: Math.max(d.ancho, d.largo) * 1.5 + 9 });
  alCambiarMedidas(true);
}

function alCambiarMedidas(sinHuella) {
  const d = dimsMedidas();
  dom.medErr.hidden = d.ok;
  dom.medOk.disabled = !d.ok;
  if (!d.ok) { dom.medErr.textContent = `Las medidas deben estar entre ${MEDIDA_MIN} y ${MEDIDA_MAX} m.`; return; }
  const caja = cajaHabitaciones();
  if (caja && (Math.max(-caja.minX, caja.maxX) * 2 > d.ancho + 1e-9 || Math.max(-caja.minZ, caja.maxZ) * 2 > d.largo + 1e-9)) {
    dom.medErr.hidden = false; dom.medOk.disabled = true;
    dom.medErr.textContent = `El terreno no puede ser menor que lo ya dibujado: necesita al menos ${f2(Math.max(-caja.minX, caja.maxX) * 2)} × ${f2(Math.max(-caja.minZ, caja.maxZ) * 2)} m.`;
    return;
  }
  dom.medInfo.replaceChildren(
    el('div', { class: 'ob-fila' }, el('span', {}, 'Área'), el('b', {}, `${f2(d.ancho * d.largo)} m²`)),
    el('div', { class: 'ob-fila' }, el('span', {}, 'Perímetro'), el('b', {}, `${f2(2 * (d.ancho + d.largo))} m`)));
  if (sinHuella !== true) pintarHuella(d, false);
}

function cajaHabitaciones() {
  const hs = habsGuardadas();
  if (!hs.length) return null;
  return { minX: Math.min(...hs.map(h => h.x)), maxX: Math.max(...hs.map(h => h.x + h.ancho)), minZ: Math.min(...hs.map(h => h.z)), maxZ: Math.max(...hs.map(h => h.z + h.largo)) };
}

function tomarMedidasAhora() {
  const d = dimsMedidas();
  if (!d.ok) return;
  dom.medOk.disabled = true;
  pintarHuella(d, true, () => {                                      // la cinta recorre los cuatro lados y, al llegar, se registra la medida
    ctx.setLote(d.ancho, d.largo);
    const nueva = { ...tomarMedidas(obra, d), saltadas: obra.saltadas.filter(x => x !== 'medidas') };
    loteAnimar = true; setTimeout(() => { loteAnimar = false; }, 1500);
    cambiarObra(nueva);
    etapaVista = null; firmaGuia = ''; refrescar();
    dom.medOk.disabled = false;
    dom.medOk.textContent = 'Medir de nuevo';
    dom.medidas.querySelector('.ob-listo')?.remove();
    dom.medidas.append(el('div', { class: 'ob-listo' },
      el('b', {}, `Medidas tomadas: ${d.ancho} × ${d.largo} m`),
      el('p', {}, 'El terreno está medido. Ahora puedes dibujar el plano sobre él.'),
      el('button', { type: 'button', class: 'ob-btn primario', id: 'ob-med-plano', onclick: () => { cerrarMedidas(); ctx.abrirPlano(); } }, 'Dibujar el plano', ico('flecha', 11))));
  });
}

export function cerrarMedidas() {
  if (!dom.medidas) return;
  dom.medidas.hidden = true; medidasAbierto = false; dom.cotas.hidden = true;
  document.body.classList.remove('ob-medidas-abierto');
  const m = obra.medidas || planoGuard()?.lote;
  if (m) pintarHuella(m, false); else borrarHuella();
}

// huella del terreno en 3D: cuatro lados en cian, estacas en las esquinas y cotas flotantes
function borrarHuella() { if (huella) { huella.nodos.forEach(n => n.dispose()); huella.mat.dispose(); huella.mat2.dispose(); huella = null; } }

function pintarHuella({ ancho, largo }, animar, alTerminar) {
  if (!ctx || !(ancho > 0) || !(largo > 0)) return;
  borrarHuella();
  const sc = ctx.scene;
  const mat = new StandardMaterial('ob_huella_mat', sc);
  mat.emissiveColor = Color3.FromHexString(CIAN); mat.disableLighting = true; mat.alpha = 0.95;
  const madera = new StandardMaterial('ob_estaca_mat', sc); madera.diffuseColor = new Color3(0.55, 0.37, 0.2); madera.specularColor = Color3.Black();
  const a = ancho / 2, l = largo / 2, Y = 0.035;
  const esq = [[-a, -l], [a, -l], [a, l], [-a, l]];                  // SO, SE, NE, NO
  const nodos = [];
  const lados = esq.map((p, i) => {
    const q = esq[(i + 1) % 4], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    const m = MeshBuilder.CreateBox(`ob_huella_lado${i}`, { width: 1, height: 0.05, depth: 0.09 }, sc);
    m.material = mat; m.isPickable = false; m.rotation.y = -Math.atan2(dz, dx);
    nodos.push(m);
    return { m, p, dx, dz, len };
  });
  esq.forEach(([x, z], i) => {
    const e = MeshBuilder.CreateCylinder(`ob_huella_estaca${i}`, { diameterTop: 0.08, diameterBottom: 0.12, height: 0.7 }, sc);
    e.position.set(x, 0.35, z); e.material = madera; e.isPickable = false;
    const c = MeshBuilder.CreateSphere(`ob_huella_cabeza${i}`, { diameter: 0.17, segments: 8 }, sc);
    c.position.set(x, 0.74, z); c.material = mat; c.isPickable = false;
    nodos.push(e, c);
  });
  huella = { nodos, mat: madera, mat2: mat, ancho, largo, lados, t: animar ? 0 : 1, fin: alTerminar || null, Y };
  ponerHuella(huella.t);
}

function ponerHuella(t) {
  const { lados, Y } = huella;
  lados.forEach((s, i) => {
    const k = Math.max(0, Math.min(1, t * 4 - i)), len = Math.max(0.0001, s.len * k);
    s.m.scaling.x = len;
    s.m.position.set(s.p[0] + (s.dx / s.len) * len / 2, Y, s.p[1] + (s.dz / s.len) * len / 2);
    s.m.isVisible = k > 0;
  });
  huella.nodos.forEach(n => { if (n.name && /^ob_huella_(estaca|cabeza)/.test(n.name)) { const i = Number(n.name.slice(-1)); n.isVisible = t >= i * 0.25 - 1e-9; } });
}

function proyectar(x, y, z) {
  const sc = ctx.scene, w = ctx.engine.getRenderWidth(), h = ctx.engine.getRenderHeight();
  const p = Vector3.Project(new Vector3(x, y, z), Matrix.Identity(), sc.getTransformMatrix(), ctx.camera.viewport.toGlobal(w, h));
  const r = ctx.canvas.getBoundingClientRect();
  return { x: r.left + p.x * r.width / w, y: r.top + p.y * r.height / h, visible: p.z > 0 && p.z < 1 };
}

function engancharFrame() {
  ctx.scene.onBeforeRenderObservable.add(() => {
    if (huella && huella.t < 1) {
      huella.t = Math.min(1, huella.t + ctx.engine.getDeltaTime() / 1800);
      ponerHuella(huella.t);
      if (huella.t >= 1 && huella.fin) { const f = huella.fin; huella.fin = null; f(); }
    }
    if (render) girarRecorrido();
  });
  ctx.scene.onAfterRenderObservable.add(() => {
    if (!medidasAbierto || !huella) return;
    const pos = [['ancho', 0, 0.1, -huella.largo / 2 - 0.7, `${huella.ancho} m`], ['largo', huella.ancho / 2 + 0.9, 0.1, 0, `${huella.largo} m`], ['area', 0, 0.1, 0, `${f2(huella.ancho * huella.largo)} m²`]];
    for (const [k, x, y, z, txt] of pos) {
      const n = dom.cotas.querySelector(`[data-cota="${k}"]`), p = proyectar(x, y, z);
      if (n.textContent !== txt) n.textContent = txt;
      n.style.display = p.visible && huella.t > 0.6 ? 'block' : 'none';
      n.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
    }
  });
}

function volarCamara({ alpha, beta, radius, target }, cuadros = 40) {
  const cam = ctx.camera, a0 = cam.alpha, b0 = cam.beta, r0 = cam.radius, t0 = cam.target.clone(), t1 = target || Vector3.Zero();
  let i = 0;
  const obs = ctx.scene.onBeforeRenderObservable.add(() => {
    i++; const k = Math.min(1, i / cuadros), e = k * k * (3 - 2 * k);
    cam.target = Vector3.Lerp(t0, t1, e);
    cam.alpha = a0 + (alpha - a0) * e; cam.beta = b0 + (beta - b0) * e; cam.radius = r0 + (radius - r0) * e;
    if (k >= 1) ctx.scene.onBeforeRenderObservable.remove(obs);
  });
}

// ───────────────────────────── editor de plano: bloqueo hasta medir ─────────────────────────────
export function planoBloqueado() {
  if (!guia || !ctx) return false;
  return planoBloqueadoPuro({ guiaActiva: true, obra, habitaciones: habsVivas() });
}
export const lotePorAnimar = () => loteAnimar;

/** El editor se muestra vacío y sin herramientas hasta tomar (o saltar) las medidas. */
export function sincronizarPlano(bloq) {
  if (!guia) return;
  const ov = document.getElementById('plano-overlay');
  if (!ov) return;
  ov.classList.toggle('ob-bloqueado', !!bloq);
  ov.querySelectorAll('#plano-barra .plano-grupo').forEach(g => g.toggleAttribute('inert', !!bloq));
  let btn = document.getElementById('plano-materiales');
  if (!btn) {
    btn = el('button', { type: 'button', class: 'plano-btn', id: 'plano-materiales', title: 'Lista exacta de materiales con las medidas del plano', onclick: () => abrirMateriales() }, 'Materiales');
    document.getElementById('plano-barra').insertBefore(btn, document.querySelector('#plano-barra .plano-espacio'));
  }
  let card = document.getElementById('ob-plano-aviso');
  if (!card) {
    card = el('div', { id: 'ob-plano-aviso', class: 'ob-plano-aviso', role: 'status' },
      el('h3', {}, 'Primero hay que medir el terreno'),
      el('p', {}, 'El plano parte de un fondo vacío: aparece cuando tomas las medidas del terreno. Así lo que dibujes cabe de verdad y el material sale con medidas reales.'),
      el('div', { class: 'ob-card-acciones' },
        el('button', { type: 'button', class: 'ob-btn primario', id: 'ob-plano-medir', onclick: () => { ctx.cerrarPlano(); setTimeout(abrirMedidas, 60); } }, 'Tomar medidas ahora'),
        el('button', { type: 'button', class: 'ob-btn fantasma', id: 'ob-plano-saltar', onclick: async () => { await saltarEtapa('medidas'); ctx.refrescarPlano(); } }, 'Continuar sin medir')));
    document.getElementById('plano-lienzo').append(card);
  }
  card.hidden = !bloq;
}

/** El plano se guardó: si el lote cambió, las medidas del terreno lo siguen; el suelo elegido se aplica al terreno. */
export function planoGuardadoCambio() {
  if (!guia) return;
  const p = planoGuard();
  if (p && obra.medidas && p.lote && (p.lote.ancho !== obra.medidas.ancho || p.lote.largo !== obra.medidas.largo)) {
    obra = sanearObra({ ...obra, medidas: { ancho: p.lote.ancho, largo: p.lote.largo } });
    if (huella && !medidasAbierto) pintarHuella(obra.medidas, false);
  }
  if (p?.suelo && p.suelo !== lastSuelo) { lastSuelo = p.suelo; aplicarSueloEscena(); }
  refrescarSuave();
}
let lastSuelo = null;

// ───────────────────────────── 4 · materiales exactos ─────────────────────────────
function construirMateriales() {
  dom.mat = el('aside', { id: 'ob-mat', class: 'ob-lateral ob-ancho', 'aria-label': 'Lista de materiales', hidden: true });
  document.body.append(dom.mat);
}
let matPlegado = false;                                   // con el editor de plano abierto la lista se pliega a los totales para no tapar el dibujo
export function abrirMateriales() {
  if (!guia) return;
  cerrarMedidas();
  matPlegado = !!ctx.planoAbierto();
  dom.mat.hidden = false;
  document.body.classList.add('ob-mat-abierto');
  pintarMateriales();
}
export function cerrarMateriales() { if (dom?.mat) { dom.mat.hidden = true; document.body.classList.remove('ob-mat-abierto'); } }

function selectOpciones(id, etiqueta, opciones, actual, alCambiar) {
  const s = el('select', { id, 'aria-label': etiqueta, onchange: ev => alCambiar(ev.target.value) }, opciones.map(([v, t]) => el('option', { value: String(v), selected: String(v) === String(actual) }, t)));
  return el('label', { class: 'ob-sel' }, el('span', {}, etiqueta), s);
}
function ponerOpcion(k, v) { cambiarObra({ ...obra, opciones: { ...(obra.opciones || {}), [k]: v } }); }

function pintarMateriales() {
  const abiertoEditor = ctx.planoAbierto();
  const habs = abiertoEditor ? habsVivas() : habsGuardadas();
  const m = calcularMateriales(habs, obra.opciones || {});
  const op = m.supuestos;
  const p = planoVivo() || planoGuard();
  const cab = el('header', { class: 'ob-cab' }, el('span', { class: 'ob-paso-txt' }, 'Etapa 4 de 6'), el('h2', {}, 'Materiales exactos'),
    el('button', { type: 'button', class: 'ob-mini', 'aria-label': 'Cerrar', onclick: cerrarMateriales }, ico('cerrar', 10)),
    abiertoEditor ? el('button', { type: 'button', class: 'ob-mini ob-plegar', id: 'ob-mat-plegar', 'aria-expanded': String(!matPlegado), title: matPlegado ? 'Ver el detalle por pared' : 'Plegar: dejar solo los totales',
      onclick: () => { matPlegado = !matPlegado; pintarMateriales(); } }, matPlegado ? 'Detalle' : 'Plegar') : null);
  dom.mat.classList.toggle('ob-plegado', matPlegado && abiertoEditor);
  dom.mat.classList.toggle('ob-sobre-plano', abiertoEditor);
  const ctrls = el('div', { class: 'ob-ctrls' },
    selectOpciones('ob-sel-mamp', 'Mampuesto', OPCIONES_MAMPUESTO.map(o => [o.clave, o.etiqueta]), op.mampuesto.clave, v => ponerOpcion('mampuesto', v)),
    selectOpciones('ob-sel-mort', 'Mortero de pega', OPCIONES_MORTERO.map(x => [x, x]), op.mortero, v => ponerOpcion('mortero', v)),
    selectOpciones('ob-sel-pisos', 'Pisos', [[1, '1 piso'], [2, '2 pisos']], op.pisos, v => ponerOpcion('pisos', Number(v))),
    selectOpciones('ob-sel-desp', 'Desperdicio', OPCIONES_DESPERDICIO.map(x => [x, x === 0 ? 'Exacto (0 %)' : `${x * 100} %`]), op.desperdicio, v => ponerOpcion('desperdicio', Number(v))));
  if (m.vacio) {
    dom.mat.replaceChildren(cab, el('div', { class: 'ob-vacio' }, el('h3', {}, 'Todavía no hay medidas que calcular'),
      el('p', {}, 'La lista sale de las habitaciones, puertas y ventanas del plano. Dibuja al menos una habitación y la lista aparece aquí, y se actualiza cada vez que cambies una medida.'),
      el('button', { type: 'button', class: 'ob-btn primario', onclick: () => { cerrarMateriales(); if (!ctx.planoAbierto()) ctx.abrirPlano(); } }, 'Abrir el plano')));
    return;
  }
  const t = m.totales, c = m.cimentacion, mo = m.mortero;
  const chips = el('div', { class: 'ob-resumen' },
    [['Muros', `${f1(t.longitudParedes)} m`], ['Área neta', `${f1(t.areaNeta)} m²`], [`${t.ladrillos > 0 ? 'Piezas' : 'Piezas'}`, miles(t.ladrillos)], ['Mortero', `${f2(mo.volM3)} m³`], ['Concreto', `${f2(c.volConcretoM3)} m³`], ['Acero', `${f1(c.refuerzo.longitudinal.kg + c.refuerzo.estribos.kg)} kg`]]
      .map(([a, b]) => el('div', { class: 'ob-chipdato' }, el('b', {}, b), el('span', {}, a))));
  const filas = m.paredes.map(w => el('tr', { dataset: { pared: w.id } },
    el('td', { class: 'nom' }, el('b', {}, w.nombre), w.huecos.length ? el('small', {}, w.huecos.map(h => `${h.tipo === 'puerta' ? 'Puerta' : 'Ventana'} ${f2(h.ancho)}×${f2(h.alto)}`).join(' · ')) : null),
    el('td', {}, f2(w.longitud)), el('td', {}, f2(w.areaNeta)), el('td', { class: 'num' }, miles(w.ladrillos)), el('td', {}, f2(w.morteroM3)),
    el('td', { title: `${w.simulador.columnas} columnas × ${w.simulador.filas} filas, menos los huecos` }, `${w.simulador.columnas}×${w.simulador.filas} = ${w.simulador.piezas}`)));
  const tabla = el('table', { class: 'ob-tabla', id: 'ob-tabla-paredes' },
    el('thead', {}, el('tr', {}, ['Pared', 'Largo m', 'Área neta m²', 'Piezas', 'Mortero m³', 'Block del simulador'].map(x => el('th', {}, x)))),
    el('tbody', {}, filas),
    el('tfoot', {}, el('tr', {}, el('td', {}, 'Total'), el('td', {}, f2(t.longitudParedes)), el('td', {}, f2(t.areaNeta)), el('td', { class: 'num' }, miles(t.ladrillos)), el('td', {}, f2(t.morteroM3)), el('td', {}, miles(t.piezasSimulador)))));
  const f = (a, b) => el('div', { class: 'ob-fila' }, el('span', {}, a), el('b', {}, b));
  const mamp = op.mampuesto;
  const seccion = (tit, ...hijos) => el('section', { class: 'ob-sec' }, el('h4', {}, tit), ...hijos);
  const cuerpo = el('div', { class: 'ob-mat-cuerpo' }, chips,
    seccion('Por pared', tabla,
      el('p', { class: 'ob-nota' }, `Altura ${f2(op.altura)} m. ${mamp.nombre} (${mamp.dimensiones_m.map(d => Math.round(d * 100)).join('×')} cm), aparejo ${mamp.aparejo}: ${mamp.ladrillosPorM2} piezas y ${mamp.morteroM3PorM2} m³ de mortero por m² de muro.`)),
    seccion('Mortero de pega ' + mo.tipo, f('Volumen', `${f2(mo.volM3)} m³`), f('Cemento', `${f1(mo.cementoSacos)} sacos de 50 kg (${miles(mo.cementoKg)} kg)`), f('Arena', `${f2(mo.arenaM3)} m³`), f('Agua', `${miles(mo.aguaL)} L`)),
    seccion(`Cimentación · viga ${f2(c.ancho)} × ${f2(c.alto)} m`, f('Longitud de viga', `${f2(c.longitud)} m`), f(`Concreto ${c.concreto.mezcla}`, `${f2(c.volConcretoM3)} m³`),
      f('Cemento', `${f1(c.concreto.cementoSacos)} sacos`), f('Arena', `${f2(c.concreto.arenaM3)} m³`), f('Balasto (grava)', `${f2(c.concreto.balastoM3)} m³`), f('Agua', `${miles(c.concreto.aguaL)} L`),
      f(`Mortero de limpieza ${c.limpieza.mezcla}`, `${f2(c.limpieza.volM3)} m³ · ${f1(c.limpieza.cementoSacos)} sacos`)),
    seccion('Acero de refuerzo de la viga',
      f(`${c.refuerzo.longitudinal.barras} barras ${c.refuerzo.longitudinal.designacion} corridas`, `${f1(c.refuerzo.longitudinal.metros)} m · ${f1(c.refuerzo.longitudinal.kg)} kg · ${c.refuerzo.longitudinal.barrasComerciales} barras de 6 m`),
      f(`Estribos ${c.refuerzo.estribos.designacion} cada ${f2(c.refuerzo.estribos.separacion)} m`, `${miles(c.refuerzo.estribos.cantidad)} estribos · ${f1(c.refuerzo.estribos.kg)} kg · ${c.refuerzo.estribos.barrasComerciales} barras de 6 m`)),
    seccion('Puertas y ventanas', m.vanos.length ? m.vanos.map(v => f(`${v.tipo === 'puerta' ? 'Puerta' : 'Ventana'} · ${v.pared}`, `${f2(v.ancho)} × ${f2(v.alto)} m`)) : el('p', { class: 'ob-nota' }, 'El plano todavía no tiene puertas ni ventanas.')),
    el('details', { class: 'ob-sec' }, el('summary', {}, 'Supuestos y fuentes'), el('ul', { class: 'ob-notas' }, op.notas.map(n => el('li', {}, n)))));
  const pie = el('footer', { class: 'ob-pie' },
    abiertoEditor ? el('span', { class: 'ob-nota' }, 'Mostrando el plano que estás dibujando, aunque no esté guardado.') : null,
    el('button', { type: 'button', class: 'ob-btn primario', id: 'ob-mat-visto', onclick: marcarMaterialesVistos }, obra.materialesVistos ? 'Lista revisada' : 'Listo: revisé la lista'));
  dom.mat.replaceChildren(cab, ctrls, cuerpo, pie);
  void p;
}

function marcarMaterialesVistos() {
  if (!habsGuardadas().length) { ctx.mensaje('Guarda el plano primero: la lista que revisas debe ser la del plano guardado.'); return; }
  cambiarObra({ ...obra, materialesVistos: true, saltadas: obra.saltadas.filter(x => x !== 'materiales') });
  etapaVista = null; firmaGuia = '';
  cerrarMateriales();
  refrescar();
  ctx.setTip('Lista revisada. Ahora construye: excava, cimenta y levanta los muros con las medidas de la lista.');
}

// ───────────────────────────── 6 · cierre: recorrido y resumen técnico ─────────────────────────────
function construirCierre() {
  dom.cierre = el('aside', { id: 'ob-cierre', class: 'ob-lateral ob-ancho', 'aria-label': 'Cierre de la obra', hidden: true });
  document.body.append(dom.cierre);
}

export function abrirCierre() {
  if (!guia) return;
  cerrarMedidas(); cerrarMateriales();
  cierreAbierto = true;
  dom.cierre.hidden = false;
  entrarRecorrido();
  pintarCierre();
}
export function cerrarCierre() {
  cierreAbierto = false;
  if (dom.cierre) dom.cierre.hidden = true;
  salirRecorrido();
}

function datosResumen() {
  const habs = habsGuardadas(), mat = materiales(habs), p = planoGuard();
  const c = ctx.getConstruido();
  const cim = ctx.getCimentacion();
  return resumenObra({
    obra, suelo: p?.suelo || null, habitaciones: habs, materiales: mat,
    construccion: { ...c, piezasNecesarias: mat.totales.piezasSimulador, puertasNecesarias: mat.totales.puertas, ventanasNecesarias: mat.totales.ventanas },
    cimentacion: cim, electricidad: ctx.getElectricidad(),
  });
}

function pintarCierre() {
  const r = datosResumen();
  const f = (a, b) => el('div', { class: 'ob-fila' }, el('span', {}, a), el('b', {}, b));
  const sec = (t, ...h) => el('section', { class: 'ob-sec' }, el('h4', {}, t), ...h);
  const m = r.materiales;
  const cerrada = !!obra.cierre;
  dom.cierre.replaceChildren(
    el('header', { class: 'ob-cab' }, el('span', { class: 'ob-paso-txt' }, 'Etapa 6 de 6'), el('h2', {}, 'Cierre de la obra'),
      el('button', { type: 'button', class: 'ob-mini', 'aria-label': 'Cerrar', onclick: cerrarCierre }, ico('cerrar', 10))),
    el('div', { class: 'ob-mat-cuerpo' },
      el('p', { class: 'ob-p' }, 'Tu casa se ve ahora como una fotografía de obra terminada. Arrastra para mirarla desde donde quieras. Abajo está el resumen técnico: compara lo que planeaste con lo que construiste.'),
      el('div', { class: 'ob-vistas', role: 'group', 'aria-label': 'Vistas del recorrido' },
        [['recorrido', 'Recorrido'], ['frente', 'Frente'], ['esquina', 'Esquina'], ['aerea', 'Aérea']].map(([k, t]) => el('button', { type: 'button', class: 'ob-chip', dataset: { vista: k }, onclick: () => vistaRecorrido(k) }, t)),
        el('button', { type: 'button', class: 'ob-chip', id: 'ob-captura', onclick: capturar }, 'Guardar imagen')),
      el('div', { class: 'ob-resumen' }, el('div', { class: 'ob-chipdato' }, el('b', {}, `${r.cumplidos} / ${r.total}`), el('span', {}, 'criterios cumplidos')),
        el('div', { class: 'ob-chipdato' }, el('b', {}, `${f1(r.areaConstruidaM2)} m²`), el('span', {}, 'área en planta')),
        el('div', { class: 'ob-chipdato' }, el('b', {}, r.lote ? `${r.lote.ancho}×${r.lote.largo}` : '—'), el('span', {}, 'terreno (m)'))),
      sec('Qué se evaluó', el('ul', { class: 'ob-lista', id: 'ob-criterios' }, r.criterios.map(c => el('li', { class: c.cumple ? 'ok' : (c.opcional ? 'op' : 'no'), dataset: { criterio: c.id } },
        el('span', { class: 'ob-caja' }, c.cumple ? ico('check', 10) : null), el('div', {}, el('b', {}, c.texto + (c.opcional ? ' (opcional)' : '')), el('small', {}, c.detalle)))))),
      sec('Datos de la obra', f('Suelo', r.suelo ? `${r.suelo.nombre} · aguante ${r.suelo.aptitud}` : 'Por defecto'),
        f('Terreno', r.lote ? `${r.lote.ancho} × ${r.lote.largo} m · ${f1(r.lote.area)} m²` : 'Sin medir'),
        ...r.habitaciones.map(h => f(h.nombre, `${f2(h.ancho)} × ${f2(h.largo)} m · ${f2(h.area)} m²`))),
      m ? sec('Material calculado del plano', f('Piezas de mampostería', miles(m.ladrillos)), f('Mortero de pega', `${f2(m.morteroM3)} m³`), f('Puertas y ventanas', `${m.puertas} y ${m.ventanas}`), f('Piezas de block del simulador', miles(m.piezasSimulador))) : null,
      r.saltadas.length ? sec('Etapas que saltaste', el('ul', { class: 'ob-avisos' }, r.saltadas.map(id => el('li', {}, `${ETAPAS.find(e => e.id === id).titulo}: ${advertenciaSalto(id)}`)))) : null),
    el('footer', { class: 'ob-pie' },
      el('button', { type: 'button', class: 'ob-btn fantasma', onclick: cerrarCierre }, 'Seguir construyendo'),
      el('button', { type: 'button', class: 'ob-btn primario', id: 'ob-cerrar-obra', onclick: () => cerrarObra(r) }, cerrada ? 'Obra cerrada' : 'Cerrar la obra'),
      el('button', { type: 'button', class: 'ob-btn primario', id: 'ob-entregar', onclick: () => ctx.entregarCasa() }, 'Entregar casa')));
}

function cerrarObra(r) {
  cambiarObra({ ...obra, cierre: { fecha: new Date().toISOString().slice(0, 10), cumplidos: r.cumplidos, total: r.total } });
  etapaVista = null; firmaGuia = '';
  refrescar();
  ctx.setTip('Obra cerrada. Puedes seguir editándola o entregarla.');
}

// recorrido: hora dorada, sin cuadrícula ni ayudas de edición, cámara girando alrededor de la casa
const OCULTAR = /^(grid|grid_major|zone_|arrow|ob_huella|ob_estaca)/;
function limitesCasa() {
  let min = null, max = null;
  for (const o of ctx.getObjList()) {
    if (!o.node) continue;
    const b = o.node.getHierarchyBoundingVectors(true);
    min = min ? Vector3.Minimize(min, b.min) : b.min.clone(); max = max ? Vector3.Maximize(max, b.max) : b.max.clone();
  }
  if (!min) return { centro: new Vector3(0, 0.8, 0), radio: 8 };
  const centro = min.add(max).scale(0.5), ext = max.subtract(min);
  return { centro: new Vector3(centro.x, Math.max(0.8, centro.y), centro.z), radio: Math.max(6, Math.hypot(ext.x, ext.z) * 0.95 + ext.y * 1.2) };
}

function entrarRecorrido() {
  if (render) return;
  const sc = ctx.scene, luces = ctx.getLuces(), cam = ctx.camera;
  const ocultas = sc.meshes.filter(m => OCULTAR.test(m.name) && m.isVisible).map(m => { m.isVisible = false; return m; });
  const rep = sc.getTransformNodeByName('replanteo_plano'); const repOn = rep ? rep.isEnabled() : null; if (rep) rep.setEnabled(false);
  render = {
    ocultas, rep, repOn, giro: true,
    sol: luces.sun ? { i: luces.sun.intensity, d: luces.sun.direction.clone(), c: luces.sun.diffuse.clone() } : null,
    hemi: luces.hemi ? { i: luces.hemi.intensity } : null,
    cam: { alpha: cam.alpha, beta: cam.beta, radius: cam.radius, target: cam.target.clone() },
    fondo: sc.clearColor.clone(), niebla: sc.fogDensity,
  };
  if (!ctx.esNoche()) {
    if (luces.sun) { luces.sun.intensity = 3.1; luces.sun.direction = new Vector3(-1, -0.85, -0.55); luces.sun.diffuse = new Color3(1, 0.8, 0.58); }
    if (luces.hemi) luces.hemi.intensity = 0.55;
    sc.clearColor.set(0.98, 0.74, 0.5, 1); sc.fogDensity = 0.009;
  }
  document.body.classList.add('ob-render');
  vistaRecorrido('recorrido');
}

function salirRecorrido() {
  if (!render) return;
  const sc = ctx.scene, luces = ctx.getLuces(), r = render; render = null;
  r.ocultas.forEach(m => { m.isVisible = true; });
  if (r.rep) r.rep.setEnabled(r.repOn);
  if (r.sol && luces.sun) { luces.sun.intensity = r.sol.i; luces.sun.direction = r.sol.d; luces.sun.diffuse = r.sol.c; }
  if (r.hemi && luces.hemi) luces.hemi.intensity = r.hemi.i;
  sc.clearColor.copyFrom(r.fondo); sc.fogDensity = r.niebla;
  document.body.classList.remove('ob-render');
  volarCamara({ alpha: r.cam.alpha, beta: r.cam.beta, radius: r.cam.radius, target: r.cam.target });
}

function vistaRecorrido(k) {
  if (!render) return;
  const { centro, radio } = limitesCasa(), cam = ctx.camera;
  render.giro = k === 'recorrido';
  dom.cierre?.querySelectorAll('[data-vista]').forEach(b => b.classList.toggle('on', b.dataset.vista === k));
  const destino = { recorrido: { beta: 1.12, radius: radio * 1.5 }, frente: { alpha: -Math.PI / 2, beta: 1.3, radius: radio * 1.4 }, esquina: { alpha: -Math.PI / 4, beta: 1.05, radius: radio * 1.5 }, aerea: { alpha: -Math.PI / 2, beta: 0.35, radius: radio * 1.9 } }[k];
  const a0 = cam.alpha, b0 = cam.beta, r0 = cam.radius, t0 = cam.target.clone();
  const a1 = destino.alpha ?? a0, b1 = destino.beta, r1 = Math.min(cam.upperRadiusLimit || 60, destino.radius);
  let i = 0;
  const obs = ctx.scene.onBeforeRenderObservable.add(() => {
    i++; const t = Math.min(1, i / 45), e = t * t * (3 - 2 * t);
    cam.target = Vector3.Lerp(t0, centro, e); cam.alpha = a0 + (a1 - a0) * e; cam.beta = b0 + (b1 - b0) * e; cam.radius = r0 + (r1 - r0) * e;
    if (t >= 1) ctx.scene.onBeforeRenderObservable.remove(obs);
  });
}

function girarRecorrido() {
  if (!render || !render.giro) return;
  ctx.camera.alpha += ctx.engine.getDeltaTime() * 0.00009;
}

async function capturar() {
  try {
    const url = await Tools.CreateScreenshotUsingRenderTargetAsync(ctx.engine, ctx.camera, { width: 1600, height: 900 });
    const a = el('a', { href: url, download: `mi-casa-steam-${new Date().toISOString().slice(0, 10)}.png` });
    document.body.append(a); a.click(); a.remove();
    ctx.setTip('Imagen de tu casa guardada.');
  } catch (e) { console.warn('No se pudo guardar la imagen:', e); ctx.mensaje('No se pudo guardar la imagen en este navegador.'); }
}

// ───────────────────────────── información del suelo en otras pantallas ─────────────────────────────
/** Muestra (o actualiza) el resumen del suelo elegido dentro de un contenedor (p. ej. el panel de la excavación). */
export function mostrarSueloEn(contenedor) {
  if (!guia || !contenedor) return;
  const p = perfilSuelo(planoGuard()?.suelo);
  let caja = contenedor.querySelector('#ob-exc-suelo');
  if (!p) { caja?.remove(); return; }
  if (!caja) { caja = el('div', { class: 'ci-note ob-exc-suelo', id: 'ob-exc-suelo' }); contenedor.insertBefore(caja, contenedor.children[1] || null); }
  const r = recomendacionCimentacion(p.id, 1);
  caja.replaceChildren(el('b', {}, `Suelo de tu terreno: ${p.nombre}`), el('br'),
    `Dificultad ${p.dificultad} de 5: ${textoDificultad(p.dificultad)} Herramienta: ${p.herramienta}.`, el('br'),
    `Para cimentar se recomienda al menos ${f2(r.profRecomM)} m de profundidad y ${f2(r.anchoRecomM)} m de ancho.`);
}

/** Avisos que el suelo añade a la cimentación (se suman a los de la norma). */
export function avisosSuelo({ profM, anchoM, pisos }) {
  if (!guia) return [];
  return avisosCimentacionSuelo(planoGuard()?.suelo, { profM, anchoM, pisos });
}

// ───────────────────────────── gancho de pruebas ─────────────────────────────
export function estadoPrueba() {
  if (!ctx) return null;
  const est = etapas();
  const mat = materiales();
  return {
    guiaActiva: guia, obra: sanearObra(obra), suelo: planoGuard()?.suelo || null, lote: planoGuard()?.lote || null,
    etapas: est.map(e => ({ id: e.id, estado: e.estado, pendientes: e.pendientes, avance: e.avance })),
    etapaActual: est.find(e => e.estado === 'actual')?.id || 'cierre',
    bloqueado: planoBloqueado(),
    suelosVisibles: !dom.suelo?.hidden, medidasVisibles: !dom.medidas?.hidden, materialesVisibles: !dom.mat?.hidden, cierreVisible: !dom.cierre?.hidden,
    huella: huella ? { ancho: huella.ancho, largo: huella.largo, t: huella.t } : null,
    recorrido: !!render,
    materiales: mat.vacio ? null : { paredes: mat.paredes.length, ...mat.totales, concretoM3: mat.cimentacion.volConcretoM3 },
    texturaSuelo: !!texEscena,
  };
}
