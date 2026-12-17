# Tablero de métricas de Duskheir

Herramienta de análisis de los datos de playtest de Duskheir, desarrollada para el trabajo final de Métricas de Videojuegos (UADE). Calcula los dieciséis indicadores definidos en el capítulo de métricas del GDD (Beta 2) a partir de una exportación de Talo, aplica las reglas de validación de datos del protocolo y compara cada resultado con su rango esperado y con las alarmas poblacionales correspondientes.

El tablero es un sitio estático: no requiere instalación, servidor ni dependencias externas. Los datos se procesan en el navegador de quien lo utiliza; la única copia fuera de él es la exportación que el equipo decide compartir en su base de datos (ver *Datos compartidos y sitio del equipo*).

## Estado del desarrollo

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Lectura de datos, validación, motor de indicadores y sección de Administración | Implementada |
| 2 | Combinación y comparación de versiones del conjunto de datos | Implementada |
| 3 | Laboratorio: gráficos por indicador y pestaña de alarmas | Implementada |
| 4 | Capturas cenitales de los niveles y mapas de calor | Implementada |
| 5 | Presentación por pilares de diseño (diapositivas y página continua) | Implementada |
| 6 | Informe automático vinculado a las decisiones de diseño | Implementada |
| 7 | Tablero de los dieciséis indicadores, rangos y alarmas junto a cada indicador, lectura de cada resultado y exportación de gráficos | Implementada |
| 8 | Revisión de idioma, accesibilidad y dispositivos móviles | En curso |

## Uso

1. Abrir `index.html` en un navegador actual (Chrome, Edge o Firefox). Si el navegador restringe la página abierta desde el disco, se puede servir la carpeta con `python -m http.server 8765 --directory tools/metrics/dashboard` y abrir `http://localhost:8765`.
2. En **Administración > Fuente de datos**, cargar el ZIP que envía Talo desde *Data exports*. También se aceptan el CSV de eventos, un libro XLSX con las mismas columnas o un registro de salida de Godot con líneas `[Metrics]`.
3. Revisar **Validación de los datos**: qué sesiones se incluyeron, cuáles se excluyeron y por qué motivo.
4. Consultar el **Tablero**, que reúne los dieciséis indicadores en una pantalla, y la lista *Qué revisar primero*. Con datos cargados, el tablero abre directamente en esta sección.
5. Ajustar, cuando corresponda, los **Filtros del análisis**, las **Referencias por nivel** y los **Umbrales y alarmas**. El rango y las alarmas de cada indicador también se editan desde su panel en el Laboratorio (*Ajustar rango y alarmas*). Los cambios se guardan en el navegador y recalculan los resultados de inmediato; la configuración puede exportarse e importarse como JSON para compartirla con el equipo.

## Versiones y comparación

Cada archivo cargado se conserva como una versión, a la que se le puede asignar un nombre y notas (por ejemplo, los cambios de diseño introducidos o las condiciones de la sesión).

- **Análisis combinado.** Las versiones marcadas en la columna *Analizar* se reúnen en un único análisis. Como las exportaciones sucesivas de Talo suelen superponerse, un evento presente en más de un archivo se cuenta una sola vez, identificado por su id de Talo. Los registros de Godot no tienen un identificador global y no se deduplican.
- **Comparación.** Dos versiones se comparan con la misma configuración. Para cada indicador se informa la diferencia (en puntos porcentuales cuando el indicador es un porcentaje), si el valor se acerca o se aleja del rango esperado y, cuando el indicador lo permite, un intervalo del 95 % de la diferencia: el de Newcombe (método híbrido de score) para proporciones con numerador y denominador (C01, C04, E01, P04, P05) y un intervalo bootstrap percentil para medianas (C02, C03, PL01, P01). Una diferencia se considera distinguible de la variación de muestreo cuando su intervalo no contiene el cero. Estos intervalos tratan cada intento como una observación independiente; dado que los intentos de un mismo jugador están correlacionados, con pocos jugadores subestiman la incertidumbre. Se listan además las alarmas que aparecen y las que dejan de cumplirse entre ambas versiones.

## Datos compartidos y sitio del equipo

El tablero se publica en el sitio interno del estudio, en `https://fuenteki-internal.github.io/duskheir_metrics/index.html`, y comparte la base de datos del equipo (Firebase Realtime Database) con el tablero de Jigsaw Jab. En el sitio, el enlace *FuentekiLab* de la barra superior vuelve a la página de inicio del estudio; abierto desde el repositorio del juego, el enlace no se muestra. La dirección de la base y el nodo de Duskheir se definen en `js/config/shared_base.js`; con la dirección vacía, cada navegador conserva solo sus propias versiones.

