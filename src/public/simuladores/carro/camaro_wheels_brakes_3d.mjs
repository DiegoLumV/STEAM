// =====================================================================================
// camaro_wheels_brakes_3d.mjs - 4 conjuntos rueda/freno completos del Camaro 1LS
//   Llanta 245/50R18 con dibujo 3D real (4 ranuras circunferenciales + ranuras laterales en hombros),
//   rin 18x8.5 de 5 pares de radios, valvula TPMS, tapa central, maza, 5 espárragos M14x1.5 por rueda,
//   20 TUERCAS HEXAGONALES INDEPENDIENTES (22 mm), disco ventilado 321/315 mm, calipers
//   (4 pistones fijo adelante, flotante con freno de estacionamiento atrás), balatas, soporte, manguera,
//   nudillo/portamaza y guardapolvo.  Cada pieza es un B3.Mesh registrado en AppState.meshes.
//
// Física/medidas: par 190 N·m (manual 2017 p.352), M14x1.5 grado 10.9 (ESTIMATES.wheelStud),
// 5x120 mm, centro 66.9 mm (⚠ estimación: confirmar en manual de servicio), AF 22 mm = ISO 4032 para M14.
// =====================================================================================
/* global B3 */
import { CAR, WHEEL_SPEC, G, D2R, DisassemblyGraph, canvasTexture, notify, clamp } from './camaro_parts_common.mjs';

const CORNERS = ['FL', 'FR', 'RL', 'RR'];
const NUT_ORDER_STAR = [0, 2, 4, 1, 3];            // patrón en estrella recomendado para 5 birlos
const TWO_PI = Math.PI * 2;

// -------------------------------------------------------------------------------------
// Geometría: llanta
// -------------------------------------------------------------------------------------
/** Perfil (r,z) de media llanta (z>=0) desde el talón hasta el centro de la banda de rodamiento */
function tireHalfProfile(S) {
  const R = S.OD / 2, rb = S.rimR, hw = S.beadHalf;           // radio exterior, radio de asiento del talón, semiancho del talón
  const sec = S.section / 2, Rcrown = (z) => R - 0.0042 * Math.pow(z / 0.1, 2);
  const side = [   // talón -> hombro (flanco con abultamiento máximo cerca del 40 % de la altura)
    [rb + 0.0005, hw], [rb + 0.010, hw + 0.0055], [rb + 0.026, sec - 0.0045], [rb + 0.048, sec - 0.0010], [rb + 0.072, sec],
    [rb + 0.094, sec - 0.0040], [rb + 0.108, sec - 0.0105], [R - 0.0055, 0.1065],
  ];
  // banda de rodamiento: z de fuera hacia el centro con 2 ranuras circunferenciales por lado (4 en total)
  const dep = 0.0078, wTop = 0.0048, wBot = 0.0032, g1 = 0.068, g2 = 0.0285;
  const tz = [   // {z, drop, cls}   cls: 1 nervio de hombro, 2 nervio medio, 3 nervio central, 0 fondo de ranura
    { z: 0.1005, drop: 0.0030, cls: 1 }, { z: 0.0950, drop: 0.0003, cls: 1 }, { z: 0.0850, drop: 0, cls: 1 }, { z: 0.0765, drop: 0, cls: 1 },
    { z: g1 + wTop, drop: 0, cls: 1 }, { z: g1 + wBot, drop: dep, cls: 0 }, { z: g1 - wBot, drop: dep, cls: 0 }, { z: g1 - wTop, drop: 0, cls: 2 },
    { z: 0.0505, drop: 0, cls: 2 }, { z: g2 + wTop, drop: 0, cls: 2 }, { z: g2 + wBot, drop: dep, cls: 0 }, { z: g2 - wBot, drop: dep, cls: 0 },
    { z: g2 - wTop, drop: 0, cls: 3 }, { z: 0.0, drop: 0, cls: 3 },
  ];
  return { side, tz, Rcrown };
}

/** Llanta completa como una malla: revolución de un perfil con columnas desfasadas por |z| (ranuras laterales oblicuas en V) */
function buildTire(S, mats) {
  const { side, tz, Rcrown } = tireHalfProfile(S);
  const profile = [];   // ordenado de -z a +z
  for (let i = 0; i < side.length; i++) profile.push({ r: side[i][0], z: -side[i][1], cls: -1 });
  for (let i = 0; i < tz.length; i++) profile.push({ r: Rcrown(tz[i].z) - tz[i].drop, z: -tz[i].z, cls: tz[i].cls });
  for (let i = tz.length - 2; i >= 0; i--) profile.push({ r: Rcrown(tz[i].z) - tz[i].drop, z: tz[i].z, cls: tz[i].cls });
  for (let i = side.length - 1; i >= 0; i--) profile.push({ r: side[i][0], z: side[i][1], cls: -1 });
  const nR = profile.length;
  const arc = [0]; for (let i = 1; i < nR; i++) arc.push(arc[i - 1] + Math.hypot(profile[i].r - profile[i - 1].r, profile[i].z - profile[i - 1].z));
  const total = arc[nR - 1];
  const NB = S.blocks, pitch = TWO_PI / NB, slotW = pitch * 0.15, shearK = 1.3;    // rad por metro de |z|
  const cols = [];
  for (let b = 0; b < NB; b++) { const a = b * pitch, s0 = a + pitch * 0.36; cols.push({ a, slot: 0 }, { a: s0, slot: 0 }, { a: s0 + 0.0004, slot: 1 }, { a: s0 + slotW, slot: 1 }, { a: s0 + slotW + 0.0004, slot: 0 }); }
  const NC = cols.length, W = NC + 1;
  const pos = new Float32Array(nR * W * 3), uv = new Float32Array(nR * W * 2), nor = new Float32Array(nR * W * 3);
  const slotDepthOf = (cls) => (cls === 1 ? 0.0062 : cls === 2 ? 0.0034 : 0);
  const pn = profile.map((p, i) => { const a = profile[Math.max(0, i - 1)], b = profile[Math.min(nR - 1, i + 1)]; const dr = b.r - a.r, dz = b.z - a.z, l = Math.hypot(dr, dz) || 1; return [dz / l, -dr / l]; });
  for (let i = 0; i < nR; i++) {
    const p = profile[i], sh = shearK * Math.min(Math.abs(p.z), 0.1005);
    for (let j = 0; j < W; j++) {
      const c = cols[j % NC], a0 = c.a + (j === NC ? TWO_PI : 0), a = a0 + sh;
      const r = p.r - (c.slot && p.cls > 0 ? slotDepthOf(p.cls) : 0), o = i * W + j;
      pos[o * 3] = r * Math.cos(a); pos[o * 3 + 1] = r * Math.sin(a); pos[o * 3 + 2] = p.z;
      uv[o * 2] = a / TWO_PI; uv[o * 2 + 1] = arc[i] / total;
      nor[o * 3] = pn[i][0] * Math.cos(a); nor[o * 3 + 1] = pn[i][0] * Math.sin(a); nor[o * 3 + 2] = pn[i][1];
    }
  }
  const idx = [];
  for (let i = 0; i < nR - 1; i++) for (let j = 0; j < NC; j++) { const a = i * W + j, b = (i + 1) * W + j, c = a + 1, d = b + 1; idx.push(a, c, b, b, c, d); }
  const g = new B3.BufferGeometry();
  g.setAttribute('position', new B3.BufferAttribute(pos, 3)); g.setAttribute('normal', new B3.BufferAttribute(nor, 3)); g.setAttribute('uv', new B3.BufferAttribute(uv, 2));
  g.setIndex(idx);
  // normales reales en la banda (paredes de ranura) y costura suavizada
  const tmp = g.clone(); tmp.computeVertexNormals(); const tn = tmp.attributes.normal.array, gn = g.attributes.normal.array;
  for (let i = 0; i < nR; i++) if (profile[i].cls >= 0) for (let j = 0; j < W; j++) { const o = (i * W + j) * 3; gn[o] = tn[o]; gn[o + 1] = tn[o + 1]; gn[o + 2] = tn[o + 2]; }
  for (let i = 0; i < nR; i++) { const o0 = (i * W) * 3, o1 = (i * W + NC) * 3; const sx = gn[o0] + gn[o1], sy = gn[o0 + 1] + gn[o1 + 1], sz = gn[o0 + 2] + gn[o1 + 2], l = Math.hypot(sx, sy, sz) || 1; gn[o0] = gn[o1] = sx / l; gn[o0 + 1] = gn[o1 + 1] = sy / l; gn[o0 + 2] = gn[o1 + 2] = sz / l; }
  tmp.dispose();
  g.userData = { arc, total, profile };
  return g;
}

