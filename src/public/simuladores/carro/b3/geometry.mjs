// b3/geometry.mjs — geometria por codigo (arreglos tipados) que luego se entrega a Babylon.js como VertexData.
import { Vector2, Vector3, Matrix3, Matrix4, Box3, Quaternion } from './math.mjs';
let _earcut = null; export const setEarcut = (f) => { _earcut = f; };
export const earcut = (...a) => { const f = _earcut || globalThis.earcut; if (!f) throw new Error('earcut no cargado (CDN)'); return f(...a); };

export class BufferAttribute {
  constructor(array, itemSize, normalized = false) { this.array = array; this.itemSize = itemSize; this.normalized = normalized; this.version = 0; this.needsUpdate = false; }
  get count() { return this.array.length / this.itemSize; }
  getX(i) { return this.array[i * this.itemSize]; } getY(i) { return this.array[i * this.itemSize + 1]; } getZ(i) { return this.array[i * this.itemSize + 2]; } getW(i) { return this.array[i * this.itemSize + 3]; }
  setX(i, v) { this.array[i * this.itemSize] = v; return this; } setY(i, v) { this.array[i * this.itemSize + 1] = v; return this; } setZ(i, v) { this.array[i * this.itemSize + 2] = v; return this; }
  setXY(i, x, y) { const o = i * this.itemSize; this.array[o] = x; this.array[o + 1] = y; return this; }
  setXYZ(i, x, y, z) { const o = i * this.itemSize; this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z; return this; }
  setXYZW(i, x, y, z, w) { const o = i * this.itemSize; this.array[o] = x; this.array[o + 1] = y; this.array[o + 2] = z; this.array[o + 3] = w; return this; }
  set(a, o = 0) { this.array.set(a, o); return this; } copyArray(a) { this.array.set(a); return this; }
  clone() { return new this.constructor(this.array.slice(), this.itemSize, this.normalized); }
  applyMatrix4(m) { const v = new Vector3(); for (let i = 0; i < this.count; i++) { v.fromBufferAttribute(this, i).applyMatrix4(m); this.setXYZ(i, v.x, v.y, v.z); } return this; }
}
BufferAttribute.prototype.isBufferAttribute = true;
export class Float32BufferAttribute extends BufferAttribute { constructor(a, s, n) { super(a instanceof Float32Array ? a : new Float32Array(a), s, n); } }
export class Uint16BufferAttribute extends BufferAttribute { constructor(a, s, n) { super(a instanceof Uint16Array ? a : new Uint16Array(a), s, n); } }
export class Uint32BufferAttribute extends BufferAttribute { constructor(a, s, n) { super(a instanceof Uint32Array ? a : new Uint32Array(a), s, n); } }
Vector3.prototype.fromBufferAttribute = function (a, i) { this.x = a.getX(i); this.y = a.getY(i); this.z = a.getZ(i); return this; };
Vector2.prototype.fromBufferAttribute = function (a, i) { this.x = a.getX(i); this.y = a.getY(i); return this; };

