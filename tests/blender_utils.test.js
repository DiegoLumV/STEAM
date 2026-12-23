// tests/blender_utils.test.js
// Modelado estilo Blender · funciones PURAS (src/scripts/blender_utils.js).
//   node --test tests/blender_utils.test.js
// Sin DOM, sin Babylon.js, sin servidor ni base de datos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EntradaNumerica, interseccionRayoPlano, desplazamientoEnEje, desplazamientoLibre, anguloEntre, ajustarPaso,
  factorEscala, ejeVector, rotulo, PilaDeshacer, normalizarGrados, parsearNumero, pasoOrbita, acercar,
} from '../src/scripts/blender_utils.js';

const cerca = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('EntradaNumerica: dígitos, punto decimal y signo menos', () => {
  const n = new EntradaNumerica();
  assert.equal(n.activa(), false);
  assert.equal(n.valor(), null);
  n.tecla('2'); n.tecla('.'); n.tecla('5');
  assert.equal(n.activa(), true);
  assert.equal(n.valor(), 2.5);
  assert.equal(n.texto(), '2.5');
});

test('EntradaNumerica: la coma cuenta como punto decimal y un segundo punto se ignora', () => {
  const n = new EntradaNumerica();
  n.tecla('1'); n.tecla(','); n.tecla('5'); n.tecla('.'); n.tecla('2');
  assert.equal(n.valor(), 1.52);
});

test('EntradaNumerica: «-» alterna el signo (como Blender) y también funciona antes de escribir cifras', () => {
  const n = new EntradaNumerica();
  n.tecla('-'); n.tecla('3');
  assert.equal(n.valor(), -3);
  n.tecla('-');
  assert.equal(n.valor(), 3);
  const m = new EntradaNumerica();
  m.tecla('-');
  assert.equal(m.activa(), true);
  assert.equal(m.valor(), 0);   // solo el signo: 0 todavía
});

test('EntradaNumerica: Backspace borra la última cifra y vuelve a inactiva al vaciarse', () => {
  const n = new EntradaNumerica();
  n.tecla('1'); n.tecla('2');
  n.borrar();
  assert.equal(n.valor(), 1);
  n.borrar();
  assert.equal(n.activa(), false);
  assert.equal(n.valor(), null);
});

test('EntradaNumerica: ignora teclas que no son números y limita la longitud', () => {
  const n = new EntradaNumerica();
  n.tecla('a'); n.tecla('Enter');
  assert.equal(n.activa(), false);
  for (let i = 0; i < 40; i++) n.tecla('9');
  assert.ok(n.texto().length <= 12);
});

test('interseccionRayoPlano: rayo que baja corta el plano horizontal', () => {
  const p = interseccionRayoPlano([0, 10, 0], [0, -1, 0], [0, 2, 0], [0, 1, 0]);
  assert.ok(p && cerca(p[0], 0) && cerca(p[1], 2) && cerca(p[2], 0));
  const q = interseccionRayoPlano([1, 5, 1], [1, -1, 0], [0, 0, 0], [0, 1, 0]);
  assert.ok(q && cerca(q[0], 6) && cerca(q[1], 0) && cerca(q[2], 1));
});

test('interseccionRayoPlano: rayo paralelo o que se aleja devuelve null', () => {
  assert.equal(interseccionRayoPlano([0, 5, 0], [1, 0, 0], [0, 0, 0], [0, 1, 0]), null);
  assert.equal(interseccionRayoPlano([0, 5, 0], [0, 1, 0], [0, 0, 0], [0, 1, 0]), null);
});

test('desplazamientoLibre: mueve en el plano horizontal la diferencia entre los dos rayos', () => {
  const rayoIni = { o: [0, 10, 0], d: [0, -1, 0] };
  const rayoAct = { o: [3, 10, -2], d: [0, -1, 0] };
  const d = desplazamientoLibre(rayoIni, rayoAct, 0);
  assert.ok(d && cerca(d[0], 3) && cerca(d[1], 0) && cerca(d[2], -2));
});

