# Arquitectura de Fotovolt Cuba

> Mapa contrastado con la implementación de la rama de trabajo del PR #13, revisión 22-12-2026. Los nombres de archivo y las responsabilidades se comprobaron en el código de esa revisión; el código de la rama que se esté modificando sigue siendo la autoridad.

## 1. Capas y dependencias

~~~text
src/App.tsx
  ├─ app/AppContext.tsx ─ persistence/storage.ts (estado local v10)
  ├─ screens/
  │   ├─ NeedsWizard.tsx / Recommendations.tsx
  │   ├─ KitCheck.tsx / KitCheckResult.tsx
  │   ├─ Catalog.tsx / Showcase.tsx
  │   └─ HouseholdWizard.tsx / SystemWizard.tsx / Result.tsx / Simulation.tsx
  └─ ui/

domain/
  household/  viviendas, cargas y selección editable
  core/       tipos técnicos y parámetros
  catalog/    fichas, estaciones, ofertas y paquetes cerrados
  geography/  provincias cubanas
  calculator/ consumo, demanda, batería, inversor, PV y dimensionamiento
  simulator/  evaluación temporal y escenarios de red
  recommender/ generación, compatibilidad, Pareto, precio y alternativas
  persistence/ saneamiento, migraciones y almacenamiento local
~~~

La UI presenta datos y llama a funciones de dominio. Los cálculos eléctricos, la búsqueda de candidatos y las reglas Pareto no deben duplicarse en componentes.

## 2. Fuentes de verdad

| Dato | Fuente de verdad | Persistencia/alcance |
| --- | --- | --- |
| Hogares e instalaciones | Modelos de `domain/household` y `domain/system` | Estado local del navegador/APK. |
| Especificaciones técnicas base | `domain/catalog/verifiedEquipment.ts`, `powerStations.ts` y referencias | Versionadas con el código; copias editables locales en Mis equipos. |
| Ofertas comerciales publicadas | `domain/catalog/offers.ts` (`OFFERS`) | Versionadas con el código y el despliegue. |
| Ofertas añadidas por usuario | `AppState.offers` | Locales al dispositivo; no sincronizadas. |
| Paquetes comerciales completos | `domain/catalog/commercialKits.ts` (`COMMERCIAL_KITS`) | Registros versionados; cada paquete permanece indivisible. |
| Provincia activa | `AppState.province` | Estado local persistido. |
| Resultados de cálculo | Funciones de calculator/simulator/recommender | Derivados; no sustituyen los modelos de origen. |

## 3. Modelo técnico y comercial

### Fichas técnicas

`src/domain/core/types.ts` declara `PanelSpec`, `BatterySpec`, `InverterSpec` y `PowerStationSpec`. Contienen magnitudes eléctricas, límites, parámetros de operación y procedencia. No tienen precio, moneda ni vendedor.

Una `PowerStationSpec` es una unidad integrada: contiene su `BatterySpec` y `InverterSpec` internos. Esos elementos no deben aparecer como artículos independientes al calcular el precio de la estación.

### Ofertas

`src/domain/catalog/offers.ts` declara `Offer` y los registros publicados `OFFERS`. Un `equipmentId` puede tener muchas ofertas. Cada oferta admite precio sin publicar, moneda, fecha opcional, provincias, teléfono y detalles.

`src/screens/Catalog.tsx` registra y elimina ofertas locales en `AppState.offers`. El estado se sanea en `src/domain/persistence/storage.ts`. La clave actual es `calculadora-solar-cuba:v10`; la migración v9 → v10 convierte precios de fichas antiguas en ofertas pendientes de confirmar vendedor, fecha y provincia.

### Paquetes comerciales

`CommercialKit` en `src/domain/catalog/commercialKits.ts` representa un paquete completo, su vendedor, provincias y precio total opcional. Se evalúa como paquete cerrado, no se descompone ni entra en la generación de combinaciones de componentes sueltos.

## 4. Mapa de módulos reales

