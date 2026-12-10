/**
 * camaro_geom.mjs: refinamiento de mallas de baja poligonizacion (sin dependencias del motor 3D).
 *
 *  1. Normales con angulo de pliegue (crease): superficies curvas se ven suaves, aristas duras se conservan.
 *  2. Subdivision por teselado de Phong: cada triangulo -> 4, los nuevos vertices se proyectan sobre los
 *     planos tangentes de los extremos, redondeando siluetas (volante, palanca, difusores, perillas).
 *     Cada arista se calcula UNA sola vez (cache por vertices soldados), asi no aparecen grietas en costuras UV.
 *  3. Oclusion de cavidades por vertice (cavity AO): oscurece rincones, juntas y bases de botones.
 *
 * Entrada: arrays tipados. Salida: arrays no indexados listos para BufferGeometry.
 */

function weldPositions(pos) {
  const n = pos.length / 3;
  let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
    if (z < minz) minz = z; if (z > maxz) maxz = z;
  }
  const diag = Math.hypot(maxx - minx, maxy - miny, maxz - minz) || 1;
  const q = diag * 1e-6;
  const map = new Map();
  const wid = new Int32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const key = Math.round(pos[3 * i] / q) + ',' + Math.round(pos[3 * i + 1] / q) + ',' + Math.round(pos[3 * i + 2] / q);
    let id = map.get(key);
    if (id === undefined) { id = count++; map.set(key, id); }
    wid[i] = id;
  }
  return { wid, count };
}

// Normales de cara (unitarias) y angulos por esquina
function faceData(pos, T) {
  const fn = new Float32Array(T * 3);
  const ang = new Float32Array(T * 3);
  for (let t = 0; t < T; t++) {
    const o = t * 9;
    const ax = pos[o], ay = pos[o + 1], az = pos[o + 2];
    const bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5];
    const cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-20) { nx /= len; ny /= len; nz /= len; } else { nx = ny = nz = 0; }
    fn[3 * t] = nx; fn[3 * t + 1] = ny; fn[3 * t + 2] = nz;
    const P = [[ax, ay, az], [bx, by, bz], [cx, cy, cz]];
    for (let k = 0; k < 3; k++) {
      const p = P[k], q1 = P[(k + 1) % 3], q2 = P[(k + 2) % 3];
      let ux = q1[0] - p[0], uy = q1[1] - p[1], uz = q1[2] - p[2];
      let vx = q2[0] - p[0], vy = q2[1] - p[1], vz = q2[2] - p[2];
      const lu = Math.hypot(ux, uy, uz), lv = Math.hypot(vx, vy, vz);
      if (lu < 1e-20 || lv < 1e-20) { ang[3 * t + k] = 0; continue; }
      const d = (ux * vx + uy * vy + uz * vz) / (lu * lv);
      ang[3 * t + k] = Math.acos(Math.max(-1, Math.min(1, d)));
    }
  }
  return { fn, ang };
}

// Lista de esquinas incidentes por vertice soldado (CSR)
function incidence(wid, wcount) {
  const start = new Int32Array(wcount + 1);
  for (let i = 0; i < wid.length; i++) start[wid[i] + 1]++;
  for (let i = 0; i < wcount; i++) start[i + 1] += start[i];
  const fill = start.slice(0, wcount);
  const list = new Int32Array(wid.length);
  for (let i = 0; i < wid.length; i++) list[fill[wid[i]]++] = i;
  return { start, list };
}

export function creasedNormals(pos, wid, wcount, creaseDeg) {
  const T = pos.length / 9;
  const { fn, ang } = faceData(pos, T);
  const { start, list } = incidence(wid, wcount);
  const cosC = Math.cos(creaseDeg * Math.PI / 180);
  const out = new Float32Array(T * 9);
  for (let c = 0; c < T * 3; c++) {
    const f = (c / 3) | 0;
    const f1x = fn[3 * f], f1y = fn[3 * f + 1], f1z = fn[3 * f + 2];
    let nx = 0, ny = 0, nz = 0;
    const w = wid[c];
    for (let s = start[w]; s < start[w + 1]; s++) {
      const c2 = list[s];
      const f2 = (c2 / 3) | 0;
      const gx = fn[3 * f2], gy = fn[3 * f2 + 1], gz = fn[3 * f2 + 2];
      if (f1x * gx + f1y * gy + f1z * gz >= cosC) {
        const a = ang[c2];
        nx += gx * a; ny += gy * a; nz += gz * a;
      }
    }
    let l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) { nx = f1x; ny = f1y; nz = f1z; l = Math.hypot(nx, ny, nz); }
    if (l < 1e-12) { nx = 0; ny = 1; nz = 0; l = 1; }
    out[3 * c] = nx / l; out[3 * c + 1] = ny / l; out[3 * c + 2] = nz / l;
  }
  return out;
}

