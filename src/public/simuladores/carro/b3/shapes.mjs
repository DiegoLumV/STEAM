// b3/shapes.mjs — curvas, formas 2D (Shape/Path), tubos y extrusiones.
import { Vector2, Vector3 } from './math.mjs';
import { BufferGeometry, Float32BufferAttribute, setEarcut, earcut } from './geometry.mjs';
export { setEarcut };
const EPS = Number.EPSILON;

export class Curve {
  constructor() { this.arcLengthDivisions = 200; }
  getPoint() { return new Vector3(); }
  getPointAt(u, t) { return this.getPoint(this.getUtoTmapping(u), t); }
  getPoints(d = 5) { const p = []; for (let i = 0; i <= d; i++) p.push(this.getPoint(i / d)); return p; }
  getSpacedPoints(d = 5) { const p = []; for (let i = 0; i <= d; i++) p.push(this.getPointAt(i / d)); return p; }
  getLength() { const l = this.getLengths(); return l[l.length - 1]; }
  getLengths(div = this.arcLengthDivisions) {
    if (this.cacheArcLengths && this.cacheArcLengths.length === div + 1 && !this.needsUpdate) return this.cacheArcLengths;
    this.needsUpdate = false; const cache = [0]; let last = this.getPoint(0), sum = 0; for (let p = 1; p <= div; p++) { const cur = this.getPoint(p / div); sum += cur.distanceTo(last); cache.push(sum); last = cur; } this.cacheArcLengths = cache; return cache;
  }
  updateArcLengths() { this.needsUpdate = true; this.getLengths(); }
  getUtoTmapping(u, distance) {
    const arc = this.getLengths(), il = arc.length; const target = distance !== undefined ? distance : u * arc[il - 1]; let lo = 0, hi = il - 1, i = 0;
    while (lo <= hi) { i = Math.floor(lo + (hi - lo) / 2); const c = arc[i] - target; if (c < 0) lo = i + 1; else if (c > 0) hi = i - 1; else { hi = i; break; } }
    i = hi; if (arc[i] === target) return i / (il - 1);
    const before = arc[i], after = arc[i + 1], frac = (target - before) / (after - before); return (i + frac) / (il - 1);
  }
  getTangent(t, target) { const d = 0.0001; let t1 = t - d, t2 = t + d; if (t1 < 0) t1 = 0; if (t2 > 1) t2 = 1; const a = this.getPoint(t1), b = this.getPoint(t2), o = target || (a.isVector2 ? new Vector2() : new Vector3()); return o.copy(b).sub(a).normalize(); }
  getTangentAt(u, target) { return this.getTangent(this.getUtoTmapping(u), target); }
  computeFrenetFrames(segments, closed) {
    const normal = new Vector3(), tangents = [], normals = [], binormals = [], vec = new Vector3(); let min = Number.MAX_VALUE, tx, ty, tz;
    for (let i = 0; i <= segments; i++) tangents[i] = this.getTangentAt(i / segments).normalize();
    normals[0] = new Vector3(); binormals[0] = new Vector3(); tx = Math.abs(tangents[0].x); ty = Math.abs(tangents[0].y); tz = Math.abs(tangents[0].z);
    if (tx <= min) { min = tx; normal.set(1, 0, 0); } if (ty <= min) { min = ty; normal.set(0, 1, 0); } if (tz <= min) normal.set(0, 0, 1);
    vec.crossVectors(tangents[0], normal).normalize(); normals[0].crossVectors(tangents[0], vec); binormals[0].crossVectors(tangents[0], normals[0]);
    for (let i = 1; i <= segments; i++) {
      normals[i] = normals[i - 1].clone(); binormals[i] = binormals[i - 1].clone(); vec.crossVectors(tangents[i - 1], tangents[i]);
      if (vec.length() > EPS) { vec.normalize(); const th = Math.acos(Math.max(-1, Math.min(1, tangents[i - 1].dot(tangents[i])))); normals[i].applyAxisAngle(vec, th); }
      binormals[i].crossVectors(tangents[i], normals[i]);
    }
    if (closed === true) {
      let th = Math.acos(Math.max(-1, Math.min(1, normals[0].dot(normals[segments])))); th /= segments; if (tangents[0].dot(vec.crossVectors(normals[0], normals[segments])) > 0) th = -th;
      for (let i = 1; i <= segments; i++) { normals[i].applyAxisAngle(tangents[i], th * i); binormals[i].crossVectors(tangents[i], normals[i]); }
    }
    return { tangents, normals, binormals };
  }
}
class CubicPoly {
  init(x0, x1, t0, t1) { this.c0 = x0; this.c1 = t0; this.c2 = -3 * x0 + 3 * x1 - 2 * t0 - t1; this.c3 = 2 * x0 - 2 * x1 + t0 + t1; }
  initCatmullRom(x0, x1, x2, x3, tension) { this.init(x1, x2, tension * (x2 - x0), tension * (x3 - x1)); }
  initNonuniformCatmullRom(x0, x1, x2, x3, dt0, dt1, dt2) { let t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1, t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2; t1 *= dt1; t2 *= dt1; this.init(x1, x2, t1, t2); }
  calc(t) { const t2 = t * t; return this.c0 + this.c1 * t + this.c2 * t2 + this.c3 * t2 * t; }
}
const _px = new CubicPoly(), _py = new CubicPoly(), _pz = new CubicPoly(), _tmp = new Vector3();
export class CatmullRomCurve3 extends Curve {
  constructor(points = [], closed = false, curveType = 'centripetal', tension = 0.5) { super(); this.points = points; this.closed = closed; this.curveType = curveType; this.tension = tension; }
  getPoint(t, target = new Vector3()) {
    const points = this.points, l = points.length, p = (l - (this.closed ? 0 : 1)) * t; let ip = Math.floor(p), w = p - ip;
    if (this.closed) ip += ip > 0 ? 0 : (Math.floor(Math.abs(ip) / l) + 1) * l; else if (w === 0 && ip === l - 1) { ip = l - 2; w = 1; }
    let p0, p3; if (this.closed || ip > 0) p0 = points[(ip - 1) % l]; else { _tmp.subVectors(points[0], points[1]).add(points[0]); p0 = _tmp.clone(); }
    const p1 = points[ip % l], p2 = points[(ip + 1) % l]; if (this.closed || ip + 2 < l) p3 = points[(ip + 2) % l]; else { _tmp.subVectors(points[l - 1], points[l - 2]).add(points[l - 1]); p3 = _tmp.clone(); }
    if (this.curveType === 'centripetal' || this.curveType === 'chordal') {
      const pw = this.curveType === 'chordal' ? 0.5 : 0.25; let dt0 = Math.pow(p0.distanceToSquared(p1), pw), dt1 = Math.pow(p1.distanceToSquared(p2), pw), dt2 = Math.pow(p2.distanceToSquared(p3), pw);
      if (dt1 < 1e-4) dt1 = 1; if (dt0 < 1e-4) dt0 = dt1; if (dt2 < 1e-4) dt2 = dt1;
      _px.initNonuniformCatmullRom(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2); _py.initNonuniformCatmullRom(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2); _pz.initNonuniformCatmullRom(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2);
    } else { _px.initCatmullRom(p0.x, p1.x, p2.x, p3.x, this.tension); _py.initCatmullRom(p0.y, p1.y, p2.y, p3.y, this.tension); _pz.initCatmullRom(p0.z, p1.z, p2.z, p3.z, this.tension); }
    return target.set(_px.calc(w), _py.calc(w), _pz.calc(w));
  }
}
CatmullRomCurve3.prototype.isCatmullRomCurve3 = true;

