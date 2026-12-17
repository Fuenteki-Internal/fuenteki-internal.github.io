/*
 * Dashboard section: the sixteen KPIs on one screen, grouped by design pillar, with the
 * position of each value against its expected range and the number of alarm rules met.
 * Below, the KPIs that need attention first, with the reading of each result, and
 * the decision cases that the data trigger. Every tile opens the KPI in the Lab.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;
  const V = DH.viz;

  function t(key, params) {
    return DH.i18n.t(key, params);
  }

  function pick(obj) {
    return DH.i18n.pick(obj);
  }

  function num(v, d) {
    return DH.i18n.number(v, d);
  }

  function rangeOf(r) {
    return r.valueStatus || r.status;
  }

  function triggeredOf(r) {
    return r.alarms.filter((a) => a.triggered).length;
  }

  function stats(state) {
    const out = state.output;
    const rep = state.dataset.report;
    const results = out.order.map((id) => out.results[id]);
    const count = (s) => results.filter((r) => rangeOf(r) === s).length;
    const withAlarms = results.filter((r) => triggeredOf(r)).length;
    const alarms = results.reduce((a, r) => a + triggeredOf(r), 0);
    return h(
      'div',
      { class: 'stat-row' },
      V.stat(t('field.sessions'), num(rep.sessionsIncluded, 0), t('lab.ofLoaded', { n: num(rep.sessionsTotal, 0) }) + (state.dataset.targetBuild ? ' · build ' + state.dataset.targetBuild : '')),
      V.stat(t('dash.inRange'), num(count('ok'), 0) + ' / ' + results.length, count('notice') ? t('dash.notice', { n: num(count('notice'), 0) }) : null),
      V.stat(t('dash.outOfRange'), num(count('alarm'), 0), count('missing_reference') + count('no_data') ? t('dash.unrated', { n: num(count('missing_reference') + count('no_data'), 0) }) : null),
      V.stat(t('dash.withAlarms'), num(withAlarms, 0), t(alarms === 1 ? 'lab.alarmsCount.one' : 'lab.alarmsCount', { n: num(alarms, 0) }))
    );
  }

  /** Short finding: the pillar with the most KPIs out of range, or that none is. */
  function finding(state) {
    const out = state.output;
    let worst = null;
    for (const pillar of Object.keys(DH.kpiMeta.pillars)) {
      const ids = out.order.filter((id) => DH.kpiMeta.kpis[id].pillar === pillar);
      const n = ids.filter((id) => rangeOf(out.results[id]) === 'alarm').length;
      if (n && (!worst || n / ids.length > worst.n / worst.total)) worst = { pillar, n, total: ids.length };
    }
    if (!worst) return t('dash.finding.none');
    return t('dash.finding', { pillar: pick(DH.kpiMeta.pillars[worst.pillar]), n: num(worst.n, 0), total: num(worst.total, 0) });
  }

  function tile(state, id) {
    const r = state.output.results[id];
    const meta = DH.kpiMeta.kpis[id];
    const status = rangeOf(r);
    const triggered = triggeredOf(r);
    const icon = status === 'missing_reference' || status === 'no_data' ? '–' : DH.dom.SIDE_ICON[r.side || 'none'];
    const label = pick(meta.name) + '. ' + DH.dom.formatValue(r.value, r.unit) + '. ' + t('range.' + status) + (triggered ? '. ' + t(triggered === 1 ? 'lab.alarmsCount.one' : 'lab.alarmsCount', { n: triggered }) : '');
    return h(
      'a',
      { class: 'dash-tile status-' + status, href: '#lab/' + meta.pillar + '/' + id, 'aria-label': label },
      h('span', { class: 'dash-tile-top' }, h('span', { class: 'kpi-code' }, id), triggered ? h('span', { class: 'dash-flag', title: t(triggered === 1 ? 'lab.alarmsCount.one' : 'lab.alarmsCount', { n: triggered }) }, '⚑ ' + triggered) : null),
      h('span', { class: 'dash-tile-value' }, DH.dom.formatValue(r.value, r.unit), r.unit === 'count' || r.unit === 'per_player' ? h('small', null, ' ' + DH.dom.unitLabel(r.unit)) : null),
      h('span', { class: 'dash-tile-name' }, pick(meta.name)),
      V.bullet(r, (v) => DH.dom.formatValue(v, r.unit)),
      h('span', { class: 'dash-tile-state' }, h('span', { 'aria-hidden': 'true' }, icon + ' '), t('range.' + status), r.reliable ? '' : ' *')
    );
  }

  function board(state) {
    const out = state.output;
    const groups = Object.keys(DH.kpiMeta.pillars).map((pillar) => {
      const ids = out.order.filter((id) => DH.kpiMeta.kpis[id].pillar === pillar);
      return h(
        'div',
        { class: 'dash-group pillar-' + pillar, style: '--n:' + ids.length },
        h('h3', { class: 'dash-group-title' }, pick(DH.kpiMeta.pillars[pillar])),
        h('div', { class: 'dash-group-tiles' }, ids.map((id) => tile(state, id)))
      );
    });
    const legend = h(
      'p',
      { class: 'dash-legend' },
      ['ok', 'notice', 'alarm', 'missing_reference'].map((s) => h('span', { class: 'chip chip-' + s }, t('range.' + s))),
      h('span', { class: 'chip chip-alarms' }, '⚑ ' + t('dash.legend.alarms')),
      h('span', { class: 'muted small' }, '* ' + t('provisional', { n: state.config.sample.min_players }))
    );
    return h('section', { class: 'card card-wide dash-board', id: 'dash-board' }, h('div', { class: 'dash-grid' }, groups), legend);
  }

  /** KPIs out of range first, then in range with alarms, each with its reading. */
  function attention(state) {
    const out = state.output;
    const minPlayers = state.config.sample.min_players;
    const outside = out.order.filter((id) => rangeOf(out.results[id]) === 'alarm');
    const alarmed = out.order.filter((id) => rangeOf(out.results[id]) !== 'alarm' && triggeredOf(out.results[id]));
    const item = (id) => {
      const r = out.results[id];
      const meta = DH.kpiMeta.kpis[id];
      const [lead, text] = DH.ui.presentation.reading(r, meta);
      return h(
        'li',
        { class: 'attention-item' },
        h('div', { class: 'attention-head' }, h('a', { href: '#lab/' + meta.pillar + '/' + id }, pick(meta.name), ' ', h('span', { class: 'kpi-code' }, id)), h('strong', null, DH.dom.formatValue(r.value, r.unit)), DH.dom.kpiStatus(r, minPlayers)),
        h('p', null, h('strong', null, lead), ' ', text)
      );
    };
    const cases = DH.kpiMeta.decisionCases;
    const decisions = out.decisions.filter((d) => d.triggered);
    return h(
      'section',
      { class: 'card card-wide', id: 'dash-attention' },
      h('h2', null, t('dash.attention.title')),
      h('p', { class: 'lead' }, t('dash.attention.body')),
      outside.length || alarmed.length ? h('ol', { class: 'attention-list' }, outside.concat(alarmed).map(item)) : h('p', { class: 'muted' }, t('dash.attention.none')),
      decisions.length ? [h('h3', null, t('decisions.title')), h('ul', { class: 'decision-list' }, decisions.map((d) => h('li', null, pick(cases.find((c) => c.id === d.id).text))))] : null
    );
  }

  function render(state) {
    const main = h('main', { class: 'page dashboard' });
    if (!state.output) {
      main.appendChild(DH.dom.card(t('dash.title'), t('dash.noData'), h('a', { href: '#admin', class: 'button' }, t('nav.admin')), { wide: true }));
      return main;
    }
    main.appendChild(h('section', { class: 'card card-wide dash-intro' }, h('h1', null, t('dash.title', { n: state.output.order.length })), h('p', { class: 'lead dash-finding' }, finding(state)), stats(state)));
    main.appendChild(DH.ui.lab.filterRow(state));
    const notice = DH.ui.lab.sampleNotice(state);
    if (notice) main.appendChild(notice);
    const grid = h('div', { class: 'grid' }, board(state), attention(state));
    main.appendChild(grid);
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.dashboard = { render, board };
})(typeof window !== 'undefined' ? window : globalThis);
