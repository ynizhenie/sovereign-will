// What the device remembers between visits (localStorage), each thing under 'sovereign-will-<name>':
// settings as plain strings, data (saves, maps, presets, the sides) as JSON. A device that can't remember
// (private mode, storage full) just doesn't: loading gives the fallback, saving says false.

const key = name => `sovereign-will-${name}`;
let cachedHealthBarStyle;

/** @typedef {'settings' | 'generator' | 'editor' | 'battles' | 'plague' | 'endless'} PreferenceGroup */
/** @typedef {{ player?: { faction: string, color: string }, enemy?: { faction: string, color: string }, battle?: { green: string, red: string }, [key: string]: unknown }} SavedFactionPreferences */
const RESET_GROUPS = {
  settings: ['language', 'autosave', 'uiScale', 'screenOrientation', 'fps', 'animationFps', 'vsync', 'gl',
    'showFps', 'perfMonitor', 'shadows', 'sound', 'music', 'soundVolume', 'musicVolume', 'musicOff', 'fpsDetail', 'dev',
    'healthBarStyle'],
  generator: ['worldSeed', 'generator-settings'],
  editor: ['editor-choices', 'editorGenerate'],
  battles: ['battle-choices'],
  plague: ['plagueChoices', 'plague-map-generator'],
  endless: ['endlessChoices', 'endlessMore']
};

export function loadSetting(name, fallback) {
  if (name === 'healthBarStyle' && cachedHealthBarStyle !== undefined) return cachedHealthBarStyle;
  try {
    const value = localStorage.getItem(key(name)) || fallback;
    if (name === 'healthBarStyle') cachedHealthBarStyle = value;
    return value;
  } catch (e) {
    if (name === 'healthBarStyle') cachedHealthBarStyle = fallback;
    return fallback;
  }
}

// The developers' settings (WebGL, the performance monitor) shown: the page opened with ?dev, or the setting 'dev' on
export const DEV_SETTINGS = (typeof location !== 'undefined' && /[?&]dev\b/.test(location.search || '')) || loadSetting('dev', 'off') === 'on';

export function saveSetting(name, value) {
  if (name === 'healthBarStyle') cachedHealthBarStyle = value;
  try { localStorage.setItem(key(name), value); return true; } catch (e) { return false; }
}

export function loadData(name, fallback) {
  try { return JSON.parse(localStorage.getItem(key(name)) ?? 'null') ?? fallback; } catch (e) { return fallback; }
}

export function saveData(name, value) {
  try { localStorage.setItem(key(name), JSON.stringify(value)); return true; } catch (e) { return false; }
}

/** @param {PreferenceGroup[]} groups */
export function resetPreferences(groups) {
  const selected = new Set(groups);
  if (!selected.size || [...selected].some(group => !Object.hasOwn(RESET_GROUPS, group))) return false;
  try {
    for (const group of selected) {
      for (const name of RESET_GROUPS[group]) localStorage.removeItem(key(name));
    }
    if (selected.has('endless') || selected.has('battles')) {
      /** @type {SavedFactionPreferences} */
      let factions = {};
      try {
        const saved = JSON.parse(localStorage.getItem(key('factions')) || '{}');
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) factions = saved;
      } catch (error) {
        console.error('Could not read saved faction preferences while resetting settings.', error);
      }
      if (selected.has('endless')) {
        factions.player = { faction: 'humans', color: '#e9c46a' };
        factions.enemy = { faction: 'humans', color: '#c0392b' };
      }
      if (selected.has('battles')) factions.battle = { green: '#2ecc71', red: '#c0392b' };
      localStorage.setItem(key('factions'), JSON.stringify(factions));
    }
    return true;
  } catch (error) {
    console.error('Could not reset saved preferences.', error);
    return false;
  }
}
