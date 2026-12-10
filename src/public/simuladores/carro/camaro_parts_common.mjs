// =====================================================================================
// camaro_parts_common.mjs - Núcleo compartido de los módulos *_3d.mjs
//   · Constantes medidas sobre el GLB del proyecto (mundo, metros, +Z frente, +X piloto, +Y arriba)
//   · Biblioteca de materiales PBR
//   · Constructores de geometría para la capa b3 (sin CapsuleGeometry ni BufferGeometryUtils)
//   · PartRegistry: crea las mallas y las registra en AppState.meshes (despiece, selección y clic funcionan solos)
//   · DisassemblyGraph: dependencias "quita esto antes que aquello" (tuercas -> rueda -> caliper -> disco ...)
//   · maskGlb*: elimina del GLB (por componentes conectados) lo que las piezas procedurales reemplazan
// Usa el espacio B3 global (capa de geometria/escena propia, dibujada con Babylon.js) igual que camaro_visuals.mjs.
// =====================================================================================

/* global B3 */

// -------------------------------------------------------------------------------------
// 1) Medidas del modelo (verificadas con el arnés de pruebas sobre el GLB cargado por viewer.js)
// -------------------------------------------------------------------------------------
export const CAR = {
  wheelbase: 2.815,
  length: 4.78,
  wheelCenter: { FL: [0.81, 0.351, 1.476], FR: [-0.81, 0.351, 1.477], RL: [0.81, 0.351, -1.339], RR: [-0.81, 0.351, -1.339] },
  // Bisagras (mundo): las que ya usa viewer.js
  hinge: {
    doorL: [0.84, 0.75, 0.66], doorR: [-0.84, 0.75, 0.66], hood: [0, 0.98, 0.88], trunk: [0, 0.98, -1.75], steering: [0.37, 0.90, 0.26],
  },
  steeringColumnTilt_deg: 22,
  // Vano motor del prompt: +Z 1.10..1.80, Y 0.40..0.95, X centrado
  engine: { crankY: 0.45, blockZ0: 1.16, blockZ1: 1.56 },
};

// Especificación de rueda/llanta. Fuente: manual 2017 (par 190 N·m, pág. 352), ESTIMATES.wheelStud (M14x1.5) y getjerry.com (M14x1.5, 5x120).
// ⚠ El prompt hablaba de 245/55R18 y M12: 245/55R18 mide 0.726 m (el GLB mide 0.699-0.704) y la rosca real del Camaro es M14x1.5.
export const WHEEL_SPEC = {
  tire: { section: 0.245, aspect: 0.50, rim_in: 18 },          // 245/50R18 -> OD 0.702 m (coincide con el GLB y con ESTIMATES.tires.allSeason18)
  rim: { width_in: 8.5, et: 0.035, pcd: 0.120, bore: 0.0669, studs: 5 },
  nut: { thread: 'M14x1.5', pitch_mm: 1.5, af: 0.022, height: 0.0205, torque_Nm: 190 },   // 22 mm = ancho entre caras ISO 4032 de M14
  disc: { front: { dia: 0.321, thick: 0.032 }, rear: { dia: 0.315, thick: 0.025 } },
};
export const tireOD = (t = WHEEL_SPEC.tire) => t.rim_in * 0.0254 + 2 * t.section * t.aspect;

// -------------------------------------------------------------------------------------
// 2) Utilidades pequeñas
// -------------------------------------------------------------------------------------
const V3 = (x, y, z) => new B3.Vector3(x, y, z);
export const D2R = Math.PI / 180;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

let toastTimer = 0;
/** Aviso flotante (reemplaza a alert para no interrumpir la simulación) */
export function notify(msg, kind = 'info') {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('toast3d');
  if (!el) {
    el = document.createElement('output'); el.id = 'toast3d'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:50;max-width:70vw;padding:9px 16px;border-radius:8px;font:600 12px Inter,system-ui,sans-serif;color:#fff;background:rgba(20,24,30,.92);border:1px solid #3a4452;box-shadow:0 6px 24px rgba(0,0,0,.5);pointer-events:none;transition:opacity .25s;opacity:0';
    document.body.appendChild(el);
  }
  el.textContent = msg; el.style.borderColor = kind === 'warn' ? '#f0883e' : kind === 'error' ? '#da3633' : kind === 'ok' ? '#2ea043' : '#3a4452';
  el.style.opacity = '1'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.style.opacity = '0'; }, 3800);
}

/** Textura de canvas (para letras de llanta, banda con costillas, pantallas, etc.) */
export function canvasTexture(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); draw(ctx, w, h);
  const t = new B3.CanvasTexture(c);
  t.anisotropy = opts.anisotropy ?? 8; t.encoding = opts.srgb === false ? B3.LinearEncoding : B3.sRGBEncoding;
  if (opts.repeat) { t.wrapS = t.wrapT = B3.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  if (opts.wrapS) t.wrapS = opts.wrapS; if (opts.wrapT) t.wrapT = opts.wrapT;
  return { texture: t, canvas: c, ctx };
}

