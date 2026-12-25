---
name: Fotovolt Cuba
description: Planificador de instalaciones fotovoltaicas para viviendas en Cuba — Solar Cell Design
themes:
  white:
    background: "#ffffff"
    background-deep: "#f5f7fa"
    background-elevated: "#edf2f8"
    surface: "#ffffff"
    surface-raised: "#f4f7fc"
    surface-subtle: "#eef2f7"
    border: "#cbd5e2"
    control-border: "#78899f"
    accent-text: "#20449f"
    disabled-ink: "#5e6c80"
    text: "#17263c"
    muted: "#4b5e76"
    primary: "#204bb7"
    primary-ink: "#ffffff"
    solar: "#ffc857"
    solar-ink: "#261a00"
    storage: "#147265"
    demand: "#a23d21"
    grid: "#45668e"
  black:
    background: "#080d15"
    background-deep: "#05080d"
    background-elevated: "#101b28"
    surface: "#111d2a"
    surface-raised: "#192a3b"
    surface-subtle: "#0c1520"
    border: "#2d4359"
    control-border: "#4a6580"
    text: "#f3f6fa"
    muted: "#b2c2d2"
    primary: "#27bce7"
    primary-ink: "#041521"
    solar: "#ffc857"
    solar-ink: "#261a00"
    storage: "#38d6b8"
    demand: "#ff8c69"
    grid: "#7da8d6"
typography:
  body:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.5
  heading:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontWeight: 700
    letterSpacing: "-0.02em"
  data:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontVariantNumeric: "tabular-nums"
rounded:
  sm: "10px"
  md: "16px"
  button: "12px"
  pill: "999px"
---

# Solar Cell Design — Fotovolt Cuba

## Propósito y dirección visual

Fotovolt Cuba adopta la identidad **Solar Cell Design**, inspirada en los módulos y celdas de un panel solar fotovoltaico visto de cerca. El sistema combina una superficie fotovoltaica continua con dos variantes cromáticas (**Blanco** por defecto y **Negro**) y acentos luminosos de energía solar (`#ffc857`) y acción principal (`#204bb7` / `#27bce7`).

## Patrón de celdas fotovoltaicas

El fondo general (`body` y portada inicial en `index.html`) utiliza un patrón SVG inline (`--pv-pattern`, `240px × 288px`) con tres niveles visuales:

1. **Módulos fotovoltaicos:** contorno exterior de `240 × 288` con trazo de `1.5px` que agrupa un módulo completo de 16 celdas.
2. **Celdas individuales:** retícula regular de `4 × 4` celdas rectangulares (`60 × 72`), con ligeras variaciones tonales entre obleas, separaciones continuas y chaflanes en las esquinas donde convergen cuatro celdas.
3. **Detalles internos:** dos pistas conductoras verticales por celda (`x = 20` y `x = 40`, `0.7px`). En Blanco se usan obleas blancas y gris perla con líneas gris azuladas. Sus pistas tienen una opacidad de `0.09`, las divisiones de celda de `0.28` y el marco del módulo conserva `0.42`. Negro mantiene sus valores originales.

### Aplicación en superficies y tarjetas

- El patrón se mantiene continuo en `body` entre todas las rutas.
- Las tarjetas (`.block`, `.panel`, `.slot`, `.route__card`, `.menu-list`) utilizan fondos sólidos (`--surface` / `--surface-raised`) para garantizar máxima legibilidad en formularios, tablas y gráficas.
- Los botones nunca muestran el patrón directamente detrás del texto.

## Variantes de tema y persistencia

- **Blanco (`white`):** variante predeterminada, con fondo blanco, superficies opacas y texto oscuro. El cobalto queda para acciones y estados activos. `--border` separa superficies y `--control-border` delimita controles. Las preferencias `cobalt` anteriores abren Blanco; Negro conserva su preferencia.
- **Negro (`black`):** variante oscura de grafito y carbón con idéntica geometría y jerarquía.
- La preferencia se guarda en `localStorage` bajo la clave independiente `fotovolt:theme:v1` (`src/app/theme.ts`) y se aplica antes del primer render mediante un script inline en `index.html`, actualizando `data-theme` y `<meta name="theme-color">`.

## Navegación móvil y escritorio

La navegación principal se define en `src/App.tsx`:

- **Barra superior de escritorio:** cinco destinos: Inicio, Kits, Equipos, Aprender e Instalador. Incluye selector de tema y botón de menú secundario.
- **Móvil:** la barra inferior muestra Inicio, Kits, Equipos e Instalador. Aprender no ocupa un quinto botón inferior; sigue accesible desde la navegación superior y los enlaces contextuales.
- **Menú secundario, en móvil y escritorio:** se abre con el botón de la esquina superior. Contiene el selector de provincia, Revisar una oferta, Mis equipos y `HouseholdManager` (crear, duplicar, renombrar y eliminar viviendas).
- El panel lateral se cierra con Escape, el botón de cierre o clic fuera. El botón de menú vuelve a recibir el foco.
- La barra superior mantiene los temas Blanco y Negro. La navegación usa rutas hash y conserva el estado compartido.

En escritorio el menú lateral se posiciona bajo la cabecera y puede desplazarse sin ocultar las acciones de gestión de viviendas.

## Portada de Inicio

El bloque inicial reúne el título, la acción para iniciar o retomar, los pasos del recorrido y «Ya tengo una oferta». Si hay una instalación seleccionada, incluye el acceso al reproductor. «Recomiéndame un kit» aparece inmediatamente después de los pasos si la vivienda seleccionada tiene al menos un equipo registrado. La portada sigue la altura de su contenido, sin reservar una pantalla completa para la simulación. Los datos guardados siguen en ese flujo; después de una línea divisoria, «Equipos y servicios» muestra dos tarjetas equivalentes para Catálogo y Aprende. El contacto tiene un bloque independiente con el logo existente y los canales configurados; «Administrar casas» cierra Inicio en un acordeón discreto. El inicio de `/app/` no muestra fotografía de portada ni en navegador ni en Android, para mantener ambas versiones iguales. La landing pública `/` conserva su fotografía independiente; el diagrama interactivo se mantiene en Simulación.

## Contraste, responsive y recursos offline

- Todos los estados (`good`, `mid`, `bad`, `info`, `storage`, `demand`, `grid`) se comunican mediante color, borde, icono y texto explícito.
- Las cifras técnicas utilizan `font-variant-numeric: tabular-nums`.
- Probado para anchuras desde `320 px` hasta `1440 px` sin desplazamiento horizontal.
- La fuente `Space Grotesk`, los iconos SVG (`src/ui/icons.tsx`), el patrón fotovoltaico y el diagrama de la pantalla Simulación son locales y funcionan sin conexión tras la precarga del service worker (`build/offlineFlow.ts`, `public/sw.js`).

## Navegación y estructura implementadas

La experiencia principal de kits tiene cuatro etapas:

| Etapa | Ruta | Propósito |
| --- | --- | --- |
| Provincia | `/necesidades` | Elegir dónde se necesitan los equipos. |
| Equipos | `/hogar?nuevo=kit` | Editar la vivienda. Los cinco equipos esenciales aparecen seleccionados al crearla. También se puede activar la prueba opcional de 24 h sin red. |
| Kits | `/recomendar` | Comparar configuraciones para todos los equipos seleccionados. |
| Resultado | `/resultado-kit` | Al seleccionar un kit, la comprobación se ejecuta automáticamente y muestra aquí su resultado. `/comprobar` se conserva como alias para enlaces antiguos. |

El progreso aparece sólo en las rutas del flujo y permite volver a etapas anteriores. El usuario puede conservar y administrar varias viviendas desde el menú secundario.

Las herramientas avanzadas siguen disponibles: Mi casa (`/hogar`), Mi sistema (`/instalacion`), Resultado de instalación (`/resultado`) y Un día con tu sistema (`/simulacion`). Otras rutas de producto son Revisar una oferta (`/oferta`), Mis equipos (`/catalogo`), Catálogo público (`/equipos`), Aprender (`/aprender`) e Instalador (`/contacto`).

### Kits recomendados

`/recomendar` requiere una provincia y una vivienda con equipos seleccionados. Presenta una opción principal y otras configuraciones no dominadas para esa misma selección, kits comerciales cerrados y «Otros modelos». La prueba opcional de 24 h sin red sólo se añade cuando la persona la solicita.

- Las tarjetas de kit muestran la composición física y, cuando existe una cesta completa, un total por moneda.
- Si un kit combina vendedores, el resumen identifica qué proveedor aporta paneles, batería, inversor o estación.
- USD y CUP se muestran por separado; no se aplica conversión automática.
- Los precios no se toman de las fichas técnicas. Una ficha con varias ofertas no recibe un precio único arbitrario en la tarjeta de catálogo: se muestra el número de ofertas y el detalle abre la lista por vendedor.
- Los paquetes comerciales completos se presentan como una unidad indivisible.
- «Otros modelos» muestra hasta quince alternativas distintas, si existen candidatos compatibles, ordenadas por balance energético orientativo y proximidad al tamaño del kit principal. No representa una segunda frontera Pareto.
- Al seleccionar una tarjeta, se abre directamente el resultado. La comprobación final mantiene las verificaciones eléctricas y de escenarios; no hay una pantalla de «Comprobar mi kit» entre recomendaciones y resultado.

