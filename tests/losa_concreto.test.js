// Losa de concreto a la medida: volumen, mezcla recomendada 1:2:3 (+10 % de agua) y saldo de material.
import test from 'node:test';
import assert from 'node:assert/strict';
import { volumenLosa, validarLosa, mezclaRecomendada, mezclaCoincide, balanceConcreto } from '../src/scripts/calculos.js';

test('el volumen es largo × ancho × espesor', () => {
  assert.equal(volumenLosa(20, 20, 0.2), 80);
  assert.equal(volumenLosa(8, 6, 0.15), 7.2);
  assert.equal(volumenLosa(3, 4, 0.1), 1.2);
});

test('mezcla 1:2:3 sobre el volumen de la losa, con 10 % de agua', () => {
  assert.deepEqual(mezclaRecomendada(80), { cemento: 13.33, arena: 26.67, grava: 40, agua: 8 });
  assert.deepEqual(mezclaRecomendada(1.2), { cemento: 0.2, arena: 0.4, grava: 0.6, agua: 0.12 });
});

test('acepta el redondeo del alumno y rechaza otra mezcla', () => {
  const rec = mezclaRecomendada(80);
  assert.equal(mezclaCoincide({ cemento: 13.3, arena: 26.7, grava: 40, agua: 8 }, rec), true);
  assert.equal(mezclaCoincide({ cemento: 13, arena: 26.67, grava: 40, agua: 8 }, rec), false);
  assert.equal(mezclaCoincide({ cemento: NaN, arena: 26.67, grava: 40, agua: 8 }, rec), false);
  assert.equal(mezclaCoincide({ cemento: 1000, arena: 2000, grava: 3000, agua: 600 }, rec), false);
});

test('medidas de losa: dentro del terreno de 20 × 20 m, espesor 0.05 a 0.5 m, sin recortar en silencio', () => {
  assert.equal(validarLosa({ largo: '8', ancho: '6', espesor: '0.15' }).ok, true);
  assert.equal(validarLosa({ largo: 1, ancho: 20, espesor: 0.05 }).ok, true);
  for (const mala of [{ largo: 0, ancho: 6, espesor: 0.2 }, { largo: 25, ancho: 6, espesor: 0.2 }, { largo: 8, ancho: -1, espesor: 0.2 },
    { largo: 8, ancho: 6, espesor: 0 }, { largo: 8, ancho: 6, espesor: 2 }, { largo: '', ancho: 6, espesor: 0.2 }, { largo: 'x', ancho: 6, espesor: 0.2 }]) {
    const r = validarLosa(mala);
    assert.equal(r.ok, false, JSON.stringify(mala));
    assert.ok(r.errores[0].length > 10);
  }
});

test('saldo: faltante o sobrante del volumen (cemento + arena + grava), el agua no cuenta', () => {
  assert.deepEqual(balanceConcreto({ cemento: 1, arena: 2, grava: 3, agua: 50 }, 80), { usado: 6, diferencia: -74 });
  assert.deepEqual(balanceConcreto({ cemento: 20, arena: 30, grava: 40, agua: 0 }, 80), { usado: 90, diferencia: 10 });
  assert.deepEqual(balanceConcreto({ cemento: 13.33, arena: 26.67, grava: 40 }, 80), { usado: 80, diferencia: 0 });
});
