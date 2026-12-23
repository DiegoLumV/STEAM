// tests/electricidad.test.js
// Instalación eléctrica · lógica pura (src/scripts/electricidad.js).
//   node --test tests/electricidad.test.js
// Sin DOM, sin Babylon.js, sin servidor ni base de datos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluar, avisoColor, longitudCable, validarCable, sanearElectricidad, serializarElectricidad, estadoInicial, claveTerminal,
  separarClave, COLORES_CABLE, N_CIRCUITOS, MAX_CABLES, TIPOS_ELECTRICOS,
} from '../src/scripts/electricidad.js';

const PANEL = 1, APAGADOR = 2, FOCO_A = 3, FOCO_B = 4, LAMPARA = 5;
const k = (id, t) => claveTerminal(id, t);
const cable = (a, b, color = 'negro') => ({ a, b, color, ruta: 'auto' });

/** Escena base: panel (principal encendido), apagador cerrado y dos focos. Se puede cambiar lo que haga falta. */
function escena({ principal = true, apagadorCerrado = true, br } = {}) {
  const panel = { id: PANEL, tipo: 'centro_carga', estado: estadoInicial('centro_carga') };
  panel.estado.principal = principal;
  if (br) panel.estado.br = br;
  return {
    componentes: [
      panel,
      { id: APAGADOR, tipo: 'apagador', estado: { cerrado: apagadorCerrado } },
      { id: FOCO_A, tipo: 'foco', estado: {} },
      { id: FOCO_B, tipo: 'foco', estado: {} },
      { id: LAMPARA, tipo: 'lampara', estado: {} },
    ],
    cables: [],
  };
}
// Circuito correcto: c1 → apagador → foco A, y neutro de foco A a la barra de neutro.
const circuitoBasico = () => [
  cable(k(PANEL, 'c1'), k(APAGADOR, 'a')),
  cable(k(APAGADOR, 'b'), k(FOCO_A, 'f')),
  cable(k(FOCO_A, 'n'), k(PANEL, 'n'), 'blanco'),
];

test('todo nace apagado: el centro de carga y los apagadores empiezan abiertos', () => {
  assert.equal(estadoInicial('centro_carga').principal, false);
  assert.equal(estadoInicial('centro_carga').br.length, N_CIRCUITOS);
  assert.ok(estadoInicial('centro_carga').br.every(b => b.on && !b.disparado));
  assert.equal(estadoInicial('apagador').cerrado, false);
});

test('un foco bien conectado enciende con tensión plena cuando el principal está encendido', () => {
  const e = escena(); e.cables = circuitoBasico();
  const r = evaluar(e);
  assert.equal(r.cargas[FOCO_A].estado, 'encendido');
  assert.ok(Math.abs(r.cargas[FOCO_A].tension - 1) < 1e-9);
  assert.ok(Math.abs(r.cargas[FOCO_A].brillo - 1) < 1e-9);
  assert.equal(r.hayCorto, false);
  assert.deepEqual(r.disparados, []);
});

test('con el interruptor principal apagado nada enciende y el motivo lo dice', () => {
  const e = escena({ principal: false }); e.cables = circuitoBasico();
  const r = evaluar(e);
  assert.equal(r.cargas[FOCO_A].estado, 'apagado');
  assert.equal(r.cargas[FOCO_A].motivo, 'principal_apagado');
});

test('con el apagador abierto el foco no enciende (falta fase) y al cerrarlo sí', () => {
  const e = escena({ apagadorCerrado: false }); e.cables = circuitoBasico();
  const r = evaluar(e);
  assert.equal(r.cargas[FOCO_A].estado, 'apagado');
  assert.equal(r.cargas[FOCO_A].motivo, 'sin_fase');
  e.componentes.find(c => c.id === APAGADOR).estado.cerrado = true;
  assert.equal(evaluar(e).cargas[FOCO_A].estado, 'encendido');
});

