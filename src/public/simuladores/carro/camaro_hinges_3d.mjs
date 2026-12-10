// =====================================================================================
// camaro_hinges_3d.mjs - Bisagras, limitadores y conectores de las tapas moviles
//   Puertas (izq/der):  bisagra superior (y=0.85) e inferior (y=0.52) con hojas, perno y tornillos, limitador de apertura
//   (y=0.68, brazo con tope de hule que sigue a la puerta) y fuelle acordeon del arnes (y=0.60) cuya geometria se deforma
//   al abrir la puerta hasta ~66 grados, de modo que la puerta nunca "flote".
//   Cofre y cajuela: 2 bisagras + 2 amortiguadores de gas cada uno (extremos dinamicos).
// Los ejes de giro son los de los grupos pivote del visor (HINGE_AXES, medidos sobre el GLB): puerta rotation.y=-doorL / +doorR,
// cofre rotation.x=-hood, cajuela rotation.x=+trunk. El modulo lee la posicion real del grupo, de modo que bisagra y eje siempre coinciden.
// =====================================================================================
/* global B3 */
import { G, DisassemblyGraph, notify, clamp } from './camaro_parts_common.mjs';

const TWO_PI = Math.PI * 2, PI = Math.PI;
/** Ejes reales de giro (mundo, reposo) medidos sobre el GLB: puerta = borde delantero (z 0.725) de la lamina de la puerta y 5.5 cm hacia adentro de la piel (x 0.90);
 *  cofre/cajuela = justo debajo de la piel superior. viewer.js los usa en lugar de la caja que incluia el espejo. */
export const HINGE_AXES = { doorL: [0.845, 0.725, 0.735], doorR: [-0.845, 0.725, 0.735], hood: [0, 0.975, 0.897], trunk: [0, 1.012, -1.772] };
const V = (x, y, z) => new B3.Vector3(x, y, z);

// ------------------------------------------------------------------ definiciones
export const HINGE_DEFS = (() => {
  const D = {}; const def = (id, name, after, mass) => { D[id] = { name, after, mass }; };
  ['L', 'R'].forEach((S) => {
    const lab = S === 'L' ? 'izq.' : 'der.';
    def('boot_door' + S, `Fuelle del arnes de puerta ${lab}`, [], 0.15);
    def('strap_door' + S, `Limitador de apertura de puerta ${lab}`, ['boot_door' + S], 0.45);
    def('hinge_up_door' + S, `Bisagra superior de puerta ${lab}`, ['boot_door' + S, 'strap_door' + S], 1.1);
    def('hinge_lo_door' + S, `Bisagra inferior de puerta ${lab}`, ['boot_door' + S, 'strap_door' + S], 1.2);
    def('strut_hood' + S, `Amortiguador de gas del cofre ${lab}`, [], 0.35);
    def('hinge_hood' + S, `Bisagra del cofre ${lab}`, ['strut_hood' + S], 0.9);
    def('strut_trunk' + S, `Amortiguador de gas de la cajuela ${lab}`, [], 0.35);
    def('hinge_trunk' + S, `Bisagra de la cajuela ${lab}`, ['strut_trunk' + S], 0.9);
  });
  return D;
})();

