# Memoria para bichi

- Rediseño integral de Fotovolt Cuba — Identidad Solar / Azul Cobalto y Negro

## 1. Visión del proyecto

Quiero realizar un rediseño visual integral de Fotovolt Cuba.

La aplicación debe pasar de su identidad visual actual a una estética tecnológica, moderna y profesional, inspirada directamente en los paneles fotovoltaicos y los sistemas eléctricos.

Utiliza como referencias las dos capturas de diseño proporcionadas:

- Versión móvil: encabezado compacto, contenido centrado, pasos verticales y navegación inferior.
- Versión escritorio: navegación superior horizontal, hero de dos columnas y pasos del recorrido distribuidos en una fila.

No quiero una copia literal de las capturas. Quiero que adaptes su estructura y lenguaje visual a la aplicación real, con una identidad propia, coherente y mejor ejecutada.

### Idea visual principal

La característica gráfica más importante será el fondo.

**Quiero que la superficie de la aplicación recuerde a las celdas de un panel solar fotovoltaico visto de cerca.**

No quiero una cuadrícula genérica de cuadrados ni un patrón tecnológico aleatorio.

El usuario debe reconocer visualmente que está mirando una superficie formada por módulos fotovoltaicos y celdas regulares.

La inspiración debe estar presente en toda la aplicación, pero sin dificultar la lectura.

### Objetivos

1. Crear una identidad visual reconocible para Fotovolt Cuba.
2. Mejorar la presentación de Inicio y facilitar que el usuario comience a configurar su vivienda.
3. Dar una apariencia profesional a todas las pantallas.
4. Conseguir una experiencia excelente tanto en móvil como en escritorio.
5. Sustituir las ilustraciones de casas actuales por visualizaciones técnicas más interesantes.
6. Conservar íntegramente las funcionalidades y la fiabilidad del simulador.
7. Mantener el funcionamiento offline y el rendimiento de la aplicación.

No quiero un simple cambio de colores, bordes y sombras. Se trata de un rediseño completo del lenguaje visual y de la composición de las pantallas.

---

# 2. Auditoría inicial obligatoria

Trabaja sobre el repositorio local actual.

El último estado de referencia conocido está en `master`, con el commit `d5ac346`, que introdujo cambios importantes en la carga inicial, CSS, PWA, catálogo, cálculos y simulaciones.

No asumas que la copia local sigue exactamente en ese commit: compruébalo antes de empezar.

Ejecuta:

```bash
git status
git branch --show-current
git log -5 --oneline
```

No sobrescribas ni descartes cambios locales.

Inspecciona especialmente:

### Aplicación y navegación

- `src/App.tsx`
- `src/main.tsx`
- `src/app/AppContext.tsx`
- `src/app/selection.ts`
- `src/app/prepareOfflineFlow.ts`
- `src/app/EquipmentBoundary.tsx`
- `src/app/draftStash.ts`

### Sistema visual

- `DESIGN.md`
- `index.html`
- `src/styles.css`
- `src/desktop.css`
- `src/ui/touch.css`
- `src/ui/components.tsx`
- `src/ui/icons.tsx`

### Inicio y pantallas

- `src/screens/Home.tsx`
- `src/screens/home/HomeEnergy.tsx`
- `src/screens/home/HomeVerdict.tsx`
- `src/screens/HouseholdWizard.tsx`
- `src/screens/SystemWizard.tsx`
- `src/screens/Simulation.tsx`
- `src/screens/Result.tsx`
- `src/screens/OfferCheck.tsx`
- `src/screens/Recommendations.tsx`
- `src/screens/Catalog.tsx`
- `src/screens/Showcase.tsx`
- `src/screens/Learn.tsx`
- `src/screens/Contact.tsx`

### PWA y despliegue

- `vite.config.ts`
- `build/offlineFlow.ts`
- `public/sw.js`
- `public/manifest.webmanifest`

### Pruebas

Inspecciona las pruebas de arquitectura, navegación, interfaces, formularios, persistencia y flujos de la aplicación.

Antes de modificar código, entiende cómo funcionan los destinos actuales, los datos persistidos y la carga diferida de las pantallas.

No reconstruyas funcionalidades que ya existen.

---

# 3. Nueva identidad: Solar Cell Design

La nueva identidad visual se basará en tres elementos:

1. Superficie de celdas fotovoltaicas.
2. Paleta azul cobalto / negro.
3. Acentos luminosos inspirados en la generación solar y los flujos eléctricos.

El resultado debe parecer un producto tecnológico especializado en energía, no una plantilla de dashboard genérica.

## 3.1. Las dos variantes del tema

Implementa dos variantes:

- **Azul Cobalto:** variante principal, más luminosa y con mayor presencia del azul.
- **Negro:** variante oscura, con fondos casi negros y superficies de grafito.

El tema Azul Cobalto debe ser el predeterminado.

Importante: no interpretes Azul Cobalto como una interfaz blanca convencional. La identidad debe seguir teniendo una superficie azul reconocible, con texto claro y tarjetas contrastadas.

