// =====================================================================================
// camaro_interior_parts.mjs - Geometria del interior (funciones puras: devuelven { geometry, materials } por pieza)
// Convenciones: cada constructor define su marco local. Los elementos del tablero miran hacia +Z local (se colocan con rotation.y = PI para
// que miren al conductor, es decir hacia -Z de mundo). Los de piso/consola tienen +Y arriba y +Z hacia el frente del auto.
// Geometria propia (capa b3): sin CapsuleGeometry ni BufferGeometryUtils; todo se fusiona con G.mergeMats.
// =====================================================================================
/* global B3 */
import { G, canvasTexture } from './camaro_parts_common.mjs';

const PI = Math.PI, TAU = Math.PI * 2;
const V = (x, y, z) => new B3.Vector3(x, y, z);

// ------------------------------------------------------------------ materiales de interior
export function interiorMaterials(M) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.55, ...o });
  const P = (o) => new B3.MeshPhysicalMaterial({ envMapIntensity: 0.9, ...o });
  // grano de piel (bump) y tejido, generados en canvas
  const grain = (size, seed, k = 1, rep = 4) => canvasTexture(size, size, (c, w, h) => {
    let s = seed; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h * 0.12 * k; i++) { const x = r() * w, y = r() * h, v = 112 + r() * 30; c.fillStyle = `rgba(${v},${v},${v},0.55)`; c.beginPath(); c.arc(x, y, 1.8, 0, TAU); c.fill(); }
  }, { srgb: false, repeat: [rep, rep], anisotropy: 4 });
  const knurl = canvasTexture(128, 8, (c, w, h) => { c.fillStyle = '#666'; c.fillRect(0, 0, w, h); for (let i = 0; i < 32; i++) { c.fillStyle = '#ddd'; c.fillRect(i * 4, 0, 2, h); } }, { srgb: false, anisotropy: 4 });
  const perf = canvasTexture(256, 256, (c, w, h) => {      // centro de asiento perforado: fondo cuero + puntos oscuros + costura
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#3a3a3a'; for (let y = 6; y < h; y += 12) for (let x = ((y / 12) % 2) * 6 + 3; x < w; x += 12) { c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill(); }
  }, { repeat: [3, 3], anisotropy: 4 });
  const stitchTex = canvasTexture(128, 16, (c, w, h) => { c.fillStyle = '#0d0d0e'; c.fillRect(0, 0, w, h); c.fillStyle = '#e07a22'; for (let i = 0; i < 16; i++) c.fillRect(i * 8 + 1, h / 2 - 1.5, 5, 3); }, { repeat: [1, 1], anisotropy: 4 });
  const rimLeather = canvasTexture(256, 64, (c, w, h) => {   // piel del aro con costura naranja al frente
    c.fillStyle = '#16161a'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { const v = 20 + Math.random() * 20; c.fillStyle = `rgb(${v},${v},${v + 2})`; c.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    c.fillStyle = '#e07a22'; for (let x = 0; x < w; x += 8) { c.fillRect(x + 1, h * 0.22, 5, 2.4); c.fillRect(x + 1, h * 0.76, 5, 2.4); }
  }, { srgb: true, anisotropy: 8 });
  return {
    leatherBlack: S({ color: 0x141416, roughness: 0.55, metalness: 0, bumpMap: grain(128, 7, 1, 30).texture, bumpScale: 0.05 }),
    leatherSeat: S({ color: 0x9c4417, roughness: 0.6, metalness: 0, bumpMap: grain(128, 11, 1, 40).texture, bumpScale: 0.05, side: B3.DoubleSide }),
    leatherSeatDark: S({ color: 0x0d0c0d, roughness: 0.62, metalness: 0, bumpMap: grain(128, 13, 1, 40).texture, bumpScale: 0.05, side: B3.DoubleSide }),
    seatPerf: S({ color: 0xffffff, map: perf.texture, roughness: 0.6, metalness: 0, bumpMap: grain(128, 17, 1, 40).texture, bumpScale: 0.04, side: B3.DoubleSide }),
    seatPerfOrange: S({ color: 0xa9481a, map: perf.texture, roughness: 0.6, metalness: 0, bumpMap: grain(128, 19, 1, 40).texture, bumpScale: 0.04, side: B3.DoubleSide }),
    dashSoft: S({ color: 0x18181a, roughness: 0.8, metalness: 0 }),
    piano: P({ color: 0x040405, metalness: 0.2, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 }),
    satin: S({ color: 0x2a2b2e, roughness: 0.42, metalness: 0.5 }),
    aluBrushed: S({ color: 0xb9bdc4, metalness: 0.9, roughness: 0.38 }),
    knurlAlu: S({ color: 0xc9ccd2, metalness: 0.95, roughness: 0.3, bumpMap: knurl.texture, bumpScale: 0.6 }),
    chromeTrim: S({ color: 0xe8eaee, metalness: 1.0, roughness: 0.08, envMapIntensity: 1.1 }),
    rimLeather: S({ color: 0xffffff, map: rimLeather.texture, roughness: 0.52, metalness: 0 }),
    stitch: S({ color: 0xffffff, map: stitchTex.texture, roughness: 0.6, side: B3.DoubleSide }),
    pedalRubber: S({ color: 0x0a0a0b, roughness: 0.9, metalness: 0 }),
    pedalAlu: S({ color: 0xaeb2b8, metalness: 0.9, roughness: 0.34 }),
    ledAmber: new B3.MeshBasicMaterial({ color: 0x3a2204 }), ledRed: new B3.MeshBasicMaterial({ color: 0x300808 }),
    ledGreen: new B3.MeshBasicMaterial({ color: 0x06280e }), ledWhite: new B3.MeshBasicMaterial({ color: 0x303030 }),
    mirrorGlass: S({ color: 0xb4bec6, metalness: 0.55, roughness: 0.05, emissive: 0x0a0d11, envMapIntensity: 1.4 }),
    seatBeltWebbing: S({ color: 0x1b1b1e, roughness: 0.9 }),
    _tex: { knurl: knurl.texture, perf: perf.texture, rimLeather: rimLeather.texture },
  };
}

