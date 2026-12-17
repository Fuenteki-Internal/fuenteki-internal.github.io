/*
 * Default analysis configuration. Values follow the GDD "Metrics" chapter (Beta 2): expected
 * ranges, alarm thresholds and the side of each range that requires action. The Admin panel
 * edits a copy stored in the browser; "Restore defaults" returns to this file.
 *
 * policy.below / policy.above: status of a value outside the range on that side.
 *   'alarm'  the GDD reading asks for a design change (shown in red)
 *   'notice' the deviation is acceptable or expected (shown in light blue)
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  DH.defaultConfig = {
    version: 1,
    filters: {
      build: '',
      min_active_s: 200,
      require_session_started: true,
      experience_group: '',
      control_scheme: '',
    },
    sample: { min_players: 5 },
    grid: { cell_m: 5 },
    kpis: {
      C01: {
        expected: { min: 15, max: 35 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { too_easy_share: 85, many_deaths_count: 5, many_deaths_share: 60, min_second_attempts: 3 },
      },
      C02: {
        expected: { min: 15, max: 45 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { slow_win_s: 90, slow_win_share: 25, immune_share: 30, min_hits: 10 },
      },
      C03: {
        expected: { min: 35, max: 65 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { low_health_pct: 10, low_health_share: 25, dominant_share: 50, min_hits_taken: 5 },
      },
      C04: {
        expected: { min: 3, max: 10 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { unread_rate: 5, min_windows: 20, never_share: 50 },
      },
      C05: {
        expected: { min: 200, max: 1000 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { only_gates_share: 50 },
      },
      C06: {
        expected: { min: 1, max: 3 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { never_share: 40 },
      },
      E01: {
        expected: { min: 10, max: 30 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { none_share: 40, obvious_share: 90 },
      },
      E02: {
        expected: { min: 30, max: 60 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { low_coverage_pct: 20, low_share: 25, hot_cell_share: 10 },
      },
      PL01: {
        expected: { min: 100, max: 300 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { abandoned_share: 25, over_ratio_pct: 500, over_share: 25 },
      },
      PL02: {
        expected: { min: 0, max: 2 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { many_count: 5, many_share: 25, cluster_share: 30, min_events: 5 },
      },
      P01: {
        expected: { min: 240, max: 360 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { late_s: 600, late_share: 25 },
      },
      P02: {
        expected: { min: 1, max: 1 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { never_share: 50 },
      },
      P03: {
        expected: { min: 0, max: 1 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { never_share: 25 },
      },
      P04: {
        expected: { min: 0, max: 30 },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { hoard_share: 30, never_afforded_share: 30 },
      },
      P05: {
        expected: { min: 40, max: 60 },
        policy: { below: 'alarm', above: 'notice' },
        alarms: { min_visits: 2, browse_share: 30 },
      },
      // P06 has one expected range per level, in minutes of active time, instead of a single
      // range. The KPI value is the share of levels whose median falls inside its own range.
      P06: {
        levels: {
          level_01: { min: 7, max: 15 },
          level_02: { min: 10, max: 22 },
          level_03: { min: 15, max: 30 },
          level_04: { min: 5, max: 10 },
          level_05: { min: 7, max: 15 },
        },
        policy: { below: 'notice', above: 'alarm' },
        alarms: { slow_factor: 1, slow_share: 25 },
      },
    },
    references: {
      dusk_unlock_level: 'level_03',
      economy_check_level: 'level_03',
      cheapest_upgrade_cost: 60,
      levels: {
        level_01: { required_skill_gates: 0, walkable_cells: null, secret_ids: ['SW_01', 'SW_02', 'SW_03', 'SW_04', 'SW_05'] },
        level_02: { required_skill_gates: 5, walkable_cells: null, secret_ids: ['SW_01', 'SW_02', 'SW_03'] },
        level_03: { required_skill_gates: 6, walkable_cells: null, secret_ids: ['SW_01', 'SW_02', 'SW_03', 'SW_04', 'SW_05', 'SW_06', 'SW_07'] },
        level_04: { required_skill_gates: 1, walkable_cells: null, secret_ids: ['SW_01', 'SW_02', 'SW_03', 'SW_04'] },
        level_05: { required_skill_gates: 0, walkable_cells: null, secret_ids: ['SW_01', 'SW_02', 'SW_03', 'SW_04', 'SW_05'] },
      },
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
