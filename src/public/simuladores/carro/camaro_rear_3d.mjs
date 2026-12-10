// =====================================================================================
// camaro_rear_3d.mjs - Cajuela y zaga del Camaro 1LS 2017: carroceria en blanco trasera (BIW) y sistema de impacto trasero REALES.
//   El GLB no trae estructura interior de cajuela (solo una cavidad horneada), asi que aqui se modela:
//   piso de cajuela estampado con nervaduras trapezoidales y pozo de rueda de refaccion, mamparo trasero (detras del respaldo, con
//   paso para esquis y orificios de drenaje), casquillos de pasarruedas (arcos con alma), panel de cola con cerrojo, viga de impacto
//   trasera de aluminio extruido con 2 absorbedores telescopicos, piso de carga alfombrado, bloque de fusibles trasero (lado derecho
//   bajo el piso de carga segun el manual del propietario 2017, p.290-291), kit inflador de llantas y arnes trasero con conectores.
//   Marco: mundo del visor (+Z frente, +X conductor, +Y arriba, metros).  Interfaz = PartSystem (camaro_parts_generic).
// =====================================================================================
/* global B3 */
import { G, canvasTexture } from './camaro_parts_common.mjs';
import { PartSystem } from './camaro_parts_generic.mjs';
import { rbox, plate, polyShape, fiberTexture, sheetTexture, corrTube } from './camaro_geo_extra.mjs';
import { LAYOUT as L } from './camaro_layout.mjs';

const PI = Math.PI, it = (g, m) => ({ g, m });
const cx = (r, h, x, y, z, seg = 18) => G.at(G.cyl(r, r, h, seg, 'x'), [x, y, z]);
const cy = (r, h, x, y, z, seg = 18) => G.at(G.cyl(r, r, h, seg, 'y'), [x, y, z]);
const cz = (r, h, x, y, z, seg = 18) => G.at(G.cyl(r, r, h, seg, 'z'), [x, y, z]);
const hexY = (af, h, x, y, z) => G.at(G.hex(af, h, 'y'), [x, y, z]);
const hexZ = (af, h, x, y, z) => G.at(G.hex(af, h, 'z'), [x, y, z]);

/** medidas de la cajuela (m). Fuente: GLB (rueda trasera en z=-1.339, cola en z~-2.39) + manual 2017 (bloque de fusibles lado derecho bajo el piso de carga) */
export const REAR = {
  floorY: 0.600, zFront: -1.120, zBack: -2.270, xMid: 0.520, xOut: 0.640,
  wheel: { z: -1.339, y: 0.351, R: 0.372 },
  well: { z: -1.84, R: 0.285, depth: 0.075 },
  fuse: { x: -0.40, z: -1.60 },                    // lado derecho (-X), bajo el piso de carga
  inflator: { x: 0.0, z: -1.84 },
  loadY: 0.668,
};

