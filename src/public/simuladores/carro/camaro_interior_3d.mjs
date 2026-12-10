// =====================================================================================
// camaro_interior_3d.mjs - Interior completo y funcional del Camaro 1LS 2017
//   Volante multifuncion de base plana (botones, paletas, claxon), palancas de columna, pedales, asientos tipo cubeta con ajustes,
//   pantalla MyLink tactil con datos vivos, tablero de instrumentos (agujas reales), rejillas redondas con anillos moleteados
//   (temperatura / ventilador), palanca PRND con bloqueo, freno de estacionamiento electronico, selector de modo de manejo,
//   StabiliTrak, intermitentes, portavasos, botonera de puerta (vidrios / seguro / espejo), espejo retrovisor sin marco.
// Cada control es un B3.Mesh con userData.control; el visor llama a pointerDown/Move/Up/wheel. El estado vive en body/vehicle
// (fuente de verdad) y los controles solo lo leen/escriben: la UI HTML y la 3D siempre coinciden.
// Ejes: +Z frente, +X lado del conductor, +Y arriba.
// =====================================================================================
/* global B3 */
import { G, canvasTexture, notify, clamp, DisassemblyGraph, glbComponents, maskGlbComponents, maskGlbUV, retexGlbUV } from './camaro_parts_common.mjs';
import * as P1 from './camaro_interior_parts.mjs';
import * as P2 from './camaro_interior_parts2.mjs';
import { MyLinkScreen, drawCluster, DRIVE_MODES } from './camaro_interior_ui.mjs';
import { CarAudio } from './camaro_audio.mjs';

const PI = Math.PI;
const V = (x, y, z) => new B3.Vector3(x, y, z);

// ------------------------------------------------------------------ disposicion (coordenadas de mundo medidas sobre el GLB)
export const IL = {
  hub: [0.369, 0.908, 0.282], colTilt: 22 * PI / 180,
  screen: { pos: [0.004, 0.902, 0.398], tilt: -0.12 },
  hazard: [0, 0.797, 0.3915],
  ventC: [[0.067, 0.701, 0.3785], [-0.067, 0.701, 0.3785]],              // [izq conductor(+x), der(-x)]
  ventS: [[0.633, 0.897, 0.4235], [-0.615, 0.875, 0.4225]],
  shifter: [-0.005, 0.664, 0.288],
  plate: [0, 0.6635, 0.186], gearPlate: [-0.034, 0.6685, 0.288], epb: [0.042, 0.6685, 0.158], stab: [-0.042, 0.6685, 0.158], drive: [0, 0.6685, 0.092],
  cups: [0, 0.6775, -0.135],
  mirror: [0, 1.252, 0.266],
  cluster: [0.365, 0.898, 0.322],
  stalkL: 0.035, stalkR: -0.035, colT: 0.10,
  seat: [[0.41, 0.30, -0.01], [-0.41, 0.30, -0.01]],
  accel: [0.300, 0.340, 0.470], brake: [0.398, 0.548, 0.455], dead: [0.520, 0.385, 0.455],
  doorSw: { x: 0.702, y: 0.835, z: 0.310 },
};

// ------------------------------------------------------------------ catalogo de piezas desmontables
export const INTERIOR_DEFS = (() => {
  const D = {}; const def = (id, name, after = [], mass = 0.5) => { D[id] = { name, after, mass }; };
  def('paddle_L', 'Paleta de cambios izquierda (-)', [], 0.08); def('paddle_R', 'Paleta de cambios derecha (+)', [], 0.08);
  def('steering_wheel', 'Volante multifuncion', ['paddle_L', 'paddle_R'], 2.4);
  def('stalk_L', 'Palanca de direccionales/luces', ['steering_wheel'], 0.12); def('stalk_R', 'Palanca de limpiaparabrisas', ['steering_wheel'], 0.12);
  def('pedal_accel', 'Pedal del acelerador', [], 0.35); def('pedal_brake', 'Pedal de freno', [], 0.9); def('pedal_dead', 'Descansa-pie', [], 0.4);
  def('headrest_L', 'Cabecera conductor', [], 0.8); def('headrest_R', 'Cabecera copiloto', [], 0.8);
  def('seat_L', 'Asiento del conductor', ['headrest_L'], 16); def('seat_R', 'Asiento del copiloto', ['headrest_R'], 15);
  def('mylink', 'Pantalla MyLink 7"', [], 0.9); def('cluster3d', 'Tablero de instrumentos', [], 0.7);
  def('vent_L', 'Rejilla central izquierda (temperatura)', [], 0.12); def('vent_R', 'Rejilla central derecha (ventilador)', [], 0.12);
  def('vent_side_L', 'Rejilla lateral izquierda', [], 0.06); def('vent_side_R', 'Rejilla lateral derecha', [], 0.06);
  def('hazard_btn', 'Boton de intermitentes', [], 0.03);
  def('shifter', 'Palanca de cambios', [], 0.5); def('epb', 'Interruptor de freno de estacionamiento', [], 0.04);
  def('drive_knob', 'Selector de modo de manejo', [], 0.08); def('stab_btn', 'Boton StabiliTrak', [], 0.03);
  def('cupholders', 'Portavasos', [], 0.25);
  def('console_plate', 'Placa de la consola', ['shifter', 'epb', 'drive_knob', 'stab_btn'], 0.4);
  def('mirror_rear', 'Espejo retrovisor interior', [], 0.35);
  def('door_sw_L', 'Botonera de la puerta izquierda', [], 0.2); def('door_sw_R', 'Botonera de la puerta derecha', [], 0.2);
  return D;
})();

// ------------------------------------------------------------------ utilidad: mueve el pivote de un grupo conservando la posicion mundial de sus hijos
export function repivot(group, worldPos) {
  group.updateMatrixWorld(true); const cur = new B3.Vector3().setFromMatrixPosition(group.matrixWorld), d = worldPos.clone().sub(cur);
  if (d.lengthSq() < 1e-12) return;
  const dp = group.parent ? d.clone().transformDirection(group.parent.matrixWorld.clone().invert()).multiplyScalar(d.length()) : d.clone();   // delta en el marco del padre
  const dl = dp.clone().applyQuaternion(group.quaternion.clone().invert());                                                                       // delta en el marco del grupo
  group.children.forEach((c) => { c.position.sub(dl); if (c.userData.basePosInPivot) c.userData.basePosInPivot.sub(dl); });
  group.position.add(dp); group.updateMatrixWorld(true);
}

// ------------------------------------------------------------------ claxon (WebAudio, opcional)
class Horn {
  constructor() { this.ctx = null; this.nodes = null; }
  start() { try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; this.ctx = this.ctx || new AC(); const c = this.ctx; if (c.state === 'suspended') c.resume(); this.stop();
    const g = c.createGain(); g.gain.value = 0.0; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; g.connect(f); f.connect(c.destination);
    const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.value = 415; o2.frequency.value = 523; o1.connect(g); o2.connect(g); o1.start(); o2.start(); g.gain.linearRampToValueAtTime(0.12, c.currentTime + 0.03); this.nodes = { g, o1, o2 }; } catch (e) { /* sin audio */ } }
  stop() { try { if (!this.nodes) return; const { g, o1, o2 } = this.nodes, t = this.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.linearRampToValueAtTime(0, t + 0.05); o1.stop(t + 0.07); o2.stop(t + 0.07); this.nodes = null; } catch (e) { /* ignore */ } }
}

// ------------------------------------------------------------------ control de crucero (PI)
class Cruise {
  constructor() { this.on = false; this.active = false; this.set = 0; this.mem = 0; this.i = 0; this.out = 0; }
  toggle() { this.on = !this.on; if (!this.on) { this.active = false; this.mem = 0; } return this.on; }
  setSpeed(kmh) { if (!this.on) return false; this.set = Math.round(kmh); this.mem = this.set; this.active = true; this.i = 0.2; return true; }
  adjust(d) { if (!this.on) return; if (!this.active) { if (d > 0 && this.mem > 0) { this.active = true; this.set = this.mem; this.i = 0.2; } else if (d < 0) this.setSpeed(this._v); } else { this.set = clamp(this.set + d, 30, 260); this.mem = this.set; } }
  cancel() { if (this.active) this.active = false; }
  update(dt, vKmh, brake, lever) {
    this._v = vKmh;
    if (this.active && (brake > 0.05 || lever !== 'D' || vKmh < 25)) { this.active = false; }
    if (!this.active) { this.out = 0; this.i = 0; return 0; }
    const e = this.set - vKmh; this.i = clamp(this.i + 0.012 * e * dt, 0, 0.9); this.out = clamp(0.05 * e + this.i, 0, 1); return this.out;
  }
}