test('desplazamientoEnEje: solo avanza sobre el eje elegido', () => {
  // cámara arriba mirando al suelo; el ratón se mueve 4 m en X y 1 m en Z → con eje X solo cuenta X
  const rayoIni = { o: [0, 10, 0], d: [0, -1, 0] };
  const rayoAct = { o: [4, 10, 1], d: [0, -1, 0] };
  const d = desplazamientoEnEje([1, 0, 0], [0, 0, 0], rayoIni, rayoAct);
  assert.ok(d && cerca(d[0], 4) && cerca(d[1], 0) && cerca(d[2], 0));
});

test('desplazamientoEnEje: eje vertical (Y) con cámara de frente mide la altura', () => {
  // cámara en z=-10 mirando hacia +Z: el ratón sube 2 m
  const rayoIni = { o: [0, 0, -10], d: [0, 0, 1] };
  const rayoAct = { o: [0, 2, -10], d: [0, 0, 1] };
  const d = desplazamientoEnEje([0, 1, 0], [0, 0, 0], rayoIni, rayoAct);
  assert.ok(d && cerca(d[0], 0) && cerca(d[1], 2) && cerca(d[2], 0));
});

test('desplazamientoEnEje: rayo paralelo al eje no se puede medir → null', () => {
  const r = { o: [0, 0, -10], d: [1, 0, 0] };
  assert.equal(desplazamientoEnEje([1, 0, 0], [0, 0, 0], r, r), null);
});

test('anguloEntre: ángulo con signo entre dos puntos de pantalla alrededor de un centro', () => {
  assert.ok(cerca(anguloEntre([0, 0], [1, 0], [0, 1]), Math.PI / 2));
  assert.ok(cerca(anguloEntre([0, 0], [1, 0], [0, -1]), -Math.PI / 2));
  assert.ok(cerca(anguloEntre([5, 5], [6, 5], [4, 5]), Math.PI) || cerca(anguloEntre([5, 5], [6, 5], [4, 5]), -Math.PI));
});

test('anguloEntre: sin saltos al cruzar ±180° cuando se acumula con el anterior', () => {
  const a = anguloEntre([0, 0], [1, 0], [-1, 0.01], 3.1);
  assert.ok(a > 3.1 && a < 3.2, `a=${a}`);
});

test('ajustarPaso: redondea al múltiplo más cercano', () => {
  assert.equal(ajustarPaso(1.26, 0.5), 1.5);
  assert.equal(ajustarPaso(1.24, 0.5), 1);
  assert.equal(ajustarPaso(-0.3, 0.5), -0.5);
  assert.equal(ajustarPaso(7, 0), 7);
});

test('factorEscala: cociente de distancias al centro; nunca 0 ni negativo', () => {
  assert.ok(cerca(factorEscala([0, 0], [1, 0], [2, 0]), 2));
  assert.ok(cerca(factorEscala([0, 0], [2, 0], [1, 0]), 0.5));
  assert.ok(factorEscala([0, 0], [1, 0], [0, 0]) > 0);
  assert.equal(factorEscala([0, 0], [0, 0], [1, 1]), 1); // origen sobre el centro: sin escala
});

test('ejeVector y rotulo', () => {
  assert.deepEqual(ejeVector('x'), [1, 0, 0]);
  assert.deepEqual(ejeVector('y'), [0, 1, 0]);
  assert.deepEqual(ejeVector('z'), [0, 0, 1]);
  assert.equal(ejeVector(null), null);
  assert.equal(rotulo('x'), 'X');
});

test('PilaDeshacer: deshacer y rehacer en orden; una acción nueva borra lo rehacible', () => {
  const p = new PilaDeshacer(3);
  p.agregar({ n: 1 }); p.agregar({ n: 2 });
  assert.deepEqual(p.deshacer(), { n: 2 });
  assert.deepEqual(p.deshacer(), { n: 1 });
  assert.equal(p.deshacer(), null);
  assert.deepEqual(p.rehacer(), { n: 1 });
  p.agregar({ n: 3 });                        // borra {n:2}
  assert.equal(p.rehacer(), null);
  assert.deepEqual(p.deshacer(), { n: 3 });
});

