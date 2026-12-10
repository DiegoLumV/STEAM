// =====================================================================================
// camaro_cabin_3d.mjs - Columna de direccion ARTICULADA y cinturones de seguridad de 3 puntos
//   * Columna colapsable (eje superior con zona de absorcion de energia, cubiertas, soporte y palanca de inclinacion/telescopio)
//   * Eje intermedio con 3 juntas cardanicas (cruceta + yugos + baleros de agujas) que atraviesa el cortafuego por el ojo de la bota y llega al
//     piñon de la cremallera EPAS: los ejes giran con el volante
//   * Cinturones de 3 puntos: argolla (D-ring), carrete retractor con pretensor, cinta con trama, lengueta de acero y ancla inferior.
//     La hebilla con boton rojo PRESS pertenece al asiento (camaro_interior_3d)
//   Geometria en marco de mundo del visor (metros, +Z frente, +X lado del conductor, +Y arriba).
//   Ubicacion del paso por el cortafuego: LAYOUT.STEER_HOLE · piñon: LAYOUT.PINION (camaro_layout.mjs)
// =====================================================================================
/* global B3 */
import { G, canvasTexture } from './camaro_parts_common.mjs';
import { PartSystem } from './camaro_parts_generic.mjs';
import { rbox } from './camaro_geo_extra.mjs';
import { IL } from './camaro_interior_3d.mjs';
import { LAYOUT as L } from './camaro_layout.mjs';

