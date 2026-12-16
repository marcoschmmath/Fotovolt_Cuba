# Decisiones y definiciones del recomendador

> Documento funcional de referencia. Distingue las reglas confirmadas del comportamiento técnico actual y de los puntos que requieren una decisión explícita. No sustituye las fichas de fabricante ni la validación eléctrica de una instalación.

## 1. Niveles de cobertura

Los niveles indican **qué cargas de la vivienda se pretende cubrir**. No son bandas de potencia del inversor ni niveles automáticos de autonomía.

| ID interno | Nombre funcional | Cargas incluidas |
|---|---|---|
| `essential` | Lo esencial / Lo imprescindible | Equipos críticos y equipos marcados como imprescindibles durante la noche. Incluye las comidas eléctricas imprescindibles cuando no hay combustible alternativo o la familia no permite sustituirlas. |
| `normal` | Más comodidad / Rutina diaria | Equipos críticos e importantes y las comidas necesarias. Excluye equipos discrecionales/opcionales. |
| `blackout` | Casi toda la casa / Cobertura completa | Todos los equipos y comidas seleccionados, incluidos los opcionales. |

La implementación de estos conjuntos está centralizada en `src/domain/household/tiers.ts`, en `householdForTier()`. Las etiquetas de interfaz pueden variar; los identificadores internos no deben cambiar sin migración y pruebas.

**No imponer diferencias artificiales entre kits de niveles distintos.** Si un mismo kit satisface varios perfiles, puede reutilizarse. La cobertura adicional se demuestra con las cargas y simulaciones del perfil correspondiente, no con porcentajes arbitrarios de crecimiento en inversor, batería o paneles.

## 2. Autonomía de 24 horas y escenarios de red

La autonomía sin red es una condición adicional a la cobertura de cargas:

- Los niveles `essential` y `normal` se validan frente a los 24 escenarios horarios de retorno de red. Cada escenario representa una ventana diaria de red de 3 horas, desplazada a cada hora de inicio.
- El nivel `blackout` representa cobertura completa de cargas. **Por sí solo, su nombre no debe interpretarse como autonomía de 24 horas**.
- La decisión funcional descrita en el PR #7 fue que la prueba de 24 horas continuas sin red fuera obligatoria sólo para «Todo, aun sin corriente», no para los dos niveles inferiores.
- Esa decisión está separada de la cobertura: el requisito se expresa mediante `requireBlackout`, no mediante el nombre del perfil.

En `src/domain/recommender/meets.ts`, `createRequirement()` evalúa todos los escenarios aplicables y rechaza un kit en el primer escenario que falla. Para los escenarios con red, además de cobertura y comidas, comprueba la recuperación del SOC inicial. En el escenario de apagón no exige recuperar el SOC inicial, porque no existe una fuente externa durante ese día.

**Discrepancia que no debe ocultarse:** en la cabeza remota actual del PR, `recommendAll()` y `createRecommendationSequence()` dejan `requireBlackout` en `false` por defecto; además, `Recommendations.tsx` guarda explícitamente `requireBlackout: false` al crear la instalación rápida. Por tanto, el flujo rápido actual **no impone** las 24 h ni siquiera al perfil completo. El worker de comprobación sí usa `system.requireBlackout ?? system.recommendationTier === 'blackout'`, pero el valor `false` guardado prevalece sobre ese valor alternativo.

La definición funcional acordada en el PR y el comportamiento efectivo del flujo rápido no coinciden. Antes de cambiarlo, hay que confirmar si «Todo, aun sin corriente» debe volver a guardar `true` y si las pantallas de recomendación deben simular ese escenario obligatorio para el último nivel. No marcar como implementada una regla que sólo aparece en la descripción del PR.

## 3. Filtro rápido de capacidad de batería

El filtro previo a la simulación debe ser barato y conservador. Su objetivo es descartar bancos que ni siquiera pueden cubrir la energía nocturna de referencia; no pretende predecir el balance híbrido completo.

Para un modelo de batería y un inversor dados:

- `E_n`: energía AC consumida durante la noche por el perfil del nivel.
- `C_b`: capacidad nominal de una batería, en kWh.
- `f_u`: fracción utilizable, calculada con el SOC mínimo efectivo común al simulador.
- `eta_b`: eficiencia de descarga de la batería.
- `eta_i`: eficiencia del inversor.
- `A`: autonomía nocturna configurada mediante `params.autonomyDays`.

La cantidad mínima por energía se calcula directamente:

```text
N_E = ceil((E_n * A) / (C_b * f_u * eta_b * eta_i))
```

La cantidad también debe respetar la potencia continua de descarga del banco. En fichas con corriente continua de descarga declarada, se utiliza la demanda continua; en fichas antiguas sin ese dato, se conserva el criterio conservador basado en el pico de diseño:

```text
N_P = ceil(P_AC_req / (P_discharge_module * eta_b * eta_i))
```

Por tanto, el banco candidato mínimo es:

```text
N_b = max(1, N_E, N_P)
```

El mínimo no autoriza a conservar automáticamente cualquier banco mayor. Para cada modelo se calcula también un máximo de módulos a partir del **consumo energético diario total**:

```text
N_b,max = max(1, floor(E_diaria / (C_b · f_u · eta_b · eta_i)))
```

donde `E_diaria = energy.dailyKwh` es el consumo total de 24 horas. El límite compara magnitudes en el lado AC: la energía útil que el banco puede entregar, después de considerar SOC mínimo, eficiencia de descarga y eficiencia del inversor, no debe superar el consumo de una jornada. Como las baterías son unidades indivisibles, si un solo módulo comercial supera esa referencia se permite **una única unidad**, siempre que satisfaga el mínimo energético y eléctrico; no se admite añadir una segunda bajo esa excepción. Es un criterio de adecuación de la recomendación estándar, no un límite electroquímico ni una incompatibilidad física. El rango que se explora es `N_b, ..., min(5, N_b,max)`. Si `N_b > min(5, N_b,max)`, no existe una recomendación estándar para esa combinación: el requisito energético mínimo excede la referencia de una jornada incluso considerando la unidad comercial mínima, o el límite de búsqueda. El máximo de cinco módulos sigue siendo un límite de búsqueda del producto, no una restricción física del fabricante. Una capacidad superior puede tener sentido como ampliación de autonomía, pero no se presenta como dimensionamiento estándar. En todos los casos se comprueban los límites eléctricos conocidos del banco y del inversor.

Los dos límites del banco cumplen funciones distintas. El **mínimo** se calcula con la energía nocturna multiplicada por la autonomía, porque durante la noche no hay aporte FV directo. El **máximo estándar** compara la energía AC útil entregable por el banco con el consumo total de una jornada, sin multiplicar este último por la autonomía. No afirma que toda la demanda diaria deba salir físicamente de la batería en un sistema híbrido: durante las horas solares los paneles alimentan directamente parte de las cargas. La condición sirve para evitar que la recomendación ordinaria inmovilice en baterías una capacidad superior a una jornada de consumo sin que el usuario haya solicitado esa reserva.

La producción FV no se resta del consumo diario para reducir artificialmente la demanda del hogar. El campo se dimensiona por separado para cubrir la energía diaria y, además, atender las cargas diurnas y reponer la energía retirada del banco durante la noche. La simulación temporal conserva el veredicto final sobre coincidencia horaria, límites de potencia y disponibilidad real de red.

## 4. Filtro y búsqueda de paneles

Para un panel de potencia nominal `P_p` y un inversor con potencia FV máxima declarada `P_FV,max`, el máximo por potencia se obtiene sin recorrer cantidades:

```text
N_PV,max = min(N_search_limit, floor(P_FV,max / P_p))
```

Ese valor es sólo un **límite superior**. No garantiza que exista una conexión de strings válida.

La configuración debe respetar además:

- tensión de circuito abierto corregida a la temperatura mínima;
- tensión de trabajo corregida a la temperatura de célula caliente;
- ventana mínima/máxima de tensión de cada MPPT;
- corriente de cortocircuito de diseño y corriente máxima por MPPT;
- potencia máxima por MPPT y potencia FV máxima total del inversor;
- número de strings y reparto equilibrado entre MPPT.

