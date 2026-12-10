// =====================================================================================
// camaro_fuel.mjs - Combustible, octanaje, ponchaduras de llanta y arranque (logica pura, sin DOM; se prueba en Node)
//
//  FuelSystem   · tanque de 72 L (manual 2017 p.352) con mezcla de octanaje al recargar, consumo real (lo calcula la fisica),
//                 cabeceo/"pistoneo" (knock): el ECU retrasa el encendido cuando el octanaje es menor al requerido -> menos par.
//                 Magna 87 · Premium 91 · Premium 93 (referencia del manual). Precios en MXN REFERENCIALES (editables).
//  TireHazards  · ponchadura lenta (clavo), reventon y fuga por valvula. Riesgo por km configurable + escombros en carretera
//                 + boton de ponchadura manual. La perdida de presion reduce el agarre, sube la resistencia al rodamiento y jala el auto.
//  Ignition     · llave OFF/ACC/ON/START: marcha real (cranking ~0.9 s) que gasta bateria; no arranca sin gasolina ni con bateria debil.
//  Modelo, no mediciones: el efecto del octanaje es una ESTIMACION (-1.2 % de par por grado de retraso, tope 8 grados).
// =====================================================================================
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const FUELS = {
  magna87: { key: 'magna87', name: 'Magna (87 octanos)', oct: 87, price: 24.0 },
  premium91: { key: 'premium91', name: 'Premium (91 octanos)', oct: 91, price: 26.2 },
  premium93: { key: 'premium93', name: 'Premium 93 (referencia del manual)', oct: 93, price: 28.0 },
};
export const TANK_L = 72;

export class FuelSystem {
  /** A: AppState (usa A.vehicle, A.inputs) · opts.seed para pruebas */
  constructor(A, opts = {}) {
    this.A = A; this.rng = mulberry32(opts.seed ?? 7);
    this.octane = 93;                 // octanaje de lo que hay en el tanque (mezcla)
    this.retard_deg = 0; this.knockRate = 0; this.onKnock = null; this.outOfFuel = false;
    this.trip = { km: 0, liters: 0, spent: 0 };
    this._lastFuel = null; this._lastOdo = null; this._knockAcc = 0;
    this.lastFill = null;
  }
  get v() { return this.A.vehicle; }
  gap() { const v = this.v; return v ? Math.max(0, v.engine.cfg.octaneRequired - this.octane) : 0; }
  /** carga del motor 0..1 usada por el ECU (turbo: presion de sobrealimentacion; atmosferico: mariposa) */
  load() { const v = this.v, E = v.engine; const thr = clamp((this.A.inputs && this.A.inputs.throttle) || 0, 0, 1); return E.cfg.turbo ? clamp(0.25 * thr + 0.75 * E.boostFrac, 0, 1) : thr; }
  /** retraso objetivo del encendido (grados) */
  retardTarget() { return clamp(this.gap() * 0.85 * (0.15 + 0.85 * this.load()) * smooth(900, 2500, this.v.engine.rpm()), 0, 8); }
  torqueLossPct() { return 1.2 * this.retard_deg; }
  /** carga gasolina. liters: numero o 'full'. Solo con el auto detenido y el motor apagado. */
  refuel(key, liters = 'full') {
    const v = this.v, f = FUELS[key]; if (!f) return { ok: false, reason: 'combustible desconocido' };
    if (Math.abs(v.s.vx) > 0.3) return { ok: false, reason: 'detén el auto' };
    if (v.engine.running) return { ok: false, reason: 'apaga el motor para cargar gasolina' };
    const room = Math.max(0, TANK_L - v.fuel_L); const add = liters === 'full' ? room : clamp(+liters || 0, 0, room);
    if (add < 0.01) return { ok: false, reason: 'el tanque ya está lleno' };
    const have = v.fuel_L; this.octane = (have * this.octane + add * f.oct) / (have + add);
    v.fuel_L = have + add; this.outOfFuel = false;
    const cost = add * f.price; this.trip.spent += cost; this.lastFill = { liters: add, cost, fuel: f.name, octane: this.octane };
    return { ok: true, liters: add, cost, octane: this.octane, fuel: f.name };
  }
  update(dt) {
    const v = this.v; if (!v) return; const E = v.engine;
    // registro de viaje
    if (this._lastFuel !== null) { const dl = this._lastFuel - v.fuel_L; if (dl > 0) this.trip.liters += dl; }
    if (this._lastOdo !== null) this.trip.km += Math.max(0, (v.odometer_m - this._lastOdo) / 1000);
    this._lastFuel = v.fuel_L; this._lastOdo = v.odometer_m;
    // sin gasolina el motor se ahoga
    if (v.fuel_L <= 0.02) { if (E.running) { E.running = false; } this.outOfFuel = true; }
    // octanaje -> retraso del encendido -> par
    const tgt = E.running ? this.retardTarget() : 0, k = 1 - Math.exp(-dt / (tgt > this.retard_deg ? 0.5 : 1.8));
    this.retard_deg += (tgt - this.retard_deg) * k; this.retard_deg = clamp(this.retard_deg, 0, 8);
    E.health.knockRetard = this.retard_deg;
    // golpeteo audible (pistoneo): solo con octanaje bajo y carga alta
    this.knockRate = E.running ? this.gap() * Math.pow(this.load(), 1.5) * 3.2 : 0;
    this._knockAcc += this.knockRate * dt; while (this._knockAcc >= 1) { this._knockAcc -= 1; if (this.onKnock) this.onKnock(); }
  }
  consumption_L100() { return this.trip.km > 0.2 ? (this.trip.liters / this.trip.km) * 100 : null; }
  resetTrip() { this.trip = { km: 0, liters: 0, spent: 0 }; }
  range_km() { const c = this.consumption_L100() || 11; return this.v.fuel_L / c * 100; }
}

