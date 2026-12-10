/* global B3 */
/**
 * herramientas_3d.mjs — geometría de las 4 herramientas de la guía (llave, destornillador, martillo de goma, medidor/torquímetro).
 * Se usa para (1) exportarlas a archivos .glb reales en assets/models/herramientas/ y (2) como respaldo si el .glb no se puede cargar.
 * Eje largo en X, ≈ 0.2 m.
 */
import { G } from './camaro_parts_common.mjs';

export const IDS_HERRAMIENTAS = ['llave', 'destornillador', 'martillo', 'medidor'];
/** Lo que aparece en la bandeja 3D del juego: las 4 herramientas + la mano (piezas que se colocan sin herramienta). */
export const IDS_BANDEJA = [...IDS_HERRAMIENTAS, 'mano'];
// ---------------------------------------------------------------------------------------------- herramientas 3D
export function materialesHerramienta(overlay = true) {
  const S = (o) => new B3.MeshStandardMaterial({ envMapIntensity: 1.0, ...(overlay ? { depthTest: false, depthWrite: false } : {}), ...o });
  return { acero: S({ color: 0xc8ccd2, metalness: 0.95, roughness: 0.22 }), mango: S({ color: 0xf28c28, metalness: 0.0, roughness: 0.55 }), goma: S({ color: 0x15151a, metalness: 0, roughness: 0.85 }),
    madera: S({ color: 0x9a6a38, metalness: 0, roughness: 0.7 }), guante: S({ color: 0x2f6fd6, metalness: 0, roughness: 0.75 }), puno: S({ color: 0xf2c200, metalness: 0, roughness: 0.6 }), amarillo: S({ color: 0xf2c200, metalness: 0.1, roughness: 0.45 }), pantalla: S({ color: 0x0b1f12, emissive: 0x2ee66a, emissiveIntensity: 0.9, metalness: 0, roughness: 0.4 }), oscuro: S({ color: 0x2a2d33, metalness: 0.6, roughness: 0.5 }) };
}
/** Geometría de cada herramienta, eje largo en X (≈ 0.2 m). */
export function geometriaHerramienta(id, m) {
  const items = [];
  if (id === 'llave') {
    items.push({ g: G.at(G.box(0.15, 0.024, 0.008), [0, 0, 0]), m: m.acero }, { g: G.at(G.hex(0.05, 0.010, 'z'), [0.085, 0, 0]), m: m.acero }, { g: G.at(G.hex(0.040, 0.010, 'z'), [-0.085, 0, 0]), m: m.acero }, { g: G.at(G.box(0.06, 0.028, 0.004), [0, 0, 0.005]), m: m.mango });
  } else if (id === 'destornillador') {
    items.push({ g: G.at(G.cyl(0.02, 0.017, 0.085, 16, 'x'), [-0.075, 0, 0]), m: m.mango }, { g: G.at(G.cyl(0.006, 0.006, 0.105, 10, 'x'), [0.02, 0, 0]), m: m.acero }, { g: G.at(G.cyl(0.0075, 0.012, 0.016, 10, 'x'), [-0.022, 0, 0]), m: m.goma }, { g: G.at(G.box(0.012, 0.012, 0.004), [0.077, 0, 0]), m: m.acero });
  } else if (id === 'martillo') {
    items.push({ g: G.at(G.cyl(0.011, 0.009, 0.17, 12, 'x'), [-0.03, 0, 0]), m: m.madera }, { g: G.at(G.cyl(0.026, 0.026, 0.085, 18, 'y'), [0.07, 0, 0]), m: m.goma }, { g: G.at(G.cyl(0.028, 0.028, 0.01, 18, 'y'), [0.07, 0.0475, 0]), m: m.oscuro }, { g: G.at(G.cyl(0.028, 0.028, 0.01, 18, 'y'), [0.07, -0.0475, 0]), m: m.oscuro });
  } else if (id === 'mano') {   // guante de taller: palma, 4 dedos con nudillos, pulgar y puño (vista de frente, dedos hacia +X)
    items.push({ g: G.at(G.box(0.072, 0.078, 0.03), [0, 0, 0]), m: m.guante }, { g: G.at(G.box(0.045, 0.07, 0.034), [-0.056, 0, 0]), m: m.puno }, { g: G.at(G.box(0.006, 0.072, 0.036), [-0.034, 0, 0]), m: m.oscuro });
    [[-0.027, 0.046], [-0.009, 0.056], [0.009, 0.058], [0.027, 0.05]].forEach(([y, L]) => items.push({ g: G.at(G.cyl(0.0088, 0.0082, L, 12, 'x'), [0.036 + L / 2, y, 0]), m: m.guante }, { g: G.at(G.cyl(0.0094, 0.0094, 0.006, 12, 'x'), [0.039, y, 0]), m: m.oscuro }));
    items.push({ g: G.at(G.cyl(0.0098, 0.009, 0.045, 12, 'x'), [0.006, 0.052, 0.006]), m: m.guante });
  } else {   // medidor / torquímetro
    items.push({ g: G.at(G.box(0.16, 0.034, 0.024), [-0.01, 0, 0]), m: m.amarillo }, { g: G.at(G.box(0.058, 0.02, 0.004), [-0.02, 0, 0.0135]), m: m.pantalla }, { g: G.at(G.hex(0.036, 0.022, 'x'), [0.09, 0, 0]), m: m.acero }, { g: G.at(G.cyl(0.015, 0.015, 0.06, 14, 'x'), [-0.1, 0, 0]), m: m.goma });
  }
  return G.mergeMats(items);
}

