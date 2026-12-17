/*
 * KPI engine. Calculates the sixteen KPIs of the GDD (Metrics > KPIs) from the validated
 * dataset (DH.quality.buildDataset) and the configuration (expected ranges, alarm
 * thresholds and per-level reference values).
 *
 * Unit of analysis: the player is the play session (session_id); every alarm is read over
 * the population of players, as a share of players that meets a condition, never player
 * by player. Each result carries its numerator, denominator and number of players, so the
 * report can state them next to every value.
 *
 * Result shape (one per KPI):
 *   { id, value, unit, players, numerator, denominator, interval, rows: [...], alarms: [...],
 *     extra: {...}, notes: [...], missingReference, samples }
 * samples holds the observations behind a median, used to compare two versions.
 * Statuses are filled afterwards by DH.status.evaluate.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const U = DH.util;
  const S = DH.stats;

  const ORDER = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'E01', 'E02', 'PL01', 'PL02', 'P01', 'P02', 'P03', 'P04', 'P05', 'P06'];
  const COMPLETED_LEVEL = new Set(['level_change', 'game_end']);
  const SKILL_RESOLUTIONS = new Set(['sun_skill', 'moon_skill']);

  // region Context
  /**
   * Tier of every catalogued encounter (common, elite or boss), from the scene catalog the
   * level-map add-on writes (js/config/level_maps.js). An encounter with a crystal guardian
   * is elite; builds sent before that rule reported those encounters as common, so the
   * catalog decides whenever it knows the encounter.
   */
  function catalogTiers() {
    const tiers = new Map();
    const levels = (DH.levelMaps && DH.levelMaps.levels) || {};
    for (const level of Object.values(levels)) for (const enc of level.encounters || []) tiers.set(enc.id, enc.tier);
    return tiers;
  }

  function buildContext(dataset, config, dictionary) {
    const events = dataset.events;
    const tiers = catalogTiers();
    const byName = U.groupBy(events, (e) => e.name);
    const levels = dictionary.level_ids.slice();
    const playersByLevel = new Map(levels.map((l) => [l, new Set()]));
    for (const e of events) {
      const l = e.props.level_id;
      if (!l) continue;
      if (!playersByLevel.has(l)) playersByLevel.set(l, new Set());
      playersByLevel.get(l).add(e.props.session_id);
    }
    return {
      dataset,
      config,
      dictionary,
      levels,
      playersByLevel,
      players: dataset.included.map((s) => s.id),
      get: (name) => byName.get(name) || [],
      tierOf: (e) => tiers.get(e.props.encounter_id) || e.props.enemy_tier,
      ref: (level) => (config.references.levels && config.references.levels[level]) || {},
      cellOf: (e) => {
        const m = config.grid.cell_m;
        return Math.floor(e.props.world_x / m) + ',' + Math.floor(e.props.world_z / m);
      },
    };
  }

  function sortedEntries(map) {
    return [...map.entries()].sort((a, b) => U.naturalCompare(a[0], b[0]));
  }

  function alarm(rule, key, value, comparator, threshold, n, detail) {
    return { rule, key, value, comparator, threshold, n, detail: detail || {} };
  }

  function result(id, fields) {
    return Object.assign({ id, value: null, players: 0, rows: [], alarms: [], extra: {}, notes: [] }, fields);
  }

  function isDeath(e) {
    return e.props.outcome === 'death';
  }

  function isVictory(e) {
    return e.props.outcome === 'victory';
  }

  function mode(values) {
    const counts = U.countBy(values, (v) => v);
    let best = null;
    let bestCount = -1;
    for (const [v, c] of counts) if (c > bestCount) [best, bestCount] = [v, c];
    return best;
  }

  /** Damage dealt per enemy type and damage taken per source, per encounter_id. */
  function encounterDamage(x) {
    const out = new Map();
    const entry = (enc) => {
      if (!out.has(enc)) out.set(enc, { dealt: new Map(), taken: new Map() });
      return out.get(enc);
    };
    for (const e of x.get('enemy_damaged')) {
      const d = entry(e.props.encounter_id).dealt;
      const id = e.props.enemy_id || 'unknown';
      const acc = d.get(id) || { hits: 0, immune: 0, damage: 0 };
      acc.hits++;
      if (e.props.immune) acc.immune++;
      acc.damage += e.props.damage_amount || 0;
      d.set(id, acc);
    }
    for (const e of x.get('player_damaged_in_combat')) {
      if (e.props.source !== 'enemy') continue;
      const t = entry(e.props.encounter_id).taken;
      const id = e.props.source_id || 'unknown';
      const acc = t.get(id) || { hits: 0, damage: 0 };
      acc.hits++;
      acc.damage += e.props.damage_amount || 0;
      t.set(id, acc);
    }
    return out;
  }
  // endregion

  // region Combat
  function c01(x, cfg) {
    const a = cfg.alarms;
    const ends = x.get('combat_ended').filter((e) => e.props.outcome !== 'abandoned');
    const rows = [];
    const alarms = [];
    let firstDeaths = 0;
    let firstTotal = 0;
    const players = new Set();
    for (const [enc, list] of sortedEntries(U.groupBy(ends, (e) => e.props.encounter_id))) {
      const tier = mode(list.map((e) => x.tierOf(e)));
      const first = list.filter((e) => e.props.attempt_index === 1);
      const second = list.filter((e) => e.props.attempt_index === 2);
      const fd = first.filter(isDeath).length;
      const sd = second.filter(isDeath).length;
      if (tier === 'common') {
        firstDeaths += fd;
        firstTotal += first.length;
      }
      const byPlayer = U.groupBy(list, (e) => e.props.session_id);
      const perPlayer = [...byPlayer.values()].map((pl) => ({ deaths: pl.filter(isDeath).length, won: pl.some(isVictory) }));
      for (const id of byPlayer.keys()) players.add(id);
      const zero = S.share(perPlayer, (p) => p.deaths === 0 && p.won);
      const many = S.share(perPlayer, (p) => p.deaths >= a.many_deaths_count);
      const firstRate = S.pct(fd, first.length);
      const secondRate = S.pct(sd, second.length);
      rows.push({
        key: enc,
        tier,
        value: firstRate,
        n: first.length,
        players: byPlayer.size,
        deaths: list.filter(isDeath).length,
        attempts: list.length,
        secondRate,
        secondN: second.length,
        zeroDeathShare: zero.value,
        manyDeathShare: many.value,
        enemiesHpOnDeath: S.mean(list.filter(isDeath).map((e) => (e.props.enemies_hp_pct || 0) * 100)),
      });
      alarms.push(alarm('too_easy', enc, zero.value, '>=', a.too_easy_share, zero.n));
      alarms.push(alarm('many_deaths', enc, many.value, '>=', a.many_deaths_share, many.n));
      if (second.length >= a.min_second_attempts && firstRate !== null) {
        alarms.push(alarm('no_learning', enc, secondRate, '>=', firstRate, second.length, { firstRate }));
      }
    }
    // Learning curve: death rate by attempt number over every encounter.
    const byAttempt = sortedEntries(U.groupBy(ends, (e) => e.props.attempt_index || 0))
      .map(([attempt, list]) => ({ attempt: Number(attempt), n: list.length, deaths: list.filter(isDeath).length }))
      .sort((p, q) => p.attempt - q.attempt)
      .map((r) => Object.assign(r, { rate: S.pct(r.deaths, r.n), interval: S.wilson(r.deaths, r.n) }));
    return result('C01', {
      extra: { byAttempt },
      value: S.pct(firstDeaths, firstTotal),
      unit: '%',
      numerator: firstDeaths,
      denominator: firstTotal,
      interval: S.wilson(firstDeaths, firstTotal),
      players: players.size,
      rows,
      alarms,
      notes: ['c01_scope'],
    });
  }

  function c02(x, cfg, damage) {
    const a = cfg.alarms;
    const wins = x.get('combat_ended').filter((e) => isVictory(e) && x.tierOf(e) === 'common');
    const rows = [];
    const alarms = [];
    const players = new Set();
    for (const [enc, list] of sortedEntries(U.groupBy(wins, (e) => e.props.encounter_id))) {
      const durations = list.map((e) => e.props.duration_s);
      const byPlayer = U.groupBy(list, (e) => e.props.session_id);
      for (const id of byPlayer.keys()) players.add(id);
      const firstWins = [...byPlayer.values()].map((pl) => pl[0].props.duration_s);
      const slow = S.share(firstWins, (d) => d > a.slow_win_s);
      const dealt = damage.has(enc) ? damage.get(enc).dealt : new Map();
      const enemies = sortedEntries(dealt).map(([enemy, d]) => ({ enemy, hits: d.hits, immune: d.immune, damage: d.damage, immuneShare: S.pct(d.immune, d.hits) }));
      rows.push({ key: enc, value: S.median(durations), n: list.length, players: byPlayer.size, mean: S.mean(durations), slowShare: slow.value, enemies });
      alarms.push(alarm('slow_win', enc, slow.value, '>=', a.slow_win_share, slow.n));
      for (const en of enemies) {
        if (en.hits >= a.min_hits) alarms.push(alarm('immune_hits', enc + '|' + en.enemy, en.immuneShare, '>', a.immune_share, en.hits, { encounter: enc, enemy: en.enemy }));
      }
    }
    const all = wins.map((e) => e.props.duration_s);
    return result('C02', {
      value: S.median(all),
      samples: all,
      unit: 's',
      numerator: null,
      denominator: all.length,
      interval: S.bootstrapMedian(all),
      players: players.size,
      rows,
      alarms,
      notes: ['c02_scope'],
    });
  }

  function healthLeft(e) {
    const max = e.props.player_max_health;
    if (!max) return null;
    return U.clamp(100 - (e.props.damage_taken / max) * 100, 0, 100);
  }

  function c03(x, cfg, damage) {
    const a = cfg.alarms;
    const wins = x.get('combat_ended').filter((e) => isVictory(e) && x.tierOf(e) === 'common');
    const rows = [];
    const alarms = [];
    const players = new Set();
    for (const [enc, list] of sortedEntries(U.groupBy(wins, (e) => e.props.encounter_id))) {
      const values = list.map(healthLeft);
      const byPlayer = U.groupBy(list, (e) => e.props.session_id);
      for (const id of byPlayer.keys()) players.add(id);
      const low = S.share([...byPlayer.values()], (pl) => pl.some((e) => healthLeft(e) !== null && healthLeft(e) < a.low_health_pct));
      const taken = damage.has(enc) ? damage.get(enc).taken : new Map();
      const dealt = damage.has(enc) ? damage.get(enc).dealt : new Map();
      const totalTaken = U.sum([...taken.values()].map((t) => t.damage));
      const sources = sortedEntries(taken).map(([enemy, t]) => ({ enemy, hits: t.hits, damage: t.damage, share: S.pct(t.damage, totalTaken) }));
      const enemyTypes = new Set([...taken.keys(), ...dealt.keys()]);
      rows.push({ key: enc, value: S.median(values), n: list.length, players: byPlayer.size, lowHealthShare: low.value, sources, enemyTypes: enemyTypes.size });
      alarms.push(alarm('low_health', enc, low.value, '>=', a.low_health_share, low.n));
      const hitsTaken = U.sum(sources.map((s) => s.hits));
      if (enemyTypes.size >= 2 && hitsTaken >= a.min_hits_taken) {
        const top = sources.slice().sort((p, q) => q.share - p.share)[0];
        alarms.push(alarm('dominant_enemy', enc, top.share, '>', a.dominant_share, byPlayer.size, { encounter: enc, enemy: top.enemy }));
      }
    }
    const all = wins.map(healthLeft);
    return result('C03', {
      value: S.median(all),
      samples: all,
      unit: '%',
      denominator: all.length,
      interval: S.bootstrapMedian(all),
      players: players.size,
      rows,
      alarms,
      notes: ['c03_scope'],
    });
  }

  /** Numbered copies of one trap (ActiveSpikeTrap2, ActiveSpikeTrap3...) count as one source. */
  function dodgeSource(id) {
    return /^ActiveSpikeTrap\d*$/.test(id || '') ? 'ActiveSpikeTrap' : id || 'unknown';
  }

  /**
   * Windows of one player that close within MOMENT_S of the first one form one attack moment:
   * several threats can be open at once and Rem can perfect-dodge only one of them. A moment is
   * perfect when any of its windows was. MOMENT_S is the default length of a perfect-dodge
   * window in the game (BaseSkillData.perfect_dodge_active_duration).
   */
  const MOMENT_S = 0.35;
  function dodgeMoments(windows) {
    let n = 0;
    let perfect = 0;
    let shared = 0;
    for (const list of U.groupBy(windows, (e) => e.props.session_id).values()) {
      const sorted = list.slice().sort((p, q) => p.props.session_time_s - q.props.session_time_s || p.order - q.order);
      let start = null;
      let size = 0;
      let hit = false;
      const close = () => {
        if (start === null) return;
        n++;
        if (hit) perfect++;
        if (size > 1) shared += size;
      };
      for (const e of sorted) {
        const time = e.props.session_time_s;
        if (start !== null && time - start <= MOMENT_S) {
          size++;
          hit = hit || !!e.props.perfect_dodge;
        } else {
          close();
          start = time;
          size = 1;
          hit = !!e.props.perfect_dodge;
        }
      }
      close();
    }
    return { n, perfect, rate: S.pct(perfect, n), sharedShare: S.pct(shared, windows.length), seconds: MOMENT_S };
  }

  function c04(x, cfg) {
    const a = cfg.alarms;
    const windows = x.get('dodge_window_resolved');
    const perfect = windows.filter((e) => e.props.perfect_dodge).length;
    const rows = [];
    const alarms = [];
    for (const [enemy, list] of sortedEntries(U.groupBy(windows, (e) => dodgeSource(e.props.enemy_id)))) {
      const k = list.filter((e) => e.props.perfect_dodge).length;
      const rate = S.pct(k, list.length);
      rows.push({ key: enemy, value: rate, n: list.length, perfect: k, interval: S.wilson(k, list.length) });
      if (list.length >= a.min_windows) alarms.push(alarm('unread_enemy', enemy, rate, '<', a.unread_rate, list.length));
    }
    const byPlayer = U.groupBy(windows, (e) => e.props.session_id);
    const never = S.share([...byPlayer.values()], (pl) => !pl.some((e) => e.props.perfect_dodge));
    alarms.push(alarm('never_perfect', null, never.value, '>=', a.never_share, never.n));
    return result('C04', {
      value: S.pct(perfect, windows.length),
      unit: '%',
      numerator: perfect,
      denominator: windows.length,
      interval: S.wilson(perfect, windows.length),
      players: byPlayer.size,
      rows,
      alarms,
      extra: { moments: dodgeMoments(windows) },
      notes: ['c04_moments'],
    });
  }

  function c05(x, cfg) {
    const a = cfg.alarms;
    const skills = U.groupBy(x.get('skill_executed'), (e) => e.props.level_id + '|' + e.props.session_id);
    const gates = U.groupBy(
      x.get('skill_gate_resolved').filter((e) => SKILL_RESOLUTIONS.has(e.props.resolved_with)),
      (e) => e.props.level_id + '|' + e.props.session_id
    );
    const rows = [];
    const alarms = [];
    const players = new Set();
    for (const level of x.levels) {
      const required = x.ref(level).required_skill_gates || 0;
      const levelPlayers = [...(x.playersByLevel.get(level) || [])];
      if (!levelPlayers.length) continue;
      if (!required) {
        rows.push({ key: level, value: null, n: 0, players: levelPlayers.length, notApplicable: true });
        continue;
      }
      const perPlayer = levelPlayers.map((id) => {
        const list = skills.get(level + '|' + id) || [];
        const legacy = list.some((e) => e.props.at_skill_gate !== undefined);
        const optional = legacy
          ? list.filter((e) => e.props.at_skill_gate === false).length
          : Math.max(0, list.length - (gates.get(level + '|' + id) || []).length);
        return { skills: list.length, optional };
      });
      levelPlayers.forEach((id) => players.add(id));
      const avg = S.mean(perPlayer.map((p) => p.skills));
      const onlyGates = S.share(perPlayer, (p) => p.optional === 0);
      rows.push({ key: level, value: S.pct(avg, required), n: U.sum(perPlayer.map((p) => p.skills)), players: levelPlayers.length, required, meanSkills: avg, onlyGatesShare: onlyGates.value });
      alarms.push(alarm('only_gates', level, onlyGates.value, '>=', a.only_gates_share, onlyGates.n));
    }
    const applicable = rows.filter((r) => r.value !== null);
    return result('C05', {
      value: S.mean(applicable.map((r) => r.value)),
      unit: '%',
      denominator: applicable.length,
      players: players.size,
      rows,
      alarms,
      missingReference: !x.levels.some((l) => x.ref(l).required_skill_gates),
      notes: ['c05_gates'],
    });
  }

  function c06(x, cfg) {
    const a = cfg.alarms;
    const from = x.levels.indexOf(x.config.references.dusk_unlock_level);
    const dusk = U.groupBy(x.get('dusk_executed'), (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    const players = new Set();
    x.levels.forEach((level, i) => {
      const levelPlayers = [...(x.playersByLevel.get(level) || [])];
      if (!levelPlayers.length) return;
      if (from < 0 || i < from) {
        rows.push({ key: level, value: null, players: levelPlayers.length, notApplicable: true });
        return;
      }
      const list = dusk.get(level) || [];
      const perPlayer = U.countBy(list, (e) => e.props.session_id);
      levelPlayers.forEach((id) => players.add(id));
      const never = S.share(levelPlayers, (id) => !perPlayer.get(id));
      rows.push({ key: level, value: list.length / levelPlayers.length, n: list.length, players: levelPlayers.length, neverShare: never.value });
      alarms.push(alarm('never_dusk', level, never.value, '>=', a.never_share, never.n));
    });
    const applicable = rows.filter((r) => r.value !== null);
    return result('C06', {
      value: S.mean(applicable.map((r) => r.value)),
      unit: 'count',
      denominator: applicable.length,
      players: players.size,
      rows,
      alarms,
      missingReference: from < 0,
    });
  }
  // endregion

  // region Exploration
  function e01(x, cfg) {
    const a = cfg.alarms;
    const activations = U.groupBy(x.get('secret_waypoint_activated'), (e) => e.props.level_id);
    const ends = U.groupBy(x.get('level_ended').filter((e) => e.props.secrets_total > 0), (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    let found = 0;
    let total = 0;
    const players = new Set();
    for (const level of x.levels) {
      const list = ends.get(level) || [];
      if (!list.length) continue;
      const firstEnds = [...U.groupBy(list, (e) => e.props.session_id).values()].map((pl) => pl[0]);
      const levelFound = U.sum(firstEnds.map((e) => e.props.secrets_found));
      const levelTotal = U.sum(firstEnds.map((e) => e.props.secrets_total));
      found += levelFound;
      total += levelTotal;
      firstEnds.forEach((e) => players.add(e.props.session_id));
      const none = S.share(firstEnds, (e) => e.props.secrets_found === 0);
      const finishers = new Set(firstEnds.map((e) => e.props.session_id));
      const bySecret = U.groupBy((activations.get(level) || []).filter((e) => finishers.has(e.props.session_id)), (e) => e.props.secret_id);
      const ids = new Set([...(x.ref(level).secret_ids || []), ...bySecret.keys()]);
      const secrets = [...ids].sort(U.naturalCompare).map((id) => {
        const who = new Set((bySecret.get(id) || []).map((e) => e.props.session_id));
        return { secret: id, players: who.size, share: S.pct(who.size, finishers.size) };
      });
      rows.push({ key: level, value: S.pct(levelFound, levelTotal), n: levelTotal, secretsInLevel: S.median(firstEnds.map((e) => e.props.secrets_total)), players: firstEnds.length, noneShare: none.value, secrets });
      alarms.push(alarm('none_found', level, none.value, '>=', a.none_share, none.n));
      for (const s of secrets) {
        alarms.push(alarm('never_found', level + '|' + s.secret, s.share, '<=', 0, finishers.size, { level, secret: s.secret }));
        alarms.push(alarm('too_obvious', level + '|' + s.secret, s.share, '>=', a.obvious_share, finishers.size, { level, secret: s.secret }));
      }
    }
    return result('E01', {
      value: S.pct(found, total),
      unit: '%',
      numerator: found,
      denominator: total,
      interval: S.wilson(found, total),
      players: players.size,
      rows,
      alarms,
      notes: ['e01_scope'],
    });
  }

  function e02(x, cfg) {
    const a = cfg.alarms;
    const samples = U.groupBy(x.get('player_position_sample'), (e) => e.props.level_id);
    const dreamcatchers = U.groupBy(x.get('dreamcatcher_interacted'), (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    const heat = {};
    const players = new Set();
    let proxy = false;
    for (const level of x.levels) {
      const list = samples.get(level) || [];
      if (!list.length) continue;
      const cellTime = new Map();
      const playerCells = new Map();
      for (const e of list) {
        const c = x.cellOf(e);
        cellTime.set(c, (cellTime.get(c) || 0) + (e.props.sample_duration_s || 0));
        if (!playerCells.has(e.props.session_id)) playerCells.set(e.props.session_id, new Set());
        playerCells.get(e.props.session_id).add(c);
      }
      const reference = x.ref(level).walkable_cells;
      const walkable = reference || cellTime.size;
      if (!reference) proxy = true;
      const coverage = [...playerCells.values()].map((cells) => S.pct(cells.size, walkable));
      [...playerCells.keys()].forEach((id) => players.add(id));
      const low = S.share(coverage, (c) => c < a.low_coverage_pct);
      const safe = (dreamcatchers.get(level) || []).map((e) => x.cellOf(e).split(',').map(Number));
      const totalTime = U.sum([...cellTime.values()]);
      let hot = null;
      for (const [c, t] of cellTime) {
        const [i, j] = c.split(',').map(Number);
        if (safe.some(([si, sj]) => Math.max(Math.abs(si - i), Math.abs(sj - j)) <= 1)) continue;
        if (!hot || t > hot.time) hot = { cell: c, time: t };
      }
      const hotShare = hot ? S.pct(hot.time, totalTime) : null;
      rows.push({ key: level, value: S.median(coverage), n: list.length, players: playerCells.size, walkableCells: walkable, proxy: !reference, lowShare: low.value, hotCell: hot ? hot.cell : null, hotShare });
      alarms.push(alarm('low_coverage', level, low.value, '>=', a.low_share, low.n));
      if (hot) alarms.push(alarm('hot_cell', level, hotShare, '>', a.hot_cell_share, playerCells.size, { cell: hot.cell }));
      heat[level] = { cellM: x.config.grid.cell_m, cells: [...cellTime.entries()].map(([c, t]) => ({ cell: c, seconds: t })) };
    }
    const applicable = rows.filter((r) => r.value !== null);
    return result('E02', {
      value: S.mean(applicable.map((r) => r.value)),
      unit: '%',
      denominator: applicable.length,
      players: players.size,
      rows,
      alarms,
      extra: { heat, proxy },
      notes: proxy ? ['e02_proxy'] : [],
    });
  }
  // endregion

  // region Platforming
  function jumpsExpected(e) {
    return e.props.jumps_expected || e.props.jumps_required || null;
  }

  function pl01(x, cfg) {
    const a = cfg.alarms;
    const ends = x.get('platforming_section_ended');
    const starts = U.groupBy(x.get('platforming_section_started'), (e) => e.props.section_id);
    const rows = [];
    const alarms = [];
    const all = [];
    const players = new Set();
    const bySection = U.groupBy(ends, (e) => e.props.section_id);
    for (const [section, list] of sortedEntries(bySection)) {
      const completed = list.filter((e) => e.props.outcome === 'completed' && jumpsExpected(e));
      const ratios = completed.map((e) => (e.props.jumps_executed / jumpsExpected(e)) * 100);
      ratios.forEach((r) => all.push(r));
      const starters = new Set([...(starts.get(section) || []), ...list].map((e) => e.props.session_id));
      starters.forEach((id) => players.add(id));
      const byPlayer = U.groupBy(list, (e) => e.props.session_id);
      const abandoned = S.share([...starters], (id) => (byPlayer.get(id) || []).some((e) => e.props.outcome === 'abandoned'));
      const over = S.share([...starters], (id) => {
        const own = (byPlayer.get(id) || []).filter((e) => e.props.outcome === 'completed' && jumpsExpected(e));
        const m = S.median(own.map((e) => (e.props.jumps_executed / jumpsExpected(e)) * 100));
        return m !== null && m > a.over_ratio_pct;
      });
      const outcomes = {};
      for (const e of list) outcomes[e.props.outcome] = (outcomes[e.props.outcome] || 0) + 1;
      rows.push({
        key: section,
        level: list[0].props.level_id,
        value: S.median(ratios),
        n: completed.length,
        players: starters.size,
        expectedJumps: completed.length ? jumpsExpected(completed[0]) : jumpsExpected(list[0]),
        outcomes,
        abandonedShare: abandoned.value,
        overShare: over.value,
      });
      alarms.push(alarm('abandoned', section, abandoned.value, '>=', a.abandoned_share, abandoned.n));
      alarms.push(alarm('too_many_jumps', section, over.value, '>=', a.over_share, over.n));
    }
    return result('PL01', {
      value: S.median(all),
      samples: all,
      unit: '%',
      denominator: all.length,
      interval: S.bootstrapMedian(all),
      players: players.size,
      rows,
      alarms,
      notes: ['pl01_expected'],
    });
  }

  function pl02(x, cfg) {
    const a = cfg.alarms;
    const falls = [...x.get('player_died_exploration'), ...x.get('player_died_in_combat')].filter((e) => e.props.cause === 'fall');
    const traps = [...x.get('player_damaged_exploration'), ...x.get('player_damaged_in_combat')].filter((e) => e.props.source === 'trap');
    const fallsBy = U.groupBy(falls, (e) => e.props.level_id);
    const trapsBy = U.groupBy(traps, (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    const points = {};
    const players = new Set();
    for (const level of x.levels) {
      const levelPlayers = [...(x.playersByLevel.get(level) || [])];
      if (!levelPlayers.length) continue;
      levelPlayers.forEach((id) => players.add(id));
      const f = fallsBy.get(level) || [];
      const t = trapsBy.get(level) || [];
      const fallsMean = f.length / levelPlayers.length;
      const trapsMean = t.length / levelPlayers.length;
      const perPlayer = U.countBy([...f, ...t], (e) => e.props.session_id);
      const many = S.share(levelPlayers, (id) => (perPlayer.get(id) || 0) > a.many_count);
      const cells = U.countBy([...f, ...t], (e) => x.cellOf(e));
      let top = null;
      for (const [c, n] of cells) if (!top || n > top.n) top = { cell: c, n };
      const topShare = top ? S.pct(top.n, f.length + t.length) : null;
      rows.push({ key: level, value: Math.max(fallsMean, trapsMean), falls: f.length, traps: t.length, fallsMean, trapsMean, players: levelPlayers.length, manyShare: many.value, topCell: top ? top.cell : null, topShare });
      alarms.push(alarm('many_hazards', level, many.value, '>=', a.many_share, many.n));
      if (f.length + t.length >= a.min_events) alarms.push(alarm('hazard_cluster', level, topShare, '>=', a.cluster_share, levelPlayers.length, { cell: top.cell }));
      points[level] = [...f.map((e) => ({ kind: 'fall', x: e.props.world_x, z: e.props.world_z })), ...t.map((e) => ({ kind: 'trap', x: e.props.world_x, z: e.props.world_z }))];
    }
    const worst = rows.length ? Math.max(...rows.map((r) => r.value)) : null;
    return result('PL02', {
      value: worst,
      unit: 'per_player',
      numerator: falls.length + traps.length,
      players: players.size,
      rows,
      alarms,
      extra: { points, falls: falls.length, traps: traps.length },
      notes: ['pl02_worst'],
    });
  }
  // endregion

  // region Progression
  function sessionEvents(x, id, names) {
    return (x.dataset.bySession.get(id) || []).filter((e) => names.has(e.name));
  }

  function p01(x, cfg) {
    const a = cfg.alarms;
    const names = new Set(['shop_opened', 'dreamcatcher_interacted']);
    const times = [];
    const perPlayer = [];
    for (const s of x.dataset.included) {
      const list = sessionEvents(x, s.id, names);
      const idx = list.findIndex((e) => e.name === 'shop_opened' && e.props.first_open);
      const firstIdx = idx >= 0 ? idx : list.findIndex((e) => e.name === 'shop_opened');
      const time = firstIdx >= 0 ? list[firstIdx].props.session_time_s : null;
      const before = firstIdx >= 0 ? list.slice(0, firstIdx).filter((e) => e.name === 'dreamcatcher_interacted').length : null;
      if (time !== null) times.push(time);
      perPlayer.push({ id: s.id, time, before, active: s.activeSeconds });
    }
    const eligible = perPlayer.filter((p) => p.active >= a.late_s || p.time !== null);
    const late = S.share(eligible, (p) => p.time === null || p.time > a.late_s);
    return result('P01', {
      value: S.median(times),
      samples: times,
      unit: 's',
      denominator: times.length,
      interval: S.bootstrapMedian(times),
      players: perPlayer.length,
      rows: perPlayer.map((p) => ({ key: p.id, value: p.time, dreamcatchersBefore: p.before })),
      alarms: [alarm('late_shop', null, late.value, '>=', a.late_share, late.n)],
      extra: { neverOpened: perPlayer.filter((p) => p.time === null).length },
    });
  }

  function p02(x, cfg) {
    const a = cfg.alarms;
    const opens = U.groupBy(x.get('shop_opened'), (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    const players = new Set();
    for (const level of x.levels) {
      const levelPlayers = [...(x.playersByLevel.get(level) || [])];
      if (!levelPlayers.length) continue;
      levelPlayers.forEach((id) => players.add(id));
      const list = opens.get(level) || [];
      const per = U.countBy(list, (e) => e.props.session_id);
      const never = S.share(levelPlayers, (id) => !per.get(id));
      rows.push({ key: level, value: list.length / levelPlayers.length, n: list.length, players: levelPlayers.length, neverShare: never.value });
      alarms.push(alarm('never_opened', level, never.value, '>=', a.never_share, never.n));
    }
    return result('P02', {
      value: S.mean(rows.map((r) => r.value)),
      unit: 'count',
      denominator: rows.length,
      players: players.size,
      rows,
      alarms,
    });
  }

  function p03(x, cfg) {
    const a = cfg.alarms;
    const names = new Set(['shop_opened', 'upgrade_purchased']);
    const perPlayer = [];
    for (const s of x.dataset.included) {
      let affordable = 0;
      let purchased = false;
      for (const e of sessionEvents(x, s.id, names)) {
        if (e.name === 'upgrade_purchased') {
          purchased = true;
          break;
        }
        if (e.props.cheapest_upgrade_cost > 0 && e.props.ether_balance >= e.props.cheapest_upgrade_cost) affordable++;
      }
      if (affordable > 0 || purchased) perPlayer.push({ id: s.id, visits: affordable, purchased });
    }
    const never = S.share(perPlayer, (p) => !p.purchased);
    return result('P03', {
      value: S.mean(perPlayer.map((p) => p.visits)),
      unit: 'count',
      denominator: perPlayer.length,
      players: perPlayer.length,
      rows: perPlayer.map((p) => ({ key: p.id, value: p.visits, purchased: p.purchased })),
      alarms: [alarm('never_bought', null, never.value, '>=', a.never_share, never.n)],
      extra: { firstVisitShare: S.share(perPlayer, (p) => p.purchased && p.visits <= 1).value },
    });
  }

  function p04(x, cfg) {
    const a = cfg.alarms;
    const names = new Set(['ether_balance_changed', 'shop_opened', 'upgrade_purchased']);
    const fallbackCost = x.config.references.cheapest_upgrade_cost || null;
    const lateLevel = x.config.references.economy_check_level;
    const perLevel = new Map(x.levels.map((l) => [l, []]));
    const series = {};
    const levelEnds = {};
    const neverAfforded = [];
    for (const s of x.dataset.included) {
      let balance = 0;
      let cost = fallbackCost;
      let maxBefore = 0;
      let reachedLate = false;
      const levelState = new Map();
      const points = [];
      for (const e of x.dataset.bySession.get(s.id) || []) {
        const level = e.props.level_id;
        if (level === lateLevel) reachedLate = true;
        if (!names.has(e.name)) {
          if (level && !levelState.has(level)) levelState.set(level, { start: balance, end: balance, max: balance, min: balance, purchased: false, cost });
          continue;
        }
        if (e.name === 'shop_opened' && e.props.cheapest_upgrade_cost > 0) cost = e.props.cheapest_upgrade_cost;
        if (e.name === 'ether_balance_changed') {
          balance = e.props.ether_balance;
          points.push({ t: e.props.session_time_s, balance, level, reason: e.props.reason });
        }
        if (!reachedLate) maxBefore = Math.max(maxBefore, balance);
        if (!level) continue;
        const st = levelState.get(level) || { start: balance, end: balance, max: balance, min: balance, purchased: false, cost };
        st.end = balance;
        st.max = Math.max(st.max, balance);
        st.min = Math.min(st.min, balance);
        st.cost = cost;
        if (e.name === 'upgrade_purchased') st.purchased = true;
        levelState.set(level, st);
      }
      for (const [level, st] of levelState) if (perLevel.has(level)) perLevel.get(level).push(Object.assign({ id: s.id }, st));
      levelEnds[s.id] = [...levelState].filter(([level]) => perLevel.has(level)).map(([level, st]) => ({ level, end: st.end, purchased: st.purchased }));
      if (reachedLate && cost) neverAfforded.push(maxBefore < cost);
      series[s.id] = points;
    }
    const rows = [];
    const alarms = [];
    let hoardK = 0;
    let hoardN = 0;
    for (const level of x.levels) {
      const list = perLevel.get(level);
      if (!list.length) continue;
      const hoard = S.share(list, (p) => p.cost && p.end > p.cost && !p.purchased);
      const starved = S.share(list, (p) => p.cost && p.max < p.cost);
      hoardK += hoard.k;
      hoardN += hoard.n;
      const ends = list.map((p) => p.end);
      rows.push({ key: level, value: hoard.value, players: list.length, starvedShare: starved.value, medianEnd: S.median(ends), p25End: S.quantile(ends, 0.25), p75End: S.quantile(ends, 0.75), cost: S.median(list.map((p) => p.cost)) });
      alarms.push(alarm('hoarding', level, hoard.value, '>=', a.hoard_share, hoard.n));
    }
    const never = S.share(neverAfforded, (v) => v);
    if (neverAfforded.length) alarms.push(alarm('never_afforded', lateLevel, never.value, '>=', a.never_afforded_share, never.n));
    return result('P04', {
      value: S.pct(hoardK, hoardN),
      unit: '%',
      numerator: hoardK,
      denominator: hoardN,
      interval: S.wilson(hoardK, hoardN),
      players: x.dataset.included.length,
      rows,
      alarms,
      extra: { series, levelEnds },
      notes: ['p04_value'],
    });
  }

  function p05(x, cfg) {
    const a = cfg.alarms;
    const opens = x.get('shop_opened');
    const buys = x.get('upgrade_purchased');
    const opensBy = U.groupBy(opens, (e) => e.props.level_id);
    const buysBy = U.groupBy(buys, (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    for (const level of x.levels) {
      const o = opensBy.get(level) || [];
      if (!o.length) continue;
      const b = buysBy.get(level) || [];
      const oPer = U.countBy(o, (e) => e.props.session_id);
      const bPer = U.countBy(b, (e) => e.props.session_id);
      const browsing = S.share([...oPer.keys()], (id) => oPer.get(id) >= a.min_visits && !bPer.get(id));
      rows.push({ key: level, value: S.pct(b.length, o.length), n: o.length, purchases: b.length, players: oPer.size, browsingShare: browsing.value });
      alarms.push(alarm('no_purchase', level, browsing.value, '>=', a.browse_share, browsing.n));
    }
    return result('P05', {
      value: S.pct(buys.length, opens.length),
      unit: '%',
      numerator: buys.length,
      denominator: opens.length,
      interval: S.wilson(Math.min(buys.length, opens.length), opens.length),
      players: new Set(opens.map((e) => e.props.session_id)).size,
      rows,
      alarms,
    });
  }

  /** Expected range of one level for P06, in seconds, or null when it is not set. */
  function levelTimeRange(cfg, level) {
    const r = cfg.levels && cfg.levels[level];
    if (!r || !Number.isFinite(r.min) || !Number.isFinite(r.max)) return null;
    return { min: r.min * 60, max: r.max * 60 };
  }

  function p06(x, cfg) {
    const a = cfg.alarms;
    const ends = x.get('level_ended').filter((e) => e.props.attempt_index === 1 && (e.props.end_reason === undefined || COMPLETED_LEVEL.has(e.props.end_reason)));
    const by = U.groupBy(ends, (e) => e.props.level_id);
    const rows = [];
    const alarms = [];
    const players = new Set();
    let missing = false;
    for (const level of x.levels) {
      const list = by.get(level) || [];
      if (!list.length) continue;
      const durations = list.map((e) => e.props.duration_s);
      list.forEach((e) => players.add(e.props.session_id));
      const range = levelTimeRange(cfg, level);
      const med = S.median(durations);
      if (!range) missing = true;
      const over = range ? S.share(durations, (d) => d > range.max) : null;
      rows.push({ key: level, value: range ? med : null, median: med, mean: S.mean(durations), range, players: list.length, overShare: over ? over.value : null, missingReference: !range });
      if (range) {
        const slow = S.share(durations, (d) => d > a.slow_factor * range.max);
        alarms.push(alarm('too_long', level, slow.value, '>=', a.slow_share, slow.n));
      }
    }
    const judged = rows.filter((r) => r.range);
    const inside = judged.filter((r) => r.median >= r.range.min && r.median <= r.range.max).length;
    return result('P06', {
      value: judged.length ? S.pct(inside, judged.length) : null,
      unit: '%',
      numerator: inside,
      denominator: judged.length,
      players: players.size,
      rows,
      alarms,
      rowRanges: true,
      missingReference: missing,
      notes: ['p06_value'],
    });
  }
  // endregion

  // region Decision cases
  /** GDD "Decision cases": combinations of KPI readings that point to one design decision. */
  function decisions(results, cases) {
    const out = [];
    for (const c of cases) {
      const check = (cond) => {
        const r = results[cond.kpi];
        if (!r) return false;
        if (cond.side) return r.side === cond.side;
        if (cond.alarm) return r.alarms.some((al) => al.rule === cond.alarm && al.triggered);
        if (cond.status) return r.status === cond.status;
        return false;
      };
      const all = (c.all || []).every(check);
      const any = !c.any || c.any.some(check);
      out.push({ id: c.id, triggered: all && any });
    }
    return out;
  }
  // endregion

  const FUNCS = { C01: c01, C02: c02, C03: c03, C04: c04, C05: c05, C06: c06, E01: e01, E02: e02, PL01: pl01, PL02: pl02, P01: p01, P02: p02, P03: p03, P04: p04, P05: p05, P06: p06 };

  /** All KPIs with statuses, plus the decision cases that apply. */
  function computeAll(dataset, config, dictionary) {
    const x = buildContext(dataset, config, dictionary);
    const damage = encounterDamage(x);
    const results = {};
    for (const id of ORDER) {
      const cfg = config.kpis[id];
      const r = FUNCS[id](x, cfg, damage);
      DH.status.evaluate(r, cfg, config.sample);
      results[id] = r;
    }
    const encounters = sortedEntries(damage).map(([enc, d]) => ({
      encounter: enc,
      dealt: sortedEntries(d.dealt).map(([enemy, v]) => Object.assign({ enemy }, v)),
      taken: sortedEntries(d.taken).map(([enemy, v]) => Object.assign({ enemy }, v)),
    }));
    return { results, order: ORDER.slice(), decisions: decisions(results, DH.kpiMeta.decisionCases), encounters };
  }

  DH.kpis = { computeAll, ORDER };
})(typeof window !== 'undefined' ? window : globalThis);
