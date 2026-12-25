# Liza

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
- Todas las partidas quedan en la base, con evaluación, profundidad y tiempo por jugada. Visor, motor en vivo, análisis de la partida completa y exportación a PGN.

No incluye: Chess960, tablas de finales, formato suizo, *pondering* ni motores WinBoard/XBoard.

## Licencia y créditos

Liza es software libre, bajo la GNU GPL, versión 3 o posterior ([`LICENSE`](LICENSE)). Piezas, sonidos y dependencias: [`CREDITOS.md`](CREDITOS.md).

Para usar tus propias piezas o sonidos, ponlos en una carpeta `personal/` junto a `liza.db` (detalles en `CREDITOS.md`).

## Dónde están los datos

Un solo archivo SQLite, `liza.db`. El botón «Base de datos» abre su carpeta. Para respaldarlo, cierra la app y cópialo.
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
| `src/core/api.js` | Lo que la interfaz puede pedir |
| `src/ui/` | Interfaz, sin frameworks |

`src/core` no depende de Electron, y por eso se prueba con `node --test`.

## Si algo no abre

- **macOS**: cierra Liza si está abierta. Luego, en la Terminal:

      mkdir -p /tmp/liza && cd /tmp/liza
      tar -xzf ~/Downloads/Liza-darwin-arm64.tar.gz   # o descomprime el .zip aquí
      cd Liza-darwin-arm64
      xattr -cr Liza.app
      rm -rf /Applications/Liza.app                  # borra la versión anterior
      mv Liza.app /Applications/

  Hay que borrar la anterior: si sigue ahí, `mv` mete la nueva dentro de ella. Tus torneos y partidas no se tocan: están en otra carpeta, `~/Library/Application Support/Liza`.

  El paquete que genera GitHub ya viene firmado (firma local, sin certificado de Apple) y le basta con `xattr -cr`. Si lo empaquetaste desde Windows o Linux, fírmalo después de ese paso: `codesign --force --deep --sign - Liza.app`.

  Descomprímela primero en una carpeta temporal: descomprimirla directamente en `/Applications` con `ditto` falla. Los motores descargados pueden necesitar `xattr -c archivo`.
- **Windows** SmartScreen: «Más información» → «Ejecutar de todas formas».
- **Linux** se queja del *sandbox*: `./liza --no-sandbox`.
