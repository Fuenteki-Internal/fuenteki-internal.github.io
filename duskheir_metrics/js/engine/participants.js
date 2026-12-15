/*
 * Participants and their equipment. Describes the sample: it is not a design KPI and never
 * enters an indicator. Each dimension counts the included sessions by one characteristic:
 *  - control scheme (the one with the most active play time, see quality.js) and minutes
 *    played with each scheme;
 *  - experience group (set by the moderator);
 *  - OS, screen resolution and aspect ratio, window mode and game version, which Talo adds
 *    to every event (META_*);
 *  - CPU, cores, GPU, RAM and refresh rate, which the game sends in session_started from the
 *    build that records them.
 * A dimension without values in any session is reported as unavailable.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  // RAM ranges in GB, upper bound included.
  const RAM_RANGES = [
    ['le8', 0, 8],
    ['le16', 8, 16],
    ['le32', 16, 32],
    ['gt32', 32, Infinity],
  ];

  function ramRange(gb) {
    if (!Number.isFinite(gb) || gb <= 0) return '';
    // Reported memory is a little under the installed size (16 GB shows as 15.9).
    const g = Math.round(gb);
    const r = RAM_RANGES.find(([, lo, hi]) => g > lo && g <= hi);
    return r ? r[0] : '';
  }

  const DIMENSIONS = [
    { key: 'controlScheme', get: (s) => s.controlScheme, group: 'play' },
    { key: 'experienceGroup', get: (s) => s.experienceGroup, group: 'play' },
    { key: 'os', get: (s) => s.device.os, group: 'screen' },
    { key: 'resolution', get: (s) => s.device.resolution, group: 'screen' },
    { key: 'aspect', get: (s) => s.device.aspect, group: 'screen' },
    { key: 'windowMode', get: (s) => s.device.windowMode, group: 'screen' },
    { key: 'gameVersion', get: (s) => s.device.gameVersion, group: 'screen' },
    { key: 'cpu', get: (s) => s.device.cpu, group: 'hardware' },
    { key: 'cpuCores', get: (s) => (s.device.cpuCores ? String(s.device.cpuCores) : ''), group: 'hardware', numeric: true },
    { key: 'gpu', get: (s) => s.device.gpu, group: 'hardware' },
    { key: 'ram', get: (s) => ramRange(s.device.ramGb), group: 'hardware', order: RAM_RANGES.map((r) => r[0]) },
    { key: 'refreshHz', get: (s) => (s.device.refreshHz ? String(s.device.refreshHz) : ''), group: 'hardware', numeric: true },
  ];

  /**
   * Minutes of active play with each control scheme, over the sessions whose session_ended
   * times them; timed is how many sessions do.
   */
  function schemeMinutes(sessions) {
    const out = { keyboard_mouse: 0, gamepad: 0, timed: 0 };
    for (const s of sessions) {
      if (s.keyboardMouseSeconds === null && s.gamepadSeconds === null) continue;
      out.timed++;
      out.keyboard_mouse += (s.keyboardMouseSeconds || 0) / 60;
      out.gamepad += (s.gamepadSeconds || 0) / 60;
    }
    return out;
  }

  /**
   * sessions: included sessions. Returns { n, minutes, dims: [{ key, group, values:
   * [{ value, count, share }], known, available }] }, values by count (numeric and ranged
   * dimensions in their own order).
   */
  function summarize(sessions) {
    const n = sessions.length;
    const dims = DIMENSIONS.map((d) => {
      const counts = new Map();
      let known = 0;
      for (const s of sessions) {
        const v = d.get(s) || '';
        if (!v) continue;
        known++;
        counts.set(v, (counts.get(v) || 0) + 1);
      }
      let values = [...counts.entries()].map(([value, count]) => ({ value, count, share: n ? (count / n) * 100 : null }));
      if (d.order) values.sort((a, b) => d.order.indexOf(a.value) - d.order.indexOf(b.value));
      else if (d.numeric) values.sort((a, b) => Number(a.value) - Number(b.value));
      else values.sort((a, b) => b.count - a.count || DH.util.naturalCompare(a.value, b.value));
      return { key: d.key, group: d.group, values, known, available: known > 0 };
    });
    return { n, minutes: schemeMinutes(sessions), dims };
  }

  DH.participants = { summarize, schemeMinutes };
})(typeof window !== 'undefined' ? window : globalThis);
