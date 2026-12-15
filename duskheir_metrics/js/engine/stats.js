/*
 * Descriptive statistics used by the KPI engine.
 * - Quantiles use linear interpolation between order statistics (type 7, the default of R,
 *   NumPy and spreadsheet PERCENTILE), so results match a spreadsheet check.
 * - Proportions carry a Wilson score interval (95 %), which stays inside [0, 1] and behaves
 *   well with the small samples of a playtest.
 * - Medians carry a percentile bootstrap interval with a fixed seed, so the same export
 *   always gives the same interval.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  function finite(values) {
    return values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  }

  function mean(values) {
    const v = finite(values);
    if (!v.length) return null;
    let total = 0;
    for (const x of v) total += x;
    return total / v.length;
  }

  function quantile(values, q) {
    const v = finite(values).sort((a, b) => a - b);
    if (!v.length) return null;
    const pos = (v.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return v[lo] + (v[hi] - v[lo]) * (pos - lo);
  }

  function median(values) {
    return quantile(values, 0.5);
  }

  /** Percentage a / b * 100, or null when b is 0. */
  function pct(a, b) {
    return b ? (a / b) * 100 : null;
  }

  /** Wilson score interval for successes / n, as percentages. */
  function wilson(successes, n, z) {
    if (!n) return null;
    const zz = z || 1.96;
    const p = successes / n;
    const den = 1 + (zz * zz) / n;
    const centre = (p + (zz * zz) / (2 * n)) / den;
    const half = (zz * Math.sqrt((p * (1 - p)) / n + (zz * zz) / (4 * n * n))) / den;
    return { low: Math.max(0, centre - half) * 100, high: Math.min(1, centre + half) * 100 };
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 95 % percentile bootstrap interval of the median (1000 resamples, seed 20261215). */
  function bootstrapMedian(values, iterations) {
    const v = finite(values);
    if (v.length < 2) return null;
    const rand = mulberry32(20261215);
    const reps = iterations || 1000;
    const medians = new Array(reps);
    const sample = new Array(v.length);
    for (let r = 0; r < reps; r++) {
      for (let i = 0; i < v.length; i++) sample[i] = v[Math.floor(rand() * v.length)];
      medians[r] = median(sample);
    }
    return { low: quantile(medians, 0.025), high: quantile(medians, 0.975) };
  }

  /**
   * 95 % interval of the difference of two proportions (p2 - p1), in percentage points,
   * by Newcombe's hybrid score method (method 10), built from the two Wilson intervals.
   * Unlike the Wald interval it stays valid with small samples and proportions near 0 or 1.
   */
  function newcombe(k1, n1, k2, n2) {
    if (!n1 || !n2) return null;
    const w1 = wilson(k1, n1);
    const w2 = wilson(k2, n2);
    const p1 = (k1 / n1) * 100;
    const p2 = (k2 / n2) * 100;
    const d = p2 - p1;
    return {
      diff: d,
      low: d - Math.sqrt(Math.pow(p2 - w2.low, 2) + Math.pow(w1.high - p1, 2)),
      high: d + Math.sqrt(Math.pow(w2.high - p2, 2) + Math.pow(p1 - w1.low, 2)),
    };
  }

  /** 95 % percentile bootstrap interval of median(b) - median(a), resampling each group. */
  function bootstrapMedianDiff(a, b, iterations) {
    const va = finite(a);
    const vb = finite(b);
    if (va.length < 2 || vb.length < 2) return null;
    const rand = mulberry32(20261215);
    const reps = iterations || 1000;
    const diffs = new Array(reps);
    const sa = new Array(va.length);
    const sb = new Array(vb.length);
    for (let r = 0; r < reps; r++) {
      for (let i = 0; i < va.length; i++) sa[i] = va[Math.floor(rand() * va.length)];
      for (let i = 0; i < vb.length; i++) sb[i] = vb[Math.floor(rand() * vb.length)];
      diffs[r] = median(sb) - median(sa);
    }
    return { diff: median(vb) - median(va), low: quantile(diffs, 0.025), high: quantile(diffs, 0.975) };
  }

  /** Share (%) of items that satisfy predicate, with its numerator and denominator. */
  function share(items, predicate) {
    let k = 0;
    for (const item of items) if (predicate(item)) k++;
    return { value: pct(k, items.length), k, n: items.length };
  }

  DH.stats = { mean, median, quantile, pct, wilson, newcombe, bootstrapMedian, bootstrapMedianDiff, share };
})(typeof window !== 'undefined' ? window : globalThis);
