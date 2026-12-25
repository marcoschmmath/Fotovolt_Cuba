# Separación entre landing y aplicación

- `/` es la landing pública: explica el servicio, ayuda a entender el simulador y dirige a las acciones principales.
- La landing pública conserva su fotografía de portada y aplica efectos de movimiento al desplazarse (revelado progresivo y escalonado, parallax sutil en la imagen principal y microinteracciones). Los efectos están limitados a `/`; respetan `prefers-reduced-motion` y no alteran el contenido ni la composición.
- `/app/` es la aplicación React. Sus rutas hash incluyen Provincia (`#/necesidades`), Equipos (`#/hogar?nuevo=kit`), Kits (`#/recomendar`), Resultado del kit (`#/resultado-kit`), Catálogo (`#/equipos`), Mis equipos (`#/catalogo`), Aprender (`#/aprender`) e Instalador (`#/contacto`). Al seleccionar un kit, la comprobación se ejecuta directamente en Resultado. La ruta histórica `#/comprobar` se conserva como alias para enlaces guardados. Las herramientas avanzadas de vivienda, instalación y simulación también se conservan.
- Los enlaces históricos `/#/...` redirigen a su equivalente bajo `/app/#/...`.
- La pantalla Inicio de `/app/` no incluye la fotografía que aparece en la landing pública. La misma composición se utiliza en el navegador y en la APK offline; la fotografía y los efectos de scroll pertenecen sólo a `/`.
- La PWA y el service worker de la aplicación quedan limitados a `/app/`. El worker heredado de alcance raíz se retira para que no controle la landing ni las funciones `/api/`.
- Los recursos públicos que necesita la app se exponen también bajo `/app/images/`, `/app/fonts/` y `/app/icons/` mediante las reglas de `public/_redirects`.
- La recomendación necesita una provincia elegida. Las ofertas publicadas viajan con el código de la aplicación y las ofertas creadas por el usuario se guardan localmente; no se sincronizan con la landing ni con otros dispositivos.
- La PWA y la APK utilizan la misma separación entre ficha técnica y oferta comercial. El precio no forma parte de la ficha técnica; en recomendaciones se calcula a partir de ofertas filtradas por provincia.

La landing no contiene un formulario de captación desconectado de un backend. Sus acciones llevan al simulador, a la revisión de ofertas o al contacto real de WhatsApp configurado en la aplicación.
