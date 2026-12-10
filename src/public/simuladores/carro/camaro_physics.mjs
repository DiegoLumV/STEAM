// =====================================================================================
// camaro_physics.mjs  -  Fisica del Chevrolet Camaro 2017 para el juego de ensamblaje/desensamblaje
// Sin dependencias. Funciona en Node 18+ y en el navegador (<script type="module">), y se puede
// conectar a Babylon.js leyendo vehicle.s (estado) y vehicle.telemetry().
//
// UNIDADES: SI (m, kg, s, N, N*m, rad, Pa, K/°C). Ejes del cuerpo: x adelante, y izquierda, z arriba.
//
// PROCEDENCIA DE LOS DATOS
//   MANUAL_DATA   -> extraido del manual del propietario 2017 (cada valor lleva su seccion/pagina).
//   ESTIMATES     -> NO esta en el manual: son valores razonables de ingenieria/memoria.
// =====================================================================================

// ---------- utilidades ----------
export const G = 9.80665;
/** Guarda anti-colision en modo taller / vista explosionada: mientras las piezas estan separadas o se trabaja sobre ellas
 *  no debe acumularse dano ni deformarse la malla de la carroceria (las piezas sueltas "chocaban" con el casco). */
let _suppressImpact = false;
export function suppressImpactDeformation(on = true) { _suppressImpact = !!on; return _suppressImpact; }
export const isImpactDeformationSuppressed = () => _suppressImpact;
export const RHO0 = 1.225;
const TWO_PI = Math.PI * 2;
export const rpm2rad = (r) => (r * TWO_PI) / 60;
export const rad2rpm = (w) => (w * 60) / TWO_PI;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export function interp1(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) {
      const [x0, y0] = table[i - 1], [x1, y1] = table[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}
export function mulberry32(seed) {          // RNG determinista (misma semilla = misma partida)
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function gaussian(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TWO_PI * v);
}

// =====================================================================================
// 1) DATOS
// =====================================================================================
/** Valores tomados del manual (Capacities and Specifications pp.351-353, Driving and Operating p.207-208, etc.) */
export const MANUAL_DATA = {
  fuelTank_L: 72.0,                                   // p.352
  wheelNutTorque_Nm: 190,                             // p.352 (140 lb ft)
  caliperBoltTorque_Nm: 200,                          // p.208 (148 lb ft)  [procedimiento de uso en pista]
  rotorScrewTorque_Nm: 9,                             // p.207-208 (80 lb in)
  deflectorScrewTorque_Nm: { tall: 3.3, newControlArm: 5.5 },   // p.208
  coolantCapacity_L: {                                // p.351
    L4_LTG: { noAux: 8.8, aux: 10.26 }, V6_LGX: { noAux: 10.16, aux: 13.72 }, V8_LT1: { noAux: 11.21, aux: 13.21 } },
  oilCapacity_L: {                                    // pp.351-352
    L4_LTG: { noCooler: 4.7, cooler: 5.2 }, V6_LGX: { noCooler: 5.2, cooler: 5.7 }, V8_LT1: { all: 9.5 } },
  rearAxleFluid_L: { auto: 0.5, manual: 1.1 },        // p.352
  sparkPlugGap_mm: {                                  // pp.352-353
    L4_LTG: [0.75, 0.90], V6_LGX: [0.80, 0.90], V8_LT1: [0.95, 1.10] },
  oilViscosity: 'SAE 5W-30 (0W-30 por debajo de -29 °C)',   // seccion Engine Oil
  fuel: { L4_LTG: 'Premium 93 recomendado (87 permitido con menos desempeno)', V6_LGX: 'Regular 87 o mayor' },
  tireSizesPerformance: ['245/40ZR20 95Y (delantera)', '275/35ZR20 98Y (trasera)'],  // Tires, HP/track notes
  rpmWarningZone: 'ver cluster; la transmision limita el rpm en modo manual (seccion Automatic Transmission)',
  wheelbase_mm: 2811,                                 // coincidente con ficha publica
};

/** Valores que NO estan en el manual. Ajustables. */
export const ESTIMATES = {
  vehicle: {
    curbMass_kg: 1500,          // 2.0T con tanque casi lleno: ~1,500 kg (V6 ~1,550, V8 ~1,680)
    frontWeightFraction: 0.53,  // distribucion estatica delantera
    wheelbase_m: 2.811,
    trackFront_m: 1.588, trackRear_m: 1.598,
    cgHeight_m: 0.52,
    yawInertia_kgm2: 2500,
    Cd: 0.35, frontalArea_m2: 2.17,
    ClA_front_m2: 0.03, ClA_rear_m2: 0.05,   // sustentacion negativa pequena (downforce) estatica
    rollStiffnessFront: 0.55,                // fraccion de rigidez al balanceo en el eje delantero
    steeringRatio: 15.5, maxRoadWheelAngle_rad: 0.55, steerRate_rad_s: 1.4,
    driverfuelDensity_kg_L: 0.745,
  },
  engines: {
    L4_LTG: {   // 2.0L turbo: ~275 hp (205 kW) @ ~5,500, 295 lb-ft (400 N*m)
      cyl: 4, bore_m: 0.086, stroke_m: 0.086, compression: 9.5, idleRpm: 750, redlineRpm: 6500,
      inertia_kgm2: 0.20, turbo: true, maxBoost_kPa: 100, naFraction: 0.58,
      octaneRequired: 93, mass_kg: 135,
      torqueCurve: [[800, 120], [1000, 150], [1500, 260], [2000, 340], [2500, 385], [3000, 400], [4000, 400],
                    [4500, 394], [5000, 375], [5500, 357], [6000, 325], [6500, 290], [7000, 240]],
    },
    V6_LGX: {   // 3.6L V6: ~335 hp (250 kW) @ 6,800, 284 lb-ft (385 N*m) @ 5,300
      cyl: 6, bore_m: 0.094, stroke_m: 0.0843, compression: 11.5, idleRpm: 700, redlineRpm: 7000,
      inertia_kgm2: 0.22, turbo: false, maxBoost_kPa: 0, naFraction: 1,
      octaneRequired: 87, mass_kg: 170,
      torqueCurve: [[800, 200], [1000, 230], [2000, 300], [3000, 340], [4000, 365], [5000, 383], [5300, 385],
                    [6000, 365], [6800, 351], [7000, 340], [7500, 300]],
    },
    V8_LT1: {   // 6.2L V8: ~455 hp (339 kW) @ 6,000, 455 lb-ft (617 N*m) @ 4,400
      cyl: 8, bore_m: 0.103, stroke_m: 0.092, compression: 11.5, idleRpm: 650, redlineRpm: 6500,
      inertia_kgm2: 0.28, turbo: false, maxBoost_kPa: 0, naFraction: 1,
      octaneRequired: 91, mass_kg: 190,
      torqueCurve: [[800, 380], [1000, 400], [2000, 500], [3000, 560], [4000, 610], [4400, 617], [5000, 590],
                    [6000, 540], [6500, 480], [7000, 400]],
    },
  },
  transmission: {   // 8 velocidades automatica (tipo 8L45) - relaciones aproximadas
    gears: [4.56, 2.97, 2.08, 1.69, 1.27, 1.00, 0.85, 0.65], reverse: 3.82, finalDrive: 3.27,
    efficiency: 0.92, shiftTime_s: 0.22,
    converterK: 0.0045,   // Pump torque = K*w^2 en stall
  },
  wheels: { inertiaFront_kgm2: 1.2, inertiaRear_kgm2: 1.3 },
  brakes: {  // torque maximo por rueda (≈1.1 g con ABS), discos ventilados
    frontMax_Nm: 2300, rearMax_Nm: 1000, discMass_kg: 11, discCooling_W_K: 18,
    padMuFadeStart_C: 450, padMuFadeEnd_C: 750,
    fluid: { type: 'DOT3', waterPct: 1.0 },
  },
  tires: {
    summer20: { name: 'Verano 20"', front: { w: 0.245, ar: 0.40, rim_in: 20 }, rear: { w: 0.275, ar: 0.35, rim_in: 20 },
                mu: 1.10, optTemp_C: 70, coldPressure_kPa: 240, crr: 0.012 },
    allSeason18: { name: 'Todo clima 18"', front: { w: 0.245, ar: 0.50, rim_in: 18 }, rear: { w: 0.245, ar: 0.50, rim_in: 18 },
                   mu: 0.95, optTemp_C: 55, coldPressure_kPa: 240, crr: 0.010 },
  },
  wheelStud: { name: 'M14x1.5', d_mm: 14, pitch_mm: 1.5, grade: '10.9', studs: 5 },
};

// =====================================================================================
// 2) MOTOR (curva de torque + turbo + termica + aceite + combustible)
// =====================================================================================
export class Engine {
  constructor(key = 'L4_LTG', env = {}) {
    this.key = key;
    this.cfg = ESTIMATES.engines[key];
    const c = this.cfg;
    this.Vd = (Math.PI / 4) * c.bore_m ** 2 * c.stroke_m * c.cyl;              // m3
    this.omega = rpm2rad(c.idleRpm);
    this.running = true;
    this.fuelCut = false;
    this.boostFrac = 0;                 // 0..1 de la presion maxima
    this.idleInt = 0;
    this.tCool = env.ambientC ?? 25;
    this.tOil = env.ambientC ?? 25;
    this.oilPressure_kPa = 0;
    this.oilLevel = 1;                  // 1 = lleno
    this.health = { torqueFactor: 1, misfireFrac: 0, knockRetard: 0 };
    this.lastTorque = 0;
    this.fuelRate_gps = 0;
    this.gasDensity = 745;              // g/L
  }
  rpm() { return rad2rpm(this.omega); }
  boost_kPa() { return this.boostFrac * this.cfg.maxBoost_kPa; }
  /** Torque a WOT (N*m netos al ciguenal) incluyendo densidad del aire y dano */
  torqueWOT(rpm, rhoFactor = 1) {
    const c = this.cfg;
    let t = interp1(c.torqueCurve, rpm);
    const dens = c.turbo ? rhoFactor ** 0.5 : rhoFactor;
    t *= dens * this.health.torqueFactor * (1 - 0.012 * this.health.knockRetard);
    t *= 1 - this.health.misfireFrac;
    return t;
  }
  dragTorque(rpm) { return this.Vd * 1000 * (8 + 0.003 * rpm); }           // bombeo + friccion
  /** Torque neto con la mariposa dada. Devuelve N*m (negativo = freno motor). */
  torque(thr, rhoFactor = 1) {
    const c = this.cfg, rpm = this.rpm();
    if (!this.running) return -this.dragTorque(rpm) * 0.5;
    const tw = this.torqueWOT(rpm, rhoFactor);
    const na = 1 - (1 - c.naFraction) * smoothstep(1000, 1800, rpm);
    const tEff = c.turbo ? tw * (na + (1 - na) * this.boostFrac) : tw;
    const drag = this.dragTorque(rpm);
    const T = this.fuelCut ? -drag : thr * tEff - (1 - thr) * drag;
    this.lastTorque = T;
    return T;
  }
  /** Control de ralenti (PI sobre la mariposa) */
  idleThrottle(dt) {
    const c = this.cfg;
    const err = rpm2rad(c.idleRpm) - this.omega;
    this.idleInt = clamp(this.idleInt + err * dt * 0.02, 0, 0.5);
    return clamp(0.02 + this.idleInt + err * 0.006, 0, 0.6);
  }
  /** Turbo: lag de primer orden */
  updateBoost(dt, thr) {
    const c = this.cfg;
    if (!c.turbo) return;
    const rpm = this.rpm();
    const target = thr > 0.25 ? clamp(thr, 0, 1) * smoothstep(1200, 3000, rpm) : 0;
    const tau = target > this.boostFrac ? 0.45 : 0.20;
    this.boostFrac += (target - this.boostFrac) * (1 - Math.exp(-dt / tau));
  }
  updateLimiter() {
    const rl = rpm2rad(this.cfg.redlineRpm);
    if (!this.fuelCut && this.omega > rl) this.fuelCut = true;
    else if (this.fuelCut && this.omega < rl - rpm2rad(250)) this.fuelCut = false;
  }
  /** Termica, aceite y consumo */
  updateAux(dt, thr, speed_ms, ambientC) {
    const P = Math.max(0, this.lastTorque * this.omega);
    const tw = Math.max(1, this.torqueWOT(this.rpm()));
    const load = clamp(this.lastTorque / tw, 0, 1);
    const bsfc = 235 + 170 * (1 - load) ** 2;                       // g/kWh
    const Pind_kW = (P + this.dragTorque(this.rpm()) * this.omega * 0.35) / 1000;
    this.fuelRate_gps = this.running && !this.fuelCut ? Math.max(0.15, (Pind_kW * bsfc) / 3600) : 0.0;
    const Q = 800 + 0.30 * this.fuelRate_gps * 43000;
    const C = 52000;                                                // J/K
    const open = smoothstep(86, 97, this.tCool);
    const fan = this.tCool > 100 ? 7 : 0;
    const UA = (120 + 2300 * open * Math.sqrt((speed_ms + (this.vehicleRef && this.vehicleRef.fanDead ? 0 : fan) + 2) / 40)) * (this.vehicleRef && this.vehicleRef.coolingFactor !== undefined ? this.vehicleRef.coolingFactor : 1);
    this.tCool += ((Q - UA * (this.tCool - ambientC)) / C) * dt;
    this.tOil += ((this.tCool + 12 - this.tOil) * 0.02) * dt;
    const visc = 1 + 1.6 * Math.exp(-(this.tOil - 20) / 28);
    this.oilPressure_kPa = this.running ?
      clamp((60 + 0.05 * this.rpm()) * (0.5 + 0.5 * visc) * clamp(this.oilLevel * 1.15, 0, 1), 0, 650) : 0;
  }
}

// =====================================================================================
// 3) CICLO DE 4 TIEMPOS
// =====================================================================================
export function pistonKinematics(thetaDeg, stroke, rodRatio = 0.3) {
  const th = (thetaDeg * Math.PI) / 180, r = stroke / 2, l = r / rodRatio;
  const x = r * (1 - Math.cos(th)) + l - Math.sqrt(l * l - (r * Math.sin(th)) ** 2);
  return x;
}
export class CylinderCycle {
  constructor(op) {
    this.op = { rodRatio: 0.3, spark_degBTDC: 18, burnDur_deg: 55, nPoly: 1.3, ivc: -140, evo: 130, ...op };
    const o = this.op;
    this.A = (Math.PI / 4) * o.bore ** 2;
    this.Vd1 = this.A * o.stroke;
    this.Vc = this.Vd1 / (o.compression - 1);
    this.pExh = 1.0e5 + 0.2 * (o.pIntake_Pa - 1.0e5);
    this.Rc = 1;
  }
  wrap(th) { return ((((th + 360) % 720) + 720) % 720) - 360; }
  volume(th) { return this.Vc + this.A * pistonKinematics(th, this.op.stroke, this.op.rodRatio); }
  phase(th) { th = this.wrap(th); return th < -180 ? 'admision' : th < 0 ? 'compresion' : th < 180 ? 'expansion' : 'escape'; }
  burned(th) {
    const o = this.op, soc = -o.spark_degBTDC;
    if (th < soc) return 0;
    return 1 - Math.exp(-5 * ((th - soc) / o.burnDur_deg) ** 3);
  }
  pressure(thRaw) {
    const o = this.op, th = this.wrap(thRaw), V = this.volume(th);
    const pInt = 0.93 * o.pIntake_Pa;
    if (th < o.ivc) return pInt;
    if (th >= 180) return this.pExh;
    const Vivc = this.volume(o.ivc);
    const pm = pInt * (Vivc / V) ** o.nPoly;
    if (th <= o.evo) return pm * (1 + (this.Rc - 1) * this.burned(th));
    const Vevo = this.volume(o.evo), pEvo = pInt * (Vivc / Vevo) ** o.nPoly * (1 + (this.Rc - 1) * this.burned(o.evo));
    return this.pExh + (pEvo - this.pExh) * Math.exp(-(th - o.evo) / 14);
  }
  imep(step = 0.5) {
    let W = 0, Vp = this.volume(-360);
    for (let th = -360 + step; th <= 360; th += step) {
      const V = this.volume(th);
      W += this.pressure(th - step / 2) * (V - Vp);
      Vp = V;
    }
    return W / this.Vd1;
  }
  peakPressure() {
    let m = 0;
    for (let th = -30; th <= 90; th += 0.5) m = Math.max(m, this.pressure(th));
    return m;
  }
  calibrate(torque_Nm, rpm, nCyl, Vd_total) {
    const Sp = 2 * this.op.stroke * (rpm / 60);
    const fmep = 0.4e5 + 9e3 * Sp + 90 * Sp * Sp;
    const bmep = (4 * Math.PI * torque_Nm) / Vd_total;
    this.targetImep = bmep + fmep;
    let lo = 1, hi = 12;
    for (let i = 0; i < 45; i++) {
      this.Rc = (lo + hi) / 2;
      if (this.imep(1) < this.targetImep) lo = this.Rc; else hi = this.Rc;
    }
    this.Rc = (lo + hi) / 2;
    return { Rc: this.Rc, bmep_bar: bmep / 1e5, fmep_bar: fmep / 1e5, imepTarget_bar: this.targetImep / 1e5, pPeak_bar: this.peakPressure() / 1e5 };
  }
  state(thetaDeg) {
    const th = this.wrap(thetaDeg), o = this.op;
    const intakeOpen = th >= -360 && th < o.ivc, exhaustOpen = th >= o.evo && th < 360;
    return {
      theta: th, phase: this.phase(th), pistonX_m: pistonKinematics(th, o.stroke, o.rodRatio),
      volume_m3: this.volume(th), pressure_Pa: this.pressure(th),
      intakeValveLift: intakeOpen ? Math.sin(((th + 360) / (o.ivc + 360)) * Math.PI) : 0,
      exhaustValveLift: exhaustOpen ? Math.sin(((th - o.evo) / (360 - o.evo)) * Math.PI) : 0,
      sparkFiring: Math.abs(th + o.spark_degBTDC) < 1.5, burnedFraction: this.burned(th),
    };
  }
}

// =====================================================================================
// 4) TRANSMISION AUTOMATICA 8V + convertidor de par
// =====================================================================================
export class Transmission {
  constructor(cfg = ESTIMATES.transmission) {
    this.cfg = cfg;
    this.mode = 'D';
    this.gearIdx = 0;
    this.shiftTimer = 0;
    this.locked = false;
    this.shiftBias = 1;       // modo de manejo: <1 cambia antes (Nieve/Tour), >1 sostiene marchas (Sport/Pista)
    this.manualT = 0;         // segundos restantes en modo manual (paletas del volante)
  }
  get ratio() { return this.mode === 'R' ? -this.cfg.reverse : this.mode === 'D' ? this.cfg.gears[this.gearIdx] : 0; }
  get shifting() { return this.shiftTimer > 0; }
  get manual() { return this.manualT > 0; }
  /** paleta del volante: dir=+1 sube una marcha, -1 baja. Devuelve la marcha resultante (1..8) o 0 si no se permite. */
  paddle(dir, rpm = 3000, redline = 6500) {
    if (this.mode !== 'D' || this.shifting) return 0;
    const g = this.cfg.gears;
    if (dir > 0 && this.gearIdx < g.length - 1) { this.gearIdx++; }
    else if (dir < 0 && this.gearIdx > 0) { if (rpm * (g[this.gearIdx - 1] / g[this.gearIdx]) > redline - 300) return 0; this.gearIdx--; }
    else return 0;
    this.manualT = 8; this.shiftTimer = this.cfg.shiftTime_s; this.locked = false; return this.gearIdx + 1;
  }
  update(dt, { rpm, throttle, speed_kmh, redline }) {
    if (this.shiftTimer > 0) this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.manualT > 0) this.manualT = Math.max(0, this.manualT - dt);
    if (this.mode !== 'D') { this.locked = false; return; }
    const b = this.shiftBias || 1;
    const up = Math.min(redline - 500, (2300 + 3500 * throttle) * b);
    const dn = (1100 + 1000 * throttle) * (b > 1 ? 1 + 0.5 * (b - 1) : b);
    if (!this.shifting) {
      if (this.manual) {                       // manual: solo protege al motor (corte por rpm) y evita que se ahogue
        if (rpm > redline - 150 && this.gearIdx < 7) { this.gearIdx++; this.shiftTimer = this.cfg.shiftTime_s; this.locked = false; }
        else if (rpm < 1000 && this.gearIdx > 0) { this.gearIdx--; this.shiftTimer = this.cfg.shiftTime_s; this.locked = false; }
      } else if (rpm > up && this.gearIdx < 7) { this.gearIdx++; this.shiftTimer = this.cfg.shiftTime_s; this.locked = false; }
      else if ((rpm < dn || (throttle > 0.9 && rpm < 2800)) && this.gearIdx > 0) {
        const ratioNow = this.cfg.gears[this.gearIdx], ratioNext = this.cfg.gears[this.gearIdx - 1];
        if (rpm * (ratioNext / ratioNow) < redline - 600) { this.gearIdx--; this.shiftTimer = this.cfg.shiftTime_s; this.locked = false; }
      }
    }
    if (speed_kmh < 3) { this.gearIdx = 0; this.manualT = 0; }
  }
}

