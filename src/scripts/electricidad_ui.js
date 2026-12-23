// src/scripts/electricidad_ui.js
// Instalación eléctrica en la escena (Babylon.js) y su interfaz. La lógica del circuito está en electricidad.js (pura y probada).
//
// Dos modos, como en los simuladores de cableado:
//   INSTALAR  se ven las terminales de cada pieza; clic en una terminal inicia un cable y clic en otra lo conecta (color 1–7, ruta
//             Auto o Ducto). Un cable se elige con clic y se corta con X / Supr / clic derecho.
//   PROBAR    se energiza: interruptor principal y pastillas del centro de carga, apagadores, y los focos y lámparas encienden
//             solo si el circuito está bien. Un cortocircuito dispara la pastilla.
// Piezas nuevas del catálogo: Centro de carga, Apagador y Bloque de terminales. Foco y Lámpara ya existían: mientras no tengan cables
// se comportan como siempre; al conectarlos, los gobierna el circuito.
//
// Se guarda en progreso.electricidad (JSON, igual que el replanteo y la cimentación): no hay tablas ni columnas nuevas.
import {
  Vector3, Matrix, MeshBuilder, StandardMaterial, PBRMaterial, Color3, DynamicTexture, PointerEventTypes, Engine,
} from '@babylonjs/core';
import {
  TIPOS_ELECTRICOS, COLORES_CABLE, RUTAS, N_CIRCUITOS, evaluar, estadoInicial, claveTerminal, separarClave, validarCable, avisoColor,
  longitudCable, trayectoCable, sanearElectricidad, serializarElectricidad, esTipoElectrico, esCarga,
} from './electricidad.js';

/** Etiquetas e iconos de las piezas nuevas (casa.js los agrega a LABELS/EMOJIS). */
export const MATERIALES_ELECTRICOS = Object.freeze({
  centro_carga: { label: 'Centro de carga', icono: 'tablero' },
  apagador: { label: 'Apagador', icono: 'apagador' },
  bloque_terminales: { label: 'Bloque de terminales', icono: 'bornes' },
});

const CIAN = '#34E0F0';
const COLOR_ROL = Object.freeze({ fase: '#ffb347', neutro: '#cfd8e3', tierra: '#46d36b', paso: '#e8a33d' });

// Posición de cada terminal en el sistema local de la pieza (m). El frente de la pieza es +Z.
const ANCLAS = Object.freeze({
  centro_carga: { c1: [-0.15, 1.27, 0.12], c2: [-0.05, 1.27, 0.12], c3: [0.05, 1.27, 0.12], c4: [0.15, 1.27, 0.12], n: [-0.16, 1.1, 0.12], t: [0.16, 1.1, 0.12] },
  apagador: { a: [-0.06, 1.15, 0.012], b: [0.06, 1.15, 0.012] },
  bloque_terminales: { 1: [-0.12, 0.11, 0.03], 2: [-0.04, 0.11, 0.03], 3: [0.04, 0.11, 0.03], 4: [0.12, 0.11, 0.03] },
  foco: { f: [-0.07, 0.06, 0.07], n: [0.07, 0.06, 0.07] },
  lampara: { f: [-0.1, 0.14, 0.09], n: [0.1, 0.14, 0.09], t: [0, 0.14, 0.12] },
});

let ctx = null;
const S = {
  cables: [], estados: {}, contador: 1,
  modo: 'off', color: 'negro', ruta: 'auto', inicio: null, cableSel: null,
  resultado: null, habiaGuardado: false,
};
const nodos = new Map();       // id de pieza → nodo (para distinguir «quitada con Ctrl+Z recuperable» de «destruida»)
const terminales = new Map();  // clave → malla
const mallasCable = new Map(); // id de cable → { mesh, conducto, firma }
const pozas = new Map();       // id de carga → malla del charco de luz
const mats = {};
const cableadasAntes = new Set(); // cargas que tenían cables en la evaluación anterior (para devolverles lo de siempre al quedar sin cables)
let previa = null;             // cable «en la mano» (de la terminal de inicio al puntero)
let tooltip = null, panel = null, trabando = false, texLuz = null, sobre = null;

// ── Materiales y piezas nuevas ────────────────────────────────────────────────
function pbr(nombre, hex, metal = 0.2, rugo = 0.6) {
  if (mats[nombre]) return mats[nombre];
  const m = new PBRMaterial('el_' + nombre, ctx.scene);
  m.albedoColor = Color3.FromHexString(hex); m.metallic = Math.min(metal, 0.3); m.roughness = rugo;
  m.emissiveColor = Color3.FromHexString(hex).scale(0.22);   // legibles también de noche
  mats[nombre] = m;
  return m;
}
function caja(nombre, w, h, d, x, y, z, mat, padre) {
  const m = MeshBuilder.CreateBox(nombre, { width: w, height: h, depth: d }, ctx.scene);
  m.position.set(x, y, z); m.material = mat; m.parent = padre;
  return m;
}
function cil(nombre, r, h, x, y, z, mat, padre) {
  const m = MeshBuilder.CreateCylinder(nombre, { diameter: r * 2, height: h, tessellation: 12 }, ctx.scene);
  m.position.set(x, y, z); m.material = mat; m.parent = padre;
  return m;
}

