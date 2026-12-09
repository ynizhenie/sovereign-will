// Making a map: water, desert and savanna, rock and ore, forests, boulders, beaches, and everything that grows on it,
// in the numbers GAME_CONFIG.map asks for (scaled to the map's size)

import { GAME_CONFIG } from '../../content/configs/index.js';
import { BORDER_MARGIN, TILE_SIZE, anyWithin, createWorldSeed, ensureWaterBorder, game, getGridPos, getMapAreaScale, isBorderZone, isWithinTownHallBuffer, isWithinTownHallResourceBuffer, rand, registerWorldResetter, resetTileIndex, someNear, thingAt, townHall } from '../../engine/world/index.js';
import { isSpawnSpotFree, isTileOccupied } from '../economy/building/index.js';
import { addMapResource, getMapResourceDef } from '../economy/gathering/index.js';
import { placeAppleTrees } from '../economy/farming/index.js';
import { getReachDistanceToResource, getReachSteps, getSettlerReach, isTileBlockedForEnemyStrict, isTileBlockedForSettler } from '../../engine/movement/index.js';
import { tileVariantHash } from './world.draw.js';
import { generateContinent, isContinentMap } from './world.continent.js';
import { createMountainMask } from './world.mountains.js';
import { createPlagueEdgeEntrances, createPlagueEnemyRoute, createPlagueReachableGrid, createPlagueRouteCorridor, findPlaguePathTarget, hasReachablePlagueEdge } from './world.plague-paths.js';
import { inEnemyTerritory } from './world.territory.js';

// counts that grow with the map's area (see getMapAreaScale); the rest are sizes or per-cluster counts
export const AREA_SCALED_COUNTS = new Set(['trees', 'boulders', 'grass', 'berryBushes', 'sticks', 'pebbles', 'boars',
  'forests', 'boulderPiles', 'palms']);

export function getMapCount(key, fallback) {
  const count = getUnscaledMapCount(key, fallback);
  return AREA_SCALED_COUNTS.has(key) ? Math.max(count > 0 ? 1 : 0, Math.round(count * getMapAreaScale())) : count;
}

export function getUnscaledMapCount(key, fallback) {
  const value = GAME_CONFIG.map && GAME_CONFIG.map[key];
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'object') {
    const min = Math.max(0, Math.floor(Number(value.min ?? fallback)));
    const max = Math.max(min, Math.floor(Number(value.max ?? min)));
    return min + Math.floor(rand() * (max - min + 1));
  }
  return Math.max(0, Math.floor(Number(value)));
}

export function getMapRange(key, fallbackMin, fallbackMax) {
  const configured = GAME_CONFIG.map && GAME_CONFIG.map[key];
  const min = Math.max(0, Number(configured && configured.min !== undefined ? configured.min : fallbackMin));
  const max = Math.max(min, Number(configured && configured.max !== undefined ? configured.max : fallbackMax));
  return { min, max };
}

function getBiomeTileLimit(key) {
  const plagueBiome = key === 'desertMaxShare' ? 'desert' : key === 'savannaMaxShare' ? 'savanna' : null;
  const plagueShare = game.plagueMode && plagueBiome
    ? GAME_CONFIG.map?.plagueBiomeShares?.[plagueBiome]
    : null;
  const share = Number.isFinite(plagueShare) ? plagueShare : GAME_CONFIG.map?.[key];
  return Number.isFinite(share) ? Math.floor(game.COLS * game.ROWS * share) : Infinity;
}

export function isDesertTile(x, y) {
  if (thingAt(game.desertTiles, x, y)) return true;
  if (!game.desertRegion) return false;
  return Math.hypot((x - game.desertRegion.x) / (TILE_SIZE * game.desertRegion.rx), (y - game.desertRegion.y) / (TILE_SIZE * game.desertRegion.ry)) <= 1;
}

export function isSavannaTile(x, y) {
  return !!thingAt(game.savannaTiles, x, y);
}

// Rock, ore and ore sources standing in the desert: sand under them too, and the tile counts as desert
// (the ground it leaves when mined, what may grow there, its look). Only the tiles in the desert are
// marked: a mass that reaches out of it keeps its ordinary rock outside, tile by tile.
export function markDesertUnderRocks() {
  for (const o of [...game.naturalRocks, ...game.ironOres, ...game.coalOres]) {
    if (!thingAt(game.desertTiles, o.x, o.y) && isDesertTile(o.x, o.y) &&
        game.desertTiles.length < getBiomeTileLimit('desertMaxShare')) game.desertTiles.push({ x: o.x, y: o.y });
  }
}


// ---- Ore spawners
// A spawner is a natural rock tile marked oreSpawner: 'iron' | 'coal'. It blocks and draws like rock but
// can't be mined, and ores of its kind appear within a few tiles of it: on free ground, or inside the
// rock itself (the ore replaces that rock tile, so mining it cuts into the rock).

export const ORE_KINDS = {
  iron: { resource: 'iron_ore', spawnerKey: 'ironSpawners' },
  coal: { resource: 'coal_ore', spawnerKey: 'coalSpawners' }
};

const ORE_DENSITY_BASE_TILES = 128;

export function getOreSpawnerCount(kind) {
  const key = ORE_KINDS[kind]?.spawnerKey;
  if (!key) throw new RangeError(`Unknown ore kind: ${kind}`);
  const setting = Number(GAME_CONFIG.map?.[key]);
  if (!Number.isFinite(setting)) throw new TypeError(`Invalid ore density for ${kind}: ${GAME_CONFIG.map?.[key]}`);
  if (setting <= 0) return 0;
  const density = Math.min(100, setting) / 100;
  const baseCount = 10 + Math.floor(rand() * 6);
  const mapArea = game.COLS * game.ROWS;
  const scaledCount = Math.round(baseCount * density * mapArea / (ORE_DENSITY_BASE_TILES ** 2));
  return Math.max(1, scaledCount);
}

export function getOreSpawnerRadius() {
  return getMapCount('oreSpawnerRadius', 3);
}

export function getOreSpawners(kind) {
  return game.naturalRocks.filter(r => r.oreSpawner === kind);
}

/** @type {{ list: any[] | null, count: number, keys: Set<string> }} */
let waterGridCache = { list: null, count: 0, keys: new Set() };
registerWorldResetter(() => { waterGridCache = { list: null, count: 0, keys: new Set() }; });
function waterGridKeys() {
  if (waterGridCache.list !== game.waterTiles || waterGridCache.count !== game.waterTiles.length) {
    waterGridCache = {
      list: game.waterTiles,
      count: game.waterTiles.length,
      keys: new Set(game.waterTiles.map(tile => {
        const grid = getGridPos(tile.x, tile.y);
        return `${grid.gx},${grid.gy}`;
      }))
    };
  }
  return waterGridCache.keys;
}

/** @param {import('../../engine/world/types.js').Point} resource */
function ensureSandUnderResource(resource) {
  const { gx, gy } = getGridPos(resource.x, resource.y);
  if (!game.waterTiles.some(tile => {
    const grid = getGridPos(tile.x, tile.y);
    return grid.gx === gx && grid.gy === gy;
  })) return;
  game.waterTiles = game.waterTiles.filter(tile => {
    const grid = getGridPos(tile.x, tile.y);
    return grid.gx !== gx || grid.gy !== gy;
  });
  const x = gx * TILE_SIZE + TILE_SIZE / 2, y = gy * TILE_SIZE + TILE_SIZE / 2;
  if (!game.beachTiles.some(tile => {
    const grid = getGridPos(tile.x, tile.y);
    return grid.gx === gx && grid.gy === gy;
  })) game.beachTiles.push({ x, y });
  resetTileIndex();
}

function removeIsolatedSandCells() {
  const keyOf = (gx, gy) => `${gx},${gy}`;
  const waterByKey = new Map(game.waterTiles.map(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return [keyOf(gx, gy), tile];
  }));
  const sand = new Set([...game.beachTiles, ...game.desertTiles].map(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return keyOf(gx, gy);
  }));
  const isolated = [];
  for (const key of sand) {
    const [gx, gy] = key.split(',').map(Number);
    if (gx <= 0 || gy <= 0 || gx >= game.COLS - 1 || gy >= game.ROWS - 1 ||
        waterByKey.has(key) || isTileOccupied(gx * TILE_SIZE + 15, gy * TILE_SIZE + 15)) continue;
    const neighbours = [[gx - 1, gy], [gx + 1, gy], [gx, gy - 1], [gx, gy + 1]]
      .map(([x, y]) => waterByKey.get(keyOf(x, y)));
    if (neighbours.some(water => !water)) continue;
    isolated.push({
      key,
      x: gx * TILE_SIZE + 15,
      y: gy * TILE_SIZE + 15,
      isOcean: neighbours.some(water => water?.isOcean)
    });
  }
  if (!isolated.length) return;
  const removed = new Set(isolated.map(tile => tile.key));
  const keepLand = tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return !removed.has(keyOf(gx, gy));
  };
  game.beachTiles = game.beachTiles.filter(keepLand);
  game.desertTiles = game.desertTiles.filter(keepLand);
  game.savannaTiles = game.savannaTiles.filter(keepLand);
  game.waterTiles.push(...isolated.map(({ x, y, isOcean }) => ({
    x, y, isOcean, isFishing: false, fishTimer: 0,
    fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0
  })));
  resetTileIndex();
}

function pointTouchesWaterCorner({ x, y }) {
  const { gx, gy } = getGridPos(x, y);
  return touchesWaterCorner(gx, gy);
}

export function touchesWaterCorner(gx, gy) {
  const water = waterGridKeys();
  return water.has(`${gx + 1},${gy + 1}`) || water.has(`${gx + 1},${gy - 1}`) ||
    water.has(`${gx - 1},${gy + 1}`) || water.has(`${gx - 1},${gy - 1}`);
}

// Tiles around a spawner where an ore can appear; rock is set when the ore would replace natural rock.
// keep / enough (#299): only the spots keep() takes, and no more than enough of them (stops there)
/** @param {any} spawner @param {number} radius @param {((spot: { x: number, y: number }) => boolean) | null} [keep] @param {number} [enough] */
export function getOreSpotsAround(spawner, radius, keep = null, enough = Infinity) {
  const spots = [];
  const center = getGridPos(spawner.x, spawner.y);
  for (let gy = center.gy - radius; gy <= center.gy + radius; gy++) {
    for (let gx = center.gx - radius; gx <= center.gx + radius; gx++) {
      if (gx === center.gx && gy === center.gy) continue;
      if (gx < 0 || gy < 0 || gx >= game.COLS || gy >= game.ROWS || isBorderZone(gx, gy)) continue;
      const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      if (isWithinTownHallResourceBuffer(x, y)) continue;
      // free ground only: ore never replaces natural rock (the desert's sand is free ground too)
      if (keep && !keep({ x, y })) continue;
      if (isSpawnSpotFree(x, y) && spots.push({ x, y }) >= enough) return spots;
    }
  }
  return spots;
}

// An ore moved (where the town hall's settlers reach it, out of a ruin's way...) or its rock taken: tied to the nearest rock of its
// kind still there, or it would grow back by nothing
function relinkOres(kind) {
  const spawners = getOreSpawners(kind), at = new Set(spawners.map(r => `${r.x},${r.y}`));
  const list = game[GAME_CONFIG.mapResources[ORE_KINDS[kind].resource]?.list] || [];
  if (spawners.length) for (const ore of list) {
    if (ore.oreSpawnerX === undefined || at.has(`${ore.oreSpawnerX},${ore.oreSpawnerY}`)) continue;
    const near = spawners.reduce((best, r) => Math.hypot(r.x - ore.x, r.y - ore.y) < Math.hypot(best.x - ore.x, best.y - ore.y) ? r : best);
    ore.oreSpawnerX = near.x; ore.oreSpawnerY = near.y;
  }
}

/** @param {boolean} [allowWaterToSand] */
export function placeOre(kind, spot, spawner = null, allowWaterToSand = false) {
  const source = spawner || getOreSpawners(kind)
    .reduce((nearest, rock) => !nearest || Math.hypot(rock.x - spot.x, rock.y - spot.y) < Math.hypot(nearest.x - spot.x, nearest.y - spot.y) ? rock : nearest, null);
  if (allowWaterToSand) {
    if (source) ensureSandUnderResource(source);
    ensureSandUnderResource(spot);
  }
  clearResourcesAtOreSource(spot);
  const ore = addMapResource(ORE_KINDS[kind].resource, spot.x, spot.y);
  if (source) Object.assign(ore, { oreSpawnerX: source.x, oreSpawnerY: source.y });
  return ore;
}

// A rock source is a terrain tile of its own. If a fallback creates it on a tile that was already
// used by a small nature resource (or a continent placed one near the base), no other map object
// may remain at that exact tile.
function clearResourcesAtOreSource(source) {
  for (const listName of ['trees', 'cacti', 'boulders', 'grassList', 'berryBushes', 'sticks', 'pebbles', 'logs', 'loot',
    'ironOres', 'coalOres', 'farmPlots']) {
    const list = game[listName];
    if (!list) continue;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].x === source.x && list[i].y === source.y) list.splice(i, 1);
    }
  }
  resetTileIndex();
}

// A spot is exposed when a settler starting at the town hall can stand next to it
export function isOreSpotExposed(spot, reach) {
  const g = getGridPos(spot.x, spot.y);
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => getReachSteps(reach, g.gx + dx, g.gy + dy) >= 0);
}

// Put a small rock outcrop on free ground far from the hall, for maps with no usable rock (in the desert
// too: the sand goes under it, see markDesertUnderRocks)
export function placeRockOutcrop(startOnly = false) {
  const hall = getGridPos(townHall.x, townHall.y);
  const startHalf = GAME_CONFIG.territory.startTiles / 2;
  const maxDistance = startOnly ? Math.floor(startHalf) - 2 : 24;
  for (let d = 8; d <= maxDistance; d++) {
    const gx = hall.gx + d, gy = hall.gy;
    const tiles = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ x: (gx + dx) * TILE_SIZE + 15, y: (gy + dy) * TILE_SIZE + 15 }));
    if (tiles.some(t => isWithinTownHallResourceBuffer(t.x, t.y) || isTileOccupied(t.x, t.y) || pointTouchesWaterCorner(t) ||
      (startOnly && !inStartTerritory(t.x, t.y, hall, startHalf)))) continue;
    tiles.forEach(t => addMapResource('natural_rock', t.x, t.y));
    return true;
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    const minGx = startOnly ? Math.max(BORDER_MARGIN + 1, Math.ceil(hall.gx - startHalf)) : BORDER_MARGIN + 1;
    const minGy = startOnly ? Math.max(BORDER_MARGIN + 1, Math.ceil(hall.gy - startHalf)) : BORDER_MARGIN + 1;
    const maxGx = startOnly ? Math.min(game.COLS - BORDER_MARGIN - 3, Math.floor(hall.gx + startHalf) - 2) : game.COLS - BORDER_MARGIN - 3;
    const maxGy = startOnly ? Math.min(game.ROWS - BORDER_MARGIN - 3, Math.floor(hall.gy + startHalf) - 2) : game.ROWS - BORDER_MARGIN - 3;
    if (maxGx < minGx || maxGy < minGy) return false;
    const gx = minGx + Math.floor(rand() * (maxGx - minGx + 1));
    const gy = minGy + Math.floor(rand() * (maxGy - minGy + 1));
    const tiles = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => ({ x: (gx + dx) * TILE_SIZE + 15, y: (gy + dy) * TILE_SIZE + 15 }));
    if (tiles.some(t => isWithinTownHallResourceBuffer(t.x, t.y) || isTileOccupied(t.x, t.y))) continue;
    for (const t of tiles) addMapResource('natural_rock', t.x, t.y);
    return true;
  }
  return false;
}

