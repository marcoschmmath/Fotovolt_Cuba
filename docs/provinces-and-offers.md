# Provincias y ofertas del catálogo

La provincia es una preferencia global de compra, independiente de las viviendas y de los niveles de consumo. Se guarda en el estado de la aplicación (province, esquema v8).

## Registrar ofertas

Los datos comerciales viven en src/domain/catalog/showcase.ts. La función offer(equipmentId, price, options) crea un registro con vendedor, precio, moneda, fecha y provincias.

```ts
offer('ver-panel-ja-550', 180, {
  seller: 'Vendedor A',
  provinces: ['camaguey'],
})
```

- Si dos vendedores ofrecen el mismo modelo, añade dos llamadas offer con el mismo equipmentId y distinto seller. El catálogo técnico mantiene una sola tarjeta para ese equipo.
- Si el mismo vendedor ofrece el equipo con precios distintos según la provincia, añade llamadas separadas con el mismo seller y equipmentId, cada una con su precio y su grupo de provincias.
- Una oferta puede incluir varias provincias en provinces cuando el mismo precio y condiciones se aplican a todas ellas. Por ejemplo, para el mismo modelo se pueden crear filas de Camagüey y La Habana con precios distintos.
- No declares provincias que no estén respaldadas por la información que tienes. Un arreglo vacío significa que la oferta aún no está asociada a una provincia.
- Para que un equipo pueda entrar en una recomendación provincial, debe existir al menos una oferta del equipo en esa provincia. La ficha técnica por sí sola no acredita una oferta local.

## Recomendaciones

Cada componente de un kit generado debe tener al menos una oferta registrada en la provincia elegida. Los componentes pueden pertenecer a vendedores distintos, pero la provincia debe coincidir para todos.

Los paquetes completos de vendedores se registran en src/domain/catalog/commercialKits.ts. Su propiedad provinces corresponde al paquete completo; sus componentes no se separan ni se combinan con otros vendedores.

## Estado de los datos actuales

Las ofertas que ya estaban en el catálogo no incluían provincia y se conservan con provinces: []; no se les atribuye una ubicación por inferencia. Tampoco se añadieron ofertas de paneles sin datos de vendedor. Por eso el filtro provincial puede dejar el recomendador sin equipos elegibles hasta que se completen esas ofertas. La implementación no inventa ubicaciones ni precios.