// -------------------------------------------------------------------------------------
// 3) Materiales PBR
// -------------------------------------------------------------------------------------
export function makeMaterials() {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 0.7, ...o });
  const P = (o) => new B3.MeshPhysicalMaterial({ envMapIntensity: 0.8, ...o });
  return {
    alu: S({ color: 0xc3c7cd, metalness: 0.92, roughness: 0.34 }),          // aluminio maquinado / pulido
    aluCast: S({ color: 0x9aa0a7, metalness: 0.82, roughness: 0.58 }),      // aluminio fundido (bloque, tapas)
    aluDark: S({ color: 0x585d64, metalness: 0.8, roughness: 0.5 }),
    steel: S({ color: 0x8c9096, metalness: 0.92, roughness: 0.42 }),
    steelDark: S({ color: 0x3a3d42, metalness: 0.85, roughness: 0.52 }),
    stainless: S({ color: 0xb4b7ba, metalness: 0.95, roughness: 0.36 }),
    zinc: S({ color: 0xc9cdd2, metalness: 0.95, roughness: 0.28 }),         // tornillería zincada
    iron: S({ color: 0x4d4d51, metalness: 0.72, roughness: 0.62 }),         // hierro fundido gris
    rotor: S({ color: 0x777a7e, metalness: 0.9, roughness: 0.44 }),
    rubber: S({ color: 0x0e0e0f, metalness: 0, roughness: 0.93 }),
    rubberSoft: S({ color: 0x17171a, metalness: 0, roughness: 0.8 }),
    plasticBlack: S({ color: 0x141517, metalness: 0.05, roughness: 0.55 }),
    plasticGray: S({ color: 0x3b3e43, metalness: 0.05, roughness: 0.5 }),
    plasticBlue: S({ color: 0x1d4f9c, metalness: 0.05, roughness: 0.5 }),
    plasticRed: S({ color: 0xb01a22, metalness: 0.05, roughness: 0.45 }),
    plasticYellow: S({ color: 0xe8b410, metalness: 0.0, roughness: 0.5 }),
    plasticWhite: S({ color: 0xe9e6dc, metalness: 0.0, roughness: 0.4 }),
    ceramic: S({ color: 0xf0eee6, metalness: 0.0, roughness: 0.25 }),
    brass: S({ color: 0xb08d3c, metalness: 0.9, roughness: 0.36 }),
    copper: S({ color: 0xb4682f, metalness: 0.9, roughness: 0.38 }),
    chrome: S({ color: 0xe3e6ea, metalness: 1.0, roughness: 0.07 }),
    frictionPad: S({ color: 0x2b2a29, metalness: 0.1, roughness: 0.85 }),
    blackPaint: P({ color: 0x0c0c0d, metalness: 0.25, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    caliperPaint: P({ color: 0xb3121c, metalness: 0.25, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12 }),
    rimFace: P({ color: 0xdadde2, metalness: 0.82, roughness: 0.26, clearcoat: 0.5, clearcoatRoughness: 0.1 }),
    rimDark: S({ color: 0x24262a, metalness: 0.8, roughness: 0.4 }),
    coatedMetal: S({ color: 0x1b1c1e, metalness: 0.6, roughness: 0.5 }),    // E-coat negro de bastidores
    glassDark: S({ color: 0x080a0d, metalness: 0.0, roughness: 0.05 }),
    leather: S({ color: 0x15100e, metalness: 0, roughness: 0.62 }),
    leatherOrange: S({ color: 0xc2501a, metalness: 0, roughness: 0.6 }),
    carbon: S({ color: 0x17181a, metalness: 0.3, roughness: 0.4 }),
  };
}

// -------------------------------------------------------------------------------------
// 4) Geometría (todas devuelven BufferGeometry con normales y UV)
// -------------------------------------------------------------------------------------
function orient(g, axis) {
  if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}
function ensureNormals(g) { if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) g.setAttribute('uv', new B3.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }

function mergeGeos(geos) {
  let nv = 0, ni = 0;
  geos.forEach((g) => { ensureNormals(g); nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, vo * 3); nor.set(n.array, vo * 3); uv.set(u.array, vo * 2);
    if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io + i] = a[i] + vo; io += a.length; }
    else { for (let i = 0; i < p.count; i++) idx[io + i] = vo + i; io += p.count; }
    vo += p.count;
  }
  const out = new B3.BufferGeometry();
  out.setAttribute('position', new B3.BufferAttribute(pos, 3)); out.setAttribute('normal', new B3.BufferAttribute(nor, 3)); out.setAttribute('uv', new B3.BufferAttribute(uv, 2));
  out.setIndex(new B3.BufferAttribute(idx, 1));
  return out;
}

/** Curva helicoidal (resortes) */
class HelixCurve extends B3.Curve {
  constructor(R, turns, height, R2 = null) { super(); this.R = R; this.R2 = R2 ?? R; this.turns = turns; this.height = height; }
  getPoint(t, target = new B3.Vector3()) {
    const a = t * this.turns * Math.PI * 2, R = this.R + (this.R2 - this.R) * t;
    return target.set(Math.cos(a) * R, t * this.height - this.height / 2, Math.sin(a) * R);
  }
}