- **Al abrir el tablero** se consulta la última exportación compartida (`duskheir/ultimo`). Si todavía no está guardada en el navegador, se descarga, se registra como una versión más y se activa. Si ya estaba guardada, se conserva la selección de versiones vigente. Si no tiene sesiones para analizar (una exportación vacía o dañada), se guarda como versión pero no se activa, y un aviso pide compartir de nuevo una versión válida.
- **Al cargar un archivo nuevo** se ofrece compartirlo con el equipo, lo que requiere la contraseña del equipo. Las versiones no compartidas muestran además el botón *Compartir* en el historial, y las del equipo que ya no son la última, *Compartir de nuevo*, que las vuelve a enviar para que pasen a ser la última.
- **Al eliminar una versión del equipo** solo se borra de este navegador, porque la copia del equipo no se modifica desde el tablero. Su identificador queda anotado en las preferencias (`dh.prefs`, `sharedDismissed`), de modo que no se vuelve a descargar al abrir el tablero; el aviso de la fuente de datos ofrece *Volver a descargar*.
- **Formato.** Cada envío crea `duskheir/versiones/<id>` con `info` (nombre del archivo, fecha y tamaño), `datos` (el archivo comprimido con gzip, en base64 y dividido en partes de ocho millones de caracteres) y `clave`, y actualiza `duskheir/ultimo`. Las reglas de la base admiten la escritura solo cuando la clave coincide con la del equipo.

La carpeta `duskheir_metrics/` del repositorio `fuenteki-internal.github.io` es una copia exacta de esta carpeta y no se edita a mano. Después de cada cambio en el tablero se ejecuta `tools/metrics/publish_dashboard.ps1`, que replica los archivos (incluidas las capturas de `maps/`) y elimina en el sitio los que ya no existen aquí; luego se confirman los cambios en ambos repositorios. Con `-Check`, el script solo informa si el sitio está desactualizado.

## Tablero

Reúne los dieciséis indicadores en una sola pantalla, agrupados por pilar de diseño. Cada tarjeta muestra el código, el valor, el nombre, una barra con la franja del rango esperado y la posición del valor, la posición respecto del rango y la cantidad de alarmas poblacionales activas; al seleccionarla se abre el indicador en el Laboratorio. Encima de las tarjetas se informan las sesiones analizadas, los indicadores dentro y fuera del rango y los indicadores con alarmas activas, junto con el pilar que concentra más indicadores fuera del rango.

La lista *Qué revisar primero* presenta los indicadores fuera del rango y, a continuación, los que se encuentran dentro del rango con alarmas activas, cada uno con la lectura de ese resultado. Al final se listan los casos de decisión que se cumplen.

**Rango y alarmas.** La posición del valor respecto del rango esperado y las alarmas poblacionales se informan por separado. Un indicador puede encontrarse dentro del rango y, a la vez, tener alarmas activas, porque las reglas de alarma evalúan la proporción de jugadores que cumple una condición y no el valor agregado. En todas las secciones, el chip de estado indica la posición respecto del rango (dentro del rango, desvío aceptable, fuera del rango, falta referencia o sin datos) y una marca aparte indica la cantidad de alarmas activas. Los textos del Informe y de la Presentación que cuentan indicadores «en alarma» incluyen ambos casos.

## Audiencia

Describe quiénes jugaron y con qué equipos, sin intervenir en los indicadores. Encabezan la sección la cantidad de jugadores (alias distintos de Talo) y de sesiones, el porcentaje de jugadores con teclado y mouse y con joystick (cada jugador se asigna al esquema con el que acumuló más tiempo de juego activo; sin esa medición, al esquema registrado al iniciar la sesión), los minutos jugados con cada esquema y el sistema operativo y la resolución más frecuentes. Debajo se detallan, por sesión, el esquema de control y el grupo de experiencia; el sistema operativo, la resolución, la relación de aspecto, el modo de ventana y la versión del juego; y, desde el build que los registra, el procesador, los núcleos, la tarjeta gráfica, la memoria RAM (por rangos) y la frecuencia de actualización. La dirección `#lab/participants` de versiones anteriores abre esta sección.

## Laboratorio

El Laboratorio presenta los dieciséis indicadores agrupados por pilar de diseño, sobre el mismo análisis activo de la sección de Administración (versiones seleccionadas, filtros y umbrales).

- **Combate, Exploración, Plataformeo y Progresión.** Cada indicador incluye su valor general, la lectura del resultado según el GDD, el editor de su rango esperado y de sus reglas de alarma (*Ajustar rango y alarmas*) y entre una y tres vistas complementarias: la distribución de las observaciones, el desglose por encuentro, nivel, sección o jugador, matrices de encuentro por tipo de enemigo o de nivel por secreto, la curva de muerte según el número de intento, el saldo de Éter a lo largo de la sesión y mapas cenitales de permanencia, caídas y golpes de trampa.
- **Enemigos y encuentros.** La pestaña Combate abre con los enemigos que participan en algún encuentro (retrato, categoría, vida base, tipos de daño a los que son inmunes y cantidad de encuentros y de unidades en que aparecen) y con la composición de cada encuentro catalogado, agrupada por nivel, junto a su tasa de muerte en el primer intento, sus muertes y sus jugadores (C01). Un encuentro que incluye un guardián de cristal (`CRYSTAL_ROCK_MOON`) es de élite y el del jefe final (L5Q1) es de jefe. El motor toma la categoría de cada encuentro de este catálogo, de modo que los datos registrados antes de la regla, que informaban esos encuentros como comunes, se analizan con la categoría correcta; C02, C03 y el valor general de C01 consideran solo los encuentros comunes.
- **Alarmas.** Reúne los casos de decisión que se cumplen y, por indicador y regla, cada alarma activa con su valor observado, su umbral y el tamaño de muestra.