// =====================================================================================
// 5) LLANTAS (Pacejka normalizada)
// =====================================================================================
export class Tire {
  constructor(preset, axle, ambientC = 25) {
    const dim = preset[axle];
    this.R = ((dim.rim_in * 25.4) / 2 + dim.ar * dim.w * 1000) / 1000;
    this.width = dim.w;
    this.mu0 = preset.mu; this.optTemp = preset.optTemp_C; this.crr = preset.crr;
    this.pressure = preset.coldPressure_kPa; this.pOpt = preset.coldPressure_kPa;
    this.T = ambientC; this.wear = 0;
    this.C = 1.4; this.B = Math.tan(Math.PI / (2 * this.C));
    this.kPk = 0.14; this.aPk = 0.16;
    this.muXr = 1.03; this.muYr = 1.0;
    this.unitSlope = this.C * this.B;
    this.Fz0 = 4000;
    this.Cth = 8000;
  }
  muFactor() {
    const tf = clamp(1 - 0.000032 * (this.T - this.optTemp) ** 2, 0.55, 1);
    const pf = clamp(1 - 0.0008 * Math.abs(this.pressure - this.pOpt), 0.75, 1);
    const wf = 1 - 0.18 * this.wear ** 2;
    const lf = 1 - 0.65 * smoothstep(0.30, 0.95, this.loss || 0);        // llanta ponchada (fraccion de presion perdida)
    return tf * pf * wf * lf;
  }
  g(s) { return Math.sin(this.C * Math.atan(this.B * s)); }
  force(Fz, kappa, tanA, slipMu = 1) {
    const sens = clamp(1 - 0.12 * (Fz / this.Fz0 - 1), 0.7, 1.2);
    const mu = this.mu0 * this.muFactor() * sens * slipMu;
    const kn = kappa / this.kPk, an = tanA / this.aPk;
    const sg = Math.hypot(kn, an);
    if (sg < 1e-9) return { Fx: 0, Fy: 0, mu, sg };
    const F = Fz * this.g(sg);
    return { Fx: (F * kn / sg) * mu * this.muXr, Fy: -(F * an / sg) * mu * this.muYr, mu, sg };
  }
  thermal(dt, Fx, Fy, vSlipX, vSlipY, Fz, v, ambientC) {
    const Pslip = Math.abs(Fx * vSlipX) + Math.abs(Fy * vSlipY);
    const Proll = 0.4 * this.crr * Fz * Math.abs(v);
    const h = 6 + 3 * Math.abs(v);
    this.T += ((0.5 * Pslip + Proll - h * (this.T - ambientC)) / this.Cth) * dt;
    this.wear = Math.min(1, this.wear + Pslip * dt * 3.1e-9);
    this.pressure = this.pOpt * (1 + 0.0033 * (this.T - 25)) * (1 - (this.loss || 0));
  }
}

