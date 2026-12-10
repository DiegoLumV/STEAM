// =====================================================================================
// camaro_bay_3d.mjs - Vano motor del Camaro 1LS 2017: carroceria en blanco (BIW) y modulo de enfriamiento REALES.
//   Sustituye las "masas borrosas" del GLB (componentes con foto horneada: panel del cortafuego, marco del radiador,
//   caja del radiador plana, interiores de salpicadera) por geometria: chapa estampada con nervaduras y puntos de
//   soldadura, pasamuros de goma, servofreno + cilindro maestro tandem + deposito DOT 4 translucido, modulo ABS,
//   soporte del radiador hidroformado con aligeramientos, viga de impacto + 2 absorbedores, radiador + condensador
//   con aletas senoidales, electroventilador de 7 aspas con motor DC, copas de torre de amortiguador y barra.
//   Marco: mundo del visor (+Z frente, +X conductor, +Y arriba, metros).  Interfaz = PartSystem (camaro_parts_generic).
// =====================================================================================
/* global B3 */
import { G, canvasTexture, notify, glbComponents, maskGlbComponents, setGlbMaskActive } from './camaro_parts_common.mjs';
import { PartSystem } from './camaro_parts_generic.mjs';
import { rbox, plate, polyShape, finTexture, fiberTexture, sheetTexture, corrTube } from './camaro_geo_extra.mjs';
import { LAYOUT as L } from './camaro_layout.mjs';

const PI = Math.PI, TWO_PI = PI * 2, V3 = (x, y, z) => new B3.Vector3(x, y, z);
const it = (g, m) => ({ g, m });
const cz = (r, h, x, y, z, seg = 24) => G.at(G.cyl(r, r, h, seg, 'z'), [x, y, z]);       // cilindro con eje Z centrado en (x,y,z)
const cx = (r, h, x, y, z, seg = 24) => G.at(G.cyl(r, r, h, seg, 'x'), [x, y, z]);
const cy = (r, h, x, y, z, seg = 24) => G.at(G.cyl(r, r, h, seg, 'y'), [x, y, z]);
const hexZ = (af, h, x, y, z) => G.at(G.hex(af, h, 'z'), [x, y, z]);
const hexY = (af, h, x, y, z) => G.at(G.hex(af, h, 'y'), [x, y, z]);
const ringZ = (R, r, x, y, z, seg = 20) => G.at(G.torus(R, r, 5, seg, 'z'), [x, y, z]);
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));
const FWZ = L.FW_Z;

// -------------------------------------------------------------------------------------------- definiciones (grafo de desmontaje)
// ex: vector de explosion · dir/dist: salida al desmontar · fixed: estructura soldada (no desmontable)
export const BAY_DEFS = {
  firewall:      { name: 'Cortafuego (chapa estampada con nervaduras)', fixed: true, after: [], mass: 11.0, ex: [0, 0, -0.30], desc: 'Panel de acero estampado soldado a la carroceria: nervaduras de rigidez, puntos de soldadura y pasamuros. No se desmonta.' },
  fw_grommets:   { name: 'Pasamuros de goma del cortafuego', after: [], mass: 0.4, ex: [0, 0.1, 0.25], dir: [0, 0, 1], dist: 0.18 },
  heater_hoses:  { name: 'Mangueras del calefactor (x2)', after: [], mass: 0.5, ex: [-0.2, 0.2, 0.4], dir: [0, 0.4, 1], dist: 0.25 },
  firewall_pad:  { name: 'Aislante acustico del cortafuego', after: ['brake_booster', 'fw_grommets'], mass: 1.1, ex: [0, 0, 0.3], dir: [0, 0, 1], dist: 0.22 },
  mc_reservoir:  { name: 'Deposito de liquido de frenos DOT 4 (translucido)', after: [], mass: 0.15, ex: [0, 0.35, 0.1], dir: [0, 1, 0], dist: 0.18, desc: 'Plastico translucido con marcas MIN/MAX y sensor de nivel. Liquido DOT 4 (ambar).' },
  master_cyl:    { name: 'Cilindro maestro tandem (aluminio)', after: ['mc_reservoir', 'brake_lines'], mass: 1.3, ex: [0, 0.1, 0.55], dir: [0, 0, 1], dist: 0.20, desc: 'Dos circuitos independientes (tandem). Si falta: sin frenos.' },
  brake_lines:   { name: 'Lineas de freno de acero (a modulo ABS)', after: ['abs_hcu'], mass: 0.4, ex: [0.1, 0.25, 0.5], dir: [0, 1, 0.3], dist: 0.12 },
  abs_hcu:       { name: 'Modulo hidraulico ABS / StabiliTrak', after: [], mass: 2.4, ex: [0.45, 0.1, 0.1], dir: [1, 0.2, 0], dist: 0.22 },
  brake_booster: { name: 'Servofreno de vacio (9")', after: ['master_cyl'], mass: 2.3, ex: [0, 0.1, 0.35], dir: [0, 0, 1], dist: 0.18, desc: 'Sin servofreno el pedal se endurece (freno con solo ~30% de eficacia).' },
  core_support:  { name: 'Soporte del radiador (acero hidroformado)', fixed: true, after: [], mass: 9.0, ex: [0, 0, 0.45], desc: 'Marco con orificios de alivio de peso, anclajes del cerrojo del cofre y de las bocinas. Soldado.' },
  hood_latch:    { name: 'Cerrojo del cofre con cable de liberacion', after: [], mass: 0.7, ex: [0, 0.3, 0.5], dir: [0, -1, 0.3], dist: 0.10 },
  horns:         { name: 'Bocinas del claxon (x2)', after: [], mass: 0.6, ex: [0, 0.2, 0.55], dir: [0, 0, 1], dist: 0.12 },
  crash_bar_f:   { name: 'Viga de impacto delantera (aluminio extruido)', after: [], mass: 4.1, ex: [0, 0, 0.75], dir: [0, 0, 1], dist: 0.35, desc: 'Perfil de aluminio con alma central y 4 pernos de montaje.' },
  crush_can_L:   { name: 'Absorbedor de impacto izquierdo', after: ['crash_bar_f'], mass: 0.9, ex: [0.35, 0, 0.6], dir: [0, 0, 1], dist: 0.18 },
  crush_can_R:   { name: 'Absorbedor de impacto derecho', after: ['crash_bar_f'], mass: 0.9, ex: [-0.35, 0, 0.6], dir: [0, 0, 1], dist: 0.18 },
  ac_lines:      { name: 'Lineas de A/C (descarga y liquido) con secador', after: [], mass: 1.1, ex: [-0.2, -0.1, 0.5], dir: [-1, 0, 0.5], dist: 0.15 },
  condenser:     { name: 'Condensador de A/C (aletas senoidales)', after: ['ac_lines'], mass: 3.0, ex: [0, 0, 0.62], dir: [0, 0, 1], dist: 0.28 },
  radiator:      { name: 'Radiador de aluminio (flujo transversal)', after: ['condenser', 'fan_shroud'], mass: 4.8, ex: [0, 0, 0.42], dir: [0, 0, 1], dist: 0.24, desc: 'Sin radiador el motor se sobrecalienta en segundos.' },
  fan:           { name: 'Ventilador de 7 aspas', after: [], mass: 0.9, ex: [0, 0, -0.30], dir: [0, 0, -1], dist: 0.20, desc: 'Gira cuando el refrigerante pasa de ~100 C o con el A/C; en marcha hay efecto molino.' },
  fan_motor:     { name: 'Motor electrico DC del ventilador', after: ['fan'], mass: 1.1, ex: [0, 0.1, -0.45], dir: [0, 0, -1], dist: 0.18 },
  fan_shroud:    { name: 'Carcasa deflectora del ventilador', after: ['fan_motor'], mass: 1.5, ex: [0, 0, -0.10], dir: [0, 0, -1], dist: 0.16 },
  strut_brace:   { name: 'Barra de torres de amortiguador (Chevrolet Performance)', after: [], mass: 1.6, ex: [0, 0.55, 0], dir: [0, 1, 0], dist: 0.20, desc: 'Accesorio OPCIONAL: no es de serie en el 1LS (se incluye por pedido del proyecto).' },
  strut_mount_L: { name: 'Copa de torre de amortiguador izquierda (fundicion)', after: ['strut_brace'], mass: 0.9, ex: [0.3, 0.45, 0], dir: [0, 1, 0], dist: 0.15 },
  strut_mount_R: { name: 'Copa de torre de amortiguador derecha (fundicion)', after: ['strut_brace'], mass: 0.9, ex: [-0.3, 0.45, 0], dir: [0, 1, 0], dist: 0.15 },
};

