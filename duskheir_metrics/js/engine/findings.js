/*
 * Joint reading of the data: findings that need several KPIs and events at once, the answer
 * to each objective (O1 to O4) and the next steps they lead to. Everything is recalculated
 * from the validated dataset and the KPI results, so a new export or a new configuration
 * changes the findings too.
 *
 * Unit of analysis: here the player is the person, identified by the device alias, because a
 * person who closes the game and comes back later continues the same progression. Attempts,
 * dodge windows and deaths are pooled over all players; none of the figures is a causal
 * estimate, they are associations read together.
 *
 * Output: DH.findings.compute(dataset, config, output) returns
 *   { sample, funnel, tiers, curve, elite, dusk, dodge, skills, exploration, economy, zones,
 *     bottleneck, verdicts, steps, list }
 * where list is the ordered set of findings the presentation and the report show.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const U = DH.util;
  const S = DH.stats;

  // Reading criteria set by the team. They are shown next to each verdict.
  const CRITERIA = {
    met: 75, // share of checks passed for "met"
    partial: 40, // share of checks passed for "partly met"
    finishShare: 50, // players who reach the end of the demo
    stepLoss: 20, // largest loss allowed between two consecutive levels
    retryWin: 50, // attempts won right after a death in the same encounter
    gatesCorrect: 90, // skill gates opened with the right skill
    secretsEther: 20, // share of the Ether earned that comes from secrets
    hazardShare: 50, // share of hazards that a single level may hold
    duskShare: 25, // share of elite attempts with Dusk below which Dusk counts as unused
  };
  const QUIT_WINDOW_S = 60; // a session that ends this soon after a death counts as a quit after a death
  const ZONE_RADIUS_M = 30; // an event belongs to the nearest landmark within this distance
  const ZONE_MERGE_M = 25; // landmarks closer than this form one zone
  const ZONE_GRID_M = 20; // events far from every landmark are grouped in squares of this side
  const MAX_ZONES = 5;
  const SAMPLE_GOAL = 30; // players with valid sessions the course asks for
  const FINISH = new Set(['playtest_end', 'game_end']);
  const SKILL_STATE = { sun_skill: 'sun', moon_skill: 'moon' };

  function bool(v) {
    return v === true || v === 'true' || v === 1;
  }

  function finite(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function rate(a, b) {
    return S.pct(a, b);
  }

  function levelOrder() {
    return Object.keys((DH.levelMaps && DH.levelMaps.levels) || {}).sort(U.naturalCompare);
  }

  function catalog() {
    const tiers = new Map();
    const levels = (DH.levelMaps && DH.levelMaps.levels) || {};
    for (const [level, m] of Object.entries(levels)) for (const enc of m.encounters || []) tiers.set(enc.id, { tier: enc.tier, level });
    const enemies = (DH.levelMaps && DH.levelMaps.enemies) || {};
    return { tiers, enemies };
  }

  // region Context
  function context(dataset, config) {
    const cat = catalog();
    const sessions = dataset.included.slice().sort((a, b) => a.startedAt - b.startedAt);
    const personOf = new Map(sessions.map((s) => [s.id, s.alias || s.id]));
    const bySession = new Map();
    for (const e of dataset.events) {
      const id = e.props.session_id;
      if (!personOf.has(id)) continue;
      if (!bySession.has(id)) bySession.set(id, []);
      bySession.get(id).push(e);
    }
    for (const list of bySession.values()) list.sort((a, b) => a.props.event_seq - b.props.event_seq);
    // Events of each person in play order: sessions by start time, events by sequence.
    const byPerson = new Map();
    for (const s of sessions) {
      const p = personOf.get(s.id);
      if (!byPerson.has(p)) byPerson.set(p, []);
      byPerson.get(p).push(...(bySession.get(s.id) || []));
    }
    const byName = U.groupBy(dataset.events.filter((e) => personOf.has(e.props.session_id)), (e) => e.name);
    const tierOf = (e) => (cat.tiers.get(e.props.encounter_id) || {}).tier || e.props.enemy_tier || 'common';
    const enemyTier = (id) => (cat.enemies[id] || {}).tier || null;
    return {
      dataset,
      config,
      cat,
      sessions,
      personOf,
      bySession,
      byPerson,
      persons: [...byPerson.keys()],
      levels: levelOrder(),
      get: (name) => byName.get(name) || [],
      person: (e) => personOf.get(e.props.session_id),
      tierOf,
      enemyTier,
    };
  }
  // endregion

  // region Sample and funnel
  function sample(x) {
    const all = x.dataset.sessions;
    const recorded = new Set(all.map((s) => s.alias || s.id));
    return { recorded: recorded.size, analysed: x.persons.length, sessions: x.sessions.length, sessionsTotal: all.length, minActive: x.config.filters.min_active_s };
  }

  function funnel(x) {
    const reached = new Map(x.levels.map((l) => [l, new Set()]));
    for (const e of x.get('level_started')) if (reached.has(e.props.level_id)) reached.get(e.props.level_id).add(x.person(e));
    const finished = new Set(x.sessions.filter((s) => FINISH.has(s.endReason)).map((s) => x.personOf.get(s.id)));
    const steps = x.levels.map((l) => ({ level: l, players: reached.get(l).size }));
    let worst = null;
    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i - 1].players;
      const loss = prev ? ((prev - steps[i].players) / prev) * 100 : null;
      steps[i].loss = loss;
      if (finite(loss) && (!worst || loss > worst.loss)) worst = { from: steps[i - 1].level, to: steps[i].level, loss, lost: prev - steps[i].players };
    }
    // Players who did not finish: what happened right before their last session ended.
    const quits = [];
    const lastSession = new Map();
    for (const s of x.sessions) lastSession.set(x.personOf.get(s.id), s);
    for (const p of x.persons) {
      if (finished.has(p)) continue;
      const list = x.bySession.get(lastSession.get(p).id) || [];
      if (!list.length) continue;
      const end = list[list.length - 1].props.session_time_s;
      let death = null;
      for (let i = list.length - 1; i >= 0; i--) {
        if (/^player_died/.test(list[i].name)) {
          death = list[i];
          break;
        }
      }
      const levelEvent = [...list].reverse().find((e) => x.levels.includes(e.props.level_id));
      const level = levelEvent ? levelEvent.props.level_id : null;
      const afterDeath = !!death && end - death.props.session_time_s <= QUIT_WINDOW_S;
      let cause = null;
      if (afterDeath) cause = death.name === 'player_died_in_combat' ? x.tierOf(death) : death.props.cause === 'fall' ? 'fall' : 'trap';
      quits.push({ person: p, level, afterDeath, cause, death: afterDeath ? death : null });
    }
    const afterDeath = quits.filter((q) => q.afterDeath);
    return {
      steps,
      started: x.persons.length,
      finished: finished.size,
      finishShare: rate(finished.size, x.persons.length),
      worst,
      notFinished: quits.length,
      quitAfterDeath: afterDeath.length,
      quitCauses: Object.fromEntries(U.countBy(afterDeath, (q) => q.cause)),
      quitAfterHard: afterDeath.filter((q) => q.cause === 'elite' || q.cause === 'boss').length,
      quitLevels: Object.fromEntries(U.countBy(quits, (q) => q.level || '–')),
      quits,
    };
  }
  // endregion

  // region Combat
  /** Attempts in play order with the Dusk use and the upgrades bought before each one. */
  function attempts(x) {
    const out = [];
    for (const [p, list] of x.byPerson) {
      let open = null;
      let upgrades = 0;
      for (const e of list) {
        if (e.name === 'upgrade_purchased') upgrades++;
        else if (e.name === 'combat_started') open = { dusk: 0, skills: 0 };
        else if (e.name === 'dusk_executed' && open) open.dusk++;
        else if (e.name === 'skill_executed' && open) open.skills++;
        else if (e.name === 'combat_ended') {
          if (e.props.outcome !== 'abandoned') out.push({ person: p, e, enc: e.props.encounter_id, level: e.props.level_id, tier: x.tierOf(e), outcome: e.props.outcome, first: e.props.attempt_index === 1, dusk: open ? open.dusk : 0, upgrades, healthLost: e.props.player_max_health ? (100 * e.props.damage_taken) / e.props.player_max_health : null });
          open = null;
        }
      }
    }
    return out;
  }

  function tiers(x, att) {
    const deathsBy = U.countBy(x.get('player_died_in_combat'), (e) => x.tierOf(e));
    const totalDeaths = x.get('player_died_in_combat').length;
    const damage = new Map();
    let totalDamage = 0;
    for (const e of x.get('player_damaged_in_combat')) {
      const tier = x.enemyTier(e.props.source_id) || 'other';
      damage.set(tier, (damage.get(tier) || 0) + (Number(e.props.damage_amount) || 0));
      totalDamage += Number(e.props.damage_amount) || 0;
    }
    const out = {};
    for (const tier of ['common', 'elite', 'boss']) {
      const list = att.filter((a) => a.tier === tier);
      const first = list.filter((a) => a.first);
      // Retry right after a death in the same encounter, by the same player.
      const last = new Map();
      let retries = 0;
      let retryWins = 0;
      for (const a of list) {
        const k = a.person + '|' + a.enc;
        if (last.get(k) === 'death') {
          retries++;
          if (a.outcome === 'victory') retryWins++;
        }
        last.set(k, a.outcome);
      }
      const persons = new Set(list.map((a) => a.person));
      const winners = new Set(list.filter((a) => a.outcome === 'victory').map((a) => a.person));
      const deathsToWin = [...winners].map((p) => list.filter((a) => a.person === p && a.outcome === 'death').length);
      out[tier] = {
        attempts: list.length,
        encounters: new Set(list.map((a) => a.enc)).size,
        firstAttempts: first.length,
        firstDeathRate: rate(first.filter((a) => a.outcome === 'death').length, first.length),
        firstInterval: S.wilson(first.filter((a) => a.outcome === 'death').length, first.length),
        retries,
        retryWin: rate(retryWins, retries),
        players: persons.size,
        winners: winners.size,
        winShare: rate(winners.size, persons.size),
        medianDeathsToWin: S.median(deathsToWin),
        deathShare: rate(deathsBy.get(tier) || 0, totalDeaths),
        damageShare: rate(damage.get(tier) || 0, totalDamage),
      };
    }
    out.totalDeaths = totalDeaths;
    return out;
  }

  function curve(x, att) {
    return x.levels.map((l) => {
      const list = att.filter((a) => a.level === l && a.tier !== 'boss');
      const first = list.filter((a) => a.first);
      const encs = new Set(list.map((a) => a.enc));
      const elite = [...encs].filter((id) => (x.cat.tiers.get(id) || {}).tier === 'elite');
      return {
        level: l,
        attempts: list.length,
        firstDeathRate: rate(first.filter((a) => a.outcome === 'death').length, first.length),
        healthLeft: S.median(list.filter((a) => a.outcome === 'victory' && finite(a.healthLost)).map((a) => 100 - a.healthLost)),
        encounters: encs.size,
        eliteEncounters: elite.length,
      };
    });
  }

  /** First attempt at each elite encounter, numbered in the order each player met them. */
  function eliteLearning(x, att) {
    const seen = new Map();
    const byOrdinal = new Map();
    for (const a of att) {
      if (a.tier !== 'elite' || !a.first) continue;
      if (!seen.has(a.person)) seen.set(a.person, new Set());
      const set = seen.get(a.person);
      if (set.has(a.enc)) continue;
      set.add(a.enc);
      const n = set.size;
      if (!byOrdinal.has(n)) byOrdinal.set(n, []);
      byOrdinal.get(n).push(a);
    }
    const points = [...byOrdinal.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, list]) => ({ n, attempts: list.length, deathRate: rate(list.filter((a) => a.outcome === 'death').length, list.length) }))
      .filter((p) => p.attempts >= 5);
    const encs = new Map();
    for (const a of att.filter((a) => a.tier === 'elite' && a.first)) {
      if (!encs.has(a.enc)) encs.set(a.enc, { enc: a.enc, level: a.level, n: 0, deaths: 0 });
      const o = encs.get(a.enc);
      o.n++;
      if (a.outcome === 'death') o.deaths++;
    }
    const byEncounter = [...encs.values()].filter((o) => o.n >= 5).map((o) => Object.assign(o, { rate: rate(o.deaths, o.n) })).sort((a, b) => b.rate - a.rate);
    const firstEncounter = x.levels.map((l) => byEncounter.filter((o) => o.level === l)).find((list) => list.length) || [];
    return {
      points,
      first: points[0] || null,
      // Health lost is not compared: combat_started does not record the health a fight starts with.
      later: points.length > 1 ? { deathRate: S.mean(points.slice(1).map((p) => p.deathRate)) } : null,
      byEncounter,
      hardest: byEncounter[0] || null,
      firstMet: [...encs.values()].sort((a, b) => U.naturalCompare(a.level + a.enc, b.level + b.enc))[0] || null,
      firstLevel: firstEncounter.length ? firstEncounter[0].level : null,
    };
  }

  /**
   * Fights whose damage does not match the health a player had: deaths with less damage than the
   * maximum health (the fight started with health missing) and victories with as much damage as
   * the maximum health or more (the player healed). combat_started does not record the health.
   */
  function healthGaps(att) {
    const known = att.filter((a) => finite(a.healthLost));
    const wins = known.filter((a) => a.outcome === 'victory');
    const deaths = known.filter((a) => a.outcome === 'death');
    return { wins: wins.length, winsOver: wins.filter((a) => a.healthLost >= 100).length, deaths: deaths.length, deathsUnder: deaths.filter((a) => a.healthLost < 100).length };
  }

  function dusk(x, att) {
    const unlock = x.config.references.dusk_unlock_level;
    const idx = x.levels.indexOf(unlock);
    const after = att.filter((a) => a.tier === 'elite' && x.levels.indexOf(a.level) >= idx);
    const before = att.filter((a) => a.tier === 'elite' && idx > 0 && x.levels.indexOf(a.level) < idx);
    const withDusk = after.filter((a) => a.dusk > 0);
    const without = after.filter((a) => !a.dusk);
    const reachedUnlock = new Set(x.get('level_started').filter((e) => x.levels.indexOf(e.props.level_id) >= idx).map((e) => x.person(e)));
    const users = new Set(x.get('dusk_executed').map((e) => x.person(e)));
    const preUnlock = [...new Set(before.map((a) => a.enc))];
    return {
      unlock,
      attempts: after.length,
      withDusk: withDusk.length,
      withDuskShare: rate(withDusk.length, after.length),
      deathWith: rate(withDusk.filter((a) => a.outcome === 'death').length, withDusk.length),
      deathWithout: rate(without.filter((a) => a.outcome === 'death').length, without.length),
      intervalWith: S.wilson(withDusk.filter((a) => a.outcome === 'death').length, withDusk.length),
      intervalWithout: S.wilson(without.filter((a) => a.outcome === 'death').length, without.length),
      users: [...users].filter((p) => reachedUnlock.has(p)).length,
      eligible: reachedUnlock.size,
      total: x.get('dusk_executed').length,
      inCombat: x.get('dusk_executed').filter((e) => bool(e.props.in_combat)).length,
      preUnlockEncounters: preUnlock,
      preUnlockDeathRate: rate(before.filter((a) => a.first && a.outcome === 'death').length, before.filter((a) => a.first).length),
    };
  }

  function dodge(x) {
    const perPerson = new Map();
    let traps = 0;
    for (const e of x.get('dodge_window_resolved')) {
      if (!x.enemyTier(e.props.enemy_id)) {
        traps++;
        continue;
      }
      const p = x.person(e);
      if (!perPerson.has(p)) perPerson.set(p, []);
      perPerson.get(p).push(e);
    }
    const quarters = [0, 1, 2, 3].map(() => ({ n: 0, perfect: 0 }));
    let windows = 0;
    let perfect = 0;
    for (const list of perPerson.values()) {
      list.sort((a, b) => a.order - b.order);
      list.forEach((e, i) => {
        const q = quarters[Math.min(3, Math.floor((4 * i) / list.length))];
        q.n++;
        windows++;
        if (bool(e.props.perfect_dodge)) {
          q.perfect++;
          perfect++;
        }
      });
    }
    const hits = x.get('player_damaged_in_combat').filter((e) => x.enemyTier(e.props.source_id)).length;
    return {
      windows,
      perfectRate: rate(perfect, windows),
      quarters: quarters.map((q, i) => ({ q: i + 1, n: q.n, rate: rate(q.perfect, q.n) })),
      hitsPer100: rate(hits, windows),
      avoidedShare: windows ? Math.max(0, 100 - rate(hits, windows)) : null,
      trapWindows: traps,
      players: perPerson.size,
    };
  }

  function skills(x) {
    const gates = x.get('skill_gate_resolved');
    const right = gates.filter((e) => SKILL_STATE[e.props.resolved_with] === e.props.gate_state).length;
    const uses = x.get('skill_executed');
    const firstLevel = U.countBy(
      [...U.groupBy(uses, (e) => x.person(e)).values()].map((list) => list[0].props.level_id),
      (l) => l
    );
    return {
      gates: gates.length,
      rightShare: rate(right, gates.length),
      wrongHitsMedian: S.median(gates.map((e) => Number(e.props.wrong_hits) || 0)),
      uses: uses.length,
      inCombatShare: rate(uses.filter((e) => bool(e.props.in_combat)).length, uses.length),
      firstLevel: [...firstLevel.entries()].sort((a, b) => b[1] - a[1])[0] ? [...firstLevel.entries()].sort((a, b) => b[1] - a[1])[0][0] : null,
    };
  }
  // endregion

  // region Exploration and economy
  function exploration(x, output) {
    const income = new Map();
    let total = 0;
    for (const e of x.get('ether_balance_changed')) {
      const d = Number(e.props.delta) || 0;
      if (d <= 0) continue;
      income.set(e.props.reason, (income.get(e.props.reason) || 0) + d);
      total += d;
    }
    const r = output.results;
    const p06 = (r.P06 && r.P06.rows) || [];
    const timeRows = p06.filter((row) => row.range && finite(row.value));
    return {
      secretsShare: r.E01 ? r.E01.value : null,
      secretsSide: r.E01 ? r.E01.side : null,
      coverage: r.E02 ? r.E02.value : null,
      coverageSide: r.E02 ? r.E02.side : null,
      income: [...income.entries()].map(([reason, v]) => ({ reason, value: v, share: rate(v, total) })).sort((a, b) => b.value - a.value),
      secretsEtherShare: rate(income.get('secret') || 0, total),
      levelsOverTime: timeRows.filter((row) => row.side === 'above').length,
      levelsUnderTime: timeRows.filter((row) => row.side === 'below').map((row) => row.key),
      levelsTimed: timeRows.length,
      idleMedian: S.median(x.get('level_ended').map((e) => Number(e.props.idle_s) || 0)),
    };
  }

  function economy(x, att, output) {
    const p04 = output.results.P04;
    const rows = ((p04 && p04.rows) || []).filter((row) => finite(row.medianEnd) && finite(row.cost));
    const hoard = rows.filter((row) => row.medianEnd >= 2 * row.cost);
    const buckets = [
      { key: '0-1', test: (n) => n <= 1 },
      { key: '2-3', test: (n) => n >= 2 && n <= 3 },
      { key: '4+', test: (n) => n >= 4 },
    ].map((b) => {
      const list = att.filter((a) => a.tier === 'elite' && b.test(a.upgrades));
      return { key: b.key, attempts: list.length, deathRate: rate(list.filter((a) => a.outcome === 'death').length, list.length) };
    });
    const valid = buckets.filter((b) => b.attempts >= 10);
    const declining = valid.length >= 2 && valid.every((b, i) => i === 0 || b.deathRate < valid[i - 1].deathRate);
    return {
      rows: rows.map((row) => ({ level: row.key, medianEnd: row.medianEnd, cost: row.cost, hoardShare: row.value })),
      hoardFrom: hoard.length ? hoard[0].key : null,
      hoardMax: hoard.length ? ((row) => ({ level: row.key, medianEnd: row.medianEnd, cost: row.cost }))(hoard.reduce((a, b) => (b.medianEnd > a.medianEnd ? b : a))) : null,
      upgradeBuckets: buckets,
      upgradesHelp: declining,
      purchaseRate: output.results.P05 ? output.results.P05.value : null,
    };
  }
  // endregion

  // region Zones
  /**
   * Places where adverse events pile up. Each death, trap hit, failed platforming section and
   * quit after a death is attached to the nearest landmark of its level (the median start
   * position of an encounter, or a platforming section marker) within ZONE_RADIUS_M; landmarks
   * closer than ZONE_MERGE_M form one zone. Zones are ranked by the players they affect.
   */
  function zones(x, quits) {
    const levels = (DH.levelMaps && DH.levelMaps.levels) || {};
    const starts = U.groupBy(x.get('combat_started'), (e) => e.props.encounter_id);
    const marks = [];
    for (const [id, list] of starts) {
      marks.push({ id, kind: 'encounter', level: list[0].props.level_id, x: S.median(list.map((e) => e.props.world_x)), z: S.median(list.map((e) => e.props.world_z)) });
    }
    for (const [level, m] of Object.entries(levels)) for (const p of m.markers || []) if (p.kind === 'section') marks.push({ id: p.id, kind: 'section', level, x: p.x, z: p.z });
    // Single-link merge of nearby landmarks of the same level.
    const group = new Map(marks.map((m, i) => [i, i]));
    const find = (i) => (group.get(i) === i ? i : find(group.get(i)));
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        if (marks[i].level !== marks[j].level) continue;
        if (Math.hypot(marks[i].x - marks[j].x, marks[i].z - marks[j].z) <= ZONE_MERGE_M) group.set(find(j), find(i));
      }
    }
    const zonesById = new Map();
    const zoneOf = (level, px, pz) => {
      let best = -1;
      let bestD = Infinity;
      marks.forEach((m, i) => {
        if (m.level !== level) return;
        const d = Math.hypot(m.x - px, m.z - pz);
        if (d < bestD) [best, bestD] = [i, d];
      });
      let key;
      let names;
      if (best >= 0 && bestD <= ZONE_RADIUS_M) {
        const root0 = find(best);
        key = level + '|m' + root0;
        names = marks.filter((m, i) => find(i) === root0).map((m) => m.id);
      } else {
        const gx = Math.floor(px / ZONE_GRID_M);
        const gz = Math.floor(pz / ZONE_GRID_M);
        key = level + '|g' + gx + ',' + gz;
        names = [];
      }
      if (!zonesById.has(key)) zonesById.set(key, { key, level, names: names.sort(U.naturalCompare), points: [], players: new Set(), counts: {}, kindPlayers: {} });
      return zonesById.get(key);
    };
    const add = (e, kind) => {
      const level = e.props.level_id;
      if (!levels[level] || !finite(e.props.world_x) || !finite(e.props.world_z)) return;
      const z = zoneOf(level, e.props.world_x, e.props.world_z);
      z.points.push({ x: e.props.world_x, z: e.props.world_z, kind });
      z.players.add(x.person(e));
      z.counts[kind] = (z.counts[kind] || 0) + 1;
      if (!z.kindPlayers[kind]) z.kindPlayers[kind] = new Set();
      z.kindPlayers[kind].add(x.person(e));
    };
    for (const e of x.get('player_died_in_combat')) {
      const tier = x.tierOf(e);
      add(e, tier === 'elite' ? 'eliteDeath' : tier === 'boss' ? 'bossDeath' : 'combatDeath');
    }
    for (const e of x.get('player_died_exploration')) add(e, e.props.cause === 'fall' ? 'fall' : 'trapDeath');
    for (const e of x.get('player_damaged_exploration')) if (e.props.source === 'trap') add(e, 'trapHit');
    for (const e of x.get('platforming_section_ended')) if (e.props.outcome !== 'completed') add(e, 'sectionFail');
    const quitPoints = [];
    for (const q of quits) if (q.afterDeath && q.death) {
      add(q.death, 'quit');
      quitPoints.push(q.death);
    }
    const all = [...zonesById.values()].map((z) => {
      const kinds = Object.keys(z.counts).filter((k) => k !== 'quit');
      const pillars = new Set(kinds.map((k) => (k === 'eliteDeath' || k === 'bossDeath' || k === 'combatDeath' ? 'combat' : 'platforming')));
      return {
        key: z.key,
        level: z.level,
        names: z.names,
        players: z.players.size,
        events: z.points.length,
        counts: z.counts,
        kindPlayers: Object.fromEntries(Object.entries(z.kindPlayers).map(([k, set]) => [k, set.size])),
        mixed: pillars.size > 1,
        x: S.median(z.points.map((p) => p.x)),
        z: S.median(z.points.map((p) => p.z)),
        points: z.points,
      };
    });
    const ranked = all.filter((z) => z.players >= 3).sort((a, b) => b.players - a.players || b.events - a.events).slice(0, MAX_ZONES);
    return { top: ranked, all };
  }
  // endregion

  // region Bottleneck
  /** Level where combat, platforming and progression problems coincide, per player who reached it. */
  function bottleneck(x, fun) {
    const reach = new Map(fun.steps.map((s) => [s.level, s.players]));
    const per = (name, filter) => {
      const counts = U.countBy(x.get(name).filter(filter || (() => true)), (e) => e.props.level_id);
      return (l) => (reach.get(l) ? (counts.get(l) || 0) / reach.get(l) : null);
    };
    const combat = per('player_died_in_combat');
    const hazards = per('player_damaged_exploration', (e) => e.props.source === 'trap');
    const xdeaths = per('player_died_exploration');
    const sections = per('platforming_section_ended', (e) => e.props.outcome !== 'completed');
    const rows = fun.steps.map((s, i) => {
      const next = fun.steps[i + 1];
      return {
        level: s.level,
        players: s.players,
        combatDeaths: combat(s.level),
        hazards: (hazards(s.level) || 0) + (xdeaths(s.level) || 0),
        sectionFails: sections(s.level),
        loss: next && s.players ? ((s.players - next.players) / s.players) * 100 : null,
      };
    });
    const metrics = ['combatDeaths', 'hazards', 'sectionFails', 'loss'];
    const max = Object.fromEntries(metrics.map((m) => [m, Math.max(1e-9, ...rows.map((r) => r[m] || 0))]));
    for (const r of rows) {
      const parts = metrics.map((m) => (finite(r[m]) ? r[m] / max[m] : null)).filter(finite);
      r.index = parts.length ? (S.mean(parts) * 100) : null;
      r.tops = metrics.filter((m) => finite(r[m]) && r[m] >= max[m] - 1e-9 && r[m] > 0);
    }
    const worst = rows.filter((r) => finite(r.index)).sort((a, b) => b.index - a.index)[0] || null;
    const share = (name, filter) => {
      const list = x.get(name).filter(filter || (() => true));
      return worst ? rate(list.filter((e) => e.props.level_id === worst.level).length, list.length) : null;
    };
    const hazardEvents = x.get('player_damaged_exploration').filter((e) => e.props.source === 'trap').concat(x.get('player_died_exploration'));
    return {
      rows,
      worst,
      combatShare: share('player_died_in_combat'),
      hazardShare: worst ? rate(hazardEvents.filter((e) => e.props.level_id === worst.level).length, hazardEvents.length) : null,
      sectionShare: share('platforming_section_ended', (e) => e.props.outcome !== 'completed'),
    };
  }
  // endregion

  // region Verdicts and steps
  function check(key, pass, params) {
    return { key, pass: pass === null ? null : !!pass, params: params || {} };
  }

  function verdict(objective, checks) {
    const judged = checks.filter((c) => c.pass !== null);
    const share = judged.length ? (judged.filter((c) => c.pass).length / judged.length) * 100 : null;
    const status = share === null ? 'no_data' : share >= CRITERIA.met ? 'met' : share >= CRITERIA.partial ? 'partial' : 'not';
    return { objective, status, passed: judged.filter((c) => c.pass).length, judged: judged.length, checks };
  }

  function verdicts(f, output) {
    const r = output.results;
    const side = (id) => (r[id] ? r[id].side : null);
    const c01 = r.C01 && r.C01.range;
    const o1 = verdict('O1', [
      check('commonInRange', side('C01') ? side('C01') === 'in' : null, { value: r.C01 && r.C01.value }),
      check('eliteInRange', finite(f.tiers.elite.firstDeathRate) && c01 ? f.tiers.elite.firstDeathRate <= c01.max : null, { value: f.tiers.elite.firstDeathRate, max: c01 ? c01.max : null }),
      check('retryElite', finite(f.tiers.elite.retryWin) ? f.tiers.elite.retryWin >= CRITERIA.retryWin : null, { value: f.tiers.elite.retryWin, min: CRITERIA.retryWin }),
      check('bossBeaten', finite(f.tiers.boss.winShare) ? f.tiers.boss.winShare >= CRITERIA.retryWin : null, { value: f.tiers.boss.winShare, min: CRITERIA.retryWin }),
      check('dodgeLearned', f.dodge.quarters[0].n && f.dodge.quarters[3].n ? f.dodge.quarters[3].rate > f.dodge.quarters[0].rate : null, { first: f.dodge.quarters[0].rate, last: f.dodge.quarters[3].rate }),
      check('skillsRead', finite(f.skills.rightShare) ? f.skills.rightShare >= CRITERIA.gatesCorrect : null, { value: f.skills.rightShare, min: CRITERIA.gatesCorrect }),
    ]);
    const o2 = verdict('O2', [
      check('secretsFound', f.exploration.secretsSide ? f.exploration.secretsSide !== 'below' : null, { value: f.exploration.secretsShare }),
      check('secretsPay', finite(f.exploration.secretsEtherShare) ? f.exploration.secretsEtherShare >= CRITERIA.secretsEther : null, { value: f.exploration.secretsEtherShare, min: CRITERIA.secretsEther }),
      check('notLost', f.exploration.levelsTimed ? f.exploration.levelsOverTime === 0 : null, { over: f.exploration.levelsOverTime, levels: f.exploration.levelsTimed }),
      check('coverage', f.exploration.coverageSide ? f.exploration.coverageSide !== 'below' : null, { value: f.exploration.coverage }),
    ]);
    const o3 = verdict('O3', [
      check('jumpsInRange', side('PL01') ? side('PL01') === 'in' : null, { value: r.PL01 && r.PL01.value }),
      check('hazardsInRange', side('PL02') ? side('PL02') !== 'above' : null, { value: r.PL02 && r.PL02.value }),
      check('hazardsSpread', finite(f.bottleneck.hazardShare) ? f.bottleneck.hazardShare < CRITERIA.hazardShare : null, { value: f.bottleneck.hazardShare, level: f.bottleneck.worst && f.bottleneck.worst.level, max: CRITERIA.hazardShare }),
    ]);
    const o4 = verdict('O4', [
      check('finish', finite(f.funnel.finishShare) ? f.funnel.finishShare >= CRITERIA.finishShare : null, { value: f.funnel.finishShare, min: CRITERIA.finishShare }),
      check('steadyFunnel', f.funnel.worst ? f.funnel.worst.loss <= CRITERIA.stepLoss : null, { value: f.funnel.worst && f.funnel.worst.loss, from: f.funnel.worst && f.funnel.worst.from, to: f.funnel.worst && f.funnel.worst.to, max: CRITERIA.stepLoss }),
      check('shopFound', side('P01') ? side('P01') === 'in' : null, { value: r.P01 && r.P01.value }),
      check('etherSpent', side('P04') ? side('P04') !== 'above' : null, { value: r.P04 && r.P04.value }),
    ]);
    return [o1, o2, o3, o4];
  }

  /** Next steps, most urgent first: those tied to players leaving the demo come before the rest. */
  function steps(f, output) {
    const r = output.results;
    const out = [];
    const c01 = r.C01 && r.C01.range;
    if (c01 && finite(f.tiers.elite.firstDeathRate) && f.tiers.elite.firstDeathRate > c01.max) {
      out.push({ key: 'eliteWall', objective: 'O1', kpis: ['C01', 'C03'], params: { rate: f.tiers.elite.firstDeathRate, max: c01.max, level: f.bottleneck.worst ? f.bottleneck.worst.level : '', hardest: f.elite.hardest ? f.elite.hardest.enc : '', hardestRate: f.elite.hardest ? f.elite.hardest.rate : null, elite: f.bottleneck.worst ? (f.curve.find((c) => c.level === f.bottleneck.worst.level) || {}).eliteEncounters : null, total: f.bottleneck.worst ? (f.curve.find((c) => c.level === f.bottleneck.worst.level) || {}).encounters : null } });
    }
    if (f.dusk.preUnlockEncounters.length) {
      out.push({ key: 'elitePreUnlock', objective: 'O1', kpis: ['C01', 'C06'], params: { list: f.dusk.preUnlockEncounters.join(', '), unlock: f.dusk.unlock, rate: f.dusk.preUnlockDeathRate } });
    }
    if (finite(f.dusk.withDuskShare) && f.dusk.withDuskShare < CRITERIA.duskShare && finite(f.dusk.deathWith) && finite(f.dusk.deathWithout) && f.dusk.deathWith < f.dusk.deathWithout) {
      out.push({ key: 'teachDusk', objective: 'O1', kpis: ['C06'], params: { share: f.dusk.withDuskShare, with: f.dusk.deathWith, without: f.dusk.deathWithout } });
    }
    if (r.C01 && r.C01.side === 'below') {
      out.push({ key: 'rampCommon', objective: 'O1', kpis: ['C01', 'C03'], params: { value: r.C01.value, min: c01 ? c01.min : null } });
    }
    const quarters = f.dodge.quarters;
    if (quarters[0].n && quarters[3].n && quarters[3].rate <= quarters[0].rate) {
      out.push({ key: 'teachDodge', objective: 'O1', kpis: ['C04'], params: { first: quarters[0].rate, last: quarters[3].rate } });
    }
    // Trap zones of the level with most trap events, the worst first.
    const traps = (z) => (z.counts.trapHit || 0) + (z.counts.trapDeath || 0);
    const trapZones = f.zones.all.filter((z) => traps(z) >= 10).sort((a, b) => traps(b) - traps(a));
    if (trapZones.length) {
      const level = trapZones[0].level;
      const list = trapZones.filter((z) => z.level === level).slice(0, 3);
      out.push({ key: 'trapZone', objective: 'O3', kpis: ['PL02'], params: { level, zone: list.map(zoneName).join(', '), hits: list.reduce((a, z) => a + traps(z), 0), count: list.length } });
    }
    const fallZone = f.zones.top.find((z) => (z.counts.fall || 0) >= 5);
    if (fallZone) out.push({ key: 'fallZone', objective: 'O3', kpis: ['PL02'], params: { level: fallZone.level, zone: zoneName(fallZone), falls: fallZone.counts.fall, players: fallZone.kindPlayers.fall } });
    if (r.P04 && r.P04.side === 'above') {
      out.push({ key: 'etherSink', objective: 'O4', kpis: ['P04', 'P05'], params: { level: f.economy.hoardFrom || '', balance: f.economy.hoardMax ? f.economy.hoardMax.medianEnd : null, cost: f.economy.hoardMax ? f.economy.hoardMax.cost : null } });
    }
    if (f.sample.analysed < SAMPLE_GOAL) out.push({ key: 'sample', objective: 'O1–O4', kpis: [], params: { n: f.sample.analysed, recorded: f.sample.recorded, goal: SAMPLE_GOAL } });
    return out.map((s, i) => Object.assign(s, { priority: i < 2 ? 'high' : i < 5 ? 'medium' : 'low' }));
  }

  function zoneName(z) {
    return z.names.length ? z.names.slice(0, 3).join(' / ') : '(' + Math.round(z.x) + ', ' + Math.round(z.z) + ')';
  }
  // endregion

  // region Findings list
  /**
   * The findings in the order they are presented. Each one names the KPIs and events it
   * crosses; the presentation draws a matrix of those sources.
   */
  function list(f) {
    const out = [];
    if (f.tiers.elite.attempts) out.push({ id: 'twoSteps', objective: 'O1', sources: ['C01', 'C03', 'C02', 'combat_ended', 'player_died_in_combat', 'player_damaged_in_combat', 'catalog'] });
    if (f.bottleneck.worst) out.push({ id: 'bottleneck', objective: 'O1 · O3 · O4', sources: ['C01', 'PL01', 'PL02', 'P06', 'level_started', 'player_died_exploration', 'platforming_section_ended'] });
    if (f.zones.top.length) out.push({ id: 'zones', objective: 'O1 · O3 · O4', sources: ['C01', 'PL01', 'PL02', 'E02', 'player_died_in_combat', 'player_died_exploration', 'player_damaged_exploration', 'platforming_section_ended', 'session_ended'] });
    if (f.elite.points.length > 1) out.push({ id: 'eliteLearning', objective: 'O1', sources: ['C01', 'combat_ended', 'catalog'] });
    if (f.dusk.attempts) out.push({ id: 'dusk', objective: 'O1', sources: ['C06', 'C01', 'dusk_executed', 'combat_ended', 'config'] });
    if (f.dodge.windows) out.push({ id: 'dodge', objective: 'O1', sources: ['C04', 'C05', 'dodge_window_resolved', 'player_damaged_in_combat', 'skill_gate_resolved'] });
    if (f.funnel.started) out.push({ id: 'funnel', objective: 'O4', sources: ['P06', 'C01', 'level_started', 'session_ended', 'player_died_in_combat', 'player_died_exploration'] });
    if (f.exploration.income.length) out.push({ id: 'economy', objective: 'O2 · O4', sources: ['E01', 'E02', 'P04', 'P05', 'P06', 'ether_balance_changed', 'upgrade_purchased', 'combat_ended'] });
    return out;
  }
  // endregion

  function compute(dataset, config, output) {
    if (!dataset || !output || !dataset.included.length) return null;
    const x = context(dataset, config);
    const att = attempts(x);
    const fun = funnel(x);
    const f = {
      criteria: CRITERIA,
      quitWindow: QUIT_WINDOW_S,
      sample: sample(x),
      funnel: fun,
      tiers: tiers(x, att),
      curve: curve(x, att),
      elite: eliteLearning(x, att),
      health: healthGaps(att),
      dusk: dusk(x, att),
      dodge: dodge(x),
      skills: skills(x),
      exploration: exploration(x, output),
      economy: economy(x, att, output),
      zones: zones(x, fun.quits),
      bottleneck: bottleneck(x, fun),
    };
    f.verdicts = verdicts(f, output);
    f.steps = steps(f, output);
    f.list = list(f);
    return f;
  }

  DH.findings = { compute, zoneName, CRITERIA, ZONE_RADIUS_M };
})(typeof window !== 'undefined' ? window : globalThis);