// ------------------------------------------------------------------ geometrias
/** bisagra de dos hojas con perno central. Devuelve { body, door } en coordenadas locales (origen = eje del perno; eje del perno = +Y) */
function hingeGeos(M, w = 0.050, h = 0.095, side = 1) {
  const body = [], door = [];
  // hoja del cuerpo (z+) y de la puerta (z-)
  body.push({ g: G.at(G.box(w, h, 0.005), [-side * w / 2, 0, 0.0065]), m: M.steelDark });
  door.push({ g: G.at(G.box(w, h, 0.005), [side * w / 2, 0, -0.0065]), m: M.steelDark });
  // nudos del perno (3 en cada hoja, alternados) y perno
  for (let i = 0; i < 5; i++) { const y = -h / 2 + (i + 0.5) * (h / 5); (i % 2 ? door : body).push({ g: G.at(G.cyl(0.0095, 0.0095, h / 5 - 0.001, 16, 'y'), [0, y, 0]), m: M.steel }); }
  body.push({ g: G.at(G.cyl(0.0042, 0.0042, h + 0.016, 10, 'y'), [0, 0, 0]), m: M.zinc });
  body.push({ g: G.at(G.cyl(0.0085, 0.0085, 0.004, 14, 'y'), [0, h / 2 + 0.009, 0]), m: M.zinc });
  // tornillos de las hojas (2 por hoja, cabeza Torx hexagonal)
  [-1, 1].forEach((k) => { body.push({ g: G.at(G.hex(0.010, 0.004, 'z'), [-side * w * 0.68, k * h * 0.30, 0.011]), m: M.zinc }); door.push({ g: G.at(G.hex(0.010, 0.004, 'z'), [side * w * 0.68, k * h * 0.30, -0.011]), m: M.zinc }); });
  return { body: G.mergeMats(body), door: G.mergeMats(door) };
}
/** carcasa y tope de hule del limitador (en la puerta) */
function strapHousing(M) {
  const it = []; it.push({ g: G.at(G.box(0.040, 0.034, 0.060), [0, 0, 0]), m: M.coatedMetal }); it.push({ g: G.at(G.box(0.044, 0.014, 0.064), [0, 0.024, 0]), m: M.rubber });
  [-1, 1].forEach((k) => it.push({ g: G.at(G.hex(0.010, 0.004, 'y'), [k * 0.012, 0.034, 0]), m: M.zinc }));
  return G.mergeMats(it);
}
const strapBracket = (M) => G.mergeMats([{ g: G.at(G.box(0.030, 0.040, 0.016), [0, 0, 0]), m: M.coatedMetal }, { g: G.at(G.cyl(0.0105, 0.0105, 0.048, 12, 'y'), [0, 0, 0.016]), m: M.zinc }]);
/** brazo plano con detentes y tope de hule en la punta (origen en el pivote del cuerpo, eje +Y largo L) */
function strapArm(M, L) {
  const it = []; it.push({ g: G.at(G.box(0.018, L, 0.006), [0, L / 2, 0]), m: M.steel });
  for (let i = 0; i < 3; i++) it.push({ g: G.at(G.box(0.019, 0.006, 0.0075), [0, L * (0.30 + i * 0.20), 0]), m: M.steelDark });
  it.push({ g: G.at(G.cyl(0.009, 0.009, 0.014, 12, 'y'), [0, L, 0]), m: M.rubber }); it.push({ g: G.at(G.cyl(0.009, 0.009, 0.012, 12, 'z'), [0, 0.004, 0]), m: M.zinc });
  return G.mergeMats(it);
}
/** amortiguador de gas: cuerpo + vastago (se escalan en runtime) */
const gasBody = (M) => G.mergeMats([{ g: G.at(G.cyl(0.0105, 0.0105, 1, 14, 'y'), [0, 0.5, 0]), m: M.steelDark }, { g: G.at(G.cyl(0.0125, 0.0125, 0.020, 14, 'y'), [0, 0.99, 0]), m: M.zinc }]);
const gasRod = (M) => G.mergeMats([{ g: G.at(G.cyl(0.0050, 0.0050, 1, 10, 'y'), [0, 0.5, 0]), m: M.chrome }]);
const ballEnd = (M, r = 0.0105) => G.mergeMats([{ g: G.at(G.sphere(r, 12, 8), [0, 0, 0]), m: M.steelDark }, { g: G.at(G.cyl(r * 0.55, r * 0.55, r * 3, 10, 'x'), [0, 0, 0]), m: M.zinc }]);

