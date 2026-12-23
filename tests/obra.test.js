// tests/obra.test.js
// Guía de obra · lógica pura: suelos (obra_suelos.js), material exacto desde el plano (obra_materiales.js) y etapas (obra_flujo.js).
//   node --test tests/obra.test.js
// Sin DOM, sin Babylon.js, sin servidor ni base de datos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SUELOS_OBRA, IDS_SUELO, perfilSuelo, recomendacionCimentacion, avisosCimentacionSuelo, textoDificultad } from '../src/scripts/obra_suelos.js';
import { calcularMateriales, OPCIONES_MAMPUESTO, OPCIONES_MORTERO } from '../src/scripts/obra_materiales.js';
import {
  ETAPAS, obraVacia, sanearObra, serializarObra, estadoEtapas, etapaActual, advertenciaSalto, saltarHasta, planoBloqueado,
  tomarMedidas, resumenObra,
} from '../src/scripts/obra_flujo.js';
import { A1_FACTORES_SUELO } from '../src/scripts/referencia.js';
import { generarPlantilla, sanearHabitaciones, sanearPlano } from '../src/scripts/calculos.js';

const casaDos = () => sanearHabitaciones(generarPlantilla('dos', { ancho: 10, largo: 10 }).map((h, i) => ({ ...h, id: `h${i + 1}` })));
const conVanos = () => {
  const h = casaDos();
  h[0].vanos = [
    { id: 'v1', tipo: 'puerta', lado: 'sur', offset: 1, ancho: 0.8, alto: 2.1 },
    { id: 'v2', tipo: 'ventana', lado: 'norte', offset: 1, ancho: 1, alto: 1.2 },
  ];
  return h;
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

// ───────────────────────────── Suelos ─────────────────────────────
test('S1 · hay un perfil por cada suelo de A.1 que tiene factor (9) y ninguno para los que no', () => {
  const conFactor = Object.entries(A1_FACTORES_SUELO.filas).filter(([, f]) => f.factor_banco_suelto.valor !== null).map(([k]) => k).sort();
  assert.deepEqual([...IDS_SUELO].sort(), conFactor);
  assert.equal(IDS_SUELO.length, 9);
  assert.equal(perfilSuelo('afirmado_bases_vias'), null);
  assert.equal(perfilSuelo('inventado'), null);
});

test('S2 · cada perfil trae color, aptitud, dificultad 1–5, herramienta, avisos y su etiqueta de criterio educativo', () => {
  for (const id of IDS_SUELO) {
    const p = perfilSuelo(id);
    assert.match(p.color, /^#[0-9a-f]{6}$/i, id);
    assert.ok(['baja', 'media', 'alta'].includes(p.aptitud), id);
    assert.ok(Number.isInteger(p.dificultad) && p.dificultad >= 1 && p.dificultad <= 5, id);
    assert.ok(p.herramienta.length > 3 && p.resumen.length > 10, id);
    assert.equal(p.es_estimacion, true, 'los valores propios del simulador deben declararse como estimación');
    assert.ok(p.profRecomM >= 0.5, `${id}: nunca por debajo del mínimo de la NSR-10 (0.50 m)`);
    assert.ok(p.anchoMult >= 1, id);
  }
  assert.ok(Object.isFrozen(SUELOS_OBRA));
});

test('S3 · recomendación de cimentación: el ancho parte del mínimo de la NSR-10 y se multiplica según el suelo', () => {
  const r1 = recomendacionCimentacion('tierra_vegetal', 1);
  cerca(r1.anchoNsrM, 0.25); cerca(r1.profNsrM, 0.5);
  cerca(r1.anchoRecomM, 0.25 * perfilSuelo('tierra_vegetal').anchoMult);
  const r2 = recomendacionCimentacion('roca_desmontada_barrenos', 2);
  cerca(r2.anchoNsrM, 0.30);
  assert.ok(r2.anchoRecomM >= 0.30);
  assert.equal(recomendacionCimentacion('nada', 1), null);
});

test('S4 · avisos: una zanja menos profunda que la recomendada avisa; una suficiente no', () => {
  const rec = recomendacionCimentacion('tierra_vegetal', 1);
  const poca = avisosCimentacionSuelo('tierra_vegetal', { profM: 0.54, anchoM: 0.25, pisos: 1 });
  assert.ok(poca.some(a => a.codigo === 'prof_menor_recomendada'));
  assert.ok(poca.some(a => a.codigo === 'ancho_menor_recomendado'));
  const bien = avisosCimentacionSuelo('tierra_vegetal', { profM: rec.profRecomM, anchoM: rec.anchoRecomM, pisos: 1 });
  assert.equal(bien.filter(a => a.codigo.endsWith('recomendada') || a.codigo.endsWith('recomendado')).length, 0);
  assert.deepEqual(avisosCimentacionSuelo('inventado', { profM: 1, anchoM: 1, pisos: 1 }), []);
});

test('S5 · textoDificultad cubre 1–5', () => {
  for (let d = 1; d <= 5; d++) assert.ok(textoDificultad(d).length > 3);
  assert.equal(textoDificultad(9), '');
});

// ─────────────────────── Material exacto desde el plano ───────────────────────
test('M1 · casa de 2 ambientes sin vanos: 7 paredes, 30 m de muro, 84 m² y 1 934 piezas (bloque Nº 5, soga; cada pared se redondea hacia arriba: 2×322 + 5×258)', () => {
  const m = calcularMateriales(casaDos());
  assert.equal(m.paredes.length, 7);
  cerca(m.totales.longitudParedes, 30);
  cerca(m.totales.areaBruta, 84);
  cerca(m.totales.areaNeta, 84);
  assert.equal(m.totales.ladrillos, 2 * 322 + 5 * 258);
  cerca(m.totales.morteroM3, 84 * 0.029);
  assert.equal(m.totales.puertas, 0);
  assert.equal(m.totales.ventanas, 0);
});

test('M2 · el mortero 1:4 sale de la tabla A.3 (cemento, arena, agua) sobre el volumen de mortero', () => {
  const m = calcularMateriales(casaDos());
  const v = 84 * 0.029;
  cerca(m.mortero.volM3, v);
  assert.equal(m.mortero.tipo, '1:4');
  cerca(m.mortero.cementoKg, v * 364, 1e-6);
  cerca(m.mortero.cementoSacos, v * 7.25, 1e-6);
  cerca(m.mortero.arenaM3, v * 1.16, 1e-6);
  cerca(m.mortero.aguaL, v * 170, 1e-6);
});

test('M3 · los vanos se descuentan del área: puerta 0.8×2.1 y ventana 1×1.2 (alféizar 1.0)', () => {
  const m = calcularMateriales(conVanos());
  assert.equal(m.totales.puertas, 1);
  assert.equal(m.totales.ventanas, 1);
  cerca(m.totales.areaHuecos, 0.8 * 2.1 + 1 * 1.2);
  const sur = m.paredes.find(p => p.huecos.some(h => h.tipo === 'puerta'));
  cerca(sur.longitud, 5);
  cerca(sur.areaNeta, 14 - 1.68);
  assert.equal(sur.ladrillos, Math.ceil((14 - 1.68) * 23));
  assert.equal(sur.huecos[0].ancho, 0.8);
  cerca(m.totales.areaNeta, 84 - 2.88);
});

test('M4 · piezas del simulador: columnas = ceil(L), filas = ceil(H/0.7); puerta quita 4 celdas y ventana 2', () => {
  const m = calcularMateriales(conVanos());
  const sur = m.paredes.find(p => p.huecos.some(h => h.tipo === 'puerta'));
  assert.equal(sur.simulador.columnas, 5);
  assert.equal(sur.simulador.filas, 4);
  assert.equal(sur.simulador.piezas, 20 - 4);
  const norte = m.paredes.find(p => p.huecos.some(h => h.tipo === 'ventana'));
  assert.equal(norte.simulador.piezas, 20 - 2);
  assert.equal(m.totales.piezasSimulador, m.paredes.reduce((s, p) => s + p.simulador.piezas, 0));
});

test('M5 · cimentación: viga 0.25×0.20 sobre los 30 m de eje = 1.5 m³ de concreto 1:2:3 con su cemento, arena, balasto y agua', () => {
  const m = calcularMateriales(casaDos());
  const c = m.cimentacion;
  cerca(c.longitud, 30); cerca(c.ancho, 0.25); cerca(c.alto, 0.2);
  cerca(c.volConcretoM3, 1.5);
  assert.equal(c.concreto.mezcla, '1:2:3');
  cerca(c.concreto.cementoSacos, 1.5 * 7.0);
  cerca(c.concreto.arenaM3, 1.5 * 0.555);
  cerca(c.concreto.balastoM3, 1.5 * 0.835);
  cerca(c.concreto.aguaL, 1.5 * 160);
  cerca(c.limpieza.volM3, 0.25 * 0.04 * 30);
});

test('M6 · refuerzo de la viga (NSR-10 E.2.2-1): 4 barras Nº 3 corridas y estribos Nº 2 cada 0.20 m, con masa de A.6', () => {
  const r = calcularMateriales(casaDos()).cimentacion.refuerzo;
  assert.equal(r.longitudinal.barras, 4);
  assert.equal(r.longitudinal.designacion, 'Nº 3');
  cerca(r.longitudinal.metros, 120);
  cerca(r.longitudinal.kg, 120 * 0.56);
  assert.equal(r.estribos.designacion, 'Nº 2');
  assert.equal(r.estribos.cantidad, 157);
  cerca(r.estribos.metros, 157 * 0.7);
  cerca(r.estribos.kg, 157 * 0.7 * 0.25);
  assert.equal(r.longitudinal.barrasComerciales, 20);
  assert.equal(r.estribos.barrasComerciales, Math.ceil(157 * 0.7 / 6));
});

test('M7 · dos pisos usa viga 0.30×0.30 y barras Nº 4', () => {
  const m = calcularMateriales(casaDos(), { pisos: 2 });
  cerca(m.cimentacion.ancho, 0.3); cerca(m.cimentacion.alto, 0.3);
  assert.equal(m.cimentacion.refuerzo.longitudinal.designacion, 'Nº 4');
  cerca(m.cimentacion.volConcretoM3, 30 * 0.3 * 0.3);
});

test('M8 · desperdicio: +10 % sube las piezas por pared, el exacto (0 %) no cambia', () => {
  const base = calcularMateriales(casaDos());
  const d10 = calcularMateriales(casaDos(), { desperdicio: 0.1 });
  assert.equal(base.totales.ladrillos, 1934);
  assert.ok(d10.totales.ladrillos > base.totales.ladrillos);
  assert.equal(d10.paredes[0].ladrillos, Math.ceil(base.paredes[0].areaNeta * 23 * 1.1));
});

test('M9 · el mampuesto y el mortero son elegibles; una clave inválida vuelve al valor por defecto', () => {
  assert.ok(OPCIONES_MAMPUESTO.length >= 8);
  assert.ok(OPCIONES_MORTERO.includes('1:3') && OPCIONES_MORTERO.includes('1:4'));
  const a = calcularMateriales(casaDos(), { mampuesto: 'ladrillo_comun:soga' });
  assert.equal(a.totales.ladrillos, 84 * 45);
  const b = calcularMateriales(casaDos(), { mampuesto: 'no_existe', mortero: '9:9' });
  assert.equal(b.supuestos.mampuesto.clave, 'farol_n5:soga');
  assert.equal(b.mortero.tipo, '1:4');
});

test('M10 · plano vacío o basura: todo en cero, sin excepciones', () => {
  for (const entrada of [[], null, undefined, 'x', [{}], [{ id: 'h1', x: 0, z: 0, ancho: -1, largo: 3 }]]) {
    const m = calcularMateriales(entrada);
    assert.equal(m.paredes.length, 0);
    assert.equal(m.totales.ladrillos, 0);
    assert.equal(m.cimentacion.volConcretoM3, 0);
    assert.equal(m.vacio, true);
  }
});

test('M11 · los nombres de las paredes dicen el lado y la habitación; la compartida lo indica', () => {
  const m = calcularMateriales(casaDos());
  const comp = m.paredes.filter(p => p.habitaciones.length === 2);
  assert.equal(comp.length, 1);
  assert.match(comp[0].nombre, /compartida/i);
  assert.ok(m.paredes.every(p => /Pared/.test(p.nombre)));
  assert.ok(m.paredes.some(p => /Norte/.test(p.nombre)) && m.paredes.some(p => /Oeste/.test(p.nombre)));
});

test('M12 · los supuestos propios del simulador se declaran como estimación', () => {
  const m = calcularMateriales(casaDos());
  assert.ok(Array.isArray(m.supuestos.notas) && m.supuestos.notas.length >= 3);
  assert.ok(m.supuestos.notas.some(t => /castillos/i.test(t) && /no incluye/i.test(t)));
});

// ───────────────────────────── Flujo por etapas ─────────────────────────────
const ctxBase = (extra = {}) => ({
  obra: obraVacia(), suelo: null, habitaciones: [],
  construccion: { piezasNecesarias: 0, piezasConstruidas: 0 }, ...extra,
});

test('F1 · hay 6 etapas en el orden Suelo → Terreno → Plano → Materiales → Construcción → Cierre', () => {
  assert.deepEqual(ETAPAS.map(e => e.id), ['suelo', 'medidas', 'plano', 'materiales', 'construccion', 'cierre']);
  for (const e of ETAPAS) assert.ok(e.titulo && e.que && e.porque && e.evalua && e.accion, e.id);
});

test('F2 · proyecto nuevo: la etapa actual es Suelo y las demás están pendientes', () => {
  const est = estadoEtapas(ctxBase());
  assert.equal(est[0].estado, 'actual');
  assert.ok(est.slice(1).every(e => e.estado === 'pendiente'));
  assert.equal(etapaActual(ctxBase()), 'suelo');
});

test('F3 · con suelo la actual pasa a Terreno; con medidas, a Plano', () => {
  assert.equal(etapaActual(ctxBase({ suelo: 'tierra_franca' })), 'medidas');
  const obra = tomarMedidas(obraVacia(), { ancho: 12, largo: 9 });
  assert.equal(etapaActual(ctxBase({ suelo: 'tierra_franca', obra })), 'plano');
  assert.deepEqual(obra.medidas, { ancho: 12, largo: 9 });
});

test('F4 · el plano está hecho con ≥ 1 habitación y ≥ 1 puerta; el checklist dice qué falta', () => {
  const obra = tomarMedidas(obraVacia(), { ancho: 12, largo: 9 });
  const sin = estadoEtapas(ctxBase({ suelo: 'x', obra, habitaciones: casaDos() })).find(e => e.id === 'plano');
  assert.equal(sin.estado, 'actual');
  assert.ok(sin.pendientes.some(t => /puerta/i.test(t)));
  const con = estadoEtapas(ctxBase({ suelo: 'x', obra, habitaciones: conVanos() })).find(e => e.id === 'plano');
  assert.equal(con.estado, 'hecha');
});

test('F5 · un proyecto antiguo con plano dibujado no se bloquea por falta de medidas', () => {
  const est = estadoEtapas(ctxBase({ suelo: 'x', habitaciones: conVanos() }));
  assert.equal(est.find(e => e.id === 'medidas').estado, 'hecha');
  assert.equal(planoBloqueado({ guiaActiva: true, obra: obraVacia(), habitaciones: conVanos() }), false);
});

test('F6 · el plano se bloquea hasta tomar medidas (o saltarlas); con la guía apagada nunca se bloquea', () => {
  assert.equal(planoBloqueado({ guiaActiva: true, obra: obraVacia(), habitaciones: [] }), true);
  assert.equal(planoBloqueado({ guiaActiva: false, obra: obraVacia(), habitaciones: [] }), false);
  assert.equal(planoBloqueado({ guiaActiva: true, obra: tomarMedidas(obraVacia(), { ancho: 8, largo: 8 }), habitaciones: [] }), false);
  const saltada = saltarHasta(obraVacia(), ctxBase(), 'plano').obra;
  assert.equal(planoBloqueado({ guiaActiva: true, obra: saltada, habitaciones: [] }), false);
});

test('F7 · saltar: ir al Plano sin suelo ni medidas marca ambas como saltadas y devuelve su aviso', () => {
  const r = saltarHasta(obraVacia(), ctxBase(), 'plano');
  assert.deepEqual(r.saltadas, ['suelo', 'medidas']);
  assert.deepEqual(r.obra.saltadas, ['suelo', 'medidas']);
  const est = estadoEtapas(ctxBase({ obra: r.obra }));
  assert.equal(est[0].estado, 'saltada');
  assert.equal(est[1].estado, 'saltada');
  assert.equal(est[2].estado, 'actual');
  assert.ok(advertenciaSalto('suelo').length > 20 && advertenciaSalto('medidas').length > 20);
  assert.equal(advertenciaSalto('cierre'), '');
});

test('F8 · completar una etapa saltada la quita de «saltadas» en el estado calculado (queda hecha)', () => {
  const r = saltarHasta(obraVacia(), ctxBase(), 'plano');
  const est = estadoEtapas(ctxBase({ obra: r.obra, suelo: 'tierra_franca' }));
  assert.equal(est[0].estado, 'hecha');
});

test('F9 · la construcción se completa con todas las piezas del plano colocadas', () => {
  const obra = { ...tomarMedidas(obraVacia(), { ancho: 12, largo: 9 }), materialesVistos: true };
  const ctx = ctxBase({ suelo: 'x', obra, habitaciones: conVanos(), construccion: { piezasNecesarias: 100, piezasConstruidas: 40 } });
  const c = estadoEtapas(ctx).find(e => e.id === 'construccion');
  assert.equal(c.estado, 'actual');
  assert.equal(c.avance, 0.4);
  const fin = estadoEtapas({ ...ctx, construccion: { piezasNecesarias: 100, piezasConstruidas: 100 } }).find(e => e.id === 'construccion');
  assert.equal(fin.estado, 'hecha');
});

test('F10 · sanear/serializar la obra: descarta basura, limita las medidas a 1–20 m y conserva lo válido', () => {
  assert.deepEqual(sanearObra(null), obraVacia());
  assert.deepEqual(sanearObra('x'), obraVacia());
  const o = sanearObra({ v: 1, medidas: { ancho: 99, largo: 5 }, saltadas: ['suelo', 'x', 'suelo', 'cierre'], materialesVistos: 'sí' });
  assert.equal(o.medidas, null);
  assert.deepEqual(o.saltadas, ['suelo']);
  assert.equal(o.materialesVistos, false);
  const bueno = sanearObra({ v: 1, medidas: { ancho: 8.5, largo: 6 }, saltadas: ['materiales'], materialesVistos: true, cierre: { fecha: '2026-12-21' } });
  assert.deepEqual(bueno.medidas, { ancho: 8.5, largo: 6 });
  assert.equal(bueno.cierre.fecha, '2026-12-21');
  assert.deepEqual(sanearObra(JSON.parse(JSON.stringify(serializarObra(bueno)))), bueno);
});

test('F11 · resumen técnico: suelo, lote, habitaciones, material y criterios con cumple / pendiente', () => {
  const obra = { ...tomarMedidas(obraVacia(), { ancho: 12, largo: 9 }), materialesVistos: true };
  const habs = conVanos();
  const r = resumenObra({
    obra, suelo: 'tierra_franca', habitaciones: habs, materiales: calcularMateriales(habs),
    construccion: { piezasNecesarias: 100, piezasConstruidas: 100, puertasNecesarias: 1, puertasColocadas: 1, ventanasNecesarias: 1, ventanasColocadas: 0 },
    cimentacion: { profM: 0.7, anchoM: 0.25, pisos: 1 }, electricidad: { cables: 3, focos: 2, probada: true },
  });
  assert.equal(r.suelo.id, 'tierra_franca');
  assert.deepEqual(r.lote, { ancho: 12, largo: 9, area: 108 });
  assert.equal(r.habitaciones.length, 2);
  assert.ok(r.areaConstruidaM2 > 0);
  const por = Object.fromEntries(r.criterios.map(c => [c.id, c]));
  assert.equal(por.muros.cumple, true);
  assert.equal(por.ventanas.cumple, false);
  assert.equal(por.electricidad.cumple, true);
  assert.ok(por.cimentacion);
  assert.ok(r.criterios.every(c => c.texto && c.detalle));
});

test('F12 · sanearPlano conserva el suelo elegido (base para guardar la elección sin tablas nuevas)', () => {
  const p = sanearPlano({ suelo: 'tierra_franca' });
  assert.equal(p.suelo, 'tierra_franca');
});

test('F13 · suelo por defecto tras saltar la etapa: queda «saltada» (no «hecha») hasta que se elige uno', () => {
  const omitido = { ...obraVacia(), saltadas: ['suelo'], sueloDefecto: true };
  const e1 = estadoEtapas(ctxBase({ obra: omitido, suelo: 'tierra_vegetal' })).find(e => e.id === 'suelo');
  assert.equal(e1.estado, 'saltada');
  const elegido = { ...obraVacia(), sueloDefecto: false };
  assert.equal(estadoEtapas(ctxBase({ obra: elegido, suelo: 'tierra_franca' })).find(e => e.id === 'suelo').estado, 'hecha');
  assert.equal(sanearObra({ sueloDefecto: 'sí' }).sueloDefecto, false);
  assert.equal(sanearObra({ sueloDefecto: true }).sueloDefecto, true);
});

test('F14 · las opciones de materiales se guardan solo si son válidas', () => {
  assert.equal(sanearObra({}).opciones, null);
  assert.deepEqual(sanearObra({ opciones: { mampuesto: 'ladrillo_comun:soga', mortero: '1:3', pisos: 2, desperdicio: 0.1 } }).opciones,
    { mampuesto: 'ladrillo_comun:soga', mortero: '1:3', pisos: 2, desperdicio: 0.1 });
  assert.deepEqual(sanearObra({ opciones: { mampuesto: 'x', mortero: '1:9', pisos: 3, desperdicio: 7 } }).opciones, null);
  assert.deepEqual(sanearObra({ opciones: { mortero: '1:2', otro: 1 } }).opciones, { mortero: '1:2' });
});