function subdivideOnce(pos, uv, wid, wcount, cn, alpha) {
  const T = pos.length / 9;
  const outPos = new Float32Array(T * 4 * 9);
  const outUv = uv ? new Float32Array(T * 4 * 6) : null;
  const edge = new Map();            // clave de arista -> [x,y,z]

  const mid = (ca, cb) => {
    const wa = wid[ca], wb = wid[cb];
    const key = wa < wb ? wa * wcount + wb : wb * wcount + wa;
    let m = edge.get(key);
    if (m) return m;
    const ax = pos[3 * ca], ay = pos[3 * ca + 1], az = pos[3 * ca + 2];
    const bx = pos[3 * cb], by = pos[3 * cb + 1], bz = pos[3 * cb + 2];
    const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    const nax = cn[3 * ca], nay = cn[3 * ca + 1], naz = cn[3 * ca + 2];
    const nbx = cn[3 * cb], nby = cn[3 * cb + 1], nbz = cn[3 * cb + 2];
    const da = (mx - ax) * nax + (my - ay) * nay + (mz - az) * naz;
    const db = (mx - bx) * nbx + (my - by) * nby + (mz - bz) * nbz;
    const k = alpha / 2;
    m = [mx - k * (da * nax + db * nbx), my - k * (da * nay + db * nby), mz - k * (da * naz + db * nbz)];
    edge.set(key, m);
    return m;
  };

  let o = 0, ou = 0;
  const putP = (p) => { outPos[o++] = p[0]; outPos[o++] = p[1]; outPos[o++] = p[2]; };
  const putC = (c) => { outPos[o++] = pos[3 * c]; outPos[o++] = pos[3 * c + 1]; outPos[o++] = pos[3 * c + 2]; };
  const putUC = (c) => { outUv[ou++] = uv[2 * c]; outUv[ou++] = uv[2 * c + 1]; };
  const putUM = (ca, cb) => { outUv[ou++] = (uv[2 * ca] + uv[2 * cb]) / 2; outUv[ou++] = (uv[2 * ca + 1] + uv[2 * cb + 1]) / 2; };

  for (let t = 0; t < T; t++) {
    const A = 3 * t, B = A + 1, C = A + 2;
    const mAB = mid(A, B), mBC = mid(B, C), mCA = mid(C, A);
    // (A, mAB, mCA)
    putC(A); putP(mAB); putP(mCA);
    // (mAB, B, mBC)
    putP(mAB); putC(B); putP(mBC);
    // (mCA, mBC, C)
    putP(mCA); putP(mBC); putC(C);
    // (mAB, mBC, mCA)
    putP(mAB); putP(mBC); putP(mCA);
    if (uv) {
      putUC(A); putUM(A, B); putUM(C, A);
      putUM(A, B); putUC(B); putUM(B, C);
      putUM(C, A); putUM(B, C); putUC(C);
      putUM(A, B); putUM(B, C); putUM(C, A);
    }
  }
  return { pos: outPos, uv: outUv };
}

