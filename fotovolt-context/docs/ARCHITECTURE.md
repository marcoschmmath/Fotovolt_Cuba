# Arquitectura de Fotovolt Cuba

> **Estado de este documento:** mapa conceptual inicial elaborado a partir del contexto funcional conocido del proyecto. No es todavía un inventario verificado de carpetas, paquetes, rutas ni dependencias. Los nombres de las áreas siguientes describen responsabilidades, no necesariamente nombres de módulos del código.

## 1. Visión general

Fotovolt Cuba puede entenderse como una aplicación web con seis áreas funcionales que deben mantenerse conectadas mediante modelos y fuentes de datos compartidos:

1. **Experiencia y navegación:** páginas, rutas, formularios, resúmenes, estados de carga y navegación entre la simulación y el contenido comercial.
2. **Perfil del hogar y cargas:** viviendas, aparatos, hábitos de uso, horarios, ciclos, eventos y estimaciones de consumo.
3. **Configuración del sistema:** paneles, baterías, inversores, estaciones integradas y parámetros eléctricos relevantes.
4. **Cálculo y simulación:** energía, demanda temporal, simultaneidad, comportamiento durante apagones, balance energético y resultados.
5. **Recomendaciones:** búsqueda y evaluación de configuraciones de equipos que satisfagan las necesidades calculadas.
6. **Catálogo, aprendizaje y contacto:** fichas de productos, información educativa y captación de solicitudes de consulta o instalación.

La arquitectura debe evitar que la interfaz replique la lógica de dominio. Los componentes visuales presentan y solicitan datos; el dominio interpreta esos datos y calcula resultados; la persistencia conserva la información del usuario; las páginas comerciales consumen modelos del catálogo y los canales de contacto ya configurados.

## 2. Límites y responsabilidades

### 2.1 Presentación y navegación

Responsabilidades esperadas:

- Recoger y validar entradas del usuario.
- Presentar el estado de la vivienda, el sistema y los resultados.
- Mostrar el progreso de las etapas de simulación.
- Presentar recomendaciones calculadas por el dominio.
- Permitir navegar al catálogo, al contenido educativo y al contacto sin perder el estado del usuario.

La capa de presentación no debe contener una implementación alternativa de las fórmulas de consumo, autonomía o dimensionamiento.

### 2.2 Modelo del hogar y cargas

Debe representar, según los modelos efectivamente implementados:

- La vivienda y sus aparatos.
- Potencia y/o energía del equipo, con unidades explícitas.
- Modo de uso: continuo, por intervalo, por evento, cíclico u otros modos existentes.
- Duración, frecuencia y horario de uso.
- Variación entre días o ciclos semanales, si se encuentra habilitada.
- Reglas específicas de equipos como refrigeración, climatización y cocina.

Un modelo de aparato no debe reducirse automáticamente a «potencia × horas» cuando su comportamiento real se representa mediante eventos, ciclos o intervalos.

### 2.3 Modelo del sistema fotovoltaico

Debe describir los componentes del sistema y sus restricciones relevantes:

- Campo fotovoltaico: número de paneles, potencia y parámetros disponibles.
- Almacenamiento: capacidad nominal, capacidad utilizable y límites de operación conocidos.
- Inversor: potencia nominal, potencia pico y restricciones eléctricas disponibles.
- Configuración y compatibilidad de los componentes.
- Estaciones de energía portátiles como sistemas integrados, cuando estén soportadas.

No debe darse por supuesto que todos los productos tienen los mismos parámetros ni que una estación portátil equivale a cualquier combinación arbitraria de batería e inversor.

### 2.4 Cálculo y simulación

Responsabilidades conceptuales:

- Transformar los aparatos y hábitos en una demanda energética y temporal.
- Obtener la demanda simultánea y comprobar condiciones de potencia.
- Evaluar el sistema frente a perfiles de generación, almacenamiento y suministro de red.
- Representar escenarios de apagón y disponibilidad de red.
- Producir magnitudes que permitan explicar autonomía, déficit, energía no servida y estado de carga, cuando esas magnitudes formen parte de la implementación.

Las ecuaciones, el orden temporal de actualización, las eficiencias y las condiciones exactas de factibilidad deben documentarse desde el código fuente y las pruebas. Este documento no presupone esos detalles.

### 2.5 Motor de recomendaciones

Debe consumir los modelos y resultados del dominio para evaluar candidatos de equipos. La interfaz puede mostrar una recomendación, pero no debe recalcularla por separado.

Distinguir siempre:

- **Adecuación técnica:** el candidato satisface los criterios eléctricos y energéticos del algoritmo.
- **Disponibilidad comercial:** el producto existe en el catálogo y su disponibilidad está confirmada.
- **Oferta concreta:** una cotización recibida por el usuario puede verificarse mediante la funcionalidad correspondiente.