// ------------------------------------------------------------------ curvas 2D / Path / Shape
class LineCurve extends Curve { constructor(a, b) { super(); this.v1 = a; this.v2 = b; this.isLineCurve = true; } getPoint(t, o = new Vector2()) { if (t === 1) return o.copy(this.v2); return o.copy(this.v2).sub(this.v1).multiplyScalar(t).add(this.v1); } getPoints() { return [this.v1.clone(), this.v2.clone()]; } }
class QuadraticBezierCurve extends Curve { constructor(a, b, c) { super(); this.v0 = a; this.v1 = b; this.v2 = c; } getPoint(t, o = new Vector2()) { const k = 1 - t, a = k * k, b = 2 * k * t, c = t * t; return o.set(a * this.v0.x + b * this.v1.x + c * this.v2.x, a * this.v0.y + b * this.v1.y + c * this.v2.y); } }
class CubicBezierCurve extends Curve { constructor(a, b, c, d) { super(); this.v0 = a; this.v1 = b; this.v2 = c; this.v3 = d; } getPoint(t, o = new Vector2()) { const k = 1 - t, a = k * k * k, b = 3 * k * k * t, c = 3 * k * t * t, d = t * t * t; return o.set(a * this.v0.x + b * this.v1.x + c * this.v2.x + d * this.v3.x, a * this.v0.y + b * this.v1.y + c * this.v2.y + d * this.v3.y); } }
class EllipseCurve extends Curve {
  constructor(x = 0, y = 0, xr = 1, yr = 1, a0 = 0, a1 = Math.PI * 2, cw = false, rot = 0) { super(); this.isEllipseCurve = true; Object.assign(this, { aX: x, aY: y, xRadius: xr, yRadius: yr, aStartAngle: a0, aEndAngle: a1, aClockwise: cw, aRotation: rot }); }
  getPoint(t, o = new Vector2()) {
    const two = Math.PI * 2; let d = this.aEndAngle - this.aStartAngle; const same = Math.abs(d) < EPS; while (d < 0) d += two; while (d > two) d -= two; if (d < EPS) d = same ? 0 : two;
    if (this.aClockwise === true && !same) { if (d === two) d = -two; else d = d - two; }
    const ang = this.aStartAngle + t * d; let x = this.aX + this.xRadius * Math.cos(ang), y = this.aY + this.yRadius * Math.sin(ang);
    if (this.aRotation !== 0) { const c = Math.cos(this.aRotation), s = Math.sin(this.aRotation), tx = x - this.aX, ty = y - this.aY; x = tx * c - ty * s + this.aX; y = tx * s + ty * c + this.aY; }
    return o.set(x, y);
  }
}
export class Path {
  constructor(points) { this.curves = []; this.currentPoint = new Vector2(); this.autoClose = false; if (points) this.setFromPoints(points); }
  setFromPoints(pts) { this.moveTo(pts[0].x, pts[0].y); for (let i = 1; i < pts.length; i++) this.lineTo(pts[i].x, pts[i].y); return this; }
  moveTo(x, y) { this.currentPoint.set(x, y); return this; }
  lineTo(x, y) { const c = new LineCurve(this.currentPoint.clone(), new Vector2(x, y)); this.curves.push(c); this.currentPoint.set(x, y); return this; }
  quadraticCurveTo(cx, cy, x, y) { this.curves.push(new QuadraticBezierCurve(this.currentPoint.clone(), new Vector2(cx, cy), new Vector2(x, y))); this.currentPoint.set(x, y); return this; }
  bezierCurveTo(a, b, c, d, x, y) { this.curves.push(new CubicBezierCurve(this.currentPoint.clone(), new Vector2(a, b), new Vector2(c, d), new Vector2(x, y))); this.currentPoint.set(x, y); return this; }
  arc(x, y, r, a0, a1, cw) { return this.absarc(x + this.currentPoint.x, y + this.currentPoint.y, r, a0, a1, cw); }
  absarc(x, y, r, a0, a1, cw) { return this.absellipse(x, y, r, r, a0, a1, cw); }
  ellipse(x, y, xr, yr, a0, a1, cw, rot) { return this.absellipse(x + this.currentPoint.x, y + this.currentPoint.y, xr, yr, a0, a1, cw, rot); }
  absellipse(x, y, xr, yr, a0, a1, cw, rot) { const c = new EllipseCurve(x, y, xr, yr, a0, a1, cw, rot); if (this.curves.length > 0) { const f = c.getPoint(0); if (!f.equals(this.currentPoint)) this.lineTo(f.x, f.y); } this.curves.push(c); const l = c.getPoint(1); this.currentPoint.copy(l); return this; }
  closePath() { const s = this.curves[0].getPoint(0), e = this.curves[this.curves.length - 1].getPoint(1); if (!s.equals(e)) this.curves.push(new LineCurve(e, s)); return this; }
  getPoints(divisions = 12) {
    const pts = []; let last; for (const c of this.curves) { const res = c.isEllipseCurve ? divisions * 2 : c.isLineCurve ? 1 : divisions, p = c.getPoints(res); for (const q of p) { if (last && last.equals(q)) continue; pts.push(q); last = q; } }
    if (this.autoClose && pts.length > 1 && !pts[pts.length - 1].equals(pts[0])) pts.push(pts[0]); return pts;
  }
}
export class Shape extends Path {
  constructor(points) { super(points); this.holes = []; }
  getPointsHoles(d) { return this.holes.map((h) => h.getPoints(d)); }
  extractPoints(d) { return { shape: this.getPoints(d), holes: this.getPointsHoles(d) }; }
}
const area = (c) => { let a = 0; for (let p = c.length - 1, q = 0; q < c.length; p = q++) a += c[p].x * c[q].y - c[q].x * c[p].y; return a * 0.5; };
const isCW = (p) => area(p) < 0;
const removeDup = (pts) => { const n = pts.length; if (n > 2 && pts[n - 1].equals(pts[0])) pts.pop(); };
const triangulate = (contour, holes) => {
  removeDup(contour); holes.forEach(removeDup); const verts = [], hi = [];
  for (const p of contour) verts.push(p.x, p.y); let off = contour.length; holes.forEach((h) => { hi.push(off); off += h.length; for (const p of h) verts.push(p.x, p.y); });
  return { verts, hi };
};

