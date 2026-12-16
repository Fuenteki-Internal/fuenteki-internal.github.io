/*
 * Small DOM helpers and the shared pieces of the interface (status chips, value formatting).
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  /** h('div', { class: 'x', onclick: fn }, child, 'text', [more]) */
  function h(tag, attrs) {
    const el = root.document.createElement(tag);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const value = attrs[key];
        if (value === null || value === undefined || value === false) continue;
        if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
        else if (key === 'class') el.className = value;
        else if (key === 'html') el.innerHTML = value;
        else if (key in el && typeof value !== 'string') el[key] = value;
        else el.setAttribute(key, value === true ? '' : value);
      }
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach((c) => append(el, c));
    else if (child instanceof root.Node) el.appendChild(child);
    else el.appendChild(root.document.createTextNode(String(child)));
  }

  const SIDE_ICON = { above: '▲', below: '▼', in: '✓', none: '–' };

  function formatValue(value, unit) {
    const { t, number } = DH.i18n;
    if (value === null || value === undefined) return '–';
    switch (unit) {
      case '%':
        return number(value, 1) + ' %';
      case 's':
        return number(value, Math.abs(value) < 100 ? 1 : 0) + ' s';
      case 'count':
      case 'per_player':
        return number(value, 2);
      default:
        return number(value, 2) + (unit ? ' ' + unit : '');
    }
  }

  function unitLabel(unit) {
    const u = DH.kpiMeta.units[unit];
    return u ? DH.i18n.pick(u) : unit || '';
  }

  // Text keys of the values that have a readable label; other values are shown as recorded
  // (OS, resolution, CPU and GPU names).
  const SEGMENT_KEYS = {
    controlScheme: (v) => 'scheme.' + v,
    experienceGroup: (v) => 'group.' + v,
    windowMode: (v) => 'window.' + v,
    ram: (v) => 'ram.' + v,
    cpuCores: () => 'part.cores',
    refreshHz: () => 'part.hz',
  };

  /** Readable label of a segment or participant value. */
  function segmentLabel(key, value) {
    const k = SEGMENT_KEYS[key] && SEGMENT_KEYS[key](value);
    if (!k) return value;
    const text = DH.i18n.t(k, { n: value });
    return text === k ? value : text;
  }

  function formatRange(range, unit) {
    if (!range) return '–';
    const f = (v) => formatValue(v, unit).replace(/^-/, '\u2212');
    return f(range.min) + ' – ' + f(range.max);
  }

  /** "Nivel 3" for level_03. */
  function levelName(id) {
    return id ? DH.i18n.t('lab.level', { n: String(id).replace('level_', '').replace(/^0/, '') }) : '–';
  }

  /**
   * Expected range of a KPI result as text. A KPI judged level by level (rowRanges) has no
   * single range: the short form says so and the long form lists the range of each level.
   */
  function rangeText(r, long) {
    if (!r || !r.rowRanges) return formatRange(r && r.range, r && r.unit);
    if (!long) return DH.i18n.t('range.perLevel');
    return levelRangesText(DH.app.state.config.kpis[r.id]);
  }

  /** "Nivel 1: 7–15 min; Nivel 2: …" from the per-level ranges of a KPI configuration. */
  function levelRangesText(cfg) {
    const n = (v) => (Number.isFinite(v) ? DH.i18n.number(v, Number.isInteger(v) ? 0 : 1) : '–');
    return Object.keys((cfg && cfg.levels) || {})
      .sort()
      .map((l) => levelName(l) + ': ' + n(cfg.levels[l].min) + '\u2013' + n(cfg.levels[l].max) + ' min')
      .join('; ');
  }

  function statusChip(status, side, provisional) {
    const { t } = DH.i18n;
    const icon = status === 'missing_reference' || status === 'no_data' ? '–' : SIDE_ICON[side || 'none'];
    const title = t('status.' + status) + (side && side !== 'none' ? ', ' + t('side.' + side) : '');
    return h(
      'span',
      { class: 'chip chip-' + status + (provisional ? ' chip-provisional' : ''), title: provisional ? title + '. ' + provisional : title },
      h('span', { class: 'chip-icon', 'aria-hidden': 'true' }, icon),
      t('status.' + status)
    );
  }

  /** Position of the KPI value against its expected range, without the alarm rules. */
  function rangeChip(r, provisional) {
    const { t } = DH.i18n;
    const status = r.valueStatus || r.status;
    const icon = status === 'missing_reference' || status === 'no_data' ? '–' : SIDE_ICON[r.side || 'none'];
    const title = t('range.' + status) + (r.side && r.side !== 'none' && r.side !== 'in' ? ', ' + t('side.' + r.side) : '');
    return h(
      'span',
      { class: 'chip chip-' + status + (provisional ? ' chip-provisional' : ''), title: provisional ? title + '. ' + provisional : title },
      h('span', { class: 'chip-icon', 'aria-hidden': 'true' }, icon),
      t('range.' + status)
    );
  }

  /** Number of population alarm rules that the data meet. */
  function alarmBadge(count) {
    const { t } = DH.i18n;
    if (!count) return null;
    return h('span', { class: 'chip chip-alarms' }, h('span', { class: 'chip-icon', 'aria-hidden': 'true' }, '⚑'), t(count === 1 ? 'lab.alarmsCount.one' : 'lab.alarmsCount', { n: count }));
  }

  /** Range chip and alarm count of one KPI result, shown together. */
  function kpiStatus(r, minPlayers) {
    const { t } = DH.i18n;
    const triggered = (r.alarms || []).filter((a) => a.triggered).length;
    return h('span', { class: 'kpi-status' }, rangeChip(r, r.reliable ? null : t('provisional', { n: minPlayers })), alarmBadge(triggered));
  }

  function card(title, body, children, opts) {
    return h(
      'section',
      { class: 'card' + (opts && opts.wide ? ' card-wide' : ''), id: opts && opts.id },
      h('h2', null, title),
      body ? h('p', { class: 'lead' }, body) : null,
      children
    );
  }

  function field(label, help, control) {
    return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, help ? h('span', { class: 'field-help' }, help) : null);
  }

  function table(headers, rows, opts) {
    return h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: (opts && opts.class) || '' },
        h('thead', null, h('tr', null, headers.map((x) => h('th', null, x)))),
        h('tbody', null, rows)
      )
    );
  }

  function formatDate(ms) {
    if (!ms) return '–';
    return new Intl.DateTimeFormat(DH.i18n.lang === 'es' ? 'es-AR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds)) return '–';
    const s = Math.round(seconds);
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

  function download(name, data, type) {
    const blob = data instanceof root.Blob ? data : new root.Blob([data], { type: type || 'application/octet-stream' });
    const url = root.URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    root.document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => root.URL.revokeObjectURL(url), 1000);
  }

  DH.dom = { h, append, formatValue, formatRange, unitLabel, statusChip, rangeChip, alarmBadge, kpiStatus, card, field, table, formatDate, formatDuration, download, SIDE_ICON, segmentLabel, levelName, rangeText, levelRangesText };
})(typeof window !== 'undefined' ? window : globalThis);
