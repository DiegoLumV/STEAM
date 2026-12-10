/**
 * camaro_physics_ext.mjs — FISICA EXTENDIDA (opcional, no reemplaza a camaro_physics.mjs: sus pruebas no cambian).
 * Pedido del docente: mas profundidad que el modelo 3-DOF. Todo en SI. Cada parametro lleva su PROCEDENCIA:
 *   [M] manual del propietario 2017   [E] estimacion de ingenieria (ver FUENTES_CONSTANTES.md)   [F] formula publicada
 * Modulos: ModeloTermicoMotor, FrenoDisco, LlantaTermica, Suspension (4 esquinas + barras + 6-DOF), diferencial (abierto/LSD)
 * con torque vectoring, aerodinamica por guinada y cabeceo, aquaplaning y viento cruzado.
 */
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G = 9.80665, RHO0 = 1.225;

// ============ 1) Termico del motor: refrigerante + aceite + radiador + termostato ============
export const PARAM_MOTOR = {
  refrigerante_L: 8.8,            // [M] LTG sin auxiliar, p.351
  aceite_L: 4.7,                  // [M] LTG sin enfriador, pp.351-352
  masaMetal_kg: 60, cpMetal: 500, // [E] bloque+culata que absorben calor
  cpAgua: 3500, rhoAgua: 1.0,     // [F] mezcla agua/glicol ~ 3.5 kJ/kg·K
  cpAceite: 2000, rhoAceite: 0.87,// [F]
  eficienciaTermica: 0.30,        // [E] fraccion del combustible que se vuelve trabajo
  fraccionAlRefrigerante: 0.30,   // [E] fraccion de la energia del combustible que pasa al refrigerante
  UA0: 250, UAvel: 25,            // [E] radiador W/K en reposo y por m/s de aire (+ ventilador)
  UAventilador: 400,              // [E] W/K extra con el ventilador encendido
  termostato: { abre: 88, plena: 100 },     // [E] °C
  UAaceiteRefrigerante: 160,      // [E] W/K entre aceite y refrigerante
  friccionAceite_W: 400,          // [E] calor por friccion directo al aceite a ralenti (escala con rpm)
};
export class ModeloTermicoMotor {
  constructor(p = PARAM_MOTOR, ambiente = 25) { this.p = p; this.Tc = ambiente; this.To = ambiente; this.Tamb = ambiente; this.ventilador = false; }
  get Cc() { const p = this.p; return p.refrigerante_L * p.rhoAgua * p.cpAgua + p.masaMetal_kg * p.cpMetal; }   // J/K
  get Co() { const p = this.p; return p.aceite_L * p.rhoAceite * p.cpAceite; }
  /** potenciaMec_kW: potencia en el cigüeñal; rpm; velocidad_ms: aire sobre el radiador. */
  paso(dt, { potenciaMec_kW = 0, rpm = 800, velocidad_ms = 0 } = {}) {
    const p = this.p, Pcomb = Math.max(potenciaMec_kW, 2) * 1000 / p.eficienciaTermica;
    const Qc = p.fraccionAlRefrigerante * Pcomb;
    const abierto = smooth(p.termostato.abre, p.termostato.plena, this.Tc);
    const UA = (p.UA0 + p.UAvel * velocidad_ms + (this.ventilador ? p.UAventilador : 0)) * (0.15 + 0.85 * abierto);
    const Qrad = UA * (this.Tc - this.Tamb);
    const Qoc = p.UAaceiteRefrigerante * (this.To - this.Tc);                 // aceite -> refrigerante
    const Qfric = p.friccionAceite_W * (rpm / 800);
    this.Tc += dt * (Qc - Qrad + Qoc) / this.Cc;
    this.To += dt * (Qfric + 0.02 * Pcomb - Qoc) / this.Co;     // 2 % del combustible llega al aceite [E]
    this.ventilador = this.Tc > 100 ? true : this.Tc < 94 ? false : this.ventilador;
    return { refrigerante_C: this.Tc, aceite_C: this.To, termostato_abierto: abierto, Qrad_W: Qrad };
  }
}