/** Texturas de la llanta: color de letras + relieve (bump) de letras, aros y microranuras */
function buildTireTextures(geo, S) {
  const prof = geo.userData.profile, arc = geo.userData.arc, total = geo.userData.total;
  const vOfR = (rTarget, sign) => { for (let i = 1; i < prof.length; i++) { if ((prof[i].z > 0) === (sign > 0) && prof[i].cls < 0 && prof[i].r >= rTarget) return arc[i] / total; } return 0.2; };
  const vA = [vOfR(S.rimR + 0.020, -1), vOfR(S.rimR + 0.105, -1)], vB = [vOfR(S.rimR + 0.020, 1), vOfR(S.rimR + 0.105, 1)];
  const W = 2048, H = 1024;
  const text = 'CAMARO   P245/50R18 100V   M+S   TREADWEAR 460 · TRACTION A · TEMPERATURE A   RADIAL TUBELESS   MAX LOAD 800 kg (1764 LBS) @ 300 kPa (44 PSI) MAX. PRESS.   DOT  XXXX  2017   ';
  const drawText = (ctx, y0, y1, color) => {
    ctx.save(); ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.font = 'bold 40px "Arial Narrow", Arial, sans-serif';
    const yMid = (y0 + y1) / 2; ctx.translate(0, yMid); ctx.scale(0.47, 1);
    let x = 40; while (x < W / 0.47) { ctx.fillText(text, x, 0); x += ctx.measureText(text).width + 80; if (x > 2 * W / 0.47) break; }
    ctx.restore();
  };
  const bump = canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = '#505050'; ctx.fillRect(0, 0, W, H);
    for (const [v0, v1] of [vA, vB]) {
      const y0 = v0 * H, y1 = v1 * H; ctx.fillStyle = '#6a6a6a'; ctx.fillRect(0, y0 + (y1 - y0) * 0.1, W, 5); ctx.fillRect(0, y1 - (y1 - y0) * 0.1, W, 5);   // aros decorativos
      drawText(ctx, y0 + (y1 - y0) * 0.27, y0 + (y1 - y0) * 0.78, '#ffffff');
      for (let i = 0; i < 160; i++) { const x = i * (W / 160); ctx.fillStyle = '#7a7a7a'; ctx.fillRect(x, y0 + (y1 - y0) * 0.0, 3, (y1 - y0) * 0.1); }   // marcas del talón
    }
    // microranuras (sipes) en la banda
    const vt0 = vOfR(S.OD / 2 - 0.02, -1), vt1 = vOfR(S.OD / 2 - 0.02, 1);
    ctx.fillStyle = '#2a2a2a'; for (let i = 0; i < 240; i++) { const x = i * (W / 240); ctx.fillRect(x, H * 0.43, 2, H * 0.14); }
  }, { srgb: false });
  const map = canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = '#151516'; ctx.fillRect(0, 0, W, H);
    for (const [v0, v1] of [vA, vB]) { const y0 = v0 * H, y1 = v1 * H; drawText(ctx, y0 + (y1 - y0) * 0.27, y0 + (y1 - y0) * 0.78, '#4b4b4d'); }
  });
  bump.texture.wrapS = map.texture.wrapS = B3.RepeatWrapping;
  return { map: map.texture, bump: bump.texture };
}

// -------------------------------------------------------------------------------------
// Geometría: rin (eje z, +z hacia afuera)
// -------------------------------------------------------------------------------------
function buildRim(S, M) {
  const rb = S.rimR, t = 0.0035, lip = rb + 0.0175, hw = S.rimHalf;
  const outer = [[lip, -hw], [lip, -hw + 0.002], [rb + 0.0045, -hw + 0.006], [rb, -hw + 0.013], [rb, -0.078], [rb - 0.0056, -0.070], [S.rimWell + 0.0001, -0.056], [S.rimWell, 0.056],
    [rb - 0.0056, 0.070], [rb, 0.078], [rb, hw - 0.013], [rb + 0.0045, hw - 0.006], [lip, hw - 0.002], [lip, hw]];
  const prof = outer.slice(); for (let i = outer.length - 1; i >= 0; i--) prof.push([outer[i][0] - t, outer[i][1]]);
  prof.push(prof[0]);
  const barrel = G.lathe(prof, 64, 'z');
  // pastilla de montaje: círculo r=0.095 con agujero central y 5 de los espárragos
  const pr = 0.095, padT = 0.016, z0 = S.hubFace;
  const sh = new B3.Shape(); sh.absarc(0, 0, pr, 0, TWO_PI, false);
  const hole = new B3.Path(); hole.absarc(0, 0, WHEEL_SPEC.rim.bore / 2, 0, TWO_PI, true); sh.holes.push(hole);
  for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k * TWO_PI) / 5, h = new B3.Path(); h.absarc(Math.cos(a) * WHEEL_SPEC.rim.pcd / 2, Math.sin(a) * WHEEL_SPEC.rim.pcd / 2, 0.0098, 0, TWO_PI, true); sh.holes.push(h); }
  const pad = G.at(G.extrude(sh, padT, { bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 28 }), [0, 0, z0]);
  // radios: 5 pares divergentes inclinados hacia el labio
  const items = [{ g: barrel, m: M.rimFace }, { g: pad, m: M.alu }];
  const spokeL = 0.150, tilt = Math.atan2(0.040, spokeL);
  for (let k = 0; k < 5; k++) {
    const phi = Math.PI / 2 + (k * TWO_PI) / 5;
    for (const sgn of [-1, 1]) {
      const s = new B3.Shape(); const o0 = sgn * 0.0155, o1 = sgn * 0.0345, w0 = 0.0105, w1 = 0.0125;
      s.moveTo(0, o0 - w0); s.lineTo(spokeL, o1 - w1); s.lineTo(spokeL, o1 + w1); s.lineTo(0, o0 + w0); s.closePath();
      const sp = G.extrude(s, 0.0135, { bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 2 });
      sp.rotateY(-tilt); sp.translate(0.082, 0, z0 + 0.012); sp.rotateZ(phi);
      items.push({ g: sp, m: M.rimFace });
    }
  }
  // canal central oscuro (detrás de la tapa) y asiento cónico de cada birlo
  items.push({ g: G.at(G.cyl(0.0365, 0.0365, 0.002, 28, 'z'), [0, 0, z0 + padT + 0.001]), m: M.rimDark });
  for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k * TWO_PI) / 5; items.push({ g: G.at(G.cyl(0.0155, 0.0098, 0.004, 20, 'z'), [Math.cos(a) * WHEEL_SPEC.rim.pcd / 2, Math.sin(a) * WHEEL_SPEC.rim.pcd / 2, z0 + padT - 0.002]), m: M.steelDark }); }
  return G.mergeMats(items);
}

