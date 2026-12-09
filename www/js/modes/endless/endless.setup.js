// The Endless menu before a game: wave interval, map (random or saved, its size), difficulty, factions and
// colours, the seed, and Play

import { openTab, runLoading, showNotification } from '../../ui/index.js';
import { GAME_CONFIG } from '../../content/configs/index.js';
import { loadData, loadSetting, onTap, saveData, saveSetting, t } from '../../engine/platform/index.js';
import { applySeedFromUI, createDefaultSeed, game } from '../../engine/world/index.js';
import { loadSides, setSideColor, setSideFaction, sides } from '../../domains/factions/index.js';
import { resetGameSteps } from '../../app/index.js';
import { mainMenu, refreshWorldPreviews, renderSavedMapPreview, syncMenuGeneratorControls } from '../menu/index.js';
import { loadSavedMaps } from '../editor/index.js';
import { placeRuinsAt } from '../../domains/world/index.js';
import { createEnemyCamps } from './endless.raid.js';
import { clearActiveSave, selectActiveSaveForSeed } from './endless.saves.js';

export const playButton = document.getElementById('play-button');

export const waveOptions = document.querySelectorAll('[data-wave-interval]');

export const waveCustom = /** @type {HTMLInputElement} */ (document.getElementById('wave-custom'));
const dayLengthOptions = document.querySelectorAll('[data-day-length]');
const dayLengthCustom = /** @type {HTMLInputElement} */ (document.getElementById('day-length-custom'));
const DEFAULT_DAY_LENGTH_MINUTES = (GAME_CONFIG.daytime.morning + GAME_CONFIG.daytime.day +
  GAME_CONFIG.daytime.evening + GAME_CONFIG.daytime.night) / 60;

export const mapOptions = document.querySelectorAll('.map-option');

export const mapCustom = /** @type {HTMLElement} */ (document.querySelector('.map-custom'));

export const clampInput = (input, fallback) => {
    const value = Math.round(Number(input.value));
    return Number.isFinite(value) ? Math.max(Number(input.min), Math.min(Number(input.max), value)) : fallback;
};

// wave interval: a preset, or "custom" with its own number of seconds
// (its own in minutes, as the presets are shown: kept in the game as seconds)
export const applyCustomWave = () => {
  const minutes = Number(waveCustom.value);
  game.waveInterval = Number.isFinite(minutes) && minutes > 0 ? Math.round(Math.max(Number(waveCustom.min), Math.min(Number(waveCustom.max), minutes)) * 60) : 300;
  waveCustom.value = String(game.waveInterval / 60);
  game.waveTimer = game.waveInterval;
};

function applyCustomDayLength() {
  const value = Number(dayLengthCustom.value);
  const minutes = Number.isFinite(value) && value > 0
    ? Math.max(Number(dayLengthCustom.min), Math.min(Number(dayLengthCustom.max), value))
    : DEFAULT_DAY_LENGTH_MINUTES;
  dayLengthCustom.value = String(minutes);
  game.daytimeScale = minutes / DEFAULT_DAY_LENGTH_MINUTES;
}

// map size in tiles: a preset square, or "custom" width x height (used by the next resetGame)
export const mapColsInput = document.getElementById('map-cols'), mapRowsInput = document.getElementById('map-rows');

export const applyCustomMap = () => { game.mapSettings = { cols: clampInput(mapColsInput, 192), rows: clampInput(mapRowsInput, 192) }; };

// difficulty (Endless)
export const difficultyOptions = document.querySelectorAll('#difficulty-options .difficulty-option');
const enemyCampCountOptions = document.querySelectorAll('.camp-count-option');
const ruinCountContainer = document.getElementById('ruin-count');
const ruinCountOptions = () => ruinCountContainer.querySelectorAll('.ruin-count-option');
const fogEnabledOptions = document.querySelectorAll('.fog-option');
const traderOptions = document.querySelectorAll('.trader-option');
const weatherOptions = document.querySelectorAll('.weather-option');

