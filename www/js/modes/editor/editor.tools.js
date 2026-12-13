// Map editor: make a map by hand, tile by tile, save it on the device, and play it in Endless
// ("Custom map" there, see renderCustomMapList). A new map starts empty or from the generator (the
// editor screen's own seed, and the generator's settings, its gear); a saved one can be opened again and changed.
//
// In the editor the world is the ordinary game world with the clock stopped: a tool puts its thing on
// the tapped tile (the brush can cover 3×3), replacing what was there; on a tile that already has that
// thing it clears it instead. Saved maps are plain data (serializeMap), keyed by name in localStorage;
// loadCustomMap() builds the world from one.

import { GAME_CONFIG } from '../../content/configs/index.js';
import { camera, clampCamera, setZoom, t } from '../../engine/platform/index.js';
import { TILE_SIZE, applySeedFromUI, ensureWaterBorder, game, getGridPos, isBorderZone, resetTileIndex, townHall } from '../../engine/world/index.js';
import { isTileOccupied } from '../../domains/economy/building/index.js';
import { isDesertTile, isWaterReachable, placeBeaches, placeEditorRuins, setStartingWeather, timeOfPhase } from '../../domains/world/index.js';
import { closeOverlays, runLoading, showNotification } from '../../ui/index.js';
import { addMapResource, getMapResourceDef } from '../../domains/economy/gathering/index.js';
import { makeAppleTree, makePalmTree } from '../../domains/economy/farming/index.js';
import { exitToMainMenu, resetGameSteps } from '../../app/index.js';
import { invalidateAllPaths } from '../../engine/movement/index.js';
import { showMenuScreen } from '../menu/index.js';
import { placeEditorOutposts, setMapSource, startGame } from '../endless/index.js';
import { loadSavedMaps, makeBuilt, placeBoar, serializeMap, storeSavedMaps } from './editor.maps.js';
import { renderEditorPanel } from './editor.panel.js';

// What can be put on a tile, by palette category (the eraser has its own button), in sections (#255: ore
// with the ground). kind: a GAME_CONFIG.mapResources entry; building: a GAME_CONFIG.buildings one.
export const EDITOR_CATEGORIES = ['nature', 'buildings'];
/** @type {{ id: string, icon: string, category?: string, section?: string, kind?: string, building?: string, list?: string, spawner?: string }[]} */
export const EDITOR_TOOLS = [
  { id: 'erase', icon: 'eraser' },
  { id: 'water', icon: 'water', category: 'nature', section: 'ground' },
  { id: 'rock', icon: 'rock', category: 'nature', section: 'ground' },
  { id: 'grass_ground', icon: 'grass_ground', category: 'nature', section: 'ground' },
  { id: 'sand', icon: 'sand', category: 'nature', section: 'ground' },
  { id: 'savanna', icon: 'savanna', category: 'nature', section: 'ground' },
  { id: 'tree', icon: 'tree', kind: 'tree', category: 'nature', section: 'objects' },
  { id: 'apple_tree', icon: 'apple_tree', kind: 'tree', category: 'nature', section: 'objects' },
  { id: 'cactus', icon: 'cactus', kind: 'cactus', category: 'nature', section: 'objects' },
  { id: 'boulder', icon: 'boulder', kind: 'boulder', category: 'nature', section: 'objects' },
  { id: 'grass', icon: 'grass', kind: 'grass', category: 'nature', section: 'objects' },
  { id: 'berry_bush', icon: 'berry_bush', kind: 'berry_bush', category: 'nature', section: 'objects' },
  { id: 'stick', icon: 'stick', kind: 'stick', category: 'nature', section: 'objects' },
  { id: 'pebble', icon: 'pebble', kind: 'pebble', category: 'nature', section: 'objects' },
  { id: 'raft_wreck', icon: 'raft', kind: 'raft_wreck', category: 'nature', section: 'objects' },
  { id: 'boar', icon: 'boar', category: 'nature', section: 'objects' },
  { id: 'iron_ore', icon: 'iron_ore', kind: 'iron_ore', category: 'nature', section: 'ore' },
  { id: 'coal_ore', icon: 'coal_ore', kind: 'coal_ore', category: 'nature', section: 'ore' },
  { id: 'iron_spawner', icon: 'iron_spawner', spawner: 'iron', category: 'nature', section: 'ore' },
  { id: 'coal_spawner', icon: 'coal_spawner', spawner: 'coal', category: 'nature', section: 'ore' },
  { id: 'town_hall', icon: 'hall', category: 'buildings', section: 'hall' },
  { id: 'outpost', icon: 'enemyTent', category: 'buildings', section: 'outposts' },
  { id: 'ruin', icon: 'ruin_chest', category: 'buildings', section: 'outposts' },
  // buildings, except crops (those are planted in farm zones)
  ...Object.values(GAME_CONFIG.buildings)
    .filter(b => !Object.values(GAME_CONFIG.farming.crops).includes(b.id))
    .map(b => ({ id: b.id, icon: b.icon, building: b.id, category: 'buildings', section: b.tab || b.group || 'economy' }))
];

