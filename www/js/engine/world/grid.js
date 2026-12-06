// The world as a grid of tiles: setting the map's size, world <-> tile, and an index of what stands on
// each tile (rebuilt when something changes). The tile size itself is in state.js.

import { GAME_CONFIG, getDefinition } from '../../content/configs/index.js';
import { BORDER_MARGIN, DEFAULT_MAP_TILES, TILE_SIZE, game, townHall } from './state.js';
import { camera } from '../platform/index.js';
import { newWorldEpoch } from './once.js';

export function setWorldSize(cols, rows) {
  // A size change marks a world transition (new map, save load, or raid field).
  // Invalidate anything cached from the previous map even when dimensions match.
  newWorldEpoch();
  game.COLS = cols; game.ROWS = rows;
  game.WORLD_WIDTH = cols * TILE_SIZE; game.WORLD_HEIGHT = rows * TILE_SIZE;
  townHall.x = game.WORLD_WIDTH / 2; townHall.y = game.WORLD_HEIGHT / 2;
  camera.x = townHall.x; camera.y = townHall.y;
  // (#299) a big map starts as close as a default one: the town hall and round it, not the whole map
  camera.zoom = Math.max(1, Math.min(cols, rows) / DEFAULT_MAP_TILES);
}

export function ensureWaterBorder(markExistingAsOcean = false) {
  const waterByGrid = new Map(game.waterTiles.map(tile => [
    `${Math.floor(tile.x / TILE_SIZE)},${Math.floor(tile.y / TILE_SIZE)}`,
    tile
  ]));
  let changed = false;
  const ensure = (gx, gy) => {
    const key = `${gx},${gy}`;
    const tile = waterByGrid.get(key);
    if (tile) {
      if (markExistingAsOcean && (!tile.isOcean || tile.isFishing)) {
        tile.isOcean = true;
        tile.isFishing = false;
        changed = true;
      }
      return;
    }
    const water = {
      x: gx * TILE_SIZE + TILE_SIZE / 2,
      y: gy * TILE_SIZE + TILE_SIZE / 2,
      isOcean: true,
      isFishing: false,
      fishTimer: 0,
      fishCount: GAME_CONFIG.fishing.fishCapacity,
      fishRegrowTimer: 0
    };
    game.waterTiles.push(water);
    waterByGrid.set(key, water);
    changed = true;
  };
  for (let gx = 0; gx < game.COLS; gx++) {
    ensure(gx, 0);
    if (game.ROWS > 1) ensure(gx, game.ROWS - 1);
  }
  for (let gy = 1; gy < game.ROWS - 1; gy++) {
    ensure(0, gy);
    if (game.COLS > 1) ensure(game.COLS - 1, gy);
  }
  if (changed) resetTileIndex();
}

// how many times the default map's area this one is: counts on the map (forests, lakes...) scale by it
export function getMapAreaScale() {
  return (game.COLS * game.ROWS) / (DEFAULT_MAP_TILES * DEFAULT_MAP_TILES);
}

export function getGridPos(x, y) { return { gx: Math.floor(x / TILE_SIZE), gy: Math.floor(y / TILE_SIZE) }; }

export function isWithinTownHallBuffer(x, y) {
  const { gx, gy } = getGridPos(x, y);
  const hall = getGridPos(townHall.x, townHall.y);
  return gx >= hall.gx - 2 && gx <= hall.gx + 1 && gy >= hall.gy - 2 && gy <= hall.gy + 1;
}

// Resources get a symmetric two-tile clearance; the building/zone buffer follows the hall's four-tile footprint.
export function isWithinTownHallResourceBuffer(x, y) {
  const { gx, gy } = getGridPos(x, y);
  const hall = getGridPos(townHall.x, townHall.y);
  return Math.abs(gx - hall.gx) <= 2 && Math.abs(gy - hall.gy) <= 2;
}

