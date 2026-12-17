/*
 * Data validation and session selection, applied before any KPI is calculated.
 * Implements the rules of the GDD (Playtest protocol, Data validation):
 *  1. Only the target build_id is analysed (by default the build with most events).
 *  2. A session needs a session_started event.
 *  3. A session with less than min_active_s of active play (200 s by default) is excluded.
 *  4. Starts without a closing event are counted as incomplete; KPIs read closing events
 *     only, so those attempts never enter a completion or success denominator.
 *  5. Position samples: duplicates and non-finite or out-of-bounds coordinates are dropped,
 *     and the share of intervals outside 5 s +- 1 s is reported.
 * Optional segment filters (experience_group, control_scheme) are applied last.
 * Every excluded session keeps its reason, so the report can state how many were discarded
 * and why.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const U = DH.util;

  const OUTER_RANK = { session_started: -2, level_started: -1, level_ended: 1, session_ended: 2 };
  const INNER_RANK = { ether_balance_changed: 1, upgrade_purchased: 2 };
  const COORD_LIMIT = 5000;

  function tieKey(e) {
    const outer = OUTER_RANK[e.name] || 0;
    let attempt = 0;
    if (outer === 0 && (e.name.startsWith('combat_') || e.name.startsWith('platforming_section_'))) attempt = e.props.attempt_index || 0;
    let inner = INNER_RANK[e.name] || 1;
    if (e.name.endsWith('_started')) inner = 0;
    else if (e.name.endsWith('_ended')) inner = 3;
    return [outer, attempt, inner];
  }

  /** Send order: event_seq when every event has it, else active time and the game's send order. */
  function sortSession(events) {
    if (events.every((e) => Number.isFinite(e.props.event_seq))) {
      return events.slice().sort((a, b) => a.props.event_seq - b.props.event_seq || a.order - b.order);
    }
    return events.slice().sort((a, b) => {
      const ta = a.props.session_time_s || 0;
      const tb = b.props.session_time_s || 0;
      if (ta !== tb) return ta - tb;
      const ka = tieKey(a);
      const kb = tieKey(b);
      for (let i = 0; i < 3; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
      const ca = Number.isFinite(a.createdAt) ? a.createdAt : 0;
      const cb = Number.isFinite(b.createdAt) ? b.createdAt : 0;
      return ca - cb || a.order - b.order;
    });
  }

  function sessionInfo(id, events) {
    const started = events.find((e) => e.name === 'session_started');
    const ended = events.find((e) => e.name === 'session_ended');
    const builds = U.countBy(events, (e) => e.props.build_id || '');
    const build = started && started.props.build_id ? started.props.build_id : [...builds.entries()].sort((a, b) => b[1] - a[1])[0][0];
    let active = 0;
    let firstCreated = Infinity;
    const levels = new Set();
    for (const e of events) {
      if (Number.isFinite(e.props.session_time_s)) active = Math.max(active, e.props.session_time_s);
      if (Number.isFinite(e.createdAt)) firstCreated = Math.min(firstCreated, e.createdAt);
      if (e.props.level_id) levels.add(e.props.level_id);
    }
    const seq = events.map((e) => e.props.event_seq).filter(Number.isFinite);
    let seqGaps = 0;
    if (seq.length === events.length && seq.length) {
      const sorted = seq.slice().sort((a, b) => a - b);
      seqGaps = sorted[sorted.length - 1] - sorted.length;
    }
    return {
      id,
      build,
      alias: (started || events[0]).alias,
      // From builds that time each scheme, session_ended names the one used most (by active
      // time); session_started only knows the scheme at launch, before any input.
      controlScheme: (ended && ended.props.control_scheme) || (started ? started.props.control_scheme || '' : ''),
      controlSchemeSource: ended && ended.props.control_scheme ? 'time' : started && started.props.control_scheme ? 'start' : '',
      device: deviceOf(events, started),
      keyboardMouseSeconds: ended && Number.isFinite(ended.props.keyboard_mouse_s) ? ended.props.keyboard_mouse_s : null,
      gamepadSeconds: ended && Number.isFinite(ended.props.gamepad_s) ? ended.props.gamepad_s : null,
      experienceGroup: started ? started.props.experience_group || '' : '',
      endReason: ended ? ended.props.end_reason || '' : '',
      hasStart: !!started,
      hasEnd: !!ended,
      activeSeconds: active,
      startedAt: Number.isFinite(firstCreated) ? firstCreated : null,
      levels: [...levels].sort(U.naturalCompare),
      eventCount: events.length,
      seqGaps: Math.max(0, seqGaps),
      cheatEther: events.filter((e) => e.name === 'ether_balance_changed' && e.props.reason === 'cheat').length,
      included: false,
      reason: '',
    };
  }

  // Common screen proportions, by width / height; others are written as the reduced ratio.
  const ASPECTS = [
    ['4:3', 4 / 3],
    ['5:4', 5 / 4],
    ['16:10', 16 / 10],
    ['16:9', 16 / 9],
    ['21:9', 64 / 27],
    ['32:9', 32 / 9],
  ];

  function aspectRatio(w, h) {
    if (!(w > 0 && h > 0)) return '';
    const r = w / h;
    for (const [label, value] of ASPECTS) if (Math.abs(r - value) / value < 0.02) return label;
    const gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const g = gcd(w, h);
    return w / g + ':' + h / g;
  }

  /**
   * Device of a session, for the participants section: Talo's META_* props (OS, screen,
   * window mode, game version; on every event) and the hardware the game sends in
   * session_started (CPU, GPU, RAM, refresh rate; builds that send it).
   */
  function deviceOf(events, started) {
    const withMeta = events.find((e) => e.props.META_OS || e.props.META_SCREEN_WIDTH) || {};
    const m = withMeta.props || {};
    const s = started ? started.props : {};
    const w = m.META_SCREEN_WIDTH;
    const hgt = m.META_SCREEN_HEIGHT;
    return {
      os: m.META_OS || '',
      resolution: w && hgt ? w + ' × ' + hgt : '',
      aspect: aspectRatio(w, hgt),
      windowMode: m.META_WINDOW_MODE || '',
      gameVersion: m.META_GAME_VERSION || '',
      cpu: s.cpu_name || '',
      cpuCores: Number.isFinite(s.cpu_cores) ? s.cpu_cores : null,
      gpu: s.gpu_name || '',
      ramGb: Number.isFinite(s.ram_gb) ? s.ram_gb : null,
      refreshHz: Number.isFinite(s.refresh_hz) ? s.refresh_hz : null,
    };
  }

  function pairKey(e, keys) {
    return keys.map((k) => String(e.props[k] === undefined ? '' : e.props[k])).join('|');
  }

  function checkPairs(events, pairs) {
    const out = {};
    for (const pair of pairs) {
      const open = new Map();
      let incomplete = 0;
      let unmatchedEnds = 0;
      let complete = 0;
      for (const e of events) {
        if (e.name === pair.start) {
          const k = pairKey(e, pair.key);
          open.set(k, (open.get(k) || 0) + 1);
        } else if (e.name === pair.end) {
          const k = pairKey(e, pair.key);
          if (open.get(k)) {
            open.set(k, open.get(k) - 1);
            complete++;
          } else {
            unmatchedEnds++;
          }
        }
      }
      for (const n of open.values()) incomplete += n;
      out[pair.name] = { complete, incomplete, unmatchedEnds };
    }
    return out;
  }

  /** Cleans position samples in place and returns the sampling report of one session. */
  function cleanSamples(events) {
    const kept = [];
    let duplicates = 0;
    let outOfBounds = 0;
    let intervals = 0;
    let offIntervals = 0;
    const lastByLevel = new Map();
    const seen = new Set();
    for (const e of events) {
      if (e.name !== 'player_position_sample') {
        kept.push(e);
        continue;
      }
      const p = e.props;
      const coords = [p.world_x, p.world_y, p.world_z];
      if (!coords.every((c) => Number.isFinite(c) && Math.abs(c) <= COORD_LIMIT)) {
        outOfBounds++;
        continue;
      }
      const key = (p.level_id || '') + '|' + p.session_time_s;
      if (seen.has(key)) {
        duplicates++;
        continue;
      }
      seen.add(key);
      const last = lastByLevel.get(p.level_id);
      if (last !== undefined) {
        const dt = p.session_time_s - last;
        // A gap of more than 30 s is a level reload or a pause in sampling, not an interval.
        if (dt >= 0 && dt <= 30) {
          intervals++;
          if (Math.abs(dt - 5) > 1) offIntervals++;
        }
      }
      lastByLevel.set(p.level_id, p.session_time_s);
      kept.push(e);
    }
    return { kept, duplicates, outOfBounds, intervals, offIntervals };
  }

  /**
   * loaded: output of DH.loader.load. Returns the analysed dataset:
   * { sessions, included, events (included, in send order), bySession, targetBuild, builds, report }
   */
  function buildDataset(loaded, config, dictionary) {
    const filters = config.filters || {};
    const known = loaded.events.filter((e) => e.known);
    const withoutSession = known.filter((e) => !e.props.session_id).length;
    const groups = U.groupBy(known.filter((e) => e.props.session_id), (e) => e.props.session_id);
    const sessions = [];
    const ordered = new Map();
    for (const [id, events] of groups) {
      const sorted = sortSession(events);
      ordered.set(id, sorted);
      sessions.push(sessionInfo(id, sorted));
    }
    sessions.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0) || U.naturalCompare(a.id, b.id));

    const builds = U.countBy(sessions.filter((s) => s.hasStart), (s) => s.build);
    const buildEvents = new Map();
    for (const s of sessions) if (s.hasStart) buildEvents.set(s.build, (buildEvents.get(s.build) || 0) + s.eventCount);
    const targetBuild = filters.build || [...buildEvents.entries()].sort((a, b) => b[1] - a[1] || U.naturalCompare(b[0], a[0])).map((x) => x[0])[0] || '';

    for (const s of sessions) {
      if (s.build !== targetBuild) s.reason = 'other_build';
      else if (filters.require_session_started !== false && !s.hasStart) s.reason = 'no_session_started';
      else if (s.activeSeconds < (filters.min_active_s || 0)) s.reason = 'short_session';
      else if (filters.experience_group && s.experienceGroup !== filters.experience_group) s.reason = 'segment';
      else if (filters.control_scheme && s.controlScheme !== filters.control_scheme) s.reason = 'segment';
      else s.included = true;
    }

    const included = sessions.filter((s) => s.included);
    const bySession = new Map();
    const events = [];
    const sampling = { duplicates: 0, outOfBounds: 0, intervals: 0, offIntervals: 0 };
    const pairs = {};
    for (const s of included) {
      const clean = cleanSamples(ordered.get(s.id));
      for (const k of Object.keys(sampling)) sampling[k] += clean[k];
      bySession.set(s.id, clean.kept);
      for (const e of clean.kept) events.push(e);
      const sessionPairs = checkPairs(clean.kept, dictionary.pairs);
      for (const name of Object.keys(sessionPairs)) {
        const acc = (pairs[name] = pairs[name] || { complete: 0, incomplete: 0, unmatchedEnds: 0 });
        for (const k of Object.keys(acc)) acc[k] += sessionPairs[name][k];
      }
    }

    const reasons = U.countBy(sessions.filter((s) => !s.included), (s) => s.reason);
    const report = {
      rowsRead: loaded.rowsRead,
      filesMerged: loaded.filesMerged || 1,
      duplicateEvents: loaded.duplicateEvents || 0,
      knownEvents: known.length,
      unknownNames: [...loaded.unknownNames.entries()].map(([name, count]) => ({ name, count })),
      propErrors: loaded.propErrors,
      eventsWithoutSession: withoutSession,
      sessionsTotal: sessions.length,
      sessionsIncluded: included.length,
      exclusions: [...reasons.entries()].map(([reason, count]) => ({ reason, count })),
      excludedShare: DH.stats.pct(sessions.length - included.length, sessions.length),
      pairs,
      sampling,
      seqGaps: U.sum(included.map((s) => s.seqGaps)),
      cheatEther: U.sum(included.map((s) => s.cheatEther)),
      eventCounts: [...U.countBy(events, (e) => e.name).entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count })),
    };
    return { sessions, included, events, bySession, targetBuild, builds: [...builds.keys()].sort(U.naturalCompare), report };
  }

  DH.quality = { buildDataset, sortSession };
})(typeof window !== 'undefined' ? window : globalThis);
