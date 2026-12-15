/*
 * Comparison of two analysed versions (for example two playtests, before and after a design
 * change), both calculated with the same configuration.
 *
 * For each KPI:
 *  - difference of the values, in the unit of the KPI (percentage points for percentages);
 *  - direction relative to the expected range: whether the second value is closer to the
 *    range than the first, further from it, or at the same distance;
 *  - a 95 % interval of the difference where the KPI allows it: Newcombe's interval for
 *    proportions with numerator and denominator, and a bootstrap interval for medians.
 *    When the interval excludes 0 the difference is reported as distinguishable from sampling
 *    variation. Attempts of one player are not independent observations, so these intervals
 *    understate the uncertainty when few players contribute many attempts.
 * For the alarms: which rules hold only in the second version (new) and which only in the
 * first (resolved).
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const S = DH.stats;

  const PROPORTIONS = new Set(['C01', 'C04', 'E01', 'P04', 'P05']);
  const MEDIANS = new Set(['C02', 'C03', 'PL01', 'P01']);

  function distanceToRange(value, range) {
    if (value === null || value === undefined || !range) return null;
    if (range.min !== null && range.min !== undefined && value < range.min) return range.min - value;
    if (range.max !== null && range.max !== undefined && value > range.max) return value - range.max;
    return 0;
  }

  function trend(a, b, range) {
    const da = distanceToRange(a, range);
    const db = distanceToRange(b, range);
    if (da === null || db === null) return 'none';
    const eps = 1e-9;
    if (Math.abs(da - db) < eps) return da === 0 ? 'stays_in' : 'same';
    return db < da ? 'closer' : 'further';
  }

  function interval(id, ra, rb) {
    if (PROPORTIONS.has(id) && ra.denominator && rb.denominator && ra.numerator !== null && rb.numerator !== null) {
      // P05 can exceed 100 % (several purchases in one visit); the test is bounded to k <= n.
      return Object.assign({ method: 'newcombe' }, S.newcombe(Math.min(ra.numerator, ra.denominator), ra.denominator, Math.min(rb.numerator, rb.denominator), rb.denominator));
    }
    if (MEDIANS.has(id) && ra.samples && rb.samples) {
      const ci = S.bootstrapMedianDiff(ra.samples, rb.samples);
      return ci ? Object.assign({ method: 'bootstrap' }, ci) : null;
    }
    return null;
  }

  function alarmKey(id, a) {
    return id + '|' + a.rule + '|' + (a.key || '');
  }

  /** outA, outB: results of DH.kpis.computeAll. */
  function run(outA, outB, config) {
    const minPlayers = config.sample.min_players;
    const rows = [];
    const newAlarms = [];
    const resolvedAlarms = [];
    for (const id of outA.order) {
      const ra = outA.results[id];
      const rb = outB.results[id];
      const hasBoth = ra.value !== null && ra.value !== undefined && rb.value !== null && rb.value !== undefined;
      const ci = hasBoth ? interval(id, ra, rb) : null;
      rows.push({
        id,
        unit: ra.unit,
        a: ra,
        b: rb,
        diff: hasBoth ? rb.value - ra.value : null,
        trend: trend(ra.value, rb.value, ra.range),
        statusChanged: ra.status !== rb.status,
        interval: ci,
        distinguishable: ci && Number.isFinite(ci.low) && Number.isFinite(ci.high) ? ci.low > 0 || ci.high < 0 : null,
        reliable: ra.players >= minPlayers && rb.players >= minPlayers,
      });
      const inA = new Map(ra.alarms.filter((x) => x.triggered).map((x) => [alarmKey(id, x), x]));
      const inB = new Map(rb.alarms.filter((x) => x.triggered).map((x) => [alarmKey(id, x), x]));
      for (const [k, x] of inB) if (!inA.has(k)) newAlarms.push(Object.assign({ kpi: id }, x));
      for (const [k, x] of inA) if (!inB.has(k)) resolvedAlarms.push(Object.assign({ kpi: id }, x));
    }
    return { rows, newAlarms, resolvedAlarms };
  }

  DH.compare = { run, distanceToRange, trend };
})(typeof window !== 'undefined' ? window : globalThis);