// ============ 2) Freno de disco: temperatura, fade y recuperacion ============
export const PARAM_FRENO = { masa_kg: 11, cp: 470, h0: 12, hVel: 8, area_m2: 0.14, muFadeInicio_C: 450, muFadeFin_C: 750, muMinimo: 0.55 };  // [E]; fade = [F]
export class FrenoDisco {
  constructor(p = PARAM_FRENO, ambiente = 25) { this.p = p; this.T = ambiente; this.Tamb = ambiente; }
  /** par_Nm del freno, omegaRueda rad/s, v m/s. Devuelve el factor de friccion (1 = sin fade). */
  paso(dt, par_Nm, omegaRueda, v) {
    const p = this.p, Q = Math.abs(par_Nm * omegaRueda), h = p.h0 + p.hVel * v;
    this.T += dt * (Q - h * p.area_m2 * 20 * (this.T - this.Tamb)) / (p.masa_kg * p.cp);        // 20 = area efectiva ventilada / area proyectada [E]
    const fade = 1 - (1 - p.muMinimo) * smooth(p.muFadeInicio_C, p.muFadeFin_C, this.T);
    return { temperatura_C: this.T, factorMu: fade };
  }
}

// ============ 3) Llanta termica: warm-up, presion, desgaste ============
export const PARAM_LLANTA = { masa_kg: 11, cp: 1700, presionFria_kPa: 240, tOptima_C: 70, anchoPico_C: 35, h0: 6, hVel: 3.2, area_m2: 0.35, k_desgaste: 3e-12 };  // [E]; presion = [F] gas ideal
export class LlantaTermica {
  constructor(p = PARAM_LLANTA, ambiente = 25) { this.p = p; this.T = ambiente; this.Tamb = ambiente; this.T0 = ambiente; this.desgaste = 0; }
  /** F_N fuerza de agarre usada, vDesliz m/s velocidad de deslizamiento, v m/s. */
  paso(dt, F_N, vDesliz, v) {
    const p = this.p, Q = Math.abs(F_N * vDesliz) * 0.9, h = p.h0 + p.hVel * v;
    this.T += dt * (Q - h * p.area_m2 * (this.T - this.Tamb)) / (p.masa_kg * p.cp);
    const x = (this.T - p.tOptima_C) / p.anchoPico_C, grip = Math.exp(-0.5 * x * x) * 0.25 + 0.75;   // 0.75..1.0 [E]
    this.desgaste += dt * p.k_desgaste * Math.abs(F_N * vDesliz) * (this.T > p.tOptima_C + 25 ? 2.5 : 1);
    const presion_kPa = (p.presionFria_kPa + 101.325) * (this.T + 273.15) / (this.T0 + 273.15) - 101.325;
    return { temperatura_C: this.T, factorGrip: grip, presion_kPa, desgaste: this.desgaste };
  }
}

