// =====================================================================================
// camaro_engine_3d.mjs - Motor GM Ecotec LTG 2.0L turbo (L4 longitudinal) en 3D, 36 piezas
//   Cada id de LTG_PARTS (camaro_engine_ltg.mjs) tiene su(s) B3.Mesh con la misma id; EngineAssembly.removed
//   decide qué piezas se ven.  Animación: cigüeñal, 4 bielas/pistones (cinemática real), 2 árboles de levas a
//   media velocidad con fasadores, cadena de distribución (instanciada), banda serpentina con costillas,
//   poleas, turbo (rueda del compresor) y válvulas ocultas.
// Marco: mundo del visor. Eje del cigüeñal: X=0, Y=0.45, Z de 1.16 (cara trasera del bloque) a 1.56 (frente).
// Cilindro #1 al FRENTE (+Z).  Admisión (múltiple, acelerador, riel) en +X; escape integrado + turbo en -X.
// Dimensiones: 86 x 86 mm (LTG_FACTS), biela 145 mm (estimación), banco de cilindros 95 mm.
// =====================================================================================
/* global B3 */
import { G, hullOfCircles, bandAlong, polyAt, canvasTexture, notify, clamp, glbComponents, maskGlbComponents, setGlbMaskActive } from './camaro_parts_common.mjs';
import { LTG_PARTS } from './camaro_engine_ltg.mjs';
import { labelMaterial, drawBowtie } from './camaro_geo_extra.mjs';

const TWO_PI = Math.PI * 2, PI = Math.PI;
export const ENG = {
  CY: 0.45, ZB0: 1.16, ZB1: 1.56, DECK: 0.66, HEAD_TOP: 0.795, VC_TOP: 0.840, COVER_Y: 0.895,
  Z: [1.5025, 1.4075, 1.3125, 1.2175],         // centros de cilindro #1..#4 (frente -> atrás)
  stroke: 0.086, bore: 0.086, rod: 0.145, compH: 0.021, pitch: 0.095,
  MAIN_Z: [1.17, 1.265, 1.36, 1.455, 1.55],
};
const CAM_Y = 0.745, CAM_X = 0.045;