test('sin cable de neutro el foco no enciende y el motivo es «sin_neutro»', () => {
  const e = escena(); e.cables = circuitoBasico().slice(0, 2);
  const r = evaluar(e);
  assert.equal(r.cargas[FOCO_A].estado, 'apagado');
  assert.equal(r.cargas[FOCO_A].motivo, 'sin_neutro');
});

test('un foco sin ningún cable no enciende: «sin_conexion»', () => {
  const e = escena();
  const r = evaluar(e);
  assert.equal(r.cargas[FOCO_B].estado, 'apagado');
  assert.equal(r.cargas[FOCO_B].motivo, 'sin_conexion');
});

test('dos focos en paralelo encienden los dos a tensión plena', () => {
  const e = escena();
  e.cables = [
    ...circuitoBasico(),
    cable(k(APAGADOR, 'b'), k(FOCO_B, 'f')),
    cable(k(FOCO_B, 'n'), k(PANEL, 'n'), 'blanco'),
  ];
  const r = evaluar(e);
  assert.equal(r.cargas[FOCO_A].estado, 'encendido');
  assert.equal(r.cargas[FOCO_B].estado, 'encendido');
});

test('dos focos en serie reparten la tensión: los dos quedan «tenue» (brillo 1/4)', () => {
  const e = escena();
  e.cables = [
    cable(k(PANEL, 'c1'), k(APAGADOR, 'a')),
    cable(k(APAGADOR, 'b'), k(FOCO_A, 'f')),
    cable(k(FOCO_A, 'n'), k(FOCO_B, 'f')),          // el neutro del A alimenta al B
    cable(k(FOCO_B, 'n'), k(PANEL, 'n'), 'blanco'),
  ];
  const r = evaluar(e);
  for (const id of [FOCO_A, FOCO_B]) {
    assert.equal(r.cargas[id].estado, 'tenue');
    assert.ok(Math.abs(r.cargas[id].tension - 0.5) < 1e-9, `tension ${r.cargas[id].tension}`);
    assert.ok(Math.abs(r.cargas[id].brillo - 0.25) < 1e-9);
  }
});

test('cortocircuito: un cable de la salida del circuito a la barra de neutro dispara esa pastilla', () => {
  const e = escena();
  e.cables = [cable(k(PANEL, 'c1'), k(PANEL, 'n'), 'rojo')];
  const r = evaluar(e);
  assert.equal(r.hayCorto, true);
  assert.deepEqual(r.disparados.map(d => [d.id, d.indice]), [[PANEL, 0]]);
});

test('el corto de un circuito no apaga a los demás: la pastilla 2 sigue alimentando su foco', () => {
  const e = escena();
  e.cables = [
    cable(k(PANEL, 'c1'), k(PANEL, 'n'), 'rojo'),                 // corto en el circuito 1
    cable(k(PANEL, 'c2'), k(FOCO_A, 'f')),                         // circuito 2 sano
    cable(k(FOCO_A, 'n'), k(PANEL, 'n'), 'blanco'),
  ];
  const r = evaluar(e);
  assert.deepEqual(r.disparados.map(d => d.indice), [0]);
  assert.equal(r.cargas[FOCO_A].estado, 'encendido');
});

test('un foco con su fase y su neutro unidos por un cable es un corto (la carga queda puenteada)', () => {
  const e = escena();
  e.cables = [
    cable(k(PANEL, 'c1'), k(FOCO_A, 'f')),
    cable(k(FOCO_A, 'n'), k(PANEL, 'n'), 'blanco'),
    cable(k(FOCO_A, 'f'), k(FOCO_A, 'n'), 'rojo'),
  ];
  const r = evaluar(e);
  assert.equal(r.hayCorto, true);
  assert.equal(r.cargas[FOCO_A].estado, 'apagado');
});

test('con el principal apagado un cable fase–neutro todavía no es un corto (no pasa corriente)', () => {
  const e = escena({ principal: false });
  e.cables = [cable(k(PANEL, 'c1'), k(PANEL, 'n'), 'rojo')];
  assert.equal(evaluar(e).hayCorto, false);
});