/** Construye las piezas eléctricas nuevas del catálogo (las llama BUILDERS de casa.js). */
export function construir(tipo, raiz) {
  const gris = pbr('gris', '#9aa7b5', 0.5, 0.45), claro = pbr('claro', '#d6dde5', 0.3, 0.5), oscuro = pbr('oscuro', '#2b3038', 0.4, 0.5);
  if (tipo === 'centro_carga') {
    cil('cc_poste_i', 0.025, 0.95, -0.2, 0.475, 0, gris, raiz);
    cil('cc_poste_d', 0.025, 0.95, 0.2, 0.475, 0, gris, raiz);
    caja('cc_cuerpo', 0.56, 0.76, 0.16, 0, 1.33, 0, gris, raiz);
    caja('cc_frente', 0.5, 0.7, 0.02, 0, 1.33, 0.09, claro, raiz);
    caja('cc_riel', 0.46, 0.03, 0.02, 0, 1.2, 0.105, oscuro, raiz);
    const principal = caja('cc_principal', 0.14, 0.17, 0.05, 0, 1.58, 0.115, oscuro, raiz);
    const mp = caja('cc_asa_principal', 0.05, 0.08, 0.04, 0, 1.58, 0.155, pbr('asa_off', '#cc3b3b', 0.1, 0.5), raiz);
    mp.metadata = { accion: 'principal' }; principal.metadata = { accion: 'principal' };
    for (let i = 0; i < N_CIRCUITOS; i++) {
      const x = -0.15 + i * 0.1;
      caja('cc_past_' + i, 0.07, 0.13, 0.05, x, 1.42, 0.115, oscuro, raiz);
      const a = caja('cc_asa_' + i, 0.03, 0.06, 0.035, x, 1.42, 0.15, pbr('asa_pas', '#3aa655', 0.1, 0.5), raiz);
      a.metadata = { accion: 'pastilla', indice: i };
    }
    caja('cc_barra_n', 0.12, 0.03, 0.03, -0.16, 1.1, 0.105, pbr('barra', '#cfd8e3', 0.8, 0.3), raiz);
    caja('cc_barra_t', 0.12, 0.03, 0.03, 0.16, 1.1, 0.105, pbr('barra_t', '#46d36b', 0.6, 0.4), raiz);
  } else if (tipo === 'apagador') {
    cil('apg_poste', 0.015, 1.1, 0, 0.55, 0, gris, raiz);
    caja('apg_placa', 0.2, 0.16, 0.03, 0, 1.15, 0, claro, raiz);
    const r = caja('apg_palanca', 0.05, 0.09, 0.035, 0, 1.15, 0.03, oscuro, raiz);
    r.metadata = { accion: 'apagador' };
  } else if (tipo === 'bloque_terminales') {
    caja('bt_base', 0.34, 0.05, 0.12, 0, 0.025, 0, gris, raiz);
    caja('bt_riel', 0.32, 0.02, 0.03, 0, 0.06, -0.02, oscuro, raiz);
    for (let i = 0; i < 4; i++) caja('bt_borne_' + i, 0.07, 0.07, 0.08, -0.12 + i * 0.08, 0.095, 0.02, pbr('borne', '#c8742a', 0.2, 0.5), raiz);
  }
}

// ── Terminales ────────────────────────────────────────────────────────────────
function etiquetaPieza(id) {
  const o = ctx.getObjList().find(x => x.id === id);
  if (!o) return `Pieza ${id}`;
  const mismas = ctx.getObjList().filter(x => x.type === o.type);
  return mismas.length > 1 ? `${o.label} ${mismas.indexOf(o) + 1}` : o.label;
}
function usosDe(clave) { return S.cables.filter(c => c.a === clave || c.b === clave).length; }

function crearTerminales(o) {
  const anclas = ANCLAS[o.type];
  if (!anclas) return;
  for (const [t, def] of Object.entries(TIPOS_ELECTRICOS[o.type].terminales)) {
    const clave = claveTerminal(o.id, t);
    if (terminales.has(clave) && !terminales.get(clave).isDisposed()) continue;
    const p = anclas[t];
    if (!p) continue;
    const m = MeshBuilder.CreateSphere('term_' + clave, { diameter: def.rol === 'paso' ? 0.075 : 0.09, segments: 10 }, ctx.scene);
    m.position.set(...p);
    const mat = new StandardMaterial('termM_' + clave, ctx.scene);
    mat.diffuseColor = Color3.FromHexString(COLOR_ROL[def.rol]);
    mat.emissiveColor = Color3.FromHexString(COLOR_ROL[def.rol]).scale(0.55);
    mat.specularColor = Color3.Black();
    m.material = mat;
    m.parent = o.node;
    m.isPickable = false;
    m.renderingGroupId = 1;           // se ve por encima del resto: siempre se puede apuntar a una terminal
    m.metadata = { termClave: clave };
    m.setEnabled(S.modo !== 'off');
    terminales.set(clave, m);
  }
}

function mostrarTerminales() {
  const ver = S.modo !== 'off';
  terminales.forEach(m => { if (!m.isDisposed()) { m.setEnabled(ver); m.isPickable = S.modo === 'instalar'; } });
  mallasCable.forEach(c => { if (c.mesh) c.mesh.isPickable = S.modo === 'instalar'; });
}

function pintarTerminales() {
  terminales.forEach((m, clave) => {
    if (m.isDisposed()) return;
    const A = separarClave(clave);
    const o = ctx.getObjList().find(x => x.id === A.id);
    const rol = o ? TIPOS_ELECTRICOS[o.type].terminales[A.t]?.rol : 'paso';
    const base = Color3.FromHexString(COLOR_ROL[rol] || COLOR_ROL.paso);
    const activa = S.inicio === clave;
    m.material.emissiveColor = activa ? Color3.FromHexString(CIAN) : base.scale(usosDe(clave) ? 0.9 : 0.5);
    m.scaling.setAll(activa ? 1.6 : clave === sobre ? 1.4 : 1);
  });
}

