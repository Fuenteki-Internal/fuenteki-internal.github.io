/*
 * Presentation section: the results of the analysis as a sequence of slides for an oral
 * presentation, or as one continuous document. Every slide is built from the same results as
 * the Lab and the Administration section, so its figures always match the loaded data.
 *
 * Slides are laid out at 1280 × 720 and scaled to the available space; in full screen they
 * fill the screen. On narrow screens, and in the document mode, they reflow to the width of
 * the page instead. Keys: arrows, Page Up / Page Down and space move between slides, Home and
 * End go to the first and last one, F toggles full screen.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h, formatValue } = DH.dom;
  const V = DH.viz;

  const W = 1280;
  const H = 720;
  const FLUID_BELOW = 760;
  const PREFS_KEY = 'dh.presentation';
  // KPIs whose maps get a slide of their own, and the position of the map view in the Lab.
  const MAP_VIEWS = { E01: 2, E02: 1, PL01: 3, PL02: 1 };
  // Section photos shown on their slide: the ones with the most failed attempts.
  const SECTION_PHOTOS = 6;
  const COMPARATOR = { '>': '>', '>=': '≥', '<': '<', '<=': '≤' };
  // A bar chart with more rows than this is shown in two columns on its slide.
  const SPLIT_ROWS = 14;

  const ui = Object.assign({ index: 0, count: 0, mode: 'slides', deviations: false }, readPrefs());
  let current = null;
  let printing = false;

  function readPrefs() {
    try {
      const p = JSON.parse(root.localStorage.getItem(PREFS_KEY) || '{}');
      return { mode: p.mode === 'document' ? 'document' : 'slides', deviations: !!p.deviations };
    } catch (e) {
      return {};
    }
  }

  function savePrefs() {
    try {
      root.localStorage.setItem(PREFS_KEY, JSON.stringify({ mode: ui.mode, deviations: ui.deviations }));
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

  function kpiTitle(id) {
    return [pick(DH.kpiMeta.kpis[id].name), ' ', h('span', { class: 'kpi-code' }, id)];
  }

  function pillarOf(id) {
    return DH.kpiMeta.kpis[id].pillar;
  }

  function pillarKicker(pillar) {
    const p = DH.kpiMeta.pillars[pillar];
    return pick(p) + ' · ' + pick(p.objective);
  }

  function scopeText(key) {
    return key
      ? String(key)
          .split('|')
          .map((k) => (/^level_\d+$/.test(k) ? DH.ui.lab.levelName(k) : DH.ui.roster.idsToNames(k, true)))
          .join(' · ')
      : t('lab.allPlayers');
  }

  function longDate(ms) {
    return new Intl.DateTimeFormat(DH.i18n.lang === 'es' ? 'es-AR' : 'en-GB', { dateStyle: 'long' }).format(new Date(ms));
  }

  /**
   * Long bar charts (one bar per encounter, for example) do not fit the height of a slide:
   * the rows are divided between the chart and a copy of its frame placed beside it. The rows
   * are moved, not copied, so they keep their tooltips; grid, expected band and axis use
   * percentages and are the same in both halves.
   */
  function splitLongBars(fig) {
    if (!fig || !fig.querySelectorAll) return fig;
    // Another view of the chart (DH.viz.views): split it again and fit the slide to it.
    if (!fig.dataset.splitWatch) {
      fig.dataset.splitWatch = '1';
      fig.addEventListener('viz-switch', () => {
        splitLongBars(fig);
        const slide = fig.closest('.slide');
        if (slide) fitSoon(slide);
      });
    }
    const bars = fig.querySelectorAll('.bars');
    if (bars.length !== 1) return fig;
    const rows = [...bars[0].querySelectorAll(':scope > .bars-plot > .bars-row')];
    if (rows.length <= SPLIT_ROWS) return fig;
    const copy = bars[0].cloneNode(true);
    copy.querySelectorAll(':scope > .bars-plot > .bars-row').forEach((r) => r.remove());
    const plot = copy.querySelector('.bars-plot');
    rows.slice(Math.ceil(rows.length / 2)).forEach((r) => plot.appendChild(r));
    const pair = h('div', { class: 'bars-split' });
    bars[0].replaceWith(pair);
    pair.append(bars[0], copy);
    return fig;
  }

  /** A status as a coloured symbol with its name as tooltip, for dense tables. */
  function statusMark(r) {
    const icon = r.status === 'missing_reference' || r.status === 'no_data' ? '–' : DH.dom.SIDE_ICON[r.side || 'none'];
    return h('span', { class: 'status-mark mark-' + r.status, title: t('status.' + r.status), 'aria-label': t('status.' + r.status) }, icon);
  }

  /** Wraps content that is scaled down when it does not fit in its slide (see fitSlide). */
  const GROW_MAX = 1.35;

  function fitBox(cls, content) {
    return h('div', { class: 'fit ' + (cls || '') }, h('div', { class: 'fit-inner' }, content));
  }

  // region Slides
  function cover(state) {
    const rep = state.dataset.report;
    const fact = (label, value) => h('div', null, h('dt', null, label), h('dd', null, value));
    return {
      kind: 'cover',
      nav: t('pres.cover.nav'),
      body: [
        h('p', { class: 'cover-kicker' }, t('pres.cover.course')),
        h('h1', { class: 'cover-title' }, 'Duskheir'),
        h('p', { class: 'cover-sub' }, t('pres.cover.subtitle')),
        h(
          'dl',
          { class: 'cover-facts' },
          fact(t('pres.cover.team'), 'Fuenteki'),
          fact(t('pres.cover.sample'), t('pres.cover.sampleValue', { n: num(rep.sessionsIncluded, 0), build: state.dataset.targetBuild || '–' })),
          fact(t('pres.cover.date'), longDate(Date.now()))
        ),
      ],
    };
  }

  function objectives(state) {
    const pillars = Object.keys(DH.kpiMeta.pillars);
    return {
      kind: 'objectives',
      nav: t('pres.objectives.title'),
      kicker: t('pres.kicker.frame'),
      title: t('pres.objectives.title'),
      body: [
        h('div', { class: 'objectives-head' }, h('p', { class: 'slide-lead objectives-lead' }, t('pres.objectives.lead')), gameplayClip('combat_duskheir', t('pres.objectives.clip'))),
        fitBox(
          'objectives-pillars',
          h(
            'div',
            { class: 'pillar-grid' },
            pillars.map((p) =>
              h(
                'div',
                { class: 'pillar pillar-' + p },
                h('h3', null, pick(DH.kpiMeta.pillars[p])),
                h('p', { class: 'pillar-objective' }, pick(DH.kpiMeta.pillars[p].objective)),
                h('ul', { class: 'pillar-kpis' }, state.output.order.filter((id) => pillarOf(id) === p).map((id) => h('li', null, kpiTitle(id))))
              )
            )
          )
        ),
      ],
    };
  }

  /** A short muted loop of gameplay (img/<name>.mp4, with img/<name>.jpg as poster). The poster is what prints. */
  function gameplayClip(name, label) {
    const video = h('video', { class: 'gameplay-clip', src: 'img/' + name + '.mp4', poster: 'img/' + name + '.jpg', autoplay: '', loop: '', muted: '', playsinline: '', preload: 'auto', 'aria-label': label });
    // The muted attribute set from script does not mute the element: autoplay needs the property.
    video.muted = true;
    video.play().catch(() => {});
    return video;
  }

  function pipeline(state) {
    const rep = state.dataset.report;
    const out = state.output;
    const alarms = out.order.reduce((acc, id) => acc + out.results[id].alarms.filter((a) => a.triggered).length, 0);
    const steps = [
      ['game', num(Object.keys(DH.eventDictionary.events).length, 0), t('pres.flow.game.figure')],
      ['export', num(rep.rowsRead, 0), t('pres.flow.export.figure')],
      ['validation', num(rep.sessionsIncluded, 0) + ' / ' + num(rep.sessionsTotal, 0), t('pres.flow.validation.figure')],
      ['kpis', num(out.order.length, 0), t('pres.flow.kpis.figure')],
      ['alarms', num(alarms, 0), t('pres.flow.alarms.figure')],
    ];
    const checks = [[t('quality.sampling'), num(rep.sampling.offIntervals, 0) + ' / ' + num(rep.sampling.intervals, 0)]];
    return {
      kind: 'pipeline',
      nav: t('pres.flow.title'),
      kicker: t('pres.kicker.method'),
      title: t('pres.flow.title'),
      body: [
        h(
          'ol',
          { class: 'flow' },
          steps.map(([key, figure, label], i) =>
            h(
              'li',
              { class: 'flow-step' },
              h('span', { class: 'flow-index', 'aria-hidden': 'true' }, String(i + 1)),
              h('h3', null, t('pres.flow.' + key)),
              h('div', { class: 'flow-figure' }, h('strong', null, figure), h('span', null, label))
            )
          )
        ),
        h('dl', { class: 'flow-checks' }, h('div', { class: 'flow-checks-title' }, t('pres.flow.checks')), checks.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
      ],
    };
  }

  function sample(state) {
    const included = state.dataset.included;
    const n = included.length;
    const minPlayers = state.config.sample.min_players;
    const active = included.map((s) => s.activeSeconds).filter(Number.isFinite);
    const minutes = (v) => num(v / 60, 0) + ' min';
    const levels = Array.isArray(DH.eventDictionary.level_ids) ? DH.eventDictionary.level_ids : [...new Set(included.flatMap((s) => s.levels))].sort();
    const reached = levels.map((l) => ({ label: DH.ui.lab.levelName(l), value: included.filter((s) => s.levels.includes(l)).length }));
    return {
      kind: 'sample',
      nav: t('pres.sample.title'),
      kicker: t('pres.kicker.method'),
      title: t('pres.sample.title'),
      body: [
        h(
          'div',
          { class: 'sample-layout' },
          h(
            'div',
            { class: 'sample-stats' },
            V.stat(t('pres.sample.players'), num(n, 0), t('lab.ofLoaded', { n: num(state.dataset.report.sessionsTotal, 0) })),
            V.stat(t('pres.sample.activeTotal'), minutes(active.reduce((a, b) => a + b, 0))),
            V.stat(t('pres.sample.activeMedian'), active.length ? minutes(DH.stats.median(active)) : '–'),
            V.stat(t('pres.sample.build'), state.dataset.targetBuild || '–'),
            n < minPlayers ? h('p', { class: 'slide-note' }, t('provisional', { n: minPlayers }) + '. ' + t('lab.provisionalNote')) : null
          ),
          fitBox(
            'slide-fig fit-grow',
            h(
              'div',
              { class: 'viz-stack' },
              V.block(t('pres.sample.reached'), t('pres.sample.reached.cap'), V.barList({ items: reached, format: (v) => num(v, 0), domain: [0, Math.max(1, n)], integer: true }))
            )
          )
        ),
      ],
    };
  }

  /**
   * Participants and equipment: who played and on what. Not a KPI; it describes the sample.
   * One small bar chart per characteristic with data (control scheme, experience group,
   * screen and window, hardware when the build records it).
   */
  function participantsSlide(state) {
    const summary = DH.participants.summarize(state.dataset.included);
    const n = summary.n;
    const m = summary.minutes;
    // Six charts at most, each bar with its count only. Control scheme and memory use the
    // short names of the slide.
    const keys = ['controlScheme', 'ram', 'resolution', 'windowMode', 'refreshHz', 'os', 'cpuCores'];
    const label = (key, value) => {
      const short = 'pres.part.' + key + '.' + value;
      return (key === 'controlScheme' || key === 'ram') && t(short) !== short ? t(short) : DH.dom.segmentLabel(key, value);
    };
    const blocks = keys
      .map((key) => summary.dims.find((d) => d.key === key))
      .filter((d) => d && d.available)
      .slice(0, 6)
      .map((d) => V.block(t('part.dim.' + d.key), null, V.barList({ items: d.values.slice(0, 5).map((v) => ({ label: label(d.key, v.value), value: v.count })), format: (v) => num(v, 0), domain: [0, Math.max(1, n)], integer: true })));
    const hardware = summary.dims.some((d) => d.group === 'hardware' && d.available);
    return {
      kind: 'participants',
      nav: t('part.title'),
      kicker: t('pres.kicker.method'),
      title: t('part.title'),
      body: [
        h('p', { class: 'slide-lead' }, t('pres.part.lead', { n: num(n, 0) }) + ' ' + (m.timed ? t('pres.part.scheme') : t('pres.part.schemeStart'))),
        fitBox('slide-fig', h('div', { class: 'part-grid' }, blocks)),
        hardware ? null : h('p', { class: 'slide-note' }, t('pres.part.noHardware')),
      ],
      source: ['session_started', 'session_ended', 'META_*'],
    };
  }

  /** The board of the Dashboard section: every KPI with its value, range and alarms. */
  function boardSlide(state) {
    const board = DH.ui.dashboard.board(state);
    // On a slide the tiles are not links to the Lab.
    for (const a of board.querySelectorAll('a[href]')) a.removeAttribute('href');
    return {
      kind: 'board',
      nav: t('pres.board.title'),
      kicker: t('pres.kicker.results'),
      title: t('pres.board.title'),
      body: fitBox('slide-board', board),
    };
  }

  function results(state) {
    const out = state.output;
    const minPlayers = state.config.sample.min_players;
    const counts = DH.util.countBy(out.order, (id) => out.results[id].valueStatus || out.results[id].status);
    const withAlarms = out.order.filter((id) => out.results[id].alarms.some((a) => a.triggered)).length;
    const group = (pillar) =>
      h(
        'div',
        { class: 'result-group' },
        h('h3', null, pick(DH.kpiMeta.pillars[pillar])),
        h(
          'ul',
          { class: 'result-list' },
          out.order
            .filter((id) => pillarOf(id) === pillar)
            .map((id) => {
              const r = out.results[id];
              return h(
                'li',
                null,
                h('span', { class: 'result-name' }, kpiTitle(id)),
                h('span', { class: 'result-value' }, formatValue(r.value, r.unit)),
                DH.dom.kpiStatus(r, minPlayers)
              );
            })
        )
      );
    const pillars = Object.keys(DH.kpiMeta.pillars);
    const half = Math.ceil(pillars.length / 2);
    return {
      kind: 'results',
      nav: t('pres.results.title'),
      kicker: t('pres.kicker.results'),
      title: t('pres.results.title'),
      body: [
        h(
          'p',
          { class: 'status-counts' },
          ['ok', 'notice', 'alarm', 'missing_reference', 'no_data']
            .filter((s) => counts.get(s))
            .map((s) => h('span', { class: 'chip chip-' + s }, t('range.' + s) + ': ' + num(counts.get(s), 0)))
            .concat(withAlarms ? [h('span', { class: 'chip chip-alarms' }, t('dash.withAlarms') + ': ' + num(withAlarms, 0))] : [])
        ),
        h(
          'div',
          { class: 'results-layout' },
          fitBox('', h('div', { class: 'result-cols' }, h('div', null, pillars.slice(0, half).map(group)), h('div', null, pillars.slice(half).map(group)))),
          out.order.some((id) => out.results[id].status === 'alarm') ? alarmsNote() : null
        ),
      ],
    };
  }

  /** Many alarms at once: a picture and one line, as a light pause before the details. */
  function alarmsNote() {
    return h('div', { class: 'alarms-note' }, h('img', { src: 'img/alarms_everywhere.jpg', alt: t('pres.alarmsNote.alt') }), h('p', null, t('pres.alarmsNote.text')));
  }

  function reading(r, meta) {
    const active = r.alarms.filter((a) => a.triggered).length;
    if (r.status === 'no_data') return [t('status.no_data') + '.', t('pres.read.noData')];
    if (r.status === 'missing_reference') return [t('status.missing_reference') + '.', t('pres.read.missing')];
    if (r.side === 'above' || r.side === 'below') {
      const lead = t(r.valueStatus === 'notice' ? 'pres.read.' + r.side + 'Accepted' : 'pres.read.' + r.side);
      return [lead, pick(meta[r.side])];
    }
    if (active) return [t('pres.read.inAlarms'), t('pres.read.inAlarmsText')];
    return [t('pres.read.in'), t('pres.read.inText')];
  }

  function kpiSlide(state, id) {
    const r = state.output.results[id];
    const meta = DH.kpiMeta.kpis[id];
    const minPlayers = state.config.sample.min_players;
    let views;
    try {
      views = DH.ui.lab.kpiViews(state, id);
    } catch (e) {
      views = [h('p', { class: 'message message-alarm' }, t('lab.viewError', { error: e.message }))];
    }
    const [lead, text] = reading(r, meta);
    const side = h(
      'div',
      { class: 'kpi-side' },
      h('p', { class: 'kpi-measures' }, pick(meta.measures)),
      h(
        'div',
        { class: 'kpi-headline' },
        h('span', { class: 'kpi-value' }, formatValue(r.value, r.unit)),
        r.unit === 'count' || r.unit === 'per_player' ? h('span', { class: 'muted' }, DH.dom.unitLabel(r.unit)) : null,
        DH.dom.kpiStatus(r, minPlayers)
      ),
      V.bullet(r, (v) => formatValue(v, r.unit)),
      h('p', { class: 'kpi-meta' }, t('col.expected') + ': ' + DH.dom.rangeText(r) + ' · ' + t('col.players') + ': ' + num(r.players, 0) + (r.reliable ? '' : ' *')),
      h('p', { class: 'reading-box reading-' + (r.valueStatus || r.status) }, h('strong', null, lead), ' ', text),
      meta.formula ? h('p', { class: 'kpi-formula' }, h('strong', null, t('pres.kpi.formula') + ': '), pick(meta.formula)) : null,
      id === 'C04' && r.extra && r.extra.moments ? h('p', { class: 'kpi-formula' }, t('pres.c04.moments', { rate: pct(r.extra.moments.rate), shared: pct(r.extra.moments.sharedShare) })) : null,
      r.reliable ? null : h('p', { class: 'slide-note' }, '* ' + t('provisional', { n: minPlayers }))
    );
    return {
      kind: 'kpi',
      nav: pick(meta.name),
      kicker: pillarKicker(meta.pillar),
      title: kpiTitle(id),
      source: meta.events,
      body: h('div', { class: 'slide-cols' }, fitBox('', side), fitBox('slide-fig', splitLongBars(views[0]))),
    };
  }

  function mapSlide(state, id) {
    let block;
    try {
      block = id === 'PL01' ? DH.ui.lab.sectionPhotosBlock(state, SECTION_PHOTOS) : DH.ui.lab.kpiViews(state, id)[MAP_VIEWS[id]];
    } catch (e) {
      return null;
    }
    if (!block || !block.querySelector('.multiples')) return null;
    const meta = DH.kpiMeta.kpis[id];
    const strong = block.querySelector('figcaption strong');
    const title = strong ? strong.textContent : pick(meta.name);
    const caption = block.querySelector('figcaption');
    if (caption && id !== 'PL01') caption.remove();
    else if (strong) strong.remove();
    return {
      kind: 'map',
      nav: title,
      kicker: pick(DH.kpiMeta.pillars[meta.pillar]) + ' · ' + pick(meta.name) + ' (' + id + ')',
      title,
      source: meta.events,
      body: fitBox('slide-maps', block),
    };
  }

  /** The enemies of the game and the composition of the encounters, before the combat indicators. */
  function rosterSlides(state) {
    if (!DH.ui.roster.available()) return [];
    const kicker = pick(DH.kpiMeta.pillars.combat);
    const block = DH.ui.roster.rosterBlock();
    const caption = block.querySelector('figcaption');
    if (caption) caption.remove();
    return [
      { kind: 'roster', nav: t('roster.title'), kicker, title: t('roster.title'), source: [], body: fitBox('slide-roster', block) },
      {
        kind: 'composition',
        nav: t('roster.composition'),
        kicker,
        title: t('roster.composition'),
        source: ['combat_ended.encounter_id', 'combat_ended.attempt_index', 'combat_ended.outcome'],
        body: fitBox('slide-composition', h('div', null, h('p', { class: 'slide-lead' }, t('roster.composition.slide')), DH.ui.roster.compositionColumns(state))),
      },
    ];
  }

  /**
   * Active alarms grouped by rule: how many cases (encounters, levels, secrets...) meet each
   * rule and the most marked of them. The individual cases are listed in the Lab.
   */
  function alarmGroups(out) {
    const groups = [];
    for (const id of out.order) {
      const byRule = DH.util.groupBy(out.results[id].alarms.filter((a) => a.triggered), (a) => a.rule);
      for (const [rule, list] of byRule) {
        const above = list[0].comparator.startsWith('>');
        const worst = list.reduce((best, a) => (above ? a.value - a.threshold > best.value - best.threshold : a.threshold - a.value > best.threshold - best.value) || (a.value === best.value && a.n > best.n) ? a : best);
        groups.push({ id, rule, list, worst });
      }
    }
    return groups;
  }

  /** How far an alarm goes past its threshold, relative to the threshold. */
  function excess(a) {
    const span = Math.max(Math.abs(a.threshold), 1);
    return (a.comparator.startsWith('>') ? a.value - a.threshold : a.threshold - a.value) / span;
  }

  /**
   * Active alarms in one table, one row per KPI: how many cases meet any of its rules and the
   * case that goes furthest past its threshold. The rules and every case are in the Lab.
   */
  function alarmSlides(state) {
    const out = state.output;
    const lead = h('p', { class: 'slide-lead' }, t('pres.alarms.lead'));
    const base = { kind: 'alarms', kicker: t('pres.kicker.results'), nav: t('pres.alarms.title'), title: t('pres.alarms.title') };
    const ids = out.order.filter((id) => out.results[id].alarms.some((a) => a.triggered));
    if (!ids.length) return [Object.assign({}, base, { body: [lead, h('p', { class: 'muted' }, t('alarms.none'))] })];
    const rows = ids.map((id) => {
      const list = out.results[id].alarms.filter((a) => a.triggered);
      const worst = list.reduce((best, a) => (excess(a) > excess(best) ? a : best));
      return h(
        'tr',
        null,
        h('td', null, kpiTitle(id)),
        h('td', { class: 'num strong' }, num(list.length, 0)),
        h('td', null, pick(DH.kpiMeta.kpis[id].rules[worst.rule]) + (worst.key ? ' · ' + scopeText(worst.key) : '')),
        h('td', { class: 'num' }, pct(worst.value) + ' ' + COMPARATOR[worst.comparator] + ' ' + pct(worst.threshold) + (worst.provisional ? ' *' : ''))
      );
    });
    return [
      Object.assign({}, base, {
        body: [lead, fitBox('', DH.dom.table([t('col.kpi'), t('pres.alarms.cases'), t('pres.alarms.worst'), t('pres.alarms.value')], rows, { class: 'alarm-table alarm-table-short' })), h('p', { class: 'slide-note' }, t('pres.alarms.note'))],
      }),
    ];
  }

  // region Joint reading
  /**
   * Findings that cross several KPIs and events (js/engine/findings.js): the answer to each
   * objective, the sources each finding combines, one slide per finding and the maps of the
   * zones where problems pile up.
   */
  function verdictsSlide(state, f) {
    return {
      kind: 'verdicts',
      nav: t('fd.verdicts.title'),
      kicker: t('pres.kicker.findings'),
      title: t('fd.verdicts.title'),
      body: [h('p', { class: 'slide-lead' }, t('fd.verdicts.lead', { met: num(f.criteria.met, 0), partial: num(f.criteria.partial, 0) })), fitBox('', DH.ui.findings.verdictTable(f))],
    };
  }

  function matrixSlide(state, f) {
    return {
      kind: 'source-matrix',
      nav: t('fd.matrix.title'),
      kicker: t('pres.kicker.findings'),
      title: t('fd.matrix.title'),
      body: [h('p', { class: 'slide-lead' }, t('fd.matrix.lead')), fitBox('', DH.ui.findings.matrixTable(f))],
    };
  }

  /** The key figures of a finding. The reading is told by the speaker; the report keeps it in writing. */
  function findingStats(c) {
    return h('div', { class: 'finding-stats finding-stats-slide' }, c.stats.map((s) => h('div', { class: 'finding-stat' }, h('strong', null, s.value), h('span', null, s.label))));
  }

  function findingSlides(state, f) {
    const list = [];
    f.list.forEach((item, i) => {
      let c;
      try {
        c = DH.ui.findings.card(state, item.id);
      } catch (e) {
        c = null;
      }
      if (!c) return;
      const kicker = t('pres.kicker.finding', { n: i + 1, objective: item.objective });
      if (c.table) {
        list.push({
          kind: 'finding-table',
          nav: c.title,
          kicker,
          title: c.title,
          source: c.source,
          body: item.id === 'zones' ? fitBox('slide-zones', DH.ui.findings.zonesVisual(f)) : fitBox('', c.table),
        });
        for (const lv of DH.ui.findings.zoneLevels(f)) {
          const block = DH.ui.findings.zoneMap(f, lv);
          const strong = block.querySelector('figcaption strong');
          const title = strong ? strong.textContent : '';
          if (strong) strong.remove();
          list.push({ kind: 'map', nav: title, kicker, title, source: c.source, body: fitBox('slide-zone-map', block) });
        }
        return;
      }
      const fig = c.block();
      // Dusk: figures and chart on the left half, the move itself playing on the right.
      if (item.id === 'dusk') {
        const left = h('div', { class: 'clip-left' }, c.stats.length ? findingStats(c) : null, fitBox('slide-fig fit-grow', fig));
        const body = h('div', { class: 'clip-cols' }, left, h('figure', { class: 'clip-side' }, gameplayClip('ultimate_dusk', t('fd.dusk.clip'))));
        list.push({ kind: 'finding', nav: c.title, kicker, title: c.title, source: c.source, body });
        return;
      }
      const body = c.stats.length ? h('div', { class: 'slide-cols finding-cols' }, fitBox('', findingStats(c)), fitBox('slide-fig fit-grow', fig)) : fitBox('slide-fig fit-grow', fig);
      list.push({ kind: 'finding', nav: c.title, kicker, title: c.title, source: c.source, body });
    });
    return list;
  }

  // endregion

  function conclusions(state) {
    const out = state.output;
    const by = (statuses) => out.order.filter((id) => statuses.includes(out.results[id].status));
    const column = (key, ids, status) =>
      h(
        'div',
        { class: 'conclusion conclusion-' + status },
        h('h3', null, t('pres.conclusions.' + key), ' ', h('span', { class: 'muted' }, '(' + ids.length + ')')),
        ids.length ? h('ul', null, ids.map((id) => h('li', null, kpiTitle(id)))) : h('p', { class: 'muted' }, t('pres.conclusions.empty'))
      );
    const f = DH.ui.findings.of(state);
    if (f) {
      const F = DH.ui.findings;
      return {
        kind: 'conclusions',
        nav: t('pres.conclusions.title'),
        kicker: t('pres.kicker.closing'),
        title: t('pres.conclusions.title'),
        body: fitBox(
          '',
          h(
            'div',
            { class: 'conclusions' },
            h(
              'div',
              { class: 'objective-cards' },
              f.verdicts.map((v) =>
                h('div', { class: 'conclusion conclusion-' + F.STATUS_CLASS[v.status] }, h('h3', null, F.objectiveName(v.objective)), F.statusChip(v.status), h('p', null, F.conclusionText(v)))
              )
            ),
            h('p', { class: 'reading-box reading-finding' }, h('strong', null, t('fd.concl.overallTitle') + '. '), F.overallText(f))
          )
        ),
      };
    }
    return {
      kind: 'conclusions',
      nav: t('pres.conclusions.title'),
      kicker: t('pres.kicker.closing'),
      title: t('pres.conclusions.title'),
      body: fitBox(
        '',
        h(
          'div',
          { class: 'conclusions' },
          h('div', { class: 'conclusion-cols' }, column('ok', by(['ok']), 'ok'), column('notice', by(['notice']), 'notice'), column('alarm', by(['alarm']), 'alarm'))
        )
      ),
    };
  }

  function limitations(state) {
    const rep = state.dataset.report;
    const minPlayers = state.config.sample.min_players;
    const items = [];
    if (rep.sessionsIncluded < minPlayers) items.push(t('pres.limits.sample', { n: num(rep.sessionsIncluded, 0), min: minPlayers }));
    items.push(t('pres.limits.validation', { excluded: num(rep.sessionsTotal - rep.sessionsIncluded, 0), total: num(rep.sessionsTotal, 0), share: pct(rep.excludedShare), min: state.config.filters.min_active_s }));
    items.push(t('pres.limits.sampling'));
    items.push(t('pres.limits.cells'));
    items.push(t('pres.limits.build', { build: state.dataset.targetBuild || '–' }));
    const f = DH.ui.findings.of(state);
    if (f) items.push(...DH.ui.findings.limitations(f, state));
    return {
      kind: 'limits',
      nav: t('pres.limits.title'),
      kicker: t('pres.kicker.closing'),
      title: t('pres.limits.title'),
      body: fitBox('', h('ul', { class: 'slide-list' }, items.map((x) => h('li', null, x)))),
    };
  }

  function buildSlides(state) {
    const out = state.output;
    const f = DH.ui.findings.of(state);
    const list = [cover(state), objectives(state), pipeline(state), sample(state), participantsSlide(state), boardSlide(state), results(state)];
    if (f) list.push(verdictsSlide(state, f), matrixSlide(state, f), ...findingSlides(state, f));
    for (const pillar of Object.keys(DH.kpiMeta.pillars)) {
      if (pillar === 'combat') list.push(...rosterSlides(state));
      for (const id of out.order.filter((k) => pillarOf(k) === pillar)) {
        if (ui.deviations && out.results[id].status === 'ok') continue;
        list.push(kpiSlide(state, id));
        if (id in MAP_VIEWS) {
          const map = mapSlide(state, id);
          if (map) list.push(map);
        }
      }
    }
    list.push(...alarmSlides(state));
    list.push(conclusions(state), limitations(state), statement('questions'), statement('thanks'));
    return list;
  }

  /** A closing slide with one large phrase: questions, thanks. */
  function statement(key) {
    return { kind: 'statement', nav: t('pres.' + key), body: h('p', { class: 'statement-text' }, t('pres.' + key)) };
  }

  function frame(spec, i, n) {
    const head =
      spec.kind === 'cover' || spec.kind === 'statement' ? null : h('header', { class: 'slide-head' }, spec.kicker ? h('p', { class: 'slide-kicker' }, spec.kicker) : null, h('h2', { class: 'slide-title' }, spec.title));
    const source = spec.source && spec.source.length ? [t('pres.source') + ': ', spec.source.map((e, k) => [k ? ' · ' : '', h('code', null, e)])] : t('pres.footer');
    return h(
      'section',
      { class: 'slide slide-' + spec.kind, id: 'slide-' + (i + 1), 'aria-roledescription': t('pres.slide'), 'aria-label': i + 1 + ' / ' + n + ': ' + spec.nav },
      head,
      h('div', { class: 'slide-body' }, spec.body),
      h('footer', { class: 'slide-foot' }, h('span', { class: 'slide-source' }, source), h('span', { class: 'slide-number' }, i + 1 + ' / ' + n))
    );
  }
  // endregion

  // region Layout and navigation
  /** Scales down the parts of a slide that are taller than their place (fixed layout only).
   *  A box marked fit-grow may also grow, up to GROW_MAX, so a short chart uses the room left by the text. */
  function fitSlide(slide, pass) {
    const fluid = !current || current.stage.classList.contains('fluid') || ui.mode !== 'slides';
    for (const box of slide.querySelectorAll('.fit')) {
      const inner = box.firstElementChild;
      if (!inner) continue;
      if (fluid) {
        inner.style.transform = '';
        inner.style.width = '';
        continue;
      }
      const k0 = parseFloat(inner.dataset.k || '1');
      const need = inner.scrollHeight * k0;
      const avail = box.clientHeight;
      if (!avail) continue;
      // A chart that cannot get narrower (an SVG with a minimum width) stops growing where it starts to overflow.
      if (k0 > 1 && inner.scrollWidth > inner.clientWidth + 1) inner.dataset.kmax = String(Math.max(1, Math.floor(k0 * (inner.clientWidth / inner.scrollWidth) * 1000) / 1000));
      const max = box.classList.contains('fit-grow') ? Math.min(GROW_MAX, parseFloat(inner.dataset.kmax || String(GROW_MAX))) : 1;
      let k = k0;
      if (k0 > max) k = max;
      if (need > avail + 1) k = k0 * (avail / need);
      else if (k0 < max && need < avail * 0.9) k = Math.min(max, k0 * (avail / need) * 0.97);
      k = Math.max(0.5, Math.round(k * 1000) / 1000);
      if (k === k0 && pass) continue;
      inner.dataset.k = String(k);
      inner.style.transform = k !== 1 ? 'scale(' + k + ')' : '';
      inner.style.width = k !== 1 ? 100 / k + '%' : '';
    }
    if ((pass || 0) < 3) fitSoon(slide, (pass || 0) + 1);
  }

  function fitSoon(slide, pass) {
    root.requestAnimationFrame(() => root.requestAnimationFrame(() => fitSlide(slide, pass || 0)));
  }

  function layout() {
    if (!current || ui.mode !== 'slides' || printing) return;
    const { stage, frameEl } = current;
    if (!stage.isConnected) return;
    const full = root.document.fullscreenElement === stage;
    const w = full ? root.innerWidth : stage.clientWidth;
    const fluid = !full && w < FLUID_BELOW;
    stage.classList.toggle('fluid', fluid);
    if (fluid) {
      stage.style.height = '';
      frameEl.style.transform = '';
      frameEl.style.left = '';
      frameEl.style.top = '';
    } else {
      const top = stage.getBoundingClientRect().top + root.scrollY;
      const availH = full ? root.innerHeight : Math.max(300, root.innerHeight - top - 16);
      const k = Math.min(w / W, availH / H);
      stage.style.height = full ? '' : Math.round(H * k) + 'px';
      frameEl.style.transform = 'scale(' + k + ')';
      frameEl.style.left = Math.max(0, (w - W * k) / 2) + 'px';
      frameEl.style.top = full ? Math.max(0, (root.innerHeight - H * k) / 2) + 'px' : '0px';
    }
    fitSoon(current.els[ui.index]);
  }

  /** Shows slide i; in the document mode, scroll says whether to bring it into view. */
  function go(i, scroll) {
    if (!current) return;
    const n = current.els.length;
    ui.index = Math.max(0, Math.min(n - 1, i));
    if (ui.mode === 'slides') {
      current.els.forEach((el, k) => (el.hidden = k !== ui.index));
      fitSoon(current.els[ui.index]);
    } else if (scroll !== false) {
      current.els[ui.index].scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    current.counter.textContent = ui.index + 1 + ' / ' + n;
    current.select.value = String(ui.index);
    current.progress.style.width = ((ui.index + 1) / n) * 100 + '%';
    current.prev.disabled = ui.index === 0;
    current.next.disabled = ui.index === n - 1;
    root.history.replaceState(null, '', '#presentation/' + (ui.index + 1));
  }

  /**
   * Saves the slides as a PDF through the print dialog of the browser, one slide per page at
   * 1280 × 720 and in the theme on screen. All slides are shown unscaled and fitted before the
   * dialog opens; when it closes, the view returns to the slide that was open. The document
   * mode switches to slides first, because the PDF always keeps the slide layout.
   */
  function exportPdf() {
    if (printing) return;
    if (ui.mode !== 'slides') {
      ui.mode = 'slides';
      savePrefs();
      DH.app.render();
    }
    if (root.document.fullscreenElement) root.document.exitFullscreen().catch(() => {});
    // Waits two frames so the pending layout of the view has run before the slides change.
    root.requestAnimationFrame(() => root.requestAnimationFrame(printSlides));
  }

  function printSlides() {
    if (!current) return;
    const html = root.document.documentElement;
    const { stage, frameEl, els } = current;
    const title = root.document.title;
    printing = true;
    html.classList.add('pres-printing');
    // The print dialog takes its paper from the default page, which is the A4 portrait page of
    // the report; a landscape slide would come out turned and shrunk inside it, with the
    // browser header and footer in the margins. While printing, every page is a slide.
    const pageStyle = h('style', { id: 'pres-page-size' }, '@page { size: 1280px 720px; margin: 0; }');
    root.document.head.appendChild(pageStyle);
    root.document.title = 'Duskheir · ' + t('nav.presentation');
    stage.classList.remove('fluid');
    stage.style.height = '';
    frameEl.style.transform = '';
    frameEl.style.left = '';
    frameEl.style.top = '';
    els.forEach((el) => (el.hidden = false));
    // Fitting reads the size of each box, so a few passes let nested boxes settle.
    for (let pass = 0; pass < 4; pass++) els.forEach((el) => fitSlide(el, 3));
    const restore = () => {
      root.removeEventListener('afterprint', restore);
      if (!printing) return;
      printing = false;
      html.classList.remove('pres-printing');
      pageStyle.remove();
      root.document.title = title;
      if (current) {
        go(ui.index);
        layout();
      }
    };
    root.addEventListener('afterprint', restore);
    root.print();
    // Browsers whose print call returns before the dialog closes restore on "afterprint".
    if (!('onafterprint' in root)) restore();
  }

  function toggleFullscreen() {
    if (!current) return;
    if (root.document.fullscreenElement) root.document.exitFullscreen();
    else if (current.stage.requestFullscreen) current.stage.requestFullscreen().catch(() => {});
  }

  function onKey(e) {
    if (!current || DH.app.state.view !== 'presentation' || ui.mode !== 'slides') return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target;
    if (target && target.closest && target.closest('input, select, textarea')) return;
    const k = e.key;
    if ((k === ' ' || k === 'Enter') && target && target.closest && target.closest('button, a, summary')) return;
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') go(ui.index + 1);
    else if (k === 'ArrowLeft' || k === 'PageUp') go(ui.index - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(current.els.length - 1);
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else return;
    e.preventDefault();
  }

  function swipe(stage) {
    let x0 = null;
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') x0 = e.clientX;
    });
    stage.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 60) go(ui.index + (dx < 0 ? 1 : -1));
    });
  }

  let listening = false;
  function listen() {
    if (listening) return;
    listening = true;
    root.document.addEventListener('keydown', onKey);
    root.document.addEventListener('fullscreenchange', layout);
    root.addEventListener('resize', layout);
  }
  // endregion

  function toolbar(specs) {
    const setMode = (mode) => {
      ui.mode = mode;
      savePrefs();
      DH.app.render();
      if (mode === 'document') root.requestAnimationFrame(() => go(ui.index));
    };
    const prev = h('button', { type: 'button', class: 'ghost', onclick: () => go(ui.index - 1), 'aria-label': t('pres.prev') }, '←');
    const next = h('button', { type: 'button', class: 'ghost', onclick: () => go(ui.index + 1), 'aria-label': t('pres.next') }, '→');
    const select = h(
      'select',
      { class: 'pres-select', 'aria-label': t('pres.jump'), onchange: (e) => go(parseInt(e.target.value, 10)) },
      specs.map((s, i) => h('option', { value: String(i) }, i + 1 + '. ' + s.nav))
    );
    const counter = h('span', { class: 'pres-counter', 'aria-live': 'polite' });
    const bar = h(
      'div',
      { class: 'pres-toolbar' },
      h(
        'div',
        { class: 'segmented segmented-page', role: 'group', 'aria-label': t('pres.mode') },
        ['slides', 'document'].map((m) => h('button', { type: 'button', class: ui.mode === m ? 'on' : '', 'aria-pressed': ui.mode === m ? 'true' : 'false', onclick: () => setMode(m) }, t('pres.mode.' + m)))
      ),
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          checked: ui.deviations,
          onchange: (e) => {
            ui.deviations = e.target.checked;
            savePrefs();
            DH.app.render();
          },
        }),
        ' ',
        t('pres.deviations')
      ),
      h('div', { class: 'pres-nav' }, prev, select, counter, next),
      h('button', { type: 'button', class: 'pres-pdf', title: t('pres.pdfHint'), onclick: exportPdf }, t('pres.pdf')),
      ui.mode === 'slides' ? h('button', { type: 'button', class: 'pres-full', onclick: toggleFullscreen }, t('pres.fullscreen')) : null,
      ui.mode === 'slides' ? h('span', { class: 'pres-keys' }, t('pres.keys')) : null
    );
    return { bar, prev, next, select, counter };
  }

  function render(state) {
    const main = h('main', { class: 'page presentation mode-' + ui.mode });
    current = null;
    if (!state.output) {
      main.appendChild(DH.dom.card(t('nav.presentation'), t('pres.noData'), h('a', { href: '#admin', class: 'button' }, t('nav.admin')), { wide: true }));
      return main;
    }
    listen();
    if (state.presSlide) {
      ui.index = state.presSlide - 1;
      state.presSlide = 0;
    }
    const specs = buildSlides(state);
    ui.index = Math.max(0, Math.min(specs.length - 1, ui.index));
    const els = specs.map((s, i) => frame(s, i, specs.length));
    const tools = toolbar(specs);
    const progress = h('span');
    main.appendChild(tools.bar);
    let stage;
    let frameEl;
    if (ui.mode === 'slides') {
      els.forEach((el, k) => (el.hidden = k !== ui.index));
      frameEl = h('div', { class: 'pres-frame' }, els);
      stage = h('div', { class: 'pres-stage' }, frameEl, h('div', { class: 'pres-progress', 'aria-hidden': 'true' }, progress));
      swipe(stage);
      if (root.ResizeObserver) new root.ResizeObserver(() => layout()).observe(stage);
    } else {
      stage = h('div', { class: 'pres-doc' }, els);
    }
    main.appendChild(stage);
    current = Object.assign({ els, stage, frameEl, progress }, tools);
    root.requestAnimationFrame(() => {
      if (!current || current.stage !== stage) return;
      layout();
      go(ui.index, false);
    });
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.presentation = { render, go, reading, alarmGroups, scopeText, statusMark, COMPARATOR };
})(typeof window !== 'undefined' ? window : globalThis);
