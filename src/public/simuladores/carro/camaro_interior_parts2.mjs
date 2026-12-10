// =====================================================================================
// camaro_interior_parts2.mjs - Volante multifuncion de base plana, palancas de columna, asientos tipo cubeta y botonera de puerta
// Funciones puras que devuelven { geometry, materials }. Marcos locales descritos en cada constructor.
// =====================================================================================
/* global B3 */
import { G } from './camaro_parts_common.mjs';
import { drawBowtie } from './camaro_geo_extra.mjs';
import { pillow, rrectPath, iconTexture, ICONS, buildButton, knurledRing } from './camaro_interior_parts.mjs';

const PI = Math.PI, TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** malla de rejilla (nx x ny celdas) a partir de funciones de posicion y uv */
export function gridGeo(nx, ny, posFn, uvFn, flip = false) {
  const pos = new Float32Array((nx + 1) * (ny + 1) * 3), uv = new Float32Array((nx + 1) * (ny + 1) * 2), idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i, p = posFn(i / nx, j / ny); pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
    const t = uvFn ? uvFn(i / nx, j / ny) : [i / nx, j / ny]; uv[k * 2] = t[0]; uv[k * 2 + 1] = t[1];
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    if (!flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new B3.BufferGeometry(); g.setAttribute('position', new B3.BufferAttribute(pos, 3)); g.setAttribute('uv', new B3.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// ------------------------------------------------------------------ volante
/** Marco local: origen = centro del cubo, +Z hacia el conductor, +Y arriba, +X a la derecha del conductor. Aro de base plana R=0.178 m.
 *  Devuelve piezas: rim, spokes, hub (cubierta de airbag), stitch + botones (en pods) y paletas. */
export const WHEEL = { Rc: 0.1635, flatY: -0.1385, tube: 0.0158, podX: 0.100, podY: 0.002 };
export function wheelRimPath(n = 80) {
  const { Rc, flatY } = WHEEL, th0 = Math.asin(-flatY / Rc), pts = [];
  const a0 = -th0, a1 = PI + th0, N = Math.round(n * 0.82);
  for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * (i / N); pts.push(new B3.Vector3(Math.cos(a) * Rc, Math.sin(a) * Rc, 0)); }
  const x1 = -Math.cos(th0) * Rc, x2 = Math.cos(th0) * Rc, M = Math.round(n * 0.18);
  for (let i = 1; i < M; i++) pts.push(new B3.Vector3(x1 + (x2 - x1) * (i / M), flatY, 0));
  return pts;
}
export function buildWheel(M, I) {
  const { Rc, flatY, tube } = WHEEL;
  // aro (tubo cerrado, seccion elipitica 0.0316 x 0.0285)
  const curve = new B3.CatmullRomCurve3(wheelRimPath(90), true, 'centripetal');
  const rimG = new B3.TubeGeometry(curve, 150, tube, 14, true); rimG.scale(1, 1, 0.90); rimG.computeVertexNormals();
  const rim = { geometry: rimG, materials: [I.rimLeather] };
  // radios (placas extruidas en XY), con bisel suave
  const spokeShape = (x0, x1, h0, h1) => { const s = new B3.Shape(); s.moveTo(x0, -h0 / 2); s.lineTo(x1, -h1 / 2); s.lineTo(x1, h1 / 2); s.lineTo(x0, h0 / 2); s.closePath(); return s; };
  const sp = [];
  const spokeL = G.extrude(spokeShape(-0.040, -0.156, 0.050, 0.034), 0.016, { bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 2, curveSegments: 3 });
  const spokeR = G.extrude(spokeShape(0.040, 0.156, 0.050, 0.034), 0.016, { bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 2, curveSegments: 3 });
  sp.push({ g: G.at(spokeL, [0, -0.002, -0.010]), m: I.dashSoft }); sp.push({ g: G.at(spokeR, [0, -0.002, -0.010]), m: I.dashSoft });
  const bot = new B3.Shape(); bot.moveTo(-0.034, 0); bot.lineTo(-0.027, flatY + 0.012); bot.lineTo(0.027, flatY + 0.012); bot.lineTo(0.034, 0); bot.closePath();
  sp.push({ g: G.at(G.extrude(bot, 0.014, { bevelEnabled: true, bevelThickness: 0.0022, bevelSize: 0.0022, bevelSegments: 2, curveSegments: 3 }), [0, -0.020, -0.010]), m: I.satin });
  // embellecedor cromado/satinado de la base plana
  sp.push({ g: G.at(G.box(0.052, 0.0045, 0.012), [0, flatY + 0.016, 0.0]), m: I.chromeTrim });
  // pods de botones (placas negras con chaflan) en cada brazo
  [-1, 1].forEach((s) => { sp.push({ g: G.at(pillow(0.064, 0.078, 0.010, 0.012, 0.0028, 2), [s * WHEEL.podX, WHEEL.podY, 0.0095]), m: I.piano }); sp.push({ g: G.at(G.box(0.0024, 0.070, 0.0025), [s * (WHEEL.podX - 0.0345), WHEEL.podY, 0.0132]), m: I.satin }); });
  const spokes = G.mergeMats(sp);
  // cubo / cubierta del airbag con anillo cromado y leyenda
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const c = cv.getContext('2d');
  c.fillStyle = '#16171a'; c.fillRect(0, 0, 256, 256); drawBowtie(c, 128, 128, 0.82);
  const tex = new B3.CanvasTexture(cv); tex.encoding = B3.sRGBEncoding; tex.anisotropy = 8;
  const hubMat = new B3.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.6 });
  const hubGeo = G.lathe([[0.0001, 0.000], [0.056, 0.000], [0.0575, 0.006], [0.0565, 0.016], [0.052, 0.0250], [0.044, 0.0290], [0.030, 0.0315], [0.0001, 0.0325]], 40, 'z');
  const p = hubGeo.attributes.position, uv = hubGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.1 + 0.5, p.getY(i) / 0.1 + 0.5);
  const hub = { geometry: hubGeo, materials: [hubMat] };
  const ring = G.mergeMats([{ g: G.at(G.torus(0.0575, 0.0018, 6, 44, 'z'), [0, 0, 0.0075]), m: I.chromeTrim }, { g: G.at(G.cyl(0.044, 0.056, 0.012, 40, 'z', true), [0, 0, -0.004]), m: I.dashSoft }]);
  return { rim, spokes, hub, ring, hubTex: tex };
}
/** boton rectangular de volante (cap+base) con su textura */
export function wheelButton(M, I, icon, w = 0.0145, h = 0.0105) {
  const tex = iconTexture(ICONS[icon], 64, '#17181b').texture;
  return buildButton(M, I, 'rect', w, h, tex, 0.0042);
}
/** paleta de cambio (aluminio cepillado): origen en el pivote superior; se extiende hacia -Y. Vista: pieza curva delgada */
export function buildPaddle(M, I, side) {
  const it = [];
  const sh = new B3.Shape(); sh.moveTo(-0.0 * side, 0); sh.lineTo(0.034 * side, 0.0); sh.lineTo(0.040 * side, -0.050); sh.lineTo(0.004 * side, -0.070); sh.lineTo(-0.002 * side, -0.040); sh.closePath();
  it.push({ g: G.at(G.extrude(sh, 0.0028, { bevelEnabled: true, bevelThickness: 0.0006, bevelSize: 0.0006, bevelSegments: 1, curveSegments: 3 }), [0, 0, 0]), m: I.aluBrushed });
  it.push({ g: G.at(G.box(0.010, 0.012, 0.010), [0.004 * side, 0.002, 0.0]), m: M.plasticBlack });
  return G.mergeMats(it);
}

