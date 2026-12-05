/**
 * Contenido de la sección «Aprender». Texto sin cálculos: los ejemplos
 * interactivos están en screens/Learn.tsx.
 */
import type { LearnTopicId } from '../../domain/learn/topics';
import type { IconName } from '../../ui/icons';

export interface Lesson {
  topic: LearnTopicId;
  icon: IconName;
  title: string;
  question: string;
  explanation: string;
  example: string;
}

export const LESSONS: Lesson[] = [
  {
    topic: 'etiquetas',
    icon: 'doc',
    title: "Consumo por año, por mes y por día",
    question: "¿Cómo paso de kWh por año a kWh por mes o por día?",
    explanation: "Muchas etiquetas dan el consumo de un año. Para pasarlo a un mes, divide entre 12; para pasarlo a un día, divide entre 365. Al revés, multiplica: un día por 365 es un año. Esta calculadora usa 30,4 días por mes (365 ÷ 12). Si quieres Wh, multiplica los kWh por 1.000.",
    example: "Una nevera de 365 kWh al año gasta 1 kWh al día (365 ÷ 365) y unos 30,4 kWh al mes. Si en tu factura un equipo gasta 60 kWh al mes, son casi 2 kWh al día (60 ÷ 30,4) y 720 kWh al año (60 × 12).",
  },
  {
    topic: 'etiquetas',
    icon: 'bolt',
    title: "De kWh a vatios",
    question: "¿Cómo sé cuántos vatios son el consumo de la etiqueta?",
    explanation: "El consumo de la etiqueta es energía (kWh) y los vatios son potencia. Primero pasa el consumo a Wh al día. Después divide entre las horas que el equipo funciona de verdad cada día: sale la potencia media mientras está encendido. Si el equipo no gasta siempre lo mismo (como una nevera), la potencia mientras funciona es mayor.",
    example: "Un televisor de 146 kWh al año gasta 0,4 kWh al día (146 ÷ 365), es decir, 400 Wh. Si se ve 5 horas al día, son 80 W (400 ÷ 5). Con 8 horas de uso serían 50 W.",
  },
  {
    topic: 'etiquetas',
    icon: 'washer',
    title: "Consumo por ciclo o por hora",
    question: "¿Y si la etiqueta dice kWh por ciclo, por hora o por 100 ciclos?",
    explanation: "Algunos equipos dan el consumo de cada uso: por ciclo de lavado, por hora de funcionamiento o por 100 ciclos (en ese caso divide entre 100 primero). Multiplica por cuántos usos haces: ciclos por semana × 52 para el año, u horas al día para el día. Después conviértelo como en las otras lecciones.",
    example: "Una lavadora que gasta 0,8 kWh por ciclo y se usa 3 veces por semana gasta 2,4 kWh por semana y unos 125 kWh al año (2,4 × 52). Un aire que gasta 1,2 kWh por hora y funciona 8 horas gasta 9,6 kWh al día.",
  },
  {
    topic: 'etiquetas',
    icon: 'plug',
    title: "Voltios × amperios = vatios",
    question: "¿Dónde veo la potencia de un equipo y cómo la mido?",
    explanation: "Busca la placa técnica o la etiqueta del equipo: la potencia puede venir en W o kW, o como voltios y amperios (V × A). En ese caso multiplica: W ≈ V × A. Es la potencia nominal o máxima, y en equipos con motor (nevera, bomba, aire) el consumo real suele ser algo menor. Para medirla, enchufa el equipo a un vatímetro y anota el valor mientras trabaja; repite la medida si tiene arranque o ciclos. Si además conoces el consumo anual o mensual, úsalo: describe mejor lo que gasta en tu casa.",
    example: "Una placa con 220 V y 5 A indica hasta 1.100 W (220 × 5). Otra con 110 V y 10 A también indica 1.100 W, aunque trabaje a otro voltaje. Un vatímetro puede marcar menos en reposo y un valor mayor justo al arrancar.",
  },
  {
    topic: 'etiquetas',
    icon: 'ac',
    title: "BTU/h en el aire acondicionado",
    question: "¿Cuántos vatios gasta un aire de 12.000 BTU/h?",
    explanation: "Los BTU/h miden cuánto calor saca el aire, no cuánta electricidad gasta. Divide los BTU/h entre su eficiencia (EER, en BTU/h por cada vatio) para estimar los vatios eléctricos. Un aire convencional suele estar cerca de EER 10; uno inverter es más eficiente. Si la placa da los vatios, mejor usar esa cifra.",
    example: "Un aire convencional de 12.000 BTU/h con EER 10 gasta unos 1.200 W (12.000 ÷ 10). Uno inverter del mismo tamaño con EER 16 gasta unos 750 W (12.000 ÷ 16).",
  },
  {
    topic: 'etiquetas',
    icon: 'info',
    title: "La etiqueta no es tu consumo real",
    question: "¿Por qué el consumo de la etiqueta puede no coincidir con el de mi casa?",
    explanation: "La etiqueta mide el equipo en condiciones de prueba: una temperatura, un uso y una carga estándar. En tu casa influyen el calor, cuántas veces abres la nevera o cuántas horas lo usas. Toma la etiqueta como punto de partida, revisa las horas de uso y compara con tu contador o tu factura si puedes.",
    example: "Una nevera que en la etiqueta gasta 300 kWh al año puede gastar más en una cocina muy caliente. Si el total que calcula la app no se parece a tu factura, revisa primero las horas de uso de los equipos más grandes.",
  },
  {
    topic: 'basico',
    icon: 'bolt',
    title: "Potencia (W y kW)",
    question: "¿Cuánta electricidad necesita un equipo en este momento?",
    explanation: "Imagina un grifo. Los vatios (W) indican la rapidez con la que un equipo usa energía, como la cantidad de agua que sale cada segundo. 1 kW son 1.000 W. La potencia de la etiqueta suele ser nominal o máxima; algunos equipos consumen menos mientras funcionan.",
    example: "Un bombillo de 10 W, un ventilador de 50 W y una olla de 1.000 W, encendidos juntos a esas potencias, necesitan 1.060 W. La olla requiere tanta potencia como 100 bombillos de 10 W.",
  },
  {
    topic: 'basico',
    icon: 'battery',
    title: "Energía (Wh y kWh)",
    question: "¿Cuánta electricidad se gasta o se guarda?",
    explanation: "Los vatios-hora (Wh) cuentan la energía acumulada durante un tiempo. Son como los litros de agua recogidos en un cubo. Multiplica los vatios por las horas de funcionamiento a esa potencia. 1.000 Wh = 1 kWh. Los kWh también son la unidad que aparece en el contador eléctrico.",
    example: "Un ventilador de 50 W durante 10 horas gasta 500 Wh (0,5 kWh). Una olla de 1.000 W que calienta durante 6 minutos gasta 100 Wh. No es lo mismo consumir 1.000 W que gastar 1.000 Wh.",
  },
  {
    topic: 'sistema',
    icon: 'battery',
    title: "Batería: capacidad en Wh",
    question: "¿Qué significa que una batería tenga 5.120 Wh?",
    explanation: "La batería es como un tanque de agua. Sus Wh indican cuánta energía puede almacenar nominalmente cuando está cargada. Una batería de 5.120 Wh (5,12 kWh) almacena el doble que una de 2.560 Wh. Los Wh no indican cuánta potencia puede entregar de golpe: eso depende de su corriente máxima y su BMS.",
    example: "Una batería de 5.120 Wh podría alimentar 100 W durante 51,2 horas en un mundo ideal. Si reservas el 20% y el inversor aprovecha el 90%, quedan unos 3.686 Wh para equipos de corriente alterna: unas 36,9 horas a 100 W, sin contar el consumo propio del inversor.",
  },
  {
    topic: 'sistema',
    icon: 'plug',
    title: "Inversor: potencia en kW",
    question: "¿Qué significa que un inversor sea de 5 kW?",
    explanation: "El inversor convierte la corriente continua (DC) de la batería, por ejemplo 12 V, 24 V o 48 V, en corriente alterna (AC), como la de los enchufes de casa. Según el modelo, su salida puede ser 110/120 V, 220/240 V u otra configuración. Un inversor de 5 kW de potencia continua puede entregar hasta 5.000 W en total a los equipos que funcionan simultáneamente, dentro de sus demás límites. No almacena energía y no significa que consuma siempre 5.000 W.",
    example: "Una olla de 1.000 W, una hornilla de 1.500 W y un aire acondicionado de 1.200 W suman 3.700 W: caben nominalmente en un inversor de 5 kW, si se respetan sus límites y picos. Una batería de 5 kWh alimentando 5 kW duraría una hora ideal, menos en realidad. El inversor también debe ser compatible con el voltaje y corriente de la batería.",
  },
  {
    topic: 'basico',
    icon: 'plug',
    title: "Voltios (V): el voltaje",
    question: "¿Por qué hay baterías de 12, 24 y 48 V?",
    explanation: "El voltaje se parece a la presión del agua. No indica por sí solo cuánta energía guarda una batería. Los sistemas de mayor voltaje pueden entregar la misma potencia con menos corriente. Un equipo diseñado para 12 V no debe conectarse a 48 V.",
    example: "Una batería LiFePO₄ llamada de 48 V suele tener 51,2 V nominales. Un inversor para baterías de 48 V debe aceptar su rango real de tensión. Su salida AC debe coincidir con los equipos: en Cuba existen equipos de 110/120 V y de 220/240 V.",
  },
  {
    topic: 'basico',
    icon: 'bolt',
    title: "Amperios (A): la corriente",
    question: "¿Cuánta electricidad circula?",
    explanation: "Si el voltaje se parece a la presión del agua, los amperios se parecen al caudal. En corriente continua, potencia = voltaje × corriente. A mayor corriente, más exigencia para cables, conexiones y batería.",
    example: "Para entregar 1.200 W ideales desde una batería de 12 V hacen falta 100 A; desde 24 V, 50 A; desde 48 V, 25 A. En la realidad hacen falta algo más por las pérdidas.",
  },
  {
    topic: 'basico',
    icon: 'battery',
    title: "Amperios-hora (Ah)",
    question: "¿Por qué 100 Ah no siempre significa lo mismo?",
    explanation: "Los Ah describen la cantidad de carga eléctrica que puede entregar una batería. Para conocer su energía nominal aproximada debes multiplicarlos por sus voltios nominales: Wh = V × Ah. No compares baterías de distintos voltajes solo por sus Ah.",
    example: "100 Ah a 12,8 V = 1.280 Wh; 100 Ah a 25,6 V = 2.560 Wh; 100 Ah a 51,2 V = 5.120 Wh. Las tres dicen 100 Ah, pero la última almacena cuatro veces más energía que la primera.",
  },
  {
    topic: 'sistema',
    icon: 'sun',
    title: "Paneles solares: potencia en W",
    question: "¿Qué significa que un panel sea de 550 W?",
    explanation: "Los paneles convierten la luz del sol en electricidad. Su potencia anunciada se mide en condiciones de prueba: no es una producción garantizada todo el día. Cambia con la hora, nubes, sombra, temperatura y orientación. De noche no producen.",
    example: "Dos paneles de 550 W suman 1.100 W nominales. Con 4 horas solares pico y un rendimiento global supuesto del 75%, producirían alrededor de 3,3 kWh en ese día. Es energía estimada, no cuatro horas exactas de sol a plena potencia.",
  },
  {
    topic: 'sistema',
    icon: 'sun',
    title: "Controlador solar (MPPT)",
    question: "¿Cómo se aprovecha mejor el sol?",
    explanation: "El MPPT ayuda a que los paneles trabajen en un punto donde produzcan la mayor potencia posible y adapta su energía al sistema de carga. Puede estar integrado en un inversor híbrido o ser un equipo separado.",
    example: "No basta con que los vatios de los paneles coincidan: también hay que comprobar la tensión máxima de entrada, el rango MPPT y la corriente admisible. Un instalador debe verificar las combinaciones.",
  },
  {
    topic: 'sistema',
    icon: 'battery',
    title: "BMS: protección de la batería",
    question: "¿Por qué puede apagarse una batería que aún tiene carga?",
    explanation: "El BMS vigila las celdas de muchas baterías de litio: sus voltajes, corriente y temperatura. Puede interrumpir la carga o descarga si detecta una condición fuera de límites. Una batería llena no necesariamente puede entregar cualquier potencia.",
    example: "Una batería de 51,2 V con un límite continuo de descarga de 100 A puede entregar aproximadamente 5.120 W DC a su tensión nominal. Un inversor de 5.000 W AC podría pedir más debido a sus pérdidas. Hay que revisar los límites de ambos.",
  },
  {
    topic: 'uso',
    icon: 'clock',
    title: "Autonomía y reserva",
    question: "¿Cuántas horas puedo estar sin corriente?",
    explanation: "Divide la energía útil que puede entregar tu batería a los equipos entre la potencia media que gastan. Reserva una parte de la batería según sus especificaciones y considera las pérdidas del inversor. Si hay sol o corriente durante el apagón, la autonomía puede aumentar.",
    example: "Con 1.000 Wh realmente disponibles para tus equipos, dos ventiladores de 50 W duran aproximadamente 10 horas; cuatro durarían 5 horas. La duración real cambia con los equipos, la temperatura y las pérdidas.",
  },
  {
    topic: 'uso',
    icon: 'bolt',
    title: "Pico de arranque",
    question: "¿Por qué una nevera puede apagar el inversor?",
    explanation: "Algunos motores requieren un empujón extra de potencia al arrancar, aunque luego consuman mucho menos. El inversor debe soportar ese pico durante el tiempo necesario y la batería debe poder suministrar la corriente.",
    example: "Una nevera que consume 150 W al funcionar podría necesitar 600 W al arrancar (ejemplo hipotético). Si también está encendida una olla de 1.000 W, podrían necesitar 1.600 W durante ese instante. Comprueba los datos reales.",
  },
  {
    topic: 'uso',
    icon: 'fridge',
    title: "Nevera y ciclos",
    question: "¿Por qué no consume igual las 24 horas?",
    explanation: "La nevera enfría, descansa y vuelve a enfriar cuando hace falta. Algunos modelos regulan la velocidad del compresor. Para estimar energía es mejor usar kWh/año de la etiqueta o medir varios días de uso. La potencia de arranque se comprueba aparte.",
    example: "Una etiqueta de 365 kWh/año equivale a una media de 1 kWh al día. En una vivienda calurosa, con aperturas frecuentes o tras un apagón largo, el gasto puede ser distinto.",
  },
  {
    topic: 'uso',
    icon: 'stove',
    title: "Cocinar con el sol",
    question: "¿Por qué conviene cocinar cuando hay buen sol?",
    explanation: "Si el sistema permite usar directamente la energía solar, puedes alimentar parte de la olla con los paneles mientras cocinas y guardar la batería para la noche. Las ollas de presión calientan fuerte al principio y después pueden calentar a intervalos.",
    example: "Una olla de 1.000 W funcionando mientras los paneles entregan 700 W útiles necesita otros 300 W de la batería o red, si no hay otras cargas. Cuando deja de calentar, el excedente puede recargar la batería.",
  },
  {
    topic: 'uso',
    icon: 'plug',
    title: "Inversor híbrido y recarga de red",
    question: "¿Cómo se combinan el sol y la corriente de la calle?",
    explanation: "Un inversor híbrido puede integrar funciones de inversor, carga de batería y gestión de paneles, según su modelo. No todos aceptan la misma tensión de entrada AC ni pueden cargar desde la red. Comprueba también la potencia de carga.",
    example: "Si solo tienes dos horas de corriente y un cargador aporta 1 kW a la batería, podría añadir hasta 2 kWh en ese período antes de considerar límites de carga. Si la batería necesita recuperar 4 kWh, no bastará con esas dos horas.",
  },
];
