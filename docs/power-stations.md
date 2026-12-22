# Estaciones de energía portátiles

## Modelo del equipo

Una estación portátil se registra como un único producto `PowerStationSpec`. Su ficha contiene, de forma anidada, la batería interna y el inversor/controlador solar. Esto conserva la pareja integrada: el recomendador puede asociar paneles compatibles, pero no añadir baterías externas ni sustituir el inversor interno.

La regla comercial de limitar los bancos modulares a una jornada de consumo **no se aplica a la batería fija de una estación**: no se pueden retirar módulos para adecuar su capacidad. Se mantiene el requisito de que una sola estación cubra la reserva nocturna calculada, además de superar los límites eléctricos, MPPT y la simulación temporal. Una estación puede, por tanto, ser válida aunque su capacidad útil sea mayor que el consumo de un día, siempre que el exceso tenga sentido para la reserva y el comportamiento simulado.

## EcoFlow para probar la integración

Se han añadido dos modelos en su variante US:

- **DELTA 2**: el manual publica 1.024 Wh, 51,2 V, LFP, 1.800 W AC continuos, 2.700 W de pico, salida US 120 V, carga AC máxima de 1.200 W y entrada solar 11–60 V / 15 A / 500 W.
- **DELTA 2 Max**: EcoFlow publica 2.048 Wh, química LFP, 2.400 W AC continuos, 4.800 W de pico, salida US 120 V, carga AC máxima de 1.800 W y dos entradas FV de 11–60 V / 15 A / 500 W cada una (1.000 W total).

Los documentos consultados no publican todos los límites internos del BMS, la eficiencia AC/DC ni la duración del pico. En DELTA 2 Max el manual consultado tampoco identifica el bus interno de batería. Los campos necesarios para simular esos límites se han rellenado con proxies de integración, pero ambas estaciones llevan `provisionalSpecs: true`; por ello el recomendador las presenta como **parciales**, nunca como fichas verificadas. No uses esos kits para definir cableado, protecciones ni una instalación real.

La variante US entrega 120 V nominales. La aplicación agrupa 120 V en su clase doméstica 110 V para poder evaluar cargas, pero la ficha conserva el texto 120 V y exige comprobar que cada equipo admita 100–120 V. No se afirma que la etiqueta del fabricante diga 110 V.

Fuentes:
- DELTA 2: manual oficial de EcoFlow enlazado en `sourceUrl` de su ficha.
- DELTA 2 Max: página oficial de EcoFlow US enlazada en `sourceUrl`; el manual regional documenta las dos entradas MPPT de 500 W.

## Estaciones de mayor capacidad añadidas para pruebas

Se añadieron cuatro modelos para probar la recomendación de estaciones con mayor reserva. Los valores publicados se separan de los parámetros internos que todavía no están documentados completamente:

| Modelo | Capacidad publicada | Salida AC publicada | Entrada solar publicada |
|---|---:|---:|---:|
| BLUETTI Apex 200 | 2,56 kWh LiFePO₄ | 3.200 W continuos en solitario; hasta 3.600 W bajo condiciones compatibles | 2.000 W, 60–280 V/16 A + 1.000 W, 12–60 V/25 A |
| EcoFlow DELTA 3 Ultra Plus | 3,072 kWh, 51,2 V/60 Ah LFP | 3.600 W; pico 7.200 W | 2 × 800 W, 11–60 V/18 A |
| Anker SOLIX F3000 | 3,072 kWh, 51,2 V/60 Ah LFP | 3.600 W; pico 7.200 W | 1.600 W, 11–165 V/17 A + 800 W, 11–60 V/17 A |
| Dabbsson 3000L | 3,072 kWh LiFePO₄ semisólida | 3.000 W; Power Boost 3.600 W; pico 6.000 W | 1.200 W, 12–60 V/25 A |

