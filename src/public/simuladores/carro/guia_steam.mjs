/**
 * guia_steam.mjs — Guía STEAM "Construye tu Camaro" (lógica pura, sin DOM ni Babylon: se prueba en Node).
 *
 * El alumno arma el motor GM Ecotec LTG 2.0T del Camaro 1LS en 10 pasos. Cada paso trae sus cinco enfoques
 * S (Ciencia) · T (Tecnología) · E (Ingeniería) · A (Arte/Diseño) · M (Matemáticas), tareas con herramienta obligatoria
 * (llave, destornillador, martillo de goma, medidor/torquímetro), pistas, una pregunta de comprensión y puntaje.
 *
 * Reglas reales del simulador (no inventadas aquí):
 *  · el orden de armado lo impone el grafo de dependencias de EngineAssembly (camaro_engine_ltg.mjs): una pieza no se
 *    puede instalar si falta su base o si ya está puesto lo que iba encima;
 *  · el apriete se evalúa con la clase Fastener de la física (camaro_physics.mjs): torque -> precarga -> fracción de la carga de prueba.
 *  · el torque objetivo es DIDÁCTICO (65 % de la carga de prueba, T = K·d·F). Para reparar un coche real se usa el manual de servicio de GM.
 */
import { LTG_PARTS, LTG_FACTS } from './camaro_engine_ltg.mjs';
import { Fastener, BOLT_GRADES, tensileStressArea_mm2 } from './camaro_physics.mjs';

export const VERSION_GUIA = 1;

export const HERRAMIENTAS = {
  llave: { id: 'llave', nombre: 'Llave de dados', icono: '🔧', uso: 'Tornillos y tuercas hexagonales (M6, M8, M10, bujías, pernos de culata).' },
  destornillador: { id: 'destornillador', nombre: 'Destornillador (Torx / plano)', icono: '🪛', uso: 'Tornillos Torx T20, tornillos de caja y abrazaderas de manguera.' },
  martillo: { id: 'martillo', nombre: 'Martillo de goma', icono: '🔨', uso: 'Asentar piezas con espigas guía con golpes suaves, sin dañar el aluminio.' },
  medidor: { id: 'medidor', nombre: 'Medidor / torquímetro', icono: '📏', uso: 'Medir (diámetro, carrera, huelgo de bujía) y apretar al torque correcto.' }
};

/** Sujetadores del taller -> geometría de rosca y clase. K = 0.2 (rosca seca), el mismo de Fastener. */
const ROSCA = {
  M6: { d: 6, p: 1.0, g: '8.8' }, M8: { d: 8, p: 1.25, g: '8.8' }, M10: { d: 10, p: 1.5, g: '8.8' },
  'tapas de biela': { d: 8, p: 1.0, g: '10.9' }, 'tapas de bancada': { d: 10, p: 1.5, g: '10.9' }, 'pernos de culata (TTY)': { d: 11, p: 1.5, g: '10.9' },
  bujia: { d: 14, p: 1.25, g: '8.8', fijo: 25 },   // bujía con arandela: valor de referencia general (≈25 N·m), no el del manual GM
  'birlos M14x1.5': { d: 14, p: 1.5, g: '10.9', fijo: 190, manual: 'Manual GM 2017, p. 352: 190 N·m' },   // el único valor tomado del manual de servicio del Camaro
  M12: { d: 12, p: 1.75, g: '8.8' }, 'perno cardán': { d: 8, p: 1.25, g: '10.9' }
};
const FRAC_OBJETIVO = 0.65;   // fracción de la carga de prueba que se busca como precarga
const BANDA = { min: 0.5, max: 0.85 };

/** Torque objetivo (N·m) del sujetador `nombre`: T = K·d·F con F = 65 % de la carga de prueba (o valor fijo de referencia). */
export function torqueObjetivo(nombre, K = 0.2) {
  const r = ROSCA[nombre]; if (!r) return null; if (r.fijo) return { Nm: r.fijo, d: r.d, grado: r.g, referencia: !r.manual, formula: r.manual || 'valor general de referencia (bujía con arandela)' };
  const As = tensileStressArea_mm2(r.d, r.p), F = FRAC_OBJETIVO * BOLT_GRADES[r.g].proof * As;
  return { Nm: +(K * (r.d / 1000) * F).toFixed(1), d: r.d, grado: r.g, As_mm2: +As.toFixed(1), F_N: Math.round(F), referencia: false, formula: `T = K·d·F = ${K} · ${r.d / 1000} m · ${Math.round(F)} N` };
}

const T = (pieza, herramienta, extra = {}) => ({ pieza, herramienta, etapas: ['instalar'], ...extra });