Criterios de representación:

- La franja sombreada marca el rango esperado y las líneas discontinuas, los umbrales de alarma y otras referencias, siempre con su nombre y su valor.
- Los colores de estado (verde, rojo y celeste) se reservan para el estado del valor y se acompañan del mismo símbolo que en la Administración. Las series sin significado de estado usan una paleta categórica de orden fijo, verificada para distintos tipos de visión cromática.
- Los mapas de calor y el descubrimiento de secretos usan escalas de diez niveles (ver *Mapas de nivel*); el resto de las matrices usa una escala secuencial de un solo tono. En los mapas de calor la escala se aplica sobre la raíz cuadrada del valor, para que unas pocas celdas de permanencia muy alta no oculten el resto del nivel.
- **Tipo de gráfico.** Sobre cada gráfico de un indicador, unos botones (*Ver como*) muestran los mismos datos de otra forma; la primera opción es el gráfico original. Las alternativas dependen del tipo de dato:
  | Datos | Alternativas |
  |---|---|
  | Un valor por encuentro, sección, enemigo o jugador | Barras, Ranking (de mayor a menor), Puntos |
  | Un valor por nivel | Barras, Puntos, Por nivel (línea en el orden del juego) |
  | Dos valores por fila (caídas y trampas, acumulación y escasez) | Barras, Puntos unidos por una línea, Por nivel |
  | Muestras individuales (C02, C03, PL01) | Histograma, Distribución (un punto por observación, con mediana y cuartiles), Acumulada |
  | Daño por encuentro y tipo de enemigo (C02, C03) | Matriz, Proporción por encuentro, Torta del total por tipo |
  | Partes de un total (resultados de PL01, Perfect Dodge en C04, compra en P03) | Barras o cifras, Torta |
  La torta solo se ofrece con cinco partes o menos (`DH.viz.DONUT_MAX`); con más, las porciones dejan de poder compararse. La elección se mantiene durante la visita y es la misma en el Laboratorio, la presentación y el informe; los botones no se imprimen ni salen en la imagen PNG.
- Cada gráfico muestra sus valores al pasar el puntero o al recorrerlo con el teclado e incluye una vista en tabla con los mismos datos.
- Cada gráfico puede descargarse como imagen PNG y, cuando tiene tabla, sus datos como CSV (separado por punto y coma en español). El resumen de cada indicador, con su valor y su lectura, también se descarga como PNG. Las imágenes incluyen las capturas de los niveles solo cuando la página se sirve desde un servidor; abierta desde el disco, el navegador impide leerlas.
- El aviso de muestra insuficiente aparece una sola vez por página; los valores afectados se marcan con un asterisco y un borde punteado.
- Los filtros del análisis quedan fijos debajo de la barra superior al desplazarse por la página.

## Presentación

La Presentación ordena los resultados del análisis activo como una exposición oral: portada, objetivos del análisis (los cuatro pilares, cada uno con su color, y sus indicadores, junto a un fragmento de combate en bucle; al imprimir se ve su primer cuadro), recorrido del dato desde el juego hasta los indicadores (cada paso con su título y su cifra, y el control de los intervalos de muestreo), muestra analizada, participantes y equipos (esquema de control, memoria, resolución, modo de ventana, frecuencia de actualización y sistema operativo, con la cantidad de jugadores de cada valor), el tablero de indicadores (el mismo de la sección Tablero), resultados por objetivo (con una imagen que acompaña la cantidad de alarmas), una diapositiva por indicador, los enemigos del juego y la composición de los encuentros (antes de los indicadores de combate), los mapas de secretos, permanencia y caídas, las fotos de las seis secciones de plataformeo con más intentos fallidos, la respuesta a los objetivos, la tabla de datos cruzados y una diapositiva por hallazgo de la lectura conjunta, solo con sus cifras clave y su gráfico (la de Dusk, en la mitad izquierda, con un fragmento del movimiento en bucle a la derecha), porque la lectura se cuenta en la exposición y queda escrita en el Informe; las zonas críticas se muestran en el mapa del nivel que más concentra, con cada zona en un círculo numerado y el ícono de su problema principal, junto a una tarjeta por zona con los eventos de cada tipo (los enemigos con su imagen), y luego los mapas de cada nivel con todos los eventos, las alarmas poblacionales (una fila por indicador), las conclusiones por objetivo, las limitaciones y dos diapositivas de cierre (*¿Preguntas?* y *Gracias*). La comparación entre versiones, los pasos a seguir y las referencias quedan en el Informe.

