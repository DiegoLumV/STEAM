// =====================================================================================
// camaro_geo_extra.mjs - Utilidades de geometría/textura para el vano motor, eléctrico, cajuela y asientos
//   tubos corrugados (split loom), cajas con bordes redondeados, placas con agujeros en cualquier plano,
//   texturas repetibles (aletas de radiador, fibra de aislante, chapa), etiquetas de alta resolución.
//   Todo procedural (sin fotos): cada superficie es geometría real o textura con texel < 1 mm.
// =====================================================================================
/* global B3 */
import { G, canvasTexture } from './camaro_parts_common.mjs';

const V3 = (x, y, z) => new B3.Vector3(x, y, z);
const PI = Math.PI, TWO_PI = PI * 2;

/** caja con aristas redondeadas centrada en el origen (w x h x d) */
export function rbox(w, h, d, r = 0.004) {
  const b = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  if (b <= 0.0004) return new B3.BoxGeometry(w, h, d);
  const s = G.rrect(w - 2 * b, h - 2 * b, Math.max(b * 0.5, 0.0005));
  const g = new B3.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 2 });
  g.translate(0, 0, -(d - 2 * b) / 2); return g;
}

/** tubo corrugado (split loom): radio modulado por costillas a lo largo de la curva */
export function corrTube(pts, r, o = {}) {
  const rib = o.rib ?? 0.0065, amp = o.amp ?? 0.13, rseg = o.rseg ?? 10, curve = new B3.CatmullRomCurve3(pts.map((p) => V3(p[0], p[1], p[2])), false, 'centripetal');
  const L = curve.getLength(), tseg = o.tseg ?? Math.max(8, Math.ceil((L / rib) * 2.2));
  const g = new B3.TubeGeometry(curve, tseg, r, rseg, false), P = g.attributes.position, c = V3(0, 0, 0), v = V3(0, 0, 0);
  for (let i = 0; i <= tseg; i++) {
    curve.getPointAt(i / tseg, c); const k = 1 + amp * Math.cos((i / tseg) * (L / rib) * TWO_PI);
    for (let j = 0; j <= rseg; j++) { const idx = i * (rseg + 1) + j; v.fromBufferAttribute(P, idx).sub(c).multiplyScalar(k).add(c); P.setXYZ(idx, v.x, v.y, v.z); }
  }
  g.computeVertexNormals(); g.userData.length = L; return g;
}

/** forma 2D (B3.Shape con agujeros opcionales) extruida y colocada con rotaciones PROPIAS (sin reflejos, el devanado de caras se conserva):
 *   'xy': (u,v)->(x,y), profundidad hacia +z · 'zy': (u,v)->(z,y), profundidad hacia -x · 'xz': (u,v)->(x,z), profundidad hacia -y.
 *   pos = origen (x,y,z) de la cara de partida de la extrusion (se suma a las coordenadas de la forma). */
export function plate(shape, depth, plane, pos, o = {}) {
  const g = new B3.ExtrudeGeometry(shape, { depth, bevelEnabled: !!o.bevel, bevelThickness: o.bevel || 0, bevelSize: o.bevel || 0, bevelSegments: 2, curveSegments: o.seg || 10 });
  if (plane === 'zy') g.applyMatrix4(new B3.Matrix4().makeBasis(V3(0, 0, 1), V3(0, 1, 0), V3(-1, 0, 0)));        // u->z, v->y, w->-x  (det +1)
  else if (plane === 'xz') g.applyMatrix4(new B3.Matrix4().makeBasis(V3(1, 0, 0), V3(0, 0, 1), V3(0, -1, 0)));   // u->x, v->z, w->-y  (det +1)
  g.translate(pos[0], pos[1], pos[2]); return g;
}
/** polígono 2D a Shape (lista [u,v]); holes: [[cx,cy,r]] circulares o [{rect:[cx,cy,w,h,r]}] */
export function polyShape(pts, holes = []) {
  const s = new B3.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath();
  holes.forEach((h) => { const p = new B3.Path(); if (h.rect) { const [cx, cy, w, hh, r] = h.rect; const sh = G.rrect(w, hh, r ?? 0.002); p.setFromPoints(sh.getPoints(6).map((q) => new B3.Vector2(q.x + cx, q.y + cy)).reverse()); } else p.absarc(h[0], h[1], h[2], 0, TWO_PI, true); s.holes.push(p); });
  return s;
}

