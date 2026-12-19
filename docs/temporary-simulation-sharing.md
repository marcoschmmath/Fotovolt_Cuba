# Enlaces temporales para compartir simulaciones

La aplicación usa Cloudflare Pages Functions y Cloudflare KV. El navegador envía el JSON únicamente después de que el usuario acepta compartirlo. La función crea un token aleatorio de 256 bits, guarda el documento en KV durante 24 horas y devuelve una URL de solo lectura. La ruta GET devuelve el JSON como descarga.

## Configuración obligatoria en Cloudflare

El código no funcionará hasta crear y enlazar el namespace KV:

1. En Cloudflare, abre **Workers & Pages → KV** y crea un namespace llamado, por ejemplo, `FOTOVOLT_SIMULATION_SHARES`.
2. Abre el proyecto Pages de Fotovolt Cuba.
3. En **Settings → Functions → KV namespace bindings**, añade el binding:
   - Variable name: `SIMULATION_SHARES`
   - KV namespace: `FOTOVOLT_SIMULATION_SHARES`
4. Configura el binding tanto en **Production** como en **Preview** (pueden usar namespaces separados).
5. Vuelve a desplegar el proyecto. Los bindings se aplican a nuevos despliegues.

## Seguridad y privacidad

- Los enlaces usan 32 bytes aleatorios generados por Web Crypto (256 bits); no se derivan del ID de instalación ni de datos del cliente.
- KV elimina automáticamente cada entrada después de 24 horas.
- La URL funciona como credencial: cualquier persona que la obtenga puede descargar el JSON hasta que caduque.
- No se incluye información de contacto ni un identificador personal en el token.
- Las respuestas no se almacenan en caché y se marcan para que los buscadores no las indexen.
- El endpoint limita el cuerpo a 64 KiB y valida el formato antes de guardar.
- El JSON se almacena en Cloudflare KV; no está cifrado de extremo a extremo. El acceso al panel y a las credenciales de Cloudflare debe limitarse a administradores autorizados.

## Prueba manual

1. En un despliegue con el binding configurado, abre Contacto y deja marcada la casilla de compartir datos.
2. Pulsa **Escribir por WhatsApp**. Debe abrirse WhatsApp con un mensaje breve y una URL.
3. Abre la URL en un navegador: debe descargarse `fotovolt-cuba-simulacion.json`.
4. Pasadas 24 horas, la URL debe responder 404.
5. Repite en el dominio de Preview y Production para confirmar que ambos bindings están configurados.

Si el binding no está configurado, la API responde 503 y la interfaz muestra un aviso; no se descarga ningún archivo silenciosamente.
