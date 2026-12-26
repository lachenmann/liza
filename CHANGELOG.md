# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones según [SemVer](https://semver.org/lang/es/).

## 0.6.0 - sin publicar

- La app pasa a llamarse **Liza Chess**. Los datos siguen en la misma carpeta, «Liza»: tus torneos, partidas, piezas y sonidos aparecen como estaban. En Windows, el instalador cambia los accesos directos antiguos por los nuevos, y no crea uno en el escritorio si no lo tenías.
- «Ver en el teléfono» propone la red por la que el equipo sale a la red, en vez de la primera de la lista. Reconoce las redes de máquinas virtuales y VPN también por su dirección MAC y su rango, y las deja al final, marcadas. Recuerda la red que elijas y, si nadie se conecta en 20 segundos, muestra una ayuda breve.
- Actualizaciones desde la app: avisa cuando hay una versión nueva y, si pulsas «Actualizar», la descarga, comprueba su firma, respalda la base, se cierra y vuelve a abrir. Si la versión nueva no abre, restaura la anterior y la base. Nunca durante un torneo. La consulta, una vez al día, se puede apagar.

## 0.5.0 - 2026-12-25

- Reconoce la apertura por la posición, aunque se llegue por otro orden de jugadas, y la afina en vivo: en los tableros, el visor y la lista de partidas. Nombres en español, con código ECO. También afina los nombres de las aperturas incluidas y de los temas; los que vienen de un archivo no se tocan.
- «Ver en el teléfono»: partidas en vivo, tabla y partidas terminadas en el navegador del teléfono, en la misma red wifi, sin instalar nada. Se abre con un código QR. Es solo para mirar, viene apagado y se apaga al cerrar Liza.
- El PGN lleva la apertura en las etiquetas `ECO` y `Opening`.
- Al abrir la base por primera vez, completa la apertura de las partidas ya jugadas que no la tenían.
- Salir con Cmd+Q sin un torneo en marcha cierra Liza a la primera.
- La búsqueda de partidas no distingue tildes: «dragon» encuentra «Dragón».

## 0.4.0 - 2026-12-25

- Paleta «Madera», en claro y oscuro, e ícono a juego.
- Señal de jaque: halo rojo bajo el rey atacado y sonido propio, en vivo y en el visor.
- Mini tablero: ventana pequeña, siempre visible, que sigue el tablero que suena.
- Al terminar una partida, la posición final y el resultado se ven dos segundos antes de pasar a la siguiente.
- El tablero cambia de tamaño con un tirador en su esquina, en vivo y en el visor.
- Torneos temáticos: 81 temas con buscador, o uno propio escribiendo sus jugadas; desde la posición del tema o repartiendo sus variantes conocidas. Con menos de seis variantes, parte por defecto de la posición.

## 0.3.0 - 2026-12-25

- Licencia GPL-3.0-or-later (antes MIT).
- Piezas Cburnett y sonidos SFX de Enigmahack, ambos libres, en lugar del material anterior, que no tenía licencia libre. Ver `CREDITOS.md`.
- Piezas y sonidos propios desde una carpeta `personal/` en la carpeta de datos.
- Instalador para Windows, sin permisos de administrador. Actualizar y desinstalar conservan los datos.
- Cada paquete incluye las licencias de Liza, de los sonidos (AGPL), de chess.js y de Electron, y los créditos.
- La versión de Windows sin instalador se entrega en `.zip`.

## 0.2.0 - 2026-12-24

- Piezas con animación.
- Flecha de la última jugada.
- Barra de evaluación, desde el punto de vista de las blancas.
- Sonidos, con opción de apagarlos y de elegir qué tablero suena.
- Nuevo juego de piezas.

## 0.1.0 - 2026-12-24

Primera versión.

- Motores UCI con sus opciones, y duplicado de un motor con otra configuración.
- Todos contra todos, y uno contra el resto.
- Reloj, tiempo fijo, profundidad o nodos.
- Partidas simultáneas.
- 48 aperturas incluidas, y lectura de PGN y EPD.
- Adjudicación.
- Pausa y reanudación.
- Base SQLite.
- Visor, motor en vivo, análisis de partida completa y exportación a PGN.
