# Invariantes y contratos que deben protegerse

> **Cómo leer este archivo:** separa contratos funcionales conocidos de requisitos discutidos cuya implementación actual debe confirmarse. No conviertas un requisito histórico o una idea de diseño en una regla del código sin localizar primero su prueba o implementación.

## 1. Protección del núcleo de cálculo

- Un cambio de presentación o navegación no debe modificar resultados de consumo, simulación, compatibilidad o recomendación.
- No debe existir un segundo motor de simulación o dimensionamiento dentro de la UI.
- Los resultados visibles deben proceder de las funciones/modelos de dominio existentes.
- Toda modificación de fórmulas, eficiencias, reglas de operación, discretización temporal o condiciones de aceptación necesita pruebas de regresión específicas y una explicación de su impacto.
- No se deben ocultar déficits ni presentar una configuración como viable cuando el propio motor indica que no satisface sus restricciones.

## 2. Unidades y semántica energética

- No mezclar W con Wh ni kW con kWh.
- No confundir potencia nominal con potencia pico.
- No confundir capacidad nominal de batería con energía utilizable.
- No confundir energía diaria con demanda simultánea.
- Todo factor de eficiencia, pérdida, límite o reserva debe tener una fuente y una unidad comprensibles.
- No usar un promedio diario para borrar picos o eventos importantes.

## 3. Modelos de aparatos

Los aparatos pueden representar comportamientos distintos. Debe conservarse la semántica que tenga cada modelo implementado:

- Carga continua.
- Carga por intervalo/horario.
- Carga por evento o usos diarios.
- Ciclos de uso o ciclos semanales.
- Ciclos de trabajo para equipos cuyo consumo no es constante, como refrigeración o aire acondicionado.
- Cargas de cocina modeladas mediante eventos/duración cuando esa funcionalidad esté activa.

Cambiar la representación de una carga exige comparar energía acumulada y perfil temporal antes y después, y comprobar su efecto sobre la potencia coincidente.

## 4. Estimaciones conservadoras

Se ha establecido como objetivo de producto evitar que la aplicación subestime las necesidades del hogar. Por tanto:

- No reduzcas silenciosamente consumos por defecto ni duraciones de uso.
- No conviertas un dato desconocido en cero si eso elimina una carga potencialmente relevante.
- Distingue hipótesis conservadoras, valores típicos y mediciones del usuario.
- No añadas un margen arbitrario universal: las hipótesis deben ser transparentes y adecuadas al tipo de aparato/escenario.
- Si modificas valores por defecto, añade pruebas y explica qué perfiles cambian.

## 5. Contrato histórico de compatibilidad del simulador: verificar antes de tocar

En una etapa anterior del proyecto se indicó explícitamente que debía conservarse un comportamiento de compatibilidad que:

- inicia la prueba a las 08:00;
- considera un estado de carga inicial supuesto del 30 %;
- simula hasta las 08:00 del día siguiente;
- considera compatible el sistema si la batería termina por encima del 30 %.

Este contrato se registró como comportamiento existente que no debía reescribirse sin una solicitud expresa. **No se garantiza aquí que siga siendo el criterio vigente en la rama actual.** Antes de cualquier cambio relacionado, localiza la prueba correspondiente y confirma el comportamiento exacto. Si ya cambió mediante una decisión posterior, actualiza este documento con la evidencia.

### Criterio alternativo discutido, no asumir como activo

También se discutió para recomendaciones nuevas un criterio distinto: simulación de 24 horas sin red, inicio al 100 %, finalización de al menos 99,9 % y ninguna carga sin atender. No debe confundirse con el contrato histórico anterior ni introducirse como sustitución automática. Confirma en código y pruebas cuál criterio corresponde a cada funcionalidad.

## 6. Recomendador: restricciones que necesitan confirmación

Se han discutido los siguientes requisitos de búsqueda/optimización. Antes de tratarlos como comportamiento actual, comprueba la implementación y las pruebas:

- Considerar hasta 10 opciones de batería y 50 opciones de paneles.
- Restringir la capacidad del banco de baterías en relación con la energía nocturna (se mencionó un intervalo entre un tercio y dos veces esa energía).
- Evitar combinaciones de inversores en paralelo cuando no sean necesarias.
- Favorecer la menor capacidad que satisfaga los requisitos, en lugar de ordenar simplemente por el precio más bajo.
- Mantener la recomendación suficientemente rápida para dispositivos móviles.
- No aceptar candidatos que incumplan la condición energética elegida para la funcionalidad correspondiente.

Estos límites son objetivos de diseño previamente solicitados, no una afirmación de que el algoritmo actual ya los cumpla. Los tests del recomendador son la autoridad para conocer el contrato activo.

### Contrato activo de cobertura y selección (diciembre de 2026)