// ------------------------------------------------------------------ sistema
export class InteriorSystem {
  /** reg: PartRegistry · opts: { A (AppState), sys? } */
  constructor(reg, opts = {}) {
    this.reg = reg; this.A = reg.A; this.M = reg.mats; this.I = P1.interiorMaterials(this.M);
    this.sys = reg.system('interior'); this.graph = new DisassemblyGraph(INTERIOR_DEFS);
    this.controls = new Map(); this.anims = []; this.slides = []; this.meshById = {}; this.stack = []; this.t = 0; this.hud = null; this.horn = new Horn(); this.cruise = new Cruise();
    this.driveMode = 1; this.units = 'kmh'; this.workshop = false; this.active = null; this.fx = {};
    this.state = { lever: 'P', shiftRefuse: 0, autoDim: true, mirrorTilt: [0, 0], mirrorSel: 'L', mirrorAdj: { L: [0, 0], R: [0, 0] }, lock: false, wiper: 0, seats: [{ slide: 0, recline: 0.38, head: 0 }, { slide: 0.02, recline: 0.38, head: 0 }], cup: 0, vent: [{ yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }, { yaw: 0, pitch: 0 }] };
    this.audio = new CarAudio();
    this.host = this._makeHost();
    this.screen = new MyLinkScreen(this.host);
    this._thr = { user: 0, last: 0 };
    this._build();
  }
  _makeHost() { const self = this, A = this.A; return { get audio() { return self.audio; }, get body() { return A.body; }, get vehicle() { return A.vehicle; }, get cluster() { return A.cluster; }, get hud() { return self.hud; }, get driveMode() { return self.driveMode; }, get units() { return A.cluster ? A.cluster.units : 'kmh'; }, setDriveMode: (i) => self.setDriveMode(i), toggleUnits: () => self.toggleUnits(), time: () => new Date() }; }
  _grp(role) { return this.A[role + 'Group'] || null; }
  _axis(g) { g.updateMatrixWorld(true); return new B3.Vector3().setFromMatrixPosition(g.matrixWorld); }

  // ------------------------------------------------------------ utilidades de construccion
  /** registra una malla. o: { parent, pos, rot, scale, control, explode, nameEs, dir, dist, noBase, mat } */
  mk(partId, key, geo, o = {}) {
    const d = INTERIOR_DEFS[partId] || { name: partId, mass: 0.1 };
    const spec = { id: `${partId}_${key}`, partId, nameEs: o.nameEs || d.name, nameEn: `Interior_${partId}`, system: 'interior', group: 'Interior', parent: o.parent || this.sys, pos: o.pos, rot: o.rot, scale: o.scale,
      explode: o.explode || [0, 0, 0], desc: `${d.name}${d.mass ? ' - ' + d.mass + ' kg' : ''}.`, extra: { removeDir: o.dir || [0, 0, -1], removeDist: o.dist ?? 0.18, control: o.control || null, noBase: !!o.noBase, hint: o.hint || null } };
    spec.geo = geo; spec.mat = o.mat;
    const m = this.reg.add(spec); if (o.order && o.rot) { m.rotation.order = o.order; m.rotation.set(o.rot[0], o.rot[1], o.rot[2]); } (this.meshById[partId] = this.meshById[partId] || []).push(m); if (o.control) m.userData.controlId = o.control; if (o.shadow === false) m.castShadow = false; return m;
  }
  /** define un control interactivo */
  ctl(id, nameEs, hint, h) { const c = { id, nameEs, hint, ...h }; this.controls.set(id, c); return c; }
  /** canal de animacion suave: devuelve { to(v) } */
  anim(rate, apply, init = 0) { const a = { cur: init, tgt: init, rate, apply, to(v) { this.tgt = v; }, snap(v) { this.cur = this.tgt = v; this.apply(v); } }; this.anims.push(a); a.apply(init); return a; }
  exOff(m) { const u = m.userData; return u.explodeVector ? u.explodeVector.clone().multiplyScalar(this.A.explosionRatio || 0) : V(0, 0, 0); }
  push(mesh, axis, travel) { const base = mesh.userData.basePos, ax = axis.clone().normalize(); return this.anim(30, (v) => { mesh.position.copy(base).addScaledVector(ax, v * travel).add(this.exOff(mesh)); }); }

  // ------------------------------------------------------------ construccion
  _build() {
    const M = this.M, I = this.I, sys = this.sys, A = this.A;
    this._buildDash(); this._buildConsole(); this._buildWheel(); this._buildStalks(); this._buildPedals(); this._buildSeats(); this._buildDoorSwitches(); this._buildMirror(); this._buildCluster();
    this.meshes = this.reg.all.filter((m) => m.userData.system === 'interior');
  }