// What occupies each tile, keyed "x,y" by tile center. Path searches check thousands of tiles,
// so they look tiles up here instead of scanning every object list. Rebuilt lazily after
// resetTileIndex(), which runs every tick and whenever paths are invalidated.
/**
 * Tile keys ("x,y" of tile centres) of each kind of thing, and a signature that changes with them
 * @typedef {{ signature: number, rocks: Set<string>, water: Set<string>, trees: Set<string>, cacti: Set<string>,
 *   boulders: Set<string>, ruinWalls: Set<string>, ores: Set<string>, rockAndOre: Set<string>, solids: Set<string>, buildings: Set<string>,
 *   walls: Set<string>, spikes: Set<string>, traps: Set<string>, arrowBlockers: Set<string>, arrowBuildings: Set<string>,
 *   towerArrowBuildings: Set<string>, redBuildings: Set<string>, redDoors: Set<string>, battleMazeWalls: Set<string>, ownSpikes: Set<string>, ownTraps: Set<string>,
 *   redHazards: Set<string>, outposts: Set<string>, plagueCemeteries: Set<string>, stamps?: Record<string, string> }} TileIndex
 */
/** @type {TileIndex | null} */
export let tileIndex = null;

export function resetTileIndex() { tileIndex = null; }
// (#298) the last one built: reset every tick, it was built again every tick (thousands of keys); with the
// same signature, it's the same
/** @type {TileIndex | null} */
let lastIndex = null;
// (#299) a number for each list and thing, the same for as long as it lives (for the signature below)
/** @type {WeakMap<object, number>} */
const ids = new WeakMap();
let nextId = 1;
const idOf = o => { let id = ids.get(o); if (!id) ids.set(o, (id = nextId++)); return id; };
// bumped by what changes a tile's blocking in place, without a list changing
let tilesVersion = 0;
const listStampOf = list => (list.length ? `${idOf(list)}:${list.length}:${idOf(list[0])}:${idOf(list[list.length - 1])}` : `${idOf(list)}:0`);
export function markTilesChanged() { tilesVersion++; tileIndex = null; }