// ── Cables ────────────────────────────────────────────────────────────────────
const posMundo = clave => {
  const m = terminales.get(clave);
  if (!m || m.isDisposed()) return null;
  m.computeWorldMatrix(true);
  const p = m.getAbsolutePosition();
  return [p.x, p.y, p.z];
};
const hexColor = id => (COLORES_CABLE.find(c => c.id === id) || COLORES_CABLE[0]).hex;

function piezaActiva(id) {
  const o = ctx.getObjList().find(x => x.id === id);
  return o && o.node && !o.node.isDisposed() && o.node.isEnabled(false) ? o : null;
}

function disponerMallaCable(cb) {
  const A = separarClave(cb.a), B = separarClave(cb.b);
  const visible = piezaActiva(A.id) && piezaActiva(B.id);
  let rec = mallasCable.get(cb.id);
  if (!visible) { if (rec) { rec.mesh?.setEnabled(false); rec.conducto?.setEnabled(false); } return; }
  const pa = posMundo(cb.a), pb = posMundo(cb.b);
  if (!pa || !pb) return;
  const firma = [...pa, ...pb, cb.ruta, cb.color].map(n => (typeof n === 'number' ? n.toFixed(3) : n)).join('|');
  if (rec && rec.firma === firma) { rec.mesh.setEnabled(true); rec.conducto?.setEnabled(true); return; }
  if (rec) { rec.mesh?.dispose(); rec.conducto?.dispose(); }
  const pts = trayectoCable(pa, pb, cb.ruta);
  const path = pts.map(p => new Vector3(...p));
  const mesh = MeshBuilder.CreateTube('cable_' + cb.id, { path, radius: 0.016, tessellation: 8, cap: 3 }, ctx.scene);
  const mat = new StandardMaterial('cableM_' + cb.id + '_' + firma.length + Math.random().toString(36).slice(2, 6), ctx.scene);
  mat.diffuseColor = Color3.FromHexString(hexColor(cb.color)); mat.specularColor = new Color3(0.25, 0.25, 0.25);
  mesh.material = mat;
  mesh.isPickable = S.modo === 'instalar';
  mesh.metadata = { cableId: cb.id };
  let conducto = null;
  if (cb.ruta === 'ducto') {
    conducto = MeshBuilder.CreateTube('ducto_' + cb.id, { path, radius: 0.04, tessellation: 10, cap: 3 }, ctx.scene);
    const cm = new StandardMaterial('ductoM_' + cb.id + Math.random().toString(36).slice(2, 6), ctx.scene);
    cm.diffuseColor = new Color3(0.62, 0.66, 0.72); cm.alpha = 0.42; cm.specularColor = Color3.Black();
    conducto.material = cm; conducto.isPickable = false;
  }
  mallasCable.set(cb.id, { mesh, conducto, firma, largo: longitudCable(pts), mat });
}

function redibujarCables() {
  const vivos = new Set(S.cables.map(c => c.id));
  for (const [id, rec] of mallasCable) {
    if (!vivos.has(id)) { rec.mesh?.dispose(); rec.conducto?.dispose(); rec.mat?.dispose(); mallasCable.delete(id); }
  }
  S.cables.forEach(disponerMallaCable);
  pintarCables();
}

function pintarCables() {
  S.cables.forEach((cb, i) => {
    const rec = mallasCable.get(cb.id);
    if (!rec?.mesh) return;
    const est = S.resultado?.cables?.[i];
    const base = Color3.FromHexString(hexColor(cb.color));
    const sel = S.cableSel === cb.id;
    rec.mat.emissiveColor = sel ? Color3.FromHexString(CIAN) : est?.energizado ? base.scale(0.55).add(new Color3(0.35, 0.28, 0.05)) : Color3.Black();
    rec.mesh.scaling.setAll(1);
  });
}

// ── Estado eléctrico y luces ──────────────────────────────────────────────────
function piezasElectricas() {
  return ctx.getObjList().filter(o => esTipoElectrico(o.type) && o.node && !o.node.isDisposed());
}
function estadoDe(o) {
  if (!S.estados[o.id]) S.estados[o.id] = estadoInicial(o.type);
  return S.estados[o.id];
}
export const estaCableada = id => S.cables.some(c => separarClave(c.a)?.id === id || separarClave(c.b)?.id === id);

function reevaluar({ silencioso = false } = {}) {
  const piezas = piezasElectricas();
  const componentes = piezas.map(o => ({ id: o.id, tipo: o.type, estado: estadoDe(o) }));
  let r = evaluar({ componentes, cables: S.cables });
  if (r.disparados.length) {
    r.disparados.forEach(d => { const b = S.estados[d.id].br[d.indice]; b.disparado = true; });
    const lista = r.disparados.map(d => `circuito ${d.indice + 1}`).join(', ');
    r = evaluar({ componentes, cables: S.cables });
    if (!silencioso) {
      ctx.mensaje(`${ctx.icono('alerta')} <b>¡Cortocircuito!</b> Una fase tocó el neutro y la pastilla del ${lista} se disparó. Quita ese cable y vuelve a subir la pastilla.`);
    }
    ctx.marcarSucio();
  }
  S.resultado = r;
  aplicarLuces(piezas, r);
  pintarCables();
  pintarCentros(piezas);
  refrescarPanel();
  return r;
}

function luzDe(node) { return ctx.scene.lights.find(l => l.parent === node) || null; }
function bombillaDe(node) { return node.getChildMeshes().find(m => m.name === 'foco_bulb' || m.name === 'lamp_bulb') || null; }