test('PilaDeshacer: el límite descarta lo más antiguo y avisa qué se descartó', () => {
  const descartados = [];
  const p = new PilaDeshacer(2, e => descartados.push(e.n));
  p.agregar({ n: 1 }); p.agregar({ n: 2 }); p.agregar({ n: 3 });
  assert.deepEqual(descartados, [1]);
  assert.equal(p.puedeDeshacer(), true);
  p.deshacer(); p.deshacer();
  assert.equal(p.puedeDeshacer(), false);
  assert.equal(p.puedeRehacer(), true);
});

test('PilaDeshacer: al descartar lo rehacible por una acción nueva también se avisa', () => {
  const descartados = [];
  const p = new PilaDeshacer(5, e => descartados.push(e.n));
  p.agregar({ n: 1 }); p.agregar({ n: 2 });
  p.deshacer();
  p.agregar({ n: 3 });
  assert.deepEqual(descartados, [2]);
});

test('PilaDeshacer: nDeshacer y nRehacer cuentan lo que hay en cada lado', () => {
  const p = new PilaDeshacer(5);
  assert.equal(p.nDeshacer, 0); assert.equal(p.nRehacer, 0);
  p.agregar({ n: 1 }); p.agregar({ n: 2 });
  assert.equal(p.nDeshacer, 2);
  p.deshacer();
  assert.equal(p.nDeshacer, 1); assert.equal(p.nRehacer, 1);
});

// ── Panel N y navegación ──────────────────────────────────────────────────────
test('normalizarGrados lleva cualquier ángulo al intervalo (−180, 180]', () => {
  assert.equal(normalizarGrados(0), 0);
  assert.equal(normalizarGrados(90), 90);
  assert.equal(normalizarGrados(190), -170);
  assert.equal(normalizarGrados(-190), 170);
  assert.equal(normalizarGrados(360), 0);
  assert.equal(normalizarGrados(540), 180);
  assert.equal(normalizarGrados(-180), 180);
  assert.equal(normalizarGrados(-720), 0);
});

test('parsearNumero acepta coma decimal, espacios y signo; devuelve null si no es un número finito', () => {
  assert.equal(parsearNumero('1,5'), 1.5);
  assert.equal(parsearNumero(' -2.25 '), -2.25);
  assert.equal(parsearNumero('+3'), 3);
  assert.equal(parsearNumero('0'), 0);
  assert.equal(parsearNumero(''), null);
  assert.equal(parsearNumero('   '), null);
  assert.equal(parsearNumero('abc'), null);
  assert.equal(parsearNumero('1,2,3'), null);
  assert.equal(parsearNumero('1e999'), null);
  assert.equal(parsearNumero('Infinity'), null);
  assert.equal(parsearNumero(null), null);
});

test('pasoOrbita: gira 15° por pulsación y respeta los límites de la elevación', () => {
  const lim = { betaMin: 0.18, betaMax: 1.55 };
  const a = pasoOrbita({ alpha: 0, beta: 1.0 }, 'derecha', lim);
  assert.ok(cerca(a.alpha, Math.PI / 12) && a.beta === 1.0);             // igual que la flecha →: la cámara se mueve a la derecha (alpha sube)
  const b = pasoOrbita({ alpha: 0, beta: 1.0 }, 'izquierda', lim);
  assert.ok(cerca(b.alpha, -Math.PI / 12));
  const c = pasoOrbita({ alpha: 0, beta: 1.0 }, 'arriba', lim);          // subir la cámara = beta baja (más cerca de la vista cenital)
  assert.ok(cerca(c.beta, 1.0 - Math.PI / 12));
  const d = pasoOrbita({ alpha: 0, beta: 0.2 }, 'arriba', lim);
  assert.equal(d.beta, 0.18);
  const e = pasoOrbita({ alpha: 0, beta: 1.5 }, 'abajo', lim);
  assert.equal(e.beta, 1.55);
});

test('acercar: multiplica el radio por un factor fijo y lo mantiene dentro de los límites', () => {
  assert.ok(cerca(acercar(10, 1, { min: 1.2, max: 60 }), 10 * 0.85));
  assert.ok(cerca(acercar(10, -1, { min: 1.2, max: 60 }), 10 / 0.85));
  assert.equal(acercar(1.3, 1, { min: 1.2, max: 60 }), 1.2);
  assert.equal(acercar(59, -1, { min: 1.2, max: 60 }), 60);
});
