# Liza Chess

Torneos de motores de ajedrez para macOS, Windows y Linux. Nada más.

La *liza*, con z, era el campo donde se celebraban las justas medievales: de ahí «entrar en liza».

![Torneo en vivo, con dos partidas simultáneas y la clasificación](.github/capturas/torneo.png)

![Visor de partidas, con la barra y el gráfico de evaluación](.github/capturas/visor.png)

## Ejecutar desde el código

Requiere Node 22.13 o posterior.

    npm install
    npm start        # abre la app
    npm test         # pruebas del núcleo
    npm run dist     # empaqueta para este sistema en dist/

`.github/workflows/construir.yml` genera los tres paquetes en GitHub (pestaña Actions → Construir → Run workflow).

## Qué hace

- Motores UCI, con todas sus opciones. «Duplicar» permite enfrentar un motor consigo mismo con otra configuración.
- Todos contra todos, o uno contra el resto. Cada apertura se juega con ambos colores.
- Reloj con incremento, tiempo fijo, profundidad o nodos; varias partidas a la vez.
- 48 aperturas incluidas, o las tuyas en PGN o EPD.
- Torneos temáticos: elige una o varias aperturas (Najdorf, Francesa, Gambito de rey…) o escribe las jugadas de la tuya.
- Reconoce la apertura por la posición y muestra su nombre en español, con código ECO. Funciona sin internet.
- Pierde quien agota el tiempo, juega algo ilegal o se cae. Tablas y victorias claras se adjudican (se puede apagar).
- Pausa y reanudación. Si la app se cierra, las partidas a medias se juegan de nuevo.
- Mini tablero siempre visible, para seguir el torneo mientras usas otros programas.
- «Ver en el teléfono»: sigue el torneo desde el navegador del teléfono, en la misma red wifi, sin instalar nada (ver más abajo).
- Todas las partidas quedan en la base, con evaluación, profundidad y tiempo por jugada. Visor, motor en vivo, análisis de la partida completa y exportación a PGN.

No incluye: Chess960, tablas de finales, formato suizo, *pondering* ni motores WinBoard/XBoard.

## Ver en el teléfono

![La vista del teléfono: partida en vivo en claro y en oscuro, y una partida terminada](.github/capturas/telefono.png)

Botón «Ver en el teléfono» → encender → escanear el código QR con la cámara. Se ven las partidas en vivo, la tabla y las partidas terminadas, jugada a jugada.

- Solo se puede mirar: desde el teléfono no se puede iniciar, pausar ni borrar nada, y no se muestran rutas ni la configuración de los motores.
- Viene apagado, y se apaga al cerrar Liza Chess. Escucha solo en una dirección de tu red local, sin usar internet. Propone la red por la que tu equipo sale a la red; si eliges otra, la recuerda. Las de máquinas virtuales y VPN quedan al final, marcadas como «red virtual».
- La dirección lleva una clave al azar, distinta cada vez que abres Liza Chess. «Renovar clave» la cambia y desconecta a quien esté mirando.
- La conexión no va cifrada (HTTP): úsala en tu red, no en una wifi pública.
- Si el teléfono no conecta, revisa que esté en la misma red, que no sea una red de invitados y que el cortafuegos del equipo permita a Liza Chess recibir conexiones en redes privadas.

## Actualizaciones

Al abrir, y como máximo una vez al día, Liza Chess consulta en GitHub si hay una versión nueva. Si la hay, muestra sus novedades y el botón «Actualizar»: nada se descarga ni se instala sin pulsarlo. En «Buscar actualizaciones» puedes consultar cuando quieras o apagar la consulta automática. No se envían datos de uso.

- Nunca interrumpe un torneo: con uno en marcha no consulta, no descarga y no instala. Si pulsas «Actualizar», espera a que termine.
- Solo acepta versiones posteriores, descargadas por HTTPS de los Releases de este repositorio y firmadas con la clave del autor.
- Antes de instalar guarda una copia de tu base en la carpeta `respaldos`, junto a `liza.db`, y conserva las tres últimas. Si la versión nueva no abre, vuelve sola a la anterior, con esa copia.
- No pide permisos de administrador. Si no puede reemplazarse sola (el `.zip` de Windows, o una carpeta donde no puedes escribir), te lleva a la página de descarga.
- Desde la 0.5.0 o anterior, la 0.6.0 se instala a mano: las versiones siguientes ya se actualizan desde la app.

