// The editor's panel and its menu screen (new map, saved maps); its buttons

// ---- Panels

import { GAME_CONFIG, getDefinition } from '../../content/configs/index.js';
import { closeSheet, escapeHtml, hidePlacing, iconHtml, showPlacing, toggleSheet } from '../../ui/index.js';
import { loadData, onTap, saveData, t } from '../../engine/platform/index.js';
import { game } from '../../engine/world/index.js';
import { setStartingWeather, timeOfPhase } from '../../domains/world/index.js';
import { renderEnvironmentPalette } from '../../ui/environment-palette.js';
import { initSegmentedOptions, refreshWorldPreviews, showMenuScreen, syncMenuGeneratorControls } from '../menu/index.js';
import { renderCustomMapList, setMapSource } from '../endless/index.js';
import { initMapManager } from './editor.maps.js';
import { EDITOR_TOOLS, clearEditorMap, editor, redoEditor, saveEditorMap, startEditor, undoEditor } from './editor.tools.js';

export function renderEditorPanel() {
  const tools = document.getElementById('editor-tools');
  tools.innerHTML = '';
  let chosen = '';
  const shown = EDITOR_TOOLS.filter(tl => tl.category === editor.category);
  const groupedBuildings = editor.category === 'buildings';
  const environment = editor.category === 'nature';
  tools.classList.toggle('sheet-groups', groupedBuildings || environment);
  const landmarks = new Set(['town_hall', 'outpost', 'ruin']);
  const groups = groupedBuildings
    ? [
      { title: t('editor.section.hallAndOutpost'), section: '', tools: shown.filter(tl => landmarks.has(tl.id)) },
      ...['defense', 'homes', 'economy'].map(group => ({
        title: t(`panel.${group}`),
        section: '',
        tools: shown.filter(tl => !landmarks.has(tl.id) && tl.building &&
          (getDefinition('buildings', tl.building).group || 'economy') === group)
      }))
    ].filter(group => group.tools.length)
    : [];
  if (environment) {
    chosen = renderEnvironmentPalette(tools, shown, editor.tool, 'tool', tool => {
      editor.tool = tool.id;
      if (tool.category) editor.toolByCategory[tool.category] = tool.id;
      renderEditorPanel();
    });
  } else {
    for (const group of groups) {
      const section = document.createElement('div');
      section.className = 'sheet-group panel-section';
      if (typeof section.style?.setProperty === 'function') section.style.setProperty('--n', String(group.tools.length));
      const heading = document.createElement('div');
      heading.className = 'panel-heading';
      heading.textContent = group.title;
      section.appendChild(heading);
      const grid = document.createElement('div');
      grid.className = 'tile-grid';
      for (const tool of group.tools) {
        const button = document.createElement('button');
        button.className = 'btn tile' + (editor.tool === tool.id ? ' active' : '');
        button.dataset.tool = tool.id;
        const label = tool.building ? getDefinition('buildings', tool.building).label : t(`editor.tool.${tool.id}`);
        button.innerHTML = `<span class="tile-name">${iconHtml(tool.icon)} <b>${escapeHtml(label)}</b></span>`;
        onTap(button, () => {
          editor.tool = tool.id;
          if (tool.category) editor.toolByCategory[tool.category] = tool.id;
          renderEditorPanel();
        });
        grid.appendChild(button);
        if (editor.tool === tool.id) chosen = /** @type {HTMLElement} */ (button.querySelector('.tile-name')).innerHTML;
      }
      section.appendChild(grid);
      tools.appendChild(section);
    }
  }
  document.querySelectorAll('[data-start-time]').forEach(b => b.classList.toggle('on', b.dataset.startTime === editor.startTime));
  document.querySelectorAll('[data-editor-weather]').forEach(b => b.classList.toggle('on', b.dataset.editorWeather === editor.weather));
  document.querySelectorAll('[data-hide-time-weather]').forEach(b =>
    b.classList.toggle('active', (b.dataset.hideTimeWeather === 'on') === editor.hideTimeAndWeather));
  document.getElementById('editor-erase').classList.toggle('active', editor.tool === 'erase');
  document.getElementById('editor-hand')?.classList.toggle('active', editor.tool === 'pan');
  const brushSize = /** @type {HTMLInputElement | null} */ (document.getElementById('editor-brush-size'));
  // (the Node tests' page has no style to set: only the value there)
  if (brushSize) { brushSize.value = String(editor.brush); if (typeof brushSize.style?.setProperty === 'function') brushSize.style.setProperty('--fill', `${((editor.brush - 1) / 4) * 100}%`); }
  const brushValue = document.getElementById('editor-brush-value');
  if (brushValue) brushValue.textContent = editor.brush === 1 ? '1' : `${editor.brush}×${editor.brush}`;
  document.getElementById('editor-top-size').textContent = `${game.COLS}×${game.ROWS}`;
  updateEditorTitle();
  if (editor.tool === 'erase') chosen = document.getElementById('editor-erase').innerHTML;
  if (editor.tool === 'pan') hidePlacing(); // (the hand: nothing to put down, no chip)
  else if (chosen) showPlacing(chosen);
  rememberEditorChoices();
}

