# Fotovolt Cuba

Aplicación web progresiva (PWA) para estimar y comparar instalaciones fotovoltaicas residenciales en Cuba. Permite configurar el consumo de una vivienda, definir instalaciones con equipos del catálogo, analizar escenarios de disponibilidad de la red y revisar ofertas técnicas.

Los cálculos son estimaciones preliminares basadas en los datos y supuestos introducidos. No sustituyen un levantamiento de cargas, la comprobación de fichas técnicas ni el diseño y la puesta en servicio por personal cualificado.

## Estado actual

La rama principal contiene una aplicación funcional con:

- Perfiles de vivienda y selección/edición de electrodomésticos.
- Configuración de hábitos y actividades de cocina.
- Creación y comparación de instalaciones fotovoltaicas.
- Catálogo local editable de paneles, baterías e inversores.
- Comprobaciones de configuración de strings/MPPT y compatibilidad de inversores.
- Simulación energética con escenarios horarios de retorno de la red y apagón total.
- Comprobación de ofertas introducidas manualmente.
- Pantalla **Aprender** (`/aprender`, desde Inicio): conceptos básicos (W, kWh, Ah, inversor, BMS…) con ejemplos interactivos. Los cálculos viven en `src/domain/learn/examples.ts` y el texto de las lecciones en `src/screens/learn/lessons.ts`.
- **Consumo de la etiqueta**: en el perfil de cada equipo se puede escribir el consumo en kWh por año, mes o día (en vez de la potencia). La potencia mientras funciona se deduce con las horas de uso y el ciclo de trabajo (`effectivePowerW` → `calculator/consumption.ts`), así la energía diaria es la de la etiqueta. Las conversiones (año ÷ 365, mes ÷ 30,4, ×1.000 para Wh) son las mismas que explica Aprender.
- **Aprender por temas y enlaces rápidos**: `/aprender?tema=<tema>&desde=<ruta>`. Cada zona puede enlazar con su tema con `<LearnLink>`; Aprender lo muestra primero y, al salir (flecha de volver o botón «Volver a …»), devuelve a la zona de origen. La ruta de vuelta se valida en `domain/learn/topics.ts` (sólo zonas internas conocidas). Zonas ya enlazadas: Mi casa (3 pasos) y Kits recomendados.
- Historial local de resultados y datos persistidos en el navegador.
- Información de contacto del instalador y enlaces de llamada/WhatsApp.
- PWA con precarga en segundo plano del flujo Casa → Sistema → Resultado y simulación animada.

**No forman parte de la versión integrada en `master`:** recomendación automática de kits a partir del catálogo, marketplace, cuentas de usuario, sincronización entre dispositivos o backend centralizado. La implementación experimental del recomendador que existió en una rama/PR anterior fue descartada y no se considera código aprobado para integrar.

## Recorrido

La barra inferior sigue tres pasos, **Mi casa → Sistema → Resultado**, además de Inicio e Instalador. Los cambios de una casa se guardan solos; crear, duplicar, renombrar o eliminar casas está en **Inicio → Administrar casas**. El catálogo y la revisión de ofertas se abren desde Inicio.

## Kits recomendados

`src/domain/recommender` descarta sin simular las combinaciones eléctricamente inválidas, ordena el resto por coste mínimo posible y busca por bisección el menor número de paneles que cumple. Con precios completos en una misma moneda ordena por precio; si faltan, por tamaño. Límites: 30 paneles y 8 baterías. No recomienda plantillas genéricas ni equipos copiados de ofertas.

Los tres niveles (*Lo imprescindible*, *Casa normal*, *Todo, aun sin corriente*) forman una escalera: cada kit tiene al menos un 10 % más de inversor o de batería que el anterior (`MIN_SIZE_STEP`), nunca menos de inversor, batería ni paneles, y los paneles se recalculan para el kit mayor. Si el catálogo no ofrece nada mayor que funcione, el nivel repite el kit y la pantalla agrupa los niveles idénticos en una sola tarjeta (`groups.ts`); un kit único se guarda con el nivel más completo.

## Requisitos

- Bun 1.4.5 o compatible con la versión indicada en el workflow.
- Git.

Bun es el único gestor de paquetes soportado por el proyecto.

## Desarrollo y verificación

```bash
bun install --frozen-lockfile
bun run dev
```

Si `dev` muestra un diseño antiguo, comprueba la URL que imprime Vite. Si usaste `preview` en ese mismo origen, abre las herramientas del navegador, anula el registro de `sw.js` y cierra las pestañas de ese origen antes de volver a abrirlo. No borres todos los datos del sitio: las viviendas e instalaciones se guardan en `localStorage`. Para evitar que ambas pruebas compartan caché, usa puertos distintos (`5173` para `dev`, `4173` para `preview`).

Comandos de verificación:

```bash
bun run test       # Suite Vitest
bun run build      # TypeScript y bundle de producción
bun run preview    # Vista local del bundle generado
```

GitHub Actions ejecuta instalación reproducible, tests y build en cada pull request dirigida a `master`, en cada push a `master` y manualmente mediante `workflow_dispatch`.

## Despliegue y PWA

El proyecto genera una aplicación estática en `dist/`, adecuada para Cloudflare Pages u otro hosting estático que sirva HTTPS y respete las rutas relativas de la aplicación.

Para probar localmente:

```bash
bun run build
bun run preview
```

El build genera `dist/sw.js` a partir de `public/sw.js` e incluye los chunks del flujo esencial y sus dependencias (`build/offlineFlow.ts`). La preparación empieza después del arranque; el flujo funciona sin conexión cuando termina la precarga. La vitrina, «Mis equipos», la guía y las demás pantallas secundarias se descargan al abrirlas. Prueba el resultado con `bun run build` y `bun run preview`; el servidor de desarrollo no registra el service worker.