let starting = false;
export const startGame = async (e) => {
    if (e) e.preventDefault();
    if (starting) return; // (a second tap while the world is made)
    starting = true;
    try {
      const usingCustomMap = mapSource === 'custom' && !!game.customMap;
      clearActiveSave();
      const selectedCards = /** @type {HTMLElement | null} */ (document.querySelector('.cards-option.active'));
      game.cardMode = selectedCards?.dataset.cards === 'on';
      const selectedTrader = /** @type {HTMLElement | null} */ (document.querySelector('.trader-option.active'));
      game.traderEnabled = selectedTrader?.dataset.traderEnabled !== 'false';
      const selectedWeather = /** @type {HTMLElement | null} */ (document.querySelector('.weather-option.active'));
      game.weatherEnabled = selectedWeather?.dataset.weatherEnabled !== 'false';
      const selectedWave = /** @type {HTMLElement | null} */ (document.querySelector('[data-wave-interval].active'));
      if (selectedWave) {
        const custom = selectedWave.dataset.waveInterval === 'custom';
        waveCustom.hidden = !custom;
        if (custom) applyCustomWave();
        else { game.waveInterval = Number(selectedWave.dataset.waveInterval); game.waveTimer = game.waveInterval; }
      }
      const selectedDifficulty = /** @type {HTMLElement | null} */ (document.querySelector('.difficulty-option.active'));
      if (selectedDifficulty) game.gameDifficulty = /** @type {string} */ (selectedDifficulty.dataset.difficulty);
      applySeedFromUI();
      selectActiveSaveForSeed(game.worldSeed.value);
      // (#299) the size picked in the menu (its default one too, never tapped)
      const picked = /** @type {HTMLElement | null} */ (document.querySelector('.map-option.active'));
      if (picked) { if (picked.dataset.mapSize === 'custom') applyCustomMap(); else game.mapSettings = { cols: Number(picked.dataset.mapSize), rows: Number(picked.dataset.mapSize) }; }
      const selectedRuinCount = /** @type {HTMLElement | null} */ (document.querySelector('.ruin-count-option.active'));
      if (!usingCustomMap) {
        game.ruinCount = Math.max(0, Math.min(GAME_CONFIG.ruins.maxCount, Number(selectedRuinCount?.dataset.ruinCount ?? GAME_CONFIG.ruins.defaultCount)));
      }
      await runLoading('loading.world', resetGameSteps(), () => {
        const selectedCampCount = /** @type {HTMLElement | null} */ (document.querySelector('.camp-count-option.active'));
        if (!usingCustomMap) game.enemyCampCount = Math.max(0, Math.min(3, Number(selectedCampCount?.dataset.enemyCampCount ?? 1)));
        if (game.customMap && game.editorRuins.length) placeRuinsAt(game.editorRuins);
        const selectedFog = /** @type {HTMLElement | null} */ (document.querySelector('.fog-option.active'));
        game.fogEnabled = selectedFog?.dataset.fogEnabled !== 'false';
        createEnemyCamps(game.enemyCampCount);
        openTab('tab-build'); // a new game starts on the Building tab, its sheet closed
        game.gameStarted = true;
        mainMenu.style.display = 'none';
      }); // (#326) finish preparing the world before the loading screen goes away
    } finally { starting = false; }
};

// Endless: random (generated) map, or one of the saved maps
export let mapSource = 'random';

function updateMapCountOptions() {
  const map = mapSource === 'custom' ? game.customMap : null;
  const campCount = map ? Math.min(3, map.outposts?.length || 0) : game.enemyCampCount ?? 1;
  const ruinCount = map ? Math.min(GAME_CONFIG.ruins.maxCount, map.ruins?.length || 0) : game.ruinCount ?? GAME_CONFIG.ruins.defaultCount;
  enemyCampCountOptions.forEach(button => {
    button.disabled = !!map;
    button.classList.toggle('active', Number(button.dataset.enemyCampCount) === campCount);
  });
  ruinCountOptions().forEach(button => {
    button.disabled = !!map;
    button.classList.toggle('active', Number(button.dataset.ruinCount) === ruinCount);
  });
}

