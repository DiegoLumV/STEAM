// =====================================================================================
// camaro_lamps_3d.mjs - Faros y calaveras del Camaro 1LS 2017 con SISTEMA INTERNO REAL (piezas desmontables)
//
//  FARO DELANTERO (cada lado):  lente exterior (pieza propia, sacada del GLB, transparente) · carcasa de ABS con orejas, adaptadores de
//    nivelacion, respiradero y sello · bisel interior con acento cromado · modulo PROYECTOR de luz baja (reflector elipsoidal, barril,
//    lente asferica, pantalla de corte, aro de retencion, soportes) con foco halogeno tipo H7 · modulo de luz ALTA (reflector parabolico)
//    con su foco · guia de luz LED de la luz de dia (DRL, forma de J) con tira de LEDs · compartimento de direccional (reflector + lente
//    ambar) con foco WY21W · conector y cable.
//  CALAVERA TRASERA (cada lado): lente roja translucida (del GLB) · carcasa con tres copas reflectoras · focos W5W (posicion), W21W
//    (freno/direccional) y W21W (reversa) · conector. (Manual 2017: foco de posicion W5W, freno/direccional W21W, reversa W21W.)
//
//  FUNCIONAMIENTO (como un juego real): cada funcion (baja, alta, DRL, direccional, posicion, freno, reversa) solo se enciende si la pieza
//  que la produce esta instalada (foco, modulo, conector) y hay energia. Los focos incandescentes tienen calentamiento/enfriamiento del
//  filamento (el LED es instantaneo); la luz real sale del proyector: un SpotLight por faro colocado en la salida del proyector, con
//  patron de piso (corte de baja asimetrico, alcance de las altas) en lugar de un cono volumetrico en el aire.
// =====================================================================================
/* global B3 */
import { G, notify, extractGlbComponents, maskGlbPred, mirrorGeoX } from './camaro_parts_common.mjs';
import { PartSystem } from './camaro_parts_generic.mjs';
import { rbox, plate, polyShape } from './camaro_geo_extra.mjs';

const PI = Math.PI, V = (x, y, z) => new B3.Vector3(x, y, z), it = (g, m) => ({ g, m });
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ------------------------------------------------------------------ marcos locales (medidos sobre el GLB)
//   frente: X a lo largo del lente (hacia afuera/atras), Y arriba, Z normal exterior (afuera/adelante). Interior = z negativo.
//   trasero: Z apunta HACIA ADENTRO del auto (interior = z positivo).
export const LF = { O: V(0.41, 0, 2.18), X: V(0.829, 0, -0.559), Y: V(0, 1, 0), Z: V(0.559, 0, 0.829), len: 0.4826, y0: 0.700, y1: 0.810, yc: 0.755 };
export const LR = { O: V(0.313, 0, -2.273), X: V(0.875, 0, 0.485), Y: V(0, 1, 0), Z: V(-0.485, 0, 0.875), len: 0.552, y0: 0.832, y1: 0.951, yc: 0.8915 };
const frameM = (F) => { const m = new B3.Matrix4().makeBasis(F.X, F.Y, F.Z); m.setPosition(F.O); return m; };
const toLocalDir = (F, d) => V(d.dot(F.X), d.dot(F.Y), d.dot(F.Z));
/** eje de la luz baja/alta en marco local: hacia adelante (+Z mundo) con 9 grados hacia afuera */
const PROJ_DIR = toLocalDir(LF, V(Math.sin(9 * PI / 180), -0.012, Math.cos(9 * PI / 180)).normalize()).normalize();
const PROJ_F = V(0.325, 0.757, -0.012), HI_F = V(0.198, 0.757, -0.012), TURN_F = V(0.060, 0.757, -0.014);

// ------------------------------------------------------------------ utilidades de geometria
/** coloca una geometria cuyo eje es +Z en 'pos' apuntando a 'dir' (marco local) */
function along(g, pos, dir, roll = 0) {
  const z = dir.clone().normalize(), up = Math.abs(z.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0), x = up.clone().cross(z).normalize(), y = z.clone().cross(x);
  const m = new B3.Matrix4().makeBasis(x, y, z); if (roll) m.multiply(new B3.Matrix4().makeRotationZ(roll)); m.setPosition(pos); g.applyMatrix4(m); return g;
}
const lathZ = (prof, seg = 28) => G.lathe(prof, seg, 'z');
const cylZ = (r, h, seg = 20, open = false) => G.cyl(r, r, h, seg, 'z', open);
/** une, transforma al marco del vehiculo y (opcional) espeja al lado derecho */
function fin(items, F, side) {
  const out = G.mergeMats(items); out.geometry.applyMatrix4(frameM(F));
  if (side === 'R') out.geometry = mirrorGeoX(out.geometry); return out;
}
const wireTube = (pts, r, m) => it(G.tube(pts, r, Math.max(8, pts.length * 6), 5), m);