La variante Negro debe conservar exactamente la misma estructura, geometría del fondo y jerarquía visual. Solamente cambia la paleta.

### Paleta inicial de referencia

Los valores son puntos de partida, no restricciones inamovibles. Ajusta los tonos después de comprobar su contraste.

**Azul Cobalto**

| Elemento | Color orientativo |
|---|---|
| Fondo base | `#123B63` |
| Fondo profundo | `#0C2948` |
| Fondo elevado | `#194A75` |
| Superficie de tarjeta | `#153858` |
| Superficie elevada | `#204B70` |
| Bordes | `#426789` |
| Texto principal | `#F4F8FD` |
| Texto secundario | `#C0D2E3` |
| Acción principal | `#20BCEB` |
| Acento solar | `#FFC857` |

**Negro**

| Elemento | Color orientativo |
|---|---|
| Fondo base | `#080D15` |
| Fondo profundo | `#05080D` |
| Fondo elevado | `#101B28` |
| Superficie de tarjeta | `#111D2A` |
| Superficie elevada | `#192A3B` |
| Bordes | `#334B63` |
| Texto principal | `#F3F6FA` |
| Texto secundario | `#B9C7D5` |
| Acción principal | `#27BCE7` |
| Acento solar | `#FFC857` |

Los estados de éxito, advertencia, error, generación, red, batería y demanda deben conservar distinciones semánticas claras.

No utilices únicamente el color para comunicar un resultado.

## 3.2. Tokens semánticos

Centraliza los colores y propiedades visuales mediante variables CSS.

Usa una estructura coherente, por ejemplo:

```css
:root[data-theme="cobalt"] {
  --background: #123b63;
  --background-deep: #0c2948;
  --surface: #153858;
  --surface-raised: #204b70;
  --border: #426789;
  --text: #f4f8fd;
  --muted: #c0d2e3;
  --primary: #20bceb;
  --solar: #ffc857;
}

:root[data-theme="black"] {
  --background: #080d15;
  --background-deep: #05080d;
  --surface: #111d2a;
  --surface-raised: #192a3b;
  --border: #334b63;
  --text: #f3f6fa;
  --muted: #b9c7d5;
  --primary: #27bce7;
  --solar: #ffc857;
}
```

La implementación definitiva debe incluir todos los estados y componentes de la aplicación.

No mantengas colores antiguos hardcodeados en componentes que deberían usar los tokens.

---

# 4. Fondo fotovoltaico: el elemento principal de la identidad

Esta sección tiene especial importancia.

No quiero una cuadrícula CSS ordinaria ni un patrón de cuadrados independientes.

Quiero que el fondo evoque claramente una superficie de panel solar formada por módulos y celdas fotovoltaicas.

## 4.1. Geometría

El patrón debe tener tres niveles visuales:

**Nivel 1: módulos fotovoltaicos**

La superficie debe estar organizada en grupos reconocibles de celdas, como los módulos que componen un panel solar.

Los módulos deben tener límites exteriores ligeramente más marcados.

**Nivel 2: celdas individuales**

Dentro de cada módulo debe existir una distribución regular de celdas:

- Filas y columnas alineadas.
- Rectángulos regulares, cuadrados o ligeramente alargados.
- Superficies con pequeñas diferencias tonales.
- Separaciones finas y continuas.
- Bordes visibles, pero discretos.

**Nivel 3: detalles internos**

Se pueden incorporar líneas muy tenues que recuerden los conductores metálicos de las células fotovoltaicas.

Estos detalles deben reforzar la identificación del panel, no convertir la pantalla en un dibujo técnico recargado.

## 4.2. Visibilidad y contraste

Este es uno de los aspectos más importantes del diseño.

Las líneas deben ser suficientemente visibles para que se perciba que el fondo está formado por celdas fotovoltaicas.

Pero no deben destacar tanto que la vista termine enfocándose en las divisiones en vez del contenido.

Evita los dos extremos:

- Líneas tan débiles que solo se perciban cuadrados aleatorios.
- Líneas demasiado intensas, gruesas o luminosas que hagan incómoda la lectura.

La textura debe percibirse como una superficie continua de paneles, no como una colección de tarjetas o botones.

Los límites exteriores de los módulos pueden tener mayor presencia que las separaciones internas.

## 4.3. Comportamiento en los dos temas

El patrón debe conservar exactamente la misma geometría en ambos temas.

En Azul Cobalto:

- Celdas en diferentes tonos de azul.
- Separaciones ligeramente más claras.
- Bordes exteriores visibles.
- Sensación de panel fotovoltaico azul profundo.

En Negro:

- Celdas en tonos carbón y grafito.
- Separaciones gris azuladas.
- Bordes discretos pero reconocibles.
- Sensación de panel oscuro de alta calidad.

No utilices líneas blancas brillantes como divisiones principales.

## 4.4. Aplicación en todas las pantallas

El patrón debe formar parte del fondo general de la aplicación.

Debe existir continuidad visual entre las rutas: navegar de Inicio a Mi casa o Resultado no debe cambiar la geometría ni producir un salto evidente del patrón.