function inStartTerritory(x, y, hall, half) {
  const g = getGridPos(x, y);
  return g.gx >= Math.ceil(hall.gx - half) && g.gx < hall.gx + half &&
    g.gy >= Math.ceil(hall.gy - half) && g.gy < hall.gy + half;
}

/** @param {((spot: { x: number, y: number }) => boolean) | null} [keep] */
function generatedOreSpots(spawner, radius, keep = null, enough = Infinity) {
  return getOreSpotsAround(spawner, radius, spot => !pointTouchesWaterCorner(spot) && (!keep || keep(spot)), enough);
}

// nearStart (#299): the first one there ({ x, y, r }), if any rock there will do
/** @param {string} kind @param {number} count @param {{ x: number, y: number, r: number } | null} [nearStart] */
export function placeOreSpawners(kind, count, nearStart = null) {
  if (count <= 0 || getOreSpawnerRadius() <= 0 || getMapCount('orePerSpawner', 5) <= 0) return;
  const radius = getOreSpawnerRadius();
  const hall = getGridPos(townHall.x, townHall.y);
  const hasOreAt = (x, y) => game.ironOres.some(ore => ore.x === x && ore.y === y) ||
    game.coalOres.some(ore => ore.x === x && ore.y === y);
  const startHalf = GAME_CONFIG.territory.startTiles / 2;
  const startsAtBase = rock => inStartTerritory(rock.x, rock.y, hall, startHalf);
  // (#299) on a big map (hundreds of spawners, tens of thousands of rocks) the walk from the hall is worked
  // out once, not for each spawner, and whether a rock has room is kept, asked again only round the spawner
  // just placed: it took minutes
  const big = game.COLS * game.ROWS > 6400, room = new Map();
  // the tiles within six of a spawner (none goes there: spawners apart), marked as each is placed
  const near = new Uint8Array(game.COLS * game.ROWS), apart = 6 * TILE_SIZE;
  const keepAway = o => {
    const g = getGridPos(o.x, o.y);
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const gx = g.gx + dx, gy = g.gy + dy;
        if (gx >= 0 && gy >= 0 && gx < game.COLS && gy < game.ROWS && Math.hypot(dx * TILE_SIZE, dy * TILE_SIZE) <= apart) near[gy * game.COLS + gx] = 1;
      }
    }
  };
  game.naturalRocks.forEach(r => { if (r.oreSpawner) keepAway(r); });
  let reach = null;
  for (let n = 0; n < count; n++) {
    // Generated placement is the same in Editor and Endless, irrespective of Endless territory bounds.
    if (!big || !reach) { resetTileIndex(); reach = getSettlerReach({ x: townHall.x, y: townHall.y }, true); }
    const walk = reach;
    // (a big map's after the first: room round it is enough, it needn't be walked to from the hall yet)
    const exposed = !big || n === 0 ? s => isOreSpotExposed(s, walk) : null;
    const hasRoom = r => {
      if (!big) return generatedOreSpots(r, radius, exposed, 2).length >= 2;
      const key = n === 0 ? 'first' : 'rest';
      if (!room.has(r) || room.get(r).key !== key) room.set(r, { key, ok: generatedOreSpots(r, radius, exposed, 2).length >= 2 });
      return room.get(r).ok;
    };
    // a reachable rock source in the start zone first; further sources stay at least six tiles apart
    const startingCount = getOreSpawners(kind).filter(startsAtBase).length;
    const forceStart = n === 0 && GAME_CONFIG.continent.guaranteedStartOre !== false;
    const forceOutside = n > 0;
    const candidates = game.naturalRocks.filter(r => !r.oreSpawner && !pointTouchesWaterCorner(r) &&
      !isWithinTownHallResourceBuffer(r.x, r.y) &&
      (!forceStart || startsAtBase(r)) &&
      (!forceOutside || !startsAtBase(r)) &&
      !near[Math.floor(r.y / TILE_SIZE) * game.COLS + Math.floor(r.x / TILE_SIZE)] && hasRoom(r));
    const close = forceStart && nearStart ? candidates.filter(r => Math.hypot(r.x - nearStart.x, r.y - nearStart.y) <= nearStart.r) : [];
    const from = close.length ? close : candidates;
    let spawner = from.length ? from[Math.floor(rand() * from.length)] : null;
    if (!spawner && (n > 0 || GAME_CONFIG.continent.guaranteedStartOre !== false) && placeRockOutcrop(forceStart)) {
      spawner = forceStart ? game.naturalRocks.at(-1) : game.naturalRocks.filter(r =>
        !r.oreSpawner && !startsAtBase(r) && !pointTouchesWaterCorner(r) &&
        !near[Math.floor(r.y / TILE_SIZE) * game.COLS + Math.floor(r.x / TILE_SIZE)]).at(-1);
    }
    const spots = spawner ? generatedOreSpots(spawner, radius) : [];
    let reachable = spots.filter(s => isOreSpotExposed(s, reach));
    if (!reachable.length && (!big || forceStart) && GAME_CONFIG.continent.guaranteedStartOre !== false) {
      if (spawner) keepAway(spawner);
      if (placeRockOutcrop(startingCount === 0)) {
        spawner = game.naturalRocks[game.naturalRocks.length - 1];
        reachable = generatedOreSpots(spawner, radius).filter(s => isOreSpotExposed(s, reach));
      }
      if (!reachable.length) {
        for (let dy = -12; dy <= 12 && !reachable.length; dy++) {
          for (let dx = -12; dx <= 12 && !reachable.length; dx++) {
            const gx = hall.gx + dx, gy = hall.gy + dy;
            if (getReachSteps(reach, gx, gy) < 0 || touchesWaterCorner(gx, gy)) continue;
            const center = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
            if (isWithinTownHallResourceBuffer(center.x, center.y)) continue;
            if (game.naturalRocks.some(r => r.oreSpawner && Math.hypot(r.x - center.x, r.y - center.y) <= TILE_SIZE)) continue;
            game.naturalRocks = game.naturalRocks.filter(r => r.oreSpawner || Math.hypot(r.x - center.x, r.y - center.y) > TILE_SIZE);
            game.naturalRocks.push({ x: center.x, y: center.y, hp: 100, maxHp: 100, oreSpawner: kind });
            spawner = game.naturalRocks[game.naturalRocks.length - 1];
            resetTileIndex();
            const freshReach = getSettlerReach({ x: townHall.x, y: townHall.y }, true);
            const adjacent = [[1, 0], [-1, 0], [0, 1], [0, -1]]
              .map(([ox, oy]) => ({ gx: gx + ox, gy: gy + oy }))
              .find(p => getReachSteps(freshReach, p.gx, p.gy) >= 0 && !touchesWaterCorner(p.gx, p.gy) &&
                !isWithinTownHallResourceBuffer(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15) &&
                isSpawnSpotFree(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15));
            if (adjacent) reachable = [{ x: adjacent.gx * TILE_SIZE + 15, y: adjacent.gy * TILE_SIZE + 15 }];
            if (!adjacent) {
              for (let oy = -2; oy <= 2 && !reachable.length; oy++) {
                for (let ox = -2; ox <= 2; ox++) {
                  const px = gx + ox, py = gy + oy;
                  const spot = { x: px * TILE_SIZE + 15, y: py * TILE_SIZE + 15 };
                  if (getReachSteps(freshReach, px, py) >= 0 && !touchesWaterCorner(px, py) &&
                      !isWithinTownHallResourceBuffer(spot.x, spot.y) && isSpawnSpotFree(spot.x, spot.y)) {
                    reachable = [spot];
                    break;
                  }
                }
              }
            }
          }
        }
      }
      if (!reachable.length) {
        for (let dy = -18; dy <= 18 && !reachable.length; dy += 2) {
          for (let dx = -18; dx <= 18 && !reachable.length; dx += 2) {
            const gx = hall.gx + dx, gy = hall.gy + dy;
            const center = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
            if (touchesWaterCorner(gx, gy) || !isSpawnSpotFree(center.x, center.y) || isWithinTownHallResourceBuffer(center.x, center.y)) continue;
            const ore = [[1, 0], [-1, 0], [0, 1], [0, -1]]
              .map(([ox, oy]) => ({ x: center.x + ox * TILE_SIZE, y: center.y + oy * TILE_SIZE }))
              .find(p => isOreSpotExposed(p, reach) && !pointTouchesWaterCorner(p) &&
                !isWithinTownHallResourceBuffer(p.x, p.y) && isSpawnSpotFree(p.x, p.y));
            if (ore) {
              const rock = { x: center.x, y: center.y, hp: 100, maxHp: 100, oreSpawner: kind };
              game.naturalRocks.push(rock);
              spawner = rock;
              reachable = [ore];
            }
          }
        }
      }
      if (!reachable.length) continue;
    }
    if (!spawner) continue;
    spawner.oreSpawner = kind;
    ensureSandUnderResource(spawner);
    clearResourcesAtOreSource(spawner);
    keepAway(spawner);
    const ores = getMapCount('orePerSpawner', 5);
    if (ores <= 0 || radius <= 0) continue;
    // one ore is always reachable from the start; the rest land anywhere around the spawner
    const first = reachable[Math.floor(rand() * reachable.length)] || (big && n > 0 ? spots[Math.floor(rand() * spots.length)] : undefined);
    if (first) placeOre(kind, first, spawner);
    for (let i = 1; i < ores; i++) {
      const free = generatedOreSpots(spawner, radius);
      if (free.length === 0) break;
      placeOre(kind, free[Math.floor(rand() * free.length)], spawner);
    }
    resetTileIndex();
    const oresForKind = kind === 'iron' ? game.ironOres : game.coalOres;
    let finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
    if (!oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) {
      for (let gy = 0; gy < game.ROWS && !oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity); gy++) {
        for (let gx = 0; gx < game.COLS; gx++) {
          if (getReachSteps(finalReach, gx, gy) < 0) continue;
          const oreSpot = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .map(([dx, dy]) => ({ gx: gx + dx, gy: gy + dy }))
            .find(p => p.gx >= 0 && p.gy >= 0 && p.gx < game.COLS && p.gy < game.ROWS &&
              getReachSteps(finalReach, p.gx, p.gy) >= 0 && !touchesWaterCorner(p.gx, p.gy) &&
              !isWithinTownHallResourceBuffer(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15) &&
              !hasOreAt(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15));
          if (!oreSpot) continue;
          const oreX = oreSpot.gx * TILE_SIZE + 15, oreY = oreSpot.gy * TILE_SIZE + 15;
          game.naturalRocks = game.naturalRocks.filter(rock => rock.oreSpawner || rock.x !== oreX || rock.y !== oreY);
          resetTileIndex();
          placeOre(kind, { x: oreX, y: oreY }, null, true);
          resetTileIndex();
          finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
          if (!oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) {
            const firstOre = oresForKind[0];
            if (firstOre) {
              const standing = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
                .map(([dx, dy]) => ({ gx: oreSpot.gx + dx, gy: oreSpot.gy + dy }))
                .find(p => getReachSteps(finalReach, p.gx, p.gy) >= 0);
              if (standing) {
                firstOre.x = oreSpot.gx * TILE_SIZE + 15;
                firstOre.y = oreSpot.gy * TILE_SIZE + 15;
                ensureSandUnderResource(firstOre);
                resetTileIndex();
                finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
              }
            }
          }
          break;
        }
      }
    }
    if (!oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) {
      for (let gy = 0; gy < game.ROWS; gy++) {
        let added = false;
        for (let gx = 0; gx < game.COLS; gx++) {
          if (getReachSteps(finalReach, gx, gy) < 0) continue;
          const oreX = gx * TILE_SIZE + 15, oreY = gy * TILE_SIZE + 15;
          if (isWithinTownHallResourceBuffer(oreX, oreY) || touchesWaterCorner(gx, gy) || hasOreAt(oreX, oreY)) continue;
          game.naturalRocks = game.naturalRocks.filter(rock => rock.oreSpawner ||
            rock.x !== oreX || rock.y !== oreY);
          for (const listName of ['waterTiles', 'trees', 'cacti', 'boulders', 'grassList', 'sticks', 'pebbles', 'buildings', 'blueprints', 'farmPlots', 'berryBushes']) {
            if (game[listName]) game[listName] = game[listName].filter(item => Math.hypot(item.x - oreX, item.y - oreY) >= 22);
          }
          resetTileIndex();
          placeOre(kind, { x: oreX, y: oreY }, null, true);
          added = true;
          break;
        }
        if (added) break;
      }
      resetTileIndex();
      finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
    }
    if (!oresForKind.length) throw new Error(`Unable to place reachable ${kind} ore`);
    for (let gy = 0; gy < game.ROWS && !oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity); gy++) {
      for (let gx = 0; gx < game.COLS; gx++) {
        if (getReachSteps(finalReach, gx, gy) < 0) continue;
        const oreSpot = [[1, 0], [-1, 0], [0, 1], [0, -1]]
          .map(([dx, dy]) => ({ gx: gx + dx, gy: gy + dy }))
          .find(p => p.gx >= 0 && p.gy >= 0 && p.gx < game.COLS && p.gy < game.ROWS &&
            !isWithinTownHallResourceBuffer(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15) &&
            !hasOreAt(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15));
        if (!oreSpot) continue;
        const standingX = gx * TILE_SIZE + 15, standingY = gy * TILE_SIZE + 15;
        const oreX = oreSpot.gx * TILE_SIZE + 15, oreY = oreSpot.gy * TILE_SIZE + 15;
        game.naturalRocks = game.naturalRocks.filter(rock =>
          rock.oreSpawner || ((rock.x !== standingX || rock.y !== standingY) && (rock.x !== oreX || rock.y !== oreY)));
        oresForKind[0].x = oreX; oresForKind[0].y = oreY;
        ensureSandUnderResource(oresForKind[0]);
        resetTileIndex();
        finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
        gy = game.ROWS;
        break;
      }
    }
    if (!oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) {
      for (let d = 3; d <= 12; d++) {
        const standing = { gx: hall.gx + d - 1, gy: hall.gy };
        if (getReachSteps(finalReach, standing.gx, standing.gy) < 0) continue;
        const spot = { x: (hall.gx + d) * TILE_SIZE + 15, y: hall.gy * TILE_SIZE + 15 };
        if (hasOreAt(spot.x, spot.y)) continue;
        const standingX = standing.gx * TILE_SIZE + 15, standingY = standing.gy * TILE_SIZE + 15;
        game.naturalRocks = game.naturalRocks.filter(rock =>
          rock.oreSpawner || ((rock.x !== spot.x || rock.y !== spot.y) && (rock.x !== standingX || rock.y !== standingY)));
        oresForKind[0].x = spot.x; oresForKind[0].y = spot.y;
        ensureSandUnderResource(oresForKind[0]);
        resetTileIndex();
        finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
        break;
      }
      for (let d = 3; d <= 12 && !oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity); d++) {
        const spot = { x: (hall.gx + d) * TILE_SIZE + 15, y: hall.gy * TILE_SIZE + 15 };
        if (!isOreSpotExposed({ x: (hall.gx + d - 1) * TILE_SIZE + 15, y: spot.y }, finalReach)) continue;
        if (hasOreAt(spot.x, spot.y)) continue;
        game.naturalRocks = game.naturalRocks.filter(rock => rock.oreSpawner || Math.hypot(rock.x - spot.x, rock.y - spot.y) >= 1);
        if (!isSpawnSpotFree(spot.x, spot.y)) continue;
        oresForKind[0].x = spot.x;
        oresForKind[0].y = spot.y;
        resetTileIndex();
        finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
      }
      for (let dy = -60; dy <= 60 && !oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity); dy++) {
        for (let dx = -60; dx <= 60; dx++) {
          const gx = hall.gx + dx, gy = hall.gy + dy;
          const spot = { x: gx * TILE_SIZE + 15, y: gy * TILE_SIZE + 15 };
          const exposedByNeighbor = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .some(([ox, oy]) => getReachSteps(finalReach, gx + ox, gy + oy) >= 0);
          if (!exposedByNeighbor || isWithinTownHallResourceBuffer(spot.x, spot.y) || hasOreAt(spot.x, spot.y)) continue;
          const matchingRock = game.naturalRocks.find(rock => rock.x === spot.x && rock.y === spot.y);
          if (matchingRock?.oreSpawner) continue;
          if (matchingRock) game.naturalRocks.splice(game.naturalRocks.indexOf(matchingRock), 1);
          if (!isSpawnSpotFree(spot.x, spot.y)) continue;
          const existing = oresForKind[0];
          const oldX = existing.x, oldY = existing.y;
          existing.x = spot.x;
          existing.y = spot.y;
          resetTileIndex();
          finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
          if (getReachDistanceToResource(finalReach, spot) === Infinity) {
            existing.x = oldX;
            existing.y = oldY;
            resetTileIndex();
            finalReach = getSettlerReach({ x: townHall.x, y: townHall.y }, true);
            continue;
          }
          ensureSandUnderResource(existing);
          break;
        }
      }
    }
    if (!oresForKind.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) {
      throw new Error(`Unable to place reachable ${kind} ore`);
    }
    if (big) someNear(game.naturalRocks, spawner.x, spawner.y, (2 * radius + 2) * TILE_SIZE, r => { room.delete(r); });
  }
  relinkOres(kind);
  resetTileIndex();
}

