# Valores iniciales del catálogo de electrodomésticos

Los valores siguientes son hipótesis orientativas editables para facilitar la declaración inicial. No son especificaciones universales ni mediciones de viviendas cubanas.

| Equipo | Valor inicial | Unidad | Modelo de utilización | Justificación |
|---|---:|---|---|---|
| Nevera doméstica | 1,2 | kWh/día | Continua/cíclica | Estimación de diseño; la potencia de 150 W y el ciclo se ajustan para integrar alrededor de 1,2 kWh/día. |
| Bombillas LED | 9 W, 4 unidades | W y cantidad | Ventana horaria | 19:30–23:00 produce 4 × 9 × 3,5 / 1000 = 0,126 kWh/día. |
| Televisión | 100 | W | Ventana horaria | Estimación orientativa de pantalla doméstica, 19:00–23:00. |
| Ordenador de escritorio | 150 | W | Ventana horaria | Estimación orientativa durante 4 h/día. |
| Portátil | 40 | W | Ventana horaria | Estimación orientativa durante 4 h/día. |
| Router | 10 | W | Continuo | Aproximadamente 0,24 kWh/día. |
| Móviles | 10 W por cargador; 0,02 | kWh/carga | Por uso | Dos teléfonos y una carga diaria como punto inicial. |
| Split inverter 12.000 BTU/h | 750 | W | Ventana horaria | Hipótesis eléctrica derivada de BTU/h con EER orientativo 16. Debe verificarse con la placa. |
| Aire convencional 12.000 BTU/h | 1.200 | W | Ventana horaria | Hipótesis orientativa derivada de BTU/h. Debe verificarse con la placa. |
| Arrocera familiar | 700 W; 0,25 | kWh/uso | Por uso | Dos usos diarios como estimación familiar editable. |
| Arrocera pequeña | 200 W; 0,067 | kWh/uso | Por uso | Dos usos diarios como estimación editable. |
| Olla Reina / presión | 1.000 W; 0,40 | kWh/uso | Por uso | Hipótesis de diseño editable con la ficha real. |
| Microondas | 1.200 W; 0,10 | kWh/uso | Por uso | Hipótesis orientativa; no se simula a potencia máxima durante toda una hora. |
| Lavadora | 2.100 W; 0,60 | kWh/ciclo | Ciclo semanal | Tres ciclos por semana producen 1,8/7 ≈ 0,257 kWh/día de promedio. |
| Ventilador | 60 | W | Ventana horaria | Horario inicial 22:00–06:00. |
| Bomba de agua | 750 W; 10 min | W y duración | Por uso | Tres activaciones diarias; arranque aproximado con factor 4. |
| Plancha de ropa | 1.200 W; 0,28 kWh/ciclo | W y kWh/ciclo | Ciclo semanal | Dos sesiones semanales como hipótesis editable. |
| Freidora de aire | 1.500 W; 0,20 kWh/ciclo | W y kWh/ciclo | Ciclo semanal | Tres usos semanales como hipótesis editable. |

## Referencias generales y procedencia

Estas referencias permiten contrastar conceptos, no acreditan cifras individuales de los equipos:

- U.S. Department of Energy, Energy Saver — Appliances and Electronics: https://www.energy.gov/energysaver/appliances-and-electronics
- U.S. Environmental Protection Agency, ENERGY STAR — Appliances: https://www.energystar.gov/products/appliances
- IEA 4E EDNA — Efficient motors and appliances: https://www.iea-4e.org/
- U.S. Department of Energy, Appliance and Equipment Standards: https://www.energy.gov/eere/buildings/appliance-and-equipment-efficiency-standards

Las cifras específicas de este catálogo, como 1,2 kWh/día para una nevera o 0,25 kWh por cocción, siguen siendo hipótesis de diseño editables. No se atribuyen a una prueba publicada ni a una marca concreta. La potencia de placa, la etiqueta energética y el manual del equipo real prevalecen sobre estas estimaciones.

## Procedencia

Los valores son estimaciones de ingeniería para crear un perfil inicial útil. Las potencias de placa, eficiencia estacional y consumos reales pueden variar por modelo, configuración eléctrica, edad del equipo y patrón de uso.

La aplicación distingue:

- Potencia instantánea o máxima, en W.
- Energía diaria, por uso o por ciclo, en kWh.
- Duración y frecuencia.
- Promedios semanales.

No se presenta un consumo acumulado de etiqueta como si fuese la potencia instantánea del equipo.

Fecha de documentación: 2026-12-05.

## Cómo se usan estos valores en el cálculo

Cada equipo declara dos magnitudes que **no se mezclan**: la *energía* (kWh) y la *potencia máxima* mientras funciona (W). La energía decide la batería y los kWh; la potencia decide si el inversor puede entregar el equipo.

- **Una sola precedencia de energía.** Si el equipo usa el consumo de la etiqueta (kWh por día, mes o año), ese es su consumo en todos los modelos de uso. Si no, vale el del modelo (continuo, ventana, por uso o ciclo semanal). La etiqueta nunca se convierte en potencia máxima.
- **Un evento nunca baja de energía ÷ potencia.** Si la duración declarada no basta para gastar esa energía a la potencia máxima, se amplía. Así la potencia media de un evento no supera la máxima (un arroz de 21 min a 700 W no se vuelve 15 min a 1.000 W).
- **Ciclos semanales.** Se representan con el día *esperado*: la energía de un ciclo × ciclos ÷ 7, y la potencia máxima completa mientras dura. Asociados a comidas, esa energía media del día se reparte entre las comidas que los usan: no se repite un ciclo entero en cada una.
- **Potencia simultánea.** La demanda de cada intervalo se compone de tramos con su hora de inicio y fin. La potencia simultánea es la máxima suma de tramos que coinciden en un instante, no la suma de todo lo que toca el intervalo.
- **Capacidad de entrega.** El simulador comprueba en cada intervalo que la potencia simultánea cabe en lo que el sistema puede entregar: la red hasta su límite de importación, más el inversor (con la potencia de descarga de la batería ya convertida a AC). Se atiende por prioridad; un equipo que no cabe no arranca (no recibe «media potencia») y su energía cuenta como no atendida, con un aviso.
- **Comidas.** Cada comida se coloca con la duración real de sus equipos; la rejilla del reloj sólo indica qué intervalos toca. Las comidas ya colocadas cuentan para decidir la siguiente, y lo no atendido se atribuye a la propia comida, no a otros equipos que fallan a la vez.