// ------------------------------------------------------------------ texturas repetibles
/** aletas de radiador/condensador en zig-zag (tile repetible, sin foto) */
export function finTexture(opts = {}) {
  const { texture } = canvasTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#17191c'; c.fillRect(0, 0, w, h);
    const rows = opts.rows ?? 8, ph = h / rows;
    for (let r = 0; r < rows; r++) {                                   // tubo plano (franja clara) + aleta senoidal entre tubos
      const y0 = r * ph;
      c.fillStyle = '#9ea4ab'; c.fillRect(0, y0, w, ph * 0.20);
      c.strokeStyle = '#6c727a'; c.lineWidth = 3; c.beginPath();
      for (let x = 0; x <= w; x += 2) { const y = y0 + ph * 0.60 + Math.sin((x / w) * TWO_PI * 4) * ph * 0.25; if (x) c.lineTo(x, y); else c.moveTo(x, y); }
      c.stroke();
      c.strokeStyle = '#2b2f34'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, y0 + ph * 0.24); c.lineTo(w, y0 + ph * 0.24); c.stroke();
    }
  }, { repeat: opts.repeat || [24, 12], anisotropy: 16 });
  texture.magFilter = B3.LinearFilter; return texture;
}
/** fibra de aislante acústico negro (ruido fino repetible) */
export function fiberTexture(repeat = [6, 6]) {
  const { texture } = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#1b1b1c'; c.fillRect(0, 0, w, h);
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 2600; i++) { const g = 20 + Math.floor(rnd() * 46); c.strokeStyle = `rgb(${g},${g},${g + 2})`; c.lineWidth = 0.6 + rnd() * 0.8; const x = rnd() * w, y = rnd() * h, a = rnd() * TWO_PI, l = 4 + rnd() * 9; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  }, { repeat, anisotropy: 8 });
  return texture;
}
/** chapa estampada con e-coat: ruido sutil + rayado (para paneles de la carrocería en blanco) */
export function sheetTexture(repeat = [3, 3], base = '#2a2c2f') {
  const { texture } = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 2400; i++) { const g = 52 + Math.floor(rnd() * 14); c.fillStyle = `rgba(${g},${g + 1},${g + 3},0.16)`; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 1.5, 1 + rnd() * 1.5); }
  }, { repeat, anisotropy: 8 });
  return texture;
}
/** etiqueta de alta resolución: draw(ctx,w,h) con fuentes nítidas; devuelve material listo */
export function labelMaterial(w, h, draw, o = {}) {
  const { texture } = canvasTexture(w, h, draw, { anisotropy: 16 });
  return new B3.MeshStandardMaterial({ map: texture, color: 0xffffff, metalness: o.metalness ?? 0.0, roughness: o.roughness ?? 0.55, emissive: o.emissive || 0x000000, emissiveMap: o.emissive ? texture : null, emissiveIntensity: o.emissiveIntensity ?? 1 });
}
/** plano horizontal/vertical con material de etiqueta (w x h), normal +Z local */
export const labelPlane = (w, h) => new B3.PlaneGeometry(w, h);

/** coloca una geometría cuyo eje largo es +Y entre a y b con radio escalado (útil para cables) */
export function cable(a, b, r, seg = 8) { return G.rod(a, b, r, seg); }

/** Dibuja en un canvas 2D el emblema "corbatin" (bowtie) dorado con borde y relieve; (cx,cy) centro, k = escala (1 = 200 px de ancho). */
export function drawBowtie(c, cx, cy, k = 1, gold = '#c8a24a') {
  const P = [[-100, -17], [-50, -17], [-42, -34], [42, -34], [50, -17], [100, -17], [100, 17], [50, 17], [42, 34], [-42, 34], [-50, 17], [-100, 17]];
  const path = (sc) => { c.beginPath(); P.forEach(([x, y], i) => { const X = cx + x * k * sc, Y = cy + y * k * sc; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); }); c.closePath(); };
  c.save(); path(1.06); c.fillStyle = '#2a2c30'; c.fill();
  path(1); const g = c.createLinearGradient(cx, cy - 34 * k, cx, cy + 34 * k); g.addColorStop(0, '#f1dc8b'); g.addColorStop(0.45, gold); g.addColorStop(1, '#8a6d22'); c.fillStyle = g; c.fill();
  path(0.80); c.fillStyle = '#b8b9bd'; c.fill(); path(0.72); const g2 = c.createLinearGradient(cx, cy - 30 * k, cx, cy + 30 * k); g2.addColorStop(0, '#e9eaee'); g2.addColorStop(1, '#6f7278'); c.fillStyle = g2; c.fill();
  c.restore();
}