- **Diapositiva de indicador.** Muestra qué mide el indicador, su valor, su estado y la cantidad de alarmas activas, la posición respecto del rango esperado, la cantidad de jugadores, una lectura en una oración para lectores de otras áreas (dentro del rango, por encima o por debajo, con la interpretación de diseño del GDD), el cálculo general en una línea (`formula` en `kpi_meta.js`) y los eventos y propiedades de los que sale el número. El gráfico es la primera vista del indicador en el Laboratorio; los gráficos de barras con más de catorce filas se dividen en dos columnas.
- **Mapas.** Las diapositivas de mapas muestran los cinco niveles con una sola leyenda (`DH.viz.mapLegend`); en el mapa de permanencia la escala va de *menos* a *más*, porque cada nivel se colorea respecto de su propio máximo.
- **Encuentros.** En los gráficos, las tablas y los textos cada encuentro se nombra por su número dentro del nivel, en el orden del catálogo (*Nivel 3 · E5*); el identificador del juego (`L3Q5`) queda como descripción emergente en la composición de los encuentros.
- **Formatos.** *Diapositivas* muestra una diapositiva por vez, diseñada en 1280 × 720 y escalada al espacio disponible o a la pantalla completa. *Documento* muestra todas las diapositivas en una página continua. En pantallas angostas las diapositivas se reacomodan al ancho del dispositivo.
- **Navegación.** Flechas, Re Pág y Av Pág o la barra espaciadora avanzan y retroceden; Inicio y Fin van a la primera y a la última; F activa la pantalla completa. En pantallas táctiles se desliza hacia los costados. Cada diapositiva tiene su dirección (`#presentation/<número>`).
- **Exportar PDF.** Abre el diálogo de impresión del navegador con una diapositiva por página, en 1280 × 720 apaisado, sin márgenes ni encabezados del navegador y con el tema que se ve en pantalla: en el tema noche cada página sale con el fondo oscuro de las diapositivas. Mientras el diálogo está abierto, todas las páginas del documento toman ese tamaño (la página por defecto es la A4 vertical del informe, y el diálogo toma de ella el papel). Como destino se elige *Guardar como PDF*: las impresoras virtuales, como *Microsoft Print to PDF* o *Adobe PDF*, imponen su propio papel y vuelven a girar las diapositivas. En el formato *Documento* pasa antes a *Diapositivas*, porque el PDF conserva siempre el diseño de diapositiva. Al cerrar el diálogo vuelve a la diapositiva abierta.
- **Solo indicadores fuera de lo esperado.** Omite las diapositivas de los indicadores dentro del rango para una exposición breve.
## Informe

El Informe redacta, a partir del análisis activo, un documento con la estructura de un trabajo académico. Se actualiza con cada cambio de datos o de configuración y no requiere edición manual.

| Parte | Contenido |
|---|---|
| Portada y resumen | Curso, título, equipo, fecha, versiones analizadas; resumen con la muestra, la cantidad de indicadores en cada estado y las alarmas activas |
| 1. Introducción | El juego, los cuatro objetivos de diseño del GDD y la organización del informe |
| 2. Método | Instrumentación (diccionario de eventos y contexto común), procesamiento y validación (Tabla 1), indicadores y criterios de evaluación (Tabla 2), muestra (Figura 1), participantes y equipos (criterio del esquema de control, valores más frecuentes y Tabla 3) |
| 3. Resultados | Tabla resumen y, por objetivo, cada indicador: qué mide, cómo se calcula, valor, estado, alarmas activas con su caso más marcado y la visualización principal del Laboratorio como figura numerada |
| 4. Hallazgos del análisis conjunto | Método de la lectura conjunta, respuesta a cada objetivo con sus criterios, indicadores y eventos que combina cada hallazgo, y una subsección por hallazgo con su lectura y su figura; las zonas críticas, con su tabla y sus mapas |
| Comparación | Las dos versiones elegidas en Administración, con la tabla de diferencias e intervalos; se omite si no hay dos versiones distintas |
| Discusión | Por objetivo, la lectura del GDD de cada desvío y las reglas de alarma que se cumplen; casos de decisión verificados |
| Limitaciones y conclusiones | Generadas a partir de la muestra, la validación, los estados y la lectura conjunta; conclusión por objetivo y pasos a seguir con su prioridad, evidencia e indicador de control |
| Referencias y anexos | Referencias citadas; diccionario de eventos (Anexo A), configuración del análisis (Anexo B) y detalle de todas las alarmas activas (Anexo C) |