export const REAR_DEFS = {
  trunk_pan:    { name: 'Piso de cajuela (chapa estampada)', fixed: true, after: [], mass: 14, ex: [0, -0.25, -0.2], desc: 'Chapa de acero con nervaduras trapezoidales, pozo circular para refaccion/kit y puntos de soldadura. Estructura soldada: no se desmonta.' },
  rear_bulkhead:{ name: 'Mamparo trasero (detras del respaldo)', fixed: true, after: [], mass: 6, ex: [0, 0.1, 0.35], desc: 'Panel vertical que separa cabina y cajuela, con paso para esquis y drenajes.' },
  wheelhouse_L: { name: 'Pasarruedas trasero izquierdo (casquillo)', fixed: true, after: [], mass: 5, ex: [0.35, 0.1, 0], desc: 'Arco de chapa con alma interior.' },
  wheelhouse_R: { name: 'Pasarruedas trasero derecho (casquillo)', fixed: true, after: [], mass: 5, ex: [-0.35, 0.1, 0], desc: 'Arco de chapa con alma interior.' },
  tail_panel:   { name: 'Panel de cola (travesano trasero)', fixed: true, after: [], mass: 6, ex: [0, 0.2, -0.45], desc: 'Panel vertical con nicho de placa, refuerzo del cerrojo y puntos de la viga de impacto.' },
  crash_bar_r:  { name: 'Viga de impacto trasera (aluminio extruido)', after: [], mass: 3.6, ex: [0, -0.05, -0.8], dir: [0, 0, -1], dist: 0.35, desc: 'Perfil de aluminio de 2 celdas con 4 pernos.' },
  crush_can_RL: { name: 'Absorbedor de impacto trasero izquierdo', after: ['crash_bar_r'], mass: 0.8, ex: [0.35, 0, -0.55], dir: [0, 0, -1], dist: 0.16 },
  crush_can_RR: { name: 'Absorbedor de impacto trasero derecho', after: ['crash_bar_r'], mass: 0.8, ex: [-0.35, 0, -0.55], dir: [0, 0, -1], dist: 0.16 },
  load_floor:   { name: 'Piso de carga alfombrado', after: [], mass: 1.8, ex: [0, 0.55, 0], dir: [0, 1, 0], dist: 0.30, desc: 'Tapa de la zona del kit y del bloque de fusibles trasero; el lazo la levanta.' },
  rear_fuse:    { name: 'Bloque de fusibles trasero (lado derecho, bajo el piso de carga)', after: ['load_floor'], mass: 0.35, ex: [-0.15, 0.45, 0], dir: [0, 1, 0], dist: 0.22, desc: 'Manual 2017: F35 bomba de combustible/modulo de control, F1 desempañador, F20 luces de reversa, F23 BCM 1, F39 cierre trasero, etc.' },
  inflator_kit: { name: 'Kit inflador y sellador de llantas', after: ['load_floor'], mass: 2.0, ex: [0, 0.45, 0.1], dir: [0, 1, 0], dist: 0.25, desc: 'Compresor de 12 V con botella de sellador (el Camaro 2017 no lleva llanta de refaccion de serie).' },
  rear_harness: { name: 'Arnes trasero (calaveras, reversa, placa)', after: ['load_floor'], mass: 0.8, ex: [0, 0.4, -0.2], dir: [0, 1, 0], dist: 0.2 },
  trunk_latch:  { name: 'Cerrojo electrico de la tapa de cajuela', after: [], mass: 0.6, ex: [0, 0.1, -0.5], dir: [0, 0, -1], dist: 0.12 },
  trunk_seal:   { name: 'Sello de goma de la tapa (bulbo)', after: [], mass: 0.5, ex: [0, 0.35, 0], dir: [0, 1, 0], dist: 0.15 },
};
for (const k in REAR_DEFS) REAR_DEFS[k].group = 'Chassis';