export class ExtrudeGeometry extends BufferGeometry {
  constructor(shapes, options = {}) {
    super(); this.parameters = { shapes, options }; shapes = Array.isArray(shapes) ? shapes : [shapes]; const vArr = [], uvArr = [];
    for (const s of shapes) this._add(s, options, vArr, uvArr);
    this.setAttribute('position', new Float32BufferAttribute(vArr, 3)); this.setAttribute('uv', new Float32BufferAttribute(uvArr, 2)); this.computeVertexNormals();
  }
  _add(shape, o, V, UV) {
    const curveSegments = o.curveSegments !== undefined ? o.curveSegments : 12, steps = o.steps !== undefined ? o.steps : 1, depth = o.depth !== undefined ? o.depth : 100;
    let bevelEnabled = o.bevelEnabled !== undefined ? o.bevelEnabled : true, bevelThickness = o.bevelThickness !== undefined ? o.bevelThickness : 6, bevelSize = o.bevelSize !== undefined ? o.bevelSize : bevelThickness - 2, bevelOffset = o.bevelOffset !== undefined ? o.bevelOffset : 0, bevelSegments = o.bevelSegments !== undefined ? o.bevelSegments : 3;
    if (!bevelEnabled) { bevelSegments = 0; bevelThickness = 0; bevelSize = 0; bevelOffset = 0; }
    const sp = shape.extractPoints(curveSegments); let vertices = sp.shape; const holes = sp.holes;
    if (!isCW(vertices)) { vertices = vertices.reverse(); for (let h = 0; h < holes.length; h++) if (isCW(holes[h])) holes[h] = holes[h].reverse(); }
    const tri = triangulate(vertices, holes); const tr = earcut(tri.verts, tri.hi); const faces = []; for (let i = 0; i < tr.length; i += 3) faces.push([tr[i], tr[i + 1], tr[i + 2]]);
    const contour = vertices; for (const h of holes) vertices = vertices.concat(h);
    const vlen = vertices.length, flen = faces.length;
    const bevelVec = (pt, prev, next) => {
      let tx, ty, shrink; const vpx = pt.x - prev.x, vpy = pt.y - prev.y, vnx = next.x - pt.x, vny = next.y - pt.y, lsq = vpx * vpx + vpy * vpy, col = vpx * vny - vpy * vnx;
      if (Math.abs(col) > EPS) {
        const vpl = Math.sqrt(lsq), vnl = Math.sqrt(vnx * vnx + vny * vny), psx = prev.x - vpy / vpl, psy = prev.y + vpx / vpl, nsx = next.x - vny / vnl, nsy = next.y + vnx / vnl;
        const sf = ((nsx - psx) * vny - (nsy - psy) * vnx) / (vpx * vny - vpy * vnx); tx = psx + vpx * sf - pt.x; ty = psy + vpy * sf - pt.y; const tl = tx * tx + ty * ty;
        if (tl <= 2) return new Vector2(tx, ty); shrink = Math.sqrt(tl / 2);
      } else {
        let eq = false; if (vpx > EPS) { if (vnx > EPS) eq = true; } else if (vpx < -EPS) { if (vnx < -EPS) eq = true; } else if (Math.sign(vpy) === Math.sign(vny)) eq = true;
        if (eq) { tx = -vpy; ty = vpx; shrink = Math.sqrt(lsq); } else { tx = vpx; ty = vpy; shrink = Math.sqrt(lsq / 2); }
      }
      return new Vector2(tx / shrink, ty / shrink);
    };
    const movements = (c) => c.map((p, i) => bevelVec(p, c[(i + c.length - 1) % c.length], c[(i + 1) % c.length]));
    const cm = movements(contour), hm = holes.map(movements); let vm = cm.concat(); hm.forEach((m) => { vm = vm.concat(m); });
    const layers = [], at = (pt, vec, size) => vec.clone().multiplyScalar(size).add(pt);
    const lay = (list) => layers.push(list);
    for (let b = 0; b < bevelSegments; b++) { const t = b / bevelSegments, z = bevelThickness * Math.cos(t * Math.PI / 2), bs = bevelSize * Math.sin(t * Math.PI / 2) + bevelOffset, L = []; contour.forEach((p, i) => { const v = at(p, cm[i], bs); L.push([v.x, v.y, -z]); }); holes.forEach((h, k) => h.forEach((p, i) => { const v = at(p, hm[k][i], bs); L.push([v.x, v.y, -z]); })); lay(L); }
    const bs0 = bevelSize + bevelOffset;
    { const L = []; vertices.forEach((p, i) => { const v = bevelEnabled ? at(p, vm[i], bs0) : p; L.push([v.x, v.y, 0]); }); lay(L); }
    for (let s = 1; s <= steps; s++) { const L = []; vertices.forEach((p, i) => { const v = bevelEnabled ? at(p, vm[i], bs0) : p; L.push([v.x, v.y, depth / steps * s]); }); lay(L); }
    for (let b = bevelSegments - 1; b >= 0; b--) { const t = b / bevelSegments, z = bevelThickness * Math.cos(t * Math.PI / 2), bs = bevelSize * Math.sin(t * Math.PI / 2) + bevelOffset, L = []; contour.forEach((p, i) => { const v = at(p, cm[i], bs); L.push([v.x, v.y, depth + z]); }); holes.forEach((h, k) => h.forEach((p, i) => { const v = at(p, hm[k][i], bs); L.push([v.x, v.y, depth + z]); })); lay(L); }
    const P = (idx) => layers[Math.floor(idx / vlen)][idx % vlen];
    const vtx = (a) => { const p = P(a); V.push(p[0], p[1], p[2]); };
    const f3 = (a, b, c) => { const s = V.length / 3; vtx(a); vtx(b); vtx(c); const A = P(a), B = P(b), C = P(c); UV.push(A[0], A[1], B[0], B[1], C[0], C[1]); void s; };
    const f4 = (a, b, c, d) => {
      vtx(a); vtx(b); vtx(d); vtx(b); vtx(c); vtx(d); const A = P(a), B = P(b), C = P(c), D = P(d);
      if (Math.abs(A[1] - B[1]) < Math.abs(A[0] - B[0])) UV.push(A[0], 1 - A[2], B[0], 1 - B[2], D[0], 1 - D[2], B[0], 1 - B[2], C[0], 1 - C[2], D[0], 1 - D[2]);
      else UV.push(A[1], 1 - A[2], B[1], 1 - B[2], D[1], 1 - D[2], B[1], 1 - B[2], C[1], 1 - C[2], D[1], 1 - D[2]);
    };
    let start = V.length / 3;
    if (bevelEnabled) { let off = 0; for (const f of faces) f3(f[2] + off, f[1] + off, f[0] + off); off = vlen * (steps + bevelSegments * 2); for (const f of faces) f3(f[0] + off, f[1] + off, f[2] + off); }
    else { for (const f of faces) f3(f[2], f[1], f[0]); for (const f of faces) f3(f[0] + vlen * steps, f[1] + vlen * steps, f[2] + vlen * steps); }
    this.addGroup(start, V.length / 3 - start, 0); start = V.length / 3;
    const walls = (c, lo) => { let i = c.length; while (--i >= 0) { const j = i; let k = i - 1; if (k < 0) k = c.length - 1; for (let s = 0, sl = steps + bevelSegments * 2; s < sl; s++) { const s1 = vlen * s, s2 = vlen * (s + 1); f4(lo + j + s1, lo + k + s1, lo + k + s2, lo + j + s2); } } };
    let lo = 0; walls(contour, lo); lo += contour.length; for (const h of holes) { walls(h, lo); lo += h.length; }
    this.addGroup(start, V.length / 3 - start, 1);
  }
}

