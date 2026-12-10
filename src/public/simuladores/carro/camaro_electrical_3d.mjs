// =====================================================================================
// camaro_electrical_3d.mjs - Sistema electrico del vano motor del Camaro 1LS 2017 (piezas reales, desmontables)
//   Bateria AGM grupo 48 (H6) con bornes de plomo, abrazadera, cable positivo 4 AWG con terminal de seguridad
//   pirotecnico, cable negativo trenzado a chasis (perno M8) y tierra del motor; centro electrico bajo el cofre
//   (caja con tapa abatible, fusibles de cuchilla codificados por color, relevadores cubicos) con la asignacion
//   de fusibles del manual del propietario 2017 (p. 286-289); ECM de fundicion de aluminio con aletas y dos
//   conectores de 80 pines con palanca de bloqueo; arnes principal y ramales protegidos con tubo corrugado
//   (split loom), conectores estancos Weather-Pack hacia 4 inyectores, 4 bobinas, alternador, marcha,
//   compresor de A/C, MAF, TPS, MAP, ECT, CKP y CMP, ventilador y bocinas.
//   Efectos: bateria/cables/fusibles ausentes -> sin energia (el motor se apaga); sin arnes de inyectores/bobinas/
//   ECM/relevadores -> el motor no corre; sin ramal de sensores -> modo de emergencia; sin ramal de carga -> sin
//   alternador/marcha; sin arnes frontal -> ventilador y claxon muertos.
// =====================================================================================
/* global B3 */
import { G, canvasTexture } from './camaro_parts_common.mjs';
import { PartSystem } from './camaro_parts_generic.mjs';
import { rbox, plate, polyShape, corrTube } from './camaro_geo_extra.mjs';
import { LAYOUT as L } from './camaro_layout.mjs';

const PI = Math.PI, TWO_PI = PI * 2;
const it = (g, m) => ({ g, m });
const cz = (r, h, x, y, z, seg = 18) => G.at(G.cyl(r, r, h, seg, 'z'), [x, y, z]);
const cx = (r, h, x, y, z, seg = 18) => G.at(G.cyl(r, r, h, seg, 'x'), [x, y, z]);
const cy = (r, h, x, y, z, seg = 18) => G.at(G.cyl(r, r, h, seg, 'y'), [x, y, z]);
const hexY = (af, h, x, y, z) => G.at(G.hex(af, h, 'y'), [x, y, z]);
const hexX = (af, h, x, y, z) => G.at(G.hex(af, h, 'x'), [x, y, z]);
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));
const FWZ = L.FW_Z;

export const ELEC_DEFS = {
  batt_tray:    { name: 'Bandeja de la bateria (acero estampado)', fixed: true, after: [], mass: 1.2, ex: [-0.3, -0.1, 0.2], desc: 'Soldada a la carroceria.' },
  batt_clamp:   { name: 'Abrazadera de la bateria (barra y 2 pernos J)', after: [], mass: 0.3, ex: [0, 0.45, 0], dir: [0, 1, 0], dist: 0.14 },
  cable_neg:    { name: 'Cable negativo trenzado a chasis (M8) y tierra del motor', after: [], mass: 0.5, ex: [-0.4, 0.3, 0.1], dir: [-1, 0.5, 0], dist: 0.12, desc: 'Malla de cobre estañado atornillada con perno M8 al chasis monocasco.' },
  cable_pos:    { name: 'Cable positivo 4 AWG y terminal de seguridad pirotecnico', after: [], mass: 1.1, ex: [0.2, 0.5, 0.2], dir: [0, 1, 0.3], dist: 0.16, desc: 'Cable rojo de 4 AWG; el terminal pirotecnico corta el positivo en un choque.' },
  battery:      { name: 'Bateria AGM 12 V grupo 48 (H6)', after: ['batt_clamp', 'cable_neg', 'cable_pos'], mass: 19.5, ex: [-0.1, 0.55, 0.15], dir: [0, 1, 0], dist: 0.26, desc: 'Plomo-acido AGM; sin ella no hay energia.' },
  uec_cover:    { name: 'Tapa del centro electrico (abatible, con diagrama)', after: [], mass: 0.15, ex: [0, 0.6, 0], dir: [0, 1, 0.2], dist: 0.14 },
  fuses:        { name: 'Mini-fusibles de cuchilla (codigo de color)', after: ['uec_cover'], mass: 0.1, ex: [0, 0.35, 0], dir: [0, 1, 0], dist: 0.10, desc: 'Rojo 10 A, azul 15 A, amarillo 20 A, verde 30 A (colores de la norma; el manual no lista amperajes por posicion).' },
  relays:       { name: 'Relevadores cubicos de 12 V (Run/Crank, bomba de vacio, marcha)', after: ['uec_cover'], mass: 0.2, ex: [0, 0.3, -0.1], dir: [0, 1, 0], dist: 0.10, desc: 'K2 Run/Crank, K4 bomba de vacio, K10 marcha (manual 2017 p. 288-289).' },
  uec:          { name: 'Centro electrico bajo el cofre (caja de fusibles)', after: ['fuses', 'relays', 'cable_pos', 'harness_front'], mass: 1.4, ex: [-0.3, 0.2, 0.0], dir: [-0.5, 1, 0], dist: 0.14 },
  harness_inj:  { name: 'Ramal de 4 inyectores directos (Weather-Pack)', after: [], mass: 0.15, ex: [0.4, 0.3, 0.2], dir: [1, 0.5, 0], dist: 0.12 },
  harness_coil: { name: 'Ramal de 4 bobinas de encendido', after: [], mass: 0.12, ex: [0.0, 0.6, 0.2], dir: [0, 1, 0], dist: 0.12 },
  harness_acc:  { name: 'Ramal de alternador, marcha y compresor de A/C', after: [], mass: 0.3, ex: [-0.3, -0.1, 0.1], dir: [-1, -0.2, 0], dist: 0.12 },
  harness_sens: { name: 'Ramal de sensores (MAF, TPS, MAP, ECT, CKP, CMP)', after: [], mass: 0.3, ex: [0.2, 0.5, 0.3], dir: [0, 1, 0.3], dist: 0.12 },
  harness_front:{ name: 'Arnes frontal (electroventilador y bocinas)', after: [], mass: 0.4, ex: [-0.3, 0.4, 0.5], dir: [0, 0.6, 1], dist: 0.14 },
  harness_main: { name: 'Arnes principal del vano motor (tubo corrugado)', after: ['harness_inj', 'harness_coil', 'harness_acc', 'harness_sens'], mass: 1.2, ex: [0, 0.5, -0.1], dir: [0, 1, 0], dist: 0.14, desc: 'Corre sobre el cortafuego; ramales con conectores Weather-Pack.' },
  ecm_conn:     { name: 'Conectores de 80 pines del ECM (x2) con palanca', after: ['harness_main'], mass: 0.15, ex: [-0.2, 0.5, 0.1], dir: [0, 1, 0], dist: 0.10 },
  ecm:          { name: 'Modulo de control del motor (ECM) con aletas', after: ['ecm_conn'], mass: 0.6, ex: [-0.2, 0.1, 0.45], dir: [0, 0, 1], dist: 0.12, desc: 'Carcasa de aluminio fundido con aletas longitudinales. Ubicacion esquematica en el cortafuego (el manual no la especifica).' },
  ecm_bracket:  { name: 'Soporte del ECM (4 postes con tuercas)', after: ['ecm'], mass: 0.3, ex: [-0.2, 0.1, 0.3], dir: [0, 0, 1], dist: 0.10 },
};