// ------------------------------------------------------------------ utilidades de forma
/** placa extruida hacia +Y con contorno rectangular redondeado y agujeros circulares en el plano XZ del mundo */
function plateXZ(x0, x1, z0, z1, y0, h, o = {}) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sh = G.rrect(x1 - x0, z1 - z0, o.r ?? 0.01);
  (o.holes || []).forEach(([hx, hz, hr]) => { const p = new B3.Path(); p.absarc(hx - cx, -(hz - cz), hr, 0, TWO_PI, true); sh.holes.push(p); });
  const b = o.bevel || 0;
  const g = G.extrude(sh, h, { bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-PI / 2); g.translate(cx, y0, cz); return g;
}
/** marco hueco (anillo) rectangular en el plano XZ, de y0 a y0+h, con espesor de pared 'wall' */
function ringXZ(x0, x1, z0, z1, y0, h, wall, r = 0.012) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sh = G.rrect(x1 - x0, z1 - z0, r);
  const hole = G.rrect(x1 - x0 - 2 * wall, z1 - z0 - 2 * wall, Math.max(0.002, r - wall)); const p = new B3.Path(hole.getPoints(6)); sh.holes.push(p);
  const g = G.extrude(sh, h, { curveSegments: 8 }); g.rotateX(-PI / 2); g.translate(cx, y0, cz); return g;
}
/** engranaje / catarina con 'teeth' dientes (extruida en Z, eje en Z, desde z0) */
function gearGeo(r, teeth, depth, z0 = 0, hole = 0.008) {
  const s = new B3.Shape(), n = teeth * 2;
  for (let i = 0; i < n; i++) { const a = (i / n) * TWO_PI, rr = i % 2 ? r * 0.89 : r; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
  s.closePath(); if (hole) { const h = new B3.Path(); h.absarc(0, 0, hole, 0, TWO_PI, true); s.holes.push(h); }
  const g = G.extrude(s, depth, { curveSegments: 4 }); g.translate(0, 0, z0); return g;
}
const hexBoltZ = (x, y, z, af = 0.010, h = 0.005) => G.at(G.hex(af, h, 'z'), [x, y, z]);                  // cabeza hex con eje Z
const hexBoltY = (x, y, z, af = 0.010, h = 0.005) => G.at(G.hex(af, h, 'y'), [x, y + h / 2, z]);          // cabeza hex sobre una cara horizontal (hacia +Y)
const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

// ------------------------------------------------------------------ constructores por pieza (coordenadas de mundo)
export function buildEnginePartGeometries(M) {
  const P = {}; const Z = ENG.Z, CY = ENG.CY;
  const blockOutlineHoles = () => { const h = []; Z.forEach((z) => h.push([0, z, ENG.bore / 2])); [-1, 1].forEach((s) => lin(1.17, 1.55, 5).forEach((z) => h.push([s * 0.078, z, 0.0058]))); return h; };

  // 1) BLOQUE ------------------------------------------------------------------------------------------------
  {
    const it = [];
    it.push({ g: plateXZ(-0.105, 0.105, ENG.ZB0, ENG.ZB1, 0.54, ENG.DECK - 0.54, { r: 0.012, holes: blockOutlineHoles() }), m: M.aluCast });       // cubierta con 4 camisas y 10 agujeros de pernos
    it.push({ g: ringXZ(-0.120, 0.120, ENG.ZB0, ENG.ZB1, 0.34, 0.20, 0.022, 0.014), m: M.aluCast });                                               // faldon del carter (hueco: se ve el cigueñal sin carter)
    ENG.MAIN_Z.forEach((z) => {                                                                                                                       // bulkheads de bancada con orificio para el muñon
      const sh = new B3.Shape([[-0.098, 0.34], [0.098, 0.34], [0.098, 0.56], [-0.098, 0.56]].map((q) => new B3.Vector2(q[0], q[1]))); const h = new B3.Path(); h.absarc(0, CY, 0.031, 0, TWO_PI, true); sh.holes.push(h);
      it.push({ g: G.at(G.extrude(sh, 0.016, { curveSegments: 20 }), [0, 0, z - 0.008]), m: M.aluCast });
    });
    // tapas de bancada con 2 pernos cada una (visibles al quitar el cárter)
    ENG.MAIN_Z.forEach((z) => {
      it.push({ g: G.at(G.box(0.176, 0.016, 0.022), [0, 0.332, z]), m: M.steelDark });
      [-1, 1].forEach((s) => it.push({ g: hexBoltY(s * 0.065, 0.324, z, 0.014, 0.008), m: M.zinc }));
    });
    // costillas laterales, bosses de soporte de motor, pad del arranque y filtro de aceite
    [-1, 1].forEach((s) => {
      lin(1.215, 1.505, 4).forEach((z) => it.push({ g: G.at(G.box(0.010, 0.17, 0.012), [s * 0.1255, 0.43, z + 0.0475]), m: M.aluCast }));
      it.push({ g: G.at(G.cyl(0.030, 0.030, 0.026, 20, 'x'), [s * 0.133, 0.50, 1.36]), m: M.aluDark });
      it.push({ g: G.at(G.cyl(0.012, 0.012, 0.030, 12, 'x'), [s * 0.135, 0.50, 1.36]), m: M.zinc });
    });
    it.push({ g: G.at(G.box(0.040, 0.075, 0.100), [-0.136, 0.40, 1.205]), m: M.aluDark });                                                       // pad del arranque
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.030, 24, 'x'), [-0.137, 0.465, 1.37]), m: M.aluDark });                                              // base del filtro
    it.push({ g: G.at(G.cyl(0.075, 0.075, 0.012, 32, 'z'), [0, CY, 1.154]), m: M.aluDark });                                                       // carcasa del sello trasero
    // brida de campana: 8 pernos M10 alrededor
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TWO_PI + 0.2; it.push({ g: hexBoltZ(Math.cos(a) * 0.115, CY + Math.sin(a) * 0.115 * 0.9 - 0.02, ENG.ZB0 - 0.002, 0.016, 0.008), m: M.zinc }); }
    P.block = G.mergeMats(it);
  }

  // 2) CIGÜEÑAL (se gira alrededor de su eje; geometría relativa a (0,CY)) --------------------------------------
  {
    const it = [], rc = 0.043, th = [0, PI, PI, 0];
    ENG.MAIN_Z.forEach((z, i) => it.push({ g: G.at(G.cyl(0.026, 0.026, i === 0 ? 0.030 : 0.024, 24, 'z'), [0, 0, z]), m: M.steel }));
    Z.forEach((z, k) => {
      const a = th[k], px = Math.sin(a) * rc, py = Math.cos(a) * rc;
      it.push({ g: G.at(G.cyl(0.0225, 0.0225, 0.026, 20, 'z'), [px, py, z]), m: M.steel });                                                    // muñón de biela
      [-1, 1].forEach((s) => {
        const zw = z + s * 0.0215;
        it.push({ g: G.at(G.box(0.040, rc + 0.020, 0.014), [px / 2 * 0.0, py / 2, zw], [0, 0, -a]), m: M.steelDark });                           // brazo/alma
        it.push({ g: G.at(G.cyl(0.056, 0.056, 0.014, 28, 'z'), [-Math.sin(a) * 0.020, -Math.cos(a) * 0.020, zw]), m: M.steelDark });             // contrapeso
      });
    });
    it.push({ g: G.at(G.cyl(0.046, 0.046, 0.030, 24, 'z'), [0, 0, 1.143]), m: M.steelDark });                                                 // brida trasera del cigüeñal
    it.push({ g: G.at(G.cyl(0.023, 0.023, 0.080, 20, 'z'), [0, 0, 1.585]), m: M.steel });                                                         // punta delantera
    it.push({ g: gearGeo(0.031, 21, 0.007, 1.5665, 0.016), m: M.steelDark });                                                                        // catarina de cadena
    // amortiguador/polea con 6 canales (banda serpentina)
    const pr = [[0.0001, 1.612], [0.062, 1.612], [0.066, 1.616], [0.066, 1.624]]; for (let i = 0; i < 6; i++) { const z = 1.6245 + i * 0.0036; pr.push([0.0640, z], [0.0675, z + 0.0014], [0.0640, z + 0.0028]); } pr.push([0.066, 1.648], [0.064, 1.652], [0.0001, 1.652]);
    it.push({ g: G.lathe(pr, 56, 'z'), m: M.steelDark });
    it.push({ g: G.at(G.cyl(0.058, 0.058, 0.002, 40, 'z'), [0, 0, 1.652]), m: M.rubberSoft });
    it.push({ g: G.at(G.hex(0.024, 0.012, 'z'), [0, 0, 1.659]), m: M.zinc });
    // volante/placa motriz con corona dentada
    it.push({ g: G.at(G.cyl(0.152, 0.152, 0.005, 56, 'z'), [0, 0, 1.128]), m: M.steelDark });
    it.push({ g: gearGeo(0.157, 60, 0.012, 1.118, 0.04), m: M.steel });
    P.crankshaft = G.mergeMats(it);
  }

  // 3) PISTÓN y BIELA (se animan por separado) -------------------------------------------------------------------
  {
    const it = [];
    it.push({ g: G.at(G.cyl(0.0425, 0.0420, 0.055, 32, 'y'), [0, -0.0065, 0]), m: M.aluCast });
    it.push({ g: G.at(G.cyl(0.0390, 0.0390, 0.001, 24, 'y'), [0, 0.0215, 0]), m: M.aluDark });                                                // corona
    [0.012, 0.004, -0.004].forEach((y) => it.push({ g: G.at(G.torus(0.0428, 0.0011, 4, 32, 'y'), [0, y, 0]), m: M.steel }));                       // 3 anillos
    it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.074, 14, 'z'), [0, 0, 0]), m: M.steelDark });                                                           // bulón
    P.piston = G.mergeMats(it);
    const L = ENG.rod, r = [];
    r.push({ g: G.at(G.box(0.017, L - 0.060, 0.010), [0, L / 2 + 0.004, 0]), m: M.steel });
    r.push({ g: G.at(G.box(0.026, L - 0.070, 0.0035), [0, L / 2 + 0.004, 0.0065]), m: M.steel });
    r.push({ g: G.at(G.box(0.026, L - 0.070, 0.0035), [0, L / 2 + 0.004, -0.0065]), m: M.steel });
    r.push({ g: G.at(G.cyl(0.0295, 0.0295, 0.0235, 28, 'z'), [0, 0, 0]), m: M.steelDark });                                                           // cabeza grande
    r.push({ g: G.at(G.cyl(0.0158, 0.0158, 0.022, 18, 'z'), [0, L, 0]), m: M.steel });                                                                 // cabeza chica
    [-1, 1].forEach((s) => r.push({ g: G.at(G.bolt(0.0125, 0.007, 0.018), [s * 0.022, -0.036, 0], [PI, 0, 0]), m: M.zinc }));                          // tornillos de la tapa
    P.rod = G.mergeMats(r);
  }

  // 4) CULATA (con colector de escape integrado) -----------------------------------------------------------------
  {
    const it = [];
    const HP = 0.718;                                                                                                                                  // tope de la losa inferior (bajo los arboles de levas)
    it.push({ g: plateXZ(-0.105, 0.105, ENG.ZB0, ENG.ZB1, ENG.DECK, HP - ENG.DECK, { r: 0.010, bevel: 0.001 }), m: M.aluCast });
    [-1, 1].forEach((sd) => it.push({ g: G.at(G.box(0.036, ENG.HEAD_TOP - HP, ENG.ZB1 - ENG.ZB0), [sd * 0.087, (HP + ENG.HEAD_TOP) / 2, (ENG.ZB0 + ENG.ZB1) / 2]), m: M.aluCast }));   // rieles laterales
    [ENG.ZB0 + 0.0075, ENG.ZB1 - 0.0075].forEach((zz) => it.push({ g: G.at(G.box(0.210, ENG.HEAD_TOP - HP, 0.015), [0, (HP + ENG.HEAD_TOP) / 2, zz]), m: M.aluCast }));   // paredes extremas
    Z.forEach((z) => it.push({ g: G.at(G.cyl(0.0185, 0.0185, ENG.HEAD_TOP - HP, 18, 'y'), [0, (HP + ENG.HEAD_TOP) / 2, z]), m: M.aluCast }));                          // tubos de bujia
    // cámaras de combustión (pentroof) y 16 válvulas vistas desde abajo
    Z.forEach((z) => {
      it.push({ g: G.at(G.cyl(0.0425, 0.038, 0.004, 28, 'y'), [0, ENG.DECK - 0.0015, z]), m: M.aluDark });
      [[0.028, -0.0215, 0.0125, M.steel], [0.028, 0.0215, 0.0125, M.steel], [-0.028, -0.0215, 0.0105, M.stainless], [-0.028, 0.0215, 0.0105, M.stainless]].forEach(([vx, dz, vr, mm]) => {
        it.push({ g: G.at(G.cyl(vr * 0.22, vr, 0.003, 14, 'y'), [vx, ENG.DECK - 0.0035, z + dz]), m: mm });
      });
      it.push({ g: G.at(G.cyl(0.0075, 0.0075, 0.004, 12, 'y'), [0, ENG.DECK - 0.0035, z]), m: M.rimDark });                                          // pozo de bujía
    });
    // tapas de cojinete de las levas (5 por arbol) con 2 pernos
    [-1, 1].forEach((sd) => ENG.MAIN_Z.forEach((z) => {
      it.push({ g: G.at(G.box(0.036, 0.016, 0.020), [sd * CAM_X, CAM_Y + 0.0125 + 0.008, z]), m: M.aluCast });
      [-1, 1].forEach((q) => it.push({ g: hexBoltY(sd * CAM_X + q * 0.0135, CAM_Y + 0.0125 + 0.016, z, 0.008, 0.0035), m: M.zinc }));
    }));
    // pernos de culata (10, con arandela) en el fondo de pozos
    [-1, 1].forEach((s) => lin(1.17, 1.55, 5).forEach((z) => { it.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.002, 14, 'y'), [s * 0.078, ENG.HEAD_TOP - 0.0005, z]), m: M.steel }); it.push({ g: hexBoltY(s * 0.078, ENG.HEAD_TOP, z, 0.014, 0.007), m: M.zinc }); }));
    // brida de admisión (+X) con 4 lumbreras y brida/colector de escape integrado (-X)
    it.push({ g: G.at(G.box(0.012, 0.062, 0.385), [0.111, 0.72, 1.36]), m: M.aluCast });
    Z.forEach((z) => it.push({ g: G.at(G.box(0.002, 0.034, 0.030), [0.118, 0.72, z]), m: M.rimDark }));
    it.push({ g: G.at(G.box(0.012, 0.062, 0.385), [-0.111, 0.72, 1.36]), m: M.aluCast });
    const A = [Z[0], Z[3]], B = [Z[1], Z[2]];
    [[A, 1.215], [B, 1.332]].forEach(([zs, zc]) => zs.forEach((z) => it.push({ g: G.tube([[-0.114, 0.715, z], [-0.145, 0.700, z], [-0.178, 0.668, (z + zc) / 2], [-0.205, 0.640, zc]], 0.0185, 18, 10), m: M.stainless })));
    [1.215, 1.332].forEach((zc) => it.push({ g: G.at(G.cyl(0.026, 0.026, 0.020, 18, 'x'), [-0.215, 0.640, zc]), m: M.stainless }));
    it.push({ g: G.at(G.box(0.008, 0.070, 0.115), [-0.226, 0.640, 1.274]), m: M.steel });   // brida del turbo
    [[-0.226, 0.612, 1.236], [-0.226, 0.668, 1.236], [-0.226, 0.612, 1.312], [-0.226, 0.668, 1.312]].forEach((p) => it.push({ g: G.at(G.hex(0.013, 0.008, 'x'), [p[0] - 0.006, p[1], p[2]]), m: M.zinc }));
    // taladros del termostato, bosses de bujías y de la bomba de combustible
    it.push({ g: G.at(G.cyl(0.020, 0.020, 0.040, 18, 'z'), [-0.07, 0.775, 1.575]), m: M.aluCast });
    P.cylinder_head = G.mergeMats(it);
  }

  // 5) JUNTA DE CULATA ---------------------------------------------------------------------------------------------
  {
    const it = []; const holes = blockOutlineHoles(); holes.forEach((h) => { if (h[2] > 0.02) h[2] += 0.0017; });
    [[-0.062, 1.25], [0.062, 1.25], [-0.062, 1.47], [0.062, 1.47], [-0.092, 1.36], [0.092, 1.36]].forEach(([x, z]) => holes.push([x, z, 0.0032]));    // pasos de refrigerante y aceite
    it.push({ g: plateXZ(-0.105, 0.105, ENG.ZB0, ENG.ZB1, ENG.DECK - 0.0025, 0.0022, { r: 0.012, holes }), m: M.steelDark });
    Z.forEach((z) => it.push({ g: G.at(G.torus(0.0446, 0.0012, 4, 36, 'y'), [0, ENG.DECK - 0.0003, z]), m: M.stainless }));                         // anillos de fuego
    P.head_gasket = G.mergeMats(it);
  }

  // 6) TAPA DE VÁLVULAS + pozos de bujías -----------------------------------------------------------------------
  {
    const it = [];
    it.push({ g: plateXZ(-0.100, 0.100, 1.168, 1.552, ENG.HEAD_TOP, ENG.VC_TOP - ENG.HEAD_TOP, { r: 0.012, bevel: 0.002 }), m: M.aluDark });
    [-1, 1].forEach((s) => lin(1.185, 1.535, 7).forEach((z) => { it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.002, 14, 'y'), [s * 0.086, ENG.VC_TOP + 0.0045, z]), m: M.steel }); it.push({ g: hexBoltY(s * 0.086, ENG.VC_TOP + 0.0045, z, 0.010, 0.0055), m: M.zinc }); }));
    Z.forEach((z) => { it.push({ g: G.at(G.cyl(0.0185, 0.0185, 0.034, 20, 'y'), [0, ENG.VC_TOP + 0.015, z]), m: M.aluDark }); it.push({ g: G.at(G.cyl(0.0138, 0.0138, 0.003, 20, 'y'), [0, ENG.VC_TOP + 0.0325, z]), m: M.rimDark }); });
    it.push({ g: G.at(G.cyl(0.026, 0.026, 0.010, 24, 'y'), [-0.060, ENG.VC_TOP + 0.003, 1.455]), m: M.aluCast });                                  // boca del tapón de aceite
    [-1, 1].forEach((s) => lin(1.20, 1.52, 4).forEach((z) => it.push({ g: G.at(G.box(0.006, 0.006, 0.034), [s * 0.0475, ENG.VC_TOP + 0.002, z]), m: M.aluCast })));     // nervaduras
    it.push({ g: G.at(G.cyl(0.0075, 0.0075, 0.030, 10, 'x'), [0.113, ENG.VC_TOP - 0.012, 1.19]), m: M.plasticBlack });                            // conexión PCV
    P.valve_cover = G.mergeMats(it);
  }

  // 7) COBERTOR DEL MOTOR (plastico, sobre 4 aisladores de hule; las bobinas quedan debajo)
  {
    const it = [], H = ENG.COVER_Y - ENG.VC_TOP;
    it.push({ g: plateXZ(-0.130, 0.130, 1.18, 1.545, ENG.COVER_Y, 0.012, { r: 0.028, bevel: 0.003 }), m: M.plasticGray });
    { // etiqueta de texto del cobertor (texto de dato real): dato real del motor LTG 2.0 L turbo del Camaro 1LS
      const lab = labelMaterial(512, 210, (c, w, h) => {
        c.fillStyle = '#23262a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8b9199'; c.lineWidth = 5; c.strokeRect(8, 8, w - 16, h - 16);
        c.fillStyle = '#e6e9ee'; c.font = 'bold 84px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('2.0L TURBO', w / 2, 82);
        c.fillStyle = '#aab0b8'; c.font = '34px Arial'; c.fillText('DOHC · 16V · INYECCION DIRECTA', w / 2, 150);
      }, { roughness: 0.5 });
      it.push({ g: G.at(new B3.PlaneGeometry(0.17, 0.0697), [0, ENG.COVER_Y + 0.0123, 1.36], [-PI / 2, 0, 0]), m: lab });
    }
    { // emblema corbatin del motor (placa metalica sobre el cobertor)
      const em = labelMaterial(512, 170, (c, w, h) => { c.fillStyle = '#23262a'; c.fillRect(0, 0, w, h); drawBowtie(c, w / 2, h / 2, 1.2); }, { roughness: 0.35, metalness: 0.5 });
      it.push({ g: G.at(new B3.PlaneGeometry(0.100, 0.0332), [0, ENG.COVER_Y + 0.0126, 1.455], [-PI / 2, 0, 0]), m: em });
    }
    [[-1, 1.20], [1, 1.20], [-1, 1.53], [1, 1.53]].forEach(([sd, z]) => { it.push({ g: G.at(G.cyl(0.011, 0.013, H, 16, 'y'), [sd * 0.060, ENG.VC_TOP + H / 2, z]), m: M.rubber }); it.push({ g: hexBoltY(sd * 0.060, ENG.COVER_Y + 0.0125, z, 0.010, 0.004), m: M.zinc }); });
    P.engine_cover = G.mergeMats(it);
  }
  return P;
}