// -------------------------------------------------------------------------------------------- materiales
function rearMaterials(M) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.65, ...o });
  const { texture: lbl } = canvasTexture(512, 400, (c, w, h) => {
    c.fillStyle = '#1c1d20'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8eaee'; c.font = 'bold 30px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('REAR COMPARTMENT FUSE BLOCK', w / 2, 26);
    c.font = '17px Arial'; c.textAlign = 'left'; const rows = [['F1', 'REAR DEFOG', '#d42424'], ['F3', 'ELEC PARK BRAKE', '#e9c61e'], ['F7', 'R WINDOW 1', '#2c63d8'], ['F9', 'L WINDOW 1', '#2c63d8'], ['F20', 'REVERSE LAMPS', '#2e9d40'], ['F23', 'BCM 1', '#e9c61e'], ['F35', 'FUEL PUMP / FSCM', '#d42424'], ['F39', 'REAR CLOSURE', '#2e9d40'], ['F41', 'BATT REG V CTRL', '#e9c61e'], ['F52', 'REAR PARK ASSIST', '#2c63d8']];
    rows.forEach((r, i) => { const x = 14 + (i % 2) * 250, y = 70 + Math.floor(i / 2) * 64; c.fillStyle = r[2]; c.fillRect(x, y, 44, 26); c.fillStyle = '#111'; c.font = 'bold 15px Arial'; c.fillText(r[0], x + 5, y + 14); c.fillStyle = '#e8eaee'; c.font = '17px Arial'; c.fillText(r[1], x + 52, y + 14); });
  }, { anisotropy: 16 });
  return {
    // la cajuela queda a la sombra de la tapa y la carroceria: un pequeno emisivo hace las veces de la luz de cortesia de la tapa
    sheet: S({ map: sheetTexture([4, 4], '#80858c'), color: 0xffffff, metalness: 0.2, roughness: 0.6, emissive: 0x2b2d31, side: B3.DoubleSide }), sheetLight: S({ map: sheetTexture([3, 3], '#9aa0a8'), color: 0xffffff, metalness: 0.2, roughness: 0.6, emissive: 0x303236, side: B3.DoubleSide }),
    carpet: S({ map: fiberTexture([14, 14]), color: 0x80828a, roughness: 1.0, metalness: 0, emissive: 0x1c1d20 }), foam: S({ color: 0x232427, roughness: 0.95 }),
    alu: M.alu, aluCast: M.aluCast, steel: M.steel, steelDark: M.steelDark, zinc: M.zinc, rubber: M.rubber, black: M.plasticBlack, coated: M.coatedMetal,
    seal: S({ color: 0x0b0b0c, roughness: 0.9 }), loom: S({ color: 0x0c0d0e, roughness: 0.55 }), plug: S({ color: 0x2d3035, roughness: 0.5 }),
    fuseBox: S({ color: 0x2b2d31, roughness: 0.55 }), fuseLabel: new B3.MeshStandardMaterial({ map: lbl, roughness: 0.6 }), orange: S({ color: 0xe8701a, roughness: 0.45 }), yellow: S({ color: 0xf0c419, roughness: 0.45 }), red: S({ color: 0xc41a22, roughness: 0.5 }),
    fuseRed: S({ color: 0xd42424, roughness: 0.35 }), fuseBlue: S({ color: 0x2c63d8, roughness: 0.35 }), fuseYellow: S({ color: 0xe9c61e, roughness: 0.35 }), fuseGreen: S({ color: 0x2e9d40, roughness: 0.35 }), weld: S({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.35 }),
    wires: [0xd42424, 0xf0f0f0, 0x111111, 0x2c63d8, 0xe9c61e, 0x2e9d40].map((c) => S({ color: c, roughness: 0.6 })),
  };
}