  // ---- tablero: pantalla, intermitentes, rejillas
  _buildDash() {
    const M = this.M, I = this.I, sys = this.sys, S = IL.screen, R = [S.tilt, PI, 0];
    // pantalla MyLink
    const ml = P1.buildMyLink(M, I), sc = canvasTexture(800, 480, (c) => { this.screen.draw(c); }, { anisotropy: 4 }); this.screenCv = sc;
    sc.texture.generateMipmaps = true; sc.texture.minFilter = B3.LinearMipmapLinearFilter;
    const glassMat = new B3.MeshBasicMaterial({ map: sc.texture, toneMapped: false });
    this.mk('mylink', 'bezel', ml.bezel, { pos: S.pos, rot: R, dir: [0, 0, -1], dist: 0.2, nameEs: 'Marco de la pantalla MyLink', explode: [0, 0.05, -0.25] });
    const glass = this.mk('mylink', 'glass', ml.glass, { pos: S.pos, rot: R, mat: glassMat, control: 'screen', dir: [0, 0, -1], dist: 0.2, nameEs: 'Cristal tactil MyLink', explode: [0, 0.05, -0.25], hint: 'Toca la pantalla' });
    this.glass = glass; glass.castShadow = false;
    this.ctl('screen', 'Pantalla MyLink', 'Toca los iconos', { down: (c) => { if (c.uv) this.screen.touch(c.uv.x, c.uv.y); } });
    // perilla de volumen y boton HOME bajo la pantalla (en el marco)
    const toWorld = (lx, ly, lz) => { const o = new B3.Object3D(); o.position.set(...S.pos); o.rotation.set(...R); o.updateMatrixWorld(true); return o.localToWorld(V(lx, ly, lz)); };
    const kv = P1.buildKnobSmall(M, I), kp = toWorld(-0.086, -0.0535, 0.0042);
    const kn = this.mk('mylink', 'knob', kv, { pos: kp.toArray(), rot: R, control: 'knob_vol', nameEs: 'Perilla de volumen', dir: [0, 0, -1], dist: 0.2, hint: 'Arrastra o usa la rueda para el volumen; clic = mudo', explode: [0, -0.04, -0.28] });
    this.knob = kn; this.knobRot = this.anim(18, (v) => { kn.rotation.set(R[0], R[1], 0); kn.rotateZ(v); }, 0);
    this.ctl('knob_vol', 'Perilla de volumen', 'Arrastra / rueda: volumen. Clic: mudo', { down: () => { this._volAcc = 0; }, drag: (c) => { this._volAcc = (this._volAcc || 0) + c.dx; const st = Math.trunc(this._volAcc / 6); if (st) { this._volAcc -= st * 6; this.screen.volume(st); this.knobRot.to(this.knobRot.tgt + st * 0.26); } }, up: (c) => { if (c.moved < 3) this.screen.toggleMute(); }, wheel: (c) => { const d = c.dy < 0 ? 1 : -1; this.screen.volume(d); this.knobRot.to(this.knobRot.tgt + d * 0.26); } });
    const hb = P1.buildButton(M, I, 'round', 0.0105, 0.0105, P1.iconTexture((c, w, h) => { c.lineWidth = 4; c.beginPath(); c.moveTo(14, 30); c.lineTo(32, 14); c.lineTo(50, 30); c.lineTo(50, 50); c.lineTo(14, 50); c.closePath(); c.stroke(); }, 64, '#15161a').texture);
    const hp = toWorld(0.0, -0.0535, 0.0042); const hbm = this.mk('mylink', 'home', hb.cap, { pos: hp.toArray(), rot: R, control: 'btn_home', nameEs: 'Boton HOME', dir: [0, 0, -1], dist: 0.2, explode: [0, -0.04, -0.28] });
    this._pushBtn(hbm, 'btn_home', 'Boton HOME', 'Regresa al inicio', () => this.screen.home(), [0, 0, 1], R);
    // intermitentes (hazard)
    const hz = P1.buildButton(M, I, 'rect', 0.020, 0.0115, P1.iconTexture(P1.ICONS.hazard, 64, '#220808', '#ff4a3a').texture, 0.005);
    const hm = this.mk('hazard_btn', 'cap', hz.cap, { pos: IL.hazard, rot: [0.05, PI, 0], control: 'hazard', dir: [0, 0, -1], dist: 0.15, explode: [0, -0.05, -0.25] });
    this.mk('hazard_btn', 'base', hz.base, { pos: IL.hazard, rot: [0.05, PI, 0], dir: [0, 0, -1], dist: 0.15, explode: [0, -0.05, -0.25] });
    this._pushBtn(hm, 'hazard', 'Intermitentes de emergencia', 'Clic: encender/apagar', () => { const b = document.getElementById?.('btn-hazard'); if (b) b.click(); else this.A.body.sw.hazard = !this.A.body.sw.hazard; }, [0, 0, 1], [0.05, PI, 0]);
    // rejillas centrales (anillos giratorios) y laterales
    this.vents = [];
    [0, 1].forEach((i) => {
      const left = i === 0, v = P1.buildRoundVent(M, I), pos = IL.ventC[i], id = left ? 'vent_L' : 'vent_R', rot = [-0.04, PI, 0], dist = 0.2;
      const h = this.mk(id, 'housing', v.housing, { pos, rot, dir: [0, 0, -1], dist, explode: [left ? 0.05 : -0.05, -0.04, -0.2] });
      const ring = this.mk(id, 'ring', v.ring, { pos, rot, control: left ? 'ring_temp' : 'ring_fan', dir: [0, 0, -1], dist, nameEs: left ? 'Anillo de temperatura' : 'Anillo de ventilador', hint: left ? 'Arrastra: temperatura. Clic: A/C' : 'Arrastra: ventilador. Clic: recirculacion', explode: [left ? 0.05 : -0.05, -0.04, -0.2] });
      const hs = this.mk(id, 'hslats', v.hslats, { pos, rot, dir: [0, 0, -1], dist, explode: [left ? 0.05 : -0.05, -0.04, -0.2] });
      const vs = this.mk(id, 'vslats', v.vslats, { pos, rot, dir: [0, 0, -1], dist, explode: [left ? 0.05 : -0.05, -0.04, -0.2] });
      const pk = this.mk(id, 'puck', v.puck, { pos, rot, control: 'vent_puck_' + i, dir: [0, 0, -1], dist, nameEs: 'Perilla de direccion del aire', hint: 'Arrastra para dirigir el aire', explode: [left ? 0.05 : -0.05, -0.04, -0.2] });
      const obj = { i, left, housing: h, ring, hs, vs, pk, rot, pos };
      obj.ringA = this.anim(12, (v2) => { ring.rotation.set(rot[0], rot[1], 0); ring.rotateZ(v2); }, 0);
      obj.dirA = this.anim(10, (v2) => { /* v2 = 0..1 progreso; el destino real vive en state.vent */ const st = this.state.vent[i]; hs.rotation.set(rot[0], rot[1], 0); hs.rotateX(st.pitch * v2); vs.rotation.set(rot[0], rot[1], 0); vs.rotateY(st.yaw * v2); pk.rotation.set(rot[0], rot[1], 0); pk.rotateY(st.yaw * v2); pk.rotateX(-st.pitch * v2); }, 1);
      this.vents.push(obj);
      this.ctl('ring_' + (left ? 'temp' : 'fan'), left ? 'Anillo de temperatura' : 'Anillo de ventilador', left ? 'Arrastra: temperatura. Clic: A/C' : 'Arrastra: ventilador. Clic: recirculacion', {
        down: () => { this._ringAcc = 0; }, drag: (c) => { this._ringAcc = (this._ringAcc || 0) + c.dx; const hv = this.A.body.hvac, step = left ? 5 : 14, n = Math.trunc(this._ringAcc / step); if (!n) return; this._ringAcc -= n * step; if (left) hv.setpointC = clamp(Math.round((hv.setpointC + 0.5 * n) * 2) / 2, 16, 30); else { hv.fan = clamp(hv.fan + n, 0, 7); this._syncFanBtns(); } },
        wheel: (c) => { const hv = this.A.body.hvac, d = c.dy < 0 ? 1 : -1; if (left) hv.setpointC = clamp(hv.setpointC + 0.5 * d, 16, 30); else { hv.fan = clamp(hv.fan + d, 0, 7); this._syncFanBtns(); } },
        up: (c) => { if (c.moved < 3) { const hv = this.A.body.hvac; if (left) { const b = document.getElementById?.('btn-ac-toggle'); if (b) b.click(); else hv.ac = !hv.ac; } else { hv.recirc = !hv.recirc; } } } });
      this.ctl('vent_puck_' + i, 'Direccion del aire', 'Arrastra para dirigir el aire', { down: () => {}, drag: (c) => { const st = this.state.vent[i]; st.yaw = clamp(st.yaw + c.dx * 0.01, -0.5, 0.5); st.pitch = clamp(st.pitch + c.dy * 0.01, -0.4, 0.4); obj.dirA.snap(1); } });
    });
    [0, 1].forEach((i) => {
      const left = i === 0, v = P1.buildSideVent(M, I), pos = IL.ventS[i], id = left ? 'vent_side_L' : 'vent_side_R', rot = [-0.05, PI, left ? -0.10 : 0.10], dist = 0.15;
      this.mk(id, 'housing', v.housing, { pos, rot, dir: [0, 0, -1], dist, explode: [left ? 0.1 : -0.1, 0, -0.15] });
      const sl = this.mk(id, 'hslats', v.hslats, { pos, rot, control: 'side_vent_' + i, dir: [0, 0, -1], dist, nameEs: 'Aletas de la rejilla lateral', hint: 'Arrastra para inclinar las aletas', explode: [left ? 0.1 : -0.1, 0, -0.15] });
      const wl = this.mk(id, 'wheel', v.wheel, { pos: [pos[0] + (left ? -0.039 : 0.039), pos[1], pos[2]], rot, control: 'side_wheel_' + i, dir: [0, 0, -1], dist, nameEs: 'Rueda de cierre de la rejilla', hint: 'Arrastra para abrir/cerrar', explode: [left ? 0.1 : -0.1, 0, -0.15] });
      const a = this.anim(10, (v2) => { sl.rotation.set(rot[0], rot[1], rot[2]); sl.rotateX(this.state.vent[2 + i].pitch * v2); }, 1);
      this.ctl('side_vent_' + i, 'Aletas lateral', 'Arrastra para inclinar', { down: () => {}, drag: (c) => { const st = this.state.vent[2 + i]; st.pitch = clamp(st.pitch + c.dy * 0.01, -0.45, 0.45); a.snap(1); } });
      this.ctl('side_wheel_' + i, 'Rueda de cierre', 'Arrastra para abrir/cerrar', { down: () => {}, drag: (c) => { wl.rotation.z += c.dx * 0.03; } });
    });
  }
  /** boton de presion generico: control con animacion de hundimiento y accion al soltar/pulsar */
  _pushBtn(mesh, id, name, hint, fn, axisLocal = [0, 0, 1], rot = null, travel = 0.0028) {
    const axisW = V(...axisLocal); if (rot) axisW.applyEuler(new B3.Euler(rot[0], rot[1], rot[2], 'XYZ')); axisW.negate();
    const a = this.push(mesh, axisW, travel); this.ctl(id, name, hint, { down: (c) => { a.to(1); fn(c); }, up: () => a.to(0) }); mesh.userData.pushAnim = a; return a;
  }
  _syncFanBtns() { const f = this.A.body?.hvac.fan; document.querySelectorAll?.('.fan-step').forEach((b) => b.classList.toggle('active', parseInt(b.getAttribute('data-fan'), 10) === f)); }

