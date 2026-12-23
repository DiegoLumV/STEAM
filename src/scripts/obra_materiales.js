// src/scripts/obra_materiales.js
// Guía de obra · MATERIAL EXACTO calculado con las medidas del plano. Lógica PURA (sin DOM, sin Babylon.js, sin estado global).
//
// Entrada: las habitaciones del plano (con sus vanos). Las paredes salen de generarParedes3D (calculos.js): una pared compartida
// cuenta UNA vez y los huecos de puertas y ventanas ya vienen recortados a la pared. Con eso se calcula, por pared y en total:
//   · mampostería (piezas por m² y mortero por m², Manual de Materiales, Tabla 3.1 p. 48 = A.5) descontando los vanos
//   · mortero de pega (cemento, arena y agua por m³, A.3)
//   · cimentación: viga corrida (ancho y alto de la NSR-10, Tabla E.2.2-1), concreto (A.4), mortero de limpieza y refuerzo (A.6)
//   · vanos: puertas y ventanas con su medida
//   · piezas de block del SIMULADOR (1.00 m de ancho × 0.70 m de alto) para levantar cada muro en el 3D
// «Exacto» = sin desperdicio salvo que se pida (opción desperdicio). Lo que el simulador supone y la fuente no da se declara en
// `supuestos.notas`. No incluye castillos, vigas de amarre, cubierta, pisos ni instalaciones.
import { A3_MORTEROS_VOLUMEN, A4_CONCRETOS, A5_MAMPOSTERIA, A6_BARRAS } from './referencia.js';
import { CIMENTACION } from './referencia_cimentacion.js';
import { generarParedes3D, opcionesParedes, altoPiezaMuro } from './calculos.js';

export const MAMPUESTO_POR_DEFECTO = 'farol_n5:soga';
export const MORTERO_POR_DEFECTO = '1:4';
export const CONCRETO_POR_DEFECTO = '1:2:3';
export const MORTERO_LIMPIEZA_MEZCLA = '1:6';
export const ESTRIBO_SEPARACION_M = 0.20;     // NSR-10 E.2.2-1: estribos Nº 2 a 200 mm
export const RECUBRIMIENTO_M = 0.05;          // supuesto del simulador
export const GANCHO_M = 0.10;                 // supuesto del simulador (cada gancho)
export const BARRA_COMERCIAL_M = 6;           // supuesto del simulador
export const COLUMNA_SIMULADOR_M = 1.0;       // ancho de una pieza de block del simulador
const EPS = 1e-9;

const r3 = n => Math.round(n * 1000) / 1000;
const esObj = x => x !== null && typeof x === 'object';
const esNum = n => typeof n === 'number' && Number.isFinite(n);

/** Mampuestos de A.5 con cada aparejo: [{ clave:'farol_n5:soga', etiqueta, ... }]. */
export const OPCIONES_MAMPUESTO = Object.freeze(
  Object.entries(A5_MAMPOSTERIA.filas).flatMap(([k, fila]) => Object.keys(fila.aparejos).map(ap => Object.freeze({
    clave: `${k}:${ap}`, mampuesto: k, aparejo: ap, nombre: fila.nombre,
    etiqueta: `${fila.nombre} (${fila.dimensiones_m.valor.map(d => Math.round(d * 100)).join('×')} cm) · ${ap}`,
  }))));

/** Morteros de pega que permite la NSR-10 D.3 (tipos H, M, S y N) y que tiene A.3 (1:2, 1:3 y 1:4). */
export const OPCIONES_MORTERO = Object.freeze(['1:2', '1:3', '1:4']);
export const OPCIONES_DESPERDICIO = Object.freeze([0, 0.05, 0.1]);