// -------------------------------------------------------------------------------------------- materiales extra (procedurales, nitidos)
function bayMaterials(M) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.7, ...o });
  return {
    sheet: S({ map: sheetTexture([5, 5], '#7a7f86'), color: 0xffffff, metalness: 0.35, roughness: 0.58 }),
    sheetLight: S({ map: sheetTexture([5, 5], '#9a9fa6'), color: 0xffffff, metalness: 0.4, roughness: 0.55 }),
    fiber: S({ map: fiberTexture([6, 6]), color: 0xffffff, metalness: 0, roughness: 1 }),
    fluid: S({ color: 0xc58a1c, metalness: 0, roughness: 0.18, transparent: true, opacity: 0.9 }),
    resv: S({ color: 0xe6e1d4, metalness: 0, roughness: 0.22, transparent: true, opacity: 0.42, depthWrite: false }),
    plasticDarkRib: S({ color: 0x101113, metalness: 0.05, roughness: 0.5 }),
    spot: S({ color: 0x55585d, metalness: 0.8, roughness: 0.4 }),
    paintGray: S({ color: 0x4b4f55, metalness: 0.5, roughness: 0.5 }),
    blueCap: S({ color: 0x2d5fb0, metalness: 0, roughness: 0.5 }),
    fanBlade: S({ color: 0x0d0e10, metalness: 0.05, roughness: 0.42, side: B3.DoubleSide }),
    shroudMat: S({ color: 0x141517, metalness: 0.05, roughness: 0.55, side: B3.DoubleSide }),
  };
}

// -------------------------------------------------------------------------------------------- etiquetas (textura de lienzo, texel < 0.7 mm)
function labelTex(w, h, draw) { return canvasTexture(w, h, draw, { anisotropy: 16 }).texture; }
function braceLabelMat() {
  const t = labelTex(512, 160, (c, w, h) => {
    c.fillStyle = '#16181b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c9ccd1'; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#e9c13a'; c.fillRect(18, 18, 14, h - 36); c.fillStyle = '#f2f3f5'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 46px Arial'; c.fillText('CHEVROLET', w / 2 + 8, 58); c.font = 'bold 30px Arial'; c.fillText('PERFORMANCE', w / 2 + 8, 104); c.font = '18px Arial'; c.fillStyle = '#9aa0a8'; c.fillText('STRUT TOWER BRACE', w / 2 + 8, 136);
  });
  return new B3.MeshStandardMaterial({ map: t, metalness: 0.2, roughness: 0.4 });
}
function dotMat() {
  const t = labelTex(256, 160, (c, w, h) => {
    c.fillStyle = '#e8e3d6'; c.fillRect(0, 0, w, h); c.fillStyle = '#b01a22'; c.fillRect(0, 0, w, 30); c.fillStyle = '#fff'; c.font = 'bold 22px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DOT 4  BRAKE FLUID', w / 2, 16);
    c.fillStyle = '#222'; c.font = 'bold 20px Arial'; c.textAlign = 'left'; c.fillText('MAX', 14, 52); c.fillText('MIN', 14, 128);
    c.strokeStyle = '#222'; c.lineWidth = 3; c.beginPath(); c.moveTo(70, 52); c.lineTo(w - 14, 52); c.moveTo(70, 128); c.lineTo(w - 14, 128); c.stroke();
    c.font = '15px Arial'; c.fillStyle = '#444'; c.fillText('USE ONLY NEW DOT 4', 14, 92);
  });
  return new B3.MeshStandardMaterial({ map: t, metalness: 0, roughness: 0.5, transparent: true, opacity: 0.96 });
}

// -------------------------------------------------------------------------------------------- geometrias
/** corona del cortafuego (poligono con tunel de transmision en el centro) */
function firewallOutline() {
  const p = [[-0.71, 0.33], [-0.17, 0.33], [-0.17, 0.47]];
  for (let i = 1; i < 10; i++) { const a = PI - (PI * i) / 10; p.push([0.17 * Math.cos(a), 0.47 + 0.17 * Math.sin(a)]); }
  p.push([0.17, 0.47], [0.17, 0.33], [0.71, 0.33], [0.745, 0.56], [0.725, 0.80], [0.63, 0.93], [-0.63, 0.93], [-0.725, 0.80], [-0.745, 0.56]);
  return p;
}
const FW_HOLES = [
  [L.BOOSTER.x, L.BOOSTER.y, 0.050], [L.STEER_HOLE.x, L.STEER_HOLE.y, L.STEER_HOLE.r], [-0.30, 0.79, 0.016], [-0.355, 0.75, 0.016], [-0.14, 0.62, 0.032],
];
const FW_HARNESS = { rect: [-0.08, 0.80, 0.12, 0.06, 0.008] };

