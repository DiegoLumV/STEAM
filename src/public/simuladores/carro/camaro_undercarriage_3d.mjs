// =====================================================================================
// camaro_undercarriage_3d.mjs - Bajos del Camaro 1LS (propulsion trasera) pieza por pieza
//   Subchasis delantero y trasero, caja 8L45, flecha cardan (2 piezas, 3 juntas, soporte central),
//   diferencial con LSD, semiejes con juntas homocineticas y fuelles, suspension delantera MacPherson
//   (brazo inferior, barra estabilizadora con bieletas, amortiguador+resorte, cremallera y terminales),
//   suspension trasera de 5 brazos con resorte y amortiguador, escape completo, tanque con correas,
//   protecciones aerodinamicas y mazas de montaje del motor.
// Convenciones del visor: +Z frente, +X lado del conductor (izquierda del auto), +Y arriba.
// Las dimensiones salen del GLB (ruedas en x=+-0.81; z=+1.476 / -1.339) y de las piezas de camaro_wheels_brakes_3d.mjs.
// =====================================================================================
/* global B3 */
import { CAR, G, DisassemblyGraph, notify, clamp } from './camaro_parts_common.mjs';
import { glbComponents, maskGlbComponents, setGlbMaskActive } from './camaro_parts_common.mjs';

const TWO_PI = Math.PI * 2, PI = Math.PI;
const V = (x, y, z) => new B3.Vector3(x, y, z);
const ZF = CAR.wheelCenter.FL[2], ZR = CAR.wheelCenter.RL[2], YC = CAR.wheelCenter.FL[1];
const mirror = (p, s) => [p[0] * s, p[1], p[2]];
export const DS_A = [0, 0.45, 0.29], DS_B = [0, 0.39, -0.985];
const DS_LTOT = Math.hypot(DS_B[1] - DS_A[1], DS_B[2] - DS_A[2]), DS_L1 = 0.66, DS_L2 = DS_LTOT - DS_L1;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/** coloca una geometria construida desde el origen hacia +Y para que vaya del punto a al punto b */
function placeY(g, a, b) {
  const A = V(...a), d = V(...b).sub(A), q = new B3.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
  g.applyMatrix4(new B3.Matrix4().compose(A, q, V(1, 1, 1))); return g;
}
/** placa poligonal en el plano XZ (puntos [x,z]) entre y0 y y0+h */
function polyXZ(pts, y0, h) {
  const sh = new B3.Shape(pts.map((p) => new B3.Vector2(p[0], -p[1])));
  const g = G.extrude(sh, h, { curveSegments: 4 }); g.rotateX(-PI / 2); g.translate(0, y0, 0); return g;
}
/** fuelle acordeon (perfil de revolucion alrededor de +Y, desde 0 hasta len) */
function boot(rMin, rMax, len, folds, ends = 0.012) {
  const pr = [[rMin * 1.0, 0], [rMin * 1.0, ends]];
  for (let i = 0; i < folds; i++) { const y0 = ends + ((len - 2 * ends) * i) / folds, st = (len - 2 * ends) / folds; pr.push([rMin * 1.05, y0 + st * 0.25], [rMax, y0 + st * 0.5], [rMin * 1.05, y0 + st * 0.75]); }
  pr.push([rMin, len - ends], [rMin, len]);
  return G.lathe(pr, 20, 'y');
}
/** buje: manguito de acero + hule (eje 'x'|'y'|'z') */
const bush = (p, axis, M, r = 0.022, l = 0.05) => [{ g: G.at(G.cyl(r, r, l, 16, axis), p), m: M.rubber }, { g: G.at(G.cyl(r * 0.5, r * 0.5, l * 1.25, 12, axis), p), m: M.steel }];
/** rotula con guardapolvo (eje a lo largo de dir) */
const ball = (p, M, r = 0.0175) => [{ g: G.at(G.sphere(r, 14, 10), p), m: M.steelDark }, { g: G.at(G.cyl(r * 0.45, r * 1.25, r * 1.5, 14, 'y'), [p[0], p[1] - r * 1.3, p[2]]), m: M.rubber }];

