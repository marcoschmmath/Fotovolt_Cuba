# Paquete inicial de contexto — Fotovolt Cuba

Este paquete contiene documentación inicial para ayudar a agentes de programación a comprender el objetivo, los límites funcionales y los contratos importantes de Fotovolt Cuba.

## Contenido

- `AGENTS.md`: reglas de trabajo que deben leer los agentes antes de modificar el proyecto.
- `docs/ARCHITECTURE.md`: arquitectura conceptual y tabla para completar con los módulos reales.
- `docs/DATA-FLOW.md`: flujos lógicos de vivienda, consumo, sistema, simulación, recomendación y contacto.
- `docs/INVARIANTS.md`: reglas funcionales, compatibilidad histórica y requisitos pendientes de confirmar.

## Importante: documentación inicial, no auditoría del código

Los archivos se redactaron a partir del contexto del proyecto compartido en conversaciones. No se ha inspeccionado en esta tarea la rama actual del repositorio ni se han contrastado los nombres de carpetas, funciones, tipos, rutas, scripts o pruebas.

Por esa razón:

- Los diagramas describen flujos funcionales, no llamadas verificadas entre módulos.
- Las responsabilidades no son nombres de paquetes o carpetas.
- Los comportamientos históricos y requisitos discutidos están marcados para verificación.
- La tabla de mapeo en `docs/ARCHITECTURE.md` debe completarse contra el código real.

No uses los documentos como sustituto de leer el código afectado. Su propósito es orientar la exploración, prevenir cambios fuera de alcance y recordar decisiones que los agentes no deben olvidar.

## Instalación

Copia `AGENTS.md` a la raíz del repositorio y copia el directorio `docs/` a esa misma raíz. Si ya existe un `AGENTS.md`, integra las reglas en lugar de sobrescribirlo ciegamente.

## Próxima mejora recomendada

Realizar una auditoría de la rama vigente y sustituir las secciones pendientes por un mapa real de:

- rutas y componentes;
- módulos de dominio y fuentes de verdad;
- puntos de entrada del simulador y recomendador;
- persistencia y esquema de datos;
- pruebas que protegen cada invariante.
