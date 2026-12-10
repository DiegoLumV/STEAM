// =====================================================================================
// camaro_cluster.mjs - Tablero de instrumentos (cluster) y Centro de Informacion del Conductor (DIC)
// Lee la telemetria de CamaroVehicle + BodySystems + DamageModel y produce lo que dibuja el tablero.
// Los textos de DIC marcados [manual] estan literalmente en el manual del propietario 2017.
// =====================================================================================
import { clamp, interp1, rpm2rad, G, MANUAL_DATA } from './camaro_physics.mjs';

export const DIC = {   // [manual] = texto verificado en el manual extraido
  DOOR_OPEN: 'DOOR OPEN', HOOD_OPEN: 'HOOD OPEN', TRUNK_OPEN: 'TRUNK OPEN',                     // [manual]
  FUEL_LOW: 'FUEL LEVEL LOW',                                                                       // [manual]
  OIL_PRESSURE: 'OIL PRESSURE LOW - STOP ENGINE', OIL_LOW: 'ENGINE OIL LOW - ADD OIL',              // [manual]
  OVERHEAT: 'ENGINE OVERHEATING - IDLE ENGINE', POWER_REDUCED: 'ENGINE POWER IS REDUCED',            // [manual]
  OIL_SOON: 'CHANGE ENGINE OIL SOON',                                                                // [manual]
  LOW_BATTERY: 'LOW BATTERY', BATTERY_SAVER: 'BATTERY SAVER ACTIVE', CHARGING: 'SERVICE BATTERY CHARGING SYSTEM',   // [manual]
  BRAKE_FLUID: 'BRAKE FLUID LOW', RELEASE_PARK: 'RELEASE PARKING BRAKE',                             // [manual]
  STABILITRAK: 'SERVICE STABILITRAK', TIRE_MONITOR: 'SERVICE TIRE MONITOR',                          // [manual]
  TRANS_HOT: 'TRANSMISSION HOT - SLOW DOWN',                                                         // [manual]
};
const EST = { speedoBias: 0.03, speedoTau: 0.10, tachTau: 0.04, fuelTau: 3.0, lowFuel_L: 7.5, oilWarn_kPa: 30, tpmsWarnFrac: 0.75, oilLifeKm: 12000 };