// ------------------------------------------------------------------ constructores de piezas (cada uno regresa {geometry,materials})
export function buildUnderParts(M) {
  const P = {}; const sides = [1, -1];
  const SC = (s, z) => [s * 0.7175, YC + 0.215, z], BJ = (s, z) => [s * 0.7175, 0.216, z];
  const SIDE = { 1: 'L', '-1': 'R' };

  // ============ DELANTERO ============
  // --- subchasis delantero (E-coat negro): 2 largueros, 2 travesanos, soportes y tornillos
  {
    const it = [], rx = 0.28, y = 0.27;
    sides.forEach((s) => {
      it.push({ g: G.at(G.box(0.062, 0.080, 0.62), [s * rx, y, 1.49]), m: M.coatedMetal });
      it.push({ g: G.at(G.box(0.040, 0.030, 0.60), [s * rx, y + 0.0, 1.49]), m: M.coatedMetal });
      [1.64, 1.32].forEach((z) => { it.push({ g: G.at(G.box(0.040, 0.060, 0.055), [s * (rx + 0.040), y - 0.005, z]), m: M.coatedMetal }); });   // orejas de los brazos
      [1.22, 1.78].forEach((z) => { it.push({ g: G.at(G.cyl(0.026, 0.026, 0.020, 16, 'y'), [s * rx, y + 0.050, z]), m: M.rubber }); it.push({ g: G.at(G.hex(0.019, 0.010, 'y'), [s * rx, y + 0.065, z]), m: M.zinc }); });   // fijacion a la carroceria
      it.push({ g: G.beam([s * rx, y, 1.40], [s * 0.20, 0.215, 1.40], 0.040, 0.030), m: M.coatedMetal });
    });
    it.push({ g: G.at(G.box(0.56, 0.070, 0.070), [0, 0.235, 1.78]), m: M.coatedMetal });
    it.push({ g: G.at(G.box(0.56, 0.060, 0.080), [0, 0.215, 1.215]), m: M.coatedMetal });
    [[-0.13, 1.215], [0.13, 1.215], [-0.20, 1.78], [0.20, 1.78]].forEach(([x, z]) => it.push({ g: G.at(G.cyl(0.020, 0.020, 0.012, 14, 'y'), [x, 0.275, z]), m: M.rubber }));
    sides.forEach((s) => [1.50, 1.30].forEach((z) => { it.push({ g: G.at(G.box(0.030, 0.052, 0.080), [s * 0.215, 0.215, z]), m: M.coatedMetal }); }));  // soportes del estabilizador
    P.subframe_F = G.mergeMats(it);
  }
  // --- brazo inferior (aluminio) con bujes y rotula
  sides.forEach((s) => {
    const it = [], IF = [s * 0.31, 0.265, 1.64], IR = [s * 0.31, 0.265, 1.32], B = BJ(s, ZF);
    it.push({ g: G.beam(IF, B, 0.050, 0.034), m: M.aluCast }); it.push({ g: G.beam(IR, B, 0.050, 0.034), m: M.aluCast });
    it.push({ g: polyXZ([[IF[0], IF[2]], [IR[0], IR[2]], [B[0] * 0.80 + IF[0] * 0.20, B[2]]], 0.250, 0.014), m: M.aluCast });
    it.push(...bush(IF, 'z', M, 0.024, 0.060)); it.push(...bush(IR, 'z', M, 0.024, 0.060));
    it.push(...ball(B, M, 0.019)); it.push({ g: G.at(G.cyl(0.0075, 0.0075, 0.060, 10, 'y'), [B[0], B[1] + 0.045, B[2]]), m: M.zinc });
    it.push({ g: G.at(G.box(0.044, 0.020, 0.040), [s * 0.50, 0.235, 1.50]), m: M.aluCast });      // oreja de bieleta
    P['lca_F' + SIDE[s]] = G.mergeMats(it);
  });
  // --- amortiguador MacPherson + resorte (geometria local: desde la abrazadera hacia arriba +Y)
  sides.forEach((s) => {
    const a = SC(s, ZF), b = [s * 0.640, 0.900, 1.500], L = dist(a, b), it = [];
    it.push({ g: G.at(G.cyl(0.0255, 0.0255, 0.205, 20, 'y'), [0, 0.1025, 0]), m: M.steelDark });                                                       // cuerpo
    it.push({ g: G.at(G.box(0.058, 0.110, 0.012), [0, 0.065, 0.030]), m: M.steelDark }); it.push({ g: G.at(G.box(0.058, 0.110, 0.012), [0, 0.065, -0.030]), m: M.steelDark });   // orejas de abrazadera
    it.push({ g: G.at(G.cyl(0.062, 0.062, 0.010, 28, 'y'), [0, 0.108, 0]), m: M.steel });                                                               // asiento inferior
    it.push({ g: G.at(G.helix(0.0515, 0.0068, 6.0, 0.165, 180, 8), [0, 0.108 + 0.0825 + 0.005, 0]), m: M.coatedMetal });                              // resorte
    it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.150, 14, 'y'), [0, 0.250, 0]), m: M.chrome });                                                            // vastago
    it.push({ g: G.at(boot(0.021, 0.027, 0.085, 6), [0, 0.185, 0]), m: M.rubber });                                                                    // guardapolvo
    it.push({ g: G.at(G.cyl(0.058, 0.058, 0.010, 28, 'y'), [0, L - 0.062, 0]), m: M.steel });                                                           // asiento superior
    it.push({ g: G.at(G.cyl(0.046, 0.050, 0.040, 24, 'y'), [0, L - 0.036, 0]), m: M.rubberSoft });                                                      // soporte de hule
    it.push({ g: G.at(G.cyl(0.056, 0.056, 0.006, 26, 'y'), [0, L - 0.013, 0]), m: M.steel });
    [0, 1, 2].forEach((k) => it.push({ g: G.at(G.hex(0.014, 0.010, 'y'), [Math.cos(k * 2.094) * 0.040, L - 0.005, Math.sin(k * 2.094) * 0.040]), m: M.zinc }));
    P['strut_F' + SIDE[s]] = { ...G.mergeMats(it), a, b };
  });
  // --- bieleta de la barra estabilizadora
  sides.forEach((s) => {
    const a = [s * 0.50, 0.215, 1.52], b = [s * 0.695, 0.430, 1.50], L = dist(a, b), it = [];
    it.push({ g: G.at(G.cyl(0.0055, 0.0055, L - 0.030, 8, 'y'), [0, L / 2, 0]), m: M.steel });
    [0.0, L].forEach((y) => { it.push({ g: G.at(G.sphere(0.0130, 12, 8), [0, y, 0]), m: M.steelDark }); it.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.006, 10, 'y'), [0, y === 0 ? 0.018 : L - 0.018, 0]), m: M.rubber }); });
    P['endlink_F' + SIDE[s]] = { ...G.mergeMats(it), a, b };
  });
  // --- barra estabilizadora (hueca): trayecto suave + bujes con abrazaderas + ojales
  {
    const it = [], half = (s) => [[s * 0.50, 0.215, 1.520], [s * 0.42, 0.185, 1.470], [s * 0.34, 0.172, 1.350], [s * 0.26, 0.170, 1.275], [s * 0.12, 0.170, 1.270]];
    const pts = [...half(1).reverse(), ...half(-1).slice(1)];
    it.push({ g: G.tube(pts, 0.0125, 120, 12), m: M.coatedMetal });
    sides.forEach((s) => { it.push({ g: G.at(G.box(0.040, 0.0035, 0.032), [s * 0.50, 0.215, 1.520]), m: M.coatedMetal }); it.push({ g: G.at(G.cyl(0.0150, 0.0150, 0.050, 14, 'x'), [s * 0.215, 0.170, 1.272]), m: M.rubber }); it.push({ g: G.at(G.box(0.012, 0.050, 0.040), [s * 0.215, 0.195, 1.272]), m: M.steelDark }); });
    P.sway_F = G.mergeMats(it);
  }
  // --- cremallera de direccion (carcasa fija, fuelles y bomba lateral) y terminales
  {
    const it = [], z = 1.70, y = 0.300;
    it.push({ g: G.at(G.cyl(0.0285, 0.0285, 0.50, 24, 'x'), [0, y, z]), m: M.aluCast });
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.085, 24, 'y'), [0.120, y + 0.020, z]), m: M.aluDark });                                                       // caja del piñon
    it.push({ g: G.at(G.cyl(0.024, 0.024, 0.060, 16, 'y'), [0.120, y + 0.075, z]), m: M.plasticBlack });                                                // sello superior
    it.push({ g: G.tube([[0.120, y + 0.10, z], [0.12, y + 0.16, z - 0.05], [0.14, y + 0.26, z - 0.08]], 0.0095, 12, 8), m: M.steel });                        // flecha intermedia (inicio)
    sides.forEach((s) => { [-1, 1].forEach((k) => it.push({ g: G.at(G.hex(0.020, 0.010, 'x'), [s * (0.255 + 0.010 * k), y, z]), m: M.zinc })); it.push({ g: G.at(G.cyl(0.040, 0.040, 0.060, 20, 'y'), [s * 0.140, y - 0.050, z]), m: M.coatedMetal }); it.push({ g: G.at(G.cyl(0.015, 0.015, 0.012, 12, 'y'), [s * 0.140, y - 0.020, z]), m: M.rubber }); });   // abrazaderas
    P.rack = G.mergeMats(it);
  }
  // --- terminal de direccion dinamico (origen en el extremo interior, +Y hacia el exterior)
  sides.forEach((s) => {
    const a = [s * 0.285, 0.300, 1.700], b = [s * 0.7075, 0.301, ZF + 0.122], L = dist(a, b), it = [];
    it.push({ g: boot(0.020, 0.0335, 0.090, 6), m: M.rubber });
    it.push({ g: G.at(G.cyl(0.0085, 0.0085, L - 0.060, 10, 'y'), [0, 0.090 + (L - 0.090 - 0.040) / 2 - 0.0, 0]), m: M.steel });
    it.push({ g: G.at(G.hex(0.019, 0.050, 'y'), [0, 0.215, 0]), m: M.zinc });                                                                         // manguito de ajuste
    it.push({ g: G.at(G.cyl(0.0185, 0.0185, 0.028, 14, 'y'), [0, L - 0.020, 0]), m: M.steelDark });
    it.push({ g: G.at(G.cyl(0.0090, 0.0090, 0.040, 10, 'z'), [0, L - 0.012, 0]), m: M.zinc });
    P['tierod_F' + SIDE[s]] = { ...G.mergeMats(it), a, b, L };
  });

  // ============ TREN MOTRIZ ============
  // --- transmision automatica 8L45 (eje en y=0.45; campana 1.16 -> 0.95; carcasa; extension)
  {
    const it = [], CY = CAR.engine.crankY;
    const pr = [[0.0001, 0], [0.165, 0], [0.171, 0.006], [0.171, 0.050], [0.166, 0.120], [0.158, 0.160], [0.148, 0.210]];   // campana: z desde 1.16 hacia atras (eje local +Y -> se gira a -Z)
    const bell = G.lathe(pr.map((p) => [p[0], p[1]]), 56, 'y'); bell.rotateX(-PI / 2); bell.translate(0, CY, 1.16);                 // altura local +Y -> -Z (hacia atras)
    it.push({ g: bell, m: M.aluCast });
    // carcasa principal y extension (revolucion alrededor de Z, hacia atras desde z=0.95)
    const body = G.lathe([[0.0001, 0], [0.148, 0], [0.152, 0.030], [0.152, 0.250], [0.141, 0.300], [0.118, 0.330], [0.095, 0.360], [0.082, 0.420], [0.072, 0.480], [0.072, 0.640], [0.0001, 0.640]], 48, 'y'); body.rotateX(-PI / 2); body.translate(0, CY, 0.95);
    it.push({ g: body, m: M.aluCast });
    // pernos de la campana y pestañas
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TWO_PI + 0.2, rr = 0.172; it.push({ g: G.at(G.hex(0.016, 0.012, 'z'), [Math.cos(a) * rr, CY + Math.sin(a) * rr, 1.164]), m: M.zinc }); it.push({ g: G.at(G.box(0.030, 0.026, 0.030), [Math.cos(a) * 0.168, CY + Math.sin(a) * 0.168, 1.128]), m: M.aluCast }); }
    // costillas de la carcasa
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TWO_PI; it.push({ g: G.at(G.box(0.006, 0.020, 0.200), [Math.cos(a) * 0.1545, CY + Math.sin(a) * 0.1545, 0.78], [0, 0, a]), m: M.aluDark }); }
    // carter de valvulas (abajo) con 12 pernos, coladera y tapon de drenado
    it.push({ g: G.at(G.box(0.250, 0.034, 0.340), [0, CY - 0.158, 0.76]), m: M.steelDark });
    for (let i = 0; i < 12; i++) { const k = i % 6, row = i < 6 ? -1 : 1; it.push({ g: G.at(G.hex(0.011, 0.007, 'y'), [row * 0.105, CY - 0.178, 0.62 + k * 0.064]), m: M.zinc }); }
    it.push({ g: G.at(G.cyl(0.010, 0.010, 0.012, 6, 'y'), [0.08, CY - 0.181, 0.84]), m: M.zinc });
    // lineas del enfriador (2 tubos metalicos) y conector del arnes
    it.push({ g: G.tube([[0.130, CY - 0.040, 0.95], [0.200, CY - 0.100, 0.90], [0.260, CY - 0.150, 1.10], [0.290, CY - 0.100, 1.40]], 0.0085, 40, 8), m: M.steel });
    it.push({ g: G.tube([[0.130, CY - 0.010, 0.92], [0.215, CY - 0.080, 0.88], [0.275, CY - 0.130, 1.08], [0.305, CY - 0.085, 1.40]], 0.0085, 40, 8), m: M.steel });
    it.push({ g: G.at(G.box(0.070, 0.045, 0.060), [0.150, CY + 0.130, 0.72]), m: M.plasticBlack });
    it.push({ g: G.at(G.cyl(0.018, 0.018, 0.050, 14, 'y'), [-0.150, CY + 0.130, 0.88]), m: M.plasticGray });                              // sensor de velocidad
    it.push({ g: G.at(G.cyl(0.024, 0.024, 0.040, 18, 'x'), [-0.165, CY - 0.020, 0.70]), m: M.aluDark });                                          // selector (palanca manual)
    // brida de salida
    it.push({ g: G.at(G.cyl(0.050, 0.050, 0.014, 24, 'z'), [0, CY, 0.2965]), m: M.steelDark });
    P.trans = G.mergeMats(it);
    // travesaño de la transmision con soporte de hule
    const t = [];
    t.push({ g: G.at(G.box(0.78, 0.045, 0.080), [0, 0.215, 0.45]), m: M.coatedMetal });
    sides.forEach((s) => { t.push({ g: G.at(G.box(0.050, 0.070, 0.100), [s * 0.39, 0.250, 0.45]), m: M.coatedMetal }); t.push({ g: G.at(G.hex(0.018, 0.010, 'y'), [s * 0.39, 0.292, 0.45]), m: M.zinc }); });
    t.push({ g: G.at(G.cyl(0.050, 0.050, 0.040, 22, 'y'), [0, 0.255, 0.45]), m: M.rubber }); t.push({ g: G.at(G.box(0.120, 0.012, 0.100), [0, 0.2825, 0.45]), m: M.steel });
    t.push({ g: G.beam([0, 0.28, 0.45], [0, 0.34, 0.40], 0.050, 0.060), m: M.steelDark });
    P.trans_xmember = G.mergeMats(t);
  }
  // --- flecha cardan 2 piezas (geometria local: eje en +Z de z0=0 a z1=L, sistema girado en runtime) + soporte central estatico
  {
    const it = [], L1 = DS_L1, L2 = DS_L2;
    const ujoint = (z) => { const u = []; u.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.068, 12, 'x'), [0, 0, z]), m: M.steel }); u.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.068, 12, 'y'), [0, 0, z]), m: M.steel }); [-1, 1].forEach((k) => { u.push({ g: G.at(G.cyl(0.018, 0.018, 0.012, 14, 'x'), [k * 0.034, 0, z]), m: M.steelDark }); u.push({ g: G.at(G.cyl(0.018, 0.018, 0.012, 14, 'y'), [0, k * 0.034, z]), m: M.steelDark }); }); return u; };
    // tubo delantero, medio y trasero con yugos
    it.push({ g: G.at(G.cyl(0.0385, 0.0385, L1 - 0.12, 28, 'z'), [0, 0, 0.06 + (L1 - 0.12) / 2]), m: M.steelDark });
    it.push({ g: G.at(G.cyl(0.0385, 0.0385, L2 - 0.12, 28, 'z'), [0, 0, L1 + 0.06 + (L2 - 0.12) / 2]), m: M.steelDark });
    // yugos y juntas
    [0, L1, L1 + L2].forEach((z, i) => { it.push(...ujoint(z)); });
    [[0.00, 1], [L1, -1], [L1, 1], [L1 + L2, -1]].forEach(([z, d]) => it.push({ g: G.at(G.cyl(0.046, 0.046, 0.045, 24, 'z'), [0, 0, z + d * 0.040]), m: M.steelDark }));
    // brida delantera con 4 pernos y brida del diferencial
    [0, L1 + L2].forEach((z, k) => { const zz = k === 0 ? z - 0.020 : z + 0.020; it.push({ g: G.at(G.cyl(0.050, 0.050, 0.012, 28, 'z'), [0, 0, zz]), m: M.steel }); for (let b = 0; b < 4; b++) { const a = (b / 4) * TWO_PI + 0.785; it.push({ g: G.at(G.hex(0.012, 0.010, 'z'), [Math.cos(a) * 0.036, Math.sin(a) * 0.036, zz + (k === 0 ? -0.010 : 0.010)]), m: M.zinc }); } });
    // rodamiento central (parte giratoria)
    it.push({ g: G.at(G.cyl(0.050, 0.050, 0.026, 28, 'z'), [0, 0, L1 - 0.070]), m: M.steel });
    // contrapesos soldados
    [0.30, 0.62, L1 + 0.30].forEach((z, i) => it.push({ g: G.at(G.box(0.014, 0.003, 0.020), [0.0, 0.0395, z], [0, 0, 0.2 + i]), m: M.zinc }));
    // franja de pintura para ver el giro
    it.push({ g: G.at(G.box(0.012, 0.002, 0.20), [0, 0.0390, 0.40]), m: M.plasticYellow }); it.push({ g: G.at(G.box(0.012, 0.002, 0.20), [0, 0.0390, L1 + 0.35]), m: M.plasticYellow });
    P.driveshaft = { ...G.mergeMats(it), L1, L2 };
    // soporte central estatico (relativo al mundo, sobre z=-0.4)
    const c = [], zc = 0.0; // se coloca en runtime respecto al sistema
    c.push({ g: G.at(G.torus(0.050, 0.014, 10, 28, 'z'), [0, 0, 0]), m: M.rubber });
    c.push({ g: G.at(G.box(0.130, 0.030, 0.050), [0, 0.090, 0]), m: M.steelDark });
    sides.forEach((s) => { c.push({ g: G.at(G.box(0.020, 0.140, 0.050), [s * 0.054, 0.040, 0]), m: M.steelDark }); c.push({ g: G.at(G.hex(0.014, 0.010, 'y'), [s * 0.054, 0.108, 0]), m: M.zinc }); });
    P.driveshaft_carrier = G.mergeMats(c);
  }
  // --- diferencial trasero con LSD (cubierta trasera, 10 pernos, respiradero, nariz del piñon)
  {
    const it = [], cx = 0, cy = 0.390, cz = ZR;
    it.push({ g: G.at(G.sphere(0.135, 28, 18), [cx, cy, cz], [0, 0, 0], [1.15, 1.0, 1.0]), m: M.aluCast });
    it.push({ g: G.at(G.cyl(0.120, 0.120, 0.100, 28, 'z'), [cx, cy, cz - 0.130]), m: M.aluDark });                                                      // cubierta
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TWO_PI; it.push({ g: G.at(G.hex(0.013, 0.010, 'z'), [Math.cos(a) * 0.106, cy + Math.sin(a) * 0.106, cz - 0.185]), m: M.zinc }); }
    it.push({ g: G.at(G.cyl(0.058, 0.060, 0.170, 24, 'z'), [cx, cy, cz + 0.200]), m: M.aluCast });                                                      // nariz del piñon
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.016, 20, 'z'), [cx, cy, cz + 0.290]), m: M.aluDark });
    it.push({ g: G.at(G.cyl(0.044, 0.044, 0.014, 24, 'z'), [cx, cy, cz + 0.305]), m: M.steel });                                                         // brida del piñon
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TWO_PI + 0.785; it.push({ g: G.at(G.hex(0.010, 0.008, 'z'), [Math.cos(a) * 0.030, cy + Math.sin(a) * 0.030, cz + 0.316]), m: M.zinc }); }
    sides.forEach((s) => { it.push({ g: G.at(G.cyl(0.050, 0.055, 0.080, 22, 'x'), [s * 0.155, cy, cz]), m: M.aluCast }); it.push({ g: G.at(G.cyl(0.040, 0.040, 0.014, 20, 'x'), [s * 0.205, cy, cz]), m: M.aluDark }); for (let i = 0; i < 4; i++) { const a = (i / 4) * TWO_PI + 0.785; it.push({ g: G.at(G.hex(0.011, 0.008, 'x'), [s * 0.215, cy + Math.cos(a) * 0.035, cz + Math.sin(a) * 0.035]), m: M.zinc }); } });   // salidas con 4 pernos
    it.push({ g: G.at(G.cyl(0.010, 0.010, 0.030, 10, 'y'), [0, cy + 0.138, cz + 0.020]), m: M.brass });                                                   // respiradero
    it.push({ g: G.at(G.box(0.010, 0.050, 0.020), [0.12, cy + 0.07, cz + 0.12]), m: M.plasticBlack });
    // orejas de montaje con bujes
    [[-0.10, cz + 0.180], [0.10, cz + 0.180]].forEach(([x, z]) => { it.push({ g: G.at(G.box(0.045, 0.040, 0.050), [x, cy + 0.050, z]), m: M.aluCast }); it.push({ g: G.at(G.cyl(0.020, 0.020, 0.050, 14, 'x'), [x, cy + 0.075, z]), m: M.rubber }); });
    it.push({ g: G.at(G.box(0.090, 0.040, 0.060), [0, cy + 0.040, cz - 0.120]), m: M.aluCast });
    P.diff = G.mergeMats(it);
  }
  // --- semieje con juntas homocineticas y fuelles (geometria local: eje en +Y desde la junta interior hacia fuera)
  sides.forEach((s) => {
    const a = [s * 0.255, 0.390, ZR], b = [s * 0.695, YC, ZR], L = dist(a, b), it = [];
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.075, 24, 'y'), [0, 0.0375, 0]), m: M.steelDark });                                                           // carcasa interior (tripode)
    it.push({ g: G.at(boot(0.020, 0.0395, 0.090, 7), [0, 0.075, 0]), m: M.rubber });                                                                    // fuelle interior
    it.push({ g: G.at(G.cyl(0.0145, 0.0145, L - 0.100, 14, 'y'), [0, 0.075 + (L - 0.100) / 2, 0]), m: M.steel });                                       // barra
    it.push({ g: G.at(boot(0.020, 0.040, 0.085, 7), [0, L - 0.150, 0]), m: M.rubber });                                                                  // fuelle exterior
    it.push({ g: G.at(G.sphere(0.0455, 20, 14), [0, L - 0.040, 0], [0, 0, 0], [1, 1.15, 1]), m: M.steelDark });                                          // campana (junta Rzeppa)
    it.push({ g: G.at(G.cyl(0.0305, 0.0305, 0.040, 18, 'y'), [0, L - 0.005, 0]), m: M.steel });
    [0.075, L - 0.150].forEach((y) => it.push({ g: G.at(G.torus(0.0215, 0.0020, 4, 18, 'y'), [0, y, 0]), m: M.zinc }));                                    // abrazaderas
    P['axle_R' + SIDE[s]] = { ...G.mergeMats(it), a, b, L };
  });

  // ============ TRASERO ============
  // --- subchasis trasero
  {
    const it = [], rx = 0.42, y = 0.285;
    sides.forEach((s) => {
      it.push({ g: G.at(G.box(0.070, 0.085, 0.58), [s * rx, y, -1.335]), m: M.coatedMetal });
      [-1.10, -1.58].forEach((z) => { it.push({ g: G.at(G.cyl(0.028, 0.028, 0.020, 16, 'y'), [s * rx, y + 0.052, z]), m: M.rubber }); it.push({ g: G.at(G.hex(0.019, 0.010, 'y'), [s * rx, y + 0.068, z]), m: M.zinc }); });
      it.push({ g: G.at(G.box(0.040, 0.200, 0.060), [s * 0.395, 0.380, -1.300]), m: M.coatedMetal });                                                      // soporte del brazo superior
      [-1.15, -1.52].forEach((z) => it.push({ g: G.at(G.box(0.040, 0.060, 0.060), [s * 0.405, 0.255, z]), m: M.coatedMetal }));                                 // orejas de brazos inferiores
      it.push({ g: G.at(G.box(0.040, 0.050, 0.060), [s * 0.405, 0.300, -1.600]), m: M.coatedMetal });
    });
    it.push({ g: G.at(G.box(0.77, 0.060, 0.075), [0, 0.290, -1.075]), m: M.coatedMetal });
    it.push({ g: G.at(G.box(0.77, 0.060, 0.075), [0, 0.300, -1.600]), m: M.coatedMetal });
    P.subframe_R = G.mergeMats(it);
  }
  // --- 5 brazos por lado
  const R5 = (s) => {
    const kb = (y, z) => [s * 0.7175, y, z];
    return {
      ucl: { a: [s * 0.395, 0.470, -1.300], b: kb(0.560, -1.330), r: 0.0125, name: 'Brazo superior de camber' },
      lfl: { a: [s * 0.405, 0.255, -1.150], b: kb(0.230, -1.275), r: 0.0145, name: 'Brazo inferior delantero' },
      lrl: { a: [s * 0.405, 0.255, -1.520], b: kb(0.225, -1.415), r: 0.0145, name: 'Brazo inferior trasero (resorte)' },
      tol: { a: [s * 0.405, 0.300, -1.600], b: [s * 0.7075, 0.301, ZR - 0.122], r: 0.0095, name: 'Barra de convergencia' },
      trl: { a: [s * 0.585, 0.440, -0.800], b: kb(0.400, -1.290), r: 0.0145, name: 'Brazo de empuje (trailing)' },
    };
  };
  sides.forEach((s) => {
    const links = R5(s);
    Object.entries(links).forEach(([k, d]) => {
      const it = [], L = dist(d.a, d.b);
      it.push({ g: G.at(G.cyl(d.r, d.r, L - 0.040, 12, 'y'), [0, L / 2, 0]), m: M.coatedMetal });
      it.push({ g: G.at(G.cyl(d.r * 1.55, d.r * 1.55, 0.085, 14, 'x'), [0, 0.020, 0]), m: M.rubber }); it.push({ g: G.at(G.cyl(d.r * 0.7, d.r * 0.7, 0.100, 10, 'x'), [0, 0.020, 0]), m: M.steel });   // buje interior
      it.push({ g: G.at(G.sphere(d.r * 1.35, 12, 8), [0, L - 0.012, 0]), m: M.steelDark }); it.push({ g: G.at(G.cyl(d.r * 0.55, d.r * 1.5, d.r * 2.0, 12, 'y'), [0, L - 0.032, 0]), m: M.rubber });
      if (k === 'lrl') { it.push({ g: G.at(G.cyl(0.058, 0.058, 0.014, 22, 'y'), [0, L - 0.200, 0]), m: M.coatedMetal }); it.push({ g: G.at(G.box(0.060, 0.040, 0.060), [0, L - 0.200, 0]), m: M.coatedMetal }); }
      P[`${k}_R${SIDE[s]}`] = { ...G.mergeMats(it), a: d.a, b: d.b, L, name: d.name };
    });
    // resorte (sobre el brazo inferior trasero) y amortiguador (sobre el delantero)
    const sp = [s * 0.560, 0.268, -1.470], sp2 = [s * 0.555, 0.515, -1.470], sh0 = [s * 0.620, 0.265, -1.225], sh1 = [s * 0.585, 0.620, -1.235];
    P['spring_R' + SIDE[s]] = { ...G.mergeMats([{ g: G.at(G.helix(0.052, 0.0078, 5.5, dist(sp, sp2) - 0.020, 160, 8), [0, dist(sp, sp2) / 2, 0]), m: M.coatedMetal }, { g: G.at(G.cyl(0.058, 0.058, 0.010, 22, 'y'), [0, 0, 0]), m: M.rubberSoft }]), a: sp, b: sp2 };
    const L2 = dist(sh0, sh1), it2 = [];
    it2.push({ g: G.at(G.cyl(0.0255, 0.0255, L2 * 0.55, 20, 'y'), [0, L2 * 0.275, 0]), m: M.steelDark });
    it2.push({ g: G.at(G.cyl(0.0105, 0.0105, L2 * 0.55, 14, 'y'), [0, L2 * 0.725, 0]), m: M.chrome });
    it2.push({ g: G.at(boot(0.0215, 0.027, L2 * 0.28, 5), [0, L2 * 0.62, 0]), m: M.rubber });
    [0, L2].forEach((y) => { it2.push({ g: G.at(G.cyl(0.020, 0.020, 0.050, 14, 'z'), [0, y, 0]), m: M.rubber }); it2.push({ g: G.at(G.cyl(0.009, 0.009, 0.064, 10, 'z'), [0, y, 0]), m: M.steel }); });
    P['shock_R' + SIDE[s]] = { ...G.mergeMats(it2), a: sh0, b: sh1 };
  });
  return P;
}