test('una pastilla apagada o ya disparada no alimenta el circuito', () => {
  const apagada = escena({ br: [{ on: false, disparado: false }, { on: true, disparado: false }, { on: true, disparado: false }, { on: true, disparado: false }] });
  apagada.cables = circuitoBasico();
  assert.equal(evaluar(apagada).cargas[FOCO_A].estado, 'apagado');
  const disparada = escena({ br: [{ on: true, disparado: true }, { on: true, disparado: false }, { on: true, disparado: false }, { on: true, disparado: false }] });
  disparada.cables = circuitoBasico();
  assert.equal(evaluar(disparada).cargas[FOCO_A].estado, 'apagado');
});

test('el bloque de terminales une sus cuatro bornes entre sí', () => {
  const e = escena();
  e.componentes.push({ id: 9, tipo: 'bloque_terminales', estado: {} });
  e.cables = [
    cable(k(PANEL, 'c1'), k(9, '1')),
    cable(k(9, '3'), k(FOCO_A, 'f')),
    cable(k(FOCO_A, 'n'), k(PANEL, 'n'), 'blanco'),
  ];
  assert.equal(evaluar(e).cargas[FOCO_A].estado, 'encendido');
});

test('los cables dicen si llevan fase viva o neutro (para animarlos en pantalla)', () => {
  const e = escena(); e.cables = circuitoBasico();
  const r = evaluar(e);
  assert.equal(r.cables[0].energizado, true);
  assert.equal(r.cables[1].energizado, true);
  assert.equal(r.cables[2].energizado, false);
  assert.equal(r.cables[2].neutro, true);
  const apagado = evaluar({ ...e, componentes: escena({ principal: false }).componentes });
  assert.ok(apagado.cables.every(c => !c.energizado));
});

test('la lámpara informa si su carcasa está conectada a tierra', () => {
  const e = escena();
  e.cables = [
    cable(k(PANEL, 'c1'), k(LAMPARA, 'f')),
    cable(k(LAMPARA, 'n'), k(PANEL, 'n'), 'blanco'),
  ];
  assert.equal(evaluar(e).cargas[LAMPARA].conTierra, false);
  e.cables.push(cable(k(LAMPARA, 't'), k(PANEL, 't'), 'verde'));
  const r = evaluar(e);
  assert.equal(r.cargas[LAMPARA].conTierra, true);
  assert.equal(r.cargas[LAMPARA].estado, 'encendido');
});

test('los cables que apuntan a piezas que ya no existen se ignoran', () => {
  const e = escena();
  e.cables = [...circuitoBasico(), cable(k(99, 'c1'), k(PANEL, 'n'))];
  const r = evaluar(e);
  assert.equal(r.hayCorto, false);
  assert.equal(r.cargas[FOCO_A].estado, 'encendido');
});

test('avisoColor: fase con fase, neutro y tierra según la convención; fase con neutro es corto', () => {
  assert.equal(avisoColor('negro', 'fase', 'fase'), null);
  assert.equal(avisoColor('rojo', 'fase', 'paso'), null);
  assert.match(avisoColor('blanco', 'fase', 'fase').texto, /fase/i);
  assert.equal(avisoColor('blanco', 'neutro', 'neutro'), null);
  assert.match(avisoColor('negro', 'neutro', 'paso').texto, /neutro/i);
  assert.equal(avisoColor('verde', 'tierra', 'tierra'), null);
  assert.match(avisoColor('rojo', 'tierra', 'tierra').texto, /tierra/i);
  assert.equal(avisoColor('rojo', 'fase', 'neutro').nivel, 'alerta');
  assert.equal(avisoColor('rojo', 'paso', 'paso'), null);
});

test('longitudCable suma los tramos y acepta {x,y,z} o [x,y,z]', () => {
  assert.equal(longitudCable([[0, 0, 0], [3, 0, 0], [3, 4, 0]]), 7);
  assert.equal(longitudCable([{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2.5 }]), 2.5);
  assert.equal(longitudCable([[0, 0, 0]]), 0);
});