export const editor = {
  tool: 'tree',
  category: 'nature',
  brush: 1,     // 1, 3 or 5: a 3×3 (5×5) brush covers the tapped tile and the ones round it
  hallFaction: 'humans',
  startTime: 'morning', // the time of day an Endless game on it starts at (#257): morning, day, evening, night
  weather: 'clear',
  hideTimeAndWeather: true,
  name: '',     // the name it was opened or last saved as
};

// ---- Editing

export const tileKey = (x, y) => `${x},${y}`;

// Take away tile contents while keeping the ground beneath them.
export function clearEditorTile(x, y) {
  const here = o => Math.abs(o.x - x) < TILE_SIZE / 2 && Math.abs(o.y - y) < TILE_SIZE / 2;
  for (const list of ['trees', 'cacti', 'boulders', 'grassList', 'berryBushes', 'sticks', 'pebbles', 'ironOres', 'coalOres',
    'raftWrecks', 'naturalRocks', 'waterTiles', 'boars', 'buildings', 'editorOutposts', 'editorRuins']) {
    game[list] = game[list].filter(o => !here(o));
  }
}

export function hasSomethingOn(x, y) {
  return (isTileOccupied(x, y) || game.editorOutposts.some(o => o.x === x && o.y === y) ||
    game.editorRuins.some(o => o.x === x && o.y === y) || game.raftWrecks.some(o => o.x === x && o.y === y)) &&
    Math.hypot(x - townHall.x, y - townHall.y) >= townHall.radius + 15;
}

// Does the tile already have what this tool puts there?
export function tileHasTool(tool, gx, gy) {
  const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
  if (tool.id === 'outpost') return game.editorOutposts.some(o => o.x === x && o.y === y);
  if (tool.id === 'ruin') return game.editorRuins.some(o => o.x === x && o.y === y);
  const at = list => game[list].find(o => o.x === x && o.y === y);
  if (tool.id === 'water') return !!at('waterTiles');
  if (tool.id === 'sand') return !!at('desertTiles');
  if (tool.id === 'savanna') return !!at('savannaTiles');
  if (tool.id === 'grass_ground') return !at('waterTiles') && !at('desertTiles') && !at('savannaTiles') &&
    !game.beachTiles.some(tile => tile.x === x && tile.y === y);
  if (tool.id === 'rock') { const r = at('naturalRocks'); return !!r && !r.oreSpawner; }
  if (tool.spawner) { const r = at('naturalRocks'); return !!r && r.oreSpawner === tool.spawner; }
  if (tool.id === 'boar') return !!at('boars');
  if (tool.building) { const b = at('buildings'); return !!b && b.type === tool.building; }
  if (tool.kind) {
    const r = at(getMapResourceDef(tool.kind).list);
    return !!r && (tool.kind !== 'tree' || !!r.apple === (tool.id === 'apple_tree'));
  }
  return false;
}