export class TubeGeometry extends BufferGeometry {
  constructor(path, tubularSegments = 64, radius = 1, radialSegments = 8, closed = false) {
    super(); this.parameters = { path, tubularSegments, radius, radialSegments, closed }; const frames = path.computeFrenetFrames(tubularSegments, closed); this.tangents = frames.tangents; this.normals = frames.normals; this.binormals = frames.binormals;
    const vertex = new Vector3(), normal = new Vector3(), P = new Vector3(), pos = [], nor = [], uv = [], idx = [];
    const seg = (i) => { path.getPointAt(i / tubularSegments, P); const N = frames.normals[i], B = frames.binormals[i]; for (let j = 0; j <= radialSegments; j++) { const v = j / radialSegments * Math.PI * 2, sin = Math.sin(v), cos = -Math.cos(v); normal.x = cos * N.x + sin * B.x; normal.y = cos * N.y + sin * B.y; normal.z = cos * N.z + sin * B.z; normal.normalize(); nor.push(normal.x, normal.y, normal.z); vertex.x = P.x + radius * normal.x; vertex.y = P.y + radius * normal.y; vertex.z = P.z + radius * normal.z; pos.push(vertex.x, vertex.y, vertex.z); } };
    for (let i = 0; i < tubularSegments; i++) seg(i); seg(closed === false ? tubularSegments : 0);
    for (let i = 0; i <= tubularSegments; i++) for (let j = 0; j <= radialSegments; j++) uv.push(i / tubularSegments, j / radialSegments);
    for (let j = 1; j <= tubularSegments; j++) for (let i = 1; i <= radialSegments; i++) { const a = (radialSegments + 1) * (j - 1) + (i - 1), b = (radialSegments + 1) * j + (i - 1), c = (radialSegments + 1) * j + i, d = (radialSegments + 1) * (j - 1) + i; idx.push(a, b, d, b, c, d); }
    this.setIndex(idx); this.setAttribute('position', new Float32BufferAttribute(pos, 3)); this.setAttribute('normal', new Float32BufferAttribute(nor, 3)); this.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  }
}