  // ---- consola central: placa, palanca, EPB, modo de manejo, StabiliTrak, portavasos
  _buildConsole() {
    const M = this.M, I = this.I, A = this.A;
    this.mk('console_plate', 'plate', P1.buildConsolePlate(M, I), { pos: IL.plate, dir: [0, 0.2, 0], dist: 0.15, explode: [0, 0.12, 0] });
    // palanca PRND
    const sh = P1.buildShifter(M, I), sp = IL.shifter;
    this.mk('shifter', 'boot', sh.boot, { pos: sp, dir: [0, 1, 0], dist: 0.18, explode: [0, 0.14, 0.05] });
    const lever = this.mk('shifter', 'lever', sh.lever, { pos: sp, control: 'shifter', dir: [0, 1, 0], dist: 0.18, nameEs: 'Palanca de cambios', hint: 'Arrastra arriba/abajo (P-R-N-D) o clic: siguiente marcha', explode: [0, 0.14, 0.05] });
    this.lever = lever; this.leverA = this.anim(14, (v) => { lever.rotation.x = v; }, 0.30);
    this.gp = P1.buildGearPlate(M, I); this._gearDraw('P');
    const gpMat = new B3.MeshBasicMaterial({ map: this.gp.tex, toneMapped: false });
    const flat = (g) => g.rotateX(-PI / 2).rotateY(PI);      // cara hacia arriba; arriba de la textura = frente del coche; derecha de la textura = derecha del conductor (-X)
    flat((this.gp.plate.geometry)); flat(this.gp.face);
    this.mk('shifter', 'plate', this.gp.plate, { pos: IL.gearPlate, dir: [0, 1, 0], dist: 0.18, explode: [0, 0.14, 0.05] });
    this.gpFace = this.mk('shifter', 'face', this.gp.face, { pos: IL.gearPlate, mat: gpMat, control: 'gear_plate', dir: [0, 1, 0], dist: 0.18, nameEs: 'Placa PRND', hint: 'Clic en una letra para engranar', explode: [0, 0.14, 0.05] }); this.gpFace.castShadow = false;
    this.ctl('gear_plate', 'Placa PRND', 'Clic en una letra: P, R, N o D', { down: (c) => { if (!c.uv) return; const k = Math.floor((1 - c.uv.y) * 4); this.shiftTo('PRND'[clamp(k, 0, 3)]); } });
    let acc = 0;
    this.ctl('shifter', 'Palanca de cambios', 'Arrastra arriba/abajo (P-R-N-D) o clic: siguiente marcha', { down: () => { acc = 0; }, drag: (c) => { acc += c.dy; const st = Math.trunc(acc / 14); if (st) { acc -= st * 14; const o = 'PRND', i = o.indexOf(A.body.lever); this.shiftTo(o[clamp(i + st, 0, 3)]); } }, up: (c) => { if (c.moved < 3) { const o = 'PRND', i = o.indexOf(A.body.lever); this.shiftTo(o[(i + 1) % 4]); } } });
    // freno de estacionamiento electronico
    const ep = P1.buildEPB(M, I), ex = [0.03, 0.1, 0.0];
    this.mk('epb', 'base', ep.base, { pos: IL.epb, dir: [0, 1, 0], dist: 0.12, explode: ex });
    const el = this.mk('epb', 'lever', ep.lever, { pos: IL.epb, control: 'epb', dir: [0, 1, 0], dist: 0.12, nameEs: 'Freno de estacionamiento (EPB)', hint: 'Clic: aplicar / liberar', explode: ex });
    this.epbLed = this.mk('epb', 'led', new B3.PlaneGeometry(0.004, 0.004).rotateX(-PI / 2), { pos: [IL.epb[0] + 0.012, IL.epb[1] + 0.0035, IL.epb[2] - 0.010], mat: I.ledRed, dir: [0, 1, 0], dist: 0.12, explode: ex }); this.epbLed.castShadow = false;
    this.epbA = this.anim(16, (v) => { el.rotation.x = -0.25 * v; }, 0);
    this.ctl('epb', 'Freno de estacionamiento', 'Clic: aplicar / liberar', { down: () => { A.inputs.handbrake = !A.inputs.handbrake; notify(A.inputs.handbrake ? 'Freno de estacionamiento APLICADO' : 'Freno de estacionamiento liberado', A.inputs.handbrake ? 'warn' : 'ok'); } });
    // selector de modo de manejo
    const dm = P1.buildDriveModeKnob(M, I), dx = [0, 0.12, 0.0];
    this.mk('drive_knob', 'base', dm.base, { pos: IL.drive, dir: [0, 1, 0], dist: 0.12, explode: dx });
    const dk = this.mk('drive_knob', 'knob', dm.knob, { pos: IL.drive, control: 'drive_knob', dir: [0, 1, 0], dist: 0.12, nameEs: 'Selector de modo de manejo', hint: 'Clic / rueda: Nieve - Tour - Sport - Pista', explode: dx });
    this.driveA = this.anim(10, (v) => { dk.rotation.y = v; }, 0);
    this.ctl('drive_knob', 'Selector de modo de manejo', 'Clic o rueda: cambia el modo', { down: () => { this.setDriveMode((this.driveMode + 1) % 4); }, wheel: (c) => { this.setDriveMode(clamp(this.driveMode + (c.dy < 0 ? 1 : -1), 0, 3)); } });
    // StabiliTrak
    const sb = P1.buildButton(M, I, 'round', 0.0165, 0.0165, P1.iconTexture(P1.ICONS.stab, 64, '#16171a').texture, 0.005);
    const sm = this.mk('stab_btn', 'cap', sb.cap, { pos: [IL.stab[0], IL.stab[1] + 0.0028, IL.stab[2]], rot: [-PI / 2, PI, 0], order: 'YXZ', control: 'stab', dir: [0, 1, 0], dist: 0.12, explode: [-0.03, 0.1, 0] });
    this.mk('stab_btn', 'base', sb.base, { pos: [IL.stab[0], IL.stab[1] + 0.0028, IL.stab[2]], rot: [-PI / 2, PI, 0], order: 'YXZ', dir: [0, 1, 0], dist: 0.12, explode: [-0.03, 0.1, 0] });
    this.stabLed = this.mk('stab_btn', 'led', new B3.PlaneGeometry(0.0035, 0.0035).rotateX(-PI / 2), { pos: [IL.stab[0], IL.stab[1] + 0.0082, IL.stab[2] + 0.0105], mat: I.ledAmber, dir: [0, 1, 0], dist: 0.12, explode: [-0.03, 0.1, 0] }); this.stabLed.castShadow = false;
    this._pushBtn(sm, 'stab', 'StabiliTrak', 'Clic: apagar/encender control de traccion y estabilidad', () => { const v = A.vehicle; v.tcsEnabled = !v.tcsEnabled; notify(v.tcsEnabled ? 'StabiliTrak ACTIVADO' : 'StabiliTrak DESACTIVADO (traccion libre)', v.tcsEnabled ? 'ok' : 'warn'); }, [0, 1, 0], null, 0.0025);
    // portavasos con tapa corrediza
    const cp = P1.buildCupholders(M, I); this.mk('cupholders', 'base', cp.base, { pos: IL.cups, dir: [0, 1, 0], dist: 0.15, explode: [0, 0.1, -0.1] });
    const lid = this.mk('cupholders', 'lid', cp.lid, { pos: [IL.cups[0], IL.cups[1] + 0.012, IL.cups[2]], control: 'cuplid', dir: [0, 1, 0], dist: 0.15, nameEs: 'Tapa de portavasos', hint: 'Clic: abrir / cerrar', explode: [0, 0.1, -0.1] });
    this.lidA = this.anim(7, (v) => { lid.position.copy(lid.userData.basePos).add(V(0, 0, -0.095 * v)).add(this.exOff(lid)); }, 0);
    this.ctl('cuplid', 'Tapa de portavasos', 'Clic: abrir / cerrar', { down: () => { this.state.cup = this.state.cup ? 0 : 1; this.lidA.to(this.state.cup); } });
  }
  _gearDraw(g) {
    const c = this.gp.ctx, W = 64, H = 320; c.setTransform(4, 0, 0, 4, 0, 0); c.fillStyle = '#050506'; c.fillRect(0, 0, W, H);
    ['P', 'R', 'N', 'D'].forEach((ch, i) => { const on = ch === g, y = 40 + i * 78; c.font = `bold ${on ? 48 : 40}px sans-serif`; c.textAlign = 'center'; c.fillStyle = on ? (ch === 'R' ? '#ff4a3a' : '#ffffff') : '#4a4d55'; if (on) { c.shadowColor = ch === 'R' ? '#ff4a3a' : '#9fd0ff'; c.shadowBlur = 14; } c.fillText(ch, W / 2, y + 16); c.shadowBlur = 0; });
    c.setTransform(1, 0, 0, 1, 0, 0); this.gp.tex.needsUpdate = true; this._gearShown = g;
  }
  /** intenta engranar la marcha g usando la logica del visor (interbloqueo con freno) */
  shiftTo(g) {
    const A = this.A, B = A.body; if (!B) return false;
    if (this.graph.removed.has('shifter')) { notify('Sin palanca de cambios: no se puede cambiar de marcha', 'warn'); return false; }
    if (B.lever === g) return true;
    const btn = document.querySelector?.(`[data-gear="${g}"]`); if (btn) btn.click(); else if (B.shift(g)) A.inputs.gear = g;
    const ok = B.lever === g; if (!ok) { this.state.shiftRefuse = 0.6; notify('INTERBLOQUEO: pisa el freno para salir de P', 'warn'); }
    return ok;
  }
  setDriveMode(i) {
    const A = this.A, v = A.vehicle; this.driveMode = clamp(i, 0, 3);
    const m = [{ bias: 0.82, tcs: -0.05 }, { bias: 1.0, tcs: 0 }, { bias: 1.18, tcs: 0.04 }, { bias: 1.32, tcs: 0.09 }][this.driveMode];
    if (v) { v.driveModeIdx = this.driveMode; if (v.trans) v.trans.shiftBias = m.bias; v.tcsSlipOffset = m.tcs; }
    this.driveA.to(-(this.driveMode - 1) * 0.9); this.screen.dirty = true; notify('Modo de manejo: ' + DRIVE_MODES[this.driveMode], 'ok');
  }
  toggleUnits() { const c = this.A.cluster; if (c) { c.units = c.units === 'mph' ? 'kmh' : 'mph'; this.screen.dirty = true; } }