// -------------------------------------------------------------------------------------------- materiales y etiquetas
function elecMaterials(M) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.7, ...o });
  const fuse = (c) => S({ color: c, metalness: 0, roughness: 0.35, transparent: true, opacity: 0.93 });
  const wire = (c) => S({ color: c, metalness: 0, roughness: 0.6 });
  return {
    cableRed: S({ color: 0xa8161d, metalness: 0, roughness: 0.55 }), cableBlack: S({ color: 0x0d0d0e, metalness: 0, roughness: 0.62 }),
    batCase: S({ color: 0x2b2e33, metalness: 0.05, roughness: 0.55 }), batTop: S({ color: 0x15171a, metalness: 0.05, roughness: 0.5 }),
    lead: S({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.3 }), copper: M.copper, tinned: S({ color: 0xb9bdc2, metalness: 0.95, roughness: 0.32 }),
    fuseRed: fuse(0xd42424), fuseBlue: fuse(0x2c63d8), fuseYellow: fuse(0xe9c61e), fuseGreen: fuse(0x2e9d40), fuseTan: fuse(0xd9d0b0),
    deck: S({ color: 0x3a3d42, metalness: 0.05, roughness: 0.6 }), relayBody: S({ color: 0x1b1c1f, metalness: 0.05, roughness: 0.45 }),
    plug: S({ color: 0x2d3035, metalness: 0.05, roughness: 0.5 }), plugGray: S({ color: 0x5c6168, metalness: 0.05, roughness: 0.5 }),
    ecmBlue: S({ color: 0x1f5db8, metalness: 0.05, roughness: 0.45 }), pyro: S({ color: 0xe8701a, metalness: 0.05, roughness: 0.4 }),
    wires: [0xd42424, 0xf0f0f0, 0x111111, 0x2c63d8, 0xe9c61e, 0x2e9d40, 0xe07820, 0x8a3fb0].map(wire),
    loom: S({ color: 0x0c0d0e, metalness: 0.05, roughness: 0.55 }),
    ecmAlu: S({ color: 0x9aa0a7, metalness: 0.78, roughness: 0.5 }),
  };
}
const tex = (w, h, draw) => canvasTexture(w, h, draw, { anisotropy: 16 }).texture;
function batteryLabel() {
  const t = tex(512, 256, (c, w, h) => {
    c.fillStyle = '#d9dade'; c.fillRect(0, 0, w, h); c.fillStyle = '#0f3b8a'; c.fillRect(0, 0, w, 62); c.fillStyle = '#fff'; c.font = 'bold 40px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('AGM  BATTERY', w / 2, 32);
    c.fillStyle = '#111'; c.font = 'bold 54px Arial'; c.fillText('GROUP 48  (H6)', w / 2, 112); c.font = 'bold 30px Arial'; c.fillText('12 V   760 CCA   70 Ah', w / 2, 160);
    c.font = '22px Arial'; c.fillStyle = '#333'; c.fillText('VRLA SEALED · START-STOP READY', w / 2, 198); c.fillStyle = '#b01a22'; c.fillRect(24, 214, 140, 28); c.fillStyle = '#fff'; c.font = 'bold 20px Arial'; c.fillText('+  POSITIVE', 94, 229);
    c.fillStyle = '#111'; c.fillRect(w - 164, 214, 140, 28); c.fillStyle = '#fff'; c.fillText('−  NEGATIVE', w - 94, 229);
  });
  return new B3.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0 });
}
const FUSE_MAP = [   // [codigo, uso (manual 2017 p.287-288), color]  3 filas x 8 columnas
  ['F4', 'COOLING FAN', 'g'], ['F13', 'STARTER', 'y'], ['F14', 'BRAKE VAC PUMP', 'b'], ['F18', 'BCM 4', 'r'], ['F22', 'ABS VALVE', 'y'], ['F30', 'WIND-SHIELD WIPER', 'b'], ['F34', 'HORN', 'b'], ['F36', 'L HIGH-BEAM', 'r'],
  ['F37', 'R HIGH-BEAM', 'r'], ['F43', 'EXH VALVE / AFM', 'r'], ['F50', 'FUEL CTRL / IGN', 'y'], ['F52', 'A/C CLUTCH', 'b'], ['F54', 'COOLANT PUMP', 'b'], ['F57', 'ECM / IGN', 'r'], ['F58', 'TCM / IGN', 'r'], ['F60', 'TCM BATT', 'y'],
  ['F61', 'MAF / O2', 'r'], ['F62', 'COILS ODD', 'y'], ['F64', 'COILS EVEN', 'y'], ['F66', 'ECM 1', 'g'], ['F67', 'ECM 2', 'g'], ['F12', 'FRONT WIPER', 'b'], ['F1', 'ABS PUMP', 'g'], ['F40', 'REAR ELEC CTR', 'y'],
];
const FUSE_COL = { r: 0xd42424, b: 0x2c63d8, y: 0xe9c61e, g: 0x2e9d40, t: 0xd9d0b0 };
function fuseLidMaterial() {
  const t = tex(768, 740, (c, w, h) => {
    c.fillStyle = '#17191c'; c.fillRect(0, 0, w, h); c.strokeStyle = '#6c727a'; c.lineWidth = 4; c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#e9ecef'; c.font = 'bold 30px Arial'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('ENGINE COMPARTMENT FUSE BLOCK', 22, 36); c.font = '17px Arial'; c.fillStyle = '#9aa0a8'; c.fillText('CAMARO 2017 · USAGE PER OWNER MANUAL p.286-289 · colour = typical amperage', 22, 66);
    const cw = (w - 44) / 8, ch = 104;
    FUSE_MAP.forEach(([code, use, col], i) => { const x = 22 + (i % 8) * cw, y = 92 + Math.floor(i / 8) * (ch + 16);
      c.fillStyle = '#' + FUSE_COL[col].toString(16).padStart(6, '0'); c.fillRect(x + 4, y, cw - 8, 20); c.fillStyle = '#111'; c.font = 'bold 18px Arial'; c.textAlign = 'center'; c.fillText(code, x + cw / 2, y + 11);
      c.fillStyle = '#e9ecef'; c.font = '14px Arial'; const words = use.split(' '); let line = '', yy = y + 38; words.forEach((wd) => { if (c.measureText ? (line + wd).length > 9 : false) { c.fillText(line, x + cw / 2, yy); yy += 16; line = wd + ' '; } else line += wd + ' '; }); c.fillText(line.trim(), x + cw / 2, yy); });
    const ry = 92 + 3 * (ch + 16) - 8; c.fillStyle = '#e9ecef'; c.font = 'bold 20px Arial'; c.textAlign = 'left'; c.fillText('RELAYS', 22, ry + 12);
    [['K2', 'RUN/CRANK'], ['K4', 'VACUUM PUMP'], ['K10', 'STARTER']].forEach(([k, u], i) => { c.fillStyle = '#2a2d33'; c.fillRect(120 + i * 210, ry - 10, 190, 44); c.fillStyle = '#e9ecef'; c.font = 'bold 18px Arial'; c.textAlign = 'center'; c.fillText(k + '  ' + u, 120 + i * 210 + 95, ry + 13); });
  });
  return new B3.MeshStandardMaterial({ map: t, roughness: 0.5, metalness: 0.0 });
}
function ecmLabel() {
  const t = tex(384, 224, (c, w, h) => { c.fillStyle = '#d6d8dc'; c.fillRect(0, 0, w, h); c.fillStyle = '#10151c'; c.font = 'bold 34px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ENGINE CONTROL', w / 2, 36); c.fillText('MODULE', w / 2, 76); c.font = 'bold 28px Arial'; c.fillText('2.0L LTG  TURBO', w / 2, 128); c.font = '20px Arial'; c.fillStyle = '#333'; c.fillText('12 V · 2 x 80-PIN', w / 2, 168); c.fillStyle = '#10151c'; for (let i = 0; i < 28; i++) c.fillRect(30 + i * 11.5, 188, (i % 3 ? 4 : 7), 26); });
  return new B3.MeshStandardMaterial({ map: t, roughness: 0.6 });
}

