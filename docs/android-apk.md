# Aplicación Android instalable (APK)

La APK empaqueta la misma aplicación React que se publica en `/app/`, con sus archivos dentro del instalador. No necesita abrir la web ni registrar la PWA para ejecutar el catálogo y el simulador.

La pantalla Inicio de la aplicación no muestra la fotografía de portada de la landing pública, ni en `/app/` ni en la APK. Ambas versiones de la aplicación comparten la misma composición; la fotografía y los efectos de scroll pertenecen sólo a la landing pública `/`.

El icono de Fotovolt Cuba se mantiene de forma independiente al logotipo del instalador. `assets/brand/logo.svg` contiene la imagen aprobada del sol y los seis paneles, sin redibujar ni alterar su composición; el SVG actúa como contenedor del arte raster original. `@capawesome/capacitor-assets` usa esa misma fuente para generar los iconos PWA y los recursos adaptativos de Android. Los encabezados del landing y de la aplicación usan el mismo símbolo (`/icons/fotovolt-cuba-logo.svg` y `/app/icons/fotovolt-cuba-logo.svg`), y el service worker lo incluye en la caché offline.

## Qué funciona sin Internet

- Catálogo público y fichas de paneles, baterías, inversores y estaciones integradas.
- Seleccionar provincia y ejecutar el recomendador de kits con el catálogo y las ofertas incluidos en la APK.
- Consultar importes por moneda y el vendedor asociado a cada componente cuando exista una cesta completa.
- Crear, editar y consultar viviendas; comprobar kits y revisar resultados.
- Configurar instalaciones avanzadas, ejecutar simulaciones y probar escenarios.
- Registrar ofertas locales en Mis equipos y guardarlas en el almacenamiento local del propio teléfono.

Necesitan conexión: descargar o actualizar la aplicación, abrir páginas externas, WhatsApp y compartir simulaciones mediante el servicio de enlaces temporales.

Las ofertas publicadas en `src/domain/catalog/offers.ts` viajan con la versión instalada. Las ofertas añadidas manualmente, viviendas, instalaciones e historial quedan en el almacenamiento local del dispositivo. No existe sincronización automática entre el almacenamiento de Chrome y el de la APK ni entre dos teléfonos. La primera instalación de Android no importa automáticamente las viviendas guardadas en Chrome.

## Requisitos

Para compilar y publicar la APK mediante GitHub Actions no necesitas instalar Android Studio ni herramientas Android en tu PC. El runner de GitHub instala Node.js 22, Bun 1.4.5, Java 21 y Android SDK.

Para compilar localmente sí necesitas Node.js 22 o posterior, Bun, Java 21 y Android SDK/Build-Tools. Android Studio es una forma de instalar y administrar el SDK, pero no interviene en el proceso de publicación automatizado.

Se fija Capacitor 8.7.1 y el identificador de Android es `com.fotovolt.cuba`. No cambies ese identificador después de distribuir la primera versión, porque Android lo utiliza para reconocer las actualizaciones de la aplicación.

## Descargar la APK de prueba desde GitHub Actions

El workflow `.github/workflows/verify.yml` (nombre visible en GitHub Actions: **Verify application**) incluye el job **Build downloadable Android APK**. Se ejecuta en las actualizaciones de un PR dirigido a `master`, en los pushes a `master` y cuando se inicia manualmente el workflow. El job Android comienza solamente después de que los tests y las compilaciones web/offline hayan terminado correctamente.

Para descargar la APK:

1. Abre la pestaña **Actions** del repositorio.
2. Selecciona una ejecución llamada **Verify application** correspondiente a la rama o al commit que quieras probar.
3. Comprueba que los jobs **Tests and production build** y **Build downloadable Android APK** terminaron con una marca verde.
4. En la parte inferior de la página, abre **Artifacts** y descarga el archivo `fotovolt-cuba-debug-<commit>`.
5. Descomprime el ZIP. Dentro encontrarás `app-debug.apk`, que puedes instalar en un teléfono Android.

El artefacto de prueba queda disponible durante 14 días. Esta APK está firmada con la clave de depuración que genera el runner; sirve para instalar y probar desde cero, pero no para actualizar de forma fiable una APK de otra ejecución, porque cada runner puede generar una clave diferente.

## Firma permanente y publicación automática

La publicación definitiva no necesita Android Studio ni una compilación local. El workflow usa dos secretos del repositorio:

- `ANDROID_SIGNING_KEY`: contenido Base64 de la clave privada PEM.
- `ANDROID_SIGNING_CERT`: contenido Base64 del certificado X.509 PEM.


Genera ambos archivos una sola vez, en una carpeta privada **fuera del repositorio**. En Linux puedes usar:

```bash
umask 077
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out fotovolt-release-key.pem
openssl req -new -x509 -key fotovolt-release-key.pem -out fotovolt-release-cert.pem -days 36500 -sha256 -subj "/CN=Fotovolt Cuba Android Release/"
base64 -w0 fotovolt-release-key.pem
base64 -w0 fotovolt-release-cert.pem
```

Copia la primera salida Base64 en el secreto `ANDROID_SIGNING_KEY` y la segunda en `ANDROID_SIGNING_CERT`. En GitHub, abre **Settings → Secrets and variables → Actions → New repository secret** para crear cada uno. No pegues esos valores en el repositorio, en un issue, en un artefacto ni en una conversación. Conserva los dos archivos originales en un respaldo seguro y no vuelvas a generar otra clave para publicar una actualización.

La creación de la clave es un paso de configuración inicial. Como ya está generada y los secretos están guardados en GitHub, no repitas el proceso ni sustituyas esos secretos. Conserva una copia de respaldo segura de los archivos originales: todas las actualizaciones deben usar la misma clave de firma. Si se pierde, no podrás firmar actualizaciones compatibles con la instalación existente.

El workflow realiza estas operaciones al recibir una etiqueta de versión `v*`:

1. Ejecuta tests y compilaciones web/offline.
2. Genera el proyecto Android con Capacitor y construye la variante release sin firma.
3. Convierte la clave PEM al formato PKCS#8 DER que requiere `apksigner`.
4. Comprueba que la clave privada corresponde al certificado.
5. Alinea, firma y verifica la APK.
6. Crea una GitHub Release y adjunta el archivo `fotovolt-cuba.apk`.

El número de versión visible dentro de la APK (`versionName`) se toma de la etiqueta, sin la `v` inicial. La primera versión prevista es `v0.1.0`, que instala como **0.1.0**. El `versionCode` interno aumenta usando el número de ejecución de GitHub Actions. La versión de desarrollo que aparece en el menú se toma de `package.json`; mantén ese valor alineado con la etiqueta.

**La clave de firma ya está configurada en los secretos del repositorio. No vuelvas a generar otra clave.** Para publicar desde la web de GitHub (sin terminal):

1. Primero fusiona a `master` el PR con la versión que vas a distribuir.
2. Abre la pestaña **Releases** del repositorio y pulsa **Draft a new release**.
3. En **Choose a tag**, escribe `v0.1.0` y elige **Create new tag: v0.1.0 on publish**.
4. En **Target**, selecciona `master` y comprueba que apunta al commit fusionado que deseas publicar.
5. Escribe el título `Fotovolt Cuba 0.1.0`, genera las notas y pulsa **Publish release**.

GitHub crea la etiqueta y ejecuta el workflow. Como la Release ya existe, el workflow adjunta automáticamente `fotovolt-cuba.apk` cuando termina la firma. Si la ejecución falla, revisa **Actions → Verify application** antes de volver a intentar. No crees dos etiquetas iguales ni publiques una versión sobre un commit que no esté en `master`.

Para próximas publicaciones usa etiquetas nuevas: `v0.1.1` para correcciones, `v0.2.0` para cambios funcionales y `v1.0.0` cuando se considere estable.

El landing ya apunta al enlace estable:

```text
https://github.com/marcoschmmath/Fotovolt_Cuba/releases/latest/download/fotovolt-cuba.apk
```

Cuando se publique la primera release con ese archivo, el botón **Descargar APK para Android** comenzará a descargarlo sin cambiar el HTML.

## Compilar una APK de prueba localmente (opcional)

La compilación local es opcional; no es necesaria para publicar desde GitHub Actions. Con las herramientas Android configuradas, el comando es:

```bash
bun run android:debug
```

El comando genera:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Para instalarla mediante USB con depuración habilitada:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Prueba el recorrido completo: abre la APK, activa el modo avión y vuelve a entrar. Comprueba catálogo, fichas, viviendas, edición de equipos, recomendación, simulación y resultados. No basta con abrir la pantalla inicial.

## Qué hace la compilación Android

`bun run build:android` genera `dist-android/` con una sola entrada (la aplicación, no el landing), un `index.html` en la raíz para Capacitor y los recursos locales bajo `app/`. No registra el service worker PWA: los módulos JavaScript, las imágenes, las fuentes y los iconos viajan dentro de la APK.

La compilación web habitual (`bun run build`) mantiene sus entradas y rutas actuales. La compilación Android incluye los módulos del recomendador, el catálogo técnico y las ofertas versionadas dentro de los recursos locales. No necesita descargar un servicio remoto para realizar la búsqueda; los enlaces externos, WhatsApp y la API de compartir simulaciones sí necesitan conexión.