// ------------------------------------------------------------------ escape, combustible, protecciones
function slabXZ(cx, cz, w, d, y0, h, r = 0.03, bevel = 0) {
  const sh = G.rrect(w, d, r); const g = G.extrude(sh, h, { bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(-PI / 2); g.translate(cx, y0, cz); return g;
}
export function buildUnderParts2(M, P) {
  const sides = [1, -1];
  // --- protector termico del catalizador (aluminio corrugado)
  {
    const it = [], x = -0.166, z0 = 0.76, y = 0.352;
    it.push({ g: G.at(G.box(0.200, 0.003, 0.440), [x, y, z0]), m: M.alu });
    for (let i = 0; i < 7; i++) it.push({ g: G.at(G.box(0.012, 0.006, 0.420), [x - 0.075 + i * 0.025, y + 0.0045, z0]), m: M.alu });
    sides.forEach((s) => it.push({ g: G.at(G.box(0.003, 0.050, 0.440), [x + s * 0.100, y - 0.0235, z0]), m: M.alu }));
    [[-0.07, 0.95], [0.07, 0.95], [-0.07, 0.57], [0.07, 0.57]].forEach(([dx, z]) => { it.push({ g: G.at(G.cyl(0.011, 0.011, 0.002, 14, 'y'), [x + dx, y + 0.008, z]), m: M.zinc }); it.push({ g: G.at(G.hex(0.010, 0.005, 'y'), [x + dx, y + 0.0105, z]), m: M.zinc }); });
    P.exh_heatshield = G.mergeMats(it);
  }
  // --- catalizador (cuerpo ovalado, conos, bridas, sondas de O2)
  {
    const it = [], x = -0.166, y = 0.262;
    it.push({ g: G.at(G.cyl(0.070, 0.070, 0.300, 30, 'z'), [x, y, 0.760], [0, 0, 0], [1.12, 0.78, 1]), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.0305, 0.070, 0.060, 24, 'z'), [x, y, 0.940], [0, 0, 0], [1.12, 0.78, 1]), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.070, 0.0305, 0.060, 24, 'z'), [x, y, 0.580], [0, 0, 0], [1.12, 0.78, 1]), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.0305, 0.0305, 0.050, 20, 'z'), [x, y, 0.535]), m: M.stainless });
    [0.912, 0.612].forEach((z) => it.push({ g: G.at(G.torus(0.073, 0.0022, 4, 40, 'z'), [x, y, z], [0, 0, 0], [1.12, 0.78, 1]), m: M.steel }));
    it.push({ g: G.at(G.cyl(0.045, 0.045, 0.012, 24, 'z'), [x, y, 0.972]), m: M.steel });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TWO_PI + 0.785; it.push({ g: G.at(G.hex(0.012, 0.012, 'z'), [x + Math.cos(a) * 0.036, y + Math.sin(a) * 0.036, 0.9825]), m: M.zinc }); }
    it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.030, 10, 'y'), [x + 0.020, y + 0.066, 0.82]), m: M.steel }); it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.030, 10, 'y'), [x + 0.020, y + 0.066, 0.69]), m: M.steel });
    it.push({ g: G.tube([[x + 0.02, y + 0.082, 0.82], [x + 0.08, y + 0.12, 0.78], [x + 0.18, y + 0.20, 0.72]], 0.0028, 14, 6), m: M.plasticBlack });
    P.exh_cat = G.mergeMats(it);
  }
  // --- tubo intermedio + resonador + ramales (Y) hasta los silenciadores
  {
    const it = [], r = 0.0305;
    it.push({ g: G.tube([[-0.166, 0.262, 0.510], [-0.160, 0.243, 0.380], [-0.150, 0.228, 0.250], [-0.145, 0.224, 0.110]], r, 40, 14), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.056, 0.056, 0.330, 32, 'z'), [-0.145, 0.222, -0.075], [0, 0, 0], [1.08, 0.82, 1]), m: M.stainless });                       // resonador
    it.push({ g: G.at(G.sphere(0.056, 24, 12), [-0.145, 0.222, 0.0925 + 0.017], [0, 0, 0], [1.08, 0.82, 0.30]), m: M.stainless });
    it.push({ g: G.at(G.sphere(0.056, 24, 12), [-0.145, 0.222, -0.2425 - 0.017], [0, 0, 0], [1.08, 0.82, 0.30]), m: M.stainless });
    it.push({ g: G.at(G.torus(0.058, 0.002, 4, 36, 'z'), [-0.145, 0.222, -0.075], [0, 0, 0], [1.08, 0.82, 1]), m: M.steel });
    it.push({ g: G.tube([[-0.145, 0.224, -0.250], [-0.130, 0.218, -0.430], [-0.095, 0.208, -0.600], [-0.060, 0.200, -0.690]], r, 36, 14), m: M.stainless });
    sides.forEach((s) => {
      const path = s > 0 ? [[-0.060, 0.200, -0.690], [0.020, 0.198, -0.790], [0.115, 0.198, -0.940], [0.125, 0.198, -1.150], [0.150, 0.205, -1.300], [0.230, 0.235, -1.440], [0.354, 0.262, -1.575]]
        : [[-0.060, 0.200, -0.690], [-0.095, 0.198, -0.800], [-0.125, 0.198, -0.940], [-0.130, 0.198, -1.150], [-0.160, 0.205, -1.300], [-0.240, 0.235, -1.440], [-0.354, 0.262, -1.575]];
      it.push({ g: G.tube(path, r, 90, 14), m: M.stainless });
      it.push({ g: G.at(G.torus(r + 0.003, 0.0022, 4, 20, 'z'), [s * 0.354, 0.262, -1.568]), m: M.zinc });
    });
    // colgadores de hule (4)
    [[-0.145, 0.224, -0.20, 1], [-0.05, 0.20, -0.72, 1], [0.125, 0.198, -1.05, 1], [-0.130, 0.198, -1.05, 1]].forEach(([x, y, z]) => { it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.055, 10, 'y'), [x, y + 0.045, z]), m: M.rubber }); it.push({ g: G.at(G.box(0.030, 0.003, 0.020), [x, y + 0.074, z]), m: M.steel }); });
    P.exh_mid = G.mergeMats(it);
  }
  // --- silenciadores con punta cromada
  sides.forEach((s) => {
    const it = [], x = s * 0.354, y = 0.268;
    it.push({ g: G.at(G.cyl(0.100, 0.100, 0.540, 36, 'z'), [x, y, -1.880], [0, 0, 0], [1.0, 0.88, 1]), m: M.stainless });
    it.push({ g: G.at(G.sphere(0.100, 28, 12), [x, y, -1.610], [0, 0, 0], [1.0, 0.88, 0.40]), m: M.stainless });
    it.push({ g: G.at(G.sphere(0.100, 28, 12), [x, y, -2.150], [0, 0, 0], [1.0, 0.88, 0.40]), m: M.stainless });
    [-1.72, -2.04].forEach((z) => it.push({ g: G.at(G.torus(0.101, 0.0028, 4, 44, 'z'), [x, y, z], [0, 0, 0], [1.0, 0.88, 1]), m: M.steel }));
    it.push({ g: G.at(G.cyl(0.0305, 0.0305, 0.060, 18, 'z'), [x, 0.262, -1.575]), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.0455, 0.0455, 0.185, 28, 'z'), [x, 0.262, -2.215]), m: M.chrome });
    it.push({ g: G.at(G.torus(0.0455, 0.0042, 8, 28, 'z'), [x, 0.262, -2.305]), m: M.chrome });
    it.push({ g: G.at(G.cyl(0.0395, 0.0395, 0.004, 24, 'z'), [x, 0.262, -2.250]), m: M.rimDark });
    [-1.78, -2.00].forEach((z) => it.push({ g: G.tube([[x, y + 0.088, z], [x, y + 0.120, z], [x + s * 0.005, y + 0.135, z]], 0.0075, 6, 8), m: M.rubber }));
    P[s > 0 ? 'exh_muff_L' : 'exh_muff_R'] = G.mergeMats(it);
  });
  // --- tanque de combustible (dos lobulos + tubo de equilibrio + cuello de llenado) y correas
  {
    const it = [];
    sides.forEach((s) => {
      it.push({ g: slabXZ(s * 0.310, -0.895, 0.300, 0.560, 0.215, 0.170, 0.050, 0.012), m: M.plasticBlack });
      lin(-0.68, -1.10, 4).forEach((z) => it.push({ g: G.at(G.box(0.26, 0.004, 0.012), [s * 0.310, 0.3875, z]), m: M.plasticGray }));
    });
    it.push({ g: G.tube([[0.16, 0.285, -0.665], [0.06, 0.280, -0.665], [-0.06, 0.280, -0.665], [-0.16, 0.285, -0.665]], 0.0115, 30, 8), m: M.plasticBlack });
    it.push({ g: G.tube([[0.44, 0.330, -1.050], [0.52, 0.380, -1.120], [0.58, 0.560, -1.200], [0.60, 0.700, -1.230]], 0.0235, 40, 12), m: M.plasticBlack });   // cuello
    it.push({ g: G.at(G.cyl(0.045, 0.045, 0.008, 24, 'y'), [0.31, 0.3955, -0.80]), m: M.steel });                                                       // brida de la bomba
    it.push({ g: G.at(G.cyl(0.020, 0.020, 0.025, 14, 'y'), [0.31, 0.410, -0.80]), m: M.plasticBlack });
    it.push({ g: G.tube([[0.31, 0.420, -0.80], [0.20, 0.430, -0.62], [0.05, 0.360, 0.10]], 0.0050, 40, 6), m: M.steel });                                    // linea de combustible
    it.push({ g: G.tube([[0.33, 0.420, -0.80], [0.25, 0.440, -0.60], [0.12, 0.370, 0.10]], 0.0045, 40, 6), m: M.plasticBlack });
    P.fuel_tank = G.mergeMats(it);
    const strap = (z) => {
      const t = [];
      sides.forEach((s) => {
        const sh = new B3.Shape([[-0.178, -0.098], [0.178, -0.098], [0.178, 0.098], [-0.178, 0.098]].map((q) => new B3.Vector2(q[0], q[1])));
        const hole = new B3.Path([[-0.175, -0.095], [0.175, -0.095], [0.175, 0.095], [-0.175, 0.095]].map((q) => new B3.Vector2(q[0], q[1]))); sh.holes.push(hole);
        t.push({ g: G.at(G.extrude(sh, 0.050, { curveSegments: 2 }), [s * 0.310, 0.2975 + 0.0, z - 0.025]), m: M.coatedMetal });
        t.push({ g: G.at(G.box(0.050, 0.004, 0.050), [s * 0.455, 0.397, z]), m: M.coatedMetal }); t.push({ g: G.at(G.hex(0.014, 0.008, 'y'), [s * 0.455, 0.403, z]), m: M.zinc });
      });
      return G.mergeMats(t);
    };
    P.tank_strap_F = strap(-0.75); P.tank_strap_R = strap(-1.04);
  }
  // --- protecciones aerodinamicas
  {
    const f = [];
    f.push({ g: slabXZ(0, 1.560, 1.000, 0.880, 0.152, 0.004, 0.06), m: M.plasticBlack });
    f.push({ g: G.at(G.box(0.980, 0.016, 0.004), [0, 0.160, 1.998], [0.55, 0, 0]), m: M.plasticBlack });
    lin(-0.40, 0.40, 9).forEach((x) => f.push({ g: G.at(G.box(0.006, 0.010, 0.80), [x, 0.159, 1.56]), m: M.plasticGray }));
    [[-0.45, 1.20], [0.45, 1.20], [-0.45, 1.95], [0.45, 1.95], [0, 1.20], [0, 1.95], [-0.25, 1.58], [0.25, 1.58]].forEach(([x, z]) => { f.push({ g: G.at(G.cyl(0.012, 0.012, 0.004, 14, 'y'), [x, 0.150, z]), m: M.plasticGray }); f.push({ g: G.at(G.hex(0.009, 0.004, 'y'), [x, 0.147, z]), m: M.zinc }); });
    P.tray_F = G.mergeMats(f);
    const c = [];
    c.push({ g: slabXZ(0, 0.17, 0.560, 1.560, 0.140, 0.004, 0.05), m: M.plasticBlack });
    [-0.18, 0, 0.18].forEach((x) => c.push({ g: G.at(G.box(0.008, 0.012, 1.40), [x, 0.147, 0.17]), m: M.plasticGray }));
    [[-0.24, 0.90], [0.24, 0.90], [-0.24, 0.17], [0.24, 0.17], [-0.24, -0.55], [0.24, -0.55]].forEach(([x, z]) => { c.push({ g: G.at(G.cyl(0.012, 0.012, 0.004, 14, 'y'), [x, 0.138, z]), m: M.plasticGray }); c.push({ g: G.at(G.hex(0.009, 0.004, 'y'), [x, 0.135, z]), m: M.zinc }); });
    P.tray_C = G.mergeMats(c);
  }
  // --- soportes de motor (no removables en el grafo; se retiran junto al subchasis)
  {
    const it = [];
    sides.forEach((s) => {
      it.push({ g: G.at(G.cyl(0.040, 0.040, 0.060, 22, 'x'), [s * 0.185, 0.470, 1.36]), m: M.rubber });
      it.push({ g: G.at(G.cyl(0.020, 0.020, 0.080, 14, 'x'), [s * 0.185, 0.470, 1.36]), m: M.steel });
      it.push({ g: G.beam([s * 0.140, 0.50, 1.36], [s * 0.185, 0.47, 1.36], 0.070, 0.070), m: M.aluDark });
      it.push({ g: G.beam([s * 0.215, 0.440, 1.36], [s * 0.280, 0.300, 1.36], 0.060, 0.080), m: M.coatedMetal });
      it.push({ g: G.at(G.hex(0.020, 0.010, 'x'), [s * 0.228, 0.470, 1.36]), m: M.zinc });
    });
    P.engine_mounts = G.mergeMats(it);
  }
  return P;
}
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

