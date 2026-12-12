// Map generator settings (#326, 27.10, 18: the continent's alone, every map is one): the sea round the land, how much
// of it is mountain, desert, forest and lake, what grows on each biome, and the ore and regrowth (GAME_CONFIG.map's
// that a continent uses), a Standard preset and the player's own presets, saved on the device. The values go
// straight into GAME_CONFIG.continent and GAME_CONFIG.map, which the next new game (resetGame -> generateMap) reads.
// The screen opens from Endless, the editor, or Plague and returns to that mode.

import { GAME_CONFIG } from '../../content/configs/index.js';
import { loadData, onTap, saveData, t } from '../../engine/platform/index.js';
import { CONTINENT_SHAPES, DEFAULT_CONTINENT_SHAPE, isContinentShape } from '../../engine/world/index.js';
import { renderItemList } from '../../ui/index.js';
import { enhanceContinentShapePicker, renderWorldPreviews, showMenuScreen, syncContinentShapePicker } from '../menu/index.js';
import { getPlagueMapSettings, PLAGUE_MAP_DEFAULTS, PLAGUE_NATURE_BIOMES, savePlagueMapSettings } from '../plague/index.js';

// The settings as the game ships them: the Standard preset
export const STANDARD_MAP_SETTINGS = JSON.parse(JSON.stringify(GAME_CONFIG.map));
// (#326) the continent's settings that can be changed (what else is in GAME_CONFIG.continent is the generator's own)
const CONTINENT_SHARE_KEYS = ['margin', 'islands', 'mountains', 'desert', 'savanna', 'forest', 'lakes'];
const CONTINENT_BIOME_SHARE_KEYS = ['forest', 'savanna', 'desert', 'mountains', 'lakes'];
const CONTINENT_BIOME_ORDER = ['grassland', ...CONTINENT_BIOME_SHARE_KEYS];
const MAX_CONTINENT_MARGIN = 0.3; // leave enough interior for the starting area
export const CONTINENT_BIOMES = ['grassland', 'forest', 'savanna', 'desert', 'foothills', 'beach'];
const continentSettings = () => ({
  shape: GAME_CONFIG.continent.shape,
  removeIsolatedLandCells: GAME_CONFIG.continent.removeIsolatedLandCells !== false,
  guaranteedStartOre: GAME_CONFIG.continent.guaranteedStartOre !== false,
  guaranteedStartBoars: GAME_CONFIG.continent.guaranteedStartBoars !== false,
  guaranteedStartRuin: GAME_CONFIG.continent.guaranteedStartRuin !== false,
  ...Object.fromEntries(CONTINENT_SHARE_KEYS.map(k => [k, GAME_CONFIG.continent[k]])),
  startCoast: GAME_CONFIG.continent.startCoast,
  grow: GAME_CONFIG.continent.grow
});
export const STANDARD_CONTINENT_SETTINGS = JSON.parse(JSON.stringify(continentSettings()));
// GAME_CONFIG.map's a continent uses, in groups (the rest were the small maps' own, 27.10, 18)
/** @type {[string, string[]][]} */
export const GENERATOR_GROUPS = [
  ['ore', ['ironSpawners', 'coalSpawners', 'orePerSpawner', 'oreSpawnerRadius']],
  ['regrowth', ['respawnDelay', 'oreRespawnDelay']]
];

// The most each count may be: a typed number past it is set to it (any number went in, 1400000000000 too)
export const GENERATOR_MAX = { startCoast: 200, ironSpawners: 100, coalSpawners: 100, raftWrecks: 2, orePerSpawner: 50, oreSpawnerRadius: 20, respawnDelay: 3600, oreRespawnDelay: 3600 };
const ORE_DENSITY_SETTINGS_VERSION = 3;
const INITIAL_ORE_DENSITY_SCALE = 4 / 12.5 * 4 / 9;
const PREVIOUS_ORE_DENSITY_SCALE = 4 / 9;

// A typed-in number, kept sensible: never negative, a whole number, no more than its key's top
export function cleanValue(raw, key = '', maximum = GENERATOR_MAX[key]) {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(maximum ?? Infinity, Math.max(0, Math.round(n))) : null;
}

// A group of fields as a card that folds (open, or shut, as it was left): its name the card's head
const cardsShut = new Set(['nature', 'plague-nature']);
/** @param {HTMLElement} container @param {string} id @param {string} title */
function card(container, id, title) {
  const box = document.createElement('details');
  box.className = 'gen-card';
  box.dataset.card = id;
  box.open = !cardsShut.has(id);
  box.addEventListener('toggle', () => { if (box.open) cardsShut.delete(id); else cardsShut.add(id); });
  const head = document.createElement('summary');
  head.className = 'gen-card-head';
  head.textContent = title;
  box.appendChild(head);
  container.appendChild(box);
  return box;
}
/** @param {HTMLElement} box @param {HTMLElement[]} fields @param {string} [title] */
function grid(box, fields, title) {
  if (title) { const heading = document.createElement('h3'); heading.textContent = title; box.appendChild(heading); }
  const g = document.createElement('div'); g.className = 'generator-grid';
  fields.forEach(f => g.appendChild(f));
  box.appendChild(g);
}