const PI = Math.PI, V = (x, y, z) => new B3.Vector3(x, y, z), YAX = V(0, 1, 0);
const TILT = IL.colTilt, HUB = IL.hub, FDIR = V(0, -Math.sin(TILT), Math.cos(TILT));
const along = (s) => [HUB[0] + FDIR.x * s, HUB[1] + FDIR.y * s, HUB[2] + FDIR.z * s];
const J1 = along((0.88 - HUB[2]) / Math.cos(TILT)), J2 = [0.370, 0.430, 1.100], J3 = [0.150, 0.402, 1.640], PIN = L.PINION;
const sub = (a, b) => V(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const D_J1J2 = sub(J2, J1), D_J2J3 = sub(J3, J2), D_J3P = sub(PIN, J3);

export const CABIN_DEFS = {
  col_shroud: { name: 'Cubierta de la columna (superior/inferior)', after: [], mass: 0.35, ex: [-0.10, 0.10, -0.12], dir: [0, 0.4, -1], dist: 0.35, desc: 'Dos medias cubiertas de plastico con palanca de inclinacion y telescopio.' },
  col_shaft: { name: 'Eje superior de la columna (colapsable)', after: ['col_shroud', 'ujoint_1'], mass: 1.1, ex: [0.12, 0.08, -0.22], dir: [0, 0.38, -0.93], dist: 0.55, desc: 'Eje de acero con zona de convolutos que absorbe energia en un choque y collar del bloqueo de la columna.' },
  col_mount: { name: 'Soporte de la columna al tablero', after: ['col_shaft'], mass: 1.6, ex: [0.22, 0.05, -0.10], dir: [0, 0.38, -0.93], dist: 0.3, desc: 'Soporte de acero a la viga transversal del tablero con perno de inclinacion y 4 tuercas M8.', fixedHint: true },
  ujoint_1: { name: 'Junta cardanica superior (columna / eje intermedio)', after: ['shaft_a'], mass: 0.25, ex: [0.14, 0.06, 0], dir: [0, 0, -1], dist: 0.18, desc: 'Cruceta con baleros de agujas y yugos con tornillo de apriete.' },
  shaft_a: { name: 'Eje intermedio superior (telescopico)', after: ['ujoint_2'], mass: 0.45, ex: [0.12, 0.0, 0], dir: [0, 0.6, -0.8], dist: 0.3, desc: 'Eje con estriado deslizante: absorbe el movimiento del motor y atraviesa el cortafuego.' },
  ujoint_2: { name: 'Junta cardanica intermedia', after: ['shaft_b'], mass: 0.25, ex: [0.14, -0.04, 0], dir: [0, 0, -1], dist: 0.18, desc: 'Segunda junta que absorbe el angulo entre el cortafuego y el piñon.' },
  shaft_b: { name: 'Eje intermedio inferior', after: ['ujoint_3'], mass: 0.45, ex: [0.16, -0.06, 0.1], dir: [0.3, 0.2, -0.9], dist: 0.35, desc: 'Eje tubular que va del cortafuego al piñon de la cremallera.' },
  ujoint_3: { name: 'Junta cardanica inferior (piñon EPAS)', after: [], mass: 0.25, ex: [0.16, -0.08, 0.15], dir: [0.4, 0.3, -0.85], dist: 0.2, desc: 'Junta con yugo de apriete sobre el eje del piñon de la cremallera de direccion asistida electrica.' },
  belt_L: { name: 'Cinturon de 3 puntos del conductor (cinta y lengueta)', after: [], mass: 0.5, ex: [0.18, 0.1, -0.15], dir: [1, 0.1, 0], dist: 0.3, desc: 'Cinta de poliester con lengueta de acero.' },
  dring_L: { name: 'Argolla (D-ring) del conductor', after: ['belt_L'], mass: 0.1, ex: [0.18, 0.2, -0.15], dir: [1, 0.2, 0], dist: 0.2, desc: 'Guia de la cinta en el pilar B.' },
  retractor_L: { name: 'Retractor con pretensor del conductor', after: ['belt_L'], mass: 0.9, ex: [0.18, -0.05, -0.2], dir: [1, 0, 0], dist: 0.25, desc: 'Carrete de bloqueo por emergencia y pretensor pirotecnico.' },
  belt_R: { name: 'Cinturon de 3 puntos del copiloto (cinta y lengueta)', after: [], mass: 0.5, ex: [-0.18, 0.1, -0.15], dir: [-1, 0.1, 0], dist: 0.3, desc: 'Cinta de poliester con lengueta de acero.' },
  dring_R: { name: 'Argolla (D-ring) del copiloto', after: ['belt_R'], mass: 0.1, ex: [-0.18, 0.2, -0.15], dir: [-1, 0.2, 0], dist: 0.2, desc: 'Guia de la cinta en el pilar B.' },
  retractor_R: { name: 'Retractor con pretensor del copiloto', after: ['belt_R'], mass: 0.9, ex: [-0.18, -0.05, -0.2], dir: [-1, 0, 0], dist: 0.25, desc: 'Carrete de bloqueo por emergencia y pretensor pirotecnico.' },
};
for (const k in CABIN_DEFS) CABIN_DEFS[k].group = k.startsWith('belt') || k.startsWith('dring') || k.startsWith('retractor') ? 'Interior' : 'Chassis';

// -------------------------------------------------------------------------------------------- materiales
function cabinMaterials(M) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.6, ...o });
  const { texture: weave } = canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#17181b'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { c.fillStyle = (y / 4) % 2 ? '#202226' : '#101113'; c.fillRect(0, y, w, 2); }
    for (let x = 0; x < w; x += 8) { c.fillStyle = 'rgba(70,74,82,.35)'; c.fillRect(x, 0, 1, h); }
    c.fillStyle = '#2a2c31'; c.fillRect(0, 0, 5, h); c.fillRect(w - 5, 0, 5, h);                 // orillos
  }, { anisotropy: 8 });
  weave.wrapS = weave.wrapT = B3.RepeatWrapping;
  return {
    webbing: S({ map: weave, color: 0xffffff, roughness: 0.85, metalness: 0, side: B3.DoubleSide }), shroud: S({ color: 0x17181b, roughness: 0.6, metalness: 0.02, side: B3.DoubleSide }),
    shroudSeam: S({ color: 0x050506, roughness: 0.8 }), steel: M.steel, steelDark: M.steelDark, zinc: M.zinc, stainless: M.stainless, black: M.plasticBlack, rubber: M.rubber, coated: M.coatedMetal,
    bearing: S({ color: 0xc9ccd1, metalness: 0.95, roughness: 0.28 }), beltHousing: S({ color: 0x1b1c1f, roughness: 0.55 }), beltRed: S({ color: 0xc41a22, roughness: 0.5 }),
    bright: S({ color: 0xd5d8dd, metalness: 0.9, roughness: 0.22 }), brass: M.brass,
  };
}