// ------------------------------------------------------------------ definicion de piezas y dependencias de desmontaje
/** after = piezas que hay que quitar ANTES (las que van encima o la sujetan) */
export const UNDER_DEFS = (() => {
  const D = {}; const def = (id, name, after, dir, ex, mass, d = 0.30) => { D[id] = { name, after, dir, ex, mass, dist: d }; };
  [[1, 'izq.', 'L'], [-1, 'der.', 'R']].forEach(([s, lab, S]) => {
    def('lca_F' + S, `Brazo inferior delantero ${lab}`, [], [s * 0.7, -0.5, 0], [s * 0.45, -0.20, 0.0], 3.4);
    def('strut_F' + S, `Amortiguador + resorte MacPherson ${lab}`, ['endlink_F' + S], [s * 0.2, 1, 0], [s * 0.25, 0.60, 0.1], 7.8, 0.45);
    def('endlink_F' + S, `Bieleta del estabilizador ${lab}`, [], [s * 0.6, 0.2, 0.3], [s * 0.35, 0.10, 0.25], 0.4);
    def('tierod_F' + S, `Terminal de direccion ${lab}`, [], [s * 0.6, 0, 0.5], [s * 0.35, 0.0, 0.35], 0.9);
    def('axle_R' + S, `Semieje trasero ${lab} (junta homocinetica)`, [], [s * 1, 0, 0], [s * 0.55, 0.05, 0], 6.2, 0.50);
    def('ucl_R' + S, `Brazo superior de camber ${lab}`, [], [s * 0.8, 0.4, 0], [s * 0.45, 0.35, -0.05], 1.5);
    def('lfl_R' + S, `Brazo inferior delantero trasero ${lab}`, ['shock_R' + S], [s * 0.8, -0.5, 0.2], [s * 0.45, -0.25, 0.25], 2.2);
    def('lrl_R' + S, `Brazo inferior trasero ${lab} (asiento del resorte)`, ['spring_R' + S], [s * 0.8, -0.5, -0.2], [s * 0.45, -0.25, -0.30], 3.0);
    def('tol_R' + S, `Barra de convergencia ${lab}`, [], [s * 0.8, 0, -0.5], [s * 0.45, 0.05, -0.40], 1.1);
    def('trl_R' + S, `Brazo de empuje ${lab}`, [], [s * 0.4, 0.2, 0.9], [s * 0.35, 0.15, 0.45], 2.3);
    def('spring_R' + S, `Resorte helicoidal trasero ${lab}`, [], [0, 1, 0], [s * 0.15, 0.55, -0.10], 2.6, 0.40);
    def('shock_R' + S, `Amortiguador trasero ${lab}`, [], [0, 1, 0.1], [s * 0.20, 0.55, 0.15], 3.0, 0.40);
  });
  def('sway_F', 'Barra estabilizadora delantera', ['endlink_FL', 'endlink_FR'], [0, -1, 0], [0, -0.35, 0.15], 4.8);
  def('rack', 'Cremallera de direccion', ['tierod_FL', 'tierod_FR'], [0, -0.3, 1], [0, -0.05, 0.55], 7.5, 0.35);
  def('subframe_F', 'Subchasis delantero', ['lca_FL', 'lca_FR', 'sway_F', 'rack'], [0, -1, 0], [0, -0.55, 0.3], 24.0, 0.45);
  def('trans_xmember', 'Travesano de la transmision', [], [0, -1, 0], [0, -0.45, 0.1], 4.0);
  def('driveshaft', 'Flecha cardan (2 piezas, 3 juntas)', [], [0, -1, 0], [0, -0.40, 0], 11.0, 0.40);
  def('trans', 'Transmision automatica 8L45', ['driveshaft', 'trans_xmember'], [0, -1, 0.1], [0, -0.30, 0.55], 87.0, 0.50);
  def('diff', 'Diferencial trasero con LSD', ['driveshaft', 'axle_RL', 'axle_RR', 'exh_mid'], [0, -1, 0.1], [0, -0.30, -0.55], 38.0, 0.45);
  def('subframe_R', 'Subchasis trasero', ['diff', 'ucl_RL', 'ucl_RR', 'lfl_RL', 'lfl_RR', 'lrl_RL', 'lrl_RR', 'tol_RL', 'tol_RR'], [0, -1, 0], [0, -0.60, -0.40], 28.0, 0.45);
  def('exh_heatshield', 'Protector termico del catalizador', [], [0, 0.6, 0], [0, 0.35, 0.2], 0.6);
  def('exh_cat', 'Catalizador', ['exh_mid', 'exh_heatshield'], [0, -1, 0], [-0.25, -0.30, 0.35], 6.0);
  def('exh_mid', 'Tubo intermedio, resonador y ramales', ['exh_muff_L', 'exh_muff_R'], [0, -1, 0], [0, -0.30, -0.20], 8.5, 0.40);
  def('exh_muff_L', 'Silenciador izq. con punta cromada', [], [0, -0.4, -1], [0.30, -0.15, -0.60], 5.5, 0.40);
  def('exh_muff_R', 'Silenciador der. con punta cromada', [], [0, -0.4, -1], [-0.30, -0.15, -0.60], 5.5, 0.40);
  def('fuel_tank', 'Tanque de combustible (72 L)', ['tank_strap_F', 'tank_strap_R'], [0, -1, 0], [0, -0.45, -0.35], 12.0, 0.45);
  def('tank_strap_F', 'Correas del tanque (delanteras)', [], [0, -1, 0], [0, -0.25, -0.15], 0.8);
  def('tank_strap_R', 'Correas del tanque (traseras)', [], [0, -1, 0], [0, -0.25, -0.45], 0.8);
  def('tray_F', 'Proteccion aerodinamica delantera', [], [0, -1, 0.3], [0, -0.60, 0.50], 2.5, 0.40);
  def('tray_C', 'Proteccion aerodinamica central', [], [0, -1, 0], [0, -0.60, 0.0], 3.0, 0.40);
  return D;
})();
/** pieza -> esquina de rueda a cuyo nudillo/maza esta sujeta */
const ATTACH = { lca_FL: 'FL', strut_FL: 'FL', tierod_FL: 'FL', lca_FR: 'FR', strut_FR: 'FR', tierod_FR: 'FR',
  axle_RL: 'RL', ucl_RL: 'RL', lfl_RL: 'RL', lrl_RL: 'RL', tol_RL: 'RL', trl_RL: 'RL', axle_RR: 'RR', ucl_RR: 'RR', lfl_RR: 'RR', lrl_RR: 'RR', tol_RR: 'RR', trl_RR: 'RR' };