// The top bar's middle: the map's name (as typed), or that it has none yet
export function updateEditorTitle() {
  const name = document.getElementById('editor-name').value.trim();
  document.getElementById('editor-map-label').textContent = name || t('editor.untitled');
}

export let editorNewSize = 192;
let editorUsesCustomSize = false;
let editorCampCount = 1;
let editorRuinCount = GAME_CONFIG.ruins.defaultCount;
const editorCustomSize = /** @type {HTMLElement} */ (document.getElementById('editor-map-custom'));
const editorMapCols = /** @type {HTMLInputElement} */ (document.getElementById('editor-map-cols'));
const editorMapRows = /** @type {HTMLInputElement} */ (document.getElementById('editor-map-rows'));
// (the tool to begin with: the hand, the map moved and nothing put down till something's picked)
const EDITOR_DEFAULTS = { size: 192, custom: false, cols: 192, rows: 192, enemyCampCount: 1, ruinCount: GAME_CONFIG.ruins.defaultCount,
  hallFaction: 'humans', startTime: 'morning', brush: 1, category: 'nature', tool: 'pan',
  toolByCategory: { nature: 'tree', buildings: 'town_hall' }, hideTimeAndWeather: true };
const rememberEditorChoices = () => saveData('editor-choices', {
  size: editorNewSize,
  custom: editorUsesCustomSize,
  cols: editorMapCols.value,
  rows: editorMapRows.value,
  enemyCampCount: editorCampCount,
  ruinCount: editorRuinCount,
  hallFaction: editor.hallFaction,
  startTime: editor.startTime,
  hideTimeAndWeather: editor.hideTimeAndWeather,
  brush: editor.brush,
  category: editor.category,
  tool: editor.tool,
  toolByCategory: { ...editor.toolByCategory }
});
const editorDimensions = () => {
  if (!editorUsesCustomSize) return { cols: editorNewSize, rows: editorNewSize };
  const dimension = input => {
    const value = Math.round(Number(input.value));
    return Number.isFinite(value) ? Math.max(96, Math.min(512, value)) : 192;
  };
  return { cols: dimension(editorMapCols), rows: dimension(editorMapRows) };
};
const editorCountChoice = (value, max, fallback) => Number.isInteger(Number(value))
  ? Math.max(0, Math.min(max, Number(value))) : fallback;

function syncEditorMarkerOptions() {
  const generate = loadData('editorGenerate', true) !== false;
  const shownCampCount = generate ? editorCampCount : 0;
  const shownRuinCount = generate ? editorRuinCount : 0;
  const campOptions = document.querySelectorAll('.editor-camp-count-option');
  campOptions.forEach(button => {
    button.classList.toggle('active', Number(button.dataset.editorEnemyCampCount) === shownCampCount);
    /** @type {HTMLButtonElement} */ (button).disabled = !generate;
  });
  const ruinOptions = document.querySelectorAll('.editor-ruin-count-option');
  ruinOptions.forEach(button => {
    button.classList.toggle('active', Number(button.dataset.editorRuinCount) === shownRuinCount);
    /** @type {HTMLButtonElement} */ (button).disabled = !generate;
  });
  document.getElementById('editor-camp-count').setAttribute('aria-disabled', String(!generate));
  document.getElementById('editor-ruin-count').setAttribute('aria-disabled', String(!generate));
  syncMenuGeneratorControls();
}

function renderEditorHallFaction() {
  const picker = document.getElementById('editor-hall-faction');
  picker.innerHTML = '';
  for (const faction of Object.values(GAME_CONFIG.factions).filter(item => item.ready)) {
    const button = document.createElement('button');
    button.className = `faction-option${editor.hallFaction === faction.id ? ' active' : ''}`;
    button.dataset.hallFaction = faction.id;
    button.textContent = faction.label;
    button.title = faction.label;
    onTap(button, () => {
      editor.hallFaction = faction.id;
      rememberEditorChoices();
      renderEditorHallFaction();
    });
    picker.appendChild(button);
  }
}

// What this file sets up as the game starts (called by app/boot.js)
// A new map in the editor, the land generated or bare, at the size chosen
/** @param {boolean} generate */
export function newEditorMap(generate) {
  startEditor({ ...editorDimensions(), generate, enemyCampCount: generate ? editorCampCount : 0, ruinCount: generate ? editorRuinCount : 0 });
}