export class InstrumentCluster {
  /** vehicle: CamaroVehicle - body: BodySystems - damage: DamageModel (opcional) */
  constructor(vehicle, body, damage = null, opts = {}) {
    Object.assign(this, { v: vehicle, body, damage });
    this.units = opts.units ?? 'kmh';
    this.RnomF = opts.nominalRadius_m ?? vehicle.tires[0].R;     // radio con el que el ECU calcula la velocidad (llanta de fabrica)
    this.ignition = true; this.odo_km = opts.odometer_km ?? 0; this.tripA_km = 0; this.tripB_km = 0;
    this.speed = 0; this.rpm = 0; this.fuelDisp = 0; this.coolDisp = 0; this.boostKpa = 0;
    this.fuelUsedTrip_L = 0; this.tripDist_km = 0; this.instLp100 = 0; this.oilLife = 1; this.t = 0; this.fuelPrev = vehicle.fuel_L;
    this.tcsActive = false; this.stabFault = false;
  }
  update(dt, input = {}) {
    const v = this.v, E = v.engine, s = v.s, T = v.telemetry();
    this.t += dt;
    // --- velocimetro: velocidad por sensores de rueda delantera (no motrices) x radio NOMINAL x sesgo normativo ---
    const wF = (s.w[0] + s.w[1]) / 2, sensed = Math.abs(wF) * this.RnomF * (1 + EST.speedoBias);       // m/s
    const a = 1 - Math.exp(-dt / EST.speedoTau);
    this.speed += (sensed - this.speed) * a;
    const spdKmh = this.speed * 3.6, spdShown = this.units === 'mph' ? spdKmh / 1.609344 : spdKmh;
    // el odometro usa el MISMO sensor: acumula con el mismo error
    const dKm = (this.speed * dt) / 1000; this.odo_km += dKm; this.tripA_km += dKm; this.tripB_km += dKm; this.tripDist_km += dKm;
    // --- tacometro ---
    this.rpm += (E.rpm() - this.rpm) * (1 - Math.exp(-dt / EST.tachTau));
    // --- combustible: sensor con chapoteo (slosh), amortiguado; sube al encender y baja a vacio al apagar ---
    const sender = clamp(v.fuel_L / MANUAL_DATA.fuelTank_L - 0.02 * T.ay_g - 0.015 * T.ax_g, 0, 1);
    const fTarget = this.ignition ? sender : 0;
    this.fuelDisp += (fTarget - this.fuelDisp) * (1 - Math.exp(-dt / EST.fuelTau));
    const used = Math.max(0, this.fuelPrev - v.fuel_L); this.fuelPrev = v.fuel_L; this.fuelUsedTrip_L += used;
    const fuelRate_Lh = T.fuelRate_Lh;
    const instRaw = spdKmh > 5 ? (fuelRate_Lh / spdKmh) * 100 : NaN;           // L/100 km
    this.instLp100 = Number.isNaN(instRaw) ? NaN : (Number.isNaN(this.instLp100) ? instRaw : this.instLp100 + (instRaw - this.instLp100) * (1 - Math.exp(-dt / 1.0)));
    const avgLp100 = this.tripDist_km > 0.05 ? (this.fuelUsedTrip_L / this.tripDist_km) * 100 : NaN;
    const range_km = Number.isFinite(avgLp100) && avgLp100 > 0 ? (v.fuel_L / avgLp100) * 100 : NaN;
    // --- temperatura: la aguja real se queda en la zona media entre ~85 y ~104 C ---
    const coolFrac = interp1([[40, 0], [75, 0.30], [85, 0.50], [104, 0.52], [112, 0.75], [125, 1]], E.tCool);
    this.coolDisp += (coolFrac - this.coolDisp) * (1 - Math.exp(-dt / 1.5));
    // --- manometro de turbo: vacio con acelerador parcial, boost con carga ---
    const vac = -(1 - clamp(T.torque_Nm / Math.max(1, E.torqueWOT(E.rpm())), 0, 1)) * 65;
    const target = T.boost_kPa > 5 ? T.boost_kPa : vac;
    this.boostKpa += (target - this.boostKpa) * (1 - Math.exp(-dt / 0.15));
    // --- vida del aceite (algoritmo simple: km, temperatura y carga) ---
    const hot = E.tOil > 105 ? 1.8 : 1, cold = E.tOil < 60 ? 1.5 : 1;
    this.oilLife = Math.max(0, this.oilLife - (dKm / EST.oilLifeKm) * hot * cold * (1 + 0.8 * clamp(T.boost_kPa / 100, 0, 1)));
    // --- luces testigo y mensajes ---
    const L = this.body ? this.body.lights : {}, bat = this.body ? this.body.elec : { altFault: false, voltage: 12.6 }, lamps = [], msgs = [];
    const lamp = (id, on, color, flash = false) => lamps.push({ id, on: !!on, color, flash });
    const lowTire = T.tirePressure_kPa.some((p) => p < EST.tpmsWarnFrac * v.tires[0].pOpt);
    const abs = T.absActive, tcs = v.tcsF < 0.9;
    const overheat = E.tCool > 115, oilP = E.running && E.oilPressure_kPa < EST.oilWarn_kPa && E.rpm() > 400;
    const charging = E.running && bat.altFault, lowV = bat.voltage < 11.8;
    lamp('engine_oil_pressure', oilP, 'red'); lamp('coolant_hot', overheat, 'red'); lamp('battery', charging || lowV, 'red');
    lamp('brake', (this.body && this.body.lever === 'P') || input.handbrake, 'red'); lamp('check_engine', E.health.misfireFrac > 0.02 || E.health.knockRetard > 4, 'amber', E.health.misfireFrac > 0.1);
    lamp('stabilitrak', tcs || abs, 'amber', tcs || abs); lamp('tpms', lowTire, 'amber'); lamp('low_fuel', v.fuel_L <= EST.lowFuel_L, 'amber');
    if (this.body) {
      lamp('door_ajar', this.body.doors.L.angle > 0.01 || this.body.doors.R.angle > 0.01, 'red');
      lamp('hood_ajar', this.body.hood.angle > 0.01, 'red');
      lamp('trunk_ajar', this.body.trunk.angle > 0.01, 'red');
      lamp('high_beam', L.highBeam, 'blue');
      lamp('low_beam', L.lowBeam, 'green');
      lamp('turn_left', L.turnL, 'green', true);
      lamp('turn_right', L.turnR, 'green', true);
      if (this.body.doors.L.angle > 0.01 || this.body.doors.R.angle > 0.01) msgs.push(DIC.DOOR_OPEN);
      if (this.body.hood.angle > 0.01) msgs.push(DIC.HOOD_OPEN);
      if (this.body.trunk.angle > 0.01) msgs.push(DIC.TRUNK_OPEN);
    }
    if (oilP) msgs.unshift(DIC.OIL_PRESSURE);
    if (overheat) msgs.unshift(DIC.OVERHEAT);
    if (E.health.torqueFactor < 0.9 || E.tCool > 120) msgs.push(DIC.POWER_REDUCED);
    if (E.oilLevel < 0.4) msgs.push(DIC.OIL_LOW); else if (this.oilLife < 0.1) msgs.push(DIC.OIL_SOON);
    if (v.fuel_L <= EST.lowFuel_L) msgs.push(DIC.FUEL_LOW);
    if (charging) msgs.push(DIC.CHARGING); else if (lowV) msgs.push(DIC.LOW_BATTERY);
    if (this.body && this.body.lever === 'P' && Math.abs(s.vx) > 1) msgs.push(DIC.RELEASE_PARK);
    if (this.damage?.coolantFraction !== undefined && this.damage.coolantFraction < 0.6) msgs.push('COOLANT LEVEL LOW');
    if (v.fluid.boiling) msgs.push(DIC.BRAKE_FLUID);
    if (this.stabFault) msgs.push(DIC.STABILITRAK);
    const gear = T.gear;
    return {
      speed: spdShown, speedUnit: this.units === 'mph' ? 'mph' : 'km/h', trueSpeed_kmh: Math.abs(s.vx) * 3.6, speedError_pct: Math.abs(s.vx) > 1 ? ((this.speed / Math.abs(s.vx)) - 1) * 100 : NaN,
      rpm: this.rpm, redlineRpm: E.cfg.redlineRpm, tachWarning: this.rpm > E.cfg.redlineRpm - 300,
      fuelFrac: this.fuelDisp, fuelLiters: v.fuel_L, fuelDoorSide: 'R',
      instFuel: Number.isNaN(this.instLp100) ? { value: fuelRate_Lh, unit: 'L/h' } : { value: this.instLp100, unit: 'L/100km' },
      avgFuel_Lp100: avgLp100, range_km, coolantNeedle: this.coolDisp, coolantC: E.tCool, oilPressure_kPa: E.oilPressure_kPa, boost_kPa: this.boostKpa,
      voltage: bat.voltage, gear: this.body ? (this.body.lever === 'D' ? `D${gear}` : this.body.lever) : gear, odo_km: this.odo_km, tripA_km: this.tripA_km, tripB_km: this.tripB_km,
      oilLife_pct: this.oilLife * 100, lamps, messages: msgs, ambientC: v.env.ambientC, cabinC: this.body ? this.body.hvac.cabinC : 22,
    };
  }
  resetTrip(which = 'A') { if (which === 'A') this.tripA_km = 0; else this.tripB_km = 0; }
  resetAverage() { this.fuelUsedTrip_L = 0; this.tripDist_km = 0; }
}
