/*
 * Lab section: every KPI with several views (distribution, breakdown by encounter, level,
 * section or player, matrices and maps), grouped in tabs by design pillar, plus the
 * alarm tab. Each KPI shows a reading in words and the editor of its
 * range and alarms. The overview of all KPIs is the Dashboard section.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;
  const V = DH.viz;

  const TABS = ['combat', 'exploration', 'platforming', 'progression', 'alarms'];
  // Tabs that are not a design pillar.
  const OWN_TABS = ['alarms'];
  const DEFAULT_TAB = 'combat';
  // KPIs whose range and alarm editor is open; kept across renders.
  const openSettings = new Set();

  function t(key, params) {
    return DH.i18n.t(key, params);
  }

  function pick(obj) {
    return DH.i18n.pick(obj);
  }

  function num(v, d) {
    return DH.i18n.number(v, d);
  }

  function fmt(unit) {
    return (v) => DH.dom.formatValue(v, unit);
  }

  const pct = fmt('%');
  const sec = fmt('s');
  const dec = (v) => num(v, 2);

  function levelName(id) {
    return id ? t('lab.level', { n: String(id).replace('level_', '').replace(/^0/, '') }) : '–';
  }

  // region Players
  let playerIndex = new Map();

  function indexPlayers(state) {
    playerIndex = new Map(state.dataset.included.map((s, i) => [s.id, i + 1]));
  }

  function playerName(id) {
    return t('lab.player', { n: playerIndex.get(id) || '?' });
  }
  // endregion

  function table(headers, rows) {
    return { headers, rows: rows.map((r) => r.map((c) => (c === null || c === undefined ? '–' : c))) };
  }

  function rowTip(label, entries) {
    return [{ value: entries[0][1], label: label + ' · ' + entries[0][0] }].concat(entries.slice(1).map(([k, v]) => ({ value: v, label: k })));
  }

  /** Encounter as shown in charts: level and its number in the level (Nivel 1 · E3). */
  function encName(id) {
    return DH.ui.roster.encounterName(id, true);
  }

  function statusRows(rows, valueOf) {
    return rows.map((r) => ({ label: r.label, sub: r.sub, value: valueOf ? valueOf(r) : r.value, status: r.status, side: r.side, tip: r.tip, interval: r.interval }));
  }

  // region Combat views
  // region Chart alternatives
  // Every chart of a KPI offers the views that suit its data (see DH.viz.views); the first one
  // is the default. A pie only appears for parts of one whole with at most DH.viz.DONUT_MAX parts.
  function kind(k) {
    return { label: t('viz.kind.' + k), title: t('viz.kind.' + k + '.title') };
  }

  /** Highest value first; rows without a value last. */
  function sortItems(items) {
    const v = (it) => (Number.isFinite(it.value) ? it.value : -Infinity);
    return items.slice().sort((a, b) => v(b) - v(a));
  }

  /** One value per level (or per series of keys) as a line across the levels, in game order. */
  function levelLine(opts) {
    const items = opts.items;
    const labels = items.map((it) => it.label);
    const pointsOf = (get) => items.map((it, i) => ({ x: i + 1, y: get(it) })).filter((p) => Number.isFinite(p.y));
    const series = opts.keys
      ? opts.keys.map((k) => ({ name: k.label, points: pointsOf((it) => (it.values.find((v) => v.key === k.key) || {}).value) }))
      : [{ name: t('viz.value'), points: pointsOf((it) => it.value) }];
    return V.lineChart({ series, markers: true, integerX: true, formatX: (v) => labels[v - 1] || '', formatY: opts.format, band: opts.band, refs: opts.refs, yDomain: opts.domain });
  }

  /**
   * Bars with their alternatives: ranking (not for levels, which keep game order), dots,
   * a line across levels, the distribution of the values (strip: its axis label) and extras.
   */
  function barViews(key, opts, more) {
    more = more || {};
    const grouped = !!opts.keys;
    const list = [{ key: 'bars', ...kind('bars'), render: () => V.barList(opts) }];
    if (!grouped && !more.levels && opts.items.length > 2) list.push({ key: 'sorted', ...kind('sorted'), render: () => V.barList(Object.assign({}, opts, { items: sortItems(opts.items) })) });
    if (more.dots !== false) list.push({ key: 'dots', ...kind(grouped ? 'dumbbell' : 'dots'), render: () => V.barList(Object.assign({}, opts, { mark: 'dot' })) });
    if (more.levels && opts.items.length > 2) list.push({ key: 'levels', ...kind('levels'), render: () => levelLine(opts) });
    if (more.strip) list.push({ key: 'strip', ...kind('strip'), render: () => V.strip({ values: opts.items.map((it) => it.value), format: opts.format, band: opts.band, refs: opts.refs, xLabel: more.strip }) });
    return V.views(key, list.concat(more.extra || []));
  }

  /** Histogram of the samples, or each sample as a dot, or the cumulative share. */
  function distViews(key, opts) {
    return V.views(key, [
      { key: 'hist', ...kind('hist'), render: () => V.histogram(opts) },
      { key: 'strip', ...kind('strip'), render: () => V.strip(opts) },
      { key: 'ecdf', ...kind('ecdf'), render: () => V.ecdf(opts) },
    ]);
  }

  /** Damage by encounter and enemy type: matrix, share of each type per encounter, or totals. */
  function encounterViews(key, rows, mode) {
    const list = (row) => (mode === 'dealt' ? row.enemies : row.sources);
    const types = [...new Set(rows.flatMap((x) => list(x).map((e) => e.enemy)))].sort();
    const label = (type) => DH.ui.roster.enemyName(type);
    return V.views(key, [
      { key: 'matrix', ...kind('matrix'), render: () => encounterMatrix(rows, null, mode) },
      { key: 'share', ...kind('share'), render: () => (types.length ? V.segmented({ items: rows.map((x) => ({ label: encName(x.key), parts: Object.fromEntries(list(x).map((e) => [e.enemy, e.damage])) })), keys: types.map((ty) => ({ key: ty, label: label(ty) })) }) : null) },
      { key: 'donut', ...kind('donut'), render: () => (types.length ? V.donut({ parts: types.map((ty) => ({ label: label(ty), value: rows.reduce((a, x) => a + ((list(x).find((e) => e.enemy === ty) || {}).damage || 0), 0) })), format: (v) => num(v, 0), totalLabel: mode === 'dealt' ? t('lab.damageDealt') : t('lab.damageTaken') }) : null) },
    ]);
  }
  // endregion

  function viewsC01(r, cfg) {
    const enc = DH.ui.roster.inGameOrder(r.rows);
    const items = enc.map((x) => ({
      label: encName(x.key),
      sub: x.tier && x.tier !== 'common' ? t('lab.tier.' + x.tier) : null,
      value: x.value,
      status: x.status,
      side: x.side,
      tip: rowTip(encName(x.key), [[t('lab.c01.first'), pct(x.value)], [t('lab.attempts'), num(x.attempts, 0)], [t('lab.deaths'), num(x.deaths, 0)], [t('lab.c01.second'), pct(x.secondRate)], [t('col.players'), num(x.players, 0)]]),
    }));
    const curve = r.extra.byAttempt || [];
    const deaths = enc.filter((x) => x.deaths > 0);
    return [
      V.block(t('lab.c01.byEncounter'), t('lab.c01.byEncounter.cap'), barViews('lab.c01.byEncounter', { items, format: pct, band: r.range }), table([t('lab.encounter'), t('lab.c01.first'), t('lab.attemptsFirst'), t('lab.c01.second'), t('lab.deaths')], enc.map((x) => [encName(x.key), pct(x.value), x.n, pct(x.secondRate), x.deaths]))),
      V.block(
        t('lab.c01.curve'),
        t('lab.c01.curve.cap'),
        V.views('lab.c01.curve', [{ key: 'line', ...kind('line'), render: () => V.lineChart({ series: [{ name: t('lab.c01.rate'), points: curve.map((p) => ({ x: p.attempt, y: p.rate })) }], markers: true, integerX: true, formatY: pct, formatX: (v) => num(v, 0), xLabel: t('lab.attemptNumber'), band: r.range, yDomain: [0, Math.max(40, ...curve.map((p) => p.rate || 0))] }) }, { key: 'bars', ...kind('bars'), render: () => V.barList({ items: curve.map((p) => ({ label: t('lab.attemptN', { n: p.attempt }), sub: 'n = ' + p.n, value: p.rate, interval: p.interval })), format: pct, band: r.range, domain: [0, Math.max(40, ...curve.map((p) => (p.interval ? p.interval.high : p.rate) || 0))] }) }]),
        table([t('lab.attemptNumber'), t('lab.attempts'), t('lab.deaths'), t('lab.c01.rate'), t('lab.interval95')], curve.map((p) => [p.attempt, p.n, p.deaths, pct(p.rate), p.interval ? pct(p.interval.low) + ' – ' + pct(p.interval.high) : null]))
      ),
      V.block(
        t('lab.c01.enemyHp'),
        t('lab.c01.enemyHp.cap'),
        deaths.length ? barViews('lab.c01.enemyHp', { items: deaths.map((x) => ({ label: encName(x.key), sub: t('lab.deaths') + ': ' + x.deaths, value: x.enemiesHpOnDeath })), format: pct, domain: [0, 100] }) : h('p', { class: 'muted' }, t('lab.noDeaths')),
        table([t('lab.encounter'), t('lab.deaths'), t('lab.c01.enemyHp')], deaths.map((x) => [encName(x.key), x.deaths, pct(x.enemiesHpOnDeath)]))
      ),
    ];
  }

  function encounterMatrix(rows, encounters, mode) {
    const types = [...new Set(rows.flatMap((x) => (mode === 'dealt' ? x.enemies.map((e) => e.enemy) : x.sources.map((e) => e.enemy))))].sort();
    if (!types.length) return h('p', { class: 'muted' }, t('viz.noData'));
    const get = (row, type) => (mode === 'dealt' ? row.enemies : row.sources).find((e) => e.enemy === type);
    let max = 0;
    for (const row of rows) for (const ty of types) {
      const e = get(row, ty);
      if (e) max = Math.max(max, mode === 'dealt' ? e.damage : e.share);
    }
    return V.matrix({
      rows: rows.map((x) => encName(x.key)),
      cols: types.map((ty) => DH.ui.roster.enemyName(ty)),
      max,
      legendLabel: mode === 'dealt' ? t('lab.damageDealt') : t('lab.damageShare'),
      format: mode === 'dealt' ? (v) => num(v, 0) : pct,
      cell: (ri, ci) => {
        const e = get(rows[ri], types[ci]);
        if (!e) return null;
        if (mode === 'dealt') {
          return { value: e.damage, tip: [{ value: num(e.damage, 0), label: t('lab.damageDealt') + ' · ' + encName(rows[ri].key) + ' · ' + DH.ui.roster.enemyName(types[ci]) }, { value: num(e.hits, 0), label: t('lab.hits') }, { value: pct(e.immuneShare), label: t('lab.immuneShare') }] };
        }
        return { value: e.share, tip: [{ value: pct(e.share), label: t('lab.damageShare') + ' · ' + encName(rows[ri].key) + ' · ' + DH.ui.roster.enemyName(types[ci]) }, { value: num(e.damage, 0), label: t('lab.damageTaken') }, { value: num(e.hits, 0), label: t('lab.hits') }] };
      },
    });
  }

  function viewsC02(r, cfg) {
    const enc = DH.ui.roster.inGameOrder(r.rows);
    const withEnemies = enc.filter((x) => x.enemies.length);
    return [
      V.block(t('lab.c02.hist'), t('lab.c02.hist.cap'), distViews('lab.c02.hist', { values: r.samples || [], format: sec, band: r.range, refs: [{ label: t('lab.ref.slowWin'), value: cfg.alarms.slow_win_s }], xLabel: t('lab.durationS') }), table([t('lab.encounter'), t('lab.median'), t('lab.mean'), t('lab.victories'), t('lab.slowShare')], enc.map((x) => [encName(x.key), sec(x.value), sec(x.mean), x.n, pct(x.slowShare)]))),
      V.block(t('lab.c02.byEncounter'), t('lab.c02.byEncounter.cap'), barViews('lab.c02.byEncounter', { items: enc.map((x) => ({ label: encName(x.key), sub: t('lab.victories') + ': ' + x.n, value: x.value, status: x.status, side: x.side, tip: rowTip(encName(x.key), [[t('lab.median'), sec(x.value)], [t('lab.mean'), sec(x.mean)], [t('lab.victories'), num(x.n, 0)], [t('lab.slowShare'), pct(x.slowShare)]]) })), format: sec, band: r.range })),
      V.block(
        t('lab.c02.matrix'),
        t('lab.c02.matrix.cap'),
        encounterViews('lab.c02.matrix', withEnemies, 'dealt'),
        table([t('lab.encounter'), t('lab.enemyType'), t('lab.hits'), t('lab.damageDealt'), t('lab.immuneShare')], withEnemies.flatMap((x) => x.enemies.map((e) => [encName(x.key), DH.ui.roster.enemyName(e.enemy), e.hits, num(e.damage, 0), pct(e.immuneShare)])))
      ),
    ];
  }

  function viewsC03(r, cfg) {
    const enc = DH.ui.roster.inGameOrder(r.rows);
    const withSources = enc.filter((x) => x.sources.length);
    return [
      V.block(t('lab.c03.hist'), t('lab.c03.hist.cap'), distViews('lab.c03.hist', { values: r.samples || [], format: pct, band: r.range, refs: [{ label: t('lab.ref.lowHealth'), value: cfg.alarms.low_health_pct }], xLabel: t('lab.healthLeft') })),
      V.block(t('lab.c03.byEncounter'), t('lab.c03.byEncounter.cap'), barViews('lab.c03.byEncounter', { items: enc.map((x) => ({ label: encName(x.key), sub: t('lab.victories') + ': ' + x.n, value: x.value, status: x.status, side: x.side, tip: rowTip(encName(x.key), [[t('lab.median'), pct(x.value)], [t('lab.victories'), num(x.n, 0)], [t('lab.lowHealthShare'), pct(x.lowHealthShare)]]) })), format: pct, band: r.range, domain: [0, 100] }), table([t('lab.encounter'), t('lab.median'), t('lab.victories'), t('lab.lowHealthShare')], enc.map((x) => [encName(x.key), pct(x.value), x.n, pct(x.lowHealthShare)]))),
      V.block(t('lab.c03.matrix'), t('lab.c03.matrix.cap'), encounterViews('lab.c03.matrix', withSources, 'taken'), table([t('lab.encounter'), t('lab.enemyType'), t('lab.hits'), t('lab.damageTaken'), t('lab.damageShare')], withSources.flatMap((x) => x.sources.map((e) => [encName(x.key), DH.ui.roster.enemyName(e.enemy), e.hits, num(e.damage, 0), pct(e.share)])))),
    ];
  }

  /** Enemy type or trap of a dodge window, by its name in the game. */
  function sourceName(id) {
    return id === 'ActiveSpikeTrap' ? t('lab.c04.spikeTraps') : DH.ui.roster.enemyName(id);
  }

  function viewsC04(r, cfg) {
    const moments = (r.extra && r.extra.moments) || null;
    const ci = (x) => (x.interval ? pct(x.interval.low) + ' – ' + pct(x.interval.high) : null);
    // Window counts go under the chart, so that the bars only carry their name.
    const counts = h(
      'p',
      { class: 'viz-counts' },
      h('strong', null, t('lab.windows') + ': '),
      r.rows.map((x) => sourceName(x.key) + ' ' + num(x.n, 0)).join(' · ')
    );
    return [
      V.block(
        t('lab.c04.byEnemy'),
        t('lab.c04.byEnemy.cap'),
        [
          barViews('lab.c04.byEnemy', { items: r.rows.map((x) => ({ label: sourceName(x.key), value: x.value, status: x.status, side: x.side, interval: x.interval, tip: rowTip(sourceName(x.key), [[t('lab.c04.rate'), pct(x.value)], [t('lab.windows'), num(x.n, 0)], [t('lab.perfect'), num(x.perfect, 0)], [t('lab.interval95'), ci(x) || '–']]) })), format: pct, band: r.range, refs: [{ label: t('lab.ref.unread'), value: cfg.alarms.unread_rate }] }),
          counts,
        ],
        table([t('lab.enemyType'), t('lab.windows'), t('lab.perfect'), t('lab.c04.rate'), t('lab.interval95')], r.rows.map((x) => [sourceName(x.key), x.n, x.perfect, pct(x.value), ci(x)]))
      ),
      V.block(
        t('lab.c04.total'),
        t('lab.c04.total.cap'),
        V.views('lab.c04.total', [
          {
            key: 'stats',
            ...kind('stats'),
            render: () =>
              h(
                'div',
                { class: 'stat-row' },
                V.stat(t('lab.c04.rate'), pct(r.value), r.interval ? t('lab.interval95') + ': ' + pct(r.interval.low) + ' – ' + pct(r.interval.high) : null),
                V.stat(t('lab.windows'), num(r.denominator, 0)),
                V.stat(t('lab.perfect'), num(r.numerator, 0)),
                moments ? V.stat(t('lab.c04.momentRate'), pct(moments.rate), t('lab.c04.moments', { n: num(moments.n, 0) })) : null,
                moments ? V.stat(t('lab.c04.shared'), pct(moments.sharedShare)) : null
              ),
          },
          { key: 'donut', ...kind('donut'), render: () => V.donut({ parts: [{ label: t('lab.perfect'), value: r.numerator }, { label: t('lab.c04.notPerfect'), value: r.denominator - r.numerator }], totalLabel: t('lab.windows') }) },
        ])
      ),
    ];
  }

  // region Level maps (js/config/level_maps.js, generated in Godot)
  function levelMap(level) {
    return (DH.levelMaps && DH.levelMaps.levels && DH.levelMaps.levels[level]) || null;
  }

  function markerKinds() {
    return ['secret', 'section', 'checkpoint'].map((k) => ({ key: k, label: t('lab.marker.' + k) }));
  }

  function mapMarkers(level, kinds) {
    const map = levelMap(level);
    return map ? map.markers.filter((m) => kinds.includes(m.kind)) : [];
  }

  function mapNote(level) {
    return levelMap(level) ? null : h('p', { class: 'muted small' }, t('lab.noCapture'));
  }
  // endregion

  function levelRows(r) {
    return r.rows.map((x) => Object.assign({}, x, { label: levelName(x.key) }));
  }

  function viewsC05(r, cfg) {
    const rows = levelRows(r);
    const applicable = rows.filter((x) => !x.notApplicable);
    return [
      V.block(t('lab.c05.byLevel'), t('lab.c05.byLevel.cap'), barViews('lab.c05.byLevel', { items: applicable.map((x) => ({ label: x.label, sub: t('lab.gates') + ': ' + x.required, value: x.value, status: x.status, side: x.side, tip: rowTip(x.label, [[t('lab.c05.ratio'), pct(x.value)], [t('lab.meanSkills'), dec(x.meanSkills)], [t('lab.gates'), num(x.required, 0)], [t('col.players'), num(x.players, 0)]]) })), format: pct, band: r.range }, { levels: true }), table([t('col.level'), t('lab.gates'), t('lab.meanSkills'), t('lab.c05.ratio'), t('lab.onlyGates')], rows.map((x) => [x.label, x.required || 0, dec(x.meanSkills), x.notApplicable ? t('lab.notApplicable') : pct(x.value), pct(x.onlyGatesShare)]))),
      V.block(t('lab.c05.onlyGates'), t('lab.c05.onlyGates.cap'), barViews('lab.c05.onlyGates', { items: applicable.map((x) => ({ label: x.label, value: x.onlyGatesShare })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.only_gates_share }] }, { levels: true })),
    ];
  }

  function viewsC06(r, cfg) {
    const rows = levelRows(r);
    const applicable = rows.filter((x) => !x.notApplicable);
    return [
      V.block(t('lab.c06.byLevel'), t('lab.c06.byLevel.cap', { level: levelName(DH.app.state.config.references.dusk_unlock_level) }), barViews('lab.c06.byLevel', { items: applicable.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, value: x.value, status: x.status, side: x.side })), format: dec, band: r.range }, { levels: true }), table([t('col.level'), t('lab.activations'), t('col.players'), t('lab.perPlayer'), t('lab.neverShare')], rows.map((x) => [x.label, x.notApplicable ? t('lab.notApplicable') : x.n, x.players, x.notApplicable ? null : dec(x.value), pct(x.neverShare)]))),
      V.block(t('lab.c06.never'), t('lab.c06.never.cap'), barViews('lab.c06.never', { items: applicable.map((x) => ({ label: x.label, value: x.neverShare })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.never_share }] }, { levels: true })),
    ];
  }
  // endregion

  // region Exploration views
  function viewsE01(r, cfg) {
    const rows = levelRows(r);
    const secrets = [...new Set(rows.flatMap((x) => x.secrets.map((s) => s.secret)))].sort(DH.util.naturalCompare);
    return [
      V.block(t('lab.e01.byLevel'), t('lab.e01.byLevel.cap'), barViews('lab.e01.byLevel', { items: rows.map((x) => ({ label: x.label, sub: t('lab.secretsInLevel') + ': ' + num(x.secretsInLevel, 0), value: x.value, status: x.status, side: x.side, tip: rowTip(x.label, [[t('lab.e01.rate'), pct(x.value)], [t('lab.secretsInLevel'), num(x.secretsInLevel, 0)], [t('col.players'), num(x.players, 0)], [t('lab.noneShare'), pct(x.noneShare)]]) })), format: pct, band: r.range, domain: [0, 100] }, { levels: true }), table([t('col.level'), t('lab.secretsInLevel'), t('col.players'), t('lab.e01.rate'), t('lab.noneShare')], rows.map((x) => [x.label, x.secretsInLevel, x.players, pct(x.value), pct(x.noneShare)]))),
      V.block(
        t('lab.e01.matrix'),
        t('lab.e01.matrix.cap'),
        V.views('lab.e01.matrix', [{ key: 'matrix', ...kind('matrix'), render: () => V.matrix({
          rows: rows.map((x) => x.label),
          cols: secrets,
          max: 100,
          steps: V.steps.discovery,
          legendLabel: t('lab.playersWhoFound'),
          format: pct,
          cell: (ri, ci) => {
            const s = rows[ri].secrets.find((y) => y.secret === secrets[ci]);
            return s ? { value: s.share, tip: [{ value: pct(s.share), label: rows[ri].label + ' · ' + s.secret }, { value: num(s.players, 0), label: t('lab.playersWhoFound') }] } : null;
          },
        }) }, { key: 'sorted', ...kind('sorted'), render: () => V.barList({ items: sortItems(rows.flatMap((x) => x.secrets.map((y) => ({ label: y.secret, sub: x.label + ' · ' + t('lab.playersWhoFound') + ': ' + y.players, value: y.share })))), format: pct, domain: [0, 100] }) }]),
        table([t('col.level'), t('lab.secret'), t('lab.playersWhoFound'), t('lab.share')], rows.flatMap((x) => x.secrets.map((s) => [x.label, s.secret, s.players, pct(s.share)])))
      ),
      V.block(t('lab.e01.maps'), t('lab.e01.maps.cap'), [
        V.mapToggle(),
        V.mapLegend({ markerKinds: [{ key: 'secret', label: t('lab.marker.secret') }], markerSteps: V.steps.discovery, markerLegendLabel: t('lab.playersWhoFound'), markerFormat: pct }),
        h(
          'div',
          { class: 'multiples' },
          rows
            .filter((x) => levelMap(x.key))
            .map((x) => {
              const found = new Map(x.secrets.map((s) => [s.secret, s]));
              const markers = mapMarkers(x.key, ['secret']).map((m) => {
                const s = found.get(m.id);
                return Object.assign({}, m, {
                  value: s ? s.share : null,
                  tip: [{ value: m.id, label: s ? t('lab.playersWhoFound') + ': ' + pct(s.share) + ' (' + s.players + ')' : t('lab.secretNoData') }],
                });
              });
              return h('div', { class: 'small-multiple' }, h('h4', null, x.label), V.cellMap({ map: levelMap(x.key), markers, markerKinds: markerKinds(), markerFormat: pct, markerSteps: V.steps.discovery, markerLegendLabel: t('lab.playersWhoFound'), cellM: DH.app.state.config.grid.cell_m, label: x.label, legends: false }));
            })
        ),
        rows.some((x) => levelMap(x.key)) ? null : h('p', { class: 'muted' }, t('lab.noCapture')),
      ]),
    ];
  }

  function viewsE02(r, cfg) {
    const rows = levelRows(r);
    const heat = r.extra.heat || {};
    const maps = rows.map((x) =>
      h(
        'div',
        { class: 'small-multiple' },
        h('h4', null, x.label),
        V.cellMap({ cells: heat[x.key] ? heat[x.key].cells : [], cellM: DH.app.state.config.grid.cell_m, legendLabel: t('lab.presence'), label: x.label, map: levelMap(x.key), markers: mapMarkers(x.key, ['checkpoint']), markerKinds: markerKinds(), legends: false }),
        mapNote(x.key)
      )
    );
    return [
      V.block(t('lab.e02.byLevel'), r.extra.proxy ? t('lab.e02.byLevel.proxy') : t('lab.e02.byLevel.cap'), barViews('lab.e02.byLevel', { items: rows.map((x) => ({ label: x.label, sub: t('lab.cells') + ': ' + num(x.walkableCells, 0), value: x.value, status: x.status, side: x.side, tip: rowTip(x.label, [[t('lab.e02.coverage'), pct(x.value)], [t('lab.lowShare'), pct(x.lowShare)], [t('lab.hotCell'), x.hotCell ? x.hotCell + ' (' + pct(x.hotShare) + ')' : '–']]) })), format: pct, band: r.range, domain: [0, 100], refs: [{ label: t('lab.ref.lowCoverage'), value: cfg.alarms.low_coverage_pct }] }, { levels: true }), table([t('col.level'), t('lab.cells'), t('lab.e02.coverage'), t('lab.lowShare'), t('lab.hotCell')], rows.map((x) => [x.label, x.walkableCells, pct(x.value), pct(x.lowShare), x.hotCell ? x.hotCell + ' (' + pct(x.hotShare) + ')' : null]))),
      V.block(t('lab.e02.maps'), t('lab.e02.maps.cap', { m: DH.app.state.config.grid.cell_m }), [V.mapToggle(), V.mapLegend({ markerKinds: [{ key: 'checkpoint', label: t('lab.marker.checkpoint') }], heatLabel: t('lab.presence') }), h('div', { class: 'multiples' }, maps)]),
    ];
  }
  // endregion

  // region Platforming views
  const OUTCOMES = ['completed', 'fall', 'trap', 'enemy', 'abandoned'];

  function viewsPL01(r, cfg) {
    const rows = r.rows.map((x) => Object.assign({}, x, { label: levelName(x.level) + ' · ' + x.key.replace(/^level_\d+_/, '').replace(/_/g, ' ') }));
    return [
      V.block(t('lab.pl01.bySection'), t('lab.pl01.bySection.cap'), barViews('lab.pl01.bySection', { items: rows.map((x) => ({ label: x.label, sub: t('lab.expectedJumps') + ': ' + num(x.expectedJumps, 0), value: x.value, status: x.status, side: x.side, tip: rowTip(x.key, [[t('lab.pl01.ratio'), pct(x.value)], [t('lab.completed'), num(x.n, 0)], [t('lab.abandonedShare'), pct(x.abandonedShare)], [t('lab.overShare'), pct(x.overShare)]]) })), format: pct, band: r.range, refs: [{ label: t('lab.ref.overRatio'), value: cfg.alarms.over_ratio_pct }] }), table([t('lab.section'), t('lab.expectedJumps'), t('lab.completed'), t('lab.pl01.ratio'), t('lab.abandonedShare')], rows.map((x) => [x.key, x.expectedJumps, x.n, pct(x.value), pct(x.abandonedShare)]))),
      V.block(t('lab.pl01.outcomes'), t('lab.pl01.outcomes.cap'), V.views('lab.pl01.outcomes', [{ key: 'share', ...kind('share'), render: () => V.segmented({ items: rows.map((x) => ({ label: x.label, parts: x.outcomes })), keys: OUTCOMES.map((k) => ({ key: k, label: t('outcome.' + k) })) }) }, { key: 'donut', ...kind('donut'), render: () => V.donut({ parts: OUTCOMES.map((k) => ({ label: t('outcome.' + k), value: rows.reduce((a, x) => a + (x.outcomes[k] || 0), 0) })), totalLabel: t('lab.attemptsTotal') }) }]), table([t('lab.section')].concat(OUTCOMES.map((k) => t('outcome.' + k))), rows.map((x) => [x.key].concat(OUTCOMES.map((k) => x.outcomes[k] || 0))))),
      V.block(t('lab.pl01.hist'), t('lab.pl01.hist.cap'), distViews('lab.pl01.hist', { values: r.samples || [], format: pct, band: r.range, xLabel: t('lab.pl01.ratio') })),
      sectionPhotos(rows),
    ];
  }

  /** Non-completed attempts of a section (falls, traps, enemies, abandoned). */
  function failedAttempts(row) {
    return row ? OUTCOMES.filter((k) => k !== 'completed').reduce((a, k) => a + (row.outcomes[k] || 0), 0) : 0;
  }

  /**
   * Photo of every platforming section taken with the gameplay camera of its level (generated
   * in Godot with the level maps), with its legend: level, section, expected jumps and the
   * outcome of its attempts. The mark shows the exit of the section when it is in frame.
   */
  function sectionPhotos(rows, limit) {
    const levels = (DH.levelMaps && DH.levelMaps.levels) || {};
    let shots = Object.keys(levels)
      .sort(DH.util.naturalCompare)
      .flatMap((level) => (levels[level].sections || []).map((s) => Object.assign({ level }, s)));
    if (!shots.length) return null;
    const byId = new Map(rows.map((x) => [x.key, x]));
    // With a limit, the sections with the most failed attempts, in game order.
    if (limit && shots.length > limit) {
      const keep = new Set(shots.slice().sort((a, b) => failedAttempts(byId.get(b.id)) - failedAttempts(byId.get(a.id))).slice(0, limit).map((s) => s.id));
      shots = shots.filter((s) => keep.has(s.id));
    }
    const clamp = (v) => Math.max(4, Math.min(96, v * 100));
    // The mark is shifted by its own position, so that it stays inside the frame at the edges.
    const exitStyle = (e) => 'left:' + clamp(e[0]) + '%;top:' + clamp(e[1]) + '%;transform:translate(-' + clamp(e[0]) + '%,-' + clamp(e[1]) + '%)';
    const cards = shots.map((s) => {
      const row = byId.get(s.id);
      const name = levelName(s.level) + ' · ' + s.id.replace(/^level_\d+_/, '').replace(/_/g, ' ');
      const outcomes = row ? OUTCOMES.filter((k) => row.outcomes[k]).map((k) => t('outcome.' + k) + ' ' + num(row.outcomes[k], 0)) : [];
      return h(
        'div',
        { class: 'small-multiple section-photo' },
        DH.lightbox.mark(
          h(
            'div',
            { class: 'section-shot' },
            h('img', { src: s.image, alt: name }),
            s.exit ? h('span', { class: 'section-exit', style: exitStyle(s.exit) }, t('lab.pl01.exit')) : null
          )
        ),
        h(
          'div',
          { class: 'section-legend' },
          h('h4', null, name),
          h('p', null, h('span', { class: 'section-id' }, h('code', null, s.id), ' · '), t('lab.expectedJumps') + ': ' + num(s.jumps_expected, 0)),
          h('p', { class: 'muted' }, outcomes.length ? outcomes.join(' · ') : t('lab.pl01.noAttempts'))
        )
      );
    });
    return V.block(t('lab.pl01.photos'), limit ? t('lab.pl01.photos.capTop', { n: shots.length }) : t('lab.pl01.photos.cap'), h('div', { class: 'multiples section-photos' + (limit ? ' section-photos-few' : '') }, cards));
  }

  /** A few section photos (the presentation): those with the most failed attempts. */
  function sectionPhotosBlock(state, limit) {
    const r = state.output.results.PL01;
    const rows = r.rows.map((x) => Object.assign({}, x, { label: levelName(x.level) + ' · ' + x.key.replace(/^level_\d+_/, '').replace(/_/g, ' ') }));
    return sectionPhotos(rows, limit);
  }

  function viewsPL02(r, cfg) {
    const rows = levelRows(r);
    const points = r.extra.points || {};
    const kinds = [{ key: 'fall', label: t('lab.falls') }, { key: 'trap', label: t('lab.traps') }];
    return [
      V.block(t('lab.pl02.byLevel'), t('lab.pl02.byLevel.cap'), barViews('lab.pl02.byLevel', { items: rows.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, values: [{ key: 'fall', value: x.fallsMean }, { key: 'trap', value: x.trapsMean }], tip: rowTip(x.label, [[t('lab.falls'), dec(x.fallsMean)], [t('lab.traps'), dec(x.trapsMean)], [t('lab.manyShare'), pct(x.manyShare)], [t('lab.topCell'), x.topCell ? x.topCell + ' (' + pct(x.topShare) + ')' : '–']]) })), keys: kinds, format: dec, band: r.range }, { levels: true }), table([t('col.level'), t('col.players'), t('lab.falls'), t('lab.traps'), t('lab.fallsMean'), t('lab.trapsMean'), t('lab.topCell')], rows.map((x) => [x.label, x.players, x.falls, x.traps, dec(x.fallsMean), dec(x.trapsMean), x.topCell ? x.topCell + ' (' + pct(x.topShare) + ')' : null]))),
      V.block(t('lab.pl02.maps'), t('lab.pl02.maps.cap'), [
        V.mapToggle(),
        V.mapLegend({ kinds, markerKinds: ['section', 'checkpoint'].map((k) => ({ key: k, label: t('lab.marker.' + k) })) }),
        h(
          'div',
          { class: 'multiples' },
          rows
            .filter((x) => (points[x.key] || []).length || levelMap(x.key))
            .map((x) =>
              h(
                'div',
                { class: 'small-multiple' },
                h('h4', null, x.label, ' ', h('span', { class: 'muted' }, t((points[x.key] || []).length === 1 ? 'lab.pl02.mapNote.one' : 'lab.pl02.mapNote', { n: num((points[x.key] || []).length, 0) }))),
                V.cellMap({ points: points[x.key] || [], kinds, cellM: DH.app.state.config.grid.cell_m, label: x.label, map: levelMap(x.key), markers: mapMarkers(x.key, ['section', 'checkpoint']), markerKinds: markerKinds(), legends: false }),
                mapNote(x.key)
              )
            )
        ),
      ]),
    ];
  }
  // endregion

  // region Progression views
  function viewsP01(r, cfg) {
    const rows = r.rows;
    return [
      V.block(t('lab.p01.byPlayer'), t('lab.p01.byPlayer.cap'), barViews('lab.p01.byPlayer', { items: rows.map((x) => ({ label: playerName(x.key), value: x.value, status: x.status, side: x.side, tip: rowTip(playerName(x.key), [[t('lab.p01.time'), sec(x.value)], [t('lab.dreamcatchersBefore'), num(x.dreamcatchersBefore, 0)]]) })), format: sec, band: r.range, refs: [{ label: t('lab.ref.late'), value: cfg.alarms.late_s }] }, { dots: false, strip: t('lab.p01.time') }), table([t('lab.player.col'), t('col.session'), t('lab.p01.time'), t('lab.dreamcatchersBefore')], rows.map((x) => [playerName(x.key), x.key, sec(x.value), x.dreamcatchersBefore]))),
      V.block(t('lab.p01.summary'), null, h('div', { class: 'stat-row' }, V.stat(t('lab.median'), sec(r.value), r.interval ? t('lab.interval95') + ': ' + sec(r.interval.low) + ' – ' + sec(r.interval.high) : null), V.stat(t('lab.neverOpened'), num(r.extra.neverOpened, 0)))),
    ];
  }

  function viewsP02(r, cfg) {
    const rows = levelRows(r);
    return [
      V.block(t('lab.p02.byLevel'), t('lab.p02.byLevel.cap'), barViews('lab.p02.byLevel', { items: rows.map((x) => ({ label: x.label, sub: t('lab.opens') + ': ' + x.n, value: x.value, status: x.status, side: x.side })), format: dec, band: r.range }, { levels: true }), table([t('col.level'), t('col.players'), t('lab.opens'), t('lab.perPlayer'), t('lab.neverShare')], rows.map((x) => [x.label, x.players, x.n, dec(x.value), pct(x.neverShare)]))),
      V.block(t('lab.p02.never'), t('lab.p02.never.cap'), barViews('lab.p02.never', { items: rows.map((x) => ({ label: x.label, value: x.neverShare })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.never_share }] }, { levels: true })),
    ];
  }

  function viewsP03(r, cfg) {
    return [
      V.block(t('lab.p03.byPlayer'), t('lab.p03.byPlayer.cap'), barViews('lab.p03.byPlayer', { items: r.rows.map((x) => ({ label: playerName(x.key), value: x.value, status: x.status, side: x.side })), format: (v) => num(v, 0), band: r.range, integer: true }, { dots: false, strip: t('lab.visitsAffordable'), extra: [{ key: 'donut', ...kind('donut'), render: () => V.donut({ parts: [{ label: t('lab.bought'), value: r.rows.filter((x) => x.purchased).length }, { label: t('lab.notBought'), value: r.rows.filter((x) => !x.purchased).length }], totalLabel: t('col.players') }) }] }), table([t('lab.player.col'), t('lab.visitsAffordable'), t('lab.bought')], r.rows.map((x) => [playerName(x.key), x.value, x.purchased ? t('lab.yes') : t('lab.no')]))),
    ];
  }

  function viewsP04(r, cfg) {
    const rows = levelRows(r);
    const cost = DH.app.state.config.references.cheapest_upgrade_cost;
    const ether = (v) => num(v, 0);
    const levels = rows.map((x) => x.key);
    const index = new Map(levels.map((l, i) => [l, i + 1]));
    // Balance at the end of each level reached, per player: one point per level.
    const ends = r.extra.levelEnds || {};
    const series = Object.keys(ends)
      .map((id) => ({ name: playerName(id), points: ends[id].filter((p) => index.has(p.level)).map((p) => ({ x: index.get(p.level), y: p.end })) }))
      .filter((sr) => sr.points.length);
    const iqr = (x) => (Number.isFinite(x.p25End) ? { low: x.p25End, high: x.p75End } : null);
    const byLevel = V.views('lab.p04.balance', [
      {
        key: 'bars',
        ...kind('bars'),
        render: () =>
          V.barList({
            items: rows.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, value: x.medianEnd, interval: iqr(x), tip: rowTip(x.label, [[t('lab.medianEnd'), ether(x.medianEnd)], [t('lab.iqr'), iqr(x) ? ether(x.p25End) + ' – ' + ether(x.p75End) : '–'], [t('lab.cost'), ether(x.cost)], [t('col.players'), num(x.players, 0)]]) })),
            format: ether,
            refs: [{ label: t('lab.ref.cheapest'), value: cost }],
          }),
      },
      { key: 'line', ...kind('line'), render: () => V.lineChart({ series, markers: true, integerX: true, formatX: (v) => (levels[v - 1] ? levelName(levels[v - 1]) : ''), formatY: ether, xLabel: t('lab.levelReached'), yLabel: t('lab.ether'), refs: [{ label: t('lab.ref.cheapest'), value: cost }] }) },
    ]);
    return [
      V.block(t('lab.p04.balance'), t('lab.p04.balance.cap'), byLevel, table([t('col.level'), t('col.players'), t('lab.medianEnd'), t('lab.iqr'), t('lab.cost')], rows.map((x) => [x.label, x.players, ether(x.medianEnd), iqr(x) ? ether(x.p25End) + ' – ' + ether(x.p75End) : null, ether(x.cost)]))),
      V.block(t('lab.p04.byLevel'), t('lab.p04.byLevel.cap'), barViews('lab.p04.byLevel', { items: rows.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, values: [{ key: 'hoard', value: x.value }, { key: 'starved', value: x.starvedShare }] })), keys: [{ key: 'hoard', label: t('lab.hoardShare') }, { key: 'starved', label: t('lab.starvedShare') }], format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.hoard_share }] }, { levels: true }), table([t('col.level'), t('col.players'), t('lab.hoardShare'), t('lab.starvedShare'), t('lab.medianEnd'), t('lab.cost')], rows.map((x) => [x.label, x.players, pct(x.value), pct(x.starvedShare), num(x.medianEnd, 0), num(x.cost, 0)]))),
    ];
  }

  function viewsP05(r, cfg) {
    const rows = levelRows(r);
    return [
      V.block(t('lab.p05.byLevel'), t('lab.p05.byLevel.cap'), barViews('lab.p05.byLevel', { items: rows.map((x) => ({ label: x.label, sub: t('lab.opens') + ': ' + x.n + ' · ' + t('lab.purchases') + ': ' + x.purchases, value: x.value, status: x.status, side: x.side })), format: pct, band: r.range }, { levels: true }), table([t('col.level'), t('lab.opens'), t('lab.purchases'), t('lab.p05.rate'), t('lab.browseShare')], rows.map((x) => [x.label, x.n, x.purchases, pct(x.value), pct(x.browsingShare)]))),
    ];
  }

  function viewsP06(r, cfg) {
    const rows = levelRows(r);
    const dur = DH.dom.formatDuration;
    const rangeOf = (x) => (x.range ? dur(x.range.min) + ' – ' + dur(x.range.max) : t('lab.p06.noRange'));
    const slowShare = (x) => {
      const al = r.alarms.find((a) => a.key === x.key);
      return al ? al.value : null;
    };
    // Plotted in minutes so that the axis ticks fall on whole minutes.
    const min = (v) => (Number.isFinite(v) ? v / 60 : v);
    const items = rows.map((x) => ({
      label: x.label,
      sub: x.range ? t('viz.expected') + ': ' + rangeOf(x) : t('lab.p06.noRange'),
      value: min(x.median),
      status: x.range ? x.status : null,
      side: x.range ? x.side : null,
      band: x.range ? { min: min(x.range.min), max: min(x.range.max) } : null,
      tip: rowTip(x.label, [[t('lab.median'), dur(x.median)], [t('lab.mean'), dur(x.mean)], [t('viz.expected'), rangeOf(x)], [t('lab.p06.slowShare'), pct(slowShare(x))], [t('col.players'), num(x.players, 0)]]),
    }));
    const blocks = [
      V.block(
        t('lab.p06.median'),
        t('lab.p06.median.cap'),
        barViews('lab.p06.median', { items, format: (v) => dur(v * 60) }, { levels: true }),
        table([t('col.level'), t('col.players'), t('lab.median'), t('lab.mean'), t('expected.min'), t('expected.max'), t('lab.p06.slowShare')], rows.map((x) => [x.label, x.players, dur(x.median), dur(x.mean), x.range ? dur(x.range.min) : null, x.range ? dur(x.range.max) : null, pct(slowShare(x))]))
      ),
    ];
    const judged = rows.filter((x) => x.range);
    if (judged.length) {
      blocks.push(
        V.block(
          t('lab.p06.slow'),
          t(cfg.alarms.slow_factor === 1 ? 'lab.p06.slow.cap.one' : 'lab.p06.slow.cap', { factor: num(cfg.alarms.slow_factor, 1) }),
          barViews('lab.p06.slow', { items: judged.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, value: slowShare(x) })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.slow_share }] }, { levels: true })
        )
      );
    }
    return blocks;
  }
  // endregion

  const VIEWS = { C01: viewsC01, C02: viewsC02, C03: viewsC03, C04: viewsC04, C05: viewsC05, C06: viewsC06, E01: viewsE01, E02: viewsE02, PL01: viewsPL01, PL02: viewsPL02, P01: viewsP01, P02: viewsP02, P03: viewsP03, P04: viewsP04, P05: viewsP05, P06: viewsP06 };

  // region Panels
  /** The views of one KPI, also used by the Presentation section. */
  function kpiViews(state, id) {
    indexPlayers(state);
    return VIEWS[id](state.output.results[id], state.config.kpis[id]);
  }

  function kpiPanel(state, id) {
    const r = state.output.results[id];
    const meta = DH.kpiMeta.kpis[id];
    const cfg = state.config.kpis[id];
    const minPlayers = state.config.sample.min_players;
    const [lead, text] = DH.ui.presentation.reading(r, meta);
    const summary = h(
      'div',
      { class: 'kpi-summary' },
      h(
        'header',
        { class: 'kpi-head' },
        h('div', null, h('h2', null, pick(meta.name), ' ', h('span', { class: 'kpi-code' }, id)), h('p', { class: 'lead' }, pick(meta.measures))),
        h(
          'div',
          { class: 'kpi-figure' },
          h('span', { class: 'kpi-value' }, DH.dom.formatValue(r.value, r.unit), r.unit === 'count' || r.unit === 'per_player' ? h('small', { class: 'kpi-unit' }, ' ' + DH.dom.unitLabel(r.unit)) : null),
          DH.dom.kpiStatus(r, minPlayers),
          h('span', { class: 'kpi-meta' }, t('col.expected') + ': ' + DH.dom.rangeText(r) + ' · ' + t('col.players') + ': ' + num(r.players, 0) + (r.reliable ? '' : ' *'))
        )
      ),
      h('p', { class: 'reading-box reading-' + (r.valueStatus || r.status) }, h('strong', null, lead), ' ', text)
    );
    let views;
    try {
      views = VIEWS[id](r, cfg);
    } catch (e) {
      views = [h('p', { class: 'message message-alarm' }, t('lab.viewError', { error: e.message }))];
    }
    const notes = (r.notes || []).map((n) => h('li', null, pick(DH.kpiMeta.notes[n])));
    const settings = h(
      'details',
      { class: 'kpi-settings', open: openSettings.has(id), ontoggle: (e) => (e.target.open ? openSettings.add(id) : openSettings.delete(id)) },
      h('summary', null, t('settings.title')),
      h('div', { class: 'kpi-settings-body' }, h('p', { class: 'muted small' }, t('settings.body')), DH.ui.admin.kpiSettings(state, id))
    );
    return h(
      'section',
      { class: 'card card-wide kpi-panel', id: 'kpi-' + id },
      summary,
      h('div', { class: 'kpi-tools' }, settings, DH.exporter.button(t('export.summary'), t('export.summary.title'), () => DH.exporter.png(summary, id + ' ' + pick(meta.name)))),
      h('div', { class: 'viz-grid' }, views),
      notes.length ? h('ul', { class: 'notes' }, notes) : null,
      h('details', { class: 'reading' }, h('summary', null, t('lab.reading')), h('dl', { class: 'facts' }, h('dt', null, t('thresholds.calculation')), h('dd', null, pick(meta.calculation)), h('dt', null, t('thresholds.above')), h('dd', null, pick(meta.above)), h('dt', null, t('thresholds.below')), h('dd', null, pick(meta.below))))
    );
  }

  /** Enemies of the game and composition of every encounter, before the combat indicators. */
  function rosterPanel(state) {
    return h(
      'section',
      { class: 'card card-wide kpi-panel roster-panel', id: 'kpi-roster' },
      h('header', { class: 'kpi-head' }, h('div', null, h('h2', null, t('roster.panel')), h('p', { class: 'lead' }, t('roster.panel.lead')))),
      h('div', { class: 'viz-grid' }, DH.ui.roster.rosterBlock(), DH.ui.roster.compositionBlock(state))
    );
  }

  /** One notice for the whole page when the sample is below the minimum. */
  function sampleNotice(state) {
    const min = state.config.sample.min_players;
    if (state.dataset.report.sessionsIncluded >= min) return null;
    return h('p', { class: 'message message-notice sample-notice' }, t('provisional', { n: min }) + '. ' + t('lab.provisionalNote') + ' ' + t('lab.provisionalMark'));
  }

  function alarmsTab(state) {
    const out = state.output;
    const cards = [];
    for (const id of out.order) {
      const r = out.results[id];
      const active = r.alarms.filter((a) => a.triggered);
      if (!active.length) continue;
      const meta = DH.kpiMeta.kpis[id];
      const byRule = DH.util.groupBy(active, (a) => a.rule);
      const blocks = [...byRule.entries()].map(([rule, list]) => {
        const comparator = { '>': '>', '>=': '≥', '<': '<', '<=': '≤' }[list[0].comparator];
        const shared = list.every((a) => a.threshold === list[0].threshold);
        const scope = (a) => (a.key ? String(a.key).split('|').map((k) => (/^level_\d+$/.test(k) ? levelName(k) : DH.ui.roster.idsToNames(k, true))).join(' · ') : t('lab.allPlayers'));
        return V.block(
          pick(meta.rules[rule]),
          shared ? t('lab.alarmRule', { comparator, threshold: pct(list[0].threshold) }) : t('lab.alarmRuleEach', { comparator }),
          V.barList({
            items: list.map((a) => ({ label: scope(a), sub: 'n = ' + a.n + (shared ? '' : ' · ' + t('lab.threshold') + ' ' + pct(a.threshold)) + (a.provisional ? ' · ' + t('alarms.provisional') : ''), value: a.value, status: 'alarm', side: a.comparator.startsWith('>') ? 'above' : 'below' })),
            format: pct,
            domain: [0, 100],
            refs: shared ? [{ label: t('lab.ref.alarm'), value: list[0].threshold }] : [],
          }),
          table([t('lab.scope'), t('lab.observed'), t('lab.threshold'), 'n'], list.map((a) => [scope(a), pct(a.value), comparator + ' ' + pct(a.threshold), a.n]))
        );
      });
      cards.push(h('section', { class: 'card card-wide' }, h('h2', null, pick(meta.name), ' ', h('span', { class: 'kpi-code' }, id)), h('div', { class: 'viz-grid' }, blocks)));
    }
    const cases = DH.kpiMeta.decisionCases;
    const triggered = out.decisions.filter((d) => d.triggered);
    cards.unshift(
      h(
        'section',
        { class: 'card card-wide' },
        h('h2', null, t('decisions.title')),
        triggered.length ? h('ul', { class: 'decision-list' }, triggered.map((d) => h('li', null, pick(cases.find((c) => c.id === d.id).text)))) : h('p', { class: 'muted' }, t('decisions.none')),
        h('p', { class: 'lead' }, t('alarms.body'))
      )
    );
    if (cards.length === 1) cards.push(h('section', { class: 'card card-wide' }, h('p', { class: 'muted' }, t('alarms.none'))));
    return cards;
  }

  function filterRow(state) {
    const f = state.config.filters;
    const values = (key) => [...new Set(state.dataset.sessions.filter((s) => s[key]).map((s) => s[key]))].sort();
    const sel = (label, value, options, onchange) =>
      h('label', { class: 'filter' }, h('span', null, label), h('select', { onchange: (e) => onchange(e.target.value) }, options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label))));
    const all = [{ value: '', label: t('filters.all') }];
    return h(
      'div',
      { class: 'filter-row' },
      sel(t('filters.build'), f.build || '', [{ value: '', label: t('filters.build.auto', { build: state.dataset.targetBuild || '–' }) }].concat(state.dataset.builds.map((b) => ({ value: b, label: b }))), (v) => DH.app.updateConfig((c) => (c.filters.build = v))),
      sel(t('filters.experience_group'), f.experience_group || '', all.concat(values('experienceGroup').map((v) => ({ value: v, label: v }))), (v) => DH.app.updateConfig((c) => (c.filters.experience_group = v))),
      sel(t('filters.control_scheme'), f.control_scheme || '', all.concat(values('controlScheme').map((v) => ({ value: v, label: DH.dom.segmentLabel('controlScheme', v) }))), (v) => DH.app.updateConfig((c) => (c.filters.control_scheme = v))),
      h('span', { class: 'filter-note' }, t('lab.scopeNote', { n: num(state.dataset.report.sessionsIncluded, 0), versions: state.records.map((r) => r.label || r.name).join(', ') }))
    );
  }
  // endregion


  function render(state) {
    const main = h('main', { class: 'page lab' });
    if (!state.output) {
      main.appendChild(DH.dom.card(t('nav.lab'), t('lab.noData'), h('a', { href: '#admin', class: 'button' }, t('nav.admin')), { wide: true }));
      return main;
    }
    indexPlayers(state);
    const tab = TABS.includes(state.labTab) ? state.labTab : DEFAULT_TAB;
    main.appendChild(
      h(
        'nav',
        { class: 'subtabs', role: 'tablist', 'aria-label': t('nav.lab') },
        TABS.map((k) => h('a', { href: '#lab/' + k, role: 'tab', class: 'subtab' + (k === tab ? ' active' : ''), 'aria-selected': k === tab ? 'true' : 'false' }, OWN_TABS.includes(k) ? t('lab.tab.' + k) : pick(DH.kpiMeta.pillars[k])))
      )
    );
    main.appendChild(filterRow(state));
    const notice = sampleNotice(state);
    if (notice) main.appendChild(notice);
    const grid = h('div', { class: 'grid', role: 'tabpanel' });
    let content;
    if (tab === 'alarms') content = alarmsTab(state);
    else content = DH.kpis.ORDER.filter((id) => DH.kpiMeta.kpis[id].pillar === tab).map((id) => kpiPanel(state, id));
    if (tab === 'combat' && DH.ui.roster.available()) content.unshift(rosterPanel(state));
    content.forEach((c) => grid.appendChild(c));
    main.appendChild(grid);
    if (!OWN_TABS.includes(tab)) {
      main.insertBefore(
        h(
          'nav',
          { class: 'contents' },
          tab === 'combat' && DH.ui.roster.available() ? h('a', { href: '#lab/combat/roster' }, t('roster.panel')) : null,
          DH.kpis.ORDER.filter((id) => DH.kpiMeta.kpis[id].pillar === tab).map((id) => h('a', { href: '#lab/' + tab + '/' + id }, pick(DH.kpiMeta.kpis[id].name)))
        ),
        grid
      );
    }
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.lab = { render, TABS, DEFAULT_TAB, kpiViews, levelName, filterRow, sampleNotice, sectionPhotosBlock };
})(typeof window !== 'undefined' ? window : globalThis);