// -------------------------------------------------------------------------------------
// Geometría: tuerca, espárragos, maza, disco, calipers, nudillo...
// -------------------------------------------------------------------------------------
function buildNutGeometry(M) {
  const af = WHEEL_SPEC.nut.af, h = WHEEL_SPEC.nut.height, R = af / Math.sqrt(3);
  // cuerpo hexagonal + chaflán superior + cara de asiento cónico + hueco roscado oscuro
  const body = G.at(G.hex(af, h * 0.78), [0, h * 0.39, 0]);
  const chamfer = G.at(G.cyl(af * 0.43, R * 0.97, h * 0.22, 6, 'y'), [0, h * 0.78 + h * 0.11, 0]);   // cono de 6 lados (chaflán)
  const seat = G.at(G.cyl(R * 0.95, af * 0.36, h * 0.1, 12, 'y'), [0, h * 0.05, 0]);
  const hole = G.at(G.cyl(0.0068, 0.0068, 0.0016, 12, 'y'), [0, h + 0.0001, 0]);
  return G.mergeMats([{ g: body, m: M.zinc }, { g: chamfer, m: M.zinc }, { g: seat, m: M.steel }, { g: hole, m: M.rimDark }]);
}

function buildHub(S, M) {
  const z0 = S.hubFace - 0.0075 - 0.017;       // cara posterior de la brida
  const flange = G.at(G.cyl(0.0785, 0.0785, 0.017, 40, 'z'), [0, 0, z0 + 0.0085]);
  const pilot = G.at(G.cyl(0.0334, 0.0334, 0.0205, 36, 'z'), [0, 0, z0 + 0.017 + 0.0102]);
  const items = [{ g: flange, m: M.aluDark }, { g: pilot, m: M.steel }];
  for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k * TWO_PI) / 5; items.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.004, 14, 'z'), [Math.cos(a) * WHEEL_SPEC.rim.pcd / 2, Math.sin(a) * WHEEL_SPEC.rim.pcd / 2, z0 + 0.017 + 0.002]), m: M.steelDark }); }
  // nervaduras de la brida
  const ribs = []; for (let k = 0; k < 15; k++) ribs.push(G.at(G.box(0.012, 0.003, 0.012), [Math.cos((k / 15) * TWO_PI) * 0.0685, Math.sin((k / 15) * TWO_PI) * 0.0685, z0 + 0.002], [0, 0, (k / 15) * TWO_PI]));
  items.push({ g: G.merge(ribs), m: M.aluDark });
  return G.mergeMats(items);
}
function buildStuds(S, M) {
  const zb = S.hubFace - 0.0075 - 0.017 + 0.0;       // cara exterior de la brida de maza = hubFace - hatT
  const zBase = zb - 0.017, len = 0.0655 - zBase;     // desde dentro de la brida hasta dentro de la tuerca (punta 6 mm bajo la cara de la tuerca)
  const list = [];
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + (k * TWO_PI) / 5, x = Math.cos(a) * WHEEL_SPEC.rim.pcd / 2, y = Math.sin(a) * WHEEL_SPEC.rim.pcd / 2;
    list.push(G.at(G.stud(0.0070, len, 0.0050, 10), [x, y, zBase]));
    list.push(G.at(G.cyl(0.0090, 0.0090, 0.0045, 12, 'z'), [x, y, zBase + 0.0023]));     // cabeza moleteada dentro de la brida
  }
  return { geometry: G.merge(list), materials: [M.steel] };
}

function buildDisc(S, M, front) {
  const D = front ? WHEEL_SPEC.disc.front : WHEEL_SPEC.disc.rear, R = D.dia / 2, th = D.thick, plate = 0.0062;
  const zo = S.discOuterFace, zi = zo - th, rin = 0.0905;
  const hatT = 0.0075, zh1 = S.hubFace, zh0 = zh1 - hatT;
  const sh = new B3.Shape(); sh.absarc(0, 0, rin, 0, TWO_PI, false);                       // lámina del sombrero
  const hole = new B3.Path(); hole.absarc(0, 0, 0.0345, 0, TWO_PI, true); sh.holes.push(hole);
  for (let k = 0; k < 5; k++) { const a = Math.PI / 2 + (k * TWO_PI) / 5, h = new B3.Path(); h.absarc(Math.cos(a) * WHEEL_SPEC.rim.pcd / 2, Math.sin(a) * WHEEL_SPEC.rim.pcd / 2, 0.0096, 0, TWO_PI, true); sh.holes.push(h); }
  const hatPlate = G.at(G.extrude(sh, hatT, { curveSegments: 30 }), [0, 0, zh0]);
  const wall = G.lathe([[rin, zi], [rin, zh0], [rin - 0.0045, zh0], [rin - 0.0045, zi], [rin, zi]], 56, 'z');        // pared del sombrero
  const ring = (z0, z1) => G.lathe([[rin, z0], [R, z0], [R, z1], [rin, z1], [rin, z0]], 96, 'z');                  // platos de fricción
  const nV = front ? 36 : 30, vanes = [], vh = th - 2 * plate, vl = R - rin - 0.004, rm = (rin + R) / 2;           // aletas de ventilación inclinadas
  for (let k = 0; k < nV; k++) { const a = (k / nV) * TWO_PI, v = G.box(vl, 0.0042, vh); G.at(v, [rm * Math.cos(a), rm * Math.sin(a), zi + plate + vh / 2], [0, 0, a + 0.42]); vanes.push(v); }
  return G.mergeMats([{ g: hatPlate, m: M.rotor }, { g: wall, m: M.iron }, { g: ring(zo - plate, zo), m: M.rotor }, { g: ring(zi, zi + plate), m: M.rotor }, { g: G.merge(vanes), m: M.iron }]);
}