  // ---- volante multifuncion
  _buildWheel() {
    const M = this.M, I = this.I, A = this.A, host = A.steeringGroup || this.sys;
    // marco local de la rueda: X local = derecha del conductor (-X mundo), Y local = a lo largo del plano (sube por la columna inclinada), Z local = normal hacia el conductor
    const t = IL.colTilt, root = new B3.Group(); root.name = 'wheelRoot'; const m4 = new B3.Matrix4().makeBasis(V(-1, 0, 0), V(0, Math.cos(t), Math.sin(t)), V(0, Math.sin(t), -Math.cos(t))); root.quaternion.setFromRotationMatrix(m4);
    if (A.steeringGroup) { repivot(A.steeringGroup, V(...IL.hub)); root.position.set(0, 0, 0); } else root.position.set(...IL.hub);
    this._hub = V(...IL.hub);
    host.add(root); this.wheelRoot = root;
    const w = P2.buildWheel(M, I), pd = { parent: root, dir: [0, 0, 1], dist: 0.2, explode: [0, 0, 0.3] };
    this.mk('steering_wheel', 'rim', w.rim, { ...pd, nameEs: 'Aro del volante (piel)' });
    this.mk('steering_wheel', 'spokes', w.spokes, { ...pd, nameEs: 'Brazos y pods del volante' });
    this.mk('steering_wheel', 'ring', w.ring, { ...pd });
    const hub = this.mk('steering_wheel', 'hub', w.hub, { ...pd, control: 'horn', nameEs: 'Cubierta del airbag / claxon', hint: 'Manten presionado: claxon' });
    this.ctl('horn', 'Claxon', 'Manten presionado para sonar el claxon', { down: () => { this.horn.start(); this._hornOn = true; this.hubA.to(1); }, up: () => { this.horn.stop(); this._hornOn = false; this.hubA.to(0); } });
    this.hubA = this.anim(30, (v) => { hub.position.copy(hub.userData.basePos).add(V(0, 0, -0.004 * v)).add(this.exOff(hub)); }, 0);
    // botones: pod izquierdo (crucero) y derecho (audio)
    const defs = [
      ['cr_onoff', 'power', -0.100 - 0.020, 0.016, 'Crucero ON/OFF', () => { const on = this.cruise.toggle(); notify(on ? 'Control de crucero: LISTO' : 'Control de crucero: apagado', on ? 'ok' : 'info'); }],
      ['cr_res', 'cruiseRes', -0.100 + 0.020, 0.016, 'RES / + (crucero)', () => { this.cruise.adjust(+5); this._cruiseMsg(); }],
      ['cr_set', 'cruiseSet', -0.100 - 0.020, -0.012, 'SET / - (crucero)', () => { this.cruise.adjust(-5); this._cruiseMsg(); }],
      ['cr_cancel', 'cancel', -0.100 + 0.020, -0.012, 'CANCELAR crucero', () => { this.cruise.cancel(); notify('Crucero cancelado', 'info'); }],
      ['au_volp', 'plus', 0.100 - 0.021, 0.026, 'Volumen +', () => this.screen.volume(+2)],
      ['au_volm', 'minus', 0.100 - 0.021, 0.001, 'Volumen -', () => this.screen.volume(-2)],
      ['au_next', 'next', 0.100 + 0.021, 0.026, 'Siguiente estacion', () => this.screen.seek(+1)],
      ['au_prev', 'prev', 0.100 + 0.021, 0.001, 'Estacion anterior', () => this.screen.seek(-1)],
      ['au_voice', 'voice', 0.100 - 0.021, -0.024, 'Comando de voz', () => this.screen.voice()],
      ['au_phone', 'phone', 0.100 + 0.021, -0.024, 'Telefono', () => this.screen.phone()],
    ];
    defs.forEach(([id, icon, x, y, name, fn]) => {
      const b = P2.wheelButton(M, I, icon); const wb = { parent: root, dir: [0, 0, 1], dist: 0.2, explode: [0, 0, 0.3] };
      const cap = this.mk('steering_wheel', id, b.cap, { ...wb, pos: [x, y, 0.0165], control: id, nameEs: name, hint: name });
      this.mk('steering_wheel', id + '_base', b.base, { ...wb, pos: [x, y, 0.0150] });
      const a = this.push(cap, V(0, 0, -1), 0.0026); this.ctl(id, name, name, { down: () => { a.to(1); fn(); }, up: () => a.to(0) });
    });
    // paletas de cambios (aluminio) detras del aro
    [[-1, 'paddle_L', 'paddle_L'], [1, 'paddle_R', 'paddle_R']].forEach(([s, id, ctlId]) => {
      const g = new B3.Group(); g.position.set(s * 0.132, 0.015, -0.034); root.add(g);
      const p = this.mk(id, 'blade', P2.buildPaddle(M, I, s), { parent: g, control: ctlId, dir: [0, 0, -1], dist: 0.15, nameEs: id === 'paddle_L' ? 'Paleta izquierda (-)' : 'Paleta derecha (+)', hint: 'Clic: ' + (s < 0 ? 'bajar' : 'subir') + ' una marcha (manual)', explode: [0, 0, -0.2] });
      const a = this.anim(25, (v) => { g.rotation.x = 0.28 * v; }, 0);
      this.ctl(ctlId, p.userData.nameEs, p.userData.hint, { down: () => { a.to(1); this.paddle(s); }, up: () => a.to(0) });
    });
  }
  _cruiseMsg() { const c = this.cruise; if (c.active) notify(`Crucero: ${c.set} km/h`, 'ok'); else notify(c.on ? 'Crucero LISTO: pulsa SET a mas de 25 km/h en D' : 'Activa el crucero (boton ON/OFF)', 'info'); }
  paddle(dir) {
    const v = this.A.vehicle, B = this.A.body; if (!v || !B) return;
    if (v.trans && typeof v.trans.paddle === 'function') { const r = v.trans.paddle(dir, v.engine.rpm(), v.engine.cfg.redlineRpm); notify(r ? `Cambio manual: marcha ${r}` : 'Cambio no permitido (rpm/limite)', r ? 'ok' : 'warn'); }
    else notify('Cambios manuales no disponibles en este modelo de transmision', 'warn');
  }

  // ---- palancas de columna
  _buildStalks() {
    const M = this.M, I = this.I, A = this.A, t = IL.colTilt, h = V(...IL.hub), colDir = V(0, -Math.sin(t), Math.cos(t)), base = h.clone().addScaledVector(colDir, IL.colT);
    [[1, 'stalk_L'], [-1, 'stalk_R']].forEach(([s, id]) => {
      const st = P2.buildStalk(M, I, 0.075, s > 0), piv = new B3.Group(); piv.position.set(base.x + s * 0.034, base.y, base.z); piv.rotation.set(0, s > 0 ? 0.20 : PI - 0.20, 0); this.sys.add(piv);
      const arm = this.mk(id, 'arm', st.arm, { parent: piv, control: id, dir: [s, 0, -0.3], dist: 0.15, nameEs: s > 0 ? 'Palanca izquierda' : 'Palanca derecha (limpiaparabrisas)', hint: s > 0 ? 'Clic arriba/abajo: direccional. Clic en la punta: luces altas' : 'Clic: limpiaparabrisas (OFF-INT-BAJA-ALTA)', explode: [s * 0.2, 0, -0.1] });
      const tip = this.mk(id, 'tip', st.tip, { parent: piv, control: id, dir: [s, 0, -0.3], dist: 0.15, explode: [s * 0.2, 0, -0.1] });
      const a = this.anim(16, (v) => { piv.rotation.z = v; }, 0); this[id + 'A'] = a;
      this.ctl(id, arm.userData.nameEs, arm.userData.hint, { down: (c) => {
        const lp = c.local || V(0, 0, 0);
        if (s > 0) { const B = A.body; const up = lp.y > 0, tipHit = c.mesh === tip; if (tipHit) { const b = document.getElementById?.('btn-high-beam'); if (b) b.click(); else B.sw.high = !B.sw.high; return; } const b = document.getElementById?.(up ? 'btn-turn-r' : 'btn-turn-l'); if (b) b.click(); else B.sw.turn = B.sw.turn === (up ? 1 : -1) ? 0 : (up ? 1 : -1); this._turnStart = this.t; this._turnMax = 0; }
        else { this.state.wiper = (this.state.wiper + 1) % 4; notify('Limpiaparabrisas: ' + ['OFF', 'INTERMITENTE', 'BAJA', 'ALTA'][this.state.wiper], 'info'); this.screen.dirty = true; }
      } });
    });
  }

  // ---- pedales
  _buildPedals() {
    const M = this.M, I = this.I, A = this.A;
    const ac = P1.buildAccelPedal(M, I), br = P1.buildBrakePedal(M, I), dp = P1.buildDeadPedal(M, I);
    const gA = new B3.Group(); gA.position.set(...IL.accel); gA.rotation.x = 0; this.sys.add(gA); this.pedA = gA;
    const arm = this.mk('pedal_accel', 'arm', ac.arm, { parent: gA, dir: [0, 0, 1], dist: 0.2, explode: [0, -0.1, 0.2] });
    this.mk('pedal_accel', 'pad', ac.pad, { parent: gA, control: 'pedal_accel', dir: [0, 0, 1], dist: 0.2, nameEs: 'Pedal del acelerador', hint: 'Manten presionado para acelerar', explode: [0, -0.1, 0.2] });
    const gB = new B3.Group(); gB.position.set(...IL.brake); this.sys.add(gB); this.pedB = gB;
    this.mk('pedal_brake', 'arm', br.arm, { parent: gB, dir: [0, 0, 1], dist: 0.2, explode: [0, -0.1, 0.2] });
    this.mk('pedal_brake', 'pad', br.pad, { parent: gB, control: 'pedal_brake', dir: [0, 0, 1], dist: 0.2, nameEs: 'Pedal de freno', hint: 'Manten presionado para frenar', explode: [0, -0.1, 0.2] });
    this.mk('pedal_dead', 'pad', dp, { pos: IL.dead, rot: [0, 0, 0], dir: [0, 0, 1], dist: 0.2, nameEs: 'Descansa-pie', explode: [0.1, -0.1, 0.2] });
    const holdCtl = (id, name, key) => this.ctl(id, name, 'Manten presionado', { down: () => { this._pedalHold = key; this._pedalHoldT = 0; }, up: () => { if (this._pedalHold === key) { this._pedalHold = null; this._setInput(key, 0); } } });
    holdCtl('pedal_accel', 'Pedal del acelerador', 'throttle'); holdCtl('pedal_brake', 'Pedal de freno', 'brake');
  }
  _setInput(key, v) { this.A.inputs[key] = v; const el = document.getElementById?.(key === 'throttle' ? 'input-throttle' : 'input-brake'); if (el) { el.value = v; el.dispatchEvent?.(new Event('input')); } }

