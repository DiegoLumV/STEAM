// =====================================================================================
// camaro_body.mjs - Carroceria, luces, electrico, clima, dano y carga del Camaro
// Logica pura (sin 3D): produce angulos/estados que tu capa grafica aplica a las piezas.
// Los valores marcados EST son estimaciones de ingenieria (no vienen del manual).
// =====================================================================================
import { clamp, lerp, smoothstep, G, mulberry32, gaussian, isImpactDeformationSuppressed } from './camaro_physics.mjs';

export const EST = {
  door: { maxAngle_rad: 1.15, openSpeed: 3.2, closeSpeed: 4.0 },        // EST
  hood: { maxAngle_rad: 0.9 }, trunk: { maxAngle_rad: 1.0 },            // EST
  window: { travel_s: 3.2, indexDrop: 0.05 },                           // EST
  steering: { lockToLockTurns: 2.5 },                                   // EST
  battery: { capacity_Ah: 60, restV: 12.65 },                           // EST
  alternator: { maxA: 150, setV: 14.2, eff: 0.62 },                     // EST
  loadsW: { lowBeam: 110, highBeam: 130, drl: 20, parking: 25, brake: 40, turn: 45, reverse: 40, plate: 10, fanPerLevel: 22, baseECU: 180, dome: 10 },  // EST
  cabin: { C_JK: 60000, UA_WK: 85, acMaxW: 4200, acCOP: 2.0, heaterUA: 180 },   // EST
};

// ---------------- puertas, cofre, cajuela, vidrios, luces, volante, palanca ----------------
export class BodySystems {
  constructor(vehicle, opts = {}) {
    this.v = vehicle;
    this.hinge = opts.hinges ?? null;           // hinges.json (pivotes y ejes) si lo cargas
    const d = () => ({ angle: 0, target: 0, locked: false, jammed: false });
    this.doors = { L: d(), R: d() };
    this.hood = { angle: 0, target: 0, latched: true };
    this.trunk = { angle: 0, target: 0, latched: true };
    this.win = { L: { pos: 0, cmd: 0, express: false, state: 'ok' }, R: { pos: 0, cmd: 0, express: false, state: 'ok' } };
    this.sw = { headlamp: 'AUTO', high: false, turn: 0, hazard: false, fog: false, dome: false };
    this.ambientLux = 20000; this.t = 0; this.blink = false; this.lights = {};
    this.steerWheelDeg = 0; this.lever = 'D';
    this.elec = new Electrical(vehicle, this);
    this.hvac = new HVAC(vehicle, this);
    this.obstacle = { L: false, R: false };
  }
  // ---- acciones del jugador ----
  setLock(locked) { for (const k of ['L', 'R']) this.doors[k].locked = locked; }
  doorHandle(k) {
    const d = this.doors[k];
    if (d.locked || d.jammed) return false;
    d.target = d.target > 0.01 ? 0 : EST.door.maxAngle_rad; return true;
  }
  hoodRelease() { this.hood.latched = false; this.hood.target = this.hood.target > 0 ? 0 : EST.hood.maxAngle_rad; }
  trunkRelease() { this.trunk.latched = false; this.trunk.target = this.trunk.target > 0 ? 0 : EST.trunk.maxAngle_rad; }
  windowCmd(k, cmd) {   // 'up' | 'down' | 'express-up' | 'express-down' | 'stop'
    const w = this.win[k]; if (w.state === 'shattered') return;
    w.express = cmd.startsWith('express'); w.cmd = cmd.endsWith('up') ? -1 : cmd.endsWith('down') ? 1 : 0;
  }
  shift(lever) {   // regla de juego: salir de P exige freno si el coche esta parado
    if (this.lever === 'P' && lever !== 'P' && (this.v._lastBrake ?? 0) < 0.2 && Math.abs(this.v.s.vx) < 0.5) return false;
    this.lever = lever; return true;
  }
  update(dt, input = {}) {
    const v = this.v; this.t += dt;
    this.v._lastBrake = input.brake ?? 0;
    // puertas/cofre/cajuela: angulo con velocidad limitada
    const mov = (o, sp) => { const e = o.target - o.angle; o.angle += clamp(e, -sp * dt, sp * dt); };
    for (const k of ['L', 'R']) {
      const d = this.doors[k], wasClosed = d.angle < 0.01;
      mov(d, d.target > d.angle ? EST.door.openSpeed : EST.door.closeSpeed);
      if (wasClosed && d.angle >= 0.01 && this.win[k].state === 'ok') this.win[k].pos = Math.min(1, this.win[k].pos + EST.window.indexDrop);   // auto-index
      if (d.angle > 0.2 && Math.abs(v.s.vx) * 3.6 > 10) d.target = 0;                                     // la puerta se cierra sola por inercia/aire
    }
    mov(this.hood, 1.6); mov(this.trunk, 1.8);
    // vidrios con deteccion de obstaculo
    for (const k of ['L', 'R']) {
      const w = this.win[k]; if (w.state === 'shattered') { w.pos = 1; continue; }
      if (w.cmd !== 0) {
        w.pos = clamp(w.pos + (w.cmd * dt) / EST.window.travel_s, 0, 1);
        if (w.cmd < 0 && this.obstacle[k]) { w.cmd = 1; w.express = false; w.reversing = w.pos; }
        if (w.reversing !== undefined && w.pos >= Math.min(1, w.reversing + 0.2)) { w.cmd = 0; delete w.reversing; }
        if ((w.cmd < 0 && w.pos <= 0) || (w.cmd > 0 && w.pos >= 1)) w.cmd = 0;
      }
    }
    // volante y palanca
    const steerNorm = v.s.delta / v.p.maxRoadWheelAngle_rad;
    this.steerWheelDeg = steerNorm * (EST.steering.lockToLockTurns / 2) * 360;
    // luces
    const night = this.ambientLux < 800;
    const hl = this.sw.headlamp, engineOn = v.engine.running;
    const lowBeam = engineOn && (hl === 'ON' || (hl === 'AUTO' && night));
    const park = hl !== 'OFF' && (hl === 'PARK' || lowBeam || (hl === 'AUTO' && night));
    this.blink = Math.floor(this.t / (60 / 90 / 2)) % 2 === 0;       // ~90 destellos/min
    const turnL = (this.sw.turn < 0 || this.sw.hazard) && this.blink, turnR = (this.sw.turn > 0 || this.sw.hazard) && this.blink;
    this.lights = {
      lowBeam, highBeam: lowBeam && this.sw.high, parking: park, drl: engineOn && !lowBeam && this.lever !== 'P',
      brake: (input.brake ?? 0) > 0.03, reverse: this.lever === 'R' && engineOn, turnL, turnR,
      hazard: this.sw.hazard, plate: park, dome: this.sw.dome || this.doors.L.angle > 0.01 || this.doors.R.angle > 0.01,
    };
    this.elec.update(dt, input); this.hvac.update(dt);
    v.extraLoad_W = this.elec.mechanicalLoad_W + this.hvac.mechanicalLoad_W;
  }
  /** Estado listo para la capa 3D: angulos en rad con signo de apertura positivo */
  pose() {
    return { doorL: this.doors.L.angle, doorR: this.doors.R.angle, hood: this.hood.angle, trunk: this.trunk.angle,
             windowL: this.win.L.pos, windowR: this.win.R.pos, steeringWheel_deg: this.steerWheelDeg, lever: this.lever, lights: this.lights };
  }
}