// spread: side of the square (px) around nearX/nearY to pick a spot in
// pickPoint: optional () => { x, y } to try instead of a square around (nearX, nearY) (forest shapes)
/** @param {string} type @param {number | null} [nearX] @param {number | null} [nearY] @param {number} [spread]
 * @param {(() => { x: number, y: number }) | null} [pickPoint]
 * @param {((point: { x: number, y: number }) => boolean) | null} [keep] */
export function spawnResource(type, nearX = null, nearY = null, spread = 180, pickPoint = null, keep = null) {
  const palm = type === 'palm';
  const resourceType = palm ? 'tree' : type;
  let tx, ty, isValid = false, attempts = 0;
  while (!isValid && attempts < 100) {
    attempts++;
    let gx, gy;
    if (pickPoint || (nearX !== null && nearY !== null)) {
      const point = pickPoint ? pickPoint() : { x: /** @type {number} */ (nearX) + (rand() - 0.5) * spread, y: /** @type {number} */ (nearY) + (rand() - 0.5) * spread };
      tx = point.x;
      ty = point.y;
      gx = Math.max(BORDER_MARGIN, Math.min(game.COLS - BORDER_MARGIN - 1, Math.floor(tx / TILE_SIZE)));
      gy = Math.max(BORDER_MARGIN, Math.min(game.ROWS - BORDER_MARGIN - 1, Math.floor(ty / TILE_SIZE)));
    } else {
      gx = Math.floor(rand() * (game.COLS - 2 * BORDER_MARGIN)) + BORDER_MARGIN;
      gy = Math.floor(rand() * (game.ROWS - 2 * BORDER_MARGIN)) + BORDER_MARGIN;
    }
    tx = gx * TILE_SIZE + 15;
    ty = gy * TILE_SIZE + 15;
    const onBeach = !!thingAt(game.beachTiles, tx, ty);
    const inDesert = isDesertTile(tx, ty) || (type === 'cactus' && onBeach);
    let desertResource = type === 'cactus' || type === 'pebble';
    let cactusOutsideDesert = type === 'cactus' && !inDesert;
    // (#326) a beach is sandy ground for cacti; otherwise only pebbles, stones, and palms stand on it.
    const desertPalm = palm && inDesert && someNear(game.beachTiles, tx, ty, 2 * TILE_SIZE,
      beach => Math.hypot(beach.x - tx, beach.y - ty) <= 2 * TILE_SIZE);
    const allowedBeach = palm ? onBeach || desertPalm : type === 'pebble' || type === 'boulder' || type === 'cactus' || !onBeach;
    if ((type !== 'boar' || !isInsideRuin(tx, ty)) &&
        Math.hypot(tx - townHall.x, ty - townHall.y) > 140 && !inEnemyTerritory(tx, ty) &&
        (!keep || keep({ x: tx, y: ty })) && isSpawnSpotFree(tx, ty) &&
        (!inDesert || desertResource || desertPalm) && !cactusOutsideDesert && allowedBeach) {
      isValid = true;
    }
  }
  if (isValid) {
    if (type === 'boar') {
      const hp = GAME_CONFIG.mapResources.boar.hp;
      const boar = { x: tx, y: ty, hp, maxHp: hp, priority: 0, wanderTimer: rand() * 4, wanderInterval: 3 + rand() * 3, targetX: tx, targetY: ty };
      game.boars.push(boar);
      return boar;
    } else {
      const resource = addMapResource(resourceType, tx, ty);
      if (palm) resource.palm = true;
      return resource;
    }
  }
  return null;
}

function placePalms() {
  const candidates = new Map();
  const add = tile => candidates.set(`${tile.x},${tile.y}`, tile);
  for (const beach of game.beachTiles) add(beach);
  for (const desert of game.desertTiles) {
    if (anyWithin(game.beachTiles, desert.x, desert.y, 2 * TILE_SIZE)) add(desert);
  }
  const tiles = [...candidates.values()];
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  const count = getMapCount('palms', 6);
  let placed = 0;
  for (const tile of tiles) {
    if (placed >= count) break;
    if (spawnResource('palm', tile.x, tile.y, 0)) placed++;
  }
}

function placeRaftWreck() {
  if (game.plagueMode || game.gameMode === 'plague') return;
  const count = getMapCount('raftWrecks', 0);
  if (count <= 0) return;
  const occupied = new Set();
  for (const definition of Object.values(GAME_CONFIG.mapResources)) {
    for (const resource of game[definition.list] || []) occupied.add(`${resource.x},${resource.y}`);
  }
  const candidates = game.beachTiles.filter(tile =>
    !occupied.has(`${tile.x},${tile.y}`) &&
    Math.hypot(tile.x - townHall.x, tile.y - townHall.y) >= 150 &&
    isSpawnSpotFree(tile.x, tile.y));
  for (let i = 0; i < Math.min(count, candidates.length); i++) {
    const selected = i + Math.floor(rand() * (candidates.length - i));
    [candidates[i], candidates[selected]] = [candidates[selected], candidates[i]];
    addMapResource('raft_wreck', candidates[i].x, candidates[i].y);
  }
}

/** @type {{ walls: any[] | null, rocks: any[] | null, wallCount: number, rockCount: number, bounds: { x0: number, y0: number, x1: number, y1: number }[] }} */
let ruinBoundsCache = { walls: null, rocks: null, wallCount: -1, rockCount: -1, bounds: [] };
registerWorldResetter(() => {
  ruinBoundsCache = { walls: null, rocks: null, wallCount: -1, rockCount: -1, bounds: [] };
});
function ruinBoundsOnMap() {
  if (ruinBoundsCache.walls === game.ruinWalls && ruinBoundsCache.rocks === game.naturalRocks &&
      ruinBoundsCache.wallCount === game.ruinWalls.length && ruinBoundsCache.rockCount === game.naturalRocks.length) {
    return ruinBoundsCache.bounds;
  }
  const bounds = new Map();
  const legacyBounds = new Set();
  const walls = [...game.ruinWalls, ...game.naturalRocks.filter(rock => rock.ruinWallReplacement)];
  for (const wall of walls) {
    if (wall.ruinBounds) {
      const b = wall.ruinBounds, key = wall.ruinId || b;
      bounds.set(key, b);
      continue;
    }
    if (!wall.ruinId) continue;
    const b = bounds.get(wall.ruinId) || { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    b.x0 = Math.min(b.x0, wall.x); b.y0 = Math.min(b.y0, wall.y);
    b.x1 = Math.max(b.x1, wall.x); b.y1 = Math.max(b.y1, wall.y);
    bounds.set(wall.ruinId, b);
    legacyBounds.add(wall.ruinId);
  }
  for (const [key, b] of bounds) if (legacyBounds.has(key)) {
    b.x0 -= TILE_SIZE / 2; b.y0 -= TILE_SIZE / 2;
    b.x1 += TILE_SIZE / 2; b.y1 += TILE_SIZE / 2;
  }
  ruinBoundsCache = {
    walls: game.ruinWalls, rocks: game.naturalRocks,
    wallCount: game.ruinWalls.length, rockCount: game.naturalRocks.length,
    bounds: [...bounds.values()]
  };
  return ruinBoundsCache.bounds;
}

export function isInsideRuin(x, y) {
  return ruinBoundsOnMap().some(b => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1);
}

export function spawnResourceCluster(type, count, centerX, centerY, spread = 180) {
  for (let i = 0; i < count; i++) {
    spawnResource(type, centerX, centerY, spread);
  }
}

// ---- Forests
// Trees grow in forests; grass, berry bushes and sticks favour them too (forestUndergrowthShare), both at
// map generation and when they grow back. Forest centres are kept in `forests`.

export function getForestSpread() {
  return (getMapCount('forestRadius', 3) * 2 + 1) * TILE_SIZE;
}

// area (#299): only there (a forest in it, a spot in it), when given
/** @param {string} type @param {{ x0: number, y0: number, x1: number, y1: number } | null} [area]
 * @param {((point: { x: number, y: number }) => boolean) | null} [keep] */
export function spawnForestAware(type, area = null, keep = null) {
  // trees (forestShare 1) always grow back in a forest, so forests don't thin out into a scatter
  const share = getMapResourceDef(type).forestShare ?? GAME_CONFIG.map.forestUndergrowthShare ?? 0.7;
  const forests = game.forests.filter(f =>
    (!area || f.x >= area.x0 && f.x <= area.x1 && f.y >= area.y0 && f.y <= area.y1) &&
    (!keep || keep(f)));
  if (forests.length > 0 && rand() < share) {
    const forest = forests[Math.floor(rand() * forests.length)];
    return spawnResource(type, forest.x, forest.y, getForestSpread(), () => pickForestPoint(forest), keep);
  } else {
    return spawnResource(type, null, null, 180, area ? pointIn(area) : null, keep);
  }
}

// A random spot in an area, again each time it's asked
export const pointIn = area => () => ({ x: area.x0 + rand() * (area.x1 - area.x0), y: area.y0 + rand() * (area.y1 - area.y0) });

// A forest is a few overlapping round lobes around its centre, so it grows into an uneven blob rather
// than a square
export function makeForestLobes(x, y) {
  const reach = getForestSpread() / 2;
  const lobes = [{ x, y, r: reach * 0.8 }];
  const extra = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < extra; i++) {
    const angle = rand() * Math.PI * 2, dist = reach * (0.5 + rand() * 0.6);
    lobes.push({ x: x + Math.cos(angle) * dist, y: y + Math.sin(angle) * dist, r: reach * (0.45 + rand() * 0.35) });
  }
  return lobes;
}

// A random point in one of the forest's lobes
export function pickForestPoint(forest) {
  const lobe = forest.lobes[Math.floor(rand() * forest.lobes.length)];
  const angle = rand() * Math.PI * 2, dist = lobe.r * Math.sqrt(rand());
  return { x: lobe.x + Math.cos(angle) * dist, y: lobe.y + Math.sin(angle) * dist };
}

export function placeForests() {
  game.forests = [];
  const forestShare = game.plagueMode ? GAME_CONFIG.map?.plagueBiomeShares?.forest : null;
  const forestCount = Number.isFinite(forestShare)
    ? forestShare <= 0
      ? 0
      : Math.max(getMapCount('forests', 4), Math.ceil(game.COLS * game.ROWS * forestShare /
        Math.max(1, (getForestSpread() / TILE_SIZE) ** 2 * (game.plagueMode ? 0.1 : 0.45))))
    : getMapCount('forests', 4);
  for (let n = 0; n < forestCount; n++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = (BORDER_MARGIN + 3 + Math.floor(rand() * (game.COLS - 2 * BORDER_MARGIN - 6))) * TILE_SIZE + 15;
      const y = (BORDER_MARGIN + 3 + Math.floor(rand() * (game.ROWS - 2 * BORDER_MARGIN - 6))) * TILE_SIZE + 15;
      const valid = Math.hypot(x - townHall.x, y - townHall.y) > 180 &&
        !isDesertTile(x, y) &&
        (!game.plagueMode || !isSavannaTile(x, y)) &&
        !anyWithin(game.waterTiles, x, y, 90) &&
        game.forests.every(f => Math.hypot(f.x - x, f.y - y) > (game.plagueMode ? 3 : 6) * TILE_SIZE);
      if (!valid) continue;
      const forest = { x, y, lobes: makeForestLobes(x, y) };
      game.forests.push(forest);
      if (!game.plagueMode) {
        for (let i = 0; i < getMapCount('forestTrees', 9); i++) spawnResource('tree', x, y, getForestSpread(), () => pickForestPoint(forest));
      }
      break;
    }
  }
}

// ---- Boulder piles: a few boulders on touching tiles

export function placeBoulderPiles() {
  for (let n = 0; n < getMapCount('boulderPiles', 2); n++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const gx = BORDER_MARGIN + 1 + Math.floor(rand() * (game.COLS - 2 * BORDER_MARGIN - 2));
      const gy = BORDER_MARGIN + 1 + Math.floor(rand() * (game.ROWS - 2 * BORDER_MARGIN - 2));
      const free = (tx, ty) => tx >= BORDER_MARGIN && ty >= BORDER_MARGIN && tx < game.COLS - BORDER_MARGIN && ty < game.ROWS - BORDER_MARGIN &&
        Math.hypot(tx * TILE_SIZE + 15 - townHall.x, ty * TILE_SIZE + 15 - townHall.y) > 180 &&
        !isDesertTile(tx * TILE_SIZE + 15, ty * TILE_SIZE + 15) && !isTileOccupied(tx * TILE_SIZE + 15, ty * TILE_SIZE + 15);
      if (!free(gx, gy)) continue;
      const pile = [{ gx, gy }];
      const size = getMapCount('boulderPileSize', 4);
      for (let grow = 0; grow < size * 8 && pile.length < size; grow++) {
        const from = pile[Math.floor(rand() * pile.length)];
        const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rand() * 4)];
        const next = { gx: from.gx + dx, gy: from.gy + dy };
        if (pile.some(t => t.gx === next.gx && t.gy === next.gy) || !free(next.gx, next.gy)) continue;
        pile.push(next);
      }
      for (const t of pile) addMapResource('boulder', t.gx * TILE_SIZE + 15, t.gy * TILE_SIZE + 15);
      break;
    }
  }
}

export function isWaterReachable(w) {
  let gx = Math.floor(w.x / TILE_SIZE);
  let gy = Math.floor(w.y / TILE_SIZE);
  let dirs = [
    {gx: gx + 1, gy: gy}, {gx: gx - 1, gy: gy},
    {gx: gx, gy: gy + 1}, {gx: gx, gy: gy - 1}
  ];
  // a fisher needs a tile to stand on next to the water; rock or trees on the shore don't count
  return dirs.some(d => !isTileBlockedForSettler(d.gx, d.gy));
}

export function generateMap() {
  for (const _ of generateMapSteps()); // (all at once)
}