export const G = {
  box: (w, h, d) => new B3.BoxGeometry(w, h, d),
  /** cilindro/cono con eje 'x' | 'y' | 'z' */
  cyl: (rt, rb, h, seg = 24, axis = 'y', open = false) => orient(new B3.CylinderGeometry(rt, rb, h, seg, 1, open), axis),
  hex: (af, h, axis = 'y') => orient(new B3.CylinderGeometry(af / Math.sqrt(3), af / Math.sqrt(3), h, 6, 1), axis),
  sphere: (r, ws = 20, hs = 14) => new B3.SphereGeometry(r, ws, hs),
  /** toro con el eje del anillo en 'x' | 'y' | 'z' */
  torus: (R, r, rseg = 10, tseg = 32, axis = 'z') => { const g = new B3.TorusGeometry(R, r, rseg, tseg); if (axis === 'x') g.rotateY(Math.PI / 2); else if (axis === 'y') g.rotateX(Math.PI / 2); return g; },
  /** perfil [[r, h], ...] girado alrededor de 'axis' (r>0). Ordenar de abajo hacia arriba para normales hacia afuera. */
  lathe: (profile, seg = 32, axis = 'y') => orient(new B3.LatheGeometry(profile.map((p) => new B3.Vector2(p[0], p[1])), seg), axis),
  tube: (pts, r, tseg = 32, rseg = 8, closed = false, ctype = 'centripetal') => new B3.TubeGeometry(new B3.CatmullRomCurve3(pts.map((p) => V3(p[0], p[1], p[2])), closed, ctype), tseg, r, rseg, closed),
  helix: (R, wireR, turns, height, tseg = 160, rseg = 6, R2 = null) => new B3.TubeGeometry(new HelixCurve(R, turns, height, R2), tseg, wireR, rseg, false),
  extrude: (shape, depth, o = {}) => new B3.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14, ...o }),
  /** rectángulo redondeado centrado (Shape) */
  rrect: (w, h, r, s = null) => {
    s = s || new B3.Shape(); const x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2);
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  },
  circlePath: (r, n = 24) => { const p = new B3.Path(); p.absarc(0, 0, r, 0, Math.PI * 2, true); return p; },
  /** aplica posición/rotación(Euler XYZ, rad)/escala a una geometría y la devuelve */
  at: (g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => {
    const m = new B3.Matrix4().compose(V3(p[0], p[1], p[2]), new B3.Quaternion().setFromEuler(new B3.Euler(r[0], r[1], r[2], 'XYZ')), V3(s[0], s[1], s[2]));
    g.applyMatrix4(m); return g;
  },
  /** orienta una geometría cuyo eje largo es +Y para que vaya del punto a al punto b (centrada entre ambos) */
  between: (g, a, b) => {
    const A = V3(...a), B = V3(...b), d = B.clone().sub(A), L = d.length();
    const q = new B3.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.clone().normalize());
    g.applyMatrix4(new B3.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, V3(1, 1, 1)));
    return g;
  },
  /** cilindro de A a B */
  rod: (a, b, r, seg = 12, r2 = null) => { const L = V3(...a).distanceTo(V3(...b)); return G.between(new B3.CylinderGeometry(r2 ?? r, r, L, seg, 1), a, b); },
  /** viga rectangular de A a B (w en X local, h en Z local) */
  beam: (a, b, w, h) => { const L = V3(...a).distanceTo(V3(...b)); return G.between(new B3.BoxGeometry(w, L, h), a, b); },
  merge: (list) => mergeGeos(list.filter(Boolean)),
  /** [{g, m}] -> { geometry (con grupos por material), materials } */
  mergeMats: (items) => {
    const buckets = new Map();
    for (const it of items) { if (!it || !it.g) continue; if (!buckets.has(it.m)) buckets.set(it.m, []); buckets.get(it.m).push(it.g); }
    const mats = [...buckets.keys()], parts = mats.map((m) => mergeGeos(buckets.get(m)));
    const geometry = mergeGeos(parts); let start = 0;
    parts.forEach((p, i) => { const c = p.index.count; geometry.addGroup(start, c, i); start += c; });
    return { geometry, materials: mats };
  },
  /** tornillo/perno de cabeza hexagonal apuntando a +Y (cabeza arriba) */
  bolt: (af = 0.010, headH = 0.006, len = 0.02, shaftR = null) => {
    const sr = shaftR ?? af * 0.28;
    return G.merge([G.at(G.hex(af, headH), [0, headH / 2, 0]), G.at(G.cyl(sr, sr, len, 8), [0, -len / 2, 0])]);
  },
  /** espárrago con rosca (serie de anillos) apuntando a +Z, de z=0 a z=len */
  stud: (r, len, pitch = 0.0045, seg = 10) => {
    const prof = []; const n = Math.max(2, Math.floor(len / pitch));
    prof.push([0.0001, 0]);
    for (let i = 0; i < n; i++) { const z = i * pitch; prof.push([r * 0.86, z + pitch * 0.2], [r, z + pitch * 0.55], [r * 0.86, z + pitch * 0.9]); }
    prof.push([r * 0.9, len - 0.001], [r * 0.6, len], [0.0001, len]);
    return G.lathe(prof, seg, 'z');
  },
};

/** Convierte un conjunto de puntos 2D de círculos en un contorno convexo (banda de accesorios, cadenas) */
export function hullOfCircles(circles, perCircle = 28) {
  const pts = [];
  circles.forEach(([cx, cy, r]) => { for (let i = 0; i < perCircle; i++) { const a = (i / perCircle) * Math.PI * 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } });
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = []; for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  const upper = []; for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  upper.pop(); lower.pop(); return lower.concat(upper);   // antihorario
}

/** Banda plana cerrada a lo largo de un polígono 2D (x,y) en el plano z=zc, con ancho 'w' (en z) y espesor 't' hacia afuera */
export function bandAlong(poly, zc, w, t, uvLen = null) {
  const n = poly.length, pos = [], nor = [], uv = [], idx = []; let acc = 0; const lens = [0];
  for (let i = 1; i <= n; i++) { const a = poly[i - 1], b = poly[i % n]; acc += Math.hypot(b[0] - a[0], b[1] - a[1]); lens.push(acc); }
  const total = acc;
  for (let i = 0; i <= n; i++) {
    const p = poly[i % n], pp = poly[(i - 1 + n) % n], pn = poly[(i + 1) % n];
    let tx = pn[0] - pp[0], ty = pn[1] - pp[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    const nx = ty, ny = -tx;   // normal hacia afuera (polígono antihorario)
    for (const [dz, off, nz] of [[-w / 2, 0, 0], [w / 2, 0, 0]]) {
      // cara exterior
      pos.push(p[0] + nx * t, p[1] + ny * t, zc + dz); nor.push(nx, ny, 0); uv.push(lens[i] / (uvLen || total), dz > 0 ? 1 : 0);
    }
    for (const dz of [-w / 2, w / 2]) { pos.push(p[0], p[1], zc + dz); nor.push(-nx, -ny, 0); uv.push(lens[i] / (uvLen || total), dz > 0 ? 1 : 0); }
  }
  const stride = 4;
  for (let i = 0; i < n; i++) {
    const a = i * stride, b = (i + 1) * stride;
    idx.push(a, b, a + 1, a + 1, b, b + 1);              // exterior
    idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);  // interior (invertida)
    idx.push(a, a + 2, b, a + 2, b + 2, b);              // borde -z
    idx.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);  // borde +z
  }
  const g = new B3.BufferGeometry();
  g.setAttribute('position', new B3.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new B3.BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new B3.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx); g.userData.length = total;
  return g;
}

/** Posición y tangente sobre un polígono cerrado 2D a distancia s (para cadenas/correas animadas) */
export function polyAt(poly, s) {
  const n = poly.length; let total = 0; const seg = [];
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(L); total += L; }
  s = ((s % total) + total) % total;
  for (let i = 0; i < n; i++) { if (s <= seg[i]) { const a = poly[i], b = poly[(i + 1) % n], t = s / (seg[i] || 1); return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) }; } s -= seg[i]; }
  return { x: poly[0][0], y: poly[0][1], ang: 0 };
}

