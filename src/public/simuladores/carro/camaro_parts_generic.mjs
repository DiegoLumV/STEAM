// =====================================================================================
// camaro_parts_generic.mjs - Sistema de piezas genérico (grafo de dependencias + desmontaje animado + deshacer)
//   Lo usan los módulos nuevos (vano motor/BIW, eléctrico, cajuela). Misma interfaz que UnderSystem/HingeSystem:
//   graph, canRemove, remove, install, toggleMesh, undoLast, reinstallAll, effects, update(dt), meshById, defs.
//   defs: { id: { name, after:[ids que hay que quitar antes], mass, ex:[x,y,z] (explosion), dir:[x,y,z] (salida), dist, desc } }
// =====================================================================================
/* global B3 */
import { DisassemblyGraph, notify, clamp } from './camaro_parts_common.mjs';

export class PartSystem {
  /** reg: PartRegistry · name: 'bay' | 'elec' | 'rear' · defs: ver arriba · title: texto para mensajes */
  constructor(reg, name, defs, title = name) {
    this.reg = reg; this.A = reg.A; this.M = reg.mats; this.name = name; this.defs = defs; this.title = title;
    this.graph = new DisassemblyGraph(defs); this.anims = []; this.meshById = {}; this.stack = []; this.sys = reg.system(name); this.ticks = [];
  }
  /** crea una malla de la pieza 'id' (puede haber varias por pieza). extra.noBase: la malla se anima por código (no por explosión) */
  add(id, geo, o = {}) {
    const d = this.defs[id]; if (!d) throw new Error(`${this.name}: pieza sin definir '${id}'`);
    const dir = d.dir || [0, 1, 0], dn = Math.hypot(...dir) || 1;
    const m = this.reg.add({
      id: `${this.name}_${id}${o.suffix || ''}`, partId: id, nameEs: d.name, nameEn: `${this.name}_${id}`, system: this.name, group: d.group || 'Chassis', geo, mat: o.mat, parent: o.parent || this.sys,
      pos: o.pos, rot: o.rot, scale: o.scale, explode: d.ex || [0, 0.2, 0], shadow: o.shadow, receive: o.receive,
      desc: `${d.name}${d.mass ? ' - ' + d.mass + ' kg' : ''}. ${d.desc || ''} Doble clic para desmontar (si no hay piezas encima).`,
      extra: { removeDir: dir.map((x) => x / dn), removeDist: d.dist ?? 0.25, ...(o.extra || {}) },
    });
    (this.meshById[id] = this.meshById[id] || []).push(m); return m;
  }
  canRemove(id) { return !this.defs[id].fixed && this.graph.canRemove(id); }
  remove(id) {
    if (this.defs[id].fixed) { notify(`[${this.defs[id].name}] es estructura soldada a la carroceria: no se desmonta`, 'warn'); return { ok: false, blockers: [] }; }
    const r = this.graph.remove(id);
    if (!r.ok) { notify(`Bloqueo mecanico: para quitar [${this.defs[id].name}] primero desmonta: ${r.blockers.map((b) => this.defs[b].name).join(', ')}`, 'warn'); return r; }
    this._slide(id, false); this.stack.push(id); return r;
  }
  install(id) {
    const r = this.graph.install(id);
    if (!r.ok) { notify(`No se puede instalar [${this.defs[id].name}]: ${r.reason}`, 'warn'); return r; }
    this._slide(id, true); const i = this.stack.lastIndexOf(id); if (i >= 0) this.stack.splice(i, 1); return r;
  }
  toggleMesh(mesh) {
    const id = mesh.userData.partId, d = this.defs[id]; if (!d) return false;
    if (this.graph.removed.has(id)) { const r = this.install(id); if (r.ok) notify(`${d.name} instalada`, 'ok'); }
    else { const r = this.remove(id); if (r.ok) notify(`${d.name} retirada`, 'ok'); }
    return true;
  }
  undoLast() { const id = this.stack[this.stack.length - 1]; return id ? this.install(id).ok : false; }
  reinstallAll() {
    const order = Object.keys(this.defs).filter((k) => this.graph.removed.has(k)); let guard = 0;
    while (order.length && guard++ < 200) for (let i = order.length - 1; i >= 0; i--) { const id = order[i]; if (this.graph.install(id).ok) { order.splice(i, 1); this._reset(id); } }
    this.stack.length = 0;
  }
  _reset(id) { const A = this.A; (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; if (!u.noBase) m.position.copy(u.basePos).addScaledVector(u.explodeVector, A.explosionRatio || 0); }); this.anims = this.anims.filter((a) => a.m.userData.partId !== id); }
  _slide(id, installing) {
    (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; if (u.noBase) { m.visible = installing; return; } this.anims.push({ m, t: 0, dur: 0.42, dir: u.removeDir, dist: u.removeDist, install: installing }); });
  }
  /** pieza instalada */
  has(id) { return !this.graph.removed.has(id); }
  effects() { return { removed: this.graph.removed.size, removedIds: [...this.graph.removed] }; }
  /** subclases: tick(dt, veh) para animaciones; aquí se corren los deslizamientos */
  update(dt, veh) {
    const A = this.A; this.ticks.forEach((fn) => fn(dt, veh));
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; const k = clamp(a.t / a.dur, 0, 1), e = k * k * (3 - 2 * k), f = a.install ? 1 - e : e, u = a.m.userData, b = u.basePos, ex = u.explodeVector, r = A.explosionRatio || 0, off = f * a.dist;
      a.m.position.set(b.x + ex.x * r + a.dir[0] * off, b.y + ex.y * r + a.dir[1] * off, b.z + ex.z * r + a.dir[2] * off);
      if (k >= 1) { if (!a.install) a.m.visible = false; else a.m.position.set(b.x + ex.x * r, b.y + ex.y * r, b.z + ex.z * r); this.anims.splice(i, 1); }
    }
  }
}
