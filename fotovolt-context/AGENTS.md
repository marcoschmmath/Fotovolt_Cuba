# AGENTS.md — Fotovolt Cuba

## Propósito

Fotovolt Cuba es una aplicación para hogares cubanos que permite declarar necesidades eléctricas, encontrar kits compatibles, comprobar equipos y estudiar el comportamiento de una instalación bajo suministro intermitente. También contiene un catálogo público, aprendizaje y contacto para asesoramiento/instalación.

La interfaz debe hablar a personas sin formación técnica. Los resultados son estimaciones: no sustituyen la inspección, los datos de placa/fabricante, el diseño eléctrico ni la puesta en servicio por personal cualificado.

## Procedimiento obligatorio

1. Lee este archivo y los documentos específicos del área.
2. Inspecciona los archivos actuales, tipos, llamadas, persistencia y pruebas antes de editar.
3. Sigue el dato desde su origen hasta todos los consumidores, no sólo la pantalla visible.
4. Identifica qué reglas son físicas, cuáles son heurísticas y cuáles son límites del producto.
5. Haz el cambio mínimo que resuelve la tarea, salvo que se haya solicitado una refactorización.
6. No crees una segunda fórmula, simulador, recomendador o modelo duplicado en la UI.
7. Añade o actualiza pruebas de dominio, integración o interfaz.
8. Ejecuta la suite y los builds relevantes. Informa exactamente qué pasó; no afirmes que algo está probado si no se ejecutó.
9. Revisa el diff para detectar cambios fuera de alcance, campos obsoletos y datos comerciales o técnicos sin fuente.

## Producto y UX

- Mobile-first, con escritorio completo. La navegación principal incluye Inicio, Kits, Equipos, Aprender e Instalador en la barra superior; la barra inferior omite Aprender y el menú secundario se mantiene accesible también en escritorio.
- El flujo de recomendación tiene Provincia → Equipos → Kits → Resultado. La provincia es obligatoria para filtrar ofertas. Los equipos se seleccionan antes de recomendar, y la prueba opcional de 24 h sin red se activa en esa misma pantalla. Al elegir un kit, la comprobación se ejecuta directamente en Resultado.
- Una vivienda nueva empieza con Nevera, Ventilador, Bombillas LED, Carga de teléfonos móviles y Router seleccionados. La persona puede añadir o quitar equipos.
- El motor utiliza todos los equipos y actividades seleccionados; los identificadores antiguos se conservan sólo para leer datos históricos y no filtran cargas.
- Mantén accesibles las herramientas avanzadas de vivienda, instalación y simulación, y la administración de viviendas.
- No dejes botones decorativos ni cambies los destinos hash sin migrar todos los enlaces.
- La interfaz utiliza los temas Blanco y Negro y debe conservar contraste, foco, teclado y `prefers-reduced-motion`.

## Motor energético

- Respeta la distinción entre W/kW y Wh/kWh, capacidad nominal y energía útil, potencia continua y pico.
- Conserva eventos, ciclos, horarios, cocina y simultaneidad. No sustituyas esos modelos por promedios sin una decisión y pruebas.
- No alteres las fórmulas eléctricas al realizar un cambio puramente visual.
- La simulación temporal es el veredicto de factibilidad. El mínimo FV diario o un total de kWh no reemplaza escenarios horarios.
- Un dato técnico ausente no significa límite ilimitado ni compatibilidad verificada.
- La demanda sostenida y la sobrecarga de arranque se comprueban por separado.

## Fichas técnicas y ofertas: dos modelos separados

Este contrato es obligatorio:

- `PanelSpec`, `BatterySpec`, `InverterSpec` y `PowerStationSpec` son fichas técnicas. No agregues `price`, `currency` ni `seller` a esos tipos.
- `Offer` es una cotización asociada por `equipmentId`. Contiene vendedor, precio opcional, moneda, fecha opcional, provincias y detalles/contacto.
- Varios vendedores, fechas o provincias pueden tener ofertas independientes para el mismo equipo. No dupliques la ficha técnica para representar una cotización.
- Las ofertas estáticas viven en `src/domain/catalog/offers.ts`; las introducidas desde Mis equipos viven en `AppState.offers` y se guardan localmente en v10. No hay sincronización entre dispositivos.
- La provincia filtra las ofertas y los equipos elegibles. No uses una oferta de otra provincia para completar el total de un kit.
- No inventes precio, stock, vendedor, fecha, garantía, disponibilidad ni especificaciones. La existencia de una ficha no prueba que el producto esté en venta.
- La política actual elige el menor importe positivo por componente y moneda; la fecha desempata importes iguales. No hay caducidad automática de cotizaciones.

## Estaciones y paquetes comerciales

- Una estación portátil es un único SKU integrado. Su ficha contiene la batería y el inversor internos, que no se sustituyen ni se cobran por separado.
- El coste de un kit con estación suma paneles y una oferta de estación completa, no los elementos internos.
- Un `CommercialKit` es un paquete completo e indivisible. Se comprueba como una unidad y conserva el precio total del vendedor; no entra en el producto cartesiano de equipos sueltos.

## Recomendador

- Usa `src/domain/recommender/` como única fuente de verdad. No implementes filtrado o Pareto en componentes visuales.
- Los candidatos deben pasar compatibilidad eléctrica, configuración FV/strings y todos los escenarios obligatorios.
- Los 24 escenarios horarios de retorno de red forman la comprobación base. La prueba continua de 24 h sin red sólo se ejecuta cuando la persona la activa expresamente antes de recomendar; no se añade una certificación automática de autonomía.
- La frontera compara Wp FV, energía AC útil de batería, potencia AC continua y coste sólo si es comparable.
- El coste se calcula desde ofertas completas por moneda. Nunca se mezclan USD y CUP ni se inventa un tipo de cambio.
- Las estaciones y los kits modulares se conservan como arquitecturas distintas.
- «Otros modelos» admite hasta quince alternativas distintas. Es un máximo, no una cantidad garantizada, y no constituye otra frontera Pareto.
- Consulta siempre `docs/recommender-decisions.md` antes de modificar filtros, objetivos, poda o criterios de selección.

## Persistencia

- La clave actual es `calculadora-solar-cuba:v10`.
- Antes de cambiar un modelo persistido, revisa `loadState`, `saveState`, sanitizadores y migraciones en `src/domain/persistence/storage.ts`.
- La migración v9 → v10 traslada precios antiguos a ofertas con vendedor por confirmar, fecha desconocida y provincias vacías.
- No borres ni reinicialices viviendas, instalaciones, catálogos ni ofertas como efecto colateral.
- Los resúmenes de UI deben derivarse de las entidades de origen, no duplicar el precio en una ficha técnica.

## Herramientas

- Usa Bun y los scripts de `package.json`; no añadas npm/npx ni otro gestor si no se solicita expresamente.
- No actualices dependencias por conveniencia.
- Prefiere commits pequeños y verificables, tests y build en GitHub Actions y preview de Cloudflare en PR.
- No fusiones un PR ni cambies su estado sin autorización expresa.

## Documentos de consulta

- `README.md`: estado del producto y desarrollo.
- `DESIGN.md`: navegación y sistema visual.
- `docs/recommender-decisions.md`: contrato del recomendador.
- `docs/provinces-and-offers.md`: entidades y precios comerciales.
- `docs/power-stations.md`: topología de estaciones integradas.
- `docs/android-apk.md`: APK offline.