export function renderCustomMapList() {
  const maps = loadSavedMaps();
  const savedName = loadData('endlessChoices', {}).customMap;
  // the chosen map may have been deleted or changed in the editor since
  if (game.customMap) game.customMap = maps[game.customMap.name] || null;
  if (mapSource === 'custom' && !game.customMap) game.customMap = maps[savedName] || Object.values(maps)[0] || null;
  renderFactionPicker();
  const mapsButton = document.getElementById('endless-open-maps');
  const selectedName = mapSource === 'custom' ? game.customMap?.name : null;
  if (selectedName) {
    mapsButton.removeAttribute('data-i18n');
    mapsButton.textContent = selectedName;
    mapsButton.title = selectedName;
  } else {
    mapsButton.dataset.i18n = 'editor.savedMaps';
    mapsButton.textContent = t('editor.savedMaps');
    mapsButton.removeAttribute('title');
  }
  const randomPreview = /** @type {HTMLCanvasElement | null} */ (document.getElementById('endless-world-preview'));
  const customPreview = /** @type {HTMLCanvasElement | null} */ (document.getElementById('endless-custom-map-preview'));
  if (!randomPreview || !customPreview) throw new Error('The Endless map previews are missing');
  const selectedMap = mapSource === 'custom' ? game.customMap : null;
  randomPreview.hidden = !!selectedMap;
  customPreview.hidden = !selectedMap;
  if (selectedMap) renderSavedMapPreview(customPreview, selectedMap);
  else refreshWorldPreviews();
  updateMapCountOptions();
  syncMenuGeneratorControls();
}

export function setMapSource(source) {
  mapSource = source;
  document.querySelectorAll('[data-map-source]').forEach(b => b.classList.toggle('active', b.dataset.mapSource === source));
  document.getElementById('main-menu').classList.toggle('custom-map', source === 'custom');
  if (source === 'random') game.customMap = null;
  renderCustomMapList();
}

// The Endless menu's faction rows: a button per faction (the unready ones say "soon") and the colours
export function renderFactionPicker() {
  for (const side of ['player', 'enemy']) {
    const row = document.getElementById(`faction-${side}`);
    row.innerHTML = '';
    for (const faction of Object.values(GAME_CONFIG.factions)) {
      const button = document.createElement('button');
      button.className = 'faction-option' + (sides[side].faction === faction.id ? ' active' : '');
      button.dataset.faction = faction.id;
      button.disabled = !faction.ready;
      button.textContent = faction.ready ? faction.label : `${faction.label} · ${t('menu.soon')}`;
      onTap(button, () => setSideFaction(side, faction.id));
      row.appendChild(button);
    }
    const colors = document.getElementById(`colors-${side}`);
    colors.innerHTML = '';
    // (the side's colour a single circle beside its factions; its others drop from it)
    const current = /** @type {HTMLElement | null} */ (document.querySelector(`[data-color-pick="${side}"]`));
    if (current) current.style.background = sides[side].color;
    const other = side === 'player' ? sides.enemy.color : sides.player.color;
    for (const color of GAME_CONFIG.factionColors) {
      const swatch = document.createElement('button');
      swatch.className = 'color-swatch' + (sides[side].color === color ? ' active' : '');
      swatch.style.background = color;
      swatch.dataset.color = color;
      swatch.disabled = color === other;
      swatch.setAttribute('aria-label', color);
      onTap(swatch, () => { setSideColor(side, color); closeColorPops(); });
      colors.appendChild(swatch);
    }
  }
}

function closeColorPops() {
  document.querySelectorAll('.color-pop').forEach(pop => { /** @type {HTMLElement} */ (pop).hidden = true; });
}