// -------------------------------------------------------------------------------------------- geometria de ejes (marco local: eje +Y, origen en el inicio)
/** estriado: estrella de n dientes extruida a lo largo de +Y (de y0 a y1) */
function splineBar(r, n, y0, y1) {
  const s = new B3.Shape(); for (let i = 0; i < 2 * n; i++) { const a = (i * PI) / n, rr = i % 2 ? r * 0.84 : r; i ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } s.closePath();
  const g = new B3.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 }); g.rotateX(-PI / 2); g.translate(0, y0, 0); return g;
}
/** tubo con rebordes (convolutos): perfil lathe [r,y] a lo largo de +Y */
function ringedTube(r, y0, y1, ringN = 0, ringDepth = 0.0016, seg = 20) {
  const prof = [[0.0001, y0], [r, y0]]; if (ringN) { const step = (y1 - y0) / ringN; for (let i = 0; i < ringN; i++) { const a = y0 + i * step; prof.push([r, a + step * 0.15], [r - ringDepth, a + step * 0.30], [r - ringDepth, a + step * 0.70], [r, a + step * 0.85]); } }
  prof.push([r, y1], [0.0001, y1]); return new B3.LatheGeometry(prof.map((p) => new B3.Vector2(p[0], p[1])), seg);
}
const cylY = (r, y0, y1, seg = 16) => G.at(G.cyl(r, r, y1 - y0, seg, 'y'), [0, (y0 + y1) / 2, 0]);

function buildColShaft(X) {
  const Ls = V(...J1).distanceTo(V(...along(0.04))), it = (g, m) => ({ g, m }), items = [];
  items.push(it(splineBar(0.0098, 24, 0, 0.050), X.steel));                                                      // estriado del volante
  items.push(it(cylY(0.0148, 0.050, 0.060, 20), X.steelDark));                                                    // tope
  // collar del bloqueo de la columna (ranuras para el pasador)
  items.push(it(cylY(0.0175, 0.066, 0.092, 24), X.steelDark)); [0, 1, 2, 3, 4, 5].forEach((i) => items.push(it(G.at(G.box(0.006, 0.020, 0.004), [Math.cos(i * PI / 3) * 0.0176, 0.079, Math.sin(i * PI / 3) * 0.0176], [0, -i * PI / 3, 0]), X.black)));
  items.push(it(ringedTube(0.0128, 0.092, 0.40, 0), X.steel));                                                    // tubo superior
  items.push(it(ringedTube(0.0128, 0.40, 0.50, 5, 0.0030), X.zinc));                                             // zona de convolutos: colapsa en choque
  items.push(it(ringedTube(0.0112, 0.50, Ls - 0.012, 0), X.steel));                                               // tubo inferior (telescopico)
  items.push(it(cylY(0.0148, Ls - 0.016, Ls, 20), X.steelDark));                                                  // asiento de la junta
  // llave de marcado (se ve el giro) y ranura de telescopio
  items.push(it(G.at(G.box(0.004, 0.14, 0.003), [0.0128, 0.20, 0]), X.black)); items.push(it(G.at(G.box(0.003, 0.20, 0.004), [0, 0.30, 0.0128]), X.black));
  items.push(it(G.at(rbox(0.011, 0.013, 0.011, 0.002), [0.0, 0.485, 0.0]), X.steelDark));
  return { geo: G.mergeMats(items), len: Ls };
}