export const PASOS = [
  { n: 1, id: 'medidas', titulo: 'Taller seguro y medidas del bloque',
    objetivo: 'Preparar el banco y medir el bloque para calcular la cilindrada del motor.',
    STEAM: {
      S: 'El bloque del LTG es de aluminio fundido en arena con camisas de hierro fundidas en sitio: el aluminio pesa ~⅓ que el hierro y disipa mejor el calor.',
      T: 'El medidor (calibrador/torquímetro) convierte una dimensión física en un número que se puede comparar con la especificación.',
      E: 'Antes de armar: banco limpio, piezas en orden y herramienta correcta. Nunca se aprieta "a ojo": cada sujetador tiene un par de apriete.',
      A: 'Orden visual: cada herramienta en su lugar y cada pieza a la vista; una forma ordenada previene errores de armado.',
      M: `Cilindrada = N · π/4 · D² · L = 4 · π/4 · ${LTG_FACTS.bore_mm / 10}² · ${LTG_FACTS.stroke_mm / 10} ≈ ${LTG_FACTS.displacement_cc} cm³.`
    },
    tareas: [{ pieza: 'block', herramienta: 'medidor', etapas: ['medir_bloque'], accion: 'medir', pista: 'Arrastra el MEDIDOR sobre el bloque (la pieza que brilla) y calcula la cilindrada con los datos.', porque: 'El medidor es la única herramienta que da datos; la llave y el martillo no miden.' }],
    pregunta: { texto: '¿Por qué el bloque del LTG es de aluminio?', opciones: ['Es más ligero y disipa mejor el calor', 'Es más barato que el hierro y no se corroe nunca', 'Porque el hierro no se puede fundir'], correcta: 0 } },

  { n: 2, id: 'bloque', titulo: 'Bloque, cigüeñal y pistones',
    objetivo: 'Montar el bloque, el cigüeñal con sus tapas de bancada y los pistones con bielas.',
    STEAM: {
      S: 'Los pistones suben y bajan; el cigüeñal los convierte en giro. La energía química de la gasolina se vuelve calor, presión y trabajo mecánico.',
      T: 'Mecanismo biela-manivela: una tecnología de 1,000 años que sigue siendo la base de los motores de combustión.',
      E: 'Las tapas de bancada y de biela soportan las cargas más grandes del motor: por eso se aprietan con torquímetro, no con la fuerza de la mano.',
      A: 'El cigüeñal es un buen ejemplo de forma que sigue a la función: contrapesos para equilibrar y muñones lisos para el aceite.',
      M: 'Precarga F = T / (K·d): si duplicas el torque, duplicas la fuerza de sujeción (hasta el límite de fluencia).'
    },
    tareas: [
      T('block', null, { pista: 'El bloque es la base: se coloca con las manos (clic) antes que cualquier otra pieza.', porque: 'Es la pieza más pesada (26 kg) y todo lo demás se apoya en ella.' }),
      T('crankshaft', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'tapas de bancada', pista: 'Usa la LLAVE sobre el cigüeñal y luego el MEDIDOR para apretar las tapas de bancada.', porque: 'Los tornillos de las tapas son M10: se aprietan con llave de dados y se verifica el par.' }),
      T('pistons_rods', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'tapas de biela', pista: 'Pistones con bielas: LLAVE y después MEDIDOR para las tapas de biela.', porque: 'Las bielas se parten si el torque es excesivo y se aflojan si es insuficiente.' })],
    pregunta: { texto: 'Si el torque de un tornillo se duplica, la precarga (fuerza de sujeción) …', opciones: ['se duplica (relación lineal F = T/(K·d))', 'se reduce a la mitad', 'no cambia'], correcta: 0 } },

  { n: 3, id: 'lubricacion', titulo: 'Sistema de lubricación',
    objetivo: 'Instalar la bomba de aceite, el cárter y el filtro.',
    STEAM: {
      S: 'El aceite forma una película que evita el contacto metal con metal, reduce la fricción y se lleva parte del calor.',
      T: 'La bomba de aceite (de engranes) mueve el aceite por galerías hasta cada cojinete.',
      E: 'El cárter es una junta sellada con 16 tornillos M6: la secuencia y el torque repartidos evitan fugas.',
      A: 'El cárter se diseña con aletas y forma de depósito: estética y función se unen.',
      M: 'El manual 2017 indica 4.7 L de aceite SAE 5W-30 sin enfriador: 4.7 L = 4,700 cm³.'
    },
    tareas: [
      T('oil_pump', 'llave', { sujetador: 'M8', pista: 'La bomba de aceite se fija con 3 tornillos M8: usa la LLAVE.', porque: 'Es una pieza interna: va antes que el cárter que la cubre.' }),
      T('oil_pan', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M6', pista: 'Cárter: LLAVE y luego MEDIDOR (16 tornillos M6).', porque: 'Un cárter mal apretado gotea aceite.' }),
      T('oil_filter', null, { pista: 'El filtro de aceite se enrosca a mano (clic, sin herramienta).', porque: 'Se aprieta a mano: una llave lo deformaría.' })],
    pregunta: { texto: '¿Para qué sirve la película de aceite entre las piezas que se mueven?', opciones: ['Evita el contacto metal-metal y reduce la fricción', 'Aumenta la fricción para que no se aflojen', 'Solo sirve para que el motor se vea limpio'], correcta: 0 } },

  { n: 4, id: 'culata', titulo: 'Culata y árboles de levas',
    objetivo: 'Instalar la cadena, la junta de culata, la culata, las levas, los fasadores y la bomba de vacío.',
    STEAM: {
      S: 'La junta de culata sella la compresión (9.5:1) y los conductos de agua y aceite; la presión del cilindro es enorme.',
      T: 'Dos árboles de levas (DOHC) con fasadores variables (DCVCP) cambian el momento en que abren las válvulas según las rpm.',
      E: 'Los pernos de culata son TTY (torque + ángulo, de un solo uso): una vez estirados no se reutilizan.',
      A: 'El colector de escape va integrado en la culata de aluminio: menos piezas, mejor acomodo.',
      M: 'Relación de compresión = (Vd + Vc) / Vc = 9.5: el volumen se reduce a 1/9.5 en cada carrera de compresión.'
    },
    tareas: [
      T('timing_chain', null, { pista: 'La cadena de distribución se coloca a mano (clic).', porque: 'No tiene sujetadores: se engrana con las ruedas dentadas.' }),
      T('head_gasket', null, { pista: 'La junta de culata va sin herramienta (clic) sobre el bloque.', porque: 'Se coloca limpia y seca; cualquier suciedad provoca fuga.' }),
      T('cylinder_head', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'pernos de culata (TTY)', pista: 'Culata: LLAVE y MEDIDOR (pernos TTY).', porque: '10 pernos TTY: el torque inicial se mide y luego se aplica ángulo.' }),
      T('camshafts', 'llave', { sujetador: 'capuchones', pista: 'Árboles de levas: LLAVE sobre los capuchones.', porque: 'Los capuchones sujetan las levas a la culata.' }),
      T('cam_phasers', 'llave', { sujetador: 'perno central', pista: 'Fasadores de levas: LLAVE (perno central).', porque: 'Cada fasador va fijo con un perno central.' }),
      T('vacuum_pump', 'llave', { sujetador: 'M6', pista: 'Bomba de vacío: LLAVE (3 tornillos M6).', porque: 'Alimenta el servofreno desde la leva de escape.' })],
    pregunta: { texto: '¿Qué sella la junta de culata?', opciones: ['La compresión y los conductos de agua y aceite', 'Solo la tapa de válvulas', 'Únicamente el escape'], correcta: 0 } },

  { n: 5, id: 'frente', titulo: 'Frente del motor y accesorios',
    objetivo: 'Instalar la tapa de distribución, la bomba de agua, alternador, compresor de A/C, banda, termostato y marcha.',
    STEAM: {
      S: 'La bomba de agua mueve el refrigerante y el termostato lo regula: el motor trabaja mejor entre 90 y 105 °C.',
      T: 'Una sola banda de accesorios transmite potencia del cigüeñal al alternador, al compresor y a la bomba de agua.',
      E: 'La tapa de distribución (12 tornillos M8) tiene espigas guía: se asienta con golpes suaves de martillo de goma antes de apretar.',
      A: 'Todo en el frente sigue un recorrido de banda limpio: la disposición de poleas es un ejercicio de diseño.',
      M: 'Relación de poleas = D_conductora / D_conducida: una polea más pequeña gira más rápido (rpm₂ = rpm₁ · D₁/D₂).'
    },
    tareas: [
      T('timing_chain_cover', 'martillo', { etapas: ['instalar', 'torque'], sujetador: 'M8', pista: 'Tapa de distribución: primero MARTILLO de goma (asentar espigas) y luego MEDIDOR para apretar.', porque: 'Las espigas guía alinean la tapa; el martillo de goma no daña el aluminio.' }),
      T('water_pump', 'llave', { sujetador: 'M8', pista: 'Bomba de agua: LLAVE (6 tornillos M8).', porque: 'Va atornillada a la tapa de distribución.' }),
      T('alternator', 'llave', { sujetador: 'M10', pista: 'Alternador: LLAVE (3 tornillos M10).', porque: 'Carga la batería y alimenta el sistema eléctrico.' }),
      T('ac_compressor', 'llave', { sujetador: 'M8', pista: 'Compresor de A/C: LLAVE (4 tornillos M8).', porque: 'Comprime el refrigerante del aire acondicionado.' }),
      T('accessory_belt', null, { pista: 'La banda de accesorios se coloca a mano (clic).', porque: 'Se monta sobre las poleas con el tensor aliviado.' }),
      T('thermostat', 'llave', { sujetador: 'M6', pista: 'Termostato: LLAVE (3 tornillos M6).', porque: 'Regula la temperatura del refrigerante.' }),
      T('starter', 'llave', { sujetador: 'M10', pista: 'Motor de arranque: LLAVE (2 tornillos M10).', porque: 'Hace girar el motor para arrancarlo.' })],
    pregunta: { texto: 'Si una polea conducida es la mitad de grande que la conductora, gira …', opciones: ['al doble de velocidad', 'a la mitad de velocidad', 'igual'], correcta: 0 } },

  { n: 6, id: 'turbo', titulo: 'Turbo y escape',
    objetivo: 'Instalar el actuador del wastegate, el turbo twin-scroll, el downpipe y la válvula bypass.',
    STEAM: {
      S: 'Los gases de escape giran la turbina; el compresor mete más aire y, con él, más oxígeno para quemar más combustible.',
      T: 'El wastegate electrónico controla la presión de sobrealimentación; la válvula bypass evita el "surge" al soltar el acelerador.',
      E: 'El turbo trabaja a temperaturas altísimas: las uniones llevan tornillos M8 y se aprietan al torque correcto para que no fuguen.',
      A: 'El downpipe es un tubo con curvas amplias: las curvas suaves fluyen mejor que los codos cerrados.',
      M: `Potencia ≈ Par · ω: ${LTG_FACTS.torque} → con 400 N·m a 4,500 rpm (471 rad/s) ≈ 188 kW.`
    },
    tareas: [
      T('wastegate_actuator', 'llave', { sujetador: 'M6', pista: 'Actuador del wastegate: LLAVE (2 tornillos M6).', porque: 'Va antes del turbo según el grafo de dependencias del taller.' }),
      T('turbo', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M8', pista: 'Turbo: LLAVE y luego MEDIDOR (4 tornillos M8).', porque: 'Una brida floja fuga gases calientes.' }),
      T('exhaust_downpipe', 'llave', { sujetador: 'M10', pista: 'Downpipe: LLAVE (3 tornillos M10).', porque: 'Conecta la salida del turbo con el escape.' }),
      T('bypass_valve', 'llave', { sujetador: 'M6', pista: 'Válvula bypass: LLAVE (2 tornillos M6).', porque: 'Alivia la presión cuando se cierra el acelerador.' })],
    pregunta: { texto: '¿Qué hace el turbo?', opciones: ['Usa los gases de escape para meter más aire al motor', 'Enfría el aceite', 'Sustituye a la bomba de agua'], correcta: 0 } },

  { n: 7, id: 'encendido', titulo: 'Encendido y combustible',
    objetivo: 'Calibrar y colocar las bujías, la tapa de válvulas, el riel de inyectores, la bomba de alta presión y las bobinas.',
    STEAM: {
      S: 'La chispa de la bujía inicia la combustión de la mezcla comprimida; el huelgo (gap) entre electrodos decide si salta bien la chispa.',
      T: 'Inyección directa: los inyectores rocían el combustible dentro del cilindro a muy alta presión.',
      E: `El manual indica un huelgo de bujía de 0.75 a 0.90 mm: fuera de ese rango fallan el encendido o la durabilidad.`,
      A: 'Las bobinas individuales (una por cilindro) simplifican el cableado: menos cables, más limpio.',
      M: `Orden de encendido ${LTG_FACTS.firingOrder.join('-')}: cada cilindro dispara cada 720° / 4 = 180° de giro del cigüeñal.`
    },
    tareas: [
      T('spark_plugs', 'llave', { etapas: ['gap', 'instalar', 'torque'], sujetador: 'bujia', pista: 'Bujías: primero MEDIDOR (ajusta el huelgo a 0.75–0.90 mm), luego LLAVE y MEDIDOR para el apriete.', porque: 'Un huelgo incorrecto provoca fallas de encendido.' }),
      T('valve_cover', 'llave', { sujetador: 'M6', pista: 'Tapa de válvulas: LLAVE (14 tornillos M6).', porque: 'Sella el aceite de las levas.' }),
      T('fuel_rail_injectors', 'llave', { sujetador: 'M6', pista: 'Riel e inyectores: LLAVE (4 tornillos M6).', porque: 'Los inyectores directos llevan el combustible al cilindro.' }),
      T('hp_fuel_pump', 'llave', { sujetador: 'M6', pista: 'Bomba de alta presión: LLAVE (3 tornillos M6).', porque: 'Eleva la presión del combustible para la inyección directa.' }),
      T('ignition_coils', 'llave', { sujetador: 'M6', pista: 'Bobinas de encendido: LLAVE (4 tornillos M6).', porque: 'Convierten 12 V en miles de volts para la chispa.' })],
    pregunta: { texto: '¿Cada cuántos grados de giro del cigüeñal dispara un cilindro en un motor de 4 cilindros y 4 tiempos?', opciones: ['180°', '90°', '720°'], correcta: 0 } },

  { n: 8, id: 'admision', titulo: 'Sistema de admisión',
    objetivo: 'Instalar el múltiple, el cuerpo de aceleración, el sensor MAF, la tubería del intercooler y la caja del filtro.',
    STEAM: {
      S: 'El aire frío es más denso: el intercooler enfría el aire comprimido por el turbo y con eso entra más oxígeno al cilindro.',
      T: 'El sensor MAF mide el flujo de aire y la computadora (ECM) ajusta el combustible.',
      E: 'Cada abrazadera y cada tornillo T20 evitan fugas de aire (las fugas descalibran el MAF y bajan la potencia).',
      A: 'El múltiple de admisión tiene tubos de longitudes parecidas: simetría para repartir el aire por igual.',
      M: 'Densidad del aire ρ = P/(R·T): a la misma presión, 20 K menos de temperatura (~7 %) significa ~7 % más aire.'
    },
    tareas: [
      T('intake_manifold', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M6', pista: 'Múltiple de admisión: LLAVE y luego MEDIDOR (6 tornillos M6).', porque: 'Una fuga de vacío hace que el motor trabaje mal.' }),
      T('throttle_body', 'llave', { sujetador: 'M6', pista: 'Cuerpo de aceleración: LLAVE (4 tornillos M6).', porque: 'Controla cuánto aire entra.' }),
      T('maf', 'destornillador', { sujetador: 'T20', pista: 'Sensor MAF: DESTORNILLADOR (Torx T20).', porque: 'Los T20 son tornillos Torx: la llave de dados no encaja.' }),
      T('intercooler_piping', 'destornillador', { sujetador: 'abrazadera', pista: 'Tubería del intercooler: DESTORNILLADOR (6 abrazaderas).', porque: 'Las abrazaderas de manguera se aprietan con destornillador.' }),
      T('air_filter', 'destornillador', { sujetador: 'tornillo caja', pista: 'Filtro de aire: DESTORNILLADOR (4 tornillos de caja).', porque: 'La caja del filtro cierra con tornillos de caja.' })],
    pregunta: { texto: '¿Por qué se enfría el aire que sale del turbo?', opciones: ['El aire frío es más denso y entra más oxígeno', 'Para que el motor haga más ruido', 'Para calentar el habitáculo'], correcta: 0 } },

  { n: 9, id: 'cierre', titulo: 'Cierre y fluidos',
    objetivo: 'Colocar el tapón de aceite, la varilla de nivel y la cubierta del motor.',
    STEAM: {
      S: 'El motor respira por el cárter: el tapón y la varilla sellan ese sistema y permiten revisar el nivel.',
      T: 'La varilla de nivel es un instrumento analógico: marca mínimo y máximo.',
      E: 'Si olvidas el tapón de aceite, el aceite salpica por todo el compartimiento: por eso se coloca antes de cerrar.',
      A: 'La cubierta superior da identidad al motor: logotipo, color y textura.',
      M: 'El rango útil de la varilla es una diferencia de volumen: de mínimo a máximo hay aproximadamente 1 L de aceite.'
    },
    tareas: [
      T('oil_cap', null, { pista: 'Tapón de llenado: se enrosca a mano (clic).', porque: 'No lleva herramienta.' }),
      T('dipstick', null, { pista: 'Varilla de nivel: se inserta a mano (clic).', porque: 'No lleva herramienta.' }),
      T('engine_cover', 'llave', { sujetador: 'M6', pista: 'Cubierta del motor: LLAVE (4 tornillos M6).', porque: 'Es lo último que se monta.' })],
    pregunta: { texto: '¿Para qué sirve la varilla de nivel?', opciones: ['Para revisar si el aceite está entre mínimo y máximo', 'Para medir la presión de las llantas', 'Para limpiar el filtro de aire'], correcta: 0 } },

  { n: 10, id: 'arranque', titulo: 'Arranque y verificación final',
    objetivo: 'Arrancar el motor armado y comprobar con el medidor que funciona.',
    STEAM: {
      S: 'Con el motor armado, la combustión vuelve a ocurrir: la energía química se convierte en movimiento.',
      T: 'La computadora del motor (ECM) revisa sensores y habilita el arranque solo si no faltan piezas críticas.',
      E: 'Prueba final: se arranca, se escucha, se mide. Si algo falla, se vuelve al paso anterior: ingeniería es iterar.',
      A: 'Un motor bien armado suena parejo: el sonido también es un indicador de calidad.',
      M: `Datos oficiales de referencia: ${LTG_FACTS.power}; ${LTG_FACTS.torque}.`
    },
    tareas: [{ pieza: 'block', herramienta: 'medidor', etapas: ['arrancar'], accion: 'arrancar', pista: 'Pulsa "Arrancar motor" y arrastra el MEDIDOR sobre el motor para leer rpm.', porque: 'La verificación final confirma que el armado quedó bien.' }],
    pregunta: { texto: '¿Qué haces si el motor no arranca después del armado?', opciones: ['Revisas qué paso falló y repites esa tarea', 'Lo golpeas con el martillo', 'Cambias el color del coche'], correcta: 0 } }
];

export const TOTAL_TAREAS = PASOS.reduce((s, p) => s + p.tareas.length, 0);

const PUNTOS = { tarea: 100, herramientaMal: -10, orden: -5, torqueMal: -15, pista: -5, pregunta: 20, pregunta_mal: 0, bonoSinErrores: 20 };

export class Juego {
  /** o: { asm: EngineAssembly, instalar(id) => {ok, reason}, ahora, rng, leerMotor(): {rpm, oilPressure_kPa}, onEvento(e) } */
  constructor(o) {
    this.pasos = o.pasos || PASOS; this.total = o.total || this.pasos.reduce((s, p) => s + p.tareas.length, 0);
    this.asm = o.asm; this.instalarFn = o.instalar || ((id) => this.asm.install(id)); this.ahora = o.ahora || (() => Date.now()); this.rng = o.rng || Math.random;
    this.leerMotor = o.leerMotor || (() => null); this.onEvento = o.onEvento || (() => {});
    this.reiniciar(false);
  }
  reiniciar(notificar = true) {
    this.paso = 0; this.tarea = 0; this.etapa = 0; this.puntos = 0; this.pistas = 0; this.errores = 0; this.nivelPista = 0; this.inicio = this.ahora(); this.fin = null;
    this.hecho = {}; this.preguntas = {}; this.erroresPaso = 0; this.usos = { llave: 0, destornillador: 0, martillo: 0, medidor: 0, manos: 0 }; this.torqueOk = 0; this.terminado = false;
    this.esperaRespuesta = false;
    if (notificar) this._ev({ tipo: 'reinicio' });
  }
  _ev(e) { try { this.onEvento({ ...e, paso: this.pasoActual() ? this.pasoActual().n : null, t: this.ahora() }); } catch (err) { /* el juego no depende de quien escuche */ } }
  pasoActual() { return this.pasos[this.paso] || null; }
  tareaActual() { const p = this.pasoActual(); return p ? p.tareas[this.tarea] || null : null; }
  etapaActual() { const t = this.tareaActual(); return t ? t.etapas[this.etapa] : null; }
  /** piezas que debe tener marcador/brillo ahora */
  objetivo() { const t = this.tareaActual(); return t ? { pieza: t.pieza, herramienta: this._herramientaEtapa(t), etapa: this.etapaActual() } : null; }
  _herramientaEtapa(t) { const e = t.etapas[this.etapa]; return e === 'instalar' ? t.herramienta : 'medidor'; }
  progreso() { const hechas = Object.keys(this.hecho).length; return { hechas, total: this.total, fraccion: hechas / this.total, paso: this.paso + 1, pasos: this.pasos.length }; }

  // ------------------------------------------------------------------ pistas y penalizaciones
  _castigo(pts, tipo) { this.puntos += pts; if (tipo !== 'pista') { this.errores++; this.erroresPaso++; } }
  pista() {
    const t = this.tareaActual(); if (!t) return null; this.nivelPista = Math.min(3, this.nivelPista + 1); this.pistas++; this._castigo(PUNTOS.pista, 'pista');
    const h = HERRAMIENTAS[this._herramientaEtapa(t)] || null, nombre = this.asm.byId[t.pieza] ? this.asm.byId[t.pieza].name : t.pieza;
    const extra3 = this.etapaActual() === 'torque' ? ` Torque objetivo ≈ ${this.especTorque(t).Nm} N·m.`
      : this.etapaActual() === 'medir_bloque' ? ` La respuesta: ${LTG_FACTS.displacement_cc} cm³ (4 · π/4 · ${LTG_FACTS.bore_mm / 10}² · ${LTG_FACTS.stroke_mm / 10}).`
      : this.etapaActual() === 'gap' ? ' Pon cualquier valor entre 0.75 y 0.90 mm.' : '';
    const texto = this.nivelPista === 1 ? `Piensa en el paso: ${this.pasoActual().objetivo}` : this.nivelPista === 2 ? t.pista : `Pieza: ${nombre}. Herramienta: ${h ? h.nombre : 'manos (clic)'}.` + extra3;
    this._ev({ tipo: 'pista', nivel: this.nivelPista, pieza: t.pieza }); return { nivel: this.nivelPista, texto, costo: PUNTOS.pista };
  }
  especTorque(t = this.tareaActual()) { return t && t.sujetador ? torqueObjetivo(t.sujetador) : null; }

  // ------------------------------------------------------------------ acciones del alumno
  /** El alumno suelta `herramienta` (id o null = manos) sobre `pieza` (id de LTG_PARTS). */
  usar(herramienta, pieza) {
    if (this.terminado) return { ok: false, tipo: 'terminado', mensaje: 'La guía ya está completa.' };
    if (this.esperaRespuesta) return { ok: false, tipo: 'pregunta', mensaje: 'Responde primero la pregunta de comprensión del paso.' };
    const t = this.tareaActual(); if (!t) return { ok: false, tipo: 'nada', mensaje: 'No hay tarea activa.' };
    const et = this.etapaActual(), nombre = (id) => (this.asm.byId[id] ? this.asm.byId[id].name : id);
    const hid = herramienta || 'manos'; if (this.usos[hid] !== undefined) this.usos[hid]++;
    if (pieza !== t.pieza) {                                   // otra pieza: orden equivocado
      const r = this.asm.removed.has(pieza) ? this._motivoOrden(pieza) : `${nombre(pieza)} ya está instalada.`;
      this._castigo(PUNTOS.orden, 'orden'); this._ev({ tipo: 'orden', herramienta: hid, pieza, esperada: t.pieza });
      return { ok: false, tipo: 'orden', mensaje: `Ahora no toca ${nombre(pieza)}. ${r} La pieza de este paso es ${nombre(t.pieza)}.` };
    }
    const requerida = this._herramientaEtapa(t);
    if ((requerida || 'manos') !== hid) {
      this._castigo(PUNTOS.herramientaMal, 'herramienta'); this._ev({ tipo: 'herramienta_mal', herramienta: hid, pieza, esperada: requerida || 'manos' });
      const quiere = requerida ? HERRAMIENTAS[requerida].nombre : 'las manos (clic, sin herramienta)';
      return { ok: false, tipo: 'herramienta', mensaje: `Esa no es la herramienta. ${t.porque || ''} Aquí se usa: ${quiere}.`.trim() };
    }
    if (hid !== 'manos') this._ev({ tipo: 'herramienta', herramienta: hid, pieza, correcto: true });
    if (et === 'medir_bloque') { this.esperaRespuesta = false; return { ok: true, tipo: 'medicion', datos: { bore_mm: LTG_FACTS.bore_mm, stroke_mm: LTG_FACTS.stroke_mm, cilindros: 4 }, mensaje: `Diámetro (bore) ${LTG_FACTS.bore_mm} mm, carrera (stroke) ${LTG_FACTS.stroke_mm} mm, 4 cilindros. ¿Cuál es la cilindrada total en cm³?`, pideRespuesta: 'cilindrada' }; }
    if (et === 'verificar') { this._ev({ tipo: 'verificacion_ok', pieza: t.pieza, lectura: t.lectura }); this._avanzarEtapa(); return { ok: true, tipo: 'verificacion', mensaje: 'Medición: ' + t.lectura }; }
    if (et === 'gap') return { ok: true, tipo: 'gap', mensaje: 'Ajusta el huelgo de la bujía con el medidor (galga): debe quedar entre 0.75 y 0.90 mm.', pideRespuesta: 'gap' };
    if (et === 'torque') { const e = this.especTorque(t); return { ok: true, tipo: 'torque', espec: e, mensaje: `Aprieta los sujetadores (${t.sujetador}). Torque objetivo: ${e.Nm} N·m (${e.formula}).`, pideRespuesta: 'torque' }; }
    if (et === 'arrancar') return this._arrancar();
    return this._instalar(t);
  }
  _motivoOrden(id) { const r = this._probar(id); return r && !r.ok ? 'No se puede: ' + this._traducir(r.reason) + '.' : ''; }
  _probar(id) { // prueba si id se podría instalar sin modificar el estado
    if (!this.asm.removed.has(id)) return { ok: false, reason: 'ya instalada' };
    const missing = this.asm.beneath(id).filter((b) => this.asm.removed.has(b)); if (missing.length) return { ok: false, reason: 'primero instala: ' + missing.map((m) => this.asm.byId[m].name).join(', ') };
    const above = this.asm.byId[id].after.filter((a) => !this.asm.removed.has(a)); if (above.length) return { ok: false, reason: 'primero quita: ' + above.map((m) => this.asm.byId[m].name).join(', ') };
    return { ok: true };
  }
  _traducir(r) { return String(r || '').replace(/^primero instala:/, 'primero debes instalar:').replace(/^primero quita:/, 'primero debes quitar:'); }
  _instalar(t) {
    const r = this.instalarFn(t.pieza);
    if (!r || !r.ok) { this._castigo(PUNTOS.orden, 'orden'); this._ev({ tipo: 'error', pieza: t.pieza, detalle: r && r.reason }); return { ok: false, tipo: 'orden', mensaje: 'No se puede instalar todavía: ' + this._traducir(r && r.reason) }; }
    this._ev({ tipo: 'instalada', pieza: t.pieza });
    const sig = this._avanzarEtapa();
    return { ok: true, tipo: 'instalada', mensaje: `${this.asm.byId[t.pieza].name} instalada.` + (sig === 'torque' ? ' Ahora verifica el apriete con el MEDIDOR.' : ''), siguienteEtapa: sig };
  }
  /** respuesta de cálculo tras medir el bloque */
  responderCilindrada(cc) {
    const t = this.tareaActual(); if (!t || this.etapaActual() !== 'medir_bloque') return { ok: false, tipo: 'nada' };
    const correcta = LTG_FACTS.displacement_cc, buena = Math.abs(+cc - correcta) <= 25;
    if (!buena) { this._castigo(PUNTOS.torqueMal, 'calculo'); this._ev({ tipo: 'calculo_mal', valor: +cc }); return { ok: false, tipo: 'calculo', mensaje: `No coincide. Recuerda: cilindrada = 4 · π/4 · D² · L (en cm). Con D = 8.6 cm y L = 8.6 cm.` }; }
    this._ev({ tipo: 'calculo_ok', valor: +cc }); this._avanzarEtapa(); return { ok: true, tipo: 'calculo', mensaje: `Correcto: ≈ ${correcta} cm³ (1.998 L).` };
  }
  /** huelgo de bujía (mm) */
  ajustarGap(mm) {
    if (this.etapaActual() !== 'gap') return { ok: false, tipo: 'nada' };
    const ok = mm >= 0.75 && mm <= 0.90;
    if (!ok) { this._castigo(PUNTOS.torqueMal, 'gap'); this._ev({ tipo: 'gap_mal', valor: mm }); return { ok: false, tipo: 'gap', mensaje: mm < 0.75 ? 'Huelgo demasiado cerrado: la chispa será débil.' : 'Huelgo demasiado abierto: la bobina puede fallar en alta presión.' }; }
    this._ev({ tipo: 'gap_ok', valor: mm }); this._avanzarEtapa(); return { ok: true, tipo: 'gap', mensaje: `Huelgo ${mm.toFixed(2)} mm: dentro de 0.75–0.90 mm.` };
  }
  /** aplica el torque (N·m) con el medidor; evalúa con Fastener (precarga / carga de prueba) */
  aplicarTorque(Nm) {
    if (this.etapaActual() !== 'torque') return { ok: false, tipo: 'nada' };
    const t = this.tareaActual(), e = this.especTorque(t), r = ROSCA[t.sujetador];
    const f = new Fastener({ name: t.sujetador, d_mm: r.d, pitch_mm: r.p, grade: r.g, torque_Nm: e.Nm }); const res = f.install(+Nm, this.rng);
    const ratio = e.referencia ? (+Nm / e.Nm) * FRAC_OBJETIVO : res.proofRatio;
    let tipo, ok = false, mensaje;
    if (ratio > 1.0) { tipo = 'roto'; mensaje = `¡Te pasaste! Precarga ${(ratio * 100).toFixed(0)} % de la carga de prueba: la rosca se barre o el tornillo se estira. Repite con menos torque.`; }
    else if (ratio > BANDA.max) { tipo = 'excesivo'; mensaje = `Demasiado apretado (${(ratio * 100).toFixed(0)} % de la carga de prueba). Baja el torque; objetivo ≈ ${e.Nm} N·m.`; }
    else if (ratio < 0.35) { tipo = 'flojo'; mensaje = `Quedó flojo (${(ratio * 100).toFixed(0)} % de la carga de prueba): vibrará y se aflojará. Objetivo ≈ ${e.Nm} N·m.`; }
    else if (ratio < BANDA.min) { tipo = 'justo'; mensaje = `Apretó, pero queda corto (${(ratio * 100).toFixed(0)} %). Sube un poco el torque; objetivo ≈ ${e.Nm} N·m.`; }
    else { tipo = 'ok'; ok = true; mensaje = `Apriete correcto: ${(+Nm).toFixed(1)} N·m → ${(ratio * 100).toFixed(0)} % de la carga de prueba.`; }
    if (!ok) { this._castigo(PUNTOS.torqueMal, 'torque'); this._ev({ tipo: 'torque_mal', resultado: tipo, torque: +Nm, objetivo: e.Nm }); return { ok: false, tipo: 'torque', resultado: tipo, ratio, mensaje }; }
    this.torqueOk++; this._ev({ tipo: 'torque_ok', torque: +Nm, objetivo: e.Nm, ratio: +ratio.toFixed(3), pieza: t.pieza });
    this._avanzarEtapa(); return { ok: true, tipo: 'torque', resultado: tipo, ratio, mensaje };
  }
  _arrancar() {
    const e = this.asm.effects(); const falta = [...this.asm.removed];
    if (!e.canRun || !e.canStart) { this._castigo(PUNTOS.orden, 'arranque'); this._ev({ tipo: 'arranque_falla', faltan: falta }); return { ok: false, tipo: 'arranque', mensaje: 'El motor no puede arrancar: faltan piezas (' + falta.map((id) => this.asm.byId[id].name).join(', ') + ').' }; }
    const m = this.leerMotor(); this._ev({ tipo: 'arranque_ok', motor: m });
    this._avanzarEtapa();
    return { ok: true, tipo: 'arranque', mensaje: '¡El motor arrancó! Lectura del medidor: ' + (m ? `${Math.round(m.rpm)} rpm` + (m.oilPressure_kPa !== undefined ? `, presión de aceite ${Math.round(m.oilPressure_kPa)} kPa` : '') : 'motor en marcha') + '.', motor: m };
  }
  // ------------------------------------------------------------------ avance
  _avanzarEtapa() {
    const t = this.tareaActual(); this.etapa++; this.nivelPista = 0;
    if (this.etapa < t.etapas.length) return t.etapas[this.etapa];
    const key = this.pasoActual().n + ':' + t.pieza + ':' + t.etapas.join('+'); this.hecho[key] = true; this.puntos += PUNTOS.tarea; this._ev({ tipo: 'tarea_completa', pieza: t.pieza });
    this.etapa = 0; this.tarea++;
    if (this.tarea >= this.pasoActual().tareas.length) { this.esperaRespuesta = !!this.pasoActual().pregunta; this._ev({ tipo: 'paso_completo', errores: this.erroresPaso }); if (!this.esperaRespuesta) this._cerrarPaso(); return 'paso'; }
    return 'tarea';
  }
  /** pregunta de comprensión del paso (índice de la opción elegida) */
  responder(i) {
    if (!this.esperaRespuesta) return { ok: false, tipo: 'nada' };
    const p = this.pasoActual(), ok = i === p.pregunta.correcta; this.preguntas[p.n] = ok;
    if (ok) this.puntos += PUNTOS.pregunta; this._ev({ tipo: 'pregunta', ok });
    const msg = ok ? `¡Correcto! +${PUNTOS.pregunta} puntos.` : `Respuesta correcta: ${p.pregunta.opciones[p.pregunta.correcta]}.`;
    this.esperaRespuesta = false; this._cerrarPaso(); return { ok, tipo: 'pregunta', mensaje: msg };
  }
  _cerrarPaso() {
    if (this.erroresPaso === 0) this.puntos += PUNTOS.bonoSinErrores;
    this._ev({ tipo: 'paso_cerrado', puntos: this.puntos });
    this.paso++; this.tarea = 0; this.etapa = 0; this.erroresPaso = 0; this.nivelPista = 0;
    if (this.paso >= this.pasos.length) { this.terminado = true; this.fin = this.ahora(); this._ev({ tipo: 'fin', puntos: this.puntos }); }
  }
  /** Calificación final */
  resumen() {
    const seg = Math.round(((this.fin || this.ahora()) - this.inicio) / 1000), max = this.total * PUNTOS.tarea + this.pasos.length * (PUNTOS.pregunta + PUNTOS.bonoSinErrores);
    const pct = Math.max(0, Math.min(100, Math.round((this.puntos / max) * 100)));
    return { puntos: this.puntos, maximo: max, porcentaje: pct, nota: pct >= 90 ? 'Maestro armador' : pct >= 75 ? 'Mecánico' : pct >= 55 ? 'Aprendiz' : 'Sigue practicando', segundos: seg, errores: this.errores, pistas: this.pistas, usos: { ...this.usos }, torquesCorrectos: this.torqueOk, terminado: this.terminado };
  }
  // ------------------------------------------------------------------ guardado
  serializar() {
    return { v: VERSION_GUIA, paso: this.paso, tarea: this.tarea, etapa: this.etapa, puntos: this.puntos, pistas: this.pistas, errores: this.errores, inicio: this.inicio, fin: this.fin, hecho: this.hecho, preguntas: this.preguntas, usos: this.usos, torqueOk: this.torqueOk, esperaRespuesta: this.esperaRespuesta, terminado: this.terminado, removidas: [...this.asm.removed] };
  }
  /** Restaura el progreso y el estado del motor (las piezas que faltan). `sincronizar()` repinta el 3D. */
  restaurar(s, sincronizar = () => {}) {
    if (!s || s.v !== VERSION_GUIA) return false;
    Object.assign(this, { paso: s.paso | 0, tarea: s.tarea | 0, etapa: s.etapa | 0, puntos: +s.puntos || 0, pistas: s.pistas | 0, errores: s.errores | 0, inicio: s.inicio || this.ahora(), fin: s.fin || null, hecho: s.hecho || {}, preguntas: s.preguntas || {}, usos: { llave: 0, destornillador: 0, martillo: 0, medidor: 0, manos: 0, ...(s.usos || {}) }, torqueOk: s.torqueOk | 0, esperaRespuesta: !!s.esperaRespuesta, terminado: !!s.terminado, nivelPista: 0, erroresPaso: 0 });
    if (Array.isArray(s.removidas)) { const ids = s.removidas.filter((id) => this.asm.byId[id]); if (this.asm.fijarRemovidas) this.asm.fijarRemovidas(ids); else this.asm.removed = new Set(ids); }
    sincronizar(); return true;
  }
}

/** ids de las piezas del motor, en el orden de armado de la guía (para pruebas y marcadores) */
export const ORDEN_ARMADO = PASOS.flatMap((p) => p.tareas.map((t) => t.pieza)).filter((id, i, a) => a.indexOf(id) === i && LTG_PARTS.some((p) => p.id === id));
