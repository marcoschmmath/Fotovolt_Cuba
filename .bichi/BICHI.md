# Memoria para bichi

- Rediseño de la sección de recomendación de kits solares

Quiero que implementes el rediseño visual y funcional de la **sección de recomendación de kits solares de Fotovolt Cuba**, tomando como referencia el archivo:

`GUIAMOSTRARRECOMENDACION.htlm`

Antes de modificar nada, inspecciona el repositorio actual, el archivo de referencia y la implementación vigente del recomendador.

El propósito es conseguir que el usuario pueda descubrir directamente los kits solares compatibles con su vivienda, empezando por una recomendación principal y explorando mediante desplazamiento horizontal otras alternativas compatibles de capacidades similares.

**El alcance de esta tarea es exclusivamente la sección de recomendación de kits. No quiero que rediseñes toda la tienda ni el catálogo de equipos individuales.**

## 1. Referencia visual: GUIAMOSTRARRECOMENDACION.htlm

Localiza y examina `GUIAMOSTRARRECOMENDACION.htlm`.

Este archivo es una guía visual de cómo quiero presentar las recomendaciones. Debes estudiar especialmente:

- La distribución de las tarjetas.
- La jerarquía visual de los kits.
- Cómo se muestran las capacidades.
- Cómo se presentan las distintas alternativas.
- La forma de navegar entre ellas.
- La información que destaca en cada tarjeta.

Reproduce el efecto visual y la experiencia de interacción de la referencia, adaptándolos a los componentes, estilos y datos reales de Fotovolt Cuba.

**El archivo es exclusivamente una referencia de interfaz. No debes copiar su algoritmo, sus datos de ejemplo ni sus supuestos técnicos.** La lógica de recomendación debe seguir perteneciendo al dominio actual de la aplicación.

No renombres ni modifiques el archivo de referencia.

## 2. Experiencia que quiero conseguir

Al entrar en la sección de recomendación, el usuario debe encontrar directamente una propuesta de kit solar compatible con su vivienda.

La presentación debe tener dos niveles visuales:

### A. Primera recomendación destacada

La primera recomendación debe tener mayor protagonismo visual.

Quiero que se entienda de inmediato que es una configuración calculada teniendo en cuenta las necesidades de esa vivienda.

La tarjeta debe presentar, cuando los datos estén disponibles:

- Nombre o clasificación comprensible del kit.
- Modelo del inversor y su potencia nominal.
- Batería o conjunto de baterías, con capacidad total en kWh.
- Paneles solares, con cantidad y potencia total en kWp.
- Composición completa de la instalación.
- Precio total, únicamente si puede calcularse correctamente.
- Una descripción breve de las características del sistema.
- Una acción para consultar o seleccionar ese kit.

No inventes autonomías, horas de respaldo, prestaciones ni compatibilidades que no estén respaldadas por los cálculos del proyecto.

### B. Alternativas compatibles mediante desplazamiento horizontal

Debajo de la recomendación principal debe existir una sección de alternativas que el usuario