// -------------------------------------------------------------------------------------
// 5) Registro de piezas
// -------------------------------------------------------------------------------------
export const GROUP_ES = { Wheels: 'Ruedas y Frenos', Panels: 'Paneles de Carroceria', Chassis: 'Chasis y Mecanica', Glass: 'Cristales', Lights: 'Iluminacion', Interior: 'Direccion e Interior' };

export class PartRegistry {
  constructor(AppState) {
    this.A = AppState; this.mats = makeMaterials();
    this.root = new B3.Group(); this.root.name = 'Parts3D'; AppState.scene.add(this.root);
    this.systems = {}; this.parts = new Map(); this.all = [];
  }
  /** grupo contenedor (identidad en el mundo) de un sistema: 'engine', 'under', 'wheels', 'hinges', 'interior' */
  system(name) {
    if (!this.systems[name]) { const g = new B3.Group(); g.name = 'Sys_' + name; this.root.add(g); this.systems[name] = g; }
    return this.systems[name];
  }
  /**
   * Crea y registra una malla.
   * spec: { id, partId?, nameEs, nameEn?, system, group, geo | {geometry,materials}, mat, pos, rot, scale, parent, explode, desc, shadow, extra }
   */
  add(spec) {
    let geometry = spec.geo, materials = spec.mat;
    if (geometry && geometry.geometry) { materials = geometry.materials; geometry = geometry.geometry; }
    if (Array.isArray(materials) && materials.length === 1) materials = materials[0];     // un solo material: sin grupos
    if (spec.cloneMat) { if (Array.isArray(materials)) materials = materials.map((m) => m.clone()); else if (materials && materials.clone) materials = materials.clone(); }
    const mesh = spec.instanced ? new B3.InstancedMesh(geometry, materials, spec.instanced) : new B3.Mesh(geometry, materials);
    mesh.name = spec.id;
    const p = spec.pos || [0, 0, 0], r = spec.rot || [0, 0, 0];
    mesh.position.set(p[0], p[1], p[2]); mesh.rotation.set(r[0], r[1], r[2]);
    if (spec.scale) mesh.scale.set(spec.scale[0], spec.scale[1], spec.scale[2]);
    // Rendimiento: piezas del motor, vano, bajos, bisagras e interior quedan dentro o debajo de la carroceria; no proyectan sombra de piso al mapa solar
    // (ahorra decenas de draw calls por cuadro al abrir el capo sin afectar la iluminacion). Si reciben sombra del capo/chasis.
    const esInterno = ['engine', 'bay', 'elec', 'cabin', 'under', 'hinges', 'interior', 'rear'].includes(spec.system);
    mesh.castShadow = spec.shadow === true || (spec.shadow !== false && !esInterno);
    mesh.receiveShadow = spec.receive !== false;
    if (mesh.castShadow && !spec.instanced) { if (!geometry.boundingSphere) geometry.computeBoundingSphere(); if (geometry.boundingSphere.radius * Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z) < 0.08) mesh.castShadow = false; }
    const parent = spec.parent || this.system(spec.system || 'misc'); parent.add(mesh);
    const grp = spec.group || 'Chassis', ex = spec.explode || [0, 0, 0];
    const verts = geometry.attributes.position.count, tris = Math.round((geometry.index ? geometry.index.count : verts) / 3);
    mesh.userData = {
      basePos: mesh.position.clone(), explodeVector: V3(ex[0], ex[1], ex[2]), group: grp, groupEs: GROUP_ES[grp] || grp,
      nameEs: spec.nameEs || spec.id, nameEn: spec.nameEn || spec.id, desc: spec.desc || '', verts, tris,
      originalMaterial: mesh.material, hingeRole: null, wheelRole: null,
      partId: spec.partId || spec.id, system: spec.system || 'misc', parts3d: true, ...(spec.extra || {}),
    };
    this.A.meshes.push(mesh); this.all.push(mesh);
    const pid = mesh.userData.partId;
    if (!this.parts.has(pid)) this.parts.set(pid, { id: pid, meshes: [], system: spec.system });
    this.parts.get(pid).meshes.push(mesh);
    return mesh;
  }
  meshesOf(partId) { return this.parts.get(partId)?.meshes || []; }
  setVisible(partId, v) { this.meshesOf(partId).forEach((m) => { m.visible = v; }); }
  setSystemVisible(sys, v) { if (this.systems[sys]) this.systems[sys].visible = v; }
  stats() {
    let tris = 0, verts = 0; const bySys = {};
    this.all.forEach((m) => { tris += m.userData.tris * (m.isInstancedMesh ? m.count : 1); verts += m.userData.verts; const s = m.userData.system; bySys[s] = bySys[s] || { meshes: 0, tris: 0 }; bySys[s].meshes++; bySys[s].tris += m.userData.tris * (m.isInstancedMesh ? m.count : 1); });
    return { meshes: this.all.length, parts: this.parts.size, tris, verts, bySys };
  }
}

// -------------------------------------------------------------------------------------
// 6) Dependencias de desmontaje (misma semántica que EngineAssembly)
// -------------------------------------------------------------------------------------
export class DisassemblyGraph {
  /** defs: { id: { after: [ids que hay que quitar antes], name } } */
  constructor(defs) { this.defs = defs; this.removed = new Set(); }
  blockers(id) { return (this.defs[id].after || []).filter((a) => !this.removed.has(a)); }
  canRemove(id) { return !this.removed.has(id) && this.blockers(id).length === 0; }
  remove(id) { if (!this.canRemove(id)) return { ok: false, blockers: this.blockers(id) }; this.removed.add(id); return { ok: true }; }
  /** piezas que van DEBAJO de id (su retiro exige haber quitado id antes): deben estar instaladas para poder montar id encima */
  beneath(id) { return Object.keys(this.defs).filter((k) => (this.defs[k].after || []).includes(id)); }
  install(id) {
    if (!this.removed.has(id)) return { ok: false, reason: 'ya instalada' };
    const missing = this.beneath(id).filter((k) => this.removed.has(k));
    if (missing.length) return { ok: false, reason: 'primero instala: ' + missing.map((d) => this.defs[d].name || d).join(', ') };
    const above = (this.defs[id].after || []).filter((a) => !this.removed.has(a));
    if (above.length) return { ok: false, reason: 'primero quita: ' + above.map((d) => this.defs[d].name || d).join(', ') };
    this.removed.delete(id); return { ok: true };
  }
  name(id) { return this.defs[id]?.name || id; }
}

