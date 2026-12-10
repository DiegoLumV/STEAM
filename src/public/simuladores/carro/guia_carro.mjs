/**
 * guia_carro.mjs — Guía STEAM "Arma el Camaro completo" (lógica pura, sin DOM ni Babylon: se prueba en Node).
 *
 * Segunda parte del modo jugable: con el motor ya armado (guia_steam.mjs), el alumno arma el RESTO del Camaro 1LS 2017:
 * suspensión y dirección, frenos y ruedas, tren motriz y escape, enfriamiento, frenos hidráulicos, sistema eléctrico,
 * interior, columna de dirección y cinturones, bisagras, cajuela y luces. 12 pasos, cada uno con S/T/E/A/M, herramientas
 * (llave, destornillador, martillo de goma, medidor), pregunta de comprensión, pistas y puntaje (clase Juego, la misma del motor).
 *
 * Reglas reales del simulador (no inventadas aquí):
 *  · el orden lo impone el grafo de dependencias de cada sistema (DisassemblyGraph de camaro_parts_common.mjs): una pieza no se
 *    puede instalar si falta lo que va debajo de ella;
 *  · cada paso desmonta solo lo necesario para trabajar (las piezas "clave" que el alumno monta + lo que las bloquea);
 *    lo que bloqueaba y no es clave (el lado opuesto, tornillería menor) lo repone el simulador al cerrar el paso;
 *  · el apriete se evalúa con Fastener (física del simulador). El único torque tomado del manual del Camaro son los birlos (190 N·m, p. 352);
 *    los demás son DIDÁCTICOS (65 % de la carga de prueba), no los del manual de servicio.
 */
import { HERRAMIENTAS, Juego } from './guia_steam.mjs';

export { HERRAMIENTAS, Juego };
export const VERSION_GUIA_CARRO = 1;
export const SISTEMAS_CARRO = ['under', 'hinges', 'interior', 'bay', 'elec', 'cabin', 'rear', 'lamps'];
const ESQUINAS = ['FL', 'FR', 'RL', 'RR'];

const T = (pieza, herramienta, extra = {}) => ({ pieza, herramienta, etapas: ['instalar'], ...extra });