// -------------------------------------------------------------------------------------------- utilidades
const loom = (pts, r, o = {}) => corrTube(pts, r, { rib: Math.max(o.rib ?? 0.011, 0.0095), amp: 0.11, rseg: o.rseg ?? 7, tseg: o.tseg });
/** conector estanco tipo Weather-Pack/Delphi: carcasa + pestaña de bloqueo + sellos; eje = 'x' | 'y' | 'z' (direccion de acoplamiento), signo s */
function plug(x, y, z, axis, s, X, big = false) {
  const k = big ? 1.35 : 1, items = [];
  const body = G.at(rbox(0.020 * k, 0.014 * k, 0.024 * k, 0.003), [0, 0, 0]), tab = G.at(G.box(0.008 * k, 0.003, 0.012 * k), [0, 0.0085 * k, 0.002]), seal = G.at(G.cyl(0.0042 * k, 0.0042 * k, 0.008, 7, 'z'), [-0.004 * k, 0, -0.016 * k]), seal2 = G.at(G.cyl(0.0042 * k, 0.0042 * k, 0.008, 7, 'z'), [0.004 * k, 0, -0.016 * k]);
  const lst = [it(body, X.plug), it(tab, X.plugGray), it(seal, X.cableBlack), it(seal2, X.cableBlack)];
  const rot = axis === 'x' ? [0, s > 0 ? -PI / 2 : PI / 2, 0] : axis === 'y' ? [s > 0 ? PI / 2 : -PI / 2, 0, 0] : [0, s > 0 ? PI : 0, 0];     // la cola de cables (local -z) apunta a axis*s
  lst.forEach((q) => items.push(it(G.at(q.g, [x, y, z], rot), q.m)));
  return items;
}
/** manojo de cables de colores (n) entre dos puntos con ligera dispersion */
function wireTails(a, b, n, X, r = 0.0012) {
  const items = []; for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.0026; const mid = [(a[0] + b[0]) / 2 + o, (a[1] + b[1]) / 2 + o * 0.6, (a[2] + b[2]) / 2 - o * 0.4];
    items.push(it(G.tube([[a[0] + o * 0.3, a[1], a[2]], mid, [b[0] + o, b[1], b[2] + o * 0.5]], r, 8, 5), X.wires[i % X.wires.length])); }
  return items;
}
/** abrazadera/clip de plastico para el arnes */
const clip = (p, w = 0.016) => G.at(rbox(w, 0.010, 0.012, 0.0025), p);