function crearTexturaLuz() {
  if (texLuz) return texLuz;
  const t = new DynamicTexture('el_luz_tex', { width: 128, height: 128 }, ctx.scene, false);
  const g = t.getContext();
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,225,150,0.95)'); grad.addColorStop(0.35, 'rgba(255,205,120,0.5)'); grad.addColorStop(1, 'rgba(255,190,100,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  t.hasAlpha = true; t.update();
  texLuz = t;
  return t;
}
function pozaDe(o) {
  let p = pozas.get(o.id);
  if (p && !p.isDisposed()) return p;
  const radio = o.type === 'lampara' ? 2.4 : 1.3;
  p = MeshBuilder.CreateGround('luz_poza_' + o.id, { width: radio * 2, height: radio * 2 }, ctx.scene);
  const m = new StandardMaterial('luz_pozaM_' + o.id, ctx.scene);
  m.disableLighting = true; m.emissiveTexture = crearTexturaLuz(); m.opacityTexture = texLuz; m.backFaceCulling = false;
  m.alphaMode = Engine.ALPHA_ADD; m.zOffset = -2;
  p.material = m; p.isPickable = false;
  pozas.set(o.id, p);
  return p;
}

function aplicarLuces(piezas, r) {
  for (const o of piezas) {
    if (!esCarga(o.type)) continue;
    const luz = luzDe(o.node), bomb = bombillaDe(o.node);
    if (!estaCableada(o.id)) {
      // Solo se restaura lo de siempre al QUITAR el último cable; si nunca tuvo cables no se toca (los bloques de programación mandan).
      if (cableadasAntes.delete(o.id)) restaurarLegado(o, luz, bomb);
      continue;
    }
    cableadasAntes.add(o.id);
    const c = r.cargas[o.id] || { brillo: 0 };
    const b = Math.max(0, Math.min(1, c.brillo));
    if (luz) luz.intensity = b * (ctx.esNoche() ? 2.5 : 0.9);
    if (bomb?.material?.emissiveColor) bomb.material.emissiveColor = new Color3(1.0, 0.95, 0.6).scale(b);
    const p = pozaDe(o);
    p.setEnabled(b > 0.02);
    p.visibility = Math.min(1, b * (ctx.esNoche() ? 1 : 0.45));
  }
  pozas.forEach((p, id) => { if (!piezas.some(o => o.id === id && estaCableada(id))) p.setEnabled(false); });
}
// Sin cables, la pieza vuelve a lo de siempre: el foco nace encendido y la lámpara apagada.
function restaurarLegado(o, luz, bomb) {
  const enc = o.type === 'foco';
  if (luz) luz.intensity = enc ? 0.9 : 0;
  if (bomb?.material?.emissiveColor) bomb.material.emissiveColor = enc ? new Color3(1.0, 0.95, 0.75) : new Color3(0, 0, 0);
  const p = pozas.get(o.id); if (p) p.setEnabled(false);
}

// Posición del charco de luz y animación de las asas del centro de carga (cada fotograma, barato).
function porFotograma() {
  if (S.inicio && previa) actualizarPrevia();
  pozas.forEach((p, id) => {
    if (!p.isEnabled(false)) return;
    const o = ctx.getObjList().find(x => x.id === id);
    if (!o || !o.node.isEnabled(false)) { p.setEnabled(false); return; }
    const w = o.node.getAbsolutePosition();
    p.position.set(w.x, Math.max(0.025, w.y + 0.02), w.z);
  });
  // los cables siguen a las piezas cuando se mueven
  if (S.cables.length) S.cables.forEach(disponerMallaCable);
}

function pintarCentros(piezas) {
  for (const o of piezas) {
    const e = S.estados[o.id];
    if (o.type === 'centro_carga' && e) {
      const asaP = o.node.getChildMeshes().find(m => m.name === 'cc_asa_principal');
      if (asaP) { asaP.rotation.x = e.principal ? -0.5 : 0.5; asaP.material = pbr(e.principal ? 'asa_on' : 'asa_off', e.principal ? '#2fbf5a' : '#cc3b3b', 0.1, 0.5); }
      e.br.forEach((b, i) => {
        const a = o.node.getChildMeshes().find(m => m.name === 'cc_asa_' + i);
        if (!a) return;
        a.rotation.x = b.disparado ? 0 : b.on ? -0.5 : 0.5;
        a.material = pbr(b.disparado ? 'asa_disp' : b.on ? 'asa_pas' : 'asa_off', b.disparado ? '#ff9f1c' : b.on ? '#3aa655' : '#cc3b3b', 0.1, 0.5);
      });
    } else if (o.type === 'apagador' && e) {
      const pal = o.node.getChildMeshes().find(m => m.name === 'apg_palanca');
      if (pal) pal.rotation.x = e.cerrado ? -0.4 : 0.4;
    }
  }
}

// ── Acciones sobre el circuito ────────────────────────────────────────────────
function alternarPrincipal(id) {
  const e = S.estados[id]; if (!e) return;
  e.principal = !e.principal;
  ctx.marcarSucio();
  reevaluar();
  ctx.setTip(`${ctx.icono('info')} Interruptor principal ${e.principal ? 'ENCENDIDO' : 'apagado'}`);
}
function alternarPastilla(id, i) {
  const b = S.estados[id]?.br[i]; if (!b) return;
  if (b.disparado) { b.disparado = false; b.on = true; ctx.setTip(`${ctx.icono('info')} Pastilla ${i + 1} rearmada · si el corto sigue ahí se volverá a disparar`); }
  else b.on = !b.on;
  ctx.marcarSucio();
  reevaluar();
}
function alternarApagador(id) {
  const e = S.estados[id]; if (!e) return;
  e.cerrado = !e.cerrado;
  ctx.marcarSucio();
  reevaluar();
  ctx.setTip(`${ctx.icono('info')} Apagador ${e.cerrado ? 'cerrado (encendido)' : 'abierto (apagado)'}`);
}