// =====================================================================================
export const TIRE_RISK = {
  off: { name: 'Apagado', perKm: 0 }, real: { name: 'Realista (1 cada ~2 500 km)', perKm: 1 / 2500 },
  low: { name: 'Bajo (1 cada ~300 km)', perKm: 1 / 300 }, high: { name: 'Alto (1 cada ~25 km)', perKm: 1 / 25 },
};
export const PUNCTURE = { nail: { name: 'Clavo (fuga lenta)', rate: [0.9, 2.6] }, blowout: { name: 'Reventón', rate: [30, 55] }, valve: { name: 'Válvula (fuga muy lenta)', rate: [0.25, 0.5] } };
const CODES = ['FL', 'FR', 'RL', 'RR'];

export class TireHazards {
  constructor(A, opts = {}) {
    this.A = A; this.rng = mulberry32(opts.seed ?? 11); this.risk = opts.risk || 'low';
    this.state = CODES.map(() => ({ leak: 0, kind: null }));       // leak: fraccion de presion perdida por segundo * presion nominal (kPa/s)
    this.events = []; this.onEvent = null; this.km = 0; this.spare = true; this._pending = null;
  }
  get v() { return this.A.vehicle; }
  setRisk(k) { if (TIRE_RISK[k]) this.risk = k; }
  isFlat(i) { return (this.v.tires[i].loss || 0) > 0.55; }
  anyFlat() { return CODES.some((_, i) => this.isFlat(i)); }
  /** pincha la llanta i (0 FL,1 FR,2 RL,3 RR) */
  puncture(i, kind = 'nail') {
    const P = PUNCTURE[kind]; if (!P || i < 0 || i > 3) return false; const st = this.state[i];
    st.kind = kind; st.leak = P.rate[0] + this.rng() * (P.rate[1] - P.rate[0]);
    const ev = { i, code: CODES[i], kind, name: P.name, t: this.v.s.t }; this.events.push(ev); if (this.onEvent) this.onEvent(ev); return true;
  }
  /** cambia por la refaccion / repara y reinfla a presion nominal */
  repair(i) { const t = this.v.tires[i]; t.loss = 0; this.state[i] = { leak: 0, kind: null }; this.v.tires[i].wear = Math.min(this.v.tires[i].wear, 0.9); return true; }
  repairAll() { CODES.forEach((_, i) => this.repair(i)); }
  /** el auto paso sobre un escombro con la rueda i: probabilidad de ponchadura */
  debrisHit(i, prob = 0.35) { if (this.risk === 'off') return false; if (this.rng() < prob) return this.puncture(i, this.rng() < 0.18 ? 'blowout' : 'nail'); return false; }
  update(dt) {
    const v = this.v; if (!v) return; const ds = Math.abs(v.s.vx) * dt; this.km += ds / 1000;
    const R = TIRE_RISK[this.risk];
    if (R.perKm > 0 && ds > 0) {                                   // riesgo por km, repartido entre las 4 llantas (las traseras cargan algo mas)
      const p = R.perKm * (ds / 1000);
      if (this.rng() < p) { const i = Math.floor(this.rng() * 4); if (!this.state[i].kind) this.puncture(i, this.rng() < 0.12 ? 'blowout' : (this.rng() < 0.2 ? 'valve' : 'nail')); }
    }
    for (let i = 0; i < 4; i++) {
      const st = this.state[i], t = v.tires[i];
      if (st.leak > 0) { const pOpt = t.pOpt; t.loss = clamp((t.loss || 0) + (st.leak * dt) / pOpt, 0, 0.97); if (t.loss >= 0.97) st.leak = 0; }
    }
    // la rueda ponchada aumenta el arrastre
    let drag = 0; for (let i = 0; i < 4; i++) drag += (v.tires[i].loss || 0) * 260;
    v.extraResist_N = (v._baseExtraResist || 0) + drag;
  }
  summary() { return CODES.map((c, i) => ({ code: c, loss: this.v.tires[i].loss || 0, flat: this.isFlat(i), kind: this.state[i].kind, kPa: this.v.tires[i].pressure })); }
}

