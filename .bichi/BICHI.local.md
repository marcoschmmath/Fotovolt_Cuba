# Memoria para bichi

- Reorganización de la página principal y creación de una segunda página comercial — Fotovolt Cuba

## 1. Objetivo

Reorganiza la experiencia de navegación de Fotovolt Cuba en dos páginas con objetivos claramente diferenciados:

- **Página 1 — Inicio / Mi simulación:** debe concentrar el recorrido de simulación fotovoltaica del usuario, mostrar el progreso de cada etapa y presentar la recomendación de qué equipos comprar.
- **Página 2 — Equipos y servicios:** debe reunir el catálogo comercial de equipos, la sección educativa «Aprende» y la información de contacto para solicitar instalaciones o consultar sobre productos.

La prioridad es que la primera página ayude al usuario a responder:

«¿Qué sistema solar necesita mi vivienda y qué debería comprar?»

La segunda debe responder:

«¿Qué equipos puedo adquirir, dónde puedo aprender más y quién puede ayudarme a instalar mi sistema?»

No se trata de crear dos aplicaciones independientes, sino de organizar mejor las funcionalidades que ya existen.

---

## 2. Primera página: Inicio / Mi simulación

La página principal debe conservar la estética minimalista del diseño actual: fondo azul fotovoltaico, identidad visual de Fotovolt Cuba, tipografía clara, acentos cian y los temas Cobalto y Negro.

Sin embargo, debe recuperar y dar protagonismo al recorrido de simulación y a la recomendación de compra.

### A. Hero principal

Conserva un encabezado visual sencillo, sin ilustraciones técnicas grandes ni diagramas complejos.

Debe incluir:

- Título principal relacionado con el dimensionamiento solar de la vivienda.
- Breve descripción de lo que permite hacer la aplicación.
- Botón principal para comenzar o continuar la simulación.
- El botón debe adaptarse al estado real del usuario. Por ejemplo, no mostrar siempre «Comenzar» cuando ya existe una simulación en curso.

Evita que el hero ocupe toda la pantalla verticalmente. El usuario debe poder descubrir el recorrido de simulación sin tener que desplazarse demasiado.

### B. Recorrido de la simulación

Esta es una de las partes más importantes de la página. Debe aparecer inmediatamente después del hero y volver a ser un elemento central de la interfaz.

Presenta las tres etapas existentes:

**1. Tu casa**
- Resumen de los equipos y del consumo energético diario.
- Mostrar el número de equipos y el consumo estimado en kWh/día.
- Botón «Cambiar» que lleve a la pantalla correspondiente.

**2. Tu sistema solar**
- Resumen de la configuración del sistema.
- Mostrar cantidad y potencia de paneles, capacidad de baterías y potencia del inversor, según los datos disponibles.
- Botón «Cambiar» que lleve a la configuración del sistema.

**3. Resultado**
- Mostrar el estado de la simulación o si está pendiente de completarse.
- Botón «Ver resultado» para acceder al resultado correspondiente.

Las tres etapas deben funcionar como un indicador visual de progreso, no como simples tarjetas decorativas.

Los estados de completado, pendiente e incompleto deben obtenerse de los datos reales de la aplicación. No introduzcas valores de ejemplo en la interfaz de producción.

En escritorio, prioriza una disposición horizontal y compacta. En dispositivos móviles, utiliza una disposición vertical que conserve una lectura clara.

No cambies el funcionamiento ni los destinos de navegación de las tres etapas.

### C. Recomendación de compra

La recomendación debe permanecer en la primera página, directamente relacionada con el resultado de la simulación.

Debe ser una sección visible y suficientemente destacada, titulada, por ejemplo:

«¿Qué necesitas comprar?»

o

«Tu recomendación de equipos».

Su contenido debe aprovechar el motor de recomendaciones que ya existe.

Debe mostrar, cuando haya datos suficientes:

- Paneles solares recomendados y cantidad.
- Baterías o capacidad de almacenamiento recomendada.
- Inversor recomendado y potencia necesaria.
- Otros componentes que el sistema ya contemple.
- Información relevante para entender por qué se recomienda esa configuración.

Incluye un CTA principal como «Ver recomendación» o «Consultar estos equipos».

También debe existir una vía clara para continuar hacia el catálogo de la segunda página.

**Restricciones importantes:**
- No implementes un segundo algoritmo de dimensionamiento.
- No dupliques cálculos que ya realiza el motor de recomendaciones.
- No alteres los criterios actuales de recomendación, compatibilidad o simulación.
- No inventes productos, precios ni disponibilidad.
- Si el usuario todavía no ha completado los datos necesarios, muestra una invitación clara para continuar la simulación en lugar de presentar recomendaciones ficticias.
- No confundas la recomendación técnica con la disponibilidad comercial: un equipo técnicamente adecuado no necesariamente está disponible para la venta.

