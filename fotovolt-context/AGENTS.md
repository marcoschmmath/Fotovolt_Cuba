# AGENTS.md — Fotovolt Cuba

## Propósito del proyecto

Fotovolt Cuba es una aplicación web orientada principalmente a hogares cubanos. Ayuda a personas sin formación técnica a estimar su consumo eléctrico, comprender su autonomía durante apagones y estudiar qué combinación de paneles, almacenamiento e inversor puede responder a sus necesidades.

El proyecto también tiene un propósito comercial: presentar equipos que se pueden comercializar y convertir usuarios interesados en solicitudes de asesoramiento e instalación. La simulación es una herramienta de diagnóstico y conversión, no el único objetivo del producto.

## Regla fundamental para cualquier cambio

**Comprende el comportamiento existente antes de modificarlo.** No deduzcas la arquitectura real a partir de estos documentos: contrasta cada afirmación con el código, las pruebas y los datos actuales del repositorio. Cuando este documento y la implementación entren en conflicto, no cambies silenciosamente el comportamiento: identifica la diferencia, determina si es una regresión o una decisión pendiente y documenta el hallazgo.

## Cómo abordar una tarea

1. Lee este archivo y los documentos relevantes de `docs/`.
2. Inspecciona la implementación actual y localiza los componentes, funciones, modelos y pruebas afectados. No inventes rutas ni nombres de módulos.
3. Sigue el flujo completo de los datos que vas a modificar: entrada, normalización, cálculo, persistencia, presentación y consumidores posteriores.
4. Identifica invariantes y casos de regresión antes de editar.
5. Haz el cambio más pequeño que resuelva el problema, salvo que la tarea solicite expresamente una refactorización mayor.
6. Reutiliza modelos, servicios, componentes y fuentes de datos existentes. No crees una segunda implementación de una lógica que ya existe.
7. Añade o actualiza pruebas de dominio, integración o interfaz según el alcance.
8. Ejecuta las pruebas pertinentes y el build de producción. Informa exactamente qué ejecutaste y qué falló; nunca afirmes que una comprobación pasó si no la ejecutaste.
9. Revisa el diff completo para detectar cambios accidentales, datos ficticios, código muerto y modificaciones fuera del alcance.

## Reglas de producto

- La experiencia debe ser comprensible para usuarios no técnicos. Explica conceptos eléctricos con lenguaje cotidiano sin falsear su significado.
- Diseña pensando en las condiciones eléctricas de Cuba: apagones, servicio de red intermitente y variaciones de suministro. No supongas disponibilidad continua de la red.
- Las estimaciones deben evitar subestimar las necesidades reales del hogar. No introduzcas, sin embargo, un factor arbitrario de inflación en todos los cálculos: conserva el significado de cada modelo y justifica las hipótesis conservadoras donde correspondan.
- Los valores por defecto deben ser razonables, editables y claramente distinguibles de datos medidos o confirmados.
- No afirmes que la aplicación funciona sin conexión salvo que la implementación lo garantice y existan pruebas para ello.
- No inventes precios, inventario, disponibilidad, certificaciones, especificaciones de fabricante ni datos de contacto.
- No conviertas una recomendación técnica en una promesa de disponibilidad comercial. Un equipo compatible puede no estar disponible para la venta.

## Reglas para el motor energético

- El motor de consumo, los modelos de aparatos, la demanda temporal, la simultaneidad, la simulación y el dimensionamiento forman parte del núcleo funcional. Un cambio visual no justifica modificarlos.
- No sustituyas modelos no lineales o basados en ciclos/eventos por promedios simplificados sin una decisión explícita y pruebas que validen las consecuencias.
- Respeta la distinción entre potencia (W/kW) y energía (Wh/kWh), así como entre capacidad nominal y energía utilizable.
- Conserva la semántica temporal de cada tipo de carga. Por ejemplo, una carga continua, una carga por evento y un equipo con ciclo de trabajo no deben tratarse automáticamente como equivalentes.
- Las cargas que pueden coincidir deben analizarse mediante la lógica de demanda/simultaneidad existente; no derives la potencia pico sumando o promediando indiscriminadamente energías diarias.
- La recomendación debe consumir los resultados y modelos del motor existente. No implementes un segundo dimensionador dentro de la interfaz.

## Reglas para productos y estaciones de energía portátiles

- Reutiliza el catálogo y sus modelos actuales. No mantengas dos fuentes de verdad para un mismo producto.
- Una estación portátil (por ejemplo, de EcoFlow, BLUETTI, Pecron u OUPES) debe presentarse como un sistema integrado, no como una batería suelta.
- Al modelarla, respeta los datos concretos del modelo: energía nominal/utilizable, potencia AC continua y pico, eficiencia, límites de carga AC/PV, MPPT, tensión/corriente de entrada, salidas disponibles, expansión, transferencia/UPS y límites térmicos cuando esos datos estén documentados.
- No cuentes dos veces el inversor o el almacenamiento cuando se simula una estación integrada.
- No extrapoles especificaciones de una marca a todos sus modelos.

## Reglas de interfaz y navegación

La dirección funcional acordada separa dos áreas:

1. **Inicio / simulación:** hero compacto, etapas «Tu casa», «Tu sistema solar» y «Resultado», progreso real del usuario y recomendación de compra obtenida del motor existente. Los accesos secundarios de simulación y comprobación de ofertas deben seguir funcionando.
2. **Equipos y servicios:** catálogo comercial, sección educativa «Aprende» y contacto/solicitud de instalación.

Esta separación describe la dirección acordada para la interfaz; comprueba el estado del código antes de asumir que ya está implementada.

- Mantén el estado de la simulación al navegar entre páginas.
- Conserva los destinos y contratos de navegación existentes (incluidos Mi casa, Sistema, Resultado e Instalador) o migra todos sus usos de forma coherente.
- No dejes botones decorativos sin acción real.
- La interfaz debe ser responsive y mantener legibilidad y contraste en los temas Cobalto y Negro.
- Prefiere una jerarquía visual clara a acumular tarjetas, bordes y paneles.
- Respeta `prefers-reduced-motion` en animaciones y microinteracciones.

## Reglas de datos y persistencia

- Antes de cambiar un modelo persistido, averigua dónde y cómo se guarda, cómo se recupera y si existen datos de usuarios anteriores.
- Diseña migraciones o lecturas compatibles cuando proceda. No borres ni reinicialices perfiles, viviendas, aparatos, sistemas guardados u ofertas existentes como efecto colateral de un cambio de interfaz.
- Evita duplicar estado derivable. Define claramente qué dato es fuente de verdad y qué dato es un resumen calculado.
- No registres ni envíes información personal a servicios externos sin una justificación funcional y sin respetar el mecanismo de consentimiento existente.

## Herramientas y convenciones

- El entorno habitual del mantenedor es CachyOS/Arch Linux y Bun. Prefiere los comandos y scripts ya definidos por el repositorio y el gestor de paquetes fijado por sus archivos de lock.
- No añadas npm/npx ni otro gestor de paquetes si el repositorio ya fija Bun u otro gestor.
- No actualices dependencias por conveniencia durante una tarea funcional.
- Usa los scripts existentes de test, lint, typecheck y build; consulta `package.json` antes de asumir sus nombres.

## Cuándo considerar una tarea terminada

Una tarea no está completa solo porque la pantalla se vea bien. Debe preservar el comportamiento previo que queda fuera del alcance, cubrir el nuevo comportamiento con pruebas, compilar correctamente y dejar un diff revisable. El resumen final debe enumerar archivos modificados, decisiones relevantes, pruebas ejecutadas y limitaciones pendientes.
