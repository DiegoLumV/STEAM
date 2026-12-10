/**
 * evidencias.mjs — v7.8.2: correspondencia EXPLÍCITA entre objetivos de aprendizaje y las actividades que producen evidencia.
 *
 * Antes los objetivos (contrato/objectives.json) y las actividades evaluadas se escribían por separado: por ejemplo, los
 * objetivos de Matemáticas hablaban de cilindrada y poleas, mientras la compuerta de la Ruta pregunta Ackermann, transmisión
 * y frenado. Aquí cada objetivo dice QUÉ actividad lo evidencia y cada pregunta dice A QUÉ objetivo y habilidad pertenece.
 * Las pruebas (pruebas/t_plataforma.mjs) comprueban que no quede ningún objetivo sin evidencia ni ninguna pregunta sin objetivo.
 *
 *   actividad = '<origen>:<id>'
 *     ruta:<id>          problema de la compuerta M o del laboratorio S (fases_steam.mjs)
 *     guia_motor:pN      pregunta STEAM del paso N de la guía «Construir el motor» (guia_steam.mjs)
 *     guia_motor:<tipo>  evento de la guía (calculo_ok, torque_ok, gap_ok, arranque_ok, herramienta)
 *     bloques:pasos      juego de 42 pasos (juego_bloques.mjs)
 *     ruta_A:*           fase de diseño (color + justificación)
 *     decision:*         reto de decisión defendida (conocimiento.mjs)
 */
export const HABILIDADES = {
  calcular: 'Calcular con datos reales y unidades',
  explicar: 'Explicar un fenómeno con causas',
  medir: 'Medir y verificar el propio trabajo',
  ensamblar: 'Ensamblar en orden con la herramienta y el torque correctos',
  decidir: 'Elegir una solución y defenderla con argumentos',
  disenar: 'Diseñar con criterios visuales y de uso',
};

export const OBJETIVOS = [
  { id: 'OBJ-M1', dimension: 'M', habilidad: 'calcular', texto: 'Calcula la cilindrada del motor a partir del diámetro, la carrera y el número de cilindros.', evidencia: ['guia_motor:calculo_ok'] },
  { id: 'OBJ-M2', dimension: 'M', habilidad: 'calcular', texto: 'Relaciona el tamaño de las poleas con la velocidad de giro y los grados de encendido de un motor de 4 tiempos.', evidencia: ['guia_motor:p5', 'guia_motor:p7'] },
  { id: 'OBJ-M3', dimension: 'M', habilidad: 'calcular', texto: 'Calcula el ángulo de la rueda exterior con la geometría de Ackermann (batalla y vía del Camaro).', evidencia: ['ruta:m-ackermann'] },
  { id: 'OBJ-M4', dimension: 'M', habilidad: 'calcular', texto: 'Calcula la relación total de transmisión (marcha × diferencial).', evidencia: ['ruta:m-engranes'] },
  { id: 'OBJ-M5', dimension: 'M', habilidad: 'calcular', texto: 'Calcula la distancia de frenado con d = v² / (2 μ g) y la usa para predecir.', evidencia: ['ruta:m-frenado'] },
  { id: 'OBJ-S1', dimension: 'S', habilidad: 'explicar', texto: 'Explica por qué se usa aluminio en el bloque y qué hace la película de aceite.', evidencia: ['guia_motor:p1', 'guia_motor:p3'] },
  { id: 'OBJ-S2', dimension: 'S', habilidad: 'explicar', texto: 'Describe el ciclo Otto, su eficiencia ideal y por qué se enfría el aire del turbo.', evidencia: ['ruta:s-otto', 'ruta:s-otto2', 'guia_motor:p6', 'guia_motor:p8'] },
  { id: 'OBJ-E1', dimension: 'E', habilidad: 'ensamblar', texto: 'Arma el motor en el orden correcto, con la herramienta correcta y el torque dentro de la banda 50 a 85 % de la carga de prueba.', evidencia: ['guia_motor:torque_ok', 'guia_motor:paso_cerrado', 'guia_motor:arranque_ok'] },
  { id: 'OBJ-E2', dimension: 'E', habilidad: 'explicar', texto: 'Explica la relación entre torque y precarga de un tornillo, y qué sella la junta de culata.', evidencia: ['guia_motor:p2', 'guia_motor:p4'] },
  { id: 'OBJ-T1', dimension: 'T', habilidad: 'medir', texto: 'Usa herramientas y mediciones (calibrador, torquímetro, varilla de nivel) y verifica su trabajo.', evidencia: ['guia_motor:gap_ok', 'guia_motor:p9', 'guia_motor:p10'] },
  { id: 'OBJ-T2', dimension: 'T', habilidad: 'ensamblar', texto: 'Completa el juego de 42 pasos y responde las preguntas de cada pieza.', evidencia: ['bloques:pasos', 'bloques:preguntas'] },
  { id: 'OBJ-A1', dimension: 'A', habilidad: 'disenar', texto: 'Aplica orden visual y elige un color de carrocería justificando su decisión.', evidencia: ['ruta_A:color', 'ruta_A:justificacion'] },
  { id: 'OBJ-A2', dimension: 'A', habilidad: 'decidir', texto: 'Elige entre soluciones posibles para el carro y defiende su elección con datos del simulador.', evidencia: ['decision:reto'] },
];