// =====================================================================================
// 6) FRENOS
// =====================================================================================
export class Brake {
  constructor(tmax, cfg = ESTIMATES.brakes, ambientC = 25) {
    this.tmax = tmax; this.cfg = cfg; this.T = ambientC; this.abs = 1; this.absActive = false;
  }
  padMuFactor() {
    const c = this.cfg;
    return 1 - 0.45 * smoothstep(c.padMuFadeStart_C, c.padMuFadeEnd_C, this.T);
  }
  torque(pedal, fluidFactor = 1) {
    const p = clamp((pedal - 0.02) / 0.98, 0, 1);
    return p * this.tmax * this.padMuFactor() * this.abs * fluidFactor;
  }
  heat(dt, power_W, v, ambientC) {
    const c = this.cfg, C = c.discMass_kg * 500;
    const cool = c.discCooling_W_K * (1 + 0.18 * Math.abs(v));
    this.T += ((power_W - cool * (this.T - ambientC)) / C) * dt;
  }
}
export function brakeFluidBoilingPoint_C(type = 'DOT3', waterPct = 0) {
  const dry = { DOT3: 205, DOT4: 230, DOT5_1: 260 }[type] ?? 205;
  const wet = { DOT3: 140, DOT4: 155, DOT5_1: 180 }[type] ?? 140;
  return dry + (wet - dry) * clamp(waterPct / 3.7, 0, 1);
}

