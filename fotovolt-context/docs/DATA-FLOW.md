# Flujo de datos de Fotovolt Cuba

> **Estado de este documento:** flujo lógico reconstruido a partir del contexto funcional disponible. Los nombres de funciones, tipos, archivos, orden exacto de cálculo y mecanismo de persistencia deben verificarse en el repositorio antes de usarlos como descripción de implementación.

## 1. Recorrido principal

```mermaid
flowchart TD
    A[Usuario configura su vivienda] --> B[Perfil de aparatos y hábitos]
    B --> C[Modelo de consumo y demanda temporal]
    D[Usuario configura el sistema] --> E[Paneles, almacenamiento e inversor]
    C --> F[Simulación energética]
    E --> F
    G[Disponibilidad de red y escenarios de apagón] --> F
    F --> H[Resultados: autonomía, energía y restricciones]
    H --> I[Motor de recomendaciones]
    B --> I
    E --> I
    I --> J[Configuraciones de equipos recomendadas]
    J --> K[Interfaz: resumen y recomendación]
    K --> L[Catálogo / consulta comercial / solicitud de instalación]
```

Este diagrama expresa dependencias funcionales, no el orden de ejecución literal ni una arquitectura confirmada de servicios.

## 2. Entrada: perfil de vivienda

El usuario registra aparatos y hábitos. La información que puede influir en el modelo incluye, según las funcionalidades descritas del proyecto:

- Cantidad de unidades de cada aparato.
- Potencia o consumo de referencia.
- Duración y frecuencia de uso.
- Horarios o intervalos de operación.
- Eventos de uso por día.
- Ciclos semanales o días de uso.
- Ciclos de trabajo para equipos como refrigeradores o acondicionadores de aire.
- Escenarios de cocina y la posibilidad de desplazar ciertas cargas o utilizar combustibles alternativos, cuando estén disponibles.

La UI debe conservar la distinción entre valores sugeridos, valores editados por el usuario y datos realmente medidos.

## 3. Construcción de consumo y demanda

La información de cada aparato se interpreta según su semántica. A nivel conceptual:

1. Se determina cuándo funciona y durante cuánto tiempo.
2. Se estima la energía asociada a los eventos, ciclos o intervalos.
3. Se agregan las cargas para construir un perfil temporal de la vivienda.
4. Se calcula o comprueba la demanda coincidente para evaluar la potencia que podría exigirse simultáneamente.

No debe confundirse:

- **Potencia:** ritmo instantáneo de consumo, expresado en W o kW.
- **Energía:** consumo acumulado durante un período, expresado en Wh o kWh.
- **Demanda pico:** potencia coincidente en un intervalo o instante modelado.
- **Energía diaria:** integral/suma del consumo durante el día considerado.

Un total diario en kWh no permite deducir por sí solo la potencia pico. Tampoco debe sustituirse un ciclo o evento real por una carga continua equivalente sin demostrar que la transformación conserva las propiedades relevantes.

## 4. Entrada: configuración del sistema

El usuario introduce o selecciona una configuración que puede incluir:

- Cantidad y potencia nominal de paneles.
- Capacidad de almacenamiento.
- Cantidad y potencia de inversores.
- Parámetros de compatibilidad que el catálogo o el formulario conozcan.
- Componentes integrados, como estaciones de energía portátiles, si la aplicación las soporta.

La configuración debe conservar los parámetros de fabricante disponibles. No deben inventarse límites de entrada, capacidad utilizable, eficiencia o potencia pico.

## 5. Simulación

El simulador combina al menos tres grupos de información:

1. Perfil temporal de demanda del hogar.
2. Configuración y límites del sistema solar/almacenamiento.
3. Disponibilidad de red o escenario de apagón.

Produce los resultados que utiliza la interfaz para describir el comportamiento del sistema. Entre los conceptos funcionales relevantes están el estado de carga, la autonomía, la energía suministrada, los déficits y la capacidad de atender las cargas. La implementación puede utilizar magnitudes distintas o adicionales; debe verificarse en el código.

### Escenarios de red

