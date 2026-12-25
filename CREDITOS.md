# Créditos

Liza es software libre: © 2026 Alevi Peña, bajo la GNU GPL, versión 3 o posterior (`GPL-3.0-or-later`). Ver [`LICENSE`](LICENSE).

Material de terceros incluido:

## Piezas (`src/ui/piezas/`)

| | |
|---|---|
| Autor | Colin M. L. Burnett ([Cburnett](https://commons.wikimedia.org/wiki/User:Cburnett)) |
| Fuente | Wikimedia Commons, archivos `Chess_{k,q,r,b,n,p}{l,d}t45.svg` (por ejemplo, [Chess_klt45.svg](https://commons.wikimedia.org/wiki/File:Chess_klt45.svg)). Descargados el 24 de diciembre de 2026, sin modificar; solo se renombraron (`l` → `w`, `d` → `b`). |
| Licencia | El autor los publicó con triple licencia: GFDL, BSD y GPL (versión 2 o posterior). Liza los usa bajo la GPL, compatible con la de Liza. Lichess los distribuye también como GPLv2+ (`public/piece/cburnett`). |

## Sonidos (`src/ui/sonidos/`)

| | |
|---|---|
| Autor | [Enigmahack](https://github.com/Enigmahack), conjunto «SFX» de Lichess |
| Fuente | [`lichess-org/lila`](https://github.com/lichess-org/lila), `public/sound/sfx/{Move,Capture,Check,GenericNotify}.mp3`, commit `f3f61203e7843c2c7ede71f48a130f0caa808b3c`. Sin modificar. |
| Licencia | GNU AGPL, versión 3 o posterior, según `COPYING.md` de lila. La sección 13 de la GPL-3.0 permite combinarlos con Liza; estos cuatro archivos siguen bajo la AGPL. Texto íntegro en [`LICENSE.AGPL-3.0.txt`](LICENSE.AGPL-3.0.txt), copiado sin cambios de [gnu.org](https://www.gnu.org/licenses/agpl-3.0.txt). |

## Dependencias

- [chess.js](https://github.com/jhlywa/chess.js), de Jeff Hlywa: licencia BSD-2-Clause.
- [Electron](https://www.electronjs.org/): licencia MIT. Incluye Chromium y otros componentes con sus propias licencias.

## Piezas y sonidos personales

Liza busca primero una carpeta `personal/` dentro de su carpeta de datos (junto a `liza.db`), con los mismos nombres de archivo:

    personal/piezas/wK.svg … bP.svg
    personal/sonidos/Move.mp3, Capture.mp3, Check.mp3, GenericNotify.mp3

Cada archivo que encuentre ahí reemplaza al incluido. Ese material es de quien lo pone ahí: no forma parte de Liza ni se distribuye con ella.