// ------------------------------------------------------------------ sistema de bajos
export class UnderSystem {
  /** reg: PartRegistry · opts: { wheels: WheelSystem, finalDrive } */
  constructor(reg, opts = {}) {
    this.reg = reg; this.A = reg.A; this.M = reg.mats; this.wheels = opts.wheels || null; this.finalDrive = opts.finalDrive ?? 3.27;
    this.graph = new DisassemblyGraph(UNDER_DEFS); this.anims = []; this.dsAngle = 0; this.axleAngle = { RL: 0, RR: 0 }; this.stack = []; this.meshById = {};
    this._build();
    if (this.wheels) {
      const prevRemove = this.wheels.extraBlockers, prevInstall = this.wheels.extraInstallBlockers;
      this.wheels.extraBlockers = (c, key) => (key === 'knuckle' ? this.knuckleBlockers(c) : []).concat(prevRemove ? prevRemove(c, key) : []);
      this.wheels.extraInstallBlockers = (c, key) => (key === 'hub' && c[0] === 'R' && this.graph.removed.has('axle_' + c) ? ['Semieje ' + (c === 'RL' ? 'izq.' : 'der.')] : []).concat(prevInstall ? prevInstall(c, key) : []);
    }
  }
  _build() {
    const reg = this.reg, M = this.M, sys = reg.system('under');
    const P = buildUnderParts(M); buildUnderParts2(M, P); this.P = P;
    const add = (id, geo, parent = sys, suffix = '', extra = {}) => {
      const d = UNDER_DEFS[id]; const dn = Math.hypot(...d.dir) || 1;
      const m = reg.add({ id: `under_${id}${suffix}`, partId: id, nameEs: d.name, nameEn: `Under_${id}`, system: 'under', group: 'Chassis', geo, parent, explode: d.ex,
        desc: `${d.name} - ${d.mass} kg. Doble clic para desmontar (si no hay piezas que la sujeten).`, extra: { removeDir: d.dir.map((x) => x / dn), removeDist: d.dist, ...extra } });
      (this.meshById[id] = this.meshById[id] || []).push(m); return m;
    };
    this.add = add;
    // estaticas con colocacion horneada (a -> b)
    ['strut_FL', 'strut_FR', 'endlink_FL', 'endlink_FR', 'ucl_RL', 'ucl_RR', 'lfl_RL', 'lfl_RR', 'lrl_RL', 'lrl_RR', 'tol_RL', 'tol_RR', 'trl_RL', 'trl_RR', 'spring_RL', 'spring_RR', 'shock_RL', 'shock_RR'].forEach((id) => { const o = P[id]; placeY(o.geometry, o.a, o.b); add(id, o); });
    ['subframe_F', 'lca_FL', 'lca_FR', 'sway_F', 'rack', 'trans', 'trans_xmember', 'diff', 'subframe_R', 'exh_heatshield', 'exh_cat', 'exh_mid', 'exh_muff_L', 'exh_muff_R', 'fuel_tank', 'tank_strap_F', 'tank_strap_R', 'tray_F', 'tray_C'].forEach((id) => add(id, P[id]));
    // soportes de motor (fijos)
    this.mounts = reg.add({ id: 'under_engine_mounts', partId: 'engine_mounts', nameEs: 'Soportes del motor', nameEn: 'Engine mounts', system: 'under', group: 'Chassis', geo: P.engine_mounts, explode: [0, -0.2, 0], desc: 'Soportes de hule del motor al subchasis.', extra: { fixed: true } });
    // flecha cardan: grupo orientado de A a B, malla giratoria + soporte central fijo
    const dir = V(...DS_B).sub(V(...DS_A)).normalize(), q = new B3.Quaternion().setFromUnitVectors(V(0, 0, 1), dir);
    const dsG = new B3.Group(); dsG.name = 'DriveshaftPivot'; dsG.position.set(...DS_A); dsG.quaternion.copy(q); sys.add(dsG); this.dsGroup = dsG;
    this.dsMesh = add('driveshaft', P.driveshaft, dsG, '_shaft');
    const carG = new B3.Group(); carG.position.copy(V(...DS_A).addScaledVector(dir, DS_L1 - 0.070)); carG.quaternion.copy(q); sys.add(carG);
    add('driveshaft', P.driveshaft_carrier, carG, '_carrier');
    // semiejes: grupos orientados con +Y a lo largo del eje
    this.axleMesh = {};
    [['RL', 'axle_RL', 1], ['RR', 'axle_RR', -1]].forEach(([c, id, s]) => {
      const o = P[id]; const g = new B3.Group(); g.position.set(...o.a); g.quaternion.setFromUnitVectors(V(0, 1, 0), V(...o.b).sub(V(...o.a)).normalize()); sys.add(g);
      this.axleMesh[c] = add(id, o, g);
    });
    // terminales de direccion: grupo dinamico por lado
    this.tie = {};
    [['FL', 'tierod_FL', 1], ['FR', 'tierod_FR', -1]].forEach(([c, id, s]) => {
      const o = P[id]; const g = new B3.Group(); g.position.set(...o.a); sys.add(g); const m = add(id, o, g);
      this.tie[c] = { g, mesh: m, a: o.a.slice(), L: o.L, s, outerLocal: V(-s * 0.1025, -0.05, 0.122) };
    });
    this._tmp = { v: V(0, 0, 0), w: V(0, 0, 0), q: new B3.Quaternion() };
  }