test('validarCable: terminal propia, duplicados, capacidad y máximo', () => {
  const e = escena();
  assert.equal(validarCable(e.componentes, e.cables, k(PANEL, 'c1'), k(FOCO_A, 'f')), null);
  assert.match(validarCable(e.componentes, e.cables, k(PANEL, 'c1'), k(PANEL, 'c1')), /misma terminal/);
  assert.match(validarCable(e.componentes, e.cables, k(PANEL, 'c1'), k(77, 'f')), /ya no existe/);
  assert.match(validarCable(e.componentes, e.cables, k(PANEL, 'zz'), k(FOCO_A, 'f')), /no válida/);
  const c = [cable(k(PANEL, 'c1'), k(FOCO_A, 'f'))];
  assert.match(validarCable(e.componentes, c, k(FOCO_A, 'f'), k(PANEL, 'c1')), /Ya hay un cable/);
  const dos = [cable(k(FOCO_A, 'f'), k(PANEL, 'c1')), cable(k(FOCO_A, 'f'), k(PANEL, 'c2'))];
  assert.match(validarCable(e.componentes, dos, k(FOCO_A, 'f'), k(PANEL, 'c3')), /ya no admite más cables/);
  const muchos = Array.from({ length: MAX_CABLES }, (_, i) => cable(k(PANEL, 'n'), k(PANEL, 't'), 'negro')).map((c, i) => ({ ...c, a: `${PANEL}:n`, b: `${PANEL}:t#${i}` }));
  assert.match(validarCable(e.componentes, muchos, k(FOCO_A, 'f'), k(FOCO_A, 'n')), /Máximo/);
  // La barra de neutro admite varios cables
  const barra = Array.from({ length: 5 }, (_, i) => cable(k(FOCO_A, 'n'), k(PANEL, 'n')));
  assert.equal(validarCable(e.componentes, barra.slice(0, 1), k(FOCO_B, 'n'), k(PANEL, 'n')), null);
});

test('serializar y sanear: ida y vuelta, y lo inventado o huérfano se descarta', () => {
  const comps = [{ id: PANEL, tipo: 'centro_carga' }, { id: APAGADOR, tipo: 'apagador' }, { id: FOCO_A, tipo: 'foco' }];
  const guardado = serializarElectricidad({
    cables: [{ id: 'c1', a: k(PANEL, 'c1'), b: k(APAGADOR, 'a'), color: 'rojo', ruta: 'ducto' }],
    estados: { [PANEL]: { principal: true, br: [{ on: false, disparado: true }, { on: true, disparado: false }, { on: true, disparado: false }, { on: true, disparado: false }] }, [APAGADOR]: { cerrado: true } },
    contador: 2,
  });
  const ida = sanearElectricidad(JSON.parse(JSON.stringify(guardado)), comps);
  assert.deepEqual(ida.cables, guardado.cables);
  assert.equal(ida.estados[PANEL].principal, true);
  assert.deepEqual(ida.estados[PANEL].br[0], { on: false, disparado: true });
  assert.equal(ida.estados[APAGADOR].cerrado, true);
  assert.equal(ida.contador, 2);

  const sucio = sanearElectricidad({
    cables: [
      { id: 'x', a: k(PANEL, 'c1'), b: k(FOCO_A, 'f'), color: 'fucsia', ruta: 'volando' },      // id, color y ruta inventados → valores seguros
      { id: 'c2', a: k(PANEL, 'c1'), b: k(88, 'f'), color: 'rojo', ruta: 'auto' },              // pieza que no existe
      { id: 'c3', a: k(PANEL, 'zzz'), b: k(FOCO_A, 'f'), color: 'rojo', ruta: 'auto' },         // terminal que no existe
      { id: 'c4', a: k(FOCO_A, 'f'), b: k(PANEL, 'c1'), color: 'rojo', ruta: 'auto' },          // duplicado del primero (al revés)
      { id: 'c5', a: k(FOCO_A, 'f'), b: k(FOCO_A, 'f'), color: 'rojo', ruta: 'auto' },          // consigo mismo
      'basura', null,
    ],
    estados: { [PANEL]: { principal: 'sí', br: 'no' } },
    contador: 'abc',
  }, comps);
  assert.equal(sucio.cables.length, 1);
  assert.equal(sucio.cables[0].color, 'negro');
  assert.equal(sucio.cables[0].ruta, 'auto');
  assert.match(sucio.cables[0].id, /^c\d+$/);
  assert.equal(sucio.estados[PANEL].principal, false);
  assert.equal(sucio.estados[PANEL].br.length, N_CIRCUITOS);
  assert.deepEqual(sucio.estados[FOCO_A], {});
  assert.ok(Number.isInteger(sucio.contador) && sucio.contador >= 2);
  assert.deepEqual(sanearElectricidad(null, comps), { cables: [], estados: {}, contador: 1 });
  assert.deepEqual(sanearElectricidad([], comps), { cables: [], estados: {}, contador: 1 });
});

