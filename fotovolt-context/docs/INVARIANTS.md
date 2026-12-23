# Invariantes y contratos que deben protegerse

> Los contratos de esta lista describen la implementación de la rama actual del PR #13 a 22-12-2026. Si una decisión cambia, actualiza código, pruebas y documentación en el mismo PR.

## 1. Núcleo energético

- No duplicar la lógica de consumo, compatibilidad, dimensionamiento o simulación en la UI.
- No mezclar potencia (W/kW), energía (Wh/kWh), potencia continua/pico ni capacidad nominal/energía útil.
- Mantener la semántica temporal de cargas continuas, ventanas, eventos, ciclos semanales y cocina.
- Las cargas simultáneas se calculan mediante el modelo temporal. El consumo diario no permite deducir por sí solo el pico.
- Una cotización o disponibilidad comercial nunca puede sustituir una comprobación eléctrica.
- Un dato técnico ausente no significa ilimitado ni verificado.

## 2. Contrato de escenarios del recomendador

La implementación principal está en `src/domain/recommender/meets.ts` y comparte el evaluador temporal de la aplicación:

- Todos los kits recomendados deben superar los 24 escenarios de retorno de red: ventanas de 3 horas con comienzo en cada hora.
- Cada escenario debe tener balance válido, atender la demanda, no dejar comidas sin atender y recuperar el SOC inicial.
- Cada kit recibe una evaluación independiente de 48 horas continuas sin red, con SOC inicial del 100 % y sin aporte solar. En ese escenario se exige atender todos los equipos y comidas seleccionados, pero no recuperar el SOC inicial porque no hay recarga externa.
- Sólo los kits cuya evaluación independiente supera el balance y no dejan energía ni comidas sin atender aparecen certificados en la pantalla de recomendaciones.
- En Comprobar, la persona puede exigir por separado una prueba continua de 24 horas como condición adicional; no se activa por una etiqueta histórica.
- La búsqueda y la pantalla de comprobación deben utilizar el mismo constructor/evaluador; no duplicar hora inicial, SOC, reserva o reglas de cocina.

## 3. Selección de cargas

- El único conjunto de cargas recomendado es la lista completa de equipos y actividades que la persona dejó seleccionados en su vivienda.
- Una vivienda nueva marca inicialmente nevera, ventilador, bombillas LED, carga de teléfonos móviles y router.
- La persona puede añadir o quitar equipos; ninguna etiqueta de consumo ni prioridad interna oculta equipos seleccionados.
- Los campos históricos `recommendationTier` se conservan sólo para compatibilidad de instalaciones antiguas y no controlan la selección, recomendación o comprobación.
- El perfil utilizado para simular no debe modificar la vivienda original guardada.
- Si los componentes no tienen ofertas en la provincia seleccionada, no se debe presentar un kit mezclado con ofertas de otra provincia.

## 4. Baterías, paneles e inversor

- La búsqueda modular calcula el banco mínimo con energía nocturna × autonomía y la potencia de descarga requerida.
- La recomendación modular estándar limita la energía AC útil del banco a un día de consumo total y a un máximo de 5 módulos. Es una regla de producto/búsqueda, no una incompatibilidad física universal.
- Una estación integrada usa exactamente una unidad y no admite sustituir su batería o inversor internos. La cota modular de una jornada no se le aplica.
- La búsqueda de paneles explora hasta 30 módulos por combinación, respetando potencia máxima FV, tensión de string, MPPT, corriente y reparto equilibrado.
- El mínimo energético FV usa el perfil de producción conservador del simulador; la simulación temporal sigue siendo la autoridad.
- La reserva de inversor al 80 % es una heurística de selección estándar. Entre 80 % y 100 % no se debe etiquetar como incompatibilidad física por ese motivo; por encima de 100 % sí se excede la potencia continua declarada.
- Amplitud y duración de arranque se comprueban frente a los datos disponibles del inversor. Una duración estimada por plantilla no es una curva medida del aparato.

## 5. Fichas técnicas y ofertas comerciales

Este contrato debe permanecer explícito:

- `PanelSpec`, `BatterySpec`, `InverterSpec` y `PowerStationSpec` contienen datos técnicos, no precio, moneda ni vendedor.
- `Offer` asocia una cotización comercial con un `equipmentId`. Un mismo equipo puede tener varias ofertas de vendedores, monedas, fechas y provincias distintas.
- `OFFERS` son ofertas publicadas y versionadas en el código. `AppState.offers` son ofertas registradas por el usuario y persisten sólo en el dispositivo.
- La provincia elegida filtra ofertas y SKUs elegibles. No usar precios de otra provincia para completar una cesta.
- Una oferta puede no tener precio ni fecha. «A consultar» no equivale a coste cero ni a precio estimado.
- No inventar stock, disponibilidad, vendedor, fecha, garantía ni especificaciones.
- La migración v9 → v10 conserva el precio antiguo pero lo convierte en oferta con vendedor por confirmar, fecha desconocida y provincias vacías.
- No hay sincronización de ofertas locales entre dispositivos.
- La política actual elige el menor precio positivo por SKU y moneda; la fecha sólo desempata importes iguales. No existe todavía una caducidad automática.

## 6. Costes y frontera Pareto

- El precio de un kit modular se calcula con `kitPrices()` desde ofertas de la provincia elegida. No se lee de la ficha técnica.
- Cada componente debe tener precio positivo en una misma moneda para formar un total completo.
- Se puede combinar el mejor precio de cada componente aunque proceda de vendedores distintos; la interfaz conserva el vendedor de cada parte.
- USD y CUP se calculan por separado. Nunca mezclar monedas ni convertir implícitamente.
- Si sólo hay un total completo en una moneda, puede participar en Pareto. Si hay totales en las dos monedas, ambos se muestran pero el coste no se compara. Si falta precio completo, tampoco se inventa.
- La dominancia compara Wp FV, energía AC útil de batería, potencia AC continua y coste comparable. No debe afirmar dominancia económica entre bases de precio distintas (incluido un kit con precio frente a otro sin precio).
- Las estaciones y los kits modulares conservan fronteras de arquitectura separadas.
- El precio puede eliminar una opción dominada, pero no rescata un kit que falla una condición eléctrica o temporal.
- La prioridad escalar ordena la presentación; no elimina opciones no dominadas.

## 7. Estaciones y paquetes cerrados

- Una estación es un SKU integrado con batería e inversor internos; no se divide al recomendar, mostrar o cotizar.
- El precio de estación corresponde a la unidad completa; el kit añade los paneles y no vuelve a cobrar los componentes internos.
- Un `CommercialKit` representa un paquete indivisible. Se comprueba como una unidad, usa su precio total declarado y no se incluye en el producto cartesiano de componentes sueltos.

## 8. Persistencia

- El esquema local actual es v10, clave `calculadora-solar-cuba:v10`.
- Antes de modificar datos persistidos, revisar `loadState`, `saveState`, sanitizadores y migraciones en `src/domain/persistence/storage.ts`.
- No eliminar ni reinicializar viviendas, instalaciones, fichas, ofertas o historial por un cambio de interfaz.
- Eliminar una ficha local debe eliminar las ofertas locales asociadas a ese `equipmentId`.
- Los resúmenes de UI deben derivarse de la fuente de verdad, sin duplicar el precio en una ficha técnica.

## 9. Interfaz, navegación y offline

- El selector de provincia debe estar accesible desde el menú secundario de móvil y escritorio.
- El menú secundario también permite revisar una oferta, abrir Mis equipos y administrar viviendas.
- Los destinos principales de navegación y el progreso de cuatro etapas (provincia, equipos, kits, resultado) deben seguir coherentes con `src/App.tsx`. La ruta histórica `/comprobar` debe abrir Resultado como alias, no una pantalla separada.
- Mantener accesibles Aprender, Equipos, Instalador y las herramientas avanzadas.
- No prometer sincronización o disponibilidad comercial que el producto no implemente.
- El build Android incluye los recursos de app y el catálogo/ofertas versionados; los enlaces externos, WhatsApp y compartir mediante KV necesitan conexión.

## 10. Pruebas que protegen los contratos

- `src/domain/recommender/recommend.test.ts`: cargas seleccionadas, simulaciones y frontera Pareto.
- `src/domain/recommender/kitPrice.test.ts`: vendedores distintos, monedas, estaciones y precio incompleto.
- `src/domain/recommender/alternatives.test.ts`: búsqueda complementaria y ofertas comerciales.
- `src/domain/catalog/showcase.test.ts`: filtros por provincia y ofertas.
- `src/domain/persistence/storage.test.ts`: esquema v10 y migración de precios antiguos.
- `src/domain/calculator/sizing.test.ts`: precio del dimensionamiento comparativo desde ofertas.
- `src/test/themeAndNav.test.tsx`: navegación y administración de viviendas desde el menú.

Al cambiar cualquiera de estos contratos, actualiza las pruebas y la documentación específica en el mismo PR.