export const PASOS_CARRO = [
  { n: 1, id: 'susp_del', titulo: 'Suspensión delantera y dirección', camara: 'under',
    objetivo: 'Montar el subchasis delantero, la cremallera de dirección, el brazo inferior, la barra estabilizadora, el amortiguador MacPherson y la bieleta del lado izquierdo.',
    STEAM: {
      S: 'El resorte y el amortiguador transforman la energía de los baches en calor: el resorte la guarda un instante y el aceite del amortiguador la disipa al pasar por orificios pequeños.',
      T: 'La dirección de cremallera con asistencia eléctrica (EPAS) convierte el giro del volante en un movimiento lineal de las terminales, sin bomba hidráulica.',
      E: 'El subchasis reparte las cargas de toda la suspensión hacia la carrocería; por eso va primero y sus tornillos se aprietan con torquímetro.',
      A: 'El brazo inferior tiene forma de "A": el triángulo es la figura más rígida y resiste empuje en dos direcciones con poco material.',
      M: 'Frecuencia natural de la suspensión f = ½π·√(k/m): al endurecer el resorte a 4 veces, la frecuencia solo se duplica.'
    },
    tareas: [
      T('under:subframe_F', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M12', pista: 'Subchasis delantero: LLAVE y luego MEDIDOR (tornillos M12). Es lo primero: todo se apoya en él.', porque: 'El subchasis es la base de la suspensión delantera: sin él no hay dónde fijar los brazos ni la cremallera.' }),
      T('under:rack', 'llave', { pista: 'Cremallera de dirección: LLAVE sobre la pieza que brilla.', porque: 'La cremallera va fija al subchasis; sus terminales se conectan después.' }),
      T('under:lca_FL', 'llave', { pista: 'Brazo inferior izquierdo: LLAVE.', porque: 'Une el subchasis con el nudillo de la rueda y soporta el empuje lateral.' }),
      T('under:tierod_FL', 'martillo', { pista: 'Terminal de dirección: asienta la rótula con el MARTILLO de goma.', porque: 'La rótula cónica se asienta con golpes suaves; el martillo de goma no daña el aluminio ni la rosca.' }),
      T('under:sway_F', 'llave', { pista: 'Barra estabilizadora: LLAVE.', porque: 'Une ambos lados para que la carrocería se incline menos en las curvas.' }),
      T('under:strut_FL', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M12', pista: 'Amortiguador + resorte: LLAVE y luego MEDIDOR.', porque: 'Apoya el peso del coche; se monta antes de la bieleta, que lo une a la barra.' }),
      T('under:endlink_FL', 'llave', { pista: 'Bieleta del estabilizador: LLAVE.', porque: 'Transmite el giro de la barra al amortiguador; es lo último de la columna.' })],
    pregunta: { texto: '¿Para qué sirve el amortiguador (además del resorte)?', opciones: ['Disipa la energía del resorte para que el coche no rebote', 'Aumenta la potencia del motor', 'Sirve para frenar el coche'], correcta: 0 } },

  { n: 2, id: 'frenos_rueda', titulo: 'Frenos y rueda delantera izquierda', camara: 'wheel',
    objetivo: 'Montar maza, disco, soporte, balatas, caliper y rueda; apretar los birlos al par del manual (190 N·m).',
    STEAM: {
      S: 'Frenar convierte energía cinética en calor por fricción: a 100 km/h un Camaro de ~1,600 kg guarda ≈ 616 kJ que los frenos deben disipar.',
      T: 'El caliper aprieta las balatas contra el disco con presión hidráulica; el ABS modula esa presión para que la rueda no se bloquee.',
      E: 'Los birlos se aprietan en cruz y con torquímetro: un par bajo afloja la rueda y uno alto estira el espárrago.',
      A: 'Los rines y las pinzas rojas no solo se ven bien: las ranuras del disco ayudan a ventilar el calor.',
      M: 'Energía cinética E = ½·m·v² = ½ · 1,600 · (27.8 m/s)² ≈ 618 kJ. Al duplicar la velocidad, la energía se cuadruplica.'
    },
    tareas: [
      T('wheels:FL:hub', 'martillo', { pista: 'Maza con espárragos: asienta con el MARTILLO de goma.', porque: 'La maza entra a presión en el nudillo; el martillo de goma la asienta sin dañar los espárragos.' }),
      T('wheels:FL:disc', 'destornillador', { pista: 'Disco: DESTORNILLADOR (tornillo de retención).', porque: 'Un tornillo pequeño lo sujeta a la maza mientras se monta la rueda.' }),
      T('wheels:FL:bracket', 'llave', { pista: 'Soporte del caliper: LLAVE.', porque: 'Sujeta el caliper al nudillo y soporta el par de frenado.' }),
      T('wheels:FL:pads', null, { etapas: ['instalar', 'verificar'], lectura: 'espesor de balata nueva ≈ 12 mm; el límite de servicio es ≈ 3 mm (valores de referencia didácticos).', pista: 'Balatas: se colocan a mano (clic) y luego mide su espesor con el MEDIDOR.', porque: 'Las balatas se deslizan en el soporte a mano; se mide su espesor para saber cuánto desgaste les queda.' }),
      T('wheels:FL:caliper', 'llave', { pista: 'Caliper y manguera: LLAVE.', porque: 'El caliper abraza las balatas y el disco; se fija al soporte con dos pernos.' }),
      T('wheels:FL:wheel', null, { pista: 'Rueda: se monta a mano (clic) sobre los espárragos.', porque: 'La rueda se ubica sobre los espárragos; los birlos la fijarán.' }),
      T('wheels:FL:nut0', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'birlos M14x1.5', pista: 'Birlos: LLAVE y luego MEDIDOR a 190 N·m.', porque: 'El manual del Camaro indica 190 N·m para los birlos M14x1.5.' })],
    pregunta: { texto: '¿Por qué los birlos se aprietan con torquímetro y en cruz?', opciones: ['Para repartir la fuerza y no deformar el disco ni estirar los espárragos', 'Para que la rueda gire más rápido', 'Porque así se ve mejor'], correcta: 0 } },

  { n: 3, id: 'tren_motriz', titulo: 'Tren motriz y escape', camara: 'under',
    objetivo: 'Montar la transmisión, su travesaño, la flecha cardán y el sistema de escape (catalizador, protector térmico, tubo intermedio y silenciador).',
    STEAM: {
      S: 'La potencia viaja como par (torque) y giro: el diferencial reparte ese par entre las dos ruedas traseras y permite que giren a velocidades distintas en una curva.',
      T: 'La transmisión automática de 8 velocidades usa un convertidor de par y engranes planetarios para elegir la relación adecuada.',
      E: 'La flecha cardán lleva 3 juntas para absorber el cambio de ángulo entre transmisión y diferencial cuando la suspensión sube y baja.',
      A: 'El escape tiene puntas cromadas simétricas: parte del diseño visible desde atrás.',
      M: 'Relación final: la rueda gira N veces más despacio que el motor. Con relación total 8:1, 4,000 rpm del motor son 500 rpm en la rueda.'
    },
    tareas: [
      T('under:trans', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M10', pista: 'Transmisión automática: LLAVE y luego MEDIDOR.', porque: 'Es la pieza más pesada de este paso y se monta antes que su travesaño y la flecha.' }),
      T('under:trans_xmember', 'llave', { pista: 'Travesaño de la transmisión: LLAVE.', porque: 'Sostiene la transmisión por debajo y evita que vibre.' }),
      T('under:driveshaft', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'perno cardán', pista: 'Flecha cardán: LLAVE y luego MEDIDOR (tornillos de las juntas).', porque: 'Lleva el par hasta el diferencial; si queda floja produce vibración a alta velocidad.' }),
      T('under:exh_cat', 'llave', { pista: 'Catalizador: LLAVE.', porque: 'Convierte gases tóxicos (CO, HC, NOx) en CO₂, agua y nitrógeno; va primero en el escape.' }),
      T('under:exh_heatshield', 'destornillador', { pista: 'Protector térmico: DESTORNILLADOR.', porque: 'El catalizador supera los 400 °C: el protector evita que caliente el piso.' }),
      T('under:exh_mid', 'llave', { pista: 'Tubo intermedio y resonador: LLAVE.', porque: 'Lleva los gases del catalizador a los silenciadores y reduce ciertas frecuencias.' }),
      T('under:exh_muff_L', 'destornillador', { pista: 'Silenciador izquierdo: DESTORNILLADOR (abrazadera).', porque: 'Las abrazaderas se aprietan con destornillador; el silenciador baja el ruido de los gases.' })],
    pregunta: { texto: '¿Para qué sirve el diferencial?', opciones: ['Permite que las ruedas de un mismo eje giren a velocidades distintas en una curva', 'Enfría el motor', 'Guarda el combustible'], correcta: 0 } },

  { n: 4, id: 'enfriamiento', titulo: 'Enfriamiento y aire acondicionado', camara: 'bay',
    objetivo: 'Instalar el radiador, el condensador del A/C, sus líneas y el conjunto del ventilador.',
    STEAM: {
      S: 'El motor desperdicia cerca de ⅔ de la energía del combustible como calor: el refrigerante lo lleva al radiador y el aire lo retira.',
      T: 'El ventilador eléctrico (motor DC con carcasa deflectora) fuerza el aire cuando el coche va despacio, y el ECM lo controla según la temperatura.',
      E: 'El condensador del A/C va delante del radiador: el refrigerante del A/C se enfría primero con el aire más frío.',
      A: 'Las aletas senoidales del condensador son una forma funcional: aumentan la superficie de contacto con el aire.',
      M: 'Calor transferido Q = ṁ·c·ΔT: con 10 L/min de refrigerante (c ≈ 3.5 kJ/kg·K) y ΔT = 10 K se retiran ≈ 5.8 kW.'
    },
    tareas: [
      T('bay:radiator', 'llave', { pista: 'Radiador de aluminio: LLAVE.', porque: 'Es lo primero: el condensador y el ventilador se montan delante y detrás de él.' }),
      T('bay:condenser', 'llave', { pista: 'Condensador del A/C: LLAVE.', porque: 'Va delante del radiador para que reciba el aire más fresco.' }),
      T('bay:ac_lines', 'destornillador', { pista: 'Líneas de A/C: DESTORNILLADOR (abrazaderas).', porque: 'Llevan el refrigerante al condensador; se sujetan con abrazaderas.' }),
      T('bay:fan_shroud', 'destornillador', { pista: 'Carcasa del ventilador: DESTORNILLADOR (clips y tornillos).', porque: 'Encauza el aire por el radiador; sin ella el ventilador jala aire por los lados.' }),
      T('bay:fan_motor', 'llave', { pista: 'Motor eléctrico del ventilador: LLAVE.', porque: 'Mueve las aspas; va dentro de la carcasa.' }),
      T('bay:fan', 'llave', { pista: 'Ventilador de 7 aspas: LLAVE.', porque: 'Las aspas se montan al final sobre el eje del motor.' })],
    pregunta: { texto: '¿Por qué el condensador del A/C va delante del radiador?', opciones: ['Porque recibe el aire más fresco', 'Porque pesa más', 'Porque así hay más espacio para la batería'], correcta: 0 } },

  { n: 5, id: 'frenos_hid', titulo: 'Frenos hidráulicos del vano motor', camara: 'bay',
    objetivo: 'Instalar el servofreno, el cilindro maestro, el depósito, las líneas y el módulo ABS.',
    STEAM: {
      S: 'Un líquido casi no se comprime: la presión que haces con el pie se transmite por igual a todos los calipers (principio de Pascal).',
      T: 'El servofreno usa el vacío del motor para multiplicar la fuerza del pie unas 4 a 6 veces; el módulo ABS modula la presión rueda por rueda.',
      E: 'El cilindro maestro es tándem: dos circuitos independientes; si uno falla, el otro todavía frena el coche.',
      A: 'El depósito translúcido deja ver el nivel del líquido sin abrirlo: diseño que informa.',
      M: 'Presión P = F/A: con la misma fuerza, un émbolo de la mitad del diámetro (¼ del área) genera 4 veces más presión.'
    },
    tareas: [
      T('bay:brake_booster', 'llave', { pista: 'Servofreno de vacío: LLAVE (4 tuercas al cortafuego).', porque: 'Es la base del sistema: el cilindro maestro se atornilla a él.' }),
      T('bay:master_cyl', 'llave', { pista: 'Cilindro maestro tándem: LLAVE.', porque: 'Convierte el empuje del pedal en presión hidráulica.' }),
      T('bay:mc_reservoir', null, { pista: 'Depósito de líquido DOT 4: se coloca a mano (clic).', porque: 'Se encaja en el cilindro maestro sin herramienta.' }),
      T('bay:brake_lines', 'llave', { pista: 'Líneas de freno de acero: LLAVE (tuercas abocardadas).', porque: 'Llevan el líquido al módulo ABS; las tuercas abocardadas se aprietan con llave.' }),
      T('bay:abs_hcu', 'llave', { pista: 'Módulo hidráulico ABS/StabiliTrak: LLAVE.', porque: 'Reparte y modula la presión hacia cada rueda.' })],
    pregunta: { texto: '¿Por qué el cilindro maestro es "tándem" (dos circuitos)?', opciones: ['Si un circuito falla, el otro aún frena', 'Para frenar más fuerte siempre', 'Porque pesa menos'], correcta: 0 } },

  { n: 6, id: 'electrico', titulo: 'Sistema eléctrico y control del motor', camara: 'bay',
    objetivo: 'Colocar la batería con sus cables, el centro eléctrico, el arnés principal y el módulo de control del motor (ECM).',
    STEAM: {
      S: 'Una batería de plomo-ácido AGM guarda energía química: nominal de 12 V, en reposo ≈ 12.6 V y con el motor en marcha el alternador la sube a ≈ 14 V.',
      T: 'El ECM lee sensores (MAF, TPS, MAP, temperatura) y manda a inyectores y bobinas: es la "computadora" del motor.',
      E: 'El cable negativo se conecta al final para evitar un cortocircuito accidental con la llave; la regla de oro: negativo primero al quitar, último al poner.',
      A: 'El arnés se agrupa en un tubo corrugado y con colores: orden visual que evita errores al reparar.',
      M: 'Potencia eléctrica P = V·I: arrancar un motor de 1.2 kW con 12 V exige I = 1,200/12 = 100 A.'
    },
    tareas: [
      T('elec:battery', null, { etapas: ['instalar', 'verificar'], lectura: '12.6 V en reposo: batería AGM cargada (12.4–12.8 V). Menos de 12.0 V = descargada.', pista: 'Batería AGM: se coloca a mano (clic) y luego mídela con el MEDIDOR.', porque: 'Se baja a la bandeja a mano; el medidor confirma su carga.' }),
      T('elec:batt_clamp', 'llave', { pista: 'Abrazadera de la batería: LLAVE (2 pernos J).', porque: 'Evita que la batería se mueva y tenga contacto con la carrocería.' }),
      T('elec:cable_pos', 'llave', { pista: 'Cable positivo: LLAVE.', porque: 'El positivo se conecta primero; el negativo, al final.' }),
      T('elec:cable_neg', 'llave', { pista: 'Cable negativo a chasis: LLAVE (último cable en conectarse).', porque: 'Al final, para que la llave no haga chispa contra la carrocería mientras se aprieta el positivo.' }),
      T('elec:ecm_bracket', 'llave', { pista: 'Soporte del ECM: LLAVE (4 tuercas).', porque: 'Sostiene el ECM y lo aísla de vibraciones.' }),
      T('elec:ecm', 'destornillador', { pista: 'Módulo ECM: DESTORNILLADOR.', porque: 'El ECM se sujeta con tornillos; después se conectan sus conectores.' }),
      T('elec:ecm_conn', 'destornillador', { pista: 'Conectores de 80 pines del ECM: DESTORNILLADOR (palanca).', porque: 'Una conexión floja manda lecturas erróneas al motor.' }),
      T('elec:harness_main', null, { pista: 'Arnés principal: se acomoda a mano (clic).', porque: 'Une los ramales de inyectores, bobinas, alternador y sensores.' })],
    pregunta: { texto: '¿Qué cable de la batería se conecta al último y por qué?', opciones: ['El negativo, para evitar un cortocircuito con la herramienta', 'El positivo, porque es más grueso', 'Ninguno: da igual el orden'], correcta: 0 } },

  { n: 7, id: 'interior', titulo: 'Interior y controles', camara: 'cabin',
    objetivo: 'Instalar el asiento, la consola, la palanca, la pantalla, las palancas del volante y el volante.',
    STEAM: {
      S: 'El cinturón y el asiento trabajan juntos: el asiento sostiene al conductor para que el cinturón absorba la energía de un frenado brusco.',
      T: 'La pantalla MyLink de 7" es una computadora táctil que se comunica con el coche por la red CAN.',
      E: 'El volante se instala con las ruedas rectas y la palanca de direccionales antes: si no, el resorte de reloj (cinta del airbag) se rompe.',
      A: 'La ergonomía ubica los controles a una distancia que el pulgar alcanza sin soltar el volante.',
      M: 'Un asiento deslizable cubre ≈ 25 cm de recorrido; con 5 posiciones, cada una avanza ≈ 5 cm.'
    },
    tareas: [
      T('interior:seat_L', 'llave', { pista: 'Asiento del conductor: LLAVE (4 pernos al piso).', porque: 'Los pernos al piso resisten la fuerza de un choque; se aprietan con llave.' }),
      T('interior:headrest_L', null, { pista: 'Cabecera: se encaja a mano (clic).', porque: 'Se inserta en el respaldo sin herramienta.' }),
      T('interior:console_plate', 'destornillador', { pista: 'Placa de la consola: DESTORNILLADOR.', porque: 'Es la base de la palanca y los botones; se sujeta con tornillos.' }),
      T('interior:shifter', 'destornillador', { pista: 'Palanca de cambios: DESTORNILLADOR.', porque: 'Selecciona P, R, N, D desde la consola.' }),
      T('interior:mylink', 'destornillador', { pista: 'Pantalla MyLink: DESTORNILLADOR.', porque: 'Se fija con tornillos torx al tablero.' }),
      T('interior:stalk_L', 'destornillador', { pista: 'Palanca de direccionales y luces: DESTORNILLADOR.', porque: 'Va antes del volante porque el volante la cubre.' }),
      T('interior:steering_wheel', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'M10', pista: 'Volante multifunción: LLAVE y luego MEDIDOR.', porque: 'El volante debe quedar bien apretado: es la pieza que más fuerza recibe del conductor.' }),
      T('interior:paddle_L', 'destornillador', { pista: 'Paleta de cambios izquierda: DESTORNILLADOR.', porque: 'Va montada sobre el volante, por eso se instala al final.' })],
    pregunta: { texto: '¿Por qué los pernos del asiento se aprietan con llave y no a mano?', opciones: ['Resisten la fuerza de un choque y no deben aflojarse', 'Para que el asiento se mueva más', 'Porque son decorativos'], correcta: 0 } },

  { n: 8, id: 'columna', titulo: 'Columna de dirección y cinturón', camara: 'cabin',
    objetivo: 'Montar la columna de dirección con sus juntas cardánicas y el cinturón de 3 puntos del conductor.',
    STEAM: {
      S: 'Una junta cardánica transmite giro entre dos ejes que no están alineados; su velocidad de salida varía un poco, por eso se usan dos desfasadas.',
      T: 'La columna colapsable se pliega en un choque para no empujar el volante hacia el pecho del conductor.',
      E: 'El pretensor del cinturón usa un pequeño explosivo para tensar la cinta en milisegundos antes de que el airbag se infle.',
      A: 'La cubierta de la columna da un acabado continuo con el tablero: forma y función se unen.',
      M: 'Relación de dirección 15.5:1: con el volante a 90° giran las ruedas 90/15.5 ≈ 5.8°.'
    },
    tareas: [
      T('cabin:col_mount', 'llave', { pista: 'Soporte de la columna: LLAVE.', porque: 'Sujeta la columna al tablero y es lo primero en instalarse.' }),
      T('cabin:col_shaft', 'llave', { pista: 'Eje superior de la columna: LLAVE.', porque: 'Es colapsable: absorbe energía en un choque.' }),
      T('cabin:ujoint_1', 'llave', { etapas: ['instalar', 'torque'], sujetador: 'perno cardán', pista: 'Junta cardánica superior: LLAVE y luego MEDIDOR.', porque: 'Su perno de apriete debe quedar al par correcto para que no tenga juego.' }),
      T('cabin:retractor_L', 'llave', { pista: 'Retractor con pretensor: LLAVE.', porque: 'Va anclado a la carrocería y recibe la fuerza del cinturón.' }),
      T('cabin:belt_L', null, { pista: 'Cinturón de 3 puntos: se pasa a mano (clic).', porque: 'La cinta se guía a mano por el D-ring y se engancha a su lengüeta.' })],
    pregunta: { texto: '¿Para qué es colapsable la columna de dirección?', opciones: ['Para no empujar el volante contra el conductor en un choque', 'Para ahorrar espacio', 'Para girar más rápido'], correcta: 0 } },

  { n: 9, id: 'bisagras', titulo: 'Bisagras de puerta y cofre', camara: 'door',
    objetivo: 'Montar las bisagras de la puerta izquierda con su limitador y el fuelle del arnés, y la bisagra y el amortiguador de gas del cofre.',
    STEAM: {
      S: 'El amortiguador de gas guarda nitrógeno comprimido: empuja el cofre hacia arriba con una fuerza casi constante y lo sostiene abierto.',
      T: 'El limitador de puerta es un brazo con "muescas" que fija posiciones de apertura sin que la puerta se cierre sola.',
      E: 'Las bisagras superior e inferior forman un par: separadas, resisten el peso de la puerta sin torcerse.',
      A: 'Las holguras entre puerta y carrocería deben ser parejas (≈ 4 mm): una señal de calidad visible.',
      M: 'Momento M = F·d: una puerta de 25 kg con su centro a 0.5 m de las bisagras ejerce ≈ 123 N·m de momento.'
    },
    tareas: [
      T('hinges:hinge_up_doorL', 'llave', { pista: 'Bisagra superior de la puerta: LLAVE.', porque: 'Soporta parte del peso de la puerta; va antes que limitador y fuelle.' }),
      T('hinges:hinge_lo_doorL', 'llave', { pista: 'Bisagra inferior de la puerta: LLAVE.', porque: 'Con la superior forma el par que evita que la puerta se tuerza.' }),
      T('hinges:strap_doorL', 'destornillador', { pista: 'Limitador de apertura: DESTORNILLADOR.', porque: 'Evita que la puerta abra de más y golpee la salpicadera.' }),
      T('hinges:boot_doorL', null, { pista: 'Fuelle del arnés de la puerta: se encaja a mano (clic).', porque: 'Protege los cables que cruzan de la carrocería a la puerta.' }),
      T('hinges:hinge_hoodL', 'llave', { pista: 'Bisagra del cofre izquierda: LLAVE.', porque: 'Es la base sobre la que gira el cofre.' }),
      T('hinges:strut_hoodL', 'llave', { pista: 'Amortiguador de gas del cofre: LLAVE.', porque: 'Lo mantiene abierto sin que tengas que sostenerlo.' })],
    pregunta: { texto: '¿Por qué se usan dos bisagras separadas en la puerta?', opciones: ['Separadas resisten el peso sin torcerse (par de fuerzas)', 'Para que la puerta sea más barata', 'Para que haga ruido al abrir'], correcta: 0 } },

  { n: 10, id: 'cajuela', titulo: 'Cajuela y zaga', camara: 'trunk',
    objetivo: 'Montar la viga de impacto trasera con su absorbedor, el piso de carga, el bloque de fusibles, el cerrojo y el sello.',
    STEAM: {
      S: 'Los absorbedores de impacto se aplastan de forma controlada y convierten la energía del choque en deformación (trabajo), no en daño al pasajero.',
      T: 'El cerrojo eléctrico de la cajuela se abre con un solenoide desde el interior o el control remoto.',
      E: 'El bloque de fusibles trasero protege los circuitos de luces y bomba de combustible; se coloca bajo el piso de carga.',
      A: 'El piso de carga alfombrado oculta el equipo y da una superficie plana y limpia.',
      M: 'Un absorbedor que se deforma 15 cm frenando 29 g sobre un auto de 1,600 kg disipa W = F·d ≈ 70 kJ.'
    },
    tareas: [
      T('rear:crush_can_RL', 'llave', { pista: 'Absorbedor de impacto trasero: LLAVE.', porque: 'Se aplasta de forma controlada para disipar la energía del impacto.' }),
      T('rear:crash_bar_r', 'llave', { pista: 'Viga de impacto trasera: LLAVE.', porque: 'Es la estructura que recibe el choque y se monta antes que sus absorbedores.' }),
      T('rear:trunk_latch', 'llave', { pista: 'Cerrojo eléctrico de la cajuela: LLAVE.', porque: 'Mantiene la tapa cerrada; se fija con tornillos.' }),
      T('rear:trunk_seal', 'martillo', { pista: 'Sello de goma de la tapa: asienta con el MARTILLO de goma.', porque: 'El bulbo de goma entra a presión; el martillo de goma lo asienta sin dañarlo.' }),
      T('rear:rear_fuse', 'destornillador', { pista: 'Bloque de fusibles trasero: DESTORNILLADOR.', porque: 'Se sujeta con tornillos bajo el piso de carga.' }),
      T('rear:load_floor', null, { pista: 'Piso de carga: se coloca a mano (clic).', porque: 'Es lo último que cubre el bloque de fusibles y el kit de llantas.' })],
    pregunta: { texto: '¿Qué hace un absorbedor de impacto?', opciones: ['Se deforma de manera controlada para disipar la energía del choque', 'Aumenta la velocidad del coche', 'Enfría el motor'], correcta: 0 } },

  { n: 11, id: 'luces', titulo: 'Faros y calaveras', camara: 'bay',
    objetivo: 'Armar el faro izquierdo (carcasa, proyector, foco y lente) y la calavera izquierda.',
    STEAM: {
      S: 'La luz es una onda electromagnética: el reflector la dirige y la lente la enfoca para iluminar la carretera sin deslumbrar.',
      T: 'El foco halógeno tipo H7 usa un filamento de tungsteno dentro de gas halógeno; el LED de luz de día gasta unas 10 veces menos energía.',
      E: 'El proyector de luz baja tiene un corte que evita deslumbrar a los autos que vienen de frente: una norma de seguridad.',
      A: 'Las calaveras con forma de "boomerang" se reconocen a distancia: identidad visual del Camaro.',
      M: 'Un foco de 55 W a 12 V consume I = 55/12 ≈ 4.6 A; un fusible de 10 A lo protege con margen.'
    },
    tareas: [
      T('lamps:hl_housing_L', 'llave', { pista: 'Carcasa del faro izquierdo: LLAVE.', porque: 'Es la base del faro: todas las demás piezas se alojan en ella.' }),
      T('lamps:hl_proj_L', 'destornillador', { pista: 'Proyector de luz baja: DESTORNILLADOR.', porque: 'Orienta la luz hacia el suelo, con un corte para no deslumbrar.' }),
      T('lamps:hl_hi_L', 'destornillador', { pista: 'Reflector de luz alta: DESTORNILLADOR.', porque: 'Su forma parabólica concentra la luz alta hacia adelante.' }),
      T('lamps:hl_turn_L', 'destornillador', { pista: 'Compartimento de la direccional: DESTORNILLADOR.', porque: 'Su reflector y lente ámbar dan el color reglamentario del intermitente.' }),
      T('lamps:hl_bulb_low_L', null, { pista: 'Foco H7 de luz baja: se coloca a mano (clic).', porque: 'Se gira con la mano; no se toca el vidrio con los dedos.' }),
      T('lamps:hl_bulb_hi_L', null, { pista: 'Foco H7 de luz alta: se coloca a mano (clic).', porque: 'Se gira un cuarto de vuelta; no se toca el cristal con los dedos porque la grasa lo quema.' }),
      T('lamps:hl_bulb_turn_L', null, { pista: 'Foco WY21W de la direccional: a mano (clic).', porque: 'Es de bayoneta y ámbar; se empuja y se gira.' }),
      T('lamps:hl_drl_L', 'destornillador', { pista: 'Guía de luz LED: DESTORNILLADOR.', porque: 'Es la luz de día; el LED consume poco y casi no se calienta.' }),
      T('lamps:hl_bezel_L', 'destornillador', { pista: 'Bisel interior: DESTORNILLADOR.', porque: 'Es la máscara estética que oculta los soportes internos del faro.' }),
      T('lamps:hl_lens_L', 'destornillador', { pista: 'Lente exterior del faro: DESTORNILLADOR.', porque: 'Cierra y sella el faro contra el agua.' }),
      T('lamps:tl_housing_L', 'llave', { pista: 'Carcasa de la calavera: LLAVE.', porque: 'Aloja los focos de reversa, freno y posición.' }),
      T('lamps:tl_lens_L', 'destornillador', { pista: 'Lente de la calavera: DESTORNILLADOR.', porque: 'Es la última pieza visible; protege los focos.' })],
    pregunta: { texto: '¿Por qué el proyector de luz baja tiene un "corte"?', opciones: ['Para no deslumbrar a los autos que vienen de frente', 'Para ahorrar foco', 'Para que el faro dure menos'], correcta: 0 } },

  { n: 12, id: 'prueba', titulo: 'Arranque y prueba del Camaro armado', camara: 'bay',
    objetivo: 'Comprobar que no falta ninguna pieza y arrancar el Camaro completo.',
    STEAM: {
      S: 'Con todo armado, la energía química del combustible vuelve a convertirse en movimiento: motor, transmisión, diferencial y ruedas trabajan en cadena.',
      T: 'El ECM solo habilita el arranque si no hay fallas críticas: bloquea el arranque con piezas faltantes.',
      E: 'Prueba final: mira que no falten piezas, enciende y escucha; si algo falla, se regresa al paso anterior: ingeniería es iterar.',
      A: 'Un coche bien armado suena parejo y se ve alineado: la estética también es una forma de calidad.',
      M: 'Potencia = par × velocidad angular: 400 N·m a 5,500 rpm (576 rad/s) son ≈ 230 kW de potencia teórica máxima.'
    },
    tareas: [{ pieza: 'engine:block', herramienta: 'medidor', etapas: ['arrancar'], accion: 'arrancar', pista: 'Pulsa "Arrancar" y arrastra el MEDIDOR sobre el motor para leer las rpm.', porque: 'La prueba final confirma que el coche quedó bien armado.' }],
    pregunta: { texto: '¿Qué haces si el coche no arranca después del armado?', opciones: ['Reviso qué pieza falta y repito esa tarea', 'Lo golpeo con el martillo', 'Cambio el color de la pintura'], correcta: 0 } }
];

