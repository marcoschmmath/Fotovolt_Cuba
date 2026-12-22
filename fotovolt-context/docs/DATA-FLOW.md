# Flujo de datos de Fotovolt Cuba

> Flujo contrastado con la implementación del PR #11 a 22-12-2026. Los diagramas resumen dependencias actuales; no sustituyen el seguimiento del código cuando cambie la rama.

## 1. Flujo de recomendación

~~~mermaid
flowchart TD
  A[Usuario elige provincia] --> B[AppState.province]
  C[Perfil rápido o vivienda guardada] --> D[NeedsWizard / Recommendations]
  B --> E[Combinar OFFERS + AppState.offers]
  E --> F[Filtrar ofertas por provincia]
  F --> G[Seleccionar fichas técnicas por equipmentId]
  D --> H[RecommendationWorkerRequest]
  G --> H
  H --> I[Generar combinaciones modulares y estaciones]
  I --> J[Compatibilidad eléctrica y strings/MPPT]
  J --> K[Suelo energético FV y límites de batería]
  K --> L[24 escenarios de red]
  L --> M{Nivel blackout?}
  M -- sí --> N[Simulación adicional de 24 h sin red]
  M -- no --> O[Continuar]
  N --> P[Frontera Pareto por arquitectura]
  O --> P
  P --> Q[kitPrices por moneda]
  Q --> R[KitCard y otras alternativas]
  R --> S[Guardar instalación seleccionada]
  S --> T[Comprobar y resultado]
~~~

La UI no calcula compatibilidades ni simula candidatos. Envía hogar, catálogo técnico provincial, ofertas provinciales, parámetros y niveles al worker. Si el worker no está disponible, `Recommendations.tsx` ejecuta el flujo alternativo por pasos.

## 2. Vivienda y niveles de cargas

Los perfiles se definen en `domain/household`. `householdForTier()` construye la vista de cargas para cada nivel sin modificar la vivienda guardada:

- `essential`: críticas y las marcadas como esenciales por la noche; las comidas sólo se reducen si existe combustible alternativo y la política de cocina permite sustituirlas.
- `normal`: excluye cargas discrecionales.
- `blackout`: conserva todas las cargas y actividades.

El nivel no determina por sí mismo una potencia mínima de inversor ni una autonomía de 24 h, excepto el requisito adicional del nivel `blackout`.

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

El comprobador usa el mismo evaluador temporal que el resto de la aplicación. Todos los niveles deben superar los 24 horarios de retorno de red. `blackout` añade el escenario continuo de 24 h sin red. Cada escenario debe cubrir las cargas y comidas; el retorno de red debe recuperar el SOC inicial.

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

Cuando el usuario elige un kit, `Recommendations.tsx` guarda una instalación ligada a la vivienda y conserva el nivel de recomendación. Para un paquete comercial cerrado guarda también `commercialKitOfferId`. A continuación navega a `/comprobar` y a `/resultado-kit`.

La persistencia reside en `domain/persistence/storage.ts` y utiliza `calculadora-solar-cuba:v10`. Las fichas personalizadas y ofertas locales persisten en el navegador/APK, pero no se sincronizan entre dispositivos. La migración v9 → v10 preserva los precios antiguos como ofertas pendientes de completar.

## 8. Contacto y compartir

El contacto puede reutilizar la vivienda, la instalación y el resultado seleccionados. El compartir simulación es un flujo con consentimiento distinto al catálogo: genera un enlace temporal mediante Pages Functions/KV, con caducidad de 24 horas. No confundir las ofertas locales con datos compartidos automáticamente.