La textura puede estar suavizada mediante superficies elevadas en los componentes.

Reglas:

- Hero: patrón claramente perceptible.
- Fondo general: patrón visible.
- Tarjetas: superficies que suavicen parcialmente el fondo.
- Formularios: fondos suficientemente opacos.
- Tablas y gráficos: máxima legibilidad.
- Modales: superficies sólidas o casi sólidas.
- Botones: superficies propias, nunca un patrón directamente detrás del texto.

La textura no debe repetirse de forma independiente dentro de cada tarjeta.

Debe parecer una única superficie continua.

## 4.5. Implementación técnica

Prefiere CSS o un SVG local optimizado que represente un módulo de celdas repetible.

Puedes utilizar gradientes y patrones SVG, pero no una imagen rasterizada enorme.

El patrón debe:

- Escalarse bien.
- Repetirse sin discontinuidades evidentes.
- Mantener la alineación entre pantallas.
- No provocar desplazamientos ni repintados innecesarios.
- Funcionar en móviles pequeños.
- No depender de conexiones externas.

Comprueba su legibilidad detrás de titulares, texto secundario, unidades, gráficos y formularios.

---

# 5. Tipografía, superficies y componentes

La interfaz debe parecer diseñada como un único sistema.

Inspecciona las fuentes locales existentes antes de sustituirlas.

Space Grotesk puede continuar como fuente principal. Instrument Serif puede conservarse para titulares editoriales únicamente si funciona con la nueva identidad.

La tipografía debe tener:

- Titulares claros y llamativos.
- Textos secundarios legibles.
- Jerarquía coherente.
- Números técnicos con cifras tabulares.
- Unidades siempre visibles.
- Etiquetas fáciles de asociar con sus controles.

### Componentes

Rediseña los componentes compartidos en `src/ui/components.tsx`:

- Botones.
- Campos.
- Selectores.
- Tarjetas.
- Paneles.
- Avisos.
- Badges.
- Indicadores.
- Navegación.
- Estados de error.
- Gráficos.

Reutiliza los componentes compartidos.

No crees cinco variantes ligeramente diferentes de un mismo botón en cada pantalla.

### Superficies

Las tarjetas deben distinguirse del fondo sin parecer rectángulos apilados indefinidamente.

Utiliza:

- Variaciones controladas de luminosidad.
- Bordes finos.
- Radios coherentes.
- Elevaciones moderadas.
- Separación suficiente entre grupos funcionales.

Evita el glassmorphism exagerado, los bordes luminosos por todas partes y las sombras enormes.

---

# 6. Navegación global

Mantén los cinco destinos principales actuales:

1. Inicio.
2. Mi casa.
3. Sistema.
4. Resultado.
5. Instalador.

No cambies las rutas ni su comportamiento.

## 6.1. Escritorio

Elimina la transformación actual de la navegación inferior en una barra lateral.

Quiero una barra superior horizontal:

**Izquierda:**

- Marca Fotovolt Cuba.
- Nombre del producto.

**Centro:**

- Inicio.
- Mi casa.
- Sistema.
- Resultado.
- Instalador.

**Derecha:**

- Selector Azul Cobalto / Negro.
- Botón principal «Iniciar simulación».

La barra debe ser compacta, con buena alineación vertical y sin ocupar demasiado espacio.

El contenido principal debe centrarse y aprovechar una anchura cómoda para monitores.

La referencia es una aplicación web profesional con navegación superior, no un dashboard con una columna lateral permanente.

## 6.2. Móvil

Mantén una barra inferior fija con los cinco destinos principales.

El encabezado móvil debe incluir:

- Marca y nombre.
- Selector de tema.
- Botón de menú.

El menú debe dar acceso a secciones secundarias reales:

- Revisar una oferta.
- Catálogo de equipos.
- Aprender.
- Kits recomendados.
- Otras rutas existentes que no tengan un acceso principal permanente.

El menú debe funcionar correctamente con teclado y pantalla táctil.

Debe cerrarse con Escape y con interacción exterior cuando corresponda.

Conserva los `safe-area-inset-*` de iOS.

No permitas que la barra inferior cubra botones o contenido al final de las pantallas.

---

# 7. Rediseño de Inicio

`src/screens/Home.tsx` es el principal punto de entrada y debe recibir una atención especial.

La nueva composición debe estar inspirada en la referencia de dos columnas, pero respetar las funcionalidades actuales.

## 7.1. Escritorio

Distribución de dos columnas.

**Columna izquierda:**

1. Eyebrow: «SIMULADOR FOTOVOLTAICO RESIDENCIAL EN CUBA».
2. Titular: «¿Qué sistema solar necesita tu casa?».
3. Texto descriptivo breve.
4. Botón principal «Comenzar».
5. Indicadores de las capacidades reales de la aplicación.

**Columna derecha:**

- Panel gráfico destacado.
- Ilustración técnica de un sistema fotovoltaico.
- Franja inferior de datos reales cuando haya una instalación seleccionada.

El hero debe tener presencia visual, pero no ocupar toda la pantalla vertical.

