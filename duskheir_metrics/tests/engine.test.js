/*
 * Engine test under Node (18 or later), with no dependencies.
 *
 *   node tools/metrics/dashboard/tests/engine.test.js <export> [<export> ...] [--json out.json]
 *
 * Loads the dashboard scripts into one context, replaces the browser inflate with zlib,
 * reads the exports (several are merged into one analysis, as the dashboard does) and prints
 * the data quality report and every KPI with its status. With exactly two exports it also
 * prints the comparison of the second against the first.
 * It also fails when js/config/event_dictionary.js differs from tools/metrics/event_dictionary.json,
 * or when js/config/level_maps.js differs from maps/level_maps.json or names a missing image.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = [
  'js/dh.js',
  'js/data/zip.js',
  'js/data/csv.js',
  'js/data/xlsx.js',
  'js/data/loader.js',
  'js/config/event_dictionary.js',
  'js/config/kpi_config.js',
  'js/config/kpi_meta.js',
  'js/config/level_maps.js',
  'js/engine/stats.js',
  'js/engine/status.js',
  'js/engine/quality.js',
  'js/engine/participants.js',
  'js/engine/kpis.js',
  'js/engine/compare.js',
  'js/engine/findings.js',
];

function loadDH() {
  const context = { console, TextDecoder, Date, Math, JSON, Map, Set, Number, String, Array, Object, Promise, Uint8Array, DataView, Error };
  context.globalThis = context;
  vm.createContext(context);
  for (const file of SCRIPTS) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context, { filename: file });
  context.DH.zip.inflateRaw = async (data) => new Uint8Array(zlib.inflateRawSync(Buffer.from(data)));
  return context.DH;
}

function fmt(v, digits) {
  if (v === null || v === undefined) return '-';
  if (typeof v !== 'number') return String(v);
  return (Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits)).toString();
}

async function main() {
  const args = process.argv.slice(2);
  const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
  const inputs = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--json');
  const DH = loadDH();
  let failures = 0;

  const source = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'event_dictionary.json'), 'utf8'));
  if (JSON.stringify(source) !== JSON.stringify(DH.eventDictionary)) {
    console.error('FAIL event_dictionary.js is out of date: run sync_dictionary.py');
    failures++;
  } else {
    console.log('ok   event dictionary in sync');
  }

  // Level maps: the script the page loads must match maps/level_maps.json, and every image must exist.
  const mapsJson = path.join(ROOT, 'maps', 'level_maps.json');
  if (fs.existsSync(mapsJson)) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/config/level_maps.js'), 'utf8'), vm.createContext(Object.assign({}, { DH })), { filename: 'level_maps.js' });
    const maps = JSON.parse(fs.readFileSync(mapsJson, 'utf8'));
    const missing = Object.values(maps.levels).filter((m) => !fs.existsSync(path.join(ROOT, m.image)));
    if (JSON.stringify(maps) !== JSON.stringify(DH.levelMaps) || missing.length) {
      console.error('FAIL level maps: js/config/level_maps.js differs from maps/level_maps.json or an image is missing (' + missing.map((m) => m.image).join(', ') + ')');
      failures++;
    } else {
      console.log('ok   level maps in sync (' + Object.keys(maps.levels).join(', ') + ')');
    }
  }

  // Unit checks of the statistics helpers.
  const S = DH.stats;
  const checks = [
    ['median odd', S.median([3, 1, 2]), 2],
    ['median even', S.median([1, 2, 3, 4]), 2.5],
    ['quantile type 7', S.quantile([1, 2, 3, 4, 5], 0.25), 2],
    ['pct', S.pct(1, 4), 25],
  ];
  // Newcombe (1998), Statistics in Medicine 17, example (a): 56/70 against 48/80, interval 0.0524 to 0.3339.
  const nc = S.newcombe(48, 80, 56, 70);
  checks.push(['newcombe low', Math.round(nc.low * 100) / 100, 5.24], ['newcombe high', Math.round(nc.high * 100) / 100, 33.39]);
  const w = S.wilson(5, 10);
  checks.push(['wilson low', Math.round(w.low * 10) / 10, 23.7], ['wilson high', Math.round(w.high * 10) / 10, 76.3]);
  for (const [name, got, want] of checks) {
    if (got !== want) {
      console.error('FAIL ' + name + ': ' + got + ' != ' + want);
      failures++;
    }
  }
  console.log('ok   statistics helpers (' + checks.length + ' checks)');

  // Every criterion and next step of the joint reading has its texts in both languages.
  const i18nText = fs.readFileSync(path.join(ROOT, 'js/i18n.js'), 'utf8');
  const engineText = fs.readFileSync(path.join(ROOT, 'js/engine/findings.js'), 'utf8');
  const textKeys = [];
  for (const m of engineText.matchAll(/check\('(\w+)'/g)) textKeys.push('fd.check.' + m[1], 'fd.short.' + m[1], 'fd.shortNo.' + m[1]);
  for (const m of engineText.matchAll(/key: '(\w+)', objective:/g)) textKeys.push('fd.step.' + m[1] + '.action', 'fd.step.' + m[1] + '.evidence');
  const missingTexts = textKeys.filter((k) => i18nText.split("'" + k + "':").length !== 3);
  if (missingTexts.length) {
    console.error('FAIL joint reading texts missing in a language: ' + missingTexts.join(', '));
    failures++;
  } else console.log('ok   joint reading texts (' + textKeys.length + ' keys in both languages)');

  if (!inputs.length) {
    console.log('No export given; only the static checks ran.');
    process.exit(failures ? 1 : 0);
  }

  const parts = [];
  for (const [i, input] of inputs.entries()) {
    parts.push({ id: 'v' + i, name: path.basename(input), loaded: await DH.loader.load(path.basename(input), new Uint8Array(fs.readFileSync(input)), DH.eventDictionary) });
  }
  const loaded = DH.loader.merge(parts);
  const config = DH.util.deepClone(DH.defaultConfig);
  const dataset = DH.quality.buildDataset(loaded, config, DH.eventDictionary);
  const out = DH.kpis.computeAll(dataset, config, DH.eventDictionary);
  const r = dataset.report;

  console.log('\nData: ' + loaded.kind + ', ' + r.filesMerged + ' file(s), ' + r.rowsRead + ' rows, ' + r.duplicateEvents + ' duplicated across files, ' + r.knownEvents + ' known events, ' + r.propErrors + ' property errors');
  console.log('Unknown names: ' + (r.unknownNames.map((u) => u.name + ' (' + u.count + ')').join(', ') || 'none'));
  console.log('Target build: ' + dataset.targetBuild + '; sessions ' + r.sessionsIncluded + ' of ' + r.sessionsTotal);
  for (const s of dataset.sessions) console.log('  ' + (s.included ? 'in ' : 'out') + ' ' + s.id + ' build=' + s.build + ' active=' + fmt(s.activeSeconds, 0) + 's events=' + s.eventCount + (s.reason ? ' reason=' + s.reason : ''));
  console.log('Pairs: ' + JSON.stringify(r.pairs));
  console.log('Sampling: ' + JSON.stringify(r.sampling));

  console.log('\nKPI    value        status  players  name');
  for (const id of out.order) {
    const k = out.results[id];
    const name = DH.kpiMeta.kpis[id].name.en;
    const triggered = k.alarms.filter((a) => a.triggered).map((a) => a.rule + (a.key ? '@' + a.key : '')).join(', ');
    console.log(id.padEnd(6) + ' ' + (fmt(k.value, 1) + ' ' + (k.unit || '')).padEnd(12) + ' ' + k.status.padEnd(7) + ' ' + String(k.players).padEnd(8) + ' ' + name + (triggered ? '\n         alarms: ' + triggered : ''));
    if (!DH.kpiMeta.kpis[id]) {
      console.error('FAIL no metadata for ' + id);
      failures++;
    }
    for (const a of k.alarms) {
      if (!DH.kpiMeta.kpis[id].rules[a.rule]) {
        console.error('FAIL ' + id + ' alarm rule without text: ' + a.rule);
        failures++;
      }
    }
    for (const p of Object.keys(config.kpis[id].alarms)) {
      if (!DH.kpiMeta.kpis[id].params[p]) {
        console.error('FAIL ' + id + ' parameter without help: ' + p);
        failures++;
      }
    }
  }
  const decisions = out.decisions.filter((d) => d.triggered).map((d) => d.id);
  console.log('\nDecision cases triggered: ' + (decisions.join(', ') || 'none'));

  const part = DH.participants.summarize(dataset.included);
  console.log('\nParticipants (' + part.n + ' sessions; control scheme timed in ' + part.minutes.timed + ', ' + fmt(part.minutes.keyboard_mouse, 1) + ' min keyboard_mouse, ' + fmt(part.minutes.gamepad, 1) + ' min gamepad)');
  for (const d of part.dims) console.log('  ' + d.key.padEnd(16) + (d.available ? d.values.map((v) => v.value + ' (' + v.count + ')').join(', ') : '-'));

  const f = DH.findings.compute(dataset, config, out);
  console.log('\nJoint reading: ' + f.sample.recorded + ' devices recorded, ' + f.sample.analysed + ' analysed');
  for (const v of f.verdicts) console.log('  ' + v.objective + ' ' + v.status.padEnd(8) + ' ' + v.checks.map((c) => c.key + (c.pass === true ? '+' : c.pass === false ? '-' : '?')).join(' '));
  console.log('  Zones: ' + f.zones.top.map((z) => DH.findings.zoneName(z) + ' (' + z.players + ')').join('; '));
  console.log('  Steps: ' + f.steps.map((s) => s.key + '/' + s.priority).join(', '));

  if (parts.length === 2) {
    const single = parts.map((p) => {
      const ds = DH.quality.buildDataset(p.loaded, config, DH.eventDictionary);
      return DH.kpis.computeAll(ds, config, DH.eventDictionary);
    });
    const cmp = DH.compare.run(single[0], single[1], config);
    console.log('\nComparison ' + parts[1].name + ' against ' + parts[0].name);
    console.log('KPI    first        second       diff       trend      95% interval of the difference');
    for (const row of cmp.rows) {
      const ci = row.interval ? '[' + fmt(row.interval.low, 1) + ', ' + fmt(row.interval.high, 1) + '] ' + row.interval.method + (row.distinguishable ? ' *' : '') : '-';
      console.log(row.id.padEnd(6) + ' ' + fmt(row.a.value, 1).padEnd(12) + ' ' + fmt(row.b.value, 1).padEnd(12) + ' ' + fmt(row.diff, 1).padEnd(10) + ' ' + row.trend.padEnd(10) + ' ' + ci);
    }
    console.log('New alarms: ' + cmp.newAlarms.length + ', resolved alarms: ' + cmp.resolvedAlarms.length);
  }

  if (jsonOut) {
    const plain = { report: r, targetBuild: dataset.targetBuild, results: out.results, decisions: out.decisions };
    fs.writeFileSync(jsonOut, JSON.stringify(plain, null, 1));
    console.log('Wrote ' + jsonOut);
  }
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
