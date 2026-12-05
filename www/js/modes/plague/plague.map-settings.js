import { loadData, saveData } from '../../engine/platform/index.js';

export const PLAGUE_MAP_DEFAULTS = {
  biomes: { lakes: 0.01, desert: 0.15, savanna: 0.2, forest: 0.05, grassland: 0.59 },
  lakes: { min: 1, max: 2 },
  lakeWidth: { min: 3, max: 9 },
  lakeHeight: { min: 3, max: 9 },
  lakeMinDistance: { min: 1, max: 3 },
  deserts: { min: 0, max: 2 },
  desertRadiusX: { min: 3, max: 5 },
  desertRadiusY: { min: 2, max: 4 },
  savannas: { min: 0, max: 3 },
  savannaRadiusX: { min: 3, max: 5 },
  savannaRadiusY: { min: 2, max: 4 },
  forests: { min: 1, max: 2 },
  forestTrees: { min: 3, max: 5 },
  trees: { min: 3, max: 6 },
  palms: { min: 1, max: 3 },
  boulders: { min: 8, max: 12 },
  boulderPiles: { min: 1, max: 2 },
  rockClusters: { min: 1, max: 8 },
  grass: { min: 10, max: 16 }
};

/** @type {[string, string[]][]} */
export const PLAGUE_MAP_GROUPS = [
  ['water', ['lakes', 'lakeWidth', 'lakeHeight', 'lakeMinDistance']],
  ['desert', ['deserts', 'desertRadiusX', 'desertRadiusY']],
  ['savanna', ['savannas', 'savannaRadiusX', 'savannaRadiusY']],
  ['nature', ['forests', 'forestTrees', 'trees', 'palms', 'boulders', 'boulderPiles', 'rockClusters', 'grass']]
];

export const PLAGUE_MAP_LIMITS = {
  lakes: 20, lakeWidth: 40, lakeHeight: 40, lakeMinDistance: 40,
  deserts: 20, desertRadiusX: 40, desertRadiusY: 40,
  savannas: 20, savannaRadiusX: 40, savannaRadiusY: 40,
  forests: 30, forestTrees: 40, trees: 100, palms: 100, boulders: 100,
  boulderPiles: 30, rockClusters: 40, grass: 200
};

const LEGACY_DEFAULT_BIOMES = { lakes: 0.03, desert: 0.15, savanna: 0.2, forest: 0.05, grassland: 0.57 };
const LEGACY_DEFAULT_RANGES = {
  desertRadiusX: { min: 5, max: 12 },
  desertRadiusY: { min: 5, max: 12 },
  savannaRadiusX: { min: 4, max: 14 },
  savannaRadiusY: { min: 4, max: 14 }
};

function cleanValue(value, fallback, maximum) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(maximum, Math.max(0, Math.floor(number))) : fallback;
}

function isRange(value, range) {
  return value && Number(value.min) === range.min && Number(value.max) === range.max;
}

function normalizeSettings(saved) {
  const settings = JSON.parse(JSON.stringify(PLAGUE_MAP_DEFAULTS));
  if (!saved || typeof saved !== 'object') return settings;
  for (const [key, fallback] of Object.entries(PLAGUE_MAP_DEFAULTS)) {
    if (key === 'biomes') continue;
    if (typeof fallback === 'number' || typeof fallback === 'boolean') continue;
    const value = saved[key];
    if (!value || typeof value !== 'object') continue;
    if (LEGACY_DEFAULT_RANGES[key] && isRange(value, LEGACY_DEFAULT_RANGES[key])) continue;
    const maximum = PLAGUE_MAP_LIMITS[key] || 200;
    const min = cleanValue(value.min, fallback.min, maximum);
    const max = cleanValue(value.max, fallback.max, maximum);
    settings[key] = { min: Math.min(min, max), max: Math.max(min, max) };
  }
  if (saved.biomes && typeof saved.biomes === 'object') {
    const isLegacyDefaults = Object.entries(LEGACY_DEFAULT_BIOMES).every(([key, value]) => Number(saved.biomes[key]) === value);
    if (isLegacyDefaults) {
      settings.biomes = { ...PLAGUE_MAP_DEFAULTS.biomes };
      return settings;
    }
    const values = Object.fromEntries(Object.keys(settings.biomes).map(key => {
      const value = Number(saved.biomes[key]);
      return [key, Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : settings.biomes[key]];
    }));
    const total = Object.values(values).reduce((sum, value) => sum + value, 0);
    if (total > 0) settings.biomes = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value / total]));
  }
  return settings;
}

export function getPlagueMapSettings() {
  return normalizeSettings(loadData('plague-map-generator', null));
}

export function savePlagueMapSettings(settings) {
  const normalized = normalizeSettings(settings);
  if (!saveData('plague-map-generator', normalized)) throw new Error('Could not save Plague map generator settings');
  return normalized;
}