function buildFirewall(X, M) {
  const items = [];
  const shape = polyShape(firewallOutline(), [...FW_HOLES, FW_HARNESS]);
  items.push(it(plate(shape, L.FW_T, 'xy', [0, 0, FWZ - L.FW_T]), X.sheet));
  const zf = FWZ + 0.0035;                                        // nervaduras embutidas (relieve sobre la cara delantera)
  [-0.60, -0.50, 0.50, 0.62].forEach((x) => items.push(it(G.at(rbox(0.038, 0.36, 0.008, 0.003), [x, 0.64, zf]), X.sheet)));
  items.push(it(G.at(rbox(1.05, 0.030, 0.008, 0.003), [0, 0.885, zf]), X.sheet));
  items.push(it(G.at(rbox(0.26, 0.026, 0.008, 0.003), [-0.40, 0.42, zf]), X.sheet)); items.push(it(G.at(rbox(0.26, 0.026, 0.008, 0.003), [0.40, 0.42, zf]), X.sheet));
  [-0.26, 0.26].forEach((x) => items.push(it(G.at(rbox(0.030, 0.17, 0.008, 0.003), [x, 0.78, zf]), X.sheet)));
  // puntos de soldadura (dimples) en el borde superior y los laterales
  const sp = [];
  lin(-0.60, 0.60, 34).forEach((x) => sp.push(cz(0.0045, 0.002, x, 0.910, FWZ + 0.001, 10)));
  lin(0.35, 0.78, 14).forEach((y) => { sp.push(cz(0.0045, 0.002, -0.715 + (y - 0.35) * 0.02, y, FWZ + 0.001, 10)); sp.push(cz(0.0045, 0.002, 0.715 - (y - 0.35) * 0.02, y, FWZ + 0.001, 10)); });
  items.push(it(G.merge(sp), X.spot));
  // pernos de montaje del servofreno (4 espárragos visibles saliendo del cortafuego)
  const bx = L.BOOSTER.x, by = L.BOOSTER.y; const st = [];
  [[0.075, 0.075], [-0.075, 0.075], [0.075, -0.075], [-0.075, -0.075]].forEach(([dx, dy]) => st.push(G.at(G.stud(0.0045, 0.030, 0.004, 8), [bx + dx, by + dy, FWZ])));
  items.push(it(G.merge(st), M.zinc));
  return G.mergeMats(items);
}
function buildGrommets(X, M) {
  const items = [], z = FWZ;
  [[-0.30, 0.79, 0.016], [-0.355, 0.75, 0.016]].forEach(([x, y, r]) => { items.push(it(G.at(G.torus(r + 0.004, 0.0045, 6, 20, 'z'), [x, y, z + 0.003]), M.rubber)); items.push(it(cz(r + 0.002, 0.012, x, y, z - 0.003, 16), M.rubber)); });
  items.push(it(G.at(rbox(0.145, 0.085, 0.014, 0.008), [-0.08, 0.80, z + 0.004]), M.rubber));                                        // pasamuros del arnes
  items.push(it(G.at(G.torus(0.039, 0.006, 6, 24, 'z'), [-0.14, 0.62, z + 0.004]), M.rubber)); items.push(it(cz(0.0335, 0.014, -0.14, 0.62, z, 20), M.rubber));       // A/C -> evaporador
  // fuelle (boot) de la columna de direccion: cono de goma con 3 pliegues (perfil de la base al cuello, ascendente en z)
  const sh = L.STEER_HOLE; const prof = [[0.026, 0], [0.062, 0], [0.060, 0.004], [0.048, 0.012], [0.056, 0.022], [0.044, 0.032], [0.052, 0.042], [0.040, 0.052], [0.034, 0.062], [0.030, 0.070], [0.0262, 0.070]];
  items.push(it(G.at(G.lathe(prof, 28, 'z'), [sh.x, sh.y, z]), M.rubber));
  // lineas del A/C y del calefactor que cruzan (aluminio) hacia el evaporador
  items.push(it(G.rod([-0.150, 0.640, z + 0.04], [-0.150, 0.640, z - 0.02], 0.0085, 10), M.alu)); items.push(it(G.rod([-0.128, 0.600, z + 0.04], [-0.128, 0.600, z - 0.02], 0.0065, 10), M.alu));
  return G.mergeMats(items);
}
function buildHeaterHoses(X, M) {
  const items = [], z = FWZ + 0.01;
  [[[-0.300, 0.790, z], [-0.285, 0.805, 1.085], [-0.220, 0.800, 1.140], [-0.140, 0.775, 1.178]], [[-0.355, 0.750, z], [-0.330, 0.730, 1.095], [-0.250, 0.705, 1.140], [-0.150, 0.690, 1.178]]].forEach((pts) => {
    items.push(it(G.tube(pts, 0.0155, 28, 10), M.rubberSoft));
    [pts[0], pts[pts.length - 1]].forEach((p) => items.push(it(G.at(G.torus(0.0165, 0.0018, 4, 14, 'z'), [p[0], p[1], p[2] + (p === pts[0] ? 0.012 : -0.012)]), M.zinc)));
  });
  return G.mergeMats(items);
}
function buildPad(X, M) {
  const R = polyShape([[0.20, 0.36], [0.68, 0.36], [0.68, 0.90], [0.20, 0.90]], [[L.BOOSTER.x, L.BOOSTER.y, 0.062], [L.STEER_HOLE.x, L.STEER_HOLE.y, 0.062]]);
  const Lf = polyShape([[-0.68, 0.36], [-0.20, 0.36], [-0.20, 0.90], [-0.68, 0.90]], [[-0.30, 0.79, 0.026], [-0.355, 0.75, 0.026]]);
  return G.mergeMats([it(plate(R, 0.012, 'xy', [0, 0, FWZ + 0.0075]), X.fiber), it(plate(Lf, 0.012, 'xy', [0, 0, FWZ + 0.0075]), X.fiber)]);
}
/** servofreno + cilindro maestro + deposito: ejes en Z; origen del conjunto en el cortafuego */
function buildBooster(X, M) {
  const bx = L.BOOSTER.x, by = L.BOOSTER.y, z0 = FWZ, items = [];
  const prof = [[0.020, 0], [0.105, 0], [0.108, 0.010], [0.108, 0.060], [0.1055, 0.064], [0.113, 0.069], [0.113, 0.078], [0.1055, 0.083], [0.104, 0.088], [0.100, 0.118], [0.086, 0.137], [0.050, 0.145], [0.034, 0.152], [0.034, 0.165], [0.0, 0.165]];
  items.push(it(G.at(G.lathe(prof, 56, 'z'), [bx, by, z0]), X.paintGray));
  // aro de union (costura rodada) en zinc y 4 pestañas de cierre
  items.push(it(G.at(G.torus(0.1085, 0.0034, 6, 56, 'z'), [bx, by, z0 + 0.0665]), M.zinc));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TWO_PI; items.push(it(G.at(rbox(0.012, 0.016, 0.014, 0.002), [bx + Math.cos(a) * 0.113, by + Math.sin(a) * 0.113, z0 + 0.0735]), M.zinc)); }
  // nariz de montaje del cilindro maestro: brida con 2 espárragos largos y tuercas
  items.push(it(G.at(rbox(0.100, 0.046, 0.012, 0.004), [bx, by, z0 + 0.171]), X.paintGray));
  [-1, 1].forEach((s) => { items.push(it(G.at(G.stud(0.0052, 0.036, 0.0045, 8), [bx + s * 0.040, by, z0 + 0.165]), M.zinc)); items.push(it(hexZ(0.014, 0.008, bx + s * 0.040, by, z0 + 0.1990), M.zinc)); });
  // placa de identificacion
  items.push(it(G.at(rbox(0.050, 0.026, 0.0016, 0.001), [bx - 0.050, by + 0.050, z0 + 0.0900]), M.plasticWhite));
  // valvula de retencion (vacio) + manguera al multiple de admision
  items.push(it(cy(0.0125, 0.035, bx + 0.040, by + 0.116, z0 + 0.100, 14), M.plasticBlack)); items.push(it(G.at(G.sphere(0.0125, 12, 8), [bx + 0.040, by + 0.1335, z0 + 0.100]), M.plasticBlack));
  const hp = [[bx + 0.040, by + 0.135, z0 + 0.100], [bx + 0.035, by + 0.152, z0 + 0.150], [0.250, 0.855, 1.230], [0.175, 0.790, 1.300]];
  items.push(it(G.tube(hp, 0.0098, 36, 10), M.rubberSoft)); items.push(it(G.at(G.torus(0.0108, 0.0016, 4, 14, 'y'), [bx + 0.040, by + 0.1465, z0 + 0.1]), M.zinc)); items.push(it(G.at(G.torus(0.0108, 0.0016, 4, 14, 'z'), [0.178, 0.791, 1.292]), M.zinc));
  return G.mergeMats(items);
}
function buildMasterCyl(X, M) {
  const bx = L.BOOSTER.x, by = L.BOOSTER.y, zf = FWZ + 0.177, items = [];
  items.push(it(G.at(rbox(0.092, 0.050, 0.012, 0.005), [bx, by, zf + 0.006]), M.aluCast));                                            // brida
  items.push(it(cz(0.0245, 0.110, bx, by, zf + 0.067, 28), M.aluCast));                                                                // 1.er cuerpo
  items.push(it(cz(0.0200, 0.050, bx, by, zf + 0.147, 24), M.aluCast));                                                                // etapa delgada
  items.push(it(G.at(G.torus(0.0235, 0.0030, 6, 28, 'z'), [bx, by, zf + 0.012]), M.alu)); items.push(it(G.at(G.torus(0.0205, 0.0026, 6, 24, 'z'), [bx, by, zf + 0.172]), M.alu));
  items.push(it(cz(0.0150, 0.008, bx, by, zf + 0.176, 20), M.zinc));                                                                    // tapon posterior (circlip)
  // bocas de salida (2 circuitos) con tuercas de linea: arriba, en z 0.095 y 0.135
  [0.100, 0.138].forEach((dz, i) => { const s = i ? 1 : -1; items.push(it(cy(0.0085, 0.020, bx + s * 0.012, by + 0.030, zf + dz, 10), M.brass)); items.push(it(hexY(0.0125, 0.008, bx + s * 0.012, by + 0.044, zf + dz), M.zinc)); });
  // asientos del deposito (2 bocas con sellos de goma)
  [0.060, 0.112].forEach((dz) => { items.push(it(G.at(G.cyl(0.0120, 0.0120, 0.010, 14, 'y'), [bx, by + 0.0245 + 0.004, zf + dz]), M.rubber)); });
  return G.mergeMats(items);
}
function buildReservoir(X, M) {
  const bx = L.BOOSTER.x, by = L.BOOSTER.y, zf = FWZ + 0.177, items = [], yb = by + 0.034;
  const body = G.at(rbox(0.074, 0.058, 0.108, 0.010), [bx, yb + 0.030, zf + 0.086]);
  items.push(it(body, X.resv));
  items.push(it(G.at(rbox(0.066, 0.036, 0.100, 0.007), [bx, yb + 0.022, zf + 0.086]), X.fluid));                                         // liquido DOT 4
  items.push(it(G.at(G.box(0.0020, 0.054, 0.090), [bx, yb + 0.030, zf + 0.086]), X.resv));                                             // mampara central
  [0.060, 0.112].forEach((dz) => items.push(it(cy(0.0105, 0.016, bx, by + 0.0245 + 0.012, zf + dz, 12), M.rubber)));                    // cuellos
  items.push(it(cy(0.0275, 0.020, bx, yb + 0.068, zf + 0.086, 28), M.plasticBlack));                                                  // tapa
  const rib = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * TWO_PI; rib.push(G.at(G.box(0.0026, 0.016, 0.0036), [bx + Math.cos(a) * 0.0278, yb + 0.068, zf + 0.086 + Math.sin(a) * 0.0278], [0, -a, 0])); }
  items.push(it(G.merge(rib), M.plasticBlack));
  items.push(it(G.at(rbox(0.024, 0.016, 0.020, 0.003), [bx + 0.049, yb + 0.032, zf + 0.098]), M.plasticBlack));                         // conector del sensor de nivel
  [-1, 1].forEach((s) => items.push(it(G.at(G.box(0.0012, 0.008, 0.0026), [bx + 0.0615, yb + 0.032, zf + 0.098 + s * 0.005]), M.brass)));
  // etiqueta DOT 4 con marcas MAX/MIN (cara frontal)
  items.push(it(G.at(G.merge([new B3.PlaneGeometry(0.066, 0.040)]), [bx, yb + 0.030, zf + 0.1404]), X.dot));
  return G.mergeMats(items);
}
function buildAbsHcu(X, M) {
  const x = 0.575, y = 0.625, z = 1.135, items = [];
  items.push(it(G.at(rbox(0.116, 0.082, 0.126, 0.006), [x, y, z]), M.aluCast));
  items.push(it(G.at(rbox(0.120, 0.012, 0.130, 0.004), [x, y - 0.046, z]), M.coatedMetal));                                             // soporte inferior
  [-1, 1].forEach((s) => [-1, 1].forEach((q) => { items.push(it(cy(0.012, 0.016, x + s * 0.045, y - 0.060, z + q * 0.045, 14), M.rubber)); items.push(it(hexY(0.012, 0.005, x + s * 0.045, y - 0.0705, z + q * 0.045), M.zinc)); }));
  items.push(it(cx(0.027, 0.060, x + 0.088, y - 0.004, z + 0.004, 28), M.coatedMetal));                                                  // motor de la bomba
  items.push(it(cx(0.018, 0.010, x + 0.122, y - 0.004, z + 0.004, 20), M.plasticBlack));
  items.push(it(G.at(rbox(0.050, 0.034, 0.056, 0.005), [x - 0.012, y + 0.058, z - 0.040]), M.plasticBlack));                          // conector EBCM
  items.push(it(G.at(rbox(0.044, 0.008, 0.050, 0.003), [x - 0.012, y + 0.080, z - 0.040]), M.plasticBlue || M.plasticGray));
  // 8 puertos con tuercas de linea en la cara superior
  [[-0.036, -0.036], [-0.012, -0.036], [0.012, -0.036], [0.036, -0.036], [-0.036, 0.036], [-0.012, 0.036], [0.012, 0.036], [0.036, 0.036]].forEach(([dx, dz]) => { items.push(it(hexY(0.0125, 0.0085, x + dx, y + 0.045, z + dz), M.zinc)); items.push(it(cy(0.0045, 0.010, x + dx, y + 0.054, z + dz, 8), M.steel)); });
  return G.mergeMats(items);
}
function buildBrakeLines(X, M) {
  const bx = L.BOOSTER.x, by = L.BOOSTER.y, zf = FWZ + 0.177, items = [], r = 0.0034;
  const top = (dz, s) => [bx + s * 0.012, by + 0.0535, zf + dz];
  // MC -> HCU (2 circuitos) y 4 salidas hacia ruedas
  const hcu = (dx, dz) => [0.575 + dx, 0.680, 1.135 + dz];
  const L1 = [top(0.100, -1), [0.37, 0.80, 1.250], [0.46, 0.795, 1.280], [0.55, 0.73, 1.250], hcu(-0.036, 0.036)], L2 = [top(0.138, 1), [0.40, 0.82, 1.290], [0.50, 0.81, 1.300], [0.61, 0.74, 1.250], hcu(0.012, 0.036)];
  [L1, L2].forEach((p) => items.push(it(G.tube(p, r, 40, 6), M.steel)));
  [[hcu(-0.012, -0.036), [0.56, 0.74, 1.040], [0.64, 0.60, 1.045], [0.68, 0.40, 1.060]], [hcu(0.012, -0.036), [0.60, 0.75, 1.040], [0.68, 0.50, 1.050], [0.70, 0.36, 1.070]], [hcu(-0.036, -0.036), [0.52, 0.72, 1.045], [0.52, 0.55, 1.050], [0.60, 0.36, 1.075]], [hcu(0.036, -0.036), [0.63, 0.74, 1.048], [0.66, 0.55, 1.055], [0.65, 0.35, 1.080]]].forEach((p) => items.push(it(G.tube(p, r, 36, 6), M.steel)));
  [[0.46, 0.795, 1.280], [0.50, 0.81, 1.300]].forEach((p) => items.push(it(G.at(G.hex(0.010, 0.006, 'y'), p), M.zinc)));
  // abrazaderas de plastico (clips) a lo largo de la linea
  [[0.46, 0.795, 1.28], [0.62, 0.45, 1.05], [0.56, 0.74, 1.04]].forEach((p) => items.push(it(G.at(rbox(0.014, 0.012, 0.014, 0.003), p), M.plasticBlack)));
  return G.mergeMats(items);
}