  // ------------------------------------------------------------ dependencias
  knuckleBlockers(c) { return Object.keys(ATTACH).filter((id) => ATTACH[id] === c && !this.graph.removed.has(id)).map((id) => UNDER_DEFS[id].name); }
  _crossRemove(id) {
    if (this.wheels && id.startsWith('axle_R')) { const c = id.slice(5); if (!this.wheels.corners[c].graph.removed.has('hub')) return [`Maza y esparragos (${c})`]; }
    return [];
  }
  _crossInstall(id) {
    const c = ATTACH[id]; if (c && this.wheels && this.wheels.corners[c].graph.removed.has('knuckle')) return [`Nudillo (${c})`];
    return [];
  }
  canRemove(id) { return this.graph.canRemove(id) && this._crossRemove(id).length === 0; }
  remove(id) {
    const cross = this._crossRemove(id);
    if (cross.length) { notify(`Bloqueo mecanico: para quitar [${UNDER_DEFS[id].name}] primero: ${cross.join(', ')}`, 'warn'); return { ok: false, blockers: cross }; }
    const r = this.graph.remove(id);
    if (!r.ok) { notify(`Bloqueo mecanico: para quitar [${UNDER_DEFS[id].name}] primero desmonta: ${r.blockers.map((b) => UNDER_DEFS[b].name).join(', ')}`, 'warn'); return r; }
    this._slide(id, false); this.stack.push(id); return r;
  }
  install(id) {
    const cross = this._crossInstall(id);
    if (cross.length) { notify(`No se puede instalar [${UNDER_DEFS[id].name}]: primero instala ${cross.join(', ')}`, 'warn'); return { ok: false, reason: cross.join(', ') }; }
    const r = this.graph.install(id);
    if (!r.ok) { notify(`No se puede instalar [${UNDER_DEFS[id].name}]: ${r.reason}`, 'warn'); return r; }
    this._slide(id, true); const i = this.stack.lastIndexOf(id); if (i >= 0) this.stack.splice(i, 1); return r;
  }
  toggleMesh(mesh) {
    const id = mesh.userData.partId; const d = UNDER_DEFS[id]; if (!d) return false;
    if (this.graph.removed.has(id)) { const r = this.install(id); if (r.ok) notify(`${d.name} instalada`, 'ok'); }
    else { const r = this.remove(id); if (r.ok) notify(`${d.name} retirada`, 'ok'); }
    return true;
  }
  undoLast() { const id = this.stack[this.stack.length - 1]; return id ? this.install(id).ok : false; }
  reinstallAll() {
    const order = Object.keys(UNDER_DEFS).filter((k) => this.graph.removed.has(k));
    let guard = 0; while (order.length && guard++ < 200) { for (let i = order.length - 1; i >= 0; i--) { const id = order[i]; if (this.graph.install(id).ok) { order.splice(i, 1); this._reset(id); } } }
    this.stack.length = 0;
  }
  _reset(id) { const A = this.A; (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; m.position.copy(u.basePos).addScaledVector(u.explodeVector, A.explosionRatio || 0); }); this.anims = this.anims.filter((a) => a.m.userData.partId !== id); }
  _slide(id, installing) {
    (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; this.anims.push({ m, t: 0, dur: 0.42, dir: u.removeDir, dist: u.removeDist, install: installing }); });
  }
  effects() {
    const R = this.graph.removed, mass = [...R].reduce((a, id) => a + UNDER_DEFS[id].mass, 0);
    return {
      noDrive: R.has('trans') || R.has('driveshaft') || R.has('diff'),
      axleMissing: { RL: R.has('axle_RL'), RR: R.has('axle_RR') },
      steerLost: { FL: R.has('tierod_FL') || R.has('rack'), FR: R.has('tierod_FR') || R.has('rack') },
      strutMissing: { FL: R.has('strut_FL'), FR: R.has('strut_FR') }, shockMissing: { RL: R.has('shock_RL'), RR: R.has('shock_RR') },
      exhaustOpen: R.has('exh_cat') || R.has('exh_mid') || R.has('exh_muff_L') || R.has('exh_muff_R'), catMissing: R.has('exh_cat'),
      fuelTankMissing: R.has('fuel_tank'), removed: R.size, removedMass_kg: mass,
    };
  }

  // ------------------------------------------------------------ cuadro a cuadro
  update(dt, veh) {
    const A = this.A, w = veh ? veh.s.w : [0, 0, 0, 0], R = this.graph.removed, wl = this.wheels;
    // flecha cardan: gira con la rueda trasera x relacion final (limitada para evitar el efecto estroboscopico)
    const wDs = 0.5 * (w[2] + w[3]) * this.finalDrive, vis = Math.sign(wDs) * Math.min(Math.abs(wDs), 30);
    this.dsAngle = (this.dsAngle + vis * dt) % TWO_PI; this.dsMesh.rotation.z = this.dsAngle;
    // semiejes: igual que la rueda
    ['RL', 'RR'].forEach((c, k) => { const s = k === 0 ? 1 : -1, ang = wl ? wl.corners[c].angle : (this.axleAngle[c] = (this.axleAngle[c] + w[2 + k] * dt) % TWO_PI); this.axleMesh[c].rotation.y = s * ang; });
    // direccion: la cremallera se desplaza 0.122*sen(delta); los terminales siguen al nudillo
    const dL = wl ? wl.corners.FL.pivot.rotation.y : (veh ? veh.s.delta : 0), dR = wl ? wl.corners.FR.pivot.rotation.y : dL;
    const shift = R.has('rack') ? 0 : 0.122 * Math.sin(0.5 * (dL + dR)), T = this._tmp;
    ['FL', 'FR'].forEach((c) => {
      const t = this.tie[c], inner = V(t.a[0] + shift, t.a[1], t.a[2]);
      let outer;
      if (wl && !wl.corners[c].graph.removed.has('knuckle')) { const pv = wl.corners[c].pivot; pv.updateMatrixWorld(true); outer = T.w.copy(t.outerLocal); pv.localToWorld(outer); }
      else outer = T.w.set(t.s * 0.7075, 0.301, ZF + 0.122);
      const d = T.v.copy(outer).sub(inner), Ld = d.length();
      t.g.position.copy(inner); T.q.setFromUnitVectors(V(0, 1, 0), d.normalize()); t.g.quaternion.copy(T.q); t.g.scale.set(1, Ld / t.L, 1);
    });
    // deslizamiento al quitar/instalar
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; const k = clamp(a.t / a.dur, 0, 1), e = k * k * (3 - 2 * k), f = a.install ? 1 - e : e, u = a.m.userData, b = u.basePos, ex = u.explodeVector, r = A.explosionRatio || 0, off = f * a.dist;
      a.m.position.set(b.x + ex.x * r + a.dir[0] * off, b.y + ex.y * r + a.dir[1] * off, b.z + ex.z * r + a.dir[2] * off);
      if (k >= 1) { if (!a.install) a.m.visible = false; else a.m.position.set(b.x + ex.x * r, b.y + ex.y * r, b.z + ex.z * r); this.anims.splice(i, 1); }
    }
  }
}

