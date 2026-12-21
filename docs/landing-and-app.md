# Separación entre landing y aplicación

- `/` es la landing pública: explica el servicio, ayuda a entender el simulador y dirige a las acciones de conversión.
- `/app/` es la aplicación React. Sus rutas hash existentes se conservan, por ejemplo `/app/#/necesidades`, `/app/#/oferta` y `/app/#/contacto`.
- Los enlaces históricos `/#/...` redirigen a su equivalente bajo `/app/#/...`.
- La PWA y el service worker de la aplicación quedan limitados a `/app/`. El worker heredado de alcance raíz se retira para que no controle la landing ni las funciones `/api/`.
- La aplicación comparte el mismo origen y almacenamiento local. No se migra ni se borra el estado guardado del navegador.
- Los recursos públicos que necesita la app se exponen también bajo `/app/images/`, `/app/fonts/` y `/app/icons/` mediante las reglas de `public/_redirects`; así se mantienen dentro del alcance de la PWA.

La landing no contiene un formulario de captación desconectado de un backend. Sus acciones llevan al simulador, a la revisión de ofertas o al contacto real de WhatsApp configurado en la aplicación.
