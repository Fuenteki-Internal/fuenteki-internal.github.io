/*
 * Minimal ZIP reader for Talo exports and .xlsx workbooks (both are ZIP archives).
 * Supports stored (0) and deflate (8) entries, which covers both producers. ZIP64 is not
 * needed: a Talo export is a few megabytes.
 * Inflation is injected: the browser uses DecompressionStream('deflate-raw'); the Node
 * tests replace DH.zip.inflateRaw with zlib.inflateRawSync.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const LOCAL_HEADER = 0x04034b50;
  const CENTRAL_HEADER = 0x02014b50;
  const END_OF_CENTRAL = 0x06054b50;

  function u16(b, o) {
    return b[o] | (b[o + 1] << 8);
  }

  function u32(b, o) {
    return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  }

  function isZip(bytes) {
    return bytes.length > 4 && u32(bytes, 0) === LOCAL_HEADER;
  }

  /** Entries from the central directory: name, method, compressed size, local header offset. */
  function listEntries(bytes) {
    let end = -1;
    const stop = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= stop; i--) {
      if (u32(bytes, i) === END_OF_CENTRAL) {
        end = i;
        break;
      }
    }
    if (end < 0) throw new Error('ZIP: end of central directory not found');
    const count = u16(bytes, end + 10);
    let p = u32(bytes, end + 16);
    const decoder = new TextDecoder('utf-8');
    const entries = [];
    for (let i = 0; i < count; i++) {
      if (u32(bytes, p) !== CENTRAL_HEADER) throw new Error('ZIP: malformed central directory');
      const nameLength = u16(bytes, p + 28);
      const extraLength = u16(bytes, p + 30);
      const commentLength = u16(bytes, p + 32);
      entries.push({
        name: decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength)),
        method: u16(bytes, p + 10),
        compressedSize: u32(bytes, p + 20),
        size: u32(bytes, p + 24),
        localOffset: u32(bytes, p + 42),
      });
      p += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
  }

  async function readEntry(bytes, entry) {
    const o = entry.localOffset;
    if (u32(bytes, o) !== LOCAL_HEADER) throw new Error('ZIP: malformed local header for ' + entry.name);
    const start = o + 30 + u16(bytes, o + 26) + u16(bytes, o + 28);
    const data = bytes.subarray(start, start + entry.compressedSize);
    if (entry.method === 0) return data;
    if (entry.method === 8) return DH.zip.inflateRaw(data);
    throw new Error('ZIP: unsupported compression method ' + entry.method + ' in ' + entry.name);
  }

  async function readText(bytes, entry) {
    return new TextDecoder('utf-8').decode(await readEntry(bytes, entry));
  }

  async function browserInflateRaw(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  DH.zip = { isZip, listEntries, readEntry, readText, inflateRaw: browserInflateRaw };
})(typeof window !== 'undefined' ? window : globalThis);
