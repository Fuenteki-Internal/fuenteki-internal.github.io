/*
 * Duskheir metrics dashboard: shared namespace and helpers.
 * Every script of the dashboard is a classic script that adds to window.DH, so the page
 * works opened straight from disk (file://), where ES modules and fetch are blocked.
 * The same files run under Node for the engine tests (tests/engine.test.js).
 */
(function (root) {
  'use strict';
  const DH = (root.DH = root.DH || {});
  DH.version = '0.1.0';

  function groupBy(items, keyOf) {
    const groups = new Map();
    for (const item of items) {
      const key = keyOf(item);
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push(item);
    }
    return groups;
  }

  function countBy(items, keyOf) {
    const counts = new Map();
    for (const item of items) {
      const key = keyOf(item);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }

  function sum(values) {
    let total = 0;
    for (const v of values) total += v;
    return total;
  }

  function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
  }

  function round(value, digits) {
    if (value === null || value === undefined || !Number.isFinite(value)) return value;
    const f = Math.pow(10, digits === undefined ? 1 : digits);
    return Math.round(value * f) / f;
  }

  /** Natural order for ids such as level_02, L3E10, PC_04. */
  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  }

  function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  /** Recursively copies the keys of override onto base (arrays and scalars replace). */
  function deepMerge(base, override) {
    if (override === null || override === undefined) return base;
    if (typeof base !== 'object' || base === null || Array.isArray(base)) return override;
    const out = Object.assign({}, base);
    for (const key of Object.keys(override)) {
      const b = base[key];
      const o = override[key];
      out[key] = b && typeof b === 'object' && !Array.isArray(b) && o && typeof o === 'object' && !Array.isArray(o)
        ? deepMerge(b, o)
        : o;
    }
    return out;
  }

  DH.util = { groupBy, countBy, sum, clamp, round, naturalCompare, deepClone, deepMerge };
})(typeof window !== 'undefined' ? window : globalThis);
