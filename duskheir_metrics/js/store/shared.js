/*
 * Team copy of the data, kept in the shared database set in js/config/shared_base.js.
 *  - Each shared file is a new entry versiones/<id> = { clave, info, datos }, and "ultimo"
 *    names the current one. info = { nombre, fecha, bytes }; datos = the file compressed
 *    with gzip, in base64, split in parts of 8 million characters.
 *  - Reading needs no password. Writing sends the team password in "clave"; the database
 *    rules reject the write when it is wrong.
 * The file bytes go to loader.js exactly as if the file had been chosen on disk.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const PART = 8e6;

  function base() {
    const cfg = DH.sharedBase || {};
    const url = String(cfg.url || '').trim().replace(/\/+$/, '');
    return url && cfg.node ? url + '/' + cfg.node : '';
  }

  function enabled() {
    return !!base() && typeof root.fetch === 'function' && typeof root.DecompressionStream === 'function';
  }

  async function call(path, options, ms) {
    const o = options || {};
    const res = await root.fetch(base() + path + '.json' + (o.method ? '?print=silent' : ''), Object.assign({ cache: 'no-store', signal: AbortSignal.timeout(ms || 20000) }, o));
    if (!res.ok) {
      const error = new Error('HTTP ' + res.status);
      error.status = res.status;
      throw error;
    }
    return o.method ? null : res.json();
  }

  async function gzipBase64(bytes) {
    const zipped = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(zipped);
    });
    return url.slice(url.indexOf(',') + 1);
  }

  async function gunzipBase64(text) {
    const s = atob(text);
    const zipped = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) zipped[i] = s.charCodeAt(i);
    return new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }

  /** Id of the current shared version, or null when nothing was shared yet. */
  function latest() {
    return call('/ultimo');
  }

  /** { nombre, fecha, bytes } of one shared version, without its data. */
  function info(id) {
    return call('/versiones/' + id + '/info');
  }

  /** { id, nombre, fecha, bytes } of one shared version. */
  async function download(id) {
    const info = await call('/versiones/' + id + '/info');
    const parts = await call('/versiones/' + id + '/datos', null, 180000);
    const bytes = await gunzipBase64((parts || []).join(''));
    return { id, nombre: info.nombre, fecha: info.fecha, bytes };
  }

  /** Shares a file with the team and makes it the current version. Returns { id, nombre, fecha }. */
  async function publish(name, bytes, password) {
    const text = await gzipBase64(bytes);
    const last = await latest();
    const id = 'v' + Math.max(Date.now(), last ? Number(String(last).slice(1)) + 1 : 0);
    const info = { nombre: name, fecha: Date.now(), bytes: bytes.length };
    const datos = [];
    for (let i = 0; i < text.length; i += PART) datos.push(text.slice(i, i + PART));
    const body = {};
    body['versiones/' + id] = { clave: password, info, datos };
    body.ultimo = id;
    await call('', { method: 'PATCH', body: JSON.stringify(body) }, 180000);
    return { id, nombre: name, fecha: info.fecha };
  }

  DH.shared = { enabled, latest, info, download, publish };
})(typeof window !== 'undefined' ? window : globalThis);