// ------------------------------------------------------------------ segunda tanda (admisión, turbo, accesorios...)
export function buildEngineParts2(M, P) {
  const Z = ENG.Z, CY = ENG.CY;
  // 8) árboles de levas (2 mallas) --------------------------------------------------------------------------------
  const camGeo = (phase) => {
    const it = [];
    ENG.MAIN_Z.forEach((z) => it.push({ g: G.at(G.cyl(0.0125, 0.0125, 0.018, 18, 'z'), [0, 0, z]), m: M.steel }));
    const lobe = new B3.Shape(); for (let i = 0; i <= 40; i++) { const t = (i / 40) * TWO_PI, d = Math.atan2(Math.sin(t), Math.cos(t)); const r = 0.0125 + 0.0075 * Math.exp(-Math.pow(d / 0.55, 2)); const x = Math.cos(t) * r, y = Math.sin(t) * r; if (i) lobe.lineTo(x, y); else lobe.moveTo(x, y); }
    const order = [0, 2, 3, 1];   // cilindros 1..4 -> posición en el orden de encendido 1-3-4-2
    Z.forEach((z, k) => [-0.021, 0.021].forEach((dz) => { const g = G.extrude(lobe, 0.011, { curveSegments: 4 }); g.translate(0, 0, z + dz - 0.0055); G.at(g, [0, 0, 0], [0, 0, phase + order[k] * (PI / 2)]); it.push({ g, m: M.steelDark }); }));
    it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.030, 14, 'z'), [0, 0, 1.557]), m: M.steel });
    return G.mergeMats(it);
  };
  P.camIn = camGeo(0.3); P.camEx = camGeo(0.3 + PI / 2);

  // 9) fasadores (DCVCP) con catarina ----------------------------------------------------------------------------
  const phaserGeo = () => G.mergeMats([
    { g: G.at(G.cyl(0.0345, 0.0345, 0.022, 28, 'z'), [0, 0, 1.568]), m: M.aluDark },
    { g: gearGeo(0.0385, 24, 0.007, 1.5665, 0.012), m: M.steelDark },
    { g: G.at(G.cyl(0.0105, 0.0105, 0.008, 6, 'z'), [0, 0, 1.582]), m: M.zinc },
    { g: G.at(G.cyl(0.0185, 0.0185, 0.003, 20, 'z'), [0, 0, 1.5815]), m: M.aluCast },
  ]);
  P.phaser = phaserGeo();

  // 10) BOMBA DE VACÍO, 11) BOMBA DE ALTA PRESIÓN ---------------------------------------------------------------
  P.vacuum_pump = G.mergeMats([
    { g: G.at(G.cyl(0.030, 0.030, 0.036, 22, 'z'), [-CAM_X, CAM_Y, 1.142]), m: M.aluCast }, { g: G.at(G.cyl(0.0225, 0.0225, 0.010, 18, 'z'), [-CAM_X, CAM_Y, 1.121]), m: M.aluDark },
    { g: G.at(G.cyl(0.0085, 0.0085, 0.034, 10, 'x'), [-CAM_X - 0.025, CAM_Y + 0.012, 1.140]), m: M.plasticBlack },
    ...[0, 1, 2].map((i) => ({ g: hexBoltZ(-CAM_X + Math.cos(i * 2.094) * 0.026, CAM_Y + Math.sin(i * 2.094) * 0.026, 1.119, 0.009, 0.005), m: M.zinc })),
  ]);
  P.hp_fuel_pump = G.mergeMats([
    { g: G.at(G.cyl(0.027, 0.027, 0.050, 22, 'z'), [CAM_X + 0.012, CAM_Y + 0.018, 1.133]), m: M.aluCast }, { g: G.at(G.cyl(0.020, 0.020, 0.026, 18, 'y'), [CAM_X + 0.012, CAM_Y + 0.045, 1.137]), m: M.plasticBlack },
    { g: G.at(G.box(0.032, 0.020, 0.020), [CAM_X + 0.045, CAM_Y + 0.022, 1.140]), m: M.plasticBlack },
    { g: G.tube([[CAM_X + 0.012, CAM_Y + 0.005, 1.112], [CAM_X + 0.05, CAM_Y - 0.03, 1.12], [0.115, 0.69, 1.19]], 0.0042, 16, 6), m: M.stainless },
  ]);

  // 12) COLECTOR DE ADMISIÓN, 13) CUERPO DE ACELERACIÓN --------------------------------------------------------
  {
    const it = [];
    it.push({ g: G.at(G.cyl(0.050, 0.050, 0.355, 32, 'z'), [0.200, 0.745, 1.36]), m: M.plasticBlack });
    it.push({ g: G.at(G.sphere(0.050, 20, 10), [0.200, 0.745, 1.5375], [0, 0, 0], [1, 1, 0.7]), m: M.plasticBlack });
    it.push({ g: G.at(G.sphere(0.050, 20, 10), [0.200, 0.745, 1.1825], [0, 0, 0], [1, 1, 0.7]), m: M.plasticBlack });
    Z.forEach((z) => it.push({ g: G.tube([[0.190, 0.722, z], [0.150, 0.712, z], [0.123, 0.718, z]], 0.0185, 12, 10), m: M.plasticBlack }));
    it.push({ g: G.at(G.box(0.008, 0.080, 0.390), [0.1215, 0.72, 1.36]), m: M.aluDark });
    [1.18, 1.54].forEach((z) => [0.698, 0.744].forEach((y) => it.push({ g: G.at(G.hex(0.010, 0.006, 'x'), [0.1275, y, z]), m: M.zinc })));
    lin(1.22, 1.50, 3).forEach((z) => it.push({ g: G.beam([0.23, 0.70, z], [0.255, 0.63, z], 0.012, 0.030), m: M.aluDark }));    // soportes
    it.push({ g: G.at(G.box(0.040, 0.030, 0.040), [0.215, 0.795, 1.30]), m: M.plasticGray });                                                         // sensor MAP
    P.intake_manifold = G.mergeMats(it);
    P.throttle_body = G.mergeMats([
      { g: G.at(G.cyl(0.037, 0.037, 0.046, 28, 'z'), [0.200, 0.745, 1.597]), m: M.aluCast }, { g: G.at(G.cyl(0.0295, 0.0295, 0.047, 26, 'z'), [0.200, 0.745, 1.597]), m: M.rimDark },
      { g: G.at(G.cyl(0.0295, 0.0295, 0.003, 24, 'z'), [0.200, 0.745, 1.597], [0.55, 0, 0]), m: M.steel }, { g: G.at(G.box(0.045, 0.045, 0.052), [0.248, 0.745, 1.592]), m: M.plasticBlack },
      { g: G.at(G.cyl(0.0125, 0.0125, 0.020, 12, 'x'), [0.276, 0.745, 1.592]), m: M.plasticBlack },
      ...[[0.17, 0.77], [0.23, 0.77], [0.17, 0.72], [0.23, 0.72]].map(([x, y]) => ({ g: hexBoltZ(x, y, 1.62, 0.010, 0.005), m: M.zinc })),
    ]);
  }

  // 14) RIEL DE COMBUSTIBLE + inyectores directos ---------------------------------------------------------------
  {
    const it = [];
    it.push({ g: G.at(G.cyl(0.0095, 0.0095, 0.36, 14, 'z'), [0.112, 0.688, 1.355]), m: M.stainless });
    Z.forEach((z) => { it.push({ g: G.at(G.cyl(0.0065, 0.0065, 0.062, 12, 'y'), [0.100, 0.665, z], [0, 0, 0.62]), m: M.steelDark }); it.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.020, 12, 'x'), [0.114, 0.698, z]), m: M.plasticBlack }); });
    it.push({ g: G.at(G.cyl(0.013, 0.013, 0.030, 12, 'y'), [0.112, 0.713, 1.20]), m: M.plasticBlack });            // sensor de presión
    [1.18, 1.54].forEach((z) => it.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.006, 12, 'z'), [0.112, 0.688, z]), m: M.zinc }));
    P.fuel_rail_injectors = G.mergeMats(it);
  }

  // 15) BOBINAS (x4), 16) BUJÍAS (x4) -------------------------------------------------------------------------
  {
    const it = [], pl = [];
    Z.forEach((z) => {
      it.push({ g: G.at(G.cyl(0.0158, 0.0158, 0.020, 18, 'y'), [0, ENG.VC_TOP + 0.017, z]), m: M.rubberSoft });                              // bota
      it.push({ g: G.at(G.cyl(0.0112, 0.0112, 0.036, 18, 'y'), [0, ENG.VC_TOP + 0.035, z]), m: M.plasticBlack });                            // cuerpo
      it.push({ g: G.at(G.cyl(0.0125, 0.0125, 0.003, 18, 'y'), [0, ENG.VC_TOP + 0.0545, z]), m: M.plasticBlack });
      it.push({ g: G.at(G.box(0.030, 0.014, 0.020), [0.016, ENG.VC_TOP + 0.043, z]), m: M.plasticBlack });                                    // conector
      pl.push({ g: G.at(G.cyl(0.0082, 0.0082, 0.088, 14, 'y'), [0, 0.7625, z]), m: M.ceramic });                              // aislador
      pl.push({ g: G.at(G.hex(0.016, 0.012, 'y'), [0, 0.724, z]), m: M.zinc });
      pl.push({ g: G.at(G.cyl(0.0032, 0.0032, 0.012, 8, 'y'), [0, 0.812, z]), m: M.brass });
    });
    P.ignition_coils = G.mergeMats(it); P.spark_plugs = G.mergeMats(pl);
  }

  // 17) TAPÓN DE ACEITE, 18) VARILLA DE NIVEL ----------------------------------------------------------------
  {
    const it = [{ g: G.at(G.cyl(0.0235, 0.0235, 0.014, 28, 'y'), [-0.060, ENG.VC_TOP + 0.014, 1.455]), m: M.plasticBlack }, { g: G.at(G.torus(0.0235, 0.0016, 5, 28, 'y'), [-0.060, ENG.VC_TOP + 0.0215, 1.455]), m: M.rubber }, { g: G.at(G.cyl(0.0125, 0.0125, 0.004, 20, 'y'), [-0.060, ENG.VC_TOP + 0.0215, 1.455]), m: M.plasticYellow }];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TWO_PI; it.push({ g: G.at(G.box(0.003, 0.012, 0.003), [-0.060 + Math.cos(a) * 0.0245, ENG.VC_TOP + 0.014, 1.455 + Math.sin(a) * 0.0245]), m: M.plasticBlack }); }
    P.oil_cap = G.mergeMats(it);
    P.dipstick = G.mergeMats([
      { g: G.tube([[0.128, 0.668, 1.265], [0.128, 0.62, 1.265], [0.127, 0.50, 1.265], [0.112, 0.37, 1.265]], 0.0046, 20, 6), m: M.steel },
      { g: G.tube([[0.128, 0.668, 1.265], [0.128, 0.675, 1.265]], 0.0072, 4, 8), m: M.plasticYellow }, { g: G.at(G.torus(0.0125, 0.0028, 6, 18, 'y'), [0.128, 0.680, 1.2775]), m: M.plasticYellow },
    ]);
  }

  // 19) TURBO twin-scroll, 20) WASTEGATE, 21) BYPASS ------------------------------------------------------------
  {
    const TX = -0.265, TY = 0.640, TZt = 1.285, TZc = 1.420, it = [];
    // turbina: dos volutas (twin-scroll) como toros achatados + carcasa
    it.push({ g: G.at(G.torus(0.045, 0.030, 14, 36, 'z'), [TX, TY, TZt + 0.016], [0, 0, 0], [1, 1, 0.9]), m: M.stainless });
    it.push({ g: G.at(G.torus(0.045, 0.030, 14, 36, 'z'), [TX, TY, TZt - 0.016], [0, 0, 0], [1, 1, 0.9]), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.040, 0.034, 0.030, 24, 'z'), [TX, TY, TZt - 0.040]), m: M.stainless });
    it.push({ g: G.at(G.cyl(0.0305, 0.0305, 0.020, 24, 'z'), [TX, TY, TZt - 0.062]), m: M.stainless });                                              // salida de escape
    it.push({ g: G.at(G.box(0.018, 0.070, 0.115), [TX + 0.0385, TY, TZt]), m: M.stainless });                                                        // brida de admisión de turbina
    // cuerpo central (cartucho, aceite y refrigerante)
    it.push({ g: G.at(G.cyl(0.032, 0.032, 0.056, 24, 'z'), [TX, TY, (TZt + TZc) / 2]), m: M.aluCast });
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.006, 24, 'z'), [TX, TY, TZt + 0.025]), m: M.steelDark });
    it.push({ g: G.tube([[TX - 0.004, TY + 0.030, 1.34], [TX - 0.02, TY + 0.075, 1.34], [-0.12, 0.76, 1.37]], 0.0042, 18, 6), m: M.steel });               // línea de aceite
    it.push({ g: G.tube([[TX + 0.012, TY - 0.030, 1.34], [TX + 0.04, TY - 0.07, 1.34], [-0.10, 0.45, 1.34]], 0.0042, 18, 6), m: M.steel });
    // compresor: voluta de aluminio con rueda visible
    it.push({ g: G.at(G.torus(0.045, 0.034, 12, 36, 'z'), [TX, TY, TZc + 0.004]), m: M.aluCast });
    it.push({ g: G.at(G.cyl(0.036, 0.040, 0.034, 28, 'z'), [TX, TY, TZc + 0.040]), m: M.aluCast });
    it.push({ g: G.tube([[TX + 0.040, TY + 0.040, TZc - 0.002], [TX + 0.075, TY + 0.075, TZc - 0.002], [TX + 0.060, TY + 0.115, TZc - 0.02]], 0.0215, 18, 12), m: M.aluCast });  // descarga
    P.turbo = G.mergeMats(it);
    P.turbo_wheel = G.mergeMats([{ g: G.at(G.cyl(0.0305, 0.012, 0.0145, 22, 'z'), [0, 0, 0]), m: M.alu }, ...Array.from({ length: 10 }, (_, i) => ({ g: G.at(G.box(0.0285, 0.0012, 0.013), [Math.cos((i / 10) * TWO_PI) * 0.0152, Math.sin((i / 10) * TWO_PI) * 0.0152, 0.0], [0, 0, (i / 10) * TWO_PI + 0.35]), m: M.alu }))]);
    P.turbo_axis = [TX, TY, TZc + 0.052];
    P.wastegate_actuator = G.mergeMats([
      { g: G.at(G.cyl(0.020, 0.020, 0.046, 20, 'z'), [TX - 0.045, TY + 0.048, 1.258]), m: M.plasticBlack }, { g: G.at(G.cyl(0.012, 0.012, 0.018, 14, 'x'), [TX - 0.075, TY + 0.048, 1.258]), m: M.plasticBlack },
      { g: G.rod([TX - 0.045, TY + 0.034, 1.236], [TX - 0.020, TY + 0.014, 1.250], 0.0030, 8), m: M.steel }, { g: G.at(G.box(0.014, 0.008, 0.026), [TX - 0.022, TY + 0.012, 1.256]), m: M.steelDark },
    ]);
    P.bypass_valve = G.mergeMats([
      { g: G.at(G.cyl(0.018, 0.018, 0.040, 18, 'y'), [TX + 0.060, TY + 0.075, TZc + 0.052]), m: M.aluDark }, { g: G.at(G.cyl(0.0125, 0.0125, 0.034, 16, 'y'), [TX + 0.060, TY + 0.112, TZc + 0.052]), m: M.plasticBlack },
      { g: G.at(G.box(0.028, 0.018, 0.020), [TX + 0.060, TY + 0.122, TZc + 0.075]), m: M.plasticBlack },
    ]);
  }

  // 22) DOWNPIPE ----------------------------------------------------------------------------------------------------
  P.exhaust_downpipe = G.mergeMats([
    { g: G.tube([[-0.265, 0.640, 1.228], [-0.262, 0.600, 1.190], [-0.250, 0.520, 1.125], [-0.215, 0.390, 1.050], [-0.170, 0.290, 0.975]], 0.0305, 34, 12), m: M.stainless },
    { g: G.at(G.torus(0.0305, 0.0012, 4, 24, 'z'), [-0.265, 0.640, 1.226]), m: M.stainless },
    { g: G.at(G.box(0.080, 0.075, 0.008), [-0.265, 0.640, 1.2245]), m: M.steel },
    { g: G.at(G.cyl(0.0095, 0.0095, 0.046, 10, 'x'), [-0.215, 0.375, 1.060], [0, 0, 0]), m: M.steelDark },
    { g: G.at(G.cyl(0.0095, 0.0095, 0.012, 10, 'x'), [-0.236, 0.381, 1.063]), m: M.zinc },                                    // sensor O2
    { g: G.at(G.cyl(0.0345, 0.0345, 0.012, 24, 'z'), [-0.166, 0.287, 0.9745], [0.3, 0, 0]), m: M.steel },
  ]);
  return P;
}

