import { GAME_CONFIG } from '../../content/configs/index.js';
import { TILE_SIZE, game, rand } from '../../engine/world/index.js';
import { addMapResource } from '../../domains/economy/gathering/index.js';
import { makeAppleTree, makePalmTree } from '../../domains/economy/farming/index.js';

/** @type {{ id: string, icon: string, section: 'ground' | 'objects' | 'ore', ground?: string, resource?: string, spawner?: string }[]} */
export const BATTLE_NATURE_TOOLS = [
  { id: 'erase', icon: 'eraser', section: 'ground' },
  { id: 'water', icon: 'water', section: 'ground', ground: 'water' },
  { id: 'rock', icon: 'rock', section: 'ground', resource: 'natural_rock' },
  { id: 'grass_ground', icon: 'grass_ground', section: 'ground', ground: 'grass' },
  { id: 'sand', icon: 'sand', section: 'ground', ground: 'sand' },
  { id: 'savanna', icon: 'savanna', section: 'ground', ground: 'savanna' },
  { id: 'tree', icon: 'tree', section: 'objects', resource: 'tree' },
  { id: 'apple_tree', icon: 'apple_tree', section: 'objects', resource: 'tree' },
  { id: 'cactus', icon: 'cactus', section: 'objects', resource: 'cactus' },
  { id: 'boulder', icon: 'boulder', section: 'objects', resource: 'boulder' },
  { id: 'grass', icon: 'grass', section: 'objects', resource: 'grass' },
  { id: 'berry_bush', icon: 'berry_bush', section: 'objects', resource: 'berry_bush' },
  { id: 'stick', icon: 'stick', section: 'objects', resource: 'stick' },
  { id: 'pebble', icon: 'pebble', section: 'objects', resource: 'pebble' },
  { id: 'raft_wreck', icon: 'raft', section: 'objects', resource: 'raft_wreck' },
  { id: 'boar', icon: 'boar', section: 'objects', resource: 'boar' },
  { id: 'iron_ore', icon: 'iron_ore', section: 'ore', resource: 'iron_ore' },
  { id: 'coal_ore', icon: 'coal_ore', section: 'ore', resource: 'coal_ore' },
  { id: 'iron_spawner', icon: 'iron_spawner', section: 'ore', spawner: 'iron' },
  { id: 'coal_spawner', icon: 'coal_spawner', section: 'ore', spawner: 'coal' }
];

const toolById = new Map(BATTLE_NATURE_TOOLS.map(tool => [tool.id, tool]));
const tileCenter = (gx, gy) => ({ x: gx * TILE_SIZE + TILE_SIZE / 2, y: gy * TILE_SIZE + TILE_SIZE / 2 });
const sameTile = (item, x, y) => item.x === x && item.y === y;

function defaultGround(field) {
  // The Backrooms floor lives in its cached canvas, beneath any tile surfaces painted on top.
  if (field === 'backrooms') return 'backrooms';
  return field === 'desert' ? 'sand' : field === 'savanna' ? 'savanna' : 'grass';
}

function removeAt(list, x, y) {
  for (let i = list.length - 1; i >= 0; i--) {
    if (sameTile(list[i], x, y)) list.splice(i, 1);
  }
}

function clearBattleResourceAt(x, y) {
  for (const list of new Set(Object.values(GAME_CONFIG.mapResources).map(def => game[def.list]).filter(Array.isArray))) {
    removeAt(list, x, y);
  }
}

function applyResource(toolId, x, y) {
  const tool = toolById.get(toolId);
  if (!tool?.resource && !tool?.spawner) return;
  if (tool.spawner) {
    addMapResource('natural_rock', x, y).oreSpawner = tool.spawner;
    return;
  }
  if (tool.resource === 'boar') {
    const hp = GAME_CONFIG.mapResources.boar.hp;
    game.boars.push({ x, y, hp, maxHp: hp, priority: 0, wanderTimer: rand() * 4,
      wanderInterval: 3 + rand() * 3, targetX: x, targetY: y });
    return;
  }
  const resource = addMapResource(tool.resource, x, y);
  if (tool.resource === 'tree') {
    if (game.desertTiles.some(tile => sameTile(tile, x, y)) || game.beachTiles.some(tile => sameTile(tile, x, y))) makePalmTree(resource);
    else if (toolId === 'apple_tree') makeAppleTree(resource);
  }
}

function paintBattleNatureTile(entry, field) {
  const { x, y } = tileCenter(entry.gx, entry.gy);
  clearBattleResourceAt(x, y);
  removeAt(game.waterTiles, x, y);
  removeAt(game.desertTiles, x, y);
  removeAt(game.savannaTiles, x, y);
  removeAt(game.beachTiles, x, y);
  const ground = Object.hasOwn(entry, 'ground') ? entry.ground : defaultGround(field);
  if (ground === 'water') game.waterTiles.push({ x, y, isFishing: false, fishTimer: 0, fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0 });
  else if (ground === 'sand') game.desertTiles.push({ x, y });
  else if (ground === 'savanna') game.savannaTiles.push({ x, y });
  if (entry.resource) applyResource(entry.resource, x, y);
}

export function applyBattleNature(environment, field) {
  for (const entry of environment) paintBattleNatureTile(entry, field);
}

export function placeBattleNatureTool(environment, field, toolId, gx, gy) {
  const tool = toolById.get(toolId);
  if (!tool) return false;
  let entry = environment.find(item => item.gx === gx && item.gy === gy);
  if (!entry) {
    entry = { gx, gy };
    environment.push(entry);
  }
  if (toolId === 'erase') {
    delete entry.ground;
    delete entry.resource;
  } else if (tool.ground) {
    if (entry.ground === tool.ground) delete entry.ground;
    else if (entry.ground === undefined && defaultGround(field) === tool.ground) entry.ground = 'clear';
    else entry.ground = tool.ground;
    if (entry.ground === 'water') delete entry.resource;
  } else if (entry.resource === toolId) {
    delete entry.resource;
  } else {
    entry.resource = toolId;
    if (entry.ground === 'water') delete entry.ground;
  }
  if (entry.ground === undefined && entry.resource === undefined) environment.splice(environment.indexOf(entry), 1);
  paintBattleNatureTile(entry, field);
  return true;
}

export function resizeBattleNature(environment, oldCols, oldRows, newCols, newRows) {
  const relocated = new Map();
  for (const entry of environment) {
    const gx = Math.floor((entry.gx + 0.5) / oldCols * newCols);
    const gy = Math.floor((entry.gy + 0.5) / oldRows * newRows);
    entry.gx = Math.max(2, Math.min(newCols - 3, gx));
    entry.gy = Math.max(2, Math.min(newRows - 3, gy));
    const key = `${entry.gx},${entry.gy}`;
    const merged = relocated.get(key) || { gx: entry.gx, gy: entry.gy };
    if (entry.ground !== undefined) merged.ground = entry.ground;
    if (entry.resource !== undefined) merged.resource = entry.resource;
    relocated.set(key, merged);
  }
  environment.splice(0, environment.length, ...relocated.values());
}
