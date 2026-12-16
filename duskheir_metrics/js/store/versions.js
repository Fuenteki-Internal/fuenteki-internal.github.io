/*
 * Dataset versions and configuration, stored in the browser.
 *  - Every loaded file is kept in IndexedDB (database "duskheir-metrics", store "datasets")
 *    with its bytes, so any earlier version can be activated, downloaded or deleted.
 *  - The analysis configuration is kept in localStorage as a full copy and merged over the
 *    defaults on load, so new default keys appear after an update of the dashboard.
 * When IndexedDB is not available, versions are kept in memory for the current tab.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const DB_NAME = 'duskheir-metrics';
  const STORE = 'datasets';
  const CONFIG_KEY = 'dh.config.v1';
  const ACTIVE_KEY = 'dh.activeDataset';
  const SELECTION_KEY = 'dh.selection';

  let db = null;
  const memory = new Map();
  let persistent = false;

  function request(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function open() {
    if (!root.indexedDB) return false;
    try {
      const req = root.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      db = await request(req);
      persistent = true;
    } catch (e) {
      db = null;
      persistent = false;
    }
    return persistent;
  }

  function tx(mode) {
    return db.transaction(STORE, mode).objectStore(STORE);
  }

  async function list() {
    const all = db ? await request(tx('readonly').getAll()) : [...memory.values()];
    return all.map((r) => Object.assign({}, r, { bytes: undefined })).sort((a, b) => b.addedAt - a.addedAt);
  }

  async function get(id) {
    if (!id) return null;
    return db ? (await request(tx('readonly').get(id))) || null : memory.get(id) || null;
  }

  async function put(record) {
    if (db) await request(tx('readwrite').put(record));
    else memory.set(record.id, record);
  }

  async function remove(id) {
    if (db) await request(tx('readwrite').delete(id));
    else memory.delete(id);
    setSelection(getSelection().filter((x) => x !== id));
  }

  /** Changes descriptive fields of a version (label, notes); the bytes are never touched. */
  async function update(id, patch) {
    const record = await get(id);
    if (!record) return null;
    Object.assign(record, patch);
    await put(record);
    return record;
  }

  function fnv1a(bytes) {
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i++) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return 'fnv1a-' + h.toString(16).padStart(8, '0');
  }

  async function fingerprint(bytes) {
    if (root.crypto && root.crypto.subtle) {
      try {
        const digest = await root.crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch (e) {
        /* falls back below */
      }
    }
    return fnv1a(bytes);
  }

  function storage() {
    try {
      return root.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  /** Ids of the versions analysed together. Reads the single-version key of 0.1.0 as well. */
  function getSelection() {
    const s = storage();
    if (!s) return [];
    try {
      const ids = JSON.parse(s.getItem(SELECTION_KEY) || 'null');
      if (Array.isArray(ids)) return ids;
    } catch (e) {
      /* falls back below */
    }
    const legacy = s.getItem(ACTIVE_KEY);
    return legacy ? [legacy] : [];
  }

  function setSelection(ids) {
    const s = storage();
    if (!s) return;
    s.setItem(SELECTION_KEY, JSON.stringify(ids));
    s.removeItem(ACTIVE_KEY);
  }

  /**
   * Drops settings of earlier versions that no longer apply: the single range of Time taken on
   * level, replaced by one range per level, and the authored time of each level that it used.
   */
  function upgradeConfig(saved) {
    const p06 = saved && saved.kpis && saved.kpis.P06;
    if (p06 && !p06.levels) delete saved.kpis.P06;
    const levels = saved && saved.references && saved.references.levels;
    if (levels) for (const l of Object.values(levels)) if (l) delete l.authored_time_s;
    return saved;
  }

  function loadConfig() {
    const s = storage();
    const defaults = DH.util.deepClone(DH.defaultConfig);
    if (!s) return defaults;
    try {
      const saved = JSON.parse(s.getItem(CONFIG_KEY) || 'null');
      return saved ? DH.util.deepMerge(defaults, upgradeConfig(saved)) : defaults;
    } catch (e) {
      return defaults;
    }
  }

  function saveConfig(config) {
    const s = storage();
    if (s) s.setItem(CONFIG_KEY, JSON.stringify(config));
  }

  function clearConfig() {
    const s = storage();
    if (s) s.removeItem(CONFIG_KEY);
  }

  DH.store = {
    open,
    upgradeConfig,
    list,
    get,
    put,
    remove,
    update,
    fingerprint,
    getSelection,
    setSelection,
    loadConfig,
    saveConfig,
    clearConfig,
    get persistent() {
      return persistent;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