// ------------------------------------------------------------------ palancas de columna
/** palanca: origen en el cubo de la columna, brazo a lo largo de +X (se orienta luego). length en m. */
export function buildStalk(M, I, length = 0.075, withBand = true) {
  const arm = [], tip = [];
  arm.push({ g: G.at(G.cyl(0.0058, 0.0070, length, 14, 'x'), [length / 2, 0, 0]), m: I.satin });
  arm.push({ g: G.at(G.cyl(0.0078, 0.0078, 0.006, 16, 'x'), [0.004, 0, 0]), m: M.plasticBlack });
  tip.push({ g: G.at(G.lathe([[0.0001, 0], [0.0074, 0.001], [0.0088, 0.006], [0.0088, 0.020], [0.0078, 0.0235], [0.0001, 0.0245]], 20, 'x'), [length - 0.002, 0, 0]), m: I.satin });
  if (withBand) tip.push({ g: G.at(knurledRing(0.0090, 0.0075, 18, 0.007, 0.0004).applyMatrix4(new B3.Matrix4().makeRotationY(PI / 2)), [length + 0.005, 0, 0]), m: I.knurlAlu });
  return { arm: G.mergeMats(arm), tip: G.mergeMats(tip) };
}

// ------------------------------------------------------------------ asientos tipo cubeta
export const SEAT = { w: 0.26, zr: -0.20, zf: 0.26, pan: 0.090, backH: 0.62 };
function cushionTop(x, z) {
  const { w, zr, zf, pan } = SEAT, ax = Math.abs(x) / w, az = (z - zr) / (zf - zr), d = Math.min(w - Math.abs(x), z - zr, zf - z);
  const core = 0.188 + 0.040 * smooth(0.52, 0.76, ax) - 0.013 * (1 - ax * ax) * (1 - Math.pow(2 * az - 1, 2)) + 0.017 * smooth(0.55, 0.95, az) * (1 - ax) - 0.010 * smooth(0.0, 0.25, 0.25 - az);
  const e = Math.sqrt(smooth(0, 0.052, Math.max(0, d)));
  return pan + 0.028 + (core - pan - 0.028) * e;
}
function backFront(xn, u) {
  const { backH } = SEAT, W = 0.255 - 0.034 * smooth(0.50, 0.62, u), ax = Math.abs(xn);
  const bol = 0.046 * smooth(0.52, 0.80, ax) * (0.55 + 0.45 * smooth(0.04, 0.34, u)) * (1 - 0.5 * smooth(0.50, 0.62, u));
  const lum = 0.016 * Math.exp(-Math.pow((u - 0.20) / 0.075, 2)) * (1 - xn * xn);
  const shoulder = 0.012 * Math.exp(-Math.pow((u - 0.42) / 0.07, 2)) * smooth(0.3, 0.8, ax);
  const dx = (1 - ax) * W, dt = backH - u, e = Math.sqrt(smooth(0, 0.040, Math.max(0, Math.min(dx, dt * 1.0))));
  return { W, f: 0.030 + (0.062 + bol + lum + shoulder - 0.030) * e };
}
/** Marco local: origen en el piso bajo el centro del cojin (rieles), +Z al frente, +Y arriba. Devuelve piezas separadas. side = +1 conductor / -1 pasajero */
export function buildSeat(M, I, side = 1) {
  const { w, zr, zf, pan } = SEAT;
  const cush = [], insertG = [], bolG = [];
  // cojin: cubierta central perforada y dos bolsters de piel oscura (misma funcion de altura)
  const mkTop = (x0, x1, nx, flip) => gridGeo(nx, 26, (s, t) => { const x = x0 + (x1 - x0) * s, z = zr + (zf - zr) * t; return [x, cushionTop(x, z), z]; }, (s, t) => [s * (x1 - x0) * 5, t * 2.4], flip);
  const xi = 0.150;
  insertG.push({ g: mkTop(-xi, xi, 18, false), m: I.seatPerfOrange });
  bolG.push({ g: mkTop(-w, -xi, 8, false), m: I.leatherSeatDark }, { g: mkTop(xi, w, 8, false), m: I.leatherSeatDark });
  // faldon lateral y frontal + base
  const wall = (pts) => { // pts: [[x,z],...] -> tira vertical entre cushionTop(x,z) y pan
    const n = pts.length - 1; return gridGeo(n, 1, (s, t) => { const k = Math.min(n, Math.round(s * n)); const p = pts[k]; const y = t === 0 ? cushionTop(p[0], p[1]) : pan; return [p[0], y, p[1]]; }, (s, t) => [s * 6, t], true); };
  const per = []; const N = 14;
  for (let i = 0; i <= N; i++) per.push([-w + (2 * w) * (i / N), zf]);                       // frente
  const wF = wall(per);
  const perL = []; for (let i = 0; i <= N; i++) perL.push([w, zf - (zf - zr) * (i / N)]);
  const perB = []; for (let i = 0; i <= N; i++) perB.push([w - (2 * w) * (i / N), zr]);
  const perR = []; for (let i = 0; i <= N; i++) perR.push([-w, zr + (zf - zr) * (i / N)]);
  [wF, wall(perL), wall(perB), wall(perR)].forEach((g) => bolG.push({ g, m: I.leatherSeatDark }));
  // costura (tubo delgado) en los limites del inserto
  const welt = (x) => { const pts = []; for (let i = 0; i <= 26; i++) { const z = zr + 0.012 + (zf - zr - 0.024) * (i / 26); pts.push([x, cushionTop(x, z) + 0.0012, z]); } return G.tube(pts, 0.0016, 40, 5); };
  bolG.push({ g: welt(-xi), m: I.stitch }, { g: welt(xi), m: I.stitch });
  // fondo del cojin (charola) + estructura
  bolG.push({ g: G.at(G.box(2 * w - 0.02, 0.016, zf - zr - 0.02), [0, pan - 0.006, (zf + zr) / 2]), m: M.coatedMetal });
  const cushion = G.mergeMats([...insertG, ...bolG]);

  // respaldo en su marco (origen: bisagra al centro de la base, +Y a lo largo del respaldo, +Z hacia el ocupante)
  const nb = 30, nxB = 24, backH = SEAT.backH;
  const bf = (xn, u) => backFront(xn, u);
  const frontPos = (s, t) => { const xn = -1 + 2 * s, u = backH * t, q = bf(xn, u); return [xn * q.W, u, q.f]; };
  const rearPos = (s, t) => { const xn = -1 + 2 * s, u = backH * t, q = bf(xn, u); return [xn * q.W, u, -0.020 - 0.010 * (1 - xn * xn)]; };
  const insertCols = 0.60;   // |xn| < 0.6 es inserto
  const bInsert = gridGeo(16, nb, (s, t) => frontPos(0.5 - 0.5 * insertCols + s * insertCols, t), (s, t) => [s * 2, t * 3], false);
  const bSideL = gridGeo(8, nb, (s, t) => frontPos(s * (0.5 - 0.5 * insertCols), t), (s, t) => [s, t * 3], false);
  const bSideR = gridGeo(8, nb, (s, t) => frontPos(0.5 + 0.5 * insertCols + s * (0.5 - 0.5 * insertCols), t), (s, t) => [s, t * 3], false);
  const bRear = gridGeo(14, 18, rearPos, (s, t) => [s * 2, t * 2], true);
  // paredes perimetrales entre frente y trasera
  const rim = (selector) => gridGeo(selector.n, 1, (s, t) => { const q = selector.at(s); const f = frontPos(q[0], q[1]), r = rearPos(q[0], q[1]); return t === 0 ? f : r; }, (s, t) => [s * 4, t * 0.1], false);
  const walls = [];
  walls.push(rim({ n: 30, at: (s) => [0, s] }), rim({ n: 30, at: (s) => [1, s] }), rim({ n: 24, at: (s) => [s, 1] }), rim({ n: 24, at: (s) => [s, 0] }));
  const backItems = [{ g: bInsert, m: I.seatPerfOrange }, { g: bSideL, m: I.leatherSeatDark }, { g: bSideR, m: I.leatherSeatDark }, { g: bRear, m: I.leatherSeatDark }, ...walls.map((g) => ({ g, m: I.leatherSeatDark }))];
  const weltB = (xn) => { const pts = []; for (let i = 0; i <= 28; i++) { const t = 0.02 + 0.96 * (i / 28), u = backH * t, q = bf(xn, u); pts.push([xn * q.W, u, q.f + 0.0012]); } return G.tube(pts, 0.0016, 40, 5); };
  backItems.push({ g: weltB(-insertCols), m: I.stitch }, { g: weltB(insertCols), m: I.stitch });
  // bisagra de la base del respaldo (tapa)
  backItems.push({ g: G.at(G.box(0.46, 0.052, 0.046), [0, 0.020, -0.012]), m: M.plasticBlack });
  const back = G.mergeMats(backItems);

  // apoyacabezas
  const head = [], hr = pillow(0.200, 0.138, 0.080, 0.055, 0.015, 4); head.push({ g: G.at(hr, [0, 0.100, 0.0]), m: I.leatherSeat });
  head.push({ g: G.at(pillow(0.150, 0.070, 0.006, 0.030, 0.002, 2), [0, 0.100, 0.0405]), m: I.seatPerfOrange });
  [-0.055, 0.055].forEach((x) => { head.push({ g: G.at(G.cyl(0.0058, 0.0058, 0.115, 10, 'y'), [x, -0.020, -0.010]), m: M.stainless }); head.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.020, 12, 'y'), [x, -0.060, -0.010]), m: M.plasticBlack }); });
  const headrest = G.mergeMats(head);

  // rieles y mecanismos
  const rails = [];
  [-0.205, 0.205].forEach((x) => {
    rails.push({ g: G.at(G.box(0.040, 0.026, 0.46), [x, 0.013, 0.02]), m: M.steelDark });
    rails.push({ g: G.at(G.box(0.030, 0.034, 0.34), [x, 0.043, 0.0]), m: M.coatedMetal });
    rails.push({ g: G.at(G.box(0.046, 0.016, 0.060), [x, 0.060, -0.07]), m: M.plasticBlack });
    rails.push({ g: G.at(G.box(0.046, 0.016, 0.060), [x, 0.060, 0.15]), m: M.plasticBlack });
    [-0.14, 0.17].forEach((z) => rails.push({ g: G.at(G.cyl(0.0065, 0.0065, 0.006, 8, 'y'), [x, 0.028, z + 0.02]), m: M.zinc }));
  });
  rails.push({ g: G.at(G.box(0.46, 0.028, 0.050), [0, 0.074, -0.02]), m: M.coatedMetal });
  const rail = G.mergeMats(rails);
  // barra de ajuste longitudinal (al frente, bajo el cojin)
  const bar = G.mergeMats([{ g: G.at(G.cyl(0.0075, 0.0075, 0.43, 12, 'x'), [0, 0.0, 0]), m: M.steelDark }, { g: G.at(G.box(0.060, 0.012, 0.020), [0, -0.0005, 0.010]), m: M.plasticBlack }]);
  // palanca de reclinado en el costado exterior del cojin
  const lever = G.mergeMats([{ g: G.at(G.box(0.020, 0.012, 0.075), [0, 0, 0.036]), m: M.plasticBlack }, { g: G.at(G.cyl(0.0075, 0.0075, 0.018, 12, 'x'), [0, 0, 0]), m: M.steelDark }, { g: G.at(G.box(0.012, 0.016, 0.026), [0.004, 0, 0.072]), m: M.zinc }]);
  // hebilla del cinturon con boton rojo
  const buckle = G.mergeMats([{ g: G.at(G.cyl(0.0075, 0.0075, 0.060, 10, 'y'), [0, 0.030, 0]), m: M.plasticBlack }, { g: G.at(G.box(0.032, 0.056, 0.012), [0, 0.088, 0]), m: M.plasticBlack }, { g: G.at(G.box(0.016, 0.020, 0.0125), [0, 0.098, 0.0005]), m: M.plasticRed }, { g: G.at(G.box(0.030, 0.050, 0.004), [0, 0.088, 0.0075]), m: M.stainless }]);
  return { cushion, back, headrest, rail, bar, lever, buckle };
}