La validez de strings puede ser discontinua: no todo número entero entre 1 y el máximo tiene necesariamente una distribución válida. Por eso se calcula el máximo por fórmula y se buscan configuraciones eléctricamente válidas desde ese máximo hacia abajo. No se debe confundir ese recorrido discreto con el cálculo del máximo.

Para una combinación fija de panel, batería y modelo de inversor, la búsqueda de recomendación prueba primero la mayor cantidad de paneles eléctricamente válida. Si no cumple, las cantidades inferiores de esa misma familia no pueden rescatarla bajo la hipótesis de monotonía energética. Si cumple, se busca por bisección la cantidad mínima que cumple.

La bisección sólo es correcta si se mantiene la misma combinación de equipos y una secuencia ordenada de configuraciones válidas, y si añadir paneles no empeora el resultado de la simulación. No extrapolar esta monotonía entre distintos inversores, baterías o topologías de strings. La hipótesis debe permanecer cubierta por pruebas contra enumeración exhaustiva en catálogos pequeños.

### Mínimo energético del campo FV y recuperación del banco

El límite inferior de paneles no debe ser únicamente el primer número de módulos que admite una conexión eléctrica. Debe calcularse a partir de dos necesidades energéticas independientes y tomar el máximo:

```text
N_PV,min = max(N_PV,compatibilidad_energetica,
               N_PV,recuperacion_banco)
```

Se usan dos requerimientos energéticos:

```text
E_PV,cobertura = E_diaria · F_seguridad
E_PV,recuperación = (E_día
                     + E_noche / (eta_descarga · eta_inversor · eta_carga))
                    · F_seguridad

kWh_por_panel = (P_panel / 1000) · HSP · eta_sistema

N_PV,cobertura = ceil(E_PV,cobertura / kWh_por_panel)
N_PV,recuperación = ceil(E_PV,recuperación / kWh_por_panel)
```

- `N_PV,compatibilidad_energetica` es `N_PV,cobertura`: mínimo para cubrir la energía total diaria por la ruta FV→inversor→cargas.
- `N_PV,recuperacion_banco` es `N_PV,recuperación`: mínimo para alimentar las cargas diurnas y reponer la energía nocturna retirada del banco.

La recuperación no se calcula a partir de la capacidad nominal ni de toda la capacidad útil del banco. Se repone la energía nocturna de diseño realmente consumida; las cargas diurnas se cuentan una sola vez. eta_sistema conserva la convención del dimensionamiento FV ya existente en requiredPvWatts(): no se vuelve a dividir la carga diurna por eta_inversor, lo que duplicaría pérdidas si ya están incluidas en el rendimiento global. La eficiencia del inversor sí aparece explícitamente en la ruta batería→carga AC→recarga. No se descuenta la carga que podría aportar la red: el límite energético requiere que el campo FV pueda sostener el ciclo diario por sí mismo. La simulación temporal continúa siendo el veredicto final sobre la coincidencia real entre producción y consumo.

El límite inferior definitivo es el máximo de ambos mínimos, pero sólo se puede usar si existe al menos una configuración de strings eléctricamente válida para esa cantidad o para una cantidad superior. La compatibilidad eléctrica no se deduce de la potencia total: deben verificarse las tensiones, corrientes, potencia por MPPT y distribución real de strings. Como las cantidades válidas pueden ser discontinuas, el recomendador debe elegir la primera cantidad eléctricamente válida igual o superior al mínimo energético, no asumir que todos los enteros intermedios son conectables.

No se debe dimensionar el campo para recargar diariamente el **100 % de la capacidad nominal** de un banco sobredimensionado. Primero se descartan los bancos cuyo aprovechamiento resulte insuficiente según el criterio del apartado 3; después se calcula el campo FV para el banco y el perfil que sí tienen sentido.

### Días nublados y comunicación al cliente

La implementación actual usa un único valor de `params.hsp` y un factor de seguridad; no simula todavía una secuencia meteorológica de días despejados y nublados. Para una estimación local más conservadora se debe introducir una HSP basada en ubicación y temporada o un escenario explícito de irradiación reducida. No se debe asumir que un día nublado equivale a generación FV nula: la radiación difusa sigue permitiendo producir energía, aunque normalmente en menor cantidad que con sol directo. Tampoco debe prometerse una producción fija: hay variabilidad diaria y estacional.