  // ---- asientos
  _buildSeats() {
    const M = this.M, I = this.I; this.seats = [];
    [0, 1].forEach((i) => {
      const side = i === 0 ? 1 : -1, sid = i === 0 ? 'seat_L' : 'seat_R', hid = i === 0 ? 'headrest_L' : 'headrest_R', st = P2.buildSeat(M, I, side);
      const root = new B3.Group(); root.position.set(...IL.seat[i]); this.sys.add(root); const slide = new B3.Group(); root.add(slide);
      const backPivot = new B3.Group(); backPivot.position.set(0, 0.112, -0.185); slide.add(backPivot);
      const ex = [side * 0.12, 0.25, 0]; const nm = (s) => (i === 0 ? s + ' del conductor' : s + ' del copiloto');
      const dir = [0, 1, 0], dist = 0.4;
      this.mk(sid, 'rail', st.rail, { parent: root, dir, dist, nameEs: nm('Rieles'), explode: [side * 0.12, -0.05, 0] });
      this.mk(sid, 'cushion', st.cushion, { parent: slide, control: 'seat_cushion_' + i, dir, dist, nameEs: nm('Cojin'), hint: 'Arrastra adelante/atras para deslizar el asiento', explode: ex });
      const back = this.mk(sid, 'back', st.back, { parent: backPivot, control: 'seat_back_' + i, dir, dist, nameEs: nm('Respaldo'), hint: 'Arrastra arriba/abajo para reclinar', explode: ex });
      this.mk(sid, 'bar', st.bar, { parent: slide, pos: [0, 0.062, 0.215], dir, dist, nameEs: nm('Barra de ajuste'), explode: ex });
      this.mk(sid, 'buckle', st.buckle, { parent: slide, pos: [-side * 0.255, 0.115, -0.150], dir, dist, nameEs: nm('Hebilla del cinturon'), explode: ex });
      const lv = this.mk(sid, 'lever', st.lever, { parent: slide, pos: [side * 0.262, 0.118, -0.045], control: 'seat_lever_' + i, dir, dist, nameEs: nm('Palanca de reclinado'), hint: 'Arrastra para reclinar', explode: ex });
      const hd = new B3.Group(); hd.position.set(0, SEAT_BACK_H + 0.055, -0.004); backPivot.add(hd);
      this.mk(hid, 'head', st.headrest, { parent: hd, control: 'headrest_' + i, dir: [0, 1, -0.3], dist: 0.4, nameEs: nm('Cabecera'), hint: 'Clic: subir/bajar cabecera', explode: [side * 0.12, 0.45, -0.1] });
      const o = { i, side, root, slide, backPivot, hd };
      o.slideA = this.anim(10, (v) => { slide.position.z = v; }, this.state.seats[i].slide); o.recA = this.anim(10, (v) => { backPivot.rotation.x = -v; }, this.state.seats[i].recline); o.headA = this.anim(10, (v) => { hd.position.y = SEAT_BACK_H + 0.055 + v * 0.045; }, 0);
      this.seats.push(o);
      let acc = 0;
      this.ctl('seat_cushion_' + i, nm('Asiento'), 'Arrastra adelante/atras para deslizar', { down: () => { }, drag: (c) => { const s = this.state.seats[i]; s.slide = clamp(s.slide - c.dy * 0.0016, -0.08, 0.10); o.slideA.to(s.slide); } });
      const recl = (c) => { const s = this.state.seats[i]; s.recline = clamp(s.recline + c.dy * 0.004, 0.14, 0.78); o.recA.to(s.recline); };
      this.ctl('seat_back_' + i, nm('Respaldo'), 'Arrastra arriba/abajo para reclinar', { down: () => { }, drag: recl });
      this.ctl('seat_lever_' + i, nm('Palanca de reclinado'), 'Arrastra para reclinar', { down: () => { }, drag: recl });
      this.ctl('headrest_' + i, nm('Cabecera'), 'Clic: sube/baja', { down: () => { const s = this.state.seats[i]; s.head = s.head >= 1 ? 0 : s.head + 0.5; o.headA.to(s.head); } });
    });
  }

  // ---- botonera de puerta (en los grupos pivote para que se muevan con la puerta)
  _buildDoorSwitches() {
    const M = this.M, I = this.I, A = this.A, D = IL.doorSw;
    [['L', 1, 'doorL'], ['R', -1, 'doorR']].forEach(([S, s, role]) => {
      const grp = this._grp(role) || this.sys, ax = this._grp(role) ? this._axis(this._grp(role)) : V(0, 0, 0), loc = (x, y, z) => [x - ax.x, y - ax.y, z - ax.z];
      const sw = P2.buildDoorSwitches(M, I, s), id = 'door_sw_' + S, rot = [0, -s * PI / 2, 0];
      const pose = (lx, ly, lz) => { const o = new B3.Object3D(); o.rotation.set(...rot); o.updateMatrixWorld(true); const v = V(lx, ly, lz).applyEuler(o.rotation); return [s * D.x + v.x, D.y + v.y, D.z + v.z]; };
      const base = { parent: grp, dir: [-s, 0, 0], dist: 0.15, explode: [-s * 0.15, 0, 0] };
      this.mk(id, 'plate', sw.plate, { ...base, pos: loc(...pose(0, 0, 0)), rot, nameEs: 'Placa de interruptores' });
      const xs = s > 0 ? [0.055, 0.020, -0.012, -0.045] : [-0.055, -0.020, 0.012, 0.045];
      const place = (key, geo, lx, ly, ctlId, nm, hint, lz = 0) => this.mk(id, key, geo, { ...base, pos: loc(...pose(lx, ly, lz)), rot, control: ctlId, nameEs: nm, hint });
      const wL = place('rockL', sw.rockL, s > 0 ? -0.045 : 0.045, 0.0, 'win_L', 'Interruptor de vidrio del conductor', 'Mitad superior: subir. Inferior: bajar. Toque corto = automatico');
      const wR = place('rockR', sw.rockR, s > 0 ? -0.020 : 0.020, 0.0, 'win_R', 'Interruptor de vidrio del copiloto', 'Mitad superior: subir. Inferior: bajar. Toque corto = automatico');
      const LZ = 0.0075;   // el boton del seguro se construye centrado en z=0: se apoya sobre la cara superior de la placa (z~0.0072)
      const lk = place('lock', sw.lock.cap, s > 0 ? 0.015 : -0.015, 0.0, 'lock', 'Seguro de puertas', 'Clic: poner/quitar seguro', LZ);
      this.mk(id, 'lockbase', sw.lock.base, { ...base, pos: loc(...pose(s > 0 ? 0.015 : -0.015, 0.0, LZ)), rot });
      const mp = place('mpad', sw.mirrorPad, s > 0 ? 0.050 : -0.050, 0.0, 'mir_sel', 'Selector de espejo', 'Clic: alterna espejo izquierdo/derecho');
      const md = place('mdot', sw.mirrorDot, s > 0 ? 0.050 : -0.050, 0.0, 'mir_joy', 'Joystick de espejo', 'Arrastra para inclinar el espejo exterior');
      const win = (k) => { const wn = k === 'L' ? 'btn-win-l' : 'btn-win-r'; return wn; };
      const rocker = (mesh, key) => { const m = mesh; const a = this.anim(25, (v) => { m.rotation.set(rot[0], rot[1], 0); m.rotateX(0.28 * v); }, 0);
        return this.ctl(mesh.userData.controlId, mesh.userData.nameEs, mesh.userData.hint, { down: (c) => { const up = (c.local ? c.local.y : 0) > 0, B = A.body; this._rock = { key, up, t: this.t }; B.windowCmd(key, up ? 'up' : 'down'); a.to(up ? -1 : 1); }, up: () => { const r = this._rock; a.to(0); if (!r) return; const B = A.body, dur = this.t - r.t; if (dur < 0.28) B.windowCmd(r.key, r.up ? 'express-up' : 'express-down'); else B.windowCmd(r.key, 'stop'); this._rock = null; } }); };
      rocker(wL, 'L'); rocker(wR, 'R');
      const lka = this.push(lk, V(...pose(0, 0, -1)).sub(V(...pose(0, 0, 0))), 0.002);
      this.ctl('lock', 'Seguro de puertas', 'Clic: poner/quitar seguro', { down: () => { const B = A.body; this.state.lock = !this.state.lock; B.setLock(this.state.lock); lka.to(1); notify(this.state.lock ? 'Puertas con seguro' : 'Seguro quitado', 'ok'); }, up: () => lka.to(0) });
      this.ctl('mir_sel', 'Selector de espejo', 'Clic: izquierdo/derecho', { down: () => { this.state.mirrorSel = this.state.mirrorSel === 'L' ? 'R' : 'L'; notify('Ajuste del espejo: ' + (this.state.mirrorSel === 'L' ? 'IZQUIERDO' : 'DERECHO'), 'info'); } });
      this.ctl('mir_joy', 'Joystick de espejo', 'Arrastra para inclinar', { down: () => { }, drag: (c) => { const a = this.state.mirrorAdj[this.state.mirrorSel]; a[0] = clamp(a[0] + c.dx * 0.004, -0.25, 0.25); a[1] = clamp(a[1] + c.dy * 0.004, -0.25, 0.25); md.rotation.set(rot[0] + a[1] * 0.6, rot[1] + a[0] * 0.6, 0); this._applyMirrors(); } });
    });
    // cristales de espejos exteriores (se inclinan con el joystick): placa fina junto a la cara del espejo del GLB
    this._buildSideMirrorGlass();
  }
  _buildSideMirrorGlass() {
    const I = this.I;
    this.sideMirrors = [];
    [['L', 1, 'doorL', [0.935, 1.062, 0.282]], ['R', -1, 'doorR', [-0.935, 1.062, 0.282]]].forEach(([S, s, role, p]) => {
      const grp = this._grp(role) || this.sys, ax = this._grp(role) ? this._axis(this._grp(role)) : V(0, 0, 0);
      const g = new B3.PlaneGeometry(0.115, 0.075); g.rotateY(PI); // cara hacia -Z
      const m = this.mk('door_sw_' + S, 'mirrorGlass', g, { parent: grp, pos: [p[0] - ax.x, p[1] - ax.y, p[2] - ax.z], mat: I.mirrorGlass, nameEs: 'Cristal del espejo exterior', dir: [s, 0, 0], dist: 0.2, shadow: false });
      m.castShadow = false; this.sideMirrors.push({ S, m, base: m.rotation.clone() });
    });
  }
  _applyMirrors() { this.sideMirrors.forEach((o) => { const a = this.state.mirrorAdj[o.S]; o.m.rotation.set(o.base.x + a[1], o.base.y + a[0], 0); }); }