// =====================================================================================
export class Ignition {
  /** A: AppState. Estados: 'OFF' | 'ACC' | 'ON' | 'START' (momentaneo). */
  constructor(A) { this.A = A; this.state = 'ON'; this.crankT = 0; this.onCrank = null; this.onStart = null; this.onStop = null; this.msg = ''; this.fail = null; }
  get v() { return this.A.vehicle; }
  /** gira la llave hacia 'ON'/'ACC'/'OFF'; OFF apaga el motor */
  turn(to) {
    const E = this.v.engine;
    if (to === 'OFF') { this.state = 'OFF'; if (E.running) { E.running = false; if (this.onStop) this.onStop(); } this.crankT = 0; this.msg = ''; return true; }
    if (to === 'ACC' || to === 'ON') { this.state = to; return true; }
    return false;
  }
  /** mantener en START: devuelve false si no puede arrancar */
  start() {
    const v = this.v, E = v.engine, el = this.A.body && this.A.body.elec; this.fail = null;
    if (E.running) { this.msg = 'El motor ya está en marcha'; return false; }
    if (this.state === 'OFF') this.state = 'ON';
    const gear = (this.A.inputs && this.A.inputs.gear) || v.trans.mode; if (gear !== 'P' && gear !== 'N') { this.fail = 'gear'; this.msg = 'Pon la palanca en P o N para arrancar'; return false; }
    if (this.A.electricDead || (el && (el.voltage < 9.6 || el.soc < 0.06))) { this.fail = 'battery'; this.msg = 'Batería débil: no hay corriente para la marcha'; if (this.onCrank) this.onCrank({ weak: true }); return false; }
    if (v.fuel_L <= 0.02) { this.fail = 'fuel'; this.msg = 'Sin gasolina: la marcha gira pero no enciende'; this.crankT = 1.6; if (this.onCrank) this.onCrank({ noFuel: true }); return false; }
    this.state = 'START'; this.crankT = 0.85 + Math.random() * 0.35; if (this.onCrank) this.onCrank({}); this.msg = 'Arrancando…'; return true;
  }
  update(dt) {
    if (this.state !== 'START') return;
    const v = this.v, E = v.engine, el = this.A.body && this.A.body.elec;
    this.crankT -= dt;
    if (el) el.soc = Math.max(0, el.soc - dt * 0.0045);          // la marcha gasta ~200 A
    E.omega = Math.max(E.omega, (200 * 2 * Math.PI) / 60);        // gira el motor a ~200 rpm
    if (this.crankT <= 0) { this.state = 'ON'; E.running = true; E.omega = Math.max(E.omega, (E.cfg.idleRpm * 1.5 * 2 * Math.PI) / 60); E.idleInt = 0; this.msg = ''; if (this.onStart) this.onStart(); }
  }
}
