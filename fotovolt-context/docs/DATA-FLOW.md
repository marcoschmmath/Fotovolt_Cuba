# Flujo de datos de Fotovolt Cuba

> Flujo contrastado con la implementación del PR #13 a 22-12-2026. Los diagramas resumen dependencias actuales; no sustituyen el seguimiento del código cuando cambie la rama.

## 1. Flujo de recomendación

~~~mermaid
flowchart TD
  A[Usuario elige provincia] --> B[AppState.province]
  B --> C[NeedsWizard]
  C --> D[HouseholdWizard: selección editable]
  D --> E[HouseholdProfile completo]
  B --> F[Combinar OFFERS + AppState.offers]
  F --> G[Filtrar ofertas por provincia]
  G --> H[Seleccionar fichas por equipmentId]
  E --> I[RecommendationWorkerRequest]
  H --> I
  I --> J[Generar kits modulares y estaciones]
  J --> K[Compatibilidad eléctrica y strings/MPPT]
  K --> L[Suelo energético FV y límites de batería]
  L --> M[24 escenarios de retorno de red]
  M --> N[Evaluación independiente de 48 h sin red]
  N --> O[Frontera Pareto por arquitectura]
  O --> P[kitPrices por moneda]
  P --> Q[KitCard y sección de certificación]
  Q --> R[Guardar instalación seleccionada]
  R --> S[Comprobar y resultado]
~~~

La UI no calcula compatibilidades ni simula candidatos. Envía la vivienda completa, catálogo técnico provincial, ofertas provinciales y parámetros al worker. Si el worker no está disponible, `Recommendations.tsx` ejecuta el flujo alternativo por pasos.

## 2. Selección de equipos

La vivienda nueva se crea con `createEssentialHouseholdProfile()` en `domain/household/quickProfiles.ts`. La selección inicial marca Nevera, Ventilador, Bombillas LED, Carga de teléfonos móviles y Router. El usuario puede añadir o quitar cualquier equipo antes de recomendar.

El worker recibe la vivienda con todos sus equipos y actividades. No se construye una vista filtrada por perfiles de consumo. `householdForTier()` permanece sólo como adaptador para compatibilidad con datos históricos: devuelve la vivienda sin modificarla. Un campo persistido `recommendationTier` no cambia la demanda calculada.

## 3. Fichas técnicas, ofertas y provincia

El flujo comercial tiene tres fuentes distintas:

1. **Fichas técnicas:** modelos eléctricos en `PanelSpec`, `BatterySpec`, `InverterSpec` y `PowerStationSpec`. No contienen precio ni vendedor.
2. **Ofertas publicadas:** `OFFERS` desde `src/domain/catalog/offers.ts`.
3. **Ofertas locales:** `AppState.offers`, registradas desde Mis equipos y persistidas en el dispositivo.

En cada búsqueda se combinan las ofertas publicadas y locales, se filtran las que incluyen `state.province`, y con sus `equipmentId` se seleccionan las fichas correspondientes. Si no hay provincia, la pantalla solicita elegirla y no inicia el recomendador.

Una oferta puede no tener precio o quedar «a consultar». La fecha puede faltar. Las ofertas antiguas de v9 migran con fecha desconocida, vendedor por confirmar y provincias vacías.

## 4. Generación y comprobación de kits

`candidateGeneration.ts` crea dos topologías sin mezclar sus piezas:

- Kit modular: una ficha de panel, batería suelta e inversor suelto.
- Estación: una ficha de panel más la pareja inseparable de batería/inversor de una `PowerStationSpec`.

Antes de simular se comprueban límites del inversor, batería/BMS, tensiones, MPPT, strings, potencia FV y dimensionamiento energético. La búsqueda modular explora hasta 5 módulos de batería y 30 paneles por combinación. La cota de una jornada del banco modular es una regla comercial estándar; no se aplica a estaciones integradas.

El recomendador usa el mismo evaluador temporal que el resto de la aplicación. Todos los kits deben superar los 24 horarios de retorno de red: cada escenario cubre los equipos y comidas seleccionados y recupera el SOC inicial. Además, cada kit recibe una evaluación independiente de 48 h continuas sin red, empezando con SOC al 100 % y sin aporte solar; en ese escenario se exige cubrir todos los equipos y comidas, sin exigir recuperar el SOC inicial. En la pantalla de comprobación, la persona puede activar por separado una prueba de aceptación de 24 h.

## 5. Coste por oferta

`kitPrices()` recibe un kit y las ofertas ya filtradas por provincia. Para cada moneda:

1. Enumera los SKUs necesarios y cantidades.
2. Para cada SKU elige la oferta positiva más barata en esa moneda; si hay empate de importe, prioriza la fecha más reciente conocida.
3. Exige que todos los componentes tengan precio en esa moneda.
4. Calcula el total y conserva vendedor, precio unitario, cantidad y fecha por componente.

Un kit puede combinar vendedores diferentes. La estación se trata como una unidad más los paneles; no se suman sus piezas internas. No se convierte CUP a USD ni USD a CUP.

Si hay un único total completo en una moneda, se puede utilizar como dimensión de coste Pareto. Si hay ambos totales, se muestran, pero el coste no se usa para comparar entre kits. Los paquetes `CommercialKit` tienen su propio precio total y se comprueban como oferta cerrada, sin recomponer sus piezas.

La fecha no tiene política de caducidad automática: actualmente sólo desempata ofertas con igual precio. Se debe recordar que el vendedor confirme vigencia y disponibilidad.

## 6. Vitrina y biblioteca de equipos

`Showcase.tsx` combina fichas de vitrina con `OFFERS` y `AppState.offers`. Una tarjeta que tiene más de una oferta muestra el número de ofertas y abre el detalle para comparar vendedor, provincia y precio; no selecciona un precio único arbitrario.

`Catalog.tsx` gestiona los equipos locales y una sección aparte de «Precios y vendedores». Registrar o eliminar una oferta no modifica la ficha técnica. Eliminar un equipo local elimina también las ofertas locales asociadas a su `equipmentId`.

## 7. Selección, persistencia y comprobación

Cuando el usuario elige un kit, `Recommendations.tsx` guarda una instalación ligada a la vivienda completa y navega a `/comprobar`. No se asigna un nivel de consumo nuevo. Para un paquete comercial cerrado guarda también `commercialKitOfferId`. `requireBlackout` sólo se guarda si la persona lo activa expresamente en la comprobación.

La persistencia reside en `domain/persistence/storage.ts` y utiliza `calculadora-solar-cuba:v10`. Los campos antiguos `recommendationTier` se preservan en instalaciones guardadas, pero ya no intervienen en las recomendaciones ni en las cargas comprobadas. Las fichas personalizadas y ofertas locales persisten en el navegador/APK, pero no se sincronizan entre dispositivos. La migración v9 → v10 preserva los precios antiguos como ofertas pendientes de completar.

## 8. Contacto y compartir

El contacto puede reutilizar la vivienda, la instalación y el resultado seleccionados. El compartir simulación es un flujo con consentimiento distinto al catálogo: genera un enlace temporal mediante Pages Functions/KV, con caducidad de 24 horas. No confundir las ofertas locales con datos compartidos automáticamente.