export function renderGeneratorFields() {
  const container = document.getElementById('generator-fields');
  container.innerHTML = '';
  const from = document.querySelector('[data-screen="generator"] [data-back-to]')?.dataset.backTo;
  if (from === 'plague') {
    renderPlagueGeneratorFields(container);
    renderWorldPreviews(document.getElementById('seed-input').value, GAME_CONFIG.continent.shape, GAME_CONFIG.continent);
    updatePresetSelection();
    return;
  }
  renderContinentFields(container);
  for (const [group, keys] of GENERATOR_GROUPS) {
    grid(card(container, group, t(`gen.group.${group}`)), keys.filter(k => k in GAME_CONFIG.map).map(key => generatorField(key)));
  }
  grid(card(container, 'start-area', t('gen.group.startArea')), [
    toggleField(t('gen.c.guaranteedStartOre'), 'guaranteedStartOre', () => GAME_CONFIG.continent.guaranteedStartOre !== false, value => {
      GAME_CONFIG.continent.guaranteedStartOre = value;
      rememberSettings();
      updatePresetSelection();
    }),
    toggleField(t('gen.c.guaranteedStartBoars'), 'guaranteedStartBoars', () => GAME_CONFIG.continent.guaranteedStartBoars !== false, value => {
      GAME_CONFIG.continent.guaranteedStartBoars = value;
      rememberSettings();
      updatePresetSelection();
    }),
    toggleField(t('gen.c.guaranteedStartRuin'), 'guaranteedStartRuin', () => GAME_CONFIG.continent.guaranteedStartRuin !== false, value => {
      GAME_CONFIG.continent.guaranteedStartRuin = value;
      rememberSettings();
      updatePresetSelection();
    })
  ]);
  syncContinentShapePickers();
  renderWorldPreviews(document.getElementById('seed-input').value, GAME_CONFIG.continent.shape, GAME_CONFIG.continent);
  updatePresetSelection();
}

function renderPlagueGeneratorFields(container) {
  const settings = getPlagueMapSettings();
  const biomes = CONTINENT_BIOME_ORDER.map(key => key === 'grassland' ? {
    label: t('gen.group.grow.grassland'),
    get: () => Math.max(0, 1 - CONTINENT_BIOME_SHARE_KEYS.reduce((sum, shareKey) => sum + settings.biomes[shareKey], 0)),
    /** @param {number} value */
    set(value) {
      const total = CONTINENT_BIOME_SHARE_KEYS.reduce((sum, shareKey) => sum + settings.biomes[shareKey], 0);
      for (const shareKey of CONTINENT_BIOME_SHARE_KEYS) {
        settings.biomes[shareKey] = total
          ? settings.biomes[shareKey] / total * (1 - value)
          : (1 - value) / CONTINENT_BIOME_SHARE_KEYS.length;
      }
    }
  } : {
    label: t(`gen.c.${key}`),
    get: () => settings.biomes[key],
    set: value => { settings.biomes[key] = value; }
  });
  const biomeFields = percentageGroupFields(biomes, () => {
    settings.biomes.grassland = Math.max(0, 1 -
      CONTINENT_BIOME_SHARE_KEYS.reduce((sum, key) => sum + settings.biomes[key], 0));
    savePlagueMapSettings(settings);
  });
  grid(card(container, 'plague-biomes', t('gen.group.cbiomes')), biomeFields);
  const nature = card(container, 'plague-nature', t('gen.group.nature'));
  for (const biome of PLAGUE_NATURE_BIOMES) {
    const table = settings.nature[biome];
    grid(nature, Object.keys(table).map(kind => plagueNatureField(kind, table, settings, biome)), t(`gen.group.grow.${biome}`));
  }
}

function plagueNatureField(kind, table, settings, biome) {
  const label = t(`gen.res.${kind}`);
  const field = labelledNumber(label, Math.round(table[kind] * 1000) / 10, raw => {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    table[kind] = Math.max(0, Math.min(1, value / 100));
    savePlagueMapSettings(settings);
    renderGeneratorFields();
  }, 0, 100, 0.5, '%');
  field.dataset.biome = biome;
  field.dataset.resource = kind;
  return field;
}