- **Títulos.** Los títulos de sección son más grandes y tienen un color propio en cada tema (amarillo y violeta claro en el tema noche; violeta y azul en el tema día), para ubicar las secciones con rapidez.
- **Figuras y tablas.** Se numeran en orden de aparición, con el número y el título arriba y una nota abajo que indica los eventos y propiedades de origen.
- **Impresión y PDF.** *Imprimir o guardar como PDF* abre el diálogo de impresión del navegador. La página se imprime en A4 con el tema que se ve en pantalla (en el tema noche, la hoja entera, márgenes incluidos, toma el color oscuro del papel), sin la barra de navegación, y evita cortar figuras, tablas y mapas entre páginas cuando caben en una.
- **Anexos.** Pueden omitirse con la casilla *Incluir anexos*.

## Mapas de nivel

Los mapas del Laboratorio se dibujan sobre una captura cenital de cada nivel, generada en Godot por el complemento `addons/duskheir_metric_maps`.

- **Generación.** En el editor, *Project > Tools > Capture Metric Level Maps*. El complemento instancia cada nivel en un mundo propio, sin modificar la escena abierta y sin ejecutar la lógica de juego, y lo renderiza con una cámara ortográfica cenital. Oculta el follaje (`Trees`, `Bushes`), las partículas, el jugador, la interfaz y las luces del nivel, y las reemplaza por una iluminación neutra, de modo que todos los niveles se lean de la misma forma. También puede ejecutarse sin intervención: `Godot --path . --editor -- --capture-metric-maps [--levels=level_01,level_03] [--markers-only | --sections-only | --combat-only]`. Con `--markers-only` conserva las imágenes y los límites y solo vuelve a leer los marcadores y el retrato de Rem; con `--sections-only` (o *Project > Tools > Capture Platforming Section Photos*) solo vuelve a tomar las fotos de las secciones de plataformeo; con `--combat-only` (o *Project > Tools > Capture Combat Roster*) solo vuelve a leer los encuentros y a tomar los retratos de los enemigos.
- **Límites.** Cada captura cubre las paredes invisibles del nivel (`InvisibleWalls`) y todos los objetos de métricas, con un margen de 15 m. Si un nivel necesita otros límites, se definen en `tools/metrics/level_map_settings.json` (opcional), por ejemplo `{"levels": {"level_05": {"bounds": [-140, 70, -165, 10], "hide": ["Roofs"]}}}`.
- **Resultado.** Una imagen WebP por nivel en `maps/`, los límites y marcadores en `maps/level_maps.json` y la misma información en `js/config/level_maps.js`, que la página carga sin servidor. La imagen ubica el eje x hacia la derecha y el eje z hacia abajo, igual que los mapas del tablero. Los marcadores son los secretos (`SecretWaypoint`), el inicio de cada sección de plataformeo (`PlatformingCourse`), los checkpoints, el punto donde aparece Rem (el nodo `Player` del nivel) y el fin del nivel (el disparador `EndTransition` o, en el último nivel, el diálogo posterior al jefe final que carga el desenlace). El complemento también renderiza la cara de Rem desde su modelo, en pose de reposo, como `maps/rem_face.png`.
- **Secciones de plataformeo.** Cada sección (`PlatformingCourse`) se fotografía con la cámara de juego de su nivel: la orientación de `CameraRig3D/DefaultCameraMount3D` del jugador, el campo visual y la distancia de seguimiento del perfil `default_gameplay_camera_profile.tres` (75° y 10 m), centrada en el área de la sección a la altura de su salida. A diferencia de la captura cenital, se conservan el follaje, la iluminación y el entorno del nivel, y se activa el recorte de oclusión del juego, para que la imagen coincida con lo que ve el jugador. Las fotos se guardan en `maps/sections/<section_id>.webp`, con la posición de la salida en la imagen y los saltos previstos en `level_maps.json`. El Laboratorio de PL01 las muestra con su leyenda (nivel, sección, saltos previstos y resultado de los intentos) y la Presentación les dedica una diapositiva.
- **Enemigos y encuentros.** El complemento lee la composición de cada encuentro de las escenas: los tokens de cada grupo `TokenContainer/LxQn` o `LxEn` y los enemigos colocados a mano dentro de una `ClearZone`, como el jefe de L5Q1. La categoría sigue la misma regla que el juego (`MetricsContext.ENEMY_TYPE_TIERS`). Cada enemigo que participa en un encuentro se renderiza de tres cuartos, sin barras de vida, efectos ni el aviso de alerta, como `maps/enemies/<TIPO>.png`, con su vida y sus multiplicadores de daño leídos del recurso de estadísticas. Todo se guarda en `level_maps.json` (`enemies` y `levels.<nivel>.encounters`).
- **Ampliación.** Las fotos de las secciones, los retratos de los enemigos y todos los mapas de nivel (en el Laboratorio, la Presentación y el Informe) se amplían con un clic, o con Intro o la barra espaciadora cuando tienen el foco. Los mapas se vuelven a dibujar al tamaño de la ventana, con sus leyendas y descripciones emergentes. Las flechas recorren las demás imágenes del mismo bloque, y Esc, el botón de cierre o un clic fuera de la imagen vuelven a la vista anterior.
- **Inicio y fin del nivel.** Todos los mapas con captura muestran el punto de aparición de Rem, con su cara en un círculo, y el fin del nivel, con una bandera; ambos figuran en la leyenda.
- **Control.** La tarjeta *Mapas de nivel* de la Administración indica qué proporción del tiempo de presencia y de las caídas y golpes de trampa de los datos cargados cae dentro de cada captura. Un valor menor al 100 % indica que los límites deben ampliarse.
- **Captura.** Por defecto se muestra en escala de grises y con opacidad reducida, de modo que el color quede reservado a los datos. El selector *Captura del nivel* (En gris / Color original), presente en cada bloque de mapas, la muestra con sus colores originales; la elección se aplica a todos los mapas y se conserva entre visitas. Al imprimir, el selector no se muestra.
- **Escalas de color.** Dos escalas de diez niveles, iguales en ambos temas. En las dos la luminosidad crece en cada nivel, de modo que el orden se lee también en escala de grises; con la simulación de Machado et al. (2009), los niveles contiguos difieren en al menos 7,2 unidades OKLab con visión normal, protanopia, deuteranopia y tritanopia.

