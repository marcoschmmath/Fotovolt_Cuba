# Estaciones de energía portátiles

## Modelo del equipo

Una estación portátil se registra como un único producto `PowerStationSpec`. Su ficha contiene, de forma anidada, los datos de la batería interna y del inversor/controlador solar. Esto conserva los límites de BMS, salida AC y MPPT sin convertir los componentes internos en productos que puedan combinarse por separado.

El recomendador admite dos familias de candidatos independientes:

- Equipo convencional: una batería suelta más un inversor suelto.
- Estación portátil: exclusivamente la batería y el inversor internos de esa misma estación.

Una estación siempre cuenta como una unidad. No se le añaden baterías externas y no se intercambia su inversor interno por otro. El recomendador sí puede combinarla con paneles que cumplan los límites de entrada FV de la estación.

## Datos técnicos necesarios

Para que la estación sea candidata al recomendador deben conocerse y validarse:

- Batería: capacidad y tensión nominales, Ah, límites de carga y descarga del BMS, DoD, eficiencia de carga y descarga y química.
- Salida AC/inversor: potencia continua y pico, duración del pico, eficiencia, tensión del bus interno, límites de corriente de carga/descarga y tensión AC de salida.
- Entrada solar: potencia y tensión FV máximas y, para cada MPPT, tensión mínima/máxima, corriente y potencia admitidas.
- Carga desde red: al menos un límite declarado del cargador AC (W o A).

No se deben convertir automáticamente 120 V en 110 V ni 230 V en 220 V. En el modelo actual, las tensiones de salida verificables son únicamente las que el sistema representa expresamente (110 V y 220 V).

La pantalla Catálogo exige los campos necesarios para una ficha verificable. La persistencia también descarta una estación incompleta; no rellena huecos copiando los valores de una batería o un inversor genéricos. El enlace a la ficha del fabricante debe guardarse en `sourceUrl`.

## Alta de un modelo verificado

1. Confirma el modelo/SKU exacto y obtén la ficha técnica del fabricante.
2. Registra todos los datos anteriores en Catálogo → Estaciones.
3. Comprueba que su calidad aparezca como «Ficha completa · verificable».
4. Inclúyelo en `VERIFIED_POWER_STATIONS` sólo cuando sus datos estén verificados. No introduzcas cifras estimadas para hacer que pase los filtros.

El registro de modelos se mantiene en `src/domain/catalog/powerStations.ts`. Está vacío inicialmente: no se precarga un BLUETTI, EcoFlow u otro modelo sólo con la capacidad de batería y la potencia anunciada, porque esos datos no bastan para verificar MPPT, corrientes del BMS y compatibilidad eléctrica.

## Disponibilidad comercial por provincia

La existencia de una ficha técnica no significa que un vendedor la ofrezca. Para que el recomendador la pueda proponer en una provincia concreta, debe existir una oferta con:

- `equipmentId`: el ID exacto de `PowerStationSpec`.
- vendedor, precio, moneda y fecha del anuncio;
- provincia o provincias confirmadas en `provinces`.

Las ofertas se mantienen en `OFFERS` dentro de `src/domain/catalog/showcase.ts`. No se deben asignar provincias por suposición. Si el anuncio no confirma cobertura, deja `provinces: []`; esa oferta no habilita el equipo en el recomendador provincial.

El catálogo técnico personal y el comprobador «Ya tengo una oferta» pueden mostrar una estación registrada aunque aún no exista una oferta comercial para recomendarla. El recomendador de compra sí aplica el filtro de disponibilidad provincial.

## Precio y kits comerciales

El precio de una estación es el precio de la unidad completa. El cálculo del kit suma:

`precio de los paneles + precio de la estación`

No suma además los precios internos de su batería o inversor. Para un kit comercial cerrado del vendedor se sigue usando el modelo de kit comercial indivisible: no se descompone en estaciones, paneles o componentes sueltos.