// =====================================================================================
// 7) VEHICULO COMPLETO (3 GDL planar + transferencia de carga + 4 ruedas)
// =====================================================================================
export class CamaroVehicle {
  constructor(opts = {}) {
    const V = ESTIMATES.vehicle;
    this.opts = { engine: 'L4_LTG', tires: 'summer20', ambientC: 25, altitude_m: 300, seed: 1, ...opts };
    const o = this.opts;
    this.env = { ambientC: o.ambientC, rho: RHO0 * Math.exp(-o.altitude_m / 8500) * (288.15 / (273.15 + o.ambientC)), surfaceMu: 1.0, slope: 0 };
    this.p = {
      ...V, L: V.wheelbase_m,
      a: (1 - V.frontWeightFraction) * V.wheelbase_m,
      b: V.frontWeightFraction * V.wheelbase_m,
      final: ESTIMATES.transmission.finalDrive, eta: ESTIMATES.transmission.efficiency,
      Jw: [ESTIMATES.wheels.inertiaFront_kgm2, ESTIMATES.wheels.inertiaFront_kgm2, ESTIMATES.wheels.inertiaRear_kgm2, ESTIMATES.wheels.inertiaRear_kgm2],
      lsdLock: 0, lsdMax: 0,
    };
    this.engine = new Engine(o.engine, this.env); this.engine.vehicleRef = this;
    this.trans = new Transmission();
    const preset = ESTIMATES.tires[o.tires];
    this.tires = [new Tire(preset, 'front', o.ambientC), new Tire(preset, 'front', o.ambientC),
                  new Tire(preset, 'rear', o.ambientC), new Tire(preset, 'rear', o.ambientC)];
    const B = ESTIMATES.brakes;
    this.brakes = [new Brake(B.frontMax_Nm, B, o.ambientC), new Brake(B.frontMax_Nm, B, o.ambientC),
                   new Brake(B.rearMax_Nm, B, o.ambientC), new Brake(B.rearMax_Nm, B, o.ambientC)];
    this.fluid = { type: B.fluid.type, waterPct: B.fluid.waterPct, T: o.ambientC };
    this.fuel_L = MANUAL_DATA.fuelTank_L * 0.9;
    this.payload_kg = 75;
    this.absEnabled = true;
    this.tcsEnabled = true; this.tcsF = 1;
    this.dtMax = 1 / 480;
    this.s = { X: 0, Y: 0, psi: 0, vx: 0, vy: 0, r: 0, delta: 0, axF: 0, ayF: 0, w: [0, 0, 0, 0], t: 0 };
    this.last = { Fz: [0, 0, 0, 0], kappa: [0, 0, 0, 0], alpha: [0, 0, 0, 0], Fx: [0, 0, 0, 0], Fy: [0, 0, 0, 0], sg: [0, 0, 0, 0] };
    this.odometer_m = 0;
    this.tc = { lockFrac: 0, Tp: 0 };
  }
  get mass() {
    const fuelKg = this.fuel_L * ESTIMATES.vehicle.driverfuelDensity_kg_L;
    return this.p.curbMass_kg - 0.9 * MANUAL_DATA.fuelTank_L * ESTIMATES.vehicle.driverfuelDensity_kg_L + fuelKg + this.payload_kg + (this.extraMass_kg ?? 0);
  }
  speed_ms() { return Math.hypot(this.s.vx, this.s.vy); }
  step(dtFrame, ctl = {}) {
    if (ctl.gear && ctl.gear !== this.trans.mode) { this.trans.mode = ctl.gear; if (ctl.gear === 'D') this.trans.gearIdx = 0; this.trans.locked = false; }
    const n = Math.max(1, Math.ceil(dtFrame / this.dtMax)), dt = dtFrame / n;
    for (let i = 0; i < n; i++) { this._sub(dt, ctl); this._limits(); }
    this._guard();
  }
  /** limites fisicos duros: ninguna rueda ni el motor pueden salirse de rangos reales (evita inestabilidad numerica tras un choque) */
  _limits() {
    const s = this.s, E = this.engine, wMax = 130 / this.tires[0].R;          // 130 m/s (468 km/h) en la llanta
    for (let i = 0; i < 4; i++) s.w[i] = clamp(s.w[i], -wMax, wMax);
    E.omega = clamp(E.omega, 0, rpm2rad(E.cfg.redlineRpm * 1.3));
    s.vx = clamp(s.vx, -120, 120); s.vy = clamp(s.vy, -60, 60); s.r = clamp(s.r, -8, 8);
  }
  /** red de seguridad: si algun valor se vuelve NaN/Infinity se restaura el ultimo estado sano (la simulacion jamas se congela) */
  _guard() {
    const s = this.s, E = this.engine, fin = Number.isFinite;
    const ok = fin(s.vx + s.vy + s.r + s.X + s.Y + s.psi + s.delta + s.axF + s.ayF + E.omega + s.w[0] + s.w[1] + s.w[2] + s.w[3]) && this.brakes.every((b) => fin(b.T)) && this.tires.every((t) => fin(t.T + t.wear)) && fin(this.fuel_L);
    const num = (o) => { const r = {}; for (const k in o) if (typeof o[k] === 'number') r[k] = o[k]; return r; };
    if (ok) {
      this._gc = (this._gc || 0) + 1;
      if (this._gc % 20 === 1) this._good = { s: { ...s, w: s.w.slice() }, e: num(E), b: this.brakes.map((b) => b.T), t: this.tires.map((t) => [t.T, t.wear]), fuel: this.fuel_L };
      return;
    }
    this.nanRecoveries = (this.nanRecoveries || 0) + 1;
    const g = this._good;
    if (g) { Object.assign(s, g.s, { w: g.s.w.slice() }); for (const k in g.e) if (!fin(E[k])) E[k] = g.e[k]; this.brakes.forEach((b, i) => { b.T = g.b[i]; }); this.tires.forEach((t, i) => { t.T = g.t[i][0]; t.wear = g.t[i][1]; }); this.fuel_L = g.fuel; }
    else { for (const k of ['vx', 'vy', 'r', 'X', 'Y', 'psi', 'delta', 'axF', 'ayF']) if (!fin(s[k])) s[k] = 0; for (let i = 0; i < 4; i++) if (!fin(s.w[i])) s.w[i] = 0; if (!fin(E.omega)) E.omega = rpm2rad(900); }
    for (const k in E) if (typeof E[k] === 'number' && !fin(E[k])) E[k] = 0;
    s.vy *= 0.5; s.r *= 0.5;
  }
  _sub(dt, ctl) {
    const P = this.p, s = this.s, E = this.engine, T = this.trans, env = this.env;
    const thr = clamp(ctl.throttle ?? 0, 0, 1), brkIn = clamp(ctl.brake ?? 0, 0, 1);
    const m = this.mass;
    const rhoF = env.rho / RHO0;

    const target = clamp(ctl.steer ?? 0, -1, 1) * P.maxRoadWheelAngle_rad;
    const dmax = P.steerRate_rad_s * dt;
    s.delta += clamp(target - s.delta, -dmax, dmax);
    const tanD = Math.tan(s.delta);
    const dL = Math.atan2(P.L * tanD, P.L - (P.trackFront_m / 2) * tanD);
    const dR = Math.atan2(P.L * tanD, P.L + (P.trackFront_m / 2) * tanD);
    const steer = [dL, dR, 0, 0];

    const v2 = s.vx * Math.abs(s.vx), h = P.cgHeight_m;
    const dfF = 0.5 * env.rho * v2 * P.ClA_front_m2, dfR = 0.5 * env.rho * v2 * P.ClA_rear_m2;
    const FzF = m * G * P.frontWeightFraction - (m * s.axF * h) / P.L + dfF;
    const FzR = m * G * (1 - P.frontWeightFraction) + (m * s.axF * h) / P.L + dfR;
    const dYf = (m * s.ayF * h * P.rollStiffnessFront) / P.trackFront_m;
    const dYr = (m * s.ayF * h * (1 - P.rollStiffnessFront)) / P.trackRear_m;
    const Fz = [FzF / 2 - dYf, FzF / 2 + dYf, FzR / 2 - dYr, FzR / 2 + dYr].map((f) => Math.max(f, 50));
    const px = [P.a, P.a, -P.b, -P.b], py = [P.trackFront_m / 2, -P.trackFront_m / 2, P.trackRear_m / 2, -P.trackRear_m / 2];

    const F = [];
    let sumFx = 0, sumFy = 0, sumMz = 0;
    for (let i = 0; i < 4; i++) {
      const tire = this.tires[i], d = steer[i], cd = Math.cos(d), sd = Math.sin(d);
      const vwx = s.vx - s.r * py[i], vwy = s.vy + s.r * px[i];
      const vlon = vwx * cd + vwy * sd, vlat = -vwx * sd + vwy * cd;
      const vs = Math.max(Math.abs(vlon), 2.0);
      const kappa = clamp((s.w[i] * tire.R - vlon) / vs, -1.5, 1.5);
      const tanA = vlat / vs;
      const f = tire.force(Fz[i], kappa, tanA, env.surfaceMu * (this.wheelGrip ? this.wheelGrip[i] : 1));   // wheelGrip[i]: 0 = rueda faltante, <1 = tuercas flojas / suspension danada
      const Fxb = f.Fx * cd - f.Fy * sd, Fyb = f.Fx * sd + f.Fy * cd;
      sumFx += Fxb; sumFy += Fyb; sumMz += px[i] * Fyb - py[i] * Fxb;
      F.push({ ...f, vs, vlon, kappa, tanA, tire });
      this.last.Fz[i] = Fz[i]; this.last.kappa[i] = kappa; this.last.alpha[i] = Math.atan(tanA);
      this.last.Fx[i] = f.Fx; this.last.Fy[i] = f.Fy; this.last.sg[i] = f.sg;
    }

    const speedKmh = Math.abs(s.vx) * 3.6;
    const wAvg = (s.w[2] + s.w[3]) / 2;
    T.update(dt, { rpm: E.rpm(), throttle: thr, speed_kmh: speedKmh, redline: E.cfg.redlineRpm });
    E.updateLimiter();
    E.updateBoost(dt, thr);
    const thrEff = Math.max(thr, E.running ? E.idleThrottle(dt) : 0);
    let Te = E.torque(thrEff, rhoF);
    const kRear = Math.max(F[2].kappa, F[3].kappa);
    const tcsTarget = this.tcsEnabled ? clamp(1 - 5 * (kRear - 0.16 - (this.tcsSlipOffset || 0)), 0.2, 1) : 1;      // tcsSlipOffset: modo de manejo (Sport/Pista toleran mas patinaje)
    this.tcsF += (tcsTarget - this.tcsF) * (1 - Math.exp(-dt / 0.03));
    if (Te > 0) Te *= this.tcsF;
    if (T.shifting) Te *= 0.4;
    const iTot = T.ratio * P.final;
    let driveTotal = 0, Jrefer = 0;
    if (T.mode === 'N' || T.mode === 'P' || iTot === 0 || this.drivelineCut) {      // drivelineCut: transmision/flecha/diferencial desmontados -> el motor gira libre
      E.omega = Math.max(0, E.omega + (dt * Te) / E.cfg.inertia_kgm2);
      T.locked = false; this.tc.Tp = 0;
    } else {
      const wIn = iTot * wAvg;
      const sr = clamp(wIn / Math.max(E.omega, 5), 0, 1.2);      // el convertidor solo trabaja con giro positivo: con el auto yendo en reversa en D, sr<0 hacia Tp negativa gigante y el motor explotaba (NaN)
      if (!T.locked && !T.shifting && sr > 0.85 && wIn > rpm2rad(1100) && thr > 0.03) T.locked = true;
      if (T.locked && (T.shifting || wIn < rpm2rad(900) || speedKmh < 6 || (thr < 0.02 && wIn < rpm2rad(1250)))) T.locked = false;
      if (T.locked) {
        E.omega = Math.max(wIn, 0);
        driveTotal = Te * iTot * P.eta;
        Jrefer = E.cfg.inertia_kgm2 * iTot * iTot;
        this.tc.Tp = Te;
      } else {
        const capF = 0.45 + 0.55 * smoothstep(900, 2000, E.rpm());
        const Kc = ESTIMATES.transmission.converterK * capF;
        const Tp = Kc * E.omega * E.omega * (1 - 0.9 * sr * sr);
        const mult = 1 + clamp(1 - sr / 0.85, 0, 1);
        const Tt = Tp * (Tp > 0 ? mult : 1);
        E.omega = Math.max(0, E.omega + (dt * (Te - Tp)) / E.cfg.inertia_kgm2);
        driveTotal = Tt * iTot * P.eta;
        this.tc.Tp = Tp;
      }
    }
    if (E.running && E.omega < rpm2rad(350)) E.running = false;

    const bp = this.brakePedalEffective(brkIn);
    const lsd = clamp(P.lsdLock * (s.w[2] - s.w[3]), -P.lsdMax, P.lsdMax);
    const Tdrv = [0, 0, driveTotal / 2 - lsd, driveTotal / 2 + lsd];
    for (let i = 0; i < 4; i++) {
      const b = this.brakes[i], f = F[i];
      if (this.absEnabled && brkIn > 0.05 && Math.abs(s.vx) > 3) {
        if (f.kappa < -0.16) b.abs = Math.max(0.1, b.abs - 22 * dt);
        else if (f.kappa > -0.10) b.abs = Math.min(1, b.abs + 14 * dt);
        b.absActive = b.abs < 0.98;
      } else { b.abs = Math.min(1, b.abs + 14 * dt); b.absActive = false; }
      let Tb = b.torque(bp) * (this.brakeFactor !== undefined ? this.brakeFactor : 1);          // gancho: servofreno / cilindro maestro / lineas (Parts3D)
      if (i >= 2) {
        if (ctl.handbrake) Tb += 700;
        if (T.mode === 'P') Tb += 4000;
      }
      const Jeff = P.Jw[i] + (i >= 2 ? 0.5 * Jrefer : 0);
      const R = f.tire.R;
      const Tn = Tdrv[i] - R * f.Fx;
      const slopeFx = Fz[i] * f.mu * f.tire.muXr * f.tire.unitSlope / f.tire.kPk;
      const k = (R * R * slopeFx) / f.vs;
      let wf = s.w[i] + (dt * Tn) / (Jeff * (1 + (dt * k) / Jeff));
      const db = (dt * Tb) / Jeff;
      wf = Math.abs(wf) <= db ? 0 : wf - Math.sign(wf) * db;
      b.heat(dt, Math.abs(Tb * s.w[i]), s.vx, env.ambientC);
      f.tire.thermal(dt, f.Fx, f.Fy, f.kappa * f.vs, f.tanA * f.vs, Fz[i], s.vx, env.ambientC);
      s.w[i] = wf;
    }
    if (T.locked && T.mode !== 'N' && T.mode !== 'P' && iTot !== 0) E.omega = Math.max(0, iTot * (s.w[2] + s.w[3]) / 2);

    const V = Math.hypot(s.vx, s.vy);
    const drag = 0.5 * env.rho * P.Cd * P.frontalArea_m2;
    const Frr = (this.tires.reduce((q, t) => q + t.crr * (1 + 4 * (t.loss || 0)), 0) / 4) * m * G * Math.tanh(s.vx / 0.4) + (this.extraResist_N || 0) * Math.tanh(s.vx / 0.4);   // extraResist_N: arrastre extra (p.ej. disco rozando por rueda faltante)
    const Fgrade = m * G * Math.sin(env.slope);
    const Fxtot = sumFx - drag * V * s.vx - Frr - Fgrade;
    // Viento lateral (opt-in: solo cuando env.wind existe)
    // F = 0.5 * rho * Cd_lat * A_lat * v_wind^2 * sin(dir_relativo)
    // Cd_lat ≈ 0.9, A_lat ≈ 2.3 m². El ángulo relativo es la diferencia entre
    // la dirección del viento y la orientación del vehículo (psi), proyectada
    // al eje lateral del cuerpo.
    const Cd_lat = 0.9, A_lat = 2.3;
    let Fy_wind = 0;
    if (env.wind && env.wind.speed_ms) {
      const wDir_rad = (env.wind.dir_deg ?? 0) * Math.PI / 180;
      const relAngle = wDir_rad - s.psi;         // ángulo del viento relativo al eje del vehículo
      Fy_wind = 0.5 * env.rho * Cd_lat * A_lat * env.wind.speed_ms * env.wind.speed_ms * Math.sin(relAngle);
    }
    const Fytot = sumFy - drag * V * s.vy + Fy_wind;
    const ax = Fxtot / m, ay = Fytot / m;
    s.vx += (ax + s.r * s.vy) * dt;
    s.vy += (ay - s.r * s.vx) * dt;
    s.r += (sumMz / P.yawInertia_kgm2) * dt;
    s.psi += s.r * dt;
    s.X += (s.vx * Math.cos(s.psi) - s.vy * Math.sin(s.psi)) * dt;
    s.Y += (s.vx * Math.sin(s.psi) + s.vy * Math.cos(s.psi)) * dt;
    const tau = 0.06, a = 1 - Math.exp(-dt / tau);
    s.axF += (ax - s.axF) * a; s.ayF += (ay - s.ayF) * a;
    s.t += dt; this.odometer_m += Math.abs(s.vx) * dt;

    E.updateAux(dt, thrEff, Math.abs(s.vx), env.ambientC);
    this.fuel_L = Math.max(0, this.fuel_L - (E.fuelRate_gps / E.gasDensity) * dt);
    if (this.fuel_L <= 0.02 && E.running) E.running = false;          // sin gasolina el motor se ahoga
    this.updateFluid(dt);
  }
  brakePedalEffective(p) {
    const boil = brakeFluidBoilingPoint_C(this.fluid.type, this.fluid.waterPct);
    this.fluid.boiling = this.fluid.T > boil;
    return this.fluid.boiling ? p * 0.45 : p;
  }
  updateFluid(dt) {
    const hot = Math.max(this.brakes[0].T, this.brakes[1].T);
    this.fluid.T += ((0.3 * hot + 0.7 * this.env.ambientC - this.fluid.T) / 90) * dt;
  }
  telemetry() {
    const s = this.s, E = this.engine, T = this.trans;
    return {
      t: s.t, speed_kmh: s.vx * 3.6, rpm: E.rpm(), gear: T.mode === 'D' ? T.gearIdx + 1 : T.mode, locked: T.locked,
      boost_kPa: E.boost_kPa(), torque_Nm: E.lastTorque, power_kW: (E.lastTorque * E.omega) / 1000,
      coolant_C: E.tCool, oil_C: E.tOil, oilPressure_kPa: E.oilPressure_kPa, fuel_L: this.fuel_L, fuelRate_Lh: (E.fuelRate_gps / E.gasDensity) * 3600,
      ax_g: s.axF / G, ay_g: s.ayF / G, yawRate_dps: (s.r * 180) / Math.PI, steer_deg: (s.delta * 180) / Math.PI,
      Fz_N: [...this.last.Fz], slipRatio: [...this.last.kappa], slipAngle_deg: this.last.alpha.map((a) => (a * 180) / Math.PI),
      tireTemp_C: this.tires.map((t) => t.T), tirePressure_kPa: this.tires.map((t) => t.pressure), tireWear: this.tires.map((t) => t.wear),
      brakeTemp_C: this.brakes.map((b) => b.T), absActive: this.brakes.some((b) => b.absActive), brakeFluidBoiling: !!this.fluid.boiling,
      massKg: this.mass,
    };
  }
}