/** Todo lo del caliper se modela con el eje radial +X, tangencial Y, axial Z; después se gira al ángulo 'az' en el plano del disco */
function buildCaliper(S, M, front, discR, zi, zo) {
  const items = [], P = M.caliperPaint;
  const rTop = discR + 0.032, rBot = discR - 0.043, wT = front ? 0.190 : 0.150;
  const padT = 0.0155, gap = 0.0006;
  const zIn0 = zi - gap - padT - (front ? 0.036 : 0.044), zIn1 = zi - gap - padT;      // mitad interior
  const zOut0 = zo + gap + padT, zOut1 = zo + gap + padT + (front ? 0.034 : 0.020);      // mitad exterior
  const half = (z0, z1, w) => { const g = G.extrude(G.rrect(w, rTop - rBot, 0.012), z1 - z0, { bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 6 }); g.rotateZ(Math.PI / 2); return G.at(g, [(rTop + rBot) / 2, 0, z0]); };
  items.push({ g: half(zIn0, zIn1, wT), m: P }, { g: half(zOut0, zOut1, wT), m: P });
  items.push({ g: G.at(G.box(rTop - discR - 0.003, wT * 0.96, zOut1 - zIn0), [(rTop + discR + 0.003) / 2, 0, (zIn0 + zOut1) / 2]), m: P });   // puente sobre el disco
  const pr = front ? 0.0165 : 0.030, piston = (r, y, zFace, dir) => G.at(G.cyl(pr, pr, 0.006, 20, 'z'), [r, y, zFace + dir * 0.003]);
  const pis = front ? [piston(discR - 0.020, -0.045, zIn1, 1), piston(discR - 0.020, 0.045, zIn1, 1), piston(discR - 0.020, -0.045, zOut0, -1), piston(discR - 0.020, 0.045, zOut0, -1)] : [piston(discR - 0.020, 0, zIn1, 1)];
  items.push({ g: G.merge(pis), m: M.steel });
  items.push({ g: G.at(G.box(0.062, wT * 0.55, 0.0016), [rBot + 0.050, 0, zOut1 + 0.0007]), m: M.blackPaint });     // placa exterior
  [0.050, -0.050].forEach((y) => {                                                                                   // purgadores
    items.push({ g: G.at(G.cyl(0.0045, 0.0055, 0.014, 10, 'x'), [rTop + 0.003, y, (zIn0 + zIn1) / 2]), m: M.brass });
    items.push({ g: G.at(G.cyl(0.0058, 0.0058, 0.004, 10, 'x'), [rTop + 0.012, y, (zIn0 + zIn1) / 2]), m: M.rubber });
  });
  items.push({ g: G.at(G.cyl(0.0075, 0.0075, 0.016, 12, 'z'), [rTop - 0.020, -wT * 0.34, zIn0 - 0.006]), m: M.zinc });   // racor banjo
  [-1, 1].forEach((s) => {                                                                                           // orejas y tornillos de montaje
    items.push({ g: G.at(G.box(0.030, 0.034, 0.010), [rBot - 0.008, s * (wT / 2 - 0.012), zIn0 + 0.005]), m: P });
    items.push({ g: G.at(G.hex(0.021, 0.011, 'z'), [rBot - 0.008, s * (wT / 2 - 0.012), zIn0 - 0.004]), m: M.zinc });
  });
  if (!front) {   // pasadores deslizantes con fuelles y mecanismo del freno de estacionamiento (palanca + cable)
    [-1, 1].forEach((s) => { items.push({ g: G.at(G.cyl(0.0085, 0.0085, zOut1 - zIn0 + 0.020, 12, 'z'), [rBot + 0.050, s * (wT / 2 + 0.014), (zIn0 + zOut1) / 2]), m: M.steel }); items.push({ g: G.at(G.cyl(0.0105, 0.0105, 0.024, 12, 'z'), [rBot + 0.050, s * (wT / 2 + 0.014), zIn0 + 0.014]), m: M.rubber }); });
    items.push({ g: G.at(G.cyl(0.020, 0.020, 0.030, 18, 'z'), [discR - 0.040, 0.0, zIn0 - 0.012]), m: M.aluDark });
    items.push({ g: G.at(G.box(0.064, 0.012, 0.007), [discR - 0.058, 0.022, zIn0 - 0.028], [0, 0, 0.55]), m: M.steelDark });
    items.push({ g: G.tube([[discR - 0.070, 0.050, zIn0 - 0.030], [discR - 0.110, 0.080, zIn0 - 0.050], [discR - 0.150, 0.110, zIn0 - 0.100]], 0.0032, 14, 6), m: M.rubberSoft });
  }
  return G.mergeMats(items);
}

function buildPads(S, M, front, discR, zi, zo) {
  const padT = 0.0155, gap = 0.0006, fr = 0.0112, bk = padT - fr;
  const poly = (w0, w1, r0, r1) => { const sh = new B3.Shape(); sh.moveTo(r0, -w0 / 2); sh.lineTo(r1, -w1 / 2); sh.lineTo(r1, w1 / 2); sh.lineTo(r0, w0 / 2); sh.closePath(); return sh; };
  const r0 = discR - 0.055, r1 = discR - 0.012, wA = front ? 0.140 : 0.100, wB = front ? 0.156 : 0.112;
  const items = [];
  [[zi - gap - padT, false], [zo + gap, true]].forEach(([z0, outer]) => {
    const back = G.extrude(poly(wA, wB, r0, r1), bk, { curveSegments: 2 }), fric = G.extrude(poly(wA * 0.97, wB * 0.97, r0 + 0.002, r1 - 0.002), fr, {});
    items.push({ g: G.at(back, [0, 0, outer ? z0 + fr : z0]), m: M.steelDark });
    items.push({ g: G.at(fric, [0, 0, outer ? z0 : z0 + bk]), m: M.frictionPad });
    if (front) items.push({ g: G.at(G.box(0.012, 0.004, 0.001), [r1 - 0.004, 0, outer ? z0 + padT : z0 - 0.0005]), m: M.zinc });
  });
  return G.mergeMats(items);
}

function buildBracket(S, M, front, discR, zi, zo) {
  const items = [], wT = front ? 0.200 : 0.170, zA = zi - 0.060, zB = zo + 0.012;
  // brazos de la ménsula a cada lado del disco y puente interior
  items.push({ g: G.at(G.box(0.052, wT, 0.012), [discR - 0.052, 0, zA + 0.006]), m: M.coatedMetal });
  [-1, 1].forEach((s) => {
    items.push({ g: G.at(G.box(0.062, 0.016, zB - zA), [discR - 0.020, s * (wT / 2 - 0.008), (zA + zB) / 2]), m: M.coatedMetal });
    items.push({ g: G.at(G.hex(0.021, 0.012, 'z'), [discR - 0.050, s * (wT / 2 - 0.018), zA - 0.006]), m: M.zinc });
  });
  return G.mergeMats(items);
}