// The tool on one tile; clearing: take that thing away instead (a second tap with the same tool)
export function applyEditorTool(tool, gx, gy, clearing) {
  if (gx < 0 || gy < 0 || gx >= game.COLS || gy >= game.ROWS) return;
  if (gx === 0 || gy === 0 || gx === game.COLS - 1 || gy === game.ROWS - 1) return;
  const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
  if (clearing) {
    if (!tileHasTool(tool, gx, gy)) return;
    if (tool.id === 'outpost') game.editorOutposts = game.editorOutposts.filter(o => o.x !== x || o.y !== y);
    else if (tool.id === 'ruin') game.editorRuins = game.editorRuins.filter(o => o.x !== x || o.y !== y);
    else if (tool.id === 'grass_ground') return;
    else if (tool.id === 'sand') game.desertTiles = game.desertTiles.filter(d => d.x !== x || d.y !== y);
    else if (tool.id === 'savanna') game.savannaTiles = game.savannaTiles.filter(d => d.x !== x || d.y !== y);
    else if (tool.building && (GAME_CONFIG.buildings[tool.building].onWater || GAME_CONFIG.buildings[tool.building].onSpawner)) {
      game.buildings = game.buildings.filter(b => b.x !== x || b.y !== y || b.type !== tool.building);
    }
    else clearEditorTile(x, y);
    return;
  }
  if (tool.id === 'erase') {
    if (hasSomethingOn(x, y)) clearEditorTile(x, y);
    else {
      game.desertTiles = game.desertTiles.filter(d => d.x !== x || d.y !== y);
      game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    }
    game.savannaTiles = game.savannaTiles.filter(d => d.x !== x || d.y !== y);
    return;
  }
  if (tool.id === 'sand') {
    game.waterTiles = game.waterTiles.filter(w => w.x !== x || w.y !== y);
    game.savannaTiles = game.savannaTiles.filter(d => d.x !== x || d.y !== y);
    game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    if (!game.desertTiles.some(d => d.x === x && d.y === y)) game.desertTiles.push({ x, y });
    return;
  }
  if (tool.id === 'savanna') {
    game.waterTiles = game.waterTiles.filter(w => w.x !== x || w.y !== y);
    game.desertTiles = game.desertTiles.filter(d => d.x !== x || d.y !== y);
    game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    if (!game.savannaTiles.some(d => d.x === x && d.y === y)) game.savannaTiles.push({ x, y });
    return;
  }
  if (tool.id === 'grass_ground') {
    game.waterTiles = game.waterTiles.filter(w => w.x !== x || w.y !== y);
    game.desertTiles = game.desertTiles.filter(d => d.x !== x || d.y !== y);
    game.savannaTiles = game.savannaTiles.filter(d => d.x !== x || d.y !== y);
    game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    return;
  }
  // the town hall's own tiles stay free
  if (Math.hypot(x - townHall.x, y - townHall.y) < townHall.radius + 15) return;
  if (tool.id === 'outpost') {
    if (game.editorOutposts.length >= 3) { showNotification(t('editor.outpostsLimit'), true); return; }
    const grid = getGridPos(x, y), hall = getGridPos(townHall.x, townHall.y);
    const startRadius = GAME_CONFIG.territory.startTiles / 2;
    if (Math.abs(grid.gx - hall.gx) < startRadius && Math.abs(grid.gy - hall.gy) < startRadius) return;
    const expansion = GAME_CONFIG.territory.buildingTiles;
    if (game.buildings.some(building =>
      Math.hypot(getGridPos(building.x, building.y).gx - grid.gx, getGridPos(building.x, building.y).gy - grid.gy) <= expansion)) return;
    clearEditorTile(x, y);
    game.editorOutposts.push({ x, y });
    return;
  }
  if (tool.id === 'ruin') {
    if (game.editorRuins.length >= GAME_CONFIG.ruins.maxCount) {
      showNotification(t('editor.ruinsLimit', { count: GAME_CONFIG.ruins.maxCount }), true);
      return;
    }
    clearEditorTile(x, y);
    game.editorRuins.push({ x, y });
    return;
  }
  if (tool.building && GAME_CONFIG.buildings[tool.building].onShore) {
    const besideWater = game.waterTiles.some(w => Math.abs(w.x - x) + Math.abs(w.y - y) === TILE_SIZE);
    if (!besideWater || game.buildings.some(b => b.x === x && b.y === y)) return;
    game.buildings.push(makeBuilt(tool.building, x, y));
    return;
  }
  // (#248) a fish trap sits on water; keep the water tile beneath it
  if (tool.building && GAME_CONFIG.buildings[tool.building].onWater) {
    const water = game.waterTiles.find(w => w.x === x && w.y === y);
    if (!water || !isWaterReachable(water) || game.buildings.some(b => b.x === x && b.y === y)) return;
    game.buildings.push(makeBuilt(tool.building, x, y));
    return;
  }
  // (#326, 27.10, 26) a mine goes on a source, which stays under it
  if (tool.building && GAME_CONFIG.buildings[tool.building].onSpawner) {
    if (game.naturalRocks.some(r => r.oreSpawner && r.x === x && r.y === y) && !game.buildings.some(b => b.x === x && b.y === y)) game.buildings.push(makeBuilt(tool.building, x, y));
    return;
  }
  clearEditorTile(x, y);
  if (tool.id === 'water') {
    game.desertTiles = game.desertTiles.filter(d => d.x !== x || d.y !== y);
    game.savannaTiles = game.savannaTiles.filter(d => d.x !== x || d.y !== y);
    game.beachTiles = game.beachTiles.filter(tile => tile.x !== x || tile.y !== y);
    game.waterTiles.push({ x, y, isFishing: false, fishTimer: 0, fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0 });
  } else if (tool.id === 'rock') {
    addMapResource('natural_rock', x, y);
  } else if (tool.spawner) {
    addMapResource('natural_rock', x, y).oreSpawner = tool.spawner;
  } else if (tool.id === 'boar') {
    placeBoar({ x, y });
  } else if (tool.building) {
    game.buildings.push(makeBuilt(tool.building, x, y));
  } else if (tool.kind) {
    const r = addMapResource(tool.kind, x, y);
    if (tool.kind === 'tree') {
      const sandyGround = isDesertTile(x, y) || game.beachTiles.some(tile => tile.x === x && tile.y === y);
      if (sandyGround) makePalmTree(r);
      else if (tool.id === 'apple_tree') makeAppleTree(r);
    }
  }
}

