/*
 * Report section: an academic report of the active analysis, written from the results.
 * Abstract, introduction, method, results by design objective, version comparison, discussion,
 * limitations, conclusions, references and appendices (event dictionary, alarm configuration
 * and every active alarm). Figures and tables are numbered in order; the figures are the Lab
 * views of each KPI. The browser prints it, or saves it as PDF, on A4 pages.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h, statusChip, formatValue, formatRange } = DH.dom;
  const V = DH.viz;

  const PREFS_KEY = 'dh.report';
  // KPIs whose maps (or section photos) are added as a second figure, and their position in the Lab.
  const MAP_VIEWS = { E01: 2, E02: 1, PL01: 3, PL02: 1 };

  const ui = Object.assign({ appendices: true }, readPrefs());

  function readPrefs() {
    try {
      const p = JSON.parse(root.localStorage.getItem(PREFS_KEY) || '{}');
      return { appendices: p.appendices !== false };
    } catch (e) {
      return {};
    }
  }

  function savePrefs() {
    try {
      root.localStorage.setItem(PREFS_KEY, JSON.stringify({ appendices: ui.appendices }));
    } catch (e) {
      /* preferences are optional */
    }
  }

  function t(key, params) {
    return DH.i18n.t(key, params);
  }

  function pick(obj) {
    return obj ? DH.i18n.pick(obj) : '';
  }

  function num(v, d) {
    return DH.i18n.number(v, d);
  }

  const pct = (v) => formatValue(v, '%');
  const P = () => DH.ui.presentation;

  /** "a, b y c" in the current language. */
  function listText(items) {
    if (items.length < 2) return items.join('');
    try {
      return new Intl.ListFormat(DH.i18n.lang, { type: 'conjunction' }).format(items);
    } catch (e) {
      return items.join(', ');
    }
  }

  /** Singular or plural text: key.one when n is 1 and, if withZero, key.zero when n is 0. */
  function count(key, n, params, withZero) {
    const k = withZero && n === 0 ? key + '.zero' : n === 1 ? key + '.one' : key;
    return t(k, Object.assign({ n: num(n, 0) }, params));
  }

  function quote(text) {
    return DH.i18n.lang === 'es' ? '«' + text + '»' : '“' + text + '”';
  }

  /** Objective without its code, as quoted in running text. */
  function objective(pillar) {
    return quote(pick(DH.kpiMeta.pillars[pillar].objective).replace(/^O\d+\.\s*/, ''));
  }

  /** Rule name inside a sentence: first letter in lower case, the rest as written. */
  function ruleText(meta, rule) {
    const s = pick(meta.rules[rule]);
    return s.charAt(0).toLowerCase() + s.slice(1);
  }

  function kpiName(id) {
    return pick(DH.kpiMeta.kpis[id].name) + ' (' + id + ')';
  }

  function valueText(r) {
    return formatValue(r.value, r.unit) + (r.unit === 'count' || r.unit === 'per_player' ? ' ' + DH.dom.unitLabel(r.unit) : '');
  }

  function longDate(ms) {
    return new Intl.DateTimeFormat(DH.i18n.lang === 'es' ? 'es-AR' : 'en-GB', { dateStyle: 'long' }).format(new Date(ms));
  }

  function eventCodes(events) {
    return events.map((e, k) => [k ? ', ' : '', h('code', null, e)]);
  }

  // region Numbered parts
  function newContext(state) {
    return { state, figure: 0, table: 0, toc: [] };
  }

  function section(ctx, number, title, children, opts) {
    const id = 'rep-' + String(number || title).replace(/[^A-Za-z0-9]+/g, '-');
    ctx.toc.push({ id, label: (number ? number + '. ' : '') + title, level: 1 });
    if (typeof children === 'function') children = children();
    return h('section', { class: 'rep-section' + (opts && opts.cls ? ' ' + opts.cls : ''), id }, h('h2', null, number ? number + '. ' + title : title), children);
  }

  function subsection(ctx, number, title, children, level) {
    const id = 'rep-' + String(number).replace(/\W/g, '-');
    if ((level || 2) === 2) ctx.toc.push({ id, label: number + ' ' + title, level: 2 });
    if (typeof children === 'function') children = children();
    return h('section', { class: 'rep-sub', id }, h(level === 3 ? 'h4' : 'h3', null, number + ' ' + title), children);
  }

  // Children may be passed as a function, so that the section enters the contents before
  // its subsections do.

  /** A Lab chart as a numbered figure: label and title above, note and source below. */
  function figure(ctx, block, source, sourceText) {
    if (!block || !block.querySelector) return null;
    ctx.figure++;
    const caption = block.querySelector('figcaption');
    const title = caption && caption.querySelector('strong') ? caption.querySelector('strong').textContent : '';
    const note = caption && caption.querySelector('.viz-caption') ? caption.querySelector('.viz-caption').textContent : '';
    if (caption) caption.remove();
    return h(
      'div',
      { class: 'rep-figure' },
      h('p', { class: 'rep-label' }, h('strong', null, t('rep.figure', { n: ctx.figure })), h('em', null, title)),
      block,
      h('p', { class: 'rep-note' }, h('em', null, t('rep.note') + '.'), ' ', note ? note + ' ' : '', source && source.length ? [t('rep.sourceEvents') + ' ', eventCodes(source), '.'] : sourceText || t('rep.sourceOwn'))
    );
  }

  /** A numbered table: label and title above, optional note below. */
  function table(ctx, title, headers, rows, note, cls) {
    ctx.table++;
    return h(
      'div',
      { class: 'rep-table' },
      h('p', { class: 'rep-label' }, h('strong', null, t('rep.table', { n: ctx.table })), h('em', null, title)),
      DH.dom.table(headers, rows.map((r) => (r instanceof root.Node ? r : h('tr', null, r.map((c, i) => h('td', { class: i && typeof c === 'string' && /^[−+±\d–]/.test(c) ? 'num' : null }, c))))), { class: cls || '' }),
      note ? h('p', { class: 'rep-note' }, h('em', null, t('rep.note') + '.'), ' ', note) : null
    );
  }

  function para(text) {
    return h('p', null, text);
  }
  // endregion

  // region Joint reading
  /** A table built elsewhere (the findings tables), numbered like the others. */
  function tableNode(ctx, title, node, note) {
    ctx.table++;
    return h(
      'div',
      { class: 'rep-table' },
      h('p', { class: 'rep-label' }, h('strong', null, t('rep.table', { n: ctx.table })), h('em', null, title)),
      node,
      note ? h('p', { class: 'rep-note' }, h('em', null, t('rep.note') + '.'), ' ', note) : null
    );
  }

  /** Findings of the joint analysis: answer to each objective, sources crossed and one subsection per finding. */
  function findingsSection(ctx, number) {
    const state = ctx.state;
    const F = DH.ui.findings;
    const f = F.of(state);
    if (!f) return null;
    return section(ctx, number, t('rep.findings'), () => {
      const crit = DH.findings.CRITERIA;
      const body = [
        para(t('rep.fd.p1', { radius: num(DH.findings.ZONE_RADIUS_M, 0) })),
        para(t('fd.verdicts.lead', { met: num(crit.met, 0), partial: num(crit.partial, 0) })),
        tableNode(ctx, t('rep.fd.verdicts'), F.verdictTable(f)),
        tableNode(ctx, t('rep.fd.matrix'), F.matrixTable(f), t('fd.matrix.note')),
      ];
      f.list.forEach((item, i) => {
        let c;
        try {
          c = F.card(state, item.id);
        } catch (e) {
          c = null;
        }
        if (!c) return;
        const sub = number + '.' + (i + 1);
        body.push(
          subsection(ctx, sub, c.title, () => {
            const parts = [para(c.lead)];
            if (c.table) {
              parts.push(tableNode(ctx, t('rep.fd.zones'), c.table));
              parts.push(para(c.reading));
              for (const lv of F.zoneLevels(f)) parts.push(figure(ctx, F.zoneMap(f, lv), c.source));
            } else {
              parts.push(para(c.reading));
              parts.push(figure(ctx, c.block(), c.source));
            }
            return parts;
          })
        );
      });
      return body;
    });
  }
  // endregion

  // region Text of the results
  function statusSentence(r) {
    const range = formatRange(r.range, r.unit);
    const active = r.alarms.filter((a) => a.triggered).length;
    if (r.status === 'no_data') return t('rep.kpi.noData');
    if (r.status === 'missing_reference') return t('rep.kpi.missing');
    const plus = active ? ' ' + t('rep.kpi.plusAlarms') : '';
    if (r.rowRanges) return levelsSentence(r) + plus;
    if (r.side === 'above' || r.side === 'below') return t('rep.kpi.' + r.side + (r.valueStatus === 'notice' ? 'Accepted' : ''), { range }) + plus;
    return t('rep.kpi.in', { range }) + plus;
  }

  /** Position of each level against its own range, for a KPI judged level by level. */
  function levelsSentence(r) {
    const dur = DH.dom.formatDuration;
    const judged = r.rows.filter((x) => x.range);
    const out = judged.filter((x) => x.side === 'above' || x.side === 'below');
    if (!out.length) return t(judged.length === 1 ? 'rep.kpi.levelsIn.one' : 'rep.kpi.levelsIn', { n: num(judged.length, 0) });
    const list = out.map((x) =>
      t('rep.kpi.levelOut', {
        level: DH.dom.levelName(x.key),
        side: t('rep.side.' + x.side),
        median: dur(x.median),
        range: dur(x.range.min) + '–' + dur(x.range.max),
      })
    );
    return t('rep.kpi.levelsOut', { n: num(out.length, 0), total: num(judged.length, 0), list: listText(list) });
  }

  function alarmSentence(id, groups) {
    const own = groups.filter((g) => g.id === id);
    if (!own.length) return null;
    const meta = DH.kpiMeta.kpis[id];
    const C = P().COMPARATOR;
    const parts = own.map((g) =>
      t(g.list.length === 1 ? 'rep.kpi.ruleOne' : 'rep.kpi.rule', {
        rule: ruleText(meta, g.rule),
        cases: num(g.list.length, 0),
        value: pct(g.worst.value),
        scope: P().scopeText(g.worst.key),
        comparator: C[g.worst.comparator],
        threshold: pct(g.worst.threshold),
        n: num(g.worst.n, 0),
      })
    );
    const total = own.reduce((a, g) => a + g.list.length, 0);
    return count('rep.kpi.alarms', total) + ' ' + parts.join('; ') + '.';
  }

  function kpiSubsection(ctx, number, id, groups) {
    const state = ctx.state;
    const r = state.output.results[id];
    const meta = DH.kpiMeta.kpis[id];
    const minPlayers = state.config.sample.min_players;
    let views = [];
    try {
      views = DH.ui.lab.kpiViews(state, id);
    } catch (e) {
      views = [h('p', { class: 'message message-alarm' }, t('lab.viewError', { error: e.message }))];
    }
    const hasValue = r.value !== null && r.value !== undefined;
    const result = (hasValue ? count('rep.kpi.value', r.players, { value: valueText(r) }) + ' ' + statusSentence(r) : t('rep.kpi.noValue')) + (r.reliable ? '' : ' ' + t('rep.kpi.provisional', { n: minPlayers }));
    const children = [
      para(pick(meta.measures) + ' ' + pick(meta.calculation)),
      h('p', null, h('span', { class: 'rep-status' }, DH.dom.kpiStatus(r, minPlayers)), ' ', result),
      alarmSentence(id, groups) ? para(alarmSentence(id, groups)) : null,
      (r.notes || []).length ? para(r.notes.map((n) => pick(DH.kpiMeta.notes[n])).join(' ')) : null,
      figure(ctx, views[0], meta.events),
    ];
    if (id in MAP_VIEWS && views[MAP_VIEWS[id]] && views[MAP_VIEWS[id]].querySelector('.multiples')) children.push(figure(ctx, views[MAP_VIEWS[id]], meta.events));
    return subsection(ctx, number, pick(meta.name) + ' (' + id + ')', children, 3);
  }
  // endregion

  // region Sections
  function titleBlock(state) {
    const rep = state.dataset.report;
    return h(
      'header',
      { class: 'rep-title' },
      h('p', { class: 'rep-course' }, t('pres.cover.course')),
      h('h1', null, t('rep.title')),
      h('p', { class: 'rep-subtitle' }, t('rep.subtitle')),
      h(
        'p',
        { class: 'rep-byline' },
        t('rep.byline', { date: longDate(Date.now()) }),
        h('br'),
        t('rep.data', { versions: state.records.map((r) => DH.ui.admin.versionName(r)).join(', '), n: num(rep.sessionsIncluded, 0), build: state.dataset.targetBuild || '–' })
      )
    );
  }

  function abstract(state, groups) {
    const out = state.output;
    const rep = state.dataset.report;
    const minPlayers = state.config.sample.min_players;
    const counts = DH.util.countBy(out.order, (id) => out.results[id].status);
    const parts = [];
    if (counts.get('ok')) parts.push(count('rep.abs.ok', counts.get('ok')));
    if (counts.get('notice')) parts.push(count('rep.abs.notice', counts.get('notice')));
    if (counts.get('alarm')) parts.push(count('rep.abs.alarm', counts.get('alarm')));
    if (counts.get('missing_reference')) parts.push(count('rep.abs.missing', counts.get('missing_reference')));
    if (counts.get('no_data')) parts.push(count('rep.abs.noData', counts.get('no_data')));
    const alarms = groups.reduce((a, g) => a + g.list.length, 0);
    const text = [
      t('rep.abs.aim'),
      t('rep.abs.sample', { build: state.dataset.targetBuild || '–', n: num(rep.sessionsIncluded, 0), total: num(rep.sessionsTotal, 0) }),
      t('rep.abs.results', { k: num(out.order.length, 0), list: listText(parts) }),
      alarms ? count('rep.abs.alarms', alarms, { rules: num(groups.length, 0) }) : t('rep.abs.noAlarms'),
      rep.sessionsIncluded < minPlayers ? t('rep.abs.exploratory', { min: minPlayers }) : '',
    ]
      .filter(Boolean)
      .join(' ');
    return h('section', { class: 'rep-abstract', id: 'rep-abstract' }, h('h2', null, t('rep.abstract')), para(text), h('p', { class: 'rep-keywords' }, h('em', null, t('rep.keywordsLabel') + ':'), ' ', t('rep.keywords')));
  }

  function introduction(ctx) {
    return section(ctx, 1, t('rep.intro'), [
      para(t('rep.intro.p1')),
      para(t('rep.intro.p2', { objectives: listText(Object.keys(DH.kpiMeta.pillars).map(objective)) })),
      para(t('rep.intro.p3') + (ui.appendices ? ' ' + t('rep.intro.p3app') : '')),
    ]);
  }

  function method(ctx) {
    const state = ctx.state;
    const rep = state.dataset.report;
    const dict = DH.eventDictionary;
    const out = state.output;
    const included = state.dataset.included;
    const active = included.map((s) => s.activeSeconds).filter(Number.isFinite);
    const levels = Array.isArray(dict.level_ids) ? dict.level_ids : [...new Set(included.flatMap((s) => s.levels))].sort();
    const validationRows = [
      [t('quality.rowsRead'), num(rep.rowsRead, 0)],
      [t('quality.filesMerged'), num(rep.filesMerged, 0)],
      [t('quality.duplicateEvents'), num(rep.duplicateEvents, 0)],
      [t('quality.knownEvents'), num(rep.knownEvents, 0)],
      [t('quality.unknownNames'), num(rep.unknownNames.reduce((a, u) => a + u.count, 0), 0)],
      [t('quality.propErrors'), num(rep.propErrors, 0)],
      [t('quality.withoutSession'), num(rep.eventsWithoutSession, 0)],
      [t('quality.included'), num(rep.sessionsIncluded, 0) + ' / ' + num(rep.sessionsTotal, 0)],
    ]
      .concat(rep.exclusions.map((x) => [t('reason.' + x.reason), num(x.count, 0)]))
      .concat([[t('quality.sampling'), num(rep.sampling.offIntervals, 0) + ' / ' + num(rep.sampling.intervals, 0)]]);
    const kpiRows = out.order.map((id) => {
      const r = out.results[id];
      const policy = state.config.kpis[id].policy || {};
      const sides = ['below', 'above'].filter((s) => policy[s] === 'alarm').map((s) => t('rep.side.' + s));
      return [kpiName(id), pick(DH.kpiMeta.pillars[DH.kpiMeta.kpis[id].pillar]), DH.dom.rangeText(r, true), sides.length ? listText(sides) : '–'];
    });
    const reached = levels.map((l) => ({ label: DH.ui.lab.levelName(l), value: included.filter((s) => s.levels.includes(l)).length }));
    return section(ctx, 2, t('rep.method'), () => [
      subsection(ctx, '2.1', t('rep.method.instrument'), [
        para(t('rep.method.instrument.p1', { events: num(Object.keys(dict.events).length, 0) })),
        h('p', null, t('rep.method.instrument.p2'), ' ', eventCodes(Object.keys(dict.common_props || {})), '. ', t('rep.method.instrument.p3')),
      ]),
      subsection(ctx, '2.2', t('rep.method.processing'), [
        para(t('rep.method.processing.p1', { min: state.config.filters.min_active_s })),
        para(t('rep.method.processing.p2')),
        table(ctx, t('rep.table.validation'), [t('rep.col.item'), t('rep.col.value')], validationRows, t('rep.table.validation.note')),
      ]),
      subsection(ctx, '2.3', t('rep.method.kpis'), [
        para(t('rep.method.kpis.p1')),
        para(t('rep.method.kpis.p2', { min: state.config.sample.min_players })),
        para(t('rep.method.kpis.p3')),
        table(ctx, t('rep.table.kpis'), [t('col.kpi'), t('rep.col.pillar'), t('col.expected'), t('rep.col.actionSide')], kpiRows, t('rep.table.kpis.note')),
      ]),
      subsection(ctx, '2.4', t('rep.method.sample'), [
        para(
          t('rep.method.sample.p1', {
            n: num(rep.sessionsIncluded, 0),
            total: num(rep.sessionsTotal, 0),
            minutes: num(active.reduce((a, b) => a + b, 0) / 60, 0),
            median: active.length ? num(DH.stats.median(active) / 60, 0) : '–',
            build: state.dataset.targetBuild || '–',
          })
        ),
        figure(ctx, V.block(t('pres.sample.reached'), t('pres.sample.reached.cap'), V.barList({ items: reached, format: (v) => num(v, 0), domain: [0, Math.max(1, included.length)], integer: true })), null),
      ]),
      participantsSubsection(ctx, included),
    ]);
  }

  const schemeMinutes = (sessions) => DH.participants.schemeMinutes(sessions);

  /** How the control scheme of each session was established, and the result. */
  function schemeSentence(sessions) {
    const counts = DH.util.countBy(sessions.filter((s) => s.controlScheme), (s) => s.controlScheme);
    const kbm = counts.get('keyboard_mouse') || 0;
    const pad = counts.get('gamepad') || 0;
    const m = schemeMinutes(sessions);
    const n = sessions.length;
    const base = t('rep.scheme.counts', { kbm: num(kbm, 0), pad: num(pad, 0) });
    if (!m.timed) return t('rep.scheme.start') + ' ' + base;
    const timed = m.timed === n ? t('rep.scheme.timedAll') : t('rep.scheme.timedSome', { timed: num(m.timed, 0), n: num(n, 0) });
    return timed + ' ' + base + ' ' + t('rep.scheme.minutes', { kbm: num(m.keyboard_mouse, 0), pad: num(m.gamepad, 0) });
  }

  /**
   * 2.5 Participants and equipment: how the control scheme was established, the most common
   * equipment, and a table with every characteristic that has data.
   */
  function participantsSubsection(ctx, included) {
    const summary = DH.participants.summarize(included);
    const n = summary.n;
    const dims = summary.dims.filter((d) => d.available);
    const top = (key) => {
      const d = summary.dims.find((x) => x.key === key);
      return d && d.available ? d.values[0] : null;
    };
    const parts = [];
    const os = top('os');
    const aspect = top('aspect');
    const mode = top('windowMode');
    const of = (v) => ({ n: num(v.count, 0), total: num(n, 0) });
    if (os) parts.push(t('rep.part.os', Object.assign({ value: os.value }, of(os))));
    if (aspect) parts.push(t('rep.part.aspect', Object.assign({ value: aspect.value }, of(aspect))));
    if (mode) parts.push(t('rep.part.window', Object.assign({ value: DH.dom.segmentLabel('windowMode', mode.value).toLowerCase() }, of(mode))));
    const hardware = summary.dims.some((d) => d.group === 'hardware' && d.available);
    const rows = [];
    for (const d of dims) {
      d.values.forEach((v, i) => {
        rows.push([i ? '' : t('part.dim.' + d.key), DH.dom.segmentLabel(d.key, v.value), num(v.count, 0), pct(v.share)]);
      });
    }
    return subsection(ctx, '2.5', t('part.title'), [
      para(t('rep.part.p1')),
      para(schemeSentence(included)),
      para([parts.length ? t('rep.part.screen', { list: listText(parts) }) : '', t(hardware ? 'rep.part.hardware' : 'rep.part.noHardware', { table: ctx.table + 1 })].filter(Boolean).join(' ')),
      table(ctx, t('rep.table.participants'), [t('part.col.characteristic'), t('part.col.value'), t('part.col.sessions'), t('part.col.share')], rows, t('rep.table.participants.note'), 'rep-small'),
    ]);
  }

  function resultsSection(ctx, groups) {
    const state = ctx.state;
    const out = state.output;
    const minPlayers = state.config.sample.min_players;
    const summaryRows = out.order.map((id) => {
      const r = out.results[id];
      return h(
        'tr',
        null,
        h('td', null, kpiName(id)),
        h('td', { class: 'num' }, valueText(r)),
        h('td', { class: 'num' }, DH.dom.rangeText(r)),
        h('td', null, DH.dom.rangeChip(r)),
        h('td', { class: 'num' }, num(r.players, 0) + (r.reliable ? '' : ' *')),
        h('td', { class: 'num' }, num(r.alarms.filter((a) => a.triggered).length, 0))
      );
    });
    const pillars = Object.keys(DH.kpiMeta.pillars);
    return section(ctx, 3, t('rep.results'), () => [
      para(t('rep.results.p1', { table: ctx.table + 1 })),
      table(ctx, t('rep.table.summary'), [t('col.kpi'), t('col.value'), t('col.expected'), t('col.range'), t('col.players'), t('col.alarms')], summaryRows, '* ' + t('provisional', { n: minPlayers }) + '.'),
      pillars.map((pillar, i) => {
        const number = '3.' + (i + 1);
        const ids = out.order.filter((id) => DH.kpiMeta.kpis[id].pillar === pillar);
        return subsection(ctx, number, pick(DH.kpiMeta.pillars[pillar]) + ': ' + pick(DH.kpiMeta.pillars[pillar].objective).replace(/^O\d+\.\s*/, ''), () => [
          pillar === 'combat' ? rosterIntro(ctx) : null,
          ids.map((id, k) => kpiSubsection(ctx, number + '.' + (k + 1), id, groups)),
        ]);
      }),
    ]);
  }

  /**
   * The enemies of the game (figure) and the composition and outcome of every encounter
   * (table), before the combat indicators that refer to them.
   */
  function rosterIntro(ctx) {
    if (!DH.ui.roster.available()) return null;
    const c = DH.ui.roster.catalog();
    const elite = c.encounters.filter((e) => e.tier === 'elite').map((e) => DH.ui.roster.encounterName(e.id, true));
    return [
      para(t('rep.roster.p1', { figure: ctx.figure + 1, table: ctx.table + 1, n: num(c.encounters.length, 0), enemies: num(c.types.length, 0), elite: num(elite.length, 0), list: listText(elite) })),
      figure(ctx, DH.ui.roster.rosterBlock(), [], t('rep.roster.source')),
      table(ctx, t('roster.composition'), DH.ui.roster.compositionHeaders(), DH.ui.roster.compositionRows(ctx.state), t('rep.roster.tableNote'), 'roster-table'),
    ];
  }

  function comparisonSection(ctx, number) {
    const state = ctx.state;
    const { base, other } = state.compare;
    ctx.table++;
    const tableNumber = ctx.table;
    const slot = h('div', null, h('p', { class: 'muted' }, t('compare.loading')));
    const lead = h('p', null, t('compare.body'));
    Promise.all([DH.app.comparison(base, other), DH.store.list()]).then(([cmp, versions]) => {
      if (!cmp) {
        slot.replaceChildren(h('p', { class: 'muted' }, t('compare.needTwo')));
        return;
      }
      const byId = new Map(versions.map((v) => [v.id, v]));
      const A = DH.ui.admin;
      const changed = cmp.rows.filter((r) => r.statusChanged).map((r) => kpiName(r.id));
      const closer = cmp.rows.filter((r) => r.trend === 'closer').length;
      const further = cmp.rows.filter((r) => r.trend === 'further').length;
      const distinct = cmp.rows.filter((r) => r.distinguishable).map((r) => kpiName(r.id));
      lead.textContent =
        t('rep.compare.p1', { base: A.versionName(byId.get(base)), other: A.versionName(byId.get(other)), a: num(cmp.base.dataset.report.sessionsIncluded, 0), b: num(cmp.other.dataset.report.sessionsIncluded, 0) }) +
        ' ' +
        t('rep.compare.trend', { closer: count('rep.compare.closer', closer, null, true), further: count('rep.compare.further', further, null, true) }) +
        ' ' +
        (changed.length ? t('rep.compare.changed', { list: listText(changed) }) : t('rep.compare.noChange')) +
        ' ' +
        (distinct.length ? t('rep.compare.distinct', { list: listText(distinct) }) : t('rep.compare.noDistinct'));
      const rows = cmp.rows.map((row) =>
        h(
          'tr',
          null,
          h('td', null, kpiName(row.id)),
          h('td', { class: 'num' }, formatValue(row.a.value, row.unit), row.a.value === null ? null : [' ', P().statusMark(row.a)]),
          h('td', { class: 'num' }, formatValue(row.b.value, row.unit), row.b.value === null ? null : [' ', P().statusMark(row.b)]),
          h('td', { class: 'num' }, A.diffText(row)),
          h('td', null, t('trend.' + row.trend)),
          h('td', null, A.intervalText(row))
        )
      );
      slot.replaceChildren(
        h(
          'div',
          { class: 'rep-table' },
          h('p', { class: 'rep-label' }, h('strong', null, t('rep.table', { n: tableNumber })), h('em', null, t('rep.table.compare'))),
          DH.dom.table([t('col.kpi'), t('compare.base'), t('compare.other'), t('compare.diff'), t('compare.trend'), t('compare.interval')], rows, { class: 'compare-table' }),
          h('p', { class: 'rep-note' }, h('em', null, t('rep.note') + '.'), ' ', t('compare.footnote', { n: state.config.sample.min_players }) + ' ' + t('pres.compare.method'))
        )
      );
    });
    return section(ctx, number, t('compare.title'), [lead, slot]);
  }

  function discussion(ctx, number, groups) {
    const state = ctx.state;
    const out = state.output;
    const blocks = [];
    Object.keys(DH.kpiMeta.pillars).forEach((pillar) => {
      const ids = out.order.filter((id) => DH.kpiMeta.kpis[id].pillar === pillar);
      const by = (s) => ids.filter((id) => out.results[id].status === s);
      const parts = [];
      if (by('ok').length) parts.push(count('rep.disc.ok', by('ok').length));
      if (by('notice').length) parts.push(count('rep.disc.notice', by('notice').length));
      if (by('alarm').length) parts.push(count('rep.disc.alarm', by('alarm').length));
      if (by('missing_reference').length + by('no_data').length) parts.push(count('rep.disc.unrated', by('missing_reference').length + by('no_data').length));
      const items = [];
      for (const id of by('alarm').concat(by('notice'))) {
        const r = out.results[id];
        const meta = DH.kpiMeta.kpis[id];
        const rules = groups.filter((g) => g.id === id).map((g) => ruleText(meta, g.rule));
        let text;
        if (r.side === 'above' || r.side === 'below') text = pick(meta[r.side]) + (rules.length ? ' ' + t('rep.disc.alsoRules', { rules: listText(rules) }) : '');
        else text = t('rep.disc.rules', { rules: listText(rules) });
        items.push(h('li', null, h('strong', null, kpiName(id) + '. '), text));
      }
      blocks.push(
        h('h3', null, pick(DH.kpiMeta.pillars[pillar])),
        para(t('rep.disc.pillar', { objective: objective(pillar), n: num(ids.length, 0), list: listText(parts) })),
        items.length ? h('ul', { class: 'rep-list' }, items) : null
      );
    });
    const cases = DH.kpiMeta.decisionCases;
    const triggered = out.decisions.filter((d) => d.triggered);
    blocks.push(
      h('h3', null, t('decisions.title')),
      triggered.length
        ? [para(t('rep.disc.cases')), h('ul', { class: 'rep-list' }, triggered.map((d) => h('li', null, pick(cases.find((c) => c.id === d.id).text))))]
        : para(t('rep.disc.noCases'))
    );
    return section(ctx, number, t('rep.discussion'), [para(t('rep.disc.p1'))].concat(blocks));
  }

  function limitations(ctx, number) {
    const state = ctx.state;
    const rep = state.dataset.report;
    const minPlayers = state.config.sample.min_players;
    const items = [];
    if (rep.sessionsIncluded < minPlayers) items.push(t('pres.limits.sample', { n: num(rep.sessionsIncluded, 0), min: minPlayers }));
    items.push(t('pres.limits.validation', { excluded: num(rep.sessionsTotal - rep.sessionsIncluded, 0), total: num(rep.sessionsTotal, 0), share: pct(rep.excludedShare), min: state.config.filters.min_active_s }));
    items.push(t('pres.limits.attempts'), t('pres.limits.sampling'), t('pres.limits.cells'), t('pres.limits.build', { build: state.dataset.targetBuild || '–' }), t('rep.limits.config'));
    if (schemeMinutes(state.dataset.included).timed < state.dataset.included.length) items.push(t('rep.limits.scheme'));
    const f = DH.ui.findings.of(state);
    if (f) items.push(...DH.ui.findings.limitations(f, state));
    return section(ctx, number, t('pres.limits.title'), h('ul', { class: 'rep-list' }, items.map((x) => h('li', null, x))));
  }

  function conclusions(ctx, number) {
    const state = ctx.state;
    const out = state.output;
    const minPlayers = state.config.sample.min_players;
    const alarm = out.order.filter((id) => out.results[id].status === 'alarm');
    const ok = out.order.filter((id) => out.results[id].status === 'ok');
    const steps = [];
    for (const pillar of Object.keys(DH.kpiMeta.pillars)) {
      const ids = out.order.filter((id) => DH.kpiMeta.kpis[id].pillar === pillar);
      const a = ids.filter((id) => out.results[id].status === 'alarm');
      if (a.length) steps.push(t('pres.next.pillar', { pillar: pick(DH.kpiMeta.pillars[pillar]), n: a.length, total: ids.length, list: a.join(', ') }));
    }
    const missing = out.order.filter((id) => out.results[id].status === 'missing_reference');
    if (missing.length) steps.push(t('pres.next.reference', { list: missing.map((id) => pick(DH.kpiMeta.kpis[id].name)).join(', ') }));
    if (state.dataset.report.sessionsIncluded < minPlayers) steps.push(t('pres.next.sample', { n: minPlayers }));
    steps.push(t('pres.next.compare'));
    const F = DH.ui.findings;
    const f = F.of(state);
    const opening = [
      para(count('rep.concl.p1', alarm.length, { total: num(out.order.length, 0) }, true) + ' ' + count('rep.concl.ok', ok.length, { list: listText(ok.map((id) => pick(DH.kpiMeta.kpis[id].name))) }, true)),
      para(state.dataset.report.sessionsIncluded < minPlayers ? t('rep.concl.exploratory', { min: minPlayers }) : t('rep.concl.sample')),
    ];
    if (!f) return section(ctx, number, t('pres.conclusions.title'), opening.concat([h('h3', null, t('pres.next.title')), h('ol', { class: 'rep-list' }, steps.map((s) => h('li', null, s)))]));
    const objectives = f.verdicts.map((v) =>
      h('p', null, h('strong', null, F.objectiveName(v.objective) + ' '), F.statusChip(v.status), ' ', F.conclusionText(v))
    );
    return section(ctx, number, t('pres.conclusions.title'), () =>
      opening.concat(objectives, [
        para(F.overallText(f)),
        h('h3', null, t('pres.next.title')),
        para(t('fd.steps.lead')),
        tableNode(ctx, t('rep.fd.steps'), F.stepsTable(f)),
      ])
    );
  }

  function references(ctx) {
    return section(
      ctx,
      '',
      t('pres.refs.title'),
      h(
        'ul',
        { class: 'ref-list rep-refs' },
        h('li', null, 'Efron, B., & Tibshirani, R. J. (1993). ', h('em', null, 'An introduction to the bootstrap'), '. Chapman & Hall.'),
        h('li', null, 'Newcombe, R. G. (1998). Interval estimation for the difference between independent proportions: comparison of eleven methods. ', h('em', null, 'Statistics in Medicine, 17'), '(8), 873–890.'),
        h('li', null, t('pres.refs.talo'))
      )
    );
  }

  function appendixEvents(ctx) {
    const dict = DH.eventDictionary;
    const rows = Object.keys(dict.events)
      .sort()
      .map((name) => {
        const ev = dict.events[name];
        const props = Object.keys(ev.props || {});
        const kpis = (ev.kpis || []).map((k) => (k === 'Segmentation' ? t('rep.segmentation') : k));
        return [h('code', null, name), props.length ? props.join(', ') : '–', kpis.join(', ') || '–'];
      });
    return section(ctx, '', t('rep.appA'), [para(t('rep.appA.p1')), table(ctx, t('rep.table.events'), [t('rep.col.event'), t('rep.col.props'), t('rep.col.kpis')], rows, null, 'rep-small')], { cls: 'rep-appendix' });
  }

  function appendixConfig(ctx) {
    const state = ctx.state;
    const rows = state.output.order.map((id) => {
      const meta = DH.kpiMeta.kpis[id];
      const cfg = state.config.kpis[id];
      const params = Object.keys(cfg.alarms || {}).map((k) => {
        const pm = (meta.params || {})[k];
        const unit = pm && pm.unit === '%' ? ' %' : pm && pm.unit === 's' ? ' s' : '';
        const v = cfg.alarms[k];
        return (pm ? pick(pm.label) : k) + ': ' + num(v, Number.isInteger(v) ? 0 : 1) + unit;
      });
      return [kpiName(id), DH.dom.rangeText(state.output.results[id], true), params.join('; ') || '–'];
    });
    return section(ctx, '', t('rep.appB'), [para(t('rep.appB.p1', { min: state.config.sample.min_players, active: state.config.filters.min_active_s })), table(ctx, t('rep.table.config'), [t('col.kpi'), t('col.expected'), t('rep.col.params')], rows, null, 'rep-small')], { cls: 'rep-appendix' });
  }

  function appendixAlarms(ctx) {
    const out = ctx.state.output;
    const C = P().COMPARATOR;
    const rows = [];
    for (const id of out.order) {
      const meta = DH.kpiMeta.kpis[id];
      for (const a of out.results[id].alarms.filter((x) => x.triggered)) {
        rows.push([kpiName(id), pick(meta.rules[a.rule]), P().scopeText(a.key), pct(a.value), C[a.comparator] + ' ' + pct(a.threshold), num(a.n, 0) + (a.provisional ? ' *' : '')]);
      }
    }
    const body = rows.length
      ? table(ctx, t('rep.table.alarms'), [t('col.kpi'), t('pres.alarms.rule'), t('lab.scope'), t('lab.observed'), t('lab.threshold'), 'n'], rows, t('rep.alarms.note'), 'rep-small')
      : para(t('alarms.none'));
    return section(ctx, '', t('rep.appC'), body, { cls: 'rep-appendix' });
  }
  // endregion

  function contents(ctx) {
    const go = (id) => (e) => {
      e.preventDefault();
      const el = root.document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    return h(
      'nav',
      { class: 'rep-toc', 'aria-label': t('rep.contents') },
      h('h2', null, t('rep.contents')),
      h('ol', null, ctx.toc.map((e) => h('li', { class: 'toc-' + e.level }, h('a', { href: '#report', onclick: go(e.id) }, e.label))))
    );
  }

  // Printing always uses the light theme; the chosen theme returns afterwards. Charts read
  // their colours from CSS variables, so they follow without being drawn again.
  let printTheme = null;
  function listenPrint() {
    if (listenPrint.done) return;
    listenPrint.done = true;
    root.addEventListener('beforeprint', () => {
      const html = root.document.documentElement;
      printTheme = html.dataset.theme;
      html.dataset.theme = 'day';
    });
    root.addEventListener('afterprint', () => {
      if (printTheme) root.document.documentElement.dataset.theme = printTheme;
      printTheme = null;
    });
  }

  function render(state) {
    listenPrint();
    const main = h('main', { class: 'page report' });
    if (!state.output) {
      main.appendChild(DH.dom.card(t('nav.report'), t('rep.noData'), h('a', { href: '#admin', class: 'button' }, t('nav.admin')), { wide: true }));
      return main;
    }
    const ctx = newContext(state);
    const groups = P().alarmGroups(state.output);
    const { base, other } = state.compare;
    const hasCompare = base && other && base !== other;
    let n = 4;
    const body = [introduction(ctx), method(ctx), resultsSection(ctx, groups)];
    if (DH.ui.findings.of(state)) body.push(findingsSection(ctx, n++));
    if (hasCompare) body.push(comparisonSection(ctx, n++));
    body.push(discussion(ctx, n++, groups), limitations(ctx, n++), conclusions(ctx, n++), references(ctx));
    if (ui.appendices) body.push(appendixEvents(ctx), appendixConfig(ctx), appendixAlarms(ctx));
    const toolbar = h(
      'div',
      { class: 'rep-toolbar' },
      h('button', { type: 'button', onclick: () => root.print() }, t('rep.print')),
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: ui.appendices,
          onchange: (e) => {
            ui.appendices = e.target.checked;
            savePrefs();
            DH.app.render();
          },
        }),
        ' ',
        t('rep.appendices')
      ),
      h('span', { class: 'muted' }, t('rep.auto'))
    );
    main.append(toolbar, h('article', { class: 'rep-paper', lang: DH.i18n.lang }, titleBlock(state), abstract(state, groups), contents(ctx), body));
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.report = { render };
})(typeof window !== 'undefined' ? window : globalThis);
