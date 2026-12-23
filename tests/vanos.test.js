// Huecos de puertas y ventanas en paredes: cantidad libre, sin cambiar la disposición de las paredes que ya existían.
import test from 'node:test';
import assert from 'node:assert/strict';
import { disponerVanos, columnasMinimas } from '../src/scripts/calculos.js';

const clave = s => [...s].sort().join(' ');
// Fórmulas anteriores del constructor (1 puerta, 1 o 2 ventanas), como referencia.
function anterior(w, h, puertas, ventanas) {
  const r = new Set();
  if (puertas) for (let f = 0; f < Math.min(4, h); f++) r.add(`${Math.floor(w / 2)},${f}`);
  if (ventanas) {
    const cols = ventanas === 1 ? [Math.floor(w / 2)] : [Math.floor(w / 4), Math.floor(3 * w / 4)];
    for (const c of cols) for (let f = Math.max(1, h - 3); f <= Math.max(1, h - 2); f++) r.add(`${c},${f}`);
  }
  return r;
}

test('con 1 puerta, 1 ventana o 2 ventanas salen los mismos huecos que antes', () => {
  for (let h = 4; h <= 15; h++) for (let w = 3; w <= 20; w++) {
    for (const [p, v] of [[1, 0], [0, 1], [0, 2]]) {
      if (v === 2 && w < 5) continue;
      const d = disponerVanos(w, h, p, v);
      assert.equal(d.ok, true, `${w}x${h} ${p}/${v}`);
      assert.equal(clave(d.huecos), clave(anterior(w, h, p, v)), `${w}x${h} ${p}/${v}`);
    }
  }
});

test('6 puertas y 9 ventanas caben en 20 columnas, cada una en su columna y sin tocar las esquinas', () => {
  const d = disponerVanos(20, 5, 6, 9);
  assert.equal(d.ok, true);
  assert.equal(d.puertas.length, 6);
  assert.equal(d.ventanas.length, 9);
  const cols = [...d.puertas, ...d.ventanas];
  assert.equal(new Set(cols).size, 15);
  assert.ok(Math.min(...cols) >= 1 && Math.max(...cols) <= 18);
  assert.equal(d.huecos.size, 6 * 4 + 9 * 2);
});

test('si no caben se explica cuántas columnas hacen falta, sin recortar la cantidad', () => {
  const d = disponerVanos(10, 5, 4, 8);
  assert.equal(d.ok, false);
  assert.match(d.motivo, /12 vanos.*14 columnas/);
  assert.equal(columnasMinimas(0), 1);
  assert.equal(disponerVanos(1, 1, 0, 0).ok, true);
});

test('el antepecho se puede bajar y siempre deja una fila de dintel', () => {
  assert.equal(disponerVanos(5, 6, 0, 1).antepecho, 3);
  assert.equal(disponerVanos(5, 6, 0, 1, 1).antepecho, 1);
  assert.equal(disponerVanos(5, 6, 0, 1, 99).antepecho, 3);
  assert.equal(disponerVanos(5, 6, 0, 1, 0).antepecho, 1);
  assert.equal(clave(disponerVanos(5, 6, 0, 1, 1).huecos), '2,1 2,2');
});