function buildKnuckle(S, M, front, rd) {
  const items = [];
  const zb = S.hubFace - 0.0275;     // cara frontal de la caja del rodamiento
  items.push({ g: G.at(G.cyl(0.055, 0.060, 0.082, 36, 'z'), [0, 0, zb - 0.041]), m: M.aluCast });        // caja del rodamiento
  items.push({ g: G.at(G.cyl(0.070, 0.070, 0.012, 36, 'z'), [0, 0, zb - 0.088]), m: M.aluCast });         // brida interior
  // cuerpo hacia el amortiguador (ojales de abrazadera) y rótula inferior
  items.push({ g: G.beam([0, 0.030, zb - 0.080], [0.0, 0.205, zb - 0.100], 0.060, 0.030), m: M.aluCast });
  items.push({ g: G.at(G.cyl(0.033, 0.033, 0.090, 20, 'y'), [0, 0.215, zb - 0.100]), m: M.aluCast });
  items.push({ g: G.at(G.cyl(0.013, 0.013, 0.094, 14, 'y'), [0.045 * rd, 0.215, zb - 0.100]), m: M.zinc });     // perno de abrazadera
  items.push({ g: G.beam([0, -0.025, zb - 0.075], [0, -0.130, zb - 0.100], 0.060, 0.034), m: M.aluCast });
  items.push({ g: G.at(G.cyl(0.021, 0.026, 0.040, 16, 'y'), [0, -0.135, zb - 0.100]), m: M.steelDark });
  // brazo de dirección (solo adelante) o ménsula de la barra de convergencia (atrás)
  const sa = front ? -1 : 1;     // direccion delantera: el brazo apunta hacia el frente (cremallera delante del eje)
  items.push({ g: G.beam([0, -0.01, zb - 0.075], [sa * rd * 0.120, -0.05, zb - 0.110], 0.034, 0.028), m: M.aluCast });
  items.push({ g: G.at(G.cyl(0.0105, 0.0125, 0.026, 14, 'y'), [sa * rd * 0.122, -0.05, zb - 0.110]), m: M.steelDark });
  // orejas de montaje del caliper en el nudillo (cara de la brida)
  items.push({ g: G.at(G.box(0.044, 0.060, 0.014), [rd * (front ? 0.095 : -0.095), 0.0, zb - 0.080]), m: M.aluCast });
  // guardapolvo
  const shield = G.lathe([[0.040, zb - 0.0005], [0.148, zb - 0.0005], [0.150, zb - 0.0020], [0.040, zb - 0.0020]].reverse(), 60, 'z');
  return { knuckle: G.mergeMats(items), shield: { geometry: shield, materials: [M.steelDark] } };
}

// -------------------------------------------------------------------------------------
// Sistema de ruedas
// -------------------------------------------------------------------------------------
export class WheelSystem {
  /** reg: PartRegistry · opts: { spec, caliperColor, hideGlb } */
  constructor(reg, opts = {}) {
    this.reg = reg; this.A = reg.A; this.M = reg.mats; this.opts = opts;
    const t = WHEEL_SPEC.tire, rimDia = t.rim_in * 0.0254;
    this.S = {
      OD: rimDia + 2 * t.section * t.aspect, section: t.section, rimR: rimDia / 2, beadHalf: (WHEEL_SPEC.rim.width_in * 0.0254) / 2 - 0.0005,
      rimHalf: (WHEEL_SPEC.rim.width_in * 0.0254) / 2, rimWell: rimDia / 2 - 0.0185, hubFace: WHEEL_SPEC.rim.et,
      discOuterFace: -0.012, blocks: opts.treadBlocks || 36,
    };
    if (opts.caliperColor !== undefined) this.M.caliperPaint.color.set(opts.caliperColor);
    this.corners = {}; this.anims = []; this.torqueSetting = WHEEL_SPEC.nut.torque_Nm; this.glbHidden = [];
    this._build();
  }