function normalizarOpciones(op) {
  const o = esObj(op) ? op : {};
  const mamp = OPCIONES_MAMPUESTO.find(m => m.clave === o.mampuesto) || OPCIONES_MAMPUESTO.find(m => m.clave === MAMPUESTO_POR_DEFECTO);
  const mortero = OPCIONES_MORTERO.includes(o.mortero) ? o.mortero : MORTERO_POR_DEFECTO;
  const concreto = Object.prototype.hasOwnProperty.call(A4_CONCRETOS.filas, o.concreto) ? o.concreto : CONCRETO_POR_DEFECTO;
  const pisos = o.pisos === 2 ? 2 : 1;
  const desperdicio = esNum(o.desperdicio) && o.desperdicio >= 0 && o.desperdicio <= 0.5 ? o.desperdicio : 0;
  return { mamp, mortero, concreto, pisos, desperdicio, pared: opcionesParedes(o) };
}

const LADOS = { norte: 'Norte', sur: 'Sur', este: 'Este', oeste: 'Oeste' };

// Lado de la pared respecto de una habitación (norte = mayor z, este = mayor x, como en el editor del plano).
function ladoDe(pared, hab) {
  if (!hab) return null;
  const eq = (a, b) => Math.abs(a - b) < 1e-6;
  if (pared.orientacion === 'h') return eq(pared.z1, hab.z + hab.largo) ? 'norte' : eq(pared.z1, hab.z) ? 'sur' : null;
  return eq(pared.x1, hab.x + hab.ancho) ? 'este' : eq(pared.x1, hab.x) ? 'oeste' : null;
}

function nombrePared(pared, habs) {
  const hs = pared.habitaciones.map(id => habs.find(h => h.id === id)).filter(Boolean);
  const nom = h => (h && h.nombre) || (h && h.id) || '';
  if (hs.length >= 2) return `Pared compartida (${hs.map(nom).join(' | ')})`;
  const lado = ladoDe(pared, hs[0]);
  return `Pared ${lado ? LADOS[lado] : ''}${lado ? ' ' : ''}de ${nom(hs[0])}`.replace(/\s+/g, ' ').trim();
}

const dosificacion = (tabla, clave, volM3) => {
  const f = tabla.filas[clave];
  return { cementoKg: f.cemento_kg.valor * volM3, cementoSacos: f.cemento_sacos.valor * volM3, arenaM3: f.arena_m3.valor * volM3 };
};

function vacio(o) {
  const cero = { volM3: 0, cementoKg: 0, cementoSacos: 0, arenaM3: 0, aguaL: 0 };
  return {
    vacio: true, paredes: [],
    totales: { longitudParedes: 0, areaBruta: 0, areaHuecos: 0, areaNeta: 0, ladrillos: 0, morteroM3: 0, puertas: 0, ventanas: 0, piezasSimulador: 0 },
    mortero: { tipo: o.mortero, ...cero },
    cimentacion: {
      pisos: o.pisos, longitud: 0, ancho: 0, alto: 0, volConcretoM3: 0,
      concreto: { mezcla: o.concreto, cementoKg: 0, cementoSacos: 0, arenaM3: 0, balastoM3: 0, aguaL: 0 },
      limpieza: { mezcla: MORTERO_LIMPIEZA_MEZCLA, ...cero },
      refuerzo: {
        longitudinal: { barras: 4, designacion: '', metros: 0, kg: 0, barrasComerciales: 0 },
        estribos: { designacion: 'Nº 2', cantidad: 0, metros: 0, kg: 0, barrasComerciales: 0 },
      },
    },
    vanos: [], supuestos: supuestos(o, opcionesParedes({})),
  };
}