// -------------------------------------------------------------------------------------
// 7) Máscara de geometría del GLB (quita lo que reemplazamos con piezas procedurales)
// -------------------------------------------------------------------------------------
/** Componentes conectados (soldando vértices por posición mundial). Devuelve { lab (por triángulo), comps[] } */
export function glbComponents(mesh, tol = 1e-4) {
  const g = mesh.geometry, P = g.attributes.position, I = (g.userData && g.userData.origIndex) || (g.index ? g.index.array : null);   // siempre sobre el indice ORIGINAL (las mascaras son acumulativas)
  mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld;
  const n = P.count, w = new Float64Array(n * 3), v = V3(0, 0, 0);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); w[i * 3] = v.x; w[i * 3 + 1] = v.y; w[i * 3 + 2] = v.z; }
  const key = new Map(), vid = new Int32Array(n); let nid = 0;
  for (let i = 0; i < n; i++) { const k = Math.round(w[i * 3] / tol) + ',' + Math.round(w[i * 3 + 1] / tol) + ',' + Math.round(w[i * 3 + 2] / tol); let id = key.get(k); if (id === undefined) { id = nid++; key.set(k, id); } vid[i] = id; }
  const par = new Int32Array(nid); for (let i = 0; i < nid; i++) par[i] = i;
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const T = I ? I.length / 3 : n / 3; const tri = (t, k) => vid[I ? I[t * 3 + k] : t * 3 + k];
  for (let t = 0; t < T; t++) { const a = find(tri(t, 0)), b = find(tri(t, 1)), c = find(tri(t, 2)); if (a !== b) par[b] = a; const a2 = find(a), c2 = find(c); if (a2 !== c2) par[c2] = a2; }
  const lab = new Int32Array(T), map = new Map(); let nc = 0;
  for (let t = 0; t < T; t++) { const r = find(tri(t, 0)); let id = map.get(r); if (id === undefined) { id = nc++; map.set(r, id); } lab[t] = id; }
  const comps = Array.from({ length: nc }, (_, id) => ({ id, tris: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }));
  for (let t = 0; t < T; t++) { const c = comps[lab[t]]; c.tris++; for (let k = 0; k < 3; k++) { const i = I ? I[t * 3 + k] : t * 3 + k; for (let a = 0; a < 3; a++) { const x = w[i * 3 + a]; if (x < c.min[a]) c.min[a] = x; if (x > c.max[a]) c.max[a] = x; } } }
  comps.forEach((c) => { c.center = c.min.map((m, a) => (m + c.max[a]) / 2); c.size = c.min.map((m, a) => c.max[a] - m); });
  return { lab, comps, T };
}

/** Marca triángulos como eliminados (acumulativo) y reconstruye el índice; el índice original se conserva */
function killTriangles(mesh, killFn) {
  const g = mesh.geometry; g.userData = g.userData || {};
  if (!g.userData.origIndex) g.userData.origIndex = g.index ? g.index.array.slice() : (() => { const a = new Uint32Array(g.attributes.position.count); for (let i = 0; i < a.length; i++) a[i] = i; return a; })();
  const src = g.userData.origIndex, T = src.length / 3;
  if (!g.userData.kill) g.userData.kill = new Uint8Array(T);
  const kill = g.userData.kill; let newly = 0;
  for (let t = 0; t < T; t++) if (!kill[t] && killFn(t, src)) { kill[t] = 1; newly++; }
  g.userData.maskedIndex = rebuildMaskedIndex(g); g.setIndex(new B3.BufferAttribute(g.userData.maskedIndex, 1)); g.userData.masked = true;
  return newly;
}
/** indice "enmascarado" = triangulos originales vivos (menos los sustituidos por teselado) + triangulos teselados */
function rebuildMaskedIndex(g) {
  const src = g.userData.origIndex, kill = g.userData.kill, T = src.length / 3, tess = g.userData.tess, extra = tess ? tess.extra : null, sel = tess ? tess.sel : null;
  let keep = 0; for (let t = 0; t < T; t++) if (!kill[t] && !(sel && sel[t])) keep++;
  const out = new (g.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(keep * 3 + (extra ? extra.length : 0)); let o = 0;
  for (let t = 0; t < T; t++) if (!kill[t] && !(sel && sel[t])) { out[o++] = src[t * 3]; out[o++] = src[t * 3 + 1]; out[o++] = src[t * 3 + 2]; }
  if (extra) for (let k = 0; k < extra.length; k++) out[o++] = extra[k];
  return out;
}

/**
 * Elimina del GLB los componentes conectados cuyo predicado devuelve true (acumulativo).
 * pred({center:[x,y,z], size:[sx,sy,sz], tris, min, max}) -> boolean   (coordenadas de MUNDO)
 */
export function maskGlbComponents(mesh, pred, cache = null) {
  const info = cache || glbComponents(mesh);
  const kill = new Set(info.comps.filter(pred).map((c) => c.id));
  const removed = killTriangles(mesh, (t) => kill.has(info.lab[t]));
  return { removed, ids: [...kill] };
}

/** Elimina triángulos cuyo centroide (mundo) cae dentro de la caja [lo, hi] (acumulativo) */
export function maskGlbBox(mesh, lo, hi) {
  const P = mesh.geometry.attributes.position; mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld; const a = V3(0, 0, 0), b = V3(0, 0, 0), c = V3(0, 0, 0);
  return killTriangles(mesh, (t, src) => {
    a.fromBufferAttribute(P, src[t * 3]).applyMatrix4(M); b.fromBufferAttribute(P, src[t * 3 + 1]).applyMatrix4(M); c.fromBufferAttribute(P, src[t * 3 + 2]).applyMatrix4(M);
    const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
    return x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2];
  });
}