// ---------------- electrico: bateria + alternador ----------------
export class Electrical {
  constructor(v, body) { this.v = v; this.body = body; this.soc = 0.9; this.voltage = EST.battery.restV; this.loadA = 0; this.mechanicalLoad_W = 0; this.altFault = false; }
  update(dt, input) {
    const b = this.body, L = b.lights, W = EST.loadsW, v = this.v, E = v.engine;
    let P = W.baseECU * (E.running ? 1 : 0.1) + (L.lowBeam ? W.lowBeam : 0) + (L.highBeam ? W.highBeam : 0) + (L.drl ? W.drl : 0) + (L.parking ? W.parking : 0)
          + (L.brake ? W.brake : 0) + ((L.turnL || L.turnR) ? W.turn : 0) + (L.reverse ? W.reverse : 0) + (L.plate ? W.plate : 0) + (L.dome ? W.dome : 0) + b.hvac.fan * W.fanPerLevel;
    this.loadA = P / Math.max(this.voltage, 9);
    let altA = 0;
    if (E.running && !this.altFault && E.rpm() > 500) altA = Math.min(EST.alternator.maxA, this.loadA + Math.max(0, (0.98 - this.soc)) * 60);
    const netA = altA - this.loadA;
    this.soc = clamp(this.soc + (netA * dt) / (EST.battery.capacity_Ah * 3600), 0, 1);
    const rest = lerp(11.6, EST.battery.restV, smoothstep(0.05, 0.9, this.soc));
    this.voltage = altA > 0 ? EST.alternator.setV - 0.003 * Math.max(0, this.loadA - altA) * 10 : rest - 0.004 * this.loadA;
    this.mechanicalLoad_W = altA > 0 ? Math.max(0, (altA - 25) * this.voltage / EST.alternator.eff) : 0;   // la parte base ya esta en el torque neto
  }
}