const rotG = (g, q) => g.applyMatrix4(new B3.Matrix4().makeRotationFromQuaternion(q));
function ujointLocal(X, dOutLocal) {
  const items = [], it = (g, m) => ({ g, m });
  items.push(it(G.at(G.cyl(0.0032, 0.0032, 0.026, 8, 'x')), X.bearing)); items.push(it(G.at(G.cyl(0.0032, 0.0032, 0.026, 8, 'z')), X.bearing));      // cruceta
  [-1, 1].forEach((s) => { items.push(it(G.at(G.cyl(0.0058, 0.0058, 0.0075, 14, 'x'), [s * 0.0145, 0, 0]), X.bearing)); items.push(it(G.at(G.cyl(0.0058, 0.0058, 0.0075, 14, 'z'), [0, 0, s * 0.0145]), X.bearing)); });
  // yugo entrante (orejas en X) sobre +Y local hacia -Y
  [-1, 1].forEach((s) => items.push(it(G.at(G.box(0.0065, 0.030, 0.013), [s * 0.0195, -0.010, 0]), X.steelDark))); items.push(it(G.at(G.box(0.045, 0.008, 0.016), [0, -0.0245, 0]), X.steelDark));
  items.push(it(cylY(0.0132, -0.056, -0.027, 18), X.steelDark));
  // yugo saliente: orejas en Z, eje hacia dOut
  const q = new B3.Quaternion().setFromUnitVectors(YAX, dOutLocal.clone().normalize()), y2 = [];
  [-1, 1].forEach((s) => y2.push(it(G.at(G.box(0.013, 0.030, 0.0065), [0, 0.010, s * 0.0195]), X.steelDark))); y2.push(it(G.at(G.box(0.016, 0.008, 0.045), [0, 0.0245, 0]), X.steelDark)); y2.push(it(cylY(0.0132, 0.027, 0.056, 18), X.steelDark));
  y2.forEach((p) => { rotG(p.g, q); items.push(p); });
  return items;
}
/** tornillo de apriete del yugo */
const pinch = (X, p) => ({ g: G.at(G.cyl(0.004, 0.004, 0.030, 8, 'x'), p), m: X.zinc });

function buildShaftA(X, L1) {
  const items = [], it = (g, m) => ({ g, m });
  items.push(it(ringedTube(0.0130, 0.050, 0.170, 0), X.steel));                                                   // tubo exterior (deslizante)
  [0.060, 0.092, 0.124, 0.156].forEach((y) => items.push(it(cylY(0.0145, y, y + 0.006, 18), X.black)));          // fuelle/guardapolvo
  items.push(it(splineBar(0.0096, 18, 0.170, L1 - 0.050), X.bright));                                             // eje estriado
  return G.mergeMats(items);
}
function buildShaftB(X, L2) {
  const items = [], it = (g, m) => ({ g, m }); items.push(it(ringedTube(0.0118, 0.050, L2 - 0.050, 0), X.steel));
  [0.30 * L2, 0.62 * L2].forEach((y) => { items.push(it(cylY(0.0138, y, y + 0.012, 18), X.black)); });         // aislador de vibracion
  items.push(it(G.at(G.box(0.004, 0.10, 0.003), [0.0118, 0.5 * L2, 0]), X.black)); return G.mergeMats(items);
}
function buildJoint3Extra(X) {   // yugo de apriete del piñon (collar con tornillo)
  const items = [{ g: cylY(0.0150, 0.056, 0.088, 20), m: X.steelDark }, { g: G.at(G.box(0.012, 0.030, 0.004), [0.0, 0.072, 0.0175]), m: X.steelDark }, pinch(X, [0, 0.072, 0.019])];
  return items;
}