El resultado es orientativo, no un presupuesto vinculante ni una confirmación de stock. La explicación «Cómo seleccionamos estos kits» detalla las comprobaciones físicas, la simulación, las heurísticas y los límites de búsqueda.

## Componentes y visualizaciones

- Formularios con etiquetas visibles, unidades explícitas y ayudas junto al campo correspondiente.
- Rejilla del día (elemento distintivo): 24 botones, uno por hora de retorno de la corriente; cada uno muestra el % cubierto, no depende solo del color y abre el detalle.
- Veredicto: una sola frase (`src/app/verdict.ts`), igual en Inicio y Resultado, que no oculta el peor caso.
- Detalle técnico disponible, plegado en `<details>`.
- Indicadores que expliquen qué mide cada porcentaje o cantidad.
- Visualizaciones SVG alimentadas por los resultados reales del simulador.
- Avisos de estado con semántica accesible. El error de persistencia se muestra mediante un aviso con `role="alert"` y `aria-live="assertive"`.
- Acciones destructivas o que descarten datos deben ser claramente identificables.

No representar valores estimados como mediciones, ni datos desconocidos como equipos verificados.

## Responsive y accesibilidad

Diseñar primero para teléfonos, sin perder legibilidad en pantallas grandes. Formularios, tablas y controles deben caber en el viewport; no introducir scroll horizontal en la página como solución a una composición deficiente.

Criterios:

- Contraste suficiente entre texto, fondo y estados.
- Controles con etiquetas asociadas y foco visible.
- Áreas táctiles cómodas y separación entre acciones.
- Semántica HTML y ARIA adecuada; usar `aria-current="page"` solo en la ruta activa.
- Respetar `prefers-reduced-motion`.
- Los mensajes de error no deben depender exclusivamente del color.

Estos criterios son objetivos de diseño. Su cumplimiento debe comprobarse en navegadores y tamaños de pantalla reales.

## Verificación visual

No existe actualmente una suite E2E o de regresión visual automatizada declarada en las dependencias del proyecto. Los cambios visuales deben acompañarse de evidencia: capturas comparables en móvil y escritorio, revisión de navegación y comprobación de overflow, foco y estados de error.

La verificación de TypeScript, tests unitarios y build no reemplaza esta revisión visual.


## Aprender: guía contextual

La sección «Aprender» acompaña el recorrido principal de la aplicación. Se organiza por preguntas y decisiones del usuario, no como un catálogo de controles: consumo de la vivienda, conceptos eléctricos, componentes del kit, interpretación de resultados y comparación de alternativas.

- La explicación breve y el ejemplo aparecen juntos en cada tema.
- Las calculadoras se ubican junto al concepto que ilustran; no se agrupan en una zona independiente.
- La selección de temas utiliza controles compactos de navegación. El índice y cada tema son vistas distintas para no cargar todas las lecciones a la vez.
- Los enlaces contextuales desde formularios y resultados abren el tema correspondiente y conservan la ruta de retorno.
- La información de seguridad se presenta como orientación, sin sustituir la revisión de un instalador cualificado.
- Las fuentes externas ampliadas son opcionales; el contenido principal debe poder entenderse sin salir de la aplicación.
- La vista debe comprobarse en móvil y escritorio. Los tests y el build no sustituyen la evidencia visual.

### Vistas React

Los encabezados de trabajo comparten `ScreenHeading` y `src/ui/solar-views.css`: identifican el paso o herramienta sin perder la textura del fondo entre secciones. En escritorio, Mi casa separa la selección de equipos y la lista de la vivienda en dos columnas; en móvil se conserva el orden del asistente. Sistema da una lectura destacada a la potencia o capacidad de cada bloque. Resultado muestra el diagnóstico antes de los indicadores, y etiqueta el intervalo de cálculo de cada métrica. La simulación conserva su reproductor y reserva las proporciones del diagrama, incluso en pantallas pequeñas. Las vistas de oferta, biblioteca, kits, guía y contacto comparten las superficies y los tokens del mismo tema.