// ---- soporte del radiador, viga de impacto, cerrojo
function buildCoreSupport(X, M) {
  const items = [], zc = 1.905, zw = 0.140;
  // travesaño superior: placa horizontal con 7 aligeramientos + faldón delantero con ranuras
  const holesTop = lin(-0.50, 0.50, 7).map((x) => [x, 0, 0.022]); const shT = polyShape([[-0.64, -zw / 2], [0.64, -zw / 2], [0.64, zw / 2], [-0.64, zw / 2]], holesTop.map(([x, , r]) => [x, 0.012, r]));
  items.push(it(plate(shT, 0.004, 'xz', [0, 0.865, zc]), X.sheet));
  const shF = polyShape([[-0.64, 0.0], [0.64, 0.0], [0.64, 0.050], [-0.64, 0.050]], lin(-0.52, 0.52, 9).map((x) => ({ rect: [x, 0.025, 0.05, 0.016, 0.008] })));
  items.push(it(plate(shF, 0.004, 'xy', [0, 0.815, zc + zw / 2]), X.sheet));
  // travesaño inferior (bandeja) con aligeramientos y asiento del radiador
  const shB = polyShape([[-0.64, -zw / 2], [0.64, -zw / 2], [0.64, zw / 2], [-0.64, zw / 2]], lin(-0.50, 0.50, 6).map((x) => [x, 0.0, 0.020]));
  items.push(it(plate(shB, 0.004, 'xz', [0, 0.428, zc]), X.sheet));
  items.push(it(plate(polyShape([[-0.64, 0.0], [0.64, 0.0], [0.64, 0.040], [-0.64, 0.040]], lin(-0.5, 0.5, 6).map((x) => ({ rect: [x, 0.020, 0.06, 0.014, 0.007] }))), 0.004, 'xy', [0, 0.388, zc + zw / 2]), X.sheet));
  // montantes laterales: panel plano 'zy' con 6 orificios + canal de refuerzo
  [-1, 1].forEach((s) => {
    const sh = polyShape([[1.835, 0.428], [1.975, 0.428], [1.975, 0.865], [1.835, 0.865]], [[1.905, 0.50, 0.020], [1.905, 0.58, 0.020], [1.905, 0.66, 0.020], [1.905, 0.74, 0.020], [1.905, 0.82, 0.020]]);
    items.push(it(plate(sh, 0.004, 'zy', [s * 0.640, 0, 0]), X.sheet)); items.push(it(G.beam([s * 0.642, 0.43, 1.84], [s * 0.642, 0.865, 1.84], 0.012, 0.030), X.sheet)); items.push(it(G.beam([s * 0.642, 0.43, 1.97], [s * 0.642, 0.865, 1.97], 0.012, 0.030), X.sheet));
    // cuernos de larguero (rieles): cajón de acero hasta los absorbedores
    items.push(it(G.at(G.box(0.080, 0.080, 0.190), [s * L.CRASH_F.x, L.CRASH_F.y, 1.870]), X.sheetLight)); items.push(it(G.at(G.box(0.100, 0.100, 0.012), [s * L.CRASH_F.x, L.CRASH_F.y, L.CRASH_F.zCan0 - 0.006]), X.sheetLight));
  });
  // soportes de las bocinas y del cerrojo (placas con agujeros)
  items.push(it(plate(polyShape([[-0.09, 0], [0.09, 0], [0.09, 0.055], [-0.09, 0.055]], [[-0.05, 0.027, 0.008], [0.05, 0.027, 0.008], [0, 0.027, 0.012]]), 0.003, 'xy', [0, 0.810, zc - 0.005]), X.sheetLight));
  // tuercas de caja y pernos de la cabeza de los montantes
  const bolts = []; [-1, 1].forEach((s) => lin(0.48, 0.84, 4).forEach((y) => bolts.push(G.at(G.hex(0.010, 0.005, 'x'), [s * 0.6475, y, 1.84])))); lin(-0.56, 0.56, 8).forEach((x) => bolts.push(G.at(G.hex(0.010, 0.005, 'y'), [x, 0.869, zc - 0.05])));
  items.push(it(G.merge(bolts), M.zinc));
  // puntos de soldadura
  const sp = []; lin(-0.60, 0.60, 28).forEach((x) => { sp.push(cy(0.0042, 0.002, x, 0.8665, zc + zw / 2 - 0.008, 8)); sp.push(cy(0.0042, 0.002, x, 0.4295, zc + zw / 2 - 0.008, 8)); }); items.push(it(G.merge(sp), X.spot));
  return G.mergeMats(items);
}
function buildHoodLatch(X, M) {
  const zc = 1.935, items = [];
  items.push(it(G.at(rbox(0.095, 0.050, 0.060, 0.005), [0, 0.835, zc]), M.coatedMetal)); items.push(it(G.at(rbox(0.070, 0.020, 0.040, 0.004), [0, 0.800, zc + 0.01]), M.steelDark));
  items.push(it(G.at(G.torus(0.020, 0.005, 6, 16, 'x'), [0, 0.800, zc - 0.04]), M.steel));                                                 // gancho de seguridad
  items.push(it(G.at(rbox(0.012, 0.050, 0.010, 0.002), [0.040, 0.805, zc - 0.038]), M.steel));                                              // palanca secundaria
  [-0.036, 0.036].forEach((x) => { items.push(it(G.at(G.cyl(0.0035, 0.0035, 0.070, 8, 'y'), [x, 0.842, zc + 0.012]), M.zinc)); });
  // cable de liberacion (funda negra) hasta la palanca del interior (pared del cortafuego, lado conductor)
  items.push(it(G.tube([[0.045, 0.830, zc], [0.30, 0.842, 1.890], [0.56, 0.866, 1.780], [0.665, 0.868, 1.560], [0.668, 0.868, 1.250], [0.640, 0.866, 1.050]], 0.0042, 90, 6), M.rubber));
  [[0.30, 0.842, 1.890], [0.56, 0.866, 1.780], [0.668, 0.868, 1.560], [0.668, 0.868, 1.250]].forEach((p) => items.push(it(G.at(rbox(0.012, 0.010, 0.016, 0.002), p), M.plasticBlack)));
  return G.mergeMats(items);
}
function buildHorns(X, M) {
  const items = []; [[-0.46, 0.80], [0.46, 0.80]].forEach(([x, y], k) => {
    items.push(it(G.at(G.cyl(0.036, 0.036, 0.040, 20, 'z'), [x, y, 1.925]), M.coatedMetal)); items.push(it(G.at(G.cyl(0.022, 0.044, 0.050, 20, 'z'), [x, y, 1.9695]), M.coatedMetal));
    items.push(it(G.at(rbox(0.016, 0.016, 0.012, 0.003), [x + 0.032, y, 1.915]), M.plasticBlack));
  });
  return G.mergeMats(items);
}
function buildCrashBar(X, M) {
  const C = L.CRASH_F, z0 = C.zBeam - 0.035, items = [];
  // perfil extruido: 2 camaras con alma central; extrusion a lo largo de X (plano z-y)
  const sh = polyShape([[0, 0], [0.070, 0], [0.070, 0.105], [0, 0.105]], [{ rect: [0.0175, 0.0255, 0.0245, 0.0300, 0.002] }, { rect: [0.0525, 0.0255, 0.0245, 0.0300, 0.002] }, { rect: [0.0175, 0.0795, 0.0245, 0.0300, 0.002] }, { rect: [0.0525, 0.0795, 0.0245, 0.0300, 0.002] }]);
  items.push(it(plate(sh, 1.20, 'zy', [0.60, C.y - 0.0525, z0]), M.aluCast));
  // pernos de montaje y arandelas (4) + remaches
  [-1, 1].forEach((s) => [-1, 1].forEach((q) => { const x = s * C.x + q * 0.032; items.push(it(G.at(G.hex(0.016, 0.009, 'z'), [x, C.y + 0.020 * q, z0 + 0.076]), M.zinc)); items.push(it(cz(0.015, 0.003, x, C.y + 0.020 * q, z0 + 0.0715, 18), M.zinc)); }));
  // oreja de remolque (gancho) en el centro
  items.push(it(G.at(G.torus(0.020, 0.006, 6, 18, 'z'), [0, C.y - 0.060, z0 + 0.030]), M.steel));
  return G.mergeMats(items);
}
function buildCrushCan(X, M, s) {
  const C = L.CRASH_F, z0 = C.zCan0, z1 = C.zCan1, items = [], x = s * C.x;
  items.push(it(G.at(rbox(0.074, 0.074, z1 - z0, 0.004), [x, C.y, (z0 + z1) / 2]), M.aluCast));
  for (let i = 0; i < 3; i++) items.push(it(G.at(rbox(0.080, 0.080, 0.006, 0.003), [x, C.y, z0 + 0.015 + i * 0.020]), M.aluCast));       // pliegues de aplastamiento
  items.push(it(G.at(rbox(0.100, 0.100, 0.008, 0.004), [x, C.y, z0 + 0.004]), M.aluDark)); items.push(it(G.at(rbox(0.100, 0.100, 0.008, 0.004), [x, C.y, z1 - 0.004]), M.aluDark));
  [-1, 1].forEach((a) => [-1, 1].forEach((b) => items.push(it(G.at(G.hex(0.013, 0.006, 'z'), [x + a * 0.036, C.y + b * 0.036, z0 - 0.002]), M.zinc))));
  return G.mergeMats(items);
}

