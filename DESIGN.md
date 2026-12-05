---
name: Fotovolt Cuba
description: Planificador de instalaciones fotovoltaicas para viviendas en Cuba
colors:
  paper: "#f5f4ec"
  paper-2: "#ebe9dd"
  surface: "#ffffff"
  forest-900: "#08301f"
  forest-800: "#0f4a33"
  forest-700: "#1a5a45"
  lime: "#c9f169"
  lime-ink: "#416b16"
  sun: "#825b08"
  sun-bg: "#f2b83e"
  storage: "#23766c"
  pv: "#825b08"
  demand: "#a94f2f"
  demand-on-dark: "#eba08a"
  grid: "#5c7186"
  ink: "#0f2a1f"
  muted: "#4f6056"
  control-border: "#8f8d7c"
typography:
  display:
    fontFamily: "'Instrument Serif', Georgia, serif"
    fontSize: "2.25rem"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  display-hero:
    fontFamily: "'Instrument Serif', Georgia, serif"
    fontSize: "clamp(2.1rem, 7vw, 3.2rem)"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  stat:
    fontFamily: "'Instrument Serif', Georgia, serif"
    fontSize: "1.85rem"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.015em"
  body:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  body-emphasis:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "0.9rem"
    fontWeight: 400
    lineHeight: 1.45
  hint:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
    lineHeight: 1.45
  caption:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.45
  eyebrow:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.45
    letterSpacing: "0.06em"
  micro:
    fontFamily: "'Space Grotesk', system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.45
  data:
    fontFamily: "'Space Grotesk', monospace"
    fontVariantNumeric: "tabular-nums"
rounded:
  sm: "10px"
  md: "16px"
  button: "12px"
  pill: "999px"
spacing:
  xs: "0.35rem"
  sm: "0.7rem"
  md: "1.15rem"
  lg: "1.5rem"
components:
  btn-primary:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.forest-900}"
    rounded: "{rounded.button}"
    padding: "0.6rem 1.1rem"
    height: "3rem"
  btn-quiet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "0.6rem 1.1rem"
    height: "3rem"
  panel-paper:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "1.15rem"
  panel-dark:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "1.15rem"
  coverage-pill-good:
    backgroundColor: "#dcefc4"
    textColor: "#1f4d1c"
    rounded: "{rounded.pill}"
    padding: "0.15rem 0.45rem"
  coverage-pill-mid:
    backgroundColor: "#fbe5ad"
    textColor: "#5f4300"
    rounded: "{rounded.pill}"
    padding: "0.15rem 0.45rem"
  coverage-pill-bad:
    backgroundColor: "#f4cfc3"
    textColor: "#7d2411"
    rounded: "{rounded.pill}"
    padding: "0.15rem 0.45rem"
---
## Propósito y alcance

Fotovolt Cuba es una PWA orientada a personas que necesitan estimar y comparar instalaciones fotovoltaicas residenciales en Cuba. La interfaz debe permitir que un cliente entienda los resultados sin perder el acceso a los datos técnicos que necesita quien dimensiona la instalación.

Este documento describe la dirección visual y las reglas de interfaz. No sustituye la inspección de la implementación ni demuestra por sí mismo que una pantalla, interacción o criterio de accesibilidad esté terminado.

## Dirección visual

La dirección «Luz solar editorial» combina papel cálido, verde bosque, acentos solares y tipografía editorial. La jerarquía visual debe priorizar legibilidad, confianza y comprensión de los resultados. Evitar interfaces genéricas compuestas por tarjetas idénticas, gradientes decorativos o grandes superficies oscuras sin función.

## Tokens

Los colores, escalas tipográficas, radios y espaciado de referencia se documentan en este frontmatter. Los valores operativos se declaran como variables en `:root` de `src/styles.css`; ambos archivos deben mantenerse sincronizados. Al modificar tokens, comprobar contraste sobre la superficie real donde se utilizan.

- El verde bosque identifica la marca y estructura la navegación.
- El lima se reserva para acciones y acentos con contraste suficiente.
- Los tonos de demanda y almacenamiento deben conservar significados consistentes en tablas y gráficos.
- Los números técnicos deben utilizar cifras tabulares para facilitar comparaciones.

## Tipografía

- **Titulares y cifras destacadas:** Instrument Serif.
- **Texto, etiquetas y controles:** Space Grotesk.
- **Valores técnicos:** cifras tabulares, evitando cambios de ancho visual en tablas.

Las fuentes se sirven desde `public/fonts`. Mantener alternativas del sistema y evitar que la carga de fuentes bloquee la lectura.

## Navegación y estructura implementadas

La barra inferior tiene cinco destinos que siguen el recorrido. Cada uno abre lo que ya está guardado.

| Destino | Rutas relacionadas |
| --- | --- |
| Inicio | `/`, `/oferta`, `/catalogo` |
| Mi casa | `/hogar` |
| Sistema | `/instalacion` |
| Resultado | `/resultado`, `/simulacion` |
| Instalador | `/contacto` |

La aplicación utiliza navegación basada en hash. `/mas` se conserva solo como alias de Inicio para enlaces antiguos. La acción principal de cada paso queda en una barra fija sobre la navegación.

- **Inicio:** los tres pasos con su estado, oferta, catálogo, sistemas de la casa, instalador y gestión de casas y resultados guardados (plegada).
- **Mi casa:** Equipos → Costumbres → Revisar, con autoguardado.
- **Sistema:** paneles, batería e inversor, y una sola comprobación; las hipótesis quedan plegadas.
- **Resultado:** veredicto en lenguaje llano, las 24 horas de retorno y después el detalle.
- **Un día con tu sistema:** reproducción animada, opcional desde el resultado.
- **Revisar una oferta:** los mismos tres bloques de equipo y el resultado debajo.
- **Catálogo** e **Instalador**.

**Kits recomendados** (`/recomendar`, desde Inicio, Mi casa o Sistema): tres niveles calculados en el dispositivo. Cada tarjeta dice qué equipos no incluye y avisa si el orden no usa precios. Es una orientación, no un presupuesto.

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