// -------------------------------------------------------------------------------------------- cubiertas, soporte
function lathePart(prof, seg, phi0, phiLen) { return new B3.LatheGeometry(prof.map((p) => new B3.Vector2(p[0], p[1])), seg, phi0, phiLen); }
function buildShroud(X) {
  // marco local: +Y a lo largo de la columna desde el volante (s=0) hacia el cortafuego
  const Y0 = 0.075, Y1 = 0.40, prof = [[0.0405, Y0], [0.0420, Y0 + 0.02], [0.0385, Y0 + 0.10], [0.0345, Y0 + 0.24], [0.0325, Y1]];
  const up = lathePart(prof, 22, PI * 0.5, PI), lo = lathePart(prof, 22, PI * 1.5, PI), items = [{ g: up, m: X.shroud }, { g: lo, m: X.shroud }];
  items.push({ g: G.at(G.box(0.002, 0.325, 0.0012), [0, 0.2375, 0]), m: X.shroudSeam });
  // palanca de inclinacion/telescopio (lado izquierdo del conductor +X, bajo la cubierta)
  const lp = [0.040, 0.18, 0.0]; items.push({ g: G.rod([0.030, 0.19, 0.0], [0.100, 0.17, -0.015], 0.0048, 10), m: X.black }); items.push({ g: G.at(G.sphere(0.0105, 14, 10), [0.108, 0.168, -0.017]), m: X.rubber });
  items.push({ g: G.at(rbox(0.020, 0.012, 0.026, 0.004), [0.036, 0.19, 0.0]), m: X.black });
  void lp; return G.mergeMats(items.map((p) => ({ g: p.g, m: p.m })));
}
function buildMount(X) {
  const items = [], it = (g, m) => ({ g, m }); const c = along(0.27);
  // viga transversal del tablero (tubo de acero) y soportes
  items.push(it(G.rod([0.12, c[1] + 0.082, c[2] + 0.030], [0.64, c[1] + 0.082, c[2] + 0.030], 0.0255, 18), X.steel));
  [[0.20], [0.60]].forEach(([x]) => { items.push(it(G.at(rbox(0.040, 0.046, 0.010, 0.002), [x, c[1] + 0.048, c[2] + 0.012], [0.35, 0, 0]), X.coated)); });
  // soporte de la columna (2 placas) + perno de inclinacion
  [-1, 1].forEach((s) => items.push(it(G.at(rbox(0.008, 0.070, 0.090, 0.002), [HUB[0] + s * 0.038, c[1] + 0.020, c[2] + 0.010], [-TILT, 0, 0]), X.coated)));
  items.push(it(G.at(G.cyl(0.0065, 0.0065, 0.096, 14, 'x'), [HUB[0], c[1] + 0.012, c[2]]), X.zinc));
  [-1, 1].forEach((s) => { items.push(it(G.at(G.hex(0.013, 0.007, 'x'), [HUB[0] + s * 0.0455, c[1] + 0.012, c[2]]), X.zinc)); [[-0.020], [0.020]].forEach(([dz]) => items.push(it(G.at(G.bolt(0.012, 0.006, 0.020), [HUB[0] + s * 0.038, c[1] + 0.058, c[2] + dz]), X.zinc))); });
  // protector de rodillas (placa de plastico negro, absorbedor)
  items.push(it(G.at(rbox(0.30, 0.020, 0.150, 0.006), [HUB[0], c[1] - 0.075, c[2] - 0.060], [-0.22, 0, 0]), X.black));
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- cinturones
/** cinta plana (ribbon): puntos, ancho, normal aproximada de la cara; UV a lo largo (trama) */
function ribbon(pts, w, nrm, uvPerM = 36) {
  const P = pts.map((p) => V(...p)), n = P.length, pos = [], uv = [], idx = []; let acc = 0;
  for (let i = 0; i < n; i++) {
    const t = (P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)])).normalize(); if (i) acc += P[i].distanceTo(P[i - 1]);
    const wv = new B3.Vector3().crossVectors(t, V(...nrm)).normalize().multiplyScalar(w / 2);
    pos.push(P[i].x - wv.x, P[i].y - wv.y, P[i].z - wv.z, P[i].x + wv.x, P[i].y + wv.y, P[i].z + wv.z); uv.push(0, acc * uvPerM, 1, acc * uvPerM);
    if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new B3.BufferGeometry(); g.setAttribute('position', new B3.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new B3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const mirX = (p, s) => [p[0] * s, p[1], p[2]];
const BELT = { dring: [0.560, 1.015, -0.262], ret: [0.610, 0.585, -0.300], tongue: [0.545, 0.560, -0.240], anchor: [0.585, 0.350, -0.135], w: 0.047 };

function buildBeltWebbing(X, s) {
  const B = BELT, items = [], it = (g, m) => ({ g, m }), P = (p) => mirX(p, s), nrm = [s, 0, 0.25];
  // desde el retractor sube a la argolla y regresa hacia la lengueta estibada (dos capas separadas 1.2 cm)
  const up = [P(B.ret), P([B.ret[0] - 0.012, 0.75, B.ret[2] + 0.02]), P([B.dring[0] + 0.012, 0.96, B.dring[2] - 0.004]), P([B.dring[0] + 0.012, 1.016, B.dring[2] - 0.004])];
  const dn = [P([B.dring[0] - 0.006, 1.016, B.dring[2] + 0.010]), P([B.dring[0] - 0.012, 0.96, B.dring[2] + 0.014]), P([B.tongue[0] - 0.002, 0.74, B.tongue[2] + 0.022]), P([B.tongue[0], 0.605, B.tongue[2] + 0.014])];
  items.push(it(ribbon(up, B.w, nrm), X.webbing), it(ribbon(dn, B.w, nrm), X.webbing));
  // lengueta de acero: placa con ranura y orificio de bloqueo, con cubierta de plastico
  const tg = P([B.tongue[0], 0.575, B.tongue[2] + 0.014]);
  items.push(it(G.at(rbox(0.056, 0.092, 0.006, 0.002), tg, [0.0, 0, 0]), X.stainless)); items.push(it(G.at(rbox(0.060, 0.030, 0.012, 0.004), [tg[0], tg[1] + 0.048, tg[2]]), X.black));
  items.push(it(G.at(rbox(0.032, 0.006, 0.0075, 0.002), [tg[0], tg[1] + 0.058, tg[2]]), X.black));
  // tramo inferior (cinta de cadera) hasta el ancla del piso con perno
  const lap = [P([B.tongue[0] - 0.004, 0.545, B.tongue[2] + 0.012]), P([B.tongue[0] + 0.020 * s, 0.470, B.tongue[2] - 0.020]), P([B.anchor[0], 0.390, B.anchor[2] - 0.020]), P(B.anchor)];
  items.push(it(ribbon(lap, B.w, [s, 0, 0.1]), X.webbing));
  items.push(it(G.at(rbox(0.050, 0.010, 0.050, 0.003), P([B.anchor[0], B.anchor[1] - 0.002, B.anchor[2]])), X.stainless)); items.push(it(G.at(G.bolt(0.017, 0.008, 0.030), P([B.anchor[0], B.anchor[1] + 0.004, B.anchor[2]])), X.zinc));
  return G.mergeMats(items);
}
function buildDring(X, s) {
  const B = BELT, items = [], it = (g, m) => ({ g, m }), c = mirX(B.dring, s);
  items.push(it(G.at(rbox(0.076, 0.012, 0.030, 0.004), [c[0], c[1] + 0.002, c[2] + 0.004]), X.stainless));            // placa de la argolla
  items.push(it(G.at(rbox(0.060, 0.020, 0.012, 0.003), [c[0], c[1] - 0.002, c[2] + 0.004]), X.black));              // guia plastica con ranura
  items.push(it(G.at(G.cyl(0.010, 0.010, 0.016, 14, 'x'), [c[0] + s * 0.035, c[1] + 0.006, c[2] + 0.004]), X.stainless));
  // cubierta del perno de altura (pilar B)
  items.push(it(G.at(rbox(0.042, 0.062, 0.016, 0.006), [c[0] + s * 0.004, c[1] + 0.045, c[2] + 0.020]), X.black));
  return G.mergeMats(items);
}
function buildRetractor(X, s) {
  const B = BELT, items = [], it = (g, m) => ({ g, m }), c = mirX(B.ret, s);
  items.push(it(G.at(rbox(0.110, 0.250, 0.085, 0.012), [c[0] + s * 0.034, c[1] - 0.030, c[2] - 0.050]), X.beltHousing));                  // carcasa del retractor (detras del panel)
  items.push(it(G.at(rbox(0.016, 0.230, 0.080, 0.004), [c[0] + s * 0.092, c[1] - 0.030, c[2] - 0.050]), X.coated));
  items.push(it(G.at(G.cyl(0.026, 0.026, 0.096, 22, 'x'), [c[0] + s * 0.034, c[1] + 0.030, c[2] - 0.050]), X.coated));                    // carrete
  items.push(it(G.at(G.cyl(0.018, 0.018, 0.050, 18, 'x'), [c[0] + s * 0.034, c[1] - 0.100, c[2] - 0.050]), X.beltRed));                   // pretensor pirotecnico (cilindro rojo)
  items.push(it(G.at(rbox(0.074, 0.016, 0.020, 0.004), [c[0] - s * 0.0015, c[1] + 0.098, c[2] - 0.005]), X.black));                  // boca de salida de la cinta
  [-1, 1].forEach((k) => items.push(it(G.at(G.bolt(0.014, 0.007, 0.022), [c[0] + s * 0.092, c[1] - 0.030 + k * 0.095, c[2] - 0.050], [0, 0, -s * PI / 2]), X.zinc)));
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------------- sistema
export class CabinSystem extends PartSystem {
  constructor(reg) {
    super(reg, 'cabin', CABIN_DEFS, 'Columna y cinturones');
    const M = this.M, X = this.X = cabinMaterials(M); this.spin = []; const Q = (axisDir) => new B3.Quaternion().setFromUnitVectors(YAX, axisDir.clone().normalize());
    // ---- columna: marco local con +Y a lo largo de la columna
    const qCol = Q(FDIR), shaft = buildColShaft(X), shroudQ = new B3.Euler().setFromQuaternion(qCol);
    const m1 = this.add('col_shaft', shaft.geo, { pos: along(0.04), rot: [shroudQ.x, shroudQ.y, shroudQ.z] }); this._spin(m1, qCol);
    this.add('col_shroud', buildShroud(X), { pos: along(0), rot: [shroudQ.x, shroudQ.y, shroudQ.z] });
    this.add('col_mount', buildMount(X));
    // ---- juntas y ejes intermedios
    const dA = D_J1J2.clone().normalize(), dB = D_J2J3.clone().normalize(), dC = D_J3P.clone().normalize();
    const joint = (id, P, dIn, dOut, extra) => { const q = Q(dIn), eu = new B3.Euler().setFromQuaternion(q), inv = q.clone().invert(); const g = G.mergeMats([...ujointLocal(X, dOut.clone().applyQuaternion(inv)), ...(extra || [])]); const m = this.add(id, g, { pos: P, rot: [eu.x, eu.y, eu.z] }); this._spin(m, q); return m; };
    joint('ujoint_1', J1, FDIR, dA, [pinch(X, [0, -0.045, 0.0])]);
    const LA = V(...J1).distanceTo(V(...J2)), LB = V(...J2).distanceTo(V(...J3));
    const mA = this.add('shaft_a', buildShaftA(X, LA), { pos: J1, rot: eulerOf(Q(dA)) }); this._spin(mA, Q(dA));
    joint('ujoint_2', J2, dA, dB, []);
    const mB = this.add('shaft_b', buildShaftB(X, LB), { pos: J2, rot: eulerOf(Q(dB)) }); this._spin(mB, Q(dB));
    joint('ujoint_3', J3, dB, dC, buildJoint3Extra(X).map((p) => ({ g: orientExtra(p.g, Q(dB), Q(dC)), m: p.m })));
    // ---- cinturones
    [['L', 1], ['R', -1]].forEach(([k, s]) => { this.add('belt_' + k, buildBeltWebbing(X, s)); this.add('dring_' + k, buildDring(X, s)); this.add('retractor_' + k, buildRetractor(X, s)); });
    this.ticks.push((dt, veh) => this._tickSpin(dt, veh));
  }
  _spin(m, q0) { m.userData.q0 = q0.clone(); this.spin.push(m); }
  _tickSpin() {
    const B = this.A.body, ang = ((B ? B.steerWheelDeg : 0) * PI) / 180, sq = this._sq || (this._sq = new B3.Quaternion());
    sq.setFromAxisAngle(YAX, ang); this.spin.forEach((m) => { m.quaternion.copy(m.userData.q0).multiply(sq); });
  }
  effects() {
    const R = this.graph.removed, linkBroken = ['col_shaft', 'ujoint_1', 'shaft_a', 'ujoint_2', 'shaft_b', 'ujoint_3'].some((k) => R.has(k));
    return { ...super.effects(), steerLinkBroken: linkBroken, beltMissingL: R.has('belt_L'), beltMissingR: R.has('belt_R'), mountMissing: R.has('col_mount') };
  }
}
const eulerOf = (q) => { const e = new B3.Euler().setFromQuaternion(q); return [e.x, e.y, e.z]; };
/** el extra del yugo de apriete se construyo en el marco del eje inferior: lo giramos al marco local de la junta */
function orientExtra(g, qB, qC) { const q = qB.clone().invert().multiply(qC); rotG(g, q); return g; }
