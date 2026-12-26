# Fotovolt Cuba

Aplicación web progresiva para planificar y comprobar sistemas fotovoltaicos residenciales en Cuba. El usuario puede describir una vivienda, seleccionar su provincia, explorar kits compatibles, revisar una oferta o instalación y consultar la simulación energética.

Los resultados son estimaciones del modelo y dependen de la calidad de los datos introducidos. No sustituyen la inspección de la vivienda, la ficha técnica del modelo exacto, el diseño de protecciones y conductores ni la puesta en servicio por personal cualificado.

## Funcionalidades actuales

- Flujo guiado **Provincia → equipos de la vivienda → Kits → Resultado**, con accesos a las herramientas avanzadas de instalación y simulación.
- Una vivienda nueva parte con nevera, ventilador, bombillas LED, móviles y router seleccionados. La persona puede añadir o quitar equipos antes de calcular; el recomendador utiliza exactamente esa selección.
- Selector de provincia persistente. La búsqueda de kits no comienza hasta que se elige dónde se necesitan los equipos.
- Recomendador local ejecutado en Web Worker, con filtros eléctricos, comprobación de strings/MPPT, dimensionamiento FV conservador y simulación de escenarios horarios de red. La prueba continua de 24 horas sin red sólo se exige cuando la persona activa esa opción antes de buscar kits. Al seleccionar una recomendación, la comprobación final se ejecuta directamente y abre el resultado.
- Frontera de Pareto para configuraciones no dominadas, separada entre kits modulares y estaciones integradas. «Otros modelos» es una búsqueda complementaria de hasta quince opciones adicionales, si existen suficientes modelos distintos que superen los filtros técnicos y la simulación; no es una segunda frontera Pareto.
- Estaciones de energía portátiles como productos integrados: su batería e inversor internos no se sustituyen ni se cobran dos veces.
- Paquetes comerciales completos conservados como ofertas cerradas: se comprueban como unidad y no se descomponen en componentes sueltos.
- Catálogo público con fichas técnicas, ofertas por vendedor y precios publicados, y biblioteca local «Mis equipos» para añadir o editar equipos y registrar ofertas privadas/locales.
- El catálogo permite armar un kit personalizado sin salir de la página. El flujo puede usar paneles y una estación integrada; la selección modular separada necesita inversores con especificaciones verificadas, que aún deben incorporarse al catálogo público.
- Aprendizaje, contacto del instalador, comprobación de ofertas y compartir simulaciones mediante enlaces temporales.
- PWA y build Android con recursos locales; los flujos principales pueden utilizarse sin conexión después de instalar/precargar los recursos.

## Fichas técnicas y ofertas comerciales

El modelo separa explícitamente dos conceptos:

**Ficha técnica (`PanelSpec`, `BatterySpec`, `InverterSpec`, `PowerStationSpec`).** Identifica el modelo de equipo y contiene especificaciones eléctricas, límites, datos del fabricante y notas de verificación. No contiene precio, moneda ni vendedor.

**Oferta comercial (`Offer`).** Identifica una cotización concreta de un equipo mediante `equipmentId`, vendedor, precio opcional, moneda, fecha opcional, provincias y detalles. Varias ofertas pueden apuntar al mismo equipo sin duplicar su ficha técnica.

Las ofertas publicadas en el catálogo se mantienen en `src/domain/catalog/offers.ts`. Las que el usuario registra en **Mis equipos → Precios y vendedores** se guardan en `AppState.offers`, en el dispositivo actual. No existe sincronización de esas ofertas locales entre teléfonos ni un panel remoto de vendedores.

El recomendador filtra las ofertas por la provincia seleccionada y calcula un total por moneda. Para cada componente toma la oferta de menor precio disponible en esa moneda; el kit puede combinar vendedores y muestra el origen de cada parte. No mezcla USD y CUP ni aplica una tasa de cambio. Sólo utiliza el precio como dimensión de Pareto cuando el total está completo en una única moneda. Si hay totales en USD y CUP, ambos pueden mostrarse, pero no se comparan entre sí.

Las cotizaciones antiguas guardadas dentro de fichas técnicas se migran al esquema persistido v10 como ofertas pendientes de completar: vendedor por confirmar, fecha desconocida y sin provincia atribuida. No se usan para recomendar hasta completar la información comercial requerida.

## Kits y reglas de recomendación

El motor principal vive en `src/domain/recommender/`. Sus reglas, fórmulas, decisiones y límites están documentados en **[docs/recommender-decisions.md](docs/recommender-decisions.md)**; ese archivo es la referencia funcional específica del recomendador.

La búsqueda modular explora hasta 30 paneles y 5 baterías por combinación. Son límites del producto/buscador, no máximos eléctricos universales. El banco modular se dimensiona primero con la energía nocturna y la potencia de descarga, y la recomendación estándar limita su energía AC útil a una jornada de consumo. Esta cota comercial no se aplica a la batería fija de una estación integrada.

La compatibilidad técnica y la simulación son condiciones obligatorias; el coste no convierte en viable un kit que no cumple. La prioridad de presentación favorece configuraciones de menor tamaño útil, mientras que Pareto conserva intercambios reales entre capacidad física y precio comparable.

## Navegación principal
## Landing pública y aplicación

- `/` es la landing pública de presentación. Conserva su fotografía de portada y sus efectos de entrada al desplazarse, animaciones discretas y parallax suave de la imagen principal. Estos efectos se implementan con CSS e `IntersectionObserver`; respetan `prefers-reduced-motion` y no modifican el contenido ni la distribución.
- `/app/` es la aplicación React. Su pantalla Inicio no muestra la fotografía de portada ni en navegador ni en Android: ambas versiones comparten la misma composición. La fotografía de la landing pública no forma parte de la aplicación offline.