// (Plague) savanna round every desert tile, as far as the share allows: before the other savannas, and again
// once rock in the desert has had sand put under it (markDesertUnderRocks), the desert's edge grown by those
function wrapDesertsInSavanna(tileLimit = getBiomeTileLimit('savannaMaxShare')) {
  if (!game.plagueMode && !GAME_CONFIG.map?.savannaAroundDesert) return;
  for (const desert of game.desertTiles) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = desert.x + dx * TILE_SIZE, y = desert.y + dy * TILE_SIZE;
      if (x < BORDER_MARGIN * TILE_SIZE + 15 || y < BORDER_MARGIN * TILE_SIZE + 15 ||
          x >= (game.COLS - BORDER_MARGIN) * TILE_SIZE - 15 || y >= (game.ROWS - BORDER_MARGIN) * TILE_SIZE - 15 ||
          (!game.plagueMode && Math.hypot(x - townHall.x, y - townHall.y) < townHall.radius + TILE_SIZE / 2) ||
          thingAt(game.waterTiles, x, y) || thingAt(game.desertTiles, x, y) || thingAt(game.savannaTiles, x, y) ||
          game.plagueMode && thingAt(game.naturalRocks, x, y)) continue;
      if (game.savannaTiles.length >= tileLimit) break;
      game.savannaTiles.push({ x, y });
    }
    if (game.savannaTiles.length >= tileLimit) break;
  }
}

function placeSavannas() {
  let count = getMapCount('savannas', 0);
  const rxRange = getMapRange('savannaRadiusX', 3, 5);
  const ryRange = getMapRange('savannaRadiusY', 2, 4);
  const tileLimit = getBiomeTileLimit('savannaMaxShare');
  wrapDesertsInSavanna(tileLimit);
  const savannaShare = game.plagueMode ? GAME_CONFIG.map?.plagueBiomeShares?.savanna : null;
  if (Number.isFinite(savannaShare) && tileLimit > game.savannaTiles.length) {
    const minPatchArea = Math.max(1, Math.PI * rxRange.min * ryRange.min * (game.plagueMode ? 0.6 : 1));
    count = Math.max(count, Math.ceil((tileLimit - game.savannaTiles.length) / minPatchArea));
  }
  for (let n = 0; n < count && game.savannaTiles.length < tileLimit; n++) {
    const rx = rxRange.min + Math.floor(rand() * (rxRange.max - rxRange.min + 1));
    const ry = ryRange.min + Math.floor(rand() * (ryRange.max - ryRange.min + 1));
    for (let attempt = 0; attempt < 60; attempt++) {
      const gx = BORDER_MARGIN + rx + Math.floor(rand() * Math.max(1, game.COLS - 2 * BORDER_MARGIN - 2 * rx));
      const gy = BORDER_MARGIN + ry + Math.floor(rand() * Math.max(1, game.ROWS - 2 * BORDER_MARGIN - 2 * ry));
      const cx = gx * TILE_SIZE + 15, cy = gy * TILE_SIZE + 15;
      if ((!game.plagueMode && Math.hypot(cx - townHall.x, cy - townHall.y) < townHall.radius + TILE_SIZE) ||
          anyWithin(game.waterTiles, cx, cy, 90) ||
          !game.plagueMode && anyWithin(game.savannaTiles, cx, cy, Math.min(rx, ry) * TILE_SIZE)) continue;
      const patch = [];
      for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
        if ((dx / rx) ** 2 + (dy / ry) ** 2 > 1) continue;
        const x = (gx + dx) * TILE_SIZE + 15, y = (gy + dy) * TILE_SIZE + 15;
        if (x < BORDER_MARGIN * TILE_SIZE || y < BORDER_MARGIN * TILE_SIZE ||
            x >= (game.COLS - BORDER_MARGIN) * TILE_SIZE || y >= (game.ROWS - BORDER_MARGIN) * TILE_SIZE ||
            (!game.plagueMode && Math.hypot(x - townHall.x, y - townHall.y) < townHall.radius + TILE_SIZE / 2) ||
            thingAt(game.waterTiles, x, y) || thingAt(game.desertTiles, x, y) || isSavannaTile(x, y) ||
            game.plagueMode && thingAt(game.naturalRocks, x, y)) continue;
        patch.push({ x, y, score: (dx / rx) ** 2 + (dy / ry) ** 2 });
      }
      if (game.plagueMode) {
        patch.sort((a, b) => a.score - b.score);
        const remaining = Math.max(0, tileLimit - game.savannaTiles.length);
        const added = patch.slice(0, remaining).map(({ x, y }) => ({ x, y }));
        game.savannaTiles.push(...added);
        if (added.length) break;
      } else {
        for (const tile of patch) {
          if (game.savannaTiles.length >= tileLimit) break;
          game.savannaTiles.push({ x: tile.x, y: tile.y });
        }
        break;
      }
    }
  }
}

function placeSavannaPlants() {
  for (const tile of game.savannaTiles) {
    if (Math.hypot(tile.x - townHall.x, tile.y - townHall.y) < 150 ||
        anyWithin(game.waterTiles, tile.x, tile.y, TILE_SIZE * 1.5) || !isSpawnSpotFree(tile.x, tile.y)) continue;
    const roll = rand();
    const kind = roll < 0.06 ? 'tree' : roll < 0.095 ? 'grass' : roll < 0.12 ? 'berry_bush' : null;
    if (kind) addMapResource(kind, tile.x, tile.y);
  }
}

function placePlagueNature() {
  const nature = GAME_CONFIG.map.plagueNature || GAME_CONFIG.continent.grow;
  const defaultBiome = getPlagueDominantBiome() || 'grassland';
  const startHall = getGridPos(townHall.x, townHall.y);
  const mountainTiles = new Set(game.naturalRocks.filter(rock => rock.plagueMountain)
    .map(rock => `${Math.floor(rock.x / TILE_SIZE)},${Math.floor(rock.y / TILE_SIZE)}`));
  const isMountain = (gx, gy) => mountainTiles.has(`${gx},${gy}`);
  const nearMountain = (gx, gy) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && isMountain(gx + dx, gy + dy)) return true;
    }
    return false;
  };
  const inForest = (x, y) => game.forests.some(forest =>
    forest.lobes.some(lobe => Math.hypot(lobe.x - x, lobe.y - y) <= lobe.r));
  for (let gy = BORDER_MARGIN; gy < game.ROWS - BORDER_MARGIN; gy++) {
    for (let gx = BORDER_MARGIN; gx < game.COLS - BORDER_MARGIN; gx++) {
      const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      if (thingAt(game.waterTiles, x, y)) continue;
      const biome = thingAt(game.beachTiles, x, y) ? 'beach'
        : isDesertTile(x, y) ? 'desert'
          : isMountain(gx, gy) ? 'mountains'
            : nearMountain(gx, gy) ? 'foothills'
              : isSavannaTile(x, y) ? 'savanna'
                : inForest(x, y) ? 'forest'
                  : defaultBiome;
      for (const [kind, chance] of Object.entries(nature[biome] || {})) {
        if (rand() >= chance) continue;
        if (kind === 'boar') {
          spawnResource(kind, x, y, 0, null, point =>
            !inStartTerritory(point.x, point.y, startHall, GAME_CONFIG.territory.startTiles / 2));
        } else {
          spawnResource(kind, x, y, 0);
        }
      }
    }
  }
}

function getPlagueDominantBiome() {
  const shares = GAME_CONFIG.map?.plagueBiomeShares;
  if (!shares || shares.grassland > 0) return null;
  const biome = ['mountains', 'desert', 'savanna', 'forest', 'lakes']
    .find(key => shares[key] >= 1 - 1e-8);
  return biome || null;
}

function fillPlagueDominantBiome() {
  const biome = getPlagueDominantBiome();
  if (!biome) return;
  if (biome === 'forest') {
    const x = game.WORLD_WIDTH / 2, y = game.WORLD_HEIGHT / 2;
    game.forests.push({ x, y, lobes: [{ x, y, r: Math.hypot(game.WORLD_WIDTH, game.WORLD_HEIGHT) }] });
    return;
  }
  // Keep blocking terrain away from the start; passable biomes can still cover it.
  const keepStartClear = biome === 'mountains' || biome === 'lakes';
  for (let gy = 0; gy < game.ROWS; gy++) {
    for (let gx = 0; gx < game.COLS; gx++) {
      const x = gx * TILE_SIZE + TILE_SIZE / 2, y = gy * TILE_SIZE + TILE_SIZE / 2;
      if ((keepStartClear && isWithinTownHallResourceBuffer(x, y)) ||
          thingAt(game.waterTiles, x, y) ||
          thingAt(game.desertTiles, x, y) || thingAt(game.savannaTiles, x, y) ||
          thingAt(game.beachTiles, x, y) || thingAt(game.naturalRocks, x, y)) continue;
      if (biome === 'desert') game.desertTiles.push({ x, y });
      else if (biome === 'savanna') game.savannaTiles.push({ x, y });
      else if (biome === 'mountains') addMapResource('natural_rock', x, y).plagueMountain = true;
      else if (biome === 'lakes') {
        game.waterTiles.push({
          x, y, isOcean: false, isFishing: false, fishTimer: 0,
          fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0
        });
      }
    }
  }
  resetTileIndex();
}

function fillPlagueGrasslandShare(includeBlockingBiomes = false) {
  const shares = GAME_CONFIG.map?.plagueBiomeShares;
  if (!shares || shares.grassland <= 0) return;

  const totalTiles = game.COLS * game.ROWS;
  const tileKey = (gx, gy) => gy * game.COLS + gx;
  const coordinates = index => ({
    gx: index % game.COLS,
    gy: Math.floor(index / game.COLS)
  });
  const forestTiles = new Set();
  for (const forest of game.forests) {
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 0; gx < game.COLS; gx++) {
        const x = gx * TILE_SIZE + TILE_SIZE / 2;
        const y = gy * TILE_SIZE + TILE_SIZE / 2;
        if (forest.lobes.some(lobe => Math.hypot(lobe.x - x, lobe.y - y) <= lobe.r)) {
          forestTiles.add(tileKey(gx, gy));
        }
      }
    }
  }
  const mountainTiles = new Set(game.naturalRocks.filter(rock => rock.plagueMountain)
    .map(rock => {
      const { gx, gy } = getGridPos(rock.x, rock.y);
      return tileKey(gx, gy);
    }));
  const biomeTiles = {
    mountains: mountainTiles,
    desert: new Set(),
    savanna: new Set(),
    forest: forestTiles,
    lakes: new Set()
  };
  for (const tile of game.desertTiles) {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    biomeTiles.desert.add(tileKey(gx, gy));
  }
  for (const tile of game.savannaTiles) {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    biomeTiles.savanna.add(tileKey(gx, gy));
  }
  for (const tile of game.waterTiles) {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    biomeTiles.lakes.add(tileKey(gx, gy));
  }
  if (game.desertRegion) {
    for (let gy = 0; gy < game.ROWS; gy++) {
      for (let gx = 0; gx < game.COLS; gx++) {
        const x = gx * TILE_SIZE + TILE_SIZE / 2;
        const y = gy * TILE_SIZE + TILE_SIZE / 2;
        if (Math.hypot((x - game.desertRegion.x) / (TILE_SIZE * game.desertRegion.rx),
          (y - game.desertRegion.y) / (TILE_SIZE * game.desertRegion.ry)) <= 1) {
          biomeTiles.desert.add(tileKey(gx, gy));
        }
      }
    }
  }

  const occupied = new Set([
    ...biomeTiles.mountains,
    ...biomeTiles.desert,
    ...biomeTiles.savanna,
    ...biomeTiles.forest,
    ...biomeTiles.lakes
  ]);
  for (const beach of game.beachTiles) {
    const { gx, gy } = getGridPos(beach.x, beach.y);
    occupied.add(tileKey(gx, gy));
  }
  const targetGrassland = Math.floor(totalTiles * shares.grassland);
  const missingGrassland = Math.max(0, totalTiles - occupied.size - targetGrassland);
  if (!missingGrassland) return;

  const fillableNames = includeBlockingBiomes
    ? ['mountains', 'desert', 'savanna', 'forest', 'lakes']
    : ['desert', 'savanna', 'forest'];
  const fillableBiomes = fillableNames
    .filter(biome => shares[biome] > 0)
    .map(biome => ({
      biome,
      share: shares[biome],
      deficit: Math.max(0, Math.floor(totalTiles * shares[biome]) - biomeTiles[biome].size)
    }))
    .sort((a, b) => b.share - a.share);
  if (!fillableBiomes.length) return;

  const random = createWorldSeed(`${String(game.worldSeed?.value || 'default-world-seed')}:plague-biome-fill`).random;
  const candidates = [];
  for (let gy = 0; gy < game.ROWS; gy++) {
    for (let gx = 0; gx < game.COLS; gx++) {
      const index = tileKey(gx, gy);
      if (occupied.has(index)) continue;
      candidates.push(index);
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  /** @type {{ x: number, y: number, lobes: { x: number, y: number, r: number }[] } | null} */
  let filledForest = null;
  let added = 0;
  const unavailableBiomes = new Set();
  while (added < missingGrassland && candidates.length) {
    const selected = fillableBiomes.find(biome => biome.deficit > 0 && !unavailableBiomes.has(biome.biome)) ||
      fillableBiomes.find(biome => ['desert', 'savanna', 'forest'].includes(biome.biome) &&
        !unavailableBiomes.has(biome.biome));
    if (!selected) break;

    let bestIndex = -1;
    let bestNeighbors = -1;
    for (let i = 0; i < candidates.length; i++) {
      const index = candidates[i];
      const { gx, gy } = coordinates(index);
      const x = gx * TILE_SIZE + TILE_SIZE / 2;
      const y = gy * TILE_SIZE + TILE_SIZE / 2;
      if ((selected.biome === 'mountains' || selected.biome === 'lakes') &&
          (isWithinTownHallResourceBuffer(x, y) || isTileOccupied(x, y))) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx, ny = gy + dy;
          if ((dx || dy) && nx >= 0 && ny >= 0 && nx < game.COLS && ny < game.ROWS &&
              biomeTiles[selected.biome].has(tileKey(nx, ny))) neighbors++;
        }
      }
      if (neighbors > bestNeighbors) {
        bestNeighbors = neighbors;
        bestIndex = i;
        if (neighbors === 8) break;
      }
    }
    if (bestIndex < 0) {
      unavailableBiomes.add(selected.biome);
      continue;
    }

    const [index] = candidates.splice(bestIndex, 1);
    const { gx, gy } = coordinates(index);
    const x = gx * TILE_SIZE + TILE_SIZE / 2;
    const y = gy * TILE_SIZE + TILE_SIZE / 2;
    if (selected.biome === 'mountains') addMapResource('natural_rock', x, y).plagueMountain = true;
    else if (selected.biome === 'lakes') {
      game.waterTiles.push({
        x, y, isOcean: false, isFishing: false, fishTimer: 0,
        fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0
      });
    }
    else if (selected.biome === 'desert') game.desertTiles.push({ x, y });
    else if (selected.biome === 'savanna') game.savannaTiles.push({ x, y });
    else {
      filledForest ||= { x, y, lobes: [] };
      filledForest.lobes.push({ x, y, r: TILE_SIZE * 0.49 });
    }
    biomeTiles[selected.biome].add(index);
    occupied.add(index);
    selected.deficit--;
    added++;
  }
  if (filledForest) game.forests.push(filledForest);
  if (added) resetTileIndex();
}

function plagueEnemyReachableGrid() {
  const hall = getGridPos(townHall.x, townHall.y);
  return createPlagueReachableGrid(
    game.COLS, game.ROWS, isTileBlockedForEnemyStrict, hall.gx, hall.gy
  );
}

