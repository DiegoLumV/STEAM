// Act. 15 (14 dic): los bloques de una pared van en aparejo trabado (las filas impares se desplazan media pieza), no en pila.
// Funciones puras de calculos.js: sin DOM ni Babylon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { disponerBloquesPared, calcularPiezasMuro } from '../src/scripts/calculos.js';

const huecosDe = lista => new Set(lista);
const fila = (piezas, f) => piezas.filter(p => p.fila === f).map(p => [p.x0, p.x1]);
const juntas = (piezas, f) => fila(piezas, f).flatMap(([a, b]) => [a, b]).filter(x => x > 0 && x < Math.max(...piezas.map(p => p.x1)));

test('B1 · sin trabar (madera, lámina) la disposición es la de siempre: w piezas enteras por fila', () => {
  const p = disponerBloquesPared(4, 3, huecosDe([]), false);
  assert.equal(p.length, 12);
  assert.deepEqual(fila(p, 1), [[0, 1], [1, 2], [2, 3], [3, 4]]);
});

test('B2 · trabado: fila par = w piezas enteras; fila impar = media pieza en cada extremo y w−1 enteras en medio', () => {
  const p = disponerBloquesPared(4, 3, huecosDe([]), true);
  assert.deepEqual(fila(p, 0), [[0, 1], [1, 2], [2, 3], [3, 4]]);
  assert.deepEqual(fila(p, 1), [[0, 0.5], [0.5, 1.5], [1.5, 2.5], [2.5, 3.5], [3.5, 4]]);
  assert.deepEqual(fila(p, 2), fila(p, 0));
});

test('B3 · trabado: las juntas verticales de dos filas consecutivas nunca coinciden (no hay «pila»)', () => {
  for (const w of [1, 2, 3, 5, 8, 20]) {
    const p = disponerBloquesPared(w, 6, huecosDe([]), true);
    for (let f = 0; f < 5; f++) {
      const a = new Set(juntas(p, f)), b = new Set(juntas(p, f + 1));
      for (const x of a) assert.ok(!b.has(x), `w=${w}: junta en x=${x} entre las filas ${f} y ${f + 1}`);
    }
  }
});

test('B4 · trabado: cada fila cubre exactamente el ancho de la pared (la longitud total no cambia)', () => {
  for (const w of [1, 2, 3, 7, 20]) {
    const p = disponerBloquesPared(w, 5, huecosDe([]), true);
    for (let f = 0; f < 5; f++) assert.equal(fila(p, f).reduce((s, [a, b]) => s + (b - a), 0), w, `w=${w} fila ${f}`);
  }
});

test('B5 · trabado con puerta (hueco de 1 columna × 4 filas): el hueco queda libre y los bloques de al lado se cortan a media pieza', () => {
  const huecos = huecosDe(['2,0', '2,1', '2,2', '2,3']);
  const p = disponerBloquesPared(5, 5, huecos, true);
  assert.deepEqual(fila(p, 0), [[0, 1], [1, 2], [3, 4], [4, 5]]);                           // fila par: se salta la celda 2
  assert.deepEqual(fila(p, 1), [[0, 0.5], [0.5, 1.5], [1.5, 2], [3, 3.5], [3.5, 4.5], [4.5, 5]]);   // fila impar: cortes a media pieza junto al hueco
  for (let f = 0; f < 4; f++) for (const [a, b] of fila(p, f)) assert.ok(b <= 2 + 1e-9 || a >= 3 - 1e-9, `la fila ${f} invade el hueco: [${a}, ${b}]`);
  assert.equal(fila(p, 4).reduce((s, [a, b]) => s + (b - a), 0), 5);                        // sobre el dintel la fila es completa
});

test('B6 · la longitud cubierta equivale a las piezas de calcularPiezasMuro (las medias piezas suman bloques enteros)', () => {
  for (const [w, h, modo, v] of [[5, 5, 'simple', 1], [5, 5, 'puerta', 1], [6, 6, 'ventana', 1], [8, 6, 'ventana', 2], [3, 4, 'puerta', 1]]) {
    const huecos = new Set();
    if (modo === 'puerta') for (let r = 0; r < Math.min(4, h); r++) huecos.add(`${Math.floor(w / 2)},${r}`);
    if (modo === 'ventana') {
      const cols = v === 1 ? [Math.floor(w / 2)] : [Math.floor(w / 4), Math.floor(3 * w / 4)];
      for (const c of cols) for (let r = Math.max(1, h - 3); r <= Math.max(1, h - 2); r++) huecos.add(`${c},${r}`);
    }
    const p = disponerBloquesPared(w, h, huecos, true);
    const cubierto = p.reduce((s, q) => s + (q.x1 - q.x0), 0);
    assert.equal(cubierto, calcularPiezasMuro(w, h, modo, v), `${modo} ${w}x${h}`);
  }
});

test('B7 · cada pieza lleva fila y x0 únicos (sirven de clave para «quitar bloques»)', () => {
  const p = disponerBloquesPared(6, 6, huecosDe(['3,0', '3,1']), true);
  const claves = p.map(q => `${q.fila},${q.x0}`);
  assert.equal(new Set(claves).size, claves.length);
});

test('B8 · una pared sin filas o sin ancho no genera piezas', () => {
  assert.deepEqual(disponerBloquesPared(0, 3, new Set(), true), []);
  assert.deepEqual(disponerBloquesPared(3, 0, new Set(), true), []);
});