// ------------------------------------------------------------------ tercera tanda: distribución y accesorios
export function buildEngineParts3(M, P) {
  const Z = ENG.Z, CY = ENG.CY;
  // 23) cubierta de distribución (hueca): marco perimetral + placa frontal ---------------------------------------
  {
    const outline = [[-0.128, 0.285], [0.128, 0.285], [0.128, 0.505], [0.150, 0.635], [0.128, 0.838], [-0.128, 0.838], [-0.150, 0.635], [-0.128, 0.505]];
    const sh = new B3.Shape(outline.map((p) => new B3.Vector2(p[0], p[1]))), inner = new B3.Path(outline.map((p) => new B3.Vector2(p[0] * 0.90, (p[1] - 0.56) * 0.93 + 0.56)).reverse());
    const frame = new B3.Shape(outline.map((p) => new B3.Vector2(p[0], p[1]))); frame.holes.push(inner);
    const it = [];
    it.push({ g: G.at(G.extrude(frame, 0.040, { curveSegments: 4 }), [0, 0, ENG.ZB1]), m: M.aluCast });
    const plate = new B3.Shape(outline.map((p) => new B3.Vector2(p[0], p[1]))); const sealHole = new B3.Path(); sealHole.absarc(0, CY, 0.036, 0, TWO_PI, true); plate.holes.push(sealHole);
    it.push({ g: G.at(G.extrude(plate, 0.008, { bevelEnabled: false }), [0, 0, ENG.ZB1 + 0.040]), m: M.aluCast });
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.012, 28, 'z'), [0, CY, ENG.ZB1 + 0.046]), m: M.aluDark });                                                  // sello del cigüeñal
    for (let i = 0; i < 12; i++) { const t = i / 12, a = t * TWO_PI, x = Math.cos(a) * 0.112, y = 0.56 + Math.sin(a) * 0.265; it.push({ g: hexBoltZ(Math.max(-0.118, Math.min(0.118, x)), y, ENG.ZB1 + 0.0505, 0.0125, 0.006), m: M.zinc }); }
    it.push({ g: G.at(G.box(0.030, 0.040, 0.012), [0.115, 0.645, ENG.ZB1 + 0.046]), m: M.aluDark });                                                      // tapa de la bomba de vacío/aceite
    P.timing_chain_cover = G.mergeMats(it);
  }
  // 24) cadena: guía, tensor y patines (la cadena animada va aparte, instanciada)
  {
    const it = [];
    it.push({ g: G.at(G.box(0.012, 0.185, 0.008), [-0.095, 0.60, 1.572], [0, 0, 0.18]), m: M.plasticYellow });
    it.push({ g: G.at(G.box(0.012, 0.150, 0.008), [0.094, 0.585, 1.572], [0, 0, -0.14]), m: M.plasticYellow });
    it.push({ g: G.at(G.cyl(0.011, 0.011, 0.060, 12, 'y'), [0.0, 0.71, 1.574]), m: M.steel });
    P.chain_static = G.mergeMats(it);
  }
  // 25) pulleys, accesorios -----------------------------------------------------------------------------------------
  const ZBELT = 1.6353;
  const pulleys = { crank: [0, CY, 0.0655], alt: [0.205, 0.560, 0.0295], wp: [-0.095, 0.690, 0.0415], ac: [-0.190, 0.430, 0.0505], tens: [0.072, 0.742, 0.0335] };
  P.pulleys = pulleys; P.ZBELT = ZBELT;
  const hull = hullOfCircles([pulleys.crank, pulleys.alt, pulleys.tens, pulleys.wp, pulleys.ac], 30);
  P.beltPoly = hull;
  P.accessory_belt = bandAlong(hull, ZBELT, 0.0245, 0.0018);
  const ribTex = canvasTexture(256, 32, (ctx, w, h) => { ctx.fillStyle = '#0e0e10'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#26262a'; for (let i = 0; i < 6; i++) ctx.fillRect(0, i * (h / 6) + 2, w, 2); ctx.fillStyle = '#2d2d31'; for (let x = 0; x < w; x += 16) ctx.fillRect(x, 0, 1, h); }, { srgb: true });
  ribTex.texture.wrapS = ribTex.texture.wrapT = B3.RepeatWrapping; ribTex.texture.repeat.set(Math.max(3, Math.round(P.accessory_belt.userData.length / 0.12)), 1);
  P.beltTex = ribTex.texture;
  // polea con costillas (dentro de la banda) para accesorios
  const pulleyGeo = (r, w = 0.026, hubR = 0.012) => { const pr = [[hubR, -w / 2], [r - 0.0016, -w / 2], [r, -w / 2 + 0.0016]]; for (let i = 0; i < 6; i++) { const z = -w / 2 + 0.003 + i * 0.0036; pr.push([r - 0.0012, z], [r + 0.0004, z + 0.0014], [r - 0.0012, z + 0.0028]); } pr.push([r, w / 2 - 0.0016], [r - 0.0016, w / 2], [hubR, w / 2]); return G.lathe(pr, 36, 'z'); };
  P.pulleyGeo = (r) => pulleyGeo(r);
  // alternador ---------------------------------------------------------------------------------------------------------
  const [ax, ay] = pulleys.alt;
  P.alternator = G.mergeMats([
    { g: G.at(G.cyl(0.062, 0.062, 0.118, 28, 'z'), [ax, ay, 1.555]), m: M.aluCast },
    { g: G.at(G.cyl(0.058, 0.058, 0.040, 28, 'z'), [ax, ay, 1.485]), m: M.aluDark },
    ...Array.from({ length: 12 }, (_, i) => ({ g: G.at(G.box(0.020, 0.006, 0.050), [ax + Math.cos((i / 12) * TWO_PI) * 0.062, ay + Math.sin((i / 12) * TWO_PI) * 0.062, 1.555], [0, 0, (i / 12) * TWO_PI]), m: M.rimDark })),
    { g: G.at(G.cyl(0.036, 0.036, 0.006, 20, 'z'), [ax, ay, 1.619]), m: M.aluDark },
    { g: G.at(G.box(0.060, 0.030, 0.050), [ax - 0.055, ay - 0.062, 1.535]), m: M.aluCast }, { g: G.at(G.box(0.040, 0.052, 0.010), [ax - 0.080, ay + 0.010, 1.60]), m: M.aluDark },
    { g: G.at(G.box(0.024, 0.026, 0.030), [ax + 0.020, ay + 0.065, 1.489]), m: M.plasticBlack },
  ]);
  P.alternator_pulley = G.mergeMats([{ g: G.at(pulleyGeo(pulleys.alt[2]), [0, 0, 0]), m: M.steelDark }, { g: G.at(G.hex(0.017, 0.009, 'z'), [0, 0, 0.0145]), m: M.zinc }]);
  // compresor de A/C -------------------------------------------------------------------------------------------------
  const [cx, cy] = pulleys.ac;
  P.ac_compressor = G.mergeMats([
    { g: G.at(G.cyl(0.056, 0.056, 0.120, 28, 'z'), [cx, cy, 1.555]), m: M.aluCast }, { g: G.at(G.cyl(0.0635, 0.0635, 0.022, 28, 'z'), [cx, cy, 1.504]), m: M.aluDark },
    { g: G.at(G.cyl(0.046, 0.046, 0.016, 24, 'z'), [cx, cy, 1.622]), m: M.steelDark },
    { g: G.at(G.box(0.052, 0.052, 0.050), [cx - 0.060, cy + 0.020, 1.58]), m: M.aluCast }, { g: G.at(G.cyl(0.011, 0.011, 0.032, 12, 'y'), [cx - 0.075, cy + 0.060, 1.58]), m: M.alu },
    { g: G.at(G.cyl(0.0085, 0.0085, 0.032, 12, 'y'), [cx - 0.075, cy + 0.060, 1.545]), m: M.alu },
    { g: G.at(G.box(0.040, 0.014, 0.040), [cx + 0.060, cy - 0.020, 1.52]), m: M.aluDark },
  ]);
  P.ac_pulley = G.mergeMats([{ g: pulleyGeo(pulleys.ac[2], 0.026, 0.020), m: M.steelDark }, { g: G.at(G.cyl(0.040, 0.040, 0.007, 28, 'z'), [0, 0, 0.0165]), m: M.steel }, { g: G.at(G.cyl(0.0095, 0.0095, 0.008, 6, 'z'), [0, 0, 0.0215]), m: M.zinc }]);
  // bomba de agua + polea -----------------------------------------------------------------------------------------------
  const [wx, wy] = pulleys.wp;
  P.water_pump = G.mergeMats([
    { g: G.at(G.cyl(0.054, 0.060, 0.024, 28, 'z'), [wx, wy, ENG.ZB1 + 0.052]), m: M.aluCast }, { g: G.at(G.cyl(0.020, 0.020, 0.028, 18, 'z'), [wx, wy, 1.644]), m: M.aluDark },
    { g: G.at(G.cyl(0.0185, 0.0185, 0.036, 14, 'y'), [wx - 0.045, wy + 0.045, 1.640]), m: M.aluCast }, { g: G.tube([[wx - 0.045, wy + 0.062, 1.640], [wx - 0.09, wy + 0.04, 1.690], [-0.20, 0.64, 1.745], [-0.290, 0.560, 1.775], [-0.328, 0.520, 1.797]], 0.0185, 34, 10), m: M.rubberSoft },
    ...Array.from({ length: 6 }, (_, i) => ({ g: hexBoltZ(wx + Math.cos((i / 6) * TWO_PI) * 0.048, wy + Math.sin((i / 6) * TWO_PI) * 0.048, 1.6665, 0.010, 0.005), m: M.zinc })),
  ]);
  P.wp_pulley = G.mergeMats([{ g: pulleyGeo(pulleys.wp[2], 0.026, 0.016), m: M.steelDark }, { g: G.at(G.hex(0.014, 0.008, 'z'), [0, 0, 0.0145]), m: M.zinc }]);
  // tensor de la banda ---------------------------------------------------------------------------------------------------
  P.tens_pulley = G.mergeMats([{ g: pulleyGeo(pulleys.tens[2], 0.026, 0.010), m: M.plasticBlack }, { g: G.at(G.cyl(0.0065, 0.0065, 0.006, 6, 'z'), [0, 0, 0.0135]), m: M.zinc }]);
  P.tens_arm = G.mergeMats([{ g: G.at(G.cyl(0.027, 0.027, 0.020, 20, 'z'), [pulleys.tens[0] + 0.040, pulleys.tens[1] - 0.045, 1.628]), m: M.aluDark }, { g: G.beam([pulleys.tens[0] + 0.040, pulleys.tens[1] - 0.045, 1.640], [pulleys.tens[0], pulleys.tens[1], 1.645], 0.020, 0.008), m: M.aluDark }]);
  // termostato + caja y manguera al radiador ----------------------------------------------------------------------------------
  P.thermostat = G.mergeMats([
    { g: G.at(G.cyl(0.0305, 0.0305, 0.032, 22, 'z'), [-0.070, 0.795, ENG.ZB1 + 0.066]), m: M.aluCast }, { g: G.at(G.cyl(0.0225, 0.0225, 0.018, 18, 'z'), [-0.070, 0.795, ENG.ZB1 + 0.088]), m: M.plasticBlack },
    ...[0, 1, 2].map((i) => ({ g: hexBoltZ(-0.070 + Math.cos(i * 2.094 + 0.4) * 0.023, 0.795 + Math.sin(i * 2.094 + 0.4) * 0.023, ENG.ZB1 + 0.0845, 0.008, 0.005), m: M.zinc })),
    { g: G.tube([[-0.070, 0.795, 1.665], [-0.085, 0.825, 1.730], [-0.200, 0.822, 1.775], [-0.300, 0.815, 1.788], [-0.328, 0.800, 1.797]], 0.0185, 34, 10), m: M.rubberSoft },
    { g: G.at(G.torus(0.0192, 0.0016, 4, 16, 'z'), [-0.070, 0.795, 1.690]), m: M.zinc },
  ]);
  // filtro de aceite (cartucho tipo cilindro lateral) -------------------------------------------------------------------------
  P.oil_filter = G.mergeMats([
    { g: G.at(G.cyl(0.0385, 0.0385, 0.092, 28, 'x'), [-0.195, 0.465, 1.37]), m: M.plasticBlack }, { g: G.at(G.cyl(0.032, 0.032, 0.010, 24, 'x'), [-0.246, 0.465, 1.37]), m: M.aluDark },
    { g: G.at(G.hex(0.024, 0.014, 'x'), [-0.256, 0.465, 1.37]), m: M.zinc }, { g: G.at(G.cyl(0.041, 0.041, 0.006, 28, 'x'), [-0.152, 0.465, 1.37]), m: M.steelDark },
    ...Array.from({ length: 5 }, (_, i) => ({ g: G.at(G.torus(0.0388, 0.0013, 4, 28, 'x'), [-0.165 - i * 0.018, 0.465, 1.37]), m: M.plasticGray })),
  ]);
  // cárter (hueco) con tapón, bomba de aceite y colador ---------------------------------------------------------------------------
  {
    const it = [], x0 = -0.122, x1 = 0.122, z0 = 1.168, z1 = 1.552, yb = 0.250, yt = 0.34;
    const ring = ringXZ(x0, x1, z0, z1, yb, yt - yb, 0.009, 0.014);
    it.push({ g: ring, m: M.aluCast });
    it.push({ g: plateXZ(x0 + 0.002, x1 - 0.002, z0 + 0.002, z1 - 0.002, yb - 0.0, 0.010, { r: 0.012 }), m: M.aluCast });
    it.push({ g: plateXZ(x0 - 0.012, x1 + 0.012, z0 - 0.006, z1 + 0.006, yt - 0.006, 0.006, { r: 0.012 }), m: M.aluDark });
    for (let i = 0; i < 16; i++) { const t = i / 16; let x, z; if (i < 5) { x = x0 - 0.0; z = lin(z0 + 0.012, z1 - 0.012, 5)[i]; x = x0 - 0.007; } else if (i < 8) { x = lin(x0 + 0.04, x1 - 0.04, 3)[i - 5]; z = z1 + 0.003; } else if (i < 13) { x = x1 + 0.007; z = lin(z1 - 0.012, z0 + 0.012, 5)[i - 8]; } else { x = lin(x1 - 0.04, x0 + 0.04, 3)[i - 13]; z = z0 - 0.003; } it.push({ g: hexBoltY(x, yt - 0.0, z, 0.0105, 0.005), m: M.zinc }); }
    it.push({ g: G.at(G.cyl(0.011, 0.011, 0.010, 6, 'y'), [0, yb - 0.008, 1.50]), m: M.zinc });                                                           // tapón de drenaje
    lin(1.22, 1.52, 4).forEach((z) => it.push({ g: G.at(G.box(0.230, 0.010, 0.006), [0, yb + 0.030, z]), m: M.aluCast }));                              // costillas
    P.oil_pan = G.mergeMats(it);
    P.oil_pump = G.mergeMats([
      { g: G.at(G.cyl(0.044, 0.044, 0.030, 28, 'y'), [0, 0.352, 1.515]), m: M.aluDark }, { g: G.at(G.cyl(0.030, 0.030, 0.006, 24, 'y'), [0, 0.335, 1.515]), m: M.steel },
      { g: G.tube([[0.0, 0.337, 1.495], [0.0, 0.300, 1.46], [0.0, 0.275, 1.42]], 0.0105, 14, 8), m: M.steel }, { g: G.at(G.box(0.060, 0.012, 0.045), [0, 0.268, 1.41]), m: M.steelDark },
      { g: G.at(G.cyl(0.0095, 0.0095, 0.050, 12, 'x'), [0.050, 0.352, 1.515]), m: M.steel },
      ...[0, 1, 2].map((i) => ({ g: hexBoltY(Math.cos(i * 2.094) * 0.032, 0.339, 1.515 + Math.sin(i * 2.094) * 0.032, 0.0105, 0.005), m: M.zinc })),
    ]);
  }
  // arranque ---------------------------------------------------------------------------------------------------------------
  P.starter = G.mergeMats([
    { g: G.at(G.cyl(0.0425, 0.0425, 0.130, 24, 'z'), [-0.185, 0.385, 1.235]), m: M.steelDark }, { g: G.at(G.cyl(0.032, 0.032, 0.050, 20, 'z'), [-0.185, 0.385, 1.150]), m: M.aluCast },
    { g: G.at(G.cyl(0.030, 0.030, 0.100, 20, 'z'), [-0.185, 0.448, 1.250]), m: M.plasticBlack }, { g: G.at(G.cyl(0.007, 0.007, 0.012, 8, 'y'), [-0.185, 0.485, 1.285]), m: M.brass },
    { g: G.at(G.box(0.054, 0.016, 0.060), [-0.165, 0.372, 1.200]), m: M.aluCast },
    ...[-1, 1].map((s) => ({ g: hexBoltZ(-0.165 + s * 0.026, 0.372, 1.168, 0.016, 0.008), m: M.zinc })),
  ]);
  // filtro de aire (caja, tapa con broches, elemento plisado) y sensor MAF -----------------------------------------------------------------------
  {
    const bx = 0.470, by = 0.800, bz = 1.690, it = [];
    it.push({ g: plateXZ(bx - 0.105, bx + 0.105, bz - 0.125, bz + 0.125, by - 0.060, 0.095, { r: 0.020, bevel: 0.003 }), m: M.plasticBlack });
    it.push({ g: plateXZ(bx - 0.101, bx + 0.101, bz - 0.121, bz + 0.121, by + 0.034, 0.030, { r: 0.020, bevel: 0.003 }), m: M.plasticGray });
    const ft = []; for (let i = 0; i < 18; i++) ft.push(G.at(G.box(0.200, 0.036, 0.0016), [bx, by - 0.018, bz - 0.105 + i * 0.0124]));
    it.push({ g: G.merge(ft), m: M.plasticWhite });
    [-1, 1].forEach((sd) => lin(bz - 0.09, bz + 0.09, 3).forEach((z) => it.push({ g: G.at(G.box(0.010, 0.026, 0.016), [bx + sd * 0.106, by + 0.030, z]), m: M.steelDark })));
    it.push({ g: G.tube([[bx + 0.06, by - 0.020, bz + 0.125], [bx + 0.08, by - 0.030, bz + 0.19], [bx + 0.02, by - 0.034, bz + 0.25]], 0.034, 14, 14), m: M.plasticBlack });       // toma de aire (snorkel)
    it.push({ g: G.at(G.cyl(0.040, 0.040, 0.050, 24, 'x'), [bx - 0.130, by - 0.020, bz + 0.05]), m: M.plasticBlack });                                          // salida (cara -X)
    P.air_filter = G.mergeMats(it);
    P.maf = G.mergeMats([{ g: G.at(G.cyl(0.0375, 0.0375, 0.075, 22, 'x'), [bx - 0.185, by - 0.020, bz + 0.05]), m: M.plasticBlack }, { g: G.at(G.box(0.040, 0.030, 0.045), [bx - 0.185, by + 0.018, bz + 0.05]), m: M.plasticGray }, { g: G.at(G.box(0.024, 0.018, 0.022), [bx - 0.185, by + 0.040, bz + 0.05]), m: M.plasticBlack }, { g: G.at(G.cyl(0.0035, 0.0035, 0.06, 6, 'y'), [bx - 0.185, by - 0.030, bz + 0.05]), m: M.copper }]);
  }
  // tuberias del intercooler: ducto de aire limpio (caja -> turbo), descarga caliente (compresor -> intercooler), retorno frio (intercooler -> acelerador)
  {
    const it = [], pipe = (pts, r, seg = 40) => it.push({ g: G.tube(pts, r, seg, 14), m: M.alu });
    pipe([[0.275, 0.790, 1.740], [0.200, 0.865, 1.785], [0.020, 0.890, 1.800], [-0.170, 0.850, 1.760], [-0.255, 0.760, 1.650], [-0.268, 0.690, 1.560], [-0.265, 0.642, 1.490]], 0.0295, 80);
    pipe([[-0.205, 0.755, 1.400], [-0.222, 0.840, 1.450], [-0.285, 0.895, 1.590], [-0.345, 0.890, 1.800], [-0.395, 0.800, 1.895], [-0.395, 0.640, 1.925]], 0.0245, 70);
    pipe([[0.395, 0.640, 1.925], [0.320, 0.665, 1.860], [0.245, 0.705, 1.745], [0.205, 0.752, 1.645]], 0.0245, 50);
    [[0.275, 0.790, 1.740, 0.0295], [-0.268, 0.644, 1.500, 0.0295], [-0.205, 0.755, 1.405, 0.0245], [0.205, 0.752, 1.646, 0.0245]].forEach(([x, y, z, r]) => { it.push({ g: G.at(G.torus(r + 0.0035, 0.0022, 4, 22, 'z'), [x, y, z]), m: M.zinc }); });
    P.intercooler_piping = G.mergeMats(it);
    // nucleo del intercooler (no removable) con aletas y tanques de extremo
    const ic = [], x0 = -0.37, x1 = 0.37;
    ic.push({ g: G.at(G.box(x1 - x0, 0.240, 0.060), [0, 0.610, 1.930]), m: M.aluDark });
    for (let i = 0; i < 40; i++) ic.push({ g: G.at(G.box(x1 - x0, 0.0015, 0.062), [0, 0.494 + i * 0.0058, 1.930]), m: M.alu });
    [-1, 1].forEach((sd) => { ic.push({ g: G.at(G.box(0.050, 0.260, 0.080), [sd * (x1 + 0.0225), 0.610, 1.930]), m: M.aluCast }); ic.push({ g: G.at(G.cyl(0.0265, 0.0265, 0.040, 20, 'x'), [sd * 0.405, 0.640, 1.925]), m: M.aluCast }); });
    P.intercooler_core = G.mergeMats(ic);
  }
  return P;
}

// ------------------------------------------------------------------ sistema en 3D
const RM = {   // vectores de despiece (m) y dirección de salida al quitar
  engine_cover: [[0, 0.9, 0.1], [0, 1, 0.1]], oil_cap: [[0.15, 1.0, 0.15], [0, 1, 0]], dipstick: [[0.35, 0.4, 0], [0, 1, 0]], air_filter: [[0.4, 0.5, 0.5], [0.3, 1, 0.3]], maf: [[0.3, 0.7, 0.6], [0, 1, 0.3]],
  throttle_body: [[0.3, 0.55, 0.5], [0.2, 0.6, 1]], intercooler_piping: [[-0.2, 0.2, 0.7], [0, 0.6, 1]], intake_manifold: [[0.55, 0.35, 0.0], [1, 0.5, 0]], ignition_coils: [[0, 1.0, 0.0], [0, 1, 0]],
  spark_plugs: [[0, 0.8, 0], [0, 1, 0]], fuel_rail_injectors: [[0.5, 0.2, 0.0], [1, 0.4, 0]], hp_fuel_pump: [[0.3, 0.45, -0.3], [0.5, 0.5, -1]], valve_cover: [[0, 0.75, 0], [0, 1, 0]],
  vacuum_pump: [[-0.1, 0.3, -0.5], [0, 0.3, -1]], camshafts: [[0, 0.6, 0.0], [0, 1, 0]], cam_phasers: [[0, 0.5, 0.5], [0, 0.3, 1]], turbo: [[-0.7, 0.1, 0], [-1, 0.2, 0]],
  wastegate_actuator: [[-0.7, 0.4, 0.2], [-1, 0.5, 0]], bypass_valve: [[-0.5, 0.55, 0.4], [-0.3, 1, 0.3]], exhaust_downpipe: [[-0.5, -0.2, -0.5], [-0.3, -0.8, -0.3]], cylinder_head: [[0, 0.55, 0], [0, 1, 0]],
  head_gasket: [[0, 0.35, 0], [0, 1, 0]], timing_chain_cover: [[0, 0.1, 0.7], [0, 0.2, 1]], timing_chain: [[0, 0.0, 0.45], [0, 0, 1]], accessory_belt: [[0, 0, 0.9], [0, 0, 1]],
  alternator: [[0.6, 0.0, 0.4], [1, 0, 0.2]], ac_compressor: [[-0.6, -0.1, 0.5], [-1, -0.1, 0.3]], water_pump: [[-0.3, 0, 0.6], [0, 0, 1]], thermostat: [[-0.2, 0.3, 0.6], [0, 0.4, 1]],
  oil_filter: [[-0.55, -0.1, 0.0], [-1, 0, 0]], oil_pan: [[0, -0.45, 0], [0, -1, 0]], oil_pump: [[0, -0.3, 0.2], [0, -1, 0.2]], pistons_rods: [[0, 0.1, 0], [0, 1, 0]],
  crankshaft: [[0, -0.3, 0.35], [0, -0.5, 0.5]], block: [[0, -0.15, 0], [0, -1, 0]], starter: [[-0.6, -0.2, -0.4], [-1, -0.3, -0.5]],
};

export class Engine3D {
  /** reg: PartRegistry · asm: EngineAssembly · opts: { timeScale } */
  constructor(reg, asm, opts = {}) {
    this.reg = reg; this.A = reg.A; this.asm = asm; this.M = reg.mats; this.timeScale = opts.timeScale ?? 0.12;
    this.theta = 0; this.beltOffset = 0; this.anims = []; this.shown = new Map(); this.stack = []; this.meshById = {}; this.ghost = opts.ghost === true;
    this._build();
  }
  _build() {
    const reg = this.reg, M = this.M;
    const P = buildEnginePartGeometries(M); buildEngineParts2(M, P); buildEngineParts3(M, P); this.P = P;
    const byId = Object.fromEntries(LTG_PARTS.map((p) => [p.id, p]));
    const sys = reg.system('engine');
    const add = (id, geo, mat, parent = sys, extra = {}) => {
      const def = byId[id], rm = RM[id] || [[0, 0.3, 0], [0, 1, 0]];
      const m = reg.add({ id: `eng_${id}${extra.suffix || ''}`, partId: id, nameEs: def.name, nameEn: `LTG_${id}`, system: 'engine', group: 'Chassis', geo, mat: mat || M.aluCast, parent, explode: rm[0],
        desc: `${def.name} - ${def.mass} kg - grupo ${def.group}${def.fasteners.length ? ' - ' + def.fasteners.map((f) => f.count + 'x ' + f.size).join(', ') : ''}. Doble clic para desmontar (si no hay piezas encima).`, extra: { removeDir: rm[1], engineGroup: def.group, ...extra.extra } });
      (this.meshById[id] = this.meshById[id] || []).push(m); return m;
    };
    // estáticas
    ['block', 'cylinder_head', 'head_gasket', 'valve_cover', 'engine_cover', 'intake_manifold', 'throttle_body', 'fuel_rail_injectors', 'ignition_coils', 'spark_plugs', 'oil_cap', 'dipstick', 'turbo',
      'wastegate_actuator', 'bypass_valve', 'exhaust_downpipe', 'hp_fuel_pump', 'vacuum_pump', 'timing_chain_cover', 'alternator', 'ac_compressor', 'water_pump', 'thermostat', 'oil_filter', 'oil_pan', 'oil_pump', 'starter',
      'air_filter', 'maf', 'intercooler_piping'].forEach((id) => add(id, P[id], null));
    // cigüeñal (gira)
    this.crank = add('crankshaft', P.crankshaft, null); this.crank.position.set(0, ENG.CY, 0); this.crank.userData.basePos.copy(this.crank.position);
    // pistones y bielas (un par por cilindro)
    this.pist = []; this.rods = [];
    ENG.Z.forEach((z, k) => {
      const pg = new B3.Group(), rg = new B3.Group(); pg.position.set(0, ENG.CY + 0.6, z); rg.position.set(0, ENG.CY, z); sys.add(pg); sys.add(rg);
      const pm = add('pistons_rods', P.piston, null, pg, { suffix: `_p${k + 1}` }), rm2 = add('pistons_rods', P.rod, null, rg, { suffix: `_r${k + 1}` });
      this.pist.push(pg); this.rods.push(rg); pm.userData.cyl = k; rm2.userData.cyl = k;
    });
    // árboles de levas y fasadores (giran a media velocidad)
    this.camI = add('camshafts', P.camIn, null, sys, { suffix: '_in' }); this.camE = add('camshafts', P.camEx, null, sys, { suffix: '_ex' });
    this.camI.position.set(CAM_X, CAM_Y, 0); this.camE.position.set(-CAM_X, CAM_Y, 0); [this.camI, this.camE].forEach((m) => m.userData.basePos.copy(m.position));
    this.phI = add('cam_phasers', P.phaser, null, sys, { suffix: '_in' }); this.phE = add('cam_phasers', P.phaser, null, sys, { suffix: '_ex' });
    this.phI.position.set(CAM_X, CAM_Y, 0); this.phE.position.set(-CAM_X, CAM_Y, 0); [this.phI, this.phE].forEach((m) => m.userData.basePos.copy(m.position));
    // turbo: rueda del compresor visible dentro de la carcasa
    this.tw = add('turbo', P.turbo_wheel, M.alu, sys, { suffix: '_wheel' }); this.tw.position.set(...P.turbo_axis); this.tw.userData.basePos.copy(this.tw.position); this.tw.position.z -= 0.012; this.tw.userData.basePos.copy(this.tw.position);
    // cadena (instanciada) + guías
    const linkGeo = G.merge([G.at(G.box(0.0085, 0.0036, 0.0105), [0, 0, 0]), G.at(G.box(0.0045, 0.0036, 0.0105), [0.0048, 0, 0]), G.at(G.cyl(0.0021, 0.0021, 0.0118, 8, 'y'), [0.0024, 0, 0])]);
    const cp = [[0, ENG.CY, 0.0315], [CAM_X, CAM_Y, 0.0385], [-CAM_X, CAM_Y, 0.0385]];
    this.chainPoly = hullOfCircles(cp, 30); this.chainLen = polyAt(this.chainPoly, 0) && this._perim(this.chainPoly);
    const nLinks = Math.round(this.chainLen / 0.0095); this.chainN = nLinks;
    this.chain = add('timing_chain', linkGeo, M.steel, sys, { suffix: '_links' });
    // convertir a InstancedMesh: reemplazar la malla simple por una instanciada del mismo id
    this._replaceByInstanced(this.chain, nLinks, 'timing_chain');
    add('timing_chain', P.chain_static, null, sys, { suffix: '_guides' });
    // banda con costillas animadas por textura y poleas giratorias
    const beltMat = M.rubber.clone(); beltMat.map = P.beltTex; beltMat.color.set(0xffffff);
    this.belt = add('accessory_belt', P.accessory_belt, beltMat);
    this.pul = [];
    const mkPul = (id, geo, pos, name) => { const m = add(id, geo, null, sys, { suffix: '_' + name }); m.position.set(pos[0], pos[1], P.ZBELT); m.userData.basePos.copy(m.position); this.pul.push({ m, k: pos[2] }); return m; };
    mkPul('alternator', P.alternator_pulley, [P.pulleys.alt[0], P.pulleys.alt[1], P.pulleys.crank[2] / P.pulleys.alt[2]], 'pulley');
    mkPul('ac_compressor', P.ac_pulley, [P.pulleys.ac[0], P.pulleys.ac[1], P.pulleys.crank[2] / P.pulleys.ac[2]], 'pulley');
    mkPul('water_pump', P.wp_pulley, [P.pulleys.wp[0], P.pulleys.wp[1], P.pulleys.crank[2] / P.pulleys.wp[2]], 'pulley');
    mkPul('accessory_belt', P.tens_pulley, [P.pulleys.tens[0], P.pulleys.tens[1], P.pulleys.crank[2] / P.pulleys.tens[2]], 'tensioner');
    add('accessory_belt', P.tens_arm, null, sys, { suffix: '_arm' });
    this._ghostMat = new B3.MeshBasicMaterial({ color: 0x58a6ff, transparent: true, opacity: 0.10, depthWrite: false, wireframe: false });
    this._ghostEdge = new B3.MeshBasicMaterial({ color: 0x58a6ff, transparent: true, opacity: 0.22, depthWrite: false, wireframe: true });
    this.core = reg.add({ id: 'eng_intercooler_core', partId: 'intercooler_core', nameEs: 'Nucleo del intercooler', nameEn: 'Intercooler core', system: 'engine', group: 'Chassis', geo: P.intercooler_core, explode: [0, 0, 0.5], desc: 'Intercooler aire-aire frontal (no removable en este modulo).', extra: { fixed: true } });
    this.count = LTG_PARTS.length;
    this.update(0.0001, false, 0);       // coloca bielas/pistones/cadena en su pose inicial
  }
  _perim(poly) { let t = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; t += Math.hypot(b[0] - a[0], b[1] - a[1]); } return t; }
  _replaceByInstanced(mesh, n, partId) {
    const reg = this.reg, parent = mesh.parent, u = mesh.userData;
    const im = new B3.InstancedMesh(mesh.geometry, mesh.material, n); im.name = mesh.name; im.castShadow = false;
    im.userData = u; im.position.copy(mesh.position); parent.add(im); parent.remove(mesh);
    const i1 = reg.all.indexOf(mesh); if (i1 >= 0) reg.all[i1] = im; const i2 = reg.A.meshes.indexOf(mesh); if (i2 >= 0) reg.A.meshes[i2] = im;
    const pm = reg.parts.get(partId).meshes; pm[pm.indexOf(mesh)] = im; const arr = this.meshById[partId]; arr[arr.indexOf(mesh)] = im; this.chain = im; im.frustumCulled = false;
    const dummy = new B3.Object3D(); for (let i = 0; i < n; i++) { dummy.position.set(0, 0, 1.5725); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); } im.instanceMatrix.needsUpdate = true;
  }

  // -------------------------------------------------------------- estado visible según EngineAssembly.removed
  syncVisibility(force = false) {
    const removed = this.asm.removed, exp = this.A.explosionRatio || 0;
    if (!force && this._lastRemSize === removed.size && this._lastExp === exp) return;
    this._lastRemSize = removed.size; this._lastExp = exp;
    LTG_PARTS.forEach((p) => {
      const was = this.shown.has(p.id) ? this.shown.get(p.id) : true, now = !removed.has(p.id);
      if (was !== now) { this.shown.set(p.id, now); this._transition(p.id, now); }
    });
  }
  _transition(id, installed) {
    const meshes = this.meshById[id] || [];
    meshes.forEach((m) => {
      const d = m.userData.removeDir || [0, 1, 0], l = Math.hypot(...d) || 1;
      if (!installed) { m.visible = true; this.anims.push({ m, t: 0, dur: 0.45, dir: d.map((x) => x / l), dist: 0.28, install: false, ghost: this.ghost }); }
      else { this._setGhost(m, false); m.visible = true; this.anims.push({ m, t: 0, dur: 0.45, dir: d.map((x) => x / l), dist: 0.28, install: true }); }
    });
    if (!installed) this.stack.push(id); else { const i = this.stack.lastIndexOf(id); if (i >= 0) this.stack.splice(i, 1); }
  }
  _setGhost(m, on) {
    const u = m.userData;
    if (on) { if (!u._origMat) u._origMat = m.material; m.material = this._ghostMat; u.ghost = true; m.castShadow = false; }
    else if (u._origMat) { m.material = u._origMat; u._origMat = null; u.ghost = false; m.castShadow = false; }
  }
  /** doble clic en una malla del motor */
  toggleMesh(mesh) {
    const id = mesh.userData.partId, def = this.asm.byId[id]; if (!def) return false;
    if (this.asm.removed.has(id)) { const r = this.asm.install(id); if (!r.ok) notify(`No se puede instalar ${def.name}: ${r.reason}`, 'warn'); else notify(`${def.name} instalada`, 'ok'); }
    else {
      if (!this.asm.canRemove(id)) { notify(`Bloqueo mecanico: para retirar [${def.name}] primero desmonta: ${this.asm.blockers(id).map((b) => this.asm.byId[b]?.name || b).join(', ')}`, 'warn'); return true; }
      this.asm.remove(id); const e = this.asm.effects(); notify(`${def.name} retirada${e.canRun ? '' : ' - el motor ya no puede funcionar'}`, e.canRun ? 'ok' : 'warn');
    }
    this.syncVisibility(true); return true;
  }
  undoLast() { const id = this.stack[this.stack.length - 1]; if (!id) return false; const r = this.asm.install(id); if (!r.ok) notify(`No se puede reinstalar: ${r.reason}`, 'warn'); else this.syncVisibility(true); return r.ok; }
  reinstallAll() { this.asm.removed.clear(); this.syncVisibility(true); this.stack.length = 0; }

  // -------------------------------------------------------------- animación
  update(dt, running, rpm) {
    this.syncVisibility();
    const A = this.A, w = running ? (rpm * TWO_PI) / 60 : 0, dth = w * dt * this.timeScale;
    const seMovio = Math.abs(dth) > 1e-6;
    if (seMovio || !this._initedPose) {
      this._initedPose = true;
      this.theta -= dth;                                    // giro horario visto desde el frente
      const th = this.theta, rc = ENG.stroke / 2, L = ENG.rod, phase = [0, PI, PI, 0];
      const vis = (id) => !this.asm.removed.has(id);
      this.crank.rotation.z = th;
      ENG.Z.forEach((z, k) => {
        const psi = phase[k] - th, s = Math.sin(psi), c = Math.cos(psi), px = rc * s, py = rc * c, pin = py + Math.sqrt(L * L - px * px);
        this.rods[k].position.set(px, ENG.CY + py, z); this.rods[k].rotation.z = Math.asin(px / L);
        this.pist[k].position.set(0, ENG.CY + pin, z);
      });
      this.camI.rotation.z = th * 0.5; this.camE.rotation.z = th * 0.5; this.phI.rotation.z = th * 0.5; this.phE.rotation.z = th * 0.5;
      this.tw.rotation.z -= w * dt * 0.18 * this.timeScale * 3;
      this.pul.forEach((p) => { p.m.rotation.z = th * p.k; });
      if (this.P && this.P.beltTex) {
        const bt = this.P.beltTex; bt.offset.x = (bt.offset.x - dth * 0.0655 / this.P.accessory_belt.userData.length * bt.repeat.x) % 1;
      }
      // Rendimiento: la cadena solo se recalcula y sube a VRAM si se mueve Y es visible (tapa retirada o despiece)
      const exp = A.explosionRatio || 0;
      const cadenaVisible = this.chain.visible && vis('timing_chain') && (!vis('timing_chain_cover') || exp > 0.05);
      if (cadenaVisible) this._updateChain(th);
    }
    // animaciones de salida/entrada
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; const k = clamp(a.t / a.dur, 0, 1), e = k * k * (3 - 2 * k), f = a.install ? 1 - e : e;
      const u = a.m.userData, b = u.basePos, ex = u.explodeVector, r = A.explosionRatio || 0, off = f * a.dist;
      a.m.position.set(b.x + ex.x * r + a.dir[0] * off, b.y + ex.y * r + a.dir[1] * off, b.z + ex.z * r + a.dir[2] * off);
      if (k >= 1) { if (!a.install) { if (a.ghost) { a.m.position.set(b.x + ex.x * r, b.y + ex.y * r, b.z + ex.z * r); this._setGhost(a.m, true); } else a.m.visible = false; } else a.m.position.set(b.x + ex.x * r, b.y + ex.y * r, b.z + ex.z * r); this.anims.splice(i, 1); }
    }
  }
  _updateChain(th) {
    const im = this.chain, poly = this.chainPoly, n = this.chainN, len = this.chainLen, dummy = this._dummy || (this._dummy = new B3.Object3D());
    const v = (-th * 0.0315) % len;   // la cadena avanza lo que gira la catarina del cigüeñal (r = 31.5 mm)
    for (let i = 0; i < n; i++) { const p = polyAt(poly, (i / n) * len + v); dummy.position.set(p.x, p.y, 1.5725); dummy.rotation.set(0, 0, p.ang); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
    im.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ retirar del GLB el motor/ductos que reemplazamos
const BAY_RULES = [
  (c) => Math.abs(c.center[0]) < 0.42 && c.center[1] > 0.55 && c.center[1] < 1.0 && c.center[2] > 1.10 && c.center[2] < 1.90 && c.size[0] < 0.8 && c.size[2] < 0.9,                       // motor, cubierta, mangueras
  (c) => c.center[0] > 0.33 && c.center[0] < 0.62 && c.center[2] > 1.55 && c.center[2] < 1.9 && c.center[1] > 0.68 && c.center[1] < 0.98 && c.size[0] < 0.3,                                // caja de aire original (+X)
];
/** Enmascara en las mallas 'chassis_details' del GLB los componentes del compartimiento del motor. Devuelve cuantos triangulos quito. */
export function maskGlbEngineBay(AppState) {
  let n = 0;
  AppState.meshes.filter((m) => /chassis_details/i.test(m.name) && !m.userData.parts3d && m.geometry).forEach((m) => {
    if (m.userData._bayMasked) { setGlbMaskActive(m, true); return; }
    const info = glbComponents(m); n += maskGlbComponents(m, (c) => BAY_RULES.some((r) => r(c)), info).removed; m.userData._bayMasked = true;
  });
  return n;
}
export function unmaskGlbEngineBay(AppState) { AppState.meshes.filter((m) => m.userData._bayMasked).forEach((m) => setGlbMaskActive(m, false)); }