// -------------------------------------------------------------------------------------------- bateria y cables
function buildBatteryTray(X, M) {
  const B = L.BATTERY, y = B.cy - B.H / 2 - 0.003, items = [];
  items.push(it(G.at(rbox(B.L + 0.020, 0.005, B.W + 0.020, 0.002), [B.cx, y, B.cz]), M.coatedMetal));
  [-1, 1].forEach((s) => { items.push(it(G.at(rbox(B.L + 0.020, 0.030, 0.004, 0.0015), [B.cx, y + 0.014, B.cz + s * (B.W / 2 + 0.010)]), M.coatedMetal)); items.push(it(G.at(rbox(0.004, 0.030, B.W + 0.020, 0.0015), [B.cx + s * (B.L / 2 + 0.010), y + 0.014, B.cz]), M.coatedMetal)); });
  items.push(it(G.at(rbox(0.060, 0.004, 0.030, 0.0015), [B.cx + 0.16, y - 0.0005, B.cz - 0.06]), M.coatedMetal));
  // brida de masa con perno M8 sobre la salpicadera interior
  items.push(it(G.at(rbox(0.004, 0.056, 0.046, 0.0015), [-0.690, 0.600, 1.745]), M.coatedMetal)); items.push(it(hexX(0.013, 0.006, -0.6845, 0.600, 1.745), M.zinc));
  return G.mergeMats(items);
}
function buildBattery(X, M) {
  const B = L.BATTERY, top = B.cy + B.H / 2, items = [];
  items.push(it(G.at(rbox(B.L, B.H - 0.014, B.W, 0.007), [B.cx, B.cy - 0.007, B.cz]), X.batCase));
  items.push(it(G.at(rbox(B.L - 0.002, 0.016, B.W - 0.002, 0.005), [B.cx, top - 0.008, B.cz]), X.batTop));
  [0.35, 0.65].forEach((k) => items.push(it(G.at(rbox(B.L + 0.003, 0.004, B.W + 0.003, 0.002), [B.cx, B.cy - B.H / 2 + B.H * k, B.cz]), X.batCase)));
  // etiqueta de especificaciones (cara frontal, +Z) con texto nitido
  const lab = G.at(new B3.PlaneGeometry(0.17, 0.085), [B.cx, B.cy - 0.012, B.cz + B.W / 2 + 0.0006]); items.push(it(lab, X.label));
  // bornes de plomo (cono) y marcas +/-
  const post = G.lathe([[0.0, 0], [0.0120, 0], [0.0108, 0.006], [0.0088, 0.017], [0.0079, 0.0245], [0.0, 0.0255]], 24, 'y');
  [[1, 'pos'], [-1, 'neg']].forEach(([s]) => { items.push(it(G.at(post.clone(), [B.cx + s * 0.085, top, B.cz + 0.058]), X.lead)); items.push(it(cy(0.0148, 0.003, B.cx + s * 0.085, top + 0.0015, B.cz + 0.058, 24), X.lead)); });
  const plusBar = (x, z, col) => [it(G.at(G.box(0.012, 0.0006, 0.0028), [x, top + 0.0003, z]), col), it(G.at(G.box(0.0028, 0.0006, 0.012), [x, top + 0.0003, z]), col)];
  plusBar(B.cx + 0.085, B.cz + 0.030, X.cableRed).forEach((q) => items.push(q)); items.push(it(G.at(G.box(0.012, 0.0006, 0.0028), [B.cx - 0.085, top + 0.0003, B.cz + 0.030]), X.cableBlack));
  // asa abatible (2 bisagras + arco)
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.012, 0.008, 0.016, 0.002), [B.cx + s * 0.070, top + 0.002, B.cz - 0.005]), X.batTop)));
  items.push(it(G.tube([[B.cx - 0.070, top + 0.006, B.cz - 0.005], [B.cx - 0.060, top + 0.026, B.cz - 0.005], [B.cx + 0.060, top + 0.026, B.cz - 0.005], [B.cx + 0.070, top + 0.006, B.cz - 0.005]], 0.0045, 28, 8), X.batCase));
  // respiradero lateral
  items.push(it(cx(0.0055, 0.016, B.cx + B.L / 2 + 0.005, top - 0.040, B.cz - 0.050, 10), X.batTop));
  return G.mergeMats(items);
}
function buildBattClamp(X, M) {
  const B = L.BATTERY, top = B.cy + B.H / 2, items = [], zc = B.cz - 0.058;
  items.push(it(G.at(rbox(B.L + 0.030, 0.006, 0.022, 0.002), [B.cx, top + 0.027, zc]), M.coatedMetal));                           // sobre el asa abatida
  [-1, 1].forEach((s) => { const x = B.cx + s * (B.L / 2 + 0.010); items.push(it(G.rod([x, top + 0.030, zc], [x, B.cy - B.H / 2 + 0.004, zc], 0.0035, 8), M.zinc)); items.push(it(hexY(0.013, 0.008, x, top + 0.0345, zc), M.zinc)); items.push(it(G.at(G.cyl(0.011, 0.011, 0.0015, 14, 'y'), [x, top + 0.0305, zc]), M.zinc)); });
  items.push(it(G.at(rbox(0.036, 0.0035, 0.016, 0.001), [B.cx + B.L / 2 - 0.045, top + 0.0215, zc]), M.coatedMetal));
  return G.mergeMats(items);
}
function buildCableNeg(X, M) {
  const B = L.BATTERY, top = B.cy + B.H / 2, x0 = B.cx - 0.085, z0 = B.cz + 0.058, items = [];
  items.push(it(G.at(G.torus(0.0125, 0.0045, 6, 18, 'y'), [x0, top + 0.014, z0]), X.tinned)); items.push(it(cy(0.0118, 0.016, x0, top + 0.014, z0, 18), X.tinned)); items.push(it(hexY(0.011, 0.006, x0, top + 0.026, z0), M.zinc));
  items.push(it(corrTube([[x0, top + 0.014, z0 - 0.002], [x0 - 0.018, top + 0.040, z0 - 0.012], [-0.665, 0.700, 1.772], [-0.684, 0.605, 1.746]], 0.0058, { rib: 0.0034, amp: 0.20, rseg: 8 }), X.tinned));
  items.push(it(G.at(G.torus(0.0092, 0.0036, 6, 14, 'x'), [-0.6865, 0.600, 1.745]), X.tinned));
  // tierra del motor: malla desde el bloque hasta la bandeja del cortafuego
  items.push(it(corrTube([[-0.118, 0.560, 1.190], [-0.140, 0.520, 1.150], [-0.260, 0.470, 1.120], [-0.380, 0.470, 1.060]], 0.0062, { rib: 0.0034, amp: 0.20, rseg: 8 }), X.tinned));
  [[-0.118, 0.560, 1.190], [-0.380, 0.470, 1.058]].forEach((p) => { items.push(it(G.at(G.torus(0.0096, 0.0036, 6, 14, 'z'), p), X.tinned)); items.push(it(G.at(G.hex(0.0125, 0.005, 'z'), [p[0], p[1], p[2] + 0.004]), M.zinc)); });
  return G.mergeMats(items);
}
function buildCablePos(X, M) {
  const B = L.BATTERY, top = B.cy + B.H / 2, x0 = B.cx + 0.085, z0 = B.cz + 0.058, items = [], U = L.UEC;
  // terminal de seguridad pirotecnico: abrazadera de aluminio + cartucho naranja + conector de 2 vias
  items.push(it(cy(0.0185, 0.034, x0, top + 0.017, z0, 24), M.aluCast)); items.push(it(hexY(0.012, 0.006, x0, top + 0.037, z0), M.zinc));
  items.push(it(cx(0.0105, 0.044, x0 + 0.034, top + 0.014, z0 + 0.002, 16), X.pyro)); items.push(it(G.at(rbox(0.016, 0.014, 0.020, 0.003), [x0 + 0.060, top + 0.014, z0 + 0.002]), X.plug));
  items.push(it(G.at(rbox(0.026, 0.008, 0.020, 0.002), [x0, top + 0.036, z0 + 0.0]), M.aluCast));
  items.push(it(G.tube([[x0, top + 0.036, z0 + 0.004], [x0 - 0.002, top + 0.052, z0 - 0.010], [x0 - 0.010, top + 0.050, B.cz - 0.070], [-0.462, 0.742, 1.700], [-0.500, 0.704, 1.652]], 0.0078, 44, 10), X.cableRed));
  // borne principal (B+) del centro electrico con capuchon rojo y segundo cable a la marcha
  const sx = U.cx + 0.055, sy = U.cy + 0.0375, sz = U.cz + 0.080;
  items.push(it(cy(0.0105, 0.020, sx, sy + 0.010, sz, 14), X.cableRed)); items.push(it(hexY(0.015, 0.006, sx, sy + 0.021, sz), M.zinc));
  items.push(it(G.tube([[U.cx - 0.020, U.cy + 0.030, U.cz + 0.0825], [-0.585, 0.640, 1.530], [-0.500, 0.580, 1.535], [-0.400, 0.540, 1.480], [-0.300, 0.540, 1.400], [-0.255, 0.545, 1.325], [-0.200, 0.505, 1.292], [-0.185, 0.492, 1.285]], 0.0078, 70, 10), X.cableRed));
  items.push(it(G.at(G.sphere(0.0092, 10, 8), [-0.185, 0.492, 1.285]), X.cableRed));
  [[-0.46, 0.742, 1.70], [-0.585, 0.64, 1.53], [-0.30, 0.54, 1.40]].forEach((p) => items.push(it(clip(p), X.plug)));
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- centro electrico
function buildUec(X, M) {
  const U = L.UEC, y0 = U.cy - 0.0375, items = [];
  const ring = polyShape([[-U.w / 2, -U.d / 2], [U.w / 2, -U.d / 2], [U.w / 2, U.d / 2], [-U.w / 2, U.d / 2]], [{ rect: [0, 0, U.w - 0.012, U.d - 0.012, 0.004] }]);
  items.push(it(plate(ring, 0.050, 'xz', [U.cx, y0 + 0.050, U.cz]), M.plasticBlack));                                                          // paredes (hueco)
  items.push(it(G.at(rbox(U.w, 0.006, U.d, 0.002), [U.cx, y0 + 0.003, U.cz]), M.plasticBlack));                                              // piso
  items.push(it(G.at(rbox(U.w - 0.014, 0.004, U.d - 0.014, 0.001), [U.cx, y0 + 0.0185, U.cz]), X.deck));                                    // placa de distribucion
  // barras de cobre bajo los fusibles y ranuras
  [-0.030, 0.0, 0.030].forEach((dz) => items.push(it(G.at(G.box(U.w - 0.026, 0.0016, 0.007), [U.cx, y0 + 0.0212, U.cz + dz - 0.014]), M.copper)));
  const slots = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) slots.push(G.at(G.box(0.0132, 0.0016, 0.0050), [U.cx - 0.0602 + c * 0.0172, y0 + 0.0212, U.cz + (r - 1) * 0.030]));
  items.push(it(G.merge(slots), M.rubber));
  // fusibles/relevadores "libres" no incluidos: aqui solo la caja. Seguros laterales, bisagras, B+ y conector de salida
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.006, 0.024, 0.026, 0.0015), [U.cx + s * (U.w / 2 + 0.003), U.cy + 0.002, U.cz + 0.040]), M.plasticGray)));
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.026, 0.012, 0.010, 0.002), [U.cx + s * 0.050, y0 + 0.056, U.cz - U.d / 2 - 0.002]), M.plasticGray)));        // bisagras traseras
  items.push(it(G.at(rbox(0.030, 0.014, 0.020, 0.002), [U.cx + 0.055, y0 + 0.012, U.cz + U.d / 2 + 0.010]), X.plug));
  // orejas de montaje
  [-1, 1].forEach((s) => { items.push(it(G.at(rbox(0.020, 0.004, 0.030, 0.0015), [U.cx + s * (U.w / 2 + 0.011), y0 + 0.004, U.cz - 0.045]), M.coatedMetal)); items.push(it(hexY(0.011, 0.005, U.cx + s * (U.w / 2 + 0.011), y0 + 0.0065, U.cz - 0.045), M.zinc)); });
  // conectores de salida (3 enchufes en la cara frontal -> arnes frontal)
  [-0.050, 0.0].forEach((dx) => items.push(...plug(U.cx + dx, y0 + 0.020, U.cz + U.d / 2 + 0.008, 'z', 1, X, true)));
  return G.mergeMats(items);
}
function buildUecCover(X, M) {
  const U = L.UEC, y = U.cy + 0.0375 + 0.008, items = [];
  items.push(it(G.at(rbox(U.w + 0.004, 0.016, U.d + 0.004, 0.003), [U.cx, y, U.cz]), M.plasticBlack));
  items.push(it(G.at(new B3.PlaneGeometry(U.w - 0.016, U.d - 0.016), [U.cx, y + 0.0083, U.cz], [-PI / 2, 0, 0]), X.lid));
  items.push(it(G.at(rbox(0.030, 0.012, 0.012, 0.002), [U.cx, y + 0.002, U.cz + U.d / 2 + 0.004]), M.plasticGray));                          // lengueta de apertura (clip frontal)
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.010, 0.008, 0.012, 0.002), [U.cx + s * 0.050, y - 0.002, U.cz - U.d / 2 - 0.004]), M.plasticGray)));
  return G.mergeMats(items);
}
function buildFuses(X, M) {
  const U = L.UEC, y0 = U.cy - 0.0375 + 0.0212, items = [], mat = { r: X.fuseRed, b: X.fuseBlue, y: X.fuseYellow, g: X.fuseGreen, t: X.fuseTan };
  FUSE_MAP.forEach(([, , col], i) => { const c = i % 8, r = Math.floor(i / 8), x = U.cx - 0.0602 + c * 0.0172, z = U.cz + (r - 1) * 0.030;
    items.push(it(G.at(rbox(0.0112, 0.0163, 0.0036, 0.0008), [x, y0 + 0.0085, z]), mat[col])); items.push(it(G.at(G.box(0.0084, 0.0042, 0.0009), [x, y0 + 0.0162, z + 0.0004]), M.rubber));
    items.push(it(G.at(G.box(0.0014, 0.0050, 0.0012), [x - 0.0030, y0 + 0.0012, z]), X.tinned)); items.push(it(G.at(G.box(0.0014, 0.0050, 0.0012), [x + 0.0030, y0 + 0.0012, z]), X.tinned)); });
  return G.mergeMats(items);
}
function buildRelays(X, M) {
  const U = L.UEC, y0 = U.cy - 0.0375 + 0.0212, items = [], zr = U.cz - 0.062;
  [-0.050, 0.0, 0.050].forEach((dx, i) => { const x = U.cx + dx;
    items.push(it(G.at(rbox(0.028, 0.030, 0.026, 0.003), [x, y0 + 0.0155, zr]), X.relayBody)); items.push(it(G.at(G.box(0.019, 0.0006, 0.016), [x, y0 + 0.0306, zr]), X.fuseTan));
    items.push(it(G.at(G.box(0.0020, 0.006, 0.0012), [x - 0.008, y0 + 0.002, zr - 0.012]), M.brass)); items.push(it(G.at(G.box(0.0020, 0.006, 0.0012), [x + 0.008, y0 + 0.002, zr - 0.012]), M.brass));
    items.push(it(G.at(G.box(0.0020, 0.006, 0.0012), [x - 0.008, y0 + 0.002, zr + 0.012]), M.brass)); items.push(it(G.at(G.box(0.0020, 0.006, 0.0012), [x + 0.008, y0 + 0.002, zr + 0.012]), M.brass));
    items.push(it(G.at(G.box(0.0050, 0.0006, 0.017), [x, y0 + 0.0310, zr]), i === 2 ? X.fuseRed : (i === 1 ? X.fuseBlue : X.fuseGreen))); });
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- ECM
function buildEcm(X, M) {
  const E = L.ECM, zc = FWZ + 0.0075 + 0.012 + 0.026 + 0.0225, items = [];
  items.push(it(G.at(rbox(E.w, E.h, 0.045, 0.006), [E.cx, E.cy, zc]), X.ecmAlu));
  const zf = zc + 0.0225;
  for (let i = 0; i < 15; i++) items.push(it(G.at(rbox(0.0035, E.h - 0.020, 0.012, 0.001), [E.cx - 0.0735 + i * 0.0105, E.cy, zf + 0.006]), X.ecmAlu));                  // aletas longitudinales
  items.push(it(G.at(rbox(E.w + 0.016, 0.006, 0.006, 0.002), [E.cx, E.cy + E.h / 2 - 0.004, zf - 0.002]), X.ecmAlu)); items.push(it(G.at(rbox(E.w + 0.016, 0.006, 0.006, 0.002), [E.cx, E.cy - E.h / 2 + 0.004, zf - 0.002]), X.ecmAlu));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { items.push(it(G.at(rbox(0.022, 0.022, 0.006, 0.002), [E.cx + a * (E.w / 2 + 0.005), E.cy + b * (E.h * 0.40), zc - 0.0165]), X.ecmAlu)); items.push(it(cz(0.0045, 0.002, E.cx + a * (E.w / 2 + 0.005), E.cy + b * E.h * 0.40, zc - 0.0185, 10), M.rubber)); });
  items.push(it(G.at(new B3.PlaneGeometry(0.092, 0.054), [E.cx, E.cy - 0.012, zf + 0.0124]), X.ecmLbl));
  // bases (headers) de los 2 conectores de 80 pines (cara superior)
  [-1, 1].forEach((s) => { items.push(it(G.at(rbox(0.074, 0.008, 0.038, 0.002), [E.cx + s * 0.046, E.cy + E.h / 2 + 0.003, zc]), s < 0 ? X.plug : X.ecmBlue)); });
  return G.mergeMats(items);
}
function buildEcmConn(X, M) {
  const E = L.ECM, zc = FWZ + 0.0075 + 0.012 + 0.026 + 0.0225, ty = E.cy + E.h / 2 + 0.007, items = [];
  [-1, 1].forEach((s) => {
    const x = E.cx + s * 0.046, col = s < 0 ? X.plug : X.ecmBlue;
    items.push(it(G.at(rbox(0.070, 0.032, 0.036, 0.004), [x, ty + 0.016, zc]), col));                                                       // carcasa del conector (80 pines)
    items.push(it(G.at(rbox(0.074, 0.005, 0.012, 0.002), [x, ty + 0.034, zc + 0.004]), s < 0 ? X.ecmBlue : X.plug));                         // palanca de bloqueo (azul/negra)
    [-1, 1].forEach((q) => items.push(it(cz(0.0035, 0.008, x + q * 0.034, ty + 0.034, zc + 0.012, 8), M.zinc)));
    for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) items.push(it(G.at(G.box(0.0042, 0.0006, 0.0042), [x - 0.0306 + c * 0.0068, ty + 0.0328, zc - 0.010 + r * 0.0066]), M.brass));       // 40 cavidades visibles por conector (80 en total)
    items.push(...wireTails([x, ty + 0.032, zc], [E.cx + s * 0.018, ty + 0.074, zc], 8, X));
  });
  return G.mergeMats(items);
}
function buildEcmBracket(X, M) {
  const E = L.ECM, z = FWZ + 0.0075 + 0.012, items = [];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const x = E.cx + a * (E.w / 2 + 0.005), y = E.cy + b * E.h * 0.40; items.push(it(cz(0.0075, 0.026, x, y, z + 0.013, 12), M.coatedMetal)); items.push(it(G.at(G.hex(0.011, 0.005, 'z'), [x, y, z + 0.0285]), M.zinc)); });
  items.push(it(G.at(rbox(E.w + 0.040, 0.008, 0.003, 0.0015), [E.cx, E.cy - E.h / 2 - 0.008, z + 0.002]), M.coatedMetal));
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- arnes
const ZI = [1.5025, 1.4075, 1.3125, 1.2175];                          // centros de cilindro del motor (camaro_engine_3d)
const J1 = [0.060, 0.865, 1.140];
function buildHarnessMain(X, M) {
  const items = [], E = L.ECM, zc = FWZ + 0.0075 + 0.012 + 0.026 + 0.0225, st = [E.cx, E.cy + E.h / 2 + 0.082, zc];
  const trunk = [st, [-0.462, 0.835, 1.100], [-0.350, 0.862, 1.085], [-0.200, 0.868, 1.100], [-0.050, 0.866, 1.130], J1];
  items.push(it(loom(trunk, 0.0125, { rib: 0.0072 }), X.loom));
  items.push(it(loom([[-0.200, 0.868, 1.100], [-0.120, 0.836, 1.072], [-0.080, 0.800, 1.046]], 0.0095), X.loom));                              // al pasamuros del cortafuego (hacia la cabina)
  items.push(it(loom([J1, [0.280, 0.900, 1.100], [0.450, 0.900, 1.088], [0.555, 0.880, 1.076], [0.563, 0.770, 1.085], [0.563, 0.718, 1.095]], 0.0085), X.loom));          // ramal al modulo ABS
  items.push(...plug(0.563, 0.708, 1.095, 'y', 1, X, true));
  items.push(...wireTails([-0.080, 0.800, 1.046], [-0.080, 0.800, 1.028], 6, X, 0.0015));
  [[-0.46, 0.84, 1.10], [-0.30, 0.866, 1.09], [-0.12, 0.867, 1.115], [0.20, 0.90, 1.105], [0.50, 0.89, 1.082]].forEach((p) => items.push(it(clip([p[0], p[1] - 0.012, p[2] - 0.014], 0.014), X.plug)));
  return G.mergeMats(items);
}
function buildHarnessInj(X, M) {
  const items = [], rail = [J1, [0.115, 0.805, 1.170], [0.136, 0.742, 1.196], [0.140, 0.722, 1.240], [0.140, 0.722, 1.340], [0.140, 0.722, 1.440], [0.140, 0.722, 1.512]];
  items.push(it(loom(rail, 0.0078, { rib: 0.0058 }), X.loom));
  ZI.forEach((z) => { items.push(it(G.tube([[0.140, 0.718, z], [0.134, 0.706, z], [0.130, 0.698, z]], 0.0042, 8, 5), X.cableBlack)); items.push(...plug(0.133, 0.698, z, 'x', 1, X)); });
  return G.mergeMats(items);
}
function buildHarnessCoil(X, M) {
  const items = [], pts = [[0.040, 0.862, 1.140], [0.055, 0.878, 1.190], [0.052, 0.886, 1.300], [0.052, 0.886, 1.420], [0.052, 0.886, 1.520]];
  items.push(it(loom(pts, 0.0072, { rib: 0.0056 }), X.loom));
  ZI.forEach((z) => { items.push(it(G.tube([[0.052, 0.886, z], [0.045, 0.886, z]], 0.0040, 6, 5), X.cableBlack)); items.push(...plug(0.0385, 0.883, z, 'x', 1, X)); });
  return G.mergeMats(items);
}
function buildHarnessAcc(X, M) {
  const items = [];
  // alternador (+X) desde el final del ramal de inyectores
  items.push(it(loom([[0.140, 0.722, 1.505], [0.170, 0.660, 1.505], [0.205, 0.640, 1.494], [0.222, 0.652, 1.492]], 0.0072, { rib: 0.0056 }), X.loom)); items.push(...plug(0.225, 0.648, 1.489, 'y', 1, X));
  // marcha y compresor de A/C (-X) por el costado del motor
  items.push(it(loom([[-0.350, 0.862, 1.085], [-0.385, 0.780, 1.100], [-0.360, 0.640, 1.140], [-0.300, 0.510, 1.205], [-0.215, 0.452, 1.248]], 0.0095), X.loom)); items.push(...plug(-0.185, 0.448, 1.250, 'x', -1, X));
  items.push(it(loom([[-0.300, 0.510, 1.205], [-0.292, 0.445, 1.300], [-0.285, 0.405, 1.400], [-0.255, 0.392, 1.500], [-0.170, 0.405, 1.522], [-0.135, 0.410, 1.522]], 0.0078, { rib: 0.0058 }), X.loom)); items.push(...plug(-0.128, 0.410, 1.520, 'x', -1, X));
  [[-0.385, 0.78, 1.10], [-0.30, 0.51, 1.205], [-0.285, 0.405, 1.40]].forEach((p) => items.push(it(clip([p[0] + 0.012, p[1], p[2]], 0.012), X.plug)));
  return G.mergeMats(items);
}
function buildHarnessSens(X, M) {
  const items = [];
  const sensor = (x, y, z, r = 0.0075, h = 0.030, ax = 'y') => items.push(it(ax === 'y' ? cy(r, h, x, y, z, 12) : ax === 'x' ? cx(r, h, x, y, z, 12) : cz(r, h, x, y, z, 12), X.cableBlack));
  // TPS/cuerpo de aceleracion y MAF
  items.push(it(loom([[0.140, 0.722, 1.512], [0.185, 0.745, 1.560], [0.250, 0.748, 1.590], [0.274, 0.745, 1.592]], 0.0062, { rib: 0.0052 }), X.loom)); items.push(...plug(0.286, 0.745, 1.592, 'x', -1, X));
  items.push(it(loom([[0.250, 0.748, 1.590], [0.285, 0.790, 1.660], [0.287, 0.835, 1.722], [0.286, 0.840, 1.730]], 0.0062, { rib: 0.0052 }), X.loom)); items.push(...plug(0.285, 0.842, 1.741, 'y', 1, X));
  // MAP (sensor + conector en el multiple)
  items.push(it(loom([[0.140, 0.722, 1.508], [0.160, 0.760, 1.532], [0.168, 0.780, 1.541]], 0.0052, { rib: 0.0050 }), X.loom)); sensor(0.170, 0.790, 1.541, 0.0085, 0.020); items.push(...plug(0.170, 0.806, 1.541, 'y', 1, X));
  // CKP (parte baja trasera del bloque, +X)
  items.push(it(loom([[0.136, 0.742, 1.196], [0.150, 0.620, 1.190], [0.142, 0.520, 1.186], [0.126, 0.440, 1.186]], 0.0058, { rib: 0.0052 }), X.loom)); sensor(0.118, 0.425, 1.186, 0.0075, 0.030, 'y'); items.push(...plug(0.118, 0.447, 1.186, 'y', 1, X));
  // CMP (tapa de valvulas, -X trasero) y ECT (carcasa del termostato)
  items.push(it(loom([[-0.050, 0.866, 1.132], [-0.100, 0.866, 1.200], [-0.114, 0.864, 1.300], [-0.114, 0.862, 1.450], [-0.100, 0.858, 1.600], [-0.066, 0.842, 1.690]], 0.0068, { rib: 0.0056 }), X.loom)); sensor(-0.052, 0.842, 1.703, 0.0075, 0.020, 'y'); items.push(...plug(-0.052, 0.858, 1.703, 'y', 1, X));
  items.push(it(loom([[-0.100, 0.864, 1.205], [-0.092, 0.846, 1.192]], 0.0048, { rib: 0.0048 }), X.loom)); sensor(-0.082, 0.828, 1.190, 0.0075, 0.024, 'y'); items.push(...plug(-0.082, 0.842, 1.190, 'y', 1, X));
  [[-0.114, 0.852, 1.30], [-0.114, 0.852, 1.45]].forEach((p) => items.push(it(clip(p, 0.012), X.plug)));
  return G.mergeMats(items);
}
function buildHarnessFront(X, M) {
  const U = L.UEC, items = [], zf = U.cz + U.d / 2 + 0.008;
  items.push(it(loom([[U.cx, U.cy - 0.017, zf + 0.012], [-0.560, 0.690, 1.640], [-0.470, 0.720, 1.690], [-0.330, 0.752, 1.705], [-0.150, 0.745, 1.716], [0.0, 0.725, 1.725]], 0.0105, { rib: 0.0070 }), X.loom)); items.push(...plug(0.0, 0.704, 1.725, 'y', 1, X, true));
  items.push(it(loom([[-0.560, 0.690, 1.640], [-0.600, 0.745, 1.790], [-0.520, 0.790, 1.905], [-0.450, 0.800, 1.915]], 0.0070, { rib: 0.0056 }), X.loom)); items.push(...plug(-0.4335, 0.800, 1.915, 'x', -1, X));
  items.push(it(loom([[-0.520, 0.790, 1.905], [-0.300, 0.828, 1.935], [0.0, 0.832, 1.938], [0.300, 0.828, 1.935], [0.480, 0.805, 1.918]], 0.0070, { rib: 0.0056 }), X.loom)); items.push(...plug(0.5015, 0.800, 1.915, 'x', -1, X));
  [[-0.56, 0.70, 1.65], [-0.33, 0.74, 1.705], [-0.60, 0.77, 1.85], [-0.2, 0.83, 1.936], [0.2, 0.83, 1.936]].forEach((p) => items.push(it(clip(p, 0.014), X.plug)));
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- sistema
export class ElecSystem extends PartSystem {
  constructor(reg) {
    super(reg, 'elec', ELEC_DEFS, 'Sistema electrico');
    const M = this.M, X = this.X = elecMaterials(M); X.label = batteryLabel(); X.lid = fuseLidMaterial(); X.ecmLbl = ecmLabel();
    const a = (id, g) => this.add(id, g);
    a('batt_tray', buildBatteryTray(X, M)); a('battery', buildBattery(X, M)); a('batt_clamp', buildBattClamp(X, M)); a('cable_neg', buildCableNeg(X, M)); a('cable_pos', buildCablePos(X, M));
    a('uec', buildUec(X, M)); a('uec_cover', buildUecCover(X, M)); a('fuses', buildFuses(X, M)); a('relays', buildRelays(X, M));
    a('ecm', buildEcm(X, M)); a('ecm_conn', buildEcmConn(X, M)); a('ecm_bracket', buildEcmBracket(X, M));
    a('harness_main', buildHarnessMain(X, M)); a('harness_inj', buildHarnessInj(X, M)); a('harness_coil', buildHarnessCoil(X, M)); a('harness_acc', buildHarnessAcc(X, M)); a('harness_sens', buildHarnessSens(X, M)); a('harness_front', buildHarnessFront(X, M));
  }
  effects() {
    const h = (id) => this.has(id), base = super.effects();
    const power = h('battery') && h('cable_pos') && h('cable_neg') && h('uec') && h('fuses') && h('harness_main');
    const ecmOk = h('ecm') && h('ecm_conn') && h('harness_main') && h('ecm_bracket');
    const noFuel = !h('relays') || !h('harness_inj');
    const noSpark = !h('harness_coil');
    const noCharge = !h('harness_acc');
    const limp = !h('harness_sens');
    return { ...base, dead: !power, cannotRun: !power || !ecmOk || noFuel || noSpark, noCharge, noStart: noCharge || !power, limp, fanDead: !power || !h('harness_front') || !h('fuses'), hornDead: !power || !h('harness_front'),
      batteryMissing: !h('battery'), fuseCoverOpen: !h('uec_cover'), ecmMissing: !h('ecm'), noFuel, noSpark };
  }
}