let _gid = 1;
export class BufferGeometry {
  constructor() { this.id = _gid++; this.attributes = {}; this.index = null; this.groups = []; this.boundingBox = null; this.boundingSphere = null; this.userData = {}; this.name = ''; this.drawRange = { start: 0, count: Infinity }; this.version = 0; }
  setAttribute(n, a) { this.attributes[n] = a; return this; } getAttribute(n) { return this.attributes[n]; } deleteAttribute(n) { delete this.attributes[n]; return this; } hasAttribute(n) { return !!this.attributes[n]; }
  setIndex(i) { if (Array.isArray(i)) { const max = i.reduce((m, v) => Math.max(m, v), 0); this.index = max > 65535 ? new Uint32BufferAttribute(i, 1) : new Uint16BufferAttribute(i, 1); } else this.index = i; return this; }
  addGroup(start, count, materialIndex = 0) { this.groups.push({ start, count, materialIndex }); }
  clearGroups() { this.groups = []; }
  setFromPoints(pts) { const a = []; for (const p of pts) a.push(p.x, p.y, p.z || 0); return this.setAttribute('position', new Float32BufferAttribute(a, 3)); }
  applyMatrix4(m) {
    const p = this.attributes.position; if (p) p.applyMatrix4(m);
    const n = this.attributes.normal; if (n) { const nm = new Matrix3().getNormalMatrix(m), v = new Vector3(); for (let i = 0; i < n.count; i++) { v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); n.setXYZ(i, v.x, v.y, v.z); } n.needsUpdate = true; }
    if (this.boundingBox) this.computeBoundingBox(); if (this.boundingSphere) this.computeBoundingSphere(); p && (p.needsUpdate = true); this.version++; return this;
  }
  rotateX(a) { return this.applyMatrix4(new Matrix4().makeRotationX(a)); } rotateY(a) { return this.applyMatrix4(new Matrix4().makeRotationY(a)); } rotateZ(a) { return this.applyMatrix4(new Matrix4().makeRotationZ(a)); }
  translate(x, y, z) { return this.applyMatrix4(new Matrix4().makeTranslation(x, y, z)); }
  scale(x, y, z) { return this.applyMatrix4(new Matrix4().makeScale(x, y, z)); }
  center() { this.computeBoundingBox(); const c = this.boundingBox.getCenter(new Vector3()).negate(); return this.translate(c.x, c.y, c.z); }
  computeBoundingBox() { const p = this.attributes.position, b = this.boundingBox = new Box3(); if (!p) return; const v = new Vector3(); for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p, i)); }
  computeBoundingSphere() {
    const p = this.attributes.position; if (!p) return; if (!this.boundingBox) this.computeBoundingBox(); const c = this.boundingBox.getCenter(new Vector3()), v = new Vector3(); let r2 = 0;
    for (let i = 0; i < p.count; i++) r2 = Math.max(r2, c.distanceToSquared(v.fromBufferAttribute(p, i))); this.boundingSphere = { center: c, radius: Math.sqrt(r2) };
  }
  computeVertexNormals() {
    const pos = this.attributes.position; if (!pos) return; const pa = pos.array, n = pa.length; let na = this.attributes.normal;
    if (!na || na.array.length !== n) { na = new Float32BufferAttribute(new Float32Array(n), 3); this.setAttribute('normal', na); } else na.array.fill(0);
    const nr = na.array, idx = this.index ? this.index.array : null, cnt = idx ? idx.length : n / 3;
    for (let f = 0; f < cnt; f += 3) {
      const a = (idx ? idx[f] : f) * 3, b = (idx ? idx[f + 1] : f + 1) * 3, c = (idx ? idx[f + 2] : f + 2) * 3;
      const ax = pa[a], ay = pa[a + 1], az = pa[a + 2], cbx = pa[c] - pa[b], cby = pa[c + 1] - pa[b + 1], cbz = pa[c + 2] - pa[b + 2], abx = ax - pa[b], aby = ay - pa[b + 1], abz = az - pa[b + 2];
      const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
      nr[a] += nx; nr[a + 1] += ny; nr[a + 2] += nz; nr[b] += nx; nr[b + 1] += ny; nr[b + 2] += nz; nr[c] += nx; nr[c + 1] += ny; nr[c + 2] += nz;
    }
    for (let i = 0; i < n; i += 3) { const l = Math.hypot(nr[i], nr[i + 1], nr[i + 2]) || 1; nr[i] /= l; nr[i + 1] /= l; nr[i + 2] /= l; }
    na.needsUpdate = true; this.version++;
  }
  toNonIndexed() {
    if (!this.index) return this; const g = new BufferGeometry(), idx = this.index.array;
    for (const k in this.attributes) { const a = this.attributes[k], s = a.itemSize, o = new a.array.constructor(idx.length * s); for (let i = 0; i < idx.length; i++) for (let j = 0; j < s; j++) o[i * s + j] = a.array[idx[i] * s + j]; g.setAttribute(k, new BufferAttribute(o, s, a.normalized)); }
    g.groups = this.groups.map((x) => ({ ...x })); return g;
  }
  clone() {
    const g = new BufferGeometry(); for (const k in this.attributes) g.attributes[k] = this.attributes[k].clone(); if (this.index) g.index = this.index.clone(); g.groups = this.groups.map((x) => ({ ...x })); g.userData = { ...this.userData }; g.name = this.name;
    return g;
  }
  dispose() { this._disposed = true; this._onDispose && this._onDispose(); }
}
BufferGeometry.prototype.isBufferGeometry = true;