// ------------------------------------------------------------------ materiales (cada uno guarda su funcion luminica para animarlo)
function M_(fn, gain, o) { const m = new B3.MeshStandardMaterial({ envMapIntensity: 0.9, ...o }); m.userData = { fn, gain, em: new B3.Color(o.emissive !== undefined ? o.emissive : 0xffffff) }; m.emissive = new B3.Color(0x000000); m.emissiveIntensity = 0; return m; }
function lampMats(side) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.8, ...o });
  const fn = (k) => k + ':' + side;
  return {
    abs: S({ color: 0x17181b, metalness: 0.05, roughness: 0.6, side: B3.DoubleSide }), absMat: S({ color: 0x0e0f11, metalness: 0.0, roughness: 0.85 }),
    bezel: S({ color: 0x0a0b0d, metalness: 0.35, roughness: 0.22, side: B3.DoubleSide }), accent: S({ color: 0xd8dce1, metalness: 1.0, roughness: 0.12, side: B3.DoubleSide }),
    alu: S({ color: 0x3a3d43, metalness: 0.8, roughness: 0.38 }), zinc: S({ color: 0xc9cdd2, metalness: 0.95, roughness: 0.28 }), brass: S({ color: 0xb08a3c, metalness: 0.95, roughness: 0.32 }),
    rubber: S({ color: 0x0d0d0e, metalness: 0, roughness: 0.92 }), black: S({ color: 0x101113, metalness: 0.05, roughness: 0.5 }), wireR: S({ color: 0xa3141b, roughness: 0.6 }), wireB: S({ color: 0x131313, roughness: 0.6 }), wireY: S({ color: 0xd9b320, roughness: 0.6 }), wireG: S({ color: 0x2c8c3a, roughness: 0.6 }),
    term: S({ color: 0xc9a46a, metalness: 0.9, roughness: 0.3 }),
    // reflectores: cromo/aluminizado que se ilumina (emisivo calido) cuando su foco esta encendido
    glowRev: M_(fn('rev'), 1.3, { color: 0x000000, roughness: 1, metalness: 0, envMapIntensity: 0, emissive: 0xfff4e6, transparent: true, blending: B3.AdditiveBlending, depthWrite: false, side: B3.DoubleSide }),
    glowStop: M_(fn('stop'), 2.6, { color: 0x000000, roughness: 1, metalness: 0, envMapIntensity: 0, emissive: 0xff1a0c, transparent: true, blending: B3.AdditiveBlending, depthWrite: false, side: B3.DoubleSide }),
    glowTail: M_(fn('tail'), 1.7, { color: 0x000000, roughness: 1, metalness: 0, envMapIntensity: 0, emissive: 0xff1408, transparent: true, blending: B3.AdditiveBlending, depthWrite: false, side: B3.DoubleSide }),
    glowLow: M_(fn('low'), 3.0, { color: 0x000000, roughness: 1, metalness: 0, envMapIntensity: 0, emissive: 0xfff3dc, transparent: true, blending: B3.AdditiveBlending, depthWrite: false }),
    glowHigh: M_(fn('high'), 3.0, { color: 0x000000, roughness: 1, metalness: 0, envMapIntensity: 0, emissive: 0xfff6e6, transparent: true, blending: B3.AdditiveBlending, depthWrite: false }),
    reflLow: M_(fn('low'), 0.55, { color: 0xe6e9ee, metalness: 1.0, roughness: 0.09, emissive: 0xffe2b0, side: B3.DoubleSide }),
    reflHigh: M_(fn('high'), 0.55, { color: 0xe6e9ee, metalness: 1.0, roughness: 0.09, emissive: 0xffe9c8, side: B3.DoubleSide }),
    reflTurn: M_(fn('turnF'), 0.45, { color: 0xd49a52, metalness: 0.95, roughness: 0.14, emissive: 0xff8a10, side: B3.DoubleSide }),
    reflRed: M_(fn('stop'), 0.5, { color: 0xe8d5d0, metalness: 0.95, roughness: 0.12, emissive: 0xff2010, side: B3.DoubleSide }),
    reflRevW: M_(fn('rev'), 0.5, { color: 0xe6e9ee, metalness: 0.95, roughness: 0.12, emissive: 0xfff0e0, side: B3.DoubleSide }),
    reflTail: M_(fn('tail'), 0.5, { color: 0xe8d5d0, metalness: 0.95, roughness: 0.12, emissive: 0xff2010, side: B3.DoubleSide }),
    // lentes y vidrios de focos
    projLens: M_(fn('low'), 0.9, { color: 0xf4f8ff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.38, emissive: 0xfff1d6, depthWrite: false }),
    amberLens: M_(fn('turnF'), 1.1, { color: 0x8a4a08, metalness: 0, roughness: 0.2, transparent: true, opacity: 0.45, emissive: 0xff7a00, side: B3.DoubleSide, depthWrite: false }),
    drlGuide: M_(fn('drl'), 2.2, { color: 0xeaf2ff, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.7, emissive: 0xdfeaff, depthWrite: false }),
    ledDot: M_(fn('drl'), 3.0, { color: 0xf2f4f8, metalness: 0, roughness: 0.3, emissive: 0xe6f0ff }), pcb: S({ color: 0xe8e9e2, metalness: 0.1, roughness: 0.6 }),
    // focos: vidrio, filamento y casquillo
    glassH7: M_(fn('low'), 0.6, { color: 0xdbe8f2, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.30, emissive: 0xfff0c8, depthWrite: false }),
    filH7: M_(fn('low'), 3.5, { color: 0x7a7468, metalness: 0.8, roughness: 0.4, emissive: 0xffe6a8 }),
    glassH7hi: M_(fn('high'), 0.6, { color: 0xdbe8f2, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.30, emissive: 0xfff0c8, depthWrite: false }),
    filH7hi: M_(fn('high'), 3.5, { color: 0x7a7468, metalness: 0.8, roughness: 0.4, emissive: 0xffe9b8 }),
    glassWY: M_(fn('turnF'), 0.9, { color: 0xffa11c, metalness: 0, roughness: 0.06, transparent: true, opacity: 0.62, emissive: 0xff8a00, depthWrite: false }),
    filWY: M_(fn('turnF'), 3.5, { color: 0x6a6258, metalness: 0.8, roughness: 0.4, emissive: 0xffc060 }),
    glassStop: M_(fn('stop'), 0.8, { color: 0xe8eef3, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.32, emissive: 0xffd8c0, depthWrite: false }),
    filStop: M_(fn('stop'), 3.6, { color: 0x6a6258, metalness: 0.8, roughness: 0.4, emissive: 0xffc8a0 }),
    glassTail: M_(fn('tail'), 0.8, { color: 0xe8eef3, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.32, emissive: 0xffd8c0, depthWrite: false }),
    filTail: M_(fn('tail'), 3.0, { color: 0x6a6258, metalness: 0.8, roughness: 0.4, emissive: 0xffc8a0 }),
    glassRev: M_(fn('rev'), 0.8, { color: 0xe8eef3, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.32, emissive: 0xfff4e6, depthWrite: false }),
    filRev: M_(fn('rev'), 3.6, { color: 0x6a6258, metalness: 0.8, roughness: 0.4, emissive: 0xfff0d8 }),
    // lentes exteriores
    lensFront: new B3.MeshPhysicalMaterial({ color: 0xeaf2f8, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.20, envMapIntensity: 1.7, side: B3.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03 }),
    lensRear: (() => { const m = new B3.MeshPhysicalMaterial({ color: 0xa6101a, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.58, envMapIntensity: 1.2, side: B3.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.04 }); m.userData = { fn: fn('lens'), gain: 1.0, em: new B3.Color(0xff1408) }; m.emissive = new B3.Color(0x000000); return m; })(),
  };
}

// ------------------------------------------------------------------ piezas de los focos
/** foco halogeno de 2 filamentos tipo H7 apuntando a +Z (base en z=0, punta en z=len): vidrio, filamento, casquillo y enchufe */
function bulbH7(m, hi) {
  const items = [], gl = hi ? m.glassH7hi : m.glassH7, fl = hi ? m.filH7hi : m.filH7;
  items.push(it(G.at(cylZ(0.0058, 0.030, 18), [0, 0, 0.027]), gl)); items.push(it(G.at(G.sphere(0.0058, 16, 8), [0, 0, 0.042]), gl));
  items.push(it(G.at(cylZ(0.0090, 0.012, 20), [0, 0, 0.006]), m.brass)); items.push(it(G.at(cylZ(0.0128, 0.0025, 24), [0, 0, 0.0005]), m.zinc));
  items.push(it(G.at(G.helix(0.0017, 0.00035, 7, 0.011, 56, 4), [0, 0, 0.034], [PI / 2, 0, 0]), fl));
  [-1, 1].forEach((s) => items.push(it(G.rod([s * 0.0025, 0, 0.012], [s * 0.0025, 0, 0.0295], 0.00028, 4), m.alu)));
  items.push(it(G.at(rbox(0.030, 0.026, 0.020, 0.004), [0, 0, -0.012]), m.black));                                   // enchufe del conector
  [-1, 0, 1].forEach((k) => items.push(it(G.at(cylZ(0.0011, 0.010, 6), [k * 0.007, 0, -0.026]), m.term)));
  items.push(wireTube([[0, 0, -0.022], [0.004, 0.008, -0.050], [0.012, 0.012, -0.090]], 0.0016, m.wireB));
  return items;
}
/** foco WY21W de bayoneta (ambar), eje +Z */
function bulbWY(m, glassMat, filMat, bayonet = true) {
  const items = [];
  items.push(it(G.at(cylZ(0.0095, 0.034, 20), [0, 0, 0.029]), glassMat)); items.push(it(G.at(G.sphere(0.0095, 18, 10), [0, 0, 0.046], [0, 0, 0], [1, 1, 0.9]), glassMat));
  items.push(it(G.at(cylZ(0.0096, 0.016, 20), [0, 0, 0.008]), m.zinc));
  if (bayonet) [-1, 1].forEach((s) => items.push(it(G.at(cylZ(0.0013, 0.0042, 8), [s * 0.0100, 0, 0.0095], [0, PI / 2, 0]), m.zinc)));
  items.push(it(G.at(G.helix(0.0022, 0.00035, 6, 0.010, 48, 4), [0, 0, 0.034], [PI / 2, 0, 0]), filMat));
  [-1, 1].forEach((s) => items.push(it(G.rod([s * 0.0025, 0, 0.016], [s * 0.0025, 0, 0.030], 0.0003, 4), m.alu)));
  items.push(it(G.at(cylZ(0.0108, 0.003, 22), [0, 0, 0.000]), m.zinc));
  return items;
}
/** foco W5W de cuna (vidrio cilindrico pequeno), eje +Z */
function bulbW5W(m) {
  const items = []; items.push(it(G.at(cylZ(0.0050, 0.016, 14), [0, 0, 0.018]), m.glassTail)); items.push(it(G.at(G.sphere(0.0050, 12, 6), [0, 0, 0.026]), m.glassTail));
  items.push(it(G.at(cylZ(0.0046, 0.014, 14), [0, 0, 0.006]), m.zinc)); items.push(it(G.at(G.helix(0.0010, 0.00025, 5, 0.006, 32, 4), [0, 0, 0.0185], [PI / 2, 0, 0]), m.filTail));
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.0016, 0.0008, 0.014, 0.0002), [s * 0.0052, 0, 0.006]), m.zinc)));
  return items;
}
/** casquillo (socket) negro con orejas y cable para focos traseros/direccional: eje +Z hacia el lente */
function socketBody(m, r, len) {
  const items = []; items.push(it(G.at(cylZ(r + 0.006, len, 20), [0, 0, -len / 2]), m.black)); items.push(it(G.at(cylZ(r + 0.009, 0.004, 22), [0, 0, -0.002]), m.black));
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.006, 0.004, 0.010, 0.001), [s * (r + 0.008), 0, -0.012]), m.black)));
  items.push(wireTube([[0, 0, -len], [0.004, -0.010, -len - 0.030], [0.016, -0.016, -len - 0.070]], 0.0016, m.wireR));
  items.push(wireTube([[0.003, 0, -len], [0.010, -0.008, -len - 0.030], [0.022, -0.020, -len - 0.070]], 0.0016, m.wireB));
  return items;
}

