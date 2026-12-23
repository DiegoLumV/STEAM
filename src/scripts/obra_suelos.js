// src/scripts/obra_suelos.js
// Guía de obra · el tipo de SUELO y lo que cambia en la obra. Lógica PURA (sin DOM, sin Babylon.js, sin estado global; se prueba en Node).
//
// Los 9 suelos son los de la tabla A.1 del Manual de Materiales que tienen factor banco→suelto (los otros 2 no lo tienen y el
// simulador ya los deshabilita). Lo que aquí se añade (color, aptitud, dificultad de excavación, profundidad y ancho recomendados)
// es CRITERIO EDUCATIVO DEL SIMULADOR: no sale de una tabla de la fuente (por eso es_estimacion: true) y nunca baja del mínimo de
// la NSR-10 (profundidad 0.50 m, ancho 0.25 m un piso / 0.30 m dos pisos). Una obra real necesita un estudio geotécnico (NSR-10, Título H).
import { A1_FACTORES_SUELO } from './referencia.js';
import { CIMENTACION } from './referencia_cimentacion.js';

const mm3 = n => Math.round(n * 1000) / 1000;

// aptitud: qué tan bien aguanta la cimentación. anchoMult: cuánto se ensancha la viga respecto del mínimo de la norma.
const p = (color, aptitud, dificultad, herramienta, profRecomM, anchoMult, resumen, avisos, textura = 'tierra') => ({
  color, textura, aptitud, dificultad, herramienta, profRecomM, anchoMult, resumen, avisos: Object.freeze(avisos), es_estimacion: true,
});

const congelar = o => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.values(o).forEach(congelar); Object.freeze(o); }
  return o;
};

export const SUELOS_OBRA = congelar({
  tierra_vegetal: p('#4b3220', 'baja', 1, 'Pala', 0.80, 1.5,
    'Capa orgánica y blanda: sirve para sembrar, no para apoyar una casa.',
    ['Es materia orgánica: se retira y se cimienta en el estrato firme que queda debajo.', 'Se asienta con el tiempo si se apoya sobre ella.']),
  tierra_franca: p('#6b4a2e', 'media', 1, 'Pala', 0.60, 1.25,
    'Mezcla de arena, limo y arcilla. Se excava fácil y aguanta un peso moderado.',
    ['Evita que el agua se estanque junto a la zanja: la reblandece.']),
  tierra_margosa_arcilla_medianamente_compacta: p('#8a5a3a', 'media', 3, 'Pala y pico', 0.70, 1.25,
    'Arcilla con carbonatos: firme en seco, pesada y pegajosa con agua.',
    ['La arcilla se hincha con la humedad: drena el agua lejos de la cimentación.'], 'arcilla'),
  tierra_margosa_arcilla_compacta: p('#7a4b32', 'alta', 4, 'Pico y barreta', 0.55, 1.0,
    'Arcilla muy dura: aguanta bien, pero cuesta romperla.',
    ['Cuesta excavarla: calcula más tiempo y herramienta de impacto.'], 'arcilla'),
  terrenos_sueltos_sin_cohesion: p('#c2a36b', 'baja', 2, 'Pala', 0.70, 1.5,
    'Arena o grava suelta: las partículas no se pegan entre sí.',
    ['Las paredes de la zanja se desmoronan: abre la zanja por tramos o con taludes.', 'Compacta el fondo antes de colocar el mortero de limpieza.'], 'arena'),
  terrenos_fijos_pequena_cohesion: p('#a98a5c', 'media', 2, 'Pala y pico', 0.54, 1.25,
    'Suelo que se sostiene un poco por sí mismo.',
    ['Revisa las paredes de la zanja si llueve: pierden cohesión con el agua.'], 'arena'),
  terrenos_compactos_fuerte_cohesion: p('#7c6a55', 'alta', 4, 'Pico y barreta', 0.50, 1.0,
    'Suelo denso y cementado: soporta mucho peso.',
    ['Es duro de excavar: prevé herramienta de impacto.'], 'grava'),
  roca_desmontada_barrenos: p('#8d8f94', 'alta', 5, 'Barrenos y martillo', 0.50, 1.0,
    'Roca que solo cede con barrenos o martillo hidráulico.',
    ['Requiere barrenos: trabajo especializado y con medidas de seguridad.', 'Empotra la viga en la roca limpia y nivelada.'], 'roca'),
  roca_blanda_arranque_maquina: p('#9a9a8f', 'alta', 4, 'Máquina (retroexcavadora)', 0.50, 1.0,
    'Roca que una máquina arranca por capas.',
    ['Pide máquina: a mano casi no avanza.'], 'roca'),
});

export const IDS_SUELO = Object.freeze(Object.keys(SUELOS_OBRA));

/** Perfil de un suelo (con su nombre de A.1 y su factor) o null si no existe o no tiene factor. */
export function perfilSuelo(id) {
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(SUELOS_OBRA, id)) return null;
  const fila = A1_FACTORES_SUELO.filas[id];
  return { id, nombre: fila.nombre, factor: fila.factor_banco_suelto.valor, ...SUELOS_OBRA[id] };
}

const TEXTO_DIFICULTAD = Object.freeze({
  1: 'Muy fácil: se excava con pala.',
  2: 'Fácil: pala y algo de pico.',
  3: 'Media: pico y pala, avanza lento.',
  4: 'Difícil: pico, barreta o máquina.',
  5: 'Muy difícil: barrenos y martillo.',
});
export const textoDificultad = d => TEXTO_DIFICULTAD[d] || '';

/** Mínimos de la NSR-10 y recomendación del simulador para ese suelo y número de pisos (1 o 2). null si el suelo no existe. */
export function recomendacionCimentacion(id, pisos = 1) {
  const perfil = perfilSuelo(id);
  if (!perfil) return null;
  const dos = pisos === 2;
  const anchoNsrM = dos ? CIMENTACION.ANCHO_VIGA_2P.valor : CIMENTACION.ANCHO_VIGA_1P.valor;
  const profNsrM = CIMENTACION.PROF_MIN_VIGA.valor;
  return {
    pisos: dos ? 2 : 1,
    profNsrM, anchoNsrM,
    profRecomM: mm3(Math.max(profNsrM, perfil.profRecomM)),
    anchoRecomM: mm3(anchoNsrM * perfil.anchoMult),
    es_estimacion: true,
  };
}

/** Avisos que el suelo añade a los de la cimentación. { profM, anchoM, pisos }. Suelo inválido → []. */
export function avisosCimentacionSuelo(id, { profM, anchoM, pisos = 1 } = {}) {
  const rec = recomendacionCimentacion(id, pisos);
  if (!rec) return [];
  const perfil = perfilSuelo(id);
  const salida = [];
  if (Number.isFinite(profM) && profM < rec.profRecomM - 1e-9) {
    salida.push({ codigo: 'prof_menor_recomendada', nivel: 'aviso',
      texto: `Con ${perfil.nombre.toLowerCase()} se recomienda excavar al menos ${rec.profRecomM.toFixed(2)} m y la zanja tiene ${profM.toFixed(2)} m.` });
  }
  if (Number.isFinite(anchoM) && anchoM < rec.anchoRecomM - 1e-9) {
    salida.push({ codigo: 'ancho_menor_recomendado', nivel: 'aviso',
      texto: `Con ${perfil.nombre.toLowerCase()} se recomienda una viga de ${rec.anchoRecomM.toFixed(2)} m de ancho y la zanja tiene ${anchoM.toFixed(2)} m.` });
  }
  for (const t of perfil.avisos) salida.push({ codigo: 'suelo', nivel: 'info', texto: t });
  return salida;
}