// =====================================================================================
// 8) SUJETADORES (torque -> precarga)
// =====================================================================================
export const BOLT_GRADES = {
  '4.8': { proof: 310, yield: 340, tensile: 420 }, '8.8': { proof: 600, yield: 660, tensile: 830 },
  '10.9': { proof: 830, yield: 940, tensile: 1040 }, '12.9': { proof: 970, yield: 1100, tensile: 1220 } };
export function tensileStressArea_mm2(d_mm, pitch_mm) { return (Math.PI / 4) * (d_mm - 0.9382 * pitch_mm) ** 2; }
export function boltPreload_N(torque_Nm, d_mm, K = 0.2) { return torque_Nm / (K * d_mm / 1000); }
export class Fastener {
  constructor({ name, d_mm, pitch_mm, grade = '8.8', torque_Nm, K = 0.2 }) {
    Object.assign(this, { name, d_mm, pitch_mm, grade, torque_Nm, K });
    this.As = tensileStressArea_mm2(d_mm, pitch_mm);
    this.proofLoad_N = BOLT_GRADES[grade].proof * this.As;
    this.installedTorque = 0; this.looseness = 1;
  }
  install(actualTorque_Nm, rng = Math.random) {
    this.installedTorque = actualTorque_Nm;
    this.preload_N = boltPreload_N(actualTorque_Nm, this.d_mm, this.K * (1 + 0.1 * gaussian(rng)));
    this.proofRatio = this.preload_N / this.proofLoad_N;
    this.looseness = clamp(1 - this.preload_N / (0.75 * this.proofLoad_N), 0, 1);
    this.state = this.proofRatio > 1.0 ? 'fallado (paso de prueba/fluencia)' : this.proofRatio < 0.35 ? 'flojo (precarga baja)' : 'ok';
    return { preload_N: this.preload_N, proofRatio: this.proofRatio, state: this.state };
  }
  loosenProbability(hours, vibration = 1) {
    const lam = 1e-4 * vibration * (0.2 + 4 * this.looseness ** 2);
    return 1 - Math.exp(-lam * hours);
  }
}