// ------------------------------------------------------------------ faro delantero: modulos
function buildFrontHousing(m, side) {
  const L = LF, w = L.len, h = L.y1 - L.y0 + 0.014, D = 0.118, items = [];
  items.push(it(G.at(rbox(w + 0.022, h, 0.006, 0.003), [w / 2, L.yc, -D]), m.abs));
  items.push(it(G.at(rbox(w + 0.022, 0.005, D, 0.002), [w / 2, L.y0 - 0.0045, -D / 2]), m.abs)); items.push(it(G.at(rbox(w + 0.022, 0.005, D, 0.002), [w / 2, L.y1 + 0.0045, -D / 2]), m.abs));
  items.push(it(G.at(rbox(0.005, h, D, 0.002), [-0.0055, L.yc, -D / 2]), m.abs)); items.push(it(G.at(rbox(0.005, h, D, 0.002), [w + 0.0055, L.yc, -D / 2]), m.abs));
  // nervaduras posteriores y orejas de montaje con tornillos
  [0.05, 0.14, 0.24, 0.34, 0.43].forEach((u) => items.push(it(G.at(rbox(0.0035, h - 0.012, 0.010, 0.001), [u, L.yc, -D - 0.007]), m.abs)));
  [[0.028, L.y0 + 0.010], [w - 0.028, L.y0 + 0.010], [w * 0.5, L.y1 - 0.006]].forEach(([u, y]) => { items.push(it(G.at(rbox(0.030, 0.014, 0.0045, 0.002), [u, y, -D + 0.012]), m.abs)); items.push(it(G.at(G.hex(0.0075, 0.005, 'z'), [u, y, -D + 0.0155]), m.zinc)); items.push(it(G.at(G.cyl(0.0034, 0.0034, 0.012, 10, 'z'), [u, y, -D + 0.021]), m.zinc)); });
  // adaptadores de nivelacion (tornillo con engrane) y respiradero
  [[0.07, L.y1 - 0.010], [w - 0.06, L.y1 - 0.010]].forEach(([u, y]) => { items.push(it(G.at(cylZ(0.0085, 0.020, 14), [u, y, -D - 0.011]), m.abs)); items.push(it(G.at(cylZ(0.0058, 0.012, 12), [u, y, -D - 0.026]), m.zinc)); items.push(it(G.at(rbox(0.0016, 0.0095, 0.004, 0.0003), [u, y, -D - 0.033]), m.black)); });
  items.push(it(G.at(cylZ(0.010, 0.016, 16), [w * 0.62, L.y1 - 0.012, -D - 0.011]), m.absMat)); items.push(it(G.at(cylZ(0.0072, 0.004, 14), [w * 0.62, L.y1 - 0.012, -D - 0.021]), m.black));
  // sello perimetral de goma
  const seal = [[0.001, L.y0], [w - 0.001, L.y0], [w - 0.001, L.y1], [0.001, L.y1]].map(([u, y]) => [u, y, -0.003]);
  items.push(it(G.tube([...seal, seal[0]], 0.0028, 80, 6, true, 'catmullrom'), m.rubber));
  return fin(items, LF, side);
}
function buildFrontBezel(m, side) {
  const L = LF, w = L.len, items = [], z = -0.034;
  const outer = [[0.004, L.y0 + 0.003], [w - 0.004, L.y0 + 0.003], [w - 0.004, L.y1 - 0.003], [0.004, L.y1 - 0.003]];
  const shape = polyShape(outer, [[PROJ_F.x + 0.012, PROJ_F.y, 0.0425], [HI_F.x + 0.006, HI_F.y, 0.0300], { rect: [TURN_F.x + 0.012, TURN_F.y, 0.092, 0.074, 0.006] }, { rect: [0.300, L.y0 + 0.0075, 0.36, 0.0095, 0.004] }]);
  items.push(it(plate(shape, 0.004, 'xy', [0, 0, z], { seg: 24 }), m.bezel));
  // acento cromado ("swoosh") bajo el proyector y pieza de transicion
  const sw = new B3.Shape(); sw.moveTo(0.10, L.y0 + 0.014); sw.lineTo(0.455, L.y0 + 0.014); sw.lineTo(0.470, L.y0 + 0.024); sw.lineTo(0.40, L.y0 + 0.022); sw.lineTo(0.14, L.y0 + 0.021); sw.closePath();
  items.push(it(plate(sw, 0.0022, 'xy', [0, 0, z + 0.0035], { seg: 4 }), m.accent));
  // marco cromado fino del orificio del proyector
  items.push(it(G.at(G.torus(0.0432, 0.0016, 6, 40, 'z'), [PROJ_F.x + 0.012, PROJ_F.y, z + 0.0042]), m.accent));
  return fin(items, LF, side);
}
const basisM = (dir, pos) => { const z = dir.clone().normalize(), up = V(0, 1, 0), x = up.clone().cross(z).normalize(), y = z.clone().cross(x), m = new B3.Matrix4().makeBasis(x, y, z); m.setPosition(pos); return m; };
const xfItems = (items, m4) => { items.forEach((q) => q.g.applyMatrix4(m4)); return items; };
function buildProjector(m, side) {
  const d = PROJ_DIR, P = PROJ_F, mod = [];   // modulo con eje +Z propio (z=0 en la cara de la lente)
  mod.push(it(lathZ([[0.0001, 0.011], [0.010, 0.0107], [0.020, 0.0090], [0.029, 0.0060], [0.035, 0.0025], [0.0368, 0.0], [0.0368, -0.0035], [0.0001, -0.0035]], 32), m.projLens));
  mod.push(it(G.at(new B3.CircleGeometry(0.0345, 32), [0, 0, -0.0012]), m.glowLow));   // resplandor del haz (aditivo, solo con luz baja)
  mod.push(it(G.torus(0.0395, 0.0042, 8, 36, 'z'), m.accent)); mod.push(it(G.at(G.torus(0.0395, 0.0018, 6, 36, 'z'), [0, 0, -0.0045]), m.zinc));
  mod.push(it(G.at(cylZ(0.0415, 0.056, 36, true), [0, 0, -0.032]), m.alu)); mod.push(it(G.at(G.torus(0.0415, 0.0016, 6, 36, 'z'), [0, 0, -0.060]), m.alu)); mod.push(it(G.at(cylZ(0.0452, 0.005, 36), [0, 0, -0.060]), m.alu));
  const half = new B3.Shape(); half.absarc(0, 0, 0.0385, PI, 2 * PI, false); half.closePath(); mod.push(it(plate(half, 0.0022, 'xy', [0, -0.002, -0.044], { seg: 20 }), m.black));   // pantalla de corte
  mod.push(it(lathZ([[0.0415, -0.058], [0.0395, -0.066], [0.0345, -0.075], [0.0275, -0.083], [0.0195, -0.090], [0.012, -0.095], [0.0095, -0.098]], 36), m.reflLow));      // reflector elipsoidal
  mod.push(it(G.at(cylZ(0.0115, 0.010, 18, true), [0, 0, -0.099]), m.zinc)); mod.push(it(G.at(G.torus(0.0135, 0.0018, 6, 22, 'z'), [0, 0, -0.1045]), m.zinc));
  [-1, 1].forEach((s) => { mod.push(it(G.at(rbox(0.012, 0.010, 0.020, 0.002), [s * 0.0455, 0, -0.058]), m.alu)); mod.push(it(G.at(G.sphere(0.0048, 12, 8), [s * 0.0500, 0, -0.066]), m.zinc)); });
  xfItems(mod, basisM(d, P));
  // soportes del modulo hacia la placa trasera de la carcasa (varillas con rotulas)
  const back = P.clone().addScaledVector(d, -0.060), plateZ = -0.1135, sup = [];
  [[0, 0.046], [0, -0.046], [0.046, 0]].forEach(([ox, oy], i) => { const a = V(back.x + ox, back.y + oy, back.z), b = V(a.x + (i === 2 ? 0.015 : 0.004), a.y, plateZ); sup.push(it(G.rod([a.x, a.y, a.z], [b.x, b.y, b.z], 0.0026, 8), m.zinc)); sup.push(it(G.at(G.sphere(0.0050, 10, 8), [a.x, a.y, a.z]), m.zinc)); });
  return fin([...mod, ...sup], LF, side);
}
function buildHiBeam(m, side) {
  const mod = [];
  mod.push(it(G.at(new B3.CircleGeometry(0.0315, 28), [0, 0, -0.0035]), m.glowHigh));
  mod.push(it(lathZ([[0.0345, 0.0], [0.0335, -0.010], [0.0300, -0.022], [0.0245, -0.034], [0.0180, -0.045], [0.0110, -0.053], [0.0080, -0.057]], 24), m.reflHigh)); mod.push(it(G.torus(0.0352, 0.0030, 8, 28, 'z'), m.accent));
  mod.push(it(G.at(cylZ(0.0100, 0.008, 16, true), [0, 0, -0.058]), m.zinc)); mod.push(it(G.at(G.torus(0.0120, 0.0016, 6, 20, 'z'), [0, 0, -0.0625]), m.zinc));
  mod.push(it(G.at(rbox(0.050, 0.0045, 0.020, 0.0015), [0, 0.0355, -0.012]), m.alu)); mod.push(it(G.at(rbox(0.050, 0.0045, 0.020, 0.0015), [0, -0.0355, -0.012]), m.alu));
  xfItems(mod, basisM(PROJ_DIR, HI_F));
  const back = HI_F.clone().addScaledVector(PROJ_DIR, -0.0625), sup = [[0, 0.030], [0, -0.030]].map(([ox, oy]) => it(G.rod([back.x + ox, back.y + oy, back.z], [back.x + ox + 0.004, back.y + oy, -0.1135], 0.0024, 8), m.zinc));
  return fin([...mod, ...sup], LF, side);
}
function buildFrontBulb(m, side, hi) {
  const P = hi ? HI_F : PROJ_F, back = P.clone().addScaledVector(PROJ_DIR, hi ? -0.0625 : -0.1045);
  return fin(xfItems(bulbH7(m, hi), basisM(PROJ_DIR, back)), LF, side);
}
function buildDrl(m, side) {
  const L = LF, y0 = L.y0 + 0.0075, items = [], z = -0.016;
  const pts = [[0.11, y0], [0.20, y0 - 0.0005], [0.32, y0 - 0.0003], [0.42, y0 + 0.0005], [0.455, y0 + 0.010], [0.468, y0 + 0.032], [0.470, y0 + 0.064]].map(([u, y]) => [u, y, z]);
  items.push(it(G.tube(pts, 0.0036, 64, 8, false, 'catmullrom'), m.drlGuide));
  items.push(it(G.at(rbox(0.30, 0.0065, 0.003, 0.0008), [0.255, y0 - 0.0075, z - 0.0055]), m.pcb));
  for (let i = 0; i < 9; i++) items.push(it(G.at(rbox(0.0042, 0.0042, 0.0030, 0.0006), [0.12 + i * 0.034, y0 - 0.0058, z - 0.0030]), m.ledDot));
  [0.10, 0.28, 0.43].forEach((u) => items.push(it(G.at(rbox(0.010, 0.012, 0.014, 0.002), [u, y0 - 0.0045, z - 0.010]), m.black)));
  items.push(wireTube([[0.105, y0 - 0.007, z - 0.010], [0.07, y0 - 0.010, -0.060], [0.045, y0 - 0.014, -0.100]], 0.0016, m.wireG));
  items.push(wireTube([[0.108, y0 - 0.007, z - 0.010], [0.075, y0 - 0.012, -0.062], [0.050, y0 - 0.016, -0.102]], 0.0016, m.wireB));
  return fin(items, LF, side);
}
function buildTurnReflector(m, side) {
  const P = TURN_F, mod = [];
  mod.push(it(lathZ([[0.0345, 0.0], [0.0335, -0.008], [0.0300, -0.018], [0.0240, -0.028], [0.0160, -0.035], [0.0090, -0.039], [0.0075, -0.041]], 26), m.reflTurn));
  mod.push(it(G.torus(0.0352, 0.0028, 8, 28, 'z'), m.alu)); mod.push(it(G.at(cylZ(0.0105, 0.008, 16, true), [0, 0, -0.0415]), m.black));
  xfItems(mod, new B3.Matrix4().makeTranslation(P.x, P.y, P.z));
  mod.push(it(G.at(new B3.CircleGeometry(0.0338, 28), [P.x, P.y, P.z + 0.0035]), m.amberLens));   // difusor ambar sobre la boca del reflector
  return fin(mod, LF, side);
}
function buildTurnBulb(m, side) {
  const P = TURN_F, items = [...bulbWY(m, m.glassWY, m.filWY), ...socketBody(m, 0.0098, 0.020)];
  return fin(xfItems(items, new B3.Matrix4().makeTranslation(P.x, P.y, P.z - 0.0415)), LF, side);
}
function buildFrontConn(m, side) {
  const L = LF, items = [], D = 0.118, z0 = -D - 0.010;
  items.push(it(G.at(rbox(0.060, 0.034, 0.030, 0.004), [0.255, L.yc - 0.012, z0 - 0.018]), m.black)); items.push(it(G.at(rbox(0.052, 0.008, 0.012, 0.002), [0.255, L.yc + 0.012, z0 - 0.020]), m.black));
  for (let i = 0; i < 6; i++) items.push(it(G.at(cylZ(0.0016, 0.012, 6), [0.236 + (i % 3) * 0.0185, L.yc - 0.020 + Math.floor(i / 3) * 0.0135, z0 - 0.036]), m.term));
  [m.wireR, m.wireB, m.wireY, m.wireG].forEach((wm, k) => items.push(wireTube([[0.240 + k * 0.012, L.yc - 0.016, z0 - 0.034], [0.22 + k * 0.01, L.yc - 0.03 - k * 0.003, z0 - 0.090], [0.15 + k * 0.012, L.y0 - 0.03, z0 - 0.15]], 0.0020, wm)));
  return fin(items, LF, side);
}

