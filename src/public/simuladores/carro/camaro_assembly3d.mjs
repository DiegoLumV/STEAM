// =====================================================================================
// camaro_assembly3d.mjs - Orquestador de las piezas 3D procedurales del Camaro 1LS 2017
//   Une: ruedas+frenos (WheelSystem), bajos/suspension/escape/tanque (UnderSystem), motor LTG de 36 piezas (Engine3D),
//        bisagras/limitadores/fuelles/amortiguadores (HingeSystem) e interior completo funcional (InteriorSystem).
//   - Un solo PartRegistry; cada sistema falla de forma aislada (si uno revienta, los demas siguen).
//   - Enrutamiento de punteros (controles del interior), doble clic / Supr para desmontar, historial global (Ctrl+Z).
//   - Efectos sobre la fisica: sin transmision/flecha/semieje => motor en vacio; rueda faltante; direccion perdida; tanque ausente...
//   - Panel "Taller 3D" generado desde los grafos de dependencia de cada sistema.
// Uso (viewer.js):  const parts = new Parts3D(AppState, { selectMesh });  parts.build();  parts.install(container);
//   por cuadro:  eff = parts.filterInputs(inputs, dt);  body.update(dt, eff); vehicle.step(dt, eff); hud = cluster.update(dt, eff);
//                parts.setHud(hud); ...applyBodyPosesTo3D(); parts.update(dt);
// =====================================================================================
/* global B3 */
import { PartRegistry, notify, clamp, setGlbMaskActive } from './camaro_parts_common.mjs';
import { Fastener, suppressImpactDeformation } from './camaro_physics.mjs';
import { WheelSystem } from './camaro_wheels_brakes_3d.mjs';
import { UnderSystem, UNDER_DEFS, maskGlbUnder } from './camaro_undercarriage_3d.mjs';
import { Engine3D, maskGlbEngineBay } from './camaro_engine_3d.mjs';
import { HingeSystem, HINGE_DEFS, HINGE_AXES } from './camaro_hinges_3d.mjs';
import { InteriorSystem, INTERIOR_DEFS, maskGlbInterior, repivot } from './camaro_interior_3d.mjs';
import { BaySystem, BAY_DEFS, maskGlbFakes } from './camaro_bay_3d.mjs';
import { ElecSystem, ELEC_DEFS } from './camaro_electrical_3d.mjs';
import { CabinSystem, CABIN_DEFS } from './camaro_cabin_3d.mjs';
import { RearSystem, REAR_DEFS } from './camaro_rear_3d.mjs';
import { LampSystem, LAMP_DEFS } from './camaro_lamps_3d.mjs';

const V = (x, y, z) => new B3.Vector3(x, y, z);
const CORNERS = ['FL', 'FR', 'RL', 'RR'];
export const SYSTEM_TITLES = { engine: 'Motor LTG 2.0T', under: 'Bajos, suspension y escape', wheels: 'Ruedas y frenos', hinges: 'Bisagras y herrajes', interior: 'Interior', bay: 'Vano motor, carroceria y enfriamiento', elec: 'Sistema electrico y arnes', cabin: 'Columna de direccion y cinturones', rear: 'Cajuela y zaga (BIW trasera)', lamps: 'Faros y calaveras (sistema interno)' };

/** visible de verdad (la malla y todos sus padres) */
function visibleDeep(o) { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; }

export class Parts3D {
  /** A: AppState · opts: { selectMesh(mesh), onChange() } */
  constructor(A, opts = {}) {
    this.A = A; this.opts = opts; this.S = {}; this.errors = []; this.timings = {}; this.history = []; this.workshop = false; this.procedural = true; this.autoDrive = true; this._userVis = {}; this._cullT = 0; this.cullBay = true;
    this.reg = null; this.container = null; this._hoverT = 0; this._suppressClick = 0; this._tankOut = false; this._fx = {}; this._lastEffectsT = 0;
    this.ray = new B3.Raycaster(); this.ndc = new B3.Vector2();
  }