## 7.2. Móvil

Orden de los elementos:

1. Marca y menú.
2. Eyebrow.
3. Titular.
4. Descripción.
5. Botón principal.
6. Ilustración energética.
7. Tres pasos del recorrido.
8. Acciones secundarias.
9. Instalador.

El botón principal debe aparecer pronto y tener suficiente área táctil.

Evita una portada excesivamente alta.

## 7.3. Acceso rápido

La referencia contiene un selector de provincia y consumo mensual.

Inspecciona primero el flujo actual de `HouseholdProfile`.

No implementes una entrada desconectada del asistente real.

Si resulta natural y técnicamente seguro, puedes permitir introducir ubicación y consumo aproximado como entrada al flujo existente de Mi casa.

Los datos deben viajar al asistente actual, sin crear una segunda fuente de verdad.

Si requiere introducir un modelo nuevo o una conversión energética improvisada, deja esta funcionalidad fuera y utiliza el botón «Comenzar».

No inventes consumos ni perfiles de viviendas.

## 7.4. Datos destacados

Cuando exista una vivienda y una instalación seleccionadas, aprovecha información real como:

- Generación estimada.
- Autonomía.
- Capacidad de batería.
- Cobertura.
- Estado de la instalación.

Cuando no existan datos, muestra estados vacíos comprensibles.

No copies las cifras de las capturas.

No inventes porcentajes ni datos.

No implementes amortización económica salvo que ya exista un cálculo real, con precio de instalación, ahorro y supuestos documentados.

---

# 8. Ilustración principal: energía, no casas genéricas

Quiero sustituir las ilustraciones de casas actuales.

No utilices dibujos infantiles de viviendas, clip-art ni fotografías genéricas de stock.

La nueva ilustración debe reforzar la temática fotovoltaica.

### Concepto

Una visualización técnica y editorial del flujo energético de una instalación:

- Paneles fotovoltaicos.
- Inversor híbrido.
- Batería.
- Red eléctrica.
- Consumo doméstico.

La ilustración puede utilizar una vivienda abstracta o un símbolo de consumo, pero no debe depender de representar una casa completa.

Debe parecer parte de la identidad visual del producto.

### Implementación preferida

SVG propio, componentes React pequeños y CSS.

Se permiten animaciones muy sutiles para ilustrar el flujo de energía.

La animación debe:

- Respetar `prefers-reduced-motion`.
- No parecer una medición en tiempo real.
- Utilizar datos simulados solo cuando estén claramente identificados como ilustrativos.
- No generar trabajo innecesario en el hilo principal.
- Funcionar sin conexión.

Si no es posible crear una ilustración convincente, es preferible un diagrama SVG limpio que una imagen genérica mediocre.

Elimina la dependencia visual principal de `images/solar-home-hero.webp` si la nueva ilustración la sustituye.

No elimines recursos antiguos sin verificar antes si se utilizan en otras pantallas.

---

# 9. Recorrido de los tres pasos

Mantén la lógica actual que determina los tres pasos:

1. Tu casa.
2. Tu sistema solar.
3. Resultado.

## Móvil

Secuencia vertical con:

- Número o indicador.
- Título.
- Descripción.
- Estado.
- Acción correspondiente.

El paso actual debe tener un énfasis visual claro.

Los pasos posteriores deben explicar qué información falta para continuar.

## Escritorio

Tres tarjetas horizontales debajo del hero.

Deben tener alturas y proporciones coherentes.

El primer paso puede destacar ligeramente cuando la vivienda aún no existe.

Conserva los destinos y las acciones existentes. No dupliques la lógica de navegación en nuevos componentes.

---

# 10. Acciones secundarias e instalador

Conserva en Inicio los accesos a:

- Ya tengo una oferta.
- Catálogo de equipos.
- Aprender.
- Recomendaciones.
- Viviendas guardadas.
- Instalaciones guardadas.
- Resultados guardados.
- Contacto del instalador.

Integra visualmente estos accesos en el nuevo diseño.

No elimines la gestión de casas, duplicación, renombrado, borrado o selección de instalaciones.

La tarjeta del instalador debe mantener los datos de `PUBLIC_INSTALLER_CONTACT`.

No inventes teléfonos, precios, garantías ni zonas de servicio.

El producto es una calculadora y herramienta de decisión energética. No conviertas Inicio en una página publicitaria.

---

# 11. Rediseño coherente de todas las pantallas

No quiero que únicamente Inicio tenga el nuevo aspecto.

Todas las rutas deben utilizar la identidad Solar Cell Design.

### Mi casa

Rediseña:

- Selección de equipos.
- Hábitos.
- Horarios.
- Resumen.
- Revisión de vivienda.

Prioriza formularios cómodos, controles claros y resúmenes visibles.

Conserva todos los nuevos modelos de utilización de equipos y sus controles.

No cambies las magnitudes energéticas ni los valores predeterminados.

### Sistema

Moderniza:

- Selección de paneles.
- Selección de baterías.
- Selección de inversor.
- Configuración del sistema.
- Parámetros avanzados.