  // ---- espejo retrovisor interior
  _buildMirror() {
    const M = this.M, I = this.I, rm = P1.buildRearMirror(M, I), g = new B3.Group(); g.position.set(...IL.mirror); this.sys.add(g); this.mirrorG = g;
    const ex = [0, 0.1, 0.15], base = { dir: [0, -0.3, -1], dist: 0.2, explode: ex };
    this.mk('mirror_rear', 'mount', rm.mount, { ...base, parent: g });
    // la cabeza gira sobre la rotula (a -34 mm bajo el boton de montaje)
    const head = new B3.Group(); head.position.set(0, -0.034, 0); g.add(head); this.mirrorHead = head;
    this.mk('mirror_rear', 'head', rm.head, { ...base, parent: head, pos: [0, 0.034, 0], control: 'rear_mirror', nameEs: 'Espejo retrovisor interior', hint: 'Arrastra para inclinar. Clic: atenuacion automatica' });
    const gl = this.mk('mirror_rear', 'glass', rm.glass, { ...base, parent: head, pos: [0, 0.034, 0], mat: rm.glassMat, control: 'rear_mirror' }); gl.castShadow = false; this.mirrorGlass = gl;
    this.mirrorMat = gl.material; this._mirrorBase = gl.material.color.clone(); this._mirrorDim = 0;
    this.ctl('rear_mirror', 'Espejo retrovisor', 'Arrastra: inclinar. Clic: atenuacion automatica', { down: () => { }, drag: (c) => { const t = this.state.mirrorTilt; t[0] = clamp(t[0] + c.dx * 0.004, -0.3, 0.3); t[1] = clamp(t[1] + c.dy * 0.004, -0.3, 0.3); head.rotation.set(t[1], t[0], 0); }, up: (c) => { if (c.moved < 3) { this.state.autoDim = !this.state.autoDim; notify('Atenuacion automatica: ' + (this.state.autoDim ? 'ON' : 'OFF'), 'info'); } } });
  }

  // ---- tablero de instrumentos (canvas en vivo)
  _buildCluster() {
    const M = this.M, I = this.I, W = 1024, H = 320, cv = canvasTexture(W, H, (c) => drawCluster(c, W, H, {}, { t: 0 }), { anisotropy: 4 }); this.clusterCv = cv;
    const mat = new B3.MeshBasicMaterial({ map: cv.texture, toneMapped: false }), tilt = 0.18, pos = IL.cluster;
    const g = new B3.PlaneGeometry(0.36, 0.1125);
    this.clusterMesh = this.mk('cluster3d', 'face', g, { pos, rot: [tilt, PI, 0], mat, dir: [0, 0, -1], dist: 0.2, nameEs: 'Tablero de instrumentos', control: 'cluster', hint: 'Clic: cambia unidades km/h - mph', explode: [0, 0.12, -0.2], shadow: false });
    this.clusterMesh.castShadow = false;
    const fr = G.extrude((() => { const s = P1.rrectPath(0.378, 0.131, 0.02); const sh = new B3.Shape(s.getPoints(10)); sh.holes.push(P1.rrectPath(0.362, 0.1145, 0.012)); return sh; })(), 0.012, { curveSegments: 3 });
    this.mk('cluster3d', 'bezel', { geometry: fr, materials: [I.piano] }, { pos: [pos[0], pos[1], pos[2] - 0.0005], rot: [tilt, PI, 0], dir: [0, 0, -1], dist: 0.2, explode: [0, 0.12, -0.2], nameEs: 'Visera del tablero' });
    this.ctl('cluster', 'Tablero de instrumentos', 'Clic: km/h <-> mph', { down: () => this.toggleUnits() });
  }

  // ------------------------------------------------------------ interaccion (el visor llama estos metodos)
  controlOf(obj) { const id = obj && obj.userData && (obj.userData.controlId || obj.userData.control); return id ? this.controls.get(id) || null : null; }
  /** devuelve true si captura el puntero (el visor debe desactivar OrbitControls mientras tanto) */
  pointerDown(hit, ev) {
    if (this.workshop || !hit) return false; const c = this.controlOf(hit.object); if (!c || !c.down && !c.drag && !c.up) return false;
    if (this.graph.removed.has(hit.object.userData.partId)) return false;
    const local = hit.object.worldToLocal(hit.point.clone()); this.active = { c, mesh: hit.object, x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, moved: 0, t0: this.t };
    c.down && c.down({ mesh: hit.object, uv: hit.uv, point: hit.point, local, ev, moved: 0, dx: 0, dy: 0 }); return true;
  }
  pointerMove(ev) {
    const a = this.active; if (!a) return false; const dx = ev.clientX - a.lx, dy = ev.clientY - a.ly; a.lx = ev.clientX; a.ly = ev.clientY; a.moved = Math.hypot(ev.clientX - a.x, ev.clientY - a.y);
    a.c.drag && a.c.drag({ mesh: a.mesh, dx, dy, moved: a.moved, ev }); return true;
  }
  pointerUp(ev) { const a = this.active; if (!a) return false; this.active = null; a.c.up && a.c.up({ mesh: a.mesh, moved: a.moved, ev, dur: this.t - a.t0 }); return true; }
  wheel(hit, deltaY) { if (this.workshop || !hit) return false; const c = this.controlOf(hit.object); if (!c || !c.wheel) return false; c.wheel({ mesh: hit.object, dy: deltaY }); return true; }
  hint(hit) { const c = hit && this.controlOf(hit.object); return c ? `${c.nameEs} - ${c.hint || ''}` : null; }

  // ------------------------------------------------------------ desmontaje
  canRemove(id) { return this.graph.canRemove(id); }
  remove(id) { const r = this.graph.remove(id); if (!r.ok) { notify(`Bloqueo mecanico: para quitar [${INTERIOR_DEFS[id].name}] primero desmonta: ${r.blockers.map((b) => INTERIOR_DEFS[b].name).join(', ')}`, 'warn'); return r; } this._slide(id, false); this.stack.push(id); return r; }
  install(id) { const r = this.graph.install(id); if (!r.ok) { notify(`No se puede instalar [${INTERIOR_DEFS[id].name}]: ${r.reason}`, 'warn'); return r; } this._slide(id, true); const i = this.stack.lastIndexOf(id); if (i >= 0) this.stack.splice(i, 1); return r; }
  toggleMesh(mesh) { const id = mesh.userData.partId, d = INTERIOR_DEFS[id]; if (!d) return false; if (this.graph.removed.has(id)) { const r = this.install(id); if (r.ok) notify(`${d.name} instalado`, 'ok'); } else { const r = this.remove(id); if (r.ok) notify(`${d.name} retirado`, 'ok'); } return true; }
  undoLast() { const id = this.stack[this.stack.length - 1]; return id ? this.install(id).ok : false; }
  reinstallAll() { const pend = [...this.graph.removed]; let guard = 0; while (pend.length && guard++ < 60) for (let i = pend.length - 1; i >= 0; i--) { const id = pend[i]; if (this.graph.install(id).ok) { pend.splice(i, 1); this._reset(id); } } this.stack.length = 0; }
  _reset(id) { (this.meshById[id] || []).forEach((m) => { m.visible = true; m.userData.removed = false; m.position.copy(m.userData.basePos).add(this.exOff(m)); }); this.slides = this.slides.filter((s) => s.m.userData.partId !== id); }
  _slide(id, installing) { (this.meshById[id] || []).forEach((m) => { const u = m.userData; m.visible = true; if (!installing) u.removed = true; this.slides.push({ m, t: 0, dur: 0.42, dir: u.removeDir, dist: u.removeDist, install: installing }); }); }
  effects() {
    const R = this.graph.removed; return { pedalAccelMissing: R.has('pedal_accel'), pedalBrakeMissing: R.has('pedal_brake'), steeringMissing: R.has('steering_wheel'), shifterMissing: R.has('shifter'), clusterMissing: R.has('cluster3d'), screenMissing: R.has('mylink'),
      seatMissing: [R.has('seat_L'), R.has('seat_R')], removed: R.size, removedMass_kg: [...R].reduce((s, k) => s + (INTERIOR_DEFS[k].mass || 0), 0) };
  }
  /** entradas efectivas: aplica crucero y piezas faltantes sin tocar los deslizadores del usuario */
  filterInputs(inp, dt = 0.016) {
    const o = { ...inp }, A = this.A, v = A.vehicle, B = A.body; if (!v) return o;
    const cc = this.cruise.update(dt, Math.abs(v.s.vx) * 3.6, o.brake || 0, B ? B.lever : 'D'); if (cc > 0) o.throttle = Math.max(o.throttle || 0, cc);
    const R = this.graph.removed; if (R.has('pedal_accel')) o.throttle = 0; if (R.has('pedal_brake')) o.brake = 0; if (R.has('steering_wheel')) o.steer = 0;
    this.eff = o; return o;
  }

