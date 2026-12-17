/*
 * Administration section: data source, active dataset, version history, data validation,
 * analysis filters, KPI summary, active alarms, decision cases, thresholds and level
 * references. Every edit is saved and recalculates the results at once.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h, card, field, table, statusChip, formatValue, formatRange, formatDate, formatDuration } = DH.dom;

  const openKpis = new Set();
  const COMPARATOR = { '>': '>', '>=': '≥', '<': '<', '<=': '≤' };

  function t(key, params) {
    return DH.i18n.t(key, params);
  }

  function pick(obj) {
    return DH.i18n.pick(obj);
  }

  function num(value, digits) {
    return DH.i18n.number(value, digits);
  }

  function parseNumber(text) {
    if (text === '' || text === null || text === undefined) return null;
    const v = Number(String(text).replace(',', '.'));
    return Number.isFinite(v) ? v : null;
  }

  function numberInput(value, opts, onchange) {
    return h('input', {
      type: 'number',
      value: value === null || value === undefined ? '' : String(value),
      min: opts.min,
      max: opts.max,
      step: opts.step || 'any',
      placeholder: opts.placeholder || '',
      onchange: (e) => onchange(parseNumber(e.target.value), e.target),
    });
  }

  function select(value, options, onchange) {
    return h(
      'select',
      { onchange: (e) => onchange(e.target.value) },
      options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label))
    );
  }

  function kpiTitle(id) {
    return h('span', { class: 'kpi-name' }, pick(DH.kpiMeta.kpis[id].name), h('span', { class: 'kpi-code' }, id));
  }

  // region Data source and versions
  function sourceCard(state) {
    const input = h('input', {
      type: 'file',
      accept: '.zip,.csv,.xlsx,.log,.txt',
      class: 'visually-hidden',
      onchange: (e) => e.target.files[0] && DH.app.loadFile(e.target.files[0]),
    });
    const zone = h(
      'div',
      {
        class: 'dropzone',
        tabindex: '0',
        role: 'button',
        onclick: () => input.click(),
        onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && input.click(),
        ondragover: (e) => {
          e.preventDefault();
          zone.classList.add('over');
        },
        ondragleave: () => zone.classList.remove('over'),
        ondrop: (e) => {
          e.preventDefault();
          zone.classList.remove('over');
          if (e.dataTransfer.files[0]) DH.app.loadFile(e.dataTransfer.files[0]);
        },
      },
      h('span', { class: 'dropzone-icon', 'aria-hidden': 'true' }, '⇪'),
      h('span', null, t('source.drop')),
      h('span', { class: 'button' }, t('source.choose')),
      input
    );
    const msg = state.message ? h('p', { class: 'message message-' + state.message.kind, role: 'status' }, state.message.text) : null;
    return card(t('source.title'), t('source.body'), [zone, msg, sharedLine(state.shared), DH.store.persistent ? null : h('p', { class: 'message message-notice' }, t('versions.storageWarning'))], { id: 'source' });
  }

  const SHARED_KIND = { checking: 'info', downloading: 'info', updated: 'ok', current: 'ok', empty: 'info', dismissed: 'notice', noSessions: 'alarm', denied: 'notice', offline: 'notice', error: 'alarm' };

  /** State of the team copy, under the data source. */
  function sharedLine(shared) {
    if (!shared) return null;
    const text = t('shared.' + shared.status, { name: shared.name || '', date: shared.at ? formatDate(shared.at) : '', status: shared.code || '' });
    const restore = shared.status === 'dismissed' ? h('button', { type: 'button', class: 'ghost', onclick: () => DH.app.restoreShared() }, t('shared.restore')) : null;
    return h('p', { class: 'message message-' + SHARED_KIND[shared.status], role: 'status' }, text, restore ? ' ' : null, restore);
  }

  /** Asks for the team password and shares one stored version. */
  function openShare(id, name) {
    const previous = root.document.getElementById('share-dialog');
    if (previous) previous.remove();
    let busy = false;
    const password = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const error = h('p', { class: 'share-error', role: 'alert' });
    const submit = h('button', { type: 'submit' }, t('share.submit'));
    const cancel = h('button', { type: 'button', class: 'ghost', onclick: () => dialog.close() }, t('share.cancel'));
    const form = h(
      'form',
      {
        onsubmit: async (e) => {
          e.preventDefault();
          if (busy) return;
          busy = true;
          submit.disabled = cancel.disabled = true;
          submit.textContent = t('share.sending');
          error.textContent = '';
          try {
            await DH.app.shareVersion(id, password.value);
            dialog.close();
            return;
          } catch (x) {
            error.textContent = x.status === 401 || x.status === 403 ? t('share.wrongPassword') : x.status ? t('share.rejected', { status: x.status }) : t('share.network');
          }
          busy = false;
          submit.disabled = cancel.disabled = false;
          submit.textContent = t('share.submit');
          password.select();
        },
      },
      h('h2', { id: 'share-title' }, t('share.title')),
      h('p', null, t('share.body', { name })),
      h('label', { class: 'share-field' }, t('share.password'), password),
      error,
      h('div', { class: 'button-row' }, submit, cancel)
    );
    const dialog = h('dialog', { id: 'share-dialog', class: 'share-dialog', 'aria-labelledby': 'share-title', oncancel: (e) => busy && e.preventDefault(), onclose: () => dialog.remove() }, form);
    root.document.body.appendChild(dialog);
    dialog.showModal();
  }

  function versionName(v) {
    return v.label || v.name;
  }

  function activeCard(state) {
    const records = state.records;
    if (!records.length || !state.dataset) return card(t('active.title'), t('active.none'), null, { id: 'active' });
    const rep = state.dataset.report;
    const rows = [];
    if (records.length === 1) {
      const r = records[0];
      rows.push(
        [t('field.version'), versionName(r)],
        [t('field.file'), r.name],
        [t('field.kind'), t('kind.' + r.kind)],
        [t('field.size'), t('unit.bytes', { n: num(r.size / 1024, 0) })],
        [t('field.addedAt'), formatDate(r.addedAt)]
      );
      if (r.notes) rows.push([t('field.notes'), r.notes]);
    } else {
      rows.push(
        [t('field.versions'), h('ul', { class: 'plain-list' }, records.map((r) => h('li', null, versionName(r))))],
        [t('quality.duplicateEvents'), num(rep.duplicateEvents, 0)]
      );
    }
    rows.push(
      [t('field.rows'), num(rep.rowsRead, 0)],
      [t('field.build'), state.dataset.targetBuild || '–'],
      [t('field.sessions'), num(rep.sessionsIncluded, 0) + ' / ' + num(rep.sessionsTotal, 0)]
    );
    if (records.length === 1) rows.push([t('field.hash'), h('code', { title: records[0].hash }, records[0].hash.slice(0, 16) + '…')]);
    return card(t('active.title'), records.length > 1 ? t('active.merged', { n: records.length }) : null, h('dl', { class: 'facts' }, rows.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])), { id: 'active' });
  }

  function versionsCard(state, versions) {
    if (!versions.length) return card(t('versions.title'), t('versions.body'), h('p', { class: 'muted' }, t('versions.empty')), { wide: true, id: 'versions' });
    const selected = new Set(state.selection);
    const rows = versions.map((v) =>
      h(
        'tr',
        { class: selected.has(v.id) ? 'row-active' : '' },
        h(
          'td',
          null,
          h('input', {
            type: 'checkbox',
            checked: selected.has(v.id),
            'aria-label': t('versions.include') + ': ' + versionName(v),
            onchange: (e) => DH.app.toggleVersion(v.id, e.target.checked),
          })
        ),
        h(
          'td',
          { class: 'version-cell' },
          h('input', { type: 'text', value: v.label || '', placeholder: v.name, 'aria-label': t('versions.label'), onchange: (e) => DH.app.updateVersion(v.id, { label: e.target.value.trim() }) }),
          h('input', { type: 'text', class: 'notes', value: v.notes || '', placeholder: t('versions.notesPlaceholder'), 'aria-label': t('field.notes'), onchange: (e) => DH.app.updateVersion(v.id, { notes: e.target.value.trim() }) }),
          v.label ? h('small', { class: 'muted' }, v.name) : null
        ),
        h('td', null, formatDate(v.addedAt)),
        h('td', null, t('kind.' + v.kind)),
        h('td', { class: 'num' }, num(v.rows, 0)),
        h('td', { class: 'num' }, num(v.sessions, 0)),
        h('td', null, (v.builds || []).join(', ')),
        h(
          'td',
          { class: 'actions' },
          selected.size === 1 && selected.has(v.id)
            ? h('span', { class: 'chip chip-ok' }, t('versions.active'))
            : h('button', { type: 'button', onclick: async () => { await DH.app.activate(v.id); DH.app.render(); } }, t('versions.only')),
          h('button', { type: 'button', class: 'ghost', onclick: async () => { const rec = await DH.store.get(v.id); DH.dom.download(rec.name, rec.bytes); } }, t('versions.download')),
          v.shared ? h('span', { class: 'chip', title: t('versions.sharedAt', { date: formatDate(v.shared.at) }) }, t('versions.shared')) : null,
          // A team version that is no longer the latest can be shared again to become it.
          DH.shared.enabled() && (!v.shared || (state.shared && state.shared.latest && state.shared.latest !== v.shared.id))
            ? h('button', { type: 'button', class: 'ghost', title: v.shared ? t('versions.shareAgain.title') : null, onclick: () => openShare(v.id, versionName(v)) }, t(v.shared ? 'versions.shareAgain' : 'versions.share'))
            : null,
          h('button', { type: 'button', class: 'ghost danger', onclick: () => { if (root.confirm(t('versions.confirmDelete', { name: versionName(v) }))) DH.app.removeVersion(v.id); } }, t('versions.delete'))
        )
      )
    );
    return card(
      t('versions.title'),
      t('versions.body'),
      table([t('versions.include'), t('field.version'), t('field.addedAt'), t('field.kind'), t('field.rows'), t('quality.sessions'), t('col.build'), ''], rows, { class: 'versions-table' }),
      { wide: true, id: 'versions' }
    );
  }

  // endregion

  // region Comparison
  const TREND_ICON = { closer: '', further: '', same: '', stays_in: '✓ ', none: '' };

  function diffText(row) {
    if (row.diff === null) return '–';
    const sign = row.diff > 0 ? '+' : row.diff < 0 ? '−' : '±';
    const abs = Math.abs(row.diff);
    if (row.unit === '%') return sign + num(abs, 1) + ' ' + t('unit.pp');
    return sign + formatValue(abs, row.unit);
  }

  function intervalText(row) {
    const ci = row.interval;
    if (!ci) return h('span', { class: 'muted', title: t('compare.noTest.help') }, t('compare.noTest'));
    const unit = row.unit === '%' ? ' ' + t('unit.pp') : row.unit === 's' ? ' s' : '';
    const range = '[' + num(ci.low, 1) + '; ' + num(ci.high, 1) + ']' + unit;
    const verdict = row.distinguishable ? t('compare.distinguishable') : t('compare.notDistinguishable');
    return h(
      'span',
      { class: row.distinguishable ? 'ci ci-yes' : 'ci', title: t('compare.method.' + ci.method) },
      h('span', { class: 'ci-range' }, range),
      h('span', { class: 'ci-verdict' }, verdict + (row.reliable ? '' : ' *'))
    );
  }

  function alarmItems(list) {
    if (!list.length) return h('p', { class: 'muted' }, t('quality.none'));
    return h(
      'ul',
      { class: 'alarm-list' },
      list.map((a) =>
        h(
          'li',
          null,
          h('span', { class: 'alarm-rule' }, h('span', { class: 'kpi-code' }, a.kpi), ' ', pick(DH.kpiMeta.kpis[a.kpi].rules[a.rule]), a.key ? h('span', { class: 'alarm-key' }, alarmKey(a.key)) : null),
          h('span', { class: 'alarm-detail' }, t('alarms.observed', { value: formatValue(a.value, '%'), comparator: COMPARATOR[a.comparator], threshold: formatValue(a.threshold, '%'), n: a.n }))
        )
      )
    );
  }

  function compareBody(state, versions, cmp) {
    const byId = new Map(versions.map((v) => [v.id, v]));
    const a = byId.get(state.compare.base);
    const b = byId.get(state.compare.other);
    const minPlayers = state.config.sample.min_players;
    const header = h(
      'dl',
      { class: 'facts facts-grid' },
      [[a, cmp.base], [b, cmp.other]].map(([v, res], i) =>
        h(
          'div',
          null,
          h('dt', null, t(i ? 'compare.other' : 'compare.base') + ': ' + versionName(v)),
          h('dd', null, t('compare.sessions', { n: num(res.dataset.report.sessionsIncluded, 0), build: res.dataset.targetBuild || '–' }))
        )
      )
    );
    const rows = [];
    for (const pillar of Object.keys(DH.kpiMeta.pillars)) {
      rows.push(h('tr', { class: 'group-row' }, h('th', { colspan: '6', scope: 'colgroup' }, pick(DH.kpiMeta.pillars[pillar]))));
      for (const row of cmp.rows.filter((r) => DH.kpiMeta.kpis[r.id].pillar === pillar)) {
        rows.push(
          h(
            'tr',
            { class: row.statusChanged ? 'row-changed' : '' },
            h('td', null, kpiTitle(row.id)),
            h('td', { class: 'num' }, formatValue(row.a.value, row.unit), ' ', DH.dom.kpiStatus(row.a, minPlayers)),
            h('td', { class: 'num' }, formatValue(row.b.value, row.unit), ' ', DH.dom.kpiStatus(row.b, minPlayers)),
            h('td', { class: 'num strong' }, diffText(row)),
            h('td', null, h('span', { class: 'trend trend-' + row.trend }, TREND_ICON[row.trend] ? h('span', { 'aria-hidden': 'true' }, TREND_ICON[row.trend]) : null, t('trend.' + row.trend))),
            h('td', null, intervalText(row))
          )
        );
      }
    }
    return [
      header,
      table([t('col.kpi'), t('compare.base'), t('compare.other'), t('compare.diff'), t('compare.trend'), t('compare.interval')], rows, { class: 'compare-table' }),
      h('p', { class: 'footnote' }, t('compare.footnote', { n: minPlayers })),
      h('div', { class: 'two-col' }, h('div', null, h('h3', null, t('compare.newAlarms', { n: cmp.newAlarms.length })), alarmItems(cmp.newAlarms)), h('div', null, h('h3', null, t('compare.resolvedAlarms', { n: cmp.resolvedAlarms.length })), alarmItems(cmp.resolvedAlarms))),
    ];
  }

  function compareCard(state, versions) {
    const title = t('compare.title');
    if (versions.length < 2) return card(title, t('compare.body'), h('p', { class: 'muted' }, t('compare.needTwo')), { wide: true, id: 'compare' });
    const options = versions.map((v) => ({ value: v.id, label: versionName(v) + ' · ' + formatDate(v.addedAt) }));
    const controls = h(
      'div',
      { class: 'form-grid' },
      field(t('compare.base'), t('compare.base.help'), select(state.compare.base, options, (v) => DH.app.setCompare({ base: v }))),
      field(t('compare.other'), t('compare.other.help'), select(state.compare.other, options, (v) => DH.app.setCompare({ other: v })))
    );
    const slot = h('div', null, h('p', { class: 'muted' }, t('compare.loading')));
    if (state.compare.base === state.compare.other) {
      slot.replaceChildren(h('p', { class: 'muted' }, t('compare.same')));
    } else {
      DH.app.comparison(state.compare.base, state.compare.other).then((cmp) => slot.replaceChildren(...(cmp ? compareBody(state, versions, cmp) : [h('p', { class: 'muted' }, t('compare.needTwo'))])));
    }
    return card(title, t('compare.body'), [controls, slot], { wide: true, id: 'compare' });
  }
  // endregion

  // region Results
  function summaryCard(state) {
    const out = state.output;
    const minPlayers = state.config.sample.min_players;
    const rows = [];
    for (const pillar of Object.keys(DH.kpiMeta.pillars)) {
      const p = DH.kpiMeta.pillars[pillar];
      rows.push(h('tr', { class: 'group-row' }, h('th', { colspan: '6', scope: 'colgroup' }, pick(p), h('span', { class: 'muted' }, ' · ' + pick(p.objective)))));
      for (const id of out.order.filter((k) => DH.kpiMeta.kpis[k].pillar === pillar)) {
        const r = out.results[id];
        const triggered = r.alarms.filter((a) => a.triggered).length;
        rows.push(
          h(
            'tr',
            null,
            h('td', null, kpiTitle(id)),
            h('td', { class: 'num strong' }, formatValue(r.value, r.unit), r.unit === 'count' || r.unit === 'per_player' ? h('small', { class: 'muted' }, ' ' + DH.dom.unitLabel(r.unit)) : null),
            h('td', { class: 'num' }, DH.dom.rangeText(r)),
            h('td', null, DH.dom.rangeChip(r, r.reliable ? null : t('provisional', { n: minPlayers }))),
            h('td', { class: 'num' }, num(r.players, 0), r.reliable ? null : h('span', { class: 'flag', title: t('provisional', { n: minPlayers }) }, ' *')),
            h('td', { class: 'num' }, triggered ? h('a', { href: '#alarm-' + id, onclick: (e) => { e.preventDefault(); const el = root.document.getElementById('alarm-' + id); if (el) el.scrollIntoView({ behavior: 'smooth' }); } }, String(triggered)) : '0')
          )
        );
      }
    }
    return card(
      t('summary.title'),
      t('summary.body'),
      [
        table([t('col.kpi'), t('col.value'), t('col.expected'), t('col.range'), t('col.players'), t('col.alarms')], rows, { class: 'summary' }),
        h('p', { class: 'footnote' }, '* ' + t('provisional', { n: minPlayers })),
      ],
      { wide: true, id: 'summary' }
    );
  }

  function alarmKey(key) {
    return key ? String(key).split('|').join(' · ') : '';
  }

  function alarmsCard(state) {
    const out = state.output;
    const groups = [];
    for (const id of out.order) {
      const r = out.results[id];
      const active = r.alarms.filter((a) => a.triggered);
      if (!active.length) continue;
      const meta = DH.kpiMeta.kpis[id];
      groups.push(
        h(
          'div',
          { class: 'alarm-group', id: 'alarm-' + id },
          h('h3', null, kpiTitle(id)),
          h(
            'ul',
            { class: 'alarm-list' },
            active.map((a) =>
              h(
                'li',
                { class: a.provisional ? 'provisional' : '' },
                h('span', { class: 'alarm-rule' }, pick(meta.rules[a.rule]), a.key ? h('span', { class: 'alarm-key' }, alarmKey(a.key)) : null),
                h('span', { class: 'alarm-detail' }, t('alarms.observed', { value: formatValue(a.value, '%'), comparator: COMPARATOR[a.comparator], threshold: formatValue(a.threshold, '%'), n: a.n })),
                a.provisional ? h('span', { class: 'chip chip-no_data' }, t('alarms.provisional')) : null
              )
            )
          )
        )
      );
    }
    return card(t('alarms.title'), t('alarms.body'), groups.length ? groups : h('p', { class: 'muted' }, t('alarms.none')), { wide: true, id: 'alarms' });
  }

  function decisionsCard(state) {
    const cases = DH.kpiMeta.decisionCases;
    const triggered = state.output.decisions.filter((d) => d.triggered);
    const body = triggered.length
      ? h('ul', { class: 'decision-list' }, triggered.map((d) => h('li', null, pick(cases.find((c) => c.id === d.id).text))))
      : h('p', { class: 'muted' }, t('decisions.none'));
    return card(t('decisions.title'), null, body, { wide: true, id: 'decisions' });
  }
  // endregion

  // region Data validation
  function qualityCard(state) {
    const rep = state.dataset.report;
    const s = rep.sampling;
    const facts = [
      [t('quality.rowsRead'), num(rep.rowsRead, 0)],
      [t('quality.filesMerged'), num(rep.filesMerged, 0)],
      [t('quality.duplicateEvents'), num(rep.duplicateEvents, 0)],
      [t('quality.knownEvents'), num(rep.knownEvents, 0)],
      [t('quality.unknownNames'), rep.unknownNames.length ? rep.unknownNames.map((u) => u.name + ' (' + u.count + ')').join(', ') : t('quality.none')],
      [t('quality.propErrors'), num(rep.propErrors, 0)],
      [t('quality.withoutSession'), num(rep.eventsWithoutSession, 0)],
      [t('quality.included'), num(rep.sessionsIncluded, 0) + ' / ' + num(rep.sessionsTotal, 0)],
      [t('quality.excludedShare'), formatValue(rep.excludedShare, '%')],
      [t('quality.sampling'), num(s.offIntervals, 0) + ' / ' + num(s.intervals, 0)],
      [t('quality.duplicates'), num(s.duplicates, 0)],
      [t('quality.outOfBounds'), num(s.outOfBounds, 0)],
      [t('quality.seqGaps'), num(rep.seqGaps, 0)],
      [t('quality.cheat'), num(rep.cheatEther, 0)],
    ];
    const sessions = state.dataset.sessions.map((x) =>
      h(
        'tr',
        { class: x.included ? '' : 'row-muted' },
        h('td', null, h('code', null, x.id)),
        h('td', null, x.build || '–'),
        h('td', { class: 'num' }, formatDuration(x.activeSeconds)),
        h('td', { class: 'num' }, num(x.eventCount, 0)),
        h('td', null, x.levels.map((l) => l.replace('level_', '')).join(', ')),
        h('td', null, x.included ? h('span', { class: 'chip chip-ok' }, t('state.included')) : h('span', { class: 'chip chip-no_data' }, t('reason.' + x.reason)))
      )
    );
    const pairs = Object.keys(rep.pairs).map((name) => {
      const p = rep.pairs[name];
      return h(
        'tr',
        null,
        h('td', null, t('pair.' + name)),
        h('td', { class: 'num' }, num(p.complete, 0)),
        h('td', { class: 'num' + (p.incomplete ? ' warn' : '') }, num(p.incomplete, 0)),
        h('td', { class: 'num' + (p.unmatchedEnds ? ' warn' : '') }, num(p.unmatchedEnds, 0))
      );
    });
    return card(
      t('quality.title'),
      t('quality.body', { min: state.config.filters.min_active_s }),
      [
        h('dl', { class: 'facts facts-grid' }, facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
        h('h3', null, t('quality.sessions')),
        table([t('col.session'), t('col.build'), t('col.active'), t('col.events'), t('col.levels'), t('col.state')], sessions),
        h('h3', null, t('quality.pairs')),
        table([t('col.pair'), t('col.complete'), t('col.incomplete'), t('col.unmatched')], pairs),
      ],
      { wide: true, id: 'quality' }
    );
  }
  // endregion

  // region Configuration
  function filtersCard(state) {
    const f = state.config.filters;
    const builds = state.dataset ? state.dataset.builds : [];
    const autoBuild = state.dataset && !f.build ? state.dataset.targetBuild : '';
    const values = (key) => {
      if (!state.dataset) return [];
      return [...new Set(state.dataset.sessions.filter((s) => s[key]).map((s) => s[key]))].sort();
    };
    const segment = (key, prop) =>
      select(f[prop] || '', [{ value: '', label: t('filters.all') }].concat(values(key).map((v) => ({ value: v, label: DH.dom.segmentLabel(key, v) }))), (v) => DH.app.updateConfig((c) => (c.filters[prop] = v)));
    return card(
      t('filters.title'),
      null,
      h(
        'div',
        { class: 'form-grid' },
        field(t('filters.build'), t('filters.build.help'), select(f.build || '', [{ value: '', label: t('filters.build.auto', { build: autoBuild || '–' }) }].concat(builds.map((b) => ({ value: b, label: b }))), (v) => DH.app.updateConfig((c) => (c.filters.build = v)))),
        field(t('filters.min_active_s'), t('filters.min_active_s.help'), numberInput(f.min_active_s, { min: 0, max: 7200, step: 10 }, (v) => DH.app.updateConfig((c) => (c.filters.min_active_s = v === null ? DH.defaultConfig.filters.min_active_s : v)))),
        field(
          t('filters.require_session_started'),
          t('filters.require_session_started.help'),
          h('input', { type: 'checkbox', checked: f.require_session_started !== false, onchange: (e) => DH.app.updateConfig((c) => (c.filters.require_session_started = e.target.checked)) })
        ),
        field(t('filters.experience_group'), t('filters.experience_group.help'), segment('experienceGroup', 'experience_group')),
        field(t('filters.control_scheme'), t('filters.control_scheme.help'), segment('controlScheme', 'control_scheme')),
        field(t('filters.min_players'), t('filters.min_players.help'), numberInput(state.config.sample.min_players, { min: 1, max: 100, step: 1 }, (v) => DH.app.updateConfig((c) => (c.sample.min_players = v === null ? DH.defaultConfig.sample.min_players : v)))),
        field(t('filters.cell_m'), t('filters.cell_m.help'), numberInput(state.config.grid.cell_m, { min: 1, max: 50, step: 1 }, (v) => DH.app.updateConfig((c) => (c.grid.cell_m = v === null ? DH.defaultConfig.grid.cell_m : v))))
      ),
      { id: 'filters' }
    );
  }

  function referencesCard(state) {
    const refs = state.config.references;
    const levels = DH.eventDictionary.level_ids;
    const help = DH.kpiMeta.referenceHelp;
    const levelOptions = levels.map((l) => ({ value: l, label: l }));
    const setLevel = (level, key, value) => DH.app.updateConfig((c) => (c.references.levels[level][key] = value));
    const rows = levels.map((level) => {
      const r = refs.levels[level];
      return h(
        'tr',
        null,
        h('th', { scope: 'row' }, level),
        h('td', null, numberInput(r.required_skill_gates, { min: 0, step: 1 }, (v) => setLevel(level, 'required_skill_gates', v === null ? 0 : v))),
        h('td', null, numberInput(r.walkable_cells, { min: 1, step: 1 }, (v) => setLevel(level, 'walkable_cells', v))),
        h(
          'td',
          null,
          h('input', {
            type: 'text',
            value: (r.secret_ids || []).join(', '),
            onchange: (e) => setLevel(level, 'secret_ids', e.target.value.split(',').map((s) => s.trim()).filter(Boolean)),
          })
        )
      );
    });
    const headers = [t('col.level')].concat(['required_skill_gates', 'walkable_cells', 'secret_ids'].map((k) => h('span', { title: pick(help[k]) }, t('ref.' + k))));
    return card(
      t('references.title'),
      t('references.body'),
      [
        table(headers, rows, { class: 'edit-table' }),
        h('ul', { class: 'help-list' }, ['required_skill_gates', 'walkable_cells', 'secret_ids'].map((k) => h('li', null, h('strong', null, t('ref.' + k) + '. '), pick(help[k])))),
        h(
          'div',
          { class: 'form-grid' },
          field(t('ref.dusk_unlock_level'), pick(help.dusk_unlock_level), select(refs.dusk_unlock_level, levelOptions, (v) => DH.app.updateConfig((c) => (c.references.dusk_unlock_level = v)))),
          field(t('ref.economy_check_level'), pick(help.economy_check_level), select(refs.economy_check_level, levelOptions, (v) => DH.app.updateConfig((c) => (c.references.economy_check_level = v)))),
          field(t('ref.cheapest_upgrade_cost'), pick(help.cheapest_upgrade_cost), numberInput(refs.cheapest_upgrade_cost, { min: 1, step: 1 }, (v) => DH.app.updateConfig((c) => (c.references.cheapest_upgrade_cost = v))))
        ),
      ],
      { wide: true, id: 'references' }
    );
  }

  /**
   * Expected range, side policies and alarm parameters of one KPI. Every change is saved and
   * recalculated at once. Shared by the threshold list and the panel of each KPI in the Lab.
   */
  function kpiSettings(state, id) {
    const cfg = state.config.kpis[id];
    const meta = DH.kpiMeta.kpis[id];
    const r = state.output ? state.output.results[id] : null;
    const unit = r ? r.unit : '';
    const eh = DH.kpiMeta.expectedHelp;
    const policyOptions = [{ value: 'alarm', label: t('policy.alarm') }, { value: 'notice', label: t('policy.notice') }];
    const params = Object.keys(cfg.alarms).map((p) => {
      const pm = meta.params[p];
      return field(pick(pm.label) + (pm.unit ? ' (' + pm.unit + ')' : ''), pick(pm.help), numberInput(cfg.alarms[p], pm, (v) => DH.app.updateConfig((c) => (c.kpis[id].alarms[p] = v === null ? DH.defaultConfig.kpis[id].alarms[p] : v))));
    });
    const changed = JSON.stringify(cfg) !== JSON.stringify(DH.defaultConfig.kpis[id]);
    const policies = [
      field(t('policy.below'), pick(eh.policy), select(cfg.policy.below, policyOptions, (v) => DH.app.updateConfig((c) => (c.kpis[id].policy.below = v)))),
      field(t('policy.above'), pick(eh.policy), select(cfg.policy.above, policyOptions, (v) => DH.app.updateConfig((c) => (c.kpis[id].policy.above = v)))),
    ];
    const range = cfg.levels
      ? [
          h('h3', { class: 'settings-title' }, t('settings.rangeByLevel')),
          h('p', { class: 'muted small' }, pick(eh.byLevel)),
          levelRangeTable(id, cfg.levels),
          h('div', { class: 'form-grid' }, policies),
        ]
      : [
          h('h3', { class: 'settings-title' }, t('settings.range')),
          h(
            'div',
            { class: 'form-grid' },
            field(t('expected.min') + (unit ? ' (' + DH.dom.unitLabel(unit) + ')' : ''), pick(eh.min), numberInput(cfg.expected.min, { step: 'any' }, (v) => DH.app.updateConfig((c) => (c.kpis[id].expected.min = v)))),
            field(t('expected.max') + (unit ? ' (' + DH.dom.unitLabel(unit) + ')' : ''), pick(eh.max), numberInput(cfg.expected.max, { step: 'any' }, (v) => DH.app.updateConfig((c) => (c.kpis[id].expected.max = v)))),
            policies
          ),
        ];
    return [
      range,
      params.length ? h('h3', { class: 'settings-title' }, t('settings.alarms')) : null,
      params.length ? h('div', { class: 'form-grid' }, params) : null,
      h(
        'div',
        { class: 'button-row' },
        h('button', { type: 'button', class: 'ghost', disabled: !changed, onclick: () => DH.app.updateConfig((c) => (c.kpis[id] = DH.util.deepClone(DH.defaultConfig.kpis[id]))) }, t('thresholds.restoreKpi')),
        h('span', { class: 'muted small' }, changed ? t('settings.changed') : t('settings.gdd'))
      ),
    ];
  }

  /** Minimum and maximum of each level, in minutes, for a KPI with one range per level. */
  function levelRangeTable(id, levels) {
    const set = (level, key, v) =>
      DH.app.updateConfig((c) => {
        c.kpis[id].levels[level] = c.kpis[id].levels[level] || { min: null, max: null };
        c.kpis[id].levels[level][key] = v;
      });
    const rows = DH.eventDictionary.level_ids.map((level) => {
      const r = levels[level] || {};
      const invalid = Number.isFinite(r.min) && Number.isFinite(r.max) && r.min > r.max;
      return h(
        'tr',
        null,
        h('th', { scope: 'row' }, DH.dom.levelName(level)),
        h('td', null, numberInput(r.min, { min: 0, max: 600, step: 0.5 }, (v) => set(level, 'min', v))),
        h('td', null, numberInput(r.max, { min: 0, max: 600, step: 0.5 }, (v) => set(level, 'max', v))),
        h('td', { class: invalid ? 'message-alarm small' : 'muted small' }, invalid ? t('settings.rangeInvalid') : Number.isFinite(r.min) && Number.isFinite(r.max) ? '' : t('settings.rangeEmpty'))
      );
    });
    return table([t('col.level'), t('expected.min') + ' (min)', t('expected.max') + ' (min)', ''], rows, { class: 'edit-table' });
  }

  function kpiEditor(state, id) {
    const meta = DH.kpiMeta.kpis[id];
    const r = state.output ? state.output.results[id] : null;
    const minPlayers = state.config.sample.min_players;
    return h(
      'details',
      { class: 'kpi-editor', open: openKpis.has(id), ontoggle: (e) => (e.target.open ? openKpis.add(id) : openKpis.delete(id)) },
      h('summary', null, kpiTitle(id), r ? DH.dom.kpiStatus(r, minPlayers) : null),
      h(
        'div',
        { class: 'kpi-editor-body' },
        h(
          'dl',
          { class: 'facts' },
          h('dt', null, t('thresholds.measures')),
          h('dd', null, pick(meta.measures)),
          h('dt', null, t('thresholds.calculation')),
          h('dd', null, pick(meta.calculation)),
          h('dt', null, t('thresholds.events')),
          h('dd', null, meta.events.map((e) => h('code', null, e)).reduce((acc, el, i) => (i ? acc.concat([', ', el]) : [el]), [])),
          h('dt', null, t('thresholds.above')),
          h('dd', null, pick(meta.above)),
          h('dt', null, t('thresholds.below')),
          h('dd', null, pick(meta.below))
        ),
        kpiSettings(state, id)
      )
    );
  }

  function thresholdsCard(state) {
    const importInput = h('input', {
      type: 'file',
      accept: '.json,application/json',
      class: 'visually-hidden',
      onchange: async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          if (!data || typeof data !== 'object' || !data.kpis) throw new Error('kpis');
          DH.app.replaceConfig(DH.util.deepMerge(DH.util.deepClone(DH.defaultConfig), DH.store.upgradeConfig(data)));
          DH.app.setMessage('ok', t('thresholds.imported', { name: file.name }));
        } catch (err) {
          DH.app.setMessage('alarm', t('thresholds.importError', { name: file.name }));
        }
      },
    });
    const groups = Object.keys(DH.kpiMeta.pillars).map((pillar) =>
      h('div', { class: 'pillar-block' }, h('h3', null, pick(DH.kpiMeta.pillars[pillar])), DH.kpis.ORDER.filter((id) => DH.kpiMeta.kpis[id].pillar === pillar).map((id) => kpiEditor(state, id)))
    );
    return card(
      t('thresholds.title'),
      t('thresholds.body'),
      [
        h(
          'div',
          { class: 'button-row' },
          h('button', { type: 'button', onclick: () => DH.dom.download('duskheir_metrics_config.json', JSON.stringify(state.config, null, 2), 'application/json') }, t('thresholds.export')),
          h('button', { type: 'button', class: 'ghost', onclick: () => importInput.click() }, t('thresholds.import')),
          h(
            'button',
            {
              type: 'button',
              class: 'ghost danger',
              onclick: () => {
                if (!root.confirm(t('thresholds.confirmRestore'))) return;
                DH.store.clearConfig();
                DH.app.replaceConfig(DH.util.deepClone(DH.defaultConfig));
              },
            },
            t('thresholds.restoreAll')
          ),
          importInput
        ),
        groups,
      ],
      { wide: true, id: 'thresholds' }
    );
  }
  // endregion

  // region Level maps
  /**
   * Top-down captures generated in Godot (js/config/level_maps.js). For each level it reports
   * the area covered and, with data loaded, the share of presence time and of fall and trap
   * events that fall inside the capture, which checks that world and image coordinates agree.
   */
  function mapsCard(state) {
    const maps = DH.levelMaps && DH.levelMaps.levels ? DH.levelMaps.levels : {};
    const levels = DH.eventDictionary.level_ids;
    const inside = (map, x, z) => x >= map.x_min && x <= map.x_max && z >= map.z_min && z <= map.z_max;
    const results = state.output ? state.output.results : null;
    const cellM = state.config.grid.cell_m;
    const pct = (v) => DH.dom.formatValue(v, '%');
    const rows = levels.map((level) => {
      const map = maps[level];
      if (!map) return h('tr', null, h('th', { scope: 'row' }, level), h('td', { colspan: 5, class: 'muted' }, t('maps.missing')));
      let presence = null;
      let hazards = null;
      if (results) {
        const heat = results.E02.extra.heat && results.E02.extra.heat[level];
        if (heat && heat.cells.length) {
          let total = 0;
          let within = 0;
          for (const c of heat.cells) {
            const [i, j] = c.cell.split(',').map(Number);
            total += c.seconds;
            if (inside(map, (i + 0.5) * cellM, (j + 0.5) * cellM)) within += c.seconds;
          }
          presence = total ? (within / total) * 100 : null;
        }
        const points = (results.PL02.extra.points || {})[level] || [];
        if (points.length) hazards = (points.filter((p) => inside(map, p.x, p.z)).length / points.length) * 100;
      }
      const count = (kind) => map.markers.filter((m) => m.kind === kind).length;
      return h(
        'tr',
        null,
        h('th', { scope: 'row' }, level),
        h('td', { class: 'num' }, map.width + ' × ' + map.height + ' px'),
        h('td', { class: 'num' }, DH.i18n.number(map.x_max - map.x_min, 0) + ' × ' + DH.i18n.number(map.z_max - map.z_min, 0) + ' m'),
        h('td', { class: 'num' }, t('maps.markerCounts', { secrets: count('secret'), sections: count('section'), checkpoints: count('checkpoint') })),
        h('td', { class: 'num' }, presence === null ? '–' : pct(presence)),
        h('td', { class: 'num' }, hazards === null ? '–' : pct(hazards))
      );
    });
    const headers = [t('col.level'), t('maps.image'), t('maps.area'), t('maps.markers'), t('maps.presenceInside'), t('maps.hazardsInside')];
    return card(
      t('maps.title'),
      t('maps.body'),
      [
        DH.levelMaps ? h('p', { class: 'muted' }, t('maps.generated', { date: DH.levelMaps.generated || '–' })) : h('p', { class: 'message message-notice' }, t('maps.none')),
        DH.dom.table(headers, rows),
      ],
      { wide: true, id: 'maps' }
    );
  }
  // endregion

  function contents(hasData) {
    const items = [['source', 'source.title'], ['versions', 'versions.title']];
    if (hasData) items.push(['summary', 'summary.title'], ['alarms', 'alarms.title'], ['quality', 'quality.title']);
    items.push(['compare', 'compare.title']);
    items.push(['filters', 'filters.title'], ['references', 'references.title'], ['maps', 'maps.title'], ['thresholds', 'thresholds.title']);
    return h(
      'nav',
      { class: 'contents', 'aria-label': 'Contents' },
      items.map(([id, key]) =>
        h('a', { href: '#' + id, onclick: (e) => { e.preventDefault(); const el = root.document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth' }); } }, t(key))
      )
    );
  }

  function render(state) {
    const main = h('main', { class: 'page' });
    const hasData = !!state.output;
    main.appendChild(contents(hasData));
    const grid = h('div', { class: 'grid' });
    grid.appendChild(sourceCard(state));
    grid.appendChild(activeCard(state));
    const versionsSlot = h('div', { class: 'card-slot card-wide' });
    const compareSlot = h('div', { class: 'card-slot card-wide' });
    grid.appendChild(versionsSlot);
    DH.store.list().then((versions) => {
      versionsSlot.replaceChildren(versionsCard(state, versions));
      compareSlot.replaceChildren(compareCard(state, versions));
    });
    if (hasData) {
      grid.appendChild(summaryCard(state));
      grid.appendChild(alarmsCard(state));
      grid.appendChild(decisionsCard(state));
      grid.appendChild(qualityCard(state));
    }
    grid.appendChild(compareSlot);
    grid.appendChild(filtersCard(state));
    grid.appendChild(referencesCard(state));
    grid.appendChild(mapsCard(state));
    grid.appendChild(thresholdsCard(state));
    main.appendChild(grid);
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.admin = { render, kpiSettings, openShare, versionName, diffText, intervalText, TREND_ICON };
})(typeof window !== 'undefined' ? window : globalThis);