**Advertencias de datos:** capacidad y potencia de salida proceden de páginas/manuales de los fabricantes. En BLUETTI no se publica en la ficha consultada el bus interno ni la duración de una sobrecarga; en los otros modelos tampoco está completa toda la información de BMS, DoD y eficiencia. Los campos usados para que el recomendador pueda hacer una simulación —tensión interna cuando falta, corrientes de BMS, DoD y eficiencias— están marcados como proxies y hacen que la recomendación sea **parcial**, nunca equivalente a una ficha técnica verificada. En DELTA 3 Ultra Plus, F3000 y 3000L la duración del pico tampoco se ha inferido.

La BLUETTI Apex 200 es el escalón más cercano por capacidad respecto a la DELTA 2 Max, pero puede dejar un margen nocturno limitado cuando la vivienda mantiene muchos equipos seleccionados. Las estaciones de 3,072 kWh aportan más reserva. Una recomendación sólo se conserva si una unidad cubre la reserva nocturna, la potencia de los equipos seleccionados, la configuración MPPT y la simulación temporal. Si la persona selecciona únicamente la nevera, el recomendador puede utilizar una estación menor si supera esas comprobaciones; no debe sobredimensionar por una etiqueta predefinida.

Fuentes oficiales consultadas:
- BLUETTI Apex 200: https://www.bluettipower.com/products/apex-200-expandable-power-station (la página indica que pedidos desde el 14-12-2026 se envían desde principios de marzo de 2027).
- EcoFlow DELTA 3 Ultra Plus: https://manuals.ecoflow.com/product/delta-3-ultra-plus?lang=en_US
- Anker SOLIX F3000: https://www.ankersolix.com/products/f3000
- Dabbsson 3000L: https://www.dabbsson.com/products/3000l-portable-power-station

## Disponibilidad provincial de prueba

Para comprobar el filtro se han asignado ofertas de prueba a **La Habana** para la mayoría de paneles, baterías y para las dos estaciones EcoFlow. Se añadió un panel QA sintético de 500 W y baja corriente para comprobar las dos entradas de 500 W / 15 A de la DELTA 2 Max; el comprobador rechaza correctamente los paneles reales actuales cuyo Isc con margen excede esos 15 A. Los anuncios existentes también se dejan visibles allí como asignación QA. Estas entradas se marcan «Disponibilidad de prueba», no tienen existencias ni precio inferidos cuando no se publicó precio, y no representan stock confirmado.

En **Artemisa** queda sólo una terna aislada de equipos `DEMO`: panel de 300 W, batería de 2,4 kWh e inversor de 1 kW. Se usa para probar que el recomendador arma una combinación dentro de Artemisa y no completa el kit con paneles, baterías o estaciones de La Habana.

Al finalizar la prueba hay que sustituir los registros QA por provincias y precios realmente confirmados o vaciar sus provincias. El hecho de que una ficha técnica exista no demuestra que un vendedor tenga el equipo.

## Separación técnica y comercial

La estación es un único `PowerStationSpec`: su ficha contiene la batería y el inversor/controlador solar integrados. La ficha técnica de la estación y las fichas internas no deben almacenar precios ni moneda. El precio se asocia al ID de la estación mediante una oferta `Offer` independiente.

En un kit con estación, `kitPrices()` calcula el total usando:

- cantidad de paneles × mejor oferta del panel;
- una oferta de la estación completa.

No vuelve a sumar la batería ni el inversor internos. Si no existe precio para la estación o para los paneles en una moneda, no se publica un total completo en esa moneda.

Las ofertas se definen en `src/domain/catalog/offers.ts` o se registran localmente en `AppState.offers`. La provincia elegida filtra cuáles entran en la recomendación. Una oferta de estación puede tener precio pendiente de consultar y una fecha opcional.

Los kits comerciales completos de un vendedor son una entidad distinta (`CommercialKit`): se comprueban como paquete cerrado, usan el total declarado por ese vendedor y no se descomponen en estaciones, paneles ni componentes sueltos.

La política actual selecciona la oferta más barata disponible por componente y moneda; la fecha se usa sólo para desempatar. No existe todavía caducidad automática de cotizaciones. Confirma el importe y la disponibilidad antes de comprar.
