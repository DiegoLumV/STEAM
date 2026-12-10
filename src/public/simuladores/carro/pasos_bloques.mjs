/**
 * pasos_bloques.mjs — Los 42 pasos del juego "Arma tu Camaro desde cero" (logica pura: se prueba en Node).
 *
 * Cada paso agrupa piezas REALES del modelo (por su sistema y su partId) y trae:
 *   nombre · que (que es, en palabras sencillas) · dato (ciencia/ingenieria/matematicas) · pregunta (3 opciones, 1 correcta).
 * El orden es el de una planta armadora: estructura -> tren motriz -> motor -> vano -> frenos y ruedas -> interior ->
 * carroceria -> cristales -> luces. Las cifras vienen del manual del propietario y del catalogo 2017 (ver documentacion).
 */

export const PASOS = [
 {
  "id": "base",
  "nombre": "Subchasis y piso",
  "que": "La base del auto: subchasis delantero y trasero, soportes del motor y protecciones de abajo.",
  "dato": "El chasis reparte los 1,580 kg del auto entre las 4 ruedas: 52 % adelante y 48 % atrás según el catálogo.",
  "pregunta": {
   "texto": "¿Por qué se arma primero el chasis?",
   "opciones": [
    "Porque todo lo demas se sujeta a el",
    "Porque es la pieza más bonita",
    "Porque es la más ligera"
   ],
   "correcta": 0,
   "explicacion": "Es la estructura: motor, suspensión, interior y carrocería se atornillan sobre el."
  }
 },
 {
  "id": "tanque",
  "nombre": "Tanque de combustible",
  "que": "Tanque de 72 L con sus correas de sujeción, debajo del auto.",
  "dato": "Con 72 L y un consumo de 8 L/100 km el auto recorre unos 900 km: distancia = volumen / consumo.",
  "pregunta": {
   "texto": "¿Por qué el tanque va abajo y en medio?",
   "opciones": [
    "Para bajar el centro de gravedad y protegerlo",
    "Para qué se vea desde afuera",
    "Para qué se caliente con el motor"
   ],
   "correcta": 0,
   "explicacion": "Un peso bajo y centrado hace al auto más estable y aleja el combustible de las zonas de choque."
  }
 },
 {
  "id": "susp_del",
  "nombre": "Suspensión delantera",
  "que": "Amortiguadores MacPherson con resorte, brazos inferiores, barra estabilizadora y bieletas.",
  "dato": "El resorte guarda energía (F = k·x) y el amortiguador la disipa como calor para qué el auto no rebote.",
  "pregunta": {
   "texto": "¿Qué hace el amortiguador?",
   "opciones": [
    "Frena el rebote del resorte",
    "Hace girar las ruedas",
    "Enfria el motor"
   ],
   "correcta": 0,
   "explicacion": "Sin amortiguador el resorte seguiria rebotando después de cada bache."
  }
 },
 {
  "id": "susp_tras",
  "nombre": "Suspensión trasera multibrazo",
  "que": "Resortes, amortiguadores y cinco brazos por lado qué guian la rueda trasera.",
  "dato": "Varios brazos permiten controlar por separado el ángulo (camber) y la convergencia de la rueda al subir y bajar.",
  "pregunta": {
   "texto": "¿Para qué sirven tantos brazos en la suspensión trasera?",
   "opciones": [
    "Para guiar la rueda con precision",
    "Para qué pese más",
    "Para guardar herramientas"
   ],
   "correcta": 0,
   "explicacion": "Cada brazo controla un movimiento: así la llanta queda bien apoyada en curvas y baches."
  }
 },
 {
  "id": "direccion",
  "nombre": "Cremallera de dirección",
  "que": "Cremallera con asistencia eléctrica y terminales qué empujan cada rueda delantera.",
  "dato": "Un engrane (piñón) convierte el giro del volante en movimiento recto de la cremallera: movimiento circular -> lineal.",
  "pregunta": {
   "texto": "¿Qué convierte el piñón y la cremallera?",
   "opciones": [
    "Giro en movimiento en linea recta",
    "Gasolina en electricidad",
    "Calor en luz"
   ],
   "correcta": 0,
   "explicacion": "El piñón gira y empuja los dientes de la barra: la barra se desliza y mueve las ruedas."
  }
 },
 {
  "id": "transmision",
  "nombre": "Transmisión automatica 8L45",
  "que": "Caja automatica de 8 velocidades con su travesaño de soporte.",
  "dato": "La 1a tiene relación 4.56:1: el motor da 4.56 vueltas por cada vuelta de la salida, multiplicando la fuerza.",
  "pregunta": {
   "texto": "¿Para qué sirve una marcha corta (1a)?",
   "opciones": [
    "Para tener mucha fuerza al arrancar",
    "Para ir a máxima velocidad",
    "Para gastar menos aceite"
   ],
   "correcta": 0,
   "explicacion": "Una relación grande multiplica el par: más fuerza en la rueda, menos velocidad."
  }
 },
 {
  "id": "cardan",
  "nombre": "Flecha, diferencial y semiejes",
  "que": "Flecha cardán, diferencial trasero con LSD y los dos semiejes con juntas homocinéticas.",
  "dato": "El diferencial deja qué la rueda de afuera gire más rápido qué la de adentro en una curva.",
  "pregunta": {
   "texto": "¿Por qué hace falta un diferencial?",
   "opciones": [
    "Porque en curva las ruedas recorren distancias distintas",
    "Para qué suene más",
    "Para cargar la batería"
   ],
   "correcta": 0,
   "explicacion": "La rueda exterior recorre un círculo más grande; sin diferencial una llanta tendria qué patinar."
  }
 },
 {
  "id": "escape",
  "nombre": "Sistema de escape",
  "que": "Catalizador, protector térmico, tubo intermedio, resonador y dos silenciadores.",
  "dato": "El catalizador convierte gases tóxicos (CO, NOx) en CO2, N2 y agua con metales como platino y paladio.",
  "pregunta": {
   "texto": "¿Qué hace el catalizador?",
   "opciones": [
    "Reduce gases contaminantes",
    "Aumenta la gasolina",
    "Hace más ruido"
   ],
   "correcta": 0,
   "explicacion": "Es un reactor químico: acelera reacciones qué limpian los gases antes de salir."
  }
 },
 {
  "id": "mot_bloque",
  "nombre": "Bloque, cigüeñal y pistones",
  "que": "El corazon del motor LTG 2.0L: bloque de aluminio, cigüeñal y 4 pistones con bielas.",
  "dato": "Cilindrada = 4 · π/4 · 8.6² · 8.6 ≈ 1,998 cm³: por eso se le llama 2.0 litros.",
  "pregunta": {
   "texto": "¿Qué convierte el subir y bajar de los pistones en giro?",
   "opciones": [
    "El cigüeñal",
    "El radiador",
    "El volante"
   ],
   "correcta": 0,
   "explicacion": "Las bielas empujan las manivelas del cigüeñal y lo hacen girar, como pedales de bicicleta."
  }
 },
 {
  "id": "mot_aceite",
  "nombre": "Lubricación",
  "que": "Bomba de aceite, carter, filtro, varilla y tapon de llenado.",
  "dato": "El motor lleva 4.7 L de aceite 5W-30: la película de aceite evita el contacto metal con metal.",
  "pregunta": {
   "texto": "¿Qué pasa si el motor se queda sin aceite?",
   "opciones": [
    "Las piezas rozan, se calientan y se dañan",
    "Va más rápido",
    "No pasa nada"
   ],
   "correcta": 0,
   "explicacion": "Sin la película de aceite la fricción sube muchisimo y el motor se \"desviela\"."
  }
 },
 {
  "id": "mot_culata",
  "nombre": "Culata y distribución",
  "que": "Junta de culata, culata, arboles de levas, fasadores, cadena de distribución y tapas.",
  "dato": "Los arboles de levas abren las válvulas en el momento exacto; la cadena los sincroniza con el cigüeñal (2 vueltas de cigüeñal = 1 de levas).",
  "pregunta": {
   "texto": "¿Qué sella la junta de culata?",
   "opciones": [
    "La compresión y los conductos de agua y aceite",
    "La gasolina del tanque",
    "Las puertas"
   ],
   "correcta": 0,
   "explicacion": "Sella la union bloque-culata: si falla se mezcla agua con aceite o se pierde compresión."
  }
 },
 {
  "id": "mot_admision",
  "nombre": "Admisión de aire",
  "que": "Filtro de aire, sensor MAF, cuerpo de aceleracion y múltiple de admisión.",
  "dato": "El sensor MAF mide cuanto aire entra (gramos por segundo) para qué la computadora inyecte la gasolina justa.",
  "pregunta": {
   "texto": "¿Para qué sirve el filtro de aire?",
   "opciones": [
    "Para qué no entre polvo al motor",
    "Para enfriar la gasolina",
    "Para hacer ruido"
   ],
   "correcta": 0,
   "explicacion": "El polvo rayaria los cilindros; el filtro lo detiene antes de entrar."
  }
 },
 {
  "id": "mot_chispa",
  "nombre": "Inyección y encendido",
  "que": "Riel e inyectores directos, bomba de alta presión, 4 bobinas y 4 bujías.",
  "dato": "La bujía salta una chispa en un espacio de 0.75-0.90 mm (manual) para encender la mezcla.",
  "pregunta": {
   "texto": "¿Qué enciende la mezcla de aire y gasolina?",
   "opciones": [
    "La chispa de la bujía",
    "El radiador",
    "El claxon"
   ],
   "correcta": 0,
   "explicacion": "La bobina eleva el voltaje a miles de voltios y la bujía hace saltar la chispa."
  }
 },
 {
  "id": "mot_turbo",
  "nombre": "Turbo e intercooler",
  "que": "Turbo twin-scroll, wastegate, válvula bypass, intercooler y downpipe.",
  "dato": "Los gases de escape giran una turbina qué mueve un compresor: entra más aire y se puede quemar más combustible.",
  "pregunta": {
   "texto": "¿Con qué energía gira el turbo?",
   "opciones": [
    "Con los gases de escape",
    "Con la batería",
    "Con el viento de afuera"
   ],
   "correcta": 0,
   "explicacion": "Aprovecha energía qué de otro modo se iria por el escape."
  }
 },
 {
  "id": "mot_accesorios",
  "nombre": "Accesorios del motor",
  "que": "Alternador, compresor de A/C, bomba de agua, banda, termostato, marcha y cubierta.",
  "dato": "Una sola banda mueve varios accesorios; una polea chica gira más rápido: rpm2 = rpm1 · D1 / D2.",
  "pregunta": {
   "texto": "¿Qué carga la batería con el motor encendido?",
   "opciones": [
    "El alternador",
    "El termostato",
    "La marcha"
   ],
   "correcta": 0,
   "explicacion": "El alternador convierte el giro del motor en electricidad (inducción electromagnética)."
  }
 },
 {
  "id": "vano",
  "nombre": "Estructura del vano motor",
  "que": "Soporte del radiador, viga de impacto, absorbedores, torres, cortafuego y cerrojo del cofre.",
  "dato": "Los absorbedores de impacto se aplastan a proposito en un choque para qué la cabina no reciba toda la energía.",
  "pregunta": {
   "texto": "¿Por qué algunas piezas estan hechas para aplastarse?",
   "opciones": [
    "Para absorber energía en un choque",
    "Porque son baratas",
    "Para pesar menos"
   ],
   "correcta": 0,
   "explicacion": "Al deformarse consumen energía y alargan el tiempo del choque: menos fuerza sobre los pasajeros."
  }
 },
 {
  "id": "enfriamiento",
  "nombre": "Enfriamiento y aire acondicionado",
  "que": "Radiador, condensador, ventilador y mangueras.",
  "dato": "El refrigerante saca calor del motor y el radiador lo pasa al aire; el motor trabaja mejor entre 90 y 105 °C.",
  "pregunta": {
   "texto": "¿Qué hace el radiador?",
   "opciones": [
    "Pasa el calor del refrigerante al aire",
    "Calienta la gasolina",
    "Mueve las ruedas"
   ],
   "correcta": 0,
   "explicacion": "El aire qué pasa entre sus aletas se lleva el calor por convección."
  }
 },
 {
  "id": "frenos_hid",
  "nombre": "Frenos hidráulicos y ABS",
  "que": "Servofreno, cilindro maestro, deposito de liquido, módulo ABS y lineas de freno.",
  "dato": "Pascal: la presión en un liquido se transmite igual en todas direcciones; un pie pequeño mueve 4 calipers.",
  "pregunta": {
   "texto": "¿Qué hace el ABS?",
   "opciones": [
    "Evita qué las ruedas se bloqueen al frenar",
    "Prende las luces",
    "Infla las llantas"
   ],
   "correcta": 0,
   "explicacion": "Suelta y vuelve a aplicar la presión muchas veces por segundo para no perder el control."
  }
 },
 {
  "id": "bateria",
  "nombre": "Batería",
  "que": "Batería AGM de 12 V, bandeja, abrazadera y cables positivo y negativo.",
  "dato": "Energía = voltaje · carga: 12 V · 70 Ah ≈ 840 Wh. Pedir mucha corriente junta la agota más rápido (Peukert).",
  "pregunta": {
   "texto": "¿Qué cable se conecta primero al instalar la batería?",
   "opciones": [
    "El positivo (+)",
    "El negativo (-)",
    "Da igual"
   ],
   "correcta": 0,
   "explicacion": "Se conecta primero el positivo y al final el negativo, para evitar chispas si la llave toca el chasis."
  }
 },
 {
  "id": "electrico",
  "nombre": "Computadora y arneses",
  "que": "Módulo ECM, centro eléctrico con fusibles y relevadores, y todos los arneses.",
  "dato": "Un fusible es un hilo qué se funde si pasa demasiada corriente: protege los cables de incendiarse.",
  "pregunta": {
   "texto": "¿Para qué sirve un fusible?",
   "opciones": [
    "Para proteger el circuito de una corriente excesiva",
    "Para hacer luz",
    "Para guardar datos"
   ],
   "correcta": 0,
   "explicacion": "Si hay un corto, el fusible se rompe primero y corta la corriente."
  }
 },
 {
  "id": "freno_DI",
  "nombre": "Freno delantero izquierdo",
  "que": "Nudillo, maza, disco ventilado, soporte, caliper y balatas de esta esquina.",
  "dato": "Adelante el disco mide 321 mm y el caliper tiene 4 pistones: los frenos delanteros hacen la mayor parte del trabajo porque al frenar el peso se va hacia adelante.",
  "pregunta": {
   "texto": "¿Qué convierte la energía del movimiento en calor al frenar?",
   "opciones": [
    "La fricción entre balatas y disco",
    "El aire de la llanta",
    "La batería"
   ],
   "correcta": 0,
   "explicacion": "Las balatas aprietan el disco; la fricción transforma la energía cinética (1/2·m·v²) en calor. Por eso los discos son ventilados."
  }
 },
 {
  "id": "rueda_DI",
  "nombre": "Rueda delantera izquierda",
  "que": "Rin de aluminio 18x8.5 con llanta 245/50R18, válvula de presión (TPMS) y 5 tuercas M14x1.5.",
  "dato": "El manual 2017 pide apretar las tuercas a 190 N·m en cruz (estrella), nunca en círculo, para qué el rin asiente parejo.",
  "pregunta": {
   "texto": "¿En qué orden se aprietan las 5 tuercas de una rueda?",
   "opciones": [
    "En cruz (estrella)",
    "En círculo, una tras otra",
    "Solo las de arriba"
   ],
   "correcta": 0,
   "explicacion": "Apretar en estrella reparte la fuerza y evita qué el rin quede chueco contra la maza."
  }
 },
 {
  "id": "freno_DD",
  "nombre": "Freno delantero derecho",
  "que": "Nudillo, maza, disco ventilado, soporte, caliper y balatas de esta esquina.",
  "dato": "Adelante el disco mide 321 mm y el caliper tiene 4 pistones: los frenos delanteros hacen la mayor parte del trabajo porque al frenar el peso se va hacia adelante.",
  "pregunta": {
   "texto": "¿Qué convierte la energía del movimiento en calor al frenar?",
   "opciones": [
    "La fricción entre balatas y disco",
    "El aire de la llanta",
    "La batería"
   ],
   "correcta": 0,
   "explicacion": "Las balatas aprietan el disco; la fricción transforma la energía cinética (1/2·m·v²) en calor. Por eso los discos son ventilados."
  }
 },
 {
  "id": "rueda_DD",
  "nombre": "Rueda delantera derecha",
  "que": "Rin de aluminio 18x8.5 con llanta 245/50R18, válvula de presión (TPMS) y 5 tuercas M14x1.5.",
  "dato": "El manual 2017 pide apretar las tuercas a 190 N·m en cruz (estrella), nunca en círculo, para qué el rin asiente parejo.",
  "pregunta": {
   "texto": "¿En qué orden se aprietan las 5 tuercas de una rueda?",
   "opciones": [
    "En cruz (estrella)",
    "En círculo, una tras otra",
    "Solo las de arriba"
   ],
   "correcta": 0,
   "explicacion": "Apretar en estrella reparte la fuerza y evita qué el rin quede chueco contra la maza."
  }
 },
 {
  "id": "freno_TI",
  "nombre": "Freno trasero izquierdo",
  "que": "Nudillo, maza, disco ventilado, soporte, caliper y balatas de esta esquina.",
  "dato": "Atras el disco mide 315 mm con caliper flotante de un piston: frena menos qué adelante porque al frenar el eje trasero se aligera.",
  "pregunta": {
   "texto": "¿Qué convierte la energía del movimiento en calor al frenar?",
   "opciones": [
    "La fricción entre balatas y disco",
    "El aire de la llanta",
    "La batería"
   ],
   "correcta": 0,
   "explicacion": "Las balatas aprietan el disco; la fricción transforma la energía cinética (1/2·m·v²) en calor. Por eso los discos son ventilados."
  }
 },
 {
  "id": "rueda_TI",
  "nombre": "Rueda trasera izquierda",
  "que": "Rin de aluminio 18x8.5 con llanta 245/50R18, válvula de presión (TPMS) y 5 tuercas M14x1.5.",
  "dato": "El manual 2017 pide apretar las tuercas a 190 N·m en cruz (estrella), nunca en círculo, para qué el rin asiente parejo.",
  "pregunta": {
   "texto": "¿En qué orden se aprietan las 5 tuercas de una rueda?",
   "opciones": [
    "En cruz (estrella)",
    "En círculo, una tras otra",
    "Solo las de arriba"
   ],
   "correcta": 0,
   "explicacion": "Apretar en estrella reparte la fuerza y evita qué el rin quede chueco contra la maza."
  }
 },
 {
  "id": "freno_TD",
  "nombre": "Freno trasero derecho",
  "que": "Nudillo, maza, disco ventilado, soporte, caliper y balatas de esta esquina.",
  "dato": "Atras el disco mide 315 mm con caliper flotante de un piston: frena menos qué adelante porque al frenar el eje trasero se aligera.",
  "pregunta": {
   "texto": "¿Qué convierte la energía del movimiento en calor al frenar?",
   "opciones": [
    "La fricción entre balatas y disco",
    "El aire de la llanta",
    "La batería"
   ],
   "correcta": 0,
   "explicacion": "Las balatas aprietan el disco; la fricción transforma la energía cinética (1/2·m·v²) en calor. Por eso los discos son ventilados."
  }
 },
 {
  "id": "rueda_TD",
  "nombre": "Rueda trasera derecha",
  "que": "Rin de aluminio 18x8.5 con llanta 245/50R18, válvula de presión (TPMS) y 5 tuercas M14x1.5.",
  "dato": "El manual 2017 pide apretar las tuercas a 190 N·m en cruz (estrella), nunca en círculo, para qué el rin asiente parejo.",
  "pregunta": {
   "texto": "¿En qué orden se aprietan las 5 tuercas de una rueda?",
   "opciones": [
    "En cruz (estrella)",
    "En círculo, una tras otra",
    "Solo las de arriba"
   ],
   "correcta": 0,
   "explicacion": "Apretar en estrella reparte la fuerza y evita qué el rin quede chueco contra la maza."
  }
 },
 {
  "id": "consola",
  "nombre": "Pedales, palanca y consola",
  "que": "Acelerador, freno, descansapie, palanca de cambios, freno de estacionamiento y consola.",
  "dato": "El pedal de freno es una palanca: una fuerza pequeña lejos del pivote se convierte en una fuerza grande cerca de el.",
  "pregunta": {
   "texto": "¿Con qué pie se usan acelerador y freno en un automatico?",
   "opciones": [
    "Con el derecho",
    "Con el izquierdo",
    "Con los dos a la vez"
   ],
   "correcta": 0,
   "explicacion": "Un solo pie evita pisar ambos pedales al mismo tiempo."
  }
 },
 {
  "id": "tablero",
  "nombre": "Tablero y pantalla",
  "que": "Instrumentos, pantalla MyLink, rejillas de aire, botones y espejo retrovisor.",
  "dato": "El tablero (DIC) muestra datos de sensores en tiempo real: velocidad, rpm, temperatura y avisos.",
  "pregunta": {
   "texto": "¿Para qué sirve el tacometro?",
   "opciones": [
    "Para ver las revoluciones del motor",
    "Para ver la gasolina",
    "Para ver la hora"
   ],
   "correcta": 0,
   "explicacion": "Indica las rpm: ayuda a no forzar el motor."
  }
 },
 {
  "id": "columna",
  "nombre": "Columna de dirección",
  "que": "Ejes, juntas cardánicas y soporte qué unen el volante con la cremallera.",
  "dato": "La columna es colapsable: en un choque se acorta para no empujar el volante hacia el conductor.",
  "pregunta": {
   "texto": "¿Por qué la columna tiene juntas cardánicas?",
   "opciones": [
    "Para transmitir el giro aunque cambie el ángulo",
    "Para hacer ruido",
    "Para enfriar"
   ],
   "correcta": 0,
   "explicacion": "Las juntas permiten qué el eje doble y siga girando."
  }
 },
 {
  "id": "volante",
  "nombre": "Volante y palancas",
  "que": "Volante multifuncion con bolsa de aire, palancas de luces y limpiadores, y paletas de cambio.",
  "dato": "La bolsa de aire se infla en unos 30 milisegundos para frenar la cabeza suavemente.",
  "pregunta": {
   "texto": "¿Qué hay dentro del centro del volante?",
   "opciones": [
    "La bolsa de aire",
    "La batería",
    "El radiador"
   ],
   "correcta": 0,
   "explicacion": "El centro del volante guarda la bolsa de aire del conductor."
  }
 },
 {
  "id": "asientos",
  "nombre": "Asientos y cabeceras",
  "que": "Asientos del conductor y copiloto con rieles, ajustes y cabeceras.",
  "dato": "La cabecera evita el \"latigazo\": en un golpe por detras sostiene la cabeza para qué no se vaya hacia atrás.",
  "pregunta": {
   "texto": "¿A qué altura debe ir la cabecera?",
   "opciones": [
    "A la altura de la cabeza",
    "En la cintura",
    "Quitada"
   ],
   "correcta": 0,
   "explicacion": "Bien ajustada, la cabecera protege el cuello."
  }
 },
 {
  "id": "cinturones",
  "nombre": "Cinturones de seguridad",
  "que": "Cinturones de 3 puntos con argollas y retractores con pretensor.",
  "dato": "Inercia (1a ley de Newton): en un frenon el cuerpo sigue avanzando; el cinturon aplica la fuerza para detenerlo.",
  "pregunta": {
   "texto": "¿Qué ley de Newton explica por qué usar cinturon?",
   "opciones": [
    "La 1a ley (inercia)",
    "Ninguna",
    "La ley de Ohm"
   ],
   "correcta": 0,
   "explicacion": "Un cuerpo en movimiento sigue en movimiento si nada lo detiene: el cinturon lo detiene."
  }
 },
 {
  "id": "carroceria",
  "nombre": "Carrocería monocasco",
  "que": "La \"piel\" estructural del auto: cubre y protege a los pasajeros.",
  "dato": "En un monocasco la carrocería también es estructura: es más ligera y rígida qué un chasis separado.",
  "pregunta": {
   "texto": "¿Qué ventaja tiene un monocasco?",
   "opciones": [
    "Es más ligero y rígido",
    "Es más pesado",
    "No tiene ventajas"
   ],
   "correcta": 0,
   "explicacion": "La misma lámina forma la estructura y la carrocería, ahorrando peso."
  }
 },
 {
  "id": "zaga",
  "nombre": "Cajuela y zaga",
  "que": "Piso de cajuela, mamparo, panel de cola, viga trasera, absorbedores y arnés trasero.",
  "dato": "La viga trasera y sus absorbedores protegen en un choque por detras, igual qué los delanteros.",
  "pregunta": {
   "texto": "¿Qué trae el Camaro en vez de llanta de refaccion?",
   "opciones": [
    "Un kit inflador y sellador",
    "Otra rueda completa",
    "Nada"
   ],
   "correcta": 0,
   "explicacion": "El 1LS trae un kit para sellar y reinflar una llanta ponchada."
  }
 },
 {
  "id": "puertas",
  "nombre": "Puertas",
  "que": "Puertas con bisagras, limitadores, fuelles del arnés y botoneras.",
  "dato": "Momento = fuerza · distancia: empujar la puerta lejos de la bisagra cuesta menos esfuerzo.",
  "pregunta": {
   "texto": "¿Donde cuesta menos empujar una puerta?",
   "opciones": [
    "Lejos de la bisagra",
    "Junto a la bisagra",
    "Es igual"
   ],
   "correcta": 0,
   "explicacion": "A mayor distancia del eje, menos fuerza se necesita para el mismo giro."
  }
 },
 {
  "id": "cofre",
  "nombre": "Cofre y fascia delantera",
  "que": "Cofre con bisagras y amortiguadores de gas, fascia y rejillas.",
  "dato": "Las rejillas dejan pasar aire al radiador; la forma de la fascia ayuda a cortar el aire.",
  "pregunta": {
   "texto": "¿Qué sostiene el cofre abierto?",
   "opciones": [
    "Los amortiguadores de gas",
    "Un cable",
    "Nada"
   ],
   "correcta": 0,
   "explicacion": "El gas comprimido empuja y mantiene el cofre arriba."
  }
 },
 {
  "id": "cajuela",
  "nombre": "Tapa de cajuela, defensa y alerón",
  "que": "Tapa con bisagras, defensa trasera, difusor, portaplacas y alerón.",
  "dato": "El alerón desvia el aire hacia arriba y, por la 3a ley de Newton, el aire empuja el auto hacia abajo (más agarre).",
  "pregunta": {
   "texto": "¿Para qué sirve el alerón?",
   "opciones": [
    "Para dar carga hacia abajo y agarre",
    "Para levantar el auto",
    "Solo de adorno"
   ],
   "correcta": 0,
   "explicacion": "Al desviar el aire hacia arriba, genera una fuerza hacia abajo."
  }
 },
 {
  "id": "cristales",
  "nombre": "Cristales",
  "que": "Parabrisas, medallón y cristales de las puertas.",
  "dato": "El parabrisas es laminado: dos vidrios con una película plástica; si se rompe, los pedazos se quedan pegados.",
  "pregunta": {
   "texto": "¿Por qué el parabrisas no se desbarata al romperse?",
   "opciones": [
    "Tiene una película plástica en medio",
    "Es de plástico",
    "Esta pintado"
   ],
   "correcta": 0,
   "explicacion": "La capa intermedia mantiene unidos los pedazos."
  }
 },
 {
  "id": "faros",
  "nombre": "Faros delanteros",
  "que": "Carcasas, reflectores, proyectores, focos de luz baja y alta, direccionales y lentes.",
  "dato": "El reflector es un espejo parabólico: manda los rayos del foco en un haz paralelo hacia el camino.",
  "pregunta": {
   "texto": "¿Qué forma tiene el espejo de un faro?",
   "opciones": [
    "Parabólica",
    "Cuadrada",
    "Plana"
   ],
   "correcta": 0,
   "explicacion": "La parábola refleja la luz del foco en rayos paralelos."
  }
 },
 {
  "id": "calaveras",
  "nombre": "Calaveras traseras",
  "que": "Carcasas, focos de freno, posición y reversa, conectores y lentes.",
  "dato": "El rojo de freno se distingue a gran distancia; la luz blanca de reversa avisa qué el auto va hacia atrás.",
  "pregunta": {
   "texto": "¿De qué color es la luz de reversa?",
   "opciones": [
    "Blanca",
    "Roja",
    "Verde"
   ],
   "correcta": 0,
   "explicacion": "Blanca, para iluminar atrás y avisar a los demas."
  }
 }
];
export const TOTAL_PASOS = PASOS.length;
export const PUNTOS = { colocarTu: 50, colocarAyuda: 25, acierto: 100 };
export const PUNTAJE_MAXIMO = TOTAL_PASOS * (PUNTOS.colocarTu + PUNTOS.acierto);