| Escala | Uso | Niveles (del mínimo al máximo) |
|---|---|---|
| Calor | Celdas de permanencia (E02), sobre la raíz cuadrada del tiempo relativo al máximo del nivel | `#383D6C`, `#38538E`, `#6158BC`, `#A85BA0`, `#F0426E`, `#F57548`, `#FA990B`, `#F7B770`, `#F8D90F`, `#FFE3EF` |
| Descubrimiento | Proporción de jugadores que encontró cada secreto (E01), en la matriz y en el mapa; cada nivel abarca 10 % | `#0F304A`, `#184269`, `#055B74`, `#077381`, `#0A8C8C`, `#00A78C`, `#0CBCB8`, `#06D8BD`, `#98E7A7`, `#CBF9D3` |

La captura debe repetirse después de modificar la geometría de un nivel o la ubicación de sus objetos de métricas.

## Lectura conjunta

La lectura conjunta (`js/engine/findings.js`) cruza los indicadores entre sí y con los eventos individuales, el catálogo de encuentros y los mapas de nivel, para responder los cuatro objetivos de diseño con hallazgos que ningún indicador muestra por separado. La Presentación y el Informe la usan; se recalcula con cada cambio de datos o de configuración.

- **Unidad.** A diferencia de los indicadores, que cuentan cada sesión como un jugador, la lectura conjunta agrupa las sesiones válidas de un mismo equipo (el alias de Talo) y las recorre en orden de juego, para seguir a cada jugador a lo largo de la demo aunque haya jugado en varias sesiones.
- **Intentos.** Cada intento de encuentro se clasifica por la categoría más alta de sus enemigos (común, élite o jefe, según `level_maps.json`) y registra si terminó en muerte, si el jugador activó Dusk y cuántas mejoras había comprado antes.
- **Zonas.** Las muertes, los golpes de trampa, las secciones de plataformeo sin completar y los abandonos ocurridos menos de 60 s después de una muerte se asignan al punto de referencia más cercano (la posición mediana de inicio de cada encuentro o el inicio de cada sección) dentro de 30 m; los puntos de referencia a menos de 25 m se unen en una zona, y los eventos sin referencia cercana se agrupan en celdas de 20 m. Las zonas se ordenan por la cantidad de jugadores distintos afectados (tres como mínimo).
- **Nivel de mayor dificultad.** Por nivel se calculan las muertes en combate, las caídas y golpes de trampa y las secciones sin completar por jugador que lo inició, y la proporción que no inicia el nivel siguiente.
- **Hallazgos.** Ocho, en este orden: dificultad del combate por categoría de encuentro, nivel de mayor dificultad, zonas críticas, aprendizaje ante la élite, Dusk y la élite, acciones y Perfect Dodge, avance y abandono, y exploración y economía. Cada uno declara el objetivo que responde y los indicadores y eventos que combina.
- **Respuesta a los objetivos.** Cada objetivo se evalúa con criterios explícitos; se cumple con al menos el 75 % de los criterios evaluables y se cumple en parte con al menos el 40 %.

| Objetivo | Criterios |
|---|---|
| O1. Combate | C01 de los encuentros comunes dentro del rango; muertes en el primer intento contra la élite hasta el máximo de C01; reintento ganado contra la élite al menos el 50 % de las veces; al menos el 50 % de quienes llegan al jefe lo vence; el Perfect Dodge del último cuarto de ventanas supera al del primero; puertas de habilidad abiertas con la habilidad correcta al menos el 90 % de las veces |
| O2. Exploración | E01 no queda por debajo del rango; los secretos aportan al menos el 20 % del Éter ganado; ningún nivel supera su tiempo de referencia (P06); E02 no queda por debajo del rango |
| O3. Plataformeo | PL01 dentro del rango; PL02 no queda por encima del rango; ningún nivel reúne el 50 % o más de las caídas y trampas |
| O4. Progresión | Al menos el 50 % termina la demo; ningún paso entre niveles pierde más del 20 % de los jugadores; P01 dentro del rango; P04 no queda por encima del rango |