En escritorio puedes organizar los componentes en columnas.

En móvil deben aparecer ordenados, con los controles avanzados agrupados.

No escondas información que afecte a la compatibilidad eléctrica.

### Resultado

Es una de las pantallas más importantes.

Los indicadores principales deben ser visibles de inmediato:

- Cobertura.
- Autonomía.
- Energía consumida.
- Energía no servida.
- Estado de batería.
- Potencia y compatibilidad.
- Diagnósticos.

Los resultados desfavorables y las advertencias deben ser fáciles de identificar.

No suavices ni ocultes un resultado negativo para mejorar la apariencia.

Mantén las diferencias entre energía simulada, potencia instantánea, estimaciones y datos confirmados.

### Simulación

Conserva el reproductor, la curva temporal y los diagramas de energía.

Moderniza los controles y la presentación.

Mantén la distinción visual de:

- Generación fotovoltaica.
- Red.
- Batería.
- Demanda.
- Energía no servida.

No alteres la mecánica de simulación.

### Revisar oferta

Mantén todas las comprobaciones existentes.

Rediseña las tarjetas de componentes y las advertencias de incompatibilidad.

### Recomendaciones

Conserva los tres niveles y la lógica de comparación.

El diseño debe facilitar la comparación de inversor, batería y paneles sin ocultar sus especificaciones.

### Catálogo

Mantén las especificaciones, procedencia, precios, categorías y avisos.

No conviertas el catálogo en una galería que sacrifique la información técnica.

### Aprender

Conserva el índice y la navegación por temas.

Los ejemplos eléctricos, las ecuaciones y los diagramas deben ser legibles sobre las nuevas superficies.

No modifiques el contenido técnico de las lecciones.

### Instalador

Integra la información comercial con el nuevo diseño, conservando las acciones existentes.

---

# 12. Selector de tema y persistencia

Implementa un selector entre Azul Cobalto y Negro.

Usa una preferencia local independiente de los datos de las viviendas, por ejemplo:

`fotovolt:theme:v1`

Requisitos:

- Azul Cobalto predeterminado.
- Preferencia persistente tras recargar.
- Actualización inmediata.
- Aplicación uniforme a todas las rutas.
- Actualización del `meta[name="theme-color"]`.
- Colores iniciales adecuados en `manifest.webmanifest`.
- Estados accesibles y nombres claros.
- Sin flashes entre temas durante la carga.

La preferencia debe aplicarse antes del primer render cuando sea posible.

Puedes utilizar un pequeño script en `index.html` que lea la preferencia y establezca `data-theme` sobre `document.documentElement`.

No incrementes innecesariamente el esquema de persistencia de la aplicación.

No modifiques `AppContext` para guardar una preferencia visual si puede resolverse independientemente.

---

# 13. Arranque, CSS y PWA: conservar las optimizaciones existentes

El commit reciente modificó el mecanismo de carga inicial para eliminar el destello blanco y mejorar el arranque.

Conserva esa estrategia.

Revisa:

- `index.html`.
- El plugin `non-blocking-app-css` en `vite.config.ts`.
- El montaje condicionado de `src/main.tsx`.
- `build/offlineFlow.ts`.
- `public/sw.js`.
- `src/app/prepareOfflineFlow.ts`.

El HTML inicial debe utilizar ya el fondo fotovoltaico y la variante cromática correcta, no una superficie blanca o un diseño diferente que desaparezca cuando React se monte.

La identidad visual inicial debe coincidir con la aplicación real.

### Recuperación del CSS

Revisa el comportamiento cuando la hoja de estilos no carga.

No permitas que la aplicación quede indefinidamente sin montar React porque `link[data-app-css]` no tenga reglas CSS.

Implementa una salida segura en caso de error de carga, sin provocar un flash de contenido sin estilos cuando todo funciona correctamente.

No elimines la carga no bloqueante de CSS para simplificar el trabajo.

### Lazy loading

Conserva los imports diferidos de las pantallas y sus límites de error.

No importes estáticamente todas las rutas por comodidad.

No aumentes innecesariamente el bundle inicial.

### Offline

La nueva identidad visual debe funcionar sin conexión después de completar la precarga.

Los recursos principales deben ser locales:

- CSS.
- Fuentes.
- SVG.
- Iconos.
- Ilustraciones.

Si introduces nuevos recursos del flujo esencial, verifica que el service worker los precargue mediante el mecanismo de `build/offlineFlow.ts`.

No utilices librerías externas de iconos, fuentes o ilustraciones que requieran red para funcionar.

No anuncies capacidades offline que no estén realmente disponibles.

---

# 14. Restricciones: no modificar la lógica energética

Esta es una restricción absoluta.

El rediseño no debe alterar la lógica de negocio ni los cálculos eléctricos.

No modifiques:

- `src/domain/calculator/energy.ts`
- `src/domain/calculator/consumption.ts`
- `src/domain/calculator/loads.ts`
- `src/domain/calculator/battery.ts`
- `src/domain/calculator/pv.ts`
- `src/domain/calculator/inverter.ts`
- `src/domain/calculator/sizing.ts`
- `src/domain/simulator/engine.ts`
- `src/domain/simulator/cooking.ts`
- `src/domain/simulator/bridge.ts`
- `src/domain/simulator/scenarioGrid.ts`
- `src/domain/simulator/sourceCapacity.ts`
- `src/domain/recommender/`
- `src/domain/catalog/appliances.ts`
- Los valores técnicos de equipos.
- Los márgenes conservadores de energía y potencia.
- La persistencia de hogares e instalaciones.
- Las migraciones de datos.

No cambies:

- Ecuaciones de potencia.
- Conversiones W, Wh y kWh.
- Modelos de utilización de electrodomésticos.
- Reglas de simultaneidad.
- Potencias de arranque.
- Límites de inversores.
- Límites MPPT.
- Eficiencias.
- SOC y DoD.
- Políticas de cocina.
- Sustitución por combustible.
- Escenarios de retorno de red.
- Escenario de apagón total.
- Criterios de compatibilidad.
- Algoritmos de recomendaciones.

No cambies el comportamiento de evaluación que comienza a las 08:00 con SOC inicial del 30 %.

Tampoco modifiques pruebas de dominio para que coincidan artificialmente con cambios visuales.

Si encuentras un error energético, documenta el hallazgo por separado y no lo corrijas dentro de este trabajo.

---

# 15. Responsive y accesibilidad

El diseño debe ser mobile-first, con una adaptación específica para escritorio.

Comprueba:

- 320 px.
- 360 px.
- 390 px.
- 430 px.
- 768 px.
- 1024 px.
- 1280 px.
- 1440 px.

### Requisitos

- Ningún scroll horizontal inesperado.
- Ningún botón cortado.
- Formularios utilizables sin zoom.
- Áreas táctiles cómodas.
- Navegación accesible.
- Estados de foco visibles.
- Contraste suficiente en ambos temas.
- Texto secundario legible.
- Información no comunicada únicamente mediante color.
- Gráficos con leyendas.
- Compatibilidad con `prefers-reduced-motion`.
- Respeto de áreas seguras de dispositivos móviles.
- Ninguna acción importante dependiente exclusivamente de hover.

Presta especial atención a la legibilidad del fondo fotovoltaico.

Prueba texto blanco, texto secundario, pequeños valores numéricos y etiquetas directamente sobre las zonas donde el patrón es más perceptible.

El patrón nunca debe dificultar la lectura.

---

# 16. Estándares de implementación

### TypeScript y React

- Tipado estricto.
- Evitar `any`.
- Componentes pequeños con responsabilidades claras.
- Sin lógica energética dentro de los componentes.
- Sin duplicar navegación o estado.
- Hooks utilizados correctamente.
- Evitar dependencias innecesarias.

### CSS

- Tokens centralizados.
- Evitar selectores excesivamente complejos.
- Evitar `!important` como solución habitual.
- No duplicar reglas de componentes.
- Mantener separados los estilos responsive cuando resulte conveniente.
- Evitar cambios que causen CLS.
- Utilizar transiciones ligeras.

### Rendimiento

- No crear fondos rasterizados gigantes.
- No introducir animaciones pesadas.
- No incrementar innecesariamente el CSS crítico.
- No importar librerías de animación para efectos sencillos.
- No bloquear la carga inicial.
- Mantener el funcionamiento offline.

### Diseño

- Coherencia entre todas las pantallas.
- Reutilización de componentes.
- Buena jerarquía.
- Espaciado consistente.
- Estados visuales claros.
- Legibilidad prioritaria frente a decoración.

---

# 17. Documentación

Actualiza `DESIGN.md`.

Debe describir:

- Identidad Solar Cell Design.
- Filosofía del patrón fotovoltaico.
- Geometría de los módulos y las celdas.
- Paleta Azul Cobalto.
- Paleta Negro.
- Tokens semánticos.
- Tipografía.
- Navegación móvil y escritorio.
- Componentes.
- Ilustraciones energéticas.
- Reglas de contraste.
- Responsive.
- Accesibilidad.
- Uso de recursos offline.

La documentación debe reflejar el CSS realmente implementado, no una propuesta que luego no se utiliza.

---

# 18. Pruebas y validación

Actualiza o añade pruebas centradas en la interfaz.

No sustituyas las pruebas de dominio existentes.

Comprueba:

### Tema

- Azul Cobalto por defecto.
- Cambio a Negro.
- Persistencia al recargar.
- Aplicación antes del primer render.
- Actualización de `theme-color`.
- Ausencia de flashes entre temas.

### Navegación

- Los cinco destinos principales siguen funcionando.
- Los enlaces secundarios conservan sus rutas.
- El menú móvil abre y cierra correctamente.
- Navegación con teclado y Escape.
- El estado activo corresponde a la ruta real.

### Funcionalidad

- Inicio con una vivienda vacía.
- Inicio con varias viviendas.
- Duplicar, renombrar y eliminar viviendas.
- Selección de instalaciones.
- Apertura de resultados guardados.
- Recuperación de borradores.
- Formularios de Mi casa y Sistema.
- Revisar ofertas.
- Catálogo.
- Recomendaciones.
- Aprender.
- Contacto.