  // ------------------------------------------------------------------ construccion
  build() {
    const A = this.A, reg = this.reg = new PartRegistry(A), S = this.S;
    this._repivotBody();
    const step = (name, fn) => { const t0 = performance.now(); try { S[name] = fn(); } catch (e) { console.error('[Parts3D] fallo al construir ' + name, e); this.errors.push(`${name}: ${e.message}`); } this.timings[name] = performance.now() - t0; };
    step('wheels', () => new WheelSystem(reg, { Fastener }));
    step('under', () => new UnderSystem(reg, { wheels: S.wheels }));
    step('engine', () => (A.engineAssembly ? new Engine3D(reg, A.engineAssembly) : null));
    step('hinges', () => new HingeSystem(reg, {}));
    step('interior', () => new InteriorSystem(reg));
    step('bay', () => new BaySystem(reg));
    step('elec', () => new ElecSystem(reg));
    step('cabin', () => new CabinSystem(reg));
    step('rear', () => new RearSystem(reg));
    step('lamps', () => new LampSystem(reg));
    const t0 = performance.now(); let masked = 0;
    try { masked += maskGlbEngineBay(A); } catch (e) { this.errors.push('mask motor: ' + e.message); }
    try { masked += maskGlbUnder(A); } catch (e) { this.errors.push('mask bajos: ' + e.message); }
    try { masked += maskGlbInterior(A); } catch (e) { this.errors.push('mask interior: ' + e.message); }
    try { masked += maskGlbFakes(A); } catch (e) { this.errors.push('mask texturas falsas: ' + e.message); }
    this.timings.masks = performance.now() - t0; this.maskedTris = masked;
    this.stats = this.getStats();
    console.info(`[Parts3D] ${this.stats.meshes} mallas, ${this.stats.tris.toLocaleString()} triangulos en ${Object.entries(this.timings).map(([k, v]) => k + ' ' + v.toFixed(0) + 'ms').join(', ')}; ${masked} triangulos del GLB reemplazados` + (this.errors.length ? ' | ERRORES: ' + this.errors.join(' ; ') : ''));
    window.Parts3D = this;
    return this;
  }
  /** mueve los ejes de giro de puertas / cofre / cajuela a las bisagras reales (medidas) sin mover las mallas */
  _repivotBody() {
    const A = this.A;
    [['doorLGroup', 'doorL'], ['doorRGroup', 'doorR'], ['hoodGroup', 'hood'], ['trunkGroup', 'trunk']].forEach(([k, role]) => { if (A[k]) { try { repivot(A[k], V(...HINGE_AXES[role])); } catch (e) { this.errors.push('pivote ' + role + ': ' + e.message); } } });
  }

  // ------------------------------------------------------------------ estadistica
  getStats() {
    const st = this.reg ? this.reg.stats() : { meshes: 0, tris: 0, parts: 0, bySys: {} };
    const A = this.A, info = A.renderer ? A.renderer.info : null;
    return { ...st, drawCalls: info ? info.render.calls : 0, glbTrisMasked: this.maskedTris || 0 };
  }