/**
 * Elimina triángulos cuyo centroide UV cae en una caja de PIXELES del atlas (origen arriba-izquierda, como el PNG) y, opcionalmente,
 * cuyo centroide de mundo cae en worldBox [lo, hi] (el atlas del GLB es compartido: la caja de mundo evita llevarse otras piezas).
 * Sirve para quitar botones/pantallas HORNEADOS en la textura y sustituirlos por geometria real.
 */
export function maskGlbUV(mesh, pxBoxes, worldBox = null, atlas = 1024) {
  const g = mesh.geometry, P = g.attributes.position, UV = g.attributes.uv; if (!UV) return 0; mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld;
  const a = V3(0, 0, 0), b = V3(0, 0, 0), c = V3(0, 0, 0), boxes = Array.isArray(pxBoxes[0]) ? pxBoxes : [pxBoxes];
  return killTriangles(mesh, (t, src) => {
    const i0 = src[t * 3], i1 = src[t * 3 + 1], i2 = src[t * 3 + 2];
    const u = (UV.getX(i0) + UV.getX(i1) + UV.getX(i2)) / 3 * atlas, w = (UV.getY(i0) + UV.getY(i1) + UV.getY(i2)) / 3 * atlas;
    if (!boxes.some((q) => u >= q[0] && u <= q[2] && w >= q[1] && w <= q[3])) return false;
    if (!worldBox) return true;
    a.fromBufferAttribute(P, i0).applyMatrix4(M); b.fromBufferAttribute(P, i1).applyMatrix4(M); c.fromBufferAttribute(P, i2).applyMatrix4(M);
    const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3, lo = worldBox[0], hi = worldBox[1];
    return x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2];
  });
}

/**
 * Como maskGlbUV pero SIN quitar geometria: los triangulos cuyo centroide UV cae en pxBoxes (y de mundo en worldBox) se REPINTAN apuntando sus UV a
 * un texel liso (dstPx) del atlas. Asi desaparece el dibujo horneado/borroso (botones, pantallas) sin dejar agujeros en la pieza.
 * Duplica los vertices afectados (no toca a los triangulos vecinos que los compartian). Devuelve cuantos triangulos repinto.
 */
export function retexGlbUV(mesh, pxBoxes, worldBox = null, dstPx = [60, 18], atlas = 1024) {
  const g = mesh.geometry, UV = g.attributes.uv; if (!UV) return 0; g.userData = g.userData || {};
  const P = g.attributes.position; mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld, boxes = Array.isArray(pxBoxes[0]) ? pxBoxes : [pxBoxes];
  const src = g.userData.origIndex || (g.index ? g.index.array : null); if (!src) return 0;
  const T = src.length / 3, hit = []; const a = V3(0, 0, 0), b = V3(0, 0, 0), c = V3(0, 0, 0);
  for (let t = 0; t < T; t++) {
    const i0 = src[t * 3], i1 = src[t * 3 + 1], i2 = src[t * 3 + 2];
    const u = (UV.getX(i0) + UV.getX(i1) + UV.getX(i2)) / 3 * atlas, w = (UV.getY(i0) + UV.getY(i1) + UV.getY(i2)) / 3 * atlas;
    if (!boxes.some((q) => u >= q[0] && u <= q[2] && w >= q[1] && w <= q[3])) continue;
    if (worldBox) {
      a.fromBufferAttribute(P, i0).applyMatrix4(M); b.fromBufferAttribute(P, i1).applyMatrix4(M); c.fromBufferAttribute(P, i2).applyMatrix4(M);
      const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3, lo = worldBox[0], hi = worldBox[1];
      if (!(x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2])) continue;
    }
    hit.push(t);
  }
  if (!hit.length) return 0;
  const n0 = P.count, n1 = n0 + hit.length * 3, names = Object.keys(g.attributes);
  names.forEach((nm) => { const at = g.attributes[nm], arr = new at.array.constructor(n1 * at.itemSize); arr.set(at.array); const k = at.itemSize;
    hit.forEach((t, j) => { for (let q = 0; q < 3; q++) { const from = src[t * 3 + q], to = n0 + j * 3 + q; for (let m = 0; m < k; m++) arr[to * k + m] = at.array[from * k + m]; } });
    g.setAttribute(nm, new B3.BufferAttribute(arr, k, at.normalized)); });
  const uv2 = g.attributes.uv; hit.forEach((t, j) => { for (let q = 0; q < 3; q++) uv2.setXY(n0 + j * 3 + q, (dstPx[0] + 0.5) / atlas, (dstPx[1] + 0.5) / atlas); });
  const nIdx = new (n1 > 65535 ? Uint32Array : Uint16Array)(src.length); nIdx.set(src); hit.forEach((t, j) => { for (let q = 0; q < 3; q++) nIdx[t * 3 + q] = n0 + j * 3 + q; });
  if (g.userData.origIndex) {
    g.userData.origIndex = nIdx; g.userData.maskedIndex = rebuildMaskedIndex(g); g.setIndex(new B3.BufferAttribute(g.userData.masked === false ? nIdx : g.userData.maskedIndex, 1));
  } else g.setIndex(new B3.BufferAttribute(nIdx, 1));
  g.computeBoundingSphere(); return hit.length;
}

/**
 * Teselado Phong (Boubekeur) de los triangulos del GLB cuyo centroide de mundo cae en worldBox: cada triangulo se divide en n*n y los puntos nuevos se proyectan
 * sobre los planos tangentes de sus vertices (alpha 0..1), lo que REDONDEA el contorno "poligonal" del low-poly sin tocar los vertices originales.
 * - Sin grietas: las normales de desplazamiento se SUELDAN por posicion y los vertices "de arista viva" (normal almacenada muy distinta de la media) no se desplazan.
 * - Las aristas que tocan triangulos no seleccionados no se desplazan (continuidad con el resto del mallado).
 * - Reversible: el mallado original se conserva (setGlbMaskActive(false) lo muestra tal cual). Devuelve cuantos triangulos nuevos agrego.
 */