### D. Accesos secundarios

Conserva las funcionalidades actuales relacionadas directamente con la simulación, especialmente:

- «Abrir simulación», para explorar el comportamiento del sistema durante un apagón.
- «Ya tengo una oferta», para comprobar si una propuesta recibida satisface las necesidades del usuario.
- Gestión de los sistemas guardados o configurados para la vivienda, cuando corresponda.

Estos accesos deben tener menor protagonismo que el recorrido de simulación y la recomendación. No deben convertir la página principal en un panel saturado de tarjetas.

---

## 3. Segunda página: Equipos y servicios

Crea una segunda página independiente, accesible mediante la navegación principal.

Nombre recomendado: **«Equipos y servicios»**.

No debe ser simplemente otra sección situada más abajo en la página de inicio. Debe tener una ruta o vista propia, con navegación clara entre ambas páginas.

Esta página reunirá tres áreas:

### A. Catálogo de equipos

Debe ser la sección comercial principal de esta segunda página.

Recupera y reutiliza el catálogo existente. Organiza los equipos en categorías coherentes con el negocio:

- Estaciones de energía portátiles (EcoFlow, Bluetti, Pecron, OUPES y otras marcas disponibles).
- Inversores.
- Baterías.
- Paneles solares.
- Protecciones eléctricas y accesorios.
- Otros componentes que ya existan en el catálogo.

Cada producto debe conservar su información técnica disponible. Según los datos existentes, las fichas pueden mostrar:

- Nombre y marca.
- Fotografía.
- Características técnicas relevantes.
- Precio, únicamente cuando esté definido.
- Disponibilidad, únicamente cuando esté registrada.
- Acción para consultar o solicitar información sobre el producto.

El catálogo debe servir para mostrar productos que se pueden comercializar, no solamente como una lista de componentes genéricos del simulador.

Reutiliza los modelos, datos y componentes existentes. No crees un catálogo paralelo con información duplicada.

Las estaciones de energía portátiles deben tener una categoría diferenciada: son sistemas integrados y no deben aparecer como simples baterías o inversores individuales.

No inventes especificaciones técnicas ni disponibilidad comercial.

### B. Aprende

Tras el catálogo, incorpora la sección educativa que actualmente existe en la aplicación.

Debe conservar el contenido, la estructura didáctica y las funcionalidades existentes.

Su finalidad es explicar conceptos que ayuden al usuario a comprender sus decisiones:

- Vatios y kilovatios.
- Consumo energético en kWh.
- Baterías y autonomía.
- Inversores.
- Paneles solares.
- Dimensionamiento de sistemas fotovoltaicos.

La presentación debe ser limpia, accesible y adecuada para usuarios sin conocimientos técnicos.

No elimines contenido educativo ni sustituyas explicaciones existentes por textos genéricos.

### C. Contacto e instalaciones

Esta sección es fundamental para el objetivo comercial de Fotovolt Cuba.

Debe permitir que una persona interesada solicite ayuda para adquirir e instalar un sistema solar.

Presenta claramente los servicios de instalación y asesoramiento de Chávez Electrical, utilizando la identidad visual y los datos de contacto que ya existen en el proyecto.

Incluye:

- Una presentación breve de los servicios.
- Una llamada a la acción clara para contactar o solicitar una instalación.
- Los medios de contacto configurados actualmente.
- El formulario existente, si lo hay, sin duplicar formularios innecesariamente.

Cuando sea posible, permite que una solicitud de instalación incorpore el perfil de consumo o el resultado de simulación del usuario, aprovechando los datos que la aplicación ya tiene disponibles.

No inventes teléfonos, enlaces de WhatsApp, direcciones, precios ni datos comerciales.

Todos los botones de contacto deben conducir a una acción real.

---

## 4. Navegación entre las páginas

Organiza la navegación para que el usuario entienda que existen dos áreas principales:

- **Inicio:** simulación, progreso y recomendación.
- **Equipos y servicios:** catálogo, aprendizaje y contacto.

Mantén accesibles las pantallas del flujo de simulación que ya existen: Mi casa, Sistema y Resultado.

La navegación debe permitir pasar del inicio al catálogo sin perder el estado de la simulación.

La opción «Instalador» que existe actualmente debe seguir funcionando y conducir a la sección de contacto e instalaciones de la segunda página. No rompas enlaces internos ni accesos ya utilizados.

