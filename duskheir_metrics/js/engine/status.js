/*
 * Status of a KPI value against its expected range and of its alarm rules.
 *
 *   ok                 inside the expected range, no alarm triggered
 *   notice             outside the range on the side that the design accepts (shown in light blue)
 *   alarm              outside the range on the side that needs action, or an alarm rule triggered
 *   missing_reference  the KPI needs a reference value (for example the range of a level) that is empty
 *   no_data            the export has no events for the KPI
 *
 * Which side of the range is an alarm and which a notice is set per KPI (policy) in the
 * configuration, following the "above / below the range" readings of each KPI.
 *
 * A KPI with rowRanges (Time taken on level) carries one range per row. Each row is judged
 * against its own range, and the KPI takes the status and side of its worst row; its value
 * is the share of rows inside their range, so its own range is 100 %.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const RANK = { no_data: 0, missing_reference: 1, ok: 2, notice: 3, alarm: 4 };

  function side(value, range) {
    if (value === null || value === undefined || !Number.isFinite(value) || !range) return 'none';
    if (range.min !== null && range.min !== undefined && value < range.min) return 'below';
    if (range.max !== null && range.max !== undefined && value > range.max) return 'above';
    return 'in';
  }

  function fromSide(s, policy) {
    if (s === 'in') return 'ok';
    if (s === 'below') return (policy && policy.below) || 'alarm';
    if (s === 'above') return (policy && policy.above) || 'alarm';
    return 'no_data';
  }

  function worst(a, b) {
    return RANK[a] >= RANK[b] ? a : b;
  }

  /** Comparison used by alarm rules. */
  function compare(value, comparator, threshold) {
    if (value === null || value === undefined || !Number.isFinite(value)) return false;
    switch (comparator) {
      case '>':
        return value > threshold;
      case '>=':
        return value >= threshold;
      case '<':
        return value < threshold;
      case '<=':
        return value <= threshold;
      default:
        return false;
    }
  }

  /**
   * Fills status fields of a KPI result in place:
   *  result.side, result.valueStatus, result.status, result.reliable,
   *  row.side and row.status for each breakdown row, alarm.triggered and alarm.provisional.
   */
  function evaluate(result, kpiConfig, sample) {
    const range = result.rowRanges ? { min: 100, max: 100 } : kpiConfig.expected;
    const policy = kpiConfig.policy;
    const minPlayers = (sample && sample.min_players) || 1;
    result.range = range;
    result.policy = policy;
    if (result.missingReference && (result.value === null || result.value === undefined)) {
      result.side = 'none';
      result.valueStatus = 'missing_reference';
    } else {
      result.side = side(result.value, range);
      result.valueStatus = result.value === null || result.value === undefined ? 'no_data' : fromSide(result.side, policy);
    }
    for (const row of result.rows || []) {
      const rowRange = row.range || range;
      if (row.missingReference && (row.value === null || row.value === undefined)) {
        row.side = 'none';
        row.status = 'missing_reference';
      } else {
        row.side = side(row.value, rowRange);
        row.status = row.value === null || row.value === undefined ? 'no_data' : fromSide(row.side, policy);
      }
    }
    if (result.rowRanges && result.valueStatus !== 'missing_reference' && result.valueStatus !== 'no_data') {
      // Worst row first; between two rows with the same status, the one above the range.
      let worstRow = null;
      for (const row of result.rows || []) {
        if (row.side !== 'in' && row.side !== 'above' && row.side !== 'below') continue;
        if (!worstRow || RANK[row.status] > RANK[worstRow.status] || (RANK[row.status] === RANK[worstRow.status] && row.side === 'above')) worstRow = row;
      }
      if (worstRow) {
        result.side = worstRow.side;
        result.valueStatus = worstRow.status;
      }
    }
    let status = result.valueStatus;
    for (const alarm of result.alarms || []) {
      alarm.triggered = compare(alarm.value, alarm.comparator, alarm.threshold);
      alarm.provisional = alarm.n < minPlayers;
      if (alarm.triggered) {
        status = 'alarm';
        const row = (result.rows || []).find((r) => r.key === alarm.key);
        if (row) row.status = 'alarm';
      }
    }
    result.status = status;
    result.reliable = (result.players || 0) >= minPlayers;
    return result;
  }

  DH.status = { side, fromSide, worst, compare, evaluate, RANK };
})(typeof window !== 'undefined' ? window : globalThis);