// ---------------- clima: cabina, A/C (carga al motor) y calefaccion ----------------
export class HVAC {
  constructor(v, body) { this.v = v; this.body = body; this.cabinC = v.env.ambientC; this.setpointC = 22; this.fan = 0; this.ac = false; this.recirc = false; this.solarW = 400; this.mechanicalLoad_W = 0; this.compressorOn = false; }
  update(dt) {
    const v = this.v, E = v.engine, amb = v.env.ambientC;
    const open = (this.body.doors.L.angle + this.body.doors.R.angle) > 0.05 ? 3 : 1;
    let Q = this.solarW + EST.cabin.UA_WK * open * (amb - this.cabinC);
    this.compressorOn = this.ac && this.fan > 0 && E.running && this.cabinC > this.setpointC - 1;
    let acQ = 0;
    if (this.compressorOn) acQ = EST.cabin.acMaxW * (this.fan / 7) * (this.recirc ? 1.1 : 1) * clamp((38 - amb) / 20 + 0.5, 0.4, 1);
    let heatQ = 0;
    if (!this.ac && this.fan > 0 && E.tCool > 45 && this.cabinC < this.setpointC) heatQ = EST.cabin.heaterUA * (E.tCool - this.cabinC) * (this.fan / 7);
    this.cabinC += ((Q - acQ + heatQ) / EST.cabin.C_JK) * dt;
    this.mechanicalLoad_W = this.compressorOn ? acQ / EST.cabin.acCOP : 0;
  }
}