test('catálogo: 7 colores, separarClave y terminales de cada pieza', () => {
  assert.equal(COLORES_CABLE.length, 7);
  assert.deepEqual(separarClave('12:c3'), { id: 12, t: 'c3' });
  assert.equal(separarClave('x'), null);
  assert.equal(separarClave(':a'), null);
  assert.deepEqual(Object.keys(TIPOS_ELECTRICOS.foco.terminales), ['f', 'n']);
  assert.equal(TIPOS_ELECTRICOS.centro_carga.terminales.n.rol, 'neutro');
  assert.equal(TIPOS_ELECTRICOS.centro_carga.terminales.c1.rol, 'fase');
});

// ── Trayecto de los cables ────────────────────────────────────────────────────
import { trayectoCable } from '../src/scripts/electricidad.js';
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('trayectoCable «auto»: empieza y acaba en las terminales, cuelga en el medio y nunca baja del suelo', () => {
  const A = [0, 0.1, 0], B = [4, 1.3, 2];
  const p = trayectoCable(A, B, 'auto');
  assert.deepEqual(p[0], A);
  assert.deepEqual(p[p.length - 1], B);
  assert.ok(p.length >= 8);
  assert.ok(p.every(q => q[1] >= 0.02 - 1e-9), 'no atraviesa el suelo');
  assert.ok(longitudCable(p) >= dist(A, B) - 1e-9);
  const medio = p[Math.floor(p.length / 2)];
  const recta = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
  assert.ok(medio[1] < recta[1], 'el cable cuelga por debajo de la línea recta');
});

test('trayectoCable «ducto»: sube a una altura, recorre X y luego Z, y baja; todos los tramos son ortogonales', () => {
  const A = [0, 0.1, 0], B = [4, 1.3, 2];
  const p = trayectoCable(A, B, 'ducto');
  assert.deepEqual(p[0], A);
  assert.deepEqual(p[p.length - 1], B);
  for (let i = 1; i < p.length; i++) {
    const cambia = [0, 1, 2].filter(j => Math.abs(p[i][j] - p[i - 1][j]) > 1e-9).length;
    assert.ok(cambia <= 1, `el tramo ${i} cambia en ${cambia} ejes`);
  }
  const alto = Math.max(...p.map(q => q[1]));
  assert.ok(alto >= Math.max(A[1], B[1]) + 0.2);
});

test('trayectoCable: extremos casi iguales no rompe y una ruta desconocida se trata como «auto»', () => {
  const A = [1, 1, 1];
  assert.doesNotThrow(() => trayectoCable(A, [1, 1, 1], 'auto'));
  const p = trayectoCable([0, 0.5, 0], [2, 0.5, 0], 'inventada');
  assert.ok(p.length >= 8);
  assert.ok(p.every(q => q.every(Number.isFinite)));
});