  _build() {
    const reg = this.reg, M = this.M, S = this.S;
    const tireGeo = buildTire(S, M); const tex = buildTireTextures(tireGeo, S);
    const tireMat = new B3.MeshStandardMaterial({ color: 0xffffff, map: tex.map, bumpMap: tex.bump, bumpScale: 1.6, roughness: 0.9, metalness: 0, envMapIntensity: 0.35 });
    const rimGeo = buildRim(S, M), nutGeo = buildNutGeometry(M), hubGeo = buildHub(S, M), studGeo = buildStuds(S, M);
    const discF = buildDisc(S, M, true), discR = buildDisc(S, M, false);
    // reutiliza la misma geometría en las 4 ruedas (misma BufferGeometry, mallas distintas)
    const calF = buildCaliper(S, M, true, WHEEL_SPEC.disc.front.dia / 2, S.discOuterFace - WHEEL_SPEC.disc.front.thick, S.discOuterFace);
    const calR = buildCaliper(S, M, false, WHEEL_SPEC.disc.rear.dia / 2, S.discOuterFace - WHEEL_SPEC.disc.rear.thick, S.discOuterFace);
    const padF = buildPads(S, M, true, WHEEL_SPEC.disc.front.dia / 2, S.discOuterFace - WHEEL_SPEC.disc.front.thick, S.discOuterFace);
    const padR = buildPads(S, M, false, WHEEL_SPEC.disc.rear.dia / 2, S.discOuterFace - WHEEL_SPEC.disc.rear.thick, S.discOuterFace);
    const brkF = buildBracket(S, M, true, WHEEL_SPEC.disc.front.dia / 2, S.discOuterFace - WHEEL_SPEC.disc.front.thick, S.discOuterFace);
    const brkR = buildBracket(S, M, false, WHEEL_SPEC.disc.rear.dia / 2, S.discOuterFace - WHEEL_SPEC.disc.rear.thick, S.discOuterFace);
    const capGeo = G.mergeMats([{ g: G.at(G.lathe([[0.0001, 0], [0.034, 0], [0.0365, 0.002], [0.0365, 0.006], [0.030, 0.0105], [0.0001, 0.0118]], 36, 'z')), m: M.plasticBlack }, { g: G.at(G.torus(0.0345, 0.0012, 4, 28, 'z'), [0, 0, 0.0052]), m: M.chrome }, { g: G.at(G.cyl(0.011, 0.011, 0.0008, 24, 'z'), [0, 0, 0.0121]), m: M.chrome }]);
    const valveGeo = G.mergeMats([{ g: G.at(G.cyl(0.0042, 0.0050, 0.026, 12, 'z'), [0, 0, 0]), m: M.brass }, { g: G.at(G.cyl(0.0062, 0.0062, 0.012, 12, 'z'), [0, 0, 0.018]), m: M.chrome }, { g: G.at(G.cyl(0.0125, 0.0125, 0.006, 16, 'z'), [0, 0, -0.012]), m: M.rubber }]);

    CORNERS.forEach((c, ci) => {
      const front = ci < 2, left = c[1] === 'L', rd = left ? 1 : -1;          // rd=+1: x_loc positivo = mundo -Z
      const wc = CAR.wheelCenter[c];
      const sys = reg.system('wheels');
      const pivot = new B3.Group(); pivot.name = `Wheel3D_${c}`; pivot.position.set(wc[0], wc[1], wc[2]); sys.add(pivot);
      const orient = new B3.Group(); orient.name = `Orient_${c}`; orient.rotation.y = left ? Math.PI / 2 : -Math.PI / 2; pivot.add(orient);
      const stat = new B3.Group(); stat.name = `Static_${c}`; orient.add(stat);
      const spin = new B3.Group(); spin.name = `Spin_${c}`; orient.add(spin);
      const name = { FL: 'delantera izquierda', FR: 'delantera derecha', RL: 'trasera izquierda', RR: 'trasera derecha' }[c];
      const exploWheel = [0, 0, 0.30];
      const add = (id, partId, nameEs, desc, geo, mat, parent, ex, extra = {}) => reg.add({ id: `${c}_${id}`, partId: `${c}_${partId}`, nameEs: `${nameEs} ${name}`, nameEn: `${c}_${id}`, system: 'wheels', group: 'Wheels', geo, mat, parent, explode: ex, desc, ...extra });
      const corner = { code: c, front, left, rd, pivot, orient, stat, spin, angle: 0, nutMeshes: [], nutState: [], parts: {} };

      // ---- giratorio: llanta, rin, tapa, válvula, tuercas, espárragos, maza, disco
      const tire = add('tire', 'wheel', 'Llanta 245/50R18', 'Llanta radial 245/50R18 con 4 ranuras circunferenciales, ranuras laterales oblicuas y texto en el costado.', tireGeo, tireMat, spin, exploWheel);
      const rim = add('rim', 'wheel', 'Rin de aluminio 18x8.5', 'Rin forjado 18x8.5J ET35, 5 pares de radios, 5x120, centro 66.9 mm.', rimGeo, M.rimFace, spin, exploWheel);
      const valve = add('valve', 'wheel', 'Valvula TPMS', 'Valvula de llenado con sensor TPMS.', valveGeo, M.brass, spin, exploWheel);
      valve.position.set(Math.cos(Math.PI / 2 + 0.63) * 0.2225, Math.sin(Math.PI / 2 + 0.63) * 0.2225, 0.058); valve.userData.basePos.copy(valve.position);
      const cap = add('cap', 'wheel', 'Tapa central', 'Tapa de centro de rin.', capGeo, M.plasticBlack, spin, [0, 0, 0.36]);
      cap.position.z = S.hubFace + 0.016; cap.userData.basePos.copy(cap.position);
      // tuercas independientes (5)
      for (let k = 0; k < 5; k++) {
        const a = Math.PI / 2 + (k * TWO_PI) / 5;
        const nut = add(`nut${k}`, `nut${k}`, `Tuerca M14x1.5 #${k + 1} de rueda`, `Tuerca hexagonal 22 mm, par ${WHEEL_SPEC.nut.torque_Nm} N·m (manual 2017 p.352). Doble clic para quitar/instalar.`, nutGeo, M.zinc, spin, [0, 0, 0.45 + 0.02 * k],
          { extra: { nutIndex: k, corner: c } });
        nut.rotation.x = Math.PI / 2;       // el eje del hexágono (Y) pasa a +Z
        nut.position.set(Math.cos(a) * WHEEL_SPEC.rim.pcd / 2, Math.sin(a) * WHEEL_SPEC.rim.pcd / 2, S.hubFace + 0.016);
        nut.userData.basePos.copy(nut.position);
        corner.nutMeshes.push(nut); corner.nutState.push({ installed: true, torque: WHEEL_SPEC.nut.torque_Nm, loose: 0, failed: false });
      }
      const hub = add('hub', 'hub', 'Maza de rueda', 'Brida de maza con rodamiento; pilotaje de 66.9 mm.', hubGeo, M.aluDark, spin, [0, 0, -0.10]);
      const studs = add('studs', 'hub', 'Espárragos M14x1.5 (x5)', 'Cinco espárragos M14x1.5 grado 10.9 prensados en la maza.', studGeo, M.steel, spin, [0, 0, 0.10]);
      corner.parts.hub = hub; corner.parts.studs = studs;     // para el nivel de detalle por distancia
      const disc = add('disc', 'disc', front ? 'Disco ventilado 321 mm' : 'Disco ventilado 315 mm', front ? 'Disco ventilado delantero de 321 mm con 36 aletas.' : 'Disco ventilado trasero de 315 mm con 30 aletas.', front ? discF : discR, M.rotor, spin, [0, 0, -0.16]);

      // ---- estático (no gira; adelante gira con la dirección porque el pivote es el de dirección)
      const dR = (front ? WHEEL_SPEC.disc.front : WHEEL_SPEC.disc.rear), zi = S.discOuterFace - dR.thick, zo = S.discOuterFace;
      const az = front ? (rd > 0 ? 0 : Math.PI) : (rd > 0 ? Math.PI : 0);      // adelante: caliper detrás de la rueda; atrás: delante
      const calGeo = front ? calF : calR, padGeo = front ? padF : padR, brkGeo = front ? brkF : brkR;
      const caliper = add('caliper', 'caliper', front ? 'Caliper 4 pistones' : 'Caliper flotante', front ? 'Caliper fijo de 4 pistones con purgadores y racor banjo.' : 'Caliper flotante de 1 pistón con freno de estacionamiento integrado (palanca y cable).', calGeo, M.caliperPaint, stat, [0, 0.20, -0.10]);
      caliper.rotation.z = az;
      const pads = add('pads', 'pads', 'Balatas', 'Balatas semimetálicas (friccion 11.2 mm + respaldo).', padGeo, M.frictionPad, stat, [0, 0.12, -0.20]); pads.rotation.z = az;
      const bracket = add('bracket', 'bracket', 'Soporte del caliper', 'Ménsula de acero con guías para las balatas.', brkGeo, M.coatedMetal, stat, [0, 0.16, -0.15]); bracket.rotation.z = az;
      // manguera de freno (del cuerpo al racor del caliper)
      const r0 = dR.dia / 2 - 0.012, ca = Math.cos(az), sa = Math.sin(az), bj = (r, y, z) => [r * ca - y * sa, r * sa + y * ca, z];
      const bj0 = bj(dR.dia / 2 + 0.032 - 0.020, -(front ? 0.190 : 0.150) * 0.34, zi - 0.036 - 0.0155 - 0.012);
      const hosePts = [bj0, [bj0[0] * 0.8, bj0[1] * 0.8 + 0.03, bj0[2] - 0.035], [bj0[0] * 0.3 + rd * 0.0, 0.20, bj0[2] - 0.060], [rd * -0.02, 0.265, -0.150]];
      const hoseGeo = G.mergeMats([{ g: G.tube(hosePts, 0.0058, 24, 8), m: M.rubberSoft }, { g: G.at(G.cyl(0.0085, 0.0085, 0.016, 12, 'y'), [hosePts[3][0], hosePts[3][1] + 0.004, hosePts[3][2]]), m: M.zinc }, { g: G.at(G.cyl(0.0075, 0.0075, 0.014, 12, 'z'), [hosePts[0][0], hosePts[0][1], hosePts[0][2] + 0.002]), m: M.zinc }]);
      add('hose', 'caliper', 'Manguera de freno', 'Manguera flexible trenzada del cuerpo al caliper.', hoseGeo, M.rubberSoft, stat, [0, 0.25, -0.20]);
      const kn = buildKnuckle(S, M, front, rd);
      add('knuckle', 'knuckle', front ? 'Nudillo de direccion' : 'Portamaza trasero', 'Fundicion de aluminio con caja de rodamiento, ojales de abrazadera y rotula.', kn.knuckle, M.aluCast, stat, [0, 0, -0.32]);
      add('shield', 'knuckle', 'Guardapolvo del freno', 'Lámina de acero que protege el disco del polvo.', kn.shield, M.steelDark, stat, [0, 0, -0.30]);

      // dependencias de desmontaje (misma semántica que EngineAssembly)
      const nutIds = [0, 1, 2, 3, 4].map((k) => `nut${k}`);
      const defs = { wheel: { after: nutIds, name: 'Rueda (llanta + rin + tapa)' }, caliper: { after: ['wheel'], name: 'Caliper y manguera' }, pads: { after: ['caliper'], name: 'Balatas' }, bracket: { after: ['pads'], name: 'Soporte del caliper' },
        disc: { after: ['wheel', 'bracket'], name: 'Disco' }, hub: { after: ['disc'], name: 'Maza y espárragos' }, knuckle: { after: ['hub'], name: 'Nudillo' } };
      nutIds.forEach((id, k) => { defs[id] = { after: [], name: `Tuerca #${k + 1}` }; });
      corner.graph = new DisassemblyGraph(defs);
      this.corners[c] = corner;
    });
    this._hideGlbWheels();
  }