// ---------------- dano: deformacion por energia + vidrios ----------------
export const ZONES = {   // K: rigidez de aplastamiento media (N/m), maxDepth (m)  -- EST, calibrado a ~0.6 m a 56 km/h frontal
  front: { K: 8.0e5, maxDepth: 0.75 }, rear: { K: 1.0e6, maxDepth: 0.55 },
  sideL: { K: 1.6e6, maxDepth: 0.28 }, sideR: { K: 1.6e6, maxDepth: 0.28 }, roof: { K: 2.5e6, maxDepth: 0.2 },
};
export const GLASS = {   // energias de impacto puntual (J) -- EST
  windshield: { type: 'laminated', crack: 150, break: 700 },
  rearWindow: { type: 'tempered', crack: Infinity, break: 90 },
  sideL: { type: 'tempered', crack: Infinity, break: 70 }, sideR: { type: 'tempered', crack: Infinity, break: 70 },
};
export class DamageModel {
  constructor(vehicle, body) { this.v = vehicle; this.body = body; this.crush = {}; for (const z in ZONES) this.crush[z] = 0; this.glass = {}; for (const g in GLASS) this.glass[g] = 'intact'; this.coolantLeak_Lps = 0; this.events = []; }
  /** Choque contra un objeto rigido o movil. zone: front|rear|sideL|sideR|roof. Devuelve energia absorbida y profundidad. */
  collide(zone, v_rel_ms, otherMass_kg = Infinity) {
    if (isImpactDeformationSuppressed()) return { Ek_J: 0, depth_m: 0, peakDecel_g: 0, suppressed: true };   // taller / explosionado: sin dano
    const m = this.v.mass, mu = isFinite(otherMass_kg) ? (m * otherMass_kg) / (m + otherMass_kg) : m;
    const Ek = 0.5 * mu * v_rel_ms * v_rel_ms;
    const Z = ZONES[zone], absorbed = Ek * 0.85;                                   // 15% rebota/otros
    const Keff = Z.K * ((this.kScale && this.kScale[zone]) || 1);             // viga/absorbedores retirados: carroceria mas blanda
    const depth = Math.min(Z.maxDepth, Math.sqrt((2 * absorbed) / Keff));
    this.crush[zone] = Math.min(Z.maxDepth, Math.hypot(this.crush[zone], depth));  // acumula
    const peakG = (Keff * depth) / (m * G);
    this.events.push({ zone, Ek, depth, peakG });
    // consecuencias
    if (zone === 'front' && depth > 0.15) { this.coolantLeak_Lps = 0.05 * Math.min(1, depth / 0.4); this.v.engine.health.torqueFactor = Math.max(0.5, 1 - depth * 0.6); }
    if ((zone === 'sideL' || zone === 'sideR') && depth > 0.08) this.body.doors[zone === 'sideL' ? 'L' : 'R'].jammed = true;
    if (zone === 'front' && depth > 0.3) { this.body.hood.latched = true; this.body.hood.angle = Math.max(this.body.hood.angle, 0.12); this.body.hood.target = this.body.hood.angle; }
    // vidrios: reciben una fraccion de la energia como impacto puntual (golpe/vibracion/escombros)
    const gE = Ek * 0.0012;
    const hit = { front: ['windshield'], rear: ['rearWindow'], sideL: ['sideL'], sideR: ['sideR'], roof: ['windshield', 'rearWindow'] }[zone] || [];
    for (const g of hit) this.impactGlass(g, gE);
    return { Ek_J: Ek, depth_m: depth, peakDecel_g: peakG };
  }
  /** Impacto puntual en un vidrio con energia E (J): piedra, golpe, etc. */
  impactGlass(g, E_J) {
    const G_ = GLASS[g];
    if (!G_) return 'intact';
    const st = this.glass[g];
    if (st === 'shattered') return st;
    if (E_J >= G_.break) this.glass[g] = 'shattered';
    else if (E_J >= G_.crack && G_.type === 'laminated') this.glass[g] = 'cracked';
    if (this.glass[g] === 'shattered' && (g === 'sideL' || g === 'sideR')) { const k = g === 'sideL' ? 'L' : 'R'; this.body.win[k].state = 'shattered'; this.body.win[k].pos = 1; }
    return this.glass[g];
  }
  update(dt) {   // fuga de refrigerante: el motor se sobrecalienta
    if (this.coolantLeak_Lps > 0) { this.coolantFraction = Math.max(0, (this.coolantFraction ?? 1) - this.coolantLeak_Lps * dt / 8.8); if (this.coolantFraction < 0.5) this.v.engine.health.torqueFactor = Math.min(this.v.engine.health.torqueFactor, 0.8); }
  }
}
/** Deforma una malla: desplaza los vertices cercanos al punto de impacto (para visualizar la abolladura). */
export function deformPositions(positions, center, dir, depth, radius, seed = 1) {
  const rng = mulberry32(seed), n = Math.hypot(...dir), d = dir.map((x) => x / n);
  let moved = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dx = positions[i] - center[0], dy = positions[i + 1] - center[1], dz = positions[i + 2] - center[2], r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > 4 * radius * radius) continue;
    const w = Math.exp(-r2 / (2 * (radius / 1.8) ** 2)), k = depth * w * (1 + 0.12 * gaussian(rng));
    positions[i] += d[0] * k; positions[i + 1] += d[1] * k; positions[i + 2] += d[2] * k; moved++;
  }
  return moved;
}

// ---------------- carga / pasajeros: cambia masa, CG y distribucion de peso ----------------
export const CARGO_SLOTS = { driver: { x: 1.35, z: 0.62 }, passenger: { x: 1.35, z: 0.62 }, rearSeat: { x: 2.15, z: 0.6 }, trunk: { x: 3.2, z: 0.75 }, roofRack: { x: 1.6, z: 1.5 } };   // EST: x = distancia desde el eje delantero hacia atras (m)
export function applyLoads(vehicle, loads /* [{slot, kg}] */) {
  const p = vehicle.p, base = vehicle._base ??= { curb: p.curbMass_kg, a: p.a, h: p.cgHeight_m, Iz: p.yawInertia_kgm2, payload: 0 };
  let mc = 0, xm = 0, zm = 0;
  for (const { slot, kg } of loads) { const s = CARGO_SLOTS[slot]; if (s) { mc += kg; xm += kg * s.x; zm += kg * s.z; } }
  const m0 = base.curb, a0 = base.a;
  const a = (m0 * a0 + xm) / (m0 + mc), h = (m0 * base.h + zm) / (m0 + mc);
  p.a = a; p.b = p.L - a; p.frontWeightFraction = p.b / p.L; p.cgHeight_m = h;
  p.yawInertia_kgm2 = base.Iz + loads.reduce((s, l) => s + (CARGO_SLOTS[l.slot] ? l.kg * (CARGO_SLOTS[l.slot].x - a) ** 2 : 0), 0);
  vehicle.payload_kg = mc;
  return { totalMass: vehicle.mass, frontFraction: p.frontWeightFraction, cgHeight: p.cgHeight_m };
}