// ------------------------------------------------------------------ calavera: carcasa, focos y conector
const CUPS = { rev: 0.105, stop: 0.275, tail: 0.445 };
function buildRearHousing(m, side) {
  const L = LR, w = L.len, h = L.y1 - L.y0 + 0.012, D = 0.118, items = [];
  items.push(it(G.at(rbox(w + 0.020, h, 0.006, 0.003), [w / 2, L.yc, D]), m.abs));
  items.push(it(G.at(rbox(w + 0.020, 0.005, D, 0.002), [w / 2, L.y0 - 0.0035, D / 2 + 0.01]), m.abs)); items.push(it(G.at(rbox(w + 0.020, 0.005, D, 0.002), [w / 2, L.y1 + 0.0035, D / 2 + 0.01]), m.abs));
  items.push(it(G.at(rbox(0.005, h, D, 0.002), [-0.004, L.yc, D / 2 + 0.01]), m.abs)); items.push(it(G.at(rbox(0.005, h, D, 0.002), [w + 0.004, L.yc, D / 2 + 0.01]), m.abs));
  // copas reflectoras (una por funcion) con su collar
  Object.entries(CUPS).forEach(([k, u]) => {
    const mat = k === 'rev' ? m.reflRevW : (k === 'stop' ? m.reflRed : m.reflTail), r = k === 'tail' ? 0.026 : 0.031;
    const cup = lathZ([[r, 0.0], [r * 0.97, 0.014], [r * 0.82, 0.040], [r * 0.55, 0.070], [r * 0.30, 0.095], [0.011, 0.105]], 26);   // boca en z=0.014 (hacia el lente, -z), fondo con el casquillo en z=0.119
    items.push(it(G.at(cup, [u, L.yc, 0.119 - 0.105]), mat)); items.push(it(G.at(G.torus(r + 0.001, 0.0022, 6, 28, 'z'), [u, L.yc, 0.119 - 0.105 - 0.0]), m.abs));
    items.push(it(G.at(cylZ(0.0145, 0.012, 16, true), [u, L.yc, 0.1205]), m.black));
    items.push(it(G.at(new B3.CircleGeometry(r * 0.94, 26), [u, L.yc, 0.119 - 0.093]), k === 'rev' ? m.glowRev : (k === 'stop' ? m.glowStop : m.glowTail)));   // resplandor aditivo de la copa
  });
  // separadores entre cavidades, orejas y tornillos
  [0.19, 0.36].forEach((u) => items.push(it(G.at(rbox(0.004, h - 0.006, 0.07, 0.001), [u, L.yc, D - 0.036]), m.abs)));
  [[0.02, L.y0 + 0.012], [w - 0.02, L.y0 + 0.012], [w * 0.5, L.y1 - 0.008]].forEach(([u, y]) => { items.push(it(G.at(rbox(0.026, 0.012, 0.0045, 0.002), [u, y, D + 0.0035]), m.abs)); items.push(it(G.at(G.hex(0.0075, 0.005, 'z'), [u, y, D + 0.0075]), m.zinc)); items.push(it(G.at(G.cyl(0.0033, 0.0033, 0.016, 10, 'z'), [u, y, D + 0.014]), m.zinc)); });
  // sello de goma (esponja) perimetral
  const seal = [[0.002, L.y0], [w - 0.002, L.y0], [w - 0.002, L.y1], [0.002, L.y1]].map(([u, y]) => [u, y, 0.012]);
  items.push(it(G.tube([...seal, seal[0]], 0.0030, 80, 6, true, 'catmullrom'), m.rubber));
  return fin(items, LR, side);
}
function buildRearBulb(m, side, kind) {
  const u = CUPS[kind], L = LR, items = kind === 'tail' ? bulbW5W(m) : bulbWY(m, kind === 'stop' ? m.glassStop : m.glassRev, kind === 'stop' ? m.filStop : m.filRev, true);
  items.push(...socketBody(m, kind === 'tail' ? 0.0052 : 0.0098, 0.020));
  // el foco entra desde atras y su punta apunta al lente (-z): se invierte el eje (+Z del foco -> -Z local) y se coloca en el fondo de la copa
  const M4 = new B3.Matrix4().makeRotationX(PI); M4.setPosition(u, L.yc, 0.1205);
  return fin(xfItems(items, M4), LR, side);
}
function buildRearConn(m, side) {
  const L = LR, items = [], D = 0.118, z0 = D + 0.012;
  items.push(it(G.at(rbox(0.062, 0.034, 0.030, 0.004), [0.28, L.yc + 0.004, z0 + 0.020]), m.black)); items.push(it(G.at(rbox(0.052, 0.008, 0.012, 0.002), [0.28, L.yc + 0.024, z0 + 0.022]), m.black));
  for (let i = 0; i < 6; i++) items.push(it(G.at(cylZ(0.0016, 0.012, 6, 5), [0.262 + (i % 3) * 0.018, L.yc - 0.004 + Math.floor(i / 3) * 0.0135, z0 + 0.040], [PI, 0, 0]), m.term));
  [m.wireR, m.wireB, m.wireY, m.wireG].forEach((wm, k) => items.push(wireTube([[0.265 + k * 0.012, L.yc, z0 + 0.038], [0.24 + k * 0.01, L.yc - 0.02, z0 + 0.09], [0.16 + k * 0.012, L.y0 - 0.03, z0 + 0.15]], 0.0020, wm)));
  return fin(items, LR, side);
}