function ponerCable(a, b) {
  const comps = piezasElectricas().map(o => ({ id: o.id, tipo: o.type }));
  const motivo = validarCable(comps, S.cables, a, b);
  if (motivo) { ctx.mensaje(`${ctx.icono('prohibido')} ${motivo}`); return false; }
  const cb = { id: `c${S.contador++}`, a, b, color: S.color, ruta: S.ruta };
  S.cables.push(cb);
  S.cableSel = cb.id;
  const ta = separarClave(a), tb = separarClave(b);
  const ra = TIPOS_ELECTRICOS[ctx.getObjList().find(o => o.id === ta.id).type].terminales[ta.t].rol;
  const rb = TIPOS_ELECTRICOS[ctx.getObjList().find(o => o.id === tb.id).type].terminales[tb.t].rol;
  const aviso = avisoColor(cb.color, ra, rb);
  redibujarCables();
  reevaluar({ silencioso: false });
  ctx.marcarSucio();
  if (aviso) ctx.setTip(`${ctx.icono(aviso.nivel === 'alerta' ? 'alerta' : 'info')} ${aviso.texto}`);
  else ctx.setTip(`${ctx.icono('check-circulo')} Cable conectado · ${etiquetaPieza(ta.id)} ↔ ${etiquetaPieza(tb.id)} · ${(mallasCable.get(cb.id)?.largo ?? 0).toFixed(2)} m`);
  return true;
}
function cortarCable(id) {
  const i = S.cables.findIndex(c => c.id === id);
  if (i < 0) return false;
  S.cables.splice(i, 1);
  if (S.cableSel === id) S.cableSel = null;
  redibujarCables();
  reevaluar();
  ctx.marcarSucio();
  ctx.setTip(`${ctx.icono('info')} Cable cortado`);
  return true;
}

// ── Clics en la escena ────────────────────────────────────────────────────────
function recogerTerminal() {
  const p = ctx.scene.pick(ctx.scene.pointerX, ctx.scene.pointerY, m => !!m.metadata?.termClave && m.isEnabled());
  return p?.hit ? p.pickedMesh.metadata.termClave : null;
}
function recogerCable() {
  const p = ctx.scene.pick(ctx.scene.pointerX, ctx.scene.pointerY, m => !!m.metadata?.cableId && m.isEnabled());
  return p?.hit ? p.pickedMesh.metadata.cableId : null;
}
function recogerControl() {
  const p = ctx.scene.pick(ctx.scene.pointerX, ctx.scene.pointerY, m => !!m.metadata?.accion && m.isEnabled());
  if (!p?.hit) return null;
  let n = p.pickedMesh;
  while (n && !n.userData?.id) n = n.parent;
  return n ? { accion: p.pickedMesh.metadata.accion, indice: p.pickedMesh.metadata.indice, id: n.userData.id } : null;
}

function clicTerminal(clave) {
  if (!S.inicio) {
    S.inicio = clave;
    crearPrevia();
    pintarTerminales();
    const A = separarClave(clave);
    const o = ctx.getObjList().find(x => x.id === A.id);
    ctx.setTip(`<b>Cable iniciado</b> en ${etiquetaPieza(A.id)} · ${TIPOS_ELECTRICOS[o.type].terminales[A.t].etiqueta} · ${tecla('Clic')} otra terminal para conectar · ${tecla('Esc')} cancelar`);
    refrescarPanel();
    return;
  }
  if (S.inicio === clave) { cancelarCable(); return; }
  const a = S.inicio;
  if (ponerCable(a, clave)) cancelarCable(true);
}
function cancelarCable(silencio = false) {
  S.inicio = null;
  if (previa) { previa.dispose(); previa = null; }
  pintarTerminales();
  refrescarPanel();
  if (!silencio) ctx.setTip(tipModo());
}
function crearPrevia() { if (previa) previa.dispose(); previa = null; actualizarPrevia(); }
function actualizarPrevia() {
  if (!S.inicio) return;
  const a = posMundo(S.inicio);
  if (!a) return;
  const r = ctx.scene.createPickingRay(ctx.scene.pointerX, ctx.scene.pointerY, Matrix.Identity(), ctx.camera);
  const denom = r.direction.y;
  let fin = new Vector3(a[0], a[1], a[2]);
  if (Math.abs(denom) > 1e-6) {
    const t = (a[1] - r.origin.y) / denom;
    if (t > 0) fin = r.origin.add(r.direction.scale(t));
  }
  const pts = trayectoCable(a, [fin.x, fin.y, fin.z], S.ruta).map(p => new Vector3(...p));
  if (previa) previa.dispose();
  previa = MeshBuilder.CreateLines('cable_previa', { points: pts }, ctx.scene);
  previa.color = Color3.FromHexString(hexColor(S.color));
  previa.isPickable = false;
  previa.renderingGroupId = 1;
}

function configurarPunteros() {
  ctx.scene.onPrePointerObservable.add(info => {
    if (S.modo === 'off' || !ctx) return;
    const e = info.event;
    if (info.type === PointerEventTypes.POINTERUP && trabando) { trabando = false; info.skipOnPointerObservable = true; return; }
    if (info.type === PointerEventTypes.POINTERMOVE) { alMoverPuntero(e); return; }
    if (info.type !== PointerEventTypes.POINTERDOWN) return;
    if (S.modo === 'instalar') {
      if (e.button === 0) {
        const t = recogerTerminal();
        if (t) { trabando = true; info.skipOnPointerObservable = true; clicTerminal(t); return; }
        const c = recogerCable();
        if (c) { trabando = true; info.skipOnPointerObservable = true; S.cableSel = c; pintarCables(); refrescarPanel(); mostrarCable(c); return; }
        if (S.inicio) cancelarCable();
      } else if (e.button === 2) {
        const c = recogerCable();
        if (c) { trabando = true; info.skipOnPointerObservable = true; e.preventDefault?.(); cortarCable(c); return; }
        if (S.inicio) { trabando = true; info.skipOnPointerObservable = true; cancelarCable(); }
      }
    } else if (S.modo === 'probar' && e.button === 0) {
      const k = recogerControl();
      if (k) {
        trabando = true; info.skipOnPointerObservable = true;
        if (k.accion === 'principal') alternarPrincipal(k.id);
        else if (k.accion === 'pastilla') alternarPastilla(k.id, k.indice);
        else if (k.accion === 'apagador') alternarApagador(k.id);
      }
    }
  });
  ctx.canvas.addEventListener('contextmenu', e => { if (S.modo === 'instalar' && (recogerCable() || S.inicio)) e.preventDefault(); });
}