// ------------------------------------------------------------------ botonera de puerta
/** Placa de interruptores de la puerta. Marco local: origen en el centro de la placa; +Z sale del panel hacia el interior de la cabina; +X longitud (hacia adelante para la puerta
 *  izquierda); side = +1 izquierda / -1 derecha (espejo). Devuelve { plate, rockerL, rockerR (basculantes con textura), lock, mirrorPad, mirrorDot, selector } */
export function buildDoorSwitches(M, I, side = 1) {
  const plate = [];
  plate.push({ g: G.at(pillow(0.150, 0.064, 0.008, 0.012, 0.0025, 2), [0, 0, 0.003]), m: I.piano });
  plate.push({ g: G.at(G.box(0.146, 0.058, 0.034), [0, 0, -0.0165]), m: M.plasticBlack });   // zocalo: rellena el hueco entre la placa y la tarjeta de puerta inclinada
  plate.push({ g: G.at(G.box(0.152, 0.0016, 0.0022), [0, 0.0334, 0.0072]), m: I.satin }); plate.push({ g: G.at(G.box(0.152, 0.0016, 0.0022), [0, -0.0334, 0.0072]), m: I.satin });
  const rocker = (lbl) => {
    const tex = iconTexture((c, w, h) => { c.lineWidth = 4; c.beginPath(); c.moveTo(14, 18); c.lineTo(32, 6); c.lineTo(50, 18); c.stroke(); c.beginPath(); c.moveTo(14, 46); c.lineTo(32, 58); c.lineTo(50, 46); c.stroke(); c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.fillText(lbl, 32, 38); }, 64, '#15161a').texture;
    const cap = new B3.BoxGeometry(0.019, 0.032, 0.008); const uv = cap.attributes.uv; for (let i = 0; i < uv.count; i++) { /* usa el mapa completo en todas las caras */ }
    const mat = new B3.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
    return { geometry: G.at(cap, [0, 0, 0.0035]), materials: [mat] };
  };
  const rockL = rocker('L'), rockR = rocker('R');
  const lock = buildButton(M, I, 'rect', 0.019, 0.013, iconTexture(ICONS.lock, 64, '#15161a').texture, 0.0042);
  // joystick de espejo: placa circular con cruz + perilla; selector L/R
  const mp = [{ g: G.at(G.cyl(0.0125, 0.0125, 0.002, 28, 'z'), [0, 0, 0.0065]), m: I.satin }, { g: G.at(G.cyl(0.0095, 0.0095, 0.0016, 28, 'z'), [0, 0, 0.0079]), m: M.plasticBlack }];
  const mirrorPad = G.mergeMats(mp);
  const mirrorDot = G.mergeMats([{ g: G.at(G.sphere(0.0058, 14, 8), [0, 0, 0.0095]), m: I.satin }]);
  const sel = G.mergeMats([{ g: G.at(G.box(0.012, 0.0055, 0.0045), [0, 0, 0.0070]), m: I.chromeTrim }]);
  return { plate: G.mergeMats(plate), rockL, rockR, lock, mirrorPad, mirrorDot, selector: sel };
}