// ---- modulo de enfriamiento
function buildRadiatorCore(X, M) {
  const R = L.RAD; return { g: new B3.BoxGeometry(R.w, R.h, R.d), mats: [M.aluDark, M.aluDark, M.aluDark, M.aluDark, X.finRad, X.finRad] };
}
function buildRadiatorTanks(X, M) {
  const R = L.RAD, items = [], hx = R.w / 2 + R.tank / 2, hh = R.h + 0.020;
  [-1, 1].forEach((s) => {
    items.push(it(G.at(rbox(R.tank, hh, R.d + 0.016, 0.012), [s * hx, R.cy, R.cz]), M.plasticBlack));
    lin(R.cy - hh / 2 + 0.030, R.cy + hh / 2 - 0.030, 8).forEach((y) => items.push(it(G.at(rbox(R.tank + 0.004, 0.0035, R.d + 0.020, 0.0015), [s * hx, y, R.cz]), X.plasticDarkRib)));
    items.push(it(G.at(rbox(R.tank + 0.004, hh - 0.04, 0.0035, 0.0015), [s * hx, R.cy, R.cz + R.d / 2 + 0.010]), X.plasticDarkRib));
  });
  // bocas de entrada y salida (cara trasera de la tanque del pasajero, -X), con cordon y abrazaderas
  const px = -hx, zb = R.cz - R.d / 2 - 0.008;
  [R.cy + 0.15, R.cy - 0.13].forEach((y) => { items.push(it(cz(0.0185, 0.026, px, y, zb - 0.013, 18), M.plasticBlack)); items.push(it(ringZ(0.0195, 0.0024, px, y, zb - 0.0225, 20), M.plasticBlack)); });
  // tapon de purga (arriba, lado conductor) con estrias y valvula de drenaje (abajo)
  items.push(it(cy(0.017, 0.016, hx, R.cy + hh / 2 + 0.006, R.cz, 24), M.plasticBlack)); items.push(it(cy(0.012, 0.010, hx, R.cy + hh / 2 + 0.018, R.cz, 16), M.plasticBlack));
  for (let i = 0; i < 18; i++) { const a = (i / 18) * TWO_PI; items.push(it(G.at(G.box(0.0022, 0.012, 0.0030), [hx + Math.cos(a) * 0.0172, R.cy + hh / 2 + 0.006, R.cz + Math.sin(a) * 0.0172], [0, -a, 0]), M.plasticBlack)); }
  items.push(it(cy(0.009, 0.024, hx, R.cy - hh / 2 - 0.010, R.cz + 0.008, 12), X.blueCap)); items.push(it(G.at(rbox(0.030, 0.006, 0.008, 0.002), [hx, R.cy - hh / 2 - 0.020, R.cz + 0.008]), X.blueCap));
  // pernos y aislantes superiores (2) e inferiores (2)
  [-0.20, 0.20].forEach((x) => { items.push(it(cy(0.0065, 0.016, x, R.cy + R.h / 2 + 0.008, R.cz, 10), M.steel)); items.push(it(cy(0.012, 0.012, x, R.cy + R.h / 2 + 0.006 + 0.012, R.cz, 14), M.rubber)); items.push(it(cy(0.012, 0.014, x, R.cy - R.h / 2 - 0.007, R.cz, 14), M.rubber)); });
  return G.mergeMats(items);
}
function buildCondenserCore(X, M) {
  const C = L.COND; return { g: new B3.BoxGeometry(C.w, C.h, C.d), mats: [M.aluDark, M.aluDark, M.aluDark, M.aluDark, X.finCond, X.finCond] };
}
function buildCondenserFrame(X, M) {
  const C = L.COND, items = []; const hx = C.w / 2 + 0.010;
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.020, C.h + 0.010, C.d + 0.006, 0.004), [s * hx, C.cy, C.cz]), M.aluCast)));
  items.push(it(G.at(rbox(C.w + 0.040, 0.012, C.d + 0.006, 0.004), [0, C.cy + C.h / 2 + 0.005, C.cz]), M.aluCast)); items.push(it(G.at(rbox(C.w + 0.040, 0.012, C.d + 0.006, 0.004), [0, C.cy - C.h / 2 - 0.005, C.cz]), M.aluCast));
  // secador/acumulador (cilindro vertical) en el costado del conductor + puertos de la placa
  items.push(it(cy(0.021, 0.185, hx + 0.026, C.cy - 0.012, C.cz, 24), M.aluCast)); items.push(it(cy(0.0215, 0.012, hx + 0.026, C.cy + 0.088, C.cz, 24), M.plasticBlack)); items.push(it(cy(0.017, 0.012, hx + 0.026, C.cy - 0.108, C.cz, 20), M.aluDark));
  items.push(it(G.at(rbox(0.030, 0.034, 0.030, 0.004), [-hx - 0.004, C.cy + 0.105, C.cz - 0.004]), M.aluCast)); items.push(it(G.at(rbox(0.030, 0.034, 0.030, 0.004), [-hx - 0.004, C.cy - 0.105, C.cz - 0.004]), M.aluCast));
  items.push(it(cy(0.009, 0.020, -hx - 0.004, C.cy + 0.130, C.cz - 0.004, 10), M.zinc)); items.push(it(cy(0.007, 0.020, -hx - 0.004, C.cy - 0.130, C.cz - 0.004, 10), M.zinc));
  return G.mergeMats(items);
}
function buildAcLines(X, M) {
  const C = L.COND, items = [], hx = C.w / 2;
  // descarga (compresor -> parte alta del condensador) y liquido (condensador -> cortafuego), pasando por fuera del radiador
  const d = [[-0.205, 0.480, 1.585], [-0.255, 0.545, 1.690], [-0.330, 0.640, 1.760], [-0.376, 0.730, 1.800], [-0.378, 0.760, 1.880], [-hx - 0.004, C.cy + 0.132, C.cz - 0.004]];
  const l = [[-hx - 0.004, C.cy - 0.132, C.cz - 0.004], [-0.378, 0.585, 1.870], [-0.376, 0.560, 1.790], [-0.372, 0.410, 1.780], [-0.300, 0.385, 1.650], [-0.200, 0.400, 1.350], [-0.165, 0.470, 1.150], [-0.150, 0.640, FWZ + 0.04]];
  items.push(it(G.tube(d, 0.0085, 60, 10), M.alu)); items.push(it(G.tube(l, 0.0062, 80, 10), M.alu));
  // secciones flexibles de manguera con abrazaderas y puertos de servicio (alta/baja)
  items.push(it(G.tube([[-0.255, 0.545, 1.690], [-0.330, 0.640, 1.760]], 0.0102, 14, 10), M.rubberSoft));
  [[-0.255, 0.545, 1.690], [-0.330, 0.640, 1.760]].forEach((p) => items.push(it(G.at(G.sphere(0.0115, 10, 8), p), M.zinc)));
  items.push(it(cy(0.0065, 0.026, -0.376, 0.742, 1.800, 10), M.zinc)); items.push(it(cy(0.0085, 0.012, -0.376, 0.762, 1.800, 12), M.plasticRed));
  items.push(it(cy(0.0065, 0.026, -0.300, 0.395, 1.650, 10), M.zinc)); items.push(it(cy(0.0085, 0.012, -0.300, 0.415, 1.650, 12), X.blueCap));
  items.push(it(G.at(G.box(0.012, 0.030, 0.010), [-0.150, 0.648, FWZ + 0.045]), M.coatedMetal));
  return G.mergeMats(items);
}