// Oclusion de cavidades por vertice soldado -> valor por esquina (1 = sin oclusion)
function cavityAO(pos, wid, wcount, strength) {
  const T = pos.length / 9;
  const sumP = new Float64Array(wcount * 3), cnt = new Int32Array(wcount);
  const nrm = new Float64Array(wcount * 3);
  const P = new Float64Array(wcount * 3);
  const { fn, ang } = faceData(pos, T);
  const adjA = [], adjB = [];
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < 3; k++) {
      const c = 3 * t + k, c2 = 3 * t + (k + 1) % 3;
      const a = wid[c], b = wid[c2];
      P[3 * a] = pos[3 * c]; P[3 * a + 1] = pos[3 * c + 1]; P[3 * a + 2] = pos[3 * c + 2];
      sumP[3 * a] += pos[3 * c2]; sumP[3 * a + 1] += pos[3 * c2 + 1]; sumP[3 * a + 2] += pos[3 * c2 + 2]; cnt[a]++;
      sumP[3 * b] += pos[3 * c]; sumP[3 * b + 1] += pos[3 * c + 1]; sumP[3 * b + 2] += pos[3 * c + 2]; cnt[b]++;
      adjA.push(a); adjB.push(b);
      nrm[3 * a] += fn[3 * t] * ang[c]; nrm[3 * a + 1] += fn[3 * t + 1] * ang[c]; nrm[3 * a + 2] += fn[3 * t + 2] * ang[c];
    }
  }
  const val = new Float32Array(wcount);
  for (let i = 0; i < wcount; i++) {
    if (!cnt[i]) { val[i] = 0; continue; }
    const mx = sumP[3 * i] / cnt[i] - P[3 * i], my = sumP[3 * i + 1] / cnt[i] - P[3 * i + 1], mz = sumP[3 * i + 2] / cnt[i] - P[3 * i + 2];
    const nl = Math.hypot(nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]) || 1;
    const d = (mx * nrm[3 * i] + my * nrm[3 * i + 1] + mz * nrm[3 * i + 2]) / nl;
    const dist = Math.hypot(mx, my, mz);
    // distancia media a vecinos aprox: usamos la longitud media de aristas
    val[i] = d; // se normaliza luego
  }
  // Longitud media de arista para normalizar
  let el = 0;
  for (let e = 0; e < adjA.length; e++) {
    el += Math.hypot(P[3 * adjA[e]] - P[3 * adjB[e]], P[3 * adjA[e] + 1] - P[3 * adjB[e] + 1], P[3 * adjA[e] + 2] - P[3 * adjB[e] + 2]);
  }
  el = el / Math.max(1, adjA.length) || 1;
  const ao = new Float32Array(wcount);
  for (let i = 0; i < wcount; i++) ao[i] = Math.min(0.6, Math.max(0, (val[i] / el) * strength));
  // 2 pasadas de suavizado con vecinos
  for (let pass = 0; pass < 2; pass++) {
    const acc = new Float32Array(wcount), n = new Int32Array(wcount);
    for (let e = 0; e < adjA.length; e++) {
      acc[adjA[e]] += ao[adjB[e]]; n[adjA[e]]++;
      acc[adjB[e]] += ao[adjA[e]]; n[adjB[e]]++;
    }
    for (let i = 0; i < wcount; i++) if (n[i]) ao[i] = 0.5 * ao[i] + 0.5 * (acc[i] / n[i]);
  }
  const out = new Float32Array(wid.length);
  for (let c = 0; c < wid.length; c++) out[c] = 1 - ao[wid[c]];
  return out;
}

function expandIndexed(position, uv, index) {
  const n = index ? index.length : position.length / 3;
  const pos = new Float32Array(n * 3);
  const uvo = uv ? new Float32Array(n * 2) : null;
  for (let i = 0; i < n; i++) {
    const s = index ? index[i] : i;
    pos[3 * i] = position[3 * s]; pos[3 * i + 1] = position[3 * s + 1]; pos[3 * i + 2] = position[3 * s + 2];
    if (uv) { uvo[2 * i] = uv[2 * s]; uvo[2 * i + 1] = uv[2 * s + 1]; }
  }
  return { pos, uv: uvo };
}

/**
 * @param {{position:Float32Array, uv?:Float32Array, index?:ArrayLike<number>}} src
 * @param {{levels?:number, alpha?:number, creaseDeg?:number, cavity?:number}} opts
 */
export function refine(src, opts = {}) {
  const levels = opts.levels ?? 1;
  const alpha = opts.alpha ?? 0.6;
  const crease = opts.creaseDeg ?? 40;
  const cavity = opts.cavity ?? 1.6;

  let { pos, uv } = expandIndexed(src.position, src.uv, src.index);
  for (let L = 0; L < levels; L++) {
    const { wid, count } = weldPositions(pos);
    const cn = creasedNormals(pos, wid, count, crease);
    const r = subdivideOnce(pos, uv, wid, count, cn, alpha);
    pos = r.pos; uv = r.uv;
  }
  const { wid, count } = weldPositions(pos);
  const normal = creasedNormals(pos, wid, count, opts.finalCreaseDeg ?? (crease + 8));
  const cav = cavityAO(pos, wid, count, cavity);
  return { position: pos, normal, uv, cavity: cav, triangles: pos.length / 9 };
}