// (#326) The continent's: the sea round the land and the base's distance from it, the biomes' shares of the land, and what
// grows on each biome (as a share of its tiles), each a percent; what grows in one card, Nature, a heading a biome
function renderContinentFields(container) {
  const C = GAME_CONFIG.continent;
  grid(card(container, 'land', t('gen.group.cland')), [
    continentShapeField(),
    percentField(t('gen.c.margin'), () => C.margin, v => { C.margin = v; }, MAX_CONTINENT_MARGIN),
    percentField(t('gen.c.islands'), () => C.islands, v => { C.islands = v; }),
    numberField(t('gen.c.startCoast'), () => C.startCoast, v => { C.startCoast = v; }, GENERATOR_MAX.startCoast),
    toggleField(t('gen.c.removeIsolatedLandCells'), 'removeIsolatedLandCells', () => C.removeIsolatedLandCells !== false, value => {
      C.removeIsolatedLandCells = value;
      rememberSettings();
      updatePresetSelection();
      renderWorldPreviews(document.getElementById('seed-input').value, C.shape, C);
    })
  ]);
  const biomes = CONTINENT_BIOME_ORDER.map(key => key === 'grassland' ? {
    label: t('gen.group.grow.grassland'),
    get: () => Math.max(0, 1 - CONTINENT_BIOME_SHARE_KEYS.reduce((sum, shareKey) => sum + C[shareKey], 0)),
    set: value => {
      const total = CONTINENT_BIOME_SHARE_KEYS.reduce((sum, shareKey) => sum + C[shareKey], 0);
      if (!total) return;
      for (const shareKey of CONTINENT_BIOME_SHARE_KEYS) C[shareKey] = C[shareKey] / total * (1 - value);
    }
  } : {
    label: t(`gen.c.${key}`),
    get: () => C[key],
    set: value => { C[key] = value; }
  });
  grid(card(container, 'biomes', t('gen.group.cbiomes')), percentageGroupFields(biomes));
  const nature = card(container, 'nature', t('gen.group.nature'));
  for (const biome of CONTINENT_BIOMES) {
    const table = C.grow[biome];
    const fields = Object.keys(table).map(kind => percentField(
      t(`gen.res.${kind}`), () => table[kind], v => { table[kind] = v; }
    ));
    if (biome === 'beach') fields.push(generatorField('raftWrecks'));
    grid(nature, fields, t(`gen.group.grow.${biome}`));
  }
}

function continentShapeField() {
  const row = document.createElement('label');
  row.className = 'generator-field continent-shape-field';
  const name = document.createElement('span');
  name.textContent = t('gen.c.shape');
  name.dataset.i18n = 'gen.c.shape';
  const select = document.createElement('select');
  select.className = 'continent-shape-select';
  select.dataset.continentShape = '';
  select.id = 'generator-continent-shape';
  for (const shape of CONTINENT_SHAPES) {
    const option = document.createElement('option');
    option.value = shape;
    option.textContent = t(`gen.shape.${shape}`);
    option.dataset.i18n = `gen.shape.${shape}`;
    select.appendChild(option);
  }
  row.append(name, select);
  enhanceContinentShapePicker(select);
  return row;
}

function syncContinentShapePickers() {
  const shape = isContinentShape(GAME_CONFIG.continent.shape) ? GAME_CONFIG.continent.shape : DEFAULT_CONTINENT_SHAPE;
  document.querySelectorAll('[data-continent-shape]').forEach(select => {
    /** @type {HTMLSelectElement} */ (select).value = shape;
    syncContinentShapePicker(/** @type {HTMLSelectElement} */ (select));
  });
}

function setContinentShape(shape) {
  if (!isContinentShape(shape)) return;
  GAME_CONFIG.continent.shape = shape;
  syncContinentShapePickers();
  rememberSettings();
  updatePresetSelection();
  renderWorldPreviews(document.getElementById('seed-input').value, shape, GAME_CONFIG.continent);
}

// A field of a share, shown and typed as a percent (the value kept as a share, 0..max)
function percentField(label, get, set, max = 1, step = 'any') {
  return labelledNumber(label, Math.round(get() * 1000) / 10, raw => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    set(Math.max(0, Math.min(max, n / 100)));
    rememberSettings();
    renderGeneratorFields();
  }, 0, Math.round(max * 100), step, '%');
}