// The town hall moves to the tile corner nearest the tap; what was under it goes
export function moveTownHall(x, y) {
  const cx = Math.round(x / TILE_SIZE) * TILE_SIZE, cy = Math.round(y / TILE_SIZE) * TILE_SIZE;
  const g = getGridPos(cx - 1, cy - 1);
  if (isBorderZone(g.gx, g.gy) || isBorderZone(g.gx + 1, g.gy + 1)) return;
  townHall.x = cx; townHall.y = cy;
  for (let gy = g.gy - 1; gy <= g.gy + 2; gy++) {
    for (let gx = g.gx - 1; gx <= g.gx + 2; gx++) {
      const tx = gx * TILE_SIZE + 15, ty = gy * TILE_SIZE + 15;
      if (Math.hypot(tx - cx, ty - cy) < townHall.radius + 15) clearEditorTile(tx, ty);
    }
  }
}

// The brush on the tile (gx, gy): it and the ones round it, as big as the brush
function brushAt(tool, gx, gy, clearing) {
  if (tool.id === 'outpost' || tool.id === 'ruin') { applyEditorTool(tool, gx, gy, clearing); return; }
  const r = (editor.brush - 1) / 2;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) applyEditorTool(tool, gx + dx, gy + dy, clearing);
}

export function editorTap(x, y) {
  const tool = EDITOR_TOOLS.find(tl => tl.id === editor.tool);
  if (!tool) return;
  remember();
  if (tool.id === 'town_hall') moveTownHall(x, y);
  else {
    const g = getGridPos(x, y);
    // the tapped tile already has it: this tap clears it (and the same around it, with the big brush)
    brushAt(tool, g.gx, g.gy, tileHasTool(tool, g.gx, g.gy));
  }
  resetTileIndex();
}

// ---- Undo and redo (#255): the map as it was before each change, the last HISTORY_SIZE of them

const HISTORY_SIZE = 40;
/** @type {any[]} */
const undoStack = [];
/** @type {any[]} */
const redoStack = [];
const snapshot = () => ({
  lists: Object.fromEntries(EDITOR_LISTS.map(list => [list, structuredClone(game[list])])),
  hall: { x: townHall.x, y: townHall.y }
});
function restore(shot) {
  for (const list of EDITOR_LISTS) game[list] = shot.lists[list];
  townHall.x = shot.hall.x; townHall.y = shot.hall.y;
  ensureWaterBorder();
  clampCamera();
  resetTileIndex();
  invalidateAllPaths();
  renderEditorPanel();
}

// Before a change: the map as it is, to undo to; what was undone can't be redone after it
export function remember() {
  undoStack.push(snapshot());
  if (undoStack.length > HISTORY_SIZE) undoStack.shift();
  redoStack.length = 0;
  updateHistoryButtons();
}

export function undoEditor() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
  updateHistoryButtons();
}

export function redoEditor() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
  updateHistoryButtons();
}