  // ------------------------------------------------------------------ bucle
  /** entradas efectivas (crucero, pedales/volante ausentes, direccion perdida) */
  filterInputs(inputs, dt = 0.016) {
    const I = this.S.interior; let o = I ? I.filterInputs(inputs, dt) : { ...inputs };
    this._autoDrive(o, inputs, dt);
    const fx = this._fx.under;
    { const cb = this._fx.cabin; if (cb && cb.steerLinkBroken) o.steer = 0; }
    if (fx) { const sl = fx.steerLost; if (sl.FL && sl.FR) o.steer = 0; else if (sl.FL || sl.FR) o.steer = (o.steer || 0) * 0.45; }
    return o;
  }
  /** Acelerar en P o N engrana D (o R si se mantiene la reversa) para que las ruedas respondan al acelerador; se puede apagar con el boton "Auto-D" */
  _autoDrive(o, inputs, dt) {
    const B = this.A.body; this._autoT = Math.max(0, (this._autoT || 0) - dt); if (!this.autoDrive || !B || this.workshop) return;
    if ((B.lever === 'P' || B.lever === 'N') && (o.throttle || 0) > 0.30 && (this.A.explosionRatio || 0) < 0.02) {
      B.lever = 'D'; inputs.gear = 'D'; o.gear = 'D';
      document.querySelectorAll?.('[data-gear]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-gear') === 'D'));
      if (this._autoT <= 0) { this._autoT = 3; notify('Se engrano D automaticamente al acelerar (Auto-D activo)', 'ok'); }
    }
  }
  setAutoDrive(on) { this.autoDrive = !!on; const b = typeof document !== 'undefined' ? document.getElementById('t3d-autod') : null; if (b) { b.textContent = 'Auto-D: ' + (this.autoDrive ? 'ON' : 'OFF'); b.classList.toggle('active', this.autoDrive); } }
  /** Presupuesto de triangulos: motor, vano y sistema electrico solo se dibujan cuando se pueden ver (cofre abierto, taller, explosion o carroceria oculta) */
  _cull(dt) {
    this._cullT += dt; if (this._cullT < 0.2 || !this.reg) return; this._cullT = 0;
    const A = this.A, inDrive = !!(A.drive && A.drive.active);
    if (inDrive) {
      if (this._bodyHidden) this.setBodyVisible(true);
      // Modo conduccion: culling maximo para 60 FPS limpios en cualquier dispositivo.
      // Piezas mecanicas internas (motor 36 piezas, vano, instalacion electrica, cabina, bisagras, cajuela, bajos)
      // no se pueden ver con la carroceria cerrada desde la carretera.
      const isCockpit = A.drive.cam === 'cockpit';
      ['engine', 'bay', 'elec', 'cabin', 'hinges', 'rear', 'under'].forEach((n) => {
        if (!this.S[n]) return; const g = this.reg.systems[n]; if (g && g.visible) g.visible = false;
      });
      if (this.S.interior) {
        const g = this.reg.systems.interior;
        if (g && g.visible !== isCockpit) g.visible = isCockpit;
      }
      this.culled = true;
      this.inDriveCull = true;
      return;
    }
    this.inDriveCull = false;
    const B = A.body, hoodOpen = !!(B && (B.hood.angle > 0.03 || B.hood.target > 0.03)), need = !this.cullBay || this.workshop || (A.explosionRatio || 0) > 0.01 || !!this._bodyHidden || hoodOpen;
    ['engine', 'bay', 'elec'].forEach((n) => { if (!this.S[n]) return; const g = this.reg.systems[n], want = this.procedural && this._userVis[n] !== false && need; if (g && g.visible !== want) g.visible = want; });
    { const trunkOpen = !!(B && (B.trunk.angle > 0.03 || B.trunk.target > 0.03)), g = this.S.rear && this.reg.systems.rear, want = this.procedural && this._userVis.rear !== false && (need || trunkOpen); if (g && g.visible !== want) g.visible = want; }
    ['cabin', 'hinges', 'under', 'interior'].forEach((n) => {
      if (!this.S[n]) return; const g = this.reg.systems[n], want = this.procedural && this._userVis[n] !== false; if (g && g.visible !== want) g.visible = want;
    });
    this.culled = !need;
  }
  setHud(hud) { if (this.S.interior) this.S.interior.setHud(hud); }
  /** despues de applyBodyPosesTo3D() */
  update(dt) {
    this._cull(dt);
    const A = this.A, S = this.S, v = A.vehicle, e = v ? v.engine : null;
    this._safe('wheels', () => S.wheels && S.wheels.update(dt, v));
    this._safe('lamps', () => S.lamps && S.lamps.update(dt, v));
    if (this.inDriveCull) {
      if (A.drive && A.drive.cam === 'cockpit') {
        this._safe('interior', () => S.interior && S.interior.update(dt));
      }
    } else {
      this._safe('under', () => S.under && S.under.update(dt, v));
      if (!this.culled) {
        this._safe('engine', () => S.engine && S.engine.update(dt, !!(e && e.running), e ? e.rpm() : 0));
        this._safe('bay', () => S.bay && S.bay.update(dt, v));
        this._safe('elec', () => S.elec && S.elec.update(dt, v));
      }
      this._safe('hinges', () => S.hinges && S.hinges.update(dt));
      this._safe('interior', () => S.interior && S.interior.update(dt));
      this._safe('cabin', () => S.cabin && S.cabin.update(dt, v));
      this._safe('rear', () => S.rear && S.rear.update && S.rear.update(dt, v));
    }
    this._lastEffectsT += dt; if (this._lastEffectsT > 0.1) { this._lastEffectsT = 0; this._safe('efectos', () => this._applyEffects(0.1)); }
  }
    _safe(name, fn) { if (this._broken && this._broken[name]) return; try { fn(); } catch (err) { (this._broken = this._broken || {})[name] = true; console.error('[Parts3D] ' + name + ' desactivado por error:', err); notify(`Error en ${name}: ${err.message} (sistema desactivado)`, 'error'); } }

  // ------------------------------------------------------------------ efectos sobre la fisica
  _applyEffects(dt) {
    const A = this.A, S = this.S, v = A.vehicle, B = A.body; if (!v) return;
    const fx = this._fx = {};
    fx.under = S.under ? S.under.effects() : null; fx.wheels = S.wheels ? S.wheels.effects() : null; fx.hinges = S.hinges ? S.hinges.effects() : null; fx.interior = S.interior ? S.interior.effects() : null; fx.bay = S.bay ? S.bay.effects() : null; fx.elec = S.elec ? S.elec.effects() : null; fx.cabin = S.cabin ? S.cabin.effects() : null; fx.rear = S.rear ? S.rear.effects() : null; fx.lamps = S.lamps ? S.lamps.effects() : null;
    const u = fx.under, w = fx.wheels, h = fx.hinges, kmh = Math.abs(v.s.vx) * 3.6; this._applyBayElec(dt, v);
    suppressImpactDeformation((A.explosionFactor ?? A.explosionRatio ?? 0) > 0.001 || this.workshop);   // evita deformar la malla con piezas separadas
    // transmision / flecha / diferencial / semiejes: el motor gira en vacio
    const cut = !!(u && (u.noDrive || u.axleMissing.RL || u.axleMissing.RR)); if (cut !== !!v.drivelineCut) { v.drivelineCut = cut; if (cut) notify('Sin transmision de potencia a las ruedas: el motor gira en vacio', 'warn'); }
    { const cb = fx.cabin, br = !!(cb && cb.steerLinkBroken); if (br !== !!this._steerBroken) { this._steerBroken = br; if (br) notify('Eje de direccion desconectado: el volante gira libre y las ruedas no responden', 'warn'); else notify('Direccion reconectada', 'ok'); } }
    // ruedas faltantes / con tuercas flojas
    const grip = [1, 1, 1, 1]; let drag = 0;
    if (S.wheels) CORNERS.forEach((c, i) => {
      const cn = S.wheels.corners[c]; if (!cn) return;
      if (cn.graph.removed.has('wheel')) { grip[i] = 0; drag += 1600; return; }
      const bad = cn.nutState.filter((s) => !s.installed || s.loose > 0.45 || s.failed).length; if (bad) grip[i] = clamp(1 - 0.16 * bad, 0.35, 1);
      if (cn.graph.removed.has('disc') || cn.graph.removed.has('hub')) grip[i] = 0;
    });
    // suspension: sin amortiguador/bieleta la rueda pierde apoyo; sin tirante o brazo se degrada la adherencia
    if (u) { if (u.strutMissing.FL) grip[0] *= 0.55; if (u.strutMissing.FR) grip[1] *= 0.55; if (u.shockMissing.RL) grip[2] *= 0.7; if (u.shockMissing.RR) grip[3] *= 0.7; }
    v.wheelGrip = grip; v.extraResist_N = drag;
    // sin tanque: sin combustible (se restituye al reinstalarlo)
    if (u && u.fuelTankMissing) { if (!this._tankOut) { this._tankOut = true; this._savedFuel = v.fuel_L; notify('Tanque retirado: sin combustible, el motor se apagara', 'warn'); } v.fuel_L = 0; }
    else if (this._tankOut) { this._tankOut = false; v.fuel_L = this._savedFuel ?? v.fuel_L; }
    // cofre sin amortiguadores: cae
    if (h && B) {
      if (h.hoodUnsupported && B.hood.target > 0.05) { this._hoodDropT = (this._hoodDropT || 0) + dt; if (this._hoodDropT > 0.6) { B.hood.target = 0; this._hoodDropT = 0; notify('Sin amortiguador de gas: el cofre cae', 'warn'); } } else this._hoodDropT = 0;
      if (h.doorDetached.L && B.doors.L.target > 0) B.doors.L.target = 0; if (h.doorDetached.R && B.doors.R.target > 0) B.doors.R.target = 0;
    }
    // advertencias de seguridad al rodar
    if (kmh > 30 && w && !w.safe && !this._warnedWheel) { this._warnedWheel = true; notify(w.missingWheels ? 'PELIGRO: rueda faltante' : 'Vibracion: tuercas de rueda flojas o faltantes', 'error'); }
    if (w && w.safe) this._warnedWheel = false;
  }
  /** efectos del vano motor (enfriamiento, frenos) y del sistema electrico (energia, motor, carga) sobre la fisica */
  _applyBayElec(dt, v) {
    const A = this.A, fx = this._fx, b = fx.bay, e = fx.elec, E = v.engine, B = A.body, rr = fx.rear, noFuel = !!(rr && rr.noFuelPump);
    v.coolingFactor = b ? b.coolingFactor : 1; v.brakeFactor = b ? b.brakeFactor : 1; v.fanDead = !!(e && e.fanDead);
    if (b && b.brakeFactor < 1 && !this._warnBrake) { this._warnBrake = true; notify(b.brakeFactor === 0 ? 'SIN FRENOS: falta el cilindro maestro, el deposito, las lineas o el modulo ABS' : 'Servofreno retirado: el pedal se endurece (freno al 30 %)', 'error'); } else if (b && b.brakeFactor === 1) this._warnBrake = false;
    if (b && b.radiatorMissing && E && E.tCool > 100 && !this._warnRad) { this._warnRad = true; notify('Sin radiador: el motor se sobrecalienta', 'warn'); } else if (b && !b.radiatorMissing) this._warnRad = false;
    A.electricDead = !!(e && e.dead);
    if (A.damage) { const k = (A.damage.kScale ??= { front: 1, rear: 1 }); k.front = (b && b.crashBarMissing ? 0.62 : 1) * (b && b.crushCansMissing ? 0.85 : 1); k.rear = rr ? rr.rearImpactK : 1; }
    if (e && E) {
      const cannot = e.cannotRun || noFuel;
      if (cannot && E.running) { E.running = false; this._elecKilled = true; notify(e.dead ? 'Sin energia electrica: el motor se apaga' : noFuel && !e.cannotRun ? 'Sin bloque de fusibles trasero (F35 bomba de combustible): el motor se apaga' : 'Falla del sistema electrico: el motor se apaga', 'warn'); }
      else if (!cannot && this._elecKilled) { this._elecKilled = false; if (!E.running && (!A.engineAssembly || A.engineAssembly.effects().canRun)) { E.running = true; E.omega = Math.max(E.omega || 0, 85); notify('Sistema electrico restituido: el motor arranca', 'ok'); } }
      if (e.limp && E.health) { E.health.torqueFactor = Math.min(E.health.torqueFactor, 0.6); this._elecLimp = true; } else if (this._elecLimp && E.health) { this._elecLimp = false; E.health.torqueFactor = 1; }
      if (B && B.elec) { B.elec.altFault = !!e.noCharge; if (e.dead) { B.elec.soc = 0; B.elec.voltage = 0; } else if (this._wasDead) { B.elec.soc = 0.85; } this._wasDead = !!e.dead; }
    }
  }
  effects() { return { ...this._fx }; }

  // ------------------------------------------------------------------ desmontaje (despachador)
  _count() { const S = this.S, c = {}; if (S.under) c.under = S.under.graph.removed.size; if (S.hinges) c.hinges = S.hinges.graph.removed.size; if (S.interior) c.interior = S.interior.graph.removed.size; if (S.bay) c.bay = S.bay.graph.removed.size; if (S.elec) c.elec = S.elec.graph.removed.size; if (S.cabin) c.cabin = S.cabin.graph.removed.size; if (S.rear) c.rear = S.rear.graph.removed.size; if (S.lamps) c.lamps = S.lamps.graph.removed.size; if (S.engine) c.engine = this.A.engineAssembly.removed.size; if (S.wheels) c.wheels = Object.values(S.wheels.corners).reduce((a, cn) => a + cn.graph.removed.size, 0); return c; }
  /** doble clic / Supr sobre una malla de piezas 3D; devuelve true si la manejo */
  toggleMesh(mesh) {
    const sys = mesh && mesh.userData && mesh.userData.system, S = this.S, sy = S[sys]; if (!sy || !sy.toggleMesh) return false;
    const before = this._count(); let ok = false;
    try { ok = sy.toggleMesh(mesh); } catch (e) { console.error(e); notify('Error al desmontar: ' + e.message, 'error'); }
    const after = this._count(); if (after[sys] > before[sys]) this.history.push(sys); else if (after[sys] < before[sys]) { const i = this.history.lastIndexOf(sys); if (i >= 0) this.history.splice(i, 1); }
    this._changed(); return ok;
  }
  /** desde la lista del panel: sys = 'under'|'interior'|'hinges'|'wheels'|'engine'; id (ruedas: 'FL:wheel') */
  act(sys, id, installed) {
    const S = this.S, sy = S[sys], before = this._count();
    if (sys === 'wheels') { const [c, key] = id.split(':'); if (installed) sy.remove(c, key); else sy.install(c, key); }
    else if (sys === 'engine') { const asm = this.A.engineAssembly; const def = asm.byId[id]; const m = sy.meshById[id] && sy.meshById[id][0]; if (m) sy.toggleMesh(m); else if (def) { notify('Pieza sin malla', 'warn'); } }
    else if (installed) sy.remove(id); else sy.install(id);
    const after = this._count(); if (after[sys] > before[sys]) this.history.push(sys); else if (after[sys] < before[sys]) { const i = this.history.lastIndexOf(sys); if (i >= 0) this.history.splice(i, 1); }
    this._changed();
  }
  undoLast() { const sys = this.history.pop(); if (!sys) { notify('No hay nada que deshacer', 'info'); return false; } const sy = this.S[sys]; const ok = sy && sy.undoLast && sy.undoLast(); if (!ok) notify('No se pudo deshacer', 'warn'); this._changed(); return ok; }
  reinstallAll() {
    Object.entries(this.S).forEach(([k, sy]) => { try { if (sy && sy.reinstallAll) sy.reinstallAll(); } catch (e) { console.error(k, e); } });
    this.history.length = 0; notify('Todas las piezas reinstaladas', 'ok'); this._applyEffects(0.1); this._changed();
  }
  _changed() { try { this.renderPanel(); } catch (e) { /* ui opcional */ } if (this.opts.onChange) this.opts.onChange(); }
  setWorkshop(on) { this.workshop = !!on; if (this.S.interior) this.S.interior.workshop = this.workshop; if (this.container) this.container.style.cursor = this.workshop ? 'crosshair' : ''; const b = document.getElementById('t3d-workshop'); if (b) { b.textContent = 'Modo taller: ' + (on ? 'ON' : 'OFF'); b.classList.toggle('active', !!on); } notify(on ? 'Modo taller: los controles del interior no se accionan; doble clic desmonta piezas' : 'Modo taller apagado: los controles responden al clic', 'info'); }
  setSystemVisible(sys, on) { this._userVis[sys] = on; if (this.reg) this.reg.setSystemVisible(sys, on); if (sys === 'wheels' && this.S.wheels) this.S.wheels.setGlbWheelsVisible(!on); }
  /** oculta/muestra la carroceria del GLB (pintura, cristales, paragolpes, puertas, cofre, fondo) para ver la mecanica y los bajos */
  setBodyVisible(on) {
    const A = this.A, re = /carpaint|glass|underside|detach_door|detach_hood|detach_trunk|bumper|wing|chassis_details|interior/i;
    if (!on && !this._bodyHidden) { this._bodyHidden = A.meshes.filter((m) => !m.userData.parts3d && m.visible && re.test(m.name) && !m.userData.hiddenByInterior); this._bodyHidden.forEach((m) => { m.visible = false; }); }
    else if (on) { if (this._bodyHidden) { this._bodyHidden.forEach((m) => { m.visible = true; }); this._bodyHidden = null; } else { A.meshes.filter((m) => !m.userData.parts3d && re.test(m.name) && !m.userData.hiddenByInterior).forEach((m) => { m.visible = true; }); } }
    const b = typeof document !== 'undefined' ? document.getElementById('t3d-body') : null; if (b) { b.textContent = this._bodyHidden ? 'Mostrar carroceria' : 'Ocultar carroceria'; b.classList.toggle('active', !!this._bodyHidden); }
  }
  /** alterna entre el modelo original del GLB (sin piezas procedurales) y el modelo completo */
  setProcedural(on) {
    this.procedural = !!on; const A = this.A; if (!on) this.setBodyVisible(true);
    ['engine', 'under', 'hinges', 'interior', 'bay', 'elec', 'cabin', 'rear', 'lamps'].forEach((s) => this.reg.setSystemVisible(s, on)); this.reg.setSystemVisible('wheels', on); if (this.S.wheels) this.S.wheels.setGlbWheelsVisible(!on);
    A.meshes.filter((m) => m.geometry && m.geometry.userData && m.geometry.userData.maskedIndex).forEach((m) => setGlbMaskActive(m, on));
    A.meshes.forEach((m) => { if (m.userData.hiddenByInterior) m.visible = !on; });
    notify(on ? 'Modelo completo con piezas 3D' : 'Modelo original del GLB', 'info');
  }

  // ------------------------------------------------------------------ punteros
  install(container) {
    this.container = container; const self = this;
    container.addEventListener('pointerdown', (e) => self._down(e), true);
    window.addEventListener('pointermove', (e) => self._move(e), true);
    window.addEventListener('pointerup', (e) => self._up(e), true);
    window.addEventListener('pointercancel', (e) => self._up(e), true);
    container.addEventListener('wheel', (e) => self._wheel(e), { capture: true, passive: false });
    container.addEventListener('dblclick', (e) => self._dbl(e));
    window.addEventListener('keydown', (e) => self._key(e));
    this._hint = document.createElement('output'); this._hint.id = 'hint3d'; this._hint.setAttribute('role', 'tooltip');
    this._hint.style.cssText = 'position:fixed;z-index:40;pointer-events:none;padding:4px 9px;border-radius:6px;font:600 11px Inter,system-ui,sans-serif;color:#fff;background:rgba(20,24,30,.92);border:1px solid #3a4452;display:none;max-width:320px';
    document.body.appendChild(this._hint);
    return this;
  }
  _pick(e) {
    const A = this.A, r = (this.container || A.renderer.domElement).getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.ray.setFromCamera(this.ndc, A.camera);
    const list = A.meshes.filter((m) => m.visible && visibleDeep(m) && m.geometry); const hit = this.ray.intersectObjects(list, false)[0];
    return hit || null;
  }
  _down(e) {
    if (e.button !== 0 || !this.S.interior || !this.procedural) return; const hit = this._pick(e); if (!hit) return;
    const c = this.S.interior.pointerDown(hit, e); if (c) { e.stopPropagation(); e.preventDefault(); this._captured = true; this.A.controls.enabled = false; }
  }
  _move(e) {
    if (this._captured) { this.S.interior.pointerMove(e); return; }
    const now = performance.now(); if (now - this._hoverT < 70 || !this.container) return; this._hoverT = now;
    const r = this.container.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom || (e.buttons & 1)) { if (this._hint) this._hint.style.display = 'none'; return; }
    const hit = this._pick(e); let txt = null, cur = '';
    if (hit && hit.object.userData.parts3d) { const u = hit.object.userData, ctrl = this.S.interior && u.system === 'interior' && !this.workshop ? this.S.interior.hint(hit) : null; txt = ctrl || (u.nameEs + (this.workshop || u.system !== 'interior' ? '  -  doble clic: desmontar/instalar' : '')); cur = ctrl ? 'pointer' : (this.workshop ? 'crosshair' : ''); }
    this.container.style.cursor = cur; if (this._hint) { if (txt) { this._hint.textContent = txt; this._hint.style.left = Math.min(e.clientX + 14, window.innerWidth - 330) + 'px'; this._hint.style.top = (e.clientY + 16) + 'px'; this._hint.style.display = 'block'; } else this._hint.style.display = 'none'; }
  }
  _up(e) { if (!this._captured) return; this._captured = false; this.A.controls.enabled = true; this.S.interior.pointerUp(e); this._suppressClick = performance.now() + 350; }
  _wheel(e) {
    if (!this.S.interior || !this.procedural || this.workshop) return; const hit = this._pick(e); if (hit && this.S.interior.wheel(hit, e.deltaY)) { e.stopPropagation(); e.preventDefault(); }
  }
  /** el visor lo consulta en su 'click': true si el clic ya lo uso un control 3D */
  consumeClick() { if (performance.now() < this._suppressClick) { this._suppressClick = 0; return true; } return false; }
  _dbl(e) {
    const hit = this._pick(e); if (!hit) return; const u = hit.object.userData; if (!u.parts3d) return;
    const I = this.S.interior; if (u.system === 'interior' && !this.workshop && I && I.controlOf(hit.object)) return;     // en modo normal el doble clic sobre un control no desmonta
    if (this.opts.selectMesh) this.opts.selectMesh(hit.object); this.toggleMesh(hit.object);
  }
  _key(e) {
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); this.undoLast(); return; }
    if (k === 'delete' || k === 'x') { const m = this.A.selectedMesh; if (m && m.userData.parts3d) { e.preventDefault(); this.toggleMesh(m); } return; }
    if (k === 'w' && !e.ctrlKey && !e.metaKey) this.setWorkshop(!this.workshop);
  }

  // ------------------------------------------------------------------ camaras de atajo
  cameraPreset(name) {
    const A = this.A, c = A.camera, t = A.controls.target, B = A.body;
    this.setBodyVisible(name !== 'under');   // los bajos se ven sin carroceria; el resto de vistas la restituye
    if (name === 'cabin') { c.position.set(0.37, 1.10, -0.20); t.set(0.05, 0.82, 0.55); }
    else if (name === 'dash') { c.position.set(0.0, 1.05, -0.1); t.set(0.0, 0.8, 0.4); }
    else if (name === 'bay') { if (B && B.hood.target < 0.05) B.hoodRelease(); c.position.set(0.0, 2.2, 3.0); t.set(0, 0.7, 1.55); }
    else if (name === 'trunk') { if (B && B.trunk.target < 0.05) B.trunkRelease(); c.position.set(0.9, 1.6, -3.4); t.set(0, 0.6, -1.8); }
    else if (name === 'under') { c.position.set(2.2, 0.35, 2.6); t.set(0, 0.32, 0.0); }
    else if (name === 'wheel') { c.position.set(1.9, 0.5, 1.4); t.set(0.85, 0.35, 1.4); }
    else if (name === 'door') { if (B && B.doors.L.target < 0.05) B.doorHandle('L'); c.position.set(2.2, 1.3, 0.4); t.set(0.85, 0.85, 0.7); }
    A.controls.update();
  }

  // ------------------------------------------------------------------ panel "Taller 3D"
  /** modelo de datos del panel */
  model() {
    const S = this.S, out = [];
    const g = (sys, graph, defs) => Object.keys(defs).map((id) => {
      const rem = graph.removed.has(id); let can, note = '';
      if (rem) { const above = (defs[id].after || []).filter((a) => !graph.removed.has(a)); const beneath = graph.beneath(id).filter((k) => graph.removed.has(k)); can = above.length === 0 && beneath.length === 0; if (beneath.length) note = 'primero instala: ' + beneath.map((b) => defs[b].name).join(', '); }
      else { const bl = graph.blockers(id); can = bl.length === 0 && (!S[sys].canRemove || S[sys].canRemove(id)); if (bl.length) note = 'primero quita: ' + bl.map((b) => defs[b].name).join(', '); else if (!can) note = defs[id].fixed ? 'soldada a la carroceria (estructura)' : 'bloqueada por otra pieza (rueda / nudillo)'; }
      return { sys, id, name: defs[id].name, mass: defs[id].mass, removed: rem, can, note };
    });
    if (S.under) out.push({ sys: 'under', title: SYSTEM_TITLES.under, items: g('under', S.under.graph, UNDER_DEFS) });
    if (S.hinges) out.push({ sys: 'hinges', title: SYSTEM_TITLES.hinges, items: g('hinges', S.hinges.graph, HINGE_DEFS) });
    if (S.interior) out.push({ sys: 'interior', title: SYSTEM_TITLES.interior, items: g('interior', S.interior.graph, INTERIOR_DEFS) });
    if (S.bay) out.push({ sys: 'bay', title: SYSTEM_TITLES.bay, items: g('bay', S.bay.graph, BAY_DEFS) });
    if (S.elec) out.push({ sys: 'elec', title: SYSTEM_TITLES.elec, items: g('elec', S.elec.graph, ELEC_DEFS) });
    if (S.rear) out.push({ sys: 'rear', title: SYSTEM_TITLES.rear, items: g('rear', S.rear.graph, REAR_DEFS) });
    if (S.lamps) out.push({ sys: 'lamps', title: SYSTEM_TITLES.lamps, items: g('lamps', S.lamps.graph, LAMP_DEFS) });
    if (S.cabin) out.push({ sys: 'cabin', title: SYSTEM_TITLES.cabin, items: g('cabin', S.cabin.graph, CABIN_DEFS) });
    if (S.wheels) CORNERS.forEach((c) => { const cn = S.wheels.corners[c], defs = cn.graph.defs; out.push({ sys: 'wheels', title: `Rueda ${c}`, items: Object.keys(defs).map((key) => { const rem = cn.graph.removed.has(key); const bl = rem ? [] : cn.graph.blockers(key); return { sys: 'wheels', id: `${c}:${key}`, name: defs[key].name, mass: null, removed: rem, can: rem ? true : bl.length === 0, note: bl.length ? 'primero quita: ' + bl.map((b) => defs[b].name).join(', ') : '' }; }) }); });
    return out;
  }
  mountPanel() { this.renderPanel(); const $ = (id) => document.getElementById(id), self = this; const on = (id, fn) => { const e = $(id); if (e) e.addEventListener('click', fn); };
    on('t3d-workshop', () => self.setWorkshop(!self.workshop)); on('t3d-autod', () => self.setAutoDrive(!self.autoDrive)); on('t3d-undo', () => self.undoLast()); on('t3d-reinstall', () => self.reinstallAll()); on('t3d-body', () => self.setBodyVisible(!!self._bodyHidden)); on('t3d-original', () => { self.setProcedural(!self.procedural); const b = $('t3d-original'); if (b) b.classList.toggle('active', !self.procedural); });
    ['cabin', 'dash', 'bay', 'trunk', 'under', 'wheel', 'door'].forEach((n) => on('t3d-cam-' + n, () => self.cameraPreset(n)));
    document.querySelectorAll('[data-t3d-sys]').forEach((chip) => chip.addEventListener('click', () => { const s = chip.getAttribute('data-t3d-sys'), on2 = !chip.classList.contains('active'); chip.classList.toggle('active', on2); self.setSystemVisible(s, on2); }));
    setInterval(() => self._statsTick(), 1000);
  }
  _statsTick() { const e = document.getElementById('t3d-stats'); if (!e || !this.reg) return; const s = this.getStats(); e.textContent = `${s.meshes} mallas | ${(s.tris / 1000).toFixed(0)}k tris | ${s.drawCalls} dc`; }
  renderPanel() {
    const box = document.getElementById('t3d-list'); if (!box) return; const self = this; const open = new Set([...box.querySelectorAll('details[open]')].map((d) => d.getAttribute('data-k')));
    box.innerHTML = '';
    this.model().forEach((grp) => {
      const k = grp.sys + grp.title, d = document.createElement('details'); d.setAttribute('data-k', k); if (open.has(k)) d.open = true;
      const removed = grp.items.filter((i) => i.removed).length;
      const s = document.createElement('summary'); s.style.cssText = 'cursor:pointer;font-size:11px;font-weight:700;padding:5px 2px;color:#e6edf3'; s.textContent = `${grp.title}  (${grp.items.length - removed}/${grp.items.length} instaladas)`; d.appendChild(s);
      const list = document.createElement('section'); list.className = 'engine-parts-list'; list.style.maxHeight = '220px';
      grp.items.forEach((it) => {
        const c = document.createElement('article'); c.className = 'engine-part-card' + (it.removed ? ' removed' : '');
        c.innerHTML = `<section class="engine-part-info"><h4 class="engine-part-name">${it.name}</h4><p class="engine-part-sub">${it.mass ? it.mass.toFixed(1) + ' kg' : ''}${it.note ? (it.mass ? ' | ' : '') + it.note : ''}</p></section><p><button class="btn btn-sm ${it.removed ? 'btn-success' : (it.can ? 'btn-danger' : '')}">${it.removed ? 'Instalar' : 'Desmontar'}</button></p>`;
        c.querySelector('button').addEventListener('click', () => self.act(it.sys, it.id, !it.removed));
        list.appendChild(c);
      });
      d.appendChild(list); box.appendChild(d);
    });
  }
}
