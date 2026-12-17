/*
 * Text and charts of the joint reading (js/engine/findings.js), shared by the presentation
 * and the report: the answer to each objective, the matrix of crossed sources, one card per
 * finding (title, lead, reading, key figures and chart), the critical zones on the level
 * maps, the conclusions and the prioritized next steps.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h, formatValue } = DH.dom;
  const V = DH.viz;

  const STATUS_CLASS = { met: 'ok', partial: 'notice', not: 'alarm', no_data: 'no_data' };
  const CHECK_UNIT = { shopFound: 's', hazardsInRange: 'dec', notLost: 'raw' };
  const MAP_KINDS = ['eliteDeath', 'bossDeath', 'combatDeath', 'fall', 'trapDeath', 'trapHit', 'sectionFail', 'quit'];
  // Fixed series per kind, so every map uses the same colors and the two trap kinds stay apart from combat.
  const MAP_SERIES = { eliteDeath: 8, bossDeath: 5, combatDeath: 2, fall: 4, trapDeath: 1, trapHit: 3, sectionFail: 7, quit: 6 };
  const MATRIX_KPIS = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'E01', 'E02', 'PL01', 'PL02', 'P04', 'P05', 'P06'];
  const MAX_MAPS = 2;

  function t(key, params) {
    return DH.i18n.t(key, params);
  }

  function num(v, d) {
    return DH.i18n.number(v, d);
  }

  const pct = (v) => formatValue(v, '%');
  const pct0 = (v) => (v === null || v === undefined ? '–' : num(v, 0) + ' %');

  function level(id) {
    return DH.ui.lab.levelName(id);
  }

  function listText(items) {
    if (items.length < 2) return items.join('');
    try {
      return new Intl.ListFormat(DH.i18n.lang, { type: 'conjunction' }).format(items);
    } catch (e) {
      return items.join(', ');
    }
  }

  /** Text with its singular form (key.one) when n is 1. */
  function count(key, n, params) {
    return t(n === 1 ? key + '.one' : key, Object.assign({ n: num(n, 0) }, params));
  }

  function interval(i) {
    return i ? pct0(i.low) + ' – ' + pct0(i.high) : '–';
  }

  function zoneLabel(z) {
    return z.names.length ? DH.ui.roster.idsToNames(z.names.slice(0, 3).join(' / ')) : t('fd.zones.unnamed', { x: num(z.x, 0), z: num(z.z, 0) });
  }

  /** "24 deaths against the elite, 23 trap hits..." for one zone. */
  function zoneParts(z) {
    const traps = (z.counts.trapHit || 0) + (z.counts.trapDeath || 0);
    const parts = [];
    for (const k of ['eliteDeath', 'bossDeath', 'combatDeath', 'fall']) if (z.counts[k]) parts.push(count('fd.kind.' + k, z.counts[k]));
    if (traps) parts.push(count('fd.kind.trap', traps));
    if (z.counts.sectionFail) parts.push(count('fd.kind.sectionFail', z.counts.sectionFail));
    if (z.counts.quit) parts.push(count('fd.kind.quit', z.counts.quit));
    return parts;
  }

  function of(state) {
    return state && state.output ? state.output.findings || null : null;
  }

  // region Objectives
  function statusChip(status) {
    return h('span', { class: 'chip chip-' + STATUS_CLASS[status] }, t('fd.status.' + status));
  }

  function checkValue(c) {
    const unit = CHECK_UNIT[c.key];
    const v = c.params.value;
    if (unit === 's') return formatValue(v, 's');
    if (unit === 'dec') return num(v, 1);
    return pct(v);
  }

  function checkText(c) {
    const p = c.params;
    return t('fd.check.' + c.key, {
      value: checkValue(c),
      min: pct0(p.min),
      max: pct0(p.max),
      first: pct(p.first),
      last: pct(p.last),
      over: num(p.over, 0),
      levels: num(p.levels, 0),
      level: p.level ? level(p.level) : '–',
      from: p.from ? level(p.from) : '–',
      to: p.to ? level(p.to) : '–',
    });
  }

  function objectiveName(o) {
    const pillar = { O1: 'combat', O2: 'exploration', O3: 'platforming', O4: 'progression' }[o];
    return DH.i18n.pick(DH.kpiMeta.pillars[pillar].objective);
  }

  /** One row per objective: name, verdict, criteria met and the criteria with their values. */
  function verdictRows(f) {
    return f.verdicts.map((v) =>
      h(
        'tr',
        null,
        h('th', { scope: 'row' }, objectiveName(v.objective)),
        h('td', null, statusChip(v.status), h('div', { class: 'muted small' }, t('fd.verdicts.count', { passed: num(v.passed, 0), judged: num(v.judged, 0) }))),
        h(
          'td',
          null,
          h(
            'ul',
            { class: 'check-list' },
            v.checks.filter((c) => c.pass !== null).map((c) => h('li', { class: c.pass ? 'check-pass' : 'check-fail' }, h('span', { class: 'check-icon', 'aria-label': t(c.pass ? 'fd.pass' : 'fd.fail') }, c.pass ? '✓' : '✗'), ' ', checkText(c)))
          )
        )
      )
    );
  }

  function verdictTable(f) {
    return DH.dom.table([t('fd.col.objective'), t('fd.col.result'), t('fd.col.criteria')], verdictRows(f), { class: 'verdict-table' });
  }

  /** One sentence per objective from its criteria: what holds and what does not. */
  function conclusionText(v) {
    const pass = v.checks.filter((c) => c.pass === true).map((c) => t('fd.short.' + c.key));
    const fail = v.checks.filter((c) => c.pass === false).map((c) => t('fd.shortNo.' + c.key));
    const parts = [];
    if (pass.length) parts.push(t('fd.concl.holds', { list: listText(pass) }));
    if (fail.length) parts.push(t('fd.concl.fails', { list: listText(fail) }));
    return parts.join(' ');
  }

  function overallText(f) {
    const worst = f.bottleneck.worst;
    if (!worst) return '';
    const fw = f.funnel.worst;
    const params = { level: level(worst.level), from: fw ? level(fw.from) : '', to: fw ? level(fw.to) : '' };
    return t(fw && (fw.to === worst.level || fw.from === worst.level) ? 'fd.concl.overall' : 'fd.concl.overallPlain', params);
  }
  // endregion

  // region Source matrix
  function matrixTable(f) {
    const rows = f.list.map((item) => {
      const events = item.sources.filter((s) => /_/.test(s) && !MATRIX_KPIS.includes(s)).length;
      const other = item.sources.some((s) => s === 'catalog' || s === 'config');
      return h(
        'tr',
        null,
        h('th', { scope: 'row' }, t('fd.' + item.id + '.short'), h('div', { class: 'muted small' }, item.objective)),
        MATRIX_KPIS.map((k) => h('td', { class: 'matrix-dot' + (item.sources.includes(k) ? ' on' : '') }, item.sources.includes(k) ? '●' : '')),
        h('td', { class: 'num' }, num(events, 0)),
        h('td', { class: 'matrix-dot' + (other ? ' on' : '') }, other ? '●' : '')
      );
    });
    return DH.dom.table([t('fd.col.finding')].concat(MATRIX_KPIS, [t('fd.matrix.events'), t('fd.matrix.other')]), rows, { class: 'source-matrix' });
  }
  // endregion

  // region Cards
  function stat(value, label) {
    return { value, label };
  }

  function card(state, id) {
    const f = of(state);
    const r = state.output.results;
    const B = CARDS[id];
    return B ? B(f, r, state) : null;
  }

  const CARDS = {
    twoSteps(f, r) {
      const T = f.tiers;
      const range = r.C01.range || {};
      const items = ['common', 'elite', 'boss']
        .filter((k) => T[k].firstAttempts)
        .map((k) => ({ label: t('fd.tier.' + k), sub: 'n = ' + num(T[k].firstAttempts, 0), value: T[k].firstDeathRate, interval: T[k].firstInterval }));
      const byLevel = f.curve
        .filter((c) => c.attempts)
        .map((c) => ({ label: level(c.level), sub: t('fd.eliteOf', { n: num(c.eliteEncounters, 0), total: num(c.encounters, 0) }), value: c.firstDeathRate }));
      const domain = [0, Math.max(60, ...items.map((i) => (i.interval ? i.interval.high : i.value) || 0))];
      return {
        title: t('fd.twoSteps.title'),
        lead: t('fd.twoSteps.lead', { common: pct(T.common.firstDeathRate), elite: pct(T.elite.firstDeathRate), eliteDeaths: pct(T.elite.deathShare) }),
        reading: t('fd.twoSteps.reading', { min: pct0(range.min), max: pct0(range.max), c01: pct(r.C01.value), boss: pct(T.boss.firstDeathRate), winners: num(T.boss.winners, 0), players: num(T.boss.players, 0), deaths: num(T.boss.medianDeathsToWin, 0) }),
        stats: [stat(pct(T.common.firstDeathRate), t('fd.stat.commonFirst')), stat(pct(T.elite.firstDeathRate), t('fd.stat.eliteFirst')), stat(pct(T.elite.deathShare), t('fd.stat.eliteDeaths')), stat(num(T.boss.winners, 0) + ' / ' + num(T.boss.players, 0), t('fd.stat.bossWin'))],
        block: () =>
          V.block(
            t('fd.twoSteps.chart'),
            t('fd.twoSteps.chart.cap'),
            V.views('fd.twoSteps', [
              { key: 'tier', label: t('fd.view.byTier'), render: () => V.barList({ items, format: pct, band: range, domain }) },
              { key: 'level', label: t('fd.view.byLevel'), render: () => V.barList({ items: byLevel, format: pct, band: range, domain: [0, Math.max(60, ...byLevel.map((i) => i.value || 0))] }) },
            ])
          ),
        source: ['combat_ended', 'player_died_in_combat', 'player_damaged_in_combat'],
      };
    },

    bottleneck(f) {
      const B = f.bottleneck;
      const w = B.worst;
      const others = B.rows.filter((row) => row !== w && row.players);
      const mean = (k) => DH.stats.mean(others.map((row) => row[k]));
      const curve = f.curve.find((c) => c.level === w.level) || {};
      const cols = [
        { key: 'combatDeaths', label: t('fd.col.combatDeaths'), format: (v) => num(v, 1) },
        { key: 'hazards', label: t('fd.col.hazards'), format: (v) => num(v, 1) },
        { key: 'sectionFails', label: t('fd.col.sectionFails'), format: (v) => num(v, 1) },
        { key: 'loss', label: t('fd.col.loss'), format: (v) => (v == null ? '–' : pct0(Math.max(0, v))) },
      ];
      const max = Object.fromEntries(cols.map((c) => [c.key, Math.max(1e-9, ...B.rows.map((row) => row[c.key] || 0))]));
      const reading = [t('fd.bottleneck.reading')];
      if (curve.eliteEncounters) reading.push(t('fd.bottleneck.elite', { elite: num(curve.eliteEncounters, 0), total: num(curve.encounters, 0) }));
      if (f.exploration.levelsUnderTime.includes(w.level)) reading.push(t('fd.bottleneck.time'));
      return {
        title: t('fd.bottleneck.title', { level: level(w.level) }),
        lead: t('fd.bottleneck.lead', { level: level(w.level), combat: pct0(B.combatShare), hazard: pct0(B.hazardShare), sections: pct0(B.sectionShare), reach: pct0(DH.stats.pct(w.players, f.funnel.started)) }),
        reading: reading.join(' '),
        stats: [
          stat(num(w.combatDeaths, 1), t('fd.stat.combatPerPlayer', { others: num(mean('combatDeaths'), 1) })),
          stat(num(w.hazards, 1), t('fd.stat.hazardsPerPlayer', { others: num(mean('hazards'), 1) })),
          stat(num(w.sectionFails, 1), t('fd.stat.sectionsPerPlayer', { others: num(mean('sectionFails'), 1) })),
        ],
        block: () =>
          V.block(
            t('fd.bottleneck.chart'),
            t('fd.bottleneck.chart.cap'),
            V.matrix({
              rows: B.rows.map((row) => level(row.level) + ' · ' + num(row.players, 0)),
              cols: cols.map((c) => c.label),
              max: 100,
              format: (v) => num(v, 0),
              legendLabel: t('fd.bottleneck.legend'),
              cell: (ri, ci) => {
                const row = B.rows[ri];
                const c = cols[ci];
                const v = row[c.key];
                if (v === null || v === undefined || !Number.isFinite(v)) return null;
                return { value: Math.max(0, (v / max[c.key]) * 100), text: c.format(v), tip: [{ value: c.format(v), label: level(row.level) + ' · ' + c.label }] };
              },
            })
          ),
        source: ['level_started', 'player_died_in_combat', 'player_died_exploration', 'player_damaged_exploration', 'platforming_section_ended'],
      };
    },

    zones(f) {
      const top = f.zones.top;
      const z0 = top[0];
      const mixed = top.find((z) => z.mixed);
      const lead = mixed || z0;
      return {
        title: t('fd.zones.title'),
        lead: t('fd.zones.lead'),
        reading: t(mixed ? 'fd.zones.reading' : 'fd.zones.readingPlain', { zone: zoneLabel(lead), level: level(lead.level), parts: listText(zoneParts(lead)), players: num(lead.players, 0) }),
        stats: [],
        table: zonesTable(f),
        source: ['player_died_in_combat', 'player_died_exploration', 'player_damaged_exploration', 'platforming_section_ended', 'session_ended'],
      };
    },

    eliteLearning(f, r) {
      const E = f.elite;
      const T = f.tiers;
      const pts = E.points;
      return {
        title: t('fd.eliteLearning.title'),
        lead: t('fd.eliteLearning.lead', { death1: pct0(E.first.deathRate), death2: pct0(E.later.deathRate), common: pct0(T.common.firstDeathRate) }),
        reading: t('fd.eliteLearning.reading', { common: pct0(T.common.retryWin), boss: pct0(T.boss.retryWin), elite: pct0(T.elite.retryWin), hardest: E.hardest ? DH.ui.roster.encounterName(E.hardest.enc, true) : '–', rate: E.hardest ? pct0(E.hardest.rate) : '–' }),
        stats: [stat(pct0(T.common.retryWin), t('fd.stat.retryCommon')), stat(pct0(T.elite.retryWin), t('fd.stat.retryElite')), stat(pct0(T.boss.retryWin), t('fd.stat.retryBoss'))],
        block: () =>
          V.block(
            t('fd.eliteLearning.chart'),
            t('fd.eliteLearning.chart.cap'),
            V.lineChart({
              series: [{ name: t('fd.series.death'), points: pts.map((p) => ({ x: p.n, y: p.deathRate })) }],
              band: r.C01 ? r.C01.range : null,
              refs: [{ label: t('fd.eliteLearning.commonRef'), value: T.common.firstDeathRate }],
              markers: true,
              integerX: true,
              formatX: (v) => t('fd.eliteN', { n: num(v, 0) }),
              formatY: pct0,
              xLabel: t('fd.eliteOrder'),
              yDomain: [0, 100],
            })
          ),
        source: ['combat_ended'],
      };
    },

    dusk(f, r) {
      const D = f.dusk;
      const overlap = D.intervalWith && D.intervalWithout && !(D.intervalWith.high < D.intervalWithout.low || D.intervalWithout.high < D.intervalWith.low);
      const firstPre = D.preUnlockEncounters.length ? f.elite.byEncounter.find((e) => D.preUnlockEncounters.includes(e.enc)) : null;
      const reading = [t(overlap ? 'fd.dusk.readingOverlap' : 'fd.dusk.readingApart', { iWith: interval(D.intervalWith), iWithout: interval(D.intervalWithout) })];
      if (D.preUnlockEncounters.length) reading.push(t('fd.dusk.pre', { list: D.preUnlockEncounters.map((id) => DH.ui.roster.encounterName(id)).join(', '), level: level(firstPre ? firstPre.level : ''), rate: pct0(D.preUnlockDeathRate) }));
      reading.push(t('fd.dusk.close', { c06: r.C06 ? num(r.C06.value, 1) : '–' }));
      const items = [
        { label: t('fd.dusk.with'), sub: 'n = ' + num(D.withDusk, 0), value: D.deathWith, interval: D.intervalWith },
        { label: t('fd.dusk.without'), sub: 'n = ' + num(D.attempts - D.withDusk, 0), value: D.deathWithout, interval: D.intervalWithout },
      ];
      return {
        title: t('fd.dusk.title'),
        lead: t('fd.dusk.lead', { unlock: level(D.unlock), with: pct0(D.deathWith), nWith: num(D.withDusk, 0), without: pct0(D.deathWithout), nWithout: num(D.attempts - D.withDusk, 0), share: pct(D.withDuskShare) }),
        reading: reading.join(' '),
        stats: [stat(pct(D.withDuskShare), t('fd.stat.duskShare')), stat(num(D.users, 0) + ' / ' + num(D.eligible, 0), t('fd.stat.duskUsers'))],
        block: () => V.block(t('fd.dusk.chart'), t('fd.dusk.chart.cap'), V.barList({ items, format: pct0, domain: [0, 100] })),
        source: ['dusk_executed', 'combat_ended'],
      };
    },

    dodge(f, r) {
      const D = f.dodge;
      const S = f.skills;
      const q1 = D.quarters[0].rate;
      const q4 = D.quarters[3].rate;
      const reading = [t(q4 > q1 ? 'fd.dodge.readingUp' : 'fd.dodge.reading')];
      if (D.trapWindows) reading.push(t('fd.dodge.traps', { n: num(D.trapWindows, 0) }));
      return {
        title: t(q4 > q1 ? 'fd.dodge.titleUp' : 'fd.dodge.title'),
        lead: t('fd.dodge.lead', { gates: pct(S.rightShare), combat: pct0(S.inCombatShare), hits: num(D.hitsPer100, 0), q1: pct(q1), q4: pct(q4) }),
        reading: reading.join(' '),
        stats: [stat(pct(S.rightShare), t('fd.stat.gates')), stat(num(D.hitsPer100, 0), t('fd.stat.hits')), stat(pct(q1) + ' → ' + pct(q4), t('fd.stat.perfect'))],
        block: () =>
          V.block(
            t('fd.dodge.chart'),
            t('fd.dodge.chart.cap'),
            V.lineChart({ series: [{ name: t('fd.series.perfect'), points: D.quarters.map((q) => ({ x: q.q, y: q.rate })) }], markers: true, integerX: true, formatX: (v) => t('fd.quarter', { n: num(v, 0) }), formatY: pct, band: r.C04 ? r.C04.range : null, yDomain: [0, Math.max(5, (r.C04 && r.C04.range ? r.C04.range.max : 0) || 0, ...D.quarters.map((q) => q.rate || 0))] })
          ),
        source: ['dodge_window_resolved', 'player_damaged_in_combat', 'skill_gate_resolved', 'skill_executed'],
      };
    },

    funnel(f) {
      const F = f.funnel;
      const w = F.worst;
      const causes = Object.entries(F.quitCauses)
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => count('fd.cause.' + k, n));
      const reading = [t('fd.funnel.reading', { nf: num(F.notFinished, 0), quit: num(F.quitAfterDeath, 0), window: num(f.quitWindow, 0), causes: listText(causes) })];
      if (w && f.elite.firstMet && f.elite.firstMet.level === w.from) reading.push(t('fd.funnel.firstElite', { enc: DH.ui.roster.encounterName(f.elite.firstMet.enc), level: level(w.from) }));
      if (w && f.bottleneck.worst && f.bottleneck.worst.level === w.to) reading.push(t('fd.funnel.toWorst', { to: level(w.to) }));
      if (F.steps.some((s) => s.loss < 0)) reading.push(t('fd.funnel.skip'));
      const items = F.steps.map((s) => ({ label: level(s.level), value: s.players, sub: s.loss > 0 ? '−' + pct0(s.loss) : null })).concat([{ label: t('fd.funnel.end'), value: F.finished, sub: pct0(F.finishShare) }]);
      return {
        title: t('fd.funnel.title', { share: pct0(F.finishShare), from: w ? level(w.from) : '–', to: w ? level(w.to) : '–' }),
        lead: t('fd.funnel.lead', { n: num(F.started, 0), finished: num(F.finished, 0), from: w ? level(w.from) : '–', to: w ? level(w.to) : '–', lost: w ? num(w.lost, 0) : '–', prev: w ? num(w.lost + (F.steps.find((s) => s.level === w.to) || {}).players, 0) : '–', loss: w ? pct0(w.loss) : '–' }),
        reading: reading.join(' '),
        stats: [stat(num(F.finished, 0) + ' / ' + num(F.started, 0), t('fd.stat.finished')), stat(num(F.quitAfterDeath, 0) + ' / ' + num(F.notFinished, 0), t('fd.stat.quitAfterDeath'))],
        block: () => V.block(t('fd.funnel.chart'), t('fd.funnel.chart.cap'), V.barList({ items, format: (v) => num(v, 0), integer: true, domain: [0, Math.max(1, F.started)] })),
        source: ['level_started', 'session_ended', 'player_died_in_combat', 'player_died_exploration'],
      };
    },

    economy(f) {
      const X = f.exploration;
      const E = f.economy;
      const hm = E.hoardMax;
      const b = Object.fromEntries(E.upgradeBuckets.map((x) => [x.key, x]));
      const reading = [];
      reading.push(X.levelsOverTime ? count('fd.economy.over', X.levelsOverTime) : t('fd.economy.notLost', { idle: num(X.idleMedian, 0) }));
      if (X.coverageSide === 'below') reading.push(t('fd.economy.coverage', { coverage: pct(X.coverage) }));
      reading.push(t(E.upgradesHelp ? 'fd.economy.help' : 'fd.economy.noHelp', { b1: pct0(b['0-1'].deathRate), b2: pct0(b['2-3'].deathRate), b3: pct0(b['4+'].deathRate) }));
      const reasons = X.income.map((x) => ({ label: t('fd.reason.' + x.reason), value: x.share, sub: num(x.value, 0) }));
      return {
        title: t('fd.economy.title'),
        lead: t(hm ? 'fd.economy.lead' : 'fd.economy.leadPlain', { secrets: pct0(X.secretsEtherShare), found: pct0(X.secretsShare), level: level(E.hoardFrom), maxLevel: hm ? level(hm.level) : '–', balance: hm ? num(hm.medianEnd, 0) : '–', times: hm ? num(hm.medianEnd / hm.cost, 0) : '–', cost: hm ? num(hm.cost, 0) : '–' }),
        reading: reading.join(' '),
        stats: [stat(pct0(X.secretsEtherShare), t('fd.stat.secretsEther')), stat(pct0(X.secretsShare), t('fd.stat.found'))].concat(hm ? [stat(num(hm.medianEnd, 0), t('fd.stat.balance', { level: level(hm.level), cost: num(hm.cost, 0) }))] : []),
        block: () =>
          V.block(
            t('fd.economy.chart'),
            t('fd.economy.chart.cap'),
            V.views('fd.economy', [
              { key: 'income', label: t('fd.view.income'), render: () => V.barList({ items: reasons, format: pct0, domain: [0, 100] }) },
              { key: 'balance', label: t('fd.view.balance'), render: () => V.barList({ items: E.rows.map((row) => ({ label: level(row.level), values: [{ key: 'end', value: row.medianEnd }, { key: 'cost', value: row.cost }] })), keys: [{ key: 'end', label: t('fd.series.balance') }, { key: 'cost', label: t('fd.series.cost') }], format: (v) => num(v, 0) }) },
              { key: 'upgrades', label: t('fd.view.upgrades'), render: () => V.barList({ items: E.upgradeBuckets.map((x) => ({ label: t('fd.bucket', { key: x.key }), sub: 'n = ' + num(x.attempts, 0), value: x.deathRate })), format: pct0, domain: [0, 100] }) },
            ])
          ),
        source: ['ether_balance_changed', 'upgrade_purchased', 'combat_ended', 'level_ended'],
      };
    },
  };
  // endregion

  // region Zones
  function zonesTable(f) {
    const rows = f.zones.top.map((z, i) =>
      h('tr', null, h('td', { class: 'num' }, String(i + 1)), h('td', null, level(z.level)), h('td', null, zoneLabel(z)), h('td', { class: 'num' }, num(z.players, 0)), h('td', null, listText(zoneParts(z))))
    );
    return DH.dom.table(['#', t('fd.col.level'), t('fd.col.zone'), t('fd.col.players'), t('fd.col.events')], rows, { class: 'zones-table' });
  }

  /** Levels of the top zones, in order, with the zones of each one numbered as in the table. */
  function zoneLevels(f) {
    const out = [];
    f.zones.top.forEach((z, i) => {
      let entry = out.find((e) => e.level === z.level);
      if (!entry) out.push((entry = { level: z.level, zones: [] }));
      entry.zones.push({ n: i + 1, zone: z });
    });
    return out.slice(0, MAX_MAPS);
  }

  /** Map of one level with every adverse event and the numbered zones of the table. */
  function zoneMap(f, lv) {
    const map = DH.levelMaps && DH.levelMaps.levels ? DH.levelMaps.levels[lv.level] : null;
    const points = f.zones.all.filter((z) => z.level === lv.level).flatMap((z) => z.points);
    const used = MAP_KINDS.filter((k) => points.some((p) => p.kind === k));
    const kinds = used.map((k) => ({ key: k, label: t('fd.mapkind.' + k), series: MAP_SERIES[k] }));
    const markers = lv.zones.map(({ n, zone }) => ({ id: zoneLabel(zone), label: String(n), kind: 'zone', x: zone.x, z: zone.z, tip: [{ value: '#' + n + ' ' + zoneLabel(zone), label: listText(zoneParts(zone)) }] }));
    return V.block(
      t('fd.zones.map', { level: level(lv.level) }),
      t('fd.zones.map.cap'),
      V.cellMap({ points, kinds, cellM: DH.app.state.config.grid.cell_m, label: level(lv.level), map, markers })
    );
  }
  // endregion

  // region Zones as a picture
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ENEMY_ICON = { eliteDeath: 'CRYSTAL_ROCK_MOON', bossDeath: 'SHIELD_ROCK', combatDeath: 'BASIC_MELEE_SUN' };
  // Glyphs on a 24 x 24 grid for what has no enemy: spikes, a fall, a section flag and a quit.
  const GLYPH = {
    trap: [['path', { d: 'M1 21 L5.5 7 L10 21 Z M8 21 L12.5 4 L17 21 Z M15 21 L19 9 L23 21 Z', fill: 'currentColor' }]],
    fall: [['path', { d: 'M2 7 H11 V22', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }], ['path', { d: 'M17.5 3 V18 M13 13.5 L17.5 18 L22 13.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }]],
    sectionFail: [['path', { d: 'M5 2 V22', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round' }], ['path', { d: 'M6 3 H19 L15.5 8 L19 13 H6 Z', fill: 'currentColor' }]],
    quit: [['path', { d: 'M4 3 H14 V21 H4 Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linejoin': 'round' }], ['path', { d: 'M10 12 H22 M18.5 8.5 L22 12 L18.5 15.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }]],
  };
  // The groups a zone is told with: both trap kinds read as one.
  const ZONE_GROUPS = [
    { key: 'eliteDeath', kinds: ['eliteDeath'], series: MAP_SERIES.eliteDeath },
    { key: 'bossDeath', kinds: ['bossDeath'], series: MAP_SERIES.bossDeath },
    { key: 'combatDeath', kinds: ['combatDeath'], series: MAP_SERIES.combatDeath },
    { key: 'trap', kinds: ['trapHit', 'trapDeath'], series: MAP_SERIES.trapHit },
    { key: 'fall', kinds: ['fall'], series: MAP_SERIES.fall },
    { key: 'sectionFail', kinds: ['sectionFail'], series: MAP_SERIES.sectionFail },
    { key: 'quit', kinds: ['quit'], series: MAP_SERIES.quit },
  ];
  const GROUP_OF = Object.fromEntries(ZONE_GROUPS.flatMap((g) => g.kinds.map((k) => [k, g])));

  function sv(tag, attrs, children) {
    const el = root.document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
    for (const c of children || []) if (c) el.appendChild(c);
    return el;
  }

  function groupLabel(g) {
    return g.key === 'trap' ? t('fd.zones.kind.trap') : t('fd.mapkind.' + g.key);
  }

  /** The icon of an event group: the enemy for deaths in combat, a glyph for the rest. */
  function zoneIcon(g) {
    if (ENEMY_ICON[g.key]) return h('img', { class: 'zone-icon zone-icon-enemy', src: 'maps/enemies/' + ENEMY_ICON[g.key] + '.png', alt: '' });
    return h('span', { class: 'zone-icon' }, sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, GLYPH[g.key].map(([tag, attrs]) => sv(tag, attrs))));
  }

  function zoneCount(z, g) {
    return g.kinds.reduce((a, k) => a + (z.counts[k] || 0), 0);
  }

  /** Radius that holds most of the events of a zone, in metres. */
  function zoneRadius(z) {
    const d = z.points.map((p) => Math.hypot(p.x - z.x, p.z - z.z)).sort((a, b) => a - b);
    const p80 = d.length ? d[Math.min(d.length - 1, Math.floor(d.length * 0.8))] : 0;
    return Math.max(9, Math.min(26, p80 + 3));
  }

  /** The map of one level cropped around its critical zones, each one ringed and numbered. */
  function zonesMapSvg(f, lv) {
    const map = DH.levelMaps.levels[lv.level];
    const rings = lv.zones.map(({ n, zone }) => ({ n, zone, r: zoneRadius(zone) }));
    const pad = 22;
    let x0 = Math.min(...rings.map((r) => r.zone.x - r.r)) - pad;
    let x1 = Math.max(...rings.map((r) => r.zone.x + r.r)) + pad;
    let z0 = Math.min(...rings.map((r) => r.zone.z - r.r)) - pad;
    let z1 = Math.max(...rings.map((r) => r.zone.z + r.r)) + pad;
    // Widen the shorter side to a 3:2 frame, then keep it inside the map.
    const aspect = 1.5;
    if ((x1 - x0) / (z1 - z0) < aspect) {
      const grow = (z1 - z0) * aspect - (x1 - x0);
      x0 -= grow / 2;
      x1 += grow / 2;
    } else {
      const grow = (x1 - x0) / aspect - (z1 - z0);
      z0 -= grow / 2;
      z1 += grow / 2;
    }
    const shift = (a, b, lo, hi) => (b - a >= hi - lo ? [lo, hi] : a < lo ? [lo, lo + (b - a)] : b > hi ? [hi - (b - a), hi] : [a, b]);
    [x0, x1] = shift(x0, x1, map.x_min, map.x_max);
    [z0, z1] = shift(z0, z1, map.z_min, map.z_max);
    const u = (x1 - x0) / 800; // metres per pixel of an 800-wide picture
    const points = f.zones.all.filter((z) => z.level === lv.level).flatMap((z) => z.points);
    const svg = sv('svg', { viewBox: [x0, z0, x1 - x0, z1 - z0].join(' '), class: 'zones-map', role: 'img', 'aria-label': t('fd.zones.map', { level: level(lv.level) }) }, [
      sv('image', { href: map.image, x: map.x_min, y: map.z_min, width: map.x_max - map.x_min, height: map.z_max - map.z_min, preserveAspectRatio: 'none', class: 'zones-map-img' }),
      sv('rect', { x: x0, y: z0, width: x1 - x0, height: z1 - z0, class: 'zones-map-shade' }),
    ]);
    for (const p of points) {
      const g = GROUP_OF[p.kind];
      if (g) svg.appendChild(sv('circle', { cx: p.x, cy: p.z, r: 3.2 * u, class: 'zones-dot', style: 'fill:' + V.seriesColor(g.series) }));
    }
    for (const { n, zone, r } of rings) {
      svg.appendChild(sv('circle', { cx: zone.x, cy: zone.z, r, class: 'zones-ring-halo', 'stroke-width': 9 * u }));
      svg.appendChild(sv('circle', { cx: zone.x, cy: zone.z, r, class: 'zones-ring', 'stroke-width': 4 * u }));
      const bx = zone.x - r * 0.72;
      const bz = zone.z - r * 0.72;
      svg.appendChild(sv('circle', { cx: bx, cy: bz, r: 17 * u, class: 'zones-badge' }));
      const text = sv('text', { x: bx, y: bz + 6.5 * u, 'text-anchor': 'middle', class: 'zones-badge-text', 'font-size': 19 * u });
      text.textContent = String(n);
      svg.appendChild(text);
      // The main problem of the zone, as an icon on the opposite side of the ring.
      const top = ZONE_GROUPS.map((g) => [g, zoneCount(zone, g)]).sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] > 0) svg.appendChild(mapIcon(top[0], zone.x + r * 0.74, zone.z + r * 0.74, 22 * u));
    }
    return svg;
  }

  /** An event group drawn on the map: the enemy, or its glyph on a dark disc. */
  function mapIcon(g, cx, cz, rr) {
    const color = V.seriesColor(g.series);
    const disc = sv('circle', { cx, cy: cz, r: rr, class: 'zones-icon-disc', style: 'stroke:' + color });
    if (ENEMY_ICON[g.key]) {
      const s = rr * 1.7;
      return sv('g', { class: 'zones-icon' }, [disc, sv('image', { href: 'maps/enemies/' + ENEMY_ICON[g.key] + '.png', x: cx - s / 2, y: cz - s / 2, width: s, height: s })]);
    }
    const s = rr * 1.15;
    return sv('g', { class: 'zones-icon', style: 'color:' + color }, [disc, sv('svg', { x: cx - s / 2, y: cz - s / 2, width: s, height: s, viewBox: '0 0 24 24' }, GLYPH[g.key].map(([tag, attrs]) => sv(tag, attrs)))]);
  }

  /** The critical zones told with pictures: the ringed map and one card per zone with its events. */
  function zonesVisual(f) {
    const levels = zoneLevels(f);
    const main = levels.slice().sort((a, b) => b.zones.length - a.zones.length)[0];
    const hasMap = main && DH.levelMaps && DH.levelMaps.levels && DH.levelMaps.levels[main.level];
    const used = ZONE_GROUPS.filter((g) => f.zones.top.some((z) => zoneCount(z, g) > 0));
    const card = (z, i) =>
      h(
        'li',
        { class: 'zone-card' + (main && z.level !== main.level ? ' zone-card-away' : '') },
        h('span', { class: 'zone-num' }, String(i + 1)),
        h(
          'div',
          { class: 'zone-body' },
          h('div', { class: 'zone-head' }, h('strong', null, zoneLabel(z)), h('span', { class: 'zone-level' }, level(z.level)), h('span', { class: 'zone-players' }, count('fd.zones.players', z.players))),
          h(
            'div',
            { class: 'zone-chips' },
            used.filter((g) => zoneCount(z, g) > 0).map((g) => h('span', { class: 'zone-chip', style: '--kind:' + V.seriesColor(g.series), title: groupLabel(g) }, zoneIcon(g), h('strong', null, num(zoneCount(z, g), 0))))
          )
        )
      );
    const legend = h(
      'ul',
      { class: 'zones-legend' },
      used.map((g) => h('li', { style: '--kind:' + V.seriesColor(g.series) }, zoneIcon(g), h('span', null, groupLabel(g)))),
      h('li', { class: 'zones-legend-ring' }, h('span', { class: 'zones-legend-ring-mark', 'aria-hidden': 'true' }), h('span', null, t('fd.zones.ringLegend')))
    );
    return h(
      'div',
      { class: 'zones-visual' },
      h(
        'div',
        { class: 'zones-side' },
        h('figure', { class: 'zones-figure' }, hasMap ? zonesMapSvg(f, main) : null, hasMap ? h('figcaption', { class: 'zones-map-level' }, level(main.level)) : null),
        legend
      ),
      h('ol', { class: 'zone-cards' }, f.zones.top.map(card))
    );
  }
  // endregion

  // region Next steps
  function stepParams(s) {
    const p = s.params;
    const out = {};
    for (const [k, v] of Object.entries(p)) {
      if (k === 'level' || k === 'unlock') out[k] = v ? level(v) : '–';
      else if (['rate', 'max', 'min', 'hardestRate', 'share', 'with', 'without', 'value', 'first', 'last'].includes(k)) out[k] = k === 'first' || k === 'last' ? pct(v) : pct0(v);
      else if (typeof v === 'number') out[k] = num(v, 0);
      else if (typeof v === 'string') out[k] = DH.ui.roster.idsToNames(v, k === 'hardest');
      else out[k] = v;
    }
    return out;
  }

  function stepRows(f) {
    return f.steps.map((s, i) =>
      h(
        'tr',
        { class: 'step-' + s.priority },
        h('td', { class: 'num' }, String(i + 1)),
        h('td', null, h('span', { class: 'chip chip-priority-' + s.priority }, t('fd.priority.' + s.priority))),
        h('td', null, t('fd.step.' + s.key + '.action', stepParams(s))),
        h('td', null, t('fd.step.' + s.key + '.evidence', stepParams(s))),
        h('td', null, s.objective),
        h('td', null, s.kpis.length ? s.kpis.join(', ') : '–')
      )
    );
  }

  function stepsTable(f) {
    return DH.dom.table(['#', t('fd.col.priority'), t('fd.col.action'), t('fd.col.evidence'), t('fd.col.objectiveShort'), t('fd.col.control')], stepRows(f), { class: 'steps-table' });
  }
  // endregion

  // region Limitations
  function limitations(f, state) {
    const items = [];
    if (f.tiers.elite.attempts || f.tiers.boss.attempts) items.push(t('fd.limits.elite'));
    if (f.health && f.health.wins) items.push(t('fd.limits.health', { over: num(f.health.winsOver, 0), wins: num(f.health.wins, 0), under: num(f.health.deathsUnder, 0), deaths: num(f.health.deaths, 0) }));
    if (f.dodge.trapWindows) items.push(t('fd.limits.traps', { n: num(f.dodge.trapWindows, 0) }));
    if (f.exploration.levelsUnderTime.length) items.push(t('fd.limits.time', { list: listText(f.exploration.levelsUnderTime.map(level)) }));
    items.push(t('fd.limits.assoc'), t('fd.limits.person'));
    if (f.sample.analysed < 30) items.push(t('fd.limits.sample', { n: num(f.sample.analysed, 0), recorded: num(f.sample.recorded, 0), sessions: num(state.dataset.report.sessionsIncluded, 0), min: num(state.config.filters.min_active_s, 0) }));
    return items;
  }
  // endregion

  DH.ui = DH.ui || {};
  DH.ui.findings = { of, card, statusChip, verdictTable, conclusionText, overallText, objectiveName, matrixTable, zonesTable, zonesVisual, zoneLevels, zoneMap, stepsTable, limitations, STATUS_CLASS };
})(typeof window !== 'undefined' ? window : globalThis);