function mostrarCable(id) {
  const cb = S.cables.find(c => c.id === id), rec = mallasCable.get(id);
  if (!cb || !rec) return;
  const A = separarClave(cb.a), B = separarClave(cb.b);
  ctx.setTip(`<b>Cable ${cb.id.slice(1)}</b> · ${etiquetaPieza(A.id)} ↔ ${etiquetaPieza(B.id)} · ${COLORES_CABLE.find(c => c.id === cb.color).etiqueta} · ${rec.largo.toFixed(2)} m · ${tecla('X')} cortar`);
}

// ── Información flotante de la terminal ───────────────────────────────────────
function alMoverPuntero(e) {
  if (S.modo === 'off') return;
  const clave = recogerTerminal();
  if (clave !== sobre) { sobre = clave; pintarTerminales(); ctx.canvas.style.cursor = clave ? 'crosshair' : ''; }
  if (!clave) { if (tooltip) tooltip.hidden = true; return; }
  const A = separarClave(clave);
  const o = ctx.getObjList().find(x => x.id === A.id);
  if (!o) return;
  const def = TIPOS_ELECTRICOS[o.type].terminales[A.t];
  const n = usosDe(clave);
  if (!tooltip) { tooltip = document.createElement('div'); tooltip.id = 'el-tooltip'; document.body.appendChild(tooltip); }
  tooltip.innerHTML = `<b>${etiquetaPieza(A.id)}</b> · ${def.etiqueta}<span>${n} de ${def.max} cables${def.rol === 'paso' ? ' · unido a los demás bornes' : ''}</span>`;
  tooltip.hidden = false;
  tooltip.style.left = (e.clientX + 16) + 'px';
  tooltip.style.top = (e.clientY + 14) + 'px';
}

// ── Interfaz ──────────────────────────────────────────────────────────────────
const tecla = t => `<span class="kc">${t}</span>`;
function tipModo() {
  if (S.modo === 'instalar') {
    return `<b>Instalar</b> · ${tecla('Clic')} terminal: iniciar / conectar cable · ${tecla('1-7')} color · ${tecla('Clic')} cable: elegir · ${tecla('X')} cortar · ${tecla('Esc')} salir`;
  }
  if (S.modo === 'probar') {
    return `<b>Probar</b> · ${tecla('Clic')} interruptor principal, pastillas y apagadores · el foco solo enciende si fase y neutro llegan bien`;
  }
  return '';
}