Los cálculos se ejecutan en el navegador. Los datos de viviendas, instalaciones, catálogos personalizados e historial se guardan en `localStorage`; no se sincronizan con un servidor. Si el navegador rechaza un guardado, la interfaz muestra un aviso y los cambios recientes permanecen únicamente en memoria mientras siga activa la sesión.

## Información pública del instalador

Los datos públicos se definen en `src/domain/config/installerContact.ts`. Se incluyen en el JavaScript público y no existe una pantalla para editarlos desde la aplicación. Para actualizar la información del sitio oficial hay que modificar ese archivo y publicar una nueva versión.

La pantalla de contacto ofrece los canales configurados. La comprobación de una oferta es una herramienta local: no debe confundirse con un sistema de envío automático de presupuestos ni con un CRM.

## Equipos del catálogo

El catálogo inicial se define en `src/domain/catalog/verifiedEquipment.ts` y en las plantillas de referencia del dominio. Los visitantes pueden añadir, editar y eliminar modelos en su propio navegador. Los datos personalizados no modifican el catálogo inicial ni se comparten con otros usuarios.

Los datos de equipos deben contrastarse con la ficha técnica del modelo exacto. La disponibilidad comercial en Cuba, precios, garantías y servicio técnico deben verificarse antes de comprar.

### Vitrina pública (`/#/equipos`)

La vitrina es estática e independiente de **Mis equipos**. No tiene panel de edición ni necesita un servidor de archivos adicional.

1. Crea `public/images/equipos/` y guarda allí una foto del modelo exacto que tengas permiso de publicar. Usa preferiblemente WebP optimizado y nombres en minúsculas, sin espacios. Al reemplazar una foto, cambia el nombre del archivo (por ejemplo, `solis-8-v2.webp`) para evitar que aparezca una copia antigua en caché.
2. En `src/domain/catalog/showcaseMerchandising.ts`, añade a `SHOWCASE_PHOTOS` una entrada como esta (usa el ID de `verifiedEquipment.ts` o `showcase.ts`):

   ```ts
   'ver-inv-solis-8': { src: 'images/equipos/solis-8.webp', alt: 'Vista frontal del inversor Solis S6-EH1P8K-L-PLUS' },
   ```

   La ruta va sin `/` inicial ni `public/`. Si falta la foto o no se puede cargar, la vitrina muestra una ilustración identificada como genérica.
3. En el mismo archivo, `FEATURED_DEFINITIONS` controla el texto y orden de los destacados (hasta tres). Cada destacado debe apuntar a un kit de `KIT_DEFINITIONS` que incluya ese equipo. Los kits son ejemplos sujetos a comprobaciones, no diseños para una vivienda concreta. Los precios y vendedores se actualizan en `OFFERS`, en `src/domain/catalog/showcase.ts`.
4. Prueba con `bun run dev` y abre `/#/equipos`. Los clientes verán los cambios en el siguiente despliegue habitual.

## Arquitectura

```text
src/
  domain/
    core/          Tipos, parámetros y valores de referencia
    calculator/    Energía, batería, PV, inversor y dimensionamiento
    simulator/     Simulación temporal, escenarios y evaluación
    catalog/       Catálogo de equipos y electrodomésticos
    household/     Perfiles de vivienda, cargas y cocina
    system/        Configuración de instalaciones
    persistence/   Estado local versionado y migraciones
    config/        Datos públicos del instalador
  app/             Contexto de estado y hooks de cálculo
  ui/              Componentes, iconos y visualizaciones
  screens/         Pantallas y asistentes
public/            PWA, service worker, fuentes e iconos
```

Puntos de entrada y pantallas principales:

| Archivo | Responsabilidad |
| --- | --- |
| `src/main.tsx` | Montaje de React, proveedor de estado y registro del service worker |
| `src/App.tsx` | Navegación y composición de pantallas |
| `src/app/AppContext.tsx` | Estado compartido y persistencia con debounce |
| `src/app/useCalculation.ts` | Resolución y evaluación de instalaciones |
| `src/domain/calculator/` | Cálculos de consumo, batería, paneles e inversores |
| `src/domain/simulator/engine.ts` | Simulación energética por intervalos |
| `src/domain/simulator/scenarioGrid.ts` | Evaluación de escenarios de red |
| `src/domain/persistence/storage.ts` | Carga, migración, saneamiento y guardado local |
| `src/screens/` | Inicio, vivienda, instalación, simulación, resultados, catálogo, oferta y contacto |

La interfaz presenta resultados del dominio; los cálculos eléctricos no deben duplicarse en componentes visuales.

## Modelo de simulación y límites

El simulador evalúa ventanas de retorno de la red de tres horas a lo largo del día y un escenario de apagón total. También compara comportamientos de cocina configurados en el perfil de vivienda. Los resultados dependen de los parámetros solares, eficiencias, límites del equipo, cargas y hábitos introducidos.

- La irradiación y las horas solares pico son supuestos configurables, no mediciones meteorológicas locales.
- Las potencias típicas de electrodomésticos son editables y deben sustituirse por datos de placa cuando estén disponibles.
- La conversión de BTU/h a potencia eléctrica es aproximada y depende del EER utilizado.
- Las comprobaciones técnicas solo pueden ser tan fiables como los datos introducidos en el catálogo.
- Una simulación no garantiza autonomía real ni sustituye las protecciones, conductores, puesta a tierra y verificaciones normativas de la instalación.

## Documentación de diseño

`DESIGN.md` describe los tokens visuales, tipografía, componentes, navegación y criterios de accesibilidad. Es una guía de diseño que debe mantenerse alineada con las pantallas implementadas; no constituye evidencia de que se hayan realizado pruebas visuales automatizadas.
