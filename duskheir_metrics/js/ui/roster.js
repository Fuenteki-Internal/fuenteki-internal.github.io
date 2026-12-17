/*
 * Combat roster: the enemies that take part in the encounters of the game and the enemies
 * that make up each encounter. Both come from the catalog the level-map add-on reads from
 * the level scenes (DH.levelMaps.enemies and DH.levelMaps.levels[level].encounters); the
 * outcome of each encounter comes from the death-rate indicator (C01).
 *
 * The Lab shows the roster and the composition at the top of the combat tab, the
 * presentation gives each one a slide and the report a figure and a numbered table.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;
  const V = DH.viz;
  const t = (key, params) => DH.i18n.t(key, params);
  const num = (v, d) => DH.i18n.number(v, d);
  const pct = (v) => DH.dom.formatValue(v, '%');

  const DAMAGE_KINDS = ['normal', 'sun', 'moon', 'dusk'];

  function catalog() {
    const maps = DH.levelMaps || {};
    const enemies = maps.enemies || {};
    const levels = maps.levels || {};
    const encounters = Object.keys(levels)
      .sort(DH.util.naturalCompare)
      .flatMap((level) => (levels[level].encounters || []).map((e) => Object.assign({ level }, e)));
    return { enemies, types: Object.keys(enemies), encounters };
  }

  function available() {
    const c = catalog();
    return c.types.length > 0 && c.encounters.length > 0;
  }

  let encounterIndex = null;

  /**
   * Encounter by its number inside its level, in the order of the level catalog: E1, E2...
   * With the level, "Nivel 1 · E3". Ids outside the catalog are shown as they are.
   */
  function indexEncounters() {
    if (encounterIndex) return encounterIndex;
    encounterIndex = new Map();
    let rank = 0;
    for (const [level, list] of DH.util.groupBy(catalog().encounters, (e) => e.level)) list.forEach((e, i) => encounterIndex.set(e.id, { level, n: i + 1, rank: rank++ }));
    return encounterIndex;
  }

  /** Rows keyed by encounter id in game order (level, then number); unknown ids last. */
  function inGameOrder(rows) {
    const index = indexEncounters();
    const rank = (x) => (index.has(x.key) ? index.get(x.key).rank : Infinity);
    return rows.slice().sort((a, b) => rank(a) - rank(b));
  }

  function encounterName(id, withLevel) {
    const e = indexEncounters().get(id);
    if (!e) return id;
    const short = 'E' + e.n;
    return withLevel ? t('roster.encounterOfLevel', { level: String(e.level).replace('level_', '').replace(/^0/, ''), n: e.n }) : short;
  }

  /**
   * Text with encounter and section ids replaced by their names: L3Q5 becomes E5 (with the
   * level when withLevel) and level_03_PC_03 becomes PC 03. An enemy type or a spike trap on
   * its own becomes its name in the game.
   */
  function idsToNames(text, withLevel) {
    const whole = String(text);
    if (/^ActiveSpikeTrap\d*$/.test(whole)) return t('lab.c04.spikeTraps');
    if (catalog().enemies[whole]) return enemyName(whole);
    return whole
      .replace(/\bL\d[QE]\d+\b/g, (id) => encounterName(id, withLevel))
      .replace(/\blevel_\d+_(\w+)/g, (m, rest) => rest.replace(/_/g, ' '));
  }

  function enemyName(type) {
    const key = 'roster.enemy.' + type;
    const text = t(key);
    return text === key ? type : text;
  }

  function tierChip(tier) {
    return h('span', { class: 'tier-chip tier-' + tier }, t('lab.tier.' + tier));
  }

  /** Damage kinds that do nothing to the enemy (multiplier 0). */
  function immunities(entry) {
    const m = entry.multipliers || {};
    return DAMAGE_KINDS.filter((k) => m[k] === 0).map((k) => t('roster.damage.' + k));
  }

  function portrait(c, type, cls) {
    const entry = c.enemies[type];
    return entry ? h('img', { class: cls, src: entry.image, alt: enemyName(type), title: enemyName(type) }) : h('span', { class: cls + ' roster-missing' }, '?');
  }

  /** Outcome of every encounter from C01: first-attempt death rate, deaths and players. */
  function outcomes(state) {
    const r = state && state.output && state.output.results.C01;
    return new Map(((r && r.rows) || []).map((x) => [x.key, x]));
  }

  function compositionText(c, encounter) {
    return encounter.enemies.map((p) => enemyName(p.type) + ' ×' + p.count).join(' + ');
  }

  function total(encounter) {
    return encounter.enemies.reduce((a, p) => a + p.count, 0);
  }

  // region Roster
  function rosterCards(c) {
    return h(
      'div',
      { class: 'roster-cards' },
      c.types.map((type) => {
        const e = c.enemies[type];
        const immune = immunities(e);
        return h(
          'article',
          { class: 'roster-card roster-' + e.tier },
          DH.lightbox.mark(h('div', { class: 'roster-shot' }, portrait(c, type, 'roster-face'))),
          h(
            'div',
            { class: 'roster-info' },
            h('h4', null, enemyName(type), ' ', tierChip(e.tier)),
            h('p', { class: 'roster-role' }, t('roster.role.' + type)),
            h(
              'dl',
              { class: 'roster-facts' },
              h('div', null, h('dt', null, t('roster.health')), h('dd', null, num(e.health, 0))),
              h('div', null, h('dt', null, t('roster.immune')), h('dd', null, immune.length ? immune.join(', ') : t('roster.none'))),
              h('div', null, h('dt', null, t('roster.presence')), h('dd', null, t(e.encounters === 1 ? 'roster.encounters.one' : 'roster.encounters', { n: num(e.encounters, 0) }) + ' · ' + t(e.units === 1 ? 'roster.units.one' : 'roster.units', { n: num(e.units, 0) })))
            )
          )
        );
      })
    );
  }

  function rosterTable(c) {
    return {
      headers: [t('roster.col.enemy'), t('roster.col.type'), t('roster.col.tier'), t('roster.health'), t('roster.immune'), t('roster.col.encounters'), t('roster.col.units')],
      rows: c.types.map((type) => {
        const e = c.enemies[type];
        const immune = immunities(e);
        return [enemyName(type), type, t('lab.tier.' + e.tier), num(e.health, 0), immune.length ? immune.join(', ') : t('roster.none'), e.encounters, e.units];
      }),
    };
  }

  /** The enemies of the game as a figure (Lab, presentation, report). */
  function rosterBlock() {
    const c = catalog();
    if (!c.types.length) return null;
    return V.block(t('roster.title'), t('roster.cap'), rosterCards(c), rosterTable(c));
  }
  // endregion

  // region Composition
  function units(c, encounter) {
    return h(
      'span',
      { class: 'roster-units' },
      encounter.enemies.map((p) => h('span', { class: 'roster-unit' }, portrait(c, p.type, 'roster-mini'), h('span', { class: 'roster-count' }, '×' + p.count)))
    );
  }

  function encounterLabel(encounter) {
    return h(
      'span',
      { class: 'roster-enc' },
      h('strong', { title: encounter.id }, encounterName(encounter.id)),
      encounter.tier !== 'common' ? tierChip(encounter.tier) : null
    );
  }

  function compositionHeaders() {
    return [t('lab.encounter'), t('roster.col.composition'), t('roster.col.total'), t('roster.col.firstDeath'), t('lab.deaths'), t('col.players')];
  }

  /** Rows of the composition table, grouped by level with a heading row per level. */
  function compositionRows(state) {
    const c = catalog();
    const out = outcomes(state);
    const rows = [];
    const byLevel = DH.util.groupBy(c.encounters, (e) => e.level);
    for (const [level, list] of byLevel) {
      rows.push(h('tr', { class: 'roster-level' }, h('th', { colspan: 6, scope: 'colgroup' }, DH.ui.lab.levelName(level))));
      for (const e of list) {
        const o = out.get(e.id);
        rows.push(
          h(
            'tr',
            { class: 'roster-row roster-row-' + e.tier },
            h('th', { scope: 'row' }, encounterLabel(e)),
            h('td', null, units(c, e)),
            h('td', { class: 'num' }, num(total(e), 0)),
            h('td', { class: 'num' }, o ? pct(o.value) : '–'),
            h('td', { class: 'num' }, o ? num(o.deaths, 0) : '–'),
            h('td', { class: 'num' }, o ? num(o.players, 0) : '–')
          )
        );
      }
    }
    return rows;
  }

  function compositionData(state) {
    const c = catalog();
    const out = outcomes(state);
    return {
      headers: [t('lab.encounter'), t('col.level'), t('roster.col.kind'), t('roster.col.tier'), t('roster.col.composition'), t('roster.col.total'), t('roster.col.firstDeath'), t('lab.deaths'), t('col.players')],
      rows: c.encounters.map((e) => {
        const o = out.get(e.id);
        return [encounterName(e.id), DH.ui.lab.levelName(e.level), t(e.closed ? 'roster.closed' : 'roster.open'), t('lab.tier.' + e.tier), compositionText(c, e), total(e), o ? pct(o.value) : '–', o ? o.deaths : '–', o ? o.players : '–'];
      }),
    };
  }

  /** Composition and outcome of every encounter as a table (Lab). */
  function compositionBlock(state) {
    if (!available()) return null;
    const grid = DH.dom.table(compositionHeaders(), compositionRows(state), { class: 'roster-table' });
    return V.block(t('roster.composition'), t('roster.composition.cap'), grid, compositionData(state));
  }

  /**
   * Composition by level, one column per level (presentation): each encounter with its
   * enemies and, on the right, its first-attempt death rate.
   */
  function compositionColumns(state) {
    const c = catalog();
    const out = outcomes(state);
    const byLevel = DH.util.groupBy(c.encounters, (e) => e.level);
    return h(
      'div',
      { class: 'roster-columns' },
      [...byLevel].map(([level, list]) =>
        h(
          'section',
          { class: 'roster-column' },
          h('h4', null, DH.ui.lab.levelName(level)),
          list.map((e) => {
            const o = out.get(e.id);
            return h(
              'div',
              { class: 'roster-tile roster-row-' + e.tier, title: o ? t('roster.tile.outcome', { rate: pct(o.value), deaths: num(o.deaths, 0) }) : t('roster.tile.noData') },
              h('div', { class: 'roster-tile-head' }, encounterLabel(e), h('span', { class: 'roster-rate' }, o ? pct(o.value) : '–')),
              units(c, e)
            );
          })
        )
      )
    );
  }
  // endregion

  DH.ui = DH.ui || {};
  DH.ui.roster = { available, catalog, enemyName, encounterName, idsToNames, inGameOrder, rosterBlock, compositionBlock, compositionColumns, compositionHeaders, compositionRows };
})(typeof window !== 'undefined' ? window : globalThis);