  _hideGlbWheels() {
    const A = this.A, keep = [];
    A.meshes.forEach((m) => { if (/wheel(FL|FR|BL|BR)/i.test(m.name)) { m.visible = false; this.glbHidden.push(m); } else keep.push(m); });
    // las mallas ocultas salen de AppState.meshes (si no, el rayo podría seleccionarlas aun invisibles)
    A.meshes.length = 0; keep.forEach((m) => A.meshes.push(m));
  }
  setGlbWheelsVisible(on) {
    const A = this.A;
    this.glbHidden.forEach((m) => { m.visible = on; const i = A.meshes.indexOf(m); if (on && i < 0) A.meshes.push(m); if (!on && i >= 0) A.meshes.splice(i, 1); });
    Object.values(this.corners).forEach((c) => { c.pivot.visible = !on; });
  }

  // ---------------------------------------------------------------- desmontaje
  /** key: 'wheel' | 'nut0'..'nut4' | 'caliper' | 'pads' | 'bracket' | 'disc' | 'hub' | 'knuckle' */
  remove(c, key, opts = {}) {
    const cn = this.corners[c];
    if (cn.graph.canRemove(key)) { const ex = this.extraBlockers ? this.extraBlockers(c, key) : []; if (ex.length) { notify(`Bloqueo mecanico: para quitar [${cn.graph.name(key)}] (${c}) primero: ${ex.join(', ')}`, 'warn'); return { ok: false, blockers: ex }; } }
    const r = cn.graph.remove(key);
    if (!r.ok) { notify(`Bloqueo mecanico: para quitar [${cn.graph.name(key)}] (${c}) primero: ${r.blockers.map((b) => cn.graph.name(b)).join(', ')}`, 'warn'); return r; }
    this._slide(c, key, false); if (key.startsWith('nut')) cn.nutState[+key.slice(3)].installed = false;
    return r;
  }
  install(c, key, torque = this.torqueSetting) {
    const cn = this.corners[c];
    const exI = this.extraInstallBlockers && cn.graph.removed.has(key) ? this.extraInstallBlockers(c, key) : [];
    if (exI.length) { notify(`No se puede instalar [${cn.graph.name(key)}] (${c}): primero instala ${exI.join(', ')}`, 'warn'); return { ok: false, reason: exI.join(', ') }; }
    const r = cn.graph.install(key);
    if (!r.ok) { notify(`No se puede instalar [${cn.graph.name(key)}] (${c}): ${r.reason}`, 'warn'); return r; }
    if (key.startsWith('nut')) {
      const k = +key.slice(3), st = cn.nutState[k]; st.installed = true; st.torque = torque; this._applyNutTorque(cn, k);
    }
    this._slide(c, key, true); return r;
  }
  toggleMesh(mesh) {
    const u = mesh.userData; if (!u.partId) return false;
    const m = /^(FL|FR|RL|RR)_(.+)$/.exec(u.partId); if (!m) return false;
    const [, c, key] = m; const cn = this.corners[c];
    if (cn.graph.removed.has(key)) { const r = this.install(c, key); if (r.ok) notify(`${cn.graph.name(key)} (${c}) instalada`, 'ok'); }
    else { const r = this.remove(c, key); if (r.ok) notify(`${cn.graph.name(key)} (${c}) retirada`, 'ok'); }
    return true;
  }
  _applyNutTorque(cn, k) {
    const st = cn.nutState[k], F = this.opts.Fastener, mesh = cn.nutMeshes[k];
    let looseness = 0, failed = false;
    if (F) { const f = new F({ name: 'Tuerca de rueda M14x1.5', d_mm: 14, pitch_mm: 1.5, grade: '10.9', torque_Nm: WHEEL_SPEC.nut.torque_Nm }); const res = f.install(st.torque); looseness = f.looseness; failed = res.proofRatio > 1.0; st.state = res.state; st.preload_kN = res.preload_N / 1000; }
    else { const fr = st.torque / WHEEL_SPEC.nut.torque_Nm; looseness = clamp(1 - fr, 0, 1); failed = fr > 1.6; st.state = failed ? 'fallado' : fr < 0.5 ? 'flojo (precarga baja)' : 'ok'; }
    st.loose = looseness; st.failed = failed;
    const wob = looseness > 0.45 ? looseness : 0; mesh.userData.looseOffset = wob * 0.004; mesh.userData.looseTilt = wob * 0.05;
    mesh.material.emissive && mesh.material.emissive.setHex(failed ? 0x551111 : 0x000000);
    if (failed) notify(`Tuerca #${k + 1}: ${st.torque} N·m excede el límite -> espárrago estirado`, 'error'); else if (looseness > 0.45) notify(`Tuerca #${k + 1} floja (${st.torque} N·m, manual ${WHEEL_SPEC.nut.torque_Nm})`, 'warn');
  }
  setTorque(Nm) { this.torqueSetting = Nm; }
  /** instala o aprieta todo a 190 N·m en estrella */
  reinstallAll(torque = WHEEL_SPEC.nut.torque_Nm) {
    Object.values(this.corners).forEach((cn) => {
      const order = ['knuckle', 'hub', 'disc', 'bracket', 'pads', 'caliper', 'wheel', ...NUT_ORDER_STAR.map((k) => `nut${k}`)];
      order.forEach((key) => { if (cn.graph.removed.has(key)) { cn.graph.removed.delete(key); this.reg.setVisible(`${cn.code}_${key}`, true); this.reg.meshesOf(`${cn.code}_${key}`).forEach((m) => this._resetPose(m)); } });
      cn.nutState.forEach((s, k) => { s.installed = true; s.torque = torque; this._applyNutTorque(cn, k); });
    });
  }
  _resetPose(m) { const A = this.A, u = m.userData; m.position.copy(u.basePos).addScaledVector(u.explodeVector, A.explosionRatio || 0); u.slide = 0; }

