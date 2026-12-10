// b3/env.mjs — entorno de estudio: se "fotografia" la escena de estudio (trazado de rayos sobre sus triangulos) a un cubo HDR que Babylon.js prefiltra para los reflejos PBR.
import { Vector3, Color } from './math.mjs';
import { FrontSide, BackSide, DoubleSide } from './scene.mjs';

export class EnvCube { constructor(size, faces) { this.isEnvCube = true; this.size = size; this.faces = faces; this.id = ++EnvCube._n; this.version = 0; } }
EnvCube._n = 0;
// Convencion de caras de un cubo OpenGL (+X,-X,+Y,-Y,+Z,-Z). s,t en [-1,1], t crece hacia abajo en la imagen.
const FACE_DIR = [(s, t) => [1, -t, -s], (s, t) => [-1, -t, s], (s, t) => [s, 1, t], (s, t) => [s, -1, -t], (s, t) => [s, -t, 1], (s, t) => [-s, -t, -1]];

function collectTriangles(scene) {
  scene.updateMatrixWorld(true); const tris = [], v = new Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return; const g = o.geometry, p = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count, m = o.material, c = m.color || new Color(1, 1, 1), side = m.side;
    const W = (i) => { v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(o.matrixWorld); return [v.x, v.y, v.z]; };
    for (let f = 0; f < n; f += 3) tris.push({ a: W(idx ? idx[f] : f), b: W(idx ? idx[f + 1] : f + 1), c: W(idx ? idx[f + 2] : f + 2), col: [c.r, c.g, c.b], side });
  });
  return tris;
}
function trace(tris, o, d) {
  let best = Infinity, col = null;
  for (const t of tris) {
    const e1 = [t.b[0] - t.a[0], t.b[1] - t.a[1], t.b[2] - t.a[2]], e2 = [t.c[0] - t.a[0], t.c[1] - t.a[1], t.c[2] - t.a[2]];
    const px = d[1] * e2[2] - d[2] * e2[1], py = d[2] * e2[0] - d[0] * e2[2], pz = d[0] * e2[1] - d[1] * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz;
    if (Math.abs(det) < 1e-12) continue;
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0], facing = nx * d[0] + ny * d[1] + nz * d[2] < 0;   // normal contra el rayo = cara frontal
    if (t.side === FrontSide && !facing) continue; if (t.side === BackSide && facing) continue;
    const inv = 1 / det, tx = o[0] - t.a[0], ty = o[1] - t.a[1], tz = o[2] - t.a[2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
    const qx = ty * e1[2] - tz * e1[1], qy = tz * e1[0] - tx * e1[2], qz = tx * e1[1] - ty * e1[0], w = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (w < 0 || u + w > 1) continue;
    const dist = (e2[0] * qx + e2[1] * qy + e2[2] * qz) * inv; if (dist > 1e-4 && dist < best) { best = dist; col = t.col; }
  }
  return col;
}
/** Fotografia la escena desde el origen a un cubo (Float32 RGBA por cara). */
export function renderEnvCube(scene, size = 96, origin = [0, 0, 0], bg = [0, 0, 0]) {
  const tris = collectTriangles(scene), faces = [];
  for (let f = 0; f < 6; f++) {
    const a = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const s = 2 * (x + 0.5) / size - 1, t = 2 * (y + 0.5) / size - 1, d = FACE_DIR[f](s, t), l = Math.hypot(d[0], d[1], d[2]), dn = [d[0] / l, d[1] / l, -d[2] / l]   /* Babylon (sistema derecho) muestrea el cubo con Z invertida */, c = trace(tris, origin, dn) || bg, i = (y * size + x) * 4;
      a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; a[i + 3] = 1;
    }
    faces.push(a);
  }
  return new EnvCube(size, faces);
}
export { FACE_DIR };