### Carga inicial y PWA

- Desarrollo con Vite.
- Build de producción.
- Preview de producción.
- Primera carga con caché vacía.
- Primera carga con conexión lenta simulada.
- Carga con recursos ya cacheados.
- Acceso offline después de precargar.
- Recuperación si falla el CSS.

### Comprobación final

Ejecuta:

```bash
bun run test
bun run build
```

Después:

```bash
bun run dev
bun run preview
```

Revisa visualmente todas las anchuras indicadas y ambos temas.

Prueba especialmente la legibilidad del patrón de celdas en formularios y resultados.

No afirmes que has comprobado visualmente una pantalla si no has podido verla en navegador.

No hagas commits ni pushes.

---

# 19. Entrega

Al terminar, proporciona:

1. Resumen del rediseño.
2. Archivos modificados.
3. Paletas finales y tokens.
4. Cómo se generó el patrón de celdas fotovoltaicas.
5. Cómo se diferencian los módulos y las celdas.
6. Cómo se aplica el patrón en superficies y tarjetas.
7. Cambios en la navegación móvil y escritorio.
8. Cambios en Inicio.
9. Sustitución de las ilustraciones de casas.
10. Funcionamiento del selector de tema.
11. Cómo se preservaron lazy loading y PWA.
12. Confirmación de que los cálculos eléctricos no fueron modificados.
13. Resultados de pruebas y build.
14. Capturas de móvil y escritorio.
15. Problemas pendientes.

## Criterio final de aceptación

Quiero que al entrar en Fotovolt Cuba la identidad del producto sea inmediatamente reconocible.

El fondo debe recordar inequívocamente a las celdas de un panel solar: módulos regulares, celdas alineadas y divisiones visibles con un contraste cuidadosamente controlado.

El tema Azul Cobalto debe ser la variante principal y más luminosa. El tema Negro debe ofrecer una alternativa profunda y elegante.

Las dos variantes deben compartir geometría, composición y legibilidad.

Inicio debe comunicar rápidamente qué hace la aplicación y cómo empezar. Las pantallas interiores deben conservar toda su funcionalidad y adquirir la misma identidad visual.

La aplicación debe verse como un producto tecnológico profesional especializado en energía fotovoltaica, no como una plantilla genérica de dashboard.

**La textura fotovoltaica es la firma visual del producto; la legibilidad, la usabilidad y la fiabilidad del simulador siguen siendo prioritarias.**
- Refinamiento visual de Fotovolt Cuba: mejorar contraste del tema Azul Cobalto

El rediseño Solar Cell Design ya está implementado y su resultado general es satisfactorio.

El tema Negro tiene una apariencia visual que me gusta bastante. Quiero conservarlo prácticamente como está.

Sin embargo, el tema Azul Cobalto presenta problemas de contraste: las tarjetas, los textos secundarios y algunos elementos interactivos no destacan suficientemente respecto al fondo.

Esta tarea consiste en un refinamiento visual dirigido, no en otro rediseño general.

## 1. Objetivo

Mejorar la jerarquía visual del tema Azul Cobalto para que:

- El contenido destaque claramente sobre el fondo.
- Las tarjetas y paneles sean fáciles de distinguir.
- Los textos secundarios sean cómodos de leer.
- Los controles y bordes sean perceptibles.
- Las acciones principales destaquen.
- La textura de celdas fotovoltaicas siga siendo reconocible, pero no compita con el contenido.

El resultado debe mantener la identidad azul y no convertirse en un tema negro con algunos elementos azules.

## 2. No modificar el tema Negro

La versión Negro de la captura actual es la referencia que debemos preservar.

No cambies su paleta, geometría, textura, superficies, contraste ni composición, excepto cuando sea absolutamente necesario para corregir un componente compartido.

Si modificas un token compartido, crea una variante específica para Cobalto en lugar de alterar ambos temas.

Comprueba visualmente que el tema Negro siga siendo equivalente al estado anterior.

## 3. Corregir la jerarquía del tema Cobalto

Utiliza esta paleta inicial:

- Fondo principal: `#164A78`.
- Fondo profundo: `#0C2948`.
- Superficies de tarjetas: `#0E2E4D`.
- Superficies elevadas: `#173B5D`.
- Bordes: `#4C7599`.
- Texto principal: `#F5FAFF`.
- Texto secundario: `#D0DEEA`.
- Acción principal: `#20BCEB`.
- Acento solar: `#FFC857`.

Estos colores son referencias iniciales. Puedes ajustarlos ligeramente después de realizar pruebas visuales y de contraste, pero no debes perder la diferencia entre fondo y tarjetas.

La regla fundamental es que las superficies de contenido deben distinguirse claramente del fondo general.

No soluciones el problema simplemente aumentando el brillo de todos los elementos.

## 4. Corregir el patrón de celdas fotovoltaicas

El patrón de celdas es una característica esencial de la identidad del producto.

No lo elimines ni lo conviertas en una cuadrícula genérica.