export function tessellateGlbRegion(mesh, worldBox, { n = 2, alpha = 0.75, creaseDeg = 28, maxEdge = 0 } = {}) {
  const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal; if (!N) return 0; g.userData = g.userData || {};
  if (g.userData.tess) return 0;
  if (!g.userData.origIndex) { g.userData.origIndex = g.index ? g.index.array.slice() : (() => { const a = new Uint32Array(P.count); for (let i = 0; i < a.length; i++) a[i] = i; return a; })(); g.userData.kill = new Uint8Array(g.userData.origIndex.length / 3); }
  const src = g.userData.origIndex, kill = g.userData.kill, T = src.length / 3; mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld, w = V3(0, 0, 0), lo = worldBox[0], hi = worldBox[1];
  // soldadura por posicion (local)
  const Q = 1e-5, key = (i) => Math.round(P.getX(i) / Q) + ',' + Math.round(P.getY(i) / Q) + ',' + Math.round(P.getZ(i) / Q), gid = new Int32Array(P.count), map = new Map(); let ng = 0;
  for (let i = 0; i < P.count; i++) { const k = key(i); let id = map.get(k); if (id === undefined) { id = ng++; map.set(k, id); } gid[i] = id; }
  const avg = new Float32Array(ng * 3); for (let i = 0; i < P.count; i++) { const q = gid[i] * 3; avg[q] += N.getX(i); avg[q + 1] += N.getY(i); avg[q + 2] += N.getZ(i); }
  for (let q = 0; q < ng; q++) { const l = Math.hypot(avg[q * 3], avg[q * 3 + 1], avg[q * 3 + 2]) || 1; avg[q * 3] /= l; avg[q * 3 + 1] /= l; avg[q * 3 + 2] /= l; }
  const cosC = Math.cos(creaseDeg * Math.PI / 180), smooth = new Uint8Array(ng).fill(1);
  for (let i = 0; i < P.count; i++) { const q = gid[i] * 3; if (N.getX(i) * avg[q] + N.getY(i) * avg[q + 1] + N.getZ(i) * avg[q + 2] < cosC) smooth[gid[i]] = 0; }
  // seleccion + aristas de frontera
  const sel = new Uint8Array(T), edgeSel = new Map(), edgeAll = new Map(); const ek = (a, b) => (a < b ? a + '_' + b : b + '_' + a); let nsel = 0;
  const a = V3(0, 0, 0), b = V3(0, 0, 0), c = V3(0, 0, 0);
  for (let t = 0; t < T; t++) { if (kill[t]) continue; const i0 = src[t * 3], i1 = src[t * 3 + 1], i2 = src[t * 3 + 2];
    for (const [p, q] of [[i0, i1], [i1, i2], [i2, i0]]) { const k = ek(gid[p], gid[q]); edgeAll.set(k, (edgeAll.get(k) || 0) + 1); }
    a.fromBufferAttribute(P, i0).applyMatrix4(M); b.fromBufferAttribute(P, i1).applyMatrix4(M); c.fromBufferAttribute(P, i2).applyMatrix4(M);
    const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
    if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) continue;
    if (maxEdge > 0 && Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) < maxEdge) continue;   // triangulos pequenos: ya son suaves
    sel[t] = 1; nsel++; for (const [p, q] of [[i0, i1], [i1, i2], [i2, i0]]) { const k = ek(gid[p], gid[q]); edgeSel.set(k, (edgeSel.get(k) || 0) + 1); } }
  if (!nsel) return 0;
  const border = (p, q) => { const k = ek(gid[p], gid[q]); return edgeSel.get(k) !== edgeAll.get(k); };
  // nuevos vertices
  const per = (n + 1) * (n + 2) / 2, names = Object.keys(g.attributes), n0 = P.count, nNew = nsel * per, n1 = n0 + nNew;
  const arrs = {}; names.forEach((nm) => { const at = g.attributes[nm]; arrs[nm] = new at.array.constructor(n1 * at.itemSize); arrs[nm].set(at.array); });
  const extra = new (n1 > 65535 ? Uint32Array : Uint16Array)(nsel * n * n * 3); let eo = 0, vo = n0;
  const pa = V3(0, 0, 0), pb = V3(0, 0, 0), pc = V3(0, 0, 0), na = V3(0, 0, 0), nb = V3(0, 0, 0), nc = V3(0, 0, 0), pl = V3(0, 0, 0), d = V3(0, 0, 0), tmp = V3(0, 0, 0);
  const proj = (pp, p0, nn, f) => { tmp.copy(pp).sub(p0); const k = tmp.dot(nn); return d.addScaledVector(nn, -k * f); };
  for (let t = 0; t < T; t++) { if (!sel[t]) continue; const I = [src[t * 3], src[t * 3 + 1], src[t * 3 + 2]], base = vo;
    pa.fromBufferAttribute(P, I[0]); pb.fromBufferAttribute(P, I[1]); pc.fromBufferAttribute(P, I[2]);
    const G3 = I.map((i) => gid[i]), NN = G3.map((q) => V3(avg[q * 3], avg[q * 3 + 1], avg[q * 3 + 2])), F = G3.map((q) => smooth[q]), PP = [pa, pb, pc];
    const bord = [border(I[0], I[1]), border(I[1], I[2]), border(I[2], I[0])];   // aristas AB, BC, CA
    const idx = {}; 
    for (let r = 0; r <= n; r++) for (let q = 0; q <= n - r; q++) {
      const u = (n - r - q) / n, v = r / n, wq = q / n; // pesos de A, B, C
      pl.set(0, 0, 0).addScaledVector(pa, u).addScaledVector(pb, v).addScaledVector(pc, wq);
      const onAB = wq === 0, onBC = u === 0, onCA = v === 0;
      let move = !((onAB && bord[0]) || (onBC && bord[1]) || (onCA && bord[2]));
      d.set(0, 0, 0);
      if (move && !(u === 1 || v === 1 || wq === 1)) { [u, v, wq].forEach((bw, k) => { if (bw > 0 && F[k]) { tmp.copy(pl).sub(PP[k]); const kk = tmp.dot(NN[k]); d.addScaledVector(NN[k], -kk * bw); } }); d.multiplyScalar(alpha); }
      const vi = vo++; idx[r + ',' + q] = vi;
      names.forEach((nm) => { const at = g.attributes[nm], k = at.itemSize, o = vi * k;
        if (nm === 'position') { arrs[nm][o] = pl.x + d.x; arrs[nm][o + 1] = pl.y + d.y; arrs[nm][o + 2] = pl.z + d.z; return; }
        for (let m = 0; m < k; m++) arrs[nm][o + m] = at.array[I[0] * k + m] * u + at.array[I[1] * k + m] * v + at.array[I[2] * k + m] * wq;
        if (nm === 'normal') { const l = Math.hypot(arrs[nm][o], arrs[nm][o + 1], arrs[nm][o + 2]) || 1; arrs[nm][o] /= l; arrs[nm][o + 1] /= l; arrs[nm][o + 2] /= l; } });
    }
    const id = (r, q) => idx[r + ',' + q];
    for (let r = 0; r < n; r++) for (let q = 0; q < n - r; q++) {
      extra[eo++] = id(r, q); extra[eo++] = id(r + 1, q); extra[eo++] = id(r, q + 1);
      if (q < n - r - 1) { extra[eo++] = id(r, q + 1); extra[eo++] = id(r + 1, q); extra[eo++] = id(r + 1, q + 1); }
    }
  }
  names.forEach((nm) => { const at = g.attributes[nm]; g.setAttribute(nm, new B3.BufferAttribute(arrs[nm], at.itemSize, at.normalized)); });
  g.userData.tess = { sel, extra: extra.slice(0, eo) }; g.userData.maskedIndex = rebuildMaskedIndex(g); g.setIndex(new B3.BufferAttribute(g.userData.maskedIndex, 1)); g.userData.masked = true;
  g.computeBoundingSphere(); g.computeBoundingBox(); return eo / 3;
}