// =====================================================================================
// 9) FIABILIDAD Y PROBABILIDADES
// =====================================================================================
export class Reliability {
  constructor(seed = 1) { this.rng = mulberry32(seed); }
  normal(mu, sigma) { return mu + sigma * gaussian(this.rng); }
  weibullSample(eta, beta) { return eta * (-Math.log(1 - this.rng())) ** (1 / beta); }
  weibullR(t, eta, beta) { return Math.exp(-((t / eta) ** beta)); }
  weibullFailBetween(t0, t1, eta, beta) { return 1 - this.weibullR(t1, eta, beta) / this.weibullR(t0, eta, beta); }
  poisson(lam) {
    if (lam > 30) return Math.max(0, Math.round(this.normal(lam, Math.sqrt(lam))));
    const L = Math.exp(-lam); let k = 0, p = 1;
    do { k++; p *= this.rng(); } while (p > L);
    return k - 1;
  }
  bernoulli(p) { return this.rng() < p; }
  knockProb({ boost_kPa, intakeC, octaneUsed, octaneRequired, advance_deg = 0 }) {
    const z = -9 + 0.35 * Math.max(0, octaneRequired - octaneUsed) + 0.045 * (boost_kPa - 80) + 0.05 * (intakeC - 35) + 0.08 * advance_deg;
    return 1 / (1 + Math.exp(-z));
  }
  misfireProb({ gap_mm, gapSpec_mm, plugWear = 0, coilHealth = 1, boost_kPa = 0 }) {
    const mid = (gapSpec_mm[0] + gapSpec_mm[1]) / 2, half = (gapSpec_mm[1] - gapSpec_mm[0]) / 2 + 0.05;
    const gapErr = Math.max(0, Math.abs(gap_mm - mid) - half);
    const z = -9.5 + 8 * gapErr + 3 * plugWear + 6 * (1 - coilHealth) + 0.012 * boost_kPa;
    return 1 / (1 + Math.exp(-z));
  }
  stepEngine(engine, dt, { octaneUsed = 93, plugGap_mm = 0.8, plugWear = 0, coilHealth = 1 } = {}) {
    if (!engine.running) return { knocks: 0, misfires: 0 };
    const cyclesPerSec = (engine.omega / (4 * Math.PI)) * engine.cfg.cyl;
    const N = cyclesPerSec * dt;
    const pk = this.knockProb({ boost_kPa: engine.boost_kPa(), intakeC: 35 + 0.15 * (engine.tCool - 90) + 20 * engine.boostFrac,
                                octaneUsed, octaneRequired: engine.cfg.octaneRequired });
    const pm = this.misfireProb({ gap_mm: plugGap_mm, gapSpec_mm: MANUAL_DATA.sparkPlugGap_mm[engine.key], plugWear, coilHealth, boost_kPa: engine.boost_kPa() });
    const knocks = this.poisson(N * pk), misfires = this.poisson(N * pm);
    engine.health.knockRetard = clamp(engine.health.knockRetard + knocks * 0.5 - dt * 1.5, 0, 8);
    engine.health.misfireFrac = clamp(misfires / Math.max(N, 1), 0, 1);
    return { knocks, misfires, pk, pm };
  }
}
