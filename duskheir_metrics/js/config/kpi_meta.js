/*
 * Descriptive metadata of each KPI, in Spanish and English: name, what it measures, how it
 * is calculated, the events it reads, the reading above and below the expected range, the
 * alarm rules and the help text of every editable parameter. The texts follow the GDD
 * "Metrics" chapter (Beta 2). The KPI code (C01, P06...) is only a short reference: the
 * interface always shows the name first.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const SHARE = { unit: '%', min: 0, max: 100, step: 1 };

  function share(es, en, helpEs, helpEn) {
    return Object.assign({ label: { es, en }, help: { es: helpEs, en: helpEn } }, SHARE);
  }

  DH.kpiMeta = {
    pillars: {
      combat: { es: 'Combate', en: 'Combat', objective: { es: 'O1. El combate es justo y aprendible', en: 'O1. Combat is fair and learnable' } },
      exploration: { es: 'Exploración', en: 'Exploration', objective: { es: 'O2. La exploración recompensa la curiosidad', en: 'O2. Exploration rewards curiosity' } },
      platforming: { es: 'Plataformeo', en: 'Platforming', objective: { es: 'O3. La dificultad del plataformeo es comprensible', en: 'O3. Platforming difficulty is understandable' } },
      progression: { es: 'Progresión', en: 'Progression', objective: { es: 'O4. La progresión sostiene el interés', en: 'O4. Progression keeps players going' } },
    },

    units: {
      '%': { es: '%', en: '%' },
      s: { es: 's', en: 's' },
      count: { es: 'por jugador', en: 'per player' },
      per_player: { es: 'por jugador y nivel', en: 'per player and level' },
    },

    kpis: {
      C01: {
        pillar: 'combat',
        name: { es: 'Tasa de muerte por intento de encuentro', en: 'Death rate per encounter attempt' },
        measures: { es: 'Proporción de intentos de encuentro que terminan con la muerte de Rem. Permite detectar picos de dificultad.', en: "Share of encounter attempts that end with Rem's death. Detects difficulty spikes." },
        calculation: {
          es: 'Intentos con outcome = death sobre el total de intentos del primer intento (attempt_index = 1) en encuentros comunes, × 100. Se excluyen los intentos que quedaron abiertos al cerrar la sesión (abandoned). Se informa también por encounter_id y para el segundo intento.',
          en: 'Attempts with outcome = death over all first attempts (attempt_index = 1) of common encounters, × 100. Attempts left open when the session closed (abandoned) are excluded. Also reported per encounter_id and for the second attempt.',
        },
        formula: { es: 'muertes en el primer intento ÷ primeros intentos en encuentros comunes × 100', en: 'deaths on the first attempt ÷ first attempts at common encounters × 100' },
        events: ['combat_ended.outcome', 'combat_ended.attempt_index', 'combat_ended.enemies_hp_pct', 'player_died_in_combat.cause'],
        above: { es: 'Los patrones, el daño o la combinación de enemigos resultan demasiado exigentes. Revisar la composición del encuentro, el daño recibido por tipo de enemigo y la vida enemiga restante en las derrotas.', en: 'Enemy patterns, damage or the enemy combination are too demanding. Check the encounter composition, the damage taken per enemy type and the enemy health left on defeats.' },
        below: { es: 'El encuentro no representa un desafío para el jugador.', en: 'The encounter does not challenge the player.' },
        rules: {
          too_easy: { es: 'Jugadores que lo completan sin ninguna muerte', en: 'Players who finish it with no death' },
          many_deaths: { es: 'Jugadores con muchas muertes en el encuentro', en: 'Players with many deaths in the encounter' },
          no_learning: { es: 'La tasa del segundo intento no es menor que la del primero', en: 'The second-attempt rate is not lower than the first' },
        },
        params: {
          too_easy_share: share('Umbral de jugadores sin muertes', 'Share of players with no death', 'Porcentaje de jugadores que completan el encuentro sin morir a partir del cual se considera demasiado fácil. Acepta de 0 a 100.', 'Share of players who finish the encounter without dying from which it is considered too easy. Accepts 0 to 100.'),
          many_deaths_count: { label: { es: 'Muertes que se consideran muchas', en: 'Deaths considered many' }, help: { es: 'Cantidad de muertes de un mismo jugador en un encuentro a partir de la cual cuenta para la alarma. Entero de 1 a 50.', en: 'Number of deaths of one player in one encounter from which the player counts for the alarm. Integer from 1 to 50.' }, unit: '', min: 1, max: 50, step: 1 },
          many_deaths_share: share('Umbral de jugadores con muchas muertes', 'Share of players with many deaths', 'Porcentaje de jugadores con muchas muertes a partir del cual el encuentro debe rebalancearse. Acepta de 0 a 100.', 'Share of players with many deaths from which the encounter must be rebalanced. Accepts 0 to 100.'),
          min_second_attempts: { label: { es: 'Mínimo de segundos intentos', en: 'Minimum second attempts' }, help: { es: 'Cantidad mínima de segundos intentos necesaria para comparar con el primero. Entero de 1 a 100.', en: 'Minimum number of second attempts needed to compare with the first. Integer from 1 to 100.' }, unit: '', min: 1, max: 100, step: 1 },
        },
      },
      C02: {
        pillar: 'combat',
        name: { es: 'Duración del encuentro', en: 'Encounter duration' },
        measures: { es: 'Ritmo del combate: tiempo activo que lleva ganar un encuentro común.', en: 'Combat pace: active time needed to win a common encounter.' },
        calculation: { es: 'Mediana de combat_ended.duration_s en los intentos ganados (outcome = victory) de encuentros comunes. Se informa por encounter_id junto con el daño hecho y los golpes inmunes por tipo de enemigo (enemy_damaged).', en: 'Median of combat_ended.duration_s on won attempts (outcome = victory) of common encounters. Reported per encounter_id with damage dealt and immune hits per enemy type (enemy_damaged).' },
        formula: { es: 'mediana de la duración de las victorias en encuentros comunes', en: 'median duration of the won common encounters' },
        events: ['combat_ended.duration_s', 'combat_ended.damage_dealt', 'enemy_damaged.enemy_id', 'enemy_damaged.damage_amount', 'enemy_damaged.immune'],
        above: { es: 'Vida enemiga excesiva, baja efectividad del daño o tiempos muertos. El tipo de enemigo que recibe mucho menos daño que el resto, o muchos golpes inmunes, es el candidato a rebalancear.', en: 'Too much enemy health, low damage effectiveness or downtime. An enemy type that takes much less damage than the rest, or many immune hits, is the one to rebalance.' },
        below: { es: 'El encuentro resulta trivial.', en: 'The encounter is trivial.' },
        rules: {
          slow_win: { es: 'Jugadores que tardan demasiado en ganar', en: 'Players who need too long to win' },
          immune_hits: { es: 'Golpes inmunes sobre un tipo de enemigo', en: 'Immune hits on one enemy type' },
        },
        params: {
          slow_win_s: { label: { es: 'Duración considerada excesiva', en: 'Duration considered too long' }, help: { es: 'Segundos de combate activo a partir de los cuales una victoria cuenta como lenta. Por defecto, el doble del límite superior (90 s). De 1 a 600.', en: 'Seconds of active combat from which a victory counts as slow. By default, twice the upper limit (90 s). 1 to 600.' }, unit: 's', min: 1, max: 600, step: 1 },
          slow_win_share: share('Umbral de jugadores lentos', 'Share of slow players', 'Porcentaje de jugadores cuya primera victoria supera la duración excesiva a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players whose first victory exceeds the slow duration from which the alarm is raised. 0 to 100.'),
          immune_share: share('Umbral de golpes inmunes', 'Immune hit share', 'Porcentaje de golpes inmunes sobre un tipo de enemigo en un encuentro a partir del cual se considera que su afinidad no se lee. De 0 a 100.', 'Share of immune hits on one enemy type in one encounter from which its affinity is considered unread. 0 to 100.'),
          min_hits: { label: { es: 'Mínimo de golpes', en: 'Minimum hits' }, help: { es: 'Cantidad mínima de golpes sobre un tipo de enemigo para evaluar la proporción de golpes inmunes. Entero de 1 a 1000.', en: 'Minimum hits on one enemy type to evaluate the immune share. Integer from 1 to 1000.' }, unit: '', min: 1, max: 1000, step: 1 },
        },
      },
      C03: {
        pillar: 'combat',
        name: { es: 'Vida restante del jugador', en: 'Player health remaining' },
        measures: { es: 'Presión del combate: porcentaje de la vida máxima que conserva Rem al ganar.', en: 'Combat pressure: share of maximum health Rem keeps when winning.' },
        calculation: { es: '100 − (combat_ended.damage_taken / combat_ended.player_max_health × 100) en las victorias de encuentros comunes; se informa la mediana. El daño recibido se desagrega por tipo de enemigo con player_damaged_in_combat.source_id. Los encuentros de élite (con guardián de cristal) y el del jefe quedan fuera.', en: '100 − (combat_ended.damage_taken / combat_ended.player_max_health × 100) on won common encounters; the median is reported. Damage taken is broken down by enemy type with player_damaged_in_combat.source_id. Elite encounters (with a crystal guardian) and the boss fight are left out.' },
        formula: { es: 'mediana de la vida que le queda a Rem al ganar un encuentro común, en % de su vida máxima', en: 'median of Rem\'s health left after winning a common encounter, as a % of maximum health' },
        events: ['combat_ended.damage_taken', 'combat_ended.player_max_health', 'player_damaged_in_combat.source_id', 'player_damaged_in_combat.damage_amount'],
        above: { es: 'Presión baja: el encuentro casi no daña al jugador.', en: 'Low pressure: the encounter barely damages the player.' },
        below: { es: 'Presión alta. El tipo de enemigo que inflige más daño es el primer candidato a rebalancear.', en: 'High pressure. The enemy type that deals the most damage is the first candidate to rebalance.' },
        rules: {
          low_health: { es: 'Jugadores que ganan con muy poca vida', en: 'Players who win with very little health' },
          dominant_enemy: { es: 'Un tipo de enemigo concentra el daño recibido', en: 'One enemy type deals most of the damage taken' },
        },
        params: {
          low_health_pct: { label: { es: 'Vida considerada crítica', en: 'Health considered critical' }, help: { es: 'Porcentaje de vida restante por debajo del cual una victoria cuenta como ajustada. De 0 a 100.', en: 'Health left below which a victory counts as narrow. 0 to 100.' }, unit: '%', min: 0, max: 100, step: 1 },
          low_health_share: share('Umbral de victorias ajustadas', 'Share of narrow wins', 'Porcentaje de jugadores con alguna victoria ajustada a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players with a narrow victory from which the alarm is raised. 0 to 100.'),
          dominant_share: share('Umbral de concentración del daño', 'Damage concentration', 'Porcentaje del daño recibido en un encuentro atribuible a un solo tipo de enemigo a partir del cual se levanta la alarma. Solo se evalúa en encuentros con dos o más tipos de enemigo. De 0 a 100.', 'Share of the damage taken in an encounter dealt by one enemy type from which the alarm is raised. Only evaluated in encounters with two or more enemy types. 0 to 100.'),
          min_hits_taken: { label: { es: 'Mínimo de golpes recibidos', en: 'Minimum hits taken' }, help: { es: 'Cantidad mínima de golpes recibidos en el encuentro para evaluar la concentración del daño. Entero de 1 a 1000.', en: 'Minimum hits taken in the encounter to evaluate damage concentration. Integer from 1 to 1000.' }, unit: '', min: 1, max: 1000, step: 1 },
        },
      },
      C04: {
        pillar: 'combat',
        name: { es: 'Tasa de Perfect Dodge', en: 'Perfect Dodge rate' },
        measures: { es: 'Si los jugadores leen la anticipación de los ataques enemigos.', en: 'Whether players read the anticipation of enemy attacks.' },
        calculation: { es: 'dodge_window_resolved con perfect_dodge = true sobre el total de ventanas resueltas, × 100. Se informa global y por enemy_id.', en: 'dodge_window_resolved with perfect_dodge = true over all resolved windows, × 100. Reported globally and per enemy_id.' },
        formula: { es: 'ventanas resueltas con Perfect Dodge ÷ ventanas de esquive resueltas × 100', en: 'windows resolved with a Perfect Dodge ÷ dodge windows resolved × 100' },
        events: ['dodge_window_resolved.perfect_dodge', 'dodge_window_resolved.enemy_id'],
        above: { es: 'La ventana de esquiva es demasiado permisiva.', en: 'The dodge window is too permissive.' },
        below: { es: 'Las anticipaciones no son claras, la ventana es demasiado corta o la medición cuenta de más: varias amenazas abren ventanas en el mismo instante y Rem solo puede esquivar una.', en: 'Anticipations are unclear, the window is too short or the measure overcounts: several threats open windows at the same instant and Rem can only dodge one.' },
        rules: {
          unread_enemy: { es: 'Tipo de enemigo con tasa muy baja', en: 'Enemy type with a very low rate' },
          never_perfect: { es: 'Jugadores sin ningún Perfect Dodge en la sesión', en: 'Players with no Perfect Dodge in the session' },
        },
        params: {
          unread_rate: { label: { es: 'Tasa mínima por enemigo', en: 'Minimum rate per enemy' }, help: { es: 'Tasa de Perfect Dodge por debajo de la cual la anticipación de un tipo de enemigo se considera ilegible. De 0 a 100.', en: 'Perfect Dodge rate below which the anticipation of an enemy type is considered unreadable. 0 to 100.' }, unit: '%', min: 0, max: 100, step: 1 },
          min_windows: { label: { es: 'Mínimo de ventanas por enemigo', en: 'Minimum windows per enemy' }, help: { es: 'Cantidad mínima de ventanas de esquiva de un tipo de enemigo para evaluarlo. Entero de 1 a 1000.', en: 'Minimum dodge windows of an enemy type to evaluate it. Integer from 1 to 1000.' }, unit: '', min: 1, max: 1000, step: 1 },
          never_share: share('Umbral de jugadores sin Perfect Dodge', 'Share of players with none', 'Porcentaje de jugadores sin ningún Perfect Dodge a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players with no Perfect Dodge from which the alarm is raised. 0 to 100.'),
        },
      },
      C05: {
        pillar: 'combat',
        name: { es: 'Habilidades usadas por nivel', en: 'Skills used per level' },
        measures: { es: 'Cuán efectivas resultan las habilidades para los jugadores.', en: 'How effective skills feel for players.' },
        calculation: { es: '(Promedio de skill_executed por jugador en el nivel / skill gates requeridos del nivel) × 100. Se informa junto con el porcentaje de jugadores que usa habilidades fuera de los skill gates (skill_gate_resolved resuelto con una habilidad).', en: '(Average skill_executed per player in the level / required skill gates of the level) × 100. Reported with the share of players who use skills outside the skill gates (skill_gate_resolved resolved with a skill).' },
        formula: { es: 'habilidades usadas por jugador en el nivel ÷ skill gates que el nivel exige × 100', en: 'skills used per player in the level ÷ skill gates the level requires × 100' },
        events: ['skill_executed', 'skill_gate_resolved.resolved_with'],
        above: { es: 'Las habilidades podrían ser más fuertes que los ataques básicos; verificar que estos sigan usándose.', en: 'Skills may be stronger than basic attacks; check that basic attacks are still used.' },
        below: { es: 'Las habilidades se perciben débiles o los jugadores las olvidan.', en: 'Skills feel weak or players forget them.' },
        rules: { only_gates: { es: 'Jugadores que solo usan habilidades en los skill gates', en: 'Players who use skills only at skill gates' } },
        params: { only_gates_share: share('Umbral de uso limitado a los gates', 'Gate-only share', 'Porcentaje de jugadores que no usan habilidades fuera de los skill gates a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players who use no skill outside the skill gates from which the alarm is raised. 0 to 100.') },
      },
      C06: {
        pillar: 'combat',
        name: { es: 'Activaciones de Dusk por nivel', en: 'Dusk activations per level' },
        measures: { es: 'Cuán efectivo resulta Dusk para los jugadores.', en: 'How effective Dusk feels for players.' },
        calculation: { es: 'Cantidad de dusk_executed en el nivel / jugadores que jugaron el nivel, a partir del nivel en que Dusk se desbloquea. Se informa con el porcentaje de jugadores sin activaciones.', en: 'Count of dusk_executed in the level / players who played the level, from the level where Dusk unlocks. Reported with the share of players with no activation.' },
        formula: { es: 'activaciones de Dusk en el nivel ÷ jugadores que jugaron el nivel', en: 'Dusk activations in the level ÷ players who played the level' },
        events: ['dusk_executed'],
        above: { es: 'La barra de Dusk se llena con demasiada facilidad o el jugador la está forzando.', en: 'The Dusk bar fills too easily or the player is farming it.' },
        below: { es: 'Los jugadores no aprovechan una parte significativa del combate central.', en: 'Players are missing a significant part of the core combat.' },
        rules: { never_dusk: { es: 'Jugadores que nunca entran en Dusk en el nivel', en: 'Players who never enter Dusk in the level' } },
        params: { never_share: share('Umbral de jugadores sin Dusk', 'Share of players without Dusk', 'Porcentaje de jugadores que no activan Dusk en el nivel a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players who never enter Dusk in the level from which the alarm is raised. 0 to 100.') },
      },
      E01: {
        pillar: 'exploration',
        name: { es: 'Descubrimiento de secretos', en: 'Secret discovery' },
        measures: { es: 'Si la curiosidad del jugador resulta recompensada.', en: 'Whether curiosity is rewarded.' },
        calculation: { es: 'Suma de level_ended.secrets_found / (level_ended.secrets_total × jugadores que completaron el nivel) × 100, sobre la primera vez que cada jugador completa el nivel. Se informa por nivel y por secret_id.', en: 'Sum of level_ended.secrets_found / (level_ended.secrets_total × players who completed the level) × 100, on the first time each player completes the level. Reported per level and per secret_id.' },
        formula: { es: 'secretos encontrados ÷ (secretos del nivel × jugadores que lo completaron) × 100', en: 'secrets found ÷ (secrets in the level × players who completed it) × 100' },
        events: ['level_ended.secrets_found', 'level_ended.secrets_total', 'secret_waypoint_activated.secret_id'],
        above: { es: 'Los secretos podrían ser demasiado evidentes.', en: 'Secrets may be too obvious.' },
        below: { es: 'Las señales visuales son débiles o los caminos laterales no atraen la atención.', en: 'Weak visual cues or side paths that do not attract attention.' },
        rules: {
          none_found: { es: 'Jugadores que no encuentran ningún secreto en el nivel', en: 'Players who find no secret in the level' },
          never_found: { es: 'Secreto que ningún jugador encontró', en: 'Secret found by no player' },
          too_obvious: { es: 'Secreto que encuentra casi todo el mundo', en: 'Secret found by almost every player' },
        },
        params: {
          none_share: share('Umbral de jugadores sin secretos', 'Share of players without secrets', 'Porcentaje de jugadores que no encuentran ningún secreto en el nivel a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players who find no secret in the level from which the alarm is raised. 0 to 100.'),
          obvious_share: share('Umbral de secreto evidente', 'Obvious secret share', 'Porcentaje de jugadores que encuentran un mismo secreto a partir del cual se considera que no está oculto. De 0 a 100.', 'Share of players who find one secret from which it is considered not hidden. 0 to 100.'),
        },
      },
      E02: {
        pillar: 'exploration',
        name: { es: 'Cobertura del nivel', en: 'Level coverage' },
        measures: { es: 'Qué zonas visitan los jugadores, dónde permanecen y cuáles evitan.', en: 'Which areas players visit, where they stay and which they avoid.' },
        calculation: { es: 'Celdas de 5 × 5 m visitadas por cada jugador (player_position_sample) sobre las celdas transitables del nivel; se informa la mediana por nivel. El heatmap suma sample_duration_s por celda.', en: 'Cells of 5 × 5 m visited by each player (player_position_sample) over the walkable cells of the level; the median per level is reported. The heatmap adds sample_duration_s per cell.' },
        formula: { es: 'celdas de 5 × 5 m visitadas ÷ celdas transitables del nivel × 100, mediana por nivel', en: 'visited 5 × 5 m cells ÷ walkable cells of the level × 100, median per level' },
        events: ['player_position_sample.world_x', 'player_position_sample.world_z', 'player_position_sample.sample_duration_s'],
        above: { es: 'Exploración extensa o retroceso por el nivel.', en: 'Extensive exploration or backtracking.' },
        below: { es: 'Los jugadores recorren el camino principal e ignoran los caminos laterales.', en: 'Players go straight through and ignore side paths.' },
        rules: {
          low_coverage: { es: 'Jugadores con cobertura muy baja', en: 'Players with very low coverage' },
          hot_cell: { es: 'Celda que concentra la permanencia lejos de un Dreamcatcher', en: 'Cell that holds the presence time away from a Dreamcatcher' },
        },
        params: {
          low_coverage_pct: { label: { es: 'Cobertura considerada baja', en: 'Coverage considered low' }, help: { es: 'Porcentaje del área transitable por debajo del cual la cobertura de un jugador cuenta como baja. De 0 a 100.', en: 'Share of the walkable area below which the coverage of a player counts as low. 0 to 100.' }, unit: '%', min: 0, max: 100, step: 1 },
          low_share: share('Umbral de jugadores con baja cobertura', 'Share of low-coverage players', 'Porcentaje de jugadores con cobertura baja a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players with low coverage from which the alarm is raised. 0 to 100.'),
          hot_cell_share: share('Umbral de permanencia en una celda', 'Presence share of one cell', 'Porcentaje del tiempo de presencia del nivel en una sola celda alejada de los Dreamcatchers a partir del cual se considera que los jugadores quedan atascados. De 0 a 100.', 'Share of the presence time of the level in one cell away from Dreamcatchers from which players are considered stuck. 0 to 100.'),
        },
      },
      PL01: {
        pillar: 'platforming',
        name: { es: 'Saltos por sección de plataformeo', en: 'Jumps per platforming section' },
        measures: { es: 'Dificultad del plataformeo según los saltos necesarios para completar cada sección.', en: 'Platforming difficulty according to the jumps needed to clear each section.' },
        calculation: { es: 'platforming_section_ended.jumps_executed / jumps_expected × 100 en los intentos completados (outcome = completed); se informa la mediana por section_id. jumps_expected son los saltos previstos por diseño; el dash está permitido.', en: 'platforming_section_ended.jumps_executed / jumps_expected × 100 on completed attempts (outcome = completed); the median per section_id is reported. jumps_expected are the jumps the design expects; dashing is allowed.' },
        formula: { es: 'saltos ejecutados ÷ saltos previstos de la sección × 100, mediana por sección', en: 'jumps made ÷ jumps expected in the section × 100, median per section' },
        events: ['platforming_section_ended.jumps_executed', 'platforming_section_ended.jumps_expected', 'platforming_section_ended.outcome'],
        above: { es: 'La sección es difícil; conviene revisar el plataformeo.', en: 'The section is hard; balance the platforming.' },
        below: { es: 'El jugador encontró un atajo, resolvió saltos con dash o está haciendo speedrun; revisar la ruta.', en: 'The player found a shortcut, used the dash instead of jumps or is speedrunning; check the route.' },
        rules: {
          abandoned: { es: 'Jugadores que abandonan la sección', en: 'Players who abandon the section' },
          too_many_jumps: { es: 'Jugadores que necesitan muchos más saltos de los previstos', en: 'Players who need many more jumps than expected' },
        },
        params: {
          abandoned_share: share('Umbral de abandono', 'Abandon share', 'Porcentaje de jugadores con algún intento abandonado en la sección a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players with an abandoned attempt in the section from which the alarm is raised. 0 to 100.'),
          over_ratio_pct: { label: { es: 'Relación de saltos excesiva', en: 'Excessive jump ratio' }, help: { es: 'Saltos ejecutados como porcentaje de los previstos a partir del cual un jugador cuenta para la alarma (500 % equivale a cinco veces). De 100 a 2000.', en: 'Jumps executed as a share of the expected jumps from which a player counts for the alarm (500 % is five times). 100 to 2000.' }, unit: '%', min: 100, max: 2000, step: 10 },
          over_share: share('Umbral de jugadores con exceso de saltos', 'Share of players over the ratio', 'Porcentaje de jugadores que superan la relación de saltos excesiva a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players over the excessive ratio from which the alarm is raised. 0 to 100.'),
        },
      },
      PL02: {
        pillar: 'platforming',
        name: { es: 'Mapa de caídas y trampas', en: 'Falls and trap hits heatmap' },
        measures: { es: 'Dónde las caídas y las trampas dañan o matan a Rem.', en: 'Where falls and traps hurt or kill Rem.' },
        calculation: { es: 'Muertes con cause = fall (player_died_exploration y player_died_in_combat) y daño con source = trap (player_damaged_exploration y player_damaged_in_combat), promedio por jugador en cada nivel. El valor general corresponde al nivel más desfavorable.', en: 'Deaths with cause = fall (player_died_exploration and player_died_in_combat) and damage with source = trap (player_damaged_exploration and player_damaged_in_combat), average per player in each level. The overall value is the least favourable level.' },
        formula: { es: 'caídas y golpes de trampa ÷ jugadores del nivel, en el nivel más desfavorable', en: 'falls and trap hits ÷ players of the level, in the worst level' },
        events: ['player_died_exploration.cause', 'player_died_in_combat.cause', 'player_damaged_exploration.source', 'player_damaged_in_combat.source'],
        above: { es: 'Superficies, distancias o avisos de trampas difíciles de leer. Revisar las celdas donde se concentran.', en: 'Surfaces, distances or trap telegraphs are hard to read. Check the cells where they cluster.' },
        below: { es: 'No se detectan problemas.', en: 'No problem detected.' },
        rules: {
          many_hazards: { es: 'Jugadores con muchas caídas o golpes de trampa en el nivel', en: 'Players with many falls or trap hits in the level' },
          hazard_cluster: { es: 'Celda que concentra las caídas y trampas del nivel', en: 'Cell that concentrates the falls and trap hits of the level' },
        },
        params: {
          many_count: { label: { es: 'Cantidad considerada excesiva', en: 'Count considered excessive' }, help: { es: 'Caídas más golpes de trampa de un jugador en un nivel por encima de los cuales cuenta para la alarma. Entero de 1 a 100.', en: 'Falls plus trap hits of one player in one level above which the player counts for the alarm. Integer from 1 to 100.' }, unit: '', min: 1, max: 100, step: 1 },
          many_share: share('Umbral de jugadores afectados', 'Share of affected players', 'Porcentaje de jugadores por encima de la cantidad excesiva a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players above the excessive count from which the alarm is raised. 0 to 100.'),
          cluster_share: share('Umbral de concentración', 'Cluster share', 'Porcentaje de las caídas y golpes de trampa de un nivel ubicados en una sola celda a partir del cual se levanta la alarma. De 0 a 100.', 'Share of the falls and trap hits of a level in one cell from which the alarm is raised. 0 to 100.'),
          min_events: { label: { es: 'Mínimo de eventos por nivel', en: 'Minimum events per level' }, help: { es: 'Cantidad mínima de caídas y golpes de trampa en un nivel para evaluar la concentración. Entero de 1 a 1000.', en: 'Minimum falls and trap hits in a level to evaluate clustering. Integer from 1 to 1000.' }, unit: '', min: 1, max: 1000, step: 1 },
        },
      },
      P01: {
        pillar: 'progression',
        name: { es: 'Tiempo hasta la primera Upgrade Shop', en: 'Time to first Upgrade Shop' },
        measures: { es: 'Tiempo activo hasta que el jugador abre por primera vez la Upgrade Shop de un Dreamcatcher.', en: 'Active time before the player first opens the Upgrade Shop of a Dreamcatcher.' },
        calculation: { es: 'session_time_s del evento shop_opened con first_open = true; se informa la mediana. Se informa también la cantidad de dreamcatcher_interacted anteriores.', en: 'session_time_s of shop_opened with first_open = true; the median is reported, together with the number of dreamcatcher_interacted events before it.' },
        formula: { es: 'mediana del tiempo de sesión hasta abrir la Upgrade Shop por primera vez', en: 'median session time until the Upgrade Shop is first opened' },
        events: ['shop_opened.first_open', 'shop_opened.session_time_s', 'dreamcatcher_interacted'],
        above: { es: 'El jugador no descubrió a tiempo la mecánica central de progresión.', en: 'The player did not discover the core progression mechanic early.' },
        below: { es: 'La tienda se descubre temprano; no requiere acción.', en: 'The shop is found early; no action needed.' },
        rules: { late_shop: { es: 'Jugadores que no abrieron la tienda a tiempo', en: 'Players who had not opened the shop in time' } },
        params: {
          late_s: { label: { es: 'Tiempo límite', en: 'Time limit' }, help: { es: 'Segundos de juego activo después de los cuales no haber abierto la tienda cuenta para la alarma. De 60 a 3600.', en: 'Seconds of active play after which not having opened the shop counts for the alarm. 60 to 3600.' }, unit: 's', min: 60, max: 3600, step: 10 },
          late_share: share('Umbral de jugadores tardíos', 'Share of late players', 'Porcentaje de jugadores que superan el tiempo límite sin abrir la tienda a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players over the time limit without opening the shop from which the alarm is raised. 0 to 100.'),
        },
      },
      P02: {
        pillar: 'progression',
        name: { es: 'Visitas a la Upgrade Shop por nivel', en: 'Upgrade Shop visits per level' },
        measures: { es: 'Cantidad de veces que un jugador abre la tienda en cada nivel.', en: 'Times a player opens the shop in each level.' },
        calculation: { es: 'Total de shop_opened en el nivel / jugadores que jugaron el nivel, con el porcentaje de jugadores que la abrió al menos una vez.', en: 'Total shop_opened in the level / players who played the level, with the share of players who opened it at least once.' },
        formula: { es: 'aperturas de la Upgrade Shop en el nivel ÷ jugadores del nivel', en: 'Upgrade Shop openings in the level ÷ players of the level' },
        events: ['shop_opened'],
        above: { es: 'El jugador revisa la tienda con frecuencia; comparar con la tasa de compra.', en: 'The player checks the shop often; compare with the purchase rate.' },
        below: { es: 'La tienda no se percibe o no resulta interesante.', en: 'The shop is not noticed or does not feel interesting enough.' },
        rules: { never_opened: { es: 'Jugadores que no abren la tienda en el nivel', en: 'Players who never open the shop in the level' } },
        params: { never_share: share('Umbral de jugadores sin visitas', 'Share of players without visits', 'Porcentaje de jugadores que no abren la tienda en el nivel a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players who never open the shop in the level from which the alarm is raised. 0 to 100.') },
      },
      P03: {
        pillar: 'progression',
        name: { es: 'Visitas a la tienda antes de la primera compra', en: 'Shop visits before first purchase' },
        measures: { es: 'Si el jugador comprende la tienda una vez que puede usarla.', en: 'Whether players understand the shop once they can actually use it.' },
        calculation: { es: 'Promedio de shop_opened con ether_balance ≥ cheapest_upgrade_cost previos a la primera upgrade_purchased (incluye la visita en que se compra), entre los jugadores que pudieron pagar una mejora.', en: 'Average of shop_opened with ether_balance ≥ cheapest_upgrade_cost before the first upgrade_purchased (the buying visit included), among players who could afford an upgrade.' },
        formula: { es: 'visitas con saldo suficiente antes de la primera compra, promedio por jugador', en: 'visits able to pay before the first purchase, mean per player' },
        events: ['shop_opened.ether_balance', 'shop_opened.cheapest_upgrade_cost', 'upgrade_purchased'],
        above: { es: 'El jugador puede pagar una mejora y no la compra: la tienda o las mejoras no se comprenden o no resultan atractivas.', en: 'The player can afford an upgrade and does not buy it: the shop or the upgrades are not understood or not attractive.' },
        below: { es: 'No aplica.', en: 'Not applicable.' },
        rules: { never_bought: { es: 'Jugadores que pudieron pagar y nunca compraron', en: 'Players who could afford and never bought' } },
        params: { never_share: share('Umbral de jugadores sin compras', 'Share of players without purchases', 'Porcentaje de los jugadores que pudieron pagar una mejora y nunca compraron a partir del cual se levanta la alarma. De 0 a 100.', 'Share of the players who could afford an upgrade and never bought one from which the alarm is raised. 0 to 100.') },
      },
      P04: {
        pillar: 'progression',
        name: { es: 'Flujo de la economía de Éter', en: 'Ether economy flow' },
        measures: { es: 'Cómo se gana y se gasta el Éter a medida que el jugador avanza de nivel.', en: 'How Ether is earned and spent as the player moves through the levels.' },
        calculation: { es: 'Saldo de Éter (ether_balance_changed) por jugador y nivel comparado con el costo de la mejora más barata. El valor es el porcentaje de jugadores que terminan un nivel con saldo suficiente y sin comprar (acumulación).', en: 'Ether balance (ether_balance_changed) per player and level compared with the cheapest upgrade cost. The value is the share of players who end a level able to buy and without a purchase (hoarding).' },
        formula: { es: 'jugadores que terminan un nivel con saldo para una mejora y sin comprar ÷ jugadores del nivel × 100', en: 'players who end a level able to buy an upgrade and without buying ÷ players of the level × 100' },
        events: ['ether_balance_changed.ether_balance', 'shop_opened.cheapest_upgrade_cost', 'upgrade_purchased'],
        above: { es: 'Los jugadores acumulan Éter: revisar las visitas antes de la primera compra y la tasa de compra.', en: 'Players hoard Ether: check shop visits before the first purchase and the purchase rate.' },
        below: { es: 'El saldo no alcanza el costo de la mejora más barata: el Éter que se obtiene es bajo o las mejoras son caras.', en: 'The balance never reaches the cheapest upgrade: Ether drops are too low or upgrades too expensive.' },
        rules: {
          hoarding: { es: 'Jugadores que terminan el nivel acumulando Éter', en: 'Players who end the level hoarding Ether' },
          never_afforded: { es: 'Jugadores que llegan al nivel de control sin haber podido pagar una mejora', en: 'Players who reach the check level without ever affording an upgrade' },
        },
        params: {
          hoard_share: share('Umbral de acumulación', 'Hoarding share', 'Porcentaje de jugadores que terminan el nivel con saldo suficiente y sin comprar a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players who end the level able to buy and without a purchase from which the alarm is raised. 0 to 100.'),
          never_afforded_share: share('Umbral de economía insuficiente', 'Insufficient economy share', 'Porcentaje de jugadores que llegan al nivel de control sin haber podido pagar una mejora a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players who reach the check level without affording an upgrade from which the alarm is raised. 0 to 100.'),
        },
      },
      P05: {
        pillar: 'progression',
        name: { es: 'Tasa de compra', en: 'Purchase rate' },
        measures: { es: 'Proporción de visitas a la tienda que terminan en una compra.', en: 'Share of shop visits that end in a purchase.' },
        calculation: { es: 'upgrade_purchased / shop_opened × 100, global y por nivel.', en: 'upgrade_purchased / shop_opened × 100, overall and per level.' },
        formula: { es: 'compras ÷ aperturas de la Upgrade Shop × 100', en: 'purchases ÷ Upgrade Shop openings × 100' },
        events: ['upgrade_purchased', 'shop_opened'],
        above: { es: 'El jugador obtiene mucho Éter o visita la tienda con poca frecuencia; comparar con las visitas por nivel.', en: 'The player earns a lot of Ether or visits the shop rarely; compare with visits per level.' },
        below: { es: 'El jugador obtiene poco Éter o visita la tienda demasiadas veces; comparar con las visitas por nivel.', en: 'The player earns little Ether or visits the shop too often; compare with visits per level.' },
        rules: { no_purchase: { es: 'Jugadores que visitan varias veces la tienda sin comprar', en: 'Players who visit the shop several times without buying' } },
        params: {
          min_visits: { label: { es: 'Visitas mínimas', en: 'Minimum visits' }, help: { es: 'Cantidad de visitas en un nivel a partir de la cual no comprar cuenta para la alarma. Entero de 1 a 20.', en: 'Visits in one level from which not buying counts for the alarm. Integer from 1 to 20.' }, unit: '', min: 1, max: 20, step: 1 },
          browse_share: share('Umbral de visitas sin compra', 'Share of visits without purchase', 'Porcentaje de jugadores con las visitas mínimas y ninguna compra en el nivel a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players with the minimum visits and no purchase in the level from which the alarm is raised. 0 to 100.'),
        },
      },
      P06: {
        pillar: 'progression',
        name: { es: 'Tiempo en el nivel', en: 'Time taken on level' },
        measures: { es: 'Que el jugador no permanezca demasiado (ni demasiado poco) tiempo en un nivel.', en: 'The player is not stuck for too long (or too short) on a level.' },
        calculation: { es: 'Mediana de level_ended.duration_s (tiempo activo) de los niveles completados en el primer intento (attempt_index = 1), comparada con el rango de tiempo previsto para cada nivel. El valor es el porcentaje de niveles cuya mediana queda dentro de su rango.', en: 'Median of level_ended.duration_s (active time) of levels completed on the first attempt (attempt_index = 1), compared with the time range set for each level. The value is the share of levels whose median falls inside its range.' },
        formula: { es: 'niveles cuya mediana de tiempo cae dentro de su rango previsto ÷ niveles × 100', en: 'levels whose median time falls inside their expected range ÷ levels × 100' },
        events: ['level_ended.duration_s', 'level_ended.attempt_index', 'level_ended.end_reason'],
        above: { es: 'Contrastar con la cobertura del nivel: con cobertura alta el jugador explora; con cobertura baja está atascado (revisar muertes por encuentro y saltos por sección).', en: 'Check against level coverage: with high coverage the player explores; with low coverage the player is stuck (check deaths per encounter and jumps per section).' },
        below: { es: 'El nivel resulta fácil o el jugador está haciendo speedrun.', en: 'The level is too easy or the player is speedrunning.' },
        rules: { too_long: { es: 'Jugadores que exceden el tiempo máximo del nivel', en: 'Players over the maximum time of the level' } },
        params: {
          slow_factor: { label: { es: 'Factor de tiempo excesivo', en: 'Excess time factor' }, help: { es: 'Múltiplo del límite superior del nivel a partir del cual un jugador cuenta para la alarma (1 equivale al límite superior y 1,5, a una vez y media). De 1 a 10.', en: 'Multiple of the upper limit of the level from which a player counts for the alarm (1 is the upper limit and 1.5 is one and a half times it). 1 to 10.' }, unit: '×', min: 1, max: 10, step: 0.1 },
          slow_share: share('Umbral de jugadores demorados', 'Share of slow players', 'Porcentaje de jugadores que superan el factor de tiempo excesivo a partir del cual se levanta la alarma. De 0 a 100.', 'Share of players over the excess time factor from which the alarm is raised. 0 to 100.'),
        },
      },
    },

    expectedHelp: {
      min: { es: 'Límite inferior del rango esperado, en la unidad del KPI. Un valor por debajo se marca según la política del lado inferior.', en: 'Lower limit of the expected range, in the unit of the KPI. A value below it is marked according to the lower-side policy.' },
      max: { es: 'Límite superior del rango esperado, en la unidad del KPI. Un valor por encima se marca según la política del lado superior.', en: 'Upper limit of the expected range, in the unit of the KPI. A value above it is marked according to the upper-side policy.' },
      policy: { es: 'Alarma: el desvío requiere un cambio de diseño (rojo). Aviso: el desvío es aceptable o esperado (celeste).', en: 'Alarm: the deviation requires a design change (red). Notice: the deviation is acceptable or expected (light blue).' },
      byLevel: { es: 'Tiempo activo mínimo y máximo, en minutos, previsto para completar cada nivel. Cada nivel se compara con su propio rango; un nivel sin valores no se evalúa.', en: 'Minimum and maximum active time, in minutes, set for completing each level. Each level is compared with its own range; a level without values is not evaluated.' },
    },

    referenceHelp: {
      required_skill_gates: { es: 'Cantidad de skill gates del nivel (paredes que exigen una habilidad). Referencia de Habilidades usadas por nivel. Entero mayor o igual a 0; 0 excluye el nivel del KPI.', en: 'Number of skill gates of the level (walls that require a skill). Reference for Skills used per level. Integer of 0 or more; 0 leaves the level out of the KPI.' },
      walkable_cells: { es: 'Cantidad de celdas transitables del nivel en la grilla de 5 × 5 m. Si queda vacío, la cobertura se calcula sobre la unión de las celdas visitadas por todos los jugadores (aproximación).', en: 'Number of walkable cells of the level on the 5 × 5 m grid. When empty, coverage is computed over the union of the cells visited by all players (approximation).' },
      secret_ids: { es: 'Identificadores de los secretos del nivel separados por coma (por ejemplo SW_01, SW_02). Permiten detectar secretos que ningún jugador encontró.', en: 'Ids of the secrets of the level, separated by commas (for example SW_01, SW_02). Used to detect secrets no player found.' },
      dusk_unlock_level: { es: 'Nivel en el que se desbloquea Dusk. Activaciones de Dusk por nivel se calcula desde ese nivel.', en: 'Level where Dusk unlocks. Dusk activations per level are computed from that level on.' },
      economy_check_level: { es: 'Nivel de control de la economía: se mide qué jugadores llegan a él sin haber podido pagar una mejora.', en: 'Economy check level: measures which players reach it without ever affording an upgrade.' },
      cheapest_upgrade_cost: { es: 'Costo de la mejora más barata, en Éter. Se usa hasta que un evento shop_opened informa el costo real.', en: 'Cost of the cheapest upgrade, in Ether. Used until a shop_opened event reports the actual cost.' },
    },

    notes: {
      c04_moments: { es: 'Cada ventana de esquive se cuenta por separado. Como varias amenazas pueden abrirse a la vez y Rem solo puede esquivar una, se informa también la tasa por momento de ataque: las ventanas de un jugador que se cierran a menos de 0,35 s de la primera cuentan como un momento, perfecto si alguna lo fue.', en: 'Each dodge window counts on its own. As several threats can be open at once and Rem can dodge only one, the rate per attack moment is also reported: the windows of a player that close within 0.35 s of the first one count as one moment, perfect if any of them was.' },
      c01_scope: { es: 'El valor general considera solo encuentros comunes en el primer intento; las filas incluyen todos los encuentros. Son de élite los encuentros con un guardián de cristal y de jefe el del jefe final, en el Nivel 5.', en: 'The overall value only counts common encounters on the first attempt; the rows include every encounter. Encounters with a crystal guardian are elite and the final boss fight, in Level 5, is boss.' },
      c02_scope: { es: 'Mediana de todas las victorias de encuentros comunes; por encuentro se informa además el daño hecho y los golpes inmunes por tipo de enemigo. Los encuentros de élite (con guardián de cristal) y el del jefe quedan fuera.', en: 'Median of every won common encounter; per encounter, damage dealt and immune hits per enemy type are also reported. Elite encounters (with a crystal guardian) and the boss fight are left out.' },
      c03_scope: { es: 'La vida restante se acota entre 0 % y 100 % cuando hubo curación durante el combate.', en: 'Health left is bounded between 0 % and 100 % when the player healed during combat.' },
      c05_gates: { es: 'Los niveles sin skill gates no intervienen en el cálculo.', en: 'Levels without skill gates are left out of the calculation.' },
      e01_scope: { es: 'Se excluyen los cierres de nivel con secrets_total = 0, registrados antes de que el nivel tuviera secretos colocados.', en: 'Level ends with secrets_total = 0, recorded before the level had secrets placed, are excluded.' },
      e02_proxy: { es: 'Sin la cantidad de celdas transitables, la cobertura se calcula sobre la unión de las celdas visitadas por todos los jugadores, lo que la sobreestima con pocos jugadores.', en: 'Without the number of walkable cells, coverage is computed over the union of the cells visited by all players, which overestimates it with few players.' },
      pl01_expected: { es: 'Los saltos previstos admiten el uso de dash; un valor bajo puede ser esperable.', en: 'Expected jumps allow dashing; a low value may be expected.' },
      pl02_worst: { es: 'El valor general corresponde al nivel con el mayor promedio de caídas o de golpes de trampa por jugador.', en: 'The overall value is the level with the highest average of falls or trap hits per player.' },
      p04_value: { es: 'El valor es el porcentaje de combinaciones jugador–nivel que terminan con saldo suficiente para una mejora y sin compras.', en: 'The value is the share of player–level pairs that end able to buy an upgrade and without a purchase.' },
      p06_value: { es: 'El valor es el porcentaje de niveles cuya mediana de tiempo queda dentro del rango previsto para ese nivel. El estado del indicador toma el del nivel con el desvío más grave.', en: 'The value is the share of levels whose median time falls inside the range set for that level. The status of the KPI is that of the level with the most serious deviation.' },
    },

    decisionCases: [
      {
        id: 'unreadable_anticipation',
        all: [{ kpi: 'C01', side: 'above' }, { kpi: 'C03', side: 'below' }, { kpi: 'C04', side: 'below' }],
        text: { es: 'Muchas muertes, poca vida restante y una tasa baja de Perfect Dodge: la anticipación enemiga no se lee. Mejorar los telegraphs antes de reducir el daño enemigo.', en: 'Many deaths, little health left and a low Perfect Dodge rate: enemy anticipation is not readable. Improve telegraphs before lowering enemy damage.' },
      },
      {
        id: 'basic_attacks_only',
        all: [{ kpi: 'C02', side: 'above' }],
        any: [{ kpi: 'C05', side: 'below' }, { kpi: 'C06', side: 'below' }],
        text: { es: 'Encuentros largos con pocas habilidades o pocas activaciones de Dusk: los jugadores dependen de los ataques básicos. Hacer más visibles las habilidades y Dusk antes de aumentar el daño.', en: 'Long encounters with few skills or Dusk activations: players rely on basic attacks. Make skills and Dusk more visible before raising damage.' },
      },
      {
        id: 'straight_through',
        all: [{ kpi: 'E01', side: 'below' }, { kpi: 'E02', side: 'below' }],
        text: { es: 'Pocos secretos descubiertos y baja cobertura: los jugadores recorren el camino principal. Agregar señales visuales o abrir líneas de visión hacia los caminos laterales.', en: 'Low secret discovery and low coverage: players go straight through. Add visual cues or open lines of sight toward side paths.' },
      },
      {
        id: 'exploring',
        all: [{ kpi: 'P06', side: 'above' }, { kpi: 'E02', side: 'above' }],
        text: { es: 'Tiempo en el nivel alto con cobertura alta: los jugadores exploran; no requiere acción.', en: 'Long level time with high coverage: players are exploring; no action needed.' },
      },
      {
        id: 'stuck',
        all: [{ kpi: 'P06', side: 'above' }, { kpi: 'E02', side: 'below' }],
        text: { es: 'Tiempo en el nivel alto con cobertura baja: los jugadores están atascados. Revisar la tasa de muerte por encuentro y los saltos por sección de ese nivel.', en: 'Long level time with low coverage: players are stuck. Check the death rate per encounter and the jumps per section of that level.' },
      },
      {
        id: 'depth_reading',
        all: [{ kpi: 'PL02', alarm: 'hazard_cluster' }, { kpi: 'PL01', side: 'above' }],
        text: { es: 'Caídas y trampas concentradas en un punto de una sección que además exige muchos saltos: revisar las señales de profundidad y el encuadre de cámara antes de modificar el salto o la trampa.', en: 'Falls and trap hits clustered in one spot of a section that also needs many jumps: check depth cues and camera framing before changing the jump or the trap.' },
      },
      {
        id: 'shop_not_understood',
        all: [{ kpi: 'P01', side: 'above' }, { kpi: 'P03', side: 'above' }],
        text: { es: 'Primera apertura tardía de la tienda y muchas visitas antes de la primera compra: la tienda no se comprende. Destacar la tienda y la primera mejora asequible en los Dreamcatchers de los primeros niveles.', en: 'Late first shop opening and many visits before the first purchase: players do not understand the shop. Highlight the shop and the first affordable upgrade on the Dreamcatchers of the first levels.' },
      },
      {
        id: 'upgrades_unattractive',
        all: [{ kpi: 'P05', side: 'below' }, { kpi: 'P04', status: 'alarm' }],
        text: { es: 'Tasa de compra baja y saldo de Éter que solo aumenta: las mejoras no resultan atractivas o son demasiado caras.', en: 'Low purchase rate and an Ether balance that only goes up: upgrades are not attractive or are too expensive.' },
      },
    ],
  };
})(typeof window !== 'undefined' ? window : globalThis);
