/*
 * CSV reader (RFC 4180): quoted fields, doubled quotes, line breaks inside quotes, CRLF and
 * a UTF-8 BOM. The delimiter is detected from the header line, because spreadsheets saved
 * with a Spanish locale use ';' instead of ','.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  function detectDelimiter(text) {
    let commas = 0;
    let semicolons = 0;
    let tabs = 0;
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') quoted = !quoted;
      else if (!quoted && c === '\n') break;
      else if (!quoted && c === ',') commas++;
      else if (!quoted && c === ';') semicolons++;
      else if (!quoted && c === '\t') tabs++;
    }
    if (tabs > commas && tabs > semicolons) return '\t';
    return semicolons > commas ? ';' : ',';
  }

  /** Rows as arrays of strings. */
  function parse(text, delimiter) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const sep = delimiter || detectDelimiter(text);
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    let start = 0;
    const n = text.length;
    let i = 0;
    while (i < n) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += text.slice(start, i + 1);
            i += 2;
            start = i;
            continue;
          }
          field += text.slice(start, i);
          quoted = false;
          i++;
          start = i;
          continue;
        }
        i++;
        continue;
      }
      if (c === '"') {
        field += text.slice(start, i);
        quoted = true;
        i++;
        start = i;
        continue;
      }
      if (c === sep || c === '\n' || c === '\r') {
        field += text.slice(start, i);
        if (c === sep) {
          row.push(field);
        } else {
          row.push(field);
          if (!(row.length === 1 && row[0] === '')) rows.push(row);
          row = [];
          if (c === '\r' && text[i + 1] === '\n') i++;
        }
        field = '';
        i++;
        start = i;
        continue;
      }
      i++;
    }
    field += text.slice(start, n);
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  /** Header row + data rows to objects keyed by the header. */
  function toObjects(rows) {
    if (!rows.length) return [];
    const header = rows[0].map((h) => String(h).trim());
    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const obj = {};
      for (let c = 0; c < header.length; c++) obj[header[c]] = row[c] === undefined ? '' : String(row[c]);
      out.push(obj);
    }
    return out;
  }

  DH.csv = { parse, toObjects, detectDelimiter };
})(typeof window !== 'undefined' ? window : globalThis);
