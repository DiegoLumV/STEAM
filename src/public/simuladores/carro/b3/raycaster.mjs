// b3/raycaster.mjs — seleccion por rayo (triangulos en espacio local de cada malla), independiente del motor de render.
import { Vector3, Matrix4 } from './math.mjs';
import { DoubleSide, BackSide } from './scene.mjs';
export class Ray {
  constructor(o = new Vector3(), d = new Vector3(0, 0, -1)) { this.origin = o; this.direction = d; }
  at(t, tg = new Vector3()) { return tg.copy(this.direction).multiplyScalar(t).add(this.origin); }
  applyMatrix4(m) { this.origin.applyMatrix4(m); this.direction.transformDirection(m); return this; }
  clone() { return new Ray(this.origin.clone(), this.direction.clone()); }
}
const _inv = new Matrix4(), _ray = new Ray(), _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _e1 = new Vector3(), _e2 = new Vector3(), _p = new Vector3(), _t = new Vector3(), _q = new Vector3(), _n = new Vector3();
function hitBox(r, bb) {
  let tmin = -Infinity, tmax = Infinity; const o = r.origin, d = r.direction;
  for (const k of ['x', 'y', 'z']) { const inv = 1 / d[k], t1 = (bb.min[k] - o[k]) * inv, t2 = (bb.max[k] - o[k]) * inv; tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2)); }
  return tmax >= Math.max(tmin, 0);
}
export class Raycaster {
  constructor(origin, direction, near = 0, far = Infinity) { this.ray = new Ray(origin, direction); this.near = near; this.far = far; this.params = { Mesh: {}, Points: { threshold: 1 } }; }
  set(o, d) { this.ray.origin.copy(o); this.ray.direction.copy(d); }
  setFromCamera(c, cam) { cam.updateMatrixWorld(); this.ray.origin.setFromMatrixPosition(cam.matrixWorld); this.ray.direction.set(c.x, c.y, 0.5).unproject(cam).sub(this.ray.origin).normalize(); }
  intersectObject(obj, recursive = true, out = []) { this._hit(obj, out, recursive); out.sort((x, y) => x.distance - y.distance); return out; }
  intersectObjects(objs, recursive = true, out = []) { for (const o of objs) this._hit(o, out, recursive); out.sort((x, y) => x.distance - y.distance); return out; }
  _hit(o, out, rec) { if (o.layers && !(o.layers.mask & 1)) return; if (o.isMesh && !o.isInstancedMesh) this._mesh(o, out); if (rec) for (const c of o.children) this._hit(c, out, true); }
  _mesh(mesh, out) {
    const g = mesh.geometry, pos = g && g.attributes.position; if (!pos || !mesh.material) return; mesh.updateWorldMatrix(true, false); _inv.copy(mesh.matrixWorld).invert(); _ray.origin.copy(this.ray.origin).applyMatrix4(_inv); _ray.direction.copy(this.ray.direction).transformDirection(_inv);
    if (!g.boundingBox) g.computeBoundingBox(); if (!hitBox(_ray, g.boundingBox)) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], pa = pos.array, idx = g.index ? g.index.array : null, n = idx ? idx.length : pa.length / 3;
    const groupMat = (f) => { if (!Array.isArray(mesh.material) || !g.groups.length) return mats[0]; const v = f * 3; for (const gr of g.groups) if (v >= gr.start && v < gr.start + gr.count) return mats[gr.materialIndex] || mats[0]; return mats[0]; };
    const O = _ray.origin, D = _ray.direction;
    for (let f = 0; f < n; f += 3) {
      const ia = (idx ? idx[f] : f) * 3, ib = (idx ? idx[f + 1] : f + 1) * 3, ic = (idx ? idx[f + 2] : f + 2) * 3;
      _a.set(pa[ia], pa[ia + 1], pa[ia + 2]); _b.set(pa[ib], pa[ib + 1], pa[ib + 2]); _c.set(pa[ic], pa[ic + 1], pa[ic + 2]);
      _e1.subVectors(_b, _a); _e2.subVectors(_c, _a); _p.crossVectors(D, _e2); const det = _e1.dot(_p); if (Math.abs(det) < 1e-12) continue;
      const side = groupMat(f / 3).side; if (side === 0 && det < 0) continue; if (side === BackSide && det > 0) continue;   // FrontSide: solo caras de frente
      const inv = 1 / det; _t.subVectors(O, _a); const u = _t.dot(_p) * inv; if (u < 0 || u > 1) continue; _q.crossVectors(_t, _e1); const v = D.dot(_q) * inv; if (v < 0 || u + v > 1) continue; const t = _e2.dot(_q) * inv; if (t < 0) continue;
      const pt = _ray.at(t, new Vector3()).applyMatrix4(mesh.matrixWorld), dist = this.ray.origin.distanceTo(pt); if (dist < this.near || dist > this.far) continue;
      _n.crossVectors(_e1, _e2).normalize(); out.push({ distance: dist, point: pt, object: mesh, face: { a: idx ? idx[f] : f, b: idx ? idx[f + 1] : f + 1, c: idx ? idx[f + 2] : f + 2, normal: _n.clone() }, faceIndex: f / 3 });
    }
  }
}
