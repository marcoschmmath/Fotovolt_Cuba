# Nota de contexto para bichi — Fotovolt Cuba

Este archivo conserva una referencia histórica del rediseño visual del área de kits. El trabajo descrito originalmente (recomendación principal, alternativas, información de capacidad y selección) ya evolucionó y la implementación actual debe tomarse como referencia, no el HTML de aquella propuesta.

## Fuentes vigentes

Antes de modificar la sección de recomendación, leer:

- `README.md`: estado funcional y rutas principales.
- `DESIGN.md`: navegación, jerarquía visual, temas y comportamiento responsive.
- `docs/recommender-decisions.md`: contrato del motor, selección de equipos, prueba opcional de 24 h, dimensionamiento, Pareto, precios y provincias.
- `docs/provinces-and-offers.md`: separación de ficha técnica y oferta comercial.
- `src/screens/Recommendations.tsx` y `src/screens/recommendations/`: interfaz actual.
- `src/domain/recommender/`: fuente de verdad del cálculo y de las alternativas.

## Contratos que no deben perderse

- Todas las cargas se toman de la selección editable de la vivienda; no hay perfiles de consumo que filtren equipos.
- La provincia debe seleccionarse antes de recomendar.
- Una recomendación se apoya en las fichas técnicas y en ofertas filtradas por provincia.
- Los precios no son atributos técnicos. El coste se calcula desde ofertas comerciales y USD/CUP permanecen separados.
- Las estaciones portátiles son unidades integradas.
- Los paquetes comerciales cerrados no se descomponen.
- La búsqueda complementaria «Otros modelos» no sustituye la frontera Pareto.
- La primera opción no debe etiquetarse como la más barata cuando el coste no es comparable.
- Todos los kits deben superar los 24 escenarios horarios de retorno de red. La prueba continua de 24 h sin red sólo se exige cuando se activa expresamente; no hay certificación automática de autonomía.

El alcance de un cambio de interfaz debe limitarse a la experiencia solicitada. No se debe copiar el algoritmo ni los datos de una maqueta histórica ni modificar el motor eléctrico sin una justificación y pruebas de dominio.