// ============ 4) Suspension por esquina + barras estabilizadoras + 6-DOF (heave/cabeceo/balanceo) ============
export const PARAM_SUSP = {
  masa_kg: 1500, Ixx: 480, Iyy: 2200,                 // [E] inercias de balanceo y cabeceo (kg·m²)
  batalla: 2.811, via: 1.588, hCG0: 0.52,             // [M] batalla / [E] via y centro de gravedad
  fracAdelante: 0.53,
  kResorte: [32000, 32000, 36000, 36000],              // [E] N/m por esquina FL FR RL RR
  cAmort: [3200, 3200, 3400, 3400],                    // [E] N·s/m
  kBarra: [14000, 9000],                               // [E] barra estabilizadora delantera/trasera, N/m equivalentes en la rueda
  camberEstatico: [-0.8, -0.8, -1.2, -1.2],            // [E] grados
  gananciaCamber: 0.6, gananciaToe: 0.04,               // [E] °/° de balanceo y °/cm de recorrido
};
export class Suspension {
  /** Convenciones: x adelante, y izquierda, z arriba. Cabeceo + = nariz ABAJO. Balanceo + = lado derecho ABAJO.
   *  Los desplazamientos son respecto al equilibrio estatico (el peso ya esta soportado por los resortes). */
  constructor(p = PARAM_SUSP) { this.p = p; this.z = 0; this.vz = 0; this.th = 0; this.wth = 0; this.ph = 0; this.wph = 0; }
  _pos() { const p = this.p, a = p.batalla * (1 - p.fracAdelante), b = p.batalla - a, t = p.via / 2; return [[a, t], [a, -t], [-b, t], [-b, -t]]; }
  /** ax (+ acelera), ay (+ giro a la izquierda), road[4]: desnivel de la via bajo cada rueda (m). */
  paso(dt, ax = 0, ay = 0, road = [0, 0, 0, 0]) {
    const p = this.p, pos = this._pos(), c = [0, 0, 0, 0], cv = [0, 0, 0, 0], dF = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) { const [x, y] = pos[i]; c[i] = road[i] - (this.z - this.th * x + this.ph * y); cv[i] = -(this.vz - this.wth * x + this.wph * y); }
    const barra = [p.kBarra[0] * (c[0] - c[1]), p.kBarra[0] * (c[1] - c[0]), p.kBarra[1] * (c[2] - c[3]), p.kBarra[1] * (c[3] - c[2])];
    for (let i = 0; i < 4; i++) dF[i] = p.kResorte[i] * c[i] + p.cAmort[i] * cv[i] + barra[i];      // fuerza hacia ARRIBA sobre la carroceria
    const h = p.hCG0 + this.z;                                                                     // el CG sube y baja con la suspension
    const Fz = dF.reduce((s, f) => s + f, 0);
    const Mth = -dF.reduce((s, f, i) => s + f * pos[i][0], 0) - p.masa_kg * ax * h;                // acelerar levanta la nariz (th < 0)
    const Mph = dF.reduce((s, f, i) => s + f * pos[i][1], 0) + p.masa_kg * ay * h;                 // girar a la izq. hunde el lado derecho (ph > 0)
    this.wth += dt * Mth / p.Iyy; this.wph += dt * Mph / p.Ixx; this.vz += dt * Fz / p.masa_kg;
    this.th += dt * this.wth; this.ph += dt * this.wph; this.z += dt * this.vz;
    return this.estado(c);
  }
  estado(compresion = [0, 0, 0, 0]) {
    const p = this.p, balanceoDeg = this.ph * 180 / Math.PI, lado = [1, -1, 1, -1];     // +1 izquierda, -1 derecha
    const camber = p.camberEstatico.map((c0, i) => c0 - lado[i] * (1 - p.gananciaCamber) * balanceoDeg - 10 * compresion[i]);   // -0.1 °/cm de compresion
    const toe = compresion.map((v) => p.gananciaToe * v * 100);
    return { altura_z_m: this.z, cabeceo_deg: this.th * 180 / Math.PI, balanceo_deg: balanceoDeg, hCG_m: p.hCG0 + this.z, camber_deg: camber, toe_deg: toe, compresion_m: compresion };
  }
  /** Rigidez al balanceo (N·m/rad) y balanceo estatico esperado (rad) para ay: referencia analitica. */
  rigidezBalanceo() { const p = this.p, t = p.via / 2; return p.kResorte.reduce((s, k) => s + k * t * t, 0) + (p.kBarra[0] + p.kBarra[1]) * 4 * t * t; }
  balanceoEstatico(ay) { return this.p.masa_kg * ay * this.p.hCG0 / this.rigidezBalanceo(); }
  static transferenciaLateral(p, ay) { return p.masa_kg * Math.abs(ay) * p.hCG0 / p.via; }
}