  // ------------------------------------------------------------ cuadro a cuadro
  setHud(h) { this.hud = h; }
  update(dt) {
    const A = this.A, B = A.body, v = A.vehicle, R = this.graph.removed; this.t += dt;
    if (!B || !v) return;
    // palanca / placa PRND
    const gi = 'PRND'.indexOf(B.lever); this.leverA.to([0.30, 0.10, -0.10, -0.30][Math.max(0, gi)] + (this.state.shiftRefuse > 0 ? 0.05 * Math.sin(this.t * 60) : 0));
    if (this.state.shiftRefuse > 0) this.state.shiftRefuse -= dt;
    if (this._gearShown !== B.lever) this._gearDraw(B.lever);
    // anillos / led
    const hv = B.hvac; this.vents[0].ringA.to(((hv.setpointC - 23) / 7) * 2.2); this.vents[1].ringA.to((hv.fan / 7 - 0.5) * 4.4);
    this.epbA.to(A.inputs.handbrake ? 1 : 0); this.epbLed.material.color.setHex(A.inputs.handbrake ? 0xff2a1a : 0x300808); this.stabLed.material.color.setHex(!v.tcsEnabled ? 0xffb000 : 0x3a2204);
    // pedales / crucero visual
    const eff = this.eff || A.inputs; this.pedA.rotation.x = clamp(eff.throttle || 0, 0, 1) * 0.30; this.pedB.rotation.x = -clamp(eff.brake || 0, 0, 1) * 0.28;
    if (this._pedalHold) { this._pedalHoldT += dt; this._setInput(this._pedalHold, clamp(this._pedalHoldT * (this._pedalHold === 'throttle' ? 2.2 : 4.5), 0, 1)); }
    // palancas de columna reflejan el estado
    this.stalk_LA.to(B.sw.high ? 0.0 : (B.sw.turn === 1 ? 0.14 : B.sw.turn === -1 ? -0.14 : 0)); this.stalk_RA.to([0, 0.08, -0.08, -0.16][this.state.wiper]);
    // direccional con autocancelacion (volante pasa 70 grados y regresa a menos de 25)
    if (B.sw.turn !== 0) { this._turnMax = Math.max(this._turnMax || 0, Math.abs(B.steerWheelDeg)); if (this._turnMax > 70 && Math.abs(B.steerWheelDeg) < 25 && this.t - (this._turnStart || 0) > 1) { const b = document.getElementById?.(B.sw.turn < 0 ? 'btn-turn-l' : 'btn-turn-r'); if (b) b.click(); else B.sw.turn = 0; } }
    // asientos ocultos si se retiraron
    // espejo: atenuacion automatica por luz ambiente
    const night = (B.ambientLux ?? 20000) < 800 && this.state.autoDim, glare = night && (B.lights?.highBeam || false); const d = this.state.autoDim ? (night ? 0.55 : 0) : 0; this._mirrorDim += (d - this._mirrorDim) * Math.min(1, dt * 3); this.mirrorMat.color.copy(this._mirrorBase).multiplyScalar(1 - this._mirrorDim);
    // pantallas
    this.audio.setPower(!R.has('mylink') && !A.electricDead); this.screen.update(dt); this._scrT = (this._scrT || 0) + dt; this._clT = (this._clT || 0) + dt;
    if (!R.has('mylink') && (this.screen.dirty || this._scrT > (this.screen.s.page === 'audio' ? 0.07 : 0.25))) { this._scrT = 0; this.screen.draw(this.screenCv.ctx); this.screenCv.texture.needsUpdate = true; }
    if (!R.has('cluster3d') && this._clT > 0.05) { this._clT = 0; drawCluster(this.clusterCv.ctx, 1024, 320, this.hud || {}, { t: this.t }); this.clusterCv.texture.needsUpdate = true; }
    // animaciones suaves
    for (const a of this.anims) { const e = a.tgt - a.cur; if (Math.abs(e) > 1e-5) { a.cur += e * (1 - Math.exp(-dt * a.rate)); a.apply(a.cur); } }
    // deslizamientos de montaje / desmontaje
    for (let i = this.slides.length - 1; i >= 0; i--) {
      const s = this.slides[i]; s.t += dt; const k = clamp(s.t / s.dur, 0, 1), e = k * k * (3 - 2 * k), f = s.install ? 1 - e : e, u = s.m.userData, b = u.basePos, off = f * s.dist;
      s.m.position.set(b.x + (u.explodeVector.x) * (A.explosionRatio || 0) + s.dir[0] * off, b.y + u.explodeVector.y * (A.explosionRatio || 0) + s.dir[1] * off, b.z + u.explodeVector.z * (A.explosionRatio || 0) + s.dir[2] * off);
      if (k >= 1) { if (!s.install) s.m.visible = false; else { u.removed = false; s.m.position.copy(b).add(this.exOff(s.m)); } this.slides.splice(i, 1); }
    }
  }
}
const SEAT_BACK_H = P2.SEAT.backH;

// ------------------------------------------------------------------ mascaras del GLB (se retira lo que reemplazan las piezas procedurales)
const GLB_TARGETS = [
  // [x, y, z, tol, nombre]  (componentes unidos, centros medidos con el analisis de componentes del GLB)
  [0.413, 0.697, -0.168, 0.03, 'asiento conductor'], [-0.424, 0.697, -0.168, 0.03, 'asiento copiloto'],
  [0.411, 1.115, -0.494, 0.03, 'cabecera conductor'], [-0.422, 1.115, -0.494, 0.03, 'cabecera copiloto'],
  [-0.005, 0.714, 0.288, 0.02, 'palanca de cambios'], [-0.001, 0.653, 0.186, 0.03, 'panel de consola'],
  [0, 1.209, 0.232, 0.02, 'espejo retrovisor'], [-0.001, 1.225, 0.26, 0.02, 'base de espejo'], [0, 1.213, 0.26, 0.02, 'sensor de espejo'],
  [-0.066, 0.701, 0.384, 0.02, 'rejilla central izq.'], [0.068, 0.701, 0.376, 0.02, 'rejilla central der.'], [0.633, 0.897, 0.42, 0.02, 'rejilla lateral'], [-0.615, 0.875, 0.419, 0.02, 'rejilla lateral'],
];
/** Aplica las mascaras; devuelve cuantos triangulos se retiraron. Seguro de llamar una sola vez tras cargar el GLB. */
export function maskGlbInterior(A) {
  let n = 0; const sel = (m) => /chassis_details/i.test(m.name) && !m.userData.parts3d;
  A.meshes.filter(sel).forEach((mesh) => { n += maskGlbComponents(mesh, (c) => GLB_TARGETS.some((t) => Math.hypot(c.center[0] - t[0], c.center[1] - t[1], c.center[2] - t[2]) < t[3] && c.tris < 1200)).removed; });
  // botoneras de puerta del GLB (placa con interruptores en cada puerta)
  A.meshes.filter((m) => /detach_door_[lr]_50_details_lod2_uv1/i.test(m.name)).forEach((mesh) => { n += maskGlbComponents(mesh, (c) => Math.abs(Math.abs(c.center[0]) - 0.70) < 0.04 && Math.abs(c.center[1] - 0.83) < 0.04 && Math.abs(c.center[2] - 0.31) < 0.05 && c.tris < 1500).removed; });
  // dibujos HORNEADOS en el atlas (pantalla MyLink vieja, balancines y bolsillo de puerta): se REPINTAN a plastico liso (sin dejar agujeros)
  // y los sustituyen piezas procedurales nitidas
  A.meshes.filter((m) => /chassis_details/i.test(m.name) && !m.userData.parts3d).forEach((mesh) => { n += retexGlbUV(mesh, [650, 205, 800, 305], [[-0.15, 0.72, 0.20], [0.15, 0.96, 0.43]]); });
  A.meshes.filter((m) => /detach_door_[lr]_50_details_lod2_uv1/i.test(m.name)).forEach((mesh) => {
    n += retexGlbUV(mesh, [[950, 640, 1010, 680], [1000, 225, 1024, 295]], [[0.66, 0.60, 0.10], [0.75, 0.83, 0.47]]);
    n += retexGlbUV(mesh, [[950, 640, 1010, 680], [1000, 225, 1024, 295]], [[-0.75, 0.60, 0.10], [-0.66, 0.83, 0.47]]);
  });
  // volante del GLB completo (el propio cubre aro, brazos y botones)
  A.meshes.filter((m) => /steering_wheel/i.test(m.name) && !m.userData.parts3d).forEach((m) => { m.visible = false; m.userData.hiddenByInterior = true; n += 1; });
  return n;
}