// -------------------------------------------------------------------------------------------- piezas fijas (BIW)
function buildTrunkPan(X) {
  const R = REAR, y = R.floorY, items = [];
  const out = [[-R.xMid, R.zFront], [R.xMid, R.zFront], [R.xMid, R.wheel.z - 0.215], [R.xOut, R.wheel.z - 0.285], [0.56, R.zBack], [-0.56, R.zBack], [-R.xOut, R.wheel.z - 0.285], [-R.xMid, R.wheel.z - 0.215]];
  const shape = polyShape(out, [[0, R.well.z, R.well.R]]);                                       // orificio del pozo (u=x, v=z)
  items.push(it(plate(shape, 0.0125, 'xz', [0, y, 0], { seg: 40 }), X.sheet));
  // pozo de refaccion/kit: cuenco con reborde
  const prof = [[R.well.R, 0], [R.well.R - 0.010, -0.010], [R.well.R - 0.030, -R.well.depth + 0.012], [R.well.R - 0.050, -R.well.depth], [0.0001, -R.well.depth]];
  const bowl = new B3.LatheGeometry(prof.map((p) => new B3.Vector2(p[0], p[1])), 40); items.push(it(G.at(bowl, [0, y, R.well.z]), X.sheet));
  items.push(it(G.at(G.torus(R.well.R + 0.002, 0.0055, 6, 40, 'y'), [0, y + 0.007, R.well.z]), X.sheetLight));
  // nervaduras trapezoidales (2 longitudinales + 2 transversales): relieves de 12 mm
  [-0.40, 0.40].forEach((x) => items.push(it(G.at(rbox(0.050, 0.012, 1.00, 0.004), [x, y + 0.0125 + 0.002, -1.70]), X.sheetLight)));
  [-1.48, -2.12].forEach((z) => items.push(it(G.at(rbox(1.00, 0.012, 0.050, 0.004), [0, y + 0.0125 + 0.002, z]), X.sheetLight)));
  // puntos de soldadura sobre las costuras y tornillos del kit de piso (aros de punto)
  for (let i = 0; i < 18; i++) { const x = -0.55 + i * (1.10 / 17); items.push(it(cy(0.0042, 0.0016, x, y + 0.0132, R.zBack + 0.030, 8), X.weld)); }
  [-1, 1].forEach((s) => { for (let i = 0; i < 8; i++) items.push(it(cy(0.0042, 0.0016, s * (R.xOut - 0.020), y + 0.0132, -1.65 - i * 0.075, 8), X.weld)); });
  // anillos de amarre (2 argollas de acero) en el piso
  [[-0.50, -1.28], [0.50, -1.28]].forEach(([x, z]) => items.push(it(G.at(G.torus(0.020, 0.0035, 6, 18, 'y'), [x * 0.95, y + 0.020, z - 0.10]), X.zinc)));
  return G.mergeMats(items);
}
function buildBulkhead(X) {
  const R = REAR, z = R.zFront - 0.014, items = [];
  const shape = polyShape([[-0.60, 0.58], [0.60, 0.58], [0.60, 0.97], [0.40, 1.00], [-0.40, 1.00], [-0.60, 0.97]], [{ rect: [0, 0.80, 0.26, 0.16, 0.012] }, ...[-0.46, -0.32, 0.32, 0.46].map((x) => [x, 0.72, 0.016]), ...[-0.46, 0.46].map((x) => [x, 0.90, 0.016])]);
  items.push(it(plate(shape, 0.012, 'xy', [0, 0, z], { seg: 20 }), X.sheet));
  // nervaduras horizontales y vertical central
  items.push(it(G.at(rbox(1.10, 0.020, 0.012, 0.004), [0, 0.64, z + 0.012]), X.sheetLight)); items.push(it(G.at(rbox(1.10, 0.020, 0.012, 0.004), [0, 0.93, z + 0.012]), X.sheetLight));
  items.push(it(G.at(rbox(0.026, 0.28, 0.012, 0.004), [0, 0.785, z + 0.012]), X.sheetLight));
  // bordes del paso para esquis con aislante
  items.push(it(G.at(rbox(0.290, 0.005, 0.016, 0.002), [0, 0.88, z + 0.006]), X.foam)); items.push(it(G.at(rbox(0.290, 0.005, 0.016, 0.002), [0, 0.72, z + 0.006]), X.foam));
  for (let i = 0; i < 16; i++) { const x = -0.54 + i * (1.08 / 15); items.push(it(cz(0.0042, 0.0016, x, 0.595, z + 0.0132, 8), X.weld)); items.push(it(cz(0.0042, 0.0016, x, 0.985, z + 0.0132, 8), X.weld)); }
  return G.mergeMats(items);
}
function arch(R0, R1) { const s = new B3.Shape(); s.absarc(0, 0, R1, 0, PI, false); s.lineTo(-R0, 0); s.absarc(0, 0, R0, PI, 0, true); s.closePath(); return s; }
function buildWheelhouse(X, side) {
  const R = REAR, W = R.wheel, items = [], xo = side > 0 ? 0.905 : -0.905, xi = side > 0 ? R.xMid : -R.xMid;
  // casquillo (arco) extruido entre xi y xo; plano 'zy': profundidad hacia -x
  const w = Math.abs(xo - xi), arcG = plate(arch(W.R + 0.022, W.R + 0.034), w, 'zy', [side > 0 ? xo : xi, 0, 0], { seg: 36 }); arcG.translate(0, 0, 0);
  const mv = (g) => { g.translate(0, W.y, W.z); return g; };
  items.push(it(mv(arcG), X.sheetLight));
  // alma interior (disco medio) en x = xi
  const web = new B3.Shape(); web.absarc(0, 0, W.R + 0.034, 0, PI, false); web.closePath();
  items.push(it(mv(plate(web, 0.012, 'zy', [xi + (side > 0 ? 0.012 : 0), 0, 0], { seg: 36 })), X.sheet));
  // bridas de soldadura al piso y al costado
  items.push(it(G.at(rbox(0.012, 0.050, 0.78, 0.003), [xi + (side > 0 ? 0.006 : -0.006), R.floorY + 0.030, W.z]), X.sheetLight));
  // pernos del pivote de la suspension (guia) y tapones de goma
  [[-0.20, 0.64], [0.20, 0.64]].forEach(([dz, y]) => { items.push(it(G.at(G.cyl(0.011, 0.011, 0.014, 14, 'x'), [xi + side * 0.016, y + 0.012, W.z + dz]), X.rubber)); });
  return G.mergeMats(items);
}
function buildTailPanel(X) {
  const R = REAR, z = R.zBack - 0.012, items = [];
  const shape = polyShape([[-0.56, 0.585], [0.56, 0.585], [0.50, 0.70], [0.34, 0.88], [0.30, 0.905], [-0.30, 0.905], [-0.34, 0.88], [-0.50, 0.70]], [{ rect: [0, 0.755, 0.092, 0.040, 0.008] }, { rect: [0, 0.675, 0.40, 0.080, 0.012] }]);
  items.push(it(plate(shape, 0.012, 'xy', [0, 0, z], { seg: 16 }), X.sheet));
  items.push(it(G.at(rbox(1.04, 0.018, 0.014, 0.004), [0, 0.600, z + 0.013]), X.sheetLight)); items.push(it(G.at(rbox(0.56, 0.018, 0.014, 0.004), [0, 0.870, z + 0.013]), X.sheetLight));
  [-0.40, 0.40].forEach((x) => items.push(it(G.at(rbox(0.060, 0.080, 0.014, 0.004), [x, 0.68, z + 0.013]), X.sheetLight)));
  // refuerzo del cerrojo (placa) y perno doble
  items.push(it(G.at(rbox(0.120, 0.060, 0.008, 0.003), [0, 0.790, z + 0.010]), X.coated)); [-1, 1].forEach((s) => items.push(it(hexZ(0.011, 0.006, s * 0.045, 0.790, z + 0.017), X.zinc)));
  for (let i = 0; i < 14; i++) { const x = -0.50 + i * (1.00 / 13); items.push(it(cz(0.0042, 0.0016, x, 0.592, z + 0.0132, 8), X.weld)); }
  // tuercas soldadas para los 4 pernos de la viga de impacto
  // puntas de los largueros traseros (donde se atornillan los absorbedores): caja soldada + placa con 4 tuercas
  { const c = L.CRASH_R; [-1, 1].forEach((sx) => { const x = sx * c.x; items.push(it(G.at(rbox(0.074, 0.070, 0.150, 0.008), [x, c.y, c.zCan0 + 0.075]), X.sheet)); items.push(it(G.at(rbox(0.104, 0.094, 0.008, 0.003), [x, c.y, c.zCan0 + 0.004]), X.coated));
    [-1, 1].forEach((a) => [-1, 1].forEach((b) => items.push(it(hexZ(0.013, 0.006, x + a * 0.040, c.y + b * 0.034, c.zCan0 + 0.011), X.zinc)))); }); }
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- piezas desmontables
function buildCrashBar(X) {
  const c = L.CRASH_R, items = [];
  // seccion (z,y) de 2 celdas: caja 0.085 x 0.066 con alma central y rebordes
  const h = c.half, sect = polyShape([[-h, -0.033], [h, -0.033], [h, 0.033], [-h, 0.033]], [{ rect: [-h / 2, 0, h * 0.72, 0.050, 0.004] }, { rect: [h / 2, 0, h * 0.72, 0.050, 0.004] }]);
  const beam = plate(sect, 0.90, 'zy', [0.45, c.y, c.zBeam], { seg: 8 }); items.push(it(beam, X.alu));
  [-0.40, 0.40].forEach((x) => [-1, 1].forEach((s) => { items.push(it(cz(0.0075, 0.012, x + s * 0.022, c.y, c.zBeam + c.half + 0.004, 12), X.zinc)); items.push(it(hexZ(0.015, 0.007, x + s * 0.022, c.y, c.zBeam + c.half + 0.0125), X.zinc)); }));
  return G.mergeMats(items);
}
function buildCrushCan(X, side) {
  const c = L.CRASH_R, x = side * c.x, z0 = c.zCan0, z1 = c.zBeam + c.half, len = z0 - z1, items = [];
  // dos tubos rectangulares telescopicos con costillas de colapso y bridas con 4 pernos
  items.push(it(G.at(rbox(0.070, 0.058, len * 0.55, 0.006), [x, c.y, z0 - len * 0.275]), X.alu)); items.push(it(G.at(rbox(0.060, 0.049, len * 0.55, 0.006), [x, c.y, z1 + len * 0.275]), X.aluCast));
  for (let i = 0; i < 3; i++) items.push(it(G.at(rbox(0.074, 0.062, 0.004, 0.0015), [x, c.y, z1 + len * (0.18 + i * 0.12)]), X.alu));
  [[z0 - 0.004], [z1 - 0.004]].forEach(([zz]) => items.push(it(G.at(rbox(0.100, 0.090, 0.008, 0.003), [x, c.y, zz]), X.coated)));
  [-1, 1].forEach((sx) => [-1, 1].forEach((sy) => { items.push(it(hexZ(0.013, 0.006, x + sx * 0.040, c.y + sy * 0.034, z0 - 0.011), X.zinc)); items.push(it(hexZ(0.013, 0.006, x + sx * 0.040, c.y + sy * 0.034, z1 - 0.011), X.zinc)); }));
  return G.mergeMats(items);
}
function buildLoadFloor(X) {
  const R = REAR, y = R.loadY, items = [];
  const shape = polyShape([[-0.50, -1.20], [0.50, -1.20], [0.50, -1.56], [0.62, -1.62], [0.62, -2.22], [-0.62, -2.22], [-0.62, -1.62], [-0.50, -1.56]], []);
  items.push(it(plate(shape, 0.014, 'xz', [0, y, 0], { seg: 8 }), X.carpet));
  items.push(it(G.at(rbox(1.00, 0.004, 0.010, 0.0015), [0, y + 0.001, -1.70]), X.foam));            // linea de plegado
  // lazo de tela para levantar
  items.push(it(G.tube([[-0.07, y + 0.003, -1.75], [-0.07, y + 0.030, -1.725], [0.07, y + 0.030, -1.725], [0.07, y + 0.003, -1.75]], 0.0065, 20, 6), X.foam));
  // refuerzos y tuercas de cierre
  [-0.30, 0.30].forEach((x) => items.push(it(G.at(rbox(0.060, 0.006, 0.060, 0.002), [x, y - 0.010, -2.18]), X.black)));
  return G.mergeMats(items);
}
function buildRearFuse(X) {
  const f = REAR.fuse, y0 = REAR.floorY + 0.0125, items = [];
  items.push(it(G.at(rbox(0.170, 0.046, 0.125, 0.006), [f.x, y0 + 0.023, f.z]), X.fuseBox));
  const lid = G.at(new B3.PlaneGeometry(0.152, 0.108), [f.x, y0 + 0.0465, f.z], [-PI / 2, 0, 0]); items.push(it(lid, X.fuseLabel));
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.016, 0.014, 0.020, 0.003), [f.x + s * 0.092, y0 + 0.030, f.z]), X.black)));
  // fusibles visibles en el borde (2 filas)
  const cols = [X.fuseRed, X.fuseBlue, X.fuseYellow, X.fuseGreen];
  for (let i = 0; i < 12; i++) items.push(it(G.at(rbox(0.010, 0.012, 0.004, 0.001), [f.x - 0.062 + (i % 6) * 0.0248, y0 + 0.043, f.z + (i < 6 ? -0.058 : 0.058)]), cols[i % 4]));
  // 2 conectores de entrada (cola de cables) y soporte
  [[-0.095, 0.008], [0.095, -0.008]].forEach(([dx, dz]) => { items.push(it(G.at(rbox(0.026, 0.020, 0.034, 0.004), [f.x + dx, y0 + 0.020, f.z + dz]), X.plug)); });
  items.push(it(G.at(rbox(0.200, 0.003, 0.150, 0.002), [f.x, y0 + 0.0015, f.z]), X.coated));
  [[-0.10, 0.065], [0.10, 0.065], [-0.10, -0.065], [0.10, -0.065]].forEach(([dx, dz]) => items.push(it(hexY(0.011, 0.005, f.x + dx, y0 + 0.006, f.z + dz), X.zinc)));
  return G.mergeMats(items);
}
function buildInflator(X) {
  const f = REAR.inflator, y0 = REAR.floorY - REAR.well.depth + 0.004, items = [];
  items.push(it(G.at(rbox(0.230, 0.090, 0.150, 0.016), [f.x - 0.020, y0 + 0.045, f.z + 0.0]), X.black));          // compresor
  items.push(it(G.at(rbox(0.170, 0.008, 0.110, 0.004), [f.x - 0.020, y0 + 0.094, f.z]), X.orange));              // tapa naranja
  items.push(it(cz(0.026, 0.022, f.x - 0.100, y0 + 0.050, f.z + 0.086, 20), X.steelDark)); items.push(it(cz(0.015, 0.008, f.x - 0.100, y0 + 0.050, f.z + 0.100, 16), X.zinc));
  items.push(it(G.tube([[f.x + 0.050, y0 + 0.030, f.z + 0.076], [f.x + 0.130, y0 + 0.010, f.z + 0.140], [f.x + 0.180, y0 + 0.012, f.z + 0.060], [f.x + 0.150, y0 + 0.020, f.z - 0.040]], 0.0075, 30, 8), X.black));
  items.push(it(cy(0.050, 0.100, f.x + 0.140, y0 + 0.050, f.z - 0.060, 24), X.yellow)); items.push(it(cy(0.026, 0.020, f.x + 0.140, y0 + 0.110, f.z - 0.060, 18), X.red)); items.push(it(cy(0.045, 0.008, f.x + 0.140, y0 + 0.003, f.z - 0.060, 24), X.black));
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.012, 0.050, 0.036, 0.004), [f.x - 0.120 + s * 0.0, y0 + 0.020, f.z + s * 0.050]), X.black)));
  return G.mergeMats(items);
}
function buildRearHarness(X) {
  const R = REAR, y = R.floorY + 0.028, f = R.fuse, items = [], lp = (pts, r) => it(corrTube(pts, r, { rib: 0.0095, amp: 0.11, rseg: 7 }), X.loom);
  items.push(lp([[f.x + 0.095, y - 0.004, f.z + 0.008], [f.x + 0.18, y + 0.004, f.z - 0.20], [0.30, y + 0.006, R.zBack + 0.18], [0.60, 0.70, R.zBack + 0.08]], 0.0085));       // a la calavera izquierda (+X)
  items.push(lp([[f.x - 0.095, y - 0.004, f.z - 0.008], [f.x - 0.12, y + 0.006, R.zBack + 0.28], [-0.35, y + 0.010, R.zBack + 0.10], [-0.60, 0.70, R.zBack + 0.08]], 0.0085));      // a la derecha
  items.push(lp([[f.x + 0.095, y - 0.002, f.z + 0.02], [0.05, y + 0.004, R.zBack + 0.35], [0.0, 0.66, R.zBack + 0.05]], 0.0065));                                                    // luces de placa / cerrojo
  items.push(lp([[f.x + 0.08, y - 0.002, f.z + 0.03], [f.x + 0.12, y + 0.004, R.zFront - 0.04], [0.25, 0.66, R.zFront - 0.02]], 0.0075));                                         // al interior (adelante)
  [[0.60, 0.70, R.zBack + 0.065], [-0.60, 0.70, R.zBack + 0.065], [0.0, 0.66, R.zBack + 0.045]].forEach(([x, yy, z]) => items.push(it(G.at(rbox(0.030, 0.022, 0.026, 0.004), [x, yy, z]), X.plug)));
  [[f.x + 0.18, y + 0.004, f.z - 0.20], [0.30, y + 0.006, R.zBack + 0.18], [-0.35, y + 0.010, R.zBack + 0.10]].forEach(([x, yy, z]) => items.push(it(G.at(rbox(0.018, 0.010, 0.014, 0.003), [x, yy + 0.006, z]), X.plug)));
  items.push(...[0, 1, 2, 3].map((k) => it(G.tube([[0.60, 0.70, R.zBack + 0.055], [0.585, 0.695 - k * 0.006, R.zBack + 0.03], [0.55, 0.69, R.zBack + 0.012]], 0.0012, 8, 5), X.wires[k])));
  return G.mergeMats(items);
}
function buildLatch(X) {
  const items = [], z = REAR.zBack - 0.012 + 0.0125;
  items.push(it(G.at(rbox(0.110, 0.070, 0.040, 0.008), [0, 0.790, z + 0.020]), X.steelDark));        // cuerpo del cerrojo
  items.push(it(G.at(rbox(0.060, 0.030, 0.030, 0.006), [0.050, 0.790, z + 0.054]), X.black));         // actuador
  items.push(it(G.tube([[0.0, 0.805, z + 0.040], [0.0, 0.84, z + 0.030], [0.0, 0.90, z + 0.020]], 0.0034, 14, 6), X.steel));    // pestillo (gancho)
  items.push(it(G.at(G.torus(0.014, 0.0035, 6, 18, 'z'), [0, 0.820, z + 0.042]), X.zinc));
  items.push(it(G.tube([[0.050, 0.790, z + 0.070], [0.20, 0.84, z + 0.060], [0.35, 0.78, z + 0.030]], 0.0028, 20, 6), X.steelDark));   // cable de emergencia
  [-1, 1].forEach((s) => items.push(it(hexZ(0.011, 0.006, s * 0.045, 0.790, z + 0.042), X.zinc)));
  return G.mergeMats(items);
}
function buildSeal(X) {
  const R = REAR, y = 0.905, pts = [[-0.50, y, R.zFront - 0.02], [0.50, y, R.zFront - 0.02], [0.60, y, -1.56], [0.58, y, -2.18], [0.30, y + 0.002, R.zBack + 0.012], [-0.30, y + 0.002, R.zBack + 0.012], [-0.58, y, -2.18], [-0.60, y, -1.56]];
  const curve = new B3.CatmullRomCurve3(pts.map((p) => new B3.Vector3(...p)), true, 'catmullrom', 0.15);
  const g = new B3.TubeGeometry(curve, 120, 0.0085, 8, true); return { geometry: g, materials: [X.seal] };
}