// ---- electroventilador
function bladeGeometry(R0, R1, nSeg = 10) {
  // pala con alabeo (twist), curvatura y espesor; eje de giro = Z, el plano de las palas es XY
  const pos = [], idx = [], rows = nSeg + 1, w0 = 0.062, w1 = 0.095, th = 0.0032;
  const P = (t, u, side) => { const r = R0 + (R1 - R0) * t, ch = w0 + (w1 - w0) * Math.sin(t * PI * 0.5), tw = (38 - 22 * t) * PI / 180, sweep = 0.035 * t * t; const s = (u - 0.5) * ch; const a = Math.atan2(sweep, r);
    const x = r * Math.cos(a) - s * Math.sin(tw) * 0.0 + 0, y = r * Math.sin(a) + s * Math.cos(tw); const z = s * Math.sin(tw) + side * th / 2 + 0.006 * Math.sin(u * PI) * (1 - 0.3 * t); return [x, y, z]; };
  for (let side = -1; side <= 1; side += 2) for (let i = 0; i < rows; i++) for (let j = 0; j <= 6; j++) pos.push(...P(i / nSeg, j / 6, side));
  const W = 7, N = rows * W;
  for (let side = 0; side < 2; side++) for (let i = 0; i < nSeg; i++) for (let j = 0; j < 6; j++) { const a = side * N + i * W + j, b = a + 1, c = a + W, d = c + 1; if (side === 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  for (let i = 0; i < nSeg; i++) for (const j of [0, 6]) { const a = i * W + j, b = a + W, a2 = N + a, b2 = N + b; if (j === 0) idx.push(a, a2, b, b, a2, b2); else idx.push(a, b, a2, b, b2, a2); }
  for (let j = 0; j < 6; j++) { const a = j, a2 = N + j, e = nSeg * W + j, e2 = N + e; idx.push(a, a + 1, a2, a + 1, a2 + 1, a2); idx.push(e, e2, e + 1, e + 1, e2, e2 + 1); }
  const g = new B3.BufferGeometry(); g.setAttribute('position', new B3.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new B3.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); return g;
}
function buildFan(X, M) {
  const F = L.FAN, items = [], blades = [];
  const b0 = bladeGeometry(0.050, F.R - 0.012, 10);
  for (let i = 0; i < 7; i++) blades.push(G.at(b0.clone(), [0, 0, 0], [0, 0, (i / 7) * TWO_PI]));
  items.push(it(G.merge(blades), X.fanBlade));
  items.push(it(G.at(G.lathe([[0.0, 0.0], [0.050, 0.0], [0.054, 0.010], [0.050, 0.022], [0.030, 0.030], [0.0, 0.032]], 36, 'z'), [0, 0, -0.012]), M.plasticBlack));        // cubo
  items.push(it(G.at(G.torus(F.R - 0.002, 0.0055, 6, 72, 'z'), [0, 0, 0.0]), X.fanBlade));                                                                            // anillo exterior (fan ring)
  items.push(it(G.at(G.cyl(F.R + 0.002, F.R + 0.002, 0.020, 72, 'z', true), [0, 0, 0.004]), X.fanBlade));
  items.push(it(hexZ(0.014, 0.006, 0, 0, 0.0215), M.zinc));
  return G.mergeMats(items);
}
function buildFanMotor(X, M) {
  const F = L.FAN, z = F.cz - 0.070, items = [];
  items.push(it(cz(0.043, 0.074, F.cx, F.cy, z, 28), M.coatedMetal)); items.push(it(cz(0.047, 0.006, F.cx, F.cy, z + 0.036, 28), M.aluDark)); items.push(it(cz(0.014, 0.024, F.cx, F.cy, z + 0.052, 14), M.steel));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TWO_PI; items.push(it(G.at(G.box(0.0022, 0.0022, 0.060), [F.cx + Math.cos(a) * 0.0435, F.cy + Math.sin(a) * 0.0435, z - 0.002]), M.steelDark)); }
  items.push(it(G.at(rbox(0.026, 0.020, 0.020, 0.003), [F.cx, F.cy + 0.048, z - 0.020]), M.plasticBlack)); [-1, 1].forEach((s) => items.push(it(G.at(G.box(0.004, 0.0015, 0.008), [F.cx + s * 0.005, F.cy + 0.0585, z - 0.020]), M.brass)));
  return G.mergeMats(items);
}
function buildFanShroud(X, M) {
  const F = L.FAN, R = L.RAD, items = [], z1 = R.cz - R.d / 2 - 0.0, z0 = F.cz - 0.075;
  const hw = 0.292, hh = 0.185;
  // placa trasera con el orificio del ventilador y 2 compuertas de alivio
  const sh = polyShape([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], [[0, 0, F.R + 0.006]]);
  items.push(it(plate(sh, 0.0035, 'xy', [0, F.cy, z1 - 0.040]), X.shroudMat));
  items.push(it(G.at(G.cyl(F.R + 0.008, F.R + 0.016, 0.040, 72, 'z', true), [0, F.cy, z1 - 0.020]), X.shroudMat));                    // embudo
  // paredes perimetrales (marco) y refuerzos
  items.push(it(G.at(G.box(2 * hw, 0.003, 0.040), [0, F.cy + hh, z1 - 0.020]), X.shroudMat)); items.push(it(G.at(G.box(2 * hw, 0.003, 0.040), [0, F.cy - hh, z1 - 0.020]), X.shroudMat));
  [-1, 1].forEach((s) => items.push(it(G.at(G.box(0.003, 2 * hh, 0.040), [s * hw, F.cy, z1 - 0.020]), X.shroudMat)));
  // 3 brazos de soporte del motor
  [0, 1, 2].forEach((i) => { const a = (i / 3) * TWO_PI + PI / 6; items.push(it(G.beam([F.cx + Math.cos(a) * 0.040, F.cy + Math.sin(a) * 0.040, F.cz - 0.065], [F.cx + Math.cos(a) * (F.R + 0.004), F.cy + Math.sin(a) * (F.R + 0.004), z1 - 0.040], 0.012, 0.006), X.shroudMat)); });
  // compuertas (louvers) de alivio a alta velocidad y 4 clips de montaje
  [-1, 1].forEach((s) => { for (let k = 0; k < 4; k++) items.push(it(G.at(G.box(0.060, 0.004, 0.030), [s * 0.235, F.cy + 0.090 - k * 0.012 + 0.04, z1 - 0.025], [0.5, 0, 0]), X.shroudMat)); });
  [[-0.24, 0.17], [0.24, 0.17], [-0.24, -0.17], [0.24, -0.17]].forEach(([x, y]) => items.push(it(G.at(rbox(0.020, 0.012, 0.012, 0.002), [x, F.cy + y, z1 - 0.006]), M.plasticBlack)));
  return G.mergeMats(items);
}

// ---- torres de amortiguador + barra
function buildStrutMount(X, M, s) {
  const S = L.STRUT, x = s * S.x, y = S.y, z = S.z, items = [];
  items.push(it(G.at(G.lathe([[0.0, 0.0], [0.094, 0.0], [0.096, 0.006], [0.088, 0.010], [0.066, 0.016], [0.062, 0.026], [0.050, 0.034], [0.030, 0.038], [0.020, 0.044], [0.0, 0.046]], 48, 'y'), [x, y, z]), M.aluCast));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TWO_PI + (s > 0 ? PI / 2 : PI / 2); const px = x + Math.cos(a) * 0.072, pz = z + Math.sin(a) * 0.072; items.push(it(G.at(G.cyl(0.0052, 0.0052, 0.030, 8, 'y'), [px, y + 0.020, pz]), M.zinc)); items.push(it(G.at(G.hex(0.017, 0.010, 'y'), [px, y + 0.020, pz]), M.zinc)); items.push(it(G.at(G.cyl(0.011, 0.011, 0.002, 14, 'y'), [px, y + 0.0155, pz]), M.zinc)); }
  items.push(it(G.at(G.cyl(0.011, 0.011, 0.020, 12, 'y'), [x, y + 0.044, z]), M.steel)); items.push(it(G.at(G.hex(0.022, 0.010, 'y'), [x, y + 0.045, z]), M.zinc)); items.push(it(G.at(G.cyl(0.020, 0.020, 0.006, 18, 'y'), [x, y + 0.041, z]), M.zinc));   // 40 mm bajo la piel del cofre (medido en el GLB: faldon inferior a y=0.93)
  items.push(it(G.at(G.cyl(0.0125, 0.0125, 0.008, 14, 'y'), [x, y + 0.054, z]), M.plasticBlack));                                          // tapa antipolvo
  return G.mergeMats(items);
}
function buildStrutBrace(X, M) {
  const S = L.STRUT, items = [], yR = S.y + 0.022, yT = yR + 0.007, xe = S.x - 0.082;
  [-1, 1].forEach((s) => {                                                                                // placa anular sobre cada torre (3 espárragos pasan por ella)
    const sh = polyShape([[-0.094, -0.094], [0.094, -0.094], [0.094, 0.094], [-0.094, 0.094]], [[0, 0, 0.058]]);
    items.push(it(plate(sh, 0.007, 'xz', [s * S.x, yT, S.z]), M.aluDark));
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TWO_PI + PI / 2, px = s * S.x + Math.cos(a) * 0.072, pz = S.z + Math.sin(a) * 0.072; items.push(it(hexY(0.017, 0.010, px, yT + 0.005, pz), M.zinc)); items.push(it(cy(0.011, 0.0025, px, yT + 0.0012, pz, 14), M.zinc)); }
  });
  items.push(it(G.at(rbox(2 * xe, 0.014, 0.034, 0.004), [0, yR + 0.0035, S.z]), M.aluDark));
  items.push(it(G.at(new B3.PlaneGeometry(0.108, 0.034), [0, yR + 0.0035 + 0.0072, S.z], [-PI / 2, 0, 0]), X.brace));
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- sistema
export class BaySystem extends PartSystem {
  constructor(reg) {
    super(reg, 'bay', BAY_DEFS, 'Vano motor y carroceria');
    const M = this.M, X = this.X = bayMaterials(M);
    X.finRad = new B3.MeshStandardMaterial({ map: finTexture({ repeat: [26, 14] }), color: 0xffffff, metalness: 0.65, roughness: 0.5, envMapIntensity: 0.6 });
    X.finCond = new B3.MeshStandardMaterial({ map: finTexture({ repeat: [30, 18], rows: 6 }), color: 0xffffff, metalness: 0.7, roughness: 0.45, envMapIntensity: 0.6 });
    X.brace = braceLabelMat(); X.dot = dotMat(); M.plasticBlue = M.plasticBlue || X.blueCap;
    const add = (id, g, o) => this.add(id, g, o);
    const addBox = (id, c, suffix) => this.add(id, c.g, { mat: c.mats, suffix });
    add('firewall', buildFirewall(X, M)); add('fw_grommets', buildGrommets(X, M)); add('heater_hoses', buildHeaterHoses(X, M)); add('firewall_pad', buildPad(X, M));
    add('mc_reservoir', buildReservoir(X, M)); add('master_cyl', buildMasterCyl(X, M)); add('brake_lines', buildBrakeLines(X, M)); add('abs_hcu', buildAbsHcu(X, M)); add('brake_booster', buildBooster(X, M));
    add('core_support', buildCoreSupport(X, M)); add('hood_latch', buildHoodLatch(X, M)); add('horns', buildHorns(X, M));
    add('crash_bar_f', buildCrashBar(X, M)); add('crush_can_L', buildCrushCan(X, M, 1)); add('crush_can_R', buildCrushCan(X, M, -1));
    add('ac_lines', buildAcLines(X, M)); addBox('condenser', buildCondenserCore(X, M), '_core'); add('condenser', buildCondenserFrame(X, M), { suffix: '_frame' });
    addBox('radiator', buildRadiatorCore(X, M), '_core'); add('radiator', buildRadiatorTanks(X, M), { suffix: '_tanks' });
    this.fan = this.add('fan', buildFan(X, M), { pos: [L.FAN.cx, L.FAN.cy, L.FAN.cz] }); this.add('fan_motor', buildFanMotor(X, M)); this.add('fan_shroud', buildFanShroud(X, M));
    add('strut_brace', buildStrutBrace(X, M)); add('strut_mount_L', buildStrutMount(X, M, 1)); add('strut_mount_R', buildStrutMount(X, M, -1));
    this.fanW = 0; this.fanAng = 0;
    // luz de trabajo del vano (apagada con el cofre cerrado): sin ella el cortafuego queda en sombra bajo el cofre
    this.light = new B3.PointLight(0xfff1dc, 0, 5.5, 2); this.light.castShadow = false; this.light.position.set(0, 1.30, 1.45); this.sys.add(this.light); this.lightK = 0;
    this.ticks.push((dt, veh) => this._tickFan(dt, veh));
  }
  /** ventilador: gira con la temperatura del refrigerante / A-C y por efecto molino con la velocidad (rad/s visual, escalada para que se vea) */
  _tickFan(dt, veh) {
    const B = this.A.body, P = (typeof window !== 'undefined') ? window.Parts3D : null, want = ((B && B.hood && B.hood.angle > 0.25) || (P && P.workshop)) ? 1 : 0;
    this.lightK += (want - this.lightK) * Math.min(1, dt * 4); this.light.intensity = 0.95 * this.lightK;
    if (!veh || !this.fan.visible) return;
    const hot = (veh.engine ? veh.engine.tCool : 0) > 98, ram = Math.min(Math.abs(veh.s ? veh.s.vx : 0) * 1.3, 26), fan = this.has('fan') && this.has('fan_motor') && !this.A.electricDead;
    const target = (fan && hot ? 34 : 0) + (this.has('fan') ? ram : 0);
    this.fanW += (target - this.fanW) * Math.min(1, dt * 2.4); this.fanAng = (this.fanAng + this.fanW * dt) % TWO_PI; this.fan.rotation.z = this.fanAng;
    this.fanOn = fan && hot;
  }
  effects() {
    const has = (id) => this.has(id), base = super.effects();
    const radOk = has('radiator'), shroud = has('fan_shroud') && has('fan'), cond = has('condenser');
    const cooling = (radOk ? 1 : 0.07) * (has('fan_shroud') ? 1 : 0.82) * (has('fan') && has('fan_motor') ? 1 : 0.92) * (cond ? 1 : 1.04);
    const boost = has('brake_booster'), hyd = has('master_cyl') && has('mc_reservoir') && has('brake_lines') && has('abs_hcu');
    return { ...base, radiatorMissing: !radOk, fanMissing: !(has('fan') && has('fan_motor')), shroudMissing: !has('fan_shroud'), condenserMissing: !cond, acLinesMissing: !has('ac_lines'),
      coolingFactor: cooling, brakeFactor: hyd ? (boost ? 1 : 0.30) : 0, boosterMissing: !boost, hydraulicMissing: !hyd, crashBarMissing: !has('crash_bar_f'), crushCansMissing: !(has('crush_can_L') && has('crush_can_R')),
      hoodLatchMissing: !has('hood_latch'), reservoirMissing: !has('mc_reservoir'), fanOn: !!this.fanOn };
  }
}