export const TOTAL_TAREAS_CARRO = PASOS_CARRO.reduce((s, p) => s + p.tareas.length, 0);

/** Conjunto "vivo" de piezas retiradas (lee el estado real de los grafos de los sistemas 3D). */
class ConjuntoRemovidas {
  constructor(m) { this.m = m; }
  has(id) { return this.m._retirada(id); }
  get size() { let n = 0; for (const id of Object.keys(this.m.byId)) if (this.m._retirada(id)) n++; return n; }
  [Symbol.iterator]() { const r = []; for (const id of Object.keys(this.m.byId)) if (this.m._retirada(id)) r.push(id); return r[Symbol.iterator](); }
}

/**
 * Montaje del coche completo: adaptador entre la lógica del juego (Juego) y los sistemas 3D (Parts3D.S).
 * Identificadores con prefijo: 'under:strut_FL', 'wheels:FL:hub', 'engine:block'.
 * Implementa lo que Juego espera de un "montaje": byId, removed, beneath(), effects(), fijarRemovidas().
 */
export class MontajeCarro {
  /** @param {object} P3  instancia de Parts3D (usa P3.S) */
  constructor(P3) {
    this.P3 = P3; this.S = P3.S; this.byId = {}; this.removed = new ConjuntoRemovidas(this); this.restos = {};
    for (const sys of SISTEMAS_CARRO) { const s = this.S[sys]; if (!s || !s.graph) continue; const defs = s.graph.defs; for (const id of Object.keys(defs)) this.byId[`${sys}:${id}`] = { name: defs[id].name || id, after: (defs[id].after || []).map((a) => `${sys}:${a}`), sys, local: id, fija: !!defs[id].fixed }; }
    if (this.S.wheels) for (const c of ESQUINAS) { const defs = this.S.wheels.corners[c].graph.defs; for (const k of Object.keys(defs)) this.byId[`wheels:${c}:${k}`] = { name: `${defs[k].name || k} (${c})`, after: (defs[k].after || []).map((a) => `wheels:${c}:${a}`), sys: 'wheels', corner: c, local: k }; }
    this.byId['engine:block'] = { name: 'Motor LTG 2.0T', after: [], sys: 'engine', local: 'block' };
  }
  _graph(id) { const d = this.byId[id]; if (!d) return null; if (d.sys === 'wheels') return this.S.wheels.corners[d.corner].graph; if (d.sys === 'engine') return null; return this.S[d.sys].graph; }
  _retirada(id) { const g = this._graph(id); return !!g && g.removed.has(this.byId[id].local); }
  /** piezas que van DEBAJO de id (deben estar instaladas para montarlo encima) */
  beneath(id) { const d = this.byId[id], g = this._graph(id); if (!g) return []; return g.beneath(d.local).map((k) => (d.sys === 'wheels' ? `wheels:${d.corner}:${k}` : `${d.sys}:${k}`)); }
  /** ¿se puede montar ya? (sin avisos en pantalla) */
  puedeInstalar(id) { const d = this.byId[id], g = this._graph(id); if (!g || !g.removed.has(d.local)) return false; return g.beneath(d.local).every((k) => !g.removed.has(k)) && (g.defs[d.local].after || []).every((a) => g.removed.has(a)); }
  puedeRetirar(id) { const d = this.byId[id], g = this._graph(id); return !!g && !g.removed.has(d.local) && g.blockers(d.local).length === 0; }
  _ejecutar(id, instalar) {
    const d = this.byId[id], sy = this.S[d.sys]; if (d.sys === 'wheels') { if (instalar) sy.install(d.corner, d.local, 190); else sy.remove(d.corner, d.local); } else if (instalar) sy.install(d.local); else sy.remove(d.local);
    return this._retirada(id) === !instalar;
  }
  /** retira id y, antes, todo lo que lo bloquea (cierre transitivo). Devuelve las piezas retiradas en orden. */
  retirarConCierre(id, orden = []) {
    if (this._retirada(id)) return orden; const d = this.byId[id], g = this._graph(id);
    for (const b of g.blockers(d.local)) this.retirarConCierre(d.sys === 'wheels' ? `wheels:${d.corner}:${b}` : `${d.sys}:${b}`, orden);
    if (!this._ejecutar(id, false)) throw new Error('No se puede preparar el paso: ' + d.name + ' está bloqueada por otra pieza');
    orden.push(id); return orden;
  }
  /** Prepara un paso: retira las piezas clave (y lo que las bloquea). Guarda el resto para reponerlo al cerrar el paso. */
  prepararPaso(paso) {
    const claves = paso.tareas.map((t) => t.pieza), retiradas = [];
    for (const id of claves) if (this.byId[id] && this.byId[id].sys !== 'engine') this.retirarConCierre(id, retiradas);
    this.restos[paso.n] = retiradas.filter((id) => !claves.includes(id)); return retiradas;
  }
  /** Tras restaurar una partida: deja retiradas las piezas clave que todavía faltan por montar en el paso actual (desde la tarea `desde`). */
  reponerPendientes(paso, desde, etapa = 0) {
    const r = []; paso.tareas.forEach((t, i) => { if (i < desde || (i === desde && etapa > 0)) return; const d = this.byId[t.pieza]; if (d && d.sys !== 'engine' && !this._retirada(t.pieza)) this.retirarConCierre(t.pieza, r); });
    return r;
  }
  /** Instala una pieza clave. Lo que va debajo y no es clave se coloca solo; si falta otra clave, devuelve el motivo. */
  instalarClave(id, clavesPendientes) {
    const d = this.byId[id]; if (!d) return { ok: false, reason: 'pieza desconocida' };
    const g = this._graph(id); if (!g) return { ok: true };
    const falta = this.beneath(id).filter((b) => this._retirada(b)), pendientes = falta.filter((b) => clavesPendientes.has(b));
    if (pendientes.length) return { ok: false, reason: 'primero instala: ' + pendientes.map((b) => this.byId[b].name).join(', ') };
    const auto = []; for (const b of falta) { const r = this.instalarClave(b, clavesPendientes); if (!r.ok) return r; auto.push(b); }
    const arriba = (g.defs[d.local].after || []).filter((a) => !g.removed.has(a)); if (arriba.length) return { ok: false, reason: 'primero quita: ' + arriba.map((a) => g.defs[a].name || a).join(', ') };
    if (!this._ejecutar(id, true)) return { ok: false, reason: 'el simulador no pudo montar ' + d.name };
    return { ok: true, auto };
  }
  /** Repone todo lo retirado que todavía falte (lado opuesto, tornillería menor), en un orden válido. Devuelve las piezas repuestas. */
  completarPaso(paso) {
    const hechas = []; let progreso = true;
    while (progreso) { progreso = false; for (const id of [...this.removed]) { if (this.puedeInstalar(id) && this._ejecutar(id, true)) { hechas.push(id); progreso = true; } } }
    return hechas;
  }
  /** Deja instaladas todas las piezas de los sistemas (estado de coche completo). */
  instalarTodo() { let p = true; while (p) { p = false; for (const id of [...this.removed]) if (this.puedeInstalar(id) && this._ejecutar(id, true)) p = true; } return this.removed.size === 0; }
  /** Restaura una lista exacta de piezas retiradas (partida guardada). */
  fijarRemovidas(ids) { this.instalarTodo(); for (const id of ids) if (this.byId[id] && this.byId[id].sys !== 'engine') { try { this.retirarConCierre(id); } catch (e) { /* estado ya consistente */ } } }
  effects() { const ok = this.removed.size === 0; return { canRun: ok, canStart: ok }; }
}

/** ids de las piezas clave del juego, en orden */
export const ORDEN_CARRO = PASOS_CARRO.flatMap((p) => p.tareas.map((t) => t.pieza)).filter((id, i, a) => a.indexOf(id) === i);