function carvePlagueEnemyRoute(start, end, random) {
  const route = createPlagueEnemyRoute(start, end, game.COLS, game.ROWS, random);
  const corridor = createPlagueRouteCorridor(route, game.COLS, game.ROWS, random);
  const clearLists = [
    'naturalRocks', 'waterTiles', 'trees', 'cacti', 'boulders', 'ruinWalls', 'ironOres', 'coalOres',
    'beachTiles', 'grassList', 'berryBushes', 'sticks', 'pebbles', 'logs'
  ];
  for (const name of clearLists) {
    game[name] = game[name].filter(resource => {
      const tile = getGridPos(resource.x, resource.y);
      return !corridor.has(tile.gy * game.COLS + tile.gx) || (name === 'naturalRocks' && resource.oreSpawner);
    });
  }
  resetTileIndex();
}

function ensurePlagueEnemyPaths() {
  let reachable = plagueEnemyReachableGrid();
  if (hasReachablePlagueEdge(reachable, game.COLS, game.ROWS)) return;

  const hall = getGridPos(townHall.x, townHall.y);
  const seed = String(game.worldSeed?.value || 'default-world-seed');
  const random = createWorldSeed(`${seed}:plague-paths`).random;
  const entries = createPlagueEdgeEntrances(game.COLS, game.ROWS, random);
  for (const entry of entries) {
    if (reachable[entry.gy * game.COLS + entry.gx]) continue;
    const target = findPlaguePathTarget(entry, reachable, game.COLS, game.ROWS, hall.gx, hall.gy);
    if (!target) continue;
    carvePlagueEnemyRoute(entry, target, random);
    reachable = plagueEnemyReachableGrid();
  }
}

const RUIN_FLOOR_SHAPES = [
  [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
  [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [3, 2]],
  [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2], [0, 3], [1, 3], [2, 3]],
  [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2]],
  [[1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2]],
  [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 2], [3, 2]]
];

function makeRuinLayout(shapeIndex = Math.floor(rand() * RUIN_FLOOR_SHAPES.length)) {
  const floor = RUIN_FLOOR_SHAPES[shapeIndex];
  const floorKeys = new Set(floor.map(([x, y]) => `${x},${y}`));
  const wallKeys = new Set();
  for (const [x, y] of floor) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (floorKeys.has(`${x + dx},${y + dy}`)) continue;
      wallKeys.add(`${x + dx},${y + dy}`);
    }
  }
  const points = [...floor, ...[...wallKeys].map(key => key.split(',').map(Number))];
  const minX = Math.min(...points.map(([x]) => x)), minY = Math.min(...points.map(([, y]) => y));
  const maxX = Math.max(...points.map(([x]) => x)), maxY = Math.max(...points.map(([, y]) => y));
  /** @param {number[]} point */
  const normalize = ([x, y]) => [x - minX, y - minY];
  const floors = floor.map(normalize);
  const walls = [...wallKeys].map(key => normalize(key.split(',').map(Number)));
  const bottom = walls.filter(([x, y]) => y === maxY - minY && floorKeys.has(`${x + minX},${y + minY - 1}`));
  const middleX = (maxX - minX) / 2;
  bottom.sort((a, b) => Math.abs(a[0] - middleX) - Math.abs(b[0] - middleX));
  return {
    shapeIndex,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    floors,
    walls,
    entrance: bottom[0]
  };
}

/** @param {number} [count] @param {{ x: number, y: number, ruinShape?: number }[] | null} [markers] @param {boolean} [editorMarkers] */
function placeRuins(count = game.ruinCount ?? GAME_CONFIG.ruins.defaultCount, markers = null, editorMarkers = false) {
  if (!editorMarkers && (game.gameMode !== 'endless' || game.plagueMode)) return;
  const maxRuins = Math.max(0, Math.floor(GAME_CONFIG.ruins.maxCount));
  count = Math.max(0, Math.min(maxRuins, Math.floor(Number(count) || 0)));
  if (markers === null && count === 0) return;
  const guaranteedStartRuin = GAME_CONFIG.continent.guaranteedStartRuin !== false;
  const extraCount = markers === null ? count - (guaranteedStartRuin ? 1 : 0) : 0;
  const sites = [], hall = getGridPos(townHall.x, townHall.y);
  const startHalf = GAME_CONFIG.territory.startTiles / 2;
  const startZone = {
    minX: Math.ceil(hall.gx - startHalf), maxX: Math.ceil(hall.gx + startHalf),
    minY: Math.ceil(hall.gy - startHalf), maxY: Math.ceil(hall.gy + startHalf)
  };
  const touchesStartZone = site => site.gx < startZone.maxX && site.gx + site.layout.width > startZone.minX &&
    site.gy < startZone.maxY && site.gy + site.layout.height > startZone.minY;
  const fitsStartZone = site => site.gx >= startZone.minX && site.gx + site.layout.width <= startZone.maxX &&
    site.gy >= startZone.minY && site.gy + site.layout.height <= startZone.maxY;
  const atStartZoneEdge = site => Math.min(
    site.gx - startZone.minX,
    site.gy - startZone.minY,
    startZone.maxX - site.gx - site.layout.width,
    startZone.maxY - site.gy - site.layout.height
  ) <= BORDER_MARGIN + 1;

  const overlaps = site => sites.some(other =>
    site.gx < other.gx + other.layout.width + 3 && site.gx + site.layout.width + 3 > other.gx &&
    site.gy < other.gy + other.layout.height + 3 && site.gy + site.layout.height + 3 > other.gy);
  const validSite = (gx, gy, layout, allowWater = false) => {
    if (gx < BORDER_MARGIN + 1 || gy < BORDER_MARGIN + 1 ||
        gx > game.COLS - BORDER_MARGIN - layout.width - 1 || gy > game.ROWS - BORDER_MARGIN - layout.height - 1) return null;
    const center = {
      x: (gx + (layout.width - 1) / 2) * TILE_SIZE + 15,
      y: (gy + (layout.height - 1) / 2) * TILE_SIZE + 15
    };
    const site = { gx, gy, center, layout };
    if (touchesStartZone(site) &&
        (!fitsStartZone(site) || !atStartZoneEdge(site))) return null;
    if (overlaps(site)) return null;
    for (let dy = 0; dy < layout.height; dy++) {
      for (let dx = 0; dx < layout.width; dx++) {
        const x = (gx + dx) * TILE_SIZE + 15, y = (gy + dy) * TILE_SIZE + 15;
        if (isWithinTownHallResourceBuffer(x, y) || inEnemyTerritory(x, y) ||
            (!allowWater && anyWithin(game.waterTiles, x, y, 20)) ||
            anyWithin(game.buildings, x, y, 20) || anyWithin(game.blueprints, x, y, 20) ||
            anyWithin(game.enemyTents, x, y, 20) || anyWithin(game.ironOres, x, y, 20) ||
            anyWithin(game.coalOres, x, y, 20) || game.naturalRocks.some(r => r.oreSpawner && Math.hypot(r.x - x, r.y - y) < 20) ||
            anyWithin(game.editorOutposts, x, y, 20) ||
            anyWithin(game.boars, x, y, 20) || anyWithin(game.loot, x, y, 20) ||
            anyWithin(game.corpses, x, y, 20) || anyWithin(game.settlers, x, y, 20) ||
            anyWithin(game.enemies, x, y, 20)) return null;
      }
    }
    return site;
  };
  const isFree = site => {
    for (let dy = 0; dy < site.layout.height; dy++) for (let dx = 0; dx < site.layout.width; dx++) {
      if (!isSpawnSpotFree((site.gx + dx) * TILE_SIZE + 15, (site.gy + dy) * TILE_SIZE + 15)) return false;
    }
    return true;
  };
  const carveSite = site => {
    const inside = o => {
      const gx = Math.floor(o.x / TILE_SIZE), gy = Math.floor(o.y / TILE_SIZE);
      return gx >= site.gx && gx < site.gx + site.layout.width &&
        gy >= site.gy && gy < site.gy + site.layout.height;
    };
    for (const def of Object.values(GAME_CONFIG.mapResources)) {
      const list = game[def.list];
      if (Array.isArray(list)) game[def.list] = list.filter(o => !inside(o));
    }
    game.boars = game.boars.filter(boar => !inside(boar));
    game.waterTiles = game.waterTiles.filter(tile => !inside(tile));
    game.naturalRocks = game.naturalRocks.filter(rock => !inside(rock) || rock.oreSpawner);
    game.stumps = game.stumps.filter(stump => !inside(stump));
  };
  const siteHasWater = site => {
    for (let gy = site.gy; gy < site.gy + site.layout.height; gy++) {
      for (let gx = site.gx; gx < site.gx + site.layout.width; gx++) {
        if (anyWithin(game.waterTiles, gx * TILE_SIZE + 15, gy * TILE_SIZE + 15, 20)) return true;
      }
    }
    return false;
  };
  const makeRuinIsland = site => {
    const keyOf = (gx, gy) => `${gx},${gy}`;
    const core = new Set();
    for (let gy = site.gy; gy < site.gy + site.layout.height; gy++) {
      for (let gx = site.gx; gx < site.gx + site.layout.width; gx++) core.add(keyOf(gx, gy));
    }
    const fringe = new Set();
    for (const key of core) {
      const [gx, gy] = key.split(',').map(Number);
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const x = gx + dx, y = gy + dy, neighbour = keyOf(x, y);
        if (x > 0 && y > 0 && x < game.COLS - 1 && y < game.ROWS - 1 && !core.has(neighbour)) fringe.add(neighbour);
      }
    }
    const fringeCells = [...fringe];
    for (let i = fringeCells.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [fringeCells[i], fringeCells[j]] = [fringeCells[j], fringeCells[i]];
    }
    const fringeCount = 1 + Math.floor(rand() * Math.max(1, fringeCells.length - 1));
    const cells = new Map([...core].map(key => [key, key.split(',').map(Number)]));
    for (const key of fringeCells.slice(0, fringeCount)) cells.set(key, key.split(',').map(Number));
    const island = new Set(cells.keys());
    const wasWater = new Set([...island].filter(key => {
      const [gx, gy] = key.split(',').map(Number);
      return !!thingAt(game.waterTiles, gx * TILE_SIZE + 15, gy * TILE_SIZE + 15);
    }));
    game.waterTiles = game.waterTiles.filter(water => {
      const { gx, gy } = getGridPos(water.x, water.y);
      return !island.has(keyOf(gx, gy));
    });
    game.beachTiles = game.beachTiles.filter(beach => {
      const { gx, gy } = getGridPos(beach.x, beach.y);
      return !island.has(keyOf(gx, gy));
    });
    const C = GAME_CONFIG.continent;
    /** @type {[string, number][]} */
    const biomeShares = [
      ['desert', Math.max(0, C.desert || 0)],
      ['savanna', Math.max(0, C.savanna || 0)],
      ['forest', Math.max(0, C.forest || 0)],
      ['mountains', Math.max(0, C.mountains || 0)],
      ['grassland', Math.max(0, 1 - (C.desert || 0) - (C.savanna || 0) - (C.forest || 0) - (C.mountains || 0))]
    ];
    const totalShare = biomeShares.reduce((sum, [, share]) => sum + share, 0) || 1;
    const chooseBiome = () => {
      let roll = rand() * totalShare;
      return biomeShares.find(([, share]) => (roll -= share) < 0)?.[0] || 'grassland';
    };
    for (const [key, [gx, gy]] of cells) {
      const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      const onBeach = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) =>
        thingAt(game.waterTiles, (gx + dx) * TILE_SIZE + 15, (gy + dy) * TILE_SIZE + 15));
      if (onBeach) game.beachTiles.push({ x, y });
      if (wasWater.has(key)) {
        const biome = chooseBiome();
        if (biome === 'desert') game.desertTiles.push({ x, y });
        else if (biome === 'savanna') game.savannaTiles.push({ x, y });
        else if (biome === 'mountains' && !onBeach && !core.has(key) && !touchesWaterCorner(gx, gy)) addMapResource('natural_rock', x, y);
        else if (biome === 'forest' && !onBeach && !core.has(key) && rand() < (C.grow.forest.tree || 0)) addMapResource('tree', x, y);
      }
    }
  };
  const placeRubble = (site, ruinId, cacheCells, starting = false) => {
    const cacheKeys = new Set(cacheCells.map(([x, y]) => `${x},${y}`));
    const entranceFloor = [site.layout.entrance[0], site.layout.entrance[1] - 1];
    const entranceKey = `${entranceFloor[0]},${entranceFloor[1]}`;
    const floorKeys = new Set(site.layout.floors.map(([x, y]) => `${x},${y}`));
    const canReachCaches = rocks => {
      const blocked = new Set([...cacheKeys, ...rocks.map(([x, y]) => `${x},${y}`)]);
      if (blocked.has(entranceKey)) return false;
      const reachable = new Set([entranceKey]), queue = [entranceFloor];
      for (let i = 0; i < queue.length; i++) {
        const [x, y] = queue[i];
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const nx = x + dx, ny = y + dy, key = `${nx},${ny}`;
          if (floorKeys.has(key) && !blocked.has(key) && !reachable.has(key)) {
            reachable.add(key);
            queue.push([nx, ny]);
          }
        }
      }
      return cacheCells.every(([x, y]) =>
        [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => reachable.has(`${x + dx},${y + dy}`)));
    };
    const available = site.layout.floors.filter(([x, y]) =>
      !cacheKeys.has(`${x},${y}`) && `${x},${y}` !== entranceKey);
    const targetCount = Math.min(available.length, 2 + Math.floor(rand() * 3)), insideRubble = [];
    for (let i = 0; i < targetCount && available.length; i++) {
      let placed = false;
      while (available.length) {
        const candidate = available.splice(Math.floor(rand() * available.length), 1)[0];
        if (!canReachCaches([...insideRubble, candidate])) continue;
        insideRubble.push(candidate);
        placed = true;
        break;
      }
      if (!placed) break;
    }
    for (const [dx, dy] of insideRubble) {
      const rock = addMapResource('natural_rock', (site.gx + dx) * TILE_SIZE + 15, (site.gy + dy) * TILE_SIZE + 15);
      rock.ruinId = ruinId;
      rock.ruinRubble = true;
      rock.ruinInteriorRubble = true;
    }
    const outer = [];
    for (let gy = site.gy - 2; gy < site.gy + site.layout.height + 2; gy++) {
      for (let gx = site.gx - 2; gx < site.gx + site.layout.width + 2; gx++) {
        if (gx >= site.gx && gx < site.gx + site.layout.width &&
            gy >= site.gy && gy < site.gy + site.layout.height) continue;
        if (Math.min(gx, gy, game.COLS - 1 - gx, game.ROWS - 1 - gy) < BORDER_MARGIN + 1) continue;
        const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
        if ((!starting || inStartTerritory(x, y, hall, startHalf)) &&
            !isWithinTownHallResourceBuffer(x, y) && !inEnemyTerritory(x, y) && !touchesWaterCorner(gx, gy) && isSpawnSpotFree(x, y)) outer.push([gx, gy]);
      }
    }
    const outerCount = Math.min(outer.length, 1 + Math.floor(rand() * 3));
    for (let i = 0; i < outerCount; i++) {
      const [gx, gy] = outer.splice(Math.floor(rand() * outer.length), 1)[0];
      const rock = addMapResource('natural_rock', gx * TILE_SIZE + 15, gy * TILE_SIZE + 15);
      rock.ruinId = ruinId;
      rock.ruinRubble = true;
    }
  };
  const placeSite = (site, starting = false) => {
    if (editorMarkers) {
      game.editorRuins.push({ ...site.center, ruinShape: site.layout.shapeIndex });
      return;
    }
    const ruinId = `${site.center.x},${site.center.y}`;
    const ruinBounds = {
      x0: site.gx * TILE_SIZE,
      y0: site.gy * TILE_SIZE,
      x1: (site.gx + site.layout.width) * TILE_SIZE,
      y1: (site.gy + site.layout.height) * TILE_SIZE
    };
    const ruinTiles = [...site.layout.floors, ...site.layout.walls]
      .map(([dx, dy]) => ({ x: (site.gx + dx) * TILE_SIZE + 15, y: (site.gy + dy) * TILE_SIZE + 15 }));
    const desertTiles = ruinTiles.filter(tile => isDesertTile(tile.x, tile.y)).length;
    const ruinInDesert = isDesertTile(site.center.x, site.center.y) || desertTiles > ruinTiles.length / 2;
    const ruinDesertVariant = ruinInDesert ? Math.floor(rand() * 2) : null;
    const ruinLootMultiplier = fitsStartZone(site) ? 1 : 2;
    for (const [dx, dy] of site.layout.walls) {
      const x = (site.gx + dx) * TILE_SIZE + 15, y = (site.gy + dy) * TILE_SIZE + 15;
      const entrance = dx === site.layout.entrance[0] && dy === site.layout.entrance[1];
      if (!entrance && rand() < 0.18 && !touchesWaterCorner(site.gx + dx, site.gy + dy)) {
        const rock = addMapResource('natural_rock', x, y);
        rock.ruinId = ruinId;
        rock.ruinBounds = ruinBounds;
        rock.ruinWallReplacement = true;
      } else {
        const wall = addMapResource('ruin_wall', x, y);
        wall.ruinId = ruinId;
        wall.ruinBounds = ruinBounds;
        wall.ruinEntrance = entrance;
        wall.ruinDesertVariant = ruinDesertVariant;
        wall.ruinMossy = rand() < 0.18 && ruinDesertVariant === null;
        if (wall.ruinMossy) wall.yield = { stone: 4, herbs: 1 };
      }
    }

    const entranceFloorKey = `${site.layout.entrance[0]},${site.layout.entrance[1] - 1}`;
    const floorCells = site.layout.floors.filter(([dx, dy]) => `${dx},${dy}` !== entranceFloorKey), cacheCells = [];
    const cacheCount = 1 + Math.floor(rand() * 2);
    for (let cache = 0; cache < cacheCount; cache++) {
      const [dx, dy] = floorCells.splice(Math.floor(rand() * floorCells.length), 1)[0];
      cacheCells.push([dx, dy]);
      const lootConfig = GAME_CONFIG.ruins.loot;
      const roll = range => range.min + Math.floor(rand() * (range.max - range.min + 1));
      let dropEquipment = rand() < lootConfig.equipmentChance;
      let dropValuables = rand() < lootConfig.valuablesChance;
      if (!dropEquipment && !dropValuables) {
        if (rand() < 0.5) dropEquipment = true;
        else dropValuables = true;
      }
      const yieldContents = {};
      if (game.gameMode !== 'endless' || game.traderEnabled !== false) yieldContents.coins = roll(lootConfig.coins);
      if (dropValuables) {
        const finds = lootConfig.valuables.slice();
        const findCount = Math.min(finds.length, roll(lootConfig.valuableTypeCount));
        for (let i = 0; i < findCount; i++) {
          const key = finds.splice(Math.floor(rand() * finds.length), 1)[0];
          yieldContents[key] = roll(lootConfig.valuableAmount);
        }
      }
      const items = dropEquipment
        ? [lootConfig.ironEquipment[Math.floor(rand() * lootConfig.ironEquipment.length)]]
        : [];
      game.loot.push({
        x: (site.gx + dx) * TILE_SIZE + 15,
        y: (site.gy + dy) * TILE_SIZE + 15,
        hp: 1, maxHp: 1, priority: 0, yield: yieldContents, items, ruinId, ruinBounds, ruinCache: true,
        ruinLootMultiplier
      });
    }
    placeRubble(site, ruinId, cacheCells, starting || fitsStartZone(site));
    const cacheKeys = new Set(cacheCells.map(([x, y]) => `${x},${y}`));
    const rubbleKeys = new Set(game.naturalRocks.filter(rock => rock.ruinId === ruinId && rock.ruinInteriorRubble)
      .map(rock => `${Math.floor(rock.x / TILE_SIZE) - site.gx},${Math.floor(rock.y / TILE_SIZE) - site.gy}`));
    const golemFloor = site.layout.floors
      .filter(([dx, dy]) => !cacheKeys.has(`${dx},${dy}`) && !rubbleKeys.has(`${dx},${dy}`) &&
        `${dx},${dy}` !== entranceFloorKey)
      .sort((a, b) => {
        const distance = ([dx, dy]) => Math.hypot((site.gx + dx) * TILE_SIZE + 15 - site.center.x,
          (site.gy + dy) * TILE_SIZE + 15 - site.center.y);
        return distance(a) - distance(b);
      })[0];
    if (!golemFloor) throw new Error(`No free interior tile for ruin golem at ${ruinId}`);
    const golemDef = GAME_CONFIG.enemies[GAME_CONFIG.ruins.golem.enemyKey];
    const golemSpawn = { x: (site.gx + golemFloor[0]) * TILE_SIZE + 15, y: (site.gy + golemFloor[1]) * TILE_SIZE + 15 };
    game.enemies.push({
      enemyKey: golemDef.id, ancientStoneGolem: true, golemActive: false, golemLevelApplied: false,
      golemActivationWave: null, ruinId, ruinBounds,
      golemVariant: rand() < 0.5 ? 0 : 1,
      ...(ruinDesertVariant === null ? {} : { golemDesertVariant: ruinDesertVariant }),
      golemHome: { ...site.center }, golemSpawn, golemTarget: null, golemAggroTarget: null,
      type: golemDef.type, bigBody: true,
      x: golemSpawn.x, y: golemSpawn.y,
      hp: golemDef.hp, maxHp: golemDef.hp, radius: golemDef.radius, visualRadius: 18,
      speed: golemDef.speed, damage: golemDef.damage, hitDamage: golemDef.damage,
      weapon: golemDef.weapon, reward: {}, attackCooldown: 0, golemAttackCooldown: 0,
      path: [], pathTarget: null, pathTimer: 0, buildTarget: null,
      look: { female: false, style: 1, shade: 0 }, asleep: true
    });
  };

  if (markers !== null) {
    for (const marker of markers.slice(0, maxRuins)) {
      const grid = getGridPos(marker.x, marker.y);
      const shape = marker.ruinShape;
      const savedShape = typeof shape === 'number' && Number.isInteger(shape) && shape >= 0 && shape < RUIN_FLOOR_SHAPES.length
        ? shape
        : null;
      const firstShape = savedShape ?? Math.floor(rand() * RUIN_FLOOR_SHAPES.length);
      let site = null;
      for (let offset = 0; offset < RUIN_FLOOR_SHAPES.length && !site; offset++) {
        const shapeIndex = (firstShape + offset) % RUIN_FLOOR_SHAPES.length;
        const layout = makeRuinLayout(shapeIndex);
        const gx = grid.gx - Math.floor((layout.width - 1) / 2);
        const gy = grid.gy - Math.floor((layout.height - 1) / 2);
        site = validSite(gx, gy, layout);
      }
      if (!site) continue;
      if (!isFree(site)) carveSite(site);
      sites.push(site);
      placeSite(site);
    }
    resetTileIndex();
    return;
  }

  const startLayout = makeRuinLayout();
  const territoryMinX = Math.ceil(hall.gx - startHalf), territoryMaxX = Math.floor(hall.gx + startHalf);
  const territoryMinY = Math.ceil(hall.gy - startHalf), territoryMaxY = Math.floor(hall.gy + startHalf);
  const minStartX = Math.max(BORDER_MARGIN + 1, territoryMinX);
  const maxStartX = Math.min(game.COLS - BORDER_MARGIN - startLayout.width - 1, territoryMaxX - startLayout.width);
  const minStartY = Math.max(BORDER_MARGIN + 1, territoryMinY);
  const maxStartY = Math.min(game.ROWS - BORDER_MARGIN - startLayout.height - 1, territoryMaxY - startLayout.height);
  // (no room for it, a map too small or the start land all water or rock: no ruin there, rather than no game)
  const startingSites = [];
  if (guaranteedStartRuin && minStartX <= maxStartX && minStartY <= maxStartY) for (let gy = minStartY; gy <= maxStartY; gy++) {
    for (let gx = minStartX; gx <= maxStartX; gx++) {
      if (gx !== minStartX && gy !== minStartY && gx !== maxStartX && gy !== maxStartY) continue;
      const site = validSite(gx, gy, startLayout);
      if (site) startingSites.push(site);
    }
  }
  if (guaranteedStartRuin && !startingSites.length && minStartX <= maxStartX && minStartY <= maxStartY) {
    for (let gy = minStartY; gy <= maxStartY; gy++) {
      for (let gx = minStartX; gx <= maxStartX; gx++) {
        if (gx !== minStartX && gy !== minStartY && gx !== maxStartX && gy !== maxStartY) continue;
        const site = validSite(gx, gy, startLayout, true);
        if (site) startingSites.push(site);
      }
    }
  }
  const freeStartingSites = startingSites.filter(isFree);
  const options = freeStartingSites.length ? freeStartingSites : startingSites;
  const startSite = guaranteedStartRuin && options.length ? options[Math.floor(rand() * options.length)] : null;
  const plannedSites = [];
  if (startSite) {
    sites.push(startSite);
    plannedSites.push({ site: startSite, starting: true, needsCarving: !freeStartingSites.length });
  }

  for (let n = 0; n < extraCount; n++) {
    const layout = makeRuinLayout();
    let site = null;
    for (let attempt = 0; attempt < 800 && !site; attempt++) {
      const gx = BORDER_MARGIN + 1 + Math.floor(rand() * Math.max(1, game.COLS - 2 * BORDER_MARGIN - layout.width - 1));
      const gy = BORDER_MARGIN + 1 + Math.floor(rand() * Math.max(1, game.ROWS - 2 * BORDER_MARGIN - layout.height - 1));
      const candidate = validSite(gx, gy, layout);
      if (candidate) site = candidate;
    }
    if (site) {
      sites.push(site);
      plannedSites.push({ site, starting: false, needsCarving: !isFree(site) });
    }
  }
  for (const planned of plannedSites) {
    const island = planned.starting && !editorMarkers && siteHasWater(planned.site);
    if (!editorMarkers && planned.needsCarving) carveSite(planned.site);
    if (island) makeRuinIsland(planned.site);
    placeSite(planned.site, planned.starting);
  }
  resetTileIndex();
}

