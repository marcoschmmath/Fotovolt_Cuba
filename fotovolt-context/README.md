# Contexto técnico — Fotovolt Cuba

Este directorio reúne contratos y mapas de implementación para agentes que trabajen en Fotovolt Cuba. Los documentos se actualizaron el 25-12-2026 contra la rama de trabajo del PR #13: flujo de selección editable, recomendador provincial sin certificación automática de autonomía, prueba opcional de 24 h sin red, hasta quince alternativas complementarias, catálogo personalizado, separación de ofertas comerciales y persistencia v10.

Los documentos describen los archivos y flujos implementados en esa revisión. El código de la rama que se esté modificando y sus pruebas siguen siendo la autoridad si una implementación posterior cambia.

## Contenido

- `AGENTS.md`: procedimiento de trabajo, límites de producto y contratos de datos.
- `docs/ARCHITECTURE.md`: mapa real de capas, módulos y fuentes de verdad.
- `docs/DATA-FLOW.md`: recorridos de datos de vivienda, recomendación, ofertas, comprobación y contacto.
- `docs/INVARIANTS.md`: contratos eléctricos, de recomendación, precios y persistencia que deben protegerse.

## Fuentes de verdad

| Área | Archivo de referencia |
| --- | --- |
| Navegación y rutas | `src/App.tsx` |
| Estado compartido | `src/app/AppContext.tsx` |
| Tipos de equipos técnicos | `src/domain/core/types.ts` |
| Ofertas comerciales publicadas | `src/domain/catalog/offers.ts` |
| Ofertas locales | `AppState.offers` en `src/domain/persistence/storage.ts` |
| Paquetes comerciales cerrados | `src/domain/catalog/commercialKits.ts` |
| Provincias | `src/domain/geography/provinces.ts` |
| Recomendador | `src/domain/recommender/recommend.ts` |
| Cálculo de precios | `src/domain/recommender/kitPrice.ts` |
| Alternativas complementarias | `src/domain/recommender/alternatives.ts` |
| Persistencia y migraciones | `src/domain/persistence/storage.ts` |
| Interfaz de recomendación | `src/screens/Recommendations.tsx` |

## Modelo de datos que no debe confundirse

Una ficha técnica identifica un equipo y contiene sus características eléctricas. Una oferta es una cotización de ese equipo con vendedor, precio opcional, moneda, fecha y provincia. Varias ofertas pueden apuntar al mismo `equipmentId`. Ni la ficha técnica ni los parámetros eléctricos deben almacenar precio, moneda o vendedor.

Las ofertas versionadas en el repositorio (`OFFERS`) y las ofertas introducidas por el usuario (`AppState.offers`) son fuentes distintas. Las segundas son locales al navegador o APK; no se sincronizan entre dispositivos.

## Contrato del recomendador

- El flujo principal es provincia → selección de equipos → kits → comprobación → resultado.
- Una vivienda nueva empieza con nevera, ventilador, bombillas LED, móviles y router seleccionados; el usuario puede añadir o quitar cualquier equipo.
- El recomendador recibe la vivienda completa y no filtra cargas por perfiles o etiquetas heredadas.
- Las fichas candidatas y sus ofertas se filtran a la provincia elegida.
- Los kits modulares y las estaciones integradas se evalúan como arquitecturas separadas.
- Los kits modulares exploran hasta 30 paneles y 5 baterías por combinación; son límites de búsqueda/producto.
- El banco modular se dimensiona con energía nocturna y potencia de descarga, y el tamaño estándar se limita a una jornada de consumo. Esta heurística no se aplica a la capacidad fija de una estación.
- Todos los kits deben superar los 24 escenarios horarios de retorno de red. La prueba continua de 24 h sin red sólo se ejecuta cuando la persona la activa expresamente antes de recomendar; no hay una certificación automática de autonomía.
- La frontera Pareto compara magnitudes físicas y coste sólo si la cesta está completa en una única moneda.
- USD y CUP se calculan y muestran por separado, nunca se convierten automáticamente.
- «Otros modelos» es una búsqueda complementaria de hasta quince opciones distintas, si hay suficientes modelos elegibles que superen las comprobaciones; no es una segunda frontera Pareto.

El documento específico es `docs/recommender-decisions.md`. Leerlo antes de cambiar filtros, fórmulas, límites, prioridades o la frontera.

## Regla de mantenimiento

Cuando cambie un contrato de datos, persistencia o recomendación, actualizar en el mismo PR el documento específico (`docs/recommender-decisions.md`, `docs/provinces-and-offers.md` o `docs/power-stations.md`) y los mapas de este directorio que dependan de él. Mantener explícitas las limitaciones no implementadas, incluida la ausencia de caducidad automática de cotizaciones.