- **Pasos a seguir.** Se generan a partir de los hallazgos, en un orden fijo: primero los que actúan sobre la élite, que concentra las muertes previas a los abandonos (los dos primeros, prioridad alta); luego Dusk, la curva de los encuentros comunes y el Perfect Dodge (prioridad media), y por último las trampas, las caídas, el Éter y la muestra (prioridad baja). Cada paso indica la evidencia y el indicador que debería cambiar en el próximo playtest.
- **Límites.** Los cruces describen asociaciones, no causas. Con menos de 30 jugadores, la lectura conjunta tiene carácter exploratorio.

## Criterios de cálculo

- **Unidad de análisis.** Cada sesión de juego (`session_id`) se considera un jugador. Las alarmas se evalúan sobre la población de jugadores, como proporción de jugadores que cumple una condición.
- **Validación previa.** Se analiza un único build (por defecto, el que concentra más eventos), cada sesión debe registrar `session_started` y se excluyen las sesiones con menos de 200 s de juego activo. Los intentos que no tienen evento de cierre no ingresan en ningún denominador. Las muestras de posición duplicadas o con coordenadas inválidas se descartan y se informa la proporción de intervalos de muestreo fuera de 5 ± 1 s.
- **Propiedades.** Talo exporta una columna por cada propiedad presente en el archivo y puede repetir un valor en columnas ajenas al evento. El tablero lee únicamente las propiedades que el diccionario de eventos (`tools/metrics/event_dictionary.json`) declara para cada evento, además del contexto común.
- **Esquema de control.** El juego acumula el tiempo de juego activo con teclado y mouse y con joystick (sin los períodos de inactividad de más de 20 s) y envía en `session_ended` ambos tiempos (`keyboard_mouse_s`, `gamepad_s`) y el esquema predominante (`control_scheme`). Cada sesión se clasifica por ese esquema; en las sesiones de builds anteriores, que no lo miden, se usa el registrado en `session_started`, que corresponde al esquema al iniciar el juego, antes de cualquier entrada.
- **Participantes y equipos.** Talo agrega a cada evento el sistema operativo, la resolución de la pantalla, el modo de ventana y la versión del juego (`META_*`, declaradas en `talo_meta_props` del diccionario). El juego envía en `session_started` el procesador (`cpu_name`, `cpu_cores`), la tarjeta gráfica (`gpu_name`), la memoria (`ram_gb`) y la frecuencia de actualización (`refresh_hz`). La relación de aspecto se deriva de la resolución. Estos datos describen la muestra y no intervienen en ningún indicador.
- **Estados.** *Dentro del rango* (verde), *Alarma* (rojo), *Desvío aceptable* (celeste), *Sin datos* y *Falta referencia*. Para cada indicador se define qué lado del rango constituye una alarma y cuál un desvío aceptable, según las lecturas por encima y por debajo del rango del GDD. Todo estado se acompaña de un símbolo (▲ por encima, ▼ por debajo, ✓ dentro del rango), de modo que el color no es la única señal.
- **Tamaño de muestra.** Los resultados calculados con menos jugadores que el mínimo configurado (cinco por defecto) conservan su color, pero se marcan como muestra insuficiente y sus alarmas como provisorias.
- **Perfect Dodge (C04).** Cada ventana de esquive cuenta por separado, y las trampas de pinchos numeradas (`ActiveSpikeTrap`, `ActiveSpikeTrap2`…) se agrupan en una sola fuente. Como varias amenazas pueden abrir ventanas en el mismo instante y Rem solo puede esquivar una, se informa además la tasa por momento de ataque: las ventanas de un jugador que se cierran a menos de 0,35 s de la primera (la duración por defecto de la ventana en el juego) forman un momento, perfecto si alguna de sus ventanas lo fue.
- **Secretos (E01).** El denominador de cada nivel es la cantidad de secretos del nivel multiplicada por los jugadores que lo completaron; en los gráficos, debajo de cada nivel, figura solo la cantidad de secretos que contiene.
- **Economía de Éter (P04).** Se lee por nivel alcanzado: el saldo de cada jugador al terminar cada nivel (mediana y rango intercuartil, o una línea por jugador), comparado con el costo de la mejora más barata.
- **Estadísticos.** Los cuantiles se calculan por interpolación lineal (tipo 7, equivalente a la función PERCENTIL de una planilla). Las proporciones se acompañan de un intervalo de Wilson al 95 % y las medianas de un intervalo bootstrap percentil con semilla fija, de modo que una misma exportación produce siempre el mismo resultado.

## Referencias de diseño

Algunos indicadores requieren valores de referencia que no provienen de la telemetría. Los secretos y los skill gates de cada nivel se relevaron de las escenas del proyecto; el nivel de desbloqueo de Dusk (`level_03`) debe confirmarse. La cantidad de celdas transitables, necesaria para que *Cobertura del nivel* (E02) deje de usar la aproximación por unión de celdas visitadas, se completa en **Referencias por nivel**.