function supuestos(o, pared) {
  const fila = A5_MAMPOSTERIA.filas[o.mamp.mampuesto];
  return {
    mampuesto: { clave: o.mamp.clave, nombre: fila.nombre, aparejo: o.mamp.aparejo, dimensiones_m: fila.dimensiones_m.valor,
      ladrillosPorM2: fila.aparejos[o.mamp.aparejo].ladrillos_por_m2.valor, morteroM3PorM2: fila.aparejos[o.mamp.aparejo].mortero_m3_por_m2.valor },
    mortero: o.mortero, concreto: o.concreto, pisos: o.pisos, desperdicio: o.desperdicio,
    altura: pared.altura, grosor: pared.grosor, alfeizar: pared.alfeizar,
    notas: [
      'Longitudes medidas sobre el eje de cada pared del plano; una pared compartida se cuenta una sola vez.',
      'El área de cada vano se descuenta del muro (la puerta desde el suelo, la ventana desde el alféizar).',
      'Piezas y mortero por m² de muro: Manual de Materiales, Tabla 3.1 (p. 48), sin desperdicio salvo que lo agregues. Mortero y concreto por m³: Tablas 3.2 y 3.3.',
      'Viga de cimentación: ancho, alto y refuerzo de la NSR-10, Tabla E.2.2-1 (4 barras Nº 3 un piso o Nº 4 dos pisos, estribos Nº 2 a 200 mm; cifras tomadas del texto del PDF, verifícalas con la norma). Recubrimiento de 5 cm, ganchos de 10 cm y barras comerciales de 6 m son supuestos del simulador.',
      'La lista no incluye castillos, vigas de amarre, cubierta, pisos ni instalaciones: calcula muros, mortero, cimentación y vanos.',
      'Valores de referencia para aprender; no es un diseño estructural validado.',
    ],
  };
}

/**
 * Material exacto de un conjunto de habitaciones del plano.
 * @param {object[]} habitaciones  habitaciones del plano ({id, nombre, x, z, ancho, largo, vanos?})
 * @param {{altura?, grosor?, alfeizar?, mampuesto?, mortero?, concreto?, pisos?, desperdicio?}} [opciones]
 */