export function placeRuinsAt(markers) {
  placeRuins(0, markers);
}

export function placeEditorRuins(count) {
  placeRuins(count, null, true);
}

export function clearTownHallWater() {
  const hall = getGridPos(townHall.x, townHall.y);
  const maxIslandPathSteps = 8;
  const minIslandArea = 9;
  const minIslandSpan = 3;
  const keyOf = (gx, gy) => `${gx},${gy}`;
  const waterKeys = new Set(game.waterTiles.map(water => {
    const { gx, gy } = getGridPos(water.x, water.y);
    return keyOf(gx, gy);
  }));

  const cells = [];
  for (let gy = hall.gy - 2; gy <= hall.gy + 1; gy++) {
    for (let gx = hall.gx - 2; gx <= hall.gx + 1; gx++) {
      if (gx < 0 || gy < 0 || gx >= game.COLS || gy >= game.ROWS) continue;
      const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      if (isWithinTownHallBuffer(x, y)) cells.push({ gx, gy, x, y, key: keyOf(gx, gy) });
    }
  }
  const areaKeys = new Set(cells.map(cell => cell.key));
  const flooded = new Set(cells.filter(cell => waterKeys.has(cell.key)).map(cell => cell.key));
  resetTileIndex();

  const nearestBiome = origin => {
    for (let distance = 1; distance < Math.max(game.COLS, game.ROWS); distance++) {
      const counts = { grassland: 0, savanna: 0, desert: 0 };
      for (let dy = -distance; dy <= distance; dy++) {
        const dx = distance - Math.abs(dy);
        for (const offsetX of dx ? [-dx, dx] : [0]) {
          const gx = origin.gx + offsetX, gy = origin.gy + dy, key = keyOf(gx, gy);
          if (gx < 0 || gy < 0 || gx >= game.COLS || gy >= game.ROWS || areaKeys.has(key) || waterKeys.has(key)) continue;
          const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
          counts[isDesertTile(x, y) ? 'desert' : isSavannaTile(x, y) ? 'savanna' : 'grassland']++;
        }
      }
      const best = ['grassland', 'savanna', 'desert'].reduce((choice, biome) =>
        counts[biome] > counts[choice] ? biome : choice, 'grassland');
      if (Object.values(counts).some(count => count > 0)) return best;
    }
    return 'grassland';
  };

  game.waterTiles = game.waterTiles.filter(water => {
    const { gx, gy } = getGridPos(water.x, water.y);
    return !flooded.has(keyOf(gx, gy));
  });
  game.desertTiles = game.desertTiles.filter(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return !flooded.has(keyOf(gx, gy));
  });
  game.savannaTiles = game.savannaTiles.filter(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return !flooded.has(keyOf(gx, gy));
  });
  game.beachTiles = game.beachTiles.filter(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return !flooded.has(keyOf(gx, gy));
  });
  for (const key of flooded) waterKeys.delete(key);
  const remainingWater = new Set(game.waterTiles.map(water => {
    const { gx, gy } = getGridPos(water.x, water.y);
    return keyOf(gx, gy);
  }));
  const beaches = new Set(game.beachTiles.map(tile => {
    const { gx, gy } = getGridPos(tile.x, tile.y);
    return keyOf(gx, gy);
  }));
  for (const cell of cells) {
    if (!flooded.has(cell.key)) continue;
    const touchesWater = [[0, -1], [1, 0], [0, 1], [-1, 0]]
      .some(([dx, dy]) => remainingWater.has(keyOf(cell.gx + dx, cell.gy + dy)));
    if (touchesWater) {
      if (!beaches.has(cell.key)) {
        game.beachTiles.push({ x: cell.x, y: cell.y });
        beaches.add(cell.key);
      }
      continue;
    }
    const biome = nearestBiome(cell);
    if (biome === 'desert') game.desertTiles.push({ x: cell.x, y: cell.y });
    else if (biome === 'savanna') game.savannaTiles.push({ x: cell.x, y: cell.y });
  }
  resetTileIndex();

  if (!isContinentMap()) return;

  const reachableOutsideBuffer = () => {
    const reach = getSettlerReach({ x: townHall.x, y: townHall.y }, true);
    let count = 0;
    for (let gy = Math.max(0, hall.gy - 12); gy <= Math.min(game.ROWS - 1, hall.gy + 12); gy++) {
      for (let gx = Math.max(0, hall.gx - 12); gx <= Math.min(game.COLS - 1, hall.gx + 12); gx++) {
        const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
        if (isWithinTownHallResourceBuffer(x, y) || getReachSteps(reach, gx, gy) < 0 ||
            isTileBlockedForSettler(gx, gy)) continue;
        if (++count >= 12) return { reach, count };
      }
    }
    return { reach, count };
  };
  const accessible = reachableOutsideBuffer();
  if (accessible.count < 12) {
    const size = game.COLS * game.ROWS;
    const components = new Int32Array(size).fill(-1);
    const componentSizes = [];
    const componentBounds = [];
    const queue = new Int32Array(size);
    let component = 0;
    for (let start = 0; start < size; start++) {
      if (components[start] !== -1 ||
          waterKeys.has(keyOf(start % game.COLS, Math.floor(start / game.COLS)))) continue;
      let head = 0, tail = 0;
      let minGx = game.COLS, maxGx = -1, minGy = game.ROWS, maxGy = -1;
      queue[tail++] = start;
      components[start] = component;
      while (head < tail) {
        const index = queue[head++], gx = index % game.COLS, gy = Math.floor(index / game.COLS);
        minGx = Math.min(minGx, gx); maxGx = Math.max(maxGx, gx);
        minGy = Math.min(minGy, gy); maxGy = Math.max(maxGy, gy);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = gx + dx, ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= game.COLS || ny >= game.ROWS) continue;
          const next = ny * game.COLS + nx;
          if (components[next] !== -1 || waterKeys.has(keyOf(nx, ny))) continue;
          components[next] = component;
          queue[tail++] = next;
        }
      }
      componentSizes.push(tail);
      componentBounds.push({ minGx, maxGx, minGy, maxGy });
      component++;
    }

    const hallIndex = hall.gy * game.COLS + hall.gx;
    const homeComponent = components[hallIndex];
    if (homeComponent !== -1) {
      const previous = new Int32Array(size).fill(-1);
      const distances = new Int8Array(size).fill(-1);
      let head = 0, tail = 0, target = -1;
      for (const cell of cells) {
        const index = cell.gy * game.COLS + cell.gx;
        if (getReachSteps(accessible.reach, cell.gx, cell.gy) < 0 ||
            isTileBlockedForSettler(cell.gx, cell.gy)) continue;
        previous[index] = index;
        distances[index] = 0;
        queue[tail++] = index;
      }
      while (head < tail && target === -1) {
        const index = queue[head++], gx = index % game.COLS, gy = Math.floor(index / game.COLS);
        if (distances[index] >= maxIslandPathSteps) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = gx + dx, ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= game.COLS || ny >= game.ROWS) continue;
          const next = ny * game.COLS + nx;
          if (previous[next] !== -1) continue;
          const isWater = waterKeys.has(keyOf(nx, ny));
          if (!isWater && isTileBlockedForSettler(nx, ny)) continue;
          previous[next] = index;
          distances[next] = distances[index] + 1;
          const nextComponent = components[next];
          if (nextComponent !== -1 && nextComponent !== homeComponent) {
            const bounds = componentBounds[nextComponent];
            const width = bounds.maxGx - bounds.minGx + 1;
            const height = bounds.maxGy - bounds.minGy + 1;
            if (componentSizes[nextComponent] >= minIslandArea &&
                width >= minIslandSpan && height >= minIslandSpan) {
              target = next;
              break;
            }
          }
          queue[tail++] = next;
        }
      }
      if (target !== -1) {
        const path = new Set();
        for (let index = target; previous[index] !== index; index = previous[index]) {
          const gx = index % game.COLS, gy = Math.floor(index / game.COLS);
          if (waterKeys.has(keyOf(gx, gy))) path.add(keyOf(gx, gy));
        }
        game.waterTiles = game.waterTiles.filter(water => {
          const { gx, gy } = getGridPos(water.x, water.y);
          return !path.has(keyOf(gx, gy));
        });
        game.beachTiles = game.beachTiles.filter(tile => {
          const { gx, gy } = getGridPos(tile.x, tile.y);
          return !path.has(keyOf(gx, gy));
        });
        game.desertTiles = game.desertTiles.filter(tile => {
          const { gx, gy } = getGridPos(tile.x, tile.y);
          return !path.has(keyOf(gx, gy));
        });
        game.savannaTiles = game.savannaTiles.filter(tile => {
          const { gx, gy } = getGridPos(tile.x, tile.y);
          return !path.has(keyOf(gx, gy));
        });
        const remainingWater = new Set(game.waterTiles.map(water => {
          const { gx, gy } = getGridPos(water.x, water.y);
          return keyOf(gx, gy);
        }));
        for (const key of path) {
          const [gx, gy] = key.split(',').map(Number);
          const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
          const touchesWater = [[0, -1], [1, 0], [0, 1], [-1, 0]]
            .some(([dx, dy]) => remainingWater.has(keyOf(gx + dx, gy + dy)));
          if (touchesWater) game.beachTiles.push({ x, y });
          else {
            const biome = nearestBiome({ gx, gy });
            if (biome === 'desert') game.desertTiles.push({ x, y });
            else if (biome === 'savanna') game.savannaTiles.push({ x, y });
          }
        }
        resetTileIndex();
      }
    }
  }
}