// A set of weights shown as percentages; changing one keeps the group's total and the other weights' ratio
function percentageGroupFields(fields, save = rememberSettings) {
  const weights = () => fields.map(field => Math.max(0, Number(field.get()) || 0));
  const percentages = (values, fixedIndex = null, fixedValue = 0) => {
    const fixedUnits = Math.round(fixedValue * 2);
    const otherTotal = values.reduce((sum, value, index) => index === fixedIndex ? sum : sum + value, 0);
    if (!otherTotal && !fixedUnits) return values.map(() => 0);
    const remaining = 200 - fixedUnits;
    const count = values.length - (fixedIndex === null ? 0 : 1);
    const shares = values.map((value, index) => index === fixedIndex ? fixedUnits
      : remaining * (otherTotal ? value / otherTotal : 1 / count));
    const units = shares.map(Math.floor);
    const leftover = 200 - units.reduce((sum, value) => sum + value, 0);
    // Allocate the remaining half-percentage points without making any share negative.
    const order = shares.map((share, index) => ({ index, fraction: share - units[index] }))
      .filter(entry => entry.index !== fixedIndex).sort((a, b) => b.fraction - a.fraction);
    for (const { index } of order.slice(0, leftover)) units[index]++;
    return units.map(value => value / 2);
  };
  const rows = fields.map((field, index) => {
    const row = labelledNumber(field.label, percentages(weights())[index], raw => {
      updateGroup(index, raw);
      save();
      renderGeneratorFields();
    }, 0, 100, 0.5, '%');
    /** @type {HTMLInputElement} */ (row.querySelector('input')).addEventListener('input', event => {
      updateGroup(index, /** @type {HTMLInputElement} */ (event.currentTarget).value);
    });
    return row;
  });
  function updateGroup(index, raw) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    const current = weights();
    const currentTotal = current.reduce((sum, weight) => sum + weight, 0);
    if (!currentTotal && value <= 0) return;
    const fixed = Math.round(Math.min(100, Math.max(0, value)) * 2) / 2;
    const otherTotal = currentTotal - current[index];
    const remainder = 100 - fixed;
    const next = current.map((weight, fieldIndex) => fieldIndex === index ? fixed
      : otherTotal ? remainder * weight / otherTotal : remainder / (fields.length - 1));
    const displayed = percentages(next, index, fixed);
    fields.forEach((field, fieldIndex) => field.set(displayed[fieldIndex] / 100));
    rows.forEach((row, fieldIndex) => {
      const input = /** @type {HTMLInputElement} */ (row.querySelector('input'));
      input.value = String(displayed[fieldIndex]);
      if (input.nextElementSibling) updateRangeDisplay(input, 100);
    });
  }
  return rows;
}

// A field of a whole number, up to max
function numberField(label, get, set, max) {
  return labelledNumber(label, get(), raw => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    set(Math.min(max, Math.max(0, Math.round(n))));
    rememberSettings();
    renderGeneratorFields();
  }, 0, max, 1, '');
}

function toggleField(label, key, get, onChange) {
  const row = document.createElement('div');
  row.className = 'wave-settings switch-row generator-toggle-row';
  const name = document.createElement('span');
  name.textContent = label;
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'generator-land-switch';
  control.setAttribute('role', 'switch');
  control.setAttribute('aria-label', label);
  control.dataset.key = key;
  const update = () => {
    const enabled = get();
    control.setAttribute('aria-checked', String(enabled));
  };
  onTap(control, () => {
    onChange(!get());
    update();
  });
  update();
  row.append(name, control);
  return row;
}