const ESQ = { FL: 'DI', FR: 'DD', RL: 'TI', RR: 'TD' };
const empieza = (pid, ...pre) => pre.some((p) => pid === p || pid.startsWith(p));
/** Decide a que paso pertenece una malla visible del auto (u = userData, centro = centro en el mundo). */
export function pasoDe(u = {}, nombre = '', centro = { x: 0, z: 0 }) {
  const sys = u.system, pid = String(u.partId || ''), g = u.group, es = String(u.nameEs || ''), n = String(u.nameEn || nombre || '').toLowerCase();
  if (u.parts3d) {
    if (sys === 'under') {
      if (empieza(pid, 'fuel_tank', 'tank_strap')) return 'tanque';
      if (empieza(pid, 'strut_F', 'lca_F', 'endlink_', 'sway_F')) return 'susp_del';
      if (empieza(pid, 'shock_R', 'spring_R', 'lfl_', 'lrl_', 'ucl_', 'tol_', 'trl_')) return 'susp_tras';
      if (empieza(pid, 'rack', 'tierod_')) return 'direccion';
      if (empieza(pid, 'trans')) return 'transmision';
      if (empieza(pid, 'driveshaft', 'diff', 'axle_')) return 'cardan';
      if (empieza(pid, 'exh_')) return 'escape';
      return 'base';
    }
    if (sys === 'engine') {
      if (['block', 'crankshaft', 'pistons_rods'].includes(pid)) return 'mot_bloque';
      if (empieza(pid, 'oil_', 'dipstick')) return 'mot_aceite';
      if (['head_gasket', 'cylinder_head', 'camshafts', 'cam_phasers', 'timing_chain', 'timing_chain_cover', 'valve_cover', 'vacuum_pump'].includes(pid)) return 'mot_culata';
      if (['air_filter', 'maf', 'throttle_body', 'intake_manifold'].includes(pid)) return 'mot_admision';
      if (['fuel_rail_injectors', 'hp_fuel_pump', 'ignition_coils', 'spark_plugs'].includes(pid)) return 'mot_chispa';
      if (['turbo', 'wastegate_actuator', 'bypass_valve', 'intercooler_core', 'intercooler_piping', 'exhaust_downpipe'].includes(pid)) return 'mot_turbo';
      return 'mot_accesorios';
    }
    if (sys === 'bay') {
      if (['radiator', 'condenser', 'heater_hoses', 'ac_lines'].includes(pid) || empieza(pid, 'fan')) return 'enfriamiento';
      if (['brake_booster', 'master_cyl', 'mc_reservoir', 'abs_hcu', 'brake_lines'].includes(pid)) return 'frenos_hid';
      return 'vano';
    }
    if (sys === 'elec') return empieza(pid, 'battery', 'batt_', 'cable_') ? 'bateria' : 'electrico';
    if (sys === 'wheels') { const c = ESQ[pid.slice(0, 2)] || (centro.z > 0 ? 'D' : 'T') + (centro.x > 0 ? 'I' : 'D'); return (empieza(pid.slice(3), 'wheel', 'nut') ? 'rueda_' : 'freno_') + c; }
    if (sys === 'interior') {
      if (empieza(pid, 'pedal_', 'shifter', 'epb', 'drive_knob', 'console_plate', 'cupholders')) return 'consola';
      if (empieza(pid, 'steering_wheel', 'stalk_', 'paddle_')) return 'volante';
      if (empieza(pid, 'seat_', 'headrest_')) return 'asientos';
      if (empieza(pid, 'door_sw_')) return 'puertas';
      return 'tablero';
    }
    if (sys === 'cabin') return empieza(pid, 'belt_', 'dring_', 'retractor_') ? 'cinturones' : 'columna';
    if (sys === 'hinges') return pid.includes('door') ? 'puertas' : pid.includes('hood') ? 'cofre' : 'cajuela';
    if (sys === 'rear') return 'zaga';
    if (sys === 'lamps') return pid.startsWith('tl_') ? 'calaveras' : 'faros';
    return 'carroceria';
  }
  if (g === 'Glass' || n.includes('glass')) return 'cristales';
  if (g === 'Lights') return 'calaveras';
  if (g === 'Interior') return 'volante';
  if (g === 'Wheels' || u.wheelRole) return 'rueda_' + (centro.z > 0 ? 'D' : 'T') + (centro.x > 0 ? 'I' : 'D');
  if (g === 'Panels') {
    if (u.hingeRole === 'doorL' || u.hingeRole === 'doorR') return 'puertas';
    if (/cofre|fascia|rejillas/i.test(es)) return 'cofre';
    return 'cajuela';
  }
  if (n.includes('chassis_underside') || n.includes('chassis_details') || /bastidor|componentes mecanicos/i.test(es)) return 'base';
  return 'carroceria';
}