### Publicar una versión

Una sola vez, `node build/crear-clave.js` crea la clave de firma: la privada queda cifrada con contraseña en `~/.liza-chess`, fuera del repositorio. En cada versión, con los paquetes de GitHub en una carpeta, `node build/firmar.js carpeta` crea `Liza-Chess-actualizacion.json`, que se sube al Release junto a ellos. Ambos piden la contraseña en la terminal.

## Licencia y créditos

Liza Chess es software libre, bajo la GNU GPL, versión 3 o posterior ([`LICENSE`](LICENSE)). Piezas, sonidos y dependencias: [`CREDITOS.md`](CREDITOS.md).

Para usar tus propias piezas o sonidos, ponlos en una carpeta `personal/` junto a `liza.db` (detalles en `CREDITOS.md`).

## Dónde están los datos

Un solo archivo SQLite, `liza.db`, en la carpeta «Liza» de los datos de tu usuario. El botón «Base de datos» la abre. Para respaldarlo, cierra la app y cópialo.
No lo sincronices entre dos equipos con la app abierta.

## Estructura

| Archivo | Función |
|---|---|
| `src/core/engine.js` | Protocolo UCI y procesos |
| `src/core/game.js` | Árbitro: reloj, reglas, adjudicación |
| `src/core/schedule.js` | Emparejamientos, clasificación, Elo |
| `src/core/runner.js` | Marcha del torneo, partidas simultáneas |
| `src/core/openings.js` | Aperturas incluidas y archivos PGN/EPD |
| `src/core/themes.js` | Temas y sus variantes (`variantes.tsv`, generado por `build/variantes.js`) |
| `src/core/names.js` | Reconoce la apertura (`nombres.tsv`, generado por `build/nombres.js`) |
| `src/core/analysis.js` | Análisis posterior |
| `src/core/db.js` | SQLite |
| `src/core/replay.js` | Recorre una partida guardada |
| `src/core/phone.js` | «Ver en el teléfono»: encendido, clave y envío de cambios |
| `src/core/network.js` | Qué redes tiene el equipo y cuál proponer |
| `src/core/phone-server.js` | Su servidor de solo lectura, en un hilo aparte |
| `src/core/qr.js` | Código QR |
| `src/core/updates.js` | Actualizaciones: cuándo consultar, descargar e instalar |
| `src/core/manifest.js`, `update-source.js` | Qué se acepta: firma, versión y dirección |
| `src/core/update-install.js`, `update-swap.js` | Reemplazo de la app y vuelta atrás |
| `src/core/settings.js` | Ajustes de este equipo (`ajustes.json`) |
| `src/core/api.js` | Lo que la interfaz puede pedir |
| `src/ui/` | Interfaz, sin frameworks (`phone.*` es la página del teléfono) |

`src/core` no depende de Electron, y por eso se prueba con `node --test`.

## Si algo no abre

- **macOS**: cierra Liza Chess si está abierta. Luego, en la Terminal:

      mkdir -p /tmp/liza && cd /tmp/liza
      tar -xzf ~/Downloads/Liza-Chess-darwin-arm64.tar.gz   # o descomprime el .zip aquí
      cd Liza-Chess-darwin-arm64
      xattr -cr "Liza Chess.app"
      rm -rf /Applications/Liza.app "/Applications/Liza Chess.app"   # borra la versión anterior
      mv "Liza Chess.app" /Applications/

  Hay que borrar la anterior, que hasta la 0.5.0 se llamaba `Liza.app`: si ya hay una con el mismo nombre, `mv` mete la nueva dentro de ella. Tus torneos y partidas no se tocan: están en otra carpeta, `~/Library/Application Support/Liza`.

  El paquete que genera GitHub ya viene firmado (firma local, sin certificado de Apple) y le basta con `xattr -cr`. Si lo empaquetaste desde Windows o Linux, fírmalo después de ese paso: `codesign --force --deep --sign - "Liza Chess.app"`.

  Descomprímela primero en una carpeta temporal: descomprimirla directamente en `/Applications` con `ditto` falla. Los motores descargados pueden necesitar `xattr -c archivo`.
- **Windows** SmartScreen: «Más información» → «Ejecutar de todas formas».
- **Linux** se queja del *sandbox*: `./liza --no-sandbox`.