// (#326) The map made in steps, each yielding how far along it is (a loading screen draws a frame between them)
export function* generateMapSteps() {
  game.naturalRocks = []; game.waterTiles = []; game.desertTiles = []; game.desertRegion = null; game.savannaTiles = []; game.trees = []; game.cacti = []; game.boulders = [];
  game.ruinWalls = [];
  game.grassList = []; game.berryBushes = []; game.sticks = []; game.pebbles = []; game.logs = []; game.raftWrecks = []; game.ironOres = []; game.coalOres = []; game.boars = []; game.beachTiles = []; // (#326: the last map's beaches gone before anything's placed)
  yield 0.1;
  if (isContinentMap()) {
    yield* generateContinent();
    const editorMarkers = game.gameMode === 'editor';
    placeRuins(editorMarkers ? game.editorRuinCount : undefined, null, editorMarkers);
    for (const kind of Object.keys(ORE_KINDS)) relinkOres(kind);
    if (!game.plagueMode && GAME_CONFIG.continent.removeIsolatedLandCells !== false) removeIsolatedSandCells();
    placeRaftWreck();
    return;
  } // (#299: a big map, a continent)

  if (game.plagueMode) placeRockClusters();
  placeLakes();
  yield 0.2;
  placeDeserts();
  placeSavannas();
  if (!game.plagueMode) placeRockClusters();
  yield 0.3;

  placeForests();
  yield 0.5;
  if (game.plagueMode) {
    placeBeaches();
    fillPlagueDominantBiome();
    fillPlagueGrasslandShare(true);
    placeBeaches();
    placePlagueNature();
  } else {
    for (let i = 0; i < getMapCount('trees', 8); i++) spawnResource('tree');  // lone trees outside forests
    placeBoulderPiles();
    for (let i = 0; i < getMapCount('boulders', 15); i++) spawnResource('boulder');
    for (let i = 0; i < getMapCount('grass', 16); i++) spawnForestAware('grass');
    for (let i = 0; i < getMapCount('berryBushes', 8); i++) spawnForestAware('berry_bush');
    for (let i = 0; i < getMapCount('sticks', 15); i++) spawnForestAware('stick');
    for (let i = 0; i < getMapCount('pebbles', 14); i++) spawnResource('pebble');
    placeSavannaPlants();
  }
  yield 0.7;

  if (!game.plagueMode) {
    for (const kind of Object.keys(ORE_KINDS)) {
      placeOreSpawners(kind, getOreSpawnerCount(kind));
    }
    resetTileIndex();
    let finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
    for (const kind of Object.keys(ORE_KINDS)) {
      const ores = kind === 'iron' ? game.ironOres : game.coalOres;
      if (ores.length === 0) continue;
      if (ores.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) continue;
      for (let gy = 0; gy < game.ROWS; gy++) {
        let placed = false;
        for (let gx = 0; gx < game.COLS; gx++) {
          if (getReachSteps(finalReach, gx, gy) < 0) continue;
          const neighbor = [[1, 0], [-1, 0], [0, 1], [0, -1]]
            .map(([dx, dy]) => ({ gx: gx + dx, gy: gy + dy }))
            .find(p => p.gx >= 0 && p.gy >= 0 && p.gx < game.COLS && p.gy < game.ROWS &&
              getReachSteps(finalReach, p.gx, p.gy) >= 0 && !touchesWaterCorner(p.gx, p.gy) &&
              !isWithinTownHallResourceBuffer(p.gx * TILE_SIZE + 15, p.gy * TILE_SIZE + 15));
          if (!neighbor) continue;
          const x = neighbor.gx * TILE_SIZE + 15, y = neighbor.gy * TILE_SIZE + 15;
          game.naturalRocks = game.naturalRocks.filter(rock => rock.oreSpawner || rock.x !== x || rock.y !== y);
          for (const listName of ['waterTiles', 'trees', 'cacti', 'boulders', 'grassList', 'sticks', 'pebbles', 'berryBushes']) {
            if (game[listName]) game[listName] = game[listName].filter(item => Math.hypot(item.x - x, item.y - y) >= 22);
          }
          if (ores[0]) {
            ores[0].x = x;
            ores[0].y = y;
            ensureSandUnderResource(ores[0]);
          } else {
            placeOre(kind, { x, y }, null, true);
          }
          resetTileIndex();
          finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
          placed = ores.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity);
          break;
        }
        if (placed) break;
      }
      resetTileIndex();
      finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
      if (ores.some(ore => getReachDistanceToResource(finalReach, ore) < Infinity)) continue;
      const hall = getGridPos(townHall.x, townHall.y);
      for (let d = 3; d < Math.max(game.COLS, game.ROWS) && ores[0]; d++) {
        const oreX = (hall.gx + d) * TILE_SIZE + 15, oreY = hall.gy * TILE_SIZE + 15;
        const standingX = (hall.gx + d - 1) * TILE_SIZE + 15;
        if (oreX < TILE_SIZE || oreX >= game.COLS * TILE_SIZE || isWithinTownHallResourceBuffer(oreX, oreY)) continue;
        game.naturalRocks = game.naturalRocks.filter(rock => rock.oreSpawner ||
          (rock.x !== oreX || rock.y !== oreY) && (rock.x !== standingX || rock.y !== oreY));
        ores[0].x = oreX; ores[0].y = oreY;
        ensureSandUnderResource(ores[0]);
        game.waterTiles = game.waterTiles.filter(tile => Math.hypot(tile.x - oreX, tile.y - oreY) >= TILE_SIZE &&
          Math.hypot(tile.x - standingX, tile.y - oreY) >= TILE_SIZE);
        resetTileIndex();
        finalReach = getSettlerReach({ x: townHall.x, y: townHall.y });
        if (getReachDistanceToResource(finalReach, ores[0]) < Infinity) break;
      }
    }
  }
  if (!game.plagueMode) {
    for (let i = 0; i < getMapCount('boars', 4); i++) spawnResource('boar');
    placeStartingBoars();
  }
  yield 0.85;
  if (!game.plagueMode) {
    placeBeaches();
    placePalms();
  }
  placeAppleTrees();
  markDesertUnderRocks();
  wrapDesertsInSavanna();
  clearTownHallWater();
  const editorMarkers = game.gameMode === 'editor';
  placeRuins(editorMarkers ? game.editorRuinCount : undefined, null, editorMarkers);
  for (const kind of Object.keys(ORE_KINDS)) relinkOres(kind);
  if (game.plagueMode) ensurePlagueEnemyPaths();
  if (game.plagueMode) fillPlagueGrasslandShare();
  if (!game.plagueMode) ensureWaterBorder();
  if (!game.plagueMode && GAME_CONFIG.continent.removeIsolatedLandCells !== false) removeIsolatedSandCells();
  placeRaftWreck();
}

export function markStartingZoneResources() {
  const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
  const resources = Object.entries(GAME_CONFIG.mapResources)
    .filter(([, def]) => def.regrow && def.regrow !== 'spawner')
    .flatMap(([, def]) => (game[def.list] || []).filter(resource =>
      !resource.isGrowing && inStartTerritory(resource.x, resource.y, hall, half)));
  for (const resource of resources) {
    resource.zoneBound = true;
    resource.zoneRegrowths = 0;
  }
}

export function markStartingZoneBoars() {
  if (game.plagueMode) return;
  const hall = getGridPos(townHall.x, townHall.y), half = GAME_CONFIG.territory.startTiles / 2;
  for (const boar of game.boars) {
    if (!boar.isCarcass && inStartTerritory(boar.x, boar.y, hall, half)) boar.inBase = true;
  }
}

export function startingBoarCount() {
  const seed = String(game.worldSeed && game.worldSeed.value || 'default-world-seed');
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619) >>> 0;
  return 3 + hash % 3;
}

function placeStartingBoars() {
  if (GAME_CONFIG.continent.guaranteedStartBoars === false) return;
  const target = startingBoarCount(), half = GAME_CONFIG.territory.startTiles / 2;
  const inStart = boar => {
    const gx = Math.floor(boar.x / TILE_SIZE), gy = Math.floor(boar.y / TILE_SIZE);
    const hall = getGridPos(townHall.x, townHall.y);
    return gx >= hall.gx - half && gx < hall.gx + half && gy >= hall.gy - half && gy < hall.gy + half;
  };
  const local = game.boars.filter(boar => !boar.isCarcass && inStart(boar));
  local.forEach(boar => { boar.inBase = true; });
  local.sort((a, b) => Math.hypot(a.x - townHall.x, a.y - townHall.y) - Math.hypot(b.x - townHall.x, b.y - townHall.y));
  for (const extra of local.slice(target)) game.boars.splice(game.boars.indexOf(extra), 1);
  while (local.length < target) {
    const before = game.boars.length;
    spawnResource('boar', townHall.x, townHall.y, GAME_CONFIG.territory.startTiles * TILE_SIZE);
    if (game.boars.length === before) break;
    game.boars[game.boars.length - 1].inBase = true;
    local.push(game.boars[game.boars.length - 1]);
  }
}

// Lakes: a few blobs of water with wavy shores, apart from each other and away from the town hall
function placeLakes() {
  const lakeRange = getMapRange('lakes', 1, 4);
  const lakeWidthRange = getMapRange('lakeWidth', 3, 8);
  const lakeHeightRange = getMapRange('lakeHeight', 3, 8);
  const lakeDistRange = getMapRange('lakeMinDistance', 1, 3);
  const lakeBorder = Math.max(BORDER_MARGIN, 1);
  const lakeShare = game.plagueMode ? GAME_CONFIG.map?.plagueBiomeShares?.lakes : null;
  const tileLimit = Number.isFinite(lakeShare) ? Math.floor(game.COLS * game.ROWS * lakeShare) : Infinity;

  let numLakes = Math.round((lakeRange.min + Math.floor(rand() * (lakeRange.max - lakeRange.min + 1))) * getMapAreaScale());
  if (Number.isFinite(lakeShare) && tileLimit > 0) {
    const minLakeArea = Math.max(3, lakeWidthRange.min * lakeHeightRange.min * 0.5);
    numLakes = Math.max(numLakes, Math.ceil(tileLimit / minLakeArea));
  }
  const lakeCenters = [];

  for (let l = 0; l < numLakes && game.waterTiles.length < tileLimit; l++) {
    let lw = lakeWidthRange.min + Math.floor(rand() * (lakeWidthRange.max - lakeWidthRange.min + 1));
    let lh = lakeHeightRange.min + Math.floor(rand() * (lakeHeightRange.max - lakeHeightRange.min + 1));
    let lx = BORDER_MARGIN;
    let ly = BORDER_MARGIN;
    let placed = false;

    let minDistance = lakeDistRange.min + rand() * (lakeDistRange.max - lakeDistRange.min);

    for (let attempt = 0; attempt < 60; attempt++) {
      const candidateX = Math.floor(rand() * (game.COLS - lw - 2 * lakeBorder)) + lakeBorder;
      const candidateY = Math.floor(rand() * (game.ROWS - lh - 2 * lakeBorder)) + lakeBorder;
      const candidateCenter = { x: candidateX + (lw - 1) / 2, y: candidateY + (lh - 1) / 2 };

      const isSeparated = lakeCenters.every(center => 
        Math.hypot(center.x - candidateCenter.x, center.y - candidateCenter.y) >= minDistance
      );

      if (isSeparated) {
        lx = candidateX;
        ly = candidateY;
        placed = true;
        break;
      }
    }

    if (!placed) continue;

    let lakeCenterX = lx + (lw - 1) / 2;
    let lakeCenterY = ly + (lh - 1) / 2;

    let waves = 2 + Math.floor(rand() * 2);
    let phase = rand() * Math.PI * 2;
    let amp = (lw <= 3 || lh <= 3) ? 0.05 : (0.08 + rand() * 0.1); 

    const tempTiles = [];

    for (let wx = lx; wx < lx + lw; wx++) {
      for (let wy = ly; wy < ly + lh; wy++) {
        let tx = wx * TILE_SIZE + 15;
        let ty = wy * TILE_SIZE + 15;

        let dx = (wx - lakeCenterX) / (lw / 2);
        let dy = (wy - lakeCenterY) / (lh / 2);
        let dist = Math.hypot(dx, dy);
        let angle = Math.atan2(dy, dx);

        let dynamicThreshold = Math.max(0.75, 0.9 + Math.sin(angle * waves + phase) * amp);

        if (dist <= dynamicThreshold && !isWithinTownHallResourceBuffer(tx, ty)) {
          if (!thingAt(game.waterTiles, tx, ty) &&
              (!game.plagueMode || !thingAt(game.naturalRocks, tx, ty))) {
            tempTiles.push({ x: tx, y: ty, isFishing: false, fishTimer: 0, fishCount: GAME_CONFIG.fishing.fishCapacity, fishRegrowTimer: 0 });
          }
        }
      }
    }

    if (tempTiles.length >= 3) {
      lakeCenters.push({ x: lakeCenterX, y: lakeCenterY });
      game.waterTiles.push(...tempTiles.slice(0, Math.max(0, tileLimit - game.waterTiles.length)));
    }
  }
}

