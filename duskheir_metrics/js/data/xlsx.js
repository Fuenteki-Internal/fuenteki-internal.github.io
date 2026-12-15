/*
 * .xlsx reader: every worksheet as rows of strings. Reads the shared strings, inline
 * strings, booleans and numbers that a Talo export saved from Excel or Google Sheets
 * contains. Dates stored as serial numbers are converted back to ISO text for createdAt.
 * Styles, formulas and merged cells are not needed and are ignored (the cached value of
 * a formula cell is read).
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  function decodeXml(text) {
    return text
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function attr(attrs, name) {
    const m = new RegExp('(?:^|\\s)' + name + '="([^"]*)"').exec(attrs);
    return m ? decodeXml(m[1]) : '';
  }

  function textRuns(xml) {
    let out = '';
    const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let m;
    while ((m = re.exec(xml))) out += decodeXml(m[1]);
    return out;
  }

  function columnIndex(ref) {
    let n = 0;
    for (let i = 0; i < ref.length; i++) {
      const c = ref.charCodeAt(i);
      if (c < 65 || c > 90) break;
      n = n * 26 + (c - 64);
    }
    return n - 1;
  }

  function resolveTarget(target) {
    if (target.startsWith('/')) return target.slice(1);
    return 'xl/' + target.replace(/^\.\//, '');
  }

  function parseSheet(xml, shared) {
    const rows = [];
    const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let rm;
    while ((rm = rowRe.exec(xml))) {
      const rowNumber = parseInt(attr(rm[1], 'r'), 10);
      const row = [];
      let cm;
      let next = 0;
      cellRe.lastIndex = 0;
      while ((cm = cellRe.exec(rm[2]))) {
        const ref = attr(cm[1], 'r');
        const col = ref ? columnIndex(ref) : next;
        next = col + 1;
        const type = attr(cm[1], 't');
        const body = cm[2] || '';
        let value = '';
        if (type === 'inlineStr') {
          value = textRuns(body);
        } else {
          const v = /<v>([\s\S]*?)<\/v>/.exec(body);
          const raw = v ? decodeXml(v[1]) : '';
          if (type === 's') value = shared[parseInt(raw, 10)] || '';
          else if (type === 'b') value = raw === '1' ? 'true' : 'false';
          else value = raw;
        }
        row[col] = value;
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
      const index = Number.isFinite(rowNumber) ? rowNumber - 1 : rows.length;
      rows[index] = row;
    }
    return rows.filter((r) => r && r.some((v) => v !== ''));
  }

  /** Excel serial date (days since 1899-12-30) to ISO text. */
  function serialToIso(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 20000 || n > 80000) return value;
    return new Date(Math.round((n - 25569) * 86400000)).toISOString();
  }

  /** [{ name, rows }] for every worksheet of the workbook. */
  async function readWorkbook(bytes) {
    const entries = DH.zip.listEntries(bytes);
    const byName = new Map(entries.map((e) => [e.name, e]));
    const read = (path) => (byName.has(path) ? DH.zip.readText(bytes, byName.get(path)) : Promise.resolve(''));
    const workbook = await read('xl/workbook.xml');
    if (!workbook) throw new Error('XLSX: xl/workbook.xml not found');
    const rels = await read('xl/_rels/workbook.xml.rels');
    const targets = new Map();
    const relRe = /<Relationship\b([^>]*)\/?>/g;
    let m;
    while ((m = relRe.exec(rels))) targets.set(attr(m[1], 'Id'), resolveTarget(attr(m[1], 'Target')));
    const sharedXml = await read('xl/sharedStrings.xml');
    const shared = [];
    const siRe = /<si>([\s\S]*?)<\/si>/g;
    while ((m = siRe.exec(sharedXml))) shared.push(textRuns(m[1]));
    const sheets = [];
    const sheetRe = /<sheet\b([^>]*)\/?>/g;
    while ((m = sheetRe.exec(workbook))) {
      const path = targets.get(attr(m[1], 'r:id'));
      if (!path) continue;
      const rows = parseSheet(await read(path), shared);
      const header = rows[0] || [];
      const createdCol = header.indexOf('createdAt');
      if (createdCol >= 0) for (let r = 1; r < rows.length; r++) rows[r][createdCol] = serialToIso(rows[r][createdCol]);
      sheets.push({ name: attr(m[1], 'name'), rows });
    }
    return sheets;
  }

  DH.xlsx = { readWorkbook, parseSheet, decodeXml };
})(typeof window !== 'undefined' ? window : globalThis);