Estas tres situaciones no son intercambiables.

### 2.6 Catálogo, aprendizaje y contacto

El catálogo es el origen de la información comercial de productos. La sección educativa explica conceptos a usuarios no técnicos. La sección de contacto ofrece los canales configurados para consultas e instalaciones de Chávez Electrical.

Cuando el usuario solicita una instalación después de simular su vivienda, puede ser útil adjuntar un resumen del perfil y del resultado, siempre reutilizando el estado existente y las reglas de privacidad del proyecto.

## 3. Organización de la experiencia de usuario acordada

### Página 1: Inicio / simulación

- Hero compacto con acción para iniciar o continuar.
- Etapas «Tu casa», «Tu sistema solar» y «Resultado».
- Resúmenes de datos reales, con estados pendiente/completo basados en el estado de la aplicación.
- Recomendación de compra generada por el motor actual.
- Accesos secundarios a la simulación de apagón y a la comprobación de una oferta.

### Página 2: Equipos y servicios

- Catálogo organizado por categorías.
- Contenido educativo «Aprende».
- Contacto y solicitud de instalaciones.

Esta es la organización funcional solicitada más recientemente; debe contrastarse con las rutas y componentes actuales antes de implementar cambios.

## 4. Persistencia y estado

La persistencia es un límite arquitectónico crítico porque el usuario puede construir un perfil de vivienda y una o más configuraciones de sistemas. Antes de modificar cualquier modelo, el agente debe identificar:

- Fuente de verdad de cada entidad.
- Formato persistido y mecanismo de versionado, si existe.
- Proceso de carga, normalización y guardado.
- Claves o identificadores que relacionan vivienda, aparatos, sistemas, recomendaciones y ofertas.
- Compatibilidad con datos creados por versiones anteriores.

No se conoce aquí el mecanismo exacto de persistencia ni su esquema. Deben completarse mediante inspección del repositorio.

## 5. Calidad y pruebas

Las pruebas deben reflejar las capas del sistema:

- **Dominio:** unidades, modelos de aparatos, consumo, demanda, compatibilidad y cálculos.
- **Simulación:** escenarios de red y apagón, evolución del almacenamiento y condiciones de aceptación.
- **Recomendaciones:** búsqueda de candidatos, límites de productos, compatibilidad y criterios de selección.
- **Persistencia:** carga de perfiles existentes, guardado y migraciones.
- **Interfaz e integración:** formularios, navegación, estado compartido, recomendaciones y acciones comerciales.

Una modificación visual debe incluir pruebas de navegación/estado si afecta las rutas o los componentes que comparten datos. Una modificación de dominio debe incluir pruebas que protejan los resultados y casos límite pertinentes.

## 6. Mapa de implementación pendiente

Completar esta tabla después de inspeccionar la rama vigente. No rellenar con nombres supuestos.

| Responsabilidad | Archivo(s)/módulo(s) real(es) | Punto de entrada | Pruebas relevantes |
|---|---|---|---|
| Aplicación y rutas | Pendiente de inspección | Pendiente | Pendiente |
| Perfil del hogar | Pendiente de inspección | Pendiente | Pendiente |
| Modelos de aparatos | Pendiente de inspección | Pendiente | Pendiente |
| Perfil temporal/demanda | Pendiente de inspección | Pendiente | Pendiente |
| Configuración del sistema | Pendiente de inspección | Pendiente | Pendiente |
| Simulador | Pendiente de inspección | Pendiente | Pendiente |
| Motor de recomendaciones | Pendiente de inspección | Pendiente | Pendiente |
| Catálogo | Pendiente de inspección | Pendiente | Pendiente |
| Aprende | Pendiente de inspección | Pendiente | Pendiente |
| Contacto/instalador | Pendiente de inspección | Pendiente | Pendiente |
| Persistencia | Pendiente de inspección | Pendiente | Pendiente |

## 7. Preguntas que una auditoría del repositorio debe resolver

1. ¿Cuáles son las rutas y componentes reales de la aplicación?
2. ¿Qué módulos son la fuente de verdad del consumo y la demanda temporal?
3. ¿Qué intervalos temporales utiliza el simulador y dónde se definen?
4. ¿Cómo se modelan generación fotovoltaica, pérdidas, carga/descarga y red?
5. ¿Cuáles son exactamente las condiciones de compatibilidad y aceptación?
6. ¿Qué algoritmo, límites de búsqueda y criterios de ordenación usa el recomendador actual?
7. ¿Qué datos de productos son catálogo comercial y cuáles son parámetros genéricos del simulador?
8. ¿Dónde y cómo se persisten los perfiles y sistemas de usuario?
9. ¿Qué rutas y canales de contacto están actualmente configurados?
10. ¿Qué pruebas protegen cada uno de estos comportamientos?
