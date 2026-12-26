# Decisiones y definiciones del recomendador

> Documento funcional de referencia. Distingue las reglas confirmadas del comportamiento técnico actual y de los puntos que requieren una decisión explícita. No sustituye las fichas de fabricante ni la validación eléctrica de una instalación.

## 1. Selección única de equipos

El recomendador calcula cada kit para **todos los equipos y actividades que la persona dejó seleccionados en la vivienda**. No recorta cargas ni comidas según prioridades internas, una etiqueta o un perfil previo. Añadir o quitar un equipo en la vivienda cambia la demanda que recibe el motor.

Una vivienda nueva se crea mediante `createEssentialHouseholdProfile()` en `src/domain/household/quickProfiles.ts`. La selección inicial contiene:

- Nevera
- Ventilador
- Bombillas LED
- Carga de teléfonos móviles
- Router

Los cinco aparecen marcados y la persona puede editar la lista completa antes de abrir las recomendaciones. Las cargas y actividades de cocina que permanezcan seleccionadas se conservan sin transformar.

El campo histórico `recommendationTier` puede seguir presente en instalaciones guardadas para compatibilidad con versiones anteriores, pero no determina qué equipos se simulan ni cómo se dimensiona un kit. `householdForTier()` es actualmente un adaptador de compatibilidad que devuelve la vivienda sin filtrar cargas. La interfaz nueva solicita una sola búsqueda con la selección real.

## 2. Escenarios de red y prueba opcional de 24 horas

Todos los kits recomendados deben superar los 24 escenarios horarios de retorno de red. Cada escenario representa una ventana diaria de red de 3 horas, desplazada a cada hora de inicio; cada uno debe cubrir la demanda y comidas y recuperar el SOC inicial al retornar la red.

La recomendación estándar comprueba todos los horarios de retorno de la red. La prueba continua de 24 horas sin red es adicional y opcional:

- La persona puede activarla antes de buscar recomendaciones, junto con la selección de equipos de su vivienda.
- Si está activa, el motor añade una simulación continua de 24 horas sin conexión a la red y sólo conserva kits que cubren todos los equipos y actividades seleccionados.
- Si está desactivada, esa condición no se exige ni se presenta una certificación independiente de autonomía.
- La prueba de 24 horas no constituye una garantía de autonomía real frente a consumos, radiación, temperatura o condiciones distintas a las modeladas.


## 3. Filtro rápido de capacidad de batería

El filtro previo a la simulación debe ser barato y conservador. Su objetivo es descartar bancos que ni siquiera pueden cubrir la energía nocturna de referencia; no pretende predecir el balance híbrido completo.

Para un modelo de batería y un inversor dados:

- `E_n`: energía AC consumida durante la noche por todos los equipos seleccionados.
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
N_b,max = floor(E_diaria / (C_b · f_u · eta_b · eta_i))
```

donde `E_diaria = energy.dailyKwh` es el consumo total de 24 horas. El límite compara magnitudes en el lado AC: la energía útil que el banco puede entregar, después de considerar SOC mínimo, eficiencia de descarga y eficiencia del inversor, no debe superar el consumo de una jornada. Si incluso un único módulo comercial supera esa referencia, esa combinación modular no se presenta como recomendación estándar; hay que buscar una batería de menor capacidad o configurar manualmente una reserva ampliada. Es un criterio de adecuación de la recomendación estándar, no un límite electroquímico ni una incompatibilidad física. El rango que se explora para bancos modulares es `N_b, ..., min(5, N_b,max)`. Si `N_b > min(5, N_b,max)`, no existe una recomendación modular estándar para esa combinación: el requisito energético mínimo excede el máximo estándar de una jornada o el límite de búsqueda. El máximo de cinco módulos sigue siendo un límite de búsqueda del producto, no una restricción física del fabricante. Una capacidad superior puede tener sentido como ampliación de autonomía, pero no se presenta como dimensionamiento estándar. En todos los casos se comprueban los límites eléctricos conocidos del banco y del inversor.

**Excepción — estaciones de energía:** esta cota `N_b,max` no se aplica a la batería integrada de una estación portátil. La estación es un SKU indivisible: no se pueden quitar módulos para reducir su capacidad. Se conserva como candidata si una sola unidad cubre la reserva nocturna calculada (`N_b = 1`), su salida AC/BMS y su entrada MPPT pasan las comprobaciones y la simulación temporal la valida. Que su capacidad útil supere el consumo total diario no basta para descartarla; ese caso se evalúa por autonomía nocturna, aprovechamiento FV y simulación, no por la cota comercial de un banco ampliable.

Los dos límites de los bancos modulares cumplen funciones distintas. El **mínimo** se calcula con la energía nocturna multiplicada por la autonomía, porque durante la noche no hay aporte FV directo. El **máximo estándar modular** compara la energía AC útil entregable por el banco con el consumo total de una jornada, sin multiplicar este último por la autonomía. No afirma que toda la demanda diaria deba salir físicamente de la batería en un sistema híbrido: durante las horas solares los paneles alimentan directamente parte de las cargas. La condición sirve para evitar que la recomendación ordinaria inmovilice en baterías una capacidad superior a una jornada de consumo sin que el usuario haya solicitado esa reserva.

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

El mínimo de paneles se calcula con dos necesidades independientes y se toma el máximo:

```text
E_PV,diurna_DC = (E_diaria_AC / eta_inversor) · F_seguridad