// What this file sets up as the game starts (called by app/boot.js)
export function initEndlessSetup() {
  ruinCountContainer.innerHTML = '';
  for (let count = 0; count <= GAME_CONFIG.ruins.maxCount; count++) {
    const button = document.createElement('button');
    button.className = `wave-option ruin-count-option${count === game.ruinCount ? ' active' : ''}`;
    button.dataset.ruinCount = String(count);
    button.textContent = String(count);
    onTap(button, () => {
      game.ruinCount = count;
      ruinCountOptions().forEach(option => option.classList.toggle('active', option === button));
    });
    ruinCountContainer.appendChild(button);
  }
  // a side's colour circle: its others drop from it; a tap anywhere else puts them away
  document.querySelectorAll('[data-color-pick]').forEach(button => onTap(/** @type {HTMLElement} */ (button), () => {
    const pop = /** @type {HTMLElement} */ (document.getElementById(`colors-${/** @type {HTMLElement} */ (button).dataset.colorPick}`));
    const open = pop.hidden;
    closeColorPops();
    pop.hidden = !open;
  }));
  document.addEventListener('pointerdown', e => {
    if (!/** @type {Element} */ (e.target).closest?.('.color-pick')) closeColorPops();
  });
  // More (the rest of the settings): left open or shut as it was last
  const more = /** @type {HTMLDetailsElement | null} */ (document.querySelector('.endless-more'));
  if (more) {
    more.open = loadSetting('endlessMore', 'shut') === 'open';
    more.addEventListener('toggle', () => saveSetting('endlessMore', more.open ? 'open' : 'shut'));
  }
  waveOptions.forEach(button => {
      const selectWave = () => {
          const custom = button.dataset.waveInterval === 'custom';
          waveCustom.hidden = !custom;
          if (custom) applyCustomWave();
          else { game.waveInterval = Number(button.dataset.waveInterval); game.waveTimer = game.waveInterval; }

          waveOptions.forEach(btn => {
              btn.classList.remove('active');
          });

          button.classList.add('active');
      };

      onTap(button, selectWave); // (a scroll over it doesn't press it, #232)
  });
  waveCustom.addEventListener('change', applyCustomWave);
  dayLengthOptions.forEach(button => onTap(button, () => {
    const custom = button.dataset.dayLength === 'custom';
    dayLengthCustom.hidden = !custom;
    if (custom) applyCustomDayLength();
    else game.daytimeScale = Number(button.dataset.dayLength) / DEFAULT_DAY_LENGTH_MINUTES;
    dayLengthOptions.forEach(option => option.classList.toggle('active', option === button));
  }));
  dayLengthCustom.addEventListener('change', () => {
    if (document.querySelector('[data-day-length].active')?.dataset.dayLength === 'custom') applyCustomDayLength();
  });
  enemyCampCountOptions.forEach(button => onTap(button, () => {
    game.enemyCampCount = Number(button.dataset.enemyCampCount);
    enemyCampCountOptions.forEach(option => option.classList.toggle('active', option === button));
  }));
  fogEnabledOptions.forEach(button => onTap(button, () => {
    game.fogEnabled = button.dataset.fogEnabled !== 'false';
    fogEnabledOptions.forEach(option => option.classList.toggle('active', option === button));
  }));
  traderOptions.forEach(button => onTap(button, () => {
    game.traderEnabled = button.dataset.traderEnabled !== 'false';
    traderOptions.forEach(option => option.classList.toggle('active', option === button));
  }));
  weatherOptions.forEach(button => onTap(button, () => {
    game.weatherEnabled = button.dataset.weatherEnabled !== 'false';
    weatherOptions.forEach(option => option.classList.toggle('active', option === button));
  }));
  mapOptions.forEach(button => {
      onTap(button, () => {
          const custom = button.dataset.mapSize === 'custom';
          mapCustom.hidden = !custom;
          if (custom) applyCustomMap();
          else { const size = Number(button.dataset.mapSize); game.mapSettings = { cols: size, rows: size }; }
          mapOptions.forEach(btn => btn.classList.remove('active'));
          button.classList.add('active');
          refreshWorldPreviews();
      });
  });
  [mapColsInput, mapRowsInput].forEach(input => input.addEventListener('change', () => {
    applyCustomMap();
    refreshWorldPreviews();
  }));
  difficultyOptions.forEach(button => onTap(button, () => {
    game.gameDifficulty = /** @type {string} */ (button.dataset.difficulty);
    difficultyOptions.forEach(b => b.classList.toggle('active', b === button));
  }));
  onTap(playButton, startGame);
  // the small button next to the seed: a new random seed
  onTap(document.getElementById('seed-reroll'), () => {
    const seed = document.getElementById('seed-input');
    seed.value = createDefaultSeed();
    seed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  onTap(document.getElementById('seed-copy'), async () => {
    const seed = document.getElementById('seed-input').value;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(seed);
      else {
        const area = document.createElement('textarea');
        area.value = seed;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        let copied;
        try {
          area.select();
          copied = document.execCommand('copy');
        } finally {
          area.remove();
        }
        if (!copied) throw new Error('Clipboard copy was rejected');
      }
      showNotification(t('menu.seedCopied', { seed }), false);
    } catch (error) {
      console.error('Could not copy world seed', error);
      showNotification(t('menu.seedCopyFailed'), true);
    }
  });
  document.querySelectorAll('[data-map-source]').forEach(button => onTap(button, () => setMapSource(button.dataset.mapSource)));
  onTap(document.getElementById('mode-endless'), renderCustomMapList); // maps may have changed in the editor
  loadSides();
  renderFactionPicker();
  onTap(document.getElementById('mode-endless'), renderFactionPicker); // in the current language
}

// (#326) What's picked on the Endless screen kept from one visit to the next: the difficulty, cards, wave interval,
// day length, map size and source, and custom numbers (sides, factions and colours are kept by factions/). Put back as
// if tapped, once every screen's buttons are set up (app/boot.js)
const CHOICES = ['difficulty', 'cards', 'waveInterval', 'dayLength', 'mapSize', 'enemyCampCount', 'ruinCount', 'mapSource', 'fogEnabled', 'traderEnabled', 'weatherEnabled'];
const attrOf = name => `data-${name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`;
export function restoreEndlessChoices() {
  const screen = document.querySelector('[data-screen="endless"]');
  if (!screen) return;
  const saved = loadData('endlessChoices', null);
  if (saved) {
    // (one saved before was in seconds)
    if (saved.waveCustom) waveCustom.value = String(Number(saved.waveCustom) > 60 ? Number(saved.waveCustom) / 60 : saved.waveCustom);
    if (saved.dayLengthCustom) dayLengthCustom.value = saved.dayLengthCustom;
    if (saved.mapCols) mapColsInput.value = saved.mapCols;
    if (saved.mapRows) mapRowsInput.value = saved.mapRows;
    for (const name of CHOICES) {
      const button = saved[name] && /** @type {HTMLElement | null} */ (screen.querySelector(`[${attrOf(name)}="${saved[name]}"]`));
      if (button && !button.classList.contains('active')) button.click();
    }
  }
  const remember = () => {
    const choices = loadData('endlessChoices', {});
    /** @type {Record<string, string | boolean | null>} */
    const out = {
      waveCustom: waveCustom.value, dayLengthCustom: dayLengthCustom.value,
      mapCols: mapColsInput.value, mapRows: mapRowsInput.value,
      customMap: game.customMap?.name ?? (mapSource === 'random' ? choices.customMap ?? null : null)
    };
    for (const name of CHOICES) {
      if (mapSource === 'custom' && name === 'enemyCampCount') { out[name] = String(game.enemyCampCount); continue; }
      if (mapSource === 'custom' && name === 'ruinCount') { out[name] = String(game.ruinCount); continue; }
      const active = screen.querySelector(`.active[${attrOf(name)}]`);
      if (active) out[name] = /** @type {string} */ (active.getAttribute(attrOf(name)));
    }
    saveData('endlessChoices', out);
  };
  screen.addEventListener('click', remember);
  // (#420) on a phone a tap is the button's touchend, which stops the click (engine/platform/dom.js onTap): none of what
  // was picked there was kept (a custom map came back after choosing a random one and starting the game again)
  screen.addEventListener('touchend', remember);
  screen.addEventListener('change', remember);
}