// -------------------------------------------------------------------------------------------- sistema
export class RearSystem extends PartSystem {
  constructor(reg) {
    super(reg, 'rear', REAR_DEFS, 'Cajuela y zaga'); const X = this.X = rearMaterials(this.M);
    this.add('trunk_pan', buildTrunkPan(X)); this.add('rear_bulkhead', buildBulkhead(X)); this.add('wheelhouse_L', buildWheelhouse(X, 1)); this.add('wheelhouse_R', buildWheelhouse(X, -1)); this.add('tail_panel', buildTailPanel(X));
    this.add('crash_bar_r', buildCrashBar(X)); this.add('crush_can_RL', buildCrushCan(X, 1)); this.add('crush_can_RR', buildCrushCan(X, -1));
    this.add('load_floor', buildLoadFloor(X)); this.add('rear_fuse', buildRearFuse(X)); this.add('inflator_kit', buildInflator(X)); this.add('rear_harness', buildRearHarness(X)); this.add('trunk_latch', buildLatch(X)); this.add('trunk_seal', buildSeal(X));
  }
  effects() {
    const R = this.graph.removed, has = (k) => !R.has(k);
    return {
      ...super.effects(), crashBarMissing: !has('crash_bar_r'), cansMissing: !has('crush_can_RL') || !has('crush_can_RR'), fuseBlockMissing: !has('rear_fuse'), harnessMissing: !has('rear_harness'), inflatorMissing: !has('inflator_kit'),
      noFuelPump: !has('rear_fuse'),                      // F35 bomba de combustible / modulo de control: esta en este bloque (manual 2017 p.291)
      lampsDead: !has('rear_harness') || !has('rear_fuse'), rearImpactK: (!has('crash_bar_r') ? 0.62 : 1) * (this.graph.removed.has('crush_can_RL') || this.graph.removed.has('crush_can_RR') ? 0.85 : 1),
    };
  }
}