- Un kit recomendado debe superar **los 24 escenarios** de retorno de red: una ventana de 3 h que empieza en cada hora del día. No se acepta por mediana, promedio ni por una muestra parcial.
- En cada uno de esos escenarios se exige balance válido, energía no servida no superior a la tolerancia numérica del motor, cero comidas sin preparar y recuperación del SOC inicial (08:00, 30 % o el mínimo físico si es mayor).
- El nivel `blackout` añade el escenario de 24 h sin red. En ese escenario se exige atender las cargas y comidas, pero no recuperar el SOC inicial porque no hay red.
- El recomendador y la pantalla de resultados deben usar el mismo constructor/evaluador de escenarios. No duplicar la configuración inicial, el cálculo de reserva ni la política de cocina.
- En `essential`, si no hay alternativa para cocinar o la política de sustitución es `never`, se conservan todas las comidas del hogar. Sólo se pueden retirar comidas no esenciales cuando existe una alternativa y la política permite sustituirlas.
- La selección prioriza menor energía AC utilizable del banco; después, menor potencia FV y menor inversor. Los precios se muestran, pero no determinan qué kit se recomienda.
- Se prefiere un banco cuya energía AC utilizable esté entre 1/3 y 2 veces la demanda nocturna de referencia (ajustada por la autonomía configurada) y un campo FV cuya producción diaria estimada alcance para la carga diurna y la reposición nocturna con el margen de diseño.
- Ese rango de batería y el balance diario PV son **preferencias de dimensionamiento**, no límites físicos ni sustitutos de la simulación temporal. Si ningún candidato equilibrado supera la simulación, puede ofrecerse un candidato desequilibrado sólo si supera todos los escenarios obligatorios; la tarjeta debe advertirlo explícitamente.
- La estimación diaria FV usa HSP, eficiencia global del sistema, demanda diurna y eficiencia de la cadena de carga/descarga. Es un filtro orientativo; la simulación de 24 horarios sigue siendo la autoridad para aceptar/rechazar.
- Al pasar un kit a Resultado, se conserva su `recommendationTier`. Si se quita ese nivel para evaluar toda la vivienda, se está cambiando deliberadamente la demanda y el resultado debe explicarlo.

## 7. Compatibilidad de componentes y estaciones integradas

- No recomendar componentes que incumplan las restricciones eléctricas conocidas.
- No asumir compatibilidad por marca, familia o apariencia del producto.
- Una estación portátil integra almacenamiento y conversión; no duplicar batería/inversor al representarla.
- Respetar potencia AC continua y pico, energía nominal/utilizable, límites de carga, MPPT y límites de entrada PV/AC cuando esos datos estén disponibles.
- No inventar expansión, UPS/transferencia, eficiencia, tensión, corriente ni comportamiento del BMS.
- Diferenciar parámetros desconocidos de parámetros ilimitados: dato ausente no significa que el equipo no tenga límite.

## 8. Persistencia y datos del usuario

- Navegar entre Inicio, Mi casa, Sistema, Resultado, catálogo y contacto no debe borrar el perfil de vivienda ni la configuración.
- No reinicializar perfiles o sistemas existentes al introducir una nueva pantalla/ruta.
- No cambiar el esquema persistido sin revisar compatibilidad con datos anteriores.
- Los resúmenes de UI deben derivarse de la fuente de verdad y no crear copias desincronizadas.
- Mantener identificadores y asociaciones existentes, incluyendo relaciones entre aparatos, comidas/equipos o sistemas guardados cuando estén presentes.

## 9. Navegación y funcionalidades

- Mi casa, Sistema, Resultado e Instalador deben seguir conduciendo a su destino correcto o ser migrados coherentemente en todos sus puntos de uso.
- Los botones «Cambiar», «Ver resultado», «Abrir simulación» y «Ya tengo una oferta» deben conservar su acción real.
- La recomendación no debe mostrarse como definitiva cuando falten entradas necesarias.
- El catálogo y el contacto no deben mostrar precios, stock o datos comerciales ficticios.
- La sección educativa debe conservar el contenido funcional existente durante una reorganización de interfaz.
- Cobalto y Negro deben permanecer legibles en ambas páginas y en estados interactivos.

## 10. Rendimiento y accesibilidad

- Evitar operaciones costosas síncronas en el hilo principal, especialmente en recomendaciones que puedan ejecutarse en teléfonos modestos.
- No ampliar innecesariamente el número de candidatos/escenarios sin medir el coste.
- Mantener estados de carga, error y ausencia de resultados claros.
- Respetar navegación por teclado, etiquetas accesibles y contraste suficiente.
- Respetar `prefers-reduced-motion`; las animaciones no deben bloquear controles ni ocultar información.

## 11. Cómo actualizar estas invariantes

Cuando una regla cambie:

1. Identifica quién autorizó el cambio y qué comportamiento sustituye.
2. Actualiza pruebas que expresen el nuevo contrato.
3. Añade una nota de migración si afecta datos existentes.
4. Modifica este documento en el mismo cambio de código.
5. Distingue explícitamente el comportamiento vigente de requisitos históricos o ideas futuras.
