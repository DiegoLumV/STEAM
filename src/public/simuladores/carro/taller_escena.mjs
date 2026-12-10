/**
 * taller_escena.mjs — Escenario 3D: un taller mecánico modesto (de bajos recursos) alrededor del Camaro.
 *
 * Todo se modela con geometría por código sobre B3/Babylon.js (sin archivos .glb, sin texturas de imagen salvo el
 * letrero, que es un lienzo de 512x128). Pensado para equipos lentos:
 *   · TODAS las piezas que comparten material se FUSIONAN en una sola malla -> ~12 llamadas de dibujo para todo el taller.
 *   · Ninguna pieza del taller proyecta sombra (no se agregan al mapa de sombras, que es la pasada más cara).
 *   · Paredes y techo son planos de UNA cara mirando hacia adentro: si la cámara sale del cuarto, se ven "en corte"
 *     (como una maqueta) y nunca tapan al auto.
 *   · Las lámparas del techo brillan con material emisivo (+ bloom), sin luces reales extra.
 *   · v7.8: luces de pits de carreras (semáforo F1, letrero de neón, franjas a cuadros, LED cian y ámbar): mismo criterio, +4 mallas.
 * Se oculta solo en el modo conducción (ahí se usa el mundo de carretera/pista).
 */
/* global B3 */

export const ANCHO = 16, FONDO = 14, ALTO = 4.4;           // cuarto: x de -8 a 8, z de -7 a 7
const HX = ANCHO / 2, HZ = FONDO / 2;

/** Acumula geometrías ya transformadas por material y al final las fusiona en una malla por material. */
class Fusion {
  constructor() { this.lotes = new Map(); }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx) geo.rotateX(rx); if (rz) geo.rotateZ(rz); if (ry) geo.rotateY(ry); if (x || y || z) geo.translate(x, y, z);
    if (!this.lotes.has(mat)) this.lotes.set(mat, []); this.lotes.get(mat).push(geo); return this;
  }
  caja(mat, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) { return this.add(mat, new B3.BoxGeometry(w, h, d), x, y, z, rx, ry, rz); }
  cil(mat, r, h, x, y, z, seg = 14, rx = 0, rz = 0, r2) { return this.add(mat, new B3.CylinderGeometry(r2 === undefined ? r : r2, r, h, seg), x, y, z, rx, 0, rz); }
  plano(mat, w, h, x, y, z, rx = 0, ry = 0) { return this.add(mat, new B3.PlaneGeometry(w, h), x, y, z, rx, ry, 0); }
  mallas() {
    const out = [];
    for (const [mat, geos] of this.lotes) {
      let nv = 0, ni = 0; for (const g of geos) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let ov = 0, oi = 0;
      for (const g of geos) {
        const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = p.count;
        P.set(p.array, ov * 3); if (n) N.set(n.array, ov * 3); if (u) U.set(u.array, ov * 2);
        if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[oi + i] = a[i] + ov; oi += a.length; } else { for (let i = 0; i < c; i++) I[oi + i] = ov + i; oi += c; }
        ov += c;
      }
      const geo = new B3.BufferGeometry(); geo.setAttribute('position', new B3.BufferAttribute(P, 3)); geo.setAttribute('normal', new B3.BufferAttribute(N, 3)); geo.setAttribute('uv', new B3.BufferAttribute(U, 2)); geo.setIndex(new B3.BufferAttribute(I, 1));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const m = new B3.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = false; m.name = 'taller_' + (mat.name || 'mat'); out.push(m);
    }
    return out;
  }
}

const M = (name, color, rough, metal = 0, extra = {}) => { const m = new B3.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }); m.name = name; return m; };

export class TallerEscena {
  constructor(A) { this.A = A; this.grupo = null; }