// -------------------------------------------------------------------------------------------- mascara del GLB: elimina las "masas borrosas"
// [fragmento del nombre de la malla, cx,cy,cz, sx,sy,sz]  (mundo; tolerancia 5 cm: invariante a la teselacion del visor)
export const FAKE_RULES = [
  ['chassis_details_lod2_uv1', 0, 0.84, 1.55, 1.40, 0.32, 0.99], ['chassis_details_lod2_uv1', 0, 0.72, 1.99, 1.64, 0.30, 0.46], ['chassis_details_normal', 0, 0.58, 1.97, 1.75, 0.71, 0.50],
  ['chassis_details_normal', 0, 0.74, 1.55, 1.39, 0.11, 0.98], ['chassis_details_normal', 0, 0.53, -1.94, 1.62, 0.60, 0.65], ['chassis_details_normal', 0, 0.45, 2.09, 0.98, 0.30, 0.13],
  ['bumper_f_5_details_normal', 0, 0.56, 1.97, 1.75, 0.74, 0.50], ['bumper_f_5_details_normal', 0.78, 0.49, 2.01, 0.05, 0.18, 0.13], ['bumper_f_5_details_normal', -0.78, 0.49, 2.01, 0.05, 0.18, 0.13],
  ['bumper_b_5_details_normal', 0, 0.53, -1.95, 1.62, 0.60, 0.69],
  ['chassis_details_lod2_uv1', 0, 0.80, -1.79, 0.95, 0.50, 0.94],   // cavidad horneada de la cajuela (negro plano): la sustituye camaro_rear_3d
];
const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;
const ruleMatch = (r, name, c) => name.includes(r[0]) && near(c.center[0], r[1]) && near(c.center[1], r[2]) && near(c.center[2], r[3]) && near(c.size[0], r[4]) && near(c.size[1], r[5]) && near(c.size[2], r[6]);
/** copas de torre de amortiguador del GLB (disco con foto): se sustituyen por las fundidas procedurales */
const strutDome = (c) => Math.abs(Math.abs(c.center[0]) - L.STRUT.x) < 0.03 && c.center[1] > 0.895 && c.center[1] < 0.94 && Math.abs(c.center[2] - L.STRUT.z) < 0.03 && c.size[0] < 0.30 && c.size[1] < 0.06 && c.size[2] < 0.30;
export function maskGlbFakes(A) {
  let n = 0;
  A.meshes.filter((m) => !m.userData.parts3d && m.geometry && /(chassis_details|bumper_[fb]_\d+_details|chassis_underside)/i.test(m.name)).forEach((m) => {
    if (m.userData._fakeMasked) { setGlbMaskActive(m, true); return; }
    const nm = m.name.toLowerCase(); const info = glbComponents(m);
    n += maskGlbComponents(m, (c) => FAKE_RULES.some((r) => ruleMatch(r, nm, c)) || (/chassis_details/.test(nm) && strutDome(c)), info).removed; m.userData._fakeMasked = true;
  });
  return n;
}