export function initEditorPanel() {
  const saved = loadData('editor-choices', EDITOR_DEFAULTS);
  editorNewSize = [128, 192, 256].includes(Number(saved.size)) ? Number(saved.size) : EDITOR_DEFAULTS.size;
  editorUsesCustomSize = !!saved.custom;
  editorCampCount = editorCountChoice(saved.enemyCampCount, 3, EDITOR_DEFAULTS.enemyCampCount);
  editorRuinCount = editorCountChoice(saved.ruinCount, GAME_CONFIG.ruins.maxCount, EDITOR_DEFAULTS.ruinCount);
  editorMapCols.value = String(Math.max(96, Math.min(512, Number(saved.cols) || EDITOR_DEFAULTS.cols)));
  editorMapRows.value = String(Math.max(96, Math.min(512, Number(saved.rows) || EDITOR_DEFAULTS.rows)));
  const savedHallFaction = saved.hallFaction || saved.faction;
  editor.hallFaction = GAME_CONFIG.factions[savedHallFaction]?.ready ? savedHallFaction : EDITOR_DEFAULTS.hallFaction;
  editor.startTime = ['morning', 'day', 'evening', 'night'].includes(saved.startTime) ? saved.startTime : EDITOR_DEFAULTS.startTime;
  editor.hideTimeAndWeather = saved.hideTimeAndWeather !== false;
  game.editorHideTimeAndWeather = editor.hideTimeAndWeather;
  editor.brush = [1, 3, 5].includes(Number(saved.brush)) ? Number(saved.brush) : EDITOR_DEFAULTS.brush;
  editor.category = saved.category === 'terrain' ? 'nature'
    : ['nature', 'buildings'].includes(saved.category) ? saved.category : EDITOR_DEFAULTS.category;
  editor.tool = saved.tool === 'pan' || saved.tool === 'erase' || EDITOR_TOOLS.some(tool => tool.id === saved.tool) ? saved.tool : EDITOR_DEFAULTS.tool;
  editor.toolByCategory = { ...EDITOR_DEFAULTS.toolByCategory };
  for (const [savedCategory, toolId] of Object.entries(saved.toolByCategory || {})) {
    const tool = EDITOR_TOOLS.find(item => item.id === toolId);
    const category = savedCategory === 'terrain' && tool?.category === 'nature' ? 'nature' : savedCategory;
    if (tool?.category === category && !(savedCategory === 'terrain' && saved.toolByCategory.nature)) {
      editor.toolByCategory[category] = toolId;
    }
  }
  if (saved.category === 'terrain') {
    const legacyTerrainTool = EDITOR_TOOLS.find(tool => tool.id === saved.toolByCategory?.terrain && tool.category === 'nature');
    if (legacyTerrainTool) editor.toolByCategory.nature = legacyTerrainTool.id;
  }
  const savedTool = EDITOR_TOOLS.find(tool => tool.id === editor.tool);
  if (savedTool?.category) editor.toolByCategory[savedTool.category] = savedTool.id;
  renderEditorHallFaction();
  editorCustomSize.hidden = !editorUsesCustomSize;
  document.querySelectorAll('[data-editor-size]').forEach(button => button.classList.toggle('active',
    button.dataset.editorSize === (editorUsesCustomSize ? 'custom' : String(editorNewSize))));
  document.querySelectorAll('[data-editor-size]').forEach(button => onTap(button, () => {
    editorUsesCustomSize = button.dataset.editorSize === 'custom';
    if (!editorUsesCustomSize) editorNewSize = Number(button.dataset.editorSize);
    editorCustomSize.hidden = !editorUsesCustomSize;
    document.querySelectorAll('[data-editor-size]').forEach(b => b.classList.toggle('active', b === button));
    rememberEditorChoices();
    refreshWorldPreviews();
  }));
  const editorRuinCountContainer = document.getElementById('editor-ruin-count');
  editorRuinCountContainer.innerHTML = '';
  for (let count = 0; count <= GAME_CONFIG.ruins.maxCount; count++) {
    const button = document.createElement('button');
    button.className = `wave-option editor-ruin-count-option${count === editorRuinCount ? ' active' : ''}`;
    button.dataset.editorRuinCount = String(count);
    button.textContent = String(count);
    onTap(button, () => {
      editorRuinCount = count;
      syncEditorMarkerOptions();
      rememberEditorChoices();
      refreshWorldPreviews();
    });
    editorRuinCountContainer.appendChild(button);
  }
  initSegmentedOptions(editorRuinCountContainer);
  const editorCampCountOptions = document.querySelectorAll('.editor-camp-count-option');
  editorCampCountOptions.forEach(button => {
    onTap(button, () => {
      editorCampCount = Number(button.dataset.editorEnemyCampCount);
      syncEditorMarkerOptions();
      rememberEditorChoices();
      refreshWorldPreviews();
    });
  });
  syncEditorMarkerOptions();
  [editorMapCols, editorMapRows].forEach(input => input.addEventListener('change', () => {
    rememberEditorChoices();
    refreshWorldPreviews();
  }));
  document.getElementById('mode-editor').disabled = false;
  onTap(document.getElementById('mode-editor'), () => showMenuScreen('editor'));
  initMapManager({
    openEditor: map => startEditor({ map }),
    selectEndless: map => {
      game.customMap = map;
      setMapSource('custom');
      const choices = loadData('endlessChoices', {});
      choices.customMap = map.name;
      choices.mapSource = 'custom';
      saveData('endlessChoices', choices);
      showMenuScreen('endless');
    },
    selectedEndless: () => game.customMap?.name ?? null,
    changed: (oldName, newName, maps) => {
      if (oldName && game.customMap?.name === oldName) {
        game.customMap = newName ? maps[newName] : Object.values(maps)[0] || null;
        const choices = loadData('endlessChoices', {});
        choices.customMap = game.customMap?.name ?? null;
        if (!game.customMap) choices.mapSource = 'random';
        saveData('endlessChoices', choices);
        if (!game.customMap) setMapSource('random');
        else renderCustomMapList();
      }
    }
  });
  // a new map: one button, the land generated or not by the switch beside it (remembered)
  const markGenerate = () => document.querySelectorAll('[data-editor-generate]').forEach(b => b.classList.toggle('active', (/** @type {HTMLElement} */ (b).dataset.editorGenerate === 'on') === (loadData('editorGenerate', true) !== false)));
  markGenerate();
  document.querySelectorAll('[data-editor-generate]').forEach(b => onTap(/** @type {HTMLElement} */ (b), () => {
    saveData('editorGenerate', /** @type {HTMLElement} */ (b).dataset.editorGenerate === 'on');
    markGenerate();
    syncMenuGeneratorControls();
    syncEditorMarkerOptions();
    refreshWorldPreviews();
  }));
  onTap(/** @type {HTMLElement} */ (document.getElementById('editor-new')), () => newEditorMap(loadData('editorGenerate', true) !== false));
  onTap(document.getElementById('editor-save'), saveEditorMap);
  // the brush: a slider at the side, 1, 3 or 5 tiles across
  const brush = /** @type {HTMLInputElement} */ (document.getElementById('editor-brush-size'));
  brush.addEventListener('input', () => { editor.brush = Number(brush.value); rememberEditorChoices(); renderEditorPanel(); });
  // the hand: the map moved, nothing put down
  onTap(/** @type {HTMLElement} */ (document.getElementById('editor-hand')), () => { editor.tool = 'pan'; rememberEditorChoices(); closeSheet(); renderEditorPanel(); });
  // the dock: a category's sheet opens (again: closes); the eraser is picked at once
  document.querySelectorAll('[data-editor-category]').forEach(button => onTap(button, () => {
    const sameCategory = editor.category === button.dataset.editorCategory;
    editor.category = /** @type {string} */ (button.dataset.editorCategory);
    if (editor.tool !== 'erase') editor.tool = editor.toolByCategory[editor.category];
    rememberEditorChoices();
    renderEditorPanel();
    toggleSheet('editor', editor.category);
  }));
  onTap(document.getElementById('editor-erase'), () => { editor.tool = 'erase'; rememberEditorChoices(); closeSheet(); renderEditorPanel(); });
  document.getElementById('editor-name').addEventListener('input', updateEditorTitle);
  // (#255) undo, redo, play the map; clear it
  onTap(document.getElementById('editor-undo'), undoEditor);
  onTap(document.getElementById('editor-redo'), redoEditor);
  onTap(document.getElementById('editor-clear'), clearEditorMap);
  document.querySelectorAll('[data-start-time]').forEach(b => onTap(b, () => {
    editor.startTime = /** @type {string} */ (b.dataset.startTime);
    game.dayTime = timeOfPhase(editor.startTime);
    rememberEditorChoices();
    renderEditorPanel();
  })); // (#257)
  document.querySelectorAll('[data-editor-weather]').forEach(b => onTap(b, () => {
    editor.weather = /** @type {string} */ (b.dataset.editorWeather);
    setStartingWeather(editor.weather);
    rememberEditorChoices();
    renderEditorPanel();
  }));
  document.querySelectorAll('[data-hide-time-weather]').forEach(button => onTap(button, () => {
    editor.hideTimeAndWeather = button.dataset.hideTimeWeather === 'on';
    game.editorHideTimeAndWeather = editor.hideTimeAndWeather;
    rememberEditorChoices();
    renderEditorPanel();
  }));
}