/** @returns {TileIndex} */
export function getTileIndex() {
  if (tileIndex) return tileIndex;
  const keys = list => new Set(list.map(o => `${o.x},${o.y}`));
  // changes whenever anything that blocks a tile appears or disappears; used to invalidate cached
  // reachability without every harvest/build site having to remember to do it. (#299) Worked out from each
  // list's array, length, first and last (a thing taken out or put in changes one of them), not from every
  // thing in it: on a big map that was tens of thousands every tick. What changes in place (a sapling grown
  // into a tree) says so with markTilesChanged()
  let signature = game.COLS * 1000 + game.ROWS; // a new map size invalidates everything cached by signature
  signature = (signature * 31 + tilesVersion) | 0;
  for (const list of [game.naturalRocks, game.waterTiles, game.trees, game.cacti, game.boulders, game.ruinWalls, game.ironOres, game.coalOres, game.buildings, game.enemyTents]) {
    signature = (signature * 31 + idOf(list)) | 0;
    signature = (signature * 31 + list.length) | 0;
    if (list.length) signature = ((signature * 31 + idOf(list[0])) * 31 + idOf(list[list.length - 1])) | 0;
  }
  if (lastIndex && lastIndex.signature === signature) return (tileIndex = lastIndex);
  // (#299) each set made again only when a list it's made from changed (a tree felled: not the tens of
  // thousands of water tiles of a big map's sea again)
  const blocksArrows = Object.values(GAME_CONFIG.mapResources).filter(def => def.blocksArrows).map(def => game[def.list]);
  const size = game.COLS * 1000 + game.ROWS;
  /** @type {Record<string, [any[], () => Set<string>]>} */
  const sets = {
    rocks: [[game.naturalRocks], () => keys(game.naturalRocks)],
    water: [[game.waterTiles], () => keys(game.waterTiles)],
    trees: [[game.trees, tilesVersion], () => keys(game.trees.filter(t => !t.isGrowing))],
    cacti: [[game.cacti], () => keys(game.cacti)],
    boulders: [[game.boulders, game.ruinWalls], () => keys([...game.boulders, ...game.ruinWalls])],
    ruinWalls: [[game.ruinWalls], () => keys(game.ruinWalls)],
    ores: [[game.ironOres, game.coalOres], () => keys([...game.ironOres, ...game.coalOres])],
    rockAndOre: [[game.naturalRocks, game.ironOres, game.coalOres], () => keys([...game.naturalRocks, ...game.ironOres, ...game.coalOres])], // rock tiles that draw joined up
    solids: [[game.boulders, game.ruinWalls, game.cacti, game.ironOres, game.coalOres], () => keys([...game.boulders, ...game.ruinWalls, ...game.cacti, ...game.ironOres, ...game.coalOres])],
    buildings: [[game.buildings], () => keys(game.buildings)],
    // (doors are walked through, spikes and traps walked over: none of them a wall)
    walls: [[game.buildings, game.enemyTents], () => keys([
      ...game.buildings.filter(b => !isDoor(b) && !(getDefinition('buildings', b.type) || {}).walkable),
      ...game.enemyTents.filter(t => t.outpost || (t.campStructure && !t.wavePortal))
    ])],
    outposts: [[game.enemyTents], () => keys(game.enemyTents.filter(t => t.outpost || (t.campStructure && !t.wavePortal)))],
    spikes: [[game.buildings], () => keys(game.buildings.filter(b => b.type === 'spikes'))],
    // iron traps (#248): settlers keep off them, enemies don't see them
    traps: [[game.buildings], () => keys(game.buildings.filter(b => (getDefinition('buildings', b.type) || {}).ironTrap))],
    // (#326) the red side's own (b.side 'red': a battle's red half, a raid's camp): its walls and the like, which
    // it never breaks and the player's break through; its doors, its own way through and a wall to the
    // player's; its spikes and traps, which it keeps off and the player's walk straight onto. ownSpikes and
    // ownTraps: the player's, which settlers keep off and enemies walk straight onto
    redBuildings: [[game.buildings], () => keys(game.buildings.filter(b => b.side === 'red' && !isDoor(b) && !isHazard(b) && !(getDefinition('buildings', b.type) || {}).walkable))],
    redDoors: [[game.buildings], () => keys(game.buildings.filter(b => b.side === 'red' && isDoor(b)))],
    battleMazeWalls: [[game.buildings], () => keys(game.buildings.filter(b => b.battleMazeWall))],
    redHazards: [[game.buildings], () => keys(game.buildings.filter(b => b.side === 'red' && isHazard(b)))],
    plagueCemeteries: [[game.buildings], () => keys(game.buildings.filter(b => b.plagueCemetery))],
    ownSpikes: [[game.buildings], () => keys(game.buildings.filter(b => b.side !== 'red' && b.type === 'spikes'))],
    ownTraps: [[game.buildings], () => keys(game.buildings.filter(b => b.side !== 'red' && (getDefinition('buildings', b.type) || {}).ironTrap))],
    // what stops arrows (see blocksArrows / arrowsPass / towerArrowsPass in GAME_CONFIG)
    arrowBlockers: [[...blocksArrows, tilesVersion], () => keys(blocksArrows.flatMap(list => list.filter(o => !o.isGrowing)))],
    arrowBuildings: [[game.buildings], () => keys(game.buildings.filter(b => !(getDefinition('buildings', b.type) || {}).arrowsPass))],
    towerArrowBuildings: [[game.buildings], () => keys(game.buildings.filter(b => {
      const def = getDefinition('buildings', b.type) || {};
      return !def.arrowsPass && !def.towerArrowsPass;
    }))]
  };
  const made = /** @type {any} */ ({ signature, stamps: {} });
  for (const [name, [from, make]] of Object.entries(sets)) {
    const stamp = [size, ...from.map(f => (typeof f === 'number' ? f : listStampOf(f)))].join('|');
    made.stamps[name] = stamp;
    made[name] = lastIndex && lastIndex.stamps && lastIndex.stamps[name] === stamp ? lastIndex[name] : make();
  }
  tileIndex = /** @type {TileIndex} */ (made);
  lastIndex = tileIndex;
  return tileIndex;
}

// Spikes or an iron trap: walked over, hurting who steps on it
function isHazard(b) {
  return b.type === 'spikes' || !!(getDefinition('buildings', b.type) || {}).ironTrap;
}

// A door (a wooden or an iron one, #248): settlers walk through it
export function isDoor(b) {
  return !!(getDefinition('buildings', b.type) || {}).door;
}

export function isBorderZone(gx, gy) {
  return gx < BORDER_MARGIN || gx >= game.COLS - BORDER_MARGIN || gy < BORDER_MARGIN || gy >= game.ROWS - BORDER_MARGIN;
}
