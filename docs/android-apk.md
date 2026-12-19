# Aplicación Android instalable (APK)

La APK empaqueta la misma aplicación React que se publica en `/app/`, con sus archivos dentro del instalador. No necesita abrir la web ni registrar la PWA para ejecutar el catálogo y el simulador.

## Qué funciona sin Internet

- Catálogo público de paneles, baterías, inversores y kits incluidos en la aplicación.
- Crear, editar y consultar viviendas.
- Configurar instalaciones y equipos.
- Ejecutar simulaciones, revisar resultados y probar escenarios.
- Guardar los datos en el almacenamiento local del propio teléfono.

Necesitan conexión: descargar o actualizar la aplicación, abrir páginas externas, WhatsApp y compartir simulaciones mediante el servicio de enlaces temporales.

Los datos locales del navegador y los de la APK son almacenamientos separados. La primera instalación de Android no importa automáticamente las viviendas guardadas en Chrome.

## Requisitos

- Bun, utilizado por este repositorio para instalar dependencias y compilar el frontend.
- Node.js 22 o posterior, requerido por la CLI oficial de Capacitor 8. Bun sigue siendo el gestor del proyecto; la CLI se ejecuta mediante su shebang de Node.
- Android Studio 2025.2.1 o posterior.
- Android SDK con una plataforma API 24 o superior y Android SDK Build-Tools.
- Un teléfono Android o un emulador para probar la instalación.

Se fija Capacitor 8.7.1 para mantener compatibilidad con Android 7 (API 24). Capacitor 8 requiere Node.js 22 o posterior y Android Studio 2025.2.1 como mínimo. Android Studio instala su propio JDK. En CachyOS/Arch, Android Studio puede instalarse desde AUR con el paquete `android-studio`; el asistente de Android Studio instala el SDK en `~/Android/Sdk` de forma predeterminada.

## Primera configuración

Desde la raíz del repositorio:

```bash
node --version   # debe ser v22 o superior
bun install --frozen-lockfile
bun run android:setup
```

El segundo comando instala `@capacitor/core`, `@capacitor/android` y `@capacitor/cli` en la versión 8.7.1 y genera el proyecto nativo `android/`. Se ejecuta una sola vez.

El identificador de Android queda fijado como `com.fotovolt.cuba`. No lo cambies después de distribuir la primera versión, porque Android lo utiliza para reconocer las actualizaciones de la aplicación.

Después de la configuración inicial, conserva en Git los cambios de `package.json`, `bun.lock` y el proyecto fuente `android/`. No subas `android/local.properties`, carpetas `build/`, archivos de firma ni contraseñas. El proyecto `android/` debe versionarse para que futuras compilaciones sean reproducibles.

## Descargar la APK de prueba desde GitHub Actions

El workflow `.github/workflows/verify.yml` (nombre visible en GitHub Actions: **Verify application**) incluye el job **Build downloadable Android APK**. Se ejecuta automáticamente en cada actualización de un PR dirigido a `master`, en cada push a `master` y cuando se inicia manualmente el workflow. El job Android comienza solamente después de que los tests y las compilaciones web/offline hayan terminado correctamente.

Para descargar la APK:

1. Abre la pestaña **Actions** del repositorio.
2. Selecciona una ejecución llamada **Verify application** correspondiente a la rama `feat/professional-landing` (o al commit que quieras probar).
3. Comprueba que los jobs **Tests and production build** y **Build downloadable Android APK** terminaron con una marca verde.
4. En la parte inferior de la página, abre **Artifacts** y descarga el archivo `fotovolt-cuba-debug-<commit>`.
5. Descomprime el ZIP. Dentro encontrarás `app-debug.apk`, que puedes instalar en un teléfono Android.

También puedes abrir **Checks** dentro del PR #10 y entrar en la ejecución **Verify application** asociada al último commit. El artefacto queda disponible durante 14 días.

Esta APK de CI está firmada con la clave de depuración que genera el runner. Sirve para instalar y probar desde cero, pero no para actualizar de forma fiable una APK de otra ejecución: cada runner puede generar una clave diferente. No es el archivo que debemos publicar como descarga permanente en la landing.

## Compilar una APK de prueba localmente

```bash
bun run android:debug
```

El comando vuelve a generar el bundle offline, lo sincroniza con Capacitor y compila:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Instálala en un teléfono conectado por USB con la depuración habilitada:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Prueba el recorrido completo: abre la APK, activa el modo avión y vuelve a entrar. Comprueba catálogo, fichas, viviendas, edición de equipos, recomendación, simulación y resultados. No basta con abrir la pantalla inicial.

## Generar una versión para distribuir

La APK de depuración es para pruebas. Para una versión pública:

1. Abre el proyecto con `bun run android:open`.
2. En Android Studio, selecciona **Build → Generate Signed Bundle / APK → APK**.
3. Crea una clave de firma o selecciona la clave permanente de Fotovolt Cuba.
4. Guarda la clave y sus contraseñas fuera del repositorio y conserva una copia de respaldo.
5. Genera la variante **release** y prueba esa APK en un teléfono limpio.
6. Incrementa `versionCode` y `versionName` antes de cada actualización.

No pierdas la clave privada: las actualizaciones deben estar firmadas con la misma clave que la aplicación instalada.

## Publicar la descarga en el landing

Crea una GitHub Release y adjunta la APK firmada con este nombre exacto:

```text
fotovolt-cuba.apk
```

El landing ya apunta al enlace estable:

```text
https://github.com/marcoschmmath/Fotovolt_Cuba/releases/latest/download/fotovolt-cuba.apk
```

Cuando se publique el primer archivo con ese nombre, el botón **Descargar APK para Android** comenzará a descargarlo sin cambiar el HTML.

## Qué hace la compilación Android

`bun run build:android` genera `dist-android/` con una sola entrada (la aplicación, no el landing), un `index.html` en la raíz para Capacitor y los recursos locales bajo `app/`. No registra el service worker PWA: los módulos JavaScript, las imágenes, las fuentes y los iconos viajan dentro de la APK.

La compilación web habitual (`bun run build`) mantiene sus entradas y rutas actuales. No se modifican las fórmulas eléctricas ni el recomendador.