E_PV,recuperación_DC =
  (E_día_AC / eta_inversor
   + E_noche_AC / (eta_descarga · eta_inversor · eta_carga))
  · F_seguridad

N_PV,min = max(N_PV,diurna_DC, N_PV,recuperación_DC)
```

- La primera cota estima cuánta energía DC debe poder entregar el campo para alimentar el consumo diario por la ruta FV → inversor → cargas AC.
- La segunda exige atender las cargas diurnas y reponer en el banco la energía AC consumida durante la noche, convertida al lado DC con las eficiencias de descarga, inversor y carga.
- No se recarga diariamente toda la capacidad nominal del banco: se repone la energía nocturna de diseño realmente retirada. Tampoco se descuenta la energía que pudiera aportar la red.

**Producción por Wp instalada:** ya no se utiliza una multiplicación independiente HSP × eficiencia global. El rendimiento diario se integra con la misma función conservadora que usa el motor de simulación:

```text
P_DC(t, N) = min(
  P_PV_conservadora(t, N · P_panel, HSP, NOCT_panel,
                    coef_temperatura_panel, inclinación, sombras),
  P_FV,max_inversor
)

E_PV_DC(N) = suma_t P_DC(t, N) · duración_intervalo
```

La envolvente conservadora toma las mismas cinco muestras por intervalo que `conservativePvDcPowerBetween()`. El perfil usa HSP, temperatura ambiente, NOCT y coeficiente térmico del panel seleccionado, inclinación y sombras. El resultado se limita por la potencia FV máxima de entrada del inversor, igual que en el motor. La eficiencia del inversor se aplica al convertir las necesidades AC al lado DC; no se vuelve a multiplicar por una eficiencia global adicional.

Para cada combinación panel–inversor, el rendimiento por intervalo se precalcula una sola vez y se reutiliza al evaluar distintos bancos. La cantidad mínima se obtiene mediante búsqueda binaria sobre la energía DC diaria, hasta el máximo admitido por entrada FV. Esto sólo realiza aritmética sobre el perfil solar ya utilizado por el simulador: **no ejecuta simulaciones de cargas, estados de batería ni escenarios horarios adicionales**. El filtro de strings sigue comprobando por separado tensión, corriente, potencia por MPPT y reparto.

La integración utiliza deliberadamente la envolvente inferior del modelo despejado, no una producción meteorológica medida. La simulación temporal sigue siendo el veredicto final porque comprueba la coincidencia entre generación y demanda, los límites de potencia, la carga de batería y la disponibilidad de red.

El parámetro histórico `systemEfficiency` se conserva para compatibilidad con instalaciones guardadas, pero queda obsoleto para dimensionamiento FV: sus pérdidas ya se representan explícitamente en el modelo de temperatura, NOCT, inclinación, sombras y eficiencia del inversor. No debe combinarse de nuevo con esos factores.

### Días nublados y comunicación al cliente

La implementación actual usa un único valor de `params.hsp` y un factor de seguridad; no simula todavía una secuencia meteorológica de días despejados y nublados. Para una estimación local más conservadora se debe introducir una HSP basada en ubicación y temporada o un escenario explícito de irradiación reducida. No se debe asumir que un día nublado equivale a generación FV nula: la radiación difusa sigue permitiendo producir energía, aunque normalmente en menor cantidad que con sol directo. Tampoco debe prometerse una producción fija: hay variabilidad diaria y estacional.

**Texto explicativo para el cliente:** «Los paneles solares también generan electricidad en días nublados, pero producen menos que en un día despejado. Por eso, durante varios días con poca radiación, la energía disponible puede no alcanzar para cubrir todo el consumo y recargar completamente las baterías. La batería aporta una reserva, pero puede ser necesario priorizar algunos equipos, reducir temporalmente el consumo o utilizar la red cuando esté disponible».

## 5. Orden de evaluación y salida temprana

Para la vivienda, con todos los equipos y actividades seleccionados:

1. Construir la demanda eléctrica y la energía de todos los equipos y actividades que permanecen seleccionados en la vivienda.
2. Por cada inversor y modelo de batería, calcular `N_b` y `N_b,max` con fórmulas cerradas. Generar sólo `N_b, ..., min(5, N_b,max)`; si el mínimo supera el máximo estándar, descartar esa combinación de la recomendación ordinaria.
3. Comprobar compatibilidad del inversor y banco. Ante el primer diagnóstico de incompatibilidad, descartar inmediatamente esa combinación.
4. Calcular el máximo FV por potencia y el mínimo FV energético como máximo de los mínimos de cobertura diaria y recuperación del banco.
5. Comprobar strings desde la cantidad máxima eléctricamente admisible hacia abajo y conservar sólo las cantidades válidas que alcancen el mínimo energético. Verificar tensión, corriente, potencia por MPPT y reparto de strings.
6. Eliminar candidatos dominados antes de simularlos cuando la dominancia en potencia FV, energía AC útil de batería, potencia nominal del inversor y coste comparable esté demostrada.
7. Simular primero la mayor cantidad FV válida de cada combinación superviviente. Si falla, no probar cantidades menores de esa misma combinación.
8. Si cumple, localizar por bisección la menor cantidad válida que cumple.
9. En cada kit, recorrer los escenarios obligatorios y detenerse en el primer fallo. No ejecutar el resto de escenarios de un kit ya rechazado.
10. Añadir la prueba de 24 h sin red sólo cuando la persona activa explícitamente esa condición. La evaluación comercial se ejecuta después de reducir ofertas a su frontera Pareto.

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
- **Separar física y heurística:** no presentar reservas, cotas comerciales o límites de búsqueda como restricciones físicas del fabricante. Toda heurística debe estar justificada, documentada y explicada en la interfaz cuando afecte a la recomendación.
- **Sin repetir simulaciones:** cachear resultados por identidad completa del kit y del requisito/escenario; compartirlos cuando los parámetros sean idénticos.
- **Worker:** mantener la búsqueda intensiva fuera del hilo principal de la interfaz.
- **Pruebas:** contrastar la búsqueda optimizada con fuerza bruta en catálogos pequeños y probar específicamente las fronteras eléctricas y los primeros fallos.

## 9. Puntos que requieren confirmación antes de cambiar reglas

- El valor funcional definitivo de `params.autonomyDays` para el consumo nocturno y si debe exponerse como preferencia o permanecer como parámetro técnico.
- Si los límites máximos de módulos de búsqueda deben ser configurables por catálogo/tipo de equipo, en lugar de constantes globales.

Cuando una decisión esté pendiente, mantener el comportamiento existente y marcarla como pendiente; no convertir una interpretación provisional en una regla silenciosa.


## 10. Dimensionamiento de potencia del inversor

La demanda eléctrica se separa en dos magnitudes que no deben confundirse:

- **continuousW**: máxima potencia de funcionamiento simultáneo de las cargas, sin sumar arranques.
- **peakW**: envolvente de diseño en el instante de mayor coincidencia, que añade los márgenes de arranque de los equipos activos en ese momento.

La potencia continua nominal del inversor debe satisfacer:

~~~text
P_inversor,nominal >= P_continua / 0.80
~~~

Por tanto, la demanda sostenida prevista no debe superar el **80 % de la potencia continua nominal**. Esto equivale a dimensionar una potencia nominal de al menos 1,25 veces la demanda continua y deja un 20 % de reserva de diseño. El chequeo anterior de 110 % queda sustituido por esta condición, más conservadora.

La sobrecarga de arranque se comprueba por separado:

~~~text
P_inversor,surge >= P_pico
t_sobrecarga_estimado <= surgeSeconds
~~~

No se exige que la potencia continua nominal supere el pico transitorio: para eso existe la capacidad de sobrecarga declarada por el fabricante. Además de comparar la amplitud, el modelo estima cuánto dura la parte de cada combinación de arranques que supera la potencia continua y la contrasta con los segundos de sobrecarga declarados.

**Estimación temporal sin pedir datos al usuario:** las plantillas incluyen duraciones orientativas por tipo de equipo: nevera/compresor y bomba 2 s; aire acondicionado convencional 3 s; split inverter 0,5 s; lavadora 1,5 s; ventilador 0,5 s; licuadora 0,3 s. Para un equipo añadido manualmente se usa el nombre, la categoría y el factor de arranque como aproximación (0,25–1 s para casos genéricos). La aplicación considera conservadoramente simultáneos los arranques de los equipos activos en una misma franja y calcula cuánto dura la sobrecarga a medida que terminan los pulsos más cortos.

Es una hipótesis de diseño, no una curva real de corriente ni una medición del aparato: antes de instalar hay que contrastar la corriente y duración reales con la placa o ficha técnica del equipo y con la curva de sobrecarga del inversor.

### Justificación y límites de la reserva del 20 %

No existe una regla universal según la cual un inversor correctamente especificado se dañe por trabajar al 100 % de su potencia continua nominal. Algunos fabricantes declaran operación continua a plena potencia dentro de un intervalo de temperatura; otros reducen la potencia disponible cuando aumenta la temperatura. Por ejemplo, el manual Vertiv eSure declara plena potencia continua hasta 45 °C y reducción progresiva por encima de esa temperatura; Victron también indica que la potencia de salida disminuye con la temperatura ambiente y recomienda margen en ubicaciones cálidas o cerradas.

Por tanto, el 80 % se adopta aquí como **criterio conservador de dimensionamiento del recomendador**, para reservar capacidad frente a variaciones de carga y condiciones térmicas. No se presenta como requisito normativo, como límite físico universal ni como garantía de que el equipo durará más. La ficha/manual del modelo concreto prevalece: si declara una curva de reducción térmica, debe dimensionarse usando la potencia disponible a la temperatura de instalación. Una instalación mal ventilada o expuesta a temperaturas superiores a las admitidas puede requerir una reserva mayor. Referencias consultadas: [manual Vertiv eSure](https://www.vertiv.com/4a6f64/globalassets/products/critical-power/dc-power-systems/netsure-inverter-series/um1i1201000.pdf) y [guía de selección de Victron](https://www.victronenergy.com/inverters-chargers/help-me-choose).

La regla de selección es preferir el inversor compatible de menor potencia nominal. Un modelo mayor sólo debe mantenerse como alternativa cuando aporte una ventaja verificable que el menor no pueda ofrecer (por ejemplo, una configuración FV/MPPT necesaria o una capacidad de carga/descarga relevante). No se establece un máximo arbitrario en kW ni se crean límites de inversor asociados a perfiles de consumo.

## 11. Frontera de Pareto física y económica

La frontera se calcula sólo entre las configuraciones que ya superaron los filtros eléctricos y la simulación temporal. No vuelve a simular la producción FV.

Cada kit se representa mediante cuatro magnitudes que se desean minimizar:

| Magnitud | Cálculo | Interpretación |
| --- | --- | --- |
| Potencia FV instalada | panelCount × panel.powerW (Wp) | Tamaño nominal del campo solar. |
| Energía AC útil de batería | capacidad utilizable tras SOC mínimo × eficiencia de descarga × eficiencia del inversor (kWh) | Energía aproximada que el banco puede entregar a las cargas AC. |
| Potencia continua nominal del inversor | inverter.ratedW (W) | Capacidad continua instalada, no potencia de pico. |
| Coste total | Cesta completa de ofertas comerciales en una única moneda | Sólo existe si todos los componentes tienen precio positivo publicado en esa moneda. |

Un kit A domina a B cuando no necesita más capacidad FV, energía útil de batería ni potencia continua nominal y, si ambos costes están completos y usan la misma moneda, tampoco cuesta más; además debe ser estrictamente mejor en al menos una magnitud. Si los precios no son comparables, no se afirma dominancia económica entre esos dos kits.

**Diversidad de arquitectura:** la frontera se calcula por separado para kits modulares y estaciones de energía. Una estación compatible no se elimina sólo porque un kit modular la domine en capacidad o potencia nominal, y viceversa. Las opciones de cada arquitectura sí se comparan entre ellas.

**Reglas para los precios:**

- El coste modular no se lee de `PanelSpec`, `BatterySpec` o `InverterSpec`. Se calcula desde `Offer` mediante `kitPrices()` en `src/domain/recommender/kitPrice.ts`.
- Para cada moneda (`USD` y `CUP`) se exige una oferta con precio positivo para cada SKU necesario. Si falta precio de un componente, no se publica un total completo en esa moneda.
- Para cada componente se selecciona la oferta de menor precio en la moneda correspondiente. Si varios vendedores tienen el mismo importe, la fecha más reciente queda primero cuando está disponible. El kit puede combinar vendedores; el desglose conserva vendedor, SKU, cantidad, precio unitario y fecha de cada parte.
- Una estación portátil cuenta como un único SKU además de los paneles. No se agregan de nuevo su batería ni su inversor internos.
- USD y CUP se calculan por separado. Nunca se suman monedas ni se aplica una tasa de cambio implícita.
- Si sólo existe un total completo en una moneda, ese coste puede participar en Pareto. Si hay totales completos en ambas monedas, se muestran ambos pero se omite el coste como dimensión Pareto: el motor no decide cuál moneda es una base común.
- Si un kit tiene coste comparable y otro no tiene precio completo, no se afirma dominancia entre ambos. La dominancia física se compara cuando ambos carecen de precio comparable o ambos tienen la misma base monetaria.
- El vendedor no forma parte de la magnitud de coste, pero sí se conserva en la tarjeta para que la persona sepa de dónde procede cada componente.
- Las baterías con las mismas especificaciones técnicas se agrupan como equivalentes cuando también coincide su mejor precio por moneda. Ofertas de vendedores distintos con el mismo mejor importe no generan por sí solas una batería técnica nueva; una diferencia de precio sí puede conservar una opción separada.

**Poda antes de simular:** para una combinación fija de panel, batería e inversor, el candidato comienza por su menor cantidad de paneles que puede cumplir. Si ese límite inferior ya está dominado, añadir paneles sólo puede aumentar la potencia FV instalada y, cuando hay precio conocido, el coste; la batería y el inversor no cambian. Por tanto, la familia completa puede descartarse sin ejecutar simulaciones adicionales.

La prioridad escalar de búsqueda no elimina alternativas: sólo ordena candidatos y deshace empates entre kits físicamente/económicamente equivalentes. La primera tarjeta se orienta a un tamaño ajustado; no se presenta como la opción más barata si el coste no está disponible o no es comparable.

## 12. Restricciones físicas, límites de búsqueda y heurísticas

El código y la interfaz deben identificar explícitamente a qué categoría pertenece cada regla. No llamar «restricción física» a una preferencia comercial o a una hipótesis de dimensionamiento.

### Restricciones eléctricas respaldadas por ficha técnica

Son condiciones de compatibilidad con el equipo concreto, y deben tratarse como restricciones obligatorias cuando los datos están disponibles:

- tensión de salida AC del inversor frente a las cargas;
- tensión del banco frente al rango admitido por el inversor;
- corriente y potencia continuas de descarga del inversor y del BMS;
- potencia FV máxima y límites de tensión, corriente y potencia de cada MPPT;
- tensión de circuito abierto en frío, tensión de operación en caliente y distribución de strings;
- demanda continua frente a potencia continua nominal: superar el 100 % es una incompatibilidad física;
- capacidad de sobrecarga del inversor frente a la amplitud del pico y la duración estimada del arranque.

Un dato ausente no se convierte en un valor inventado: se marca como no verificado o parcial. La duración de arranque se estima con hipótesis internas por tipo de aparato; el resultado no equivale a una curva de fabricante ni acredita la instalación real.

### Heurísticas de dimensionamiento y recomendación

Son reglas prudentes para orientar kits estándar; no describen límites universales del hardware:

- **Reserva continua del inversor (80 %):** para kits estándar se prefiere que la demanda sostenida no supere el 80 % de ratedW. Entre el 80 % y el 100 % el equipo puede seguir dentro de su potencia continua declarada: el recomendador lo marca como advertencia y no lo selecciona como kit estándar, pero no lo etiqueta como físicamente incompatible ni degrada el estado de verificación de una ficha completa. Superar el 100 % sí es una incompatibilidad física. El 80 % es un margen de diseño, no una ley física ni una garantía de vida útil. La potencia disponible a la temperatura real y la curva de derating del fabricante prevalecen.
- **Banco modular estándar de hasta una jornada:** el máximo de batería útil AC no supera el consumo energético total diario. Su fin es evitar recomendar reservas residenciales desproporcionadas sin que el usuario las haya pedido. No es una incompatibilidad física ni impide una ampliación manual. No se aplica a una estación de energía integrada, cuya capacidad es fija; para ella se exige que una unidad cubra la reserva nocturna y supere las demás comprobaciones.
- **Mínimo energético de batería:** se estima a partir de la energía nocturna y autonomyDays; el resultado depende de los horarios y parámetros configurados y debe ser confirmado por la simulación temporal.
- **Mínimo energético FV:** HSP, factor de seguridad y rendimiento global estiman la energía diaria disponible y la reposición nocturna. Este cálculo es un filtro de dimensionamiento, no una medición meteorológica ni una garantía de producción.
- **Orden de presentación:** la prioridad que ordena kits es heurística. No puede descartar un kit de la frontera salvo que una comparación Pareto independiente demuestre que está dominado.

### Límites del producto y del buscador

- maxPanels = 30 y maxBatteries = 5 limitan el espacio de búsqueda estándar. No son límites eléctricos universales del inversor o de la batería.
- La búsqueda actual considera un inversor por kit. No afirma que los sistemas en paralelo sean físicamente imposibles.
- La frontera presentada contiene las opciones no dominadas dentro de cada arquitectura (modular o estación), del catálogo y de esos límites; no garantiza que no exista una solución mejor fuera del catálogo.

### Hipótesis algorítmicas

- La bisección supone que añadir paneles no empeora el cumplimiento dentro de una combinación fija de equipos y una secuencia ordenada de strings válidos. Se contrasta con fuerza bruta en catálogos pequeños.
- La poda de candidatos sólo se aplica si la dominancia del límite inferior implica la dominancia de cualquier cantidad mayor de paneles de esa misma familia.
- La simulación es el veredicto temporal del modelo; no elimina la necesidad de validar la instalación real, las fichas técnicas y las condiciones de montaje.

### Transparencia en la interfaz

La pantalla de kits incluye una explicación desplegable y discreta, «Cómo seleccionamos estos kits». Debe explicar primero las comprobaciones físicas, después la simulación, las magnitudes comparadas y, finalmente, las heurísticas y los límites de búsqueda. Se usa un icono informativo neutro, no una señal de alarma: la intención es dar transparencia a quien quiera profundizar sin convertir cada tarjeta en una lista de advertencias ni abrumar al resto de usuarios.

### Búsqueda complementaria «Otros modelos»

El buscador de alternativas usa los mismos filtros eléctricos y de dimensionamiento estándar, y cada opción que conserva debe superar la simulación temporal. Su orden es deliberadamente heurístico: favorece un balance energético diario estimado y la cercanía de las potencias nominales (FV, batería e inversor) al kit principal. No calcula otra frontera Pareto y se detiene al encontrar hasta quince alternativas distintas. Es un máximo de presentación, no una cantidad garantizada: pueden aparecer menos si el catálogo provincial no contiene suficientes modelos diferentes que sean técnicamente elegibles y superen las comprobaciones. Este límite no modifica la compatibilidad física ni la frontera Pareto principal.

## 13. Por implementar

- **Derating térmico específico:** incorporar la potencia continua disponible según temperatura ambiente, ventilación, altitud y curva del fabricante cuando esos datos estén disponibles.
- **Validación FV después de armonizar:** el filtro energético ahora integra el mismo perfil conservador por intervalo que el simulador y reutiliza el resultado por pareja panel–inversor. Queda medir con catálogos reales si el nuevo mínimo descarta candidatos válidos o aumenta de forma apreciable el tiempo de búsqueda; no añadir simulaciones temporales para esa validación.
- **Catálogo y datos incompletos:** revisar si exigir datos del cargador de red excluye inversores válidos para sistemas donde no se necesita carga AC; mantener el estado parcial cuando falten especificaciones.
- **Frontera de «Otros modelos»:** decidir si en el futuro se desea mostrar una segunda frontera Pareto dentro de las alternativas. Por ahora son una lista complementaria de hasta quince kits, ordenada por cercanía al principal y balance diario orientativo; no es el resultado de una segunda frontera Pareto. La cantidad efectiva depende del catálogo y de los filtros de compatibilidad.
- **Límites de búsqueda configurables:** evaluar si maxPanels y maxBatteries deben depender del tipo de instalación y catálogo.

### Invariantes para las siguientes iteraciones

- Etiquetar en comentarios las reglas como RESTRICCIÓN FÍSICA, HEURÍSTICA, LÍMITE DE BÚSQUEDA o HIPÓTESIS ALGORÍTMICA.
- Nunca usar una heurística como si fuera una especificación del fabricante.
- No incrementar las simulaciones de producción FV ni repetir simulaciones temporales para calcular la frontera.
- Mantener las pruebas de búsqueda optimizada frente a fuerza bruta y probar específicamente los casos de precio incompleto o monedas distintas.


## 14. Modelo comercial separado de las fichas técnicas

La fuente de verdad técnica y la fuente de verdad comercial son entidades distintas:

| Entidad | Archivo/modelo | Contenido |
| --- | --- | --- |
| Ficha de panel | `PanelSpec` en `src/domain/core/types.ts` | Potencia, tensiones, corrientes, parámetros térmicos, límites y procedencia técnica. |
| Ficha de batería | `BatterySpec` | Capacidad nominal, tensión, química, DoD, eficiencias y límites de carga/descarga. |
| Ficha de inversor | `InverterSpec` | Potencias AC, sobrecarga, cargador, tensiones, entrada FV y límites MPPT. |
| Ficha de estación | `PowerStationSpec` | Un equipo integrado que contiene su batería e inversor internos. |
| Oferta comercial | `Offer` en `src/domain/catalog/offers.ts` | `equipmentId`, vendedor, precio opcional, moneda, fecha opcional, provincias, teléfono y detalles. |
| Paquete comercial cerrado | `CommercialKit` en `src/domain/catalog/commercialKits.ts` | Paquete completo, vendedor, provincias y precio total opcional. No se fragmenta en ofertas de piezas para el recomendador. |

**Invariante:** las fichas técnicas no contienen `price`, `currency` ni `seller`. Cambiar el precio de un vendedor no debe crear una ficha técnica duplicada ni alterar los límites eléctricos de un modelo.

Las ofertas publicadas son datos versionados en el repositorio. Las ofertas que una persona registra desde «Mis equipos» se guardan en `AppState.offers` del dispositivo. Son dos fuentes que se combinan al presentar la vitrina y al preparar el catálogo del recomendador. No hay sincronización automática entre dispositivos.

### Diagnóstico eléctrico y recomendador parcial desde el resultado del kit

La pantalla `/resultado-kit` debe ejecutar y mostrar la comprobación eléctrica local sin esperar a que termine la búsqueda de configuraciones completas del worker. Cuando hay restricciones físicas conocidas, presenta los mismos diagnósticos (`Diagnostic`) que la pantalla general `/resultado`: código, componente/parámetro afectado y explicación concreta.

El recomendador parcial utiliza `findElectricalAlternatives()` y sólo propone cambios de un componente cada vez (modelo de panel, cantidad de paneles, batería, inversor o estación integrada). Cada alternativa debe superar **toda** la comprobación eléctrica, no sólo el parámetro que originó el error. El detalle debe incluir el número de paneles y la potencia FV total de la nueva combinación cuando corresponda.

- El catálogo candidato siempre se filtra por las ofertas de la provincia seleccionada; no se amplía la disponibilidad para fabricar una solución.
- Se permiten como candidatos los anuncios locales expresamente marcados como provisionales, siempre que tengan los datos necesarios y superen la comprobación. Deben llevar una advertencia visible; las fichas DEMO sintéticas y los elementos de referencia siguen excluidos.
- Aplicar una alternativa modifica el kit actual y dispara de nuevo la comprobación completa. Pasar los límites eléctricos no garantiza cobertura energética: el worker debe volver a simular todos los horarios de retorno de red y, cuando se haya solicitado, la prueba de 24 horas sin red.
- Si no existe una modificación individual que resuelva todos los límites, la interfaz no debe presentar una sustitución parcial como compatible. Puede conservar la búsqueda de configuraciones completas y ofrecer el editor manual.

### Equipos provisionales para QA

`withCatalogEquipment()` incorpora al catálogo técnico los equipos verificados, DEMO, estaciones y modelos provisionales definidos en `EXTRA_EQUIPMENT`. Los modelos provisionales conservan los parámetros de prueba y quedan marcados como DEMO; cualquier kit que use uno de ellos se presenta como parcial, nunca como una ficha verificada. Esta inclusión permite probar el recomendador con un catálogo más amplio antes de sustituir las hipótesis por fichas definitivas.

La provincia sigue siendo un filtro obligatorio: la pantalla sólo entrega al motor los equipos que tienen una oferta —incluida una oferta QA sin precio— en la provincia elegida. La ficha técnica por sí sola no habilita un SKU en otra provincia.

Un límite AC desconocido puede pasar a simulación con estado parcial, sin asumir 110/220 V. Si la descripción declara una salida trifásica 230/400 V, se rechaza para el esquema doméstico que maneja la app. La persistencia conserva tanto el array AC vacío como la descripción, para no convertir un dato desconocido en una compatibilidad inventada.

La ampliación del catálogo no elimina los controles necesarios para construir candidatos: siguen siendo necesarios los datos eléctricos utilizados por dimensionamiento y strings. Los campos ausentes se completan para QA sólo cuando existe una hipótesis provisional explícita; no se convierten silenciosamente en datos de fabricante.

## 15. Provincia, cesta de precios y vigencia

La provincia es una condición de selección comercial, no una característica eléctrica de la vivienda ni del equipo:

1. `state.province` guarda la provincia elegida.
2. La pantalla de recomendaciones combina `OFFERS` con `state.offers`.
3. Sólo utiliza las ofertas que incluyen la provincia elegida y selecciona los SKUs asociados a esas ofertas.
4. Si no se ha elegido provincia, no se ejecuta la recomendación y la pantalla solicita seleccionarla.
5. Para un mismo SKU y vendedor pueden registrarse ofertas distintas para provincias distintas.

Los IDs y nombres de provincia están centralizados en `src/domain/geography/provinces.ts`. La presencia de una ficha técnica por sí sola no habilita un producto en una provincia.

La oferta puede no tener precio o fecha. En la biblioteca local el formulario pide vendedor, equipo, provincia, moneda y fecha; el precio puede dejarse vacío para indicar «a consultar». Las ofertas heredadas de v9 se migran con vendedor pendiente, fecha desconocida y provincias vacías; no deben habilitar una recomendación provincial hasta ser completadas.

**Limitación conocida:** hoy el motor elige el menor precio positivo publicado y utiliza la fecha sólo como desempate. Todavía no aplica una caducidad automática ni descarta por antigüedad una cotización. La interfaz debe presentar la fecha y recordar que el usuario confirme precio y disponibilidad con el vendedor.

Los paquetes comerciales cerrados usan la provincia de la oferta completa y el precio total declarado por el vendedor. Se verifican eléctricamente y con la simulación, pero no entran en el producto cartesiano de componentes sueltos ni se vuelven a cobrar por piezas.