function construirPanel() {
  if (panel) return panel;
  panel = document.createElement('div');
  panel.id = 'el-panel';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="el-tabs" role="tablist">
      <button type="button" data-modo="instalar" role="tab">Instalar</button>
      <button type="button" data-modo="probar" role="tab">Probar</button>
      <button type="button" data-salir title="Salir de Electricidad (Esc)" aria-label="Salir de Electricidad">✕</button>
    </div>
    <div class="el-cuerpo" data-vista="instalar">
      <div class="el-tit">Nuevos cables</div>
      <div class="el-estado" id="el-estado">Elige una terminal para empezar</div>
      <div class="el-sub">Color</div>
      <div class="el-colores" id="el-colores">${COLORES_CABLE.map((c, i) => `<button type="button" data-color="${c.id}" style="--c:${c.hex}" title="${i + 1} · ${c.etiqueta}${c.uso !== 'otro' ? ' (' + c.uso + ')' : ''}" aria-label="${c.etiqueta}"><i>${i + 1}</i></button>`).join('')}</div>
      <div class="el-sub">Ruta</div>
      <div class="el-ruta" id="el-ruta"><button type="button" data-ruta="auto">Auto</button><button type="button" data-ruta="ducto">Ducto</button></div>
      <div class="el-tit el-tit-lista">Cables · <span id="el-n">0</span> <small id="el-metros"></small></div>
      <div class="el-lista" id="el-lista"></div>
    </div>
    <div class="el-cuerpo" data-vista="probar">
      <div class="el-tit">Centro de carga</div>
      <div id="el-centros"></div>
      <div class="el-tit el-tit-lista">Focos y lámparas</div>
      <div class="el-lista" id="el-cargas"></div>
    </div>`;
  document.body.appendChild(panel);
  panel.addEventListener('click', e => {
    const m = e.target.closest('[data-modo]'); if (m) { ponerModo(m.dataset.modo); return; }
    if (e.target.closest('[data-salir]')) { ponerModo('off'); return; }
    const c = e.target.closest('[data-color]'); if (c) { S.color = c.dataset.color; refrescarPanel(); if (S.inicio) actualizarPrevia(); return; }
    const r = e.target.closest('[data-ruta]'); if (r) { S.ruta = r.dataset.ruta; refrescarPanel(); if (S.inicio) actualizarPrevia(); return; }
    const k = e.target.closest('[data-cable]'); if (k) { S.cableSel = k.dataset.cable; pintarCables(); refrescarPanel(); mostrarCable(S.cableSel); return; }
    const x = e.target.closest('[data-cortar]'); if (x) { cortarCable(x.dataset.cortar); return; }
    const pr = e.target.closest('[data-principal]'); if (pr) { alternarPrincipal(Number(pr.dataset.principal)); return; }
    const pa = e.target.closest('[data-pastilla]'); if (pa) { const [id, i] = pa.dataset.pastilla.split(':').map(Number); alternarPastilla(id, i); return; }
    const ap = e.target.closest('[data-apagador]'); if (ap) { alternarApagador(Number(ap.dataset.apagador)); }
  });
  return panel;
}

const ETIQ_MOTIVO = Object.freeze({
  principal_apagado: 'Interruptor principal apagado', sin_fase: 'No le llega fase (¿apagador abierto o falta un cable?)',
  sin_neutro: 'Falta el cable de neutro', sin_conexion: 'Sin cables',
});

function refrescarPanel() {
  if (!panel) return;
  panel.hidden = S.modo === 'off';
  panel.dataset.estado = S.modo;
  panel.querySelectorAll('[data-modo]').forEach(b => b.classList.toggle('on', b.dataset.modo === S.modo));
  panel.querySelectorAll('.el-cuerpo').forEach(c => { c.hidden = c.dataset.vista !== S.modo; });
  if (S.modo === 'off') return;
  panel.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === S.color));
  panel.querySelectorAll('[data-ruta]').forEach(b => b.classList.toggle('on', b.dataset.ruta === S.ruta));
  const estado = panel.querySelector('#el-estado');
  if (estado) {
    if (S.inicio) {
      const A = separarClave(S.inicio);
      estado.innerHTML = `<b>CABLE INICIADO</b><span>${etiquetaPieza(A.id)}</span>`;
      estado.classList.add('activo');
    } else { estado.textContent = 'Elige una terminal para empezar'; estado.classList.remove('activo'); }
  }
  const lista = panel.querySelector('#el-lista');
  if (lista) {
    let total = 0;
    lista.innerHTML = S.cables.map(cb => {
      const A = separarClave(cb.a), B = separarClave(cb.b), rec = mallasCable.get(cb.id);
      const l = rec?.largo ?? 0; total += l;
      return `<div class="el-fila${S.cableSel === cb.id ? ' sel' : ''}" data-cable="${cb.id}"><i style="background:${hexColor(cb.color)}"></i>` +
        `<span>${etiquetaPieza(A.id)} ↔ ${etiquetaPieza(B.id)}</span><em>${l.toFixed(1)} m${cb.ruta === 'ducto' ? ' · ducto' : ''}</em>` +
        `<button type="button" data-cortar="${cb.id}" title="Cortar este cable" aria-label="Cortar cable">✂</button></div>`;
    }).join('') || '<div class="el-vacio">Aún no hay cables</div>';
    panel.querySelector('#el-n').textContent = S.cables.length;
    panel.querySelector('#el-metros').textContent = S.cables.length ? `${total.toFixed(1)} m en total` : '';
  }
  if (S.modo === 'probar') {
    const centros = panel.querySelector('#el-centros');
    const cs = piezasElectricas().filter(o => o.type === 'centro_carga');
    centros.innerHTML = cs.map(o => {
      const e = estadoDe(o);
      return `<div class="el-centro"><div class="el-linea"><span>${etiquetaPieza(o.id)}</span>` +
        `<button type="button" class="el-principal${e.principal ? ' on' : ''}" data-principal="${o.id}">${e.principal ? 'Principal ON' : 'Principal OFF'}</button></div>` +
        `<div class="el-pastillas">${e.br.map((b, i) => `<button type="button" class="${b.disparado ? 'disp' : b.on ? 'on' : ''}" data-pastilla="${o.id}:${i}" title="${b.disparado ? 'Disparada: clic para rearmar' : 'Pastilla del circuito ' + (i + 1)}">${i + 1}<small>${b.disparado ? 'disparada' : b.on ? 'ON' : 'OFF'}</small></button>`).join('')}</div></div>`;
    }).join('') || '<div class="el-vacio">Coloca un «Centro de carga» desde el catálogo</div>';
    const ap = piezasElectricas().filter(o => o.type === 'apagador');
    centros.innerHTML += ap.map(o => `<div class="el-linea"><span>${etiquetaPieza(o.id)}</span><button type="button" class="el-principal${estadoDe(o).cerrado ? ' on' : ''}" data-apagador="${o.id}">${estadoDe(o).cerrado ? 'Cerrado' : 'Abierto'}</button></div>`).join('');
    const cl = panel.querySelector('#el-cargas');
    const cargas = piezasElectricas().filter(o => esCarga(o.type));
    cl.innerHTML = cargas.map(o => {
      if (!estaCableada(o.id)) return `<div class="el-fila" title="Sin cables funciona como siempre: el foco nace encendido y la lámpara apagada"><span>${etiquetaPieza(o.id)}</span><em>sin cables</em></div>`;
      const c = S.resultado?.cargas?.[o.id] || { estado: 'apagado', motivo: '' };
      const txt = c.estado === 'encendido' ? 'Encendido' : c.estado === 'tenue' ? 'Tenue (en serie)' : (ETIQ_MOTIVO[c.motivo] || 'Apagado');
      return `<div class="el-fila est-${c.estado}"><i></i><span>${etiquetaPieza(o.id)}</span><em>${txt}</em></div>`;
    }).join('') || '<div class="el-vacio">Coloca un foco o una lámpara</div>';
  }
}

// ── Modos ─────────────────────────────────────────────────────────────────────
export function ponerModo(modo) {
  if (!ctx || ctx.vistaAlumno) return;
  if (modo === S.modo) return;
  if (modo === 'instalar' || modo === 'probar') ctx.cerrarEditores?.();
  if (S.inicio) cancelarCable(true);
  const antes = S.modo;
  S.modo = modo;
  document.body.classList.toggle('el-modo', modo !== 'off');   // el catálogo se oculta y el panel de cables ocupa su lugar
  mostrarTerminales();
  
  if (tooltip && modo === 'off') tooltip.hidden = true;
  pintarTerminales();
  reevaluar({ silencioso: true });
  ctx.setTip(modo === 'off' ? ctx.tipPorDefecto() : tipModo());
}

export const modo = () => S.modo;

function alTecla(e) {
  if (!ctx || S.modo === 'off') return;
  const t = e.target;
  if (t?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName)) return;
  if (document.querySelector('[id$="-overlay"].open')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const parar = () => { e.stopImmediatePropagation(); e.preventDefault(); };
  if (e.code === 'Escape') {
    if (S.inicio) { parar(); cancelarCable(); } else if (S.cableSel) { parar(); S.cableSel = null; pintarCables(); refrescarPanel(); ctx.setTip(tipModo()); } else { parar(); ponerModo('off'); }
    return;
  }
  if (S.modo === 'instalar') {
    const d = /^(Digit|Numpad)([1-7])$/.exec(e.code);
    if (d) { parar(); S.color = COLORES_CABLE[Number(d[2]) - 1].id; refrescarPanel(); if (S.inicio) actualizarPrevia(); return; }
    if ((e.code === 'KeyX' || e.code === 'Delete') && S.cableSel && !e.shiftKey) { parar(); cortarCable(S.cableSel); }
  }
}

// ── Sincronización con la lista de piezas, guardado ───────────────────────────
/** casa.js la llama cada vez que cambia la lista de piezas (colocar, quitar, duplicar, deshacer, restaurar). */
export function sincronizar() {
  if (!ctx) return;
  const lista = ctx.getObjList();
  for (const o of lista) {
    if (!esTipoElectrico(o.type) || !o.node) continue;
    nodos.set(o.id, o.node);
    estadoDe(o);
    crearTerminales(o);
  }
  // Cables de piezas destruidas de verdad (no las «quitadas» que Ctrl+Z puede devolver)
  const presentes = new Set(lista.map(o => o.id));
  let quitados = false;
  S.cables = S.cables.filter(cb => {
    const ok = [separarClave(cb.a)?.id, separarClave(cb.b)?.id].every(id => presentes.has(id) || (nodos.get(id) && !nodos.get(id).isDisposed()));
    if (!ok) quitados = true;
    return ok;
  });
  if (quitados) ctx.marcarSucio();
  [...terminales.keys()].forEach(k => { if (terminales.get(k).isDisposed()) terminales.delete(k); });
  redibujarCables();
  mostrarTerminales();
  pintarTerminales();
  reevaluar({ silencioso: true });
}

export const hayDatos = () => S.cables.length > 0 || Object.values(S.estados).some(e => e.principal || e.cerrado);
export const habiaGuardado = () => S.habiaGuardado;

export function serializar() {
  const vivos = new Set(ctx.getObjList().map(o => o.id));
  const estados = {};
  for (const [id, e] of Object.entries(S.estados)) if (vivos.has(Number(id))) estados[id] = e;
  return serializarElectricidad({ cables: S.cables, estados, contador: S.contador });
}

/** Restaura lo guardado (progreso.electricidad). Llamar cuando las piezas ya están en la escena. */
export function restaurar(datos) {
  if (!ctx) return;
  const comps = ctx.getObjList().filter(o => esTipoElectrico(o.type)).map(o => ({ id: o.id, tipo: o.type }));
  const r = sanearElectricidad(datos, comps);
  S.cables = r.cables; S.estados = r.estados; S.contador = r.contador;
  S.habiaGuardado = !!datos && typeof datos === 'object' && (r.cables.length > 0 || Object.keys(r.estados).length > 0);
  sincronizar();
}

/** Solo lectura, para las pruebas automatizadas (?steamTest=1). */
export function estadoPrueba() {
  const piezas = ctx ? piezasElectricas() : [];
  return {
    modo: S.modo, color: S.color, ruta: S.ruta, inicio: S.inicio, cableSel: S.cableSel,
    cables: S.cables.map(c => ({ ...c })),
    estados: JSON.parse(JSON.stringify(S.estados)),
    cargas: S.resultado?.cargas ? JSON.parse(JSON.stringify(S.resultado.cargas)) : {},
    terminalesVisibles: [...terminales.values()].filter(m => !m.isDisposed() && m.isEnabled(false)).length,
    terminales: [...terminales.keys()],
    luz: Object.fromEntries(piezas.filter(o => esCarga(o.type)).map(o => [o.id, luzDe(o.node)?.intensity ?? null])),
    pozas: [...pozas.entries()].filter(([, p]) => !p.isDisposed() && p.isEnabled(false)).map(([id]) => id),
  };
}
/** Posición en el mundo de una terminal (para las pruebas: así se puede hacer clic exactamente encima). */
export const posicionTerminal = clave => posMundo(clave);

export function iniciarElectricidad(contexto) {
  if (ctx) return;
  ctx = contexto;
  construirPanel();
  configurarPunteros();
  window.addEventListener('keydown', alTecla, true);
  ctx.scene.registerBeforeRender(porFotograma);
  refrescarPanel();
}

/** Para el día/noche y los bloques de programación: se vuelven a aplicar las luces según el circuito. */
export function refrescarLuces() { if (ctx) reevaluar({ silencioso: true }); }