**Texto explicativo para el cliente:** «Los paneles solares también generan electricidad en días nublados, pero producen menos que en un día despejado. Por eso, durante varios días con poca radiación, la energía disponible puede no alcanzar para cubrir todo el consumo y recargar completamente las baterías. La batería aporta una reserva, pero puede ser necesario priorizar algunos equipos, reducir temporalmente el consumo o utilizar la red cuando esté disponible».

## 5. Orden de evaluación y salida temprana

Para cada perfil:

1. Construir el conjunto de cargas del nivel y calcular demanda eléctrica y energía.
2. Por cada inversor y modelo de batería, calcular `N_b` y `N_b,max` con fórmulas cerradas. Generar sólo `N_b, ..., min(5, N_b,max)`; si el mínimo supera el máximo estándar, descartar esa combinación de la recomendación ordinaria.
3. Comprobar compatibilidad del inversor y banco. Ante el primer diagnóstico de incompatibilidad, descartar inmediatamente esa combinación.
4. Calcular el máximo FV por potencia y el mínimo FV energético como máximo de los mínimos de cobertura diaria y recuperación del banco.
5. Comprobar strings desde la cantidad máxima eléctricamente admisible hacia abajo y conservar sólo las cantidades válidas que alcancen el mínimo energético. Verificar tensión, corriente, potencia por MPPT y reparto de strings.
6. Eliminar candidatos dominados antes de simularlos cuando la dominancia esté demostrada por las cantidades de módulos.
7. Simular primero la mayor cantidad FV válida de cada combinación superviviente. Si falla, no probar cantidades menores de esa misma combinación.
8. Si cumple, localizar por bisección la menor cantidad válida que cumple.
9. En cada kit, recorrer los escenarios obligatorios y detenerse en el primer fallo. No ejecutar el resto de escenarios de un kit ya rechazado.
10. Ejecutar diagnósticos adicionales (por ejemplo, la evaluación informativa de 24 h) sólo para kits que puedan llegar a mostrarse, y reutilizar resultados si ya se calcularon como requisito.

Los límites actuales son `RECOMMENDER_LIMITS.maxPanels` y `RECOMMENDER_LIMITS.maxBatteries`. Para baterías, el máximo residencial se fija en **5 módulos** (antes el límite de búsqueda era 8). Es una decisión de alcance del producto, no una afirmación de que un banco de más de cinco módulos sea eléctricamente inválido: en una vivienda habitual, bancos mayores pueden exigir un espacio dedicado, más inversión y una complejidad de instalación que no suele estar justificada. Si un proyecto requiere más capacidad, debe tratarse como un diseño residencial especial/comercial y no ampliarse silenciosamente el espacio de búsqueda estándar.

## 6. Comprobaciones eléctricas

Las comprobaciones previas a la simulación están centralizadas principalmente en `src/domain/calculator/inverter.ts` y `src/domain/calculator/pv.ts`.

### Inversor y banco

- Salidas AC disponibles frente a las tensiones requeridas por los equipos (110/220 V).
- Potencia continua del inversor frente a la demanda simultánea, con el margen de diseño implementado.
- Potencia de sobrecarga declarada frente al pico de diseño; si no se declara, no se inventa.
- Tensión nominal del banco frente a la tensión admitida por el inversor.
- Corriente máxima de descarga del inversor.
- Potencia/corriente máxima de descarga conjunta de las baterías (BMS), teniendo en cuenta el número de módulos.
- Límites de carga conocidos y advertencias cuando faltan datos; un dato desconocido no debe presentarse como verificado.

### Campo fotovoltaico

- Potencia total del campo frente a `maxPvInputW`.
- Tensión de string en frío frente a los máximos absolutos y de MPPT.
- Tensión de trabajo en caliente frente al mínimo MPPT.
- Corriente de strings, con el margen de diseño usado por el comprobador.
- Potencia por MPPT.
- Existencia de una distribución de strings con módulos en serie uniformes y reparto equilibrado entre MPPT.