export function updateHistoryButtons() {
  const undo = /** @type {HTMLButtonElement | null} */ (document.getElementById('editor-undo'));
  const redo = /** @type {HTMLButtonElement | null} */ (document.getElementById('editor-redo'));
  if (undo) undo.disabled = !undoStack.length;
  if (redo) redo.disabled = !redoStack.length;
}

// Everything off the map (the town hall stays), at a second press within a few seconds
let clearAsked = -Infinity; // (not 0: a page a moment old would clear at the first press)
export function clearEditorMap() {
  if (performance.now() - clearAsked > 3000) { clearAsked = performance.now(); showNotification(t('editor.clearAsk'), true); return false; }
  clearAsked = -Infinity;
  remember();
  for (const list of EDITOR_LISTS) game[list] = [];
  ensureWaterBorder();
  placeBeaches();
  resetTileIndex();
  invalidateAllPaths();
  showNotification(t('editor.cleared'), false);
  return true;
}

export const EDITOR_LISTS = ['trees', 'cacti', 'boulders', 'grassList', 'berryBushes', 'sticks', 'pebbles', 'ironOres', 'coalOres',
  'raftWrecks', 'naturalRocks', 'waterTiles', 'desertTiles', 'savannaTiles', 'beachTiles', 'boars', 'buildings', 'editorOutposts', 'editorRuins'];

// ---- Opening and leaving the editor

// source: { map } a saved map, or { cols, rows, generate, enemyCampCount, ruinCount } for a new one.
let startingEditor = false;
export async function startEditor(source) {
  if (startingEditor) return;
  startingEditor = true;
  game.gameMode = 'editor';
  editor.tool = 'pan';
  const endlessSize = game.mapSettings;
  try {
    const placeMarkers = !source.map && Number.isInteger(source.enemyCampCount) && Number.isInteger(source.ruinCount);
    game.editorRuinCount = placeMarkers ? source.ruinCount : 0;
    if (source.map) {
      editor.name = source.map.name;
      editor.startTime = source.map.startTime || 'morning';
      editor.weather = ['clear', 'rain', 'fog', 'storm'].includes(source.map.weather) ? source.map.weather : 'clear';
    } else {
      // a generated map: the editor's own seed, the generator's settings (its gear), the size picked here
      editor.name = '';
      editor.startTime = 'morning';
      editor.weather = 'clear';
      game.mapSettings = { cols: source.cols, rows: source.rows };
      applySeedFromUI();
    }
    const map = source.map || (source.generate ? undefined : { cols: source.cols, rows: source.rows });
    await runLoading('loading.world', resetGameSteps(map), () => {
      game.dayTime = timeOfPhase(editor.startTime);
      setStartingWeather(editor.weather);
      game.editorHideTimeAndWeather = editor.hideTimeAndWeather;
      game.settlers = []; game.enemies = []; game.corpses = [];
      game.waveTimer = Infinity; game.boarRespawnTimer = Infinity;
      if (placeMarkers) {
        if (!source.generate) placeEditorRuins(source.ruinCount);
        placeEditorOutposts(source.enemyCampCount);
      }
      resetTileIndex();
      setZoom(0); clampCamera();
      game.gameStarted = true;
      document.getElementById('main-menu').style.display = 'none';
      document.body.classList.add('editor-mode');
      closeOverlays();
      document.getElementById('editor-name').value = editor.name;
      undoStack.length = 0; redoStack.length = 0;
      updateHistoryButtons();
      renderEditorPanel();
    });
  } finally {
    game.mapSettings = endlessSize;
    startingEditor = false;
  }
}

export function leaveEditor() {
  game.gameMode = 'endless';
  document.body.classList.remove('editor-mode');
  exitToMainMenu();
}

export function saveEditorMap() {
  const name = document.getElementById('editor-name').value.trim();
  if (!name) { showNotification(t('editor.needName'), true); return false; }
  const maps = loadSavedMaps();
  maps[name] = serializeMap(name);
  if (!storeSavedMaps(maps)) { showNotification(t('editor.saveFailed'), true); return false; }
  editor.name = name;
  showNotification(t('editor.saved', { name }), false);
  return true;
}

// Play it (#255): saved, then an Endless game on it
export function playEditorMap() {
  if (!saveEditorMap()) return;
  const map = loadSavedMaps()[editor.name];
  game.gameStarted = false;
  game.gameMode = 'endless';
  document.body.classList.remove('editor-mode');
  game.customMap = map;
  setMapSource('custom');
  startGame();
}
