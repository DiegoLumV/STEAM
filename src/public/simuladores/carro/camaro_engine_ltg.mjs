// =====================================================================================
// camaro_engine_ltg.mjs - Motor GM Ecotec LTG 2.0L turbo (el del Camaro 2016-2023 LT)
// Estructura de desensamblaje con efectos sobre la fisica.
//  verified:'web'   -> confirmado en las fuentes buscadas (GM Authority, GM Powered Solutions, JEGS, fichas)
//  verified:'arch'  -> componente estandar de esta arquitectura (conocimiento general), no citado en esas fuentes
//  torque_Nm:null   -> NO tengo el valor oficial: consultalo en el manual de servicio GM antes de usar un numero
// =====================================================================================
export const LTG_FACTS = {   // todos verificados en busqueda web
  displacement_cc: 1998, bore_mm: 86.0, stroke_mm: 86.0, firingOrder: [1, 3, 4, 2], compression: '9.5:1 (una fuente de GM Authority dice 9.2:1)',
  power: '275 hp a 5,600 rpm', torque: '295 lb-ft (400 N*m) de 3,000 a 4,500 rpm', valvetrain: 'DOHC 16 valvulas con fases de levas variables (DCVCP), cadena de distribucion',
  fuelSystem: 'inyeccion directa (inyectores debajo de los puertos)', turbo: 'twin-scroll con wastegate electronico y valvula de bypass electronica',
  block: 'aluminio fundido en arena con camisas fundidas en sitio', pistons: 'aluminio fundido ligero', exhaustManifold: 'acero inoxidable fundido, integrado en la culata',
  vacuumPump: 'accionada por el arbol de levas de escape, atras de la culata', oil: 'SAE 5W-30 (manual 2017: 4.7 L sin enfriador, 5.2 L con enfriador)',
};
const f = (count, size, torque_Nm = null) => ({ count, size, torque_Nm });
export const LTG_PARTS = [
  // id, nombre, grupo, requiere haber quitado antes, masa EST (kg), sujetadores, efecto al quitarlo/danarlo, verificado
  { id: 'engine_cover', name: 'Cubierta superior', group: 'externo', after: [], mass: 1.0, fasteners: [f(4, 'M6')], effect: null, verified: 'arch' },
  { id: 'oil_cap', name: 'Tapon de llenado de aceite', group: 'lubricacion', after: ['engine_cover'], mass: 0.05, fasteners: [], effect: { oilSplash: true }, verified: 'arch' },
  { id: 'dipstick', name: 'Varilla de nivel', group: 'lubricacion', after: [], mass: 0.05, fasteners: [], effect: { crankcaseOpen: true }, verified: 'arch' },
  { id: 'air_filter', name: 'Filtro de aire', group: 'admision', after: [], mass: 0.4, fasteners: [f(4, 'tornillo caja')], effect: { dirtyAir: 1 }, verified: 'arch' },
  { id: 'maf', name: 'Sensor MAF', group: 'admision', after: ['air_filter'], mass: 0.1, fasteners: [f(2, 'T20')], effect: { limp: true, dtc: 'P0101' }, verified: 'arch' },
  { id: 'throttle_body', name: 'Cuerpo de aceleracion', group: 'admision', after: ['maf'], mass: 1.2, fasteners: [f(4, 'M6')], effect: { cannotRun: true }, verified: 'arch' },
  { id: 'intercooler_piping', name: 'Tuberia del intercooler', group: 'turbo', after: ['air_filter'], mass: 1.5, fasteners: [f(6, 'abrazadera')], effect: { boostLeak: 1 }, verified: 'arch' },
  { id: 'intake_manifold', name: 'Multiple de admision', group: 'admision', after: ['throttle_body'], mass: 4.0, fasteners: [f(6, 'M6')], effect: { cannotRun: true }, verified: 'arch' },
  { id: 'ignition_coils', name: 'Bobinas de encendido (x4)', group: 'encendido', after: ['engine_cover'], mass: 0.8, fasteners: [f(4, 'M6')], effect: { misfire: 1 }, verified: 'arch' },
  { id: 'spark_plugs', name: 'Bujias (x4) - gap 0.75-0.90 mm (manual)', group: 'encendido', after: ['ignition_coils'], mass: 0.2, fasteners: [f(4, 'bujia')], effect: { cannotRun: true }, verified: 'arch' },
  { id: 'fuel_rail_injectors', name: 'Riel e inyectores directos', group: 'combustible', after: ['intake_manifold'], mass: 1.6, fasteners: [f(4, 'M6')], effect: { cannotRun: true, fuelLeak: true }, verified: 'web' },
  { id: 'hp_fuel_pump', name: 'Bomba de combustible de alta presion', group: 'combustible', after: ['intake_manifold'], mass: 0.7, fasteners: [f(3, 'M6')], effect: { cannotRun: true }, verified: 'arch' },
  { id: 'valve_cover', name: 'Tapa de valvulas', group: 'culata', after: ['ignition_coils', 'fuel_rail_injectors'], mass: 2.0, fasteners: [f(14, 'M6')], effect: { oilLeak: 0.2 }, verified: 'arch' },
  { id: 'vacuum_pump', name: 'Bomba de vacio (sobre leva de escape)', group: 'culata', after: ['valve_cover'], mass: 0.6, fasteners: [f(3, 'M6')], effect: { brakeBoostLoss: true }, verified: 'web' },
  { id: 'camshafts', name: 'Arboles de levas admision y escape (DOHC)', group: 'culata', after: ['valve_cover', 'timing_chain_cover'], mass: 4.4, fasteners: [f(10, 'capuchones')], effect: { cannotRun: true }, verified: 'web' },
  { id: 'cam_phasers', name: 'Fasadores de levas (DCVCP)', group: 'culata', after: ['valve_cover'], mass: 1.0, fasteners: [f(2, 'perno central')], effect: { cannotRun: true }, verified: 'web' },
  { id: 'turbo', name: 'Turbo twin-scroll', group: 'turbo', after: ['intercooler_piping', 'exhaust_downpipe'], mass: 9.0, fasteners: [f(4, 'M8'), f(2, 'lineas')], effect: { boostLost: true }, verified: 'web' },
  { id: 'wastegate_actuator', name: 'Actuador de wastegate electronico', group: 'turbo', after: ['turbo'], mass: 0.4, fasteners: [f(2, 'M6')], effect: { boostUncontrolled: true }, verified: 'web' },
  { id: 'bypass_valve', name: 'Valvula bypass electronica', group: 'turbo', after: ['intercooler_piping'], mass: 0.3, fasteners: [f(2, 'M6')], effect: { compressorSurge: true }, verified: 'web' },
  { id: 'exhaust_downpipe', name: 'Downpipe / escape', group: 'escape', after: [], mass: 6.0, fasteners: [f(3, 'M10')], effect: { exhaustLoud: true }, verified: 'arch' },
  { id: 'cylinder_head', name: 'Culata de aluminio con multiple de escape integrado de acero inoxidable', group: 'culata', after: ['camshafts', 'cam_phasers', 'vacuum_pump', 'turbo', 'spark_plugs', 'intake_manifold', 'fuel_rail_injectors'], mass: 17.0, fasteners: [f(10, 'pernos de culata (TTY)')], effect: { cannotRun: true }, verified: 'web' },
  { id: 'head_gasket', name: 'Junta de culata', group: 'culata', after: ['cylinder_head'], mass: 0.2, fasteners: [], effect: { cannotRun: true }, verified: 'arch' },
  { id: 'timing_chain_cover', name: 'Tapa de distribucion', group: 'distribucion', after: ['accessory_belt', 'water_pump'], mass: 3.5, fasteners: [f(12, 'M8')], effect: { oilLeak: 0.5 }, verified: 'arch' },
  { id: 'timing_chain', name: 'Cadena de distribucion', group: 'distribucion', after: ['timing_chain_cover'], mass: 1.2, fasteners: [], effect: { cannotRun: true }, verified: 'web' },
  { id: 'accessory_belt', name: 'Banda de accesorios', group: 'accesorios', after: [], mass: 0.3, fasteners: [], effect: { noAlternator: true, noWaterPump: true, noAC: true }, verified: 'arch' },
  { id: 'alternator', name: 'Alternador', group: 'accesorios', after: ['accessory_belt'], mass: 5.5, fasteners: [f(3, 'M10')], effect: { noAlternator: true }, verified: 'arch' },
  { id: 'ac_compressor', name: 'Compresor de A/C', group: 'accesorios', after: ['accessory_belt'], mass: 6.0, fasteners: [f(4, 'M8')], effect: { noAC: true }, verified: 'arch' },
  { id: 'water_pump', name: 'Bomba de agua', group: 'enfriamiento', after: ['accessory_belt'], mass: 3.0, fasteners: [f(6, 'M8')], effect: { noCoolantFlow: true }, verified: 'arch' },
  { id: 'thermostat', name: 'Termostato', group: 'enfriamiento', after: [], mass: 0.3, fasteners: [f(3, 'M6')], effect: { thermostatMissing: true }, verified: 'arch' },
  { id: 'oil_filter', name: 'Filtro de aceite', group: 'lubricacion', after: [], mass: 0.4, fasteners: [], effect: { oilLeak: 1 }, verified: 'arch' },
  { id: 'oil_pan', name: 'Carter de aceite', group: 'lubricacion', after: ['oil_filter'], mass: 3.0, fasteners: [f(16, 'M6')], effect: { oilLeak: 5 }, verified: 'arch' },
  { id: 'oil_pump', name: 'Bomba de aceite', group: 'lubricacion', after: ['oil_pan'], mass: 1.2, fasteners: [f(3, 'M8')], effect: { noOilPressure: true }, verified: 'arch' },
  { id: 'pistons_rods', name: 'Pistones de aluminio con bielas (x4)', group: 'bloque', after: ['cylinder_head', 'oil_pan'], mass: 4.8, fasteners: [f(8, 'tapas de biela')], effect: { cannotRun: true }, verified: 'web' },
  { id: 'crankshaft', name: 'Ciguenal', group: 'bloque', after: ['pistons_rods', 'timing_chain'], mass: 13.0, fasteners: [f(10, 'tapas de bancada')], effect: { cannotRun: true }, verified: 'arch' },
  { id: 'block', name: 'Bloque de aluminio (camisas fundidas en sitio)', group: 'bloque', after: ['crankshaft', 'head_gasket'], mass: 26.0, fasteners: [], effect: { cannotRun: true }, verified: 'web' },
  { id: 'starter', name: 'Motor de arranque', group: 'accesorios', after: [], mass: 4.0, fasteners: [f(2, 'M10')], effect: { noStart: true }, verified: 'arch' },
];
export class EngineAssembly {
  constructor(engine, vehicle = null) { this.engine = engine; this.vehicle = vehicle; this.removed = new Set(); this.byId = Object.fromEntries(LTG_PARTS.map((p) => [p.id, p])); }
  /** Piezas que hay que quitar antes (las que sigan instaladas) */
  blockers(id) { return this.byId[id].after.filter((a) => !this.removed.has(a)); }
  canRemove(id) { return !this.removed.has(id) && this.blockers(id).length === 0; }
  remove(id) { if (!this.canRemove(id)) return { ok: false, blockers: this.blockers(id) }; this.removed.add(id); return { ok: true, effects: this.effects() }; }
  /** Piezas que van DEBAJO de id (su retiro exige haber quitado id antes) */
  beneath(id) { return LTG_PARTS.filter((p) => p.after.includes(id)).map((p) => p.id); }
  install(id) {
    if (!this.removed.has(id)) return { ok: false, reason: 'ya instalada' };
    const missing = this.beneath(id).filter((b) => this.removed.has(b));                 // la base debe estar montada antes de poner la pieza encima
    if (missing.length) return { ok: false, reason: 'primero instala: ' + missing.join(', ') };
    const above = this.byId[id].after.filter((a) => !this.removed.has(a));              // y nada de lo que iba encima puede estar ya puesto
    if (above.length) return { ok: false, reason: 'primero quita: ' + above.join(', ') };
    this.removed.delete(id); return { ok: true, effects: this.effects() };
  }
  mass_kg() { return LTG_PARTS.filter((p) => !this.removed.has(p.id)).reduce((s, p) => s + p.mass, 0); }
  /** Efectos combinados de las piezas faltantes sobre el motor */
  effects() {
    const e = { canRun: true, canStart: true, torqueFactor: 1, oilLeak_Lph: 0, boostMax_kPa: this.engine.cfg.maxBoost_kPa, dtcs: [], flags: [] };
    for (const id of this.removed) {
      const ef = this.byId[id].effect; if (!ef) continue;
      if (ef.cannotRun) e.canRun = false; if (ef.noStart) e.canStart = false;
      if (ef.limp) { e.torqueFactor *= 0.6; e.dtcs.push(ef.dtc); }
      if (ef.misfire) e.torqueFactor *= 0.75; if (ef.boostLost) e.boostMax_kPa = 0; if (ef.boostLeak) e.boostMax_kPa *= 0.5;
      if (ef.oilLeak) e.oilLeak_Lph += ef.oilLeak; if (ef.noOilPressure) e.flags.push('noOilPressure');
      for (const k of ['noAlternator', 'noWaterPump', 'noAC', 'noCoolantFlow', 'brakeBoostLoss', 'fuelLeak', 'dirtyAir', 'compressorSurge', 'boostUncontrolled']) if (ef[k]) e.flags.push(k);
    }
    return e;
  }
  /** Aplica los efectos al motor de la simulacion (llamar cada frame o al quitar/poner piezas) */
  apply(dt = 0) {
    const e = this.effects(), E = this.engine;
    E.health.torqueFactor = Math.min(E.health.torqueFactor, e.torqueFactor);
    E.cfg = { ...E.cfg, maxBoost_kPa: e.boostMax_kPa };
    if (!e.canRun && E.running) E.running = false;
    if (e.oilLeak_Lph > 0 && dt > 0) E.oilLevel = Math.max(0, E.oilLevel - (e.oilLeak_Lph / 3600 * dt) / 4.7);
    if (e.flags.includes('noOilPressure')) E.oilPressure_kPa = 0;
    if (this.vehicle && e.flags.includes('noAlternator') && this.vehicle.body?.elec) this.vehicle.body.elec.altFault = true;
    return e;
  }
}