// ------------------------------------------------------------------ catalogo
export const LAMP_DEFS = {};
(() => {
  const def = (id, name, after, mass, ex, dir, dist, desc, extra = {}) => { LAMP_DEFS[id] = { name, after, mass, ex, dir, dist, desc, group: 'Lights', ...extra }; };
  [['L', 1, 'izquierdo (conductor)'], ['R', -1, 'derecho (copiloto)']].forEach(([s, sg, lado]) => {
    const fwd = [sg * 0.35, 0.05, 0.55], dirF = [sg * 0.559, 0, 0.829];
    def('hl_lens_' + s, `Lente exterior del faro ${lado}`, [], 0.45, [sg * 0.55, 0.06, 0.85], dirF, 0.30, 'Policarbonato con recubrimiento duro, transparente, sellado con goma al cuerpo. Se retira primero para ver el sistema interno.');
    def('hl_bezel_' + s, `Bisel interior del faro ${lado}`, ['hl_lens_' + s], 0.25, [sg * 0.45, 0.05, 0.72], dirF, 0.22, 'Mascara negra con acento cromado y ventanas para el proyector, la luz alta, la direccional y la luz de dia.');
    def('hl_bulb_low_' + s, `Foco halogeno de luz baja ${lado} (tipo H7)`, ['hl_lens_' + s], 0.03, [sg * 0.30, 0.18, 0.62], dirF, 0.20, 'Capsula halogena de un filamento (12 V). El manual 2017 no especifica el tipo; se modela el estandar de proyector halogeno. Sin el, no hay luz baja de ese lado.');
    def('hl_proj_' + s, `Modulo proyector de luz baja ${lado}`, ['hl_bulb_low_' + s, 'hl_lens_' + s], 0.55, [sg * 0.38, 0.10, 0.66], dirF, 0.24, 'Reflector elipsoidal, pantalla de corte, barril de aluminio, lente asferica y aro de retencion. Forma el patron de luz baja con corte horizontal.');
    def('hl_bulb_hi_' + s, `Foco halogeno de luz alta ${lado} (tipo H7)`, ['hl_lens_' + s], 0.03, [sg * 0.22, 0.20, 0.60], dirF, 0.20, 'Capsula halogena de un filamento (12 V) del reflector de luz alta. Sin el, no hay luz alta de ese lado.');
    def('hl_hi_' + s, `Reflector de luz alta ${lado}`, ['hl_bulb_hi_' + s, 'hl_lens_' + s], 0.18, [sg * 0.30, 0.12, 0.56], dirF, 0.20, 'Reflector parabolico cromado con aro y soportes.');
    def('hl_drl_' + s, `Guia de luz LED (luz de dia / posicion) ${lado}`, ['hl_lens_' + s], 0.12, [sg * 0.26, 0.12, 0.50], dirF, 0.18, 'Guia de luz acrilica en forma de J alimentada por una tira de LEDs. Se enciende como luz de dia con el motor en marcha y como posicion al atenuarse con las luces.');
    def('hl_bulb_turn_' + s, `Foco WY21W de direccional delantera ${lado}`, ['hl_lens_' + s], 0.01, [sg * 0.16, 0.22, 0.58], dirF, 0.18, s === 'R' ? 'Foco ambar de bayoneta WY21W (manual 2017): el del lado del copiloto se cambia por separado.' : 'Foco ambar de bayoneta WY21W. En el auto real el lado del conductor se sirve con la unidad completa; aqui se puede retirar para practicar.');
    def('hl_turn_' + s, `Compartimento de direccional ${lado} (reflector y lente ambar)`, ['hl_bulb_turn_' + s, 'hl_lens_' + s], 0.12, [sg * 0.18, 0.10, 0.52], dirF, 0.16, 'Reflector y lente ambar de la direccional.');
    def('hl_housing_' + s, `Carcasa del faro ${lado}`, ['hl_bezel_' + s, 'hl_proj_' + s, 'hl_hi_' + s, 'hl_drl_' + s, 'hl_turn_' + s], 0.95, [sg * 0.18, 0, 0.30], [sg * 0.2, 0, 1], 0.2, 'Carcasa de ABS con orejas de montaje, nivelacion, respiradero y sello perimetral.');
    def('hl_conn_' + s, `Conector y cable del faro ${lado}`, [], 0.08, [sg * 0.08, -0.10, -0.12], [0, -0.4, -1], 0.14, 'Conector de 6 vias a la carcasa. Desconectado: el faro completo queda sin energia.');
    // calavera
    const dirB = [sg * 0.485, 0, -0.875];
    def('tl_lens_' + s, `Lente de la calavera ${lado}`, [], 0.35, [sg * 0.5, 0.06, -0.85], dirB, 0.30, 'Lente rojo translucido sellado a la carroceria. Se retira primero para ver los focos.');
    def('tl_bulb_rev_' + s, `Foco de reversa W21W ${lado}`, ['tl_lens_' + s], 0.02, [sg * 0.30, 0.16, -0.60], dirB, 0.2, 'Foco blanco W21W (manual 2017). Se enciende en R.');
    def('tl_bulb_stop_' + s, `Foco de freno / direccional W21W ${lado}`, ['tl_lens_' + s], 0.02, [sg * 0.30, 0.20, -0.55], dirB, 0.2, 'Foco W21W: intensidad plena al frenar y parpadeo como direccional (lado del giro).');
    def('tl_bulb_tail_' + s, `Foco de posicion W5W ${lado}`, ['tl_lens_' + s], 0.01, [sg * 0.30, 0.24, -0.50], dirB, 0.2, 'Foco W5W de posicion (manual 2017): luz tenue al encender las luces.');
    def('tl_housing_' + s, `Carcasa y reflectores de la calavera ${lado}`, ['tl_bulb_rev_' + s, 'tl_bulb_stop_' + s, 'tl_bulb_tail_' + s, 'tl_lens_' + s], 0.6, [sg * 0.2, 0, -0.30], dirB, 0.2, 'Carcasa de ABS con tres copas reflectoras (posicion, freno/direccional, reversa), sello perimetral y orejas.');
    def('tl_conn_' + s, `Conector y cable de la calavera ${lado}`, [], 0.08, [sg * 0.1, -0.10, -0.12], [0, -0.4, 1], 0.14, 'Conector de 6 vias de la calavera. Desconectado: la calavera queda sin energia.');
  });
})();