### Rango por nivel de *Tiempo en el nivel* (P06)

*Tiempo en el nivel* no tiene un rango único: cada nivel tiene su propio tiempo mínimo y máximo, en minutos de tiempo activo, que se editan en *Ajustar rango y alarmas* del indicador (en el Laboratorio o en **Umbrales y alarmas**). Los valores por defecto son los definidos por diseño de niveles:

| Nivel | Mínimo | Máximo |
|---|---|---|
| 1 | 7 min | 15 min |
| 2 | 10 min | 22 min |
| 3 | 15 min | 30 min |
| 4 | 5 min | 10 min |
| 5 | 7 min | 15 min |

La mediana de cada nivel se compara con su rango. El valor del indicador es el porcentaje de niveles cuya mediana queda dentro de su rango, y su estado es el del nivel con el desvío más grave, según la política de cada lado. La regla de alarma cuenta, en cada nivel, la proporción de jugadores cuyo tiempo supera el límite superior multiplicado por el *Factor de tiempo excesivo* (1 por defecto, es decir, el propio límite superior). En el Tablero, la barra de la tarjeta se divide en un segmento por nivel, coloreado según la posición de ese nivel respecto de su rango. Una configuración guardada con el rango único anterior se reemplaza por estos valores al abrir la herramienta.

## Estructura

| Ruta | Contenido |
|---|---|
| `index.html`, `css/dashboard.css` | Página y estilos (temas noche y día con la paleta de Fuenteki) |
| `js/data/` | Lectura de ZIP, CSV y XLSX, y normalización de los eventos de Talo |
| `js/engine/` | Validación de datos (`quality.js`), participantes y equipos (`participants.js`), estadísticos (`stats.js`), estados (`status.js`), indicadores (`kpis.js`), comparación entre versiones (`compare.js`) y lectura conjunta (`findings.js`) |
| `js/config/` | Diccionario de eventos embebido, configuración por defecto, textos de cada indicador en español e inglés y dirección de la base de datos del equipo (`shared_base.js`) |
| `js/store/` | Versiones del conjunto de datos (IndexedDB), configuración guardada (localStorage) y copia compartida con el equipo (`shared.js`) |
| `js/ui/` | Interfaz: estructura general (`app.js`), Tablero (`dashboard.js`), Audiencia (`audience.js`), Administración (`admin.js`), Laboratorio (`lab.js`), Presentación (`presentation.js`), Informe (`report.js`), textos y gráficos de la lectura conjunta (`findings.js`), componentes de gráficos sin bibliotecas externas (`charts.js`) y exportación a PNG y CSV (`export.js`) |
| `maps/` | Capturas cenitales de los niveles (`level_XX.webp`) y sus límites y marcadores (`level_maps.json`), generados en Godot |
| `.gdignore` | Evita que el editor de Godot importe los archivos del tablero |
| `sync_dictionary.py` | Copia `event_dictionary.json` a `js/config/event_dictionary.js` |
| `tests/engine.test.js` | Prueba del motor con Node |

## Mantenimiento

- Después de cualquier cambio en esta carpeta, ejecutar `powershell -ExecutionPolicy Bypass -File tools/metrics/publish_dashboard.ps1` para actualizar `duskheir_metrics/` en el sitio del equipo. La ruta del sitio se toma de la variable `FUENTEKI_SITE` o del parámetro `-Site`.
- Después de modificar `tools/metrics/event_dictionary.json`, ejecutar `python tools/metrics/dashboard/sync_dictionary.py`. La prueba del motor falla mientras ambas copias difieran.
- La prueba del motor se ejecuta con Node 18 o posterior, sin dependencias: `node tools/metrics/dashboard/tests/engine.test.js <exportación> [<exportación> ...]`. Verifica la sincronización del diccionario y de los mapas de nivel, los estadísticos (incluido el ejemplo publicado por Newcombe, 1998) que cada regla y parámetro tenga su texto y que cada criterio y paso de la lectura conjunta tenga sus textos en ambos idiomas, e imprime el informe de validación, el valor y estado de cada indicador y la respuesta a los objetivos, las zonas y los pasos de la lectura conjunta. Con varias exportaciones las combina como el tablero; con exactamente dos imprime además la comparación de la segunda respecto de la primera.

## Referencias

Efron, B., & Tibshirani, R. J. (1993). *An introduction to the bootstrap*. Chapman & Hall.

Machado, G. M., Oliveira, M. M., & Fernandes, L. A. F. (2009). A physiologically-based model for simulation of color vision deficiency. *IEEE Transactions on Visualization and Computer Graphics, 15*(6), 1291–1298.

Newcombe, R. G. (1998). Interval estimation for the difference between independent proportions: comparison of eleven methods. *Statistics in Medicine, 17*(8), 873–890.
