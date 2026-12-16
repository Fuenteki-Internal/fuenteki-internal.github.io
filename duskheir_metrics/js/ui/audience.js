/*
 * Audience section: who played and on what. Number of players and sessions, the share of
 * players with each control scheme, and the screen, system and equipment of each session.
 * These values describe the sample and never enter a KPI.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;
  const V = DH.viz;

  const SCHEMES = ['keyboard_mouse', 'gamepad'];

  function t(key, params) {
    return DH.i18n.t(key, params);
  }

  function num(v, d) {
    return DH.i18n.number(v, d);
  }

  const pct = (v) => DH.dom.formatValue(v, '%');

  function table(headers, rows) {
    return { headers, rows: rows.map((r) => r.map((c) => (c === null || c === undefined ? '–' : c))) };
  }

  /**
   * One entry per player (Talo alias). A player's control scheme is the one with the most
   * active play over all their sessions; without timing, the most frequent session scheme.
   */
  function players(sessions) {
    const byAlias = DH.util.groupBy(sessions, (s) => s.alias || s.id);
    return [...byAlias.values()].map((list) => {
      const seconds = { keyboard_mouse: 0, gamepad: 0 };
      let timed = false;
      for (const s of list) {
        if (s.keyboardMouseSeconds === null && s.gamepadSeconds === null) continue;
        timed = true;
        seconds.keyboard_mouse += s.keyboardMouseSeconds || 0;
        seconds.gamepad += s.gamepadSeconds || 0;
      }
      let scheme = '';
      if (timed && seconds.keyboard_mouse + seconds.gamepad > 0) scheme = seconds.gamepad > seconds.keyboard_mouse ? 'gamepad' : 'keyboard_mouse';
      else {
        const counts = DH.util.countBy(list.filter((s) => s.controlScheme), (s) => s.controlScheme);
        scheme = ([...counts.entries()].sort((a, b) => b[1] - a[1])[0] || [''])[0];
      }
      return { sessions: list.length, scheme };
    });
  }

  function top(summary, key) {
    const d = summary.dims.find((x) => x.key === key);
    return d && d.available ? d.values[0] : null;
  }

  function stats(summary, list) {
    const n = list.length;
    const m = summary.minutes;
    const schemeStat = (k) => {
      const count = list.filter((p) => p.scheme === k).length;
      const sub = [t(count === 1 ? 'aud.players.one' : 'aud.players', { n: num(count, 0) }), m.timed ? t('aud.minutes', { n: num(m[k], 0) }) : ''].filter(Boolean).join(' · ');
      return V.stat(DH.dom.segmentLabel('controlScheme', k), n ? pct((count / n) * 100) : '–', sub);
    };
    const topStat = (key, label) => {
      const v = top(summary, key);
      return v ? V.stat(label, DH.dom.segmentLabel(key, v.value), t('aud.topSub', { share: pct(v.share) })) : null;
    };
    return h(
      'div',
      { class: 'stat-row' },
      V.stat(t('aud.playersTitle'), num(n, 0), t(summary.n === 1 ? 'aud.inSessions.one' : 'aud.inSessions', { n: num(summary.n, 0) })),
      SCHEMES.map(schemeStat),
      topStat('os', t('aud.topOs')),
      topStat('resolution', t('aud.topResolution'))
    );
  }

  /**
   * Bar list of one characteristic: sessions per value, with the share of the sample.
   * Returns null when no session has the value.
   */
  function block(summary, key, opts) {
    const d = summary.dims.find((x) => x.key === key);
    if (!d || !d.available) return null;
    const o = opts || {};
    const items = d.values.map((v) => ({ label: DH.dom.segmentLabel(key, v.value), sub: pct(v.share), value: v.count }));
    const unknown = summary.n - d.known;
    const caption = [o.caption || t('part.cap.' + key), unknown ? t(unknown === 1 ? 'part.unknown.one' : 'part.unknown', { n: num(unknown, 0) }) : ''].filter(Boolean).join(' ');
    return V.block(
      t('part.dim.' + key),
      caption,
      V.barList({ items, format: (v) => num(v, 0), domain: [0, Math.max(1, summary.n)], integer: true }),
      table([t('part.col.value'), t('part.col.sessions'), t('part.col.share')], d.values.map((v) => [DH.dom.segmentLabel(key, v.value), v.count, pct(v.share)]))
    );
  }

  /** Players per control scheme. */
  function playersBlock(list, timed) {
    const n = list.length;
    const items = SCHEMES.map((k) => {
      const count = list.filter((p) => p.scheme === k).length;
      return { label: DH.dom.segmentLabel('controlScheme', k), sub: n ? pct((count / n) * 100) : '–', value: count };
    });
    return V.block(
      t('aud.dim.playersScheme'),
      timed ? t('aud.cap.playersScheme') : t('aud.cap.playersSchemeStart'),
      V.barList({ items, format: (v) => num(v, 0), domain: [0, Math.max(1, n)], integer: true }),
      table([t('filters.control_scheme'), t('aud.col.players'), t('aud.col.share')], items.map((x) => [x.label, x.value, x.sub]))
    );
  }

  /** Minutes of active play with each control scheme, over the sessions that time them. */
  function minutesBlock(summary) {
    const m = summary.minutes;
    if (!m.timed) return null;
    const items = SCHEMES.map((k) => ({ label: DH.dom.segmentLabel('controlScheme', k), value: m[k] }));
    const total = m.keyboard_mouse + m.gamepad;
    return V.block(
      t('part.dim.schemeMinutes'),
      t('part.cap.schemeMinutes', { timed: num(m.timed, 0), n: num(summary.n, 0) }),
      V.barList({ items, format: (v) => num(v, 0) + ' min', domain: [0, Math.max(1, ...items.map((x) => x.value))] }),
      table([t('filters.control_scheme'), t('part.col.minutes'), t('part.col.timeShare')], items.map((x) => [x.label, num(x.value, 1), pct(total ? (x.value / total) * 100 : null)]))
    );
  }

  function section(title, lead, children) {
    const list = children.filter(Boolean);
    return h('section', { class: 'card card-wide' }, h('h2', null, title), lead ? h('p', { class: 'lead' }, lead) : null, list.length ? h('div', { class: 'viz-grid' }, list) : null);
  }

  function render(state) {
    const main = h('main', { class: 'page audience' });
    if (!state.output) {
      main.appendChild(DH.dom.card(t('nav.audience'), t('lab.noData'), h('a', { href: '#admin', class: 'button' }, t('nav.admin')), { wide: true }));
      return main;
    }
    const sessions = state.dataset.included;
    const summary = DH.participants.summarize(sessions);
    const list = players(sessions);
    const hardware = summary.dims.some((d) => d.group === 'hardware' && d.available);
    main.appendChild(h('section', { class: 'card card-wide dash-intro' }, h('h2', null, t('aud.title')), h('p', { class: 'lead' }, t('aud.lead')), stats(summary, list)));
    main.appendChild(DH.ui.lab.filterRow(state));
    const grid = h('div', { class: 'grid' });
    [
      section(t('part.group.play'), t('part.group.play.lead'), [
        playersBlock(list, summary.minutes.timed > 0),
        minutesBlock(summary),
        block(summary, 'controlScheme', { caption: summary.minutes.timed ? t('part.cap.controlScheme') : t('part.cap.controlSchemeStart') }),
        block(summary, 'experienceGroup'),
      ]),
      section(t('part.group.screen'), t('part.group.screen.lead'), ['os', 'resolution', 'aspect', 'windowMode', 'gameVersion'].map((k) => block(summary, k))),
      section(t('part.group.hardware'), hardware ? t('part.group.hardware.lead') : t('part.group.hardware.none'), ['cpu', 'cpuCores', 'gpu', 'ram', 'refreshHz'].map((k) => block(summary, k))),
    ].forEach((c) => grid.appendChild(c));
    main.appendChild(grid);
    return main;
  }

  DH.ui = DH.ui || {};
  DH.ui.audience = { render, players };
})(typeof window !== 'undefined' ? window : globalThis);