// ------------------------------------------------------------------ sistema
const PROJ_WORLD = (() => { const p = PROJ_F.clone().applyMatrix4(frameM(LF)); return p; })();
const FN_KEYS = ['low', 'high', 'drl', 'turnF', 'tail', 'stop', 'rev', 'lens'];

export class LampSystem extends PartSystem {
  constructor(reg) {
    super(reg, 'lamps', LAMP_DEFS, 'Faros y calaveras');
    this.fnMats = {}; this.lvl = {}; this.tgt = {}; this.ok = {}; this.t = 0; this.lensMeshes = {};
    ['L', 'R'].forEach((s) => FN_KEYS.forEach((k) => { this.lvl[k + ':' + s] = 0; this.tgt[k + ':' + s] = 0; this.ok[k + ':' + s] = true; }));
    const A = this.A;
    // lentes: se sacan del GLB como partes propias (transparentes); el resto del interior opaco del GLB se retira
    const ex = this._extractLenses();
    ['L', 'R'].forEach((s) => {
      const m = lampMats(s), a = (id, geo, o) => this.add(id, geo, { shadow: false, ...o });
      // --- delanteros
      if (ex.front[s]) a('hl_lens_' + s, { geometry: ex.front[s], materials: [m.lensFront] });
      a('hl_housing_' + s, buildFrontHousing(m, s)); a('hl_bezel_' + s, buildFrontBezel(m, s)); a('hl_proj_' + s, buildProjector(m, s)); a('hl_bulb_low_' + s, buildFrontBulb(m, s, false));
      a('hl_hi_' + s, buildHiBeam(m, s)); a('hl_bulb_hi_' + s, buildFrontBulb(m, s, true)); a('hl_drl_' + s, buildDrl(m, s)); a('hl_turn_' + s, buildTurnReflector(m, s)); a('hl_bulb_turn_' + s, buildTurnBulb(m, s)); a('hl_conn_' + s, buildFrontConn(m, s));
      // --- traseros
      if (ex.rear[s]) a('tl_lens_' + s, { geometry: ex.rear[s], materials: [m.lensRear] });
      a('tl_housing_' + s, buildRearHousing(m, s)); a('tl_bulb_rev_' + s, buildRearBulb(m, s, 'rev')); a('tl_bulb_stop_' + s, buildRearBulb(m, s, 'stop')); a('tl_bulb_tail_' + s, buildRearBulb(m, s, 'tail')); a('tl_conn_' + s, buildRearConn(m, s));
    });
    // enlaza los materiales (ya clonados por el registro) con su funcion luminica
    Object.values(this.meshById).flat().forEach((mesh) => { (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((mat) => { const f = mat.userData && mat.userData.fn; if (!f) return; (this.fnMats[f] = this.fnMats[f] || []).push({ mat, gain: mat.userData.gain, em: new B3.Color(mat.userData.em) }); }); });
    // el tercer faro de freno del GLB lo maneja este sistema (material propio ya separado por visuals)
    this.third = A.thirdLightMaterial || null; A.thirdLightMaterial = null; A.rearEmissiveMaterial = null;
    this._buildRig();
    A.lampSystem = this; A.lampsActive = true;
  }
  /** saca los lentes del GLB y retira todo lo opaco que quedaba detras de ellos (pantallas horneadas) */
  _extractLenses() {
    const A = this.A, out = { front: {}, rear: {} }, glb = A.meshes.filter((m) => !m.userData.parts3d && m.geometry);
    const glass = glb.find((m) => /detachable_glass/i.test(m.name)), rear = glb.find((m) => /emissive_ID_rear/i.test(m.name));
    if (glass) {
      const L = extractGlbComponents(glass, (c) => c.center[0] > 0.4 && c.center[0] < 0.85 && c.center[2] > 1.8 && c.center[1] > 0.65 && c.center[1] < 0.85 && c.tris > 20);
      const R = extractGlbComponents(glass, (c) => c.center[0] < -0.4 && c.center[0] > -0.85 && c.center[2] > 1.8 && c.center[1] > 0.65 && c.center[1] < 0.85 && c.tris > 20);
      out.front.L = L; out.front.R = R;
    }
    if (rear) { out.rear.L = extractGlbComponents(rear, (c) => c.center[0] > 0.2 && c.tris > 50); out.rear.R = extractGlbComponents(rear, (c) => c.center[0] < -0.2 && c.tris > 50); }
    // lo opaco del GLB que quedaba detras del lente: pantallas del proyector, anillos, carcasa horneada
    const mid = (n) => !/carpaint|glass|plate|underside|tyre|tire|wheel|emissive/i.test(n);
    const kill = (x, y, z) => {   // faro delantero (cuña detras del lente), simetrico
      const ax = Math.abs(x), u = (ax - LF.O.x) * LF.X.x + (z - LF.O.z) * LF.X.z, s = (ax - LF.O.x) * LF.Z.x + (z - LF.O.z) * LF.Z.z;
      if (ax > 0.425 && ax < 0.575 && y > 0.728 && y < 0.790 && z > 2.095 && z < 2.175) return true;   // losa ambar horneada del intermitente (textura baja)
      if (u > 0.004 && u < LF.len - 0.004 && s > -0.17 && s < 0.012 && y > LF.y0 - 0.006 && y < LF.y1 + 0.006) return true;
      const ur = (ax - LR.O.x) * LR.X.x + (z - LR.O.z) * LR.X.z, sr = (ax - LR.O.x) * LR.Z.x + (z - LR.O.z) * LR.Z.z;   // calavera: detras del lente (hacia adentro)
      return ur > 0.004 && ur < LR.len - 0.004 && sr > 0.026 && sr < 0.14 && y > LR.y0 - 0.004 && y < LR.y1 + 0.004;
    };
    this.killed = 0; glb.filter((m) => mid(m.name)).forEach((m) => { this.killed += maskGlbPred(m, kill); });
    return out;
  }
  /** SpotLights reales de cada faro, parches de luz en el piso y luces puntuales de las calaveras */
  _buildRig() {
    const A = this.A, sc = A.scene;
    this.pool = { front: this._poolMesh(true), rear: this._poolMesh(false) }; sc.add(this.pool.front); sc.add(this.pool.rear);
    // el cono volumetrico y los sprites del visor ya no se usan (la luz sale del proyector)
    this.rig = { spotL: A.headlightL || null, spotR: A.headlightR || null };
    [this.rig.spotL, this.rig.spotR].forEach((sp) => { if (!sp) return; sp.penumbra = 0.55; sp.angle = PI / 9; sp.decay = 2; });
  }
  _poolMesh(front) {
    const geo = new B3.PlaneGeometry(40, 72); geo.rotateX(-PI / 2); geo.translate(0, 0, front ? 38 : -38);
    const uni = { uT: { value: 0 }, uL: { value: new B3.Vector4(0, 0, 0, 0) }, uR: { value: new B3.Vector4(0, 0, 0, 0) }, uCol: { value: new B3.Color(1, 0.93, 0.78) }, uFront: { value: front ? 1 : 0 }, uRevS: { value: 0 }, uBrk: { value: 0 }, uTailS: { value: 0 } };
    const mat = new B3.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, blending: B3.AdditiveBlending, side: B3.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8,
      vertexShader: 'varying vec2 vP; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vP = w.xz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform vec4 uL; uniform vec4 uR; uniform vec3 uCol; uniform float uFront; uniform float uRevS; uniform float uBrk; uniform float uTailS; varying vec2 vP;
        float front(vec2 p, float ox, float low, float high, float drl){ float fz = p.y - 2.30; if(fz < 0.05) return 0.0; float dx = p.x - ox; float th = atan(dx, fz);
          float rise = smoothstep(0.0, -0.45, th); float reach = 17.0 + 13.0*rise; float lat = exp(-pow(th/(0.34 + 0.20*(th<0.0?1.0:0.0)), 2.0));
          float lo = low*lat*smoothstep(reach, reach*0.50, fz)*(0.30 + 0.70*exp(-pow((fz-9.0)/6.5, 2.0)))/(1.0 + fz*0.040);
          float hi = high*exp(-pow(th/0.17, 2.0))*smoothstep(62.0, 26.0, fz)*(0.40 + 0.60*exp(-pow((fz-24.0)/15.0, 2.0)))/(1.0 + fz*0.028);
          float nf = low*exp(-pow(dx/(1.1 + 0.55*fz), 2.0))*exp(-fz/7.0)*0.42;
          float dr = drl*exp(-pow(th/0.50, 2.0))*smoothstep(4.0, 0.6, fz)*0.28;
          return (lo*1.05 + hi*1.15 + dr + nf)*smoothstep(0.05, 1.4, fz); }
        float rear(vec2 p, float ox, float brk, float tail, float rev){ float bz = -2.38 - p.y; if(bz < 0.05) return 0.0; float dx = p.x - ox; float r = length(vec2(dx*0.8, bz));
          return (tail*0.35*exp(-r*r/(2.0*0.8*0.8)) + brk*0.8*exp(-r*r/(2.0*1.5*1.5)))*smoothstep(0.05, 0.9, bz); }
        void main(){
          float a;
          if(uFront > 0.5){ a = front(vP, 0.66, uL.x, uL.y, uL.z) + front(vP, -0.66, uR.x, uR.y, uR.z); gl_FragColor = vec4(uCol*a*0.62, a*0.62); }
          else { vec3 red = vec3(1.0, 0.10, 0.06); float s1 = rear(vP, 0.62, uL.x, uL.y, 0.0) + rear(vP, -0.62, uR.x, uR.y, 0.0);
            float bz = -2.38 - vP.y; float rv = 0.0; if(bz > 0.05){ float th = atan(vP.x, bz); rv = uRevS*exp(-pow(th/0.55, 2.0))*smoothstep(9.0, 1.0, bz)*smoothstep(0.05, 0.9, bz); }
            vec3 c = red*s1*0.32 + vec3(1.0,0.95,0.85)*rv*0.50; float al = s1*0.3 + rv*0.5; gl_FragColor = vec4(c, al); }
        }`,
    });
    const mesh = new B3.Mesh(geo, mat); mesh.position.y = 0.004; mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.visible = false; mesh.name = 'lamp_pool_' + (front ? 'front' : 'rear'); return mesh;
  }
  // ------------------------------------------------------------------ efectos (estado de funciones)
  funcOk(side) {
    const A = this.A, h = (id) => this.has(id), power = !A.electricDead, fx = A._fx || null, rearDead = !!(fx && fx.rear && fx.rear.lampsDead), s = side;
    const connF = h('hl_conn_' + s), connR = h('tl_conn_' + s) && !rearDead, hs = h('hl_housing_' + s), th = h('tl_housing_' + s);
    return {
      low: power && connF && hs && h('hl_bulb_low_' + s) && h('hl_proj_' + s), high: power && connF && hs && h('hl_bulb_hi_' + s) && h('hl_hi_' + s), drl: power && connF && hs && h('hl_drl_' + s),
      turnF: power && connF && hs && h('hl_bulb_turn_' + s) && h('hl_turn_' + s), tail: power && connR && th && h('tl_bulb_tail_' + s), stop: power && connR && th && h('tl_bulb_stop_' + s), rev: power && connR && th && h('tl_bulb_rev_' + s),
    };
  }
  effects() {
    const L = this.funcOk('L'), R = this.funcOk('R'), base = super.effects(), out = (k) => !L[k] || !R[k];
    return { ...base, ok: { L, R }, lowOut: out('low'), highOut: out('high'), drlOut: out('drl'), turnFOut: out('turnF'), tailOut: out('tail'), stopOut: out('stop'), revOut: out('rev'), anyOut: ['low', 'high', 'drl', 'turnF', 'tail', 'stop', 'rev'].some(out) };
  }
  // ------------------------------------------------------------------ bucle
  update(dt, veh) {
    super.update(dt, veh); this.t += dt; const A = this.A, B = A.body; if (!B || !B.lights) return; const Lg = B.lights;
    const wantNow = { low: !!Lg.lowBeam, high: !!Lg.highBeam, drlOn: !!Lg.drl, park: !!(Lg.parking || Lg.lowBeam), brake: !!Lg.brake, rev: !!Lg.reverse, turnL: !!Lg.turnL, turnR: !!Lg.turnR };
    ['L', 'R'].forEach((s) => {
      const ok = this.funcOk(s), turn = s === 'L' ? wantNow.turnL : wantNow.turnR, T = this.tgt;
      T['low:' + s] = ok.low && wantNow.low ? 1 : 0; T['high:' + s] = ok.high && wantNow.high ? 1 : 0;
      T['drl:' + s] = ok.drl ? (wantNow.drlOn && !wantNow.low ? 1 : (wantNow.park ? 0.38 : 0)) : 0;
      T['turnF:' + s] = ok.turnF && turn ? 1 : 0;
      T['tail:' + s] = ok.tail && wantNow.park ? 1 : 0;
      T['stop:' + s] = ok.stop ? (turn ? 1 : (wantNow.brake ? 1 : 0)) : 0;
      T['rev:' + s] = ok.rev && wantNow.rev ? 1 : 0; T['lens:' + s] = Math.max(T['tail:' + s] * 0.35, T['stop:' + s] * (wantNow.brake || turn ? 1 : 0), T['rev:' + s] * 0.2);
      // luces de aviso (por si se piden desde el exterior)
      this.ok['low:' + s] = ok.low;
    });
    // el freno enciende la funcion "stop" en ambos lados salvo el lado que esta en direccional (que parpadea)
    ['L', 'R'].forEach((s) => { const turn = s === 'L' ? wantNow.turnL : wantNow.turnR; if (wantNow.brake && !turn) this.tgt['stop:' + s] = this.funcOk(s).stop ? 1 : 0; });
    // en direccional + freno el lado del giro solo parpadea; si no hay freno, el W21W es la direccional (parpadeo), sin lente rojo permanente
    const tauOn = { low: 0.09, high: 0.09, turnF: 0.07, tail: 0.07, stop: 0.07, rev: 0.07, drl: 0.015, lens: 0.05 }, tauOff = { low: 0.16, high: 0.16, turnF: 0.14, tail: 0.14, stop: 0.12, rev: 0.12, drl: 0.015, lens: 0.10 };
    Object.keys(this.lvl).forEach((k) => { const f = k.split(':')[0], t = this.tgt[k], v = this.lvl[k], tau = t > v ? tauOn[f] : tauOff[f]; this.lvl[k] = v + (t - v) * (1 - Math.exp(-dt / tau)); if (Math.abs(this.lvl[k] - t) < 0.002) this.lvl[k] = t; });
    // materiales emisivos
    for (const [f, list] of Object.entries(this.fnMats)) { const lv = this.lvl[f] || 0; list.forEach((o) => { o.mat.emissive.copy(o.em); o.mat.emissiveIntensity = lv * o.gain; }); }
    // tercera luz de freno (LED en la tapa): solo con freno, energia y arnes trasero
    if (this.third) { const okThird = !A.electricDead && !(A._fx && A._fx.rear && A._fx.rear.lampsDead) && this.has('tl_conn_L'); this.third.emissive.setRGB(1.0, 0.05, 0.04); this.third.emissiveIntensity = okThird && wantNow.brake ? 4.0 : 0; }
    this._driveLights(wantNow);
  }
  _driveLights() {
    const A = this.A, lv = this.lvl, R = this.rig, sp = (s) => (s === 'L' ? R.spotL : R.spotR);
    ['L', 'R'].forEach((s, i) => {
      const light = sp(s); if (!light) return; const sg = s === 'L' ? 1 : -1;
      const low = lv['low:' + s], high = lv['high:' + s], drl = lv['drl:' + s], I = 1.75 * low + 2.15 * high + 0.34 * drl * (1 - low);
      const proj = PROJ_WORLD, x = sg * proj.x, y = 0.757, z = proj.z;
      light.position.set(x, y, z + 0.02); if (light.target) { light.target.position.set(sg * (proj.x + 9 * Math.tan(9 * PI / 180)) * 0.97 + (sg > 0 ? 0 : 0), 0.0, 26 + 12 * high); light.target.updateMatrixWorld(); }
      light.intensity = I; light.distance = 10 + 20 * low + 18 * high; light.angle = PI / 10 + (PI / 38) * high; light.penumbra = 0.55; light.color.setRGB(1.0, 0.925 + 0.04 * high, 0.82 + 0.1 * high);
    });
    // patron de piso
    const pf = this.pool.front, pr = this.pool.rear, on = (lv['low:L'] + lv['low:R'] + lv['high:L'] + lv['high:R'] + lv['drl:L'] + lv['drl:R']) > 0.01;
    pf.visible = on; if (on) { pf.material.uniforms.uL.value.set(lv['low:L'], lv['high:L'], lv['drl:L'], 0); pf.material.uniforms.uR.value.set(lv['low:R'], lv['high:R'], lv['drl:R'], 0); }
    const rOn = (lv['stop:L'] + lv['stop:R'] + lv['tail:L'] + lv['tail:R'] + lv['rev:L'] + lv['rev:R']) > 0.01;
    pr.visible = rOn; if (rOn) { pr.material.uniforms.uL.value.set(lv['stop:L'], lv['tail:L'], 0, 0); pr.material.uniforms.uR.value.set(lv['stop:R'], lv['tail:R'], 0, 0); pr.material.uniforms.uRevS.value = (lv['rev:L'] + lv['rev:R']) / 2; }
    // luces puntuales de las calaveras / direccionales / reversa (rojo, ambar, blanco) con su energia
    const set = (L, k, base, scale) => { if (L) L.intensity = base * scale; };
    const tail = A.taillightL, tailR = A.taillightR;
    if (tail && tailR) { const iL = 0.5 * lv['tail:L'] + 1.9 * lv['stop:L'], iR = 0.5 * lv['tail:R'] + 1.9 * lv['stop:R']; tail.intensity = iL; tailR.intensity = iR; tail.color.setHex(0xcc1a1a); tailR.color.setHex(0xcc1a1a); }
    set(A.reverseLight, 'rev', 1.8, (lv['rev:L'] + lv['rev:R']) / 2);
    if (A.turnLightL && A.turnLightR) { A.turnLightL.intensity = 1.6 * lv['turnF:L']; A.turnLightR.intensity = 1.6 * lv['turnF:R']; }
  }
}