La navegación debe ser coherente en escritorio y móvil. En dispositivos pequeños, evita que el encabezado quede saturado de opciones.

---

## 5. Dirección visual y experiencia de usuario

Utiliza las capturas proporcionadas como referencia del diseño actual y conserva los aspectos que funcionan:

- Fondo inspirado en la geometría de las celdas fotovoltaicas.
- Temas Cobalto y Negro.
- Identidad visual actual.
- Acentos cian.
- Tipografía y jerarquía visual.
- Microinteracciones discretas.

Pero evita reproducir la distribución saturada de la segunda captura.

Principios que debes respetar:

1. La simulación y la recomendación son los protagonistas de la primera página.
2. Los productos y servicios tienen una página propia.
3. No intentes mostrar todo el contenido de la aplicación simultáneamente.
4. Evita acumular tarjetas, bordes y paneles innecesarios.
5. Utiliza espacios en blanco y jerarquías visuales para separar las áreas.
6. Los botones principales deben distinguirse claramente de los enlaces secundarios.
7. El diseño debe funcionar correctamente en móviles, no solamente en escritorio.
8. Conserva la legibilidad y el contraste en ambos temas.
9. No introduzcas ilustraciones o diagramas grandes que desplacen el contenido funcional.

No conviertas la segunda página en una tienda genérica. Debe conservar la identidad de Fotovolt Cuba y conectar catálogo, educación e instalación.

---

## 6. Restricciones técnicas: qué NO debes modificar

Esta tarea es principalmente de organización de interfaz, navegación y presentación.

No debes aprovecharla para rehacer el funcionamiento interno de la aplicación.

En particular:

- No modifiques las fórmulas del motor de simulación.
- No alteres los criterios actuales de dimensionamiento.
- No reescribas el algoritmo de recomendaciones.
- No cambies los modelos de consumo de los electrodomésticos.
- No modifiques la persistencia de perfiles, viviendas o sistemas.
- No elimines funcionalidades existentes.
- No dupliques componentes, modelos o fuentes de datos.
- No introduzcas valores ficticios para completar visualmente las páginas.
- No elimines información comercial o educativa que ya esté disponible.

Antes de crear componentes nuevos, inspecciona los que ya existen y determina cuáles pueden reutilizarse.

Si es necesario modificar rutas o componentes de navegación, hazlo de forma compatible con la arquitectura actual.

---

## 7. Procedimiento de implementación

Antes de comenzar:

1. Inspecciona la estructura del proyecto.
2. Identifica las rutas y componentes que actualmente construyen la página principal.
3. Localiza el catálogo de equipos, la sección educativa, los componentes de contacto y el motor de recomendaciones.
4. Identifica cómo se comparte y persiste el estado de la simulación entre pantallas.
5. Determina la modificación mínima de arquitectura necesaria para separar las dos páginas correctamente.

Después, implementa la reorganización reutilizando las funcionalidades existentes.

No te limites a presentar una propuesta o un mockup: realiza los cambios en el código.

---

## 8. Pruebas y criterios de aceptación

Al terminar, verifica al menos lo siguiente:

**Página principal**
- Se muestran las tres etapas de la simulación.
- Los resúmenes reflejan datos reales del usuario.
- Los botones «Cambiar» y «Ver resultado» conservan su funcionamiento.
- La recomendación aparece cuando existen datos suficientes.
- La recomendación coincide con la generada por el motor existente.
- La navegación a la simulación y a «Ya tengo una oferta» sigue funcionando.

**Segunda página**
- El catálogo muestra los equipos reales registrados.
- Las categorías permiten encontrar los productos.
- La sección Aprende conserva su contenido y funcionamiento.
- La sección de contacto utiliza los datos comerciales configurados.
- Los enlaces y formularios realizan acciones válidas.

**Integración**
- Se puede navegar entre ambas páginas sin perder el estado de la simulación.
- Los enlaces existentes a Mi casa, Sistema, Resultado e Instalador siguen funcionando.
- Los temas Cobalto y Negro funcionan en ambas páginas.
- El diseño es responsive.
- No aparecen datos ficticios ni botones sin funcionalidad.

Ejecuta los tests existentes, añade pruebas para los cambios de navegación y componentes cuando corresponda, y ejecuta también el build de producción.

No des por terminada la tarea si hay pruebas o compilación fallidas.

Al finalizar, informa:
- Qué componentes y rutas modificaste.
- Qué componentes existentes reutilizaste.
- Qué funcionalidades conservaste.
- Qué pruebas ejecutaste y sus resultados.
- Cualquier limitación real que haya quedado pendiente.
