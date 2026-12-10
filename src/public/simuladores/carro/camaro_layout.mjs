// =====================================================================================
// camaro_layout.mjs - Coordenadas compartidas (mundo del visor, metros) entre los modulos del vano motor,
//   electrico, cajuela, columna de direccion e interior, para que las piezas coincidan.
//   +Z frente | +X lado del conductor | +Y arriba.  Fuente: manual del propietario 2017 (ubicacion de bateria,
//   caja de fusibles, deposito de frenos, filtro de aire) + mediciones del GLB (torres de amortiguador, motor).
// =====================================================================================
export const LAYOUT = {
  // cortafuego: la cara delantera (hacia el motor) esta en FW_Z; el panel tiene espesor FW_T hacia atras
  FW_Z: 1.030, FW_T: 0.012,
  // servofreno + cilindro maestro (lado conductor)
  BOOSTER: { x: 0.34, y: 0.72 },
  // paso de la columna de direccion por el cortafuego
  STEER_HOLE: { x: 0.37, y: 0.50, r: 0.050 },
  // pinon de la cremallera (de camaro_undercarriage_3d: caja del piñon)
  PINION: [0.12, 0.40, 1.70],
  // torres de amortiguador (centro de la copa superior)
  STRUT: { x: 0.582, y: 0.872, z: 1.372 },
  // modulo de enfriamiento (de atras hacia adelante: ventilador, radiador, condensador, intercooler del motor)
  RAD: { cx: 0, cy: 0.65, cz: 1.852, w: 0.60, h: 0.38, d: 0.034, tank: 0.056 },
  COND: { cx: 0, cy: 0.665, cz: 1.893, w: 0.66, h: 0.34, d: 0.016 },
  FAN: { cx: 0, cy: 0.65, cz: 1.815, R: 0.19 },
  // bateria AGM grupo 48 (H6) en la esquina delantera del pasajero (-X)
  BATTERY: { cx: -0.520, cy: 0.640, cz: 1.765, L: 0.242, W: 0.175, H: 0.190 },
  // centro electrico bajo el cofre (caja de fusibles/relevadores) junto a la bateria
  UEC: { cx: -0.560, cy: 0.655, cz: 1.560, w: 0.170, h: 0.075, d: 0.165 },
  // ECM en el cortafuego (lado pasajero)
  ECM: { cx: -0.470, cy: 0.640, w: 0.170, h: 0.170 },
  // viga/absorbedores de impacto
  CRASH_F: { y: 0.415, zBeam: 2.065, zCan0: 1.965, zCan1: 2.030, x: 0.40 },
  CRASH_R: { y: 0.465, zBeam: -2.300, zCan0: -2.165, zCan1: -2.275, x: 0.42, half: 0.025 },   // bajo el piso (0.525) y sobre los silenciadores (tope 0.405); GLB: placa en z=-2.33
};
export const FW_FRONT = LAYOUT.FW_Z;
