# Provincias y ofertas del catálogo

La provincia es una preferencia global de compra, independiente de las viviendas y de los equipos seleccionados. Se guarda en el estado de la aplicación (`state.province`) y se puede cambiar desde el menú secundario o el flujo de necesidades. El recomendador no se ejecuta hasta que se ha seleccionado una provincia.

## Ficha técnica y oferta comercial

La ficha técnica identifica un modelo mediante un único `equipmentId` y contiene exclusivamente especificaciones eléctricas, límites, datos del fabricante y observaciones de verificación. Los tipos técnicos (`PanelSpec`, `BatterySpec`, `InverterSpec` y `PowerStationSpec`) no contienen precio, moneda ni vendedor.

Una oferta comercial (`Offer`) apunta a la ficha mediante `equipmentId` y contiene vendedor, precio opcional, moneda, fecha de la cotización (si se conoce), provincias, teléfono/WhatsApp y detalles. Varias ofertas pueden apuntar al mismo equipo sin duplicar su ficha técnica.

## Dónde se guardan las ofertas

**Ofertas publicadas:** `src/domain/catalog/offers.ts` exporta `OFFERS`. Son registros incluidos en el código y se actualizan mediante un commit y un despliegue.

**Ofertas locales:** desde **Mis equipos → Precios y vendedores** se registra una oferta asociada a una ficha que exista en el catálogo local. Se guarda en `AppState.offers` dentro del almacenamiento local del dispositivo. Se puede eliminar desde esa misma sección. No se comparte automáticamente con otros teléfonos ni se envía a un backend de vendedores.

La aplicación combina ambas fuentes para la vitrina pública y para preparar el catálogo de recomendación. Las ofertas locales no modifican la ficha técnica ni el array estático `OFFERS`.

## Registrar una oferta local

El formulario pide equipo, vendedor, moneda, provincia y fecha. El precio puede quedar vacío cuando el vendedor aún debe confirmarlo. Los detalles opcionales permiten añadir condiciones, existencia declarada o transporte.

Para repetir el mismo equipo con precio distinto en otra provincia, registra otra oferta. El formulario actual guarda una provincia por registro; el modelo permite varias provincias cuando el mismo precio aplica en más de un lugar.

Ejemplo:

| Equipo | Vendedor | Precio | Provincia |
| --- | --- | ---: | --- |
| Panel modelo A | Vendedor A | 180 USD | Camagüey |
| Panel modelo A | Vendedor B | 195 USD | Camagüey |
| Panel modelo A | Vendedor A | 205 USD | La Habana |

Son tres ofertas del mismo equipo, no tres productos.

## Cómo se muestran los precios

En la tarjeta de la vitrina, si existe una única oferta, se puede mostrar su precio. Cuando existen varias, la tarjeta muestra cuántas ofertas hay y remite al detalle para comparar vendedor, provincia, fecha y precio; no elige una cotización arbitraria para presentarla como «el precio» del equipo.

El recomendador filtra las ofertas por la provincia seleccionada. Para cada componente y cada moneda toma el precio positivo más bajo disponible. Un kit puede combinar vendedores distintos y muestra el origen de cada componente. No se suman USD con CUP ni se aplica conversión implícita.

Un total sólo existe en una moneda cuando **todos** los componentes necesarios tienen precio en esa moneda. Si hay un total completo en USD y otro en CUP, se muestran ambos por separado, pero no se comparan entre sí en Pareto. Una estación se trata como una unidad comercial más los paneles; sus partes internas no se vuelven a cobrar.

Los kits completos publicados por un vendedor son otro tipo de oferta (`CommercialKit`): su precio es el total declarado para el paquete indivisible, no una cesta recompuesta a partir de precios individuales.

## Persistencia y migración

El estado local usa la clave `calculadora-solar-cuba:v10`. Al migrar desde v9, los precios guardados en fichas técnicas se convierten en ofertas locales con vendedor «Vendedor por confirmar», fecha desconocida y ninguna provincia asignada. No se inventan ubicación, vendedor ni fecha. Esas ofertas migradas se conservan para que el usuario pueda completarlas, pero no habilitan la recomendación provincial hasta que se indique una provincia válida.

## Precaución sobre vigencia

La selección actual prioriza el menor importe positivo y utiliza la fecha sólo para desempatar importes iguales. No existe todavía una política automática de caducidad de precios. Las cotizaciones y la disponibilidad pueden cambiar; deben confirmarse con el vendedor antes de comprar.