// ------------------------------------------------------------------ generador comun de primitivas
const build = (pos, nor, uv, idx) => { const g = new BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); return g; };
export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, ws = 1, hs = 1) {
    super(); this.parameters = { width, height, widthSegments: ws, heightSegments: hs };
    const w2 = width / 2, h2 = height / 2, gx = Math.floor(ws), gy = Math.floor(hs), gx1 = gx + 1, gy1 = gy + 1, sw = width / gx, sh = height / gy, pos = [], nor = [], uv = [], idx = [];
    for (let iy = 0; iy < gy1; iy++) { const y = iy * sh - h2; for (let ix = 0; ix < gx1; ix++) { pos.push(ix * sw - w2, -y, 0); nor.push(0, 0, 1); uv.push(ix / gx, 1 - iy / gy); } }
    for (let iy = 0; iy < gy; iy++) for (let ix = 0; ix < gx; ix++) { const a = ix + gx1 * iy, b = ix + gx1 * (iy + 1), c = (ix + 1) + gx1 * (iy + 1), d = (ix + 1) + gx1 * iy; idx.push(a, b, d, b, c, d); }
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class BoxGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, depth = 1, ws = 1, hs = 1, ds = 1) {
    super(); this.parameters = { width, height, depth }; const pos = [], nor = [], uv = [], idx = []; let nv = 0, groupStart = 0;
    const plane = (u, v, w, udir, vdir, W, H, D, gx, gy, mi) => {
      const sw = W / gx, sh = H / gy, wh = W / 2, hh = H / 2, dh = D / 2, gx1 = gx + 1, gy1 = gy + 1; let vc = 0; const vec = [0, 0, 0];
      for (let iy = 0; iy < gy1; iy++) { const y = iy * sh - hh; for (let ix = 0; ix < gx1; ix++) { const x = ix * sw - wh; vec[u] = x * udir; vec[v] = y * vdir; vec[w] = dh; pos.push(vec[0], vec[1], vec[2]); vec[u] = 0; vec[v] = 0; vec[w] = D > 0 ? 1 : -1; nor.push(vec[0], vec[1], vec[2]); uv.push(ix / gx, 1 - iy / gy); vc++; } }
      for (let iy = 0; iy < gy; iy++) for (let ix = 0; ix < gx; ix++) { const a = nv + ix + gx1 * iy, b = nv + ix + gx1 * (iy + 1), c = nv + (ix + 1) + gx1 * (iy + 1), d = nv + (ix + 1) + gx1 * iy; idx.push(a, b, d, b, c, d); }
      this.addGroup(groupStart, gx * gy * 6, mi); groupStart += gx * gy * 6; nv += vc;
    };
    plane(2, 1, 0, -1, -1, depth, height, width, ds, hs, 0); plane(2, 1, 0, 1, -1, depth, height, -width, ds, hs, 1); plane(0, 2, 1, 1, 1, width, depth, height, ws, ds, 2);
    plane(0, 2, 1, 1, -1, width, depth, -height, ws, ds, 3); plane(0, 1, 2, 1, -1, width, height, depth, ws, hs, 4); plane(0, 1, 2, -1, -1, width, height, -depth, ws, hs, 5);
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class CylinderGeometry extends BufferGeometry {
  constructor(rt = 1, rb = 1, height = 1, rs = 8, hs = 1, open = false, ts = 0, tl = Math.PI * 2) {
    super(); this.parameters = { radiusTop: rt, radiusBottom: rb, height }; rs = Math.floor(rs); hs = Math.floor(hs); const pos = [], nor = [], uv = [], idx = [], grid = []; let index = 0; const half = height / 2, slope = (rb - rt) / height;
    for (let y = 0; y <= hs; y++) { const row = [], v = y / hs, r = v * (rb - rt) + rt; for (let x = 0; x <= rs; x++) { const u = x / rs, th = u * tl + ts, s = Math.sin(th), c = Math.cos(th); pos.push(r * s, -v * height + half, r * c); const n = new Vector3(s, slope, c).normalize(); nor.push(n.x, n.y, n.z); uv.push(u, 1 - v); row.push(index++); } grid.push(row); }
    for (let x = 0; x < rs; x++) for (let y = 0; y < hs; y++) { const a = grid[y][x], b = grid[y + 1][x], c = grid[y + 1][x + 1], d = grid[y][x + 1]; idx.push(a, b, d, b, c, d); }
    const cap = (top) => {
      const rad = top ? rt : rb, sign = top ? 1 : -1, cs = index; for (let x = 1; x <= rs; x++) { pos.push(0, half * sign, 0); nor.push(0, sign, 0); uv.push(0.5, 0.5); index++; } const ce = index;
      for (let x = 0; x <= rs; x++) { const u = x / rs, th = u * tl + ts, c = Math.cos(th), s = Math.sin(th); pos.push(rad * s, half * sign, rad * c); nor.push(0, sign, 0); uv.push(c * 0.5 + 0.5, s * 0.5 * sign + 0.5); index++; }
      for (let x = 0; x < rs; x++) { const c = cs + x, i = ce + x; if (top) idx.push(i, i + 1, c); else idx.push(i + 1, i, c); }
    };
    if (!open) { if (rt > 0) cap(true); if (rb > 0) cap(false); }
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class ConeGeometry extends CylinderGeometry { constructor(r = 1, h = 1, rs = 8, hs = 1, open = false, ts = 0, tl = Math.PI * 2) { super(0, r, h, rs, hs, open, ts, tl); } }
export class CircleGeometry extends BufferGeometry {
  constructor(radius = 1, segments = 8, ts = 0, tl = Math.PI * 2) {
    super(); segments = Math.max(3, segments); const pos = [0, 0, 0], nor = [0, 0, 1], uv = [0.5, 0.5], idx = [];
    for (let s = 0, i = 3; s <= segments; s++, i += 3) { const sg = ts + s / segments * tl; pos.push(radius * Math.cos(sg), radius * Math.sin(sg), 0); nor.push(0, 0, 1); uv.push((pos[i] / radius + 1) / 2, (pos[i + 1] / radius + 1) / 2); }
    for (let i = 1; i <= segments; i++) idx.push(i, i + 1, 0);
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, ws = 8, hs = 6, ps = 0, pl = Math.PI * 2, ts = 0, tl = Math.PI) {
    super(); ws = Math.max(3, Math.floor(ws)); hs = Math.max(2, Math.floor(hs)); const te = Math.min(ts + tl, Math.PI), pos = [], nor = [], uv = [], idx = [], grid = []; let index = 0;
    for (let iy = 0; iy <= hs; iy++) { const row = [], v = iy / hs; let uo = 0; if (iy === 0 && ts === 0) uo = 0.5 / ws; else if (iy === hs && te === Math.PI) uo = -0.5 / ws;
      for (let ix = 0; ix <= ws; ix++) { const u = ix / ws, x = -radius * Math.cos(ps + u * pl) * Math.sin(ts + v * tl), y = radius * Math.cos(ts + v * tl), z = radius * Math.sin(ps + u * pl) * Math.sin(ts + v * tl); pos.push(x, y, z); const n = new Vector3(x, y, z).normalize(); nor.push(n.x, n.y, n.z); uv.push(u + uo, 1 - v); row.push(index++); } grid.push(row); }
    for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) { const a = grid[iy][ix + 1], b = grid[iy][ix], c = grid[iy + 1][ix], d = grid[iy + 1][ix + 1]; if (iy !== 0 || ts > 0) idx.push(a, b, d); if (iy !== hs - 1 || te < Math.PI) idx.push(b, c, d); }
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class TorusGeometry extends BufferGeometry {
  constructor(radius = 1, tube = 0.4, rs = 8, ts = 6, arc = Math.PI * 2) {
    super(); rs = Math.floor(rs); ts = Math.floor(ts); const pos = [], nor = [], uv = [], idx = [];
    for (let j = 0; j <= rs; j++) for (let i = 0; i <= ts; i++) { const u = i / ts * arc, v = j / rs * Math.PI * 2, x = (radius + tube * Math.cos(v)) * Math.cos(u), y = (radius + tube * Math.cos(v)) * Math.sin(u), z = tube * Math.sin(v); pos.push(x, y, z); const cx = radius * Math.cos(u), cy = radius * Math.sin(u), n = new Vector3(x - cx, y - cy, z).normalize(); nor.push(n.x, n.y, n.z); uv.push(i / ts, j / rs); }
    for (let j = 1; j <= rs; j++) for (let i = 1; i <= ts; i++) { const a = (ts + 1) * j + i - 1, b = (ts + 1) * (j - 1) + i - 1, c = (ts + 1) * (j - 1) + i, d = (ts + 1) * j + i; idx.push(a, b, d, b, c, d); }
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class RingGeometry extends BufferGeometry {
  constructor(ir = 0.5, or = 1, ts = 8, ps = 1, tstart = 0, tl = Math.PI * 2) {
    super(); ts = Math.max(3, ts); ps = Math.max(1, ps); const pos = [], nor = [], uv = [], idx = []; let radius = ir; const rstep = (or - ir) / ps;
    for (let j = 0; j <= ps; j++) { for (let i = 0; i <= ts; i++) { const sg = tstart + i / ts * tl, x = radius * Math.cos(sg), y = radius * Math.sin(sg); pos.push(x, y, 0); nor.push(0, 0, 1); uv.push((x / or + 1) / 2, (y / or + 1) / 2); } radius += rstep; }
    for (let j = 0; j < ps; j++) { const tsl = j * (ts + 1); for (let i = 0; i < ts; i++) { const sg = i + tsl, a = sg, b = sg + ts + 1, c = sg + ts + 2, d = sg + 1; idx.push(a, b, d, b, c, d); } }
    const g = build(pos, nor, uv, idx); this.attributes = g.attributes; this.index = g.index;
  }
}
export class LatheGeometry extends BufferGeometry {
  constructor(points, segments = 12, phiStart = 0, phiLength = Math.PI * 2) {
    super(); segments = Math.floor(segments); phiLength = Math.max(0, Math.min(Math.PI * 2, phiLength)); const idx = [], pos = [], uv = [], inv = 1 / segments, nrm = [], initN = new Vector3(), n = new Vector3(), curN = new Vector3(), prevN = new Vector3(); let dx = 0, dy = 0;
    for (let j = 0; j <= points.length - 1; j++) {
      switch (j) { case 0: dx = points[j + 1].x - points[j].x; dy = points[j + 1].y - points[j].y; n.x = dy * 1.0; n.y = -dx; n.z = dy * 0.0; prevN.copy(n); n.normalize(); initN.copy(n); break;
        case points.length - 1: nrm.push(prevN.x, prevN.y, prevN.z); break;
        default: dx = points[j + 1].x - points[j].x; dy = points[j + 1].y - points[j].y; n.x = dy * 1.0; n.y = -dx; n.z = dy * 0.0; curN.copy(n); n.x += prevN.x; n.y += prevN.y; n.z += prevN.z; n.normalize(); nrm.push(prevN.x, prevN.y, prevN.z); prevN.copy(curN); }
    }
    // (las normales de la version original se recalculan abajo para ser fieles al mallado)
    for (let i = 0; i <= segments; i++) { const phi = phiStart + i * inv * phiLength, sin = Math.sin(phi), cos = Math.cos(phi); for (let j = 0; j <= points.length - 1; j++) { pos.push(points[j].x * sin, points[j].y, points[j].x * cos); uv.push(i / segments, j / (points.length - 1)); } }
    for (let i = 0; i < segments; i++) for (let j = 0; j < points.length - 1; j++) { const base = j + i * points.length, a = base, b = base + points.length, c = base + points.length + 1, d = base + 1; idx.push(a, b, d, c, d, b); }
    this.setIndex(idx); this.setAttribute('position', new Float32BufferAttribute(pos, 3)); this.setAttribute('uv', new Float32BufferAttribute(uv, 2)); this.computeVertexNormals();
    // costura: igualar normales de la primera y ultima columna cuando es revolucion completa (igual que r128)
    if (phiLength === Math.PI * 2) { const nr = this.attributes.normal.array, c = points.length * 3; for (let j = 0; j < points.length; j++) { const l = segments * c + j * 3; for (let k = 0; k < 3; k++) { const s = nr[j * 3 + k] + nr[l + k]; nr[j * 3 + k] = nr[l + k] = s; } } this.attributes.normal.needsUpdate = true; for (let i = 0; i < nr.length; i += 3) { const l = Math.hypot(nr[i], nr[i + 1], nr[i + 2]) || 1; nr[i] /= l; nr[i + 1] /= l; nr[i + 2] /= l; } }
  }
}