// ------------------------------------------------------------------ retirar del GLB lo que reemplazamos
const UNDER_RULES = [
  (c) => { const ax = Math.abs(c.center[0]); if (ax < 0.40 || ax > 0.75 || c.center[1] < 0.15 || c.center[1] > 0.60 || c.size[0] > 0.4 || c.size[2] > 0.5) return false; return Math.abs(c.center[2] - 1.48) < 0.3 || Math.abs(c.center[2] + 1.336) < 0.3; },   // brazos, amortiguador, rotulas, disco y soporte de cada esquina
  (c) => Math.abs(c.center[0]) > 0.25 && Math.abs(c.center[0]) < 0.45 && c.center[1] < 0.40 && c.center[2] < -1.45 && c.center[2] > -2.25 && c.size[0] < 0.6 && c.size[2] > 0.5,                                  // silenciadores traseros
];
export function maskGlbUnder(AppState) {
  let n = 0;
  AppState.meshes.filter((m) => /chassis_details/i.test(m.name) && !m.userData.parts3d && m.geometry).forEach((m) => {
    if (m.userData._underMasked) { setGlbMaskActive(m, true); return; }
    const info = glbComponents(m); n += maskGlbComponents(m, (c) => UNDER_RULES.some((r) => r(c)), info).removed; m.userData._underMasked = true;
  });
  return n;
}