/** Metadatos de cada problema de la Ruta (objetivo y habilidad declarados: ya no se infieren por las cifras del texto). */
export const META_PROBLEMAS = {
  'm-ackermann': { objetivo: 'OBJ-M3', habilidad: 'calcular', area: 'M' },
  'm-engranes': { objetivo: 'OBJ-M4', habilidad: 'calcular', area: 'M' },
  'm-frenado': { objetivo: 'OBJ-M5', habilidad: 'calcular', area: 'M' },
  's-otto': { objetivo: 'OBJ-S2', habilidad: 'calcular', area: 'S' },
  's-otto2': { objetivo: 'OBJ-S2', habilidad: 'calcular', area: 'S' },
};
/** Pregunta STEAM de cada paso de la guía del motor -> objetivo. */
export const META_GUIA_MOTOR = {
  1: { objetivo: 'OBJ-S1', habilidad: 'explicar', area: 'S' }, 2: { objetivo: 'OBJ-E2', habilidad: 'explicar', area: 'E' },
  3: { objetivo: 'OBJ-S1', habilidad: 'explicar', area: 'S' }, 4: { objetivo: 'OBJ-E2', habilidad: 'explicar', area: 'E' },
  5: { objetivo: 'OBJ-M2', habilidad: 'calcular', area: 'M' }, 6: { objetivo: 'OBJ-S2', habilidad: 'explicar', area: 'S' },
  7: { objetivo: 'OBJ-M2', habilidad: 'calcular', area: 'M' }, 8: { objetivo: 'OBJ-S2', habilidad: 'explicar', area: 'S' },
  9: { objetivo: 'OBJ-T1', habilidad: 'medir', area: 'T' }, 10: { objetivo: 'OBJ-T1', habilidad: 'medir', area: 'T' },
};

export const objetivo = (id) => OBJETIVOS.find((o) => o.id === id) || null;
/** Objetivos que NO tienen ninguna actividad que produzca evidencia (debe quedar vacío). */
export const objetivosSinEvidencia = () => OBJETIVOS.filter((o) => !Array.isArray(o.evidencia) || !o.evidencia.length);
/** Actividades que apuntan a un objetivo que no existe (debe quedar vacío). */
export function referenciasRotas() {
  const ids = new Set(OBJETIVOS.map((o) => o.id)), malas = [];
  for (const [k, m] of Object.entries(META_PROBLEMAS)) if (!ids.has(m.objetivo)) malas.push('ruta:' + k);
  for (const [k, m] of Object.entries(META_GUIA_MOTOR)) if (!ids.has(m.objetivo)) malas.push('guia_motor:p' + k);
  return malas;
}

/**
 * Registro de un intento con todo lo necesario para analizar el aprendizaje (no solo correcto/incorrecto).
 * esperado/respuesta numéricos -> error absoluto y relativo; se conserva la unidad.
 */
export function registroIntento({ problema, respuesta, esperado, unidad = '', tolerancia = 0.02, intento = 1, ayudas = 0 }) {
  const r = Number(respuesta), e = Number(esperado), m = META_PROBLEMAS[problema] || {};
  const numerica = Number.isFinite(r) && Number.isFinite(e);
  const errAbs = numerica ? r - e : null, errRel = numerica && e !== 0 ? (r - e) / Math.abs(e) : null;
  return { problema, objetivo: m.objetivo || null, habilidad: m.habilidad || null, area: m.area || null, respuesta: String(respuesta ?? ''), respuesta_num: numerica ? r : null,
    esperado: Number.isFinite(e) ? e : null, unidad, error_abs: errAbs, error_rel: errRel, correcta: numerica && Math.abs(r - e) <= Math.abs(e) * tolerancia, intento, ayudas };
}

/**
 * «Actividad terminada» y «habilidad demostrada» son cosas distintas:
 *  - terminada: se completó la actividad (por ejemplo, 42 pasos colocados, aunque sea con ayuda);
 *  - demostrada: la evidencia muestra la habilidad SIN depender de la ayuda (último intento correcto y sin ayudas).
 * Reintentos y ayudas se guardan aparte: muchos intentos NO se interpretan como falta de capacidad, solo como proceso.
 */
export function dominio(intentos = []) {
  if (!intentos.length) return { terminada: false, demostrada: false, intentos: 0, ayudas: 0, ultimo_correcto: false };
  const u = intentos[intentos.length - 1], ayudas = intentos.reduce((a, x) => a + (x.ayudas | 0), 0);
  return { terminada: true, demostrada: !!u.correcta && !(u.ayudas > 0), intentos: intentos.length, ayudas, ultimo_correcto: !!u.correcta };
}