/** Elimina triangulos del GLB cuyo centroide de mundo cumple fn(x, y, z) (acumulativo). */
export function maskGlbPred(mesh, fn) {
  const P = mesh.geometry.attributes.position; mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld, a = V3(0, 0, 0), b = V3(0, 0, 0), c = V3(0, 0, 0);
  return killTriangles(mesh, (t, src) => {
    a.fromBufferAttribute(P, src[t * 3]).applyMatrix4(M); b.fromBufferAttribute(P, src[t * 3 + 1]).applyMatrix4(M); c.fromBufferAttribute(P, src[t * 3 + 2]).applyMatrix4(M);
    return fn((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
  });
}
/**
 * Copia (en coordenadas de MUNDO) los triangulos de los componentes del GLB que cumplen pred -> BufferGeometry independiente (position, normal, uv)
 * y los quita del GLB (maskGlbComponents). Sirve para volver una pieza del modelo (lente, cristal) una PARTE desmontable propia.
 */
export function extractGlbComponents(mesh, pred) {
  const info = glbComponents(mesh), ids = new Set(info.comps.filter(pred).map((c) => c.id)); if (!ids.size) return null;
  const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, src = (g.userData && g.userData.origIndex) || (g.index ? g.index.array : null);
  mesh.updateWorldMatrix(true, false); const M = mesh.matrixWorld, NM = new B3.Matrix3().getNormalMatrix(M); const tris = []; for (let t = 0; t < src.length / 3; t++) if (ids.has(info.lab[t]) && !(g.userData && g.userData.kill && g.userData.kill[t])) tris.push(t);
  const n = tris.length * 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = V3(0, 0, 0), q = V3(0, 0, 0);
  tris.forEach((t, j) => { for (let k = 0; k < 3; k++) { const i = src[t * 3 + k], o = j * 3 + k; v.fromBufferAttribute(P, i).applyMatrix4(M); pos.set([v.x, v.y, v.z], o * 3); if (N) { q.fromBufferAttribute(N, i).applyMatrix3(NM).normalize(); nor.set([q.x, q.y, q.z], o * 3); } if (U) uv.set([U.getX(i), U.getY(i)], o * 2); } });
  const out = new B3.BufferGeometry(); out.setAttribute('position', new B3.BufferAttribute(pos, 3)); out.setAttribute('normal', new B3.BufferAttribute(nor, 3)); out.setAttribute('uv', new B3.BufferAttribute(uv, 2));
  killTriangles(mesh, (t) => ids.has(info.lab[t])); return out;
}
/** espeja una geometria respecto al plano x=0 (invierte el orden de los triangulos para conservar las caras exteriores) */
export function mirrorGeoX(g) {
  const out = g.clone(); const P = out.attributes.position, N = out.attributes.normal;
  for (let i = 0; i < P.count; i++) { P.setX(i, -P.getX(i)); if (N) N.setX(i, -N.getX(i)); }
  if (out.index) { const a = out.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } }
  else for (const at of Object.values(out.attributes)) { const k = at.itemSize, arr = at.array; for (let i = 0; i < at.count; i += 3) for (let m = 0; m < k; m++) { const t = arr[(i + 1) * k + m]; arr[(i + 1) * k + m] = arr[(i + 2) * k + m]; arr[(i + 2) * k + m] = t; } }
  P.needsUpdate = true; if (N) N.needsUpdate = true; out.computeBoundingSphere(); out.computeBoundingBox(); return out;
}

/** Activa/desactiva la máscara (mostrar de nuevo el GLB original) */
export function setGlbMaskActive(mesh, on) {
  const g = mesh.geometry; if (!g.userData?.origIndex) return;
  const arr = on ? g.userData.maskedIndex : g.userData.origIndex;
  g.setIndex(new B3.BufferAttribute(arr, 1)); g.userData.masked = on;
}
