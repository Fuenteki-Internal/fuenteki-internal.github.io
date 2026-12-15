/*
 * Reads a Talo export and turns it into typed events.
 *
 * Accepted inputs:
 *  - The ZIP that Talo sends after "Data exports" (export-<game>-<date>.zip). Only its
 *    events-*.csv files are read; players and aliases are not needed for the KPIs.
 *  - One events CSV, or a .xlsx workbook with the same columns (one sheet or several).
 *  - A Godot output log with lines "[Metrics] <event> {props}" (internal QA runs).
 *
 * Talo export layout: one row per event with id, name, playerAlias.*, createdAt, updatedAt
 * and one "props.<key>" column per property key found anywhere in the export. Talo fills a
 * column with the first property of the event whose key is a suffix of the column name, so
 * a row can show a value under a column that is not its own property. Only the properties
 * that the event dictionary lists for each event (plus the common context) are read.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const LOG_LINE = /^\[Metrics\] (\S+) (\{.*\})\s*$/;

  function extensionOf(name) {
    const m = /\.([a-z0-9]+)$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }

  function isEventTable(rows) {
    const header = rows[0] || [];
    return header.includes('name') && header.some((h) => String(h).startsWith('props.'));
  }

  /** { kind, tables: [{ label, rows (objects) }] } */
  async function readTables(fileName, bytes) {
    const ext = extensionOf(fileName);
    const tables = [];
    if (DH.zip.isZip(bytes) && ext !== 'xlsx') {
      const entries = DH.zip.listEntries(bytes);
      if (entries.some((e) => e.name === 'xl/workbook.xml')) return readTables(fileName.replace(/\.[^.]*$/, '') + '.xlsx', bytes);
      const csvs = entries.filter((e) => /\.csv$/i.test(e.name));
      const eventCsvs = csvs.filter((e) => /(^|\/)events-\d+\.csv$/i.test(e.name));
      for (const entry of eventCsvs.length ? eventCsvs : csvs) {
        const rows = DH.csv.parse(await DH.zip.readText(bytes, entry));
        if (isEventTable(rows)) tables.push({ label: fileName + '/' + entry.name, rows: DH.csv.toObjects(rows) });
      }
      return { kind: 'talo_zip', tables };
    }
    if (ext === 'xlsx') {
      const sheets = await DH.xlsx.readWorkbook(bytes);
      for (const sheet of sheets) {
        if (isEventTable(sheet.rows)) tables.push({ label: fileName + ' [' + sheet.name + ']', rows: DH.csv.toObjects(sheet.rows) });
      }
      return { kind: 'xlsx', tables };
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    if (ext === 'log' || ext === 'txt' || text.indexOf('[Metrics] ') >= 0) {
      const rows = [];
      text.split(/\r?\n/).forEach((line, i) => {
        const m = LOG_LINE.exec(line.trim());
        if (!m) return;
        let props;
        try {
          props = JSON.parse(m[2]);
        } catch (e) {
          return;
        }
        const row = { id: 'log-' + (i + 1), name: m[1], createdAt: '' };
        for (const key of Object.keys(props)) row['props.' + key] = String(props[key]);
        rows.push(row);
      });
      tables.push({ label: fileName, rows });
      return { kind: 'godot_log', tables };
    }
    const rows = DH.csv.parse(text);
    if (isEventTable(rows)) tables.push({ label: fileName, rows: DH.csv.toObjects(rows) });
    return { kind: 'csv', tables };
  }

  function typed(spec, raw) {
    const text = String(raw).trim();
    switch (spec.type) {
      case 'int': {
        if (!/^-?\d+(\.0+)?$/.test(text)) return { error: true };
        return { value: parseInt(text, 10) };
      }
      case 'float': {
        const v = Number(text.replace(',', '.'));
        return Number.isFinite(v) ? { value: v } : { error: true };
      }
      case 'bool': {
        const t = text.toLowerCase();
        if (t === 'true' || t === '1') return { value: true };
        if (t === 'false' || t === '0') return { value: false };
        return { error: true };
      }
      default:
        return { value: text };
    }
  }

  function parseTime(text) {
    if (!text) return NaN;
    const t = Date.parse(text);
    return Number.isFinite(t) ? t : NaN;
  }

  /**
   * Rows to events. Each event: { order, id, name, alias, createdAt, props, known, propErrors }.
   * Unknown names (for example the legacy "Session started") are kept with known = false.
   */
  function toEvents(tables, dictionary) {
    const events = [];
    const unknownNames = new Map();
    let rowsRead = 0;
    let propErrors = 0;
    // Talo's own META_* props (OS, screen, window mode, game version) are read with the
    // common context; they feed the participants section, not the KPIs.
    const meta = {};
    for (const [k, v] of Object.entries(dictionary.talo_meta_props || {})) if (!k.startsWith('_')) meta[k] = v;
    const common = Object.assign({}, dictionary.common_props, meta);
    let order = 0;
    for (const table of tables) {
      for (const row of table.rows) {
        rowsRead++;
        const name = row.name || '';
        const schema = dictionary.events[name];
        const event = {
          order: order++,
          id: row.id || '',
          name,
          alias: row['playerAlias.identifier'] || row['playerAlias.id'] || '',
          createdAt: parseTime(row.createdAt),
          props: {},
          known: !!schema,
          propErrors: 0,
          source: table.label,
        };
        const specs = schema ? Object.assign({}, common, schema.props) : common;
        for (const key of Object.keys(specs)) {
          const raw = row['props.' + key];
          if (raw === undefined || raw === '') continue;
          const t = typed(specs[key], raw);
          if (t.error) {
            event.propErrors++;
            continue;
          }
          event.props[key] = t.value;
        }
        if (!schema) unknownNames.set(name, (unknownNames.get(name) || 0) + 1);
        propErrors += event.propErrors;
        events.push(event);
      }
    }
    return { events, unknownNames, rowsRead, propErrors };
  }

  /** File bytes to { kind, tables, events, unknownNames, rowsRead, propErrors }. */
  async function load(fileName, bytes, dictionary) {
    const read = await readTables(fileName, bytes);
    if (!read.tables.length) throw new Error('No Talo event table found in ' + fileName);
    return Object.assign({ kind: read.kind, tables: read.tables.map((t) => ({ label: t.label, rows: t.rows.length })) }, toEvents(read.tables, dictionary));
  }

  /**
   * Joins several loaded versions into one analysis. Consecutive Talo exports usually
   * overlap (each export holds every event up to its date), so an event that appears in more
   * than one file is kept once, identified by its Talo id. Rows from Godot logs have no
   * global id and are never treated as duplicates.
   *   parts: [{ id, loaded }]
   */
  function merge(parts) {
    if (parts.length === 1) return Object.assign({ filesMerged: 1, duplicateEvents: 0 }, parts[0].loaded);
    const seen = new Set();
    const events = [];
    const unknownNames = new Map();
    let rowsRead = 0;
    let propErrors = 0;
    let duplicateEvents = 0;
    let order = 0;
    for (const part of parts) {
      const loaded = part.loaded;
      rowsRead += loaded.rowsRead;
      for (const e of loaded.events) {
        const key = e.id && loaded.kind !== 'godot_log' ? 'talo:' + e.id : 'src:' + part.id + ':' + e.order;
        if (seen.has(key)) {
          duplicateEvents++;
          continue;
        }
        seen.add(key);
        propErrors += e.propErrors;
        if (!e.known) unknownNames.set(e.name, (unknownNames.get(e.name) || 0) + 1);
        events.push(Object.assign({}, e, { order: order++ }));
      }
    }
    return {
      kind: 'merged',
      tables: parts.flatMap((p) => p.loaded.tables),
      events,
      unknownNames,
      rowsRead,
      propErrors,
      filesMerged: parts.length,
      duplicateEvents,
    };
  }

  DH.loader = { load, readTables, toEvents, merge };
})(typeof window !== 'undefined' ? window : globalThis);