  _slide(c, key, installing) {
    const cn = this.corners[c], meshes = this.reg.meshesOf(`${c}_${key}`);
    meshes.forEach((m) => { m.visible = true; const dir = key.startsWith('nut') || key === 'wheel' ? [0, 0, 1] : key === 'caliper' || key === 'pads' || key === 'bracket' ? [0, 1, -0.3] : [0, 0, -1]; this.anims.push({ m, t: 0, dur: 0.38, dir, dist: key === 'wheel' ? 0.34 : key.startsWith('nut') ? 0.12 : 0.22, install: installing }); });
  }

  // ---------------------------------------------------------------- efectos sobre la simulación
  effects() {
    let missingWheels = 0, looseNuts = 0, missingNuts = 0;
    Object.values(this.corners).forEach((cn) => {
      if (cn.graph.removed.has('wheel')) missingWheels++;
      else cn.nutState.forEach((s) => { if (!s.installed) missingNuts++; else if (s.loose > 0.45 || s.failed) looseNuts++; });
    });
    return { missingWheels, missingNuts, looseNuts, safe: missingWheels === 0 && missingNuts === 0 && looseNuts === 0 };
  }

  /** nivel de detalle por distancia: a mas de 6 m no se dibujan espárragos ni maza (quedan detras de las tuercas y los rayos) */
  _lod(cn, dt) {
    cn._lodT = (cn._lodT || 0) - dt; if (cn._lodT > 0) return; cn._lodT = 0.3;
    const cam = this.A.camera; if (!cam || !cn.pivot) return; cn.pivot.getWorldPosition(this._lodV || (this._lodV = new B3.Vector3()));
    const far = cam.position.distanceTo(this._lodV) > 6 && (this.A.explosionRatio || 0) < 0.01;
    if (!cn.graph.removed.has('hub')) ['studs', 'hub'].forEach((k) => { const m = cn.parts[k]; if (m && !this.anims.some((a) => a.m === m)) m.visible = !far; });
  }
  /** disco de desenfoque de movimiento (textura radial con estrias) pegado a la cara exterior del rin */
  _makeBlur(cn) {
    if (!this._blurTex) {
      const { texture } = canvasTexture(256, 256, (c, w, h) => {
        c.clearRect(0, 0, w, h); const cx = w / 2, R = w / 2;
        const g = c.createRadialGradient(cx, cx, R * 0.16, cx, cx, R); g.addColorStop(0, 'rgba(120,124,130,0)'); g.addColorStop(0.22, 'rgba(118,122,128,0.55)'); g.addColorStop(0.9, 'rgba(150,154,160,0.60)'); g.addColorStop(1, 'rgba(150,154,160,0)');
        c.fillStyle = g; c.beginPath(); c.arc(cx, cx, R, 0, Math.PI * 2); c.fill();
        let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
        for (let i = 0; i < 260; i++) { const a = rnd() * Math.PI * 2, r0 = R * (0.2 + rnd() * 0.3), r1 = R * (0.55 + rnd() * 0.42), v = 90 + Math.floor(rnd() * 120); c.strokeStyle = `rgba(${v},${v + 3},${v + 8},${0.10 + rnd() * 0.18})`; c.lineWidth = 1 + rnd() * 2.2; c.beginPath(); c.arc(cx, cx, r0 + (r1 - r0) * rnd(), a, a + 0.25 + rnd() * 0.9); c.stroke(); }
      }, { anisotropy: 4 }); this._blurTex = texture;
    }
    const S = this.S, mat = new B3.MeshBasicMaterial({ map: this._blurTex, transparent: true, opacity: 0, depthWrite: false, side: B3.DoubleSide, fog: false });
    const mesh = new B3.Mesh(new B3.CircleGeometry(S.rimR + 0.012, 48), mat); mesh.name = `Blur_${cn.code}`; mesh.position.z = S.rimHalf + 0.002; mesh.raycast = () => {}; mesh.renderOrder = 5; mesh.visible = false; cn.spin.add(mesh); return mesh;
  }

  // ---------------------------------------------------------------- actualización por cuadro
  update(dt, veh) {
    const A = this.A, w = veh ? veh.s.w : [0, 0, 0, 0], steer = veh ? veh.s.delta : 0, vkmh = veh ? Math.abs(veh.s.vx) * 3.6 : 0;
    CORNERS.forEach((c, i) => {
      const cn = this.corners[c];
      this._lod(cn, dt);
      // giro visible: el paso por cuadro se limita a 17 grados (menos de la mitad del paso de 72 grados entre rayos) para evitar el efecto "rueda de carreta"
      // (rayos que parecen frenarse o girar al reves a alta velocidad); a partir de ~18 rad/s un disco translucido simula el desenfoque de movimiento
      cn.angle = (cn.angle + clamp(w[i] * dt, -0.30, 0.30)) % TWO_PI;
      cn.spin.rotation.z = (cn.left ? 1 : -1) * cn.angle;
      if (!cn.blur) { cn.blur = this._makeBlur(cn); }
      { const sp = Math.abs(w[i]), k = clamp((sp - 16) / 30, 0, 1), vis = k > 0.01 && !cn.graph.removed.has('wheel') && (A.explosionRatio || 0) < 0.02; cn.blur.visible = vis; if (vis) cn.blur.material.opacity = 0.78 * k * k * (3 - 2 * k); }
      if (cn.front) cn.pivot.rotation.y = steer;
      // ruedas con tuercas flojas o faltantes vibran al rodar
      let shake = 0; if (!cn.graph.removed.has('wheel')) { const bad = cn.nutState.filter((s) => !s.installed || s.loose > 0.45).length; shake = bad ? Math.min(1, vkmh / 120) * Math.min(1, bad / 3) * 0.012 : 0; }
      cn.spin.position.x = shake ? Math.sin(A.clockT * 70 + i) * shake : 0; cn.spin.position.y = shake ? Math.cos(A.clockT * 83 + i) * shake : 0;
      cn.nutMeshes.forEach((m) => { m.rotation.y = m.userData.looseTilt ? Math.sin(A.clockT * 5 + m.userData.nutIndex) * m.userData.looseTilt : 0; });
    });
    // animaciones de deslizamiento al quitar/instalar piezas
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; const k = clamp(a.t / a.dur, 0, 1), e = k * k * (3 - 2 * k), f = a.install ? 1 - e : e;
      const u = a.m.userData, base = u.basePos, ex = u.explodeVector, r = A.explosionRatio || 0;
      const off = f * a.dist, lo = (u.looseOffset || 0) * (a.install ? e : 0);
      a.m.position.set(base.x + ex.x * r + a.dir[0] * off, base.y + ex.y * r + a.dir[1] * off, base.z + ex.z * r + a.dir[2] * off + lo);
      if (k >= 1) { if (!a.install) a.m.visible = false; else a.m.position.set(base.x + ex.x * r, base.y + ex.y * r, base.z + ex.z * r + lo); this.anims.splice(i, 1); }
    }
  }
}