// ============ 5) Diferencial (abierto / LSD) y torque vectoring ============
/** Reparte Tin entre rueda izquierda y derecha. Siempre se cumple TL + TR = Tin (el diferencial no crea ni destruye par). */
export function repartirPar({ Tin, wL, wR, tipo = 'abierto', precarga = 80, rampa = 0.25, vectoring_Nm = 0 }) {
  let TL = Tin / 2, TR = Tin / 2;
  if (tipo === 'lsd') {
    const dw = wL - wR, bloqueo = Math.min(precarga + rampa * Math.abs(Tin), Math.abs(Tin) / 2) * Math.tanh(Math.abs(dw) * 3);
    const s = Math.sign(dw);                           // la rueda mas rapida (patinando) cede par a la lenta
    TL -= s * bloqueo; TR += s * bloqueo;
  }
  const tv = clamp(vectoring_Nm, -Math.abs(Tin) / 2, Math.abs(Tin) / 2);   // + = mas par a la derecha -> momento de guinada a la izquierda
  TL -= tv; TR += tv;
  return { TL, TR };
}

// ============ 6) Aerodinamica por guinada y cabeceo ============
export const PARAM_AERO = { Cd0: 0.35, A: 2.17, ClAf: 0.03, ClAr: 0.05, kBeta: 3.2, kCy: 0.9, A_lateral: 5.2, kCabeceo: 0.35, batalla: 2.811 };   // Cd, A, ClA [E] del modelo base; el resto [E]
export function aerodinamica(v, betaDeg = 0, cabeceoDeg = 0, rho = RHO0, p = PARAM_AERO) {
  const b = betaDeg * Math.PI / 180, q = 0.5 * rho * v * v;
  const Cd = p.Cd0 * (1 + p.kBeta * b * b);                        // la resistencia sube con la guinada
  const f = 1 + p.kCabeceo * (cabeceoDeg / 2);                      // nariz abajo (+) => mas carga delantera
  const down_f = q * p.ClAf * f, down_r = q * p.ClAr * (2 - f);
  const Fy = q * p.A_lateral * p.kCy * b;
  return { arrastre_N: q * Cd * p.A, cargaDelantera_N: down_f, cargaTrasera_N: down_r, fuerzaLateral_N: Fy, momentoGuinada_Nm: Fy * 0.12 * p.batalla, Cd };
}

// ============ 7) Aquaplaning (Horne, NASA TN D-2056) y viento cruzado ============
/** v de aquaplaning en m/s: Horne  v_p(nudos) = 9 * sqrt(p_psi) para llanta girando. */
export const velAquaplaning_ms = (presion_kPa) => 9 * Math.sqrt(presion_kPa * 0.145038) * 0.514444;
/** Factor de agarre 0..1 segun velocidad, presion y profundidad de agua (mm). Sin agua o poca (<1 mm) casi no hay perdida. */
export function factorAquaplaning(v_ms, presion_kPa, agua_mm) {
  const vp = velAquaplaning_ms(presion_kPa), prof = agua_mm / (agua_mm + 1.5);       // 0 sin agua; satura con lamina profunda [E]
  return 1 - 0.9 * prof * smooth(0.8 * vp, 1.05 * vp, v_ms);
}
export function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Viento cruzado con rachas: proceso Ornstein-Uhlenbeck determinista (misma semilla = mismas rachas). */
export class VientoCruzado {
  constructor({ media_ms = 4, rachas_ms = 3, tau_s = 3, semilla = 1 } = {}) { Object.assign(this, { media_ms, rachas_ms, tau_s }); this.rng = mulberry32(semilla); this.x = 0; }
  paso(dt) { const u = Math.max(this.rng(), 1e-9), n = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.rng()); this.x += -this.x / this.tau_s * dt + this.rachas_ms * Math.sqrt(2 * dt / this.tau_s) * n; return this.media_ms + this.x; }
}