El proyecto contempla el caso cubano de suministro intermitente y apagones. Se ha planteado utilizar ventanas representativas de disponibilidad de red de unas tres horas y un escenario extremo sin red durante el período completo, en vez de pedir al usuario que conozca exactamente los horarios futuros de los apagones.

**Importante:** esa descripción recoge una dirección funcional discutida, no confirma que la versión actual ya implemente exactamente esos escenarios. Verificar el generador de escenarios y sus pruebas.

### Orden de cálculo

El orden de actualización temporal, las eficiencias, la prioridad de suministro de cargas, la carga desde la red, la carga desde PV y las reglas de corte o reserva son detalles críticos. Este documento no los presupone. Un agente debe localizar su implementación y documentarla antes de cambiar la simulación.

## 6. Recomendación de equipos

La recomendación debe partir del perfil del hogar y de los objetivos/escenarios evaluados. También puede tener que considerar el sistema que el usuario ya posee.

El flujo lógico es:

1. Obtener las necesidades energéticas y de potencia calculadas.
2. Consultar los componentes/candidatos disponibles en la fuente de datos existente.
3. Descartar combinaciones incompatibles o que incumplan los límites aplicables.
4. Evaluar los candidatos mediante los criterios del motor actual.
5. Ordenar y presentar las alternativas según el criterio vigente.
6. Mostrar al usuario qué configuración se recomienda y qué datos sustentan esa elección.

No asumir que «más barato» es siempre el criterio principal. En conversaciones de diseño se indicó preferencia por dimensionar primero por capacidad suficiente/menor capacidad adecuada, no ordenar automáticamente por precio. La regla exacta actualmente implementada debe verificarse en las pruebas del recomendador.

La UI no debe repetir la búsqueda de candidatos ni aplicar filtros técnicos distintos por su cuenta.

## 7. Catálogo y conversión comercial

La recomendación técnica y el catálogo comercial se relacionan, pero tienen propósitos diferentes:

- El recomendador determina qué configuración satisface las condiciones del modelo.
- El catálogo describe productos comerciales y sus especificaciones conocidas.
- La disponibilidad y el precio solo se muestran cuando están confirmados.
- La consulta comercial permite al usuario preguntar por un producto o solicitar una oferta.
- La solicitud de instalación puede reutilizar un resumen de vivienda/sistema/resultado para evitar que el usuario tenga que introducir de nuevo la misma información.

El traspaso de información de simulación a contacto debe reutilizar el estado existente; no crear un segundo perfil que pueda quedar desactualizado.

## 8. Flujo de navegación previsto

```mermaid
flowchart LR
    A[Inicio: simulación] --> B[Tu casa]
    B --> C[Tu sistema solar]
    C --> D[Resultado]
    D --> E[Recomendación]
    E --> F[Equipos y servicios]
    F --> G[Catálogo]
    F --> H[Aprende]
    F --> I[Contacto / instalación]
    E --> I
```

La aplicación debe conservar el estado al moverse entre estas áreas. Los destinos reales y el mecanismo que mantiene ese estado deben obtenerse de las rutas y la persistencia de la implementación.

## 9. Trazas que faltan por completar con el código

| Flujo que debe trazarse | Qué debe documentarse | Evidencia requerida |
|---|---|---|
| Alta/edición de aparato | Formulario → modelo → persistencia → perfil de carga | Código y pruebas |
| Edición de horarios/eventos | Entrada → normalización temporal → energía | Código y pruebas de dominio |
| Cálculo de demanda pico | Perfil temporal → coincidencia → límites de potencia | Código y casos límite |
| Configuración del sistema | Formulario/catálogo → validación → modelo | Código y pruebas |
| Simulación de apagón | Escenario → pasos temporales → resultados | Código y pruebas de regresión |
| Recomendación | Perfil → candidatos → filtros → ranking | Código y pruebas del recomendador |
| Guardado/carga | Estado de UI → serialización → almacenamiento → migración | Código y pruebas de persistencia |
| Solicitud de instalación | Datos de contacto + resumen opcional de simulación | Código y pruebas de integración |
