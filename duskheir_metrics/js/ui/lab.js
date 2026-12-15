/*
 * Lab section: every KPI with several views (distribution, breakdown by encounter, level,
 * section or player, matrices and maps), grouped in tabs by design pillar, plus an overview
 * and an alarm tab. It reads the same results as the Administration section.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h, statusChip } = DH.dom;
  const V = DH.viz;

  const TABS = ['overview', 'participants', 'combat', 'exploration', 'platforming', 'progression', 'alarms'];
  // Tabs that are not a design pillar.
  const OWN_TABS = ['overview', 'participants', 'alarms'];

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

  function shortId(id) {
    return id ? '…' + String(id).slice(-4) : '';
  }
  // endregion

  function table(headers, rows) {
    return { headers, rows: rows.map((r) => r.map((c) => (c === null || c === undefined ? '–' : c))) };
  }

  function rowTip(label, entries) {
    return [{ value: entries[0][1], label: label + ' · ' + entries[0][0] }].concat(entries.slice(1).map(([k, v]) => ({ value: v, label: k })));
  }

  function statusRows(rows, valueOf) {
    return rows.map((r) => ({ label: r.label, sub: r.sub, value: valueOf ? valueOf(r) : r.value, status: r.status, side: r.side, tip: r.tip, interval: r.interval }));
  }

  // region Combat views
  function viewsC01(r, cfg) {
    const enc = r.rows;
    const items = enc.map((x) => ({
      label: x.key,
      sub: t('lab.tier.' + (x.tier || 'unknown')) + ' · n = ' + x.n,
      value: x.value,
      status: x.status,
      side: x.side,
      tip: rowTip(x.key, [[t('lab.c01.first'), pct(x.value)], [t('lab.attempts'), num(x.attempts, 0)], [t('lab.deaths'), num(x.deaths, 0)], [t('lab.c01.second'), pct(x.secondRate)], [t('col.players'), num(x.players, 0)]]),
    }));
    const curve = r.extra.byAttempt || [];
    const deaths = enc.filter((x) => x.deaths > 0);
    return [
      V.block(t('lab.c01.byEncounter'), t('lab.c01.byEncounter.cap'), V.barList({ items, format: pct, band: r.range }), table([t('lab.encounter'), t('lab.c01.first'), t('lab.attemptsFirst'), t('lab.c01.second'), t('lab.deaths')], enc.map((x) => [x.key, pct(x.value), x.n, pct(x.secondRate), x.deaths]))),
      V.block(
        t('lab.c01.curve'),
        t('lab.c01.curve.cap'),
        V.lineChart({ series: [{ name: t('lab.c01.rate'), points: curve.map((p) => ({ x: p.attempt, y: p.rate })) }], markers: true, integerX: true, formatY: pct, formatX: (v) => num(v, 0), xLabel: t('lab.attemptNumber'), band: r.range, yDomain: [0, Math.max(40, ...curve.map((p) => p.rate || 0))] }),
        table([t('lab.attemptNumber'), t('lab.attempts'), t('lab.deaths'), t('lab.c01.rate'), t('lab.interval95')], curve.map((p) => [p.attempt, p.n, p.deaths, pct(p.rate), p.interval ? pct(p.interval.low) + ' – ' + pct(p.interval.high) : null]))
      ),
      V.block(
        t('lab.c01.enemyHp'),
        t('lab.c01.enemyHp.cap'),
        deaths.length ? V.barList({ items: deaths.map((x) => ({ label: x.key, sub: t('lab.deaths') + ': ' + x.deaths, value: x.enemiesHpOnDeath })), format: pct, domain: [0, 100] }) : h('p', { class: 'muted' }, t('lab.noDeaths')),
        table([t('lab.encounter'), t('lab.deaths'), t('lab.c01.enemyHp')], deaths.map((x) => [x.key, x.deaths, pct(x.enemiesHpOnDeath)]))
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
      rows: rows.map((x) => x.key),
      cols: types,
      max,
      legendLabel: mode === 'dealt' ? t('lab.damageDealt') : t('lab.damageShare'),
      format: mode === 'dealt' ? (v) => num(v, 0) : pct,
      cell: (ri, ci) => {
        const e = get(rows[ri], types[ci]);
        if (!e) return null;
        if (mode === 'dealt') {
          return { value: e.damage, tip: [{ value: num(e.damage, 0), label: t('lab.damageDealt') + ' · ' + rows[ri].key + ' · ' + types[ci] }, { value: num(e.hits, 0), label: t('lab.hits') }, { value: pct(e.immuneShare), label: t('lab.immuneShare') }] };
        }
        return { value: e.share, tip: [{ value: pct(e.share), label: t('lab.damageShare') + ' · ' + rows[ri].key + ' · ' + types[ci] }, { value: num(e.damage, 0), label: t('lab.damageTaken') }, { value: num(e.hits, 0), label: t('lab.hits') }] };
      },
    });
  }

  function viewsC02(r, cfg) {
    const enc = r.rows;
    const withEnemies = enc.filter((x) => x.enemies.length);
    return [
      V.block(t('lab.c02.hist'), t('lab.c02.hist.cap'), V.histogram({ values: r.samples || [], format: sec, band: r.range, refs: [{ label: t('lab.ref.slowWin'), value: cfg.alarms.slow_win_s }], xLabel: t('lab.durationS') }), table([t('lab.encounter'), t('lab.median'), t('lab.mean'), t('lab.victories'), t('lab.slowShare')], enc.map((x) => [x.key, sec(x.value), sec(x.mean), x.n, pct(x.slowShare)]))),
      V.block(t('lab.c02.byEncounter'), t('lab.c02.byEncounter.cap'), V.barList({ items: enc.map((x) => ({ label: x.key, sub: t('lab.victories') + ': ' + x.n, value: x.value, status: x.status, side: x.side, tip: rowTip(x.key, [[t('lab.median'), sec(x.value)], [t('lab.mean'), sec(x.mean)], [t('lab.victories'), num(x.n, 0)], [t('lab.slowShare'), pct(x.slowShare)]]) })), format: sec, band: r.range })),
      V.block(
        t('lab.c02.matrix'),
        t('lab.c02.matrix.cap'),
        encounterMatrix(withEnemies, null, 'dealt'),
        table([t('lab.encounter'), t('lab.enemyType'), t('lab.hits'), t('lab.damageDealt'), t('lab.immuneShare')], withEnemies.flatMap((x) => x.enemies.map((e) => [x.key, e.enemy, e.hits, num(e.damage, 0), pct(e.immuneShare)])))
      ),
    ];
  }

  function viewsC03(r, cfg) {
    const enc = r.rows;
    const withSources = enc.filter((x) => x.sources.length);
    return [
      V.block(t('lab.c03.hist'), t('lab.c03.hist.cap'), V.histogram({ values: r.samples || [], format: pct, band: r.range, refs: [{ label: t('lab.ref.lowHealth'), value: cfg.alarms.low_health_pct }], xLabel: t('lab.healthLeft') })),
      V.block(t('lab.c03.byEncounter'), t('lab.c03.byEncounter.cap'), V.barList({ items: enc.map((x) => ({ label: x.key, sub: t('lab.victories') + ': ' + x.n, value: x.value, status: x.status, side: x.side, tip: rowTip(x.key, [[t('lab.median'), pct(x.value)], [t('lab.victories'), num(x.n, 0)], [t('lab.lowHealthShare'), pct(x.lowHealthShare)]]) })), format: pct, band: r.range, domain: [0, 100] }), table([t('lab.encounter'), t('lab.median'), t('lab.victories'), t('lab.lowHealthShare')], enc.map((x) => [x.key, pct(x.value), x.n, pct(x.lowHealthShare)]))),
      V.block(t('lab.c03.matrix'), t('lab.c03.matrix.cap'), encounterMatrix(withSources, null, 'taken'), table([t('lab.encounter'), t('lab.enemyType'), t('lab.hits'), t('lab.damageTaken'), t('lab.damageShare')], withSources.flatMap((x) => x.sources.map((e) => [x.key, e.enemy, e.hits, num(e.damage, 0), pct(e.share)])))),
    ];
  }

  function viewsC04(r, cfg) {
    return [
      V.block(
        t('lab.c04.byEnemy'),
        t('lab.c04.byEnemy.cap'),
        V.barList({ items: r.rows.map((x) => ({ label: x.key, sub: t('lab.windows') + ': ' + x.n, value: x.value, status: x.status, side: x.side, interval: x.interval, tip: rowTip(x.key, [[t('lab.c04.rate'), pct(x.value)], [t('lab.windows'), num(x.n, 0)], [t('lab.perfect'), num(x.perfect, 0)], [t('lab.interval95'), x.interval ? pct(x.interval.low) + ' – ' + pct(x.interval.high) : '–']]) })), format: pct, band: r.range, refs: [{ label: t('lab.ref.unread'), value: cfg.alarms.unread_rate }] }),
        table([t('lab.enemyType'), t('lab.windows'), t('lab.perfect'), t('lab.c04.rate'), t('lab.interval95')], r.rows.map((x) => [x.key, x.n, x.perfect, pct(x.value), x.interval ? pct(x.interval.low) + ' – ' + pct(x.interval.high) : null]))
      ),
      V.block(
        t('lab.c04.total'),
        t('lab.c04.total.cap'),
        h('div', { class: 'stat-row' }, V.stat(t('lab.c04.rate'), pct(r.value), r.interval ? t('lab.interval95') + ': ' + pct(r.interval.low) + ' – ' + pct(r.interval.high) : null), V.stat(t('lab.windows'), num(r.denominator, 0)), V.stat(t('lab.perfect'), num(r.numerator, 0)))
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
      V.block(t('lab.c05.byLevel'), t('lab.c05.byLevel.cap'), V.barList({ items: applicable.map((x) => ({ label: x.label, sub: t('lab.gates') + ': ' + x.required, value: x.value, status: x.status, side: x.side, tip: rowTip(x.label, [[t('lab.c05.ratio'), pct(x.value)], [t('lab.meanSkills'), dec(x.meanSkills)], [t('lab.gates'), num(x.required, 0)], [t('col.players'), num(x.players, 0)]]) })), format: pct, band: r.range }), table([t('col.level'), t('lab.gates'), t('lab.meanSkills'), t('lab.c05.ratio'), t('lab.onlyGates')], rows.map((x) => [x.label, x.required || 0, dec(x.meanSkills), x.notApplicable ? t('lab.notApplicable') : pct(x.value), pct(x.onlyGatesShare)]))),
      V.block(t('lab.c05.onlyGates'), t('lab.c05.onlyGates.cap'), V.barList({ items: applicable.map((x) => ({ label: x.label, value: x.onlyGatesShare })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.only_gates_share }] })),
    ];
  }

  function viewsC06(r, cfg) {
    const rows = levelRows(r);
    const applicable = rows.filter((x) => !x.notApplicable);
    return [
      V.block(t('lab.c06.byLevel'), t('lab.c06.byLevel.cap', { level: levelName(DH.app.state.config.references.dusk_unlock_level) }), V.barList({ items: applicable.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, value: x.value, status: x.status, side: x.side })), format: dec, band: r.range }), table([t('col.level'), t('lab.activations'), t('col.players'), t('lab.perPlayer'), t('lab.neverShare')], rows.map((x) => [x.label, x.notApplicable ? t('lab.notApplicable') : x.n, x.players, x.notApplicable ? null : dec(x.value), pct(x.neverShare)]))),
      V.block(t('lab.c06.never'), t('lab.c06.never.cap'), V.barList({ items: applicable.map((x) => ({ label: x.label, value: x.neverShare })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.never_share }] })),
    ];
  }
  // endregion

  // region Exploration views
  function viewsE01(r, cfg) {
    const rows = levelRows(r);
    const secrets = [...new Set(rows.flatMap((x) => x.secrets.map((s) => s.secret)))].sort(DH.util.naturalCompare);
    return [
      V.block(t('lab.e01.byLevel'), t('lab.e01.byLevel.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('lab.secretSlots') + ': ' + x.n, value: x.value, status: x.status, side: x.side, tip: rowTip(x.label, [[t('lab.e01.rate'), pct(x.value)], [t('col.players'), num(x.players, 0)], [t('lab.noneShare'), pct(x.noneShare)]]) })), format: pct, band: r.range, domain: [0, 100] }), table([t('col.level'), t('col.players'), t('lab.e01.rate'), t('lab.noneShare')], rows.map((x) => [x.label, x.players, pct(x.value), pct(x.noneShare)]))),
      V.block(
        t('lab.e01.matrix'),
        t('lab.e01.matrix.cap'),
        V.matrix({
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
        }),
        table([t('col.level'), t('lab.secret'), t('lab.playersWhoFound'), t('lab.share')], rows.flatMap((x) => x.secrets.map((s) => [x.label, s.secret, s.players, pct(s.share)])))
      ),
      V.block(t('lab.e01.maps'), t('lab.e01.maps.cap'), [
        V.mapToggle(),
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
              return h('div', { class: 'small-multiple' }, h('h4', null, x.label), V.cellMap({ map: levelMap(x.key), markers, markerKinds: markerKinds(), markerFormat: pct, markerSteps: V.steps.discovery, markerLegendLabel: t('lab.playersWhoFound'), cellM: DH.app.state.config.grid.cell_m, label: x.label }));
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
        h('h4', null, x.label, ' ', h('span', { class: 'muted' }, t('lab.e02.mapNote', { cells: num(heat[x.key] ? heat[x.key].cells.length : 0, 0) }))),
        V.cellMap({ cells: heat[x.key] ? heat[x.key].cells : [], cellM: DH.app.state.config.grid.cell_m, legendLabel: t('lab.presence'), label: x.label, map: levelMap(x.key), markers: mapMarkers(x.key, ['checkpoint']), markerKinds: markerKinds() }),
        mapNote(x.key)
      )
    );
    return [
      V.block(t('lab.e02.byLevel'), r.extra.proxy ? t('lab.e02.byLevel.proxy') : t('lab.e02.byLevel.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('lab.cells') + ': ' + num(x.walkableCells, 0), value: x.value, status: x.status, side: x.side, tip: rowTip(x.label, [[t('lab.e02.coverage'), pct(x.value)], [t('lab.lowShare'), pct(x.lowShare)], [t('lab.hotCell'), x.hotCell ? x.hotCell + ' (' + pct(x.hotShare) + ')' : '–']]) })), format: pct, band: r.range, domain: [0, 100], refs: [{ label: t('lab.ref.lowCoverage'), value: cfg.alarms.low_coverage_pct }] }), table([t('col.level'), t('lab.cells'), t('lab.e02.coverage'), t('lab.lowShare'), t('lab.hotCell')], rows.map((x) => [x.label, x.walkableCells, pct(x.value), pct(x.lowShare), x.hotCell ? x.hotCell + ' (' + pct(x.hotShare) + ')' : null]))),
      V.block(t('lab.e02.maps'), t('lab.e02.maps.cap', { m: DH.app.state.config.grid.cell_m }), [V.mapToggle(), h('div', { class: 'multiples' }, maps)]),
    ];
  }
  // endregion

  // region Platforming views
  const OUTCOMES = ['completed', 'fall', 'trap', 'enemy', 'abandoned'];

  function viewsPL01(r, cfg) {
    const rows = r.rows.map((x) => Object.assign({}, x, { label: levelName(x.level) + ' · ' + x.key.replace(/^level_\d+_/, '').replace(/_/g, ' ') }));
    return [
      V.block(t('lab.pl01.bySection'), t('lab.pl01.bySection.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('lab.expectedJumps') + ': ' + num(x.expectedJumps, 0), value: x.value, status: x.status, side: x.side, tip: rowTip(x.key, [[t('lab.pl01.ratio'), pct(x.value)], [t('lab.completed'), num(x.n, 0)], [t('lab.abandonedShare'), pct(x.abandonedShare)], [t('lab.overShare'), pct(x.overShare)]]) })), format: pct, band: r.range, refs: [{ label: t('lab.ref.overRatio'), value: cfg.alarms.over_ratio_pct }] }), table([t('lab.section'), t('lab.expectedJumps'), t('lab.completed'), t('lab.pl01.ratio'), t('lab.abandonedShare')], rows.map((x) => [x.key, x.expectedJumps, x.n, pct(x.value), pct(x.abandonedShare)]))),
      V.block(t('lab.pl01.outcomes'), t('lab.pl01.outcomes.cap'), V.segmented({ items: rows.map((x) => ({ label: x.label, parts: x.outcomes })), keys: OUTCOMES.map((k) => ({ key: k, label: t('outcome.' + k) })) }), table([t('lab.section')].concat(OUTCOMES.map((k) => t('outcome.' + k))), rows.map((x) => [x.key].concat(OUTCOMES.map((k) => x.outcomes[k] || 0))))),
      V.block(t('lab.pl01.hist'), t('lab.pl01.hist.cap'), V.histogram({ values: r.samples || [], format: pct, band: r.range, xLabel: t('lab.pl01.ratio') })),
    ];
  }

  function viewsPL02(r, cfg) {
    const rows = levelRows(r);
    const points = r.extra.points || {};
    const kinds = [{ key: 'fall', label: t('lab.falls') }, { key: 'trap', label: t('lab.traps') }];
    return [
      V.block(t('lab.pl02.byLevel'), t('lab.pl02.byLevel.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, values: [{ key: 'fall', value: x.fallsMean }, { key: 'trap', value: x.trapsMean }], tip: rowTip(x.label, [[t('lab.falls'), dec(x.fallsMean)], [t('lab.traps'), dec(x.trapsMean)], [t('lab.manyShare'), pct(x.manyShare)], [t('lab.topCell'), x.topCell ? x.topCell + ' (' + pct(x.topShare) + ')' : '–']]) })), keys: kinds, format: dec, band: r.range }), table([t('col.level'), t('col.players'), t('lab.falls'), t('lab.traps'), t('lab.fallsMean'), t('lab.trapsMean'), t('lab.topCell')], rows.map((x) => [x.label, x.players, x.falls, x.traps, dec(x.fallsMean), dec(x.trapsMean), x.topCell ? x.topCell + ' (' + pct(x.topShare) + ')' : null]))),
      V.block(t('lab.pl02.maps'), t('lab.pl02.maps.cap'), [
        V.mapToggle(),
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
                V.cellMap({ points: points[x.key] || [], kinds, cellM: DH.app.state.config.grid.cell_m, label: x.label, map: levelMap(x.key), markers: mapMarkers(x.key, ['section', 'checkpoint']), markerKinds: markerKinds() }),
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
      V.block(t('lab.p01.byPlayer'), t('lab.p01.byPlayer.cap'), V.barList({ items: rows.map((x) => ({ label: playerName(x.key), sub: shortId(x.key), value: x.value, status: x.status, side: x.side, tip: rowTip(playerName(x.key), [[t('lab.p01.time'), sec(x.value)], [t('lab.dreamcatchersBefore'), num(x.dreamcatchersBefore, 0)]]) })), format: sec, band: r.range, refs: [{ label: t('lab.ref.late'), value: cfg.alarms.late_s }] }), table([t('lab.player.col'), t('col.session'), t('lab.p01.time'), t('lab.dreamcatchersBefore')], rows.map((x) => [playerName(x.key), x.key, sec(x.value), x.dreamcatchersBefore]))),
      V.block(t('lab.p01.summary'), null, h('div', { class: 'stat-row' }, V.stat(t('lab.median'), sec(r.value), r.interval ? t('lab.interval95') + ': ' + sec(r.interval.low) + ' – ' + sec(r.interval.high) : null), V.stat(t('lab.neverOpened'), num(r.extra.neverOpened, 0)))),
    ];
  }

  function viewsP02(r, cfg) {
    const rows = levelRows(r);
    return [
      V.block(t('lab.p02.byLevel'), t('lab.p02.byLevel.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('lab.opens') + ': ' + x.n, value: x.value, status: x.status, side: x.side })), format: dec, band: r.range }), table([t('col.level'), t('col.players'), t('lab.opens'), t('lab.perPlayer'), t('lab.neverShare')], rows.map((x) => [x.label, x.players, x.n, dec(x.value), pct(x.neverShare)]))),
      V.block(t('lab.p02.never'), t('lab.p02.never.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, value: x.neverShare })), format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.never_share }] })),
    ];
  }

  function viewsP03(r, cfg) {
    return [
      V.block(t('lab.p03.byPlayer'), t('lab.p03.byPlayer.cap'), V.barList({ items: r.rows.map((x) => ({ label: playerName(x.key), sub: x.purchased ? t('lab.bought') : t('lab.notBought'), value: x.value, status: x.status, side: x.side })), format: (v) => num(v, 0), band: r.range, integer: true }), table([t('lab.player.col'), t('lab.visitsAffordable'), t('lab.bought')], r.rows.map((x) => [playerName(x.key), x.value, x.purchased ? t('lab.yes') : t('lab.no')]))),
    ];
  }

  function viewsP04(r, cfg) {
    const series = Object.keys(r.extra.series || {}).map((id) => ({ name: playerName(id), points: r.extra.series[id].map((p) => ({ x: p.t, y: p.balance })) }));
    const rows = levelRows(r);
    return [
      V.block(t('lab.p04.balance'), t('lab.p04.balance.cap'), V.lineChart({ series, step: true, timeX: true, formatX: (v) => DH.dom.formatDuration(v), formatY: (v) => num(v, 0), xLabel: t('lab.sessionTime'), yLabel: t('lab.ether'), refs: [{ label: t('lab.ref.cheapest'), value: DH.app.state.config.references.cheapest_upgrade_cost }] }), table([t('lab.player.col'), t('lab.changes'), t('lab.maxBalance'), t('lab.finalBalance')], series.map((sr) => [sr.name, sr.points.length, num(Math.max(...sr.points.map((p) => p.y)), 0), num(sr.points.length ? sr.points[sr.points.length - 1].y : null, 0)]))),
      V.block(t('lab.p04.byLevel'), t('lab.p04.byLevel.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('col.players') + ': ' + x.players, values: [{ key: 'hoard', value: x.value }, { key: 'starved', value: x.starvedShare }] })), keys: [{ key: 'hoard', label: t('lab.hoardShare') }, { key: 'starved', label: t('lab.starvedShare') }], format: pct, domain: [0, 100], refs: [{ label: t('lab.ref.alarm'), value: cfg.alarms.hoard_share }] }), table([t('col.level'), t('col.players'), t('lab.hoardShare'), t('lab.starvedShare'), t('lab.medianEnd'), t('lab.cost')], rows.map((x) => [x.label, x.players, pct(x.value), pct(x.starvedShare), num(x.medianEnd, 0), num(x.cost, 0)]))),
    ];
  }

  function viewsP05(r, cfg) {
    const rows = levelRows(r);
    return [
      V.block(t('lab.p05.byLevel'), t('lab.p05.byLevel.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: t('lab.opens') + ': ' + x.n + ' · ' + t('lab.purchases') + ': ' + x.purchases, value: x.value, status: x.status, side: x.side })), format: pct, band: r.range }), table([t('col.level'), t('lab.opens'), t('lab.purchases'), t('lab.p05.rate'), t('lab.browseShare')], rows.map((x) => [x.label, x.n, x.purchases, pct(x.value), pct(x.browsingShare)]))),
    ];
  }

  function viewsP06(r, cfg) {
    const rows = levelRows(r);
    const withRef = rows.filter((x) => x.authored);
    const blocks = [
      V.block(t('lab.p06.median'), t('lab.p06.median.cap'), V.barList({ items: rows.map((x) => ({ label: x.label, sub: x.authored ? t('lab.authored') + ': ' + sec(x.authored) : t('lab.noAuthored'), value: x.median })), format: sec, refs: [] }), table([t('col.level'), t('col.players'), t('lab.median'), t('lab.mean'), t('lab.authored'), t('lab.deviation')], rows.map((x) => [x.label, x.players, sec(x.median), sec(x.mean), x.authored ? sec(x.authored) : null, x.authored ? sec(x.value) : null]))),
    ];
    if (withRef.length) blocks.push(V.block(t('lab.p06.deviation'), t('lab.p06.deviation.cap'), V.barList({ items: withRef.map((x) => ({ label: x.label, value: x.value, status: x.status, side: x.side })), format: sec, band: r.range })));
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
    const triggered = r.alarms.filter((a) => a.triggered).length;
    const head = h(
      'header',
      { class: 'kpi-head' },
      h('div', null, h('h2', null, pick(meta.name), ' ', h('span', { class: 'kpi-code' }, id)), h('p', { class: 'lead' }, pick(meta.measures))),
      h(
        'div',
        { class: 'kpi-figure' },
        h('span', { class: 'kpi-value' }, DH.dom.formatValue(r.value, r.unit)),
        r.unit === 'count' || r.unit === 'per_player' ? h('span', { class: 'muted' }, DH.dom.unitLabel(r.unit)) : null,
        statusChip(r.status, r.side, r.reliable ? null : t('provisional', { n: minPlayers })),
        h('span', { class: 'kpi-meta' }, t('col.expected') + ': ' + DH.dom.formatRange(r.range, r.unit) + ' · ' + t('col.players') + ': ' + num(r.players, 0) + (triggered ? ' · ' + t(triggered === 1 ? 'lab.alarmsCount.one' : 'lab.alarmsCount', { n: triggered }) : ''))
      )
    );
    let views;
    try {
      views = VIEWS[id](r, cfg);
    } catch (e) {
      views = [h('p', { class: 'message message-alarm' }, t('lab.viewError', { error: e.message }))];
    }
    const notes = (r.notes || []).map((n) => h('li', null, pick(DH.kpiMeta.notes[n])));
    return h(
      'section',
      { class: 'card card-wide kpi-panel', id: 'kpi-' + id },
      head,
      r.reliable ? null : h('p', { class: 'message message-notice' }, t('provisional', { n: minPlayers }) + '. ' + t('lab.provisionalNote')),
      h('div', { class: 'viz-grid' }, views),
      notes.length ? h('ul', { class: 'notes' }, notes) : null,
      h('details', { class: 'reading' }, h('summary', null, t('lab.reading')), h('dl', { class: 'facts' }, h('dt', null, t('thresholds.calculation')), h('dd', null, pick(meta.calculation)), h('dt', null, t('thresholds.above')), h('dd', null, pick(meta.above)), h('dt', null, t('thresholds.below')), h('dd', null, pick(meta.below))))
    );
  }

  function overview(state) {
    const out = state.output;
    const results = out.order.map((id) => out.results[id]);
    const inRange = results.filter((r) => r.status === 'ok').length;
    const alarms = results.reduce((acc, r) => acc + r.alarms.filter((a) => a.triggered).length, 0);
    const kpiAlarm = results.filter((r) => r.status === 'alarm').length;
    const rep = state.dataset.report;
    const tiles = h(
      'div',
      { class: 'stat-row' },
      V.stat(t('field.sessions'), num(rep.sessionsIncluded, 0), t('lab.ofLoaded', { n: num(rep.sessionsTotal, 0) })),
      V.stat(t('lab.kpisInRange'), num(inRange, 0) + ' / ' + results.length),
      V.stat(t('lab.kpisAlarm'), num(kpiAlarm, 0)),
      V.stat(t('alarms.title'), num(alarms, 0), state.config.sample.min_players > rep.sessionsIncluded ? t('alarms.provisional') : null)
    );
    const groups = Object.keys(DH.kpiMeta.pillars).map((pillar) =>
      h(
        'section',
        { class: 'card card-wide' },
        h('h2', null, pick(DH.kpiMeta.pillars[pillar])),
        h('p', { class: 'lead' }, pick(DH.kpiMeta.pillars[pillar].objective)),
        h(
          'div',
          { class: 'tile-grid' },
          out.order
            .filter((id) => DH.kpiMeta.kpis[id].pillar === pillar)
            .map((id) => {
              const r = out.results[id];
              return h(
                'a',
                { class: 'kpi-tile status-' + r.status, href: '#lab/' + pillar + '/' + id },
                h('span', { class: 'kpi-name' }, pick(DH.kpiMeta.kpis[id].name), h('span', { class: 'kpi-code' }, id)),
                h('span', { class: 'kpi-tile-value' }, DH.dom.formatValue(r.value, r.unit)),
                statusChip(r.status, r.side, r.reliable ? null : t('provisional', { n: state.config.sample.min_players })),
                V.bullet(r, fmt(r.unit)),
                h('span', { class: 'kpi-meta' }, t('col.expected') + ': ' + DH.dom.formatRange(r.range, r.unit))
              );
            })
        )
      )
    );
    return [h('section', { class: 'card card-wide' }, h('h2', null, t('lab.overview.title')), h('p', { class: 'lead' }, t('lab.overview.body')), tiles)].concat(groups);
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
        const scope = (a) => (a.key ? String(a.key).split('|').map((k) => (/^level_\d+$/.test(k) ? levelName(k) : k)).join(' · ') : t('lab.allPlayers'));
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

  // region Participants
  /**
   * Bar list of one participants dimension: sessions per value, with the share of the
   * sample. Returns null when no session has the value.
   */
  function participantBlock(summary, key, opts) {
    const d = summary.dims.find((x) => x.key === key);
    if (!d || !d.available) return null;
    const o = opts || {};
    const items = d.values.map((v) => ({ label: DH.dom.segmentLabel(key, v.value), sub: o.sub ? o.sub(v) : pct(v.share), value: v.count }));
    const unknown = summary.n - d.known;
    const caption = [o.caption || t('part.cap.' + key), unknown ? t('part.unknown', { n: num(unknown, 0) }) : ''].filter(Boolean).join(' ');
    return V.block(
      t('part.dim.' + key),
      caption,
      V.barList({ items, format: (v) => num(v, 0), domain: [0, Math.max(1, summary.n)], integer: true }),
      table([t('part.col.value'), t('part.col.sessions'), t('part.col.share')], d.values.map((v) => [DH.dom.segmentLabel(key, v.value), v.count, pct(v.share)]))
    );
  }

  /** Minutes of active play with each control scheme, over the sessions that time them. */
  function schemeMinutesBlock(summary) {
    const m = summary.minutes;
    if (!m.timed) return null;
    const items = ['keyboard_mouse', 'gamepad'].map((k) => ({ label: DH.dom.segmentLabel('controlScheme', k), value: m[k] }));
    const total = m.keyboard_mouse + m.gamepad;
    return V.block(
      t('part.dim.schemeMinutes'),
      t('part.cap.schemeMinutes', { timed: num(m.timed, 0), n: num(summary.n, 0) }),
      V.barList({ items, format: (v) => num(v, 0) + ' min', domain: [0, Math.max(1, ...items.map((x) => x.value))] }),
      table([t('filters.control_scheme'), t('part.col.minutes'), t('part.col.timeShare')], items.map((x) => [x.label, num(x.value, 1), pct(total ? (x.value / total) * 100 : null)]))
    );
  }

  function participantsTab(state) {
    const summary = DH.participants.summarize(state.dataset.included);
    const hardware = summary.dims.filter((d) => d.group === 'hardware');
    const blocks = (keys) => keys.map((k) => participantBlock(summary, k)).filter(Boolean);
    const section = (title, lead, children) => h('section', { class: 'card card-wide' }, h('h2', null, title), lead ? h('p', { class: 'lead' }, lead) : null, children.length ? h('div', { class: 'viz-grid' }, children) : null);
    return [
      h('section', { class: 'card card-wide' }, h('h2', null, t('part.title')), h('p', { class: 'lead' }, t('part.body', { n: num(summary.n, 0) }))),
      section(t('part.group.play'), t('part.group.play.lead'), [participantBlock(summary, 'controlScheme', { caption: summary.minutes.timed ? t('part.cap.controlScheme') : t('part.cap.controlSchemeStart') }), schemeMinutesBlock(summary)].concat(blocks(['experienceGroup'])).filter(Boolean)),
      section(t('part.group.screen'), t('part.group.screen.lead'), blocks(['os', 'resolution', 'aspect', 'windowMode', 'gameVersion'])),
      section(t('part.group.hardware'), hardware.some((d) => d.available) ? t('part.group.hardware.lead') : t('part.group.hardware.none'), blocks(['cpu', 'cpuCores', 'gpu', 'ram', 'refreshHz'])),
    ];
  }
  // endregion

  function render(state) {
    const main = h('main', { class: 'page lab' });
    if (!state.output) {
      main.appendChild(DH.dom.card(t('nav.lab'), t('lab.noData'), h('a', { href: '#admin', class: 'button' }, t('nav.admin')), { wide: true }));
      return main;
    }
    indexPlayers(state);
    const tab = TABS.includes(state.labTab) ? state.labTab : 'overview';
    main.appendChild(
      h(
        'nav',
        { class: 'subtabs', role: 'tablist', 'aria-label': t('nav.lab') },
        TABS.map((k) => h('a', { href: '#lab/' + k, role: 'tab', class: 'subtab' + (k === tab ? ' active' : ''), 'aria-selected': k === tab ? 'true' : 'false' }, OWN_TABS.includes(k) ? t('lab.tab.' + k) : pick(DH.kpiMeta.pillars[k])))
      )
    );
    main.appendChild(filterRow(state));
    const grid = h('div', { class: 'grid', role: 'tabpanel' });
    let content;
    if (tab === 'overview') content = overview(state);
    else if (tab === 'participants') content = participantsTab(state);
    else if (tab === 'alarms') content = alarmsTab(state);
    else content = DH.kpis.ORDER.filter((id) => DH.kpiMeta.kpis[id].pillar === tab).map((id) => kpiPanel(state, id));
    content.forEach((c) => grid.appendChild(c));
    main.appendChild(grid);
    if (!OWN_TABS.includes(tab)) {
      main.insertBefore(
        h('nav', { class: 'contents' }, DH.kpis.ORDER.filter((id) => DH.kpiMeta.kpis[id].pillar === tab).map((id) => h('a', { href: '#lab/' + tab + '/' + id }, pick(DH.kpiMeta.kpis[id].name)))),
        grid
      );
    }
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.lab = { render, TABS, kpiViews, levelName };
})(typeof window !== 'undefined' ? window : globalThis);