En escritorio la barra superior presenta **Inicio**, **Kits**, **Equipos**, **Aprender** e **Instalador**. En la barra inferior se muestran Inicio, Kits, Equipos e Instalador; Aprender permanece accesible desde la navegación superior y los enlaces contextuales. El menú secundario se mantiene disponible también en escritorio y contiene el selector de provincia, la comprobación de una oferta, Mis equipos y la administración de viviendas.

Rutas hash principales:

| Área | Ruta |
| --- | --- |
| Inicio | `/#/` |
| Provincia | `/#/necesidades` |
| Selección de equipos | `/#/hogar?nuevo=kit` |
| Kits recomendados | `/#/recomendar` |
| Comprobar un kit | `/#/comprobar` |
| Resultado del kit | `/#/resultado-kit` |
| Catálogo público | `/#/equipos` |
| Mis equipos | `/#/catalogo` |
| Revisar una oferta | `/#/oferta` |
| Aprender | `/#/aprender` |
| Instalador | `/#/contacto` |

La pantalla de selección de equipos se abre en `/hogar?nuevo=kit`; la administración de viviendas y las herramientas avanzadas de casa (`/hogar`), sistema (`/instalacion`), resultado (`/resultado`) y simulación (`/simulacion`) siguen disponibles.

## Persistencia y privacidad

Viviendas, instalaciones, preferencias, catálogos personalizados, historial y ofertas locales se guardan en el almacenamiento local del navegador o de la APK. No se sincronizan automáticamente entre dispositivos.

El esquema actual de estado es v10, con clave `calculadora-solar-cuba:v10`. Las migraciones deben conservar la información anterior; no reinicies el almacenamiento como solución a cambios de interfaz o de modelo.

Los enlaces de simulación compartida son un flujo distinto: envían un JSON sólo después del consentimiento del usuario y usan Cloudflare Pages Functions/KV con caducidad de 24 horas. Consulta [docs/temporary-simulation-sharing.md](docs/temporary-simulation-sharing.md).

## Requisitos y desarrollo
## Versión de la aplicación

La versión inicial prevista es **0.1.0** (prelanzamiento). Se define en `package.json` y se muestra en el menú secundario de la aplicación. La APK publicada toma su `versionName` de la etiqueta de GitHub (por ejemplo, `v0.1.0`); el workflow genera un `versionCode` creciente para Android. Mantén alineados `package.json` y la etiqueta de cada publicación.

La identidad visual usa `assets/brand/logo.svg` como fuente vectorial única. `bun run dev` y `bun run build` generan los iconos PWA desde esa fuente; `bun run android:setup` genera también los iconos adaptativos nativos de Android. El favicon de la landing y el icono de `/app/` usan el mismo símbolo, sin el logotipo del instalador.


- Bun 1.4.5 o la versión fijada por los workflows.
- Git.
- Bun es el gestor de paquetes soportado.

Instalación y servidor local:

~~~bash
bun install --frozen-lockfile
bun run dev
~~~

Comprobaciones habituales:

~~~bash
bun run test
bun run build
bun run preview
~~~

Build web offline y APK de prueba:

~~~bash
bun run build:android
bun run android:debug
~~~

La compilación y descarga del APK también se ejecuta desde GitHub Actions, sin instalar Android Studio localmente. Los requisitos, artefactos, firma y publicación están en [docs/android-apk.md](docs/android-apk.md).

## Catálogo y actualización de datos

- Especificaciones técnicas verificadas y fuentes: `src/domain/catalog/verifiedEquipment.ts`, `powerStations.ts` y datos de referencia del catálogo.
- Equipos adicionales de la vitrina: `src/domain/catalog/showcase.ts`.
- Ofertas comerciales publicadas: `src/domain/catalog/offers.ts`.
- Paquetes comerciales completos: `src/domain/catalog/commercialKits.ts`.
- Provincias y validación: `src/domain/geography/provinces.ts`.
- Ofertas locales: `AppState.offers`, gestionadas desde `src/screens/Catalog.tsx`.

No infieras disponibilidad, precio, garantía, stock ni servicio técnico a partir de la existencia de una ficha técnica. Cada cotización puede caducar y debe confirmarse con el vendedor. Actualmente el motor elige el precio publicado más bajo por componente y moneda; todavía no aplica una política automática de caducidad de cotizaciones.

## Estructura del código

~~~text
src/
  domain/
    core/          Tipos técnicos, parámetros y valores de referencia
    calculator/    Consumo, baterías, PV, inversores y dimensionamiento
    simulator/     Simulación temporal y escenarios de red
    catalog/       Fichas técnicas, estaciones, ofertas y paquetes cerrados
    geography/     Provincias cubanas
    household/     Viviendas, cargas y selección inicial de equipos
    recommender/   Candidatos, comprobaciones, Pareto, precios y alternativas
    persistence/   Estado local v10, saneamiento y migraciones
  app/             Estado compartido, navegación y preparación offline
  ui/              Componentes, iconos y visualizaciones
  screens/         Inicio, necesidades, recomendación, catálogo, resultados y contacto
public/            PWA, service worker, fuentes, iconos y recursos locales
docs/              Decisiones técnicas, producto, Android y flujos
~~~

## Documentación del proyecto

- [Diseño visual y navegación](DESIGN.md)
- [Decisiones del recomendador](docs/recommender-decisions.md)
- [Provincias y ofertas](docs/provinces-and-offers.md)
- [Estaciones de energía](docs/power-stations.md)
- [Aplicación Android](docs/android-apk.md)
- [Separación landing/app](docs/landing-and-app.md)
- [Compartir simulaciones](docs/temporary-simulation-sharing.md)
- [Invariantes y arquitectura para agentes](fotovolt-context/README.md)
