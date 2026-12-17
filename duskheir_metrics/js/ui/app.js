/*
 * Application shell: state, navigation between sections, theme and language, loading of
 * datasets and recalculation. Every change of data or configuration goes through
 * recompute(), so all sections always show the same results.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;

  const VIEWS = ['dashboard', 'audience', 'admin', 'lab', 'presentation', 'report'];
  const PREFS_KEY = 'dh.prefs';

  const state = {
    view: 'admin',
    labTab: 'combat',
    presSlide: 0,
    anchor: '',
    config: null,
    configStamp: 0,
    records: [],
    selection: [],
    loaded: null,
    compare: { base: '', other: '' },
    dataset: null,
    output: null,
    message: null,
    shared: null,
  };

  function prefs() {
    try {
      return JSON.parse(root.localStorage.getItem(PREFS_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function savePrefs(patch) {
    try {
      root.localStorage.setItem(PREFS_KEY, JSON.stringify(Object.assign(prefs(), patch)));
    } catch (e) {
      /* preferences are optional */
    }
  }

  function applyTheme(theme) {
    root.document.documentElement.dataset.theme = theme === 'day' ? 'day' : 'night';
  }

  function recompute() {
    if (!state.loaded) {
      state.dataset = null;
      state.output = null;
      return;
    }
    state.dataset = DH.quality.buildDataset(state.loaded, state.config, DH.eventDictionary);
    state.output = DH.kpis.computeAll(state.dataset, state.config, DH.eventDictionary);
    // Joint reading of the KPIs and the events (findings, answer to each objective, next steps).
    state.output.findings = DH.findings.compute(state.dataset, state.config, state.output);
  }

  // region Versions
  const loadedCache = new Map();
  const outputCache = new Map();

  /** Parsed events of one stored version, read once per page load. */
  async function loadedFor(id) {
    if (loadedCache.has(id)) return loadedCache.get(id);
    const record = await DH.store.get(id);
    if (!record) return null;
    const loaded = await DH.loader.load(record.name, new Uint8Array(record.bytes), DH.eventDictionary);
    loadedCache.set(id, loaded);
    return loaded;
  }

  /** Sets the versions analysed together and recalculates. */
  async function setSelection(ids) {
    const records = [];
    const parts = [];
    for (const id of ids) {
      const loaded = await loadedFor(id);
      if (!loaded) continue;
      const record = await DH.store.get(id);
      records.push(Object.assign({}, record, { bytes: undefined }));
      parts.push({ id, loaded });
    }
    state.selection = records.map((r) => r.id);
    state.records = records;
    state.loaded = parts.length ? DH.loader.merge(parts) : null;
    DH.store.setSelection(state.selection);
    recompute();
  }

  async function activate(id) {
    await setSelection([id]);
  }

  async function toggleVersion(id, included) {
    const ids = state.selection.filter((x) => x !== id);
    if (included) ids.push(id);
    await setSelection(ids);
    render();
  }

  async function updateVersion(id, patch) {
    await DH.store.update(id, patch);
    state.records = state.records.map((r) => (r.id === id ? Object.assign({}, r, patch) : r));
    render();
  }

  /** Dataset and KPI results of one version on its own, with the current configuration. */
  async function outputFor(id) {
    const key = id + '@' + state.configStamp;
    if (outputCache.has(key)) return outputCache.get(key);
    const loaded = await loadedFor(id);
    if (!loaded) return null;
    const dataset = DH.quality.buildDataset(loaded, state.config, DH.eventDictionary);
    const value = { dataset, output: DH.kpis.computeAll(dataset, state.config, DH.eventDictionary) };
    outputCache.set(key, value);
    return value;
  }

  async function comparison(baseId, otherId) {
    const a = await outputFor(baseId);
    const b = await outputFor(otherId);
    if (!a || !b) return null;
    return Object.assign({ base: a, other: b }, DH.compare.run(a.output, b.output, state.config));
  }

  function setCompare(patch) {
    Object.assign(state.compare, patch);
    savePrefs({ compare: state.compare });
    render();
  }
  // endregion

  /**
   * Stores file bytes as a version and returns { id, duplicate, rows }. A file whose content
   * is already stored is not added again; extra fields (for example the shared id) are
   * written on the existing version instead.
   */
  async function storeBuffer(name, buffer, extra) {
    const bytes = new Uint8Array(buffer);
    const hash = await DH.store.fingerprint(bytes);
    const versions = await DH.store.list();
    const existing = versions.find((r) => r.hash === hash);
    if (existing) {
      if (extra) await DH.store.update(existing.id, extra);
      return { id: existing.id, duplicate: true, rows: existing.rows, sessions: existing.sessions };
    }
    const loaded = await DH.loader.load(name, bytes, DH.eventDictionary);
    const dataset = DH.quality.buildDataset(loaded, state.config, DH.eventDictionary);
    const record = Object.assign(
      {
        id: 'ds_' + Date.now().toString(36) + '_' + hash.slice(-6),
        name,
        size: bytes.length,
        addedAt: Date.now(),
        hash,
        kind: loaded.kind,
        rows: loaded.rowsRead,
        sessions: dataset.report.sessionsTotal,
        builds: dataset.builds,
        bytes: buffer,
      },
      extra
    );
    await DH.store.put(record);
    loadedCache.set(record.id, loaded);
    if (versions.length) setCompareDefaults([record].concat(versions), true);
    return { id: record.id, duplicate: false, rows: loaded.rowsRead, sessions: record.sessions };
  }

  // Each file chosen by hand cancels the activation of a shared download still in progress.
  let turn = 0;

  /** Reads a dropped or chosen file, stores it as a version and activates it. */
  async function loadFile(file) {
    const { t } = DH.i18n;
    turn++;
    setMessage('info', t('source.loading', { name: file.name }));
    try {
      const stored = await storeBuffer(file.name, await file.arrayBuffer());
      await activate(stored.id);
      if (stored.duplicate) {
        setMessage('info', t('source.duplicate', { name: file.name }));
        return;
      }
      setMessage('ok', t('source.loaded', { name: file.name, rows: DH.i18n.number(stored.rows, 0) }));
      if (DH.shared.enabled()) DH.ui.admin.openShare(stored.id, file.name);
    } catch (e) {
      setMessage('alarm', t('source.error', { name: file.name, error: e && e.message ? e.message : String(e) }));
    }
  }

  // region Shared database
  function setShared(status, extra) {
    state.shared = Object.assign({ status }, extra);
    render();
  }

  // Team versions deleted in this browser. The team copy cannot be deleted from here, so
  // without this list the next visit would download the deleted version again.
  function dismissedShared() {
    return prefs().sharedDismissed || [];
  }

  /**
   * On opening, brings the latest version shared by the team. When it is already stored in
   * this browser nothing changes, so the versions chosen for the analysis stay as they were.
   * It is not downloaded again when it was deleted here, and it is stored but not activated
   * when it has no sessions to analyse (an export that came out empty or damaged).
   */
  async function syncShared() {
    if (!DH.shared.enabled()) return;
    const mine = turn;
    setShared('checking');
    let id;
    try {
      id = await DH.shared.latest();
    } catch (e) {
      setShared(e.status === 401 || e.status === 403 ? 'denied' : e.status ? 'error' : 'offline', { code: e.status });
      return;
    }
    if (!id) return setShared('empty');
    const local = (await DH.store.list()).find((v) => v.shared && v.shared.id === id);
    if (local) return setShared('current', { name: local.label || local.name, at: local.shared.at, latest: id });
    if (dismissedShared().includes(id)) {
      let meta = {};
      try {
        meta = (await DH.shared.info(id)) || {};
      } catch (e) {
        /* the name is only for the message */
      }
      return setShared('dismissed', { name: meta.nombre || id, at: meta.fecha, latest: id });
    }
    setShared('downloading');
    try {
      const got = await DH.shared.download(id);
      const stored = await storeBuffer(got.nombre, got.bytes.buffer, { shared: { id, at: got.fecha } });
      if (!stored.sessions) {
        return setShared('noSessions', { name: got.nombre, at: got.fecha, latest: id });
      }
      if (mine === turn) await activate(stored.id);
      setShared('updated', { name: got.nombre, at: got.fecha, latest: id });
      // Someone who opened the page without choosing a section lands on the results.
      if (mine === turn && !root.location.hash && state.output) route();
    } catch (e) {
      setShared(e.status ? 'error' : 'offline', { code: e.status });
    }
  }

  /** Shares a stored version with the team. Errors carry the HTTP status, if any. */
  async function shareVersion(id, password) {
    const record = await DH.store.get(id);
    const done = await DH.shared.publish(record.name, new Uint8Array(record.bytes), password);
    await DH.store.update(id, { shared: { id: done.id, at: done.fecha } });
    state.records = state.records.map((r) => (r.id === id ? Object.assign({}, r, { shared: { id: done.id, at: done.fecha } }) : r));
    setShared('current', { name: record.label || record.name, at: done.fecha, latest: done.id });
  }

  /** Downloads again the latest team version that was deleted in this browser. */
  function restoreShared() {
    const latest = state.shared && state.shared.latest;
    savePrefs({ sharedDismissed: dismissedShared().filter((x) => x !== latest) });
    return syncShared();
  }
  // endregion

  async function removeVersion(id) {
    const record = (await DH.store.list()).find((r) => r.id === id);
    if (record && record.shared && !dismissedShared().includes(record.shared.id)) savePrefs({ sharedDismissed: dismissedShared().concat(record.shared.id) });
    await DH.store.remove(id);
    loadedCache.delete(id);
    if (state.compare.base === id) state.compare.base = '';
    if (state.compare.other === id) state.compare.other = '';
    if (state.selection.includes(id)) await setSelection(state.selection.filter((x) => x !== id));
    render();
  }

  /** Newest version against the one before it, unless a valid choice is already stored. */
  function setCompareDefaults(versions, force) {
    const ids = versions.map((v) => v.id);
    if (!force && ids.includes(state.compare.base) && ids.includes(state.compare.other)) return;
    state.compare = { base: ids[1] || '', other: ids[0] || '' };
    savePrefs({ compare: state.compare });
  }

  function setMessage(kind, text) {
    state.message = { kind, text };
    render();
  }

  function updateConfig(mutator, opts) {
    mutator(state.config);
    state.configStamp++;
    DH.store.saveConfig(state.config);
    recompute();
    if (!opts || opts.render !== false) render();
  }

  function replaceConfig(config) {
    state.config = config;
    state.configStamp++;
    DH.store.saveConfig(config);
    recompute();
    render();
  }

  /** Link back to the FuentekiLab landing page, only when the page is served from the site. */
  function homeLink() {
    const { t } = DH.i18n;
    const onSite = /^https?:$/.test(root.location.protocol) && /\/duskheir_metrics\//.test(root.location.pathname);
    return onSite ? h('a', { class: 'home-link', href: '../index.html', title: t('nav.home') }, h('span', { 'aria-hidden': 'true' }, '← '), 'FuentekiLab') : null;
  }

  function header() {
    const { t } = DH.i18n;
    const p = prefs();
    return h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'brand' }, homeLink(), h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('div', null, h('strong', null, t('app.title')), h('small', null, t('app.subtitle')))),
      h(
        'nav',
        { class: 'tabs', 'aria-label': 'Sections' },
        VIEWS.map((v) => h('a', { href: '#' + v, class: 'tab' + (state.view === v ? ' active' : ''), 'aria-current': state.view === v ? 'page' : null }, t('nav.' + v)))
      ),
      h(
        'div',
        { class: 'toggles' },
        h(
          'div',
          { class: 'segmented', role: 'group', 'aria-label': t('lang.label') },
          DH.i18n.languages.map((l) =>
            h('button', { type: 'button', class: DH.i18n.lang === l ? 'on' : '', 'aria-pressed': DH.i18n.lang === l ? 'true' : 'false', onclick: () => { DH.i18n.setLang(l); savePrefs({ lang: l }); render(); } }, l.toUpperCase())
          )
        ),
        h(
          'div',
          { class: 'segmented', role: 'group', 'aria-label': t('theme.label') },
          ['night', 'day'].map((th) =>
            h('button', { type: 'button', class: (p.theme || 'night') === th ? 'on' : '', 'aria-pressed': (p.theme || 'night') === th ? 'true' : 'false', onclick: () => { applyTheme(th); savePrefs({ theme: th }); render(); } }, t('theme.' + th))
          )
        )
      )
    );
  }

  /** Height of the sticky top bar, so the filter row sticks right below it. */
  function syncTopbar() {
    const bar = root.document.querySelector('.topbar');
    const sticky = bar && root.getComputedStyle(bar).position === 'sticky';
    root.document.documentElement.style.setProperty('--topbar-h', sticky ? bar.offsetHeight + 'px' : '0px');
  }

  function render() {
    const app = root.document.getElementById('app');
    const scrollY = root.scrollY;
    const page =
      state.view === 'dashboard'
        ? DH.ui.dashboard.render(state)
        : state.view === 'audience'
        ? DH.ui.audience.render(state)
        : state.view === 'admin'
        ? DH.ui.admin.render(state)
        : state.view === 'lab'
          ? DH.ui.lab.render(state)
          : state.view === 'presentation'
            ? DH.ui.presentation.render(state)
            : DH.ui.report.render(state);
    app.replaceChildren(header(), page);
    syncTopbar();
    const target = state.anchor ? root.document.getElementById(state.anchor) : null;
    if (target) {
      target.scrollIntoView();
      state.anchor = '';
    } else {
      root.scrollTo(0, scrollY);
    }
  }

  function route() {
    // #view, #lab/<tab>, #lab/<tab>/<KPI> or #presentation/<slide>. Without a hash the page
    // opens on the Dashboard when there are results and on Administration otherwise.
    let parts = (root.location.hash || (state.output ? '#dashboard' : '#admin')).slice(1).split('/');
    // The participants tab of the Lab became the Audience section.
    if (parts[0] === 'lab' && parts[1] === 'participants') {
      parts = ['audience'];
      root.history.replaceState(null, '', '#audience');
    }
    const previous = state.view + '/' + state.labTab;
    state.view = VIEWS.includes(parts[0]) ? parts[0] : 'admin';
    if (state.view === 'lab') state.labTab = parts[1] || DH.ui.lab.DEFAULT_TAB;
    if (state.view === 'presentation') state.presSlide = parseInt(parts[1], 10) || 0;
    state.anchor = parts[2] ? 'kpi-' + parts[2] : '';
    if (previous !== state.view + '/' + state.labTab && !state.anchor) root.scrollTo(0, 0);
    render();
  }

  /**
   * Printing keeps the theme on screen. In the night theme the whole sheet, margins included, is
   * painted in the colour of the slide background (presentation) or of the paper (report);
   * browsers leave the page margins white otherwise.
   */
  function listenPrint() {
    let style = null;
    root.addEventListener('beforeprint', () => {
      const html = root.document.documentElement;
      if (html.dataset.theme !== 'night') return;
      const css = root.getComputedStyle(html);
      const color = css.getPropertyValue(html.classList.contains('pres-printing') ? '--bg' : '--surface').trim();
      style = DH.dom.h('style', { id: 'print-page-bg' }, '@page { background: ' + color + '; }');
      root.document.head.appendChild(style);
    });
    root.addEventListener('afterprint', () => {
      if (style) style.remove();
      style = null;
    });
  }

  async function init() {
    const p = prefs();
    listenPrint();
    DH.i18n.setLang(p.lang || ((root.navigator.language || 'es').startsWith('es') ? 'es' : 'en'));
    applyTheme(p.theme || 'night');
    state.config = DH.store.loadConfig();
    await DH.store.open();
    try {
      await setSelection(DH.store.getSelection());
    } catch (e) {
      await setSelection([]);
    }
    state.compare = Object.assign({ base: '', other: '' }, p.compare);
    setCompareDefaults(await DH.store.list(), false);
    root.addEventListener('hashchange', route);
    root.addEventListener('resize', syncTopbar);
    route();
    syncShared();
  }

  DH.ui = DH.ui || {};
  DH.app = { state, init, render, loadFile, activate, toggleVersion, updateVersion, removeVersion, shareVersion, restoreShared, comparison, setCompare, updateConfig, replaceConfig, recompute, setMessage };
  root.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? window : globalThis);