| Responsabilidad | Implementación |
| --- | --- |
| Montaje y rutas hash | `src/main.tsx`, `src/App.tsx` |
| Estado y contexto compartido | `src/app/AppContext.tsx` |
| Tipos técnicos y parámetros | `src/domain/core/types.ts`, `core/defaults.ts` |
| Vivienda y selección de equipos | `src/domain/household/types.ts`, `quickProfiles.ts`; compatibilidad histórica en `household/tiers.ts` |
| Equipos técnicos | `src/domain/catalog/verifiedEquipment.ts`, `powerStations.ts` |
| Vitrina y ofertas | `src/domain/catalog/showcase.ts`, `catalog/offers.ts` |
| Paquetes cerrados | `src/domain/catalog/commercialKits.ts` |
| Provincias | `src/domain/geography/provinces.ts` |
| Consumo y dimensionamiento | `src/domain/calculator/` |
| Evaluación temporal | `src/domain/simulator/engine.ts`, `scenarioGrid.ts`, `gridScenarios.ts` |
| Generación de candidatos | `src/domain/recommender/candidateGeneration.ts` |
| Frontera y selección | `src/domain/recommender/recommend.ts` |
| Coste de kits | `src/domain/recommender/kitPrice.ts` |
| Alternativas complementarias | `src/domain/recommender/alternatives.ts` |
| Agrupación de tarjetas | `src/domain/recommender/groups.ts` |
| Ejecución en segundo plano | `src/domain/recommender/recommend.worker.ts`, `src/screens/Recommendations.tsx` |
| Persistencia/migración | `src/domain/persistence/storage.ts` |
| Biblioteca local | `src/screens/Catalog.tsx` |
| Catálogo público | `src/screens/Showcase.tsx`, `src/screens/showcase/details.tsx` |
| Tarjetas de recomendación | `src/screens/recommendations/KitCard.tsx`, `CommercialKitCard.tsx`, `KitAlternatives.tsx` |

## 5. Recomendador y responsabilidades

El recomendador recibe `CatalogInput`: fichas técnicas filtradas por provincia y las ofertas comerciales válidas para esa misma provincia. El flujo está en `recommend.ts` y `candidateGeneration.ts`; la interfaz no debe recrearlo.

La búsqueda genera pares de batería/inversor modulares y pares integrados de cada estación para la vivienda completa, sin filtrar equipos por perfiles. El banco modular usa una cantidad mínima por demanda nocturna/potencia y una cota estándar diaria, hasta cinco módulos. La estación integrada se considera como una unidad fija. El campo FV se filtra por potencia, strings y el mínimo energético conservador. Todos los kits deben superar los 24 escenarios horarios de retorno de red. La simulación continua de 24 h sin red sólo se añade cuando la persona activa expresamente ese requisito; no existe certificación automática de 48 h.

`kitPrices()` construye un total por moneda desde `Offer`, exige precio para cada SKU, puede combinar vendedores y conserva el desglose. USD y CUP nunca se convierten. La frontera Pareto incorpora el coste sólo si existe una única moneda completa y comparable. Las estaciones y los kits modulares mantienen fronteras de arquitectura independientes.

## 6. Pruebas de referencia

- `src/domain/recommender/recommend.test.ts`: cargas seleccionadas, escenarios horarios de red, prueba opcional de 24 h, Pareto, búsqueda contra fuerza bruta y paquetes cerrados.
- `src/domain/recommender/kitPrice.test.ts`: ofertas de vendedores distintos, monedas, estaciones y precios incompletos.
- `src/domain/recommender/alternatives.test.ts`: alternativas y ofertas comerciales.
- `src/domain/catalog/showcase.test.ts`: filtros por provincia.
- `src/domain/persistence/storage.test.ts`: esquema v10, ofertas locales y migración de precios antiguos.
- `src/domain/calculator/sizing.test.ts`: precio del dimensionamiento comparativo desde ofertas.

## 7. Cambios que requieren revisión transversal

Modificar una ficha técnica afecta la simulación, compatibilidad y recomendación. Modificar una oferta afecta vitrina, selección provincial, precio de kits y Pareto. Modificar una estación afecta el sistema integrado, el precio como SKU y la comprobación MPPT. Modificar persistencia requiere migración y pruebas de datos anteriores. No tratar estas áreas como cambios visuales aislados.