Una advertencia por dato no declarado no equivale necesariamente a una incompatibilidad física: el estado puede ser parcial/no verificado. No convertir datos desconocidos en valores supuestos para afirmar compatibilidad.

## 7. Qué decide la simulación

La simulación híbrida es el veredicto final porque modela la coincidencia temporal:

- FV alimentando directamente las cargas.
- Excedentes FV cargando la batería.
- Déficits de potencia/energía cubiertos por batería o red cuando están disponibles.
- Eficiencias de conversión y de carga/descarga.
- SOC inicial, mínimo, reserva y recuperación.
- Límites de potencia de salida y de carga/descarga.
- Cargas simultáneas y comidas programadas.
- Energía no servida y comidas no cubiertas.
- Ventanas horarias de retorno de la red y, cuando sea obligatorio, el día completo sin red.

No sustituir esta simulación por una comparación de kWh diarios: la coincidencia temporal y los límites de potencia son parte esencial del modelo.

## 8. Invariantes de rendimiento y corrección

- **Primer fallo, salida inmediata:** no evaluar el resto de chequeos de un candidato una vez que una incompatibilidad conocida basta para descartarlo; no simular los escenarios restantes de un kit fallido.
- **Filtro barato antes de simulación:** fórmulas cerradas y chequeos eléctricos antes de crear evaluadores temporales.
- **No simular combinaciones imposibles:** banco, inversor y strings incompatibles quedan fuera de la búsqueda energética.
- **Máximo FV primero:** el máximo por potencia es fórmula cerrada; la compatibilidad de strings se verifica separadamente.
- **Monotonía acotada:** sólo usar búsqueda binaria dentro de una familia fija de equipos y configuraciones FV válidas.
- **Mínimo FV energético:** el límite inferior de paneles es el máximo entre el mínimo para cubrir la energía requerida y el mínimo para atender cargas diurnas y reponer la energía realmente extraída del banco; después se ajusta a una cantidad con strings verificados.
- **Banco estándar acotado:** el mínimo se calcula con el consumo nocturno y la autonomía; el máximo limita la energía AC útil del banco al consumo total de una jornada, sin un porcentaje adicional de capacidad sin utilizar.
- **Días nublados:** contemplar producción reducida mediante irradiación conservadora/escenarios adecuados; no modelar automáticamente la generación FV como cero. Explicar al cliente que la producción disminuye y puede no cubrir toda la demanda o recuperar completamente la batería.
- **Sin subestimación:** el filtro rápido sólo descarta por condiciones necesarias. No puede usar una estimación diaria de FV para descartar un kit que podría cubrir cargas directamente durante el día.
- **Límite residencial explícito:** explorar entre la cantidad mínima calculada y 5 baterías. El máximo de 5 es una decisión de producto por espacio y escala residencial, no un límite eléctrico del fabricante.
- **Sin reglas arbitrarias:** no introducir límites de potencia, porcentajes de crecimiento o bandas de capacidad que no procedan de especificaciones, decisiones de producto confirmadas o pruebas.
- **Sin repetir simulaciones:** cachear resultados por identidad completa del kit y del requisito/escenario; compartirlos cuando los parámetros sean idénticos.
- **Worker:** mantener la búsqueda intensiva fuera del hilo principal de la interfaz.
- **Pruebas:** contrastar la búsqueda optimizada con fuerza bruta en catálogos pequeños y probar específicamente las fronteras eléctricas y los primeros fallos.

## 9. Puntos que requieren confirmación antes de cambiar reglas

- El valor funcional definitivo de `params.autonomyDays` para el consumo nocturno y si debe exponerse como preferencia o permanecer como parámetro técnico.
- Si el flujo comercial debe activar siempre `requireBlackout` en «Todo, aun sin corriente» o si debe permitir que el usuario lo desactive explícitamente.
- Si los límites máximos de módulos de búsqueda deben ser configurables por catálogo/tipo de equipo, en lugar de constantes globales.

Cuando una decisión esté pendiente, mantener el comportamiento existente y marcarla como pendiente; no convertir una interpretación provisional en una regla silenciosa.