En Azul Cobalto:

- Reduce moderadamente la intensidad de las líneas internas de las celdas.
- Mantén reconocibles los límites de los módulos fotovoltaicos.
- Conserva las divisiones regulares entre celdas.
- Evita líneas demasiado brillantes y gruesas.
- Mantén una diferencia visible entre la superficie de las celdas y sus separaciones.

Los límites exteriores de los módulos deben seguir siendo ligeramente más perceptibles que las líneas internas.

La textura debe ser más visible en el fondo y el hero, pero quedar atenuada detrás de texto y contenido denso.

No debe verse con la misma intensidad a través de las tarjetas.

## 5. Mejorar las superficies

Revisa especialmente:

- Tarjetas de los tres pasos.
- Panel del esquema energético.
- Tarjeta Aprende lo básico.
- Accesos a Revisar oferta y Catálogo.
- Panel del instalador.
- Campos de formularios.
- Modales.
- Paneles de resultados.

Las tarjetas deben tener fondos suficientemente opacos para que la textura fotovoltaica no interfiera con su contenido.

Crea una jerarquía consistente:

1. Fondo general: azul cobalto.
2. Paneles principales: azul oscuro profundo.
3. Tarjetas secundarias: azul ligeramente diferente.
4. Elementos activos: bordes y acentos cian.
5. Elementos destacados: amarillo solar con moderación.

No añadas bordes brillantes a todas las tarjetas. Reserva el cian más intenso para acciones principales y estados activos.

## 6. Mejorar textos y controles

El titular principal ya tiene buen contraste. No necesitas cambiarlo sustancialmente.

Presta atención especialmente a:

- Descripciones.
- Texto secundario.
- Etiquetas pequeñas.
- Enlaces.
- Navegación inactiva.
- Unidades y valores.
- Bordes de campos.
- Iconos.
- Estados desactivados.

El texto secundario debe ser más claro que en la captura actual.

Los botones deben distinguirse del fondo sin depender exclusivamente de su texto.

Los elementos inactivos deben continuar siendo legibles y perceptibles.

Utiliza contraste WCAG AA como referencia: al menos 4,5:1 para texto normal y 3:1 para texto grande y elementos gráficos relevantes.

## 7. No rediseñar la composición

Conserva:

- El diseño actual de Inicio.
- La navegación superior de escritorio.
- La navegación inferior de móvil.
- El esquema energético SVG.
- Las tarjetas de los tres pasos.
- Los accesos secundarios.
- La distribución responsive.
- El selector de temas.
- La composición de todas las pantallas.

No introduzcas nuevos componentes ni reorganices el contenido sin una necesidad visual demostrable.

El objetivo es mejorar el resultado actual, no sustituirlo.

## 8. Alcance técnico

Limita los cambios principalmente a:

- Tokens CSS del tema Cobalto.
- Variables de la textura fotovoltaica.
- Superficies de tarjetas y paneles.
- Estados de texto y controles.
- Ajustes puntuales de componentes si utilizan colores hardcodeados.

No modifiques:

- Cálculos eléctricos.
- Simulación.
- Recomendaciones.
- Persistencia.
- Navegación.
- Modelos de dominio.
- PWA.
- Carga diferida de pantallas.
- Reglas funcionales de los formularios.

No introduzcas dependencias externas.

## 9. Validación visual

Compara antes y después en ambas variantes.

Comprueba:

- Cobalto en Inicio.
- Negro en Inicio.
- Cobalto en Mi casa.
- Cobalto en Sistema.
- Cobalto en Resultado.
- Formularios y campos.
- Tarjetas sobre el fondo fotovoltaico.

Utiliza como mínimo 390 px, 768 px, 1280 px y 1440 px.

Comprueba que:

- Los textos destacan.
- Las tarjetas no se mezclan con el fondo.
- Las líneas fotovoltaicas siguen siendo reconocibles.
- La textura no dificulta la lectura.
- Los botones son perceptibles.
- Negro conserva su apariencia actual.
- No aparece scroll horizontal.

Ejecuta:

```bash
bun run test
bun run build
```

No modifiques pruebas de dominio.

## 10. Entrega

Presenta:

1. Tokens Cobalto anteriores y nuevos.
2. Archivos modificados.
3. Capturas comparativas antes/después.
4. Comprobaciones de contraste.
5. Confirmación visual de que Negro no ha cambiado.
6. Resultado de pruebas y compilación.

No hagas commits ni pushes.

**Criterio de aceptación:** Azul Cobalto debe tener una identidad azul más luminosa que Negro, pero con una separación mucho más clara entre fondo, superficies, textos y controles. Negro debe conservar el aspecto que ya tiene. La textura de celdas fotovoltaicas debe seguir siendo una firma visual reconocible, nunca un obstáculo para leer o utilizar la aplicación. Fondo Cobalto

#164A78

Principal


Tarjetas y paneles

#0E2E4D



Superficies elevadas

#173B5D



Bordes y separaciones

#4C7599



Texto secundario

#D0DEEA



Acciones principales

#20BCEB
