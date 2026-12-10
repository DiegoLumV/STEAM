// b3/math.mjs — matematica 3D (vectores, matrices, cuaterniones, color) para el simulador sobre Babylon.js.
// Convenciones: sistema de mano derecha, matrices column-major (como las usa el resto del simulador).
export const MathUtils = {
  DEG2RAD: Math.PI / 180, RAD2DEG: 180 / Math.PI,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  degToRad: (d) => d * Math.PI / 180, radToDeg: (r) => r * 180 / Math.PI,
  lerp: (a, b, t) => (1 - t) * a + t * b,
  smoothstep: (x, a, b) => { if (x <= a) return 0; if (x >= b) return 1; x = (x - a) / (b - a); return x * x * (3 - 2 * x); },
};
export class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; } copy(v) { this.x = v.x; this.y = v.y; return this; } clone() { return new Vector2(this.x, this.y); }
  add(v) { this.x += v.x; this.y += v.y; return this; } addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; return this; } subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; return this; } length() { return Math.hypot(this.x, this.y); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y); } normalize() { const l = this.length() || 1; return this.multiplyScalar(1 / l); }
  equals(v) { return v.x === this.x && v.y === this.y; } toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; return a; }
}
export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { this.x = this.y = this.z = s; return this; }
  setX(x) { this.x = x; return this; } setY(y) { this.y = y; return this; } setZ(z) { this.z = z; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  addScalar(s) { this.x += s; this.y += s; this.z += s; return this; }
  addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
  addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
  multiply(v) { this.x *= v.x; this.y *= v.y; this.z *= v.z; return this; }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  negate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; } length() { return Math.sqrt(this.lengthSq()); }
  normalize() { return this.divideScalar(this.length() || 1); } setLength(l) { return this.normalize().multiplyScalar(l); }
  cross(v) { return this.crossVectors(this, v); }
  crossVectors(a, b) { const ax = a.x, ay = a.y, az = a.z, bx = b.x, by = b.y, bz = b.z; this.x = ay * bz - az * by; this.y = az * bx - ax * bz; this.z = ax * by - ay * bx; return this; }
  distanceToSquared(v) { const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z; return dx * dx + dy * dy + dz * dz; } distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }
  lerp(v, t) { this.x += (v.x - this.x) * t; this.y += (v.y - this.y) * t; this.z += (v.z - this.z) * t; return this; }
  lerpVectors(a, b, t) { return this.subVectors(b, a).multiplyScalar(t).add(a); }
  min(v) { this.x = Math.min(this.x, v.x); this.y = Math.min(this.y, v.y); this.z = Math.min(this.z, v.z); return this; }
  max(v) { this.x = Math.max(this.x, v.x); this.y = Math.max(this.y, v.y); this.z = Math.max(this.z, v.z); return this; }
  clamp(a, b) { this.x = Math.max(a.x, Math.min(b.x, this.x)); this.y = Math.max(a.y, Math.min(b.y, this.y)); this.z = Math.max(a.z, Math.min(b.z, this.z)); return this; }
  applyMatrix4(m) { const x = this.x, y = this.y, z = this.z, e = m.elements; const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w; return this; }
  applyMatrix3(m) { const x = this.x, y = this.y, z = this.z, e = m.elements; this.x = e[0] * x + e[3] * y + e[6] * z; this.y = e[1] * x + e[4] * y + e[7] * z; this.z = e[2] * x + e[5] * y + e[8] * z; return this; }
  applyQuaternion(q) { const x = this.x, y = this.y, z = this.z, qx = q.x, qy = q.y, qz = q.z, qw = q.w; const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z; this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy; this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz; this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx; return this; }
  applyEuler(e) { return this.applyQuaternion(new Quaternion().setFromEuler(e)); }
  applyAxisAngle(a, ang) { return this.applyQuaternion(new Quaternion().setFromAxisAngle(a, ang)); }
  transformDirection(m) { const x = this.x, y = this.y, z = this.z, e = m.elements; this.x = e[0] * x + e[4] * y + e[8] * z; this.y = e[1] * x + e[5] * y + e[9] * z; this.z = e[2] * x + e[6] * y + e[10] * z; return this.normalize(); }
  setFromMatrixPosition(m) { const e = m.elements; this.x = e[12]; this.y = e[13]; this.z = e[14]; return this; }
  setFromMatrixColumn(m, i) { return this.fromArray(m.elements, i * 4); }
  setFromMatrixScale(m) { const e = m.elements; this.x = Math.hypot(e[0], e[1], e[2]); this.y = Math.hypot(e[4], e[5], e[6]); this.z = Math.hypot(e[8], e[9], e[10]); return this; }
  fromArray(a, o = 0) { this.x = a[o]; this.y = a[o + 1]; this.z = a[o + 2]; return this; } toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; return a; }
  equals(v) { return v.x === this.x && v.y === this.y && v.z === this.z; }
  project(cam) { return this.applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); }
  unproject(cam) { return this.applyMatrix4(cam.projectionMatrixInverse).applyMatrix4(cam.matrixWorld); }
}
export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; } copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; this.w = v.w; return this; } clone() { return new Vector4(this.x, this.y, this.z, this.w); }
}
export class Matrix3 {
  constructor() { this.elements = [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
  /** matriz normal (inversa transpuesta de la parte 3x3 de m4) */
  getNormalMatrix(m4) {
    const e = m4.elements, a = e[0], b = e[1], c = e[2], d = e[4], f = e[5], g = e[6], h = e[8], i = e[9], j = e[10];
    const A = f * j - g * i, B = g * h - d * j, C = d * i - f * h, det = a * A + b * B + c * C, id = det ? 1 / det : 0, o = this.elements;
    // inversa (cofactores / det) y luego transpuesta == cofactores / det en orden por columnas
    o[0] = A * id; o[1] = (c * i - b * j) * id; o[2] = (b * g - c * f) * id;
    o[3] = B * id; o[4] = (a * j - c * h) * id; o[5] = (c * d - a * g) * id;
    o[6] = C * id; o[7] = (b * h - a * i) * id; o[8] = (a * f - b * d) * id;
    // transponer
    const t = o.slice(); o[1] = t[3]; o[2] = t[6]; o[3] = t[1]; o[5] = t[7]; o[6] = t[2]; o[7] = t[5]; return this;
  }
}
export class Euler {
  constructor(x = 0, y = 0, z = 0, order = 'XYZ') { this._x = x; this._y = y; this._z = z; this.order = order; this._cb = null; }
  get x() { return this._x; } set x(v) { this._x = v; this._cb && this._cb(); }
  get y() { return this._y; } set y(v) { this._y = v; this._cb && this._cb(); }
  get z() { return this._z; } set z(v) { this._z = v; this._cb && this._cb(); }
  set(x, y, z, order) { this._x = x; this._y = y; this._z = z; if (order) this.order = order; this._cb && this._cb(); return this; }
  copy(e) { this._x = e._x; this._y = e._y; this._z = e._z; this.order = e.order; this._cb && this._cb(); return this; } clone() { return new Euler(this._x, this._y, this._z, this.order); }
  setFromQuaternion(q, order = this.order) { return this.setFromRotationMatrix(new Matrix4().makeRotationFromQuaternion(q), order); }
  setFromRotationMatrix(m, order = this.order) {
    const e = m.elements, m11 = e[0], m12 = e[4], m13 = e[8], m21 = e[1], m22 = e[5], m23 = e[9], m31 = e[2], m32 = e[6], m33 = e[10], c = MathUtils.clamp; let x, y, z;
    if (order === 'XYZ') { y = Math.asin(c(m13, -1, 1)); if (Math.abs(m13) < 0.9999999) { x = Math.atan2(-m23, m33); z = Math.atan2(-m12, m11); } else { x = Math.atan2(m32, m22); z = 0; } }
    else if (order === 'YXZ') { x = Math.asin(-c(m23, -1, 1)); if (Math.abs(m23) < 0.9999999) { y = Math.atan2(m13, m33); z = Math.atan2(m21, m22); } else { y = Math.atan2(-m31, m11); z = 0; } }
    else if (order === 'ZXY') { x = Math.asin(c(m32, -1, 1)); if (Math.abs(m32) < 0.9999999) { y = Math.atan2(-m31, m33); z = Math.atan2(-m12, m22); } else { y = 0; z = Math.atan2(m21, m11); } }
    else if (order === 'ZYX') { y = Math.asin(-c(m31, -1, 1)); if (Math.abs(m31) < 0.9999999) { x = Math.atan2(m32, m33); z = Math.atan2(m21, m11); } else { x = 0; z = Math.atan2(-m12, m22); } }
    else if (order === 'YZX') { z = Math.asin(c(m21, -1, 1)); if (Math.abs(m21) < 0.9999999) { x = Math.atan2(-m23, m22); y = Math.atan2(-m31, m11); } else { x = 0; y = Math.atan2(m13, m33); } }
    else { z = Math.asin(-c(m12, -1, 1)); if (Math.abs(m12) < 0.9999999) { x = Math.atan2(m32, m22); y = Math.atan2(m13, m11); } else { x = Math.atan2(-m23, m33); y = 0; } }
    this._x = x; this._y = y; this._z = z; this.order = order; this._cb && this._cb(); return this;
  }
}
export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this._x = x; this._y = y; this._z = z; this._w = w; this._cb = null; }
  fromArray(a, o = 0) { this._x = a[o]; this._y = a[o + 1]; this._z = a[o + 2]; this._w = a[o + 3]; this._cb && this._cb(); return this; } toArray(a = [], o = 0) { a[o] = this._x; a[o + 1] = this._y; a[o + 2] = this._z; a[o + 3] = this._w; return a; }
  get x() { return this._x; } set x(v) { this._x = v; this._cb && this._cb(); } get y() { return this._y; } set y(v) { this._y = v; this._cb && this._cb(); }
  get z() { return this._z; } set z(v) { this._z = v; this._cb && this._cb(); } get w() { return this._w; } set w(v) { this._w = v; this._cb && this._cb(); }
  set(x, y, z, w) { this._x = x; this._y = y; this._z = z; this._w = w; this._cb && this._cb(); return this; }
  copy(q) { return this.set(q._x, q._y, q._z, q._w); } clone() { return new Quaternion(this._x, this._y, this._z, this._w); }
  identity() { return this.set(0, 0, 0, 1); }
  setFromEuler(e) {
    const x = e._x, y = e._y, z = e._z, c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2), s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2); let qx, qy, qz, qw;
    switch (e.order) {
      case 'XYZ': qx = s1 * c2 * c3 + c1 * s2 * s3; qy = c1 * s2 * c3 - s1 * c2 * s3; qz = c1 * c2 * s3 + s1 * s2 * c3; qw = c1 * c2 * c3 - s1 * s2 * s3; break;
      case 'YXZ': qx = s1 * c2 * c3 + c1 * s2 * s3; qy = c1 * s2 * c3 - s1 * c2 * s3; qz = c1 * c2 * s3 - s1 * s2 * c3; qw = c1 * c2 * c3 + s1 * s2 * s3; break;
      case 'ZXY': qx = s1 * c2 * c3 - c1 * s2 * s3; qy = c1 * s2 * c3 + s1 * c2 * s3; qz = c1 * c2 * s3 + s1 * s2 * c3; qw = c1 * c2 * c3 - s1 * s2 * s3; break;
      case 'ZYX': qx = s1 * c2 * c3 - c1 * s2 * s3; qy = c1 * s2 * c3 + s1 * c2 * s3; qz = c1 * c2 * s3 - s1 * s2 * c3; qw = c1 * c2 * c3 + s1 * s2 * s3; break;
      case 'YZX': qx = s1 * c2 * c3 + c1 * s2 * s3; qy = c1 * s2 * c3 + s1 * c2 * s3; qz = c1 * c2 * s3 - s1 * s2 * c3; qw = c1 * c2 * c3 - s1 * s2 * s3; break;
      default: qx = s1 * c2 * c3 - c1 * s2 * s3; qy = c1 * s2 * c3 - s1 * c2 * s3; qz = c1 * c2 * s3 + s1 * s2 * c3; qw = c1 * c2 * c3 + s1 * s2 * s3;   // XZY
    }
    return this.set(qx, qy, qz, qw);
  }
  setFromAxisAngle(a, ang) { const h = ang / 2, s = Math.sin(h); return this.set(a.x * s, a.y * s, a.z * s, Math.cos(h)); }
  setFromRotationMatrix(m) {
    const e = m.elements, m11 = e[0], m12 = e[4], m13 = e[8], m21 = e[1], m22 = e[5], m23 = e[9], m31 = e[2], m32 = e[6], m33 = e[10], tr = m11 + m22 + m33; let s;
    if (tr > 0) { s = 0.5 / Math.sqrt(tr + 1); return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s); }
    if (m11 > m22 && m11 > m33) { s = 2 * Math.sqrt(1 + m11 - m22 - m33); return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s); }
    if (m22 > m33) { s = 2 * Math.sqrt(1 + m22 - m11 - m33); return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s); }
    s = 2 * Math.sqrt(1 + m33 - m11 - m22); return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }
  setFromUnitVectors(a, b) {
    let r = a.dot(b) + 1;
    if (r < 1e-6) { r = 0; if (Math.abs(a.x) > Math.abs(a.z)) this.set(-a.y, a.x, 0, r); else this.set(0, -a.z, a.y, r); } else this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x, r);
    return this.normalize();
  }
  length() { return Math.hypot(this._x, this._y, this._z, this._w); }
  normalize() { const l = this.length(); if (l === 0) return this.set(0, 0, 0, 1); l && this.set(this._x / l, this._y / l, this._z / l, this._w / l); return this; }
  invert() { return this.set(-this._x, -this._y, -this._z, this._w); } conjugate() { return this.invert(); }
  dot(q) { return this._x * q._x + this._y * q._y + this._z * q._z + this._w * q._w; }
  multiply(q) { return this.multiplyQuaternions(this, q); } premultiply(q) { return this.multiplyQuaternions(q, this); }
  multiplyQuaternions(a, b) { const ax = a._x, ay = a._y, az = a._z, aw = a._w, bx = b._x, by = b._y, bz = b._z, bw = b._w; return this.set(ax * bw + aw * bx + ay * bz - az * by, ay * bw + aw * by + az * bx - ax * bz, az * bw + aw * bz + ax * by - ay * bx, aw * bw - ax * bx - ay * by - az * bz); }
  slerp(qb, t) {
    if (t === 0) return this; if (t === 1) return this.copy(qb); const x = this._x, y = this._y, z = this._z, w = this._w; let cos = w * qb._w + x * qb._x + y * qb._y + z * qb._z, bx = qb._x, by = qb._y, bz = qb._z, bw = qb._w;
    if (cos < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; cos = -cos; }
    if (cos >= 1) return this; const s2 = 1 - cos * cos; if (s2 <= 1e-9) { const s = 1 - t; return this.set(s * x + t * bx, s * y + t * by, s * z + t * bz, s * w + t * bw).normalize(); }
    const sin = Math.sqrt(s2), ha = Math.atan2(sin, cos), r1 = Math.sin((1 - t) * ha) / sin, r2 = Math.sin(t * ha) / sin; return this.set(x * r1 + bx * r2, y * r1 + by * r2, z * r1 + bz * r2, w * r1 + bw * r2);
  }
}
export class Matrix4 {
  constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  set(n11, n12, n13, n14, n21, n22, n23, n24, n31, n32, n33, n34, n41, n42, n43, n44) { const e = this.elements; e[0] = n11; e[4] = n12; e[8] = n13; e[12] = n14; e[1] = n21; e[5] = n22; e[9] = n23; e[13] = n24; e[2] = n31; e[6] = n32; e[10] = n33; e[14] = n34; e[3] = n41; e[7] = n42; e[11] = n43; e[15] = n44; return this; }
  identity() { return this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); }
  copy(m) { const a = this.elements, b = m.elements; for (let i = 0; i < 16; i++) a[i] = b[i]; return this; } clone() { return new Matrix4().copy(this); }
  fromArray(a, o = 0) { for (let i = 0; i < 16; i++) this.elements[i] = a[i + o]; return this; } toArray(a = [], o = 0) { for (let i = 0; i < 16; i++) a[o + i] = this.elements[i]; return a; }
  multiply(m) { return this.multiplyMatrices(this, m); } premultiply(m) { return this.multiplyMatrices(m, this); }
  multiplyMatrices(a, b) {
    const ae = a.elements, be = b.elements, te = this.elements;
    const a11 = ae[0], a12 = ae[4], a13 = ae[8], a14 = ae[12], a21 = ae[1], a22 = ae[5], a23 = ae[9], a24 = ae[13], a31 = ae[2], a32 = ae[6], a33 = ae[10], a34 = ae[14], a41 = ae[3], a42 = ae[7], a43 = ae[11], a44 = ae[15];
    const b11 = be[0], b12 = be[4], b13 = be[8], b14 = be[12], b21 = be[1], b22 = be[5], b23 = be[9], b24 = be[13], b31 = be[2], b32 = be[6], b33 = be[10], b34 = be[14], b41 = be[3], b42 = be[7], b43 = be[11], b44 = be[15];
    te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41; te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42; te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43; te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
    te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41; te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42; te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43; te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
    te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41; te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42; te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43; te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
    te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41; te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42; te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43; te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
    return this;
  }
  determinant() {
    const e = this.elements, n11 = e[0], n21 = e[1], n31 = e[2], n41 = e[3], n12 = e[4], n22 = e[5], n32 = e[6], n42 = e[7], n13 = e[8], n23 = e[9], n33 = e[10], n43 = e[11], n14 = e[12], n24 = e[13], n34 = e[14], n44 = e[15];
    return n41 * (+n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34) + n42 * (+n11 * n23 * n34 - n11 * n24 * n33 + n14 * n21 * n33 - n13 * n21 * n34 + n13 * n24 * n31 - n14 * n23 * n31) + n43 * (+n11 * n24 * n32 - n11 * n22 * n34 - n14 * n21 * n32 + n12 * n21 * n34 + n14 * n22 * n31 - n12 * n24 * n31) + n44 * (-n13 * n22 * n31 - n11 * n23 * n32 + n11 * n22 * n33 + n13 * n21 * n32 - n12 * n21 * n33 + n12 * n23 * n31);
  }
  invert() {
    const te = this.elements, n11 = te[0], n21 = te[1], n31 = te[2], n41 = te[3], n12 = te[4], n22 = te[5], n32 = te[6], n42 = te[7], n13 = te[8], n23 = te[9], n33 = te[10], n43 = te[11], n14 = te[12], n24 = te[13], n34 = te[14], n44 = te[15];
    const t11 = n23 * n34 * n42 - n24 * n33 * n42 + n24 * n32 * n43 - n22 * n34 * n43 - n23 * n32 * n44 + n22 * n33 * n44, t12 = n14 * n33 * n42 - n13 * n34 * n42 - n14 * n32 * n43 + n12 * n34 * n43 + n13 * n32 * n44 - n12 * n33 * n44, t13 = n13 * n24 * n42 - n14 * n23 * n42 + n14 * n22 * n43 - n12 * n24 * n43 - n13 * n22 * n44 + n12 * n23 * n44, t14 = n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34;
    const det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14; if (det === 0) return this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); const d = 1 / det;
    te[0] = t11 * d; te[1] = (n24 * n33 * n41 - n23 * n34 * n41 - n24 * n31 * n43 + n21 * n34 * n43 + n23 * n31 * n44 - n21 * n33 * n44) * d; te[2] = (n22 * n34 * n41 - n24 * n32 * n41 + n24 * n31 * n42 - n21 * n34 * n42 - n22 * n31 * n44 + n21 * n32 * n44) * d; te[3] = (n23 * n32 * n41 - n22 * n33 * n41 - n23 * n31 * n42 + n21 * n33 * n42 + n22 * n31 * n43 - n21 * n32 * n43) * d;
    te[4] = t12 * d; te[5] = (n13 * n34 * n41 - n14 * n33 * n41 + n14 * n31 * n43 - n11 * n34 * n43 - n13 * n31 * n44 + n11 * n33 * n44) * d; te[6] = (n14 * n32 * n41 - n12 * n34 * n41 - n14 * n31 * n42 + n11 * n34 * n42 + n12 * n31 * n44 - n11 * n32 * n44) * d; te[7] = (n12 * n33 * n41 - n13 * n32 * n41 + n13 * n31 * n42 - n11 * n33 * n42 - n12 * n31 * n43 + n11 * n32 * n43) * d;
    te[8] = t13 * d; te[9] = (n14 * n23 * n41 - n13 * n24 * n41 - n14 * n21 * n43 + n11 * n24 * n43 + n13 * n21 * n44 - n11 * n23 * n44) * d; te[10] = (n12 * n24 * n41 - n14 * n22 * n41 + n14 * n21 * n42 - n11 * n24 * n42 - n12 * n21 * n44 + n11 * n22 * n44) * d; te[11] = (n13 * n22 * n41 - n12 * n23 * n41 - n13 * n21 * n42 + n11 * n23 * n42 + n12 * n21 * n43 - n11 * n22 * n43) * d;
    te[12] = t14 * d; te[13] = (n13 * n24 * n31 - n14 * n23 * n31 + n14 * n21 * n33 - n11 * n24 * n33 - n13 * n21 * n34 + n11 * n23 * n34) * d; te[14] = (n14 * n22 * n31 - n12 * n24 * n31 - n14 * n21 * n32 + n11 * n24 * n32 + n12 * n21 * n34 - n11 * n22 * n34) * d; te[15] = (n12 * n23 * n31 - n13 * n22 * n31 + n13 * n21 * n32 - n11 * n23 * n32 - n12 * n21 * n33 + n11 * n22 * n33) * d;
    return this;
  }
  transpose() { const e = this.elements; let t; t = e[1]; e[1] = e[4]; e[4] = t; t = e[2]; e[2] = e[8]; e[8] = t; t = e[6]; e[6] = e[9]; e[9] = t; t = e[3]; e[3] = e[12]; e[12] = t; t = e[7]; e[7] = e[13]; e[13] = t; t = e[11]; e[11] = e[14]; e[14] = t; return this; }
  setPosition(x, y, z) { const e = this.elements; if (x.isVector3) { e[12] = x.x; e[13] = x.y; e[14] = x.z; } else { e[12] = x; e[13] = y; e[14] = z; } return this; }
  makeTranslation(x, y, z) { return this.set(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1); }
  makeScale(x, y, z) { return this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1); }
  makeRotationX(t) { const c = Math.cos(t), s = Math.sin(t); return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1); }
  makeRotationY(t) { const c = Math.cos(t), s = Math.sin(t); return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1); }
  makeRotationZ(t) { const c = Math.cos(t), s = Math.sin(t); return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); }
  makeRotationAxis(a, ang) { const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c, x = a.x, y = a.y, z = a.z, tx = t * x, ty = t * y; return this.set(tx * x + c, tx * y - s * z, tx * z + s * y, 0, tx * y + s * z, ty * y + c, ty * z - s * x, 0, tx * z - s * y, ty * z + s * x, t * z * z + c, 0, 0, 0, 0, 1); }
  makeRotationFromQuaternion(q) { return this.compose(_zero, q, _one); }
  makeBasis(x, y, z) { return this.set(x.x, y.x, z.x, 0, x.y, y.y, z.y, 0, x.z, y.z, z.z, 0, 0, 0, 0, 1); }
  extractRotation(m) { const e = this.elements, me = m.elements, sx = 1 / Math.hypot(me[0], me[1], me[2]), sy = 1 / Math.hypot(me[4], me[5], me[6]), sz = 1 / Math.hypot(me[8], me[9], me[10]); e[0] = me[0] * sx; e[1] = me[1] * sx; e[2] = me[2] * sx; e[3] = 0; e[4] = me[4] * sy; e[5] = me[5] * sy; e[6] = me[6] * sy; e[7] = 0; e[8] = me[8] * sz; e[9] = me[9] * sz; e[10] = me[10] * sz; e[11] = 0; e[12] = e[13] = e[14] = 0; e[15] = 1; return this; }
  compose(p, q, s) {
    const e = this.elements, x = q._x ?? q.x, y = q._y ?? q.y, z = q._z ?? q.z, w = q._w ?? q.w, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2, sx = s.x, sy = s.y, sz = s.z;
    e[0] = (1 - (yy + zz)) * sx; e[1] = (xy + wz) * sx; e[2] = (xz - wy) * sx; e[3] = 0; e[4] = (xy - wz) * sy; e[5] = (1 - (xx + zz)) * sy; e[6] = (yz + wx) * sy; e[7] = 0; e[8] = (xz + wy) * sz; e[9] = (yz - wx) * sz; e[10] = (1 - (xx + yy)) * sz; e[11] = 0; e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1; return this;
  }
  decompose(p, q, s) {
    const e = this.elements; let sx = Math.hypot(e[0], e[1], e[2]); const sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]); if (this.determinant() < 0) sx = -sx;
    p.x = e[12]; p.y = e[13]; p.z = e[14]; const m = _m1.copy(this), isx = 1 / sx, isy = 1 / sy, isz = 1 / sz, me = m.elements;
    me[0] *= isx; me[1] *= isx; me[2] *= isx; me[4] *= isy; me[5] *= isy; me[6] *= isy; me[8] *= isz; me[9] *= isz; me[10] *= isz; q.setFromRotationMatrix(m); s.x = sx; s.y = sy; s.z = sz; return this;
  }
  lookAt(eye, target, up) {
    const e = this.elements; _z.subVectors(eye, target); if (_z.lengthSq() === 0) _z.z = 1; _z.normalize(); _x.crossVectors(up, _z);
    if (_x.lengthSq() === 0) { if (Math.abs(up.z) === 1) _z.x += 1e-4; else _z.z += 1e-4; _z.normalize(); _x.crossVectors(up, _z); } _x.normalize(); _y.crossVectors(_z, _x);
    e[0] = _x.x; e[4] = _y.x; e[8] = _z.x; e[1] = _x.y; e[5] = _y.y; e[9] = _z.y; e[2] = _x.z; e[6] = _y.z; e[10] = _z.z; return this;
  }
  makePerspective(l, r, t, b, n, f) { const e = this.elements; e[0] = 2 * n / (r - l); e[4] = 0; e[8] = (r + l) / (r - l); e[12] = 0; e[1] = 0; e[5] = 2 * n / (t - b); e[9] = (t + b) / (t - b); e[13] = 0; e[2] = 0; e[6] = 0; e[10] = -(f + n) / (f - n); e[14] = -2 * f * n / (f - n); e[3] = 0; e[7] = 0; e[11] = -1; e[15] = 0; return this; }
  scale(v) { const e = this.elements, x = v.x, y = v.y, z = v.z; e[0] *= x; e[4] *= y; e[8] *= z; e[1] *= x; e[5] *= y; e[9] *= z; e[2] *= x; e[6] *= y; e[10] *= z; e[3] *= x; e[7] *= y; e[11] *= z; return this; }
}
const _zero = new Vector3(0, 0, 0), _one = new Vector3(1, 1, 1), _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _m1 = new Matrix4();
Vector3.prototype.isVector3 = true; Matrix4.prototype.isMatrix4 = true; Quaternion.prototype.isQuaternion = true; Euler.prototype.isEuler = true; Vector2.prototype.isVector2 = true;
export class Box3 {
  constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) { this.min = min; this.max = max; }
  set(a, b) { this.min.copy(a); this.max.copy(b); return this; } clone() { return new Box3(this.min.clone(), this.max.clone()); } copy(b) { this.min.copy(b.min); this.max.copy(b.max); return this; }
  makeEmpty() { this.min.set(Infinity, Infinity, Infinity); this.max.set(-Infinity, -Infinity, -Infinity); return this; }
  isEmpty() { return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z; }
  expandByPoint(p) { this.min.min(p); this.max.max(p); return this; }
  union(b) { this.min.min(b.min); this.max.max(b.max); return this; }
  getCenter(t = new Vector3()) { return this.isEmpty() ? t.set(0, 0, 0) : t.addVectors(this.min, this.max).multiplyScalar(0.5); }
  getSize(t = new Vector3()) { return this.isEmpty() ? t.set(0, 0, 0) : t.subVectors(this.max, this.min); }
  containsPoint(p) { return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y && p.z >= this.min.z && p.z <= this.max.z; }
  applyMatrix4(m) { if (this.isEmpty()) return this; const a = this.min, b = this.max, pts = []; for (let i = 0; i < 8; i++) pts.push(new Vector3(i & 1 ? b.x : a.x, i & 2 ? b.y : a.y, i & 4 ? b.z : a.z).applyMatrix4(m)); this.makeEmpty(); pts.forEach((p) => this.expandByPoint(p)); return this; }
  setFromPoints(pts) { this.makeEmpty(); pts.forEach((p) => this.expandByPoint(p)); return this; }
  expandByObject(o) { o.updateWorldMatrix(false, false); if (o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); this.union(bb); } for (const c of o.children) this.expandByObject(c); return this; }
  setFromObject(o) { this.makeEmpty(); return this.expandByObject(o); }
}
export class Color {
  constructor(r, g, b) { this.r = 1; this.g = 1; this.b = 1; if (r !== undefined) this.set(r, g, b); }
  set(r, g, b) { if (g === undefined && b === undefined) { if (r && r.isColor) return this.copy(r); if (typeof r === 'number') return this.setHex(r); if (typeof r === 'string') return this.setStyle(r); } else { this.r = r; this.g = g; this.b = b; } return this; }
  setScalar(s) { this.r = this.g = this.b = s; return this; }
  /** hex sRGB -> componentes lineales (como r128 con gamma: se guardan tal cual y el renderer convierte a lineal) */
  setHex(h) { h = Math.floor(h); this.r = (h >> 16 & 255) / 255; this.g = (h >> 8 & 255) / 255; this.b = (h & 255) / 255; return this; }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  setStyle(s) { if (/^#?[0-9a-f]{6}$/i.test(s)) return this.setHex(parseInt(s.replace('#', ''), 16)); if (/^#[0-9a-f]{3}$/i.test(s)) { const h = s.slice(1); return this.setHex(parseInt(h[0] + h[0] + h[1] + h[1] + h[2] + h[2], 16)); } const m = /rgba?\(([^)]+)\)/.exec(s); if (m) { const [r, g, b] = m[1].split(',').map(Number); this.r = r / 255; this.g = g / 255; this.b = b / 255; } return this; }
  getHex() { return (Math.round(MathUtils.clamp(this.r, 0, 1) * 255) << 16) | (Math.round(MathUtils.clamp(this.g, 0, 1) * 255) << 8) | Math.round(MathUtils.clamp(this.b, 0, 1) * 255); }
  getHexString() { return ('000000' + this.getHex().toString(16)).slice(-6); }
  getStyle() { return '#' + this.getHexString(); }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; } clone() { return new Color(this.r, this.g, this.b); }
  multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; } lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  lerpColors(a, b, t) { this.r = a.r + (b.r - a.r) * t; this.g = a.g + (b.g - a.g) * t; this.b = a.b + (b.b - a.b) * t; return this; }
  equals(c) { return c.r === this.r && c.g === this.g && c.b === this.b; }
  toArray(a = [], o = 0) { a[o] = this.r; a[o + 1] = this.g; a[o + 2] = this.b; return a; }
}
Color.prototype.isColor = true;