export function calcularMateriales(habitaciones, opciones) {
  const o = normalizarOpciones(opciones);
  const habs = (Array.isArray(habitaciones) ? habitaciones : []).filter(h => esObj(h) && typeof h.id === 'string' && [h.x, h.z, h.ancho, h.largo].every(esNum) && h.ancho > 0 && h.largo > 0);
  const paredes3d = habs.length ? generarParedes3D(habs, o.pared) : [];
  if (!paredes3d.length) return vacio(o);

  const fila = A5_MAMPOSTERIA.filas[o.mamp.mampuesto].aparejos[o.mamp.aparejo];
  const lm2 = fila.ladrillos_por_m2.valor, mm2 = fila.mortero_m3_por_m2.valor;
  const factor = 1 + o.desperdicio;
  const filas = Math.max(1, Math.ceil(o.pared.altura / altoPiezaMuro('block') - EPS));

  const paredes = paredes3d.map(p => {
    const huecos = p.huecos.map(h => ({
      tipo: h.tipo, hab: h.hab, vano: h.vano, ancho: r3(h.u1 - h.u0), alto: r3(h.y1 - h.y0), area: r3((h.u1 - h.u0) * (h.y1 - h.y0)),
    }));
    const areaBruta = p.longitud * p.altura;
    const areaHuecos = huecos.reduce((s, h) => s + h.area, 0);
    const areaNeta = Math.max(0, areaBruta - areaHuecos);
    const nPuertas = huecos.filter(h => h.tipo === 'puerta').length, nVentanas = huecos.filter(h => h.tipo === 'ventana').length;
    const columnas = Math.max(1, Math.ceil(p.longitud / COLUMNA_SIMULADOR_M - EPS));
    return {
      id: p.id, nombre: nombrePared(p, habs), orientacion: p.orientacion, habitaciones: p.habitaciones.slice(),
      longitud: r3(p.longitud), altura: p.altura, grosor: p.grosor,
      areaBruta: r3(areaBruta), huecos, areaHuecos: r3(areaHuecos), areaNeta: r3(areaNeta),
      ladrillos: Math.ceil(areaNeta * lm2 * factor - EPS),
      morteroM3: areaNeta * mm2 * factor,
      simulador: { columnas, filas, piezas: Math.max(0, columnas * filas - nPuertas * Math.min(4, filas) - nVentanas * Math.min(2, filas)) },
    };
  });

  const suma = (f) => paredes.reduce((s, p) => s + f(p), 0);
  const totales = {
    longitudParedes: r3(suma(p => p.longitud)),
    areaBruta: r3(suma(p => p.areaBruta)), areaHuecos: r3(suma(p => p.areaHuecos)), areaNeta: r3(suma(p => p.areaNeta)),
    ladrillos: suma(p => p.ladrillos), morteroM3: suma(p => p.morteroM3),
    puertas: suma(p => p.huecos.filter(h => h.tipo === 'puerta').length),
    ventanas: suma(p => p.huecos.filter(h => h.tipo === 'ventana').length),
    piezasSimulador: suma(p => p.simulador.piezas),
  };

  const mf = A3_MORTEROS_VOLUMEN.filas[o.mortero];
  const mortero = { tipo: o.mortero, volM3: totales.morteroM3, ...dosificacion(A3_MORTEROS_VOLUMEN, o.mortero, totales.morteroM3), aguaL: mf.agua_L_arena_humeda.valor * totales.morteroM3 };

  // Cimentación: viga corrida bajo todas las paredes (eje).
  const dos = o.pisos === 2;
  const ancho = dos ? CIMENTACION.ANCHO_VIGA_2P.valor : CIMENTACION.ANCHO_VIGA_1P.valor;
  const alto = dos ? CIMENTACION.ALTURA_VIGA_2P.valor : CIMENTACION.ALTURA_VIGA_1P.valor;
  const longitud = totales.longitudParedes;
  const volConcreto = longitud * ancho * alto;
  const cf = A4_CONCRETOS.filas[o.concreto];
  const concreto = {
    mezcla: o.concreto, ...dosificacion(A4_CONCRETOS, o.concreto, volConcreto),
    balastoM3: cf.balasto_m3.valor * volConcreto, aguaL: cf.agua_L_agregados_humedos.valor * volConcreto,
  };
  const volLimpieza = ancho * CIMENTACION.MORTERO_LIMPIEZA.valor * longitud;
  const limpieza = { mezcla: MORTERO_LIMPIEZA_MEZCLA, volM3: volLimpieza, ...dosificacion(A3_MORTEROS_VOLUMEN, MORTERO_LIMPIEZA_MEZCLA, volLimpieza),
    aguaL: A3_MORTEROS_VOLUMEN.filas[MORTERO_LIMPIEZA_MEZCLA].agua_L_arena_humeda.valor * volLimpieza };

  const desLong = dos ? 'Nº 4' : 'Nº 3';
  const masaLong = A6_BARRAS.filas[desLong].masa_kg_m.valor, masaEst = A6_BARRAS.filas['Nº 2'].masa_kg_m.valor;
  const metrosLong = 4 * longitud;
  const perimEstribo = 2 * (ancho - 2 * RECUBRIMIENTO_M) + 2 * (alto - 2 * RECUBRIMIENTO_M) + 2 * GANCHO_M;
  const nEstribos = paredes.reduce((s, p) => s + Math.floor(p.longitud / ESTRIBO_SEPARACION_M + EPS) + 1, 0);
  const metrosEst = nEstribos * perimEstribo;
  const refuerzo = {
    longitudinal: { barras: 4, designacion: desLong, metros: metrosLong, kg: metrosLong * masaLong, barrasComerciales: Math.ceil(metrosLong / BARRA_COMERCIAL_M - EPS) },
    estribos: { designacion: 'Nº 2', separacion: ESTRIBO_SEPARACION_M, cantidad: nEstribos, metros: metrosEst, kg: metrosEst * masaEst, barrasComerciales: Math.ceil(metrosEst / BARRA_COMERCIAL_M - EPS) },
  };

  // Vanos: una fila por puerta o ventana del plano.
  const vanos = [];
  for (const p of paredes) for (const h of p.huecos) vanos.push({ tipo: h.tipo, pared: p.nombre, ancho: h.ancho, alto: h.alto, area: h.area });

  return {
    vacio: false, paredes, totales, mortero,
    cimentacion: { pisos: o.pisos, longitud, ancho, alto, volConcretoM3: volConcreto, concreto, limpieza, refuerzo },
    vanos, supuestos: supuestos(o, o.pared),
  };
}
