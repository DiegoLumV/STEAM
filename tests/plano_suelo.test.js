// Act. 7 y 9 (14 dic): el plano guarda el tipo de suelo elegido. Aditivo: sin suelo, el plano es idéntico al de siempre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanearPlano, planoVacio } from '../src/scripts/calculos.js';

test('S1 · planoVacio no trae «suelo»: el formato de siempre no cambia', () => {
  assert.equal(Object.prototype.hasOwnProperty.call(planoVacio(), 'suelo'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(sanearPlano({}), 'suelo'), false);
});

test('S2 · sanearPlano conserva un suelo válido (con factor en A.1)', () => {
  assert.equal(sanearPlano({ suelo: 'tierra_franca' }).suelo, 'tierra_franca');
  assert.equal(sanearPlano({ suelo: 'roca_blanda_arranque_maquina' }).suelo, 'roca_blanda_arranque_maquina');
});

test('S3 · sanearPlano descarta lo que no es un suelo seleccionable (inexistente, sin factor, tipo erróneo)', () => {
  for (const malo of ['marte', '', null, 5, {}, [], 'afirmado_bases_vias', 'material_sucio_rio_subbases', '__proto__', 'constructor']) {
    assert.equal(Object.prototype.hasOwnProperty.call(sanearPlano({ suelo: malo }), 'suelo'), false, `suelo = ${JSON.stringify(malo)}`);
  }
});

test('S4 · sanearPlano es idempotente con suelo y no altera el resto del plano', () => {
  const entrada = { v: 1, lote: { ancho: 12, largo: 8 }, suelo: 'tierra_vegetal', elementos: [{ id: 1, tipo: 'punto', x: 1, z: 2 }] };
  const una = sanearPlano(entrada);
  assert.deepEqual(sanearPlano(una), una);
  const sin = sanearPlano({ ...entrada, suelo: undefined });
  const { suelo, ...resto } = una;
  assert.deepEqual(resto, sin);
});