function labelledNumber(label, value, onChange, min, max, step, unit) {
  const row = document.createElement('label');
  row.className = 'generator-field';
  const name = document.createElement('span'); name.textContent = label;
  const boxes = document.createElement('span');
  const input = document.createElement('input');
  // (a share: a slider with its value beside it; a count of tiles or a time: a number to type, no top to it)
  input.type = unit === '%' && max !== null ? 'range' : 'number';
  if (min !== null) input.min = String(min);
  if (max !== null) input.max = String(max);
  input.step = String(step === 'any' ? 0.5 : step);
  input.value = String(value);
  input.addEventListener('change', () => onChange(input.value));
  boxes.appendChild(input);
  if (input.type === 'range') {
    const valueInput = document.createElement('input');
    valueInput.type = 'number';
    valueInput.className = 'gen-value';
    valueInput.min = input.min;
    valueInput.max = input.max;
    valueInput.step = input.step;
    valueInput.value = input.value;
    valueInput.setAttribute('aria-label', `${label} (%)`);
    valueInput.addEventListener('input', () => {
      if (valueInput.value === '') return;
      input.value = valueInput.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    valueInput.addEventListener('change', () => {
      if (valueInput.value === '') { valueInput.value = input.value; return; }
      onChange(input.value);
    });
    const unitLabel = document.createElement('span');
    unitLabel.className = 'gen-percent-unit';
    unitLabel.textContent = '%';
    boxes.append(valueInput, unitLabel);
    const show = () => updateRangeDisplay(input, max);
    input.addEventListener('input', show);
    show();
  } else if (unit) boxes.appendChild(document.createTextNode(` ${unit}`));
  row.append(name, boxes);
  return row;
}

function updateRangeDisplay(input, max) {
  if (input.nextElementSibling instanceof HTMLInputElement) input.nextElementSibling.value = input.value;
  input.style.setProperty('--fill', `${max ? (Number(input.value) / max) * 100 : 0}%`);
}

// One labelled field: "from - to" for a range, a single box for a number
/**
 * @param {string} key
 * @param {Record<string, number | { min: number, max: number }>} [map]
 * @param {(() => void) | null} [afterChange]
 * @param {number} [maximum]
 */
export function generatorField(key, map = GAME_CONFIG.map, afterChange = null, maximum = GENERATOR_MAX[key]) {
  const value = map[key];
  if (key === 'ironSpawners' || key === 'coalSpawners') {
    const field = labelledNumber(t(`gen.${key}`), Number(value), raw => {
      const clean = cleanValue(raw, key, maximum);
      if (clean === null) return;
      map[key] = clean;
      if (afterChange === null) {
        rememberSettings();
        renderGeneratorFields();
      } else afterChange();
    }, 0, maximum, 1, '%');
    field.querySelectorAll('input').forEach(input => { input.dataset.key = key; });
    return field;
  }
  const row = document.createElement('label');
  row.className = 'generator-field';
  const name = document.createElement('span');
  name.textContent = t(`gen.${key}`);
  row.appendChild(name);
  const boxes = document.createElement('span');
  const box = (current, onChange) => {
    const input = document.createElement('input');
    input.min = '0';
    if (maximum) input.max = String(maximum);
    input.step = '1';
    input.value = current;
    input.dataset.key = key;
    input.type = 'number';
    input.addEventListener('change', () => {
      const clean = cleanValue(input.value, key, maximum);
      if (clean === null) { input.value = current; return; }
      onChange(clean);
      if (afterChange === null) {
        rememberSettings();
        renderGeneratorFields(); // shows the value as kept (e.g. min raised to max)
      } else afterChange();
    });
    return input;
  };
  if (typeof value === 'object') {
    boxes.appendChild(box(value.min, v => { value.min = v; if (value.max < v) value.max = v; }));
    boxes.appendChild(document.createTextNode(' – '));
    boxes.appendChild(box(value.max, v => { value.max = v; if (value.min > v) value.min = v; }));
  } else {
    boxes.appendChild(box(value, v => { map[key] = v; }));
  }
  row.appendChild(boxes);
  return row;
}

// ---- Presets

export function loadPresets() {
  return loadData('map-presets', {});
}

export function savePresets(presets) {
  saveData('map-presets', presets);
}

function plaguePresets() {
  return loadData('plague-map-presets', {});
}

function isPlagueGenerator() {
  return document.querySelector('[data-screen="generator"] [data-back-to]')?.dataset.backTo === 'plague';
}

function activePresets() {
  return isPlagueGenerator() ? plaguePresets() : loadPresets();
}

function saveActivePresets(presets) {
  if (isPlagueGenerator()) {
    if (!saveData('plague-map-presets', presets)) throw new Error('Could not save Plague map presets');
  } else savePresets(presets);
}

function activePresetSettings() {
  return isPlagueGenerator() ? getPlagueMapSettings() : currentSettings();
}

// A preset is { map, continent } (#326); one saved before is GAME_CONFIG.map's alone
export function currentSettings() {
  return JSON.parse(JSON.stringify({
    oreDensityVersion: ORE_DENSITY_SETTINGS_VERSION,
    map: GAME_CONFIG.map,
    continent: continentSettings()
  }));
}

function rememberSettings() {
  saveData('generator-settings', currentSettings());
}

function settingsMatch(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const aKeys = Object.keys(a).sort(), bKeys = Object.keys(b).sort();
  return aKeys.length === bKeys.length && aKeys.every((key, index) =>
    key === bKeys[index] && settingsMatch(a[key], b[key]));
}

function completePresetSettings(settings) {
  const value = settings && typeof settings === 'object' ? settings : {};
  const densityScale = value.oreDensityVersion === ORE_DENSITY_SETTINGS_VERSION ? 1
    : value.oreDensityVersion === 2 ? PREVIOUS_ORE_DENSITY_SCALE
      : INITIAL_ORE_DENSITY_SCALE;
  if (value.map && value.continent) {
    return {
      oreDensityVersion: ORE_DENSITY_SETTINGS_VERSION,
      map: completeMapSettings(value.map, densityScale),
      continent: { ...STANDARD_CONTINENT_SETTINGS, ...value.continent }
    };
  }
  return {
    oreDensityVersion: ORE_DENSITY_SETTINGS_VERSION,
    map: completeMapSettings(value, densityScale),
    continent: STANDARD_CONTINENT_SETTINGS
  };
}

function completeMapSettings(map, densityScale) {
  const supplied = map && typeof map === 'object' ? map : {};
  const completed = normalizeOreDensities(
    { ...STANDARD_MAP_SETTINGS, ...supplied },
    densityScale,
    new Set(Object.keys(supplied))
  );
  if (!Object.prototype.hasOwnProperty.call(supplied, 'raftWrecks') &&
      Object.prototype.hasOwnProperty.call(supplied, 'raftWreckChance')) {
    const legacyChance = Number(supplied.raftWreckChance);
    if (!Number.isFinite(legacyChance)) throw new TypeError(`Invalid saved raft wreck setting: ${supplied.raftWreckChance}`);
    completed.raftWrecks = legacyChance <= 0
      ? { min: 0, max: 0 }
      : { ...STANDARD_MAP_SETTINGS.raftWrecks };
  } else {
    const range = completed.raftWrecks;
    if (range && typeof range === 'object') {
      if (Array.isArray(range)) throw new TypeError('Invalid saved raft wreck range');
      const min = Number(range.min ?? 0), max = Number(range.max ?? min);
      if (!Number.isFinite(min) || !Number.isFinite(max)) throw new TypeError('Invalid saved raft wreck range');
      completed.raftWrecks = {
        min: cleanValue(Math.min(min, max), 'raftWrecks'),
        max: cleanValue(Math.max(min, max), 'raftWrecks')
      };
    } else {
      const count = cleanValue(range, 'raftWrecks');
      if (count === null) throw new TypeError(`Invalid saved raft wreck count: ${range}`);
      completed.raftWrecks = { min: count, max: count };
    }
  }
  delete completed.raftWreckChance;
  return completed;
}

function normalizeOreDensities(map, densityScale, suppliedKeys) {
  const normalized = { ...map };
  for (const key of ['ironSpawners', 'coalSpawners']) {
    const value = normalized[key];
    if (value && typeof value === 'object') {
      if (Array.isArray(value)) throw new TypeError(`Invalid saved ore range: ${key}`);
      const min = Number(value.min ?? 0), max = Number(value.max ?? min);
      if (!Number.isFinite(min) || !Number.isFinite(max)) throw new TypeError(`Invalid saved ore range: ${key}`);
      const low = Math.max(0, Math.min(min, max));
      const high = Math.max(0, Math.max(min, max));
      normalized[key] = Math.min(100, Math.max(0, Math.round((low + high) / 2 / 12.5 * 100)));
      continue;
    }
    if (value === undefined || value === null) {
      normalized[key] = STANDARD_MAP_SETTINGS[key];
      continue;
    }
    const density = Number(value);
    if (!Number.isFinite(density)) throw new TypeError(`Invalid saved ore density: ${key}`);
    const migratedDensity = densityScale !== 1 && suppliedKeys.has(key) && density > 0
      ? Math.max(1, Math.round(density * densityScale))
      : density;
    normalized[key] = Math.min(100, Math.max(0, migratedDensity));
  }
  return normalized;
}

function currentPreset() {
  if (isPlagueGenerator()) {
    const current = getPlagueMapSettings();
    if (settingsMatch(current, PLAGUE_MAP_DEFAULTS)) return { kind: 'standard' };
    const presets = plaguePresets();
    const name = Object.keys(presets).find(key => settingsMatch(current, presets[key]));
    return name ? { kind: 'saved', name } : null;
  }
  const current = presetSettings(currentSettings());
  if (settingsMatch(current, presetSettings({
    oreDensityVersion: ORE_DENSITY_SETTINGS_VERSION,
    map: STANDARD_MAP_SETTINGS,
    continent: STANDARD_CONTINENT_SETTINGS
  }))) return { kind: 'standard' };
  const presets = loadPresets();
  const name = Object.keys(presets).find(key => settingsMatch(current, presetSettings(completePresetSettings(presets[key]))));
  return name ? { kind: 'saved', name } : null;
}

function presetSettings(settings) {
  const preset = JSON.parse(JSON.stringify(settings));
  if (preset.continent) delete preset.continent.shape;
  return preset;
}

function updatePresetSelection() {
  const selected = currentPreset();
  const standardButton = document.getElementById('preset-standard');
  const standardIsSelected = selected?.kind === 'standard';
  standardButton.classList.toggle('active', standardIsSelected);
  standardButton.setAttribute('aria-pressed', String(standardIsSelected));
  document.querySelectorAll('#preset-list [data-preset]').forEach(button => {
    const isSelected = selected?.kind === 'saved' && button.dataset.preset === selected.name;
    button.classList.toggle('active', isSelected);
    button.setAttribute('aria-pressed', String(isSelected));
  });
  // (on the button: the chosen one's name, or Custom when what's set is none of them)
  document.getElementById('preset-pick-name').textContent = !selected ? t('gen.custom') : selected.kind === 'standard' ? t('gen.standard') : selected.name;
  // (what's set is a preset already: nothing new to keep)
  /** @type {HTMLButtonElement} */ (document.getElementById('preset-save')).disabled = !!selected;
}

/** @param {boolean} open */
function setPresetMenu(open) {
  document.getElementById('preset-menu').hidden = !open;
  document.getElementById('preset-pick').setAttribute('aria-expanded', String(open));
}

export function applyMapSettings(settings) {
  const isBoth = !!(settings && settings.map && settings.continent);
  const map = isBoth ? settings.map : settings, continent = isBoth ? settings.continent : null;
  const densityScale = settings?.oreDensityVersion === ORE_DENSITY_SETTINGS_VERSION ? 1
    : settings?.oreDensityVersion === 2 ? PREVIOUS_ORE_DENSITY_SCALE
      : INITIAL_ORE_DENSITY_SCALE;
  for (const key of Object.keys(GAME_CONFIG.map)) delete GAME_CONFIG.map[key];
  Object.assign(GAME_CONFIG.map, completeMapSettings(
    JSON.parse(JSON.stringify(map)),
    densityScale
  ));
  // the continent's: the Standard first, then the preset's (a preset from before keeps the continent as it is: Standard)
  const wanted = JSON.parse(JSON.stringify(continent || STANDARD_CONTINENT_SETTINGS));
  for (const key of CONTINENT_SHARE_KEYS) GAME_CONFIG.continent[key] = wanted[key] ?? STANDARD_CONTINENT_SETTINGS[key];
  GAME_CONFIG.continent.removeIsolatedLandCells = wanted.removeIsolatedLandCells !== false;
  GAME_CONFIG.continent.guaranteedStartOre = wanted.guaranteedStartOre !== false;
  GAME_CONFIG.continent.guaranteedStartBoars = wanted.guaranteedStartBoars !== false;
  GAME_CONFIG.continent.guaranteedStartRuin = wanted.guaranteedStartRuin !== false;
  GAME_CONFIG.continent.startCoast = wanted.startCoast ?? STANDARD_CONTINENT_SETTINGS.startCoast;
  for (const biome of CONTINENT_BIOMES) {
    for (const kind of Object.keys(GAME_CONFIG.continent.grow[biome])) delete GAME_CONFIG.continent.grow[biome][kind];
    Object.assign(GAME_CONFIG.continent.grow[biome], JSON.parse(JSON.stringify(STANDARD_CONTINENT_SETTINGS.grow[biome])), (wanted.grow || {})[biome] || {});
  }
  renderGeneratorFields();
}

export function renderPresetList() {
  const selected = currentPreset();
  renderItemList(document.getElementById('preset-list'), Object.keys(activePresets()).map(name => ({ id: name, label: name })), {
    attr: 'preset',
    selected: selected?.kind === 'saved' ? selected.name : undefined,
    onPick: name => {
      if (isPlagueGenerator()) {
        savePlagueMapSettings(plaguePresets()[name]);
        renderGeneratorFields();
      } else {
        applyMapSettings(loadPresets()[name]);
        rememberSettings();
      }
      renderPresetList();
      setPresetMenu(false);
    },
    onDelete: name => { const presets = activePresets(); delete presets[name]; saveActivePresets(presets); renderPresetList(); }
  });
  updatePresetSelection();
}

// The screen from Endless, the editor, or Plague; Back returns to the selected mode.
export function openGenerator(from) {
  setGeneratorPreviewExpanded(false);
  /** @type {HTMLElement} */ (document.querySelector('[data-screen="generator"] [data-back-to]')).dataset.backTo = from;
  const plague = from === 'plague';
  const screen = /** @type {HTMLElement} */ (document.querySelector('[data-screen="generator"]'));
  screen.classList.toggle('plague-generator', plague);
  /** @type {HTMLElement} */ (document.querySelector('[data-screen="generator"] .preset-bar')).hidden = false;
  const title = /** @type {HTMLElement} */ (document.querySelector('[data-screen="generator"] h1'));
  title.dataset.i18n = 'menu.generator';
  title.textContent = t(title.dataset.i18n);
  setPresetMenu(false); renderGeneratorFields(); renderPresetList(); showMenuScreen('generator');
}

function setGeneratorPreviewExpanded(expanded) {
  const preview = /** @type {HTMLCanvasElement | null} */ (document.querySelector('[data-screen="generator"] [data-world-preview]'));
  const row = preview?.closest('.world-preview-row');
  row?.classList.toggle('preview-expanded', expanded);
  preview?.setAttribute('aria-expanded', String(expanded));
}

// What this file sets up as the game starts (called by app/boot.js)
export function initEndlessGenerator() {
  const saved = loadData('generator-settings', null);
  if (saved && typeof saved === 'object' && saved.map && saved.continent) {
    applyMapSettings(saved);
    if (isContinentShape(saved.continent.shape)) GAME_CONFIG.continent.shape = saved.continent.shape;
  }
  document.querySelectorAll('[data-continent-shape]').forEach(select => enhanceContinentShapePicker(/** @type {HTMLSelectElement} */ (select)));
  syncContinentShapePickers();
  document.getElementById('main-menu').addEventListener('change', event => {
    const select = /** @type {Element} */ (event.target).closest?.('[data-continent-shape]');
    if (select) setContinentShape(/** @type {HTMLSelectElement} */ (select).value);
  });
  renderWorldPreviews(document.getElementById('seed-input').value, GAME_CONFIG.continent.shape, GAME_CONFIG.continent);
  document.querySelectorAll('#main-menu [data-screen="endless"] .generator-entry-preview, #main-menu [data-screen="editor"] .generator-entry-preview, #main-menu [data-screen="plague"] .generator-entry-preview').forEach(element => {
    const preview = /** @type {HTMLCanvasElement} */ (element);
    const from = /** @type {'endless' | 'editor' | 'plague'} */ (/** @type {HTMLElement} */ (preview.closest('.main-menu-content')).dataset.screen);
    const open = () => {
      if (preview.getAttribute('aria-disabled') !== 'true') openGenerator(from);
    };
    onTap(preview, open);
    preview.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        preview.click();
      }
    });
  });
  const generatorPreview = /** @type {HTMLCanvasElement | null} */ (document.querySelector('#main-menu [data-screen="generator"] [data-world-preview]'));
  if (!generatorPreview) throw new Error('The map generator preview is missing');
  const toggleGeneratorPreview = () => setGeneratorPreviewExpanded(generatorPreview.getAttribute('aria-expanded') !== 'true');
  onTap(generatorPreview, toggleGeneratorPreview);
  generatorPreview.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleGeneratorPreview();
    }
  });
  document.querySelectorAll('#main-menu [data-back-to]').forEach(button => onTap(button, () => showMenuScreen(button.dataset.backTo)));
  onTap(document.getElementById('preset-pick'), () => setPresetMenu(document.getElementById('preset-menu').hidden));
  // (a tap anywhere else puts the list away)
  document.addEventListener('pointerdown', e => {
    const target = /** @type {Element} */ (e.target);
    if (!document.getElementById('preset-menu').hidden && !target.closest?.('.preset-pick-wrap')) setPresetMenu(false);
  });
  onTap(document.getElementById('preset-standard'), () => {
    if (isPlagueGenerator()) {
      savePlagueMapSettings(PLAGUE_MAP_DEFAULTS);
      renderGeneratorFields();
      renderPresetList();
    } else {
      applyMapSettings({
        oreDensityVersion: ORE_DENSITY_SETTINGS_VERSION,
        map: STANDARD_MAP_SETTINGS,
        continent: STANDARD_CONTINENT_SETTINGS
      });
      rememberSettings();
    }
    setPresetMenu(false);
  });
  // Save: a name asked for what's set, in the chosen one's place (the next free "Preset N" to begin with, all of it chosen,
  // so typing replaces it); Save again or Enter keeps it as a new preset (one of that name already: this one in its place),
  // Esc or a tap anywhere else lets it be
  const bar = /** @type {HTMLElement} */ (document.querySelector('.preset-bar'));
  const nameField = /** @type {HTMLInputElement} */ (document.getElementById('preset-name'));
  const naming = () => bar.classList.contains('naming');
  const stopNaming = () => { bar.classList.remove('naming'); nameField.hidden = true; updatePresetSelection(); };
  const keepPreset = () => {
    const presets = activePresets();
    let n = 1;
    while (Object.prototype.hasOwnProperty.call(presets, t('gen.presetN', { n }))) n++;
    const name = nameField.value.trim() || t('gen.presetN', { n });
    presets[name] = presetSettings(activePresetSettings());
    saveActivePresets(presets);
    stopNaming();
    renderPresetList();
  };
  onTap(document.getElementById('preset-save'), () => {
    if (naming()) { keepPreset(); return; }
    if (currentPreset()) { updatePresetSelection(); return; }
    const presets = activePresets();
    let n = 1;
    while (Object.prototype.hasOwnProperty.call(presets, t('gen.presetN', { n }))) n++;
    setPresetMenu(false);
    bar.classList.add('naming');
    nameField.hidden = false;
    nameField.value = t('gen.presetN', { n });
    nameField.focus();
    nameField.select();
  });
  nameField.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); keepPreset(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopNaming(); }
  });
  document.addEventListener('pointerdown', e => {
    const target = /** @type {Element} */ (e.target);
    if (naming() && !target.closest?.('#preset-name, #preset-save')) stopNaming();
  });
}