// ------------------------------------------------------------------ utilidades de forma
/** rectangulo redondeado como B3.Path (para agujeros) */
export function rrectPath(w, h, r) {
  const p = new B3.Path(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2);
  p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r); p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r); p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y); return p;
}
/** poligono con esquinas achaflanadas (octagono irregular) centrado: cx = chaflan horizontal, cyT/cyB = chaflan vertical sup/inf */
export function chamferShape(w, h, cx, cyT, cyB) {
  const s = new B3.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + cx, y); s.lineTo(x - cx, y); s.lineTo(x, y - cyT); s.lineTo(x, -y + cyB); s.lineTo(x - cx, -y); s.lineTo(-x + cx, -y); s.lineTo(-x, -y + cyB); s.lineTo(-x, y - cyT); s.closePath(); return s;
}
/** anillo estriado (knurl): n dientes, radio exterior Ro, interior Ri, ancho w (a lo largo de +Z, de z=0 a z=w) */
export function knurledRing(Ro, Ri, n, w, tooth = 0.0007) {
  const s = new B3.Shape();
  for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, r = i % 2 ? Ro - tooth : Ro; if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath(); if (Ri > 0) { const h = new B3.Path(); h.absarc(0, 0, Ri, 0, TAU, true); s.holes.push(h); }
  return G.extrude(s, w, { curveSegments: 6 });
}
/** disco con perfil lathe en +Z */
const disc = (r, h, seg = 28, z0 = 0) => G.at(G.cyl(r, r, h, seg, 'z'), [0, 0, z0 + h / 2]);
/** caja redondeada de lados achaflanados (extrusion con bisel) centrada */
export function pillow(w, h, d, r = 0.01, bevel = 0.004, seg = 3) {
  const g = G.extrude(G.rrect(w - 2 * bevel, h - 2 * bevel, Math.max(0.0005, r - bevel)), d - 2 * bevel, { bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: seg, curveSegments: 5 });
  g.translate(0, 0, -(d - 2 * bevel) / 2); return g;
}
/** texturas de pequenos iconos para botones */
export function iconTexture(draw, size = 64, bg = '#1a1b1e', fg = '#e8ecf0') {
  // los iconos se dibujan en un lienzo de 64 u. LOGICAS pero se rasterizan a 6x (384 px): nitidos de cerca, con mipmaps y anisotropia alta
  const SS = 6;
  const t = canvasTexture(size * SS, size * SS, (c) => { c.scale(SS, SS); c.fillStyle = bg; c.fillRect(0, 0, size, size); c.strokeStyle = fg; c.fillStyle = fg; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round'; draw(c, size, size); }, { anisotropy: 16 });
  t.texture.generateMipmaps = true; t.texture.minFilter = B3.LinearMipmapLinearFilter; t.texture.magFilter = B3.LinearFilter; return t;
}
export const ICONS = {
  power: (c, w, h) => { c.beginPath(); c.arc(w / 2, h / 2 + 2, 15, -2.2, -0.94 + PI, false); c.stroke(); c.beginPath(); c.moveTo(w / 2, 10); c.lineTo(w / 2, h / 2 - 2); c.stroke(); },
  plus: (c, w, h) => { c.beginPath(); c.moveTo(w / 2, 16); c.lineTo(w / 2, h - 16); c.moveTo(16, h / 2); c.lineTo(w - 16, h / 2); c.stroke(); },
  minus: (c, w, h) => { c.beginPath(); c.moveTo(16, h / 2); c.lineTo(w - 16, h / 2); c.stroke(); },
  cancel: (c, w, h) => { c.beginPath(); c.arc(w / 2, h / 2, 16, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(w / 2 - 11, h / 2 + 11); c.lineTo(w / 2 + 11, h / 2 - 11); c.stroke(); },
  cruiseSet: (c, w, h) => { c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.fillText('SET', w / 2, h / 2 + 4); c.font = 'bold 22px sans-serif'; c.fillText('-', w / 2, h / 2 + 24); },
  cruiseRes: (c, w, h) => { c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.fillText('RES', w / 2, h / 2 + 4); c.font = 'bold 22px sans-serif'; c.fillText('+', w / 2, h / 2 + 24); },
  speaker: (c, w, h) => { c.beginPath(); c.moveTo(14, 26); c.lineTo(24, 26); c.lineTo(36, 14); c.lineTo(36, 50); c.lineTo(24, 38); c.lineTo(14, 38); c.closePath(); c.fill(); c.beginPath(); c.arc(38, 32, 10, -0.9, 0.9); c.stroke(); },
  mute: (c, w, h) => { ICONS.speaker(c, w, h); c.beginPath(); c.moveTo(10, 54); c.lineTo(54, 10); c.stroke(); },
  next: (c, w, h) => { c.beginPath(); c.moveTo(14, 18); c.lineTo(32, 32); c.lineTo(14, 46); c.closePath(); c.fill(); c.beginPath(); c.moveTo(34, 18); c.lineTo(52, 32); c.lineTo(34, 46); c.closePath(); c.fill(); },
  prev: (c, w, h) => { c.beginPath(); c.moveTo(50, 18); c.lineTo(32, 32); c.lineTo(50, 46); c.closePath(); c.fill(); c.beginPath(); c.moveTo(30, 18); c.lineTo(12, 32); c.lineTo(30, 46); c.closePath(); c.fill(); },
  voice: (c, w, h) => { c.beginPath(); c.roundRect ? c.roundRect(24, 10, 16, 28, 8) : c.rect(24, 10, 16, 28); c.stroke(); c.beginPath(); c.arc(32, 34, 14, 0.15 * PI, 0.85 * PI); c.stroke(); c.beginPath(); c.moveTo(32, 48); c.lineTo(32, 56); c.stroke(); },
  phone: (c, w, h) => { c.beginPath(); c.moveTo(16, 22); c.quadraticCurveTo(14, 12, 24, 14); c.lineTo(28, 26); c.quadraticCurveTo(24, 30, 30, 38); c.quadraticCurveTo(38, 44, 42, 40); c.lineTo(52, 44); c.quadraticCurveTo(54, 54, 44, 50); c.quadraticCurveTo(22, 46, 16, 22); c.fill(); },
  mode: (c, w, h) => { c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.fillText('SRC', w / 2, h / 2 + 7); },
  hazard: (c, w, h) => { c.lineWidth = 5; c.beginPath(); c.moveTo(w / 2, 8); c.lineTo(w - 8, h - 12); c.lineTo(8, h - 12); c.closePath(); c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(w / 2, 24); c.lineTo(w - 22, h - 20); c.lineTo(22, h - 20); c.closePath(); c.stroke(); },
  stab: (c, w, h) => { c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.fillText('OFF', w / 2, 56); c.lineWidth = 3; c.beginPath(); c.moveTo(18, 38); c.lineTo(46, 38); c.moveTo(14, 44); c.lineTo(50, 44); c.stroke(); c.beginPath(); c.moveTo(20, 30); c.quadraticCurveTo(32, 8, 44, 30); c.lineTo(20, 30); c.fill(); },
  parkP: (c, w, h) => { c.lineWidth = 4; c.beginPath(); c.arc(w / 2, h / 2, 22, 0, TAU); c.stroke(); c.font = 'bold 30px sans-serif'; c.textAlign = 'center'; c.fillText('P', w / 2, h / 2 + 10); },
  up: (c, w, h) => { c.beginPath(); c.moveTo(16, 40); c.lineTo(32, 18); c.lineTo(48, 40); c.stroke(); },
  down: (c, w, h) => { c.beginPath(); c.moveTo(16, 24); c.lineTo(32, 46); c.lineTo(48, 24); c.stroke(); },
  lock: (c, w, h) => { c.fillRect(18, 30, 28, 22); c.beginPath(); c.arc(w / 2, 30, 10, PI, 0); c.stroke(); },
  mirror: (c, w, h) => { c.beginPath(); c.ellipse(w / 2, h / 2, 18, 12, 0, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(w / 2, h / 2 - 8); c.lineTo(w / 2, h / 2 + 8); c.stroke(); },
};

// ------------------------------------------------------------------ rejilla redonda de ventilacion (HVAC)
/** Devuelve { housing, ring, hslats, vslats, puck } en marco local (centro 0,0,0; +Z hacia el conductor). R = radio exterior del bisel */
export function buildRoundVent(M, I, R = 0.046) {
  const housing = [], ring = [], hs = [], vs = [], puck = [];
  const Rin = R - 0.0065, Rr = R - 0.004;
  // bisel y garganta
  housing.push({ g: G.at(G.lathe([[Rin - 0.002, -0.034], [Rin - 0.002, -0.004], [R, -0.004], [R, 0.000], [R - 0.0012, 0.0045], [Rin + 0.0015, 0.0045], [Rin + 0.001, 0.0010], [Rin - 0.002, 0.0010]], 48, 'z'), [0, 0, 0]), m: I.chromeTrim });
  housing.push({ g: G.at(G.lathe([[0.0001, -0.034], [Rin - 0.002, -0.034]], 24, 'z'), [0, 0, 0]), m: M.plasticBlack });
  // anillo giratorio moleteado (temperatura / ventilador)
  ring.push({ g: G.at(knurledRing(Rr, Rin + 0.001, 60, 0.0065, 0.00055), [0, 0, -0.0010]), m: I.knurlAlu });
  ring.push({ g: G.at(G.torus(Rr - 0.0006, 0.0012, 6, 48, 'z'), [0, 0, 0.0056]), m: I.chromeTrim });
  // indicador (punto) del anillo
  ring.push({ g: G.at(G.cyl(0.0016, 0.0016, 0.001, 8, 'z'), [0, Rr - 0.003, 0.0058]), m: M.plasticRed });
  // aletas horizontales (5) recortadas por el circulo interior
  const rr = Rin - 0.0035;
  for (let i = -2; i <= 2; i++) {
    const y = i * rr * 0.34, hw = Math.sqrt(Math.max(0.00001, rr * rr - y * y));
    hs.push({ g: G.at(G.box(hw * 2 - 0.001, 0.0045, 0.0008), [0, y, 0.0005]), m: M.plasticGray });
    hs.push({ g: G.at(G.box(hw * 2 - 0.001, 0.0012, 0.020), [0, y, -0.012]), m: M.plasticBlack });
  }
  hs.push({ g: G.at(G.cyl(0.0012, 0.0012, rr * 2, 6, 'y'), [0, 0, -0.012]), m: M.steelDark });
  // aletas verticales (6) detras
  for (let i = -2; i <= 3; i++) {
    const x = (i - 0.5) * rr * 0.30, hh = Math.sqrt(Math.max(0.00001, rr * rr - x * x));
    vs.push({ g: G.at(G.box(0.0012, hh * 2 - 0.001, 0.020), [x, 0, -0.024]), m: M.plasticBlack });
  }
  vs.push({ g: G.at(G.cyl(0.0012, 0.0012, rr * 2, 6, 'x'), [0, 0, -0.024]), m: M.steelDark });
  // perilla central de direccion
  puck.push({ g: G.at(G.cyl(0.0055, 0.0065, 0.0042, 18, 'z'), [0, 0, 0.0030]), m: I.chromeTrim });
  puck.push({ g: G.at(G.cyl(0.0014, 0.0014, 0.014, 6, 'z'), [0, 0, -0.005]), m: M.steelDark });
  return { housing: G.mergeMats(housing), ring: G.mergeMats(ring), hslats: G.mergeMats(hs), vslats: G.mergeMats(vs), puck: G.mergeMats(puck) };
}

/** rejilla lateral (extremos del tablero): carcasa + aletas + ruedita de apertura */
export function buildSideVent(M, I, R = 0.036) {
  const housing = [], hs = [], wheel = [];
  housing.push({ g: G.at(G.lathe([[R - 0.006, -0.03], [R - 0.006, -0.002], [R, -0.002], [R, 0.002], [R - 0.002, 0.004], [R - 0.0075, 0.004]], 40, 'z'), [0, 0, 0]), m: I.chromeTrim });
  housing.push({ g: G.at(G.lathe([[0.0001, -0.03], [R - 0.006, -0.03]], 20, 'z'), [0, 0, 0]), m: M.plasticBlack });
  const rr = R - 0.0075;
  for (let i = -3; i <= 3; i++) { const y = i * rr * 0.27, hw = Math.sqrt(Math.max(0.00001, rr * rr - y * y)); hs.push({ g: G.at(G.box(hw * 2 - 0.001, 0.0035, 0.0007), [0, y, 0.0005]), m: M.plasticGray }); hs.push({ g: G.at(G.box(hw * 2 - 0.001, 0.001, 0.016), [0, y, -0.010]), m: M.plasticBlack }); }
  hs.push({ g: G.at(G.cyl(0.001, 0.001, rr * 2, 6, 'y'), [0, 0, -0.010]), m: M.steelDark });
  wheel.push({ g: G.at(knurledRing(0.0075, 0.0, 14, 0.004, 0.0005), [0, 0, 0]), m: I.knurlAlu });
  return { housing: G.mergeMats(housing), hslats: G.mergeMats(hs), wheel: G.mergeMats(wheel) };
}

// ------------------------------------------------------------------ pantalla MyLink de 7" con bisel hexagonal
/** { bezel, glass (plano con UV 0..1), knob, home } ; ancho de cristal 0.152 x 0.091 (7" 5:3). +Z hacia el conductor */
export const SCREEN_W = 0.152, SCREEN_H = 0.091;
export function buildMyLink(M, I) {
  const W = 0.262, H = 0.130, t = 0.014;
  const outer = chamferShape(W, H, 0.022, 0.026, 0.020), hole = rrectPath(SCREEN_W + 0.002, SCREEN_H + 0.002, 0.003);
  outer.holes.push(hole);
  const front = G.extrude(outer, 0.008, { bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.0016, bevelSegments: 2, curveSegments: 6 });
  const items = [{ g: G.at(front, [0, 0, -0.004]), m: I.piano }];
  // caja trasera hueca (da profundidad cuando se ve desde un angulo)
  items.push({ g: G.at(G.box(W - 0.014, H - 0.014, 0.05), [0, 0, -0.03]), m: M.plasticBlack });
  // marco metalico fino alrededor del cristal
  const rim = G.extrude((() => { const s = rrectPath(SCREEN_W + 0.0045, SCREEN_H + 0.0045, 0.004); const sh = new B3.Shape(s.getPoints(8)); sh.holes.push(rrectPath(SCREEN_W, SCREEN_H, 0.003)); return sh; })(), 0.0012, { curveSegments: 4 });
  items.push({ g: G.at(rim, [0, 0, 0.0036]), m: I.satin });
  const glass = new B3.PlaneGeometry(SCREEN_W, SCREEN_H); glass.translate(0, 0, 0.0034);
  // remates: tornillos ocultos / tira inferior
  items.push({ g: G.at(G.box(0.060, 0.0025, 0.002), [0, -H / 2 + 0.0035, 0.0045]), m: I.satin });
  return { bezel: G.mergeMats(items), glass, W, H };
}
/** perilla de volumen (pulsable/giratoria) y boton HOME bajo la pantalla */
export function buildKnobSmall(M, I, r = 0.0105, h = 0.012) {
  const it = [{ g: G.at(knurledRing(r, 0, 28, h * 0.78, 0.0005), [0, 0, 0]), m: I.knurlAlu }, { g: G.at(G.cyl(r * 0.78, r * 0.78, 0.0015, 24, 'z'), [0, 0, h * 0.78 + 0.0004]), m: I.satin }, { g: G.at(G.cyl(0.0012, 0.0012, 0.001, 6, 'z'), [0, r * 0.55, h * 0.78 + 0.0015]), m: M.plasticWhite }];
  return G.mergeMats(it);
}
/** boton circular/rect. con textura de icono. shape: 'round' | 'rect'. Devuelve {cap (con textura), base} en +Z */
export function buildButton(M, I, kind, w, h, tex, depth = 0.005) {
  const mat = new B3.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.1, envMapIntensity: 0.5 });
  let capGeo;
  if (kind === 'round') { capGeo = new B3.CylinderGeometry(w / 2, w / 2 + 0.0004, depth, 28); capGeo.rotateX(PI / 2); }
  else { capGeo = G.extrude(G.rrect(w, h, Math.min(w, h) * 0.22), depth, { bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0008, bevelSegments: 2, curveSegments: 4 }); capGeo.translate(0, 0, -depth / 2); }
  // las UV de caras frontales: mapeo plano en XY normalizado
  const p = capGeo.attributes.position, uv = capGeo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / (kind === 'round' ? w : h) + 0.5);
  const bg = G.at(kind === 'round' ? G.cyl(w / 2 + 0.0012, w / 2 + 0.0012, 0.002, 28, 'z') : G.box(w + 0.0024, h + 0.0024, 0.002), [0, 0, -depth / 2 - 0.0005]);
  return { cap: { geometry: capGeo, materials: [mat] }, base: G.mergeMats([{ g: bg, m: I.satin }]) };
}

// ------------------------------------------------------------------ palanca de cambios (automatica 8L45)
/** palanca con su fuelle; marco local: origen en el punto de pivote (base), +Y arriba. lever apunta a +Y. */
export function buildShifter(M, I) {
  const lever = [], boot = [];
  lever.push({ g: G.at(G.cyl(0.0058, 0.0066, 0.060, 16, 'y'), [0, 0.030, 0]), m: I.chromeTrim });
  // perilla de piel (perfil lathe) con costura
  const prof = [[0.001, 0.058], [0.009, 0.060], [0.0145, 0.068], [0.0170, 0.080], [0.0165, 0.092], [0.0135, 0.102], [0.008, 0.108], [0.0001, 0.1095]];
  lever.push({ g: G.lathe(prof, 28, 'y'), m: I.leatherBlack });
  lever.push({ g: G.at(G.torus(0.0168, 0.0007, 5, 28, 'y'), [0, 0.086, 0]), m: I.stitch });
  lever.push({ g: G.at(G.torus(0.0094, 0.0014, 6, 24, 'y'), [0, 0.0615, 0]), m: I.chromeTrim });
  // boton de liberacion de P (frente)
  lever.push({ g: G.at(G.box(0.014, 0.020, 0.005), [0, 0.078, 0.0172]), m: M.plasticBlack });
  // fuelle: faldon de piel (se mantiene en el punto de pivote, solo gira su parte alta)
  boot.push({ g: G.at(G.lathe([[0.042, 0.000], [0.040, 0.004], [0.0275, 0.016], [0.0165, 0.030], [0.0120, 0.040]], 28, 'y'), [0, 0, 0]), m: I.leatherBlack });
  boot.push({ g: G.at(G.torus(0.0275, 0.0007, 5, 28, 'y'), [0, 0.016, 0]), m: I.stitch });
  boot.push({ g: G.at(G.torus(0.042, 0.0016, 6, 32, 'y'), [0, 0.001, 0]), m: I.chromeTrim });
  return { lever: G.mergeMats(lever), boot: G.mergeMats(boot) };
}

/** placa PRND (canvas dinamico). Devuelve { plate (geometria), canvas, tex } -- el sistema repinta la letra activa */
export function buildGearPlate(M, I) {
  const w = 0.020, h = 0.105;
  const cv = canvasTexture(256, 1280, (c, W, H) => { c.fillStyle = '#050506'; c.fillRect(0, 0, W, H); }, { anisotropy: 16 });
  const plate = G.at(G.extrude(G.rrect(w, h, 0.003), 0.0015, { curveSegments: 4 }), [0, 0, 0]);
  const face = new B3.PlaneGeometry(w - 0.002, h - 0.002); face.translate(0, 0, 0.0017);
  return { plate: G.mergeMats([{ g: plate, m: I.piano }]), face, canvas: cv.canvas, ctx: cv.ctx, tex: cv.texture, w, h };
}

// ------------------------------------------------------------------ pedales
/** Pedal del acelerador (organo): bisagra en el piso; marco local con origen en la bisagra; el pedal sube por +Y' y se inclina hacia el conductor (-Z) */
export function buildAccelPedal(M, I) {
  const it = [];
  it.push({ g: G.at(G.cyl(0.006, 0.006, 0.060, 12, 'x'), [0, 0, 0]), m: M.steelDark });
  it.push({ g: G.at(G.box(0.012, 0.130, 0.006), [0, 0.065, 0.004]), m: M.steelDark });                // brazo
  const pad = [];
  pad.push({ g: G.at(G.box(0.054, 0.108, 0.010), [0, 0.098, -0.008], [-0.12, 0, 0]), m: M.plasticBlack });
  for (let i = 0; i < 9; i++) pad.push({ g: G.at(G.box(0.050, 0.0032, 0.003), [0, 0.056 + i * 0.0105, -0.0155 - i * 0.0012], [-0.12, 0, 0]), m: I.pedalRubber });
  return { arm: G.mergeMats(it), pad: G.mergeMats(pad) };
}
/** Pedal del freno (colgante): pivote arriba. Origen = pivote; brazo hacia -Y; almohadilla ancha */
export function buildBrakePedal(M, I) {
  const it = [];
  it.push({ g: G.at(G.cyl(0.007, 0.007, 0.070, 12, 'x'), [0, 0, 0]), m: M.steelDark });
  it.push({ g: G.at(G.box(0.016, 0.150, 0.008), [0, -0.075, 0.0], [0.10, 0, 0]), m: M.steelDark });
  const pad = [];
  pad.push({ g: G.at(G.box(0.092, 0.080, 0.012), [0, -0.158, -0.017], [0.10, 0, 0]), m: M.plasticBlack });
  for (let i = 0; i < 7; i++) pad.push({ g: G.at(G.box(0.088, 0.0035, 0.0035), [0, -0.126 - i * 0.0105, -0.0245 + i * 0.0010], [0.10, 0, 0]), m: I.pedalRubber });
  pad.push({ g: G.at(G.box(0.092, 0.006, 0.014), [0, -0.121, -0.014], [0.10, 0, 0]), m: I.pedalAlu });
  return { arm: G.mergeMats(it), pad: G.mergeMats(pad) };
}
/** Descansa-pie (pedal muerto) */
export function buildDeadPedal(M, I) {
  const it = [];
  it.push({ g: G.at(G.box(0.112, 0.130, 0.010), [0, 0, 0], [-0.62, 0, 0]), m: M.coatedMetal });
  for (let i = 0; i < 8; i++) it.push({ g: G.at(G.box(0.100, 0.0035, 0.003), [0, -0.050 + i * 0.0142, 0.0], [-0.62, 0, 0]).translate(0, 0, 0), m: I.pedalAlu });
  it.push({ g: G.at(G.box(0.120, 0.024, 0.030), [0, -0.072, 0.050]), m: M.plasticBlack });
  return G.mergeMats(it);
}

// ------------------------------------------------------------------ espejo retrovisor interior sin marco
/** origen en el punto de montaje (el boton del parabrisas); el espejo cuelga hacia -Y y se orienta a -Z (conductor) */
export function buildRearMirror(M, I) {
  const mount = [], head = [], glass = [];
  mount.push({ g: G.at(G.cyl(0.011, 0.012, 0.007, 16, 'y'), [0, -0.0035, 0]), m: M.plasticBlack });
  mount.push({ g: G.at(G.cyl(0.0042, 0.0042, 0.026, 10, 'y'), [0, -0.020, 0]), m: M.steelDark });
  mount.push({ g: G.at(G.sphere(0.0095, 14, 10), [0, -0.034, 0]), m: M.plasticBlack });
  // cuerpo del espejo: extrusion redondeada (ancho 0.225, alto 0.058, fondo 0.026), origen en la rotula
  const body = pillow(0.228, 0.060, 0.028, 0.022, 0.006, 4); body.translate(0, -0.034 - 0.0, -0.012);
  head.push({ g: body, m: I.piano });
  head.push({ g: G.at(G.box(0.046, 0.016, 0.012), [0, -0.034, -0.002]), m: M.plasticBlack });
  // botones (OnStar) y sensor
  [[-0.012, I.chromeTrim], [0, M.plasticBlue], [0.012, M.plasticRed]].forEach(([x, m]) => head.push({ g: G.at(G.cyl(0.0042, 0.0042, 0.003, 12, 'z'), [x, -0.040, 0.0125]), m }));
  head.push({ g: G.at(G.cyl(0.0035, 0.0035, 0.002, 12, 'z'), [0.085, -0.052, 0.0145]), m: I.ledGreen });
  // cristal (plano al frente -Z->cara hacia el conductor: normal -Z)
  const gp = new B3.PlaneGeometry(0.218, 0.050, 1, 1); gp.rotateY(PI); gp.translate(0, -0.034, -0.0262);
  return { mount: G.mergeMats(mount), head: G.mergeMats(head), glass: gp, glassMat: I.mirrorGlass };
}

// ------------------------------------------------------------------ portavasos (tapa corrediza) de la consola
export function buildCupholders(M, I) {
  const it = [], lid = [];
  [-0.043, 0.043].forEach((x) => {
    it.push({ g: G.at(G.lathe([[0.0275, -0.004], [0.0345, -0.004], [0.0360, 0.000], [0.0345, 0.0035], [0.0300, 0.0035]], 32, 'y'), [x, 0, 0]), m: I.satin });
    it.push({ g: G.at(G.cyl(0.0295, 0.0295, 0.0012, 32, 'y'), [x, -0.0034, 0]), m: M.rubber });
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; it.push({ g: G.at(G.box(0.0022, 0.0016, 0.012), [x + Math.cos(a) * 0.0272, 0.0006, Math.sin(a) * 0.0272], [0, -a + PI / 2, 0]), m: M.rubber }); }
  });
  lid.push({ g: G.at(G.box(0.170, 0.0035, 0.092), [0, 0, 0]), m: I.piano });
  lid.push({ g: G.at(G.box(0.060, 0.0018, 0.004), [0, 0.002, 0.040]), m: I.satin });
  return { base: G.mergeMats(it), lid: G.mergeMats(lid) };
}