  build() {
    const A = this.A, g = this.grupo = new B3.Group(); g.name = 'TallerMecanico';
    const mat = {
      piso: M('piso_epoxico', 0x5d6166, 0.38, 0.05, { envMapIntensity: 0.6 }),   // v7.6: epoxico gris satinado (refleja el entorno sin luces extra)
      mancha: M('mancha_aceite', 0x3b3a37, 0.35),
      linea: M('linea_amarilla', 0xe0b028, 0.7),
      pared: M('pared', 0xf2f3f5, 0.85),
      zoclo: M('zoclo', 0x1f2227, 0.6, 0.15),
      techo: M('techo', 0x2a2d33, 0.9),
      columna: M('columna_concreto', 0x9a9c9f, 0.9),
      lamina: M('cortina_lamina', 0xb3b6ba, 0.45, 0.55),
      negro: M('metal_negro', 0x1d1f22, 0.55, 0.4),
      grafito: M('metal_grafito', 0x3a3d42, 0.5, 0.5),
      rojo: M('pintura_roja', 0xb3141b, 0.45, 0.2),
      acero: M('acero', 0xa9adb2, 0.35, 0.85),
      hule: M('hule', 0x161616, 0.85),
      madera: M('madera', 0x8a5a32, 0.8),
      azul: M('tambo_azul', 0x1f4f8f, 0.6, 0.2),
      lampara: M('lampara', 0xffffff, 0.4, 0, { emissive: new B3.Color(0xf4f8ff), emissiveIntensity: 2.6 }),
      // v7.6 (bajo consumo): todo lo que "ilumina" es emisivo o charco aditivo; cero luces reales y cero sombras nuevas
      neon: M('neon_rojo', 0xff2a2a, 0.5, 0, { emissive: new B3.Color(0xff1a1a), emissiveIntensity: 4 }),
      led: M('led_blanco', 0xffffff, 0.5, 0, { emissive: new B3.Color(0xe8f1ff), emissiveIntensity: 3.2 }),
      ajedrez: new B3.MeshStandardMaterial({ map: this._texAjedrez(), roughness: 0.3, metalness: 0.05 }),
      ventana: M('ventana_dia', 0xdfeeff, 0.3, 0, { emissive: new B3.Color(0xcfe4ff), emissiveIntensity: 1.3 }),
      tornamesa: M('tornamesa', 0x2a2d31, 0.3, 0.7),
      charco: new B3.MeshBasicMaterial({ color: 0x5a5242, transparent: true, depthWrite: false, blending: B3.AdditiveBlending })
    };
    const F = new Fusion();

    // ---------------- piso, lineas de seguridad y manchas de aceite
    F.plano(mat.piso, ANCHO, FONDO, 0, -0.004, 0, -Math.PI / 2);
    // v7.6: tornamesa de exhibicion bajo el Camaro + aro neon a ras de piso (2 mallas fusionadas)
    F.cil(mat.tornamesa, 2.9, 0.02, 0, 0.006, 0, 48); F.plano(mat.ajedrez, 3.2, 3.2, 0, 0.0175, 0, -Math.PI / 2);
    F.add(mat.neon, new B3.TorusGeometry(2.92, 0.05, 6, 64), 0, 0.012, 0, Math.PI / 2);
    const linea = (w, d, x, z) => F.caja(mat.linea, w, 0.004, d, x, 0.0005, z);
    linea(3.4, 0.09, 0, 3.0); linea(3.4, 0.09, 0, -3.0); linea(0.09, 6.0, 1.7, 0); linea(0.09, 6.0, -1.7, 0);   // cajon del Camaro
    linea(3.0, 0.09, -5.0, 2.7); linea(3.0, 0.09, -5.0, -2.7); linea(0.09, 5.4, -3.5, 0);                       // cajon del elevador
    for (const [x, z, r] of [[0.6, 1.3, 0.45], [-0.4, -0.9, 0.3], [-5.2, 0.5, 0.55], [4.6, -3.8, 0.35], [2.6, 4.9, 0.25]]) F.add(mat.mancha, new B3.CircleGeometry(r, 18), x, 0.0008, z, -Math.PI / 2);
    F.caja(mat.negro, 0.5, 0.006, 0.9, 0, 0.001, -0.2);   // coladera

    // ---------------- paredes (una cara hacia adentro), zoclo y techo
    F.plano(mat.pared, ANCHO, ALTO, 0, ALTO / 2, -HZ);                    // fondo
    F.plano(mat.pared, ANCHO, ALTO, 0, ALTO / 2, HZ, 0, Math.PI);         // frente
    F.plano(mat.pared, FONDO, ALTO, -HX, ALTO / 2, 0, 0, Math.PI / 2);    // izquierda
    F.plano(mat.pared, FONDO, ALTO, HX, ALTO / 2, 0, 0, -Math.PI / 2);    // derecha
    // v7.6: pared bicolor (grafito abajo 1.5 m, blanco arriba) + franja neon roja + cenefa LED blanca junto al techo
    const zH = 1.5;
    F.plano(mat.zoclo, ANCHO, zH, 0, zH / 2, -HZ + 0.01); F.plano(mat.zoclo, ANCHO, zH, 0, zH / 2, HZ - 0.01, 0, Math.PI);
    F.plano(mat.zoclo, FONDO, zH, -HX + 0.01, zH / 2, 0, 0, Math.PI / 2); F.plano(mat.zoclo, FONDO, zH, HX - 0.01, zH / 2, 0, 0, -Math.PI / 2);
    for (const [y, m, t] of [[zH + 0.03, 'neon', 0.05], [ALTO - 0.06, 'led', 0.06]]) {
      F.caja(mat[m], ANCHO, t, 0.03, 0, y, -HZ + 0.03); F.caja(mat[m], ANCHO, t, 0.03, 0, y, HZ - 0.03);
      F.caja(mat[m], 0.03, t, FONDO, -HX + 0.03, y, 0); F.caja(mat[m], 0.03, t, FONDO, HX - 0.03, y, 0);
    }
    F.plano(mat.techo, ANCHO, FONDO, 0, ALTO, 0, Math.PI / 2);
    for (const z of [-4, 0, 4]) F.caja(mat.grafito, ANCHO, 0.22, 0.14, 0, ALTO - 0.11, z);   // vigas

    // ---------------- cortina de lamina (pared del fondo)
    const cx = -1.2, cw = 4.6, ch = 3.3, z0 = -HZ + 0.05;
    for (let y = 0.06; y < ch; y += 0.13) F.caja(mat.lamina, cw, 0.1, 0.035, cx, y, z0, 0, 0.12);
    F.caja(mat.grafito, 0.12, ch + 0.2, 0.12, cx - cw / 2 - 0.06, (ch + 0.2) / 2, z0 + 0.02); F.caja(mat.grafito, 0.12, ch + 0.2, 0.12, cx + cw / 2 + 0.06, (ch + 0.2) / 2, z0 + 0.02);
    F.cil(mat.grafito, 0.24, cw + 0.4, cx, ch + 0.25, z0 + 0.14, 16, 0, Math.PI / 2);
    F.caja(mat.lamina, 0.3, 0.05, 0.05, cx, 0.35, z0 + 0.06);   // jaladera

    // ---------------- columnas de concreto
    for (const [x, z] of [[-3.6, -4.8], [3.6, -4.8], [-5.6, 5.6], [5.6, 5.6]]) F.caja(mat.columna, 0.45, ALTO, 0.45, x, ALTO / 2, z);

    // ---------------- elevador de dos postes (bahia izquierda)
    for (const z of [-1.55, 1.55]) {
      F.caja(mat.grafito, 0.32, 3.6, 0.32, -6.6, 1.8, z); F.caja(mat.rojo, 0.62, 0.05, 0.62, -6.6, 0.025, z);   // poste + placa
      F.caja(mat.rojo, 0.36, 0.1, 0.36, -6.6, 3.65, z); F.caja(mat.negro, 0.18, 0.5, 0.18, -6.38, 1.1, z);     // tapa + carro
      F.add(mat.rojo, new B3.BoxGeometry(1.3, 0.07, 0.14), -5.8, 0.1, z * 0.82, 0, z > 0 ? -0.35 : 0.35, 0);  // brazos
      F.add(mat.rojo, new B3.BoxGeometry(1.0, 0.07, 0.14), -5.95, 0.1, z * 0.45, 0, z > 0 ? 0.55 : -0.55, 0);
    }
    F.cil(mat.rojo, 0.07, 1.4, -6.85, 0.75, -1.55, 12); F.caja(mat.negro, 0.06, 0.06, 3.1, -6.6, 0.03, 0);   // cilindro hidraulico + manguera
    F.caja(mat.grafito, 0.5, 0.35, 0.35, -7.5, 0.75, -1.55);   // motor-bomba en la pared

    // ---------------- prensa hidraulica (fondo derecha)
    const px = 3.0, pz = -6.2;
    F.caja(mat.negro, 0.12, 2.1, 0.18, px - 0.55, 1.05, pz); F.caja(mat.negro, 0.12, 2.1, 0.18, px + 0.55, 1.05, pz);
    F.caja(mat.negro, 1.3, 0.16, 0.24, px, 2.1, pz); F.caja(mat.negro, 1.3, 0.12, 0.22, px, 0.9, pz);
    F.caja(mat.negro, 0.9, 0.06, 0.12, px - 0.55, 0.03, pz, Math.PI / 2); F.caja(mat.negro, 0.9, 0.06, 0.12, px + 0.55, 0.03, pz, Math.PI / 2);
    F.cil(mat.rojo, 0.09, 0.55, px, 1.75, pz, 14); F.cil(mat.acero, 0.03, 0.4, px, 1.3, pz, 10); F.caja(mat.linea, 1.1, 0.1, 0.02, px, 1.0, pz + 0.12);

    // ---------------- banco de trabajo, gabinete rojo y tablero de herramientas (pared del fondo)
    const bx = 5.6, bz = -HZ + 0.45;
    F.caja(mat.madera, 2.4, 0.06, 0.8, bx, 0.92, bz); F.caja(mat.negro, 2.3, 0.04, 0.7, bx, 0.25, bz);
    for (const dx of [-1.12, 1.12]) for (const dz of [-0.33, 0.33]) F.caja(mat.negro, 0.06, 0.9, 0.06, bx + dx, 0.45, bz + dz);
    F.caja(mat.rojo, 0.8, 0.82, 0.62, bx + 0.6, 0.47, bz - 0.02);
    for (let i = 0; i < 4; i++) F.caja(mat.acero, 0.62, 0.015, 0.01, bx + 0.6, 0.2 + i * 0.19, bz + 0.3);
    F.plano(mat.grafito, 2.4, 1.1, bx, 1.75, -HZ + 0.03);   // tablero perforado
    for (let i = 0; i < 6; i++) F.caja(mat.acero, 0.04, 0.32 + (i % 3) * 0.06, 0.02, bx - 0.9 + i * 0.36, 1.75, -HZ + 0.06, 0, 0, i % 2 ? 0.25 : -0.15);   // llaves
    F.cil(mat.rojo, 0.04, 0.3, bx + 0.9, 1.55, -HZ + 0.07, 10); F.cil(mat.acero, 0.012, 0.18, bx - 1.0, 2.1, -HZ + 0.07, 8);
    F.caja(mat.negro, 0.35, 0.18, 0.22, bx - 0.7, 1.04, bz - 0.1);   // caja de herramientas sobre el banco

    // ---------------- desmontadora de llantas y balanceadora (pared derecha)
    const dx = HX - 0.8;
    F.caja(mat.negro, 0.9, 0.85, 0.7, dx, 0.425, 1.8); F.cil(mat.rojo, 0.38, 0.08, dx, 0.89, 1.8, 20); F.caja(mat.grafito, 0.12, 1.3, 0.12, dx + 0.35, 1.4, 1.8); F.caja(mat.grafito, 0.5, 0.08, 0.08, dx + 0.12, 1.98, 1.8);
    F.caja(mat.negro, 0.65, 0.8, 0.55, dx, 0.4, -0.6); F.cil(mat.acero, 0.05, 0.4, dx - 0.4, 0.8, -0.6, 10, 0, Math.PI / 2);
    F.add(mat.negro, new B3.TorusGeometry(0.42, 0.05, 8, 18, Math.PI), dx - 0.15, 0.85, -0.6, 0, Math.PI / 2, 0);   // cubierta de la balanceadora
    F.caja(mat.grafito, 0.08, 0.5, 0.35, dx + 0.1, 1.05, -0.6);

    // ---------------- llantas apiladas, tambos y extintor
    for (let i = 0; i < 4; i++) F.add(mat.hule, new B3.TorusGeometry(0.3, 0.11, 8, 18), 6.9, 0.11 + i * 0.22, 4.9, Math.PI / 2);
    for (let i = 0; i < 2; i++) F.add(mat.hule, new B3.TorusGeometry(0.3, 0.11, 8, 18), 6.3, 0.11 + i * 0.22, 5.9, Math.PI / 2);
    F.cil(mat.azul, 0.29, 0.88, -7.2, 0.44, -6.2, 16); F.cil(mat.rojo, 0.29, 0.88, -6.55, 0.44, -6.4, 16);
    F.cil(mat.rojo, 0.08, 0.5, -HX + 0.12, 1.25, 3.2, 12); F.cil(mat.negro, 0.03, 0.1, -HX + 0.12, 1.55, 3.2, 8);
    F.caja(mat.rojo, 0.55, 1.1, 0.45, -7.4, 0.55, 5.6);   // gabinete de refacciones
    F.caja(mat.negro, 0.6, 0.12, 1.1, 2.6, 0.06, 5.6); F.cil(mat.rojo, 0.07, 1.1, 2.6, 0.55, 5.1, 10, 0.9);   // gato de patin

    // ---------------- lamparas fluorescentes colgadas (brillan sin luces reales)
    for (const x of [-4.8, 0, 4.8]) for (const z of [-3, 2]) {
      F.caja(mat.grafito, 1.7, 0.06, 0.3, x, ALTO - 0.62, z); F.caja(mat.led, 1.6, 0.04, 0.22, x, ALTO - 0.66, z);
      F.caja(mat.negro, 0.015, 0.55, 0.015, x - 0.7, ALTO - 0.32, z); F.caja(mat.negro, 0.015, 0.55, 0.015, x + 0.7, ALTO - 0.32, z);
    }

    // v7.6: charcos de luz falsos bajo cada lampara (planos aditivos con degradado, sin luces reales)
    mat.charco.map = this._texCharco(); mat.charco.color = new B3.Color(0x8a7e66);
    for (const x of [-4.8, 0, 4.8]) for (const z of [-3, 2]) F.plano(mat.charco, 3.6, 2.4, x, 0.003, z, -Math.PI / 2);
    // v7.6: tira de ventanas altas en pared derecha (luz de dia emisiva) con marcos
    for (const z of [-5, -2.5, 0, 2.5, 5]) { F.plano(mat.ventana, 2.1, 0.6, HX - 0.02, 3.55, z, 0, -Math.PI / 2); F.caja(mat.grafito, 0.06, 0.7, 0.06, HX - 0.04, 3.55, z + 1.1); }
    F.caja(mat.grafito, 0.06, 0.05, FONDO - 1, HX - 0.04, 3.88, 0); F.caja(mat.grafito, 0.06, 0.05, FONDO - 1, HX - 0.04, 3.22, 0);
    // v7.6: anaquel metalico de refacciones (pared izquierda, fondo)
    for (const y of [0.15, 0.85, 1.55, 2.25]) F.caja(mat.acero, 0.5, 0.04, 2.2, -HX + 0.3, y, -4.6);
    for (const dz of [-1.08, 1.08]) for (const dx of [0.05, 0.55]) F.caja(mat.grafito, 0.04, 2.3, 0.04, -HX + dx, 1.15, -4.6 + dz);
    for (let i = 0; i < 6; i++) F.caja(i % 2 ? mat.azul : mat.rojo, 0.36, 0.3, 0.32, -HX + 0.3, 0.32 + Math.floor(i / 2) * 0.7, -5.3 + (i % 3) * 0.7);
    // v7.6: franja neon bajo el letrero
    F.caja(mat.neon, 0.02, 0.04, 3.2, -HX + 0.03, 2.42, -1.0);

    // ================= v7.7: taller mejorado (todo fusionado por material: casi cero llamadas de dibujo nuevas, sin luces ni sombras)
    mat.amarillo = M('pintura_amarilla', 0xf2b705, 0.45, 0.2); mat.naranja = M('cono_naranja', 0xff6a13, 0.6); mat.verde = M('tambo_verde', 0x2f7d4a, 0.55, 0.2);
    mat.tapete = M('tapete_hule', 0x22252a, 0.95);
    // piso de mosaico epoxico (1 m por loseta) con juntas y brillo suave
    mat.piso.map = this._texPiso(); mat.piso.map.wrapS = mat.piso.map.wrapT = B3.RepeatWrapping; mat.piso.map.repeat.set(ANCHO / 2, FONDO / 2); mat.piso.color = new B3.Color(0xffffff);
    // tapetes de hule junto al banco y al elevador
    F.caja(mat.tapete, 2.6, 0.01, 1.1, 5.6, 0.004, -5.7); F.caja(mat.tapete, 1.2, 0.01, 3.8, -4.6, 0.004, 0);
    // grua de motor (pluma amarilla) - esquina frontal derecha
    { const x = 4.7, z = 3.4;
      F.caja(mat.amarillo, 0.1, 0.1, 1.5, x - 0.35, 0.07, z + 0.2); F.caja(mat.amarillo, 0.1, 0.1, 1.5, x + 0.35, 0.07, z + 0.2); F.caja(mat.amarillo, 0.8, 0.1, 0.1, x, 0.07, z - 0.5);
      for (const [dx, dz] of [[-0.35, 0.92], [0.35, 0.92], [-0.35, -0.5], [0.35, -0.5]]) F.cil(mat.hule, 0.06, 0.05, x + dx, 0.03, z + dz, 10, Math.PI / 2);
      F.caja(mat.amarillo, 0.12, 1.9, 0.12, x, 1.0, z - 0.5);                                         // mastil
      F.add(mat.amarillo, new B3.BoxGeometry(0.1, 0.1, 1.6), x, 1.95, z + 0.05, -0.35);                  // pluma inclinada
      F.cil(mat.rojo, 0.05, 0.75, x, 1.35, z - 0.15, 10, -0.75); F.cil(mat.acero, 0.012, 0.5, x, 1.95, z + 0.82, 6);   // gato hidraulico + cadena
      F.add(mat.acero, new B3.TorusGeometry(0.05, 0.012, 6, 12), x, 1.67, z + 0.82, 0, 0, Math.PI / 2); }
    // carrito de herramientas rojo con cajones junto al Camaro
    { const x = 2.9, z = 2.7;
      F.caja(mat.rojo, 0.75, 0.85, 0.48, x, 0.53, z); F.caja(mat.negro, 0.78, 0.04, 0.5, x, 0.97, z);
      for (let i = 0; i < 5; i++) F.caja(mat.acero, 0.6, 0.012, 0.01, x, 0.25 + i * 0.16, z + 0.245);
      for (const [dx, dz] of [[-0.32, -0.19], [0.32, -0.19], [-0.32, 0.19], [0.32, 0.19]]) F.cil(mat.hule, 0.05, 0.04, x + dx, 0.05, z + dz, 10, Math.PI / 2);
      F.cil(mat.acero, 0.015, 0.6, x - 0.42, 0.92, z, 8, 0, Math.PI / 2);                               // asa
      F.caja(mat.acero, 0.03, 0.02, 0.24, x - 0.15, 1.0, z); F.caja(mat.acero, 0.03, 0.02, 0.2, x + 0.05, 1.0, z + 0.05, 0.4); F.cil(mat.amarillo, 0.02, 0.18, x + 0.22, 1.0, z, 8, Math.PI / 2); }
    // compresor de aire (tanque horizontal rojo) cerca de la entrada
    { const x = 0.9, z = 6.3;
      F.cil(mat.rojo, 0.24, 0.9, x, 0.34, z, 16, 0, Math.PI / 2); F.caja(mat.negro, 0.36, 0.26, 0.3, x - 0.15, 0.68, z); F.cil(mat.grafito, 0.08, 0.06, x + 0.2, 0.7, z, 12);
      F.cil(mat.hule, 0.07, 0.05, x - 0.38, 0.08, z - 0.2, 10, Math.PI / 2); F.cil(mat.hule, 0.07, 0.05, x - 0.38, 0.08, z + 0.2, 10, Math.PI / 2);
      F.add(mat.amarillo, new B3.TorusGeometry(0.16, 0.012, 5, 16), x + 0.25, 0.75, z + 0.22, Math.PI / 2); }
    // prensa de banco sobre la mesa de trabajo
    { const x = 4.75, y = 0.95, z = -6.4; F.caja(mat.azul, 0.16, 0.12, 0.22, x, y + 0.06, z); F.caja(mat.azul, 0.16, 0.12, 0.05, x, y + 0.13, z + 0.13); F.cil(mat.acero, 0.012, 0.3, x, y + 0.1, z + 0.22, 6, Math.PI / 2); }
    // conos de seguridad y tambo verde de reciclaje de aceite
    for (const [x, z] of [[-2.9, 6.2], [-2.3, 6.4]]) { F.add(mat.naranja, new B3.ConeGeometry(0.16, 0.5, 10), x, 0.27, z); F.caja(mat.negro, 0.34, 0.03, 0.34, x, 0.015, z); F.add(mat.pared, new B3.CylinderGeometry(0.085, 0.105, 0.07, 10), x, 0.3, z); }
    F.cil(mat.verde, 0.29, 0.88, -7.25, 0.44, -5.6, 16); F.cil(mat.negro, 0.2, 0.02, -7.25, 0.89, -5.6, 14);
    // latas de aceite y anticongelante en el anaquel
    for (let i = 0; i < 5; i++) F.cil([mat.amarillo, mat.verde, mat.azul, mat.rojo, mat.amarillo][i], 0.07, 0.24, -HX + 0.3, 2.39, -5.4 + i * 0.32, 10);
    // aro del reloj de pared (la caratula va en el atlas de carteles)
    F.cil(mat.negro, 0.3, 0.05, 3.6, 3.15, HZ - 0.04, 24, Math.PI / 2);

    // ================= v7.8: luces de "pits de carreras" (mismo criterio: emisivo + bloom, fusionado, sin luces reales ni sombras)
    mat.neonCian = M('neon_cian', 0x19d3ff, 0.5, 0, { emissive: new B3.Color(0x19d3ff), emissiveIntensity: 3.2 });
    mat.neonAmbar = M('neon_ambar', 0xffb300, 0.5, 0, { emissive: new B3.Color(0xffa000), emissiveIntensity: 3.4 });
    // tiras LED cian a ras de piso en todo el perimetro (efecto "underglow" del taller)
    F.caja(mat.neonCian, ANCHO - 0.1, 0.025, 0.02, 0, 0.035, -HZ + 0.03); F.caja(mat.neonCian, ANCHO - 0.1, 0.025, 0.02, 0, 0.035, HZ - 0.03);
    F.caja(mat.neonCian, 0.02, 0.025, FONDO - 0.1, -HX + 0.03, 0.035, 0); F.caja(mat.neonCian, 0.02, 0.025, FONDO - 0.1, HX - 0.03, 0.035, 0);
    // pista de exhibicion: dos franjas LED ambar a los lados del cajon del Camaro, como la linea de pits
    for (const x of [-2.05, 2.05]) F.caja(mat.neonAmbar, 0.05, 0.006, 6.4, x, 0.003, 0);
    for (const z of [-3.35, 3.35]) F.caja(mat.neonAmbar, 4.15, 0.006, 0.05, 0, 0.003, z);
    // semaforo de arrancada estilo F1 en la pared del fondo (5 columnas x 2 focos rojos sobre una viga negra)
    { const x = 3.0, y = 3.25, z = -HZ + 0.04;
      F.caja(mat.negro, 2.1, 0.5, 0.06, x, y, z); F.caja(mat.grafito, 0.06, 0.9, 0.06, x - 0.9, y + 0.6, z); F.caja(mat.grafito, 0.06, 0.9, 0.06, x + 0.9, y + 0.6, z);
      for (let i = 0; i < 5; i++) { const cx = x - 0.8 + i * 0.4; F.caja(mat.grafito, 0.3, 0.44, 0.04, cx, y, z + 0.04);
        for (const dy of [-0.1, 0.1]) F.add(mat.neon, new B3.CircleGeometry(0.075, 16), cx, y + dy, z + 0.065); } }
    // franjas de bandera a cuadros bajo la cenefa LED (fondo y laterales): 1 material con textura repetida
    { const t = this._texAjedrez(); t.wrapS = t.wrapT = B3.RepeatWrapping; t.anisotropy = 8;
      mat.cuadros = new B3.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: new B3.Color(0x2a2a2a), emissiveMap: t }); mat.cuadros.name = 'bandera_cuadros';
      const h = 0.28, y = ALTO - 0.27;
      const banda = (w, x, z, ry) => { const p = new B3.PlaneGeometry(w, h), uv = p.attributes.uv; for (let k = 0; k < uv.count; k++) { uv.setX(k, uv.getX(k) * w / (h * 4)); uv.setY(k, uv.getY(k) / 4); } F.add(mat.cuadros, p, x, y, z, 0, ry); };
      banda(ANCHO - 0.2, 0, -HZ + 0.02, 0); banda(FONDO - 0.2, -HX + 0.02, 0, Math.PI / 2); banda(FONDO - 0.2, HX - 0.02, 0, -Math.PI / 2); }

    for (const m of F.mallas()) g.add(m);
    g.add(this._letreroNeon());
    g.add(this._letrero());
    this._carteles(g);
    A.scene.add(g); return this;
  }

  /** v7.7: losetas epoxicas 2x2 por textura (256 px), juntas oscuras y pequenas variaciones de tono. */
  _texPiso() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const tonos = ['#6a6e74', '#62666c', '#5d6167', '#676b71'];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { x.fillStyle = tonos[i * 2 + j]; x.fillRect(i * 128, j * 128, 128, 128); }
    for (let k = 0; k < 2600; k++) { const v = Math.random(); x.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.05 + Math.random() * 0.05})`; x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2); }
    x.fillStyle = '#2c2f33'; for (const p of [0, 127, 128, 255]) { x.fillRect(p, 0, 1, 256); x.fillRect(0, p, 256, 1); }
    const t = new B3.CanvasTexture(c); t.anisotropy = 8; return t;
  }

  /** v7.7: carteles didacticos + caratula del reloj en UNA textura (atlas 2048x512) -> 1 llamada de dibujo para los 4. */
  _carteles(g) {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
    const marco = (i, fondo, borde, titulo) => { const o = i * 512; x.fillStyle = borde; x.fillRect(o, 0, 512, 512); x.fillStyle = fondo; x.fillRect(o + 14, 14, 484, 484); x.fillStyle = borde; x.fillRect(o + 14, 14, 484, 74); x.fillStyle = '#fff'; x.font = '900 40px Inter, Arial, sans-serif'; x.fillText(titulo, o + 256, 52); return o; };
    // 1) ciclo de 4 tiempos
    { const o = marco(0, '#0f2440', '#f4a228', 'MOTOR DE 4 TIEMPOS'); const n = [['1 ADMISIÓN', '#4fc3f7', 0.15], ['2 COMPRESIÓN', '#ffd23f', 0.75], ['3 EXPLOSIÓN', '#ff5a36', 0.75], ['4 ESCAPE', '#b0bec5', 0.15]];
      n.forEach(([t, col, k], i) => { const cx = o + 70 + i * 124, top = 150; x.strokeStyle = '#cfd8dc'; x.lineWidth = 6; x.strokeRect(cx - 44, top, 88, 200); const py = top + 40 + (1 - k) * 110; x.fillStyle = i === 2 ? '#ff7b00' : col + '66'; x.fillRect(cx - 41, top + 3, 82, py - top - 3); x.fillStyle = '#90a4ae'; x.fillRect(cx - 40, py, 80, 36); x.fillStyle = '#607d8b'; x.fillRect(cx - 8, py + 36, 16, top + 200 - py - 36 + 40);
        if (i === 2) { x.fillStyle = '#ffeb3b'; x.beginPath(); x.arc(cx, top + 14, 14, 0, 7); x.fill(); } x.fillStyle = col; x.font = '800 21px Inter, Arial, sans-serif'; x.fillText(t, cx, 420); });
      x.fillStyle = '#fff'; x.font = '600 22px Inter, Arial, sans-serif'; x.fillText('aire + gasolina → aprieta → ¡PUM! → humo', o + 256, 468); }
    // 2) seguridad
    { const o = marco(1, '#0d3b2e', '#2a9d8f', 'SEGURIDAD PRIMERO'); const L = [['🥽', 'Lentes'], ['🧤', 'Guantes'], ['👟', 'Zapato cerrado'], ['🔑', 'Motor apagado'], ['🧯', 'Extintor cerca'], ['❄️', 'Motor frío']];
      L.forEach(([e, t], i) => { const cx = o + 100 + (i % 3) * 156, cy = 170 + Math.floor(i / 3) * 170; x.fillStyle = '#ffffff22'; x.beginPath(); x.arc(cx, cy, 56, 0, 7); x.fill(); x.font = '64px "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; x.fillText(e, cx, cy + 4); x.fillStyle = '#fff'; x.font = '800 22px Inter, Arial, sans-serif'; x.fillText(t, cx, cy + 82); }); }
    // 3) ficha del motor LTG
    { const o = marco(2, '#2b0d10', '#e63946', 'MOTOR LTG 2.0 TURBO'); const L = [['Cilindros', '4 en línea'], ['Potencia', '275 hp'], ['Par', '400 N·m'], ['Inyección', 'Directa'], ['Turbo', 'Doble entrada'], ['Caja', '8L45 · 8 vel.']];
      L.forEach(([a, b], i) => { const y = 135 + i * 58; x.fillStyle = i % 2 ? '#ffffff10' : '#ffffff1c'; x.fillRect(o + 34, y - 25, 444, 50); x.textAlign = 'left'; x.fillStyle = '#ffb3b8'; x.font = '700 26px Inter, Arial, sans-serif'; x.fillText(a, o + 50, y); x.textAlign = 'right'; x.fillStyle = '#fff'; x.font = '900 28px Inter, Arial, sans-serif'; x.fillText(b, o + 462, y); x.textAlign = 'center'; });
      x.fillStyle = '#ffd23f'; x.font = '700 20px Inter, Arial, sans-serif'; x.fillText('Chevrolet Camaro 1LS 2017 · Manual GM', o + 256, 482); }
    // 4) caratula del reloj (10:10)
    { const o = 3 * 512, cx = o + 256, cy = 256; x.fillStyle = '#f7f7f2'; x.beginPath(); x.arc(cx, cy, 240, 0, 7); x.fill(); x.strokeStyle = '#1d1f22'; x.lineWidth = 16; x.stroke();
      x.fillStyle = '#1d1f22'; x.font = '800 44px Inter, Arial, sans-serif'; for (let h = 1; h <= 12; h++) { const a = h / 12 * Math.PI * 2 - Math.PI / 2; x.fillText(String(h), cx + Math.cos(a) * 185, cy + Math.sin(a) * 185); }
      const mano = (a, l, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); x.stroke(); };
      mano((10 + 10 / 60) / 12 * Math.PI * 2 - Math.PI / 2, 110, 16, '#1d1f22'); mano(10 / 60 * Math.PI * 2 - Math.PI / 2, 165, 10, '#1d1f22'); x.fillStyle = '#b3141b'; x.beginPath(); x.arc(cx, cy, 14, 0, 7); x.fill();
      x.font = '700 22px Inter, Arial, sans-serif'; x.fillText('UPV', cx, cy + 80); }
    const t = new B3.CanvasTexture(c); t.anisotropy = 8; const m = new B3.MeshStandardMaterial({ map: t, roughness: 0.75, emissive: new B3.Color(0x202020), emissiveMap: t }); m.name = 'carteles';
    const F = new Fusion(), celda = (w, h, i) => { const p = new B3.PlaneGeometry(w, h), uv = p.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 4); return p; };
    F.add(m, celda(1.3, 1.3, 0), -2.6, 2.35, HZ - 0.03, 0, Math.PI);      // pared frontal: 4 tiempos
    F.add(m, celda(1.3, 1.3, 1), -0.8, 2.35, HZ - 0.03, 0, Math.PI);      // pared frontal: seguridad
    F.add(m, celda(1.3, 1.3, 2), -5.6, 2.2, -HZ + 0.03);                  // pared del fondo: ficha del motor
    F.add(m, celda(0.56, 0.56, 3), 3.6, 3.15, HZ - 0.07, 0, Math.PI);     // reloj
    for (const mm of F.mallas()) g.add(mm);
  }

  /** Tablero de ajedrez 128x128 (8x8 casillas) para el piso de exhibicion. */
  _texAjedrez() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#111316' : '#e9eaec'; x.fillRect(i * 16, j * 16, 16, 16); }
    return new B3.CanvasTexture(c);
  }

  /** Degradado radial 64x64 para los charcos de luz (textura diminuta). */
  _texCharco() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new B3.CanvasTexture(c);
  }

  /** v7.8: letrero de neon (acrilico negro + letras que brillan con el bloom). Lienzo 1024x256, una malla, sin luces. */
  _letreroNeon() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const x = c.getContext('2d');
    x.fillStyle = '#07080b'; x.fillRect(0, 0, 1024, 256);
    x.strokeStyle = '#19d3ff'; x.lineWidth = 6; x.shadowColor = '#19d3ff'; x.shadowBlur = 18; x.strokeRect(14, 14, 996, 228);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'italic 900 92px Inter, Arial, sans-serif'; x.shadowColor = '#ff2d3d'; x.shadowBlur = 26; x.fillStyle = '#ff4d5a'; x.fillText('CARRO DESDE CERO', 512, 108);
    x.shadowBlur = 10; x.fillStyle = '#ffe2e4'; x.fillText('CARRO DESDE CERO', 512, 108);
    x.font = '800 38px Inter, Arial, sans-serif'; x.shadowColor = '#ffb300'; x.shadowBlur = 16; x.fillStyle = '#ffc640'; x.fillText('TALLER STEAM  ·  UPV  ·  CAMARO 1LS', 512, 196);
    const t = new B3.CanvasTexture(c); t.anisotropy = 8;
    const m = new B3.MeshStandardMaterial({ map: t, roughness: 0.4, emissive: new B3.Color(0xffffff), emissiveMap: t, emissiveIntensity: 1.6 }); m.name = 'letrero_neon';
    const p = new B3.Mesh(new B3.PlaneGeometry(2.6, 0.65), m); p.position.set(-5.4, 3.45, -HZ + 0.03); p.castShadow = false; p.receiveShadow = false; p.name = 'taller_letrero_neon';
    return p;
  }

  /** Letrero pintado en la pared izquierda (lienzo 512x128: la unica textura del taller). */
  _letrero() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#b3141b'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#f4f4f4'; x.fillRect(8, 8, 496, 112); x.fillStyle = '#b3141b'; x.fillRect(14, 14, 484, 100);
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 46px Inter, Arial, sans-serif'; x.fillText('TALLER MECÁNICO', 256, 52); x.font = '600 24px Inter, Arial, sans-serif'; x.fillText('CARRO DESDE CERO · UPV', 256, 94);
    const t = new B3.CanvasTexture(c); const m = new B3.MeshStandardMaterial({ map: t, roughness: 0.8 }); m.name = 'letrero';
    const p = new B3.Mesh(new B3.PlaneGeometry(3.2, 0.8), m); p.position.set(-HX + 0.03, 2.9, -1.0); p.rotation.y = Math.PI / 2; p.castShadow = false; p.name = 'taller_letrero';
    return p;
  }

  /** Se oculta en el modo conduccion (alli el escenario es la carretera/pista). */
  update() {
    const g = this.grupo; if (!g) return;
    const v = !(this.A.drive && this.A.drive.active);
    if (g.visible !== v) g.visible = v;
  }
  /** v7.4.1: la camara NUNCA sale del cuarto (antes se podia alejar 25 m y se veia el taller desde afuera, como una caja).
   *  Se acota la posicion y el punto al que mira a una caja 0.35 m dentro de paredes, piso y techo. Cero costo: 6 comparaciones. */
  confinarCamara(cam, objetivo, controles) {
    const inDrive = !!(this.A.drive && this.A.drive.active);
    if (inDrive) return false;
    const g = this.grupo; if (!g || !cam) return false;
    if (controles) { const md = g.visible ? 7.5 : 90; if (controles.maxDistance !== md) controles.maxDistance = md; }   // en conduccion la pista es grande: 90 m
    if (!g.visible) return false; const m = 0.35, p = cam.position; let c = false;
    const lim = (v, a, b) => (v < a ? (c = true, a) : v > b ? (c = true, b) : v);
    p.x = lim(p.x, -HX + m, HX - m); p.z = lim(p.z, -HZ + m, HZ - m); p.y = lim(p.y, 0.25, ALTO - m);
    if (objetivo) { objetivo.x = lim(objetivo.x, -HX + 1, HX - 1); objetivo.z = lim(objetivo.z, -HZ + 1, HZ - 1); objetivo.y = lim(objetivo.y, 0.05, ALTO - 1); }
    return c;
  }
}
