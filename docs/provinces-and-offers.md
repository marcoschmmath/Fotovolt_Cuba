# Provincias y ofertas del catálogo

La provincia es una preferencia global de compra, independiente de las viviendas y de los niveles de consumo. Se guarda como parte del estado de la aplicación.

## Dos entidades distintas

La ficha técnica identifica el equipo mediante un único `equipmentId` y contiene sólo características eléctricas y documentación del fabricante. No almacena precio, moneda ni vendedor.

Las ofertas comerciales se registran de forma independiente en `src/domain/catalog/offers.ts` (ofertas publicadas en el catálogo) o en la colección local `AppState.offers` (ofertas añadidas desde este dispositivo). Cada oferta tiene vendedor, precio opcional, moneda, fecha de cotización (si se conoce) y provincias. Varias ofertas pueden referirse al mismo equipo sin duplicar su ficha técnica.

## Registrar ofertas locales

Desde **Equipos**, registra una oferta en la sección **Precios y vendedores**. El precio puede quedar vacío cuando sólo se conoce la disponibilidad o se debe consultar. La provincia es obligatoria para que la oferta habilite el recomendador.

Un mismo equipo puede tener, por ejemplo, estas ofertas:

- Vendedor A, 180 USD, Camagüey.
- Vendedor B, 195 USD, Camagüey.
- Vendedor A, 205 USD, La Habana.

Son tres ofertas comerciales del mismo equipo, no tres productos.

## Recomendaciones y costes

Cada componente del kit debe tener al menos una oferta en la provincia seleccionada. El coste se calcula de forma independiente en USD y CUP, eligiendo para cada componente la oferta de menor precio en esa moneda. Un kit puede combinar vendedores distintos y conserva el origen de cada importe.

Nunca se suman monedas distintas ni se deduce una tasa de cambio. Si hay un único total comparable, puede participar en la ordenación económica de Pareto. Si hay precios en ambas monedas, se muestran ambos totales, pero no se comparan entre sí.

Las estaciones portátiles son una sola entidad comercial: se utiliza la oferta de la estación completa, sin volver a sumar su batería ni su inversor internos. Los kits completos de vendedores también permanecen indivisibles y conservan el precio total publicado para el paquete.

## Ofertas antiguas

Al actualizar desde el esquema anterior, los precios guardados dentro de fichas técnicas se migran a ofertas locales con vendedor por confirmar, fecha desconocida y sin provincia asignada. No se les inventan esos datos ni se usan para recomendar hasta completar su información comercial.