// ------------------------------------------------------------------ panel superior de la consola (placa de piano) con huecos decorativos
export function buildConsolePlate(M, I, w = 0.136, d = 0.250) {
  const it = [];
  it.push({ g: G.at(pillow(w, d, 0.006, 0.014, 0.0022, 3), [0, 0, 0], [PI / 2, 0, 0]), m: I.piano });
  it.push({ g: G.at(G.box(w + 0.003, 0.0016, d + 0.003), [0, -0.0030, 0]), m: I.satin });
  return G.mergeMats(it);
}
/** interruptor basculante del freno de estacionamiento electronico (pull-up). Origen en el pivote. */
export function buildEPB(M, I) {
  const it = [];
  it.push({ g: G.at(pillow(0.030, 0.018, 0.004, 0.005, 0.0012, 2), [0, 0.0015, 0], [PI / 2, 0, 0]), m: I.satin });
  const lever = [{ g: G.at(G.box(0.020, 0.0105, 0.0085), [0, 0.0055, 0]), m: I.chromeTrim }, { g: G.at(G.box(0.020, 0.0030, 0.0090), [0, 0.0105, 0]), m: M.plasticBlack }];
  const tex = iconTexture(ICONS.parkP, 64, '#09090a');
  const icon = new B3.PlaneGeometry(0.008, 0.008); icon.rotateX(-PI / 2); icon.translate(0, 0.0036, -0.0185);
  return { base: G.mergeMats(it), lever: G.mergeMats(lever), icon, tex };
}
/** selector rotativo de modo de manejo (Nieve/Tour/Sport/Pista): anillo moleteado + cara con muesca */
export function buildDriveModeKnob(M, I) {
  const it = [];
  it.push({ g: G.at(knurledRing(0.0245, 0.0, 36, 0.011, 0.0007), [0, 0, 0]).applyMatrix4(new B3.Matrix4().makeRotationX(-PI / 2)), m: I.knurlAlu });
  it.push({ g: G.at(G.cyl(0.0190, 0.0190, 0.0016, 36, 'y'), [0, 0.0114, 0]), m: I.satin });
  it.push({ g: G.at(G.box(0.0022, 0.0012, 0.0085), [0, 0.0128, -0.0125]), m: M.plasticWhite });
  const base = [{ g: G.at(G.lathe([[0.0265, 0.000], [0.0285, 0.002], [0.0275, 0.0045]], 36, 'y'), [0, -0.0035, 0]), m: I.chromeTrim }];
  return { knob: G.mergeMats(it), base: G.mergeMats(base) };
}
