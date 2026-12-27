# Liza Chess: reglas permanentes

App de escritorio para torneos de motores UCI (macOS, Windows, Linux). Dueño: Alevi Peña (`lachenmann`).

## Minimalismo
Solo torneos, base de partidas y análisis posterior. Ante una función nueva, la respuesta es no, salvo que Alevi la pida. Fuera de alcance sin pedido expreso: Chess960, suizo, tablas de finales, *pondering*, WinBoard/XBoard, cuentas, nube, telemetría, actualización sin pulsar un botón, otros idiomas.

## Idioma
Interfaz, documentación, comentarios y mensajes de commit en español. Identificadores del código en inglés.

## Material de terceros (crítico)
El repositorio es público. **Nunca** debe entrar al historial de Git, ni en un commit que luego se borre, material sin licencia libre: en particular, las piezas Alpha (Eric Bentzen) ni los sonidos estándar de Lichess.
- Ese material vive en `personal/`, que está en `.gitignore`. `git ls-files personal` debe salir vacío.
- `src/ui/piezas` y `src/ui/sonidos` contienen solo material libre (Cburnett; SFX de Enigmahack). Todo material nuevo se registra con autor, fuente y licencia en `CREDITOS.md`, verificada en la fuente original.
- La app sirve piezas y sonidos por el protocolo `liza://recursos/…` (`src/main.js`): primero `<userData>/personal/`, si no, lo incluido. Solo nombres de la lista. No relajar la CSP a `file:` ni desactivar `webSecurity`.
- Los paquetes se construyen sin `personal/` (`build/empaquetar.js` lo excluye).

## Arquitectura
Electron, JavaScript sin framework ni compilación. Única dependencia de ejecución: `chess.js`. Base con `node:sqlite`.
- `src/core` no depende de Electron; se prueba con `node --test` (`npm test`).
- Cada partida arranca procesos nuevos de ambos motores.
- El torneo guarda una copia de la configuración de los motores al crearse.
- Si un motor no arranca, el torneo se pausa; si se cae a mitad de partida, pierde.
- Las partidas interrumpidas vuelven a `pending`. Borrar un torneo no borra sus partidas.
- «Ver en el teléfono» (`src/core/phone*.js`): solo lectura, apagado por defecto, en la IP local elegida y nunca en todas las interfaces, con clave en la dirección y comprobación de `Host`. Archivos y campos por lista cerrada: no agregar rutas que cambien algo ni enviar filas enteras de la base. Corre en un hilo aparte para no estorbar los relojes. La red propuesta sale de `network.js` (ruta de salida, sin enviar nada); la app nunca cambia el cortafuegos.
- Actualizaciones (`src/core/update*.js`, `manifest.js`): nada se descarga ni se instala sin pulsar «Actualizar», y con un torneo en marcha ni siquiera se consulta. Todo lo que se abre pasa antes por firma Ed25519, versión mayor, tamaño y SHA-256. No usar `autoUpdater`. `update-swap.js` corre solo, fuera de la app: únicamente módulos de Node.
- La clave privada de firma está cifrada en `~/.liza-chess` y solo la usa Alevi: no leerla, no pedir la contraseña, no ponerla en el repositorio ni en los secretos de GitHub. `build/crear-clave.js` y `build/firmar.js` los ejecuta Alevi en su terminal. La clave pública (`KEY` en `update-source.js`) no se cambia: las copias instaladas dejarían de actualizarse.
- La etiqueta de una versión se crea solo después de ver en verde los seis trabajos de `construir.yml` sobre ese mismo commit.
- En Linux, lo que el usuario tenga en la carpeta de la app se copia a la versión nueva antes de abrirla. `tidy` no borra la versión anterior si no consta que esa copia terminó completa.
- Cada Release lleva los cuatro paquetes y `Liza-Chess-actualizacion.json`, firmado.
- Evaluaciones siempre desde el punto de vista de las blancas.
- Nombre visible: «Liza Chess», con espacio y sin guion; en nombres de archivo, `Liza-Chess-…`. Por dentro sigue siendo «Liza» y no se cambia: la carpeta de datos `Liza` (fijada en `src/main.js` antes del bloqueo de instancia única), `liza.db`, `personal/`, `LIZA_DATA`, `liza://`, `appBundleId` `cl.liza.app`, y en Windows `Liza.exe`, `%LOCALAPPDATA%\Programs\Liza` y su clave del registro.

## Pruebas
`LIZA_DATA=/ruta` cambia la carpeta de datos. **Usarla en toda prueba** para no tocar la base real de Alevi.

La 0.2.0 funciona en el MacBook M1 de Alevi y en su PC con Windows 11, incluido el instalador. La 0.4.0 funciona en ese PC, actualizando con sus datos, y en el MacBook M1, instalada desde el Release con los pasos del README, sin `codesign`; ahí el mini tablero lo sigue entre escritorios y queda sobre las apps a pantalla completa. «Ver en el teléfono» (0.5.0) funciona en el Mac con un teléfono real. La 0.6.0 se probó a mano en Windows 11: nombre, datos, vista del teléfono y elección de red.

Pendiente: probar la 0.6.0 en Linux Mint (en Linux solo se probó en GitHub) y hacer la primera actualización real desde la app, de la 0.6.0 a la siguiente.

## Licencia
GPL-3.0-or-later. Cada archivo fuente empieza con `SPDX-License-Identifier: GPL-3.0-or-later` y `Copyright 2026 Alevi Peña`.