// ------------------------------------------------------------------ fuelle acordeon dinamico
class AccordionBoot {
  constructor(mat, rings = 18, seg = 12, r = 0.0125, folds = 7) {
    this.rings = rings; this.seg = seg; this.r = r; this.folds = folds;
    const n = rings * seg, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [];
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { uv[(i * seg + j) * 2] = j / seg; uv[(i * seg + j) * 2 + 1] = i / (rings - 1); }
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = (i + 1) * seg + j, d = (i + 1) * seg + (j + 1) % seg; idx.push(a, c, b, b, c, d); }
    const g = new B3.BufferGeometry(); g.dynamic = true; g.setAttribute('position', new B3.BufferAttribute(pos, 3)); g.setAttribute('uv', new B3.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.geo = g; this.mesh = new B3.Mesh(g, mat); this.mesh.frustumCulled = false; this.curve = new B3.CatmullRomCurve3([V(0, 0, 0), V(0, 0, 0.01), V(0, 0, 0.02), V(0, 0, 0.03)]);
    this.geo.computeBoundingSphere();
    this._p = V(0, 0, 0); this._t = V(0, 0, 0); this._n = V(0, 0, 0); this._b = V(0, 0, 0); this._up = V(0, 1, 0);
  }
  /** a, b = Vector3 en el marco del padre de la malla; 'sag' = comba lateral */
  update(a, b, sag = 0.02) {
    // El fuelle es una funcion pura de (a, b, sag): con la puerta cerrada y el auto andando,
    // a/b no cambian de un cuadro a otro (son coordenadas LOCALES al pivote, no al mundo), asi
    // que reconstruir 216 vertices + normales + esfera cada cuadro es trabajo identico y
    // desperdiciado. Se recalcula solo si de verdad cambio algo (puerta abriendose/cerrando).
    if (this._lastA && this._lastA.distanceToSquared(a) < 1e-6 && this._lastB && this._lastB.distanceToSquared(b) < 1e-6 && Math.abs(this._lastSag - sag) < 1e-4) return;
    (this._lastA || (this._lastA = new B3.Vector3())).copy(a);
    (this._lastB || (this._lastB = new B3.Vector3())).copy(b);
    this._lastSag = sag;
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.x += sag; mid.y -= 0.006;
    this.curve.points[0].copy(a); this.curve.points[1].copy(a.clone().lerp(mid, 0.5)); this.curve.points[2].copy(mid.clone().lerp(b, 0.5)); this.curve.points[3].copy(b); this.curve.updateArcLengths();
    const pos = this.geo.attributes.position.array;
    for (let i = 0; i < this.rings; i++) {
      const t = i / (this.rings - 1); this.curve.getPoint(t, this._p); this.curve.getTangent(t, this._t);
      this._n.crossVectors(this._t, this._up); if (this._n.lengthSq() < 1e-8) this._n.set(1, 0, 0); this._n.normalize(); this._b.crossVectors(this._t, this._n).normalize();
      const edge = Math.min(t, 1 - t) < 0.08 ? 0.82 : 1, rr = this.r * edge * (1 + 0.20 * Math.cos(t * this.folds * TWO_PI));
      for (let j = 0; j < this.seg; j++) { const ang = (j / this.seg) * TWO_PI, cx = Math.cos(ang) * rr, cy = Math.sin(ang) * rr; const k = (i * this.seg + j) * 3; pos[k] = this._p.x + this._n.x * cx + this._b.x * cy; pos[k + 1] = this._p.y + this._n.y * cx + this._b.y * cy; pos[k + 2] = this._p.z + this._n.z * cx + this._b.z * cy; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeBoundingSphere();
  }
}

// ------------------------------------------------------------------ sistema
export class HingeSystem {
  /** reg: PartRegistry · opts: { pivots: { doorL, doorR, hood, trunk } (B3.Group del visor) } */
  constructor(reg, opts = {}) {
    this.reg = reg; this.A = reg.A; this.M = reg.mats; this.piv = opts.pivots || {};
    this.graph = new DisassemblyGraph(HINGE_DEFS); this.anims = []; this.meshById = {}; this.dyn = []; this.stack = []; this.openEps = 1e-4; this._last = {};
    this._build();
  }
  _grp(role) { return this.piv[role] || this.A[role + 'Group'] || null; }
  /** eje de giro en mundo (en reposo) */
  _axis(role) { const g = this._grp(role); if (g) { g.updateMatrixWorld(true); return new B3.Vector3().setFromMatrixPosition(g.matrixWorld); } return V(...HINGE_AXES[role]); }
  /** punto mundo -> coordenadas locales del grupo pivote (valido con el grupo en reposo) */
  _toLocal(role, w) { const g = this._grp(role); if (!g) return w; const a = this._axis(role); return [w[0] - a.x, w[1] - a.y, w[2] - a.z]; }
  _build() {
    const reg = this.reg, M = this.M, sys = reg.system('hinges');
    this.sys = sys; this.byId = {};
    const add = (id, geo, parent, extra = {}, suffix = '', pos = [0, 0, 0], rot = [0, 0, 0]) => {
      const d = HINGE_DEFS[id];
      const m = reg.add({ id: `${id}${suffix}`, partId: id, nameEs: d.name, nameEn: `Hinge_${id}`, system: 'hinges', group: 'Panels', geo, parent, pos, rot, explode: extra.explode || [0, 0, 0],
        desc: `${d.name} - ${d.mass} kg. Doble clic para quitar (si no hay piezas que la sujeten).`, extra: { removeDir: extra.dir || [0, 0, 1], removeDist: 0.2 } });
      (this.meshById[id] = this.meshById[id] || []).push(m); return m;
    };
    this.add = add;
    // -------- puertas (todo se mide respecto al eje real de giro de cada pivote)
    [['L', 1, 'doorL'], ['R', -1, 'doorR']].forEach(([S, s, role]) => {
      const gp = this._grp(role), grp = gp || sys, ax = this._axis(role), base = (w) => this._toLocal(role, w);
      // bisagras: hoja del cuerpo (fija, hacia el pilar +Z) + hoja de la puerta (en el pivote, hacia atras)
      [['up', 0.85], ['lo', 0.52]].forEach(([k, y]) => {
        const geos = hingeGeos(M, 0.050, 0.095, 1), id = `hinge_${k}_door${S}`;
        [geos.body, geos.door].forEach((q) => q.geometry.rotateY(PI / 2));
        add(id, geos.body, sys, { explode: [s * 0.15, 0, 0.25], dir: [s * 0.4, 0, 1] }, '_body', [ax.x, y, ax.z]);
        add(id, geos.door, grp, { explode: [s * 0.35, 0, -0.1], dir: [s, 0, 0.2] }, '_door', base([ax.x, y, ax.z]));
      });
      // limitador: carcasa en la puerta + soporte en el pilar + brazo dinamico
      const sid = 'strap_door' + S, hsg = [ax.x - s * 0.010, 0.68, ax.z + 0.017], brk = [ax.x + s * 0.020, 0.68, ax.z + 0.070];
      add(sid, strapHousing(M), grp, { dir: [s, 0, 0] }, '_housing', base(hsg));
      add(sid, strapBracket(M), sys, { dir: [s, 0, 0.3] }, '_bracket', brk);
      const arm = add(sid, strapArm(M, 0.11), sys, { dir: [s, 0, 0.3] }, '_arm', brk); arm.userData.noBase = true;
      this.dyn.push({ type: 'strap', S, s, role, arm, bodyPt: V(...brk), doorLocal: V(...base(hsg)), id: sid });
      // fuelle acordeon (dinamico): extremo del cuerpo fijo, extremo de la puerta
      const bid = 'boot_door' + S, mat = M.rubberSoft.clone();
      const boot = new AccordionBoot(mat); boot.mesh.name = `${bid}`; sys.add(boot.mesh);
      boot.mesh.castShadow = false; boot.mesh.userData = { basePos: boot.mesh.position.clone(), explodeVector: V(s * 0.1, 0, 0.1), group: 'Panels', groupEs: 'Paneles de Carroceria', nameEs: HINGE_DEFS[bid].name, nameEn: `Hinge_${bid}`, desc: 'Fuelle acordeon del arnes (puerta a pilar).', verts: 216, tris: 400, originalMaterial: mat, hingeRole: null, wheelRole: null, partId: bid, system: 'hinges', parts3d: true, removeDir: [s, 0, 0.3], removeDist: 0.2 };
      reg.A.meshes.push(boot.mesh); reg.all.push(boot.mesh); if (!reg.parts.has(bid)) reg.parts.set(bid, { id: bid, meshes: [], system: 'hinges' }); reg.parts.get(bid).meshes.push(boot.mesh); (this.meshById[bid] = this.meshById[bid] || []).push(boot.mesh);
      const bb = [ax.x - s * 0.045, 0.60, ax.z + 0.065], bd = [ax.x - s * 0.045, 0.60, ax.z - 0.013];
      this.dyn.push({ type: 'boot', S, s, role, boot, bodyPt: V(...bb), doorLocal: V(...base(bd)), id: bid });
    });
    // -------- cofre y cajuela (2 bisagras + 2 amortiguadores de gas)
    [['hood', 1], ['trunk', -1]].forEach(([role, dirz]) => {
      const grp = this._grp(role), hp = this._axis(role).toArray(), base = (w) => this._toLocal(role, w), par = grp || sys;
      [['L', 1], ['R', -1]].forEach(([S, s]) => {
        const hid = `hinge_${role}${S}`, sid = `strut_${role}${S}`;
        // bisagra: eje en X y hojas a lo largo de Z (base de la rotacion: X->Z, Y->X, Z->Y)
        const geos = hingeGeos(M, 0.060, 0.080, dirz), Bm = new B3.Matrix4().makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0));
        const bodyG = { geometry: geos.body.geometry.applyMatrix4(Bm), materials: geos.body.materials }, panelG = { geometry: geos.door.geometry.applyMatrix4(Bm), materials: geos.door.materials };
        const hy = hp[1];
        add(hid, bodyG, sys, { explode: [s * 0.2, 0.1, 0] }, '_body', [s * 0.55, hy, hp[2]]);
        add(hid, panelG, par, { explode: [s * 0.2, 0.15, 0] }, '_panel', base([s * 0.55, hy, hp[2]]));
        // amortiguador de gas: punto fijo en la carroceria, punto movil en el panel
        const body = add(sid, gasBody(M), sys, { dir: [s, 0.5, 0] }, '_cyl'), rod = add(sid, gasRod(M), sys, { dir: [s, 0.5, 0] }, '_rod'), e0 = add(sid, ballEnd(M), sys, { dir: [s, 0.5, 0] }, '_e0'), e1 = add(sid, ballEnd(M), sys, { dir: [s, 0.5, 0] }, '_e1');
        const anchBody = role === 'hood' ? V(s * 0.62, 0.78, 1.00) : V(s * 0.50, 0.80, -1.72), anchPanel = role === 'hood' ? [s * 0.62, 0.95, 1.13] : [s * 0.50, 0.97, -2.10];
        [body, rod, e0, e1].forEach((m) => { m.userData.noBase = true; });
        this.dyn.push({ type: 'gas', role, S, s, id: sid, body, rod, e0, e1, a: anchBody, bLocal: V(...base(anchPanel)), hasGrp: !!grp, d0: anchBody.distanceTo(V(...anchPanel)) });
      });
    });
  }
  // ------------------------------------------------------------ dependencias / desmontaje
  canRemove(id) { return this.graph.canRemove(id); }
  remove(id) {
    const r = this.graph.remove(id);
    if (!r.ok) { notify(`Bloqueo mecanico: para quitar [${HINGE_DEFS[id].name}] primero desmonta: ${r.blockers.map((b) => HINGE_DEFS[b].name).join(', ')}`, 'warn'); return r; }
    this._slide(id, false); this.stack.push(id); this._applyDoorFlags(); return r;
  }
  install(id) {
    const r = this.graph.install(id);
    if (!r.ok) { notify(`No se puede instalar [${HINGE_DEFS[id].name}]: ${r.reason}`, 'warn'); return r; }
    this._slide(id, true); const i = this.stack.lastIndexOf(id); if (i >= 0) this.stack.splice(i, 1); this._applyDoorFlags(); return r;
  }
  toggleMesh(mesh) {
    const id = mesh.userData.partId, d = HINGE_DEFS[id]; if (!d) return false;
    if (this.graph.removed.has(id)) { const r = this.install(id); if (r.ok) notify(`${d.name} instalada`, 'ok'); }
    else { const r = this.remove(id); if (r.ok) notify(`${d.name} retirada`, 'ok'); }
    return true;
  }
  undoLast() { const id = this.stack[this.stack.length - 1]; return id ? this.install(id).ok : false; }
  reinstallAll() {
    const pend = [...this.graph.removed]; let guard = 0;
    while (pend.length && guard++ < 50) for (let i = pend.length - 1; i >= 0; i--) { const id = pend[i]; if (this.graph.install(id).ok) { pend.splice(i, 1); this._reset(id); } }
    this.stack.length = 0; this._applyDoorFlags();
  }
  _reset(id) { const A = this.A; (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; if (!u.noBase) m.position.copy(u.basePos).addScaledVector(u.explodeVector, A.explosionRatio || 0); }); this.anims = this.anims.filter((a) => a.m.userData.partId !== id); }
  _slide(id, installing) { (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; if (u.noBase) { m.visible = installing; return; } this.anims.push({ m, t: 0, dur: 0.40, dir: u.removeDir, dist: u.removeDist, install: installing }); }); }
  /** puerta sin las dos bisagras -> cae/desaparece; con las dos bisagras restablecidas vuelve */
  _applyDoorFlags() {
    const R = this.graph.removed;
    ['L', 'R'].forEach((S) => { const g = this._grp('door' + S); if (g) g.visible = !(R.has('hinge_up_door' + S) && R.has('hinge_lo_door' + S)); });
    ['hood', 'trunk'].forEach((role) => { const g = this._grp(role); if (g) g.visible = !(R.has(`hinge_${role}L`) && R.has(`hinge_${role}R`)); });
  }
  effects() {
    const R = this.graph.removed;
    return { doorDetached: { L: R.has('hinge_up_doorL') && R.has('hinge_lo_doorL'), R: R.has('hinge_up_doorR') && R.has('hinge_lo_doorR') },
      doorSag: { L: R.has('hinge_up_doorL') !== R.has('hinge_lo_doorL'), R: R.has('hinge_up_doorR') !== R.has('hinge_lo_doorR') },
      hoodDetached: R.has('hinge_hoodL') && R.has('hinge_hoodR'), trunkDetached: R.has('hinge_trunkL') && R.has('hinge_trunkR'), hoodUnsupported: R.has('strut_hoodL') || R.has('strut_hoodR'), removed: R.size };
  }

  // ------------------------------------------------------------ cuadro a cuadro
  update(dt) {
    const A = this.A, R = this.graph.removed;
    // Vectores/quaternion reusados en el forEach de abajo (antes se creaban 3 Vector3 nuevos
    // en cada cuadro, mas .clone() extra por cada bisagra dinamica, puro trabajo para el GC
    // que no cambia nada visual: el resultado matematico es exactamente el mismo).
    const tmpA = this._tmpA || (this._tmpA = V(0, 0, 0));
    const tmpB = this._tmpB || (this._tmpB = V(0, 0, 0));
    const tmpD = this._tmpD || (this._tmpD = V(0, 0, 0));
    const qScratch = this._qScratch || (this._qScratch = new B3.Quaternion());
    this.dyn.forEach((d) => {
      const grp = d.type === 'gas' ? (d.hasGrp ? this._grp(d.role) : null) : this._grp(d.role);
      if (grp) grp.updateMatrixWorld(true);
      const xr = A.explosionRatio || 0, exOf = (m) => (m.userData.explodeVector ? m.userData.explodeVector : tmpD.set(0, 0, 0));
      const worldOf = (local) => (grp ? grp.localToWorld(tmpB.copy(local)) : tmpB.copy(local));
      if (d.type === 'boot') {
        if (R.has(d.id)) return;
        const bp = d.bodyPt, dp = worldOf(d.doorLocal); d.boot.update(bp, dp, d.s * 0.012);   // boot.update() copia a/b de inmediato: no hace falta clonar
      } else if (d.type === 'strap') {
        if (R.has(d.id)) return;
        const dir = worldOf(d.doorLocal).sub(d.bodyPt); const L = dir.length(); dir.normalize();
        d.arm.quaternion.setFromUnitVectors(V(0, 1, 0), dir); d.arm.scale.set(1, Math.max(0.5, (L + 0.05) / 0.11), 1); d.arm.position.copy(d.bodyPt).addScaledVector(exOf(d.arm), xr);
      } else if (d.type === 'gas') {
        if (R.has(d.id)) return;
        const bp = d.a, pp = worldOf(d.bLocal), v = tmpA.copy(pp).sub(bp), L = v.length(), dir = v.normalize(), q = qScratch.setFromUnitVectors(V(0, 1, 0), dir);
        const Lc = Math.min(L * 0.55, 0.28);
        d.body.position.copy(bp).addScaledVector(exOf(d.body), xr); d.body.quaternion.copy(q); d.body.scale.set(1, Lc, 1);
        d.rod.position.copy(bp).addScaledVector(dir, Lc * 0.98).addScaledVector(exOf(d.rod), xr); d.rod.quaternion.copy(q); d.rod.scale.set(1, Math.max(0.01, L - Lc * 0.98), 1);
        d.e0.position.copy(bp).addScaledVector(exOf(d.e0), xr); d.e1.position.copy(pp).addScaledVector(exOf(d.e1), xr);
      }
    });
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; const k = clamp(a.t / a.dur, 0, 1), e = k * k * (3 - 2 * k), f = a.install ? 1 - e : e, u = a.m.userData, b = u.basePos, ex = u.explodeVector, r = A.explosionRatio || 0, off = f * a.dist;
      a.m.position.set(b.x + ex.x * r + a.dir[0] * off, b.y + ex.y * r + a.dir[1] * off, b.z + ex.z * r + a.dir[2] * off);
      if (k >= 1) { if (!a.install) a.m.visible = false; else a.m.position.set(b.x + ex.x * r, b.y + ex.y * r, b.z + ex.z * r); this.anims.splice(i, 1); }
    }
  }
}
