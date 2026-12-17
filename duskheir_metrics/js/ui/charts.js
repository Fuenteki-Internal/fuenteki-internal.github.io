/*
 * Chart components of the dashboard, written without external libraries so the page keeps
 * working offline and from disk.
 *
 * Conventions (shared by every chart):
 *  - Bars are at most 14 px thick with a 4 px rounded data end and a square baseline;
 *    lines are 2 px; markers have r = 4 with a 2 px ring in the surface colour.
 *  - Gridlines and axes are solid hairlines; reference lines (thresholds, limits) are
 *    1.5 px dashed, in the secondary text colour, and carry their name and number.
 *  - Status colours (ok, alarm, notice) are used only when the colour means a status, and
 *    always next to a symbol; series identity uses the categorical slots --series-1..8 in
 *    fixed order. Text never takes a series colour.
 *  - Every mark has a tooltip on hover and keyboard focus, and every chart has a table view,
 *    so no value depends on the tooltip or on colour.
 *  - Bars, matrices and segmented bars are HTML, so their text keeps its size on a phone;
 *    histograms, line charts and maps are SVG drawn at the measured width of their box.
 * All labels are inserted as text nodes, never as HTML.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;
  const NS = 'http://www.w3.org/2000/svg';
  const SIDE_ICON = { above: '▲', below: '▼', in: '✓', none: '' };

  // region Helpers
  function s(tag, attrs) {
    const el = root.document.createElementNS(NS, tag);
    if (attrs) for (const k of Object.keys(attrs)) if (attrs[k] !== null && attrs[k] !== undefined) el.setAttribute(k, attrs[k]);
    for (let i = 2; i < arguments.length; i++) {
      const c = arguments[i];
      if (c === null || c === undefined) continue;
      if (Array.isArray(c)) c.forEach((x) => x && el.appendChild(x));
      else if (typeof c === 'string' || typeof c === 'number') el.appendChild(root.document.createTextNode(String(c)));
      else el.appendChild(c);
    }
    return el;
  }

  function finite(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  /** Round tick values covering [min, max]. */
  function niceTicks(min, max, count) {
    if (!finite(min) || !finite(max)) return [0, 1];
    if (min === max) {
      const pad = Math.abs(min) || 1;
      min -= pad / 2;
      max += pad / 2;
    }
    const raw = (max - min) / (count || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const lo = Math.floor(min / step + 1e-9) * step;
    const hi = Math.ceil(max / step - 1e-9) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v / step) * step);
    return ticks;
  }

  function extent(values) {
    const v = values.filter(finite);
    return v.length ? [Math.min(...v), Math.max(...v)] : [0, 1];
  }

  function statusColor(status) {
    return { ok: 'var(--ok)', alarm: 'var(--alarm)', notice: 'var(--notice)', missing_reference: 'var(--missing)' }[status] || 'var(--no-data)';
  }

  function seriesColor(index) {
    return 'var(--series-' + ((index % 8) + 1) + ')';
  }

  /** Sequential colour for t in [0, 1], one hue from low to high magnitude. */
  function seqColor(t) {
    const p = Math.round(Math.max(0, Math.min(1, t)) * 100);
    return 'color-mix(in oklab, var(--seq-high) ' + p + '%, var(--seq-low))';
  }

  // Stepped scales of ten levels, the same in both themes. Lightness rises at every step
  // (grey 65 to 234 and 46 to 238), so the order can be read in grey or with any colour
  // vision deficiency; adjacent levels differ by at least 7.2 OKLab units under normal,
  // protan, deutan and tritan vision (Machado et al., 2009 simulation).
  // HEAT: magnitudes over the level maps (presence time), indigo to pinkish white.
  // DISCOVERY: share of players who found a secret, deep blue to pale mint.
  const HEAT_STEPS = ['#383D6C', '#38538E', '#6158BC', '#A85BA0', '#F0426E', '#F57548', '#FA990B', '#F7B770', '#F8D90F', '#FFE3EF'];
  const DISCOVERY_STEPS = ['#0F304A', '#184269', '#055B74', '#077381', '#0A8C8C', '#00A78C', '#0CBCB8', '#06D8BD', '#98E7A7', '#CBF9D3'];
  // Levels from this index on are light enough for dark text.
  const STEP_DARK_TEXT = 5;

  /** Index of the level for t in [0, 1]. */
  function stepIndex(steps, t) {
    const x = Math.max(0, Math.min(1, t));
    return Math.min(steps.length - 1, Math.floor(x * steps.length));
  }

  function stepColor(steps, t) {
    return steps[stepIndex(steps, t)];
  }

  const heatColor = (t) => stepColor(HEAT_STEPS, t);

  /** Redraws draw(width) whenever the box changes width. */
  function responsive(draw, className) {
    const box = h('div', { class: 'viz-canvas ' + (className || '') });
    let last = 0;
    const paint = () => {
      const w = Math.floor(box.clientWidth);
      if (!w || w === last) return;
      last = w;
      box.replaceChildren(draw(w, box));
    };
    if (root.ResizeObserver) new root.ResizeObserver(paint).observe(box);
    root.requestAnimationFrame(paint);
    return box;
  }
  // endregion

  // region Tooltip
  let tipEl = null;

  function tip() {
    if (!tipEl) {
      tipEl = h('div', { class: 'viz-tip', role: 'tooltip', hidden: true });
      root.document.body.appendChild(tipEl);
    }
    return tipEl;
  }

  /** rows: [{ value, label, color }] (value first, then the label). */
  function showTip(rows, x, y) {
    const el = tip();
    el.replaceChildren(
      ...rows.map((r) =>
        h('div', { class: 'viz-tip-row' }, r.color ? h('span', { class: 'viz-tip-key', style: 'background:' + r.color }) : null, h('strong', null, r.value), r.label ? h('span', null, r.label) : null)
      )
    );
    el.hidden = false;
    const pad = 14;
    const rect = el.getBoundingClientRect();
    let left = x + pad;
    let top = y + pad;
    if (left + rect.width > root.innerWidth - 8) left = x - rect.width - pad;
    if (top + rect.height > root.innerHeight - 8) top = y - rect.height - pad;
    el.style.left = Math.max(8, left) + 'px';
    el.style.top = Math.max(8, top) + 'px';
  }

  function hideTip() {
    if (tipEl) tipEl.hidden = true;
  }

  /** Makes el show rows (array or function returning it) on hover and focus. */
  function bindTip(el, rows) {
    const get = () => (typeof rows === 'function' ? rows() : rows);
    el.setAttribute('tabindex', '0');
    el.addEventListener('pointermove', (e) => showTip(get(), e.clientX, e.clientY));
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('focus', () => {
      const r = el.getBoundingClientRect();
      showTip(get(), r.right, r.top);
    });
    el.addEventListener('blur', hideTip);
    return el;
  }
  // endregion

  // region Legend, references and table view
  function legend(items) {
    return h(
      'ul',
      { class: 'viz-legend' },
      items.map((it) =>
        h('li', null, h('span', { class: 'viz-key viz-key-' + (it.shape || 'rect'), style: (it.shape === 'band' ? 'background:' : 'background:') + it.color }), it.label)
      )
    );
  }

  function refLegend(band, refs, format, rowBands) {
    const items = [];
    if (band && (finite(band.min) || finite(band.max))) items.push(h('li', null, h('span', { class: 'viz-key viz-key-band' }), DH.i18n.t('viz.expected') + ': ' + format(band.min) + ' – ' + format(band.max)));
    if (rowBands) items.push(h('li', null, h('span', { class: 'viz-key viz-key-band' }), DH.i18n.t('viz.expectedPerRow')));
    for (const r of refs || []) if (finite(r.value)) items.push(h('li', null, h('span', { class: 'viz-key viz-key-ref' }), r.label + ': ' + format(r.value)));
    return items.length ? h('ul', { class: 'viz-legend viz-legend-refs' }, items) : null;
  }

  /** A chart with its title, caption and table view. */
  function block(title, caption, chart, table) {
    const { t } = DH.i18n;
    const tools = h(
      'div',
      { class: 'viz-export' },
      DH.exporter.button(t('export.png'), t('export.png.title'), () => DH.exporter.png(figure, title)),
      table ? DH.exporter.button(t('export.csv'), t('export.csv.title'), () => DH.exporter.csv(title, table.headers, table.rows)) : null
    );
    const figure = h(
      'figure',
      { class: 'viz-block' },
      h('figcaption', null, h('strong', null, title), caption ? h('span', { class: 'viz-caption' }, caption) : null),
      chart,
      table ? h('details', { class: 'viz-table' }, h('summary', null, t('viz.table')), DH.dom.table(table.headers, table.rows.map((r) => h('tr', null, r.map((c, i) => h(i ? 'td' : 'th', { class: i ? 'num' : null, scope: i ? null : 'row' }, c)))))) : null,
      tools
    );
    return figure;
  }
  // endregion

  // region Bar list (HTML)
  /**
   * Horizontal bars on one shared axis.
   * opts: { items: [{ label, sub, value, status, side, interval, values: [{key, value}], tip }],
   *         keys: [{ key, label }] (grouped bars), format, band, refs, domain, integer }
   */
  function barList(opts) {
    const format = opts.format || ((v) => DH.i18n.number(v, 1));
    const items = opts.items;
    const all = [0];
    for (const it of items) {
      if (it.values) it.values.forEach((x) => all.push(x.value));
      else all.push(it.value);
      if (it.interval) all.push(it.interval.low, it.interval.high);
      if (it.band) all.push(it.band.min, it.band.max);
    }
    if (opts.band) all.push(opts.band.min, opts.band.max);
    for (const r of opts.refs || []) all.push(r.value);
    const [lo0, hi0] = opts.domain || extent(all);
    const nice = niceTicks(lo0, hi0, 4);
    const lo = nice[0];
    const hi = nice[nice.length - 1];
    // integer: counts, so only whole numbers get a tick.
    const ticks = opts.integer ? nice.filter((v) => Number.isInteger(v)) : nice;
    const x = (v) => ((v - lo) / (hi - lo || 1)) * 100;
    const zero = x(Math.max(lo, Math.min(hi, 0)));

    const overlay = h('div', { class: 'bars-overlay', 'aria-hidden': 'true' });
    for (const t of ticks) overlay.appendChild(h('span', { class: 'bars-grid', style: 'left:' + x(t) + '%' }));
    if (opts.band && (finite(opts.band.min) || finite(opts.band.max))) {
      const a = x(finite(opts.band.min) ? Math.max(lo, opts.band.min) : lo);
      const b = x(finite(opts.band.max) ? Math.min(hi, opts.band.max) : hi);
      overlay.appendChild(h('span', { class: 'bars-band', style: 'left:' + a + '%;width:' + Math.max(0.5, b - a) + '%' }));
    }
    for (const r of opts.refs || []) if (finite(r.value)) overlay.appendChild(h('span', { class: 'bars-ref', style: 'left:' + x(r.value) + '%' }));

    const rows = [];
    items.forEach((it) => {
      const bars = it.values ? it.values.map((v, k) => ({ value: v.value, color: seriesColor(k), key: v.key })) : [{ value: it.value, color: it.status ? statusColor(it.status) : 'var(--series-1)' }];
      const track = h('div', { class: 'bars-track' + (bars.length > 1 ? ' bars-track-group' : '') });
      // Expected range of this row alone (KPIs judged level by level).
      if (it.band && finite(it.band.min) && finite(it.band.max)) {
        const a = x(Math.max(lo, it.band.min));
        const b = x(Math.min(hi, it.band.max));
        track.appendChild(h('span', { class: 'bars-band bars-band-row', style: 'left:' + a + '%;width:' + Math.max(0.5, b - a) + '%' }));
      }
      for (const b of bars) {
        if (!finite(b.value)) {
          track.appendChild(h('span', { class: 'bars-empty' }, '–'));
          continue;
        }
        const end = x(Math.max(lo, Math.min(hi, b.value)));
        const left = Math.min(zero, end);
        const width = Math.abs(end - zero);
        track.appendChild(h('span', { class: 'bars-bar' + (b.value < 0 ? ' neg' : ''), style: 'left:' + left + '%;width:' + Math.max(width, 0.4) + '%;background:' + b.color }));
      }
      if (it.interval && finite(it.interval.low)) {
        const a = x(Math.max(lo, it.interval.low));
        const b = x(Math.min(hi, it.interval.high));
        track.appendChild(h('span', { class: 'bars-whisker', style: 'left:' + a + '%;width:' + (b - a) + '%' }));
      }
      const valueText = it.values
        ? it.values.map((v) => (finite(v.value) ? format(v.value) : '–')).join(' · ')
        : finite(it.value)
          ? format(it.value)
          : '–';
      const row = h(
        'div',
        { class: 'bars-row' },
        h('div', { class: 'bars-label' }, h('span', null, it.label), it.sub ? h('small', null, it.sub) : null),
        track,
        h('div', { class: 'bars-value' }, it.side && SIDE_ICON[it.side] ? h('span', { class: 'bars-icon', style: 'color:' + statusColor(it.status) }, SIDE_ICON[it.side] + ' ') : null, valueText)
      );
      bindTip(row, it.tip || [{ value: valueText, label: it.label }]);
      rows.push(row);
    });
    const axis = h(
      'div',
      { class: 'bars-axis', 'aria-hidden': 'true' },
      h('span'),
      h('div', { class: 'bars-axis-ticks' }, ticks.map((t, i) => h('span', { class: i === 0 ? 'first' : i === ticks.length - 1 ? 'last' : null, style: 'left:' + x(t) + '%' }, format(t)))),
      h('span')
    );
    const body = h('div', { class: 'bars' }, h('div', { class: 'bars-plot' }, overlay, rows), axis);
    const keys = opts.keys ? legend(opts.keys.map((k, i) => ({ label: k.label, color: seriesColor(i) }))) : null;
    return h('div', { class: 'viz' }, keys, body, refLegend(opts.band, opts.refs, format, items.some((it) => it.band)));
  }
  // endregion

  // region Segmented bars (HTML)
  /** opts: { items: [{ label, parts: { key: value } }], keys: [{ key, label }] }; each row is its own whole. */
  function segmented(opts) {
    const rows = opts.items.map((it) => {
      const total = opts.keys.reduce((acc, k) => acc + (it.parts[k.key] || 0), 0);
      const bar = h('div', { class: 'seg-bar' });
      opts.keys.forEach((k, i) => {
        const v = it.parts[k.key] || 0;
        if (!v) return;
        const share = (v / total) * 100;
        const part = h('span', { class: 'seg-part', style: 'flex-basis:' + share + '%;background:' + seriesColor(i) });
        bindTip(part, [{ value: DH.i18n.number(v, 0) + ' (' + DH.i18n.number(share, 0) + ' %)', label: k.label + ' · ' + it.label, color: seriesColor(i) }]);
        bar.appendChild(part);
      });
      return h('div', { class: 'seg-row' }, h('div', { class: 'bars-label' }, h('span', null, it.label), h('small', null, 'n = ' + DH.i18n.number(total, 0))), bar);
    });
    return h('div', { class: 'viz' }, legend(opts.keys.map((k, i) => ({ label: k.label, color: seriesColor(i) }))), h('div', { class: 'seg' }, rows));
  }
  // endregion

  // region Matrix (HTML)
  /**
   * opts: { rows: [label], cols: [label], cell(r, c) -> { value, text, tip } | null, max, legendLabel, format }
   * Cell colour is sequential (one hue) by value / max; the value is printed in the cell.
   */
  function matrix(opts) {
    const format = opts.format || ((v) => DH.i18n.number(v, 0));
    const grid = h('div', { class: 'matrix', style: 'grid-template-columns: minmax(90px, max-content) repeat(' + opts.cols.length + ', minmax(52px, 1fr))' });
    grid.appendChild(h('span', { class: 'matrix-corner' }));
    for (const c of opts.cols) grid.appendChild(h('span', { class: 'matrix-col' }, c));
    opts.rows.forEach((r, ri) => {
      grid.appendChild(h('span', { class: 'matrix-row' }, r));
      opts.cols.forEach((c, ci) => {
        const cell = opts.cell(ri, ci);
        if (!cell || !finite(cell.value)) {
          grid.appendChild(h('span', { class: 'matrix-cell matrix-empty' }, '·'));
          return;
        }
        const t = opts.max ? cell.value / opts.max : 0;
        const el = opts.steps
          ? h('span', { class: 'matrix-cell stepped ' + (stepIndex(opts.steps, t) < STEP_DARK_TEXT ? 'on-dark' : 'on-light'), style: 'background:' + stepColor(opts.steps, t) }, cell.text || format(cell.value))
          : h('span', { class: 'matrix-cell' + (t > 0.55 ? ' strong-fill' : ''), style: 'background:' + seqColor(t) }, cell.text || format(cell.value));
        bindTip(el, cell.tip || [{ value: format(cell.value), label: r + ' · ' + c }]);
        grid.appendChild(el);
      });
    });
    const legendEl = opts.steps ? stepLegend(opts.steps, 0, opts.max, opts.legendLabel, format) : seqLegend(0, opts.max, opts.legendLabel, format);
    return h('div', { class: 'viz' }, h('div', { class: 'matrix-wrap' }, grid), legendEl);
  }

  /** lowT: where the ramp starts, for marks drawn over an image (see cellMap). */
  function seqLegend(min, max, label, format, lowT) {
    return h(
      'div',
      { class: 'seq-legend' },
      label ? h('span', null, label) : null,
      h('span', null, format(min)),
      h('span', { class: 'seq-ramp', style: 'background:linear-gradient(90deg,' + seqColor(lowT || 0) + ',' + seqColor(1) + ')' }),
      h('span', null, format(max))
    );
  }

  /** Legend of a stepped scale: its levels as equal steps between min and max. */
  function stepLegend(steps, min, max, label, format) {
    const n = steps.length;
    const stops = steps.map((c, i) => c + ' ' + (i * 100) / n + '% ' + ((i + 1) * 100) / n + '%').join(',');
    return h(
      'div',
      { class: 'seq-legend' },
      label ? h('span', null, label) : null,
      h('span', null, format(min)),
      h('span', { class: 'seq-ramp step-ramp', style: 'background:linear-gradient(90deg,' + stops + ')' }),
      h('span', null, format(max))
    );
  }
  // endregion

  // region Histogram (SVG)
  /** opts: { values, format, band, refs, xLabel, bins } */
  function histogram(opts) {
    const values = opts.values.filter(finite);
    const format = opts.format || ((v) => DH.i18n.number(v, 1));
    if (!values.length) return h('p', { class: 'muted' }, DH.i18n.t('viz.noData'));
    const ext = extent(values.concat(opts.band ? [opts.band.min, opts.band.max] : []).concat((opts.refs || []).map((r) => r.value)));
    const binCount = opts.bins || Math.max(5, Math.min(20, Math.ceil(Math.sqrt(values.length) * 1.5)));
    const ticks = niceTicks(ext[0], ext[1], binCount);
    const step = ticks[1] - ticks[0];
    const edges = ticks;
    const counts = new Array(edges.length - 1).fill(0);
    for (const v of values) {
      let i = Math.floor((v - edges[0]) / step);
      if (i >= counts.length) i = counts.length - 1;
      if (i < 0) i = 0;
      counts[i]++;
    }
    const yTicks = niceTicks(0, Math.max(...counts), 4);
    const draw = (width) => {
      const H = 200;
      const m = { l: 36, r: 12, t: 22, b: 34 };
      const W = width;
      const pw = W - m.l - m.r;
      const ph = H - m.t - m.b;
      const xs = (v) => m.l + ((v - edges[0]) / (edges[edges.length - 1] - edges[0])) * pw;
      const ys = (c) => m.t + ph - (c / yTicks[yTicks.length - 1]) * ph;
      const svg = s('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.label || '' });
      if (opts.band) {
        const a = xs(finite(opts.band.min) ? Math.max(edges[0], opts.band.min) : edges[0]);
        const b = xs(finite(opts.band.max) ? Math.min(edges[edges.length - 1], opts.band.max) : edges[edges.length - 1]);
        svg.appendChild(s('rect', { x: a, y: m.t, width: Math.max(1, b - a), height: ph, class: 'svg-band' }));
      }
      for (const t of yTicks) {
        svg.appendChild(s('line', { x1: m.l, x2: W - m.r, y1: ys(t), y2: ys(t), class: 'svg-grid' }));
        svg.appendChild(s('text', { x: m.l - 6, y: ys(t) + 4, class: 'svg-tick', 'text-anchor': 'end' }, DH.i18n.number(t, 0)));
      }
      const every = Math.ceil(edges.length / Math.max(2, Math.floor(pw / 60)));
      edges.forEach((e, i) => {
        if (i % every) return;
        svg.appendChild(s('text', { x: xs(e), y: H - m.b + 16, class: 'svg-tick', 'text-anchor': 'middle' }, format(e)));
      });
      const bw = pw / counts.length;
      counts.forEach((c, i) => {
        const x0 = xs(edges[i]) + 1;
        const w = Math.max(1, bw - 2);
        const hit = s('rect', { x: xs(edges[i]), y: m.t, width: bw, height: ph, class: 'svg-hit' });
        if (c) {
          const y = ys(c);
          const r = Math.min(4, w / 2, (m.t + ph - y) / 2);
          const path = 'M' + x0 + ',' + (m.t + ph) + 'V' + (y + r) + 'Q' + x0 + ',' + y + ' ' + (x0 + r) + ',' + y + 'H' + (x0 + w - r) + 'Q' + (x0 + w) + ',' + y + ' ' + (x0 + w) + ',' + (y + r) + 'V' + (m.t + ph) + 'Z';
          svg.appendChild(s('path', { d: path, style: 'fill:var(--series-1)' }));
        }
        bindTip(hit, [{ value: 'n = ' + c, label: format(edges[i]) + ' – ' + format(edges[i + 1]) }]);
        svg.appendChild(hit);
      });
      svg.appendChild(s('line', { x1: m.l, x2: W - m.r, y1: m.t + ph, y2: m.t + ph, class: 'svg-axis' }));
      for (const r of opts.refs || []) {
        if (!finite(r.value)) continue;
        const x = xs(r.value);
        svg.appendChild(s('line', { x1: x, x2: x, y1: m.t - 4, y2: m.t + ph, class: 'svg-ref' }));
        svg.appendChild(s('text', { x: Math.min(W - m.r, Math.max(m.l, x)), y: m.t - 8, class: 'svg-ref-label', 'text-anchor': x > W - 90 ? 'end' : x < m.l + 90 ? 'start' : 'middle' }, r.label + ' ' + format(r.value)));
      }
      if (opts.xLabel) svg.appendChild(s('text', { x: m.l + pw / 2, y: H - 2, class: 'svg-title', 'text-anchor': 'middle' }, opts.xLabel));
      return svg;
    };
    return h('div', { class: 'viz' }, responsive(draw), refLegend(opts.band, null, format));
  }
  // endregion

  // region Line chart (SVG)
  /**
   * opts: { series: [{ name, points: [{x, y}] }], step, markers, formatX, formatY, xLabel, yLabel,
   *         band (on y), refs (horizontal, on y), yDomain, integerX (only whole x ticks),
   *         timeX (x in seconds, ticks on whole minutes) }
   */
  function lineChart(opts) {
    const fx = opts.formatX || ((v) => DH.i18n.number(v, 0));
    const fy = opts.formatY || ((v) => DH.i18n.number(v, 1));
    const series = opts.series.filter((sr) => sr.points.length);
    if (!series.length) return h('p', { class: 'muted' }, DH.i18n.t('viz.noData'));
    const xsAll = [];
    const ysAll = [0];
    for (const sr of series) for (const p of sr.points) {
      xsAll.push(p.x);
      ysAll.push(p.y);
    }
    if (opts.band) ysAll.push(opts.band.min, opts.band.max);
    for (const r of opts.refs || []) ysAll.push(r.value);
    const [x0, x1] = extent(xsAll);
    const yt = niceTicks(...(opts.yDomain || extent(ysAll)), 4);
    // timeX: x in seconds, ticks on whole minutes.
    const xt = (opts.timeX && x1 - x0 >= 120 ? niceTicks(x0 / 60, x1 / 60, 5).map((t) => t * 60) : niceTicks(x0, x1, 5)).filter((t) => t >= x0 - 1e-9 && t <= x1 + 1e-9 && (!opts.integerX || Number.isInteger(t)));
    const valueAt = (sr, x) => {
      if (opts.step) {
        let last = null;
        for (const p of sr.points) if (p.x <= x) last = p;
        return last ? last.y : null;
      }
      let best = null;
      for (const p of sr.points) if (best === null || Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
      return best ? best.y : null;
    };
    const draw = (width) => {
      const H = 240;
      const m = { l: 44, r: 16, t: 22, b: 36 };
      const pw = width - m.l - m.r;
      const ph = H - m.t - m.b;
      const sx = (v) => m.l + ((v - x0) / (x1 - x0 || 1)) * pw;
      const sy = (v) => m.t + ph - ((v - yt[0]) / (yt[yt.length - 1] - yt[0] || 1)) * ph;
      const svg = s('svg', { width, height: H, viewBox: '0 0 ' + width + ' ' + H, role: 'img', 'aria-label': opts.label || '' });
      if (opts.band) {
        const a = sy(finite(opts.band.max) ? Math.min(yt[yt.length - 1], opts.band.max) : yt[yt.length - 1]);
        const b = sy(finite(opts.band.min) ? Math.max(yt[0], opts.band.min) : yt[0]);
        svg.appendChild(s('rect', { x: m.l, y: a, width: pw, height: Math.max(1, b - a), class: 'svg-band' }));
      }
      for (const t of yt) {
        svg.appendChild(s('line', { x1: m.l, x2: width - m.r, y1: sy(t), y2: sy(t), class: 'svg-grid' }));
        svg.appendChild(s('text', { x: m.l - 6, y: sy(t) + 4, class: 'svg-tick', 'text-anchor': 'end' }, fy(t)));
      }
      const xEvery = Math.max(1, Math.ceil(xt.length / Math.max(2, Math.floor(pw / 70))));
      xt.forEach((t, i) => {
        if (i % xEvery) return;
        svg.appendChild(s('text', { x: sx(t), y: H - m.b + 16, class: 'svg-tick', 'text-anchor': 'middle' }, fx(t)));
      });
      svg.appendChild(s('line', { x1: m.l, x2: width - m.r, y1: m.t + ph, y2: m.t + ph, class: 'svg-axis' }));
      for (const r of opts.refs || []) {
        if (!finite(r.value)) continue;
        svg.appendChild(s('line', { x1: m.l, x2: width - m.r, y1: sy(r.value), y2: sy(r.value), class: 'svg-ref' }));
        svg.appendChild(s('text', { x: width - m.r, y: sy(r.value) - 5, class: 'svg-ref-label', 'text-anchor': 'end' }, r.label + ' ' + fy(r.value)));
      }
      series.forEach((sr, i) => {
        const color = sr.color || seriesColor(i);
        let d = '';
        sr.points.forEach((p, k) => {
          if (!k) d += 'M' + sx(p.x) + ',' + sy(p.y);
          else if (opts.step) d += 'H' + sx(p.x) + 'V' + sy(p.y);
          else d += 'L' + sx(p.x) + ',' + sy(p.y);
        });
        svg.appendChild(s('path', { d, class: 'svg-line', style: 'stroke:' + color }));
        const pts = opts.markers ? sr.points : [sr.points[sr.points.length - 1]];
        for (const p of pts) svg.appendChild(s('circle', { cx: sx(p.x), cy: sy(p.y), r: 4, class: 'svg-dot', style: 'fill:' + color }));
      });
      const cross = s('line', { x1: 0, x2: 0, y1: m.t, y2: m.t + ph, class: 'svg-cross', visibility: 'hidden' });
      svg.appendChild(cross);
      const xsSorted = [...new Set(xsAll)].sort((a, b) => a - b);
      const overlay = s('rect', { x: m.l, y: m.t, width: pw, height: ph, class: 'svg-hit' });
      const snap = (clientX) => {
        const rect = svg.getBoundingClientRect();
        const xv = x0 + (((clientX - rect.left) * (width / (rect.width || width)) - m.l) / pw) * (x1 - x0);
        let best = xsSorted[0];
        for (const v of xsSorted) if (Math.abs(v - xv) < Math.abs(best - xv)) best = v;
        return best;
      };
      const rowsAt = (xv) =>
        [{ value: fx(xv), label: opts.xLabel || '' }].concat(series.map((sr, i) => {
          const v = valueAt(sr, xv);
          return { value: v === null ? '–' : fy(v), label: sr.name, color: sr.color || seriesColor(i) };
        }));
      overlay.addEventListener('pointermove', (e) => {
        const xv = snap(e.clientX);
        cross.setAttribute('x1', sx(xv));
        cross.setAttribute('x2', sx(xv));
        cross.setAttribute('visibility', 'visible');
        showTip(rowsAt(xv), e.clientX, e.clientY);
      });
      overlay.addEventListener('pointerleave', () => {
        cross.setAttribute('visibility', 'hidden');
        hideTip();
      });
      svg.appendChild(overlay);
      if (opts.xLabel) svg.appendChild(s('text', { x: m.l + pw / 2, y: H - 2, class: 'svg-title', 'text-anchor': 'middle' }, opts.xLabel));
      if (opts.yLabel) svg.appendChild(s('text', { x: m.l, y: 12, class: 'svg-title', 'text-anchor': 'start' }, opts.yLabel));
      return svg;
    };
    const keys = series.length > 1 ? legend(series.map((sr, i) => ({ label: sr.name, color: sr.color || seriesColor(i), shape: 'line' }))) : null;
    return h('div', { class: 'viz' }, keys, responsive(draw), refLegend(opts.band, opts.refs, fy));
  }
  // endregion

  // region Map (SVG)
  // The level capture is shown in grey by default, so that only the data carries colour; the
  // toggle shows it in its original colours. The choice applies to every map and is kept.
  const CAPTURE_KEY = 'dh.mapCapture';

  function captureMode() {
    try {
      return root.localStorage.getItem(CAPTURE_KEY) === 'color' ? 'color' : 'grey';
    } catch (e) {
      return 'grey';
    }
  }

  function applyCapture(mode) {
    root.document.documentElement.dataset.mapCapture = mode;
    root.document.querySelectorAll('.map-toggle button').forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /** Buttons that switch the level captures between grey and their original colours. */
  function mapToggle() {
    const mode = captureMode();
    return h(
      'div',
      { class: 'map-toggle' },
      h('span', { class: 'muted' }, DH.i18n.t('viz.capture')),
      h(
        'div',
        { class: 'segmented', role: 'group', 'aria-label': DH.i18n.t('viz.capture') },
        ['grey', 'color'].map((m) =>
          h(
            'button',
            {
              type: 'button',
              'data-mode': m,
              class: mode === m ? 'on' : '',
              'aria-pressed': mode === m ? 'true' : 'false',
              onclick: () => {
                try {
                  root.localStorage.setItem(CAPTURE_KEY, m);
                } catch (e) {
                  /* the choice is optional */
                }
                applyCapture(m);
              },
            },
            DH.i18n.t('viz.capture.' + m)
          )
        )
      )
    );
  }

  applyCapture(captureMode());

  const MARKER_SHAPES = { secret: 'diamond', section: 'triangle', checkpoint: 'square' };
  // Over a capture the lightest steps of the ramp blend into the grey image, so map marks
  // start at this point of the ramp; the legend shows the same range.
  const MAP_LOW_T = 0.3;
  const mapColor = (t) => seqColor(MAP_LOW_T + (1 - MAP_LOW_T) * t);

  /** SVG path of a marker centred on (x, y). */
  function markerPath(shape, x, y, r) {
    if (shape === 'diamond') return 'M' + x + ',' + (y - r) + 'L' + (x + r) + ',' + y + 'L' + x + ',' + (y + r) + 'L' + (x - r) + ',' + y + 'Z';
    if (shape === 'triangle') return 'M' + x + ',' + (y - r) + 'L' + (x + r) + ',' + (y + r * 0.8) + 'L' + (x - r) + ',' + (y + r * 0.8) + 'Z';
    return 'M' + (x - r * 0.8) + ',' + (y - r * 0.8) + 'H' + (x + r * 0.8) + 'V' + (y + r * 0.8) + 'H' + (x - r * 0.8) + 'Z';
  }

  // Where Rem appears and where the level ends, drawn on every map that has a capture.
  const LEVEL_MARKS = ['spawn', 'end'];
  let faceClipId = 0;

  function playerIcon() {
    return (DH.levelMaps && DH.levelMaps.player_icon) || '';
  }

  /** Flag planted at (x, y): pole and pennant above the point. */
  function flagPath(x, y, size) {
    const top = y - size;
    return 'M' + x + ',' + y + 'V' + top + 'L' + (x + size * 0.75) + ',' + (top + size * 0.25) + 'L' + x + ',' + (top + size * 0.5);
  }

  /** Spawn: Rem's face in a ringed circle. End: a flag. */
  function levelMark(kind, x, y) {
    if (kind === 'end') return s('g', { class: 'svg-level-end' }, s('circle', { cx: x, cy: y, r: 2.5 }), s('path', { d: flagPath(x, y, 18) }));
    const r = 12;
    const icon = playerIcon();
    const id = 'dh-face-' + ++faceClipId;
    return s(
      'g',
      { class: 'svg-spawn' },
      icon ? s('defs', null, s('clipPath', { id }, s('circle', { cx: x, cy: y, r }))) : null,
      s('circle', { cx: x, cy: y, r, class: 'svg-spawn-bg' }),
      icon ? s('image', { href: icon, x: x - r, y: y - r, width: r * 2, height: r * 2, 'clip-path': 'url(#' + id + ')', preserveAspectRatio: 'xMidYMid slice' }) : null,
      s('circle', { cx: x, cy: y, r, class: 'svg-spawn-ring' })
    );
  }

  function markerLegend(kinds) {
    return h(
      'ul',
      { class: 'viz-legend' },
      kinds.map((k) => {
        let icon;
        if (k.key === 'spawn' && playerIcon()) icon = h('img', { src: playerIcon(), class: 'legend-face', alt: '' });
        else if (k.key === 'spawn' || k.key === 'end') icon = s('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true' }, k.key === 'end' ? s('g', { class: 'svg-level-end' }, s('path', { d: flagPath(4, 15, 13) })) : s('circle', { cx: 8, cy: 8, r: 6, class: 'svg-spawn-ring' }));
        else icon = s('svg', { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': 'true' }, s('path', { d: markerPath(MARKER_SHAPES[k.key] || 'square', 6, 6, 5), class: 'svg-marker' }));
        return h('li', null, icon, k.label);
      })
    );
  }

  /**
   * Top-down view of a level: cells coloured by a magnitude (ten-level heat scale over the
   * square root of value / max, so that a few cells of very high value do not hide the rest),
   * point events by kind and the level's metric objects as neutral markers, over the level
   * capture when there is one. World x grows to the right and world z downwards.
   * opts: { cells: [{ cell: 'i,j', seconds }], cellM, points: [{ kind, x, z }], kinds: [{ key, label }],
   *         map: { image, x_min, x_max, z_min, z_max }, markers: [{ kind, id, x, z, value, tip }],
   *         markerKinds: [{ key, label }], markerFormat, format, legendLabel, label }
   * A marker with a value is filled with the sequential colour of value / 100.
   * The spawn of Rem and the end of the level are taken from the map and always drawn.
   */
  function cellMap(opts) {
    const cells = (opts.cells || []).map((c) => {
      const [i, j] = c.cell.split(',').map(Number);
      return { i, j, value: c.seconds };
    });
    const points = opts.points || [];
    const markers = (opts.markers || []).filter((p) => !LEVEL_MARKS.includes(p.kind));
    const map = opts.map || null;
    const levelMarks = map && map.markers ? LEVEL_MARKS.map((k) => map.markers.find((p) => p.kind === k)).filter(Boolean) : [];
    const levelMarkLabel = (kind) => DH.i18n.t('lab.marker.' + kind);
    if (!cells.length && !points.length && !map) return h('p', { class: 'muted' }, DH.i18n.t('viz.noData'));
    const m = opts.cellM;
    let xmin;
    let xmax;
    let zmin;
    let zmax;
    if (map) {
      [xmin, xmax, zmin, zmax] = [map.x_min, map.x_max, map.z_min, map.z_max];
    } else {
      const xsAll = cells.map((c) => c.i * m).concat(cells.map((c) => (c.i + 1) * m), points.map((p) => p.x), markers.map((p) => p.x));
      const zsAll = cells.map((c) => c.j * m).concat(cells.map((c) => (c.j + 1) * m), points.map((p) => p.z), markers.map((p) => p.z));
      [xmin, xmax] = extent(xsAll);
      [zmin, zmax] = extent(zsAll);
    }
    const max = Math.max(1e-9, ...cells.map((c) => c.value));
    const format = opts.format || ((v) => DH.i18n.number(v, 0) + ' s');
    const markerFormat = opts.markerFormat || ((v) => DH.i18n.number(v, 0) + ' %');
    const draw = (width, box) => {
      const pad = map ? 0 : 6;
      const spanX = Math.max(1, xmax - xmin);
      const spanZ = Math.max(1, zmax - zmin);
      // --map-max-h lets a container (a slide, for instance) cap the height of the map.
      const maxH = (box && parseFloat(root.getComputedStyle(box).getPropertyValue('--map-max-h'))) || 560;
      const H = Math.min(maxH, Math.max(120, (spanZ * (width - pad * 2)) / spanX + pad * 2));
      const k = Math.min((width - pad * 2) / spanX, (H - pad * 2) / spanZ);
      const ox = (width - spanX * k) / 2;
      const oz = (H - spanZ * k) / 2;
      const sx = (v) => ox + (v - xmin) * k;
      const sz = (v) => oz + (v - zmin) * k;
      const svg = s('svg', { width, height: H, viewBox: '0 0 ' + width + ' ' + H, role: 'img', 'aria-label': opts.label || '' });
      svg.appendChild(s('rect', { x: 0, y: 0, width, height: H, class: 'svg-map-bg' }));
      if (map) svg.appendChild(s('image', { href: map.image, x: sx(xmin), y: sz(zmin), width: spanX * k, height: spanZ * k, preserveAspectRatio: 'none', class: 'svg-map-img' }));
      for (const c of cells) {
        const rect = s('rect', { x: sx(c.i * m) + 0.5, y: sz(c.j * m) + 0.5, width: Math.max(1, m * k - 1), height: Math.max(1, m * k - 1), class: 'svg-map-cell', style: 'fill:' + heatColor(Math.sqrt(c.value / max)) });
        bindTip(rect, [{ value: format(c.value), label: DH.i18n.t('viz.cell') + ' ' + c.i + ', ' + c.j }]);
        svg.appendChild(rect);
      }
      for (const p of markers) {
        const shape = MARKER_SHAPES[p.kind] || 'square';
        const filled = finite(p.value);
        const mark = s('path', { d: markerPath(shape, sx(p.x), sz(p.z), filled ? 7 : 5.5), class: 'svg-marker' + (filled ? ' svg-marker-value' : ''), style: filled ? 'fill:' + (opts.markerSteps ? stepColor(opts.markerSteps, p.value / 100) : (map ? mapColor : seqColor)(p.value / 100)) : null });
        const kind = (opts.markerKinds || []).find((kk) => kk.key === p.kind);
        bindTip(mark, p.tip || [{ value: p.id, label: (kind ? kind.label : p.kind) + (filled ? ' · ' + markerFormat(p.value) : '') }]);
        svg.appendChild(mark);
      }
      for (const p of points) {
        const idx = (opts.kinds || []).findIndex((kk) => kk.key === p.kind);
        const dot = s('circle', { cx: sx(p.x), cy: sz(p.z), r: 4, class: 'svg-dot', style: 'fill:' + seriesColor(Math.max(0, idx) + 1) });
        bindTip(dot, [{ value: (opts.kinds[idx] || { label: p.kind }).label, label: 'x ' + DH.i18n.number(p.x, 1) + ' · z ' + DH.i18n.number(p.z, 1), color: seriesColor(Math.max(0, idx) + 1) }]);
        svg.appendChild(dot);
      }
      for (const p of levelMarks) {
        const mark = levelMark(p.kind, sx(p.x), sz(p.z));
        bindTip(mark, [{ value: levelMarkLabel(p.kind), label: 'x ' + DH.i18n.number(p.x, 1) + ' · z ' + DH.i18n.number(p.z, 1) }]);
        svg.appendChild(mark);
      }
      return svg;
    };
    const kinds = opts.kinds && points.length ? legend(opts.kinds.map((kk, i) => ({ label: kk.label, color: seriesColor(i + 1), shape: 'dot' }))) : null;
    const usedKinds = (opts.markerKinds || []).filter((kk) => markers.some((p) => p.kind === kk.key)).concat(levelMarks.map((p) => ({ key: p.kind, label: levelMarkLabel(p.kind) })));
    return h(
      'div',
      { class: 'viz' },
      kinds,
      usedKinds.length ? markerLegend(usedKinds) : null,
      DH.lightbox.mark(responsive(draw, 'viz-map'), () => cellMap(opts)),
      cells.length ? stepLegend(HEAT_STEPS, 0, max, opts.legendLabel, format) : null,
      markers.some((p) => finite(p.value)) ? (opts.markerSteps ? stepLegend(opts.markerSteps, 0, 100, opts.markerLegendLabel, markerFormat) : seqLegend(0, 100, opts.markerLegendLabel, markerFormat, map ? MAP_LOW_T : 0)) : null
    );
  }
  // endregion

  // region Bullet and stat
  /** One value against its expected range, on its own scale. */
  function bullet(result, format) {
    if (result.rowRanges) return levelStrip(result);
    const band = result.range || {};
    const v = result.value;
    const all = [v, band.min, band.max].filter(finite);
    if (!all.length) return h('div', { class: 'bullet bullet-empty' });
    let [lo, hi] = extent(all.concat([0]));
    const span = hi - lo || Math.abs(hi) || 1;
    lo -= span * 0.15;
    hi += span * 0.15;
    if (Math.min(...all) >= 0) lo = Math.max(0, lo);
    const x = (val) => ((val - lo) / (hi - lo)) * 100;
    const el = h('div', { class: 'bullet', 'aria-hidden': 'true' });
    const a = finite(band.min) ? x(band.min) : 0;
    const b = finite(band.max) ? x(band.max) : 100;
    el.appendChild(h('span', { class: 'bullet-band', style: 'left:' + a + '%;width:' + Math.max(1, b - a) + '%' }));
    if (finite(v)) el.appendChild(h('span', { class: 'bullet-mark', style: 'left:' + x(v) + '%;background:' + statusColor(result.valueStatus || result.status) }));
    bindTip(el, [{ value: format(v), label: DH.i18n.t('viz.expected') + ' ' + format(band.min) + ' – ' + format(band.max) }]);
    el.removeAttribute('aria-hidden');
    return el;
  }

  /**
   * Bullet of a KPI judged level by level: one segment per level with a range, coloured by the
   * position of its value against that range (alarm rules aside).
   */
  function levelStrip(result) {
    const rows = (result.rows || []).filter((r) => r.range);
    if (!rows.length) return h('div', { class: 'bullet bullet-empty' });
    const dur = DH.dom.formatDuration;
    const el = h(
      'div',
      { class: 'bullet bullet-levels' },
      rows.map((r) => h('span', { class: 'bullet-level', style: 'background:' + statusColor(DH.status.fromSide(r.side, result.policy)) }))
    );
    bindTip(el, rows.map((r) => ({ value: dur(r.median), label: DH.dom.levelName(r.key) + ' · ' + DH.i18n.t('viz.expected').toLowerCase() + ' ' + dur(r.range.min) + ' – ' + dur(r.range.max) })));
    return el;
  }

  function stat(label, value, note) {
    return h('div', { class: 'stat' }, h('span', { class: 'stat-label' }, label), h('span', { class: 'stat-value' }, value), note ? h('span', { class: 'stat-note' }, note) : null);
  }
  // endregion

  DH.viz = { barList, segmented, matrix, histogram, lineChart, cellMap, mapToggle, bullet, stat, block, legend, niceTicks, statusColor, seriesColor, bindTip, steps: { heat: HEAT_STEPS, discovery: DISCOVERY_STEPS } };
})(typeof window !== 'undefined' ? window : globalThis);