// Deserts: sand in a few overlapping blobs, away from the hall and the water, with cacti and pebbles on it
function placeDeserts() {
  const desertRange = getMapRange('deserts', 1, 1);
  const desertRxRange = getMapRange('desertRadiusX', 3, 5);
  const desertRyRange = getMapRange('desertRadiusY', 2, 4);
  const tileLimit = getBiomeTileLimit('desertMaxShare');

  let numDeserts = Math.round((desertRange.min + Math.floor(rand() * (desertRange.max - desertRange.min + 1))) * getMapAreaScale());
  const desertShare = game.plagueMode ? GAME_CONFIG.map?.plagueBiomeShares?.desert : null;
  if (Number.isFinite(desertShare) && tileLimit > 0) {
    const minPatchArea = Math.max(1, Math.PI * desertRxRange.min * desertRyRange.min * 1.5);
    numDeserts = Math.max(numDeserts, Math.ceil(tileLimit / minPatchArea));
  }
  const desertCenters = [];
  for (let d = 0; d < numDeserts && game.desertTiles.length < tileLimit; d++) {
    let rx = desertRxRange.min + Math.floor(rand() * (desertRxRange.max - desertRxRange.min + 1));
    let ry = desertRyRange.min + Math.floor(rand() * (desertRyRange.max - desertRyRange.min + 1));

    let desertCenterX = 0, desertCenterY = 0, desertPlaced = false;

    for (let attempt = 0; attempt < 100 && !desertPlaced; attempt++) {
      let centerGx = Math.floor(rand() * (game.COLS - 2 * rx - 2 * BORDER_MARGIN)) + BORDER_MARGIN + rx;
      let centerGy = Math.floor(rand() * (game.ROWS - 2 * ry - 2 * BORDER_MARGIN)) + BORDER_MARGIN + ry;

      centerGx = Math.max(BORDER_MARGIN + rx, Math.min(game.COLS - BORDER_MARGIN - rx, centerGx));
      centerGy = Math.max(BORDER_MARGIN + ry, Math.min(game.ROWS - BORDER_MARGIN - ry, centerGy));

      desertCenterX = centerGx * TILE_SIZE + 15;
      desertCenterY = centerGy * TILE_SIZE + 15;

      desertPlaced = (game.plagueMode || Math.hypot(desertCenterX - townHall.x, desertCenterY - townHall.y) > 200) &&
        !anyWithin(game.waterTiles, desertCenterX, desertCenterY, 110) &&
        desertCenters.every(dc => Math.hypot(dc.x - desertCenterX, dc.y - desertCenterY) > 150);
    }

    if (desertPlaced) {
      desertCenters.push({ x: desertCenterX, y: desertCenterY });
      if (!game.desertRegion) game.desertRegion = { x: desertCenterX, y: desertCenterY, rx, ry };

      const subBlobs = [];
      let numBlobs = 2 + Math.floor(rand() * 2);
      for (let b = 0; b < numBlobs; b++) {
        subBlobs.push({
          offsetX: (rand() - 0.5) * rx * 0.8,
          offsetY: (rand() - 0.5) * ry * 0.8,
          rX: rx * (0.7 + rand() * 0.4),
          rY: ry * (0.7 + rand() * 0.4),
          threshold: 0.9 + rand() * 0.2
        });
      }

      const patch = [];
      for (let dx = -rx * 2; dx <= rx * 2; dx++) {
        for (let dy = -ry * 2; dy <= ry * 2; dy++) {
          let tileX = desertCenterX + dx * TILE_SIZE;
          let tileY = desertCenterY + dy * TILE_SIZE;

          let isInside = subBlobs.some(b => {
            let distX = (dx - b.offsetX) / b.rX;
            let distY = (dy - b.offsetY) / b.rY;
            return Math.hypot(distX, distY) <= b.threshold;
          });

          const rock = thingAt(game.naturalRocks, tileX, tileY);
          if (isInside &&
              tileX >= BORDER_MARGIN * TILE_SIZE + 15 && tileX < (game.COLS - BORDER_MARGIN) * TILE_SIZE - 15 &&
              tileY >= BORDER_MARGIN * TILE_SIZE + 15 && tileY < (game.ROWS - BORDER_MARGIN) * TILE_SIZE - 15 &&
              (game.plagueMode || Math.hypot(tileX - townHall.x, tileY - townHall.y) >= townHall.radius + TILE_SIZE * 2) &&
              !thingAt(game.waterTiles, tileX, tileY) &&
              !thingAt(game.desertTiles, tileX, tileY) &&
              (!game.plagueMode || !rock || rock.plagueMountain) &&
              (game.plagueMode || game.desertTiles.length < tileLimit)) {
            const score = Math.min(...subBlobs.map(blob =>
              Math.hypot((dx - blob.offsetX) / blob.rX, (dy - blob.offsetY) / blob.rY) / blob.threshold));
            patch.push({ x: tileX, y: tileY, score });
          }
        }
      }
      if (game.plagueMode) {
        patch.sort((a, b) => a.score - b.score);
        const remaining = Math.max(0, tileLimit - game.desertTiles.length);
        game.desertTiles.push(...patch.slice(0, remaining).map(({ x, y }) => ({ x, y })));
      } else {
        const remaining = Math.max(0, tileLimit - game.desertTiles.length);
        game.desertTiles.push(...patch.slice(0, remaining).map(({ x, y }) => ({ x, y })));
      }
      if (!game.plagueMode) {
        spawnResourceCluster('cactus', getMapCount('desertCactus', 6), desertCenterX, desertCenterY);
        spawnResourceCluster('pebble', getMapCount('desertPebbles', 5), desertCenterX, desertCenterY);
      }
    }
  }
}

// Rock: clusters of natural rock with wavy edges, away from the hall; in the desert too, the sand
// going under the rock (see markDesertUnderRocks)
function placeRockClusters() {
  if (game.plagueMode) {
    placePlagueMountains();
    return;
  }
  const cfg = GAME_CONFIG.map;
  let numRockClusters = Math.round((cfg.rockClusters.min + Math.floor(rand() * (cfg.rockClusters.max - cfg.rockClusters.min + 1))) * getMapAreaScale());

  for (let c = 0; c < numRockClusters; c++) {
    let rw = cfg.rockClusterWidth.min + Math.floor(rand() * (cfg.rockClusterWidth.max - cfg.rockClusterWidth.min + 1));
    let rh = cfg.rockClusterHeight.min + Math.floor(rand() * (cfg.rockClusterHeight.max - cfg.rockClusterHeight.min + 1));
    let rx = Math.floor(rand() * (game.COLS - rw - 2 * BORDER_MARGIN)) + BORDER_MARGIN;
    let ry = Math.floor(rand() * (game.ROWS - rh - 2 * BORDER_MARGIN)) + BORDER_MARGIN;

    let rockCenterX = rx + (rw - 1) / 2;
    let rockCenterY = ry + (rh - 1) / 2;

    let waves = 2 + Math.floor(rand() * 2);
    let phase = rand() * Math.PI * 2;
    let amp = (rw <= 2 || rh <= 2) ? 0 : (0.1 + rand() * 0.15);

    for (let x = rx; x < rx + rw; x++) {
      for (let y = ry; y < ry + rh; y++) {
        let tx = x * TILE_SIZE + 15;
        let ty = y * TILE_SIZE + 15;

        let dx = (x - rockCenterX) / (rw / 2);
        let dy = (y - rockCenterY) / (rh / 2);
        let dist = Math.hypot(dx, dy);
        let angle = Math.atan2(dy, dx);

        let dynamicThreshold = 0.85 + Math.sin(angle * waves + phase) * amp;

        if (dist <= dynamicThreshold && !isWithinTownHallResourceBuffer(tx, ty) && !touchesWaterCorner(x, y) && !isTileOccupied(tx, ty)) {
          addMapResource('natural_rock', tx, ty);
        }
      }
    }
  }
}

function placePlagueMountains() {
  const share = GAME_CONFIG.map.plagueBiomeShares?.mountains || 0;
  const target = Math.floor(game.COLS * game.ROWS * share);
  if (!target) return;

  const eligible = new Uint8Array(game.COLS * game.ROWS);
  for (let gy = 0; gy < game.ROWS; gy++) {
    for (let gx = 0; gx < game.COLS; gx++) {
      const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
      if (isWithinTownHallResourceBuffer(x, y) || thingAt(game.waterTiles, x, y) ||
          isSavannaTile(x, y) || isTileOccupied(x, y)) continue;
      eligible[gy * game.COLS + gx] = 1;
    }
  }

  const seed = String(game.worldSeed?.value || 'default-world-seed');
  const mountainMask = createMountainMask(
    game.COLS, game.ROWS, target, eligible, createWorldSeed(`${seed}:plague-mountains`).random
  );
  for (let index = 0; index < mountainMask.length; index++) {
    if (!mountainMask[index]) continue;
    const gx = index % game.COLS, gy = Math.floor(index / game.COLS);
    addMapResource('natural_rock', gx * TILE_SIZE + 15, gy * TILE_SIZE + 15).plagueMountain = true;
  }
}

// Sand on one stretch of each lake's shore: the tiles touching the water on one side of the lake.
// The side comes from the lake's own shape, not rand(), so the rest of the seeded map doesn't change.
// Only drawn: for everything else (building, regrowth, cacti) a beach is ordinary ground; rocks can sit on top of it.
export const BEACH_SPREAD = Math.PI * 0.4; // how far around the lake from the chosen side the sand reaches

/** @param {{ x: number, y: number, isOcean?: boolean }[]} waters @param {((gx: number, gy: number) => boolean) | null} [secondShoreRing] @param {{ x: number, y: number, isOcean?: boolean }[]} [connectedWater] @param {boolean} [allowDesert] */
function placeBeachesAlong(waters, secondShoreRing = null, connectedWater = game.waterTiles, allowDesert = false) {
  const key = (x, y) => `${x},${y}`;
  const watersByKey = new Map(connectedWater.map(w => [key(w.x, w.y), w]));
  const water = new Set(watersByKey.keys());
  const lakeWater = new Set(waters.map(w => key(w.x, w.y)));
  const beach = new Set(game.beachTiles.map(t => key(t.x, t.y)));
  const added = [];
  const seen = new Set();
  for (const first of waters) {
    if (seen.has(key(first.x, first.y))) continue;
    // one lake: the water tiles joined to this one
    const lake = [first];
    const connectedLake = lakeWater.has(key(first.x, first.y)) ? [first] : [];
    seen.add(key(first.x, first.y));
    for (let i = 0; i < lake.length; i++) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = lake[i].x + dx * TILE_SIZE, y = lake[i].y + dy * TILE_SIZE;
        if (water.has(key(x, y)) && !seen.has(key(x, y))) {
          seen.add(key(x, y));
          const next = watersByKey.get(key(x, y));
          if (!next) continue;
          lake.push(next);
          if (lakeWater.has(key(x, y))) connectedLake.push(next);
        }
      }
    }
    if (lake.some(w => w.isOcean)) {
      for (const w of connectedLake) {
        const grid = getGridPos(w.x, w.y);
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
          const ring = Math.abs(dx) + Math.abs(dy);
          if (!ring || ring > 2) continue;
          const gx = grid.gx + dx, gy = grid.gy + dy;
          const x = gx * TILE_SIZE + 15, y = gy * TILE_SIZE + 15;
          const outerShore = ring === 1 && (
            (grid.gx === 0 && dx === 1) || (grid.gx === game.COLS - 1 && dx === -1) ||
            (grid.gy === 0 && dy === 1) || (grid.gy === game.ROWS - 1 && dy === -1)
          );
          if (water.has(key(x, y)) || (thingAt(game.desertTiles, x, y) && !allowDesert) || (isBorderZone(gx, gy) && !outerShore) ||
              (ring === 2 && !secondShoreRing?.(gx, gy))) continue;
          const tileKey = key(x, y);
          if (beach.has(tileKey)) continue;
          beach.add(tileKey);
          const tile = { x, y };
          game.beachTiles.push(tile);
          added.push(tile);
        }
      }
      continue;
    }
    const cx = lake.reduce((sum, w) => sum + w.x, 0) / lake.length;
    const cy = lake.reduce((sum, w) => sum + w.y, 0) / lake.length;
    const minX = Math.min(...lake.map(w => w.x)), minY = Math.min(...lake.map(w => w.y));
    const side = (tileVariantHash(minX + lake.length, minY) % 360) * Math.PI / 180;
    for (const w of lake) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const x = w.x + dx * TILE_SIZE, y = w.y + dy * TILE_SIZE;
          const g = getGridPos(x, y);
          if (water.has(key(x, y)) || beach.has(key(x, y)) ||
              (thingAt(game.desertTiles, x, y) && !allowDesert) || isBorderZone(g.gx, g.gy)) continue;
          let off = Math.abs(Math.atan2(y - cy, x - cx) - side) % (Math.PI * 2);
          if (off > Math.PI) off = Math.PI * 2 - off;
          if (off <= BEACH_SPREAD) {
            beach.add(key(x, y));
            const tile = { x, y };
            game.beachTiles.push(tile);
            added.push(tile);
          }
        }
      }
    }
  }
  return added;
}

export function placeBeaches(waters = game.waterTiles) {
  game.beachTiles = [];
  placeBeachesAlong(waters, null, waters);
}

/** @param {{ x: number, y: number, isOcean?: boolean }[]} lakeTiles @param {(gx: number, gy: number) => boolean} [secondShoreRing] @param {boolean} [allowDesert] */
export function placeLakeBeaches(lakeTiles, secondShoreRing, allowDesert = false) {
  return placeBeachesAlong(lakeTiles, secondShoreRing, game.waterTiles, allowDesert);
}